import {norm,canonical,score,scaleAmount} from './lib/ingredients.js';
import {ingredientCount, searchIngredientTerms, maxSearchIngredients, uniqueRecipeLinks} from './lib/recipe-search.js';
const $=s=>document.querySelector(s),safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem('cookai3_'+key,JSON.stringify(value));return true}catch{$('#storageNotice').textContent='No s’han pogut desar les dades. Revisa l’espai o els permisos del navegador.';return false}};
// Never overwrite or remove the old keys. Import the two previous formats once.
function migrate(){if(read('cookai3_migrated',false))return;const pantry=[...read('cookai2_pantry',[]),...read('cookai_real_pantry',[])].filter(x=>typeof x==='string');const shopping=[...read('cookai2_shopping',[]),...read('cookai_real_shopping',[])].filter(x=>x&&typeof x.name==='string');const uniqueShop=[...new Map(shopping.map(x=>[JSON.stringify([norm(x.name),x.amount||'',!!x.bought]),x])).values()];const ok=[save('pantry',[...new Map(pantry.map(x=>[canonical(x),x])).values()]),save('shopping',uniqueShop),save('profile',read('cookai2_profile',{name:'',diet:'cap',avoid:''})),save('legacySaved',read('cookai2_saved',[]))].every(Boolean);if(ok)save('migrated',true);}
migrate();let pantry=read('cookai3_pantry',[]),shopping=read('cookai3_shopping',[]),profile=read('cookai3_profile',{name:'',diet:'cap',avoid:''}),saved=read('cookai3_saved',[]),metadata=read('cookai3_metadata',{}),recipes=[],links=[],lastIngredients=[],requestId=0,controller,activeRecipe=null,factor=1,timerEnd=read('cookai3_timerEnd',0);
let searchContext=null,nextRecipes=null,nextLinks=null,loadingMore={recipes:false,links:false};
const allRecipes=()=>[...new Map([...saved,...recipes].map(r=>[r.id,r])).values()];
function tab(id,moveFocus=false){
  for(const s of ['explore','pantry','saved','shopping','profile'])$('#'+s).classList.toggle('hidden',s!==id);
  $('#hero').classList.toggle('hidden',id!=='explore');
  document.querySelectorAll('nav [data-tab]').forEach(button=>{
    const current=button.dataset.tab===id;
    button.classList.toggle('active',current);
    if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  });
  if(id==='saved')renderSaved();
  if(moveFocus){
    const target=id==='explore'?$('#query'):$('#'+id+' h2');
    target?.focus({preventScroll:true});
    window.scrollTo({top:0});
  }
}
document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>tab(button.dataset.tab,true));
function pantryRender(){$('#pantryList').innerHTML=pantry.map((x,i)=>`<span class="chip">${safe(x)} <button data-remove-pantry="${i}" aria-label="Eliminar ${safe(x)}">×</button></span>`).join('')||'<p class="muted">El rebost és buit.</p>';}
$('#pantryForm').onsubmit=e=>{e.preventDefault();for(const v of $('#pantryInput').value.split(/[,;]/).map(x=>x.trim()).filter(Boolean)){if(!pantry.some(x=>canonical(x)===canonical(v)))pantry.push(v);}save('pantry',pantry);$('#pantryInput').value='';pantryRender();render();};
function meta(r){return metadata[r.id]||{};}
function vegetarian(r){return ['vegetarian','vegan'].includes(norm(r.category));}
function card(r){
  const tally=score(r,pantry),details=meta(r),isSaved=saved.some(x=>x.id===r.id),count=r.ingredients.length;
  const labels=[r.category,r.area].filter(Boolean).map(safe).join(' · ');
  return `<article class="card">
    <div class="food">
      ${r.image?`<img src="${safe(r.image)}" alt="" loading="lazy" decoding="async">`:''}
      <button type="button" class="heart" data-save="${safe(r.id)}" aria-label="Desa la recepta: ${safe(r.name)}" aria-pressed="${isSaved}"><span aria-hidden="true">${isSaved?'♥':'♡'}</span></button>
    </div>
    <div class="card-body">
      ${labels?`<span class="card-kicker">${labels}</span>`:''}
      <h3>${safe(r.name)}</h3>
      <p class="meta">${details.minutes?safe(details.minutes)+' min (anotat)':'Temps no indicat'}${details.difficulty?' · '+safe(details.difficulty):''}</p>
      <div class="match-panel"><p>${pantry.length?`Tens ${tally.have.length} de ${count} ingredients`:`${count} ${count===1?'ingredient':'ingredients'}`}</p>
        ${pantry.length&&count?`<progress value="${tally.have.length}" max="${count}" aria-label="Coincidència amb el rebost"></progress>`:''}
      </div>
      <div class="card-actions">
        <button type="button" class="primary" data-recipe="${safe(r.id)}">Veure recepta</button>
        <button type="button" class="secondary" data-adapt="${safe(r.id)}">Adaptar</button>
      </div>
    </div>
  </article>`;
}
function render(){let list=recipes.filter(r=>{const s=score(r,pantry),m=meta(r),match=$('#match').value,time=$('#timeFilter').value,diet=$('#dietFilter').value;if(match==='some'&&!s.have.length||match==='full'&&s.missing.length)return false;if(time!=='all'&&(!m.minutes||m.minutes>Number(time)))return false;if(diet==='vegetarià'&&!vegetarian(r)||diet==='alta proteïna'&&!m.highProtein)return false;if(profile.avoid&&r.ingredients.some(i=>canonical(i.name)===canonical(profile.avoid)))return false;return true;});const sort=$('#sort').value;list.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='fast'?(meta(a).minutes||Infinity)-(meta(b).minutes||Infinity):sort==='easy'?(['Fàcil','Mitjana','Difícil'].indexOf(meta(a).difficulty)+1||99)-(['Fàcil','Mitjana','Difícil'].indexOf(meta(b).difficulty)+1||99):ingredientCount(b,lastIngredients)-ingredientCount(a,lastIngredients)||score(b,pantry).ratio-score(a,pantry).ratio);$('#resultCount').textContent=recipes.length?`${list.length} de ${recipes.length} carregades`:'';$('#results').innerHTML=list.map(card).join('')||(recipes.length?'<div class="empty">Cap de les receptes carregades coincideix amb aquests filtres. Prova de canviar-ne algun o carrega més resultats.</div>':'');$('#links').innerHTML=links.map(x=>`<p><a class="source" href="${safe(x.url)}" target="_blank" rel="noopener noreferrer">${safe(x.title)} ↗</a><br><span class="muted">${safe(x.source||'Font externa')}${x.description?' · '+safe(x.description):''}</span></p>`).join('');$('#webLinks').classList.toggle('hidden',!links.length&&!nextLinks);updatePaging();renderSaved();}
function renderSaved(){$('#savedGrid').innerHTML=saved.map(card).join('')||'<div class="empty">Prem el cor d’una recepta per guardar-la.</div>';const old=read('cookai3_legacySaved',[]);$('#legacySaved').textContent=old.length?`Conservem ${old.length} referències de favorits de l’antiga demo. Eren receptes de mostra i no es presenten com a receptes reals. Pots tornar a cercar aquests plats i guardar-ne una font real.`:'';}
function summarizeSearch(warnings=[]){
  const summary=[recipes.length?`${recipes.length} ${recipes.length===1?'recepta':'receptes'} de TheMealDB`:null,
    links.length?`${links.length} ${links.length===1?'enllaç web':'enllaços web'}`:null].filter(Boolean).join(' · ');
  state('success','Resultats de la cerca',[summary,...warnings].filter(Boolean).join('. '));
}
function updatePaging(){
  for(const [kind,cursor] of [['recipes',nextRecipes],['links',nextLinks]]){
    const button=$('#more-'+kind);
    button.hidden=cursor===null;
    button.disabled=loadingMore[kind];
  }
}
async function requestSearch(context,extra={}){
  const {q,ingredients,mode,signal}=context;
  const response=await fetch('/api/search?'+new URLSearchParams({q,ingredients:ingredients.join(','),mode,...extra}),{signal});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'No s’ha pogut completar la cerca.');
  return data;
}
async function loadMore(kind){
  const context=searchContext,cursor=kind==='recipes'?nextRecipes:nextLinks;
  if(!context||cursor===null||loadingMore[kind])return;
  const button=$('#more-'+kind),status=$('#more-'+kind+'-status'),area=$(kind==='recipes'?'#results':'#links');
  loadingMore[kind]=true;
  area.setAttribute('aria-busy','true');
  status.textContent='Carregant més resultats…';
  updatePaging();
  try{
    const data=await requestSearch(context,kind==='recipes'?{part:'recipes',offset:String(cursor)}:{part:'links',cursor});
    if(context!==searchContext)return;
    let added=0,more;
    if(kind==='recipes'){
      const length=recipes.length;
      const seen=new Set(recipes.map(recipe=>recipe.id));
      for(const row of data.recipes||[])if(!seen.has(row.id)){seen.add(row.id);recipes.push(row);}
      added=recipes.length-length;
      more=nextRecipes=data.nextRecipes??null;
    }else{
      const length=links.length;
      links=uniqueRecipeLinks([...links,...(data.links||[])]);
      added=links.length-length;
      more=nextLinks=data.nextLinks??null;
    }
    const message=added?(kind==='recipes'?added+(added===1?' recepta nova.':' receptes noves.'):added+(added===1?' enllaç nou.':' enllaços nous.')):
      more!==null?'Aquest lot no té resultats nous; pots continuar.':'No hi ha més resultats en aquesta font.';
    const providerNotice=kind==='links'&&data.braveStatus==='rate_limited'?'Brave ha arribat al límit temporal.':'';
    status.textContent=[message,data.warning,providerNotice].filter(Boolean).join(' ');
    if(recipes.length||links.length){
      summarizeSearch();
      $('#results').setAttribute('aria-busy',String(loadingMore.recipes));
    }
    const restoreFocus=document.activeElement===button;
    render();
    if(more===null&&restoreFocus)status.focus({preventScroll:true});
  }catch(e){
    if(context===searchContext&&e.name!=='AbortError')status.textContent='No s’han pogut carregar més resultats. Torna-ho a provar.';
  }finally{
    if(context===searchContext){
      loadingMore[kind]=false;
      area.setAttribute('aria-busy','false');
      updatePaging();
    }
  }
}
$('#more-recipes').onclick=()=>void loadMore('recipes');
$('#more-links').onclick=()=>void loadMore('links');
let retrySearch;
function state(kind,title,message,action){
  $('#searchState').dataset.state=kind;
  $('#statusTitle').textContent=title;
  $('#status').textContent=message;
  $('#searchAction').classList.toggle('hidden',!action);
  if(action)$('#searchAction').textContent=action;
  $('#results').setAttribute('aria-busy',String(kind==='loading'));
}
$('#searchAction').onclick=()=>{
  if($('#searchState').dataset.state==='error'&&retrySearch)return retrySearch();
  $('#query').focus();
};
document.addEventListener('error',event=>{
  if(event.target instanceof HTMLImageElement&&event.target.closest('.food'))event.target.hidden=true;
},true);

async function search(q,ingredients=[],mode=currentIngredientMode()){
  tab('explore');
  controller?.abort();
  controller=new AbortController();
  const id=++requestId;
  retrySearch=()=>search(q,ingredients,mode);
  searchContext={q,ingredients,mode,signal:controller.signal};
  recipes=[];links=[];lastIngredients=ingredients;nextRecipes=null;nextLinks=null;loadingMore={recipes:false,links:false};
  $('#links').setAttribute('aria-busy','false');
  for(const kind of ['recipes','links'])$('#more-'+kind+'-status').textContent='';
  render();
  state('loading','Buscant receptes','Estem consultant les fonts originals.');
  $('#resultsHeading').focus({preventScroll:true});
  if($('#resultsHeading').getBoundingClientRect().bottom>window.innerHeight)$('#explore').scrollIntoView({block:'start'});
  try{
    const data=await requestSearch(searchContext);
    if(id!==requestId)return;
    recipes=data.recipes||[];links=uniqueRecipeLinks(data.links||[]);
    nextRecipes=data.nextRecipes??null;nextLinks=data.nextLinks??null;
    const warnings=[
      {error:'Brave no ha respost correctament.',rate_limited:'Brave ha arribat al límit de consultes.'}[data.braveStatus],
      data.warning,
    ].filter(Boolean);
    if(recipes.length||links.length)summarizeSearch(warnings);
    else if(nextRecipes!==null||nextLinks!==null)state('empty','Encara no hi ha coincidències',['Pots carregar el lot següent per continuar la cerca.',...warnings].join(' '),'Canvia la cerca');
    else state('empty','No hem trobat receptes',[ingredients.length?(mode==='all'?'Prova «Almenys un» o treu algun ingredient.':'Prova altres ingredients o escriu-los en anglès.'):'Prova un plat més senzill o escriu-ne el nom en anglès.',...warnings].join(' '),'Canvia la cerca');
    render();
  }catch(e){if(e.name!=='AbortError'&&id===requestId)state('error','La cerca no s’ha pogut completar',e.message||'La font no ha respost.','Torna-ho a provar');}
}
const currentIngredientMode=()=>document.querySelector('input[name="ingredientMode"]:checked').value;
const readIngredients=()=>searchIngredientTerms($('#filterIngredients').value);
const updateCombine=()=>{$('#combineSearch').hidden=!$('#query').value.trim()||!readIngredients().length;};
for(const id of ['query','filterIngredients'])$('#'+id).addEventListener('input',updateCombine);
$('#searchForm').onsubmit=e=>{
  e.preventDefault();
  const q=$('#query').value.trim();
  if(q)void search(q,[]);
  else{state('empty','Escriu el nom del plat','Si només tens ingredients, fes servir la cerca de sota.','Ves a la cerca');$('#query').focus();}
};
$('#ingredientSearchForm').onsubmit=e=>{
  e.preventDefault();
  const input=$('#filterIngredients'),ingredients=readIngredients();
  const q=e.submitter?.value==='combine'?$('#query').value.trim():'';
  if(!ingredients.length||ingredients.length>maxSearchIngredients){
    input.setCustomValidity(!ingredients.length?'Escriu almenys un ingredient.':'Escriu com a màxim '+maxSearchIngredients+' ingredients diferents.');
    input.reportValidity();input.setCustomValidity('');return;
  }
  void search(q,ingredients);
};
async function pantrySearch(){
  if(!pantry.length){tab('pantry');$('#pantryInput').focus();return;}
  const ingredients=searchIngredientTerms(pantry.join(',')).slice(0,maxSearchIngredients);
  if(!ingredients.length)return;
  $('#query').value='';$('#filterIngredients').value=ingredients.join(', ');
  document.querySelector('input[name="ingredientMode"][value="any"]').checked=true;
  updateCombine();await search('',ingredients,'any');
}
$('#suggest').onclick=pantrySearch;$('#suggestHero').onclick=pantrySearch;
for(const id of ['match','sort','timeFilter','dietFilter'])$('#'+id).onchange=render;
function shopRender(){$('#shopList').innerHTML=shopping.map((x,i)=>`<div class="shopping-line"><input type="checkbox" aria-label="Marcar ${safe(x.name)} com comprat" data-bought="${i}" ${x.bought?'checked':''}><span style="flex:1;${x.bought?'text-decoration:line-through;opacity:.5':''}">${safe(x.name)} ${safe(x.amount)}</span><button class="secondary" data-edit="${i}">Editar</button><button class="secondary" data-delete="${i}">Eliminar</button></div>`).join('')||'<p class="muted">Encara no tens productes.</p>';}
$('#shopForm').onsubmit=e=>{e.preventDefault();const name=$('#shopName').value.trim(),amount=$('#shopAmount').value.trim();if(!name)return;shopping.push({name,amount,bought:false});save('shopping',shopping);e.target.reset();shopRender();};$('#clearBought').onclick=()=>{shopping=shopping.filter(x=>!x.bought);save('shopping',shopping);shopRender();};
function openModal(html){$('#detailContent').innerHTML=html;if(!$('#detail').open)$('#detail').showModal();const title=$('#detailContent h2');if(title){title.id='dialog-title';$('#detail').setAttribute('aria-labelledby','dialog-title');}else $('#detail').removeAttribute('aria-labelledby');}
const substitutions={'cream':['llet evaporada','crema vegetal per cuinar'],'parmesan':['formatge curat ratllat'],'spinach':['bledes'],'onion':['porro'],'chicken':['tofu (canvia el temps de cocció)'],'rice':['quinoa (canvia líquid i temps)']};
function openRecipe(id,adapt=false){const r=allRecipes().find(x=>x.id===id);if(!r)return;activeRecipe=r;factor=1;const m=meta(r),s=score(r,pantry);if(adapt){openModal(`<div class="eyebrow">ADAPTACIÓ LOCAL</div><h2>${safe(r.name)}</h2><p class="muted">Comparem amb el teu rebost. Les substitucions són orientatives i no verifiquen al·lèrgies ni garanteixen el mateix resultat.</p><h3>Ingredients que et falten</h3>${s.missing.map(i=>`<div class="substitution"><strong>${safe(i.amount)} ${safe(i.name)}</strong>${substitutions[canonical(i.name)]?'<p>Alternatives orientatives: '+safe(substitutions[canonical(i.name)].join(' · '))+'</p>':''}<button class="secondary" data-add-ingredient="${safe(i.name)}" data-amount="${safe(i.amount)}">Afegir a compra</button></div>`).join('')||'<p>Ja tens tots els ingredients indicats.</p>'}<p><button class="primary" data-recipe="${safe(id)}">Veure recepta</button> <button class="secondary" data-cook="0">Començar a cuinar</button></p>`);return;}
openModal(`<div class="eyebrow">RECEPTA DE THEMEALDB</div><h2>${safe(r.name)}</h2><p>${safe(r.category)} · ${safe(r.area)}</p><details><summary>Les meves dades: temps, dificultat i racions</summary><p class="muted">La font no proporciona aquestes dades. Anota-les si les coneixes; no les calculem automàticament.</p><form id="recipeMeta"><label>Minuts<input class="field" id="recipeMinutes" type="number" min="1" max="1440" value="${safe(m.minutes||'')}"></label><label>Dificultat<select class="field" id="recipeDifficulty"><option value="">No indicada</option>${['Fàcil','Mitjana','Difícil'].map(v=>`<option ${m.difficulty===v?'selected':''}>${v}</option>`).join('')}</select></label><label>Racions originals<input class="field" id="recipeServings" type="number" min="1" max="100" value="${safe(m.servings||'')}"></label><label><input id="recipeProtein" type="checkbox" ${m.highProtein?'checked':''}> La marco com a alta en proteïna</label><button class="secondary">Desar dades</button><span id="metaStatus" role="status"></span></form></details><h3>Quantitats</h3>${m.servings?`<label>Racions <input class="field" id="servings" type="number" min="1" max="100" value="${m.servings}"></label>`:'<p class="muted">Racions originals desconegudes. Pots multiplicar la recepta o indicar-ne les racions a «Les meves dades».</p><label>Quantitat<select class="field" id="multiplier"><option value="0.5">Mitja recepta ×0,5</option><option value="1" selected>Original ×1</option><option value="2">Doble ×2</option><option value="3">Triple ×3</option></select></label>'}<ul id="ingredientList" class="list"></ul><h3>Preparació</h3><p class="recipe-text">${safe(r.instructions)}</p><p><a class="source" href="${safe(r.source)}" target="_blank" rel="noopener noreferrer">Font original ↗</a>${r.video?` · <a class="source" href="${safe(r.video)}" target="_blank" rel="noopener noreferrer">Vídeo ↗</a>`:''}</p><div class="toolbar"><button class="secondary" data-adapt="${safe(id)}">Adaptar</button><button class="primary" data-cook="0">Començar a cuinar</button></div>`);renderIngredients();$('#recipeMeta').onsubmit=e=>{e.preventDefault();metadata[id]={minutes:Number($('#recipeMinutes').value)||null,difficulty:$('#recipeDifficulty').value,servings:Number($('#recipeServings').value)||null,highProtein:$('#recipeProtein').checked};save('metadata',metadata);render();openRecipe(id);$('#metaStatus').textContent=' Dades desades';};}
function renderIngredients(){if(!activeRecipe||!$('#ingredientList'))return;const s=score(activeRecipe,pantry);$('#ingredientList').innerHTML=activeRecipe.ingredients.map(i=>`<li>${safe(scaleAmount(i.amount,factor))} ${safe(i.name)} ${s.have.includes(i)?'✓':`<button class="secondary" data-add-ingredient="${safe(i.name)}" data-amount="${safe(scaleAmount(i.amount,factor))}">Afegir a compra</button>`}</li>`).join('');}
function cook(index=0){const r=activeRecipe;if(!r)return;const steps=r.instructions.split(/\r?\n+/).map(x=>x.trim()).filter(Boolean);if(!steps.length){openModal('<p>La font no inclou instruccions.</p>');return;}index=Math.max(0,Math.min(index,steps.length-1));openModal(`<div class="step-count">PAS ${index+1} DE ${steps.length}</div><h2>${safe(r.name)}</h2><p class="muted">Paràgrafs originals de la font, sense generar passos nous.</p><div class="step">${safe(steps[index])}</div><div class="modal-actions"><button class="secondary" data-cook="${index-1}" ${index===0?'disabled':''}>← Anterior</button>${index===steps.length-1?'<button class="primary" id="finishCooking">Acabar</button>':`<button class="primary" data-cook="${index+1}">Següent →</button>`}</div><form id="timerForm"><p><label>Temporitzador (minuts)<input class="field" id="timerMinutes" type="number" min="0.1" max="1440" step="0.1" required></label><button class="secondary">Inicia</button></p></form><button class="secondary" data-recipe="${safe(r.id)}">Tornar a la recepta</button>`);$('#timerForm').onsubmit=e=>{e.preventDefault();timerEnd=Date.now()+Number($('#timerMinutes').value)*60000;save('timerEnd',timerEnd);updateTimer();};$('#finishCooking')?.addEventListener('click',()=>{$('#detail').close();});}
function updateTimer(){const bar=$('#timerBar');bar.classList.toggle('hidden',!timerEnd);if(!timerEnd)return;const left=Math.max(0,Math.ceil((timerEnd-Date.now())/1000));$('#timerText').textContent=left?`Temporitzador ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`:'El temporitzador ha acabat!';$('#stopTimer').textContent=left?'Cancel·lar temporitzador':'Tancar avís';}
setInterval(updateTimer,500);$('#stopTimer').onclick=()=>{timerEnd=0;save('timerEnd',0);updateTimer();};
$('#profileName').value=profile.name||'';$('#profileDiet').value=profile.diet||'cap';$('#profileAvoid').value=profile.avoid||'';$('#dietFilter').value=profile.diet==='cap'?'all':profile.diet;
$('#profileForm').onsubmit=e=>{e.preventDefault();profile={name:$('#profileName').value.trim(),diet:$('#profileDiet').value,avoid:$('#profileAvoid').value.trim()};save('profile',profile);$('#dietFilter').value=profile.diet==='cap'?'all':profile.diet;render();$('#profileStatus').textContent=' Preferències desades';};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.query){$('#query').value=b.dataset.query;$('#filterIngredients').value='';updateCombine();search(b.dataset.query,[]);}if(b.dataset.removePantry!==undefined){pantry.splice(+b.dataset.removePantry,1);save('pantry',pantry);pantryRender();render();}if(b.dataset.delete!==undefined){shopping.splice(+b.dataset.delete,1);save('shopping',shopping);shopRender();}if(b.dataset.edit!==undefined){const x=shopping[+b.dataset.edit],name=prompt('Producte',x.name);if(name===null||!name.trim())return;const amount=prompt('Quantitat',x.amount||'');if(amount===null)return;Object.assign(x,{name:name.trim(),amount:amount.trim()});save('shopping',shopping);shopRender();}if(b.dataset.save){const id=b.dataset.save,r=allRecipes().find(x=>x.id===id);saved=saved.some(x=>x.id===id)?saved.filter(x=>x.id!==id):[...saved,r];save('saved',saved);const section=b.closest('section')?.id;render();if(section)Array.from($('#'+section).querySelectorAll('[data-save]')).find(button=>button.dataset.save===id)?.focus({preventScroll:true});}if(b.dataset.recipe)openRecipe(b.dataset.recipe);if(b.dataset.adapt)openRecipe(b.dataset.adapt,true);if(b.dataset.cook!==undefined)cook(+b.dataset.cook);if(b.dataset.addIngredient){shopping.push({name:b.dataset.addIngredient,amount:b.dataset.amount||'',bought:false});save('shopping',shopping);shopRender();b.textContent='Afegit ✓';b.disabled=true;}});
document.addEventListener('change',e=>{if(e.target.dataset.bought!==undefined){shopping[+e.target.dataset.bought].bought=e.target.checked;save('shopping',shopping);shopRender();}if(e.target.id==='servings'||e.target.id==='multiplier'){const value=Number(e.target.value);if(value<=0||!Number.isFinite(value))return;factor=e.target.id==='servings'?value/meta(activeRecipe).servings:value;renderIngredients();}});
$('#closeDetail').onclick=()=>$('#detail').close();pantryRender();shopRender();renderSaved();updateTimer();
