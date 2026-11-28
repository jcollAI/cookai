import test from "node:test";
import assert from "node:assert/strict";
import {
  weekDays,
  shoppingFromPlan,
  planTotals,
  validateBackup,
} from "../lib/planning.js";
import { parseRecipeSchema } from "../lib/recipe-schema.js";
import {
  kitchenProducts,
  attributedUrl,
  relevantProducts,
} from "../lib/commerce.js";
const r = {
  id: "test",
  name: "Fixture for tests only",
  ingredients: [
    { name: "Rice", amount: "200 g" },
    { name: "Eggs", amount: "2" },
  ],
  instructions: "Test instructions",
  source: "https://example.org/recipe",
};
test("week calculations use local calendar days across month and year boundaries", () => {
  assert.deepEqual(weekDays("2026-11-28"), [
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-11-29",
  ]);
  assert.equal(weekDays("2027-01-01")[0], "2026-12-28");
});
test("plan shopping scales known servings, excludes pantry and is idempotent", () => {
  const entries = [{ id: "a", recipe: r, date: "2026-11-28", servings: 4 }];
  const list = shoppingFromPlan(entries, ["ous"], { test: { servings: 2 } });
  assert.equal(list.length, 1);
  assert.equal(list[0].amount, "400 g");
  assert.equal(
    shoppingFromPlan(entries, ["ous"], { test: { servings: 2 } }, list).length,
    0,
  );
  assert.match(shoppingFromPlan(entries, [], {})[0].amount, /desconegudes/);
});
test("nutrition never turns missing fields into invented values", () => {
  const t = planTotals(
    [
      { recipe: r, servings: 2 },
      { recipe: { ...r, id: "missing" }, servings: 1 },
    ],
    { test: { nutrition: { protein: 22, origin: "manual", source: "test" } } },
  );
  assert.equal(t.protein, 44);
  assert.equal(t.known, 1);
  assert.equal(t.coverage.kcal, 0);
  assert.equal(t.coverage.protein, 1);
});
test("reject malformed and foreign backups before mutation", () => {
  assert.throws(() => validateBackup({ app: "other" }));
  const backup = {
    app: "CookAI",
    version: 1,
    data: { pantry: ["ous"], shopping: [], saved: [r], plan: [] },
  };
  assert.equal(validateBackup(backup).pantry[0], "ous");
  assert.throws(() =>
    validateBackup({
      ...backup,
      data: {
        ...backup.data,
        saved: [{ ...r, source: "javascript:alert(1)" }],
      },
    }),
  );
});
test("structured web recipes require explicit ingredients and instructions, never snippets", () => {
  assert.equal(
    parseRecipeSchema({ name: "recipe" }, "https://example.org"),
    null,
  );
  const recipe = parseRecipeSchema(
    {
      name: "Recipe",
      recipeIngredient: ["200 g de pollastre"],
      recipeInstructions: [
        {
          "@type": "HowToSection",
          itemListElement: [{ text: "Step one" }, { text: "Step two" }],
        },
      ],
      totalTime: "PT1H20M",
    },
    "https://example.org",
  );
  assert.equal(recipe.minutes, 80);
  assert.equal(recipe.ingredients[0].name, "pollastre");
  assert.equal(recipe.ingredients[0].amount, "200 g");
  assert.equal(recipe.image, "");
  assert.match(recipe.instructions, /Step one\n\nStep two/);
});
test("commerce never displays unavailable/unpublished products or propagates sensitive context", async () => {
  let request;
  const data = await kitchenProducts(async (url, opts) => {
    request = opts;
    return {
      ok: true,
      json: async () => ({
        data: {
          products: {
            nodes: [
              { availableForSale: false },
              {
                availableForSale: true,
                onlineStoreUrl: "https://malicious.example",
                featuredImage: { url: "https://example.org/a" },
              },
              {
                id: "1",
                title: "Bàscula",
                availableForSale: true,
                onlineStoreUrl: "https://lumelvi.com/products/bascula",
                featuredImage: { url: "https://example.org/a" },
              },
            ],
          },
        },
      }),
    };
  });
  assert.equal(data.length, 1);
  assert.match(request.body, /tag:cuina/);
  assert.equal(attributedUrl("javascript:alert(1)"), "");
  assert.equal(
    new URL(attributedUrl(data[0].onlineStoreUrl)).searchParams.get(
      "utm_source",
    ),
    "cookai",
  );
  assert.equal(
    relevantProducts(data, { category: "Salad", instructions: "" }).length,
    0,
  );
  await assert.rejects(() =>
    kitchenProducts(async () => ({
      ok: true,
      json: async () => ({ errors: [{ message: "Locked" }] }),
    })),
  );
});
