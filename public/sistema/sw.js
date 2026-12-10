// Guarda el sistema en esta PC: si se corta internet, igual abre (con los datos guardados acá)
// y cuando vuelve la conexión sube todo. Siempre intenta primero la versión más nueva.
const CACHE = "canelo-sistema-v1";
const GUARDAR = ["/sistema/", "/sistema/app.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(GUARDAR)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function guardable(url) {
  if (url.origin === self.location.origin) return url.pathname.startsWith("/sistema/") && !url.pathname.startsWith("/api/");
  return url.hostname === "cdn.jsdelivr.net"; // librería de QZ Tray (ticketera)
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (!guardable(url)) return;
  // primero internet (versión nueva); si no hay, lo guardado
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp && (resp.ok || resp.type === "opaque")) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("/sistema/app.html")))
  );
});
