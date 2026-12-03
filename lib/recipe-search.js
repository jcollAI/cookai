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
