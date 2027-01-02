// Service worker minimale: file dell'app con nome versionato (assets/) dalla cache,
// pagina principale dalla rete con ripiego sulla cache. I dati partite stanno in IndexedDB.
const CACHE = "ta-shell-v3";
// Salva la pagina e i suoi file principali; con una versione nuova toglie quelli delle versioni vecchie, che altrimenti restano per sempre.
// La pagina si salva solo quando i suoi file ci sono tutti: se la rete cade a metà, senza rete si apre ancora la versione di prima.
async function savePage(r) {
  const c = await caches.open(CACHE), html = await r.clone().text(), old = await c.match("./");
  if (old && (await old.text()) === html) return;
  const before = await c.keys();
  const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], self.registration.scope).href);
  await Promise.all(files.map(async (f) => {
    if (await c.match(f)) return;
    const x = await fetch(f);
    if (!x.ok) throw new Error(f);
    await c.put(f, x);
  }));
  await c.put("./", r);
  await Promise.all(before.filter((q) => /\/assets\/.+\.(js|css)$/.test(q.url) && !files.includes(q.url)).map((q) => c.delete(q)));
}
// alla prima visita si salva subito: l'app si apre senza rete già dalla seconda volta
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(fetch("./", { cache: "no-cache" }).then((r) => (r.ok ? savePage(r) : undefined)).catch(() => { /* senza rete: ci pensa la visita successiva */ }));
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
    const page = fetch(e.request);
    e.waitUntil(page.then((r) => (r.ok ? savePage(r.clone()) : undefined)).catch(() => {}));
    e.respondWith(page.catch(() => caches.match("./")));
  }
});

// Avvisi delle strategie (1.26): la notifica arriva anche con l'app chiusa; toccandola si apre la partita.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Trading Analytics", {
    body: d.body || "", tag: d.tag, renotify: !!d.tag, icon: "./icon-192.png", badge: "./icon-192.png", data: { url: d.url || "#/avvisi" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "#/avvisi", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const w = list.find((c) => c.url.startsWith(self.registration.scope));
    if (w) return w.navigate(target).then((c) => (c || w).focus()).catch(() => w.focus());
    return self.clients.openWindow(target);
  }));
});
