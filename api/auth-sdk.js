import { readFile } from "node:fs/promises";
import path from "node:path";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  const sdk = await readFile(
    path.join(
      process.cwd(),
      "node_modules/@supabase/supabase-js/dist/umd/supabase.js",
    ),
  );
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.status(200).end(sdk);
}
