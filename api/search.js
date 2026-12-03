import {canonical,translateQuery} from '../lib/ingredients.js';
import {matchByIngredients,maxSearchIngredients,searchIngredientTerms} from '../lib/recipe-search.js';
const validUrl=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const parseMeal=m=>({id:String(m.idMeal),name:m.strMeal,image:validUrl(m.strMealThumb),source:validUrl(m.strSource)||`https://www.themealdb.com/meal/${m.idMeal}`,video:validUrl(m.strYoutube),category:m.strCategory||'',area:m.strArea||'',instructions:m.strInstructions||'',ingredients:Array.from({length:20},(_,i)=>({name:m[`strIngredient${i+1}`]?.trim(),amount:m[`strMeasure${i+1}`]?.trim()||''})).filter(x=>x.name)});
async function mealDb(path){
  const key=process.env.THEMEALDB_API_KEY?.trim()||'1';
  const r=await fetch('https://www.themealdb.com/api/json/v1/'+encodeURIComponent(key)+'/'+path,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('TheMealDB HTTP '+r.status);
  const meals=(await r.json()).meals;
  return Array.isArray(meals)?meals:[];
}
export async function searchStructured(q,ingredients,mode,getMeals=mealDb){
  let meals=[], incomplete=false;
  if(q){
    meals=await getMeals('search.php?s='+encodeURIComponent(translateQuery(q)));
  }else{
    // One free lookup per ingredient. Prioritize dishes suggested by multiple lookups,
    // but verify full ingredient lists: the lookup is indexed by main ingredient.
    const lists=await Promise.allSettled(ingredients.map(x=>getMeals('filter.php?i='+encodeURIComponent(canonical(x)))));
    if(lists.every(x=>x.status==='rejected'))throw Error('No s’han pogut consultar els ingredients');
    incomplete=lists.some(x=>x.status==='rejected');
    const counts=new Map();
    for(const result of lists)if(result.status==='fulfilled'){
      const ids=new Set(result.value.map(m=>String(m.idMeal)).filter(id=>/^\d+$/.test(id)));
      for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
    }
    const ids=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,24).map(([id])=>id);
    const details=await Promise.allSettled(ids.map(id=>getMeals('lookup.php?i='+encodeURIComponent(id))));
    if(ids.length&&details.every(x=>x.status==='rejected'))throw Error('No s’han pogut carregar els detalls');
    incomplete||=details.some(x=>x.status==='rejected');
    meals=details.filter(x=>x.status==='fulfilled').flatMap(x=>x.value);
  }
  const recipes=[...new Map(meals.map(m=>[m.idMeal,m])).values()].map(parseMeal);
  return {recipes:matchByIngredients(recipes,ingredients,mode).slice(0,40),incomplete};
}
async function webSearch(q,ingredients){if(!process.env.BRAVE_API_KEY)return {links:[],status:'not_configured'};try{const query=[q,...ingredients,'recepta ingredients preparació'].filter(Boolean).join(' ');const r=await fetch('https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q:query,count:'8'}),{headers:{'X-Subscription-Token':process.env.BRAVE_API_KEY,Accept:'application/json'},signal:AbortSignal.timeout(10000)});if(!r.ok)return {links:[],status:r.status===429?'rate_limited':'error'};const j=await r.json();return {links:(j.web?.results||[]).filter(x=>validUrl(x.url)).map(x=>({title:x.title,url:validUrl(x.url),description:x.description||''})),status:'ok'};}catch{return {links:[],status:'error'}}}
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
  const [meals,web]=await Promise.allSettled([searchStructured(q,ingredients,mode),webSearch(q,ingredients)]);
  const brave=web.status==='fulfilled'?web.value:{links:[],status:'error'};
  if(meals.status==='rejected'&&!brave.links.length)return res.status(502).json({error:'No s’han pogut carregar receptes reals. Torna-ho a provar.',braveStatus:brave.status});
  const recipes=meals.status==='fulfilled'?meals.value.recipes:[];
  const warning=meals.status==='rejected'?'TheMealDB no està disponible; es mostren només enllaços web.':
    meals.value.incomplete?'No s’han pogut consultar totes les receptes; es mostren les coincidències disponibles.':'';
  res.setHeader('Cache-Control',warning?'no-store':'s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({recipes,links:brave.links,braveConfigured:!!process.env.BRAVE_API_KEY,braveStatus:brave.status,source:'TheMealDB',warning,translatedQuery:translateQuery(q)});
}
