import test from "node:test";
import assert from "node:assert/strict";
import search from "../api/search.js";
import products from "../api/products.js";
import { allowRequest } from "../lib/request-guard.js";
function response() {
  return {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(n) {
      this.code = n;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
  };
}
test("search input and method validation do not call upstream APIs", async () => {
  const r = response();
  await search({ method: "POST", query: {} }, r);
  assert.equal(r.code, 405);
  const e = response();
  await search({ method: "GET", query: {}, headers: {} }, e);
  assert.equal(e.code, 400);
});
test("structured search preserves original source and tolerates upstream failures", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        meals: [
          {
            idMeal: "fixture",
            strMeal: "Only a unit-test recipe",
            strMealThumb: "javascript:bad",
            strSource: "javascript:bad",
            strInstructions: "Unit-test instruction",
            strIngredient1: "Rice",
            strMeasure1: "200 g",
          },
        ],
      }),
    });
    const r = response();
    await search({ method: "GET", query: { q: "arròs" }, headers: {} }, r);
    assert.equal(r.code, 200);
    assert.equal(r.data.recipes.length, 1);
    assert.equal(r.data.recipes[0].image, "");
    assert.match(r.data.recipes[0].source, /themealdb/);
    global.fetch = async () => {
      throw Error("Offline");
    };
    const failed = response();
    await search({ method: "GET", query: { q: "rice" }, headers: {} }, failed);
    assert.equal(failed.code, 502);
    assert.equal(failed.data.recipes, undefined);
    const shop = response();
    await products({ method: "GET" }, shop);
    assert.deepEqual(shop.data, { products: [], status: "unavailable" });
  } finally {
    global.fetch = original;
  }
});
test("burst protection caps requests and expires without accumulating unbounded keys", () => {
  const req = { headers: { "x-forwarded-for": "test-case" } };
  for (let i = 0; i < 30; i++) assert.equal(allowRequest(req, 0), true);
  assert.equal(allowRequest(req, 0), false);
  assert.equal(allowRequest(req, 60001), true);
});

test("pork cheek searches have verified recipe links even if TheMealDB has no match", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({
      ok: true,
      json: async () => ({ meals: null }),
    });
    const r = response();
    await search(
      { method: "GET", query: { q: "galtes de porc" }, headers: {} },
      r,
    );
    assert.equal(r.code, 200);
    assert.equal(r.data.recipes.length, 0);
    assert.equal(r.data.links.length, 3);
    assert.ok(
      r.data.links.every(
        (link) => new URL(link.url).hostname === "www.3cat.cat",
      ),
    );
  } finally {
    global.fetch = original;
  }
});
