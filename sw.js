const CACHE = "cookai-shell-v4";
const SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/account.js",
  "/lib/ingredients.js",
  "/lib/planning.js",
  "/lib/commerce.js",
  "/lib/recipe-schema.js",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/icon-maskable.png",
  "/privacitat.html",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("cookai-shell-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    !SHELL.includes(url.pathname)
  )
    return;
  event.respondWith(
    fetch(event.request).catch(() =>
      caches
        .match(event.request)
        .then(
          (cached) =>
            cached ||
            new Response("No disponible sense connexió", { status: 503 }),
        ),
    ),
  );
});
