const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data'), SHOTS = path.resolve('e2e/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : f.endsWith('.svg') ? 'image/svg+xml' : 'application/json';
  res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
}).listen(4173);
(async () => {
  const throttle = Number(process.env.CPU || 1);
  const ctx = await chromium.launchPersistentContext(path.resolve('e2e/profile'), { headless: true, viewport: { width: 1360, height: 900 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  const page = ctx.pages()[0];
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    const u = new URL(route.request().url());
    const m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
    if (/\/rest\/v1\/(ta_sync_runs|ta_odds_hist)/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return route.fulfill({ status: 503, body: 'offline test' });
  });
  const cdp = await ctx.newCDPSession(page);
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const results = {};
  for (const visit of ['primo accesso', 'secondo accesso']) {
    await page.goto('about:blank');
    const t0 = Date.now();
    await page.goto('http://localhost:4173/?v=' + visit.length + '#/?d=2026-11-08', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.mrow:not(.mhead)', { timeout: 60000 });
    const t = Date.now() - t0;
    const tim = await page.evaluate(() => ({ store: window.__taTimings, heap: Math.round(performance.memory.usedJSHeapSize / 1e6), fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0) }));
    results[visit] = { msFinoAllePartite: t, ...tim };
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: `${SHOTS}/1-partite.png` });
  const step = async (name, hash, sel) => {
    const t0 = Date.now();
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForSelector(sel, { timeout: 20000 });
    results[name] = Date.now() - t0;
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: process.env.FULL === '1' });
  };
  await step('2-classifica', '#/lega/I1', 'table.t tbody tr');
  await step('3-statistiche-gol', '#/lega/I1?tab=gol', 'th.sorted');
  await step('4-forma', '#/lega/E0?tab=forma', 'table.t tbody tr');
  const firstMatch = await page.evaluate(() => { location.hash = '#/?d=2026-11-08'; return null; });
  await page.waitForSelector('.mrow:not(.mhead)');
  const href = await page.getAttribute('.mrow:not(.mhead)', 'href');
  await step('5-analisi-partita', href, '.bar3, .vs');
  const teamHref = await page.getAttribute('.vs a', 'href');
  // stadio sul sito: file a parte, politica di sicurezza (CSP) attiva; si accende e si spegne senza lasciare nulla
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await step('5b-stadio', href.split('?')[0] + '?tab=minuti', '[data-stadio=on]');
  for (let i = 0; i < 3; i++) { await page.locator('[aria-label="Spegni lo stadio"]').click(); await page.locator('[aria-label="Accendi lo stadio"]').click(); await page.waitForSelector('[data-stadio=on]'); }
  await page.emulateMedia({ reducedMotion: null });
  await step('6-squadra', teamHref, '.tiles');
  await step('7-stato-dati', '#/dati', 'table.t');
  await page.fill('.search input', 'inter');
  await page.waitForSelector('.search li');
  results.ricerca = await page.locator('.search li').count();
  await page.keyboard.press('Escape');
  await step('8-area-personale', '#/personale', '.card');
  // tema scuro
  await page.evaluate(() => { localStorage.setItem('ta.theme', '"dark"'); location.hash = '#/lega/I1?tab=gol'; location.reload(); });
  await page.waitForSelector('th.sorted');
  await page.screenshot({ path: `${SHOTS}/9-scuro.png` });
  // mobile
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { localStorage.setItem('ta.theme', '"auto"'); location.hash = '#/?d=2026-11-08'; location.reload(); });
  await page.waitForSelector('.mrow:not(.mhead)');
  await page.screenshot({ path: `${SHOTS}/10-mobile.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  results.overflowMobilePx = overflow;
  console.log(JSON.stringify({ cpuThrottle: throttle, results, errors }, null, 1));
  await ctx.close(); srv.close();
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
