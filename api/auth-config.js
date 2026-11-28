export function authConfig(env = process.env) {
  const url = (env.COOKAI_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (env.COOKAI_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[\w-]+$/.test(key)
  )
    return { enabled: false };
  return { enabled: true, url, key };
}

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Mètode no permès" });
  }
  return res.status(200).json(authConfig());
}
