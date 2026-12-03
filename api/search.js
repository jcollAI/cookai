import {canonical,translateQuery} from '../lib/ingredients.js';
import {exactMealCategory,matchByIngredients,maxSearchIngredients,recipeLinkWords,searchIngredientTerms} from '../lib/recipe-search.js';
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
const detailLimit=24;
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
  return {meals:list.filter(Boolean),incomplete:list.some(x=>!x)};
}
export async function searchStructured(q,ingredients,mode,getMeals=mealDb){
  let meals=[], incomplete=false;
  if(q){
    const category=exactMealCategory(q);
    const [names,group]=await Promise.allSettled([
      getMeals('search.php?s='+encodeURIComponent(translateQuery(q))),
      category?getMeals('filter.php?c='+encodeURIComponent(category)):Promise.resolve([]),
    ]);
    if(names.status==='rejected'&&(!category||group.status==='rejected'))throw Error('No s’han pogut cercar receptes');
    incomplete=names.status==='rejected'||group.status==='rejected';
    meals=names.status==='fulfilled'?names.value:[];
    if(group.status==='fulfilled'){
      const known=new Set(meals.map(m=>String(m.idMeal)));
      const ids=[...new Set(group.value.map(m=>String(m.idMeal)).filter(id=>validMealId(id)&&!known.has(id)))].slice(0,detailLimit);
      const details=await loadDetails(ids,getMeals);
      // The detail endpoint is authoritative; never invent recipes or pass a
      // category result whose full recipe reports a different category.
      meals=[...meals,...details.meals.filter(m=>m.strCategory===category)];
      incomplete||=details.incomplete;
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
    const ids=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,detailLimit).map(([id])=>id);
    const details=await loadDetails(ids,getMeals);
    if(ids.length&&!details.meals.length)throw Error('No s’han pogut carregar els detalls');
    incomplete||=details.incomplete;
    meals=details.meals;
  }
  const recipes=[...new Map(meals.filter(m=>validMealId(m.idMeal)&&typeof m.strMeal==='string'&&m.strMeal.trim())
    .map(m=>[String(m.idMeal),m])).values()].map(parseMeal);
  return {recipes:matchByIngredients(recipes,ingredients,mode).slice(0,40),incomplete};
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
export async function wikibooksSearch(q,ingredients,fetcher=fetch){
  const requests=Object.entries(recipeWikis).map(async ([locale,{host,source,prefix}])=>{
    const words=recipeLinkWords(q,ingredients,locale)
      .map(term=>term.replace(/["\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
    if(!words.length)return [];
    const category=exactMealCategory(q), strictTitle=Boolean(q&&!category);
    const searches=category==='Pasta'?pastaWords[locale].map(word=>'"'+word+'"'):[
      words.map(word=>strictTitle?'intitle:'+(/^[\p{L}\p{N}]+$/u.test(word)?word:'"'+word+'"'):'"'+word+'"').join(' OR '),
    ];
    const results=await Promise.allSettled(searches.map(async query=>{
      const params=new URLSearchParams({action:'query',list:'search',srsearch:query+' prefix:'+prefix,srlimit:'10',srprop:'',format:'json'});
      const response=await fetcher('https://'+host+'/w/api.php?'+params,{headers:{Accept:'application/json','User-Agent':'CookAI-RecipeLinks/1.0 (https://cookai-receptes.vercel.app/)'},signal:AbortSignal.timeout(4500)});
      if(!response.ok)throw Error('Wikibooks HTTP '+response.status);
      const data=await response.json(), hits=data.query?.search;
      if(!Array.isArray(hits))throw Error('Wikibooks returned no search data');
      return hits;
    }));
    if(results.every(r=>r.status==='rejected'))throw Error('Wikibooks did not respond');
    const hits=results.flatMap(r=>r.status==='fulfilled'?r.value:[]);
    const rows=hits.flatMap(hit=>{
      const title=typeof hit.title==='string'&&hit.title.startsWith(prefix)?hit.title.slice(prefix.length):'';
      if(title.length<3||title.includes('/')||category==='Pasta'&&!pastaTitle(title))return [];
      if(strictTitle&&!words.some(word=>normalizeTitle(title).includes(normalizeTitle(word))))return [];
      return [{title,url:'https://'+host+'/wiki/'+hit.title.replaceAll(' ','_').split('/').map(encodeURIComponent).join('/'),source,locale,description:''}];
    });
    return [...new Map(rows.map(row=>[row.url,row])).values()].slice(0,6);
  });
  const results=await Promise.allSettled(requests);
  return {links:results.flatMap(r=>r.status==='fulfilled'?r.value:[]),incomplete:results.some(r=>r.status==='rejected')};
}
async function webSearch(q,ingredients){
  if(!process.env.BRAVE_API_KEY)return {links:[],status:'not_configured'};
  try{
    // Spanish targets supported content-language indexing; preserve the user's
    // original query otherwise, and use the keyless rail for Catalan.
    const query=[...(q?recipeLinkWords(q,[],'es'):ingredients.slice(0,6)),'receta ingredientes preparación'].join(' ');
    const r=await fetch('https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q:query,count:'12',country:'ES',search_lang:'es'}),{
      headers:{'X-Subscription-Token':process.env.BRAVE_API_KEY,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
    if(!r.ok)return {links:[],status:r.status===429?'rate_limited':'error'};
    const j=await r.json();
    return {links:(j.web?.results||[]).filter(x=>validUrl(x.url)).map(x=>({title:x.title,url:validUrl(x.url),description:x.description||'',source:'Brave'})),status:'ok'};
  }catch{return {links:[],status:'error'};}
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
  const [meals,web,wiki]=await Promise.allSettled([searchStructured(q,ingredients,mode),webSearch(q,ingredients),wikibooksSearch(q,ingredients)]);
  const brave=web.status==='fulfilled'?web.value:{links:[],status:'error'};
  const wikiLinks=wiki.status==='fulfilled'?wiki.value.links:[];
  const links=[...new Map([...brave.links,...wikiLinks].map(link=>[link.url,link])).values()];
  if(meals.status==='rejected'&&!links.length)return res.status(502).json({error:'No s’han pogut carregar receptes reals. Torna-ho a provar.',braveStatus:brave.status});
  const recipes=meals.status==='fulfilled'?meals.value.recipes:[];
  const warning=meals.status==='rejected'?'TheMealDB no està disponible; es mostren només enllaços web.':
    meals.value.incomplete?'No s’han pogut consultar totes les receptes; es mostren les coincidències disponibles.':'';
  res.setHeader('Cache-Control',warning||wiki.status==='rejected'||wiki.value?.incomplete||brave.status==='ok'?'no-store':'s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({recipes,links,braveConfigured:!!process.env.BRAVE_API_KEY,braveStatus:brave.status,source:'TheMealDB',warning,translatedQuery:translateQuery(q)});
}
