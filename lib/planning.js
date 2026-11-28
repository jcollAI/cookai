import { canonical, scaleAmount } from "./ingredients.js";
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function weekDays(anchor = localDay(), offset = 0) {
  const d = new Date(anchor + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return localDay(x);
  });
}
export function recipeNutrition(recipe, metadata = {}) {
  const n = metadata.nutrition || recipe.nutrition;
  if (!n) return null;
  const fields = ["kcal", "protein", "carbs", "fat"];
  if (!fields.some((k) => Number.isFinite(n[k]) && n[k] >= 0)) return null;
  return {
    ...Object.fromEntries(
      fields.map((k) => [k, Number.isFinite(n[k]) && n[k] >= 0 ? n[k] : null]),
    ),
    origin: n.origin || "manual",
    source: String(n.source || ""),
  };
}
export function planTotals(entries, metadata) {
  const totals = {
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    known: 0,
    coverage: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    count: entries.length,
  };
  for (const e of entries) {
    const n = recipeNutrition(e.recipe, metadata[e.recipe.id]);
    if (!n) continue;
    totals.known++;
    for (const k of ["kcal", "protein", "carbs", "fat"])
      if (n[k] !== null) {
        totals[k] += n[k] * e.servings;
        totals.coverage[k]++;
      }
  }
  return totals;
}
export function shoppingFromPlan(entries, pantry, metadata, existing = []) {
  const lines = [];
  for (const e of entries) {
    const base = metadata[e.recipe.id]?.servings || e.recipe.servings;
    for (const i of e.recipe.ingredients) {
      if (pantry.some((x) => canonical(x) === canonical(i.name))) continue;
      const amount = base
        ? scaleAmount(i.amount, e.servings / base)
        : `${i.amount || "Quantitat no indicada"} · recepta base ×${e.multiplier || 1} (racions originals desconegudes)`;
      const planKey = JSON.stringify([e.id, canonical(i.name), amount]);
      if (existing.some((x) => x.planKey === planKey)) continue;
      lines.push({
        name: i.name,
        amount,
        bought: false,
        planKey,
        recipeName: e.recipe.name,
      });
    }
  }
  return lines;
}
export function validateBackup(data) {
  if (
    data?.app !== "CookAI" ||
    data.version !== 1 ||
    !data.data ||
    typeof data.data !== "object"
  )
    throw Error("Aquest fitxer no és una còpia de CookAI.");
  const d = data.data;
  for (const k of ["pantry", "shopping", "saved", "plan"])
    if (!Array.isArray(d[k]) || d[k].length > 2000)
      throw Error("La còpia conté dades invàlides.");
  if (d.pantry.some((x) => typeof x !== "string" || x.length > 120))
    throw Error("Rebost invàlid.");
  const recipe = (r) =>
    r &&
    typeof r.id === "string" &&
    !["__proto__", "constructor", "prototype"].includes(r.id) &&
    r.id.length <= 2000 &&
    typeof r.name === "string" &&
    Array.isArray(r.ingredients) &&
    r.ingredients.every(
      (i) => typeof i.name === "string" && typeof i.amount === "string",
    ) &&
    typeof r.instructions === "string" &&
    /^https?:\/\//.test(r.source || "");
  if (
    d.saved.some((r) => !recipe(r)) ||
    d.plan.some(
      (e) =>
        !recipe(e.recipe) ||
        typeof e.id !== "string" ||
        !e.id ||
        e.id.length > 200 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(e.date) ||
        !["breakfast", "lunch", "dinner"].includes(e.meal) ||
        !Number.isFinite(e.servings) ||
        e.servings <= 0 ||
        e.servings > 100,
    )
  )
    throw Error("Receptes o planificació invàlides.");
  if (
    d.shopping.some(
      (x) => typeof x.name !== "string" || typeof x.amount !== "string",
    )
  )
    throw Error("Compra invàlida.");
  for (const key of ["profile", "metadata", "pantryDetails"])
    if (
      d[key] &&
      (![Object.prototype, null].includes(Object.getPrototypeOf(d[key])) ||
        Object.keys(d[key]).some((k) =>
          ["__proto__", "constructor", "prototype"].includes(k),
        ))
    )
      throw Error("Configuració invàlida.");
  return d;
}
