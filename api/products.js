import { kitchenProducts } from "../lib/commerce.js";
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Mètode no permès" });
  }
  try {
    const products = await kitchenProducts();
    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=120");
    return res.status(200).json({ products, status: "ok" });
  } catch {
    return res.status(200).json({ products: [], status: "unavailable" });
  }
}
