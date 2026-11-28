// Only catalog data crosses this boundary. Never send pantry, meals or nutrition.
export const SHOP_DOMAIN = "g0zd2t-v7.myshopify.com";
export const SHOP_API_VERSION = "2026-07";
export const CATALOG_QUERY = `query KitchenTools { products(first:12, query:"tag:cuina") { nodes { id title handle availableForSale onlineStoreUrl featuredImage { url altText } priceRange { minVariantPrice { amount currencyCode } } } } }`;
export function attributedUrl(url, campaign = "kitchen") {
  try {
    const u = new URL(url);
    if (
      !["lumelvi.com", "www.lumelvi.com", SHOP_DOMAIN].includes(u.hostname) ||
      u.protocol !== "https:"
    )
      return "";
    u.searchParams.set("utm_source", "cookai");
    u.searchParams.set("utm_medium", "app");
    u.searchParams.set("utm_campaign", campaign);
    return u.href;
  } catch {
    return "";
  }
}
export async function kitchenProducts(fetcher = fetch) {
  const response = await fetcher(
    `https://${SHOP_DOMAIN}/api/${SHOP_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: CATALOG_QUERY }),
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok) throw Error("El catàleg no està disponible.");
  const json = await response.json();
  if (json.errors?.length)
    throw Error("El catàleg encara no està disponible públicament.");
  return (json.data?.products?.nodes || []).filter(
    (p) =>
      p.availableForSale &&
      p.featuredImage?.url &&
      attributedUrl(p.onlineStoreUrl),
  );
}
export function relevantProducts(products, recipe) {
  const text = (recipe.category + " " + recipe.instructions).toLowerCase();
  const terms = /dessert|cake|bake|oven|forn|postre/.test(text)
    ? /motll|espatul|bake|mold|spatula/i
    : /salad|amanida/.test(text)
      ? /tallador|pelador|cutter|peeler/i
      : /recipient|meal prep|container|bascula|scale/i;
  return products.filter((p) => terms.test(p.title)).slice(0, 2);
}
