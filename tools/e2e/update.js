const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data'), SHOTS = path.resolve('e2e/shots');
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.png') ? 'image/png' : 'application/json';
  res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
}).listen(4175);
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  let newVersion = false, newData = false, manifestHits = 0;
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
    const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && m[1] === 'v1/manifest.json') {
      manifestHits++;
      const man = JSON.parse(fs.readFileSync(path.join(DATA, m[1])));
      if (newData) man.generatedAt = '2026-11-28T00:56:00Z';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(man), headers: { 'access-control-allow-origin': '*' } });
    }
    if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('http://localhost:4175/index.html', async (route) => {
    const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
    return route.fulfill({ status: 200, contentType: 'text/html', body: newVersion ? html.replace(/index-[\w-]+\.js/, 'index-NUOVA123.js') : html });
  });
  await page.clock.install();
  await page.goto('http://localhost:4175/#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)');
  out.pillStart = await page.locator('.status-pill').innerText();
  out.manifestHitsStart = manifestHits;
  // 1) nessuna novità: dopo 31 minuti un controllo, niente avviso
  await page.clock.runFor('31:00'); await page.waitForTimeout(500);
  out.toastNoChange = await page.locator('.upd-toast').count();
  out.manifestHitsAfter31 = manifestHits;
  // 2) dati nuovi sul server e nuova versione pubblicata
  newData = true; newVersion = true;
  await page.clock.runFor('31:00'); await page.waitForTimeout(1500);
  out.manifestHitsAfter62 = manifestHits;
  out.pillAfter = await page.locator('.status-pill').innerText();
  out.toast = await page.locator('.upd-toast').count();
  if (out.toast) await page.screenshot({ path: `${SHOTS}/upd-toast-mobile.png` });
  await page.click('.upd-toast .btn:not(.primary)');
  out.toastAfterLater = await page.locator('.upd-toast').count();
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close(); srv.close();
})();
