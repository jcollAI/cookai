import {
  localDay,
  weekDays,
  recipeNutrition,
  planTotals,
  shoppingFromPlan,
  validateBackup,
} from "./lib/planning.js";
import { attributedUrl, relevantProducts } from "./lib/commerce.js";
import { safeUrl } from "./lib/recipe-schema.js";
import { norm, canonical, score, scaleAmount } from "./lib/ingredients.js";
const $ = (s) => document.querySelector(s),
  safe = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem("cookai3_" + key, JSON.stringify(value));
    return true;
  } catch {
    $("#storageNotice").textContent =
      "No s’han pogut desar les dades. Revisa l’espai o els permisos del navegador.";
    return false;
  }
};
// Never overwrite or remove the old keys. Import the two previous formats once.
function migrate() {
  if (read("cookai3_migrated", false)) return;
  if (read("cookai3_pantry", null) !== null) {
    save("migrated", true);
    return;
  }
  const pantry = [
    ...read("cookai2_pantry", []),
    ...read("cookai_real_pantry", []),
  ].filter((x) => typeof x === "string");
  const shopping = [
    ...read("cookai2_shopping", []),
    ...read("cookai_real_shopping", []),
  ].filter((x) => x && typeof x.name === "string");
  const uniqueShop = [
    ...new Map(
      shopping.map((x) => [
        JSON.stringify([norm(x.name), x.amount || "", !!x.bought]),
        x,
      ]),
    ).values(),
  ];
  const ok = [
    save("pantry", [...new Map(pantry.map((x) => [canonical(x), x])).values()]),
    save("shopping", uniqueShop),
    save(
      "profile",
      read("cookai2_profile", { name: "", diet: "cap", avoid: "" }),
    ),
    save("legacySaved", read("cookai2_saved", [])),
  ].every(Boolean);
  if (ok) save("migrated", true);
}
migrate();
let pantry = read("cookai3_pantry", []),
  shopping = read("cookai3_shopping", []),
  profile = read("cookai3_profile", { name: "", diet: "cap", avoid: "" }),
  saved = read("cookai3_saved", []),
  metadata = read("cookai3_metadata", {}),
  plan = read("cookai3_plan", []),
  pantryDetails = read("cookai3_pantryDetails", {}),
  weekOffset = 0,
  products = [],
  recipes = [],
  links = [],
  searchIngredients = [],
  requestId = 0,
  controller,
  activeRecipe = null,
  factor = 1,
  timerEnd = read("cookai3_timerEnd", 0);
const allRecipes = () => [
  ...new Map(
    [...saved, ...recipes, ...plan.map((e) => e.recipe)].map((r) => [r.id, r]),
  ).values(),
];
function tab(id) {
  for (const s of [
    "explore",
    "pantry",
    "saved",
    "shopping",
    "profile",
    "planner",
  ])
    $("#" + s).classList.toggle("hidden", s !== id);
  $("#hero").classList.toggle("hidden", id !== "explore");
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  if (id === "saved") renderSaved();
  if (id === "planner") renderPlan();
  document.title =
    id === "explore"
      ? "CookAI · La teva cuina, ben organitzada"
      : "CookAI · " +
        ({
          planner: "Planificació",
          pantry: "Rebost",
          saved: "Favorites",
          shopping: "Compra",
          profile: "Preferències",
        }[id] || "");
  history.replaceState(
    { tab: id },
    "",
    id === "explore" ? location.pathname : "#" + id,
  );
}
document
  .querySelectorAll("[data-tab]")
  .forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
function pantryRender() {
  $("#pantryList").innerHTML =
    pantry
      .map((x, i) => {
        const d = pantryDetails[canonical(x)] || {},
          expired = d.expiry && d.expiry < localDay();
        return `<article class="pantry-item ${expired ? "expiring" : ""}"><strong>${safe(x)}</strong><div class="muted">${safe(d.amount || "Quantitat no indicada")}</div><div class="muted">${d.expiry ? (expired ? "Revisa la data: " : "Data anotada: ") + safe(d.expiry) : "Sense data anotada"}</div><div class="toolbar"><button class="text-button" data-pantry-edit="${i}">Quantitat i data</button><button class="text-button" data-remove-pantry="${i}" aria-label="Eliminar ${safe(x)}">Eliminar</button></div></article>`;
      })
      .join("") ||
    '<div class="empty">El rebost és buit. Afegeix els ingredients que tens a casa.</div>';
}
$("#pantryForm").onsubmit = (e) => {
  e.preventDefault();
  for (const v of $("#pantryInput")
    .value.split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (!pantry.some((x) => canonical(x) === canonical(v))) pantry.push(v);
  }
  save("pantry", pantry);
  $("#pantryInput").value = "";
  pantryRender();
  render();
};
function meta(r) {
  return {
    ...(r.minutes ? { minutes: r.minutes } : {}),
    ...(r.servings ? { servings: r.servings } : {}),
    ...metadata[r.id],
  };
}
function vegetarian(r) {
  return ["vegetarian", "vegan"].includes(norm(r.category));
}
function card(r) {
  const s = score(r, pantry),
    m = meta(r),
    n = recipeNutrition(r, m),
    isSaved = saved.some((x) => x.id === r.id);
  return `<article class="card"><div class="food">${r.image ? `<img src="${safe(safeUrl(r.image))}" alt="${safe(r.name)}" loading="lazy" referrerpolicy="no-referrer">` : '<div class="food-placeholder">A taula.</div>'}<button class="heart" data-save="${safe(r.id)}" aria-label="${isSaved ? "Treure dels favorits" : "Desar recepta"}">${isSaved ? "♥" : "♡"}</button></div><div class="card-body"><span class="meta">${safe(r.category)} · ${safe(r.area)}</span><h3>${safe(r.name)}</h3><p class="meta">${m.minutes ? safe(m.minutes) + (metadata[r.id]?.minutes ? " min · anotat" : " min · font") : "Temps no indicat"}${m.difficulty ? " · " + safe(m.difficulty) : ""}</p><p class="desc">Tens ${s.have.length} de ${r.ingredients.length} ingredients${n?.protein != null ? ` · ${n.protein} g proteïna/ració` : ""}</p><div class="match-track" aria-hidden="true"><span style="width:${Math.round(s.ratio * 100)}%"></span></div>${searchIngredients.length ? `<p class="meta">Coincideixen ${score(r, searchIngredients).have.length} ingredients de cerca</p>` : ""}<div class="card-actions"><button class="secondary" data-recipe="${safe(r.id)}">Veure recepta</button><button class="orange" data-adapt="${safe(r.id)}">Adaptar</button></div></div></article>`;
}
function render() {
  let list = recipes.filter((r) => {
    const s = score(r, pantry),
      m = meta(r),
      match = $("#match").value,
      time = $("#timeFilter").value,
      diet = $("#dietFilter").value;
    if (
      (match === "some" && !s.have.length) ||
      (match === "full" && s.missing.length)
    )
      return false;
    if (time !== "all" && (!m.minutes || m.minutes > Number(time)))
      return false;
    if (
      (diet === "vegetarià" && !vegetarian(r)) ||
      (diet === "alta proteïna" &&
        !(m.highProtein || (recipeNutrition(r, m)?.protein ?? 0) >= 20))
    )
      return false;
    if (
      $("#difficultyFilter").value &&
      m.difficulty !== $("#difficultyFilter").value
    )
      return false;
    if ($("#categoryFilter").value && r.category !== $("#categoryFilter").value)
      return false;
    if (
      profile.avoid &&
      r.ingredients.some((i) => canonical(i.name) === canonical(profile.avoid))
    )
      return false;
    if (searchIngredients.length) {
      const hit = (x) =>
        r.ingredients.some((i) => canonical(i.name) === canonical(x));
      if (
        ($("#ingredientMode").value === "all" &&
          !searchIngredients.every(hit)) ||
        ($("#ingredientMode").value === "any" && !searchIngredients.some(hit))
      )
        return false;
    }
    return true;
  });
  const sort = $("#sort").value;
  list.sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name)
      : sort === "fast"
        ? (meta(a).minutes || Infinity) - (meta(b).minutes || Infinity)
        : sort === "easy"
          ? (["Fàcil", "Mitjana", "Difícil"].indexOf(meta(a).difficulty) + 1 ||
              99) -
            (["Fàcil", "Mitjana", "Difícil"].indexOf(meta(b).difficulty) + 1 ||
              99)
          : (score(b, searchIngredients).have.length -
              score(a, searchIngredients).have.length) *
              2 +
            score(b, pantry).ratio -
            score(a, pantry).ratio,
  );
  $("#resultCount").textContent = recipes.length
    ? `${list.length} de ${recipes.length} receptes`
    : "";
  $("#starter").classList.toggle(
    "hidden",
    recipes.length > 0 || links.length > 0,
  );
  $("#results").innerHTML =
    list.map(card).join("") ||
    (recipes.length
      ? '<div class="empty">No hi ha receptes amb aquests filtres. Prova de relaxar-los.</div>'
      : "");
  $("#links").innerHTML = links
    .map(
      (x) =>
        `<p><a class="source" href="${safe(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${safe(x.title)} ↗</a><br><span class="muted">${safe(x.description)}</span></p>`,
    )
    .join("");
  $("#webLinks").classList.toggle("hidden", !links.length);
  renderSaved();
}
function renderSaved() {
  $("#savedGrid").innerHTML =
    saved.map(card).join("") ||
    '<div class="empty">Prem el cor d’una recepta per guardar-la.</div>';
  const old = read("cookai3_legacySaved", []);
  $("#legacySaved").textContent = old.length
    ? `Conservem ${old.length} referències de favorits de l’antiga demo. Eren receptes de mostra i no es presenten com a receptes reals. Pots tornar a cercar aquests plats i guardar-ne una font real.`
    : "";
}
async function search(q, ingredients = []) {
  tab("explore");
  controller?.abort();
  controller = new AbortController();
  const id = ++requestId;
  recipes = [];
  links = [];
  searchIngredients = ingredients;
  const externalSearch = $("#externalSearch");
  const webTerms = [q, ...ingredients, "recepta"].filter(Boolean).join(" ");
  $("#externalSearchLink").href =
    "https://search.brave.com/search?" + new URLSearchParams({ q: webTerms });
  externalSearch.classList.add("hidden");
  render();
  $("#status").textContent = "Buscant receptes reals…";
  try {
    const response = await fetch(
      "/api/search?" +
        new URLSearchParams({ q, ingredients: ingredients.join(",") }),
      { signal: controller.signal },
    );
    const data = await response.json();
    if (id !== requestId) return;
    if (!response.ok)
      throw Error(data.error || "No s’ha pogut completar la cerca");
    recipes = data.recipes || [];
    links = (data.links || []).filter((x) => !x.recipe);
    const categories = [
      ...new Set(recipes.map((r) => r.category).filter(Boolean)),
    ].sort();
    $("#categoryFilter").innerHTML =
      '<option value="">Totes les categories</option>' +
      categories
        .map((c) => `<option value="${safe(c)}">${safe(c)}</option>`)
        .join("");
    const recipeCount = recipes.length;
    const linkCount = links.length;
    const catalogStatus = recipeCount
      ? `${recipeCount} ${recipeCount === 1 ? "recepta al catàleg" : "receptes al catàleg"}.`
      : "No hem trobat cap recepta al catàleg per a aquesta cerca.";
    const linksStatus = linkCount
      ? ` ${linkCount} ${linkCount === 1 ? "recepta disponible a la web original." : "receptes disponibles a les webs originals."}`
      : "";
    $("#status").textContent =
      catalogStatus + linksStatus + (data.warning ? " " + data.warning : "");
    externalSearch.classList.toggle("hidden", recipeCount > 0);
    render();
  } catch (e) {
    if (e.name === "AbortError" || id !== requestId) return;
    $("#status").textContent = "No s’ha pogut completar la cerca: " + e.message;
    externalSearch.classList.remove("hidden");
  }
}
$("#searchForm").onsubmit = (e) => {
  e.preventDefault();
  const q = $("#query").value.trim(),
    ingredients = $("#filterIngredients")
      .value.split(/[,;]/)
      .map((x) => x.trim())
      .filter(Boolean);
  if (q || ingredients.length) search(q, ingredients);
  else $("#status").textContent = "Escriu una recepta o algun ingredient.";
};
// Suggestions use pantry terms to retrieve candidates, then rank with the full pantry.
async function pantrySearch() {
  if (!pantry.length) {
    tab("pantry");
    $("#pantryInput").focus();
    return;
  }
  $("#query").value = "";
  $("#filterIngredients").value = pantry.join(", ");
  $("#ingredientMode").value = "any";
  await search("", pantry);
}
$("#suggest").onclick = pantrySearch;
$("#suggestHero").onclick = pantrySearch;
for (const id of [
  "match",
  "sort",
  "timeFilter",
  "dietFilter",
  "ingredientMode",
  "difficultyFilter",
  "categoryFilter",
])
  $("#" + id).onchange = render;
function shopRender() {
  $("#shopList").innerHTML =
    shopping
      .map(
        (x, i) =>
          `<div class="shopping-line"><input type="checkbox" aria-label="Marcar ${safe(x.name)} com comprat" data-bought="${i}" ${x.bought ? "checked" : ""}><span style="flex:1;${x.bought ? "text-decoration:line-through;opacity:.5" : ""}">${safe(x.name)} ${safe(x.amount)}</span><button class="secondary" data-edit="${i}">Editar</button><button class="secondary" data-delete="${i}">Eliminar</button></div>`,
      )
      .join("") || '<p class="muted">Encara no tens productes.</p>';
}
$("#shopForm").onsubmit = (e) => {
  e.preventDefault();
  const name = $("#shopName").value.trim(),
    amount = $("#shopAmount").value.trim();
  if (!name) return;
  shopping.push({ name, amount, bought: false });
  save("shopping", shopping);
  e.target.reset();
  shopRender();
};
$("#clearBought").onclick = () => {
  shopping = shopping.filter((x) => !x.bought);
  save("shopping", shopping);
  shopRender();
};
function openModal(html) {
  $("#detailContent").innerHTML = html;
  if (!$("#detail").open) $("#detail").showModal();
}
const substitutions = {
  cream: ["llet evaporada", "crema vegetal per cuinar"],
  parmesan: ["formatge curat ratllat"],
  spinach: ["bledes"],
  onion: ["porro"],
  chicken: ["tofu (canvia el temps de cocció)"],
  rice: ["quinoa (canvia líquid i temps)"],
};
function openRecipe(id, adapt = false) {
  const r = allRecipes().find((x) => x.id === id);
  if (!r) return;
  activeRecipe = r;
  factor = 1;
  const m = meta(r),
    s = score(r, pantry);
  if (adapt) {
    openModal(
      `<div class="eyebrow">ADAPTACIÓ LOCAL</div><h2>${safe(r.name)}</h2><p class="muted">Comparem amb la teva despensa. Les substitucions són orientatives i no verifiquen al·lèrgies ni garanteixen el mateix resultat.</p><h3>Ingredients que et falten</h3>${s.missing.map((i) => `<div class="substitution"><strong>${safe(i.amount)} ${safe(i.name)}</strong>${substitutions[canonical(i.name)] ? "<p>Alternatives orientatives: " + safe(substitutions[canonical(i.name)].join(" · ")) + "</p>" : ""}<button class="secondary" data-add-ingredient="${safe(i.name)}" data-amount="${safe(i.amount)}">Afegir a compra</button></div>`).join("") || "<p>Ja tens tots els ingredients indicats.</p>"}<p><button class="primary" data-recipe="${safe(id)}">Veure recepta</button> <button class="secondary" data-cook="0">Començar a cuinar</button></p>`,
    );
    return;
  }
  openModal(
    `<div class="eyebrow">${safe(r.sourceLabel || "THEMEALDB")}</div><h2>${safe(r.name)}</h2><p>${safe(r.category)} · ${safe(r.area)}</p><details><summary>Les meves dades: temps, dificultat i racions</summary><p class="muted">Completa les dades que falten a la font. Les teves anotacions es desen només en aquest dispositiu.</p><form id="recipeMeta"><label>Minuts<input class="field" id="recipeMinutes" type="number" min="1" max="1440" value="${safe(m.minutes || "")}"></label><label>Dificultat<select class="field" id="recipeDifficulty"><option value="">No indicada</option>${["Fàcil", "Mitjana", "Difícil"].map((v) => `<option ${m.difficulty === v ? "selected" : ""}>${v}</option>`).join("")}</select></label><label>Racions originals<input class="field" id="recipeServings" type="number" min="1" max="100" value="${safe(m.servings || "")}"></label><label><input id="recipeProtein" type="checkbox" ${m.highProtein ? "checked" : ""}> La marco com a alta en proteïna</label><button class="secondary">Desar dades</button><span id="metaStatus" role="status"></span></form></details><h3>Quantitats</h3>${m.servings ? `<label>Racions <input class="field" id="servings" type="number" min="1" max="100" value="${m.servings}"></label>` : '<p class="muted">Racions originals desconegudes. Pots multiplicar la recepta o indicar-ne les racions a «Les meves dades».</p><label>Quantitat<select class="field" id="multiplier"><option value="0.5">Mitja recepta ×0,5</option><option value="1" selected>Original ×1</option><option value="2">Doble ×2</option><option value="3">Triple ×3</option></select></label>'}<ul id="ingredientList" class="list"></ul><h3>Preparació</h3><p class="recipe-text">${safe(r.instructions)}</p><p><a class="source" href="${safe(safeUrl(r.source))}" target="_blank" rel="noopener noreferrer">Font original ↗</a>${r.video ? ` · <a class="source" href="${safe(safeUrl(r.video))}" target="_blank" rel="noopener noreferrer">Vídeo ↗</a>` : ""}</p><div class="toolbar"><button class="secondary" data-adapt="${safe(id)}">Adaptar</button><button class="primary" data-cook="0">Començar a cuinar</button></div>`,
  );
  renderIngredients();
  recipeExtras(r);
  $("#recipeMeta").onsubmit = (e) => {
    e.preventDefault();
    metadata[id] = {
      ...metadata[id],
      minutes: Number($("#recipeMinutes").value) || null,
      difficulty: $("#recipeDifficulty").value,
      servings: Number($("#recipeServings").value) || null,
      highProtein: $("#recipeProtein").checked,
    };
    save("metadata", metadata);
    render();
    openRecipe(id);
    $("#metaStatus").textContent = " Dades desades";
  };
}
function renderIngredients() {
  if (!activeRecipe || !$("#ingredientList")) return;
  const s = score(activeRecipe, pantry);
  $("#ingredientList").innerHTML = activeRecipe.ingredients
    .map(
      (i) =>
        `<li>${safe(scaleAmount(i.amount, factor))} ${safe(i.name)} ${s.have.includes(i) ? "✓" : `<button class="secondary" data-add-ingredient="${safe(i.name)}" data-amount="${safe(scaleAmount(i.amount, factor))}">Afegir a compra</button>`}</li>`,
    )
    .join("");
}
function cook(index = 0) {
  const r = activeRecipe;
  if (!r) return;
  const steps = r.instructions
    .split(/\r?\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!steps.length) {
    openModal("<p>La font no inclou instruccions.</p>");
    return;
  }
  index = Math.max(0, Math.min(index, steps.length - 1));
  openModal(
    `<div class="step-count">PAS ${index + 1} DE ${steps.length}</div><h2>${safe(r.name)}</h2><p class="muted">Paràgrafs originals de la font, sense generar passos nous.</p><div class="step">${safe(steps[index])}</div><div class="modal-actions"><button class="secondary" data-cook="${index - 1}" ${index === 0 ? "disabled" : ""}>← Anterior</button>${index === steps.length - 1 ? '<button class="primary" id="finishCooking">Acabar</button>' : `<button class="primary" data-cook="${index + 1}">Següent →</button>`}</div><form id="timerForm"><p><label>Temporitzador (minuts)<input class="field" id="timerMinutes" type="number" min="0.1" max="1440" step="0.1" required></label><button class="secondary">Inicia</button></p></form><button class="secondary" data-recipe="${safe(r.id)}">Tornar a la recepta</button>`,
  );
  $("#timerForm").onsubmit = (e) => {
    e.preventDefault();
    timerEnd = Date.now() + Number($("#timerMinutes").value) * 60000;
    save("timerEnd", timerEnd);
    updateTimer();
  };
  $("#finishCooking")?.addEventListener("click", () => {
    $("#detail").close();
  });
}
function updateTimer() {
  const bar = $("#timerBar");
  bar.classList.toggle("hidden", !timerEnd);
  if (!timerEnd) return;
  const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  $("#timerText").textContent = left
    ? `Temporitzador ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
    : "El temporitzador ha acabat!";
  $("#stopTimer").textContent = left
    ? "Cancel·lar temporitzador"
    : "Tancar avís";
}
setInterval(updateTimer, 500);
$("#stopTimer").onclick = () => {
  timerEnd = 0;
  save("timerEnd", 0);
  updateTimer();
};
$("#profileName").value = profile.name || "";
$("#profileDiet").value = profile.diet || "cap";
$("#profileAvoid").value = profile.avoid || "";
$("#dietFilter").value = profile.diet === "cap" ? "all" : profile.diet;
$("#profileForm").onsubmit = (e) => {
  e.preventDefault();
  profile = {
    name: $("#profileName").value.trim(),
    diet: $("#profileDiet").value,
    avoid: $("#profileAvoid").value.trim(),
  };
  save("profile", profile);
  $("#dietFilter").value = profile.diet === "cap" ? "all" : profile.diet;
  render();
  $("#profileStatus").textContent = " Preferències desades";
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.query) {
    $("#query").value = b.dataset.query;
    $("#filterIngredients").value = "";
    search(b.dataset.query);
  }
  if (b.dataset.removePantry !== undefined) {
    pantry.splice(+b.dataset.removePantry, 1);
    save("pantry", pantry);
    pantryRender();
    render();
  }
  if (b.dataset.delete !== undefined) {
    shopping.splice(+b.dataset.delete, 1);
    save("shopping", shopping);
    shopRender();
  }
  if (b.dataset.edit !== undefined) {
    const x = shopping[+b.dataset.edit],
      name = prompt("Producte", x.name);
    if (name === null || !name.trim()) return;
    const amount = prompt("Quantitat", x.amount || "");
    if (amount === null) return;
    Object.assign(x, { name: name.trim(), amount: amount.trim() });
    save("shopping", shopping);
    shopRender();
  }
  if (b.dataset.save) {
    const id = b.dataset.save,
      r = allRecipes().find((x) => x.id === id);
    saved = saved.some((x) => x.id === id)
      ? saved.filter((x) => x.id !== id)
      : [...saved, r];
    save("saved", saved);
    render();
  }
  if (b.dataset.recipe) openRecipe(b.dataset.recipe);
  if (b.dataset.adapt) openRecipe(b.dataset.adapt, true);
  if (b.dataset.cook !== undefined) cook(+b.dataset.cook);
  if (b.dataset.addIngredient) {
    shopping.push({
      name: b.dataset.addIngredient,
      amount: b.dataset.amount || "",
      bought: false,
    });
    save("shopping", shopping);
    shopRender();
    b.textContent = "Afegit ✓";
    b.disabled = true;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.bought !== undefined) {
    shopping[+e.target.dataset.bought].bought = e.target.checked;
    save("shopping", shopping);
    shopRender();
  }
  if (e.target.id === "servings" || e.target.id === "multiplier") {
    const value = Number(e.target.value);
    if (value <= 0 || !Number.isFinite(value)) return;
    factor =
      e.target.id === "servings" ? value / meta(activeRecipe).servings : value;
    renderIngredients();
  }
});
$("#closeDetail").onclick = () => $("#detail").close();
pantryRender();
shopRender();
renderSaved();
updateTimer();

// Weekly planning, nutrition and data portability extend the original cookai3 storage.
const meals = { breakfast: "Esmorzar", lunch: "Dinar", dinner: "Sopar" };
function renderPlan() {
  const dates = weekDays(localDay(), weekOffset),
    entries = plan.filter((e) => dates.includes(e.date));
  $("#weekLabel").textContent =
    new Date(dates[0] + "T12:00").toLocaleDateString("ca-ES", {
      day: "numeric",
      month: "short",
    }) +
    " — " +
    new Date(dates[6] + "T12:00").toLocaleDateString("ca-ES", {
      day: "numeric",
      month: "short",
    });
  $("#weekGrid").innerHTML = dates
    .map(
      (date) =>
        `<div class="day-row"><div class="day-name">${safe(new Date(date + "T12:00").toLocaleDateString("ca-ES", { weekday: "short" }))}<strong>${Number(date.slice(-2))}</strong></div>${Object.entries(
          meals,
        )
          .map(
            ([key, name]) =>
              `<div class="meal-slot"><span class="meal-label">${name}</span>${
                entries
                  .filter((e) => e.date === date && e.meal === key)
                  .map(
                    (e) =>
                      `<button class="meal-name" data-recipe="${safe(e.recipe.id)}">${safe(e.recipe.name)}</button><div class="meal-servings">${e.servings} racions${!meta(e.recipe).servings ? " · base per confirmar" : ""}</div><button class="text-button" data-plan-edit="${safe(e.id)}">Editar</button> <button class="text-button" data-plan-remove="${safe(e.id)}">Treure</button>`,
                  )
                  .join("") ||
                `<button class="text-button" data-plan-pick="${date}|${key}">+ Afegir</button>`
              }</div>`,
          )
          .join("")}</div>`,
    )
    .join("");
  const totals = planTotals(entries, metadata);
  $("#planSummary").innerHTML = totals.known
    ? ["kcal", "protein", "carbs", "fat"]
        .map(
          (key, i) =>
            `<div class="nutrition-tile"><strong>${totals.coverage[key] ? Math.round(totals[key]) + (key === "kcal" ? "" : " g") : "—"}</strong><span>${["kcal", "proteïna", "hidrats", "greixos"][i]} · ${totals.coverage[key]}/${totals.count}</span></div>`,
        )
        .join("") +
      `<p class="nutrition-note">Suma de racions planificades de ${totals.known}/${totals.count} àpats amb dades, no consum personal. Pot ser incompleta i incloure estimacions manuals.</p>`
    : '<p class="nutrition-note">Sense totals nutricionals: afegeix dades per ració a les receptes que coneguis. No inventem valors.</p>';
}
function planForm(r, entry) {
  const target = entry || {},
    base = meta(r).servings;
  openModal(
    `<div class="eyebrow">PLANIFICA UN BON ÀPAT</div><h2>${safe(r.name)}</h2><form id="addPlanForm"><label>Dia<input id="planDate" type="date" required value="${safe(target.date || localDay())}"></label><label>Àpat<select id="planMeal">${Object.entries(
      meals,
    )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${k === (target.meal || "lunch") ? "selected" : ""}>${v}</option>`,
      )
      .join(
        "",
      )}</select></label><label>Racions<input id="planServings" type="number" min="1" max="100" step="1" required value="${target.servings || base || 1}"></label>${!base ? '<p class="notice">La font no indica les racions originals. La compra conservarà les quantitats de la recepta base; comprova-les abans de comprar o anota les racions originals a la fitxa.</p>' : ""}<p><button class="primary">Desar al planificador</button></p></form>`,
  );
  $("#addPlanForm").onsubmit = (e) => {
    e.preventDefault();
    const item = {
      id: target.id || crypto.randomUUID(),
      recipe: r,
      date: $("#planDate").value,
      meal: $("#planMeal").value,
      servings: Number($("#planServings").value),
    };
    if (target.id) plan = plan.filter((x) => x.id !== target.id);
    plan.push(item);
    save("plan", plan);
    $("#detail").close();
    tab("planner");
    renderPlan();
    $("#planStatus").textContent = "Àpat desat.";
  };
}
function recipeExtras(r) {
  const n = recipeNutrition(r, meta(r));
  const html = `<section class="panel"><div class="eyebrow">CUINAR AVUI. PLANIFICAR DEMÀ.</div><h3>Fes-li lloc a la setmana</h3><button class="primary" data-plan-recipe="${safe(r.id)}">Afegir al planificador</button></section><section><h3>Nutrició per ració</h3>${n ? `<div class="nutrition-strip">${["kcal", "protein", "carbs", "fat"].map((k, i) => `<div class="nutrition-tile"><strong>${n[k] ?? "—"}${k !== "kcal" && n[k] != null ? " g" : ""}</strong><span>${["kcal", "proteïna", "hidrats", "greixos"][i]}</span></div>`).join("")}</div><p class="muted">${n.origin === "manual" ? "Estimació manual, introduïda per tu." : "Dades declarades per la font."} ${safe(n.source)}</p>` : '<p class="muted">La font no aporta dades nutricionals verificables. No calculem calories a partir de quantitats desconegudes.</p>'}<details><summary>Anotar una estimació nutricional</summary><form id="nutritionForm"><p class="muted">Valors per una ració. Anota la font o el mètode utilitzat. No és assessorament dietètic.</p>${["kcal", "protein", "carbs", "fat"].map((k, i) => `<label>${["Calories (kcal)", "Proteïna (g)", "Hidrats (g)", "Greixos (g)"][i]}<input id="nut_${k}" type="number" min="0" max="${k === "kcal" ? 10000 : 1000}" step="0.1" value="${n?.[k] ?? ""}"></label>`).join("")}<label>Font o mètode<input id="nutSource" maxlength="200" required placeholder="Etiqueta, càlcul propi…" value="${safe(n?.source || "")}"></label><p><button class="secondary">Desar estimació</button> <button type="button" id="removeNutrition" class="text-button">Eliminar anotació</button></p><p id="nutritionStatus" role="status"></p></form></details></section><section id="recipeProducts"></section>`;
  $("#detailContent").insertAdjacentHTML("beforeend", html);
  $("#nutritionForm").onsubmit = (e) => {
    e.preventDefault();
    const fields = ["kcal", "protein", "carbs", "fat"],
      values = Object.fromEntries(
        fields.map((k) => [
          k,
          $("#nut_" + k).value === "" ? null : Number($("#nut_" + k).value),
        ]),
      );
    if (fields.every((k) => values[k] === null)) {
      $("#nutritionStatus").textContent = "Introdueix almenys un valor.";
      return;
    }
    metadata[r.id] = {
      ...metadata[r.id],
      nutrition: {
        ...values,
        source: $("#nutSource").value.trim(),
        origin: "manual",
      },
    };
    save("metadata", metadata);
    render();
    openRecipe(r.id);
  };
  $("#removeNutrition").onclick = () => {
    if (metadata[r.id]) delete metadata[r.id].nutrition;
    save("metadata", metadata);
    render();
    openRecipe(r.id);
  };
  const relevant = relevantProducts(products, r);
  if (relevant.length)
    $("#recipeProducts").innerHTML =
      '<h3>Estris de Lumelvi per a aquest plat</h3><p class="muted">Productes de la nostra botiga. Preu i disponibilitat definitius a Shopify.</p>' +
      relevant
        .map(
          (p) =>
            `<article class="product-card"><img loading="lazy" src="${safe(safeUrl(p.featuredImage.url))}" alt="${safe(p.featuredImage.altText || p.title)}"><div><a href="${safe(attributedUrl(p.onlineStoreUrl, "recipe-tools"))}" target="_blank" rel="noopener noreferrer">${safe(p.title)} ↗</a><p>Des de ${safe(p.priceRange.minVariantPrice.amount)} ${safe(p.priceRange.minVariantPrice.currencyCode)} · Disponible</p></div></article>`,
        )
        .join("");
}
function pantryEdit(index) {
  const name = pantry[index],
    d = pantryDetails[canonical(name)] || {};
  openModal(
    `<h2>${safe(name)}</h2><form id="pantryDetailsForm"><label>Quantitat o nota<input id="pantryAmount" maxlength="120" value="${safe(d.amount || "")}" placeholder="500 g, 3 unitats…"></label><label>Data de consum o caducitat<input type="date" id="pantryExpiry" value="${safe(d.expiry || "")}"></label><p class="muted">Comprova sempre l’etiqueta. La data és un recordatori teu.</p><button class="primary">Desar</button></form>`,
  );
  $("#pantryDetailsForm").onsubmit = (e) => {
    e.preventDefault();
    pantryDetails[canonical(name)] = {
      amount: $("#pantryAmount").value.trim(),
      expiry: $("#pantryExpiry").value,
    };
    save("pantryDetails", pantryDetails);
    pantryRender();
    $("#detail").close();
  };
}
$("#prevWeek").onclick = () => {
  weekOffset--;
  renderPlan();
};
$("#nextWeek").onclick = () => {
  weekOffset++;
  renderPlan();
};
$("#thisWeek").onclick = () => {
  weekOffset = 0;
  renderPlan();
};
$("#planShop").onclick = () => {
  const dates = weekDays(localDay(), weekOffset),
    entries = plan.filter((e) => dates.includes(e.date));
  if (!entries.length) {
    $("#planStatus").textContent =
      "Afegeix algun àpat a aquesta setmana primer.";
    return;
  }
  const additions = shoppingFromPlan(entries, pantry, metadata, shopping);
  shopping.push(...additions);
  save("shopping", shopping);
  shopRender();
  $("#planStatus").textContent =
    `${additions.length} ingredients afegits. Les entrades idèntiques del planificador no es dupliquen.`;
  if (additions.length) tab("shopping");
};
$("#copyShopping").onclick = async () => {
  const text = shopping
    .filter((x) => !x.bought)
    .map((x) => `☐ ${x.name} ${x.amount || ""}`)
    .join("\n");
  try {
    await navigator.clipboard.writeText(text);
    $("#copyShopping").textContent = "Copiada ✓";
  } catch {
    openModal(
      '<h2>La teva llista</h2><p>Selecciona i copia aquest text:</p><pre class="recipe-text">' +
        safe(text) +
        "</pre>",
    );
  }
};
$("#resetFilters").onclick = () => {
  for (const id of ["match", "timeFilter", "dietFilter"])
    $("#" + id).value = "all";
  $("#sort").value = "match";
  $("#difficultyFilter").value = "";
  $("#categoryFilter").value = "";
  $("#ingredientMode").value = "rank";
  render();
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.planRecipe) {
    const r = allRecipes().find((x) => x.id === b.dataset.planRecipe);
    if (r) planForm(r);
  }
  if (b.dataset.planEdit) {
    const entry = plan.find((x) => x.id === b.dataset.planEdit);
    if (entry) planForm(entry.recipe, entry);
  }
  if (b.dataset.planRemove) {
    plan = plan.filter((x) => x.id !== b.dataset.planRemove);
    save("plan", plan);
    renderPlan();
  }
  if (b.dataset.pantryEdit !== undefined) pantryEdit(+b.dataset.pantryEdit);
  if (b.dataset.planPick) {
    const [date, meal] = b.dataset.planPick.split("|"),
      list = allRecipes();
    openModal(
      `<h2>Escull una recepta</h2><p class="muted">Receptes cercades o favorites. Si encara no en tens, busca’n una i desa-la.</p>${list.map((r) => `<p><button class="secondary" data-pick-recipe="${safe(r.id)}" data-pick-date="${date}" data-pick-meal="${meal}">${safe(r.name)}</button></p>`).join("")}<button class="primary" id="goExplore">Buscar receptes</button>`,
    );
    $("#goExplore").onclick = () => {
      $("#detail").close();
      tab("explore");
      $("#query").focus();
    };
  }
  if (b.dataset.pickRecipe) {
    const r = allRecipes().find((x) => x.id === b.dataset.pickRecipe);
    if (r) planForm(r, { date: b.dataset.pickDate, meal: b.dataset.pickMeal });
  }
});
$("#exportData").onclick = () => {
  const payload = {
      app: "CookAI",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { pantry, shopping, saved, profile, metadata, plan, pantryDetails },
    },
    url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "CookAI-copia-" + localDay() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("#backupStatus").textContent =
    "Còpia exportada. Desa-la en un lloc privat.";
};
$("#importData").onchange = async (e) => {
  try {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) throw Error("La còpia supera els 8 MB.");
    const d = validateBackup(JSON.parse(await file.text()));
    if (
      !confirm(
        "Vols combinar aquesta còpia amb les dades actuals? No eliminarem les dades existents.",
      )
    )
      return;
    pantry = [
      ...new Map(
        [...pantry, ...d.pantry].map((x) => [canonical(x), x]),
      ).values(),
    ];
    shopping = [
      ...new Map(
        [...shopping, ...d.shopping].map((x) => [
          JSON.stringify([x.name, x.amount, !!x.bought]),
          x,
        ]),
      ).values(),
    ];
    saved = [...new Map([...saved, ...d.saved].map((x) => [x.id, x])).values()];
    plan = [...new Map([...plan, ...d.plan].map((x) => [x.id, x])).values()];
    metadata = { ...d.metadata, ...metadata };
    pantryDetails = { ...d.pantryDetails, ...pantryDetails };
    for (const [key, value] of Object.entries({
      pantry,
      shopping,
      saved,
      plan,
      metadata,
      pantryDetails,
    }))
      save(key, value);
    pantryRender();
    shopRender();
    render();
    renderPlan();
    $("#backupStatus").textContent =
      "Còpia combinada. Les preferències actuals es conserven.";
  } catch (error) {
    $("#backupStatus").textContent = "No s’ha importat: " + error.message;
  } finally {
    e.target.value = "";
  }
};
let theme = read("cookai3_theme", null);
if (theme) document.documentElement.dataset.theme = theme;
$("#themeToggle").onclick = () => {
  theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  save("theme", theme);
  $("#themeToggle").setAttribute(
    "aria-label",
    theme === "dark" ? "Activar tema clar" : "Activar tema fosc",
  );
};
let installPrompt;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $("#installApp").classList.remove("hidden");
});
$("#installApp").onclick = async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  $("#installApp").classList.add("hidden");
};
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
fetch("/api/products")
  .then((r) => (r.ok ? r.json() : { products: [] }))
  .then((data) => {
    products = data.products || [];
  })
  .catch(() => {});
const initialTab = location.hash.slice(1);
if (["planner", "pantry", "saved", "shopping", "profile"].includes(initialTab))
  tab(initialTab);
