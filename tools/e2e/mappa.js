// Mappa dei campionati (pagina Partite): forme caricate a parte, paesi con campionato colorati, tocco su un paese
// (sulla mappa e dal nome) con i suoi campionati, vista Europa / Mondo ricordata, link al campionato, sezione nascondibile;
// sito (forme in un file a parte) e file unico (tutto incorporato), telefono e computer, nessuno scorrimento orizzontale.
// Uso: node e2e/mappa.js <cartella dist>   (dalla cartella di lavoro, come gli altri script)
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data'), SHOTS = path.resolve('e2e/shots');
fs.mkdirSync(SHOTS, { recursive: true });

(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const base = p === '/TradingAnalytics.html' ? path.resolve('e2e') : path.resolve(DIST);
    const f = path.join(base, p);
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const ROOT = `http://127.0.0.1:${srv.address().port}`;
  const out = {}, errors = [], fails = [];
  const check = (tag, name, ok) => { if (!ok) fails.push(`${tag}: ${name}`); return ok; };
  const runs = [
    ['sito-mob', '/index.html', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }],
    ['sito-desk', '/index.html', { viewport: { width: 1360, height: 900 } }],
    ['file-mob', '/TradingAnalytics.html', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }],
  ];
  const browser = await chromium.launch();
  for (const [tag, file, opts] of runs) {
    const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { localStorage.setItem('ta.fulvio.on', 'false'); localStorage.setItem('ta.fulvio.quiet', 'true'); });
    await ctx.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/503|404|Failed to load resource/.test(m.text())) errors.push(`${tag}: ${m.text().slice(0, 200)}`); });
    const o = out[tag] = {};
    await page.goto(`${ROOT}${file}#/?d=2026-11-08`);
    await page.waitForSelector('.mrow:not(.mhead)', { timeout: 60000 });
    const sec = page.locator('section[data-cid="home.mappa"]');
    await sec.locator('svg.lmap .cn').first().waitFor({ timeout: 20000 });
    o.paesi = await sec.locator('svg.lmap .cn').count();
    o.continenti = await sec.locator('svg.lmap .ct').count();
    o.nomi = await sec.locator('.lmap-countries .chip').allInnerTexts();
    check(tag, 'un paese colorato per ogni nome sotto la mappa', o.paesi > 0 && o.paesi === o.nomi.length);
    check(tag, 'sei continenti', o.continenti === 6);
    check(tag, 'Italia sulla mappa', o.nomi.includes('Italia'));
    await sec.scrollIntoViewIfNeeded();
    await sec.screenshot({ path: `${SHOTS}/mappa-${tag}-europa.png` });

    // tocco sulla forma dell'Italia (dove cade il dito: centro del riquadro della forma)
    const it = sec.locator('svg.lmap .cn[aria-label^="Italia"]');
    const bb = await it.boundingBox();
    o.italiaPx = bb && `${Math.round(bb.width)}×${Math.round(bb.height)}`;
    await it.click({ position: { x: bb.width * 0.45, y: bb.height * 0.3 } });
    o.campionatiItalia = await sec.locator('.lmap-leagues a').allInnerTexts();
    check(tag, 'tocco sull\'Italia mostra i campionati', o.campionatiItalia.length > 0 && await it.getAttribute('aria-pressed') === 'true');
    await sec.screenshot({ path: `${SHOTS}/mappa-${tag}-italia.png` });
    // secondo tocco: chiude
    await sec.locator('.lmap-countries .chip', { hasText: 'Italia' }).click();
    check(tag, 'secondo tocco chiude', await sec.locator('.lmap-leagues').count() === 0);
    // dal nome sotto la mappa
    const other = o.nomi.find((n) => n !== 'Italia');
    await sec.locator('.lmap-countries .chip', { hasText: other }).click();
    check(tag, `nome ${other} seleziona il paese`, await sec.locator(`svg.lmap .cn.on[aria-label^="${other}"]`).count() === 1);

    // vista Mondo
    await sec.locator('.seg button', { hasText: 'Mondo' }).click();
    o.etichette = await sec.locator('svg.lmap text').allTextContents();
    check(tag, 'vista Mondo con i nomi dei continenti', o.etichette.length === 6);
    await sec.screenshot({ path: `${SHOTS}/mappa-${tag}-mondo.png` });
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(tag, 'nessuno scorrimento orizzontale', o.overflow <= 0);
    await page.reload();
    await sec.locator('svg.lmap').waitFor();
    check(tag, 'vista Mondo ricordata', await sec.locator('svg.lmap.mondo').count() === 1);
    await sec.locator('.seg button', { hasText: 'Europa' }).click();

    // link al campionato
    await sec.locator('.lmap-countries .chip', { hasText: 'Italia' }).click();
    await sec.locator('.lmap-leagues a').first().click();
    await page.waitForSelector('table.t tbody tr', { timeout: 20000 });
    o.dopoLink = await page.evaluate(() => location.hash);
    check(tag, 'il link apre il campionato', o.dopoLink.startsWith('#/lega/'));

    // sezione nascondibile con l'occhio barrato
    await page.goto(`${ROOT}${file}#/?d=2026-11-08`);
    await sec.locator('svg.lmap').waitFor();
    await sec.locator('.hide-btn, button[aria-label^="Nascondi"]').first().click();
    await page.waitForTimeout(300);
    check(tag, 'sezione nascosta', await page.locator('section[data-cid="home.mappa"]').count() === 0);
    if (tag === 'sito-mob') {
      const all = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /mappa-/.test(n)));
      o.fileForme = all.length > 0;
    }
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
