import { parseIngredientLine } from "./ingredients.js";
// Read only explicitly supplied schema.org Recipe data. No generated ingredients or nutrition.
export function safeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
}
const text = (v) =>
  typeof v === "string" ? v.replace(/<[^>]*>/g, "").slice(0, 30000) : "";
export function parseRecipeSchema(data, source) {
  if (!data || !safeUrl(source)) return null;
  const ingredients = data.recipeIngredient;
  if (
    !Array.isArray(ingredients) ||
    !ingredients.length ||
    !ingredients.every((x) => typeof x === "string")
  )
    return null;
  const steps = (v) =>
    Array.isArray(v)
      ? v.flatMap(steps)
      : typeof v === "string"
        ? [text(v)]
        : v?.itemListElement
          ? steps(v.itemListElement)
          : v?.text
            ? [text(v.text)]
            : [];
  const instructions = steps(data.recipeInstructions).join("\n\n");
  if (!instructions || !text(data.name)) return null;
  const time = (v) => {
    const m = String(v || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/);
    return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null;
  };
  const yieldValue = Array.isArray(data.recipeYield)
    ? data.recipeYield[0]
    : data.recipeYield;
  const yieldMatch = String(yieldValue || "").match(
    /^(\d{1,2})(?:\s+(?:servings?|racions?|persones?|personas?))?$/i,
  );
  const servings = yieldMatch ? Number(yieldMatch[1]) : null;
  const n = data.nutrition;
  const number = (value, unit) => {
    const m = String(value || "").match(
      new RegExp("^(\\d+(?:[.,]\\d+)?)\\s*" + unit + "$", "i"),
    );
    return m ? Number(m[1].replace(",", ".")) : null;
  };
  const nutrition =
    /^(?:1\s*(?:serving|racio|ración|portion)|per serving)$/i.test(
      n?.servingSize || "",
    )
      ? {
          kcal: number(n.calories, "kcal"),
          protein: number(n.proteinContent, "g"),
          carbs: number(n.carbohydrateContent, "g"),
          fat: number(n.fatContent, "g"),
          origin: "source",
          source: new URL(source).hostname + " · " + text(n.servingSize),
        }
      : null;
  return {
    id: "web:" + source,
    name: text(data.name),
    source: safeUrl(source),
    sourceLabel: new URL(source).hostname,
    image: "",
    category: text(data.recipeCategory),
    area: text(data.recipeCuisine),
    ingredients: ingredients
      .slice(0, 80)
      .map((line) => parseIngredientLine(text(line))),
    instructions,
    minutes: time(data.totalTime),
    servings,
    nutrition,
  };
}
