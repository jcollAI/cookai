import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchStructured} from '../api/search.js';
import {searchIngredientTerms} from '../lib/recipe-search.js';

const meal=(id,name,ingredients)=>({idMeal:id,strMeal:name,...Object.fromEntries(ingredients.map((x,i)=>['strIngredient'+(i+1),x]))});
const rice=meal('1','Rice',['Rice']);
const stew=meal('2','Chicken stew',['Chicken','Rice']);
const chicken=meal('3','Chicken Salad',['Chicken']);
const fixture={
  'filter.php?i=rice':[rice,stew],
  'filter.php?i=chicken':[chicken],
  'lookup.php?i=1':[rice],'lookup.php?i=2':[stew],'lookup.php?i=3':[chicken],
  'search.php?s=chicken':[chicken,stew],
};
const getMeals=async path=>{assert(path in fixture,path);return fixture[path];};
test('name-only search ignores absent ingredient lookups',async()=>{
  const results=await searchStructured('pollastre',[],'all',getMeals);
  assert.deepEqual(results.recipes.map(x=>x.id),['3','2']);
});
test('ingredient searches work without a name, for some or all ingredients',async()=>{
  const words=searchIngredientTerms('arròs, pollastre, arroz;');
  assert.deepEqual(words,['arròs','pollastre']);
  const any=await searchStructured('',words,'any',getMeals);
  assert.deepEqual(any.recipes.map(x=>x.id),['2','1','3']);
  const all=await searchStructured('',words,'all',getMeals);
  assert.deepEqual(all.recipes.map(x=>x.id),['2']);
});
test('combined search filters title candidates without requiring main ingredient matches',async()=>{
  const result=await searchStructured('pollastre',['arròs'],'all',getMeals);
  assert.deepEqual(result.recipes.map(x=>x.id),['2']);
});
test('if an ingredient lookup fails, valid partial results are marked incomplete',async()=>{
  const result=await searchStructured('',['arròs','pollastre'],'all',async path=>{
    if(path==='filter.php?i=chicken')throw Error('Unavailable');
    return getMeals(path);
  });
  assert.equal(result.incomplete,true);
  assert.deepEqual(result.recipes.map(x=>x.id),['2']);
});
