// Service worker minimale: file dell'app con nome versionato (assets/) dalla cache,
// pagina principale dalla rete con ripiego sulla cache. I dati partite stanno in IndexedDB.
const CACHE = "ta-shell-v2";
// alla prima visita si salvano subito la pagina e i suoi file principali: l'app si apre senza rete già dalla seconda volta
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    try {
      const r = await fetch("./", { cache: "no-cache" });
      if (!r.ok) return;
      const c = await caches.open(CACHE), html = await r.clone().text();
      await c.put("./", r);
      const files = [...new Set([...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]))];
      await Promise.all(files.map(async (f) => { const x = await fetch(f); if (x.ok) await c.put(f, x); }));
    } catch { /* senza rete: ci pensa la visita successiva */ }
  })());
});
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("ta-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/matrimonio/")) return; // la partecipazione di nozze non fa parte dell'app
  if (url.pathname.includes("/scheda/")) return; // la scheda di investimento non fa parte dell'app
  if (url.pathname.includes("/finanza/")) return; // Finanza Personale ha il suo service worker
  // file con nome versionato: dalla cache, altrimenti dalla rete (anche le animazioni dell'assistente, non il loro elenco)
  if (url.pathname.includes("/assets/") || (url.pathname.includes("/assistente/") && /\.(webm|webp)$/.test(url.pathname))) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (e.request.mode === "navigate") {
    // solo la pagina dell'app: le altre pagine pubblicate sullo stesso sito (es. /scheda/) non vanno in cache
    const scope = new URL(self.registration.scope).pathname;
    if (url.pathname !== scope && url.pathname !== `${scope}index.html`) return;
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); } return r; }).catch(() => caches.match("./")));
  }
});
