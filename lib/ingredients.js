export const norm = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const groups = {
  chicken: ["pollastre", "pollo"],
  rice: ["arros", "arroz"],
  tomato: ["tomaquet", "tomate", "tomatoes"],
  onion: ["ceba", "cebolla", "onions"],
  egg: ["ou", "ous", "huevo", "huevos", "eggs"],
  potato: ["patata", "patates", "patatas", "potatoes"],
  garlic: ["all", "ajo"],
  salmon: ["salmo"],
  beef: ["vedella", "ternera"],
  pork: ["porc", "cerdo"],
  pasta: ["pasta"],
  chickpeas: ["cigrons", "cigrons cuits", "garbanzos"],
  spinach: ["espinacs", "espinacas"],
  cheese: ["formatge", "queso"],
  milk: ["llet", "leche"],
  cream: ["nata"],
  carrot: ["pastanaga", "zanahoria", "carrots"],
  courgette: ["carbasso", "calabacin", "zucchini"],
  mushrooms: ["bolets", "champinones", "mushroom"],
  lemon: ["llimona", "limon"],
  butter: ["mantega", "mantequilla"],
  flour: ["farina", "harina"],
  salt: ["sal"],
  sugar: ["sucre", "azucar"],
  "olive oil": ["oli oliva", "oli d’oliva", "oli d'oliva", "aceite de oliva"],
  pepper: ["pebre", "pimienta"],
  "red pepper": ["pebrot vermell", "pimiento rojo"],
  bread: ["pa", "pan"],
  tuna: ["tonyina", "atun"],
  cucumber: ["cogombre", "pepino"],
  avocado: ["alvocat", "aguacate"],
  water: ["aigua", "agua"],
  "vegetable stock": ["brou vegetal", "caldo vegetal"],
  parmesan: ["parmesa", "parmesà"],
  "soy sauce": ["salsa de soja"],
  lentils: ["llenties", "lentejas"],
  tofu: ["tofu"],
};
const aliases = new Map(
  Object.entries(groups).flatMap(([en, words]) =>
    [en, ...words].map((w) => [norm(w), en]),
  ),
);
export const canonical = (value) => aliases.get(norm(value)) || norm(value);
export const matches = (a, b) => canonical(a) === canonical(b);
export function translateQuery(q) {
  const n = norm(q);
  const dishes = {
    lasanya: "lasagna",
    lasana: "lasagna",
    "galtes de porc": "pork cheeks",
    "truita de patata": "spanish tortilla",
    "arros amb pollastre": "chicken rice",
    "receptes amb pollastre": "chicken",
    "pasta amb pollastre": "chicken pasta",
    amanida: "salad",
  };
  return dishes[n] || canonical(q);
}
export function score(recipe, pantry) {
  const have = recipe.ingredients.filter((i) =>
    pantry.some((p) => matches(p, i.name)),
  );
  return {
    have,
    missing: recipe.ingredients.filter((i) => !have.includes(i)),
    ratio: have.length / Math.max(1, recipe.ingredients.length),
  };
}
export function scaleAmount(amount, factor) {
  if (factor === 1) return amount;
  const s = String(amount)
    .replace(/½/g, " 1/2")
    .replace(/¼/g, " 1/4")
    .replace(/¾/g, " 3/4")
    .replace(/⅓/g, " 1/3")
    .replace(/⅔/g, " 2/3")
    .trim();
  const m = s.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(.*)$/);
  if (!m) return amount + " (ajusta al gust)";
  const rest = m[2];
  if (/^\s*[-–]/.test(rest))
    return amount + " (ajusta manualment ×" + factor + ")";
  const n = m[1]
    .split(/\s+/)
    .reduce(
      (sum, x) =>
        sum +
        (x.includes("/")
          ? Number(x.split("/")[0]) / Number(x.split("/")[1])
          : Number(x.replace(",", "."))),
      0,
    );
  return Number((n * factor).toFixed(2)) + rest;
}

export function parseIngredientLine(line) {
  const raw = String(line || "").trim();
  const m = raw.match(
    /^(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?|[½¼¾⅓⅔])\s*(kg|mg|g|gr|ml|cl|l|cups?|tbsps?|tsps?|cullerades?|culleradetes?|cucharadas?|cucharaditas?|grams?|litres?)?\.?\s+(?:de\s+|d['’])?(.+)$/i,
  );
  return m
    ? { name: m[3].trim(), amount: m[1] + (m[2] ? " " + m[2] : "") }
    : { name: raw, amount: "" };
}
