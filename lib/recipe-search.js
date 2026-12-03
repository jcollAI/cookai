import {canonical} from './ingredients.js';

export const maxSearchIngredients=6;
export function searchIngredientTerms(source){
  const found=new Map();
  for(const term of String(source||'').slice(0,600).split(/[,;]/)){
    const value=term.trim().slice(0,70),key=canonical(value);
    if(key&&!found.has(key))found.set(key,value);
  }
  return [...found.values()];
}
export function ingredientCount(recipe,terms){
  const present=new Set(recipe.ingredients.map(i=>canonical(i.name)));
  return terms.reduce((n,t)=>n+Number(present.has(canonical(t))),0);
}
export function matchByIngredients(recipes,terms,mode){
  if(!terms.length)return recipes;
  const min=mode==='all'?terms.length:1;
  return recipes.map(recipe=>({recipe,count:ingredientCount(recipe,terms)})).filter(x=>x.count>=min)
    .sort((a,b)=>b.count-a.count).map(x=>x.recipe);
}

// Expand whole-query aliases only. A title like "pasta amb pollastre" is not
// interchangeable with the whole Pasta or Chicken category.
const categoryAliases={
  Pasta:['pasta','pastas','plats de pasta','platos de pasta'],
  Chicken:['chicken','pollastre','pollastres','pollo','pollos'],
  Beef:['beef','vedella','ternera','carne de res'],
  Seafood:['seafood','marisc','marisco','mariscos'],
  Dessert:['dessert','desserts','postre','postres'],
  Vegetarian:['vegetarian','vegetarians','vegetaria','vegetariana','vegetarianos','vegetarianas','receptes vegetarianes','recetas vegetarianas'],
  Vegan:['vegan','vega','vegana','veganos','veganas','receptes veganes','recetas veganas'],
  Breakfast:['breakfast','esmorzar','esmorzars','desayuno','desayunos'],
  Pork:['pork','porc','cerdo'],
};
const normalizeTitle=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
const categories=new Map(Object.entries(categoryAliases).flatMap(([category,aliases])=>aliases.map(alias=>[alias,category])));
export function exactMealCategory(query){return categories.get(normalizeTitle(query));}

const nameTranslations={
  Chicken:['pollastre','pollo'],Beef:['vedella','ternera'],Seafood:['marisc','marisco'],Dessert:['postres','postres'],
  Vegetarian:['vegetariana','vegetariana'],Vegan:['vegana','vegana'],Breakfast:['esmorzar','desayuno'],Pork:['porc','cerdo'],Pasta:['pasta','pasta'],
};
const ingredientTranslations={
  chicken:['pollastre','pollo'],rice:['arròs','arroz'],tomato:['tomàquet','tomate'],egg:['ous','huevo'],onion:['ceba','cebolla'],
  potato:['patates','patatas'],salmon:['salmó','salmón'],garlic:['all','ajo'],chickpeas:['cigrons','garbanzos'],
  spinach:['espinacs','espinacas'],lentils:['llenties','lentejas'],tuna:['tonyina','atún'],mushrooms:['bolets','champiñones'],
};
export function recipeLinkWords(query,ingredients,locale){
  const column=locale==='es'?1:0;
  if(query){
    const category=exactMealCategory(query);
    return [category?nameTranslations[category][column]:ingredientTranslations[canonical(query)]?.[column]??query];
  }
  return ingredients.slice(0,2).map(word=>ingredientTranslations[canonical(word)]?.[column]??word);
}

export function recipeLinkKey(value){
  try{
    const url=new URL(value);
    if(!['https:','http:'].includes(url.protocol))return '';
    const host=url.hostname.replace(/^www\./i,'').toLowerCase();
    for(const key of [...url.searchParams.keys()]){
      if(/^utm_/i.test(key)||/^(fbclid|gclid|mc_cid|mc_eid)$/i.test(key))url.searchParams.delete(key);
    }
    url.searchParams.sort();
    const path=url.pathname.replace(/%[\da-f]{2}/gi,encoded=>/[A-Za-z0-9._~-]/.test(String.fromCharCode(parseInt(encoded.slice(1),16)))?String.fromCharCode(parseInt(encoded.slice(1),16)):encoded.toUpperCase()).replace(/\/+$/,'')||'/';
    return host+(url.port?':'+url.port:'')+path+url.search;
  }catch{return '';}
}
export function uniqueRecipeLinks(links){
  const seen=new Set();
  return links.filter(link=>{
    const key=recipeLinkKey(link?.url);
    if(!key||seen.has(key))return false;
    seen.add(key);
    return true;
  });
}
