// Best-effort per-instance protection; configure Vercel Firewall for a distributed limit.
const windows = new Map();
export function allowRequest(req, now = Date.now()) {
  const ip = String(
    req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "unknown",
  )
    .split(",")[0]
    .trim()
    .slice(0, 80);
  const bucket = windows.get(ip);
  if (!bucket || bucket.until < now) {
    if (windows.size >= 1000) {
      for (const [key, value] of windows)
        if (value.until < now) windows.delete(key);
      if (windows.size >= 1000) windows.delete(windows.keys().next().value);
    }
    windows.set(ip, { count: 1, until: now + 60000 });
    return true;
  }
  return ++bucket.count <= 30;
}
