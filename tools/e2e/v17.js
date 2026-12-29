const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const man = JSON.parse(fs.readFileSync(path.join(DATA, 'v1/manifest.json'))), snap = JSON.parse(fs.readFileSync(path.join(DATA, man.seasons.find((s) => s.season === '2026/27').path)));
// una partita di Bundesliga con molti gol e una di Serie A con i minuti (senza squadra)
const pick = (lg, f) => { for (let i = 0; i < snap.n; i++) if (snap.lg[i] === lg && snap.gm[i] && f(i)) return snap.id[i]; };
const d1 = pick('D1', (i) => snap.fh[i] + snap.fa[i] >= 4 && snap.fh[i] > 0 && snap.fa[i] > 0);
const i1 = pick('I1', (i) => snap.fh[i] + snap.fa[i] >= 3 && snap.hh[i] !== null);
(async () => {
  const b = await chromium.launch();
  const out = { d1, i1 }, errors = [];
  for (const [theme, w] of [['notturna', 1360], ['diurna', 390]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript((t) => localStorage.setItem('ta.theme', JSON.stringify(t)), theme);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    for (const [tag, id] of [['d1', d1], ['i1', i1]]) {
      await page.goto(FILE + `#/partita/${id}`); await page.waitForSelector('.vs'); await page.waitForTimeout(900);
      await page.locator('.card:has(.vs)').screenshot({ path: `e2e/shots/v17-${tag}-${theme}.png` });
      out[`${tag}-${theme}`] = { dots: await page.locator('.gtl-goal').count(), rows: await page.locator('.gtl-row').count(), note: await page.locator('.gtl-note').count() ? await page.locator('.gtl-note').innerText() : null, aria: (await page.locator('.gtl').getAttribute('aria-label'))?.slice(0, 160) };
    }
    await page.goto(FILE + `#/partita/${d1}?tab=forma`); await page.waitForSelector('.card'); await page.waitForTimeout(700);
    const h2h = page.locator('.card:has(.h2h-leg)');
    out[`h2h-${theme}`] = await h2h.count();
    if (await h2h.count()) await h2h.screenshot({ path: `e2e/shots/v17-h2h-${theme}.png` });
    await page.locator('.grid2').screenshot({ path: `e2e/shots/v17-last-${theme}.png` });
    out[`overflow-${theme}`] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close();
})();
