// Finanza Personale si è spostata su /finanza/ (indirizzo suo, fuori da Trading Analytics).
// Questo service worker prende il posto di quello vecchio, svuota la sua cache ("fp4-") e si toglie da solo;
// la pagina index.html porta al nuovo indirizzo.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys()
    .then((k) => Promise.all(k.filter((x) => x.startsWith("fp4-")).map((x) => caches.delete(x))))
    .then(() => self.registration.unregister())));
