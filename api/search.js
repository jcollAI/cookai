import {canonical,translateQuery} from '../lib/ingredients.js';
import {exactMealCategory,matchByIngredients,maxSearchIngredients,recipeLinkWords,searchIngredientTerms,uniqueRecipeLinks} from '../lib/recipe-search.js';
const validUrl=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const parseMeal=m=>({id:String(m.idMeal),name:m.strMeal,image:validUrl(m.strMealThumb),source:validUrl(m.strSource)||`https://www.themealdb.com/meal/${m.idMeal}`,video:validUrl(m.strYoutube),category:m.strCategory||'',area:m.strArea||'',instructions:m.strInstructions||'',ingredients:Array.from({length:20},(_,i)=>({name:m[`strIngredient${i+1}`]?.trim(),amount:m[`strMeasure${i+1}`]?.trim()||''})).filter(x=>x.name)});
async function mealDb(path){
  const key=process.env.THEMEALDB_API_KEY?.trim()||'1';
  const r=await fetch('https://www.themealdb.com/api/json/v1/'+encodeURIComponent(key)+'/'+path,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('TheMealDB HTTP '+r.status);
  const meals=(await r.json()).meals;
  return Array.isArray(meals)?meals:[];
}
const validMealId=value=>/^\d+$/.test(String(value));
const recipePageSize=16;
async function loadDetails(ids,getMeals){
  const list=[];
  for(let i=0;i<ids.length;i+=8){
    const batch=ids.slice(i,i+8);
    const received=await Promise.allSettled(batch.map(id=>getMeals('lookup.php?i='+encodeURIComponent(id))));
    received.forEach((result,j)=>{
      const meal=result.status==='fulfilled'?result.value.find(x=>String(x.idMeal)===batch[j]):null;
      list.push(meal||null);
    });
  }
  return list;
}
export async function searchStructured(q,ingredients,mode,getMeals=mealDb,offset=0){
  let candidates=new Map(), incomplete=false;
  const category=exactMealCategory(q);
  if(q){
    const [names,group]=await Promise.allSettled([
      getMeals('search.php?s='+encodeURIComponent(translateQuery(q))),
      category?getMeals('filter.php?c='+encodeURIComponent(category)):Promise.resolve([]),
    ]);
    if(names.status==='rejected'&&(!category||group.status==='rejected'))throw Error('No s’han pogut cercar receptes');
    incomplete=names.status==='rejected'||group.status==='rejected';
    if(names.status==='fulfilled')for(const meal of names.value){
      const id=String(meal.idMeal);
      if(validMealId(id)&&!candidates.has(id))candidates.set(id,meal);
    }
    if(group.status==='fulfilled')for(const meal of group.value){
      const id=String(meal.idMeal);
      if(validMealId(id)&&!candidates.has(id))candidates.set(id,null);
    }
  }else{
    // One free lookup per ingredient. Prioritize dishes suggested by multiple lookups,
    // but verify full ingredient lists: the lookup is indexed by main ingredient.
    const lists=await Promise.allSettled(ingredients.map(x=>getMeals('filter.php?i='+encodeURIComponent(canonical(x)))));
    if(lists.every(x=>x.status==='rejected'))throw Error('No s’han pogut consultar els ingredients');
    incomplete=lists.some(x=>x.status==='rejected');
    const counts=new Map();
    for(const result of lists)if(result.status==='fulfilled'){
      const ids=new Set(result.value.map(m=>String(m.idMeal)).filter(validMealId));
      for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
    }
    candidates=new Map([...counts].sort((a,b)=>b[1]-a[1]).map(([id])=>[id,null]));
  }
  // Paginate the real candidate list *before* fetching its details. Advancing
  // is based on candidates consumed, not the number passing ingredient filters.
  const page=[...candidates].slice(offset,offset+recipePageSize);
  const lookupIds=page.filter(([,meal])=>!meal).map(([id])=>id);
  const lookupRows=await loadDetails(lookupIds,getMeals);
  const resolved=new Map(lookupIds.map((id,i)=>[id,lookupRows[i]]));
  incomplete||=lookupRows.some(meal=>!meal);
  if(page.length&&lookupRows.length===page.length&&lookupRows.every(meal=>!meal))throw Error('No s’han pogut carregar els detalls');
  const recipes=page.flatMap(([id,meal])=>{
    const row=meal??resolved.get(id);
    return row&&typeof row.strMeal==='string'&&row.strMeal.trim()&&(!category||meal||row.strCategory===category)?[parseMeal(row)]:[];
  });
  const next=offset+page.length;
  return {recipes:matchByIngredients(recipes,ingredients,mode),incomplete,next:next<candidates.size?next:null};
}

const recipeWikis={
  ca:{host:'ca.wikibooks.org', source:'Viquillibres',prefix:'Llibre de cuina/Receptes/'},
  es:{host:'es.wikibooks.org', source:'Wikilibros',prefix:'Artes culinarias/Recetas/'},
};
const pastaWords={ca:['macarrons','espagueti'],es:['macarrones','espagueti']};
const normalizeTitle=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function pastaTitle(title){
  const n=normalizeTitle(title);
  if(/\bpasta (?:de full|brisa|trencada|quebrada|choux)\b/.test(n))return false;
  return /\b(?:pasta\b|espaguet|macarro|tallarin|fide|canel|lasan|raviol|carbonara|linguin|tortellin|tagliat|penne|fetuccin|fettuccin)/.test(n);
}
const wikiKeys=['ca0','ca1','es0','es1'];
const validWikiOffset=value=>Number.isSafeInteger(value)&&value>=0&&value<=10000;
function providerContinuation(value){
  if(!value||!validWikiOffset(value.sroffset)||typeof value.continue!=='string'||value.continue.length>100)return null;
  return {sroffset:value.sroffset,continue:value.continue};
}
export function decodeLinkCursor(cursor){
  if(typeof cursor!=='string'||!/^[-_A-Za-z0-9]{1,1000}$/.test(cursor))return null;
  try{
    const input=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['wiki','brave'].includes(k)))return null;
    const answer={wiki:{},brave:null};
    if(input.wiki!==null){
      if(!input.wiki||typeof input.wiki!=='object'||Array.isArray(input.wiki))return null;
      for(const [key,value] of Object.entries(input.wiki)){
        if(!wikiKeys.includes(key))return null;
        if(value!==null&&!providerContinuation(value))return null;
        answer.wiki[key]=value===null?null:providerContinuation(value);
      }
    }
    if(input.brave!==null&&(!Number.isSafeInteger(input.brave)||input.brave<0||input.brave>9))return null;
    answer.brave=input.brave;
    return Object.keys(answer.wiki).length||answer.brave!==null?answer:null;
  }catch{return null;}
}
export function encodeLinkCursor(wiki,brave){
  return Object.keys(wiki).length||brave!==null?Buffer.from(JSON.stringify({wiki,brave})).toString('base64url'):null;
}
export async function wikibooksSearch(q,ingredients,fetcher=fetch,cursors=null){
  const plans=Object.entries(recipeWikis).flatMap(([locale,{host,source,prefix}])=>{
    const words=recipeLinkWords(q,ingredients,locale)
      .map(term=>term.replace(/["\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
    if(!words.length)return [];
    const category=exactMealCategory(q), strictTitle=Boolean(q&&!category);
    const searches=category==='Pasta'?pastaWords[locale].map(word=>'"'+word+'"'):[
      words.map(word=>strictTitle?'intitle:'+(/^[\p{L}\p{N}]+$/u.test(word)?word:'"'+word+'"'):'"'+word+'"').join(' OR '),
    ];
    return searches.map((query,index)=>({key:locale+index,locale,query,host,source,prefix,category,strictTitle,words}));
  }).filter(plan=>cursors===null||Object.hasOwn(cursors,plan.key));
  const results=await Promise.allSettled(plans.map(async ({key,locale,query,host,source,prefix,category,strictTitle,words})=>{
    const offset=cursors?.[key];
    const params=new URLSearchParams({action:'query',list:'search',srsearch:query+' prefix:'+prefix,srlimit:category==='Pasta'?'6':'10',srprop:'',format:'json'});
    if(offset){params.set('sroffset',String(offset.sroffset));params.set('continue',offset.continue);}
    const response=await fetcher('https://'+host+'/w/api.php?'+params,{headers:{Accept:'application/json','User-Agent':'CookAI-RecipeLinks/1.0 (https://cookai-receptes.vercel.app/)'},signal:AbortSignal.timeout(4500)});
    if(!response.ok)throw Error('Wikibooks HTTP '+response.status);
    const data=await response.json(),hits=data.query?.search;
    if(!Array.isArray(hits))throw Error('Wikibooks did not return results');
    const links=hits.flatMap(hit=>{
      const title=typeof hit.title==='string'&&hit.title.startsWith(prefix)?hit.title.slice(prefix.length):'';
      if(title.length<3||title.includes('/')||category==='Pasta'&&!pastaTitle(title))return [];
      if(strictTitle&&!words.some(word=>normalizeTitle(title).includes(normalizeTitle(word))))return [];
      return [{title,url:'https://'+host+'/wiki/'+hit.title.replaceAll(' ','_').split('/').map(encodeURIComponent).join('/'),source,locale,description:''}];
    });
    const resume=providerContinuation(data.continue);
    return {links,resume:resume&&resume.sroffset>(offset?.sroffset??0)?resume:null};
  }));
  const next={};
  results.forEach((result,i)=>{
    const key=plans[i].key;
    if(result.status==='rejected')next[key]=cursors?.[key]??null;
    else if(result.value.resume)next[key]=result.value.resume;
  });
  return {links:uniqueRecipeLinks(results.flatMap(r=>r.status==='fulfilled'?r.value.links:[])),next,
    incomplete:results.some(r=>r.status==='rejected'),unavailable:results.length>0&&results.every(r=>r.status==='rejected')};
}
export async function webSearch(q,ingredients,offset=0,fetcher=fetch,key=process.env.BRAVE_API_KEY){
  if(!key||offset===null)return {links:[],status:'not_configured',next:null};
  try{
    const query=[...(q?recipeLinkWords(q,[],'es'):ingredients.slice(0,6)),'receta ingredientes preparación'].join(' ');
    const r=await fetcher('https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q:query,count:'12',country:'ES',search_lang:'es',offset:String(offset)}),{
      headers:{'X-Subscription-Token':key,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
    if(!r.ok)return {links:[],status:r.status===429?'rate_limited':'error',next:offset};
    const j=await r.json();
    return {links:(j.web?.results||[]).filter(x=>validUrl(x.url)).map(x=>({title:x.title,url:validUrl(x.url),description:x.description||'',source:'Brave'})),
      status:'ok',next:j.query?.more_results_available===true&&offset<9?offset+1:null};
  }catch{return {links:[],status:'error',next:offset};}
}
export default async function handler(req,res){
  if(req.method!=='GET'){
    res.setHeader('Allow','GET');return res.status(405).json({error:'Mètode no permès'});
  }
  const q=String(req.query.q||req.query.query||'').trim().slice(0,100);
  const ingredients=searchIngredientTerms(req.query.ingredients);
  const mode=req.query.mode||'any';
  if(mode!=='any'&&mode!=='all')return res.status(400).json({error:'Coincidència no vàlida'});
  if(!q&&!ingredients.length)return res.status(400).json({error:'Escriu una recepta o afegeix ingredients'});
  if(ingredients.length>maxSearchIngredients)return res.status(400).json({error:'Escriu com a màxim '+maxSearchIngredients+' ingredients diferents'});
  const part=req.query.part??'all';
  const rawOffset=req.query.offset??'0';
  if(!['all','recipes','links'].includes(part)||typeof rawOffset!=='string'||!/^(0|[1-9]\d{0,3})$/.test(rawOffset))
    return res.status(400).json({error:'Pàgina de resultats no vàlida'});
  const offset=Number(rawOffset);
  const cursor=part==='links'?decodeLinkCursor(req.query.cursor):null;
  if(part==='links'&&!cursor)return res.status(400).json({error:'No s’ha pogut continuar la cerca web'});
  const none={links:[],status:'not_configured',next:null};
  const [meals,web,wiki]=await Promise.allSettled([
    part==='links'?null:searchStructured(q,ingredients,mode,mealDb,offset),
    part==='recipes'?none:webSearch(q,ingredients,cursor?cursor.brave:0),
    part==='recipes'?null:wikibooksSearch(q,ingredients,fetch,cursor?.wiki??null),
  ]);
  const brave=web.status==='fulfilled'?web.value:{...none,status:'error'};
  const books=wiki.status==='fulfilled'?wiki.value:null;
  const links=uniqueRecipeLinks([...(books?.links??[]),...brave.links]);
  const allWebFailed=books?.unavailable&&brave.status!=='ok'||
    !Object.keys(cursor?.wiki??{}).length&&['error','rate_limited'].includes(brave.status);
  if((part==='recipes'&&meals.status==='rejected')||(part==='links'&&allWebFailed)||
      (part==='all'&&meals.status==='rejected'&&!links.length))
    return res.status(502).json({error:'No s’han pogut carregar resultats reals. Torna-ho a provar.',braveStatus:brave.status});
  const structured=meals.status==='fulfilled'?meals.value:null;
  const warnings=[
    meals.status==='rejected'?'TheMealDB no està disponible; es mostren només enllaços web.':
      structured?.incomplete?'No s’han pogut consultar totes les receptes; es mostren les coincidències disponibles.':'',
    books?.incomplete?'No s’han pogut consultar totes les fonts web.':'',
  ].filter(Boolean);
  res.setHeader('Cache-Control',warnings.length||(process.env.BRAVE_API_KEY&&part!=='recipes')?'no-store':'s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({recipes:structured?.recipes??[],links,nextRecipes:structured?.next??null,
    nextLinks:part==='recipes'?null:encodeLinkCursor(books?.next??{},brave.next),
    braveConfigured:!!process.env.BRAVE_API_KEY,braveStatus:brave.status,source:'TheMealDB',
    warning:warnings.join(' '),translatedQuery:translateQuery(q)});
}
