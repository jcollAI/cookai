import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import * as ingredients from "../lib/ingredients.js";
import * as planning from "../lib/planning.js";
import * as commerce from "../lib/commerce.js";
import { safeUrl } from "../lib/recipe-schema.js";
const fixture = {
  id: "fixture-1",
  name: "Recepta exclusiva de prova",
  category: "Vegetarian",
  area: "Test",
  image: "",
  source: "https://example.org/test",
  ingredients: [
    { name: "Rice", amount: "200 g" },
    { name: "Eggs", amount: "2" },
  ],
  instructions: "Pas de prova 1.\n\nPas de prova 2.",
};
async function setup(existing = {}) {
  const w = new Window({
    url: "http://localhost:3000",
    settings: {
      enableJavaScriptEvaluation: true,
      disableCSSFileLoading: true,
      disableJavaScriptFileLoading: true,
    },
  });
  w.document.write(
    (await readFile(new URL("../index.html", import.meta.url), "utf8")).replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/g,
      "",
    ),
  );
  for (const [k, v] of Object.entries(existing))
    w.localStorage.setItem(k, JSON.stringify(v));
  Object.assign(w, ingredients, planning, commerce, { safeUrl });
  w.fetch = async (url) => ({
    ok: true,
    json: async () =>
      String(url).startsWith("/api/products")
        ? { products: [] }
        : {
            recipes: [structuredClone(fixture)],
            links: [],
            braveStatus: "not_configured",
          },
  });
  w.eval(
    (await readFile(new URL("../app.js", import.meta.url), "utf8")).replace(
      /^import [\s\S]*?from ["\'][^"\']+["\'];\s*/gm,
      "",
    ),
  );
  return w;
}
function submit(w, id) {
  w.document
    .querySelector(id)
    .dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
}
const flush = () => new Promise((r) => setTimeout(r, 15));
test("full UI flow preserves legacy data, plans a recipe, scales servings and generates idempotent shopping", async () => {
  const w = await setup({ cookai2_pantry: ["ous"] });
  try {
    const d = w.document;
    assert.match(d.querySelector("#pantryList").textContent, /ous/);
    d.querySelector("#query").value = "rice";
    submit(w, "#searchForm");
    await flush();
    assert.equal(d.querySelectorAll("#results .card").length, 1);
    d.querySelector("#results [data-save]").click();
    assert.equal(JSON.parse(w.localStorage.getItem("cookai3_saved")).length, 1);
    d.querySelector("#results [data-recipe]").click();
    assert.match(
      d.querySelector("#detailContent").textContent,
      /Nutrició per ració/,
    );
    d.querySelector("#recipeServings").value = "2";
    submit(w, "#recipeMeta");
    d.querySelector("#servings").value = "4";
    d.querySelector("#servings").dispatchEvent(
      new w.Event("change", { bubbles: true }),
    );
    assert.match(d.querySelector("#ingredientList").textContent, /400 g/);
    d.querySelector("#nut_kcal").value = "400";
    d.querySelector("#nut_protein").value = "22";
    d.querySelector("#nutSource").value = "Dades de prova";
    submit(w, "#nutritionForm");
    assert.match(
      d.querySelector("#detailContent").textContent,
      /Estimació manual/,
    );
    d.querySelector("[data-plan-recipe]").click();
    d.querySelector("#planServings").value = "4";
    submit(w, "#addPlanForm");
    assert.equal(JSON.parse(w.localStorage.getItem("cookai3_plan")).length, 1);
    assert.match(
      d.querySelector("#weekGrid").textContent,
      /Recepta exclusiva de prova/,
    );
    assert.match(d.querySelector("#planSummary").textContent, /1600/);
    d.querySelector("#planShop").click();
    assert.equal(
      JSON.parse(w.localStorage.getItem("cookai3_shopping")).length,
      1,
    );
    assert.equal(
      JSON.parse(w.localStorage.getItem("cookai3_shopping"))[0].amount,
      "400 g",
    );
    d.querySelector("#planShop").click();
    assert.equal(
      JSON.parse(w.localStorage.getItem("cookai3_shopping")).length,
      1,
    );
    d.querySelector("#shopName").value = "Sabó";
    d.querySelector("#shopAmount").value = "1";
    submit(w, "#shopForm");
    assert.equal(
      JSON.parse(w.localStorage.getItem("cookai3_shopping")).length,
      2,
    );
    d.querySelector('[data-bought="1"]').click();
    d.querySelector("#clearBought").click();
    assert.equal(
      JSON.parse(w.localStorage.getItem("cookai3_shopping")).length,
      1,
    );
    d.querySelector("#themeToggle").click();
    assert.equal(d.documentElement.dataset.theme, "dark");
  } finally {
    await w.happyDOM.abort();
    w.close();
  }
});
test("existing v3 data is not overwritten by migration; failures do not create recipes", async () => {
  const w = await setup({ cookai3_pantry: ["arròs"], cookai2_pantry: ["ous"] });
  try {
    assert.deepEqual(JSON.parse(w.localStorage.getItem("cookai3_pantry")), [
      "arròs",
    ]);
    w.fetch = async () => {
      throw Error("Connexió interrompuda");
    };
    w.document.querySelector("#query").value = "plat";
    submit(w, "#searchForm");
    await flush();
    assert.match(
      w.document.querySelector("#status").textContent,
      /Connexió interrompuda/,
    );
    assert.equal(w.document.querySelectorAll("#results .card").length, 0);
  } finally {
    await w.happyDOM.abort();
    w.close();
  }
});

test("free-form ingredients rank by default and the all-ingredients filter can be reset", async () => {
  const w = await setup();
  try {
    const d = w.document;
    d.querySelector("#filterIngredients").value = "arròs, tàperes pròpies";
    submit(w, "#searchForm");
    await flush();
    assert.equal(d.querySelectorAll("#results .card").length, 1);
    assert.ok(
      !d.querySelector("#requireAllOption").classList.contains("hidden"),
    );
    assert.ok(d.querySelector("#timeOption").classList.contains("hidden"));
    d.querySelector("#requireAll").checked = true;
    d.querySelector("#requireAll").dispatchEvent(new w.Event("input"));
    assert.equal(d.querySelectorAll("#results .card").length, 0);
    d.querySelector("#resetFilters").click();
    assert.equal(d.querySelectorAll("#results .card").length, 1);
  } finally {
    await w.happyDOM.abort();
    w.close();
  }
});
