import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchStructured,wikibooksSearch,webSearch,decodeLinkCursor,encodeLinkCursor} from '../api/search.js';
import {exactMealCategory,searchIngredientTerms,uniqueRecipeLinks} from '../lib/recipe-search.js';

const meal=(id,name,ingredients)=>({idMeal:id,strMeal:name,...Object.fromEntries(ingredients.map((x,i)=>['strIngredient'+(i+1),x]))});
const rice=meal('1','Rice',['Rice']);
const stew=meal('2','Chicken stew',['Chicken','Rice']);
const chicken=meal('3','Chicken Salad',['Chicken']);
const fixture={
  'filter.php?i=rice':[rice,stew],
  'filter.php?i=chicken':[chicken],
  'lookup.php?i=1':[rice],'lookup.php?i=2':[stew],'lookup.php?i=3':[chicken],
  'search.php?s=chicken':[chicken,stew],
  'filter.php?c=Chicken':[chicken,stew],
};
const getMeals=async path=>{assert(path in fixture,path);return fixture[path];};
test('name-only search does not require an ingredient',async()=>{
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
test('only an exact known category expands results, with no duplicate detail calls',async()=>{
  const one={...meal('10','Pasta with basil',['Tomato']),strCategory:'Pasta',strSource:'https://example.com/pasta'};
  const two={...meal('11','Noodles with cheese',['Cheese']),strCategory:'Pasta'};
  const unrelated={...meal('12','Rice dessert',['Sugar']),strCategory:'Dessert'};
  const calls=[];
  const data={
    'search.php?s=pasta':[one],
    'filter.php?c=Pasta':[{idMeal:10},{idMeal:11},{idMeal:'11'},{idMeal:'12'},{idMeal:'invalid'}],
    'lookup.php?i=11':[two],
    'lookup.php?i=12':[unrelated],
  };
  const lookup=async x=>{calls.push(x);assert(x in data);return data[x];};
  const found=await searchStructured('pasta',[],'any',lookup);
  assert.deepEqual(found.recipes.map(x=>x.id),['10','11']);
  assert.equal(found.recipes[0].source,'https://example.com/pasta');
  assert.equal(found.recipes[1].source,'https://www.themealdb.com/meal/11');
  assert.deepEqual(calls,['search.php?s=pasta','filter.php?c=Pasta','lookup.php?i=11','lookup.php?i=12']);
  const matched=await searchStructured('pasta',['formatge'],'all',lookup);
  assert.deepEqual(matched.recipes.map(x=>x.id),['11']);
  assert.equal(exactMealCategory('Pasta amb pollastre'),undefined);
  assert.equal(exactMealCategory('VEGETARIÀ'),'Vegetarian');
});
test('category expansion is bounded and returns honest partial results',async()=>{
  const calls=[];
  const results=await searchStructured('postres',[],'any',async param=>{
    calls.push(param);
    if(param.startsWith('search.php'))return [];
    if(param==='filter.php?c=Dessert')return Array.from({length:50},(_,i)=>({idMeal:String(i+100)}));
    const id=param.split('=').at(-1);
    if(id==='102')throw Error('short outage');
    return [{...meal(id,'Sweet '+id,[]),strCategory:'Dessert'}];
  });
  assert.equal(calls.filter(x=>x.startsWith('lookup.php')).length,16);
  assert.equal(results.recipes.length,15);
  assert.equal(results.next,16);
  assert(results.incomplete);
});
test('keyless links show real sources, without admitting catalog pages or transcribing recipes',async()=>{
  const requests=[];
  const result=await wikibooksSearch('', ['arròs','pollastre'], async request=>{
    const url=new URL(request);requests.push(url);
    const ca=url.hostname==='ca.wikibooks.org';
    const prefix=ca?'Llibre de cuina/Receptes/':'Artes culinarias/Recetas/';
    return new Response(JSON.stringify({query:{search:[
      {title:prefix+(ca?'Arròs de peix':'Paella tradicional'),snippet:'do not copy'},
      {title:prefix+'P'},{title:prefix+'Índex/Altres'},{title:'Unrelated page'},
    ]}}));
  });
  assert.equal(requests.length,2);
  assert.match(requests[0].searchParams.get('srsearch'),/"arròs" OR "pollastre".*prefix:/);
  assert.match(requests[1].searchParams.get('srsearch'),/"arroz" OR "pollo".*prefix:/);
  assert.deepEqual(result.links.map(x=>x.source),['Viquillibres','Wikilibros']);
  assert.match(result.links[0].url,/^https:\/\/ca.wikibooks.org\/wiki\/Llibre_de_cuina\/Receptes\//);
  assert.deepEqual(result.links.map(x=>x.description),['','']);
  assert.equal(result.incomplete,false);
});
test('TheMealDB advances by real candidates, even when ingredient filtering shrinks a page',async()=>{
  const details=Array.from({length:35},(_,i)=>({...meal(String(100+i),'Pasta '+i,i%2?['Cheese','Tomato']:['Tomato']),strCategory:'Pasta'}));
  const lookup=async param=>{
    if(param==='search.php?s=pasta')return [details[0],details[0]];
    if(param==='filter.php?c=Pasta')return details.map(x=>({idMeal:x.idMeal}));
    return details.filter(x=>x.idMeal===param.split('=').at(-1));
  };
  const page=await searchStructured('pasta',['formatge','tomàquet'],'all',lookup);
  const two=await searchStructured('pasta',['formatge','tomàquet'],'all',lookup,page.next);
  const three=await searchStructured('pasta',['formatge','tomàquet'],'all',lookup,two.next);
  assert.deepEqual([page.next,two.next,three.next],[16,32,null]);
  assert.deepEqual([...page.recipes,...two.recipes,...three.recipes].map(x=>x.id),details.filter((_,i)=>i%2).map(x=>x.idMeal));
});
test('Wikimedia continuation is per language and skips exhausted sources',async()=>{
  const calls=[];
  const fetcher=async request=>{
    const url=new URL(request);const offset=url.searchParams.get('sroffset');
    const es=url.hostname==='es.wikibooks.org';calls.push([es,offset,url.searchParams.get('continue')]);
    const title=(es?'Artes culinarias/Recetas/':'Llibre de cuina/Receptes/')+(offset?'Arròs segon':'Arròs primer');
    return new Response(JSON.stringify({query:{search:[{title}]},...(!es&&!offset?{continue:{sroffset:10,continue:'-||'}}:{})}));
  };
  const first=await wikibooksSearch('', ['arròs'],fetcher);
  assert.deepEqual(first.next,{ca0:{sroffset:10,continue:'-||'}});
  const cursor=decodeLinkCursor(encodeLinkCursor(first.next,null));
  const second=await wikibooksSearch('', ['arròs'],fetcher,cursor.wiki);
  assert.deepEqual(calls,[[false,null,null],[true,null,null],[false,'10','-||']]);
  assert.equal(second.links[0].title,'Arròs segon');assert.deepEqual(second.next,{});
  assert.equal(decodeLinkCursor(Buffer.from(JSON.stringify({wiki:{ca0:{sroffset:-5,continue:'-||'}},brave:null})).toString('base64url')),null);
});
test('Brave only exposes a documented next page when requested and available',async()=>{
  const offsets=[];
  const fetcher=async request=>{offsets.push(new URL(request).searchParams.get('offset'));
    return new Response(JSON.stringify({query:{more_results_available:true},web:{results:[{title:'Real article',url:'https://example.test/recipe'}]}}));};
  assert.equal((await webSearch('pasta',[],8,fetcher,'fixture key')).next,9);
  assert.equal((await webSearch('pasta',[],9,fetcher,'fixture key')).next,null);
  assert.equal((await webSearch('pasta',[],0,fetcher,'')).next,null);
  assert.deepEqual(offsets,['8','9']);
});
test('duplicate recipe URLs ignore tracking and fragments, not useful parameters',()=>{
  const rows=[
    {url:'https://www.example.test/pasta/?servings=2&utm_source=search#step1'},
    {url:'http://example.test/pasta?gclid=discard&servings=2'},
    {url:'https://example.test/pasta?servings=4'},
  ];
  assert.deepEqual(uniqueRecipeLinks(rows),[rows[0],rows[2]]);
});
