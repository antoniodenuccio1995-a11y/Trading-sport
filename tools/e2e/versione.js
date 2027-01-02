// Service worker: quando esce una versione nuova i file delle vecchie spariscono dal telefono, e l'app si apre ancora senza rete.
// L'app registra il service worker solo in https: qui lo registra la prova (localhost è ammesso dal browser).
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data');
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'), js = /assets\/(index-[\w-]+\.js)/.exec(html)[1];
// versione nuova finta: gli stessi file con un altro nome, come quando Vite ricompila
const nomi = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /\.(js|css)$/.test(f));
const rinomina = (t) => nomi.reduce((x, n) => x.replaceAll(n, n.replace(/\.(js|css)$/, '_2.$1')), t);
let nuova = false;
const TIPI = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const send = (body, ext) => { res.writeHead(200, { 'content-type': TIPI[ext] ?? 'application/json', 'cache-control': 'no-cache' }); res.end(body); };
  const ext = path.extname(p), codice = ext === '.js' || ext === '.css' || ext === '.html';
  // come su GitHub Pages: con la versione nuova i file della vecchia non ci sono più
  if (p.includes('/assets/') && (ext === '.js' || ext === '.css') && /_2\.\w+$/.test(p) !== nuova) { res.writeHead(404); return res.end(); }
  const f = path.join(DIST, p.replace(/_2(\.(js|css))$/, '$1'));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  send(codice && nuova ? rinomina(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f), ext);
});
(async () => {
  await new Promise((r) => srv.listen(4176, r));
  const b = await chromium.launch(), fails = [], errors = [];
  const ok = (nome, v) => { if (!v) fails.push(nome); };
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
    const m = new URL(route.request().url()).pathname.match(/ta-data\/(.*)$/), f = m && path.join(DATA, m[1]);
    return route.fulfill({ status: 200, contentType: 'application/json', body: f && fs.existsSync(f) ? fs.readFileSync(f) : '[]', headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10000); page.on('pageerror', (e) => errors.push(e.message));
  const apri = async () => { await page.goto('http://localhost:4176/#/?d=2026-11-08'); await page.reload(); await page.waitForSelector('.mrow:not(.mhead)'); await page.waitForTimeout(800); };
  const file = () => page.evaluate(async () => {
    const n = (await caches.keys()).filter((k) => k.startsWith('ta-'));
    const c = await caches.open(n[0]); return { depositi: n.length, file: (await c.keys()).map((r) => new URL(r.url).pathname).filter((p) => p.includes('/assets/')) };
  });
  await page.goto('http://localhost:4176/#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)');
  await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; });
  await apri();
  const prima = await file();
  ok('versione di partenza salvata', prima.file.some((f) => f.endsWith(js)));
  ok('un solo deposito', prima.depositi === 1);
  nuova = true;
  await apri();
  const dopo = await file();
  ok('file della versione nuova salvato', dopo.file.some((f) => f.endsWith(rinomina(js))));
  ok('file della versione vecchia tolti', !dopo.file.some((f) => nomi.some((n) => f.endsWith(n))));
  ok('i caratteri restano salvati', dopo.file.filter((f) => f.endsWith('.woff2')).length === prima.file.filter((f) => f.endsWith('.woff2')).length);
  await ctx.setOffline(true); srv.close(); srv.closeAllConnections();
  await page.reload(); await page.waitForSelector('.mrow:not(.mhead)').catch(() => {});
  ok('senza rete l\'app si apre', await page.locator('.mrow:not(.mhead)').count() > 0);
  console.log(JSON.stringify({ prima: prima.file.length, dopo: dopo.file.length, fails, errors }, null, 1));
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
