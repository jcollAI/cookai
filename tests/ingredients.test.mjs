import test from "node:test";
import assert from "node:assert/strict";
import {
  canonical,
  score,
  scaleAmount,
  translateQuery,
} from "../lib/ingredients.js";
test("Catalan and Spanish pantry terms match original API ingredients", () => {
  assert.equal(canonical("ARRÒS"), "rice");
  assert.equal(canonical("ous"), "egg");
  assert.equal(canonical("eggs"), "egg");
  assert.equal(translateQuery("lasanya"), "lasagna");
  assert.equal(
    score(
      { ingredients: [{ name: "Rice" }, { name: "Eggs" }, { name: "Milk" }] },
      ["arròs", "ous"],
    ).have.length,
    2,
  );
});
test("quantity scaling handles fractions and does not turn ranges into misleading quantities", () => {
  assert.equal(scaleAmount("1/2 cup", 2), "1 cup");
  assert.equal(scaleAmount("1 1/2 cups", 2), "3 cups");
  assert.equal(scaleAmount("½ tsp", 2), "1 tsp");
  assert.match(scaleAmount("2-3 cloves", 2), /manualment/);
  assert.match(scaleAmount("to taste", 2), /gust/);
});
