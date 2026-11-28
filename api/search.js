import { allowRequest } from "../lib/request-guard.js";
import { parseRecipeSchema } from "../lib/recipe-schema.js";
import { canonical, norm, translateQuery } from "../lib/ingredients.js";
const validUrl = (s) => {
  try {
    const u = new URL(s);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
const parseMeal = (m) => ({
  id: String(m.idMeal),
  name: m.strMeal,
  image: validUrl(m.strMealThumb),
  source: validUrl(m.strSource) || `https://www.themealdb.com/meal/${m.idMeal}`,
  video: validUrl(m.strYoutube),
  category: m.strCategory || "",
  area: m.strArea || "",
  instructions: m.strInstructions || "",
  ingredients: Array.from({ length: 20 }, (_, i) => ({
    name: m[`strIngredient${i + 1}`]?.trim(),
    amount: m[`strMeasure${i + 1}`]?.trim() || "",
  })).filter((x) => x.name),
});
async function mealDb(path) {
  const r = await fetch("https://www.themealdb.com/api/json/v1/1/" + path, {
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error("TheMealDB HTTP " + r.status);
  return (await r.json()).meals || [];
}
async function structured(q, ingredients) {
  let meals = [];
  if (q) {
    meals = await mealDb(
      "search.php?s=" + encodeURIComponent(translateQuery(q)),
    );
  } else {
    const responses = await Promise.allSettled(
      ingredients
        .slice(0, 6)
        .map((x) =>
          mealDb(
            "filter.php?i=" +
              encodeURIComponent(canonical(x).replace(/ /g, "_")),
          ),
        ),
    );
    if (responses.every((x) => x.status === "rejected"))
      throw Error("TheMealDB indisponible");
    const lists = responses
      .filter((x) => x.status === "fulfilled")
      .map((x) => x.value);
    const counts = new Map();
    for (const list of lists)
      for (const m of list)
        counts.set(m.idMeal, (counts.get(m.idMeal) || 0) + 1);
    const ids = [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([id]) => id);
    const details = await Promise.allSettled(
      ids.map((id) => mealDb("lookup.php?i=" + encodeURIComponent(id))),
    );
    meals = details
      .filter((x) => x.status === "fulfilled")
      .flatMap((x) => x.value);
    if (ids.length && !meals.length)
      throw Error("No s’han pogut carregar els detalls");
  }
  return [...new Map(meals.map((m) => [m.idMeal, m])).values()]
    .slice(0, 40)
    .map(parseMeal);
}
// Editorial links cover a known gap in the structured catalog. Full recipes stay at the source.
function sourceLinks(q) {
  const terms = norm(q)
    .replace(/[^a-z ]/g, " ")
    .replace(/ +/g, " ")
    .trim();
  if (
    !/^(?:recepta (?:de )?)?(?:galtes? de porc|carrilleras? de cerdo|pork cheeks?)(?: (?:al forn|al vi|guisades?|guisadas?|estofades?))?$/.test(
      terms,
    )
  )
    return [];
  return [
    {
      title: "Galtes de porc al forn a la catalana",
      url: "https://www.3cat.cat/tv3/cuines/recepta/galtes-de-porc-al-forn-a-la-catalana/1496/",
      description: "Cuines · 3Cat",
    },
    {
      title: "Galtes de porc al vi",
      url: "https://www.3cat.cat/tv3/cuines/recepta/galtes-de-porc-al-vi/32396/",
      description: "Cuines · 3Cat",
    },
    {
      title: "Galta de porc guisada",
      url: "https://www.3cat.cat/tv3/cuines/recepta/galta-de-porc-guisada/9182/",
      description: "Cuines · 3Cat",
    },
  ];
}
async function webSearch(q, ingredients) {
  if (!(process.env.BRAVE_API_KEY || process.env.BRAVE_SEARCH_API_KEY))
    return { links: [], status: "not_configured" };
  try {
    const query = [q, ...ingredients, "recepta ingredients preparació"]
      .filter(Boolean)
      .join(" ");
    const r = await fetch(
      "https://api.search.brave.com/res/v1/web/search?" +
        new URLSearchParams({ q: query, count: "8" }),
      {
        headers: {
          "X-Subscription-Token":
            process.env.BRAVE_API_KEY || process.env.BRAVE_SEARCH_API_KEY,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!r.ok)
      return { links: [], status: r.status === 429 ? "rate_limited" : "error" };
    const j = await r.json();
    return {
      links: (j.web?.results || [])
        .filter((x) => validUrl(x.url))
        .map((x) => ({
          title: x.title,
          url: validUrl(x.url),
          description: x.description || "",
          recipe: parseRecipeSchema(x.recipe, x.url),
        })),
      status: "ok",
    };
  } catch {
    return { links: [], status: "error" };
  }
}
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Mètode no permès" });
  }
  if (!allowRequest(req)) {
    res.setHeader("Retry-After", "60");
    return res
      .status(429)
      .json({ error: "Massa cerques seguides. Espera un minut." });
  }
  const q = String(req.query.q || req.query.query || "")
      .trim()
      .slice(0, 100),
    ingredients = String(req.query.ingredients || "")
      .split(",")
      .map((x) => x.trim())
      .filter((x) => x && x.length <= 120)
      .slice(0, 12);
  if (!q && !ingredients.length)
    return res
      .status(400)
      .json({ error: "Escriu una recepta o afegeix ingredients" });
  const [meals, web] = await Promise.allSettled([
    structured(q, ingredients),
    webSearch(q, ingredients),
  ]);
  const brave =
    web.status === "fulfilled" ? web.value : { links: [], status: "error" };
  const recipes = [
    ...(meals.status === "fulfilled" ? meals.value : []),
    ...brave.links.map((x) => x.recipe).filter(Boolean),
  ];
  const links = [
    ...new Map(
      [...sourceLinks(q), ...brave.links].map((link) => [link.url, link]),
    ).values(),
  ];
  if (meals.status === "rejected" && !links.length)
    return res.status(502).json({
      error: "No s’han pogut carregar receptes reals. Torna-ho a provar.",
      braveStatus: brave.status,
    });
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  return res.status(200).json({
    recipes,
    links,
    braveConfigured: !!(
      process.env.BRAVE_API_KEY || process.env.BRAVE_SEARCH_API_KEY
    ),
    braveStatus: brave.status,
    source: "TheMealDB",
    warning:
      meals.status === "rejected"
        ? "TheMealDB no està disponible; es mostren només enllaços web."
        : "",
    translatedQuery: translateQuery(q),
  });
}
