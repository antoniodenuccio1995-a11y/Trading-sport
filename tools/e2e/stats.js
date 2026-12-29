const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', devices['Pixel 7']]]) {
    const ctx = await b.newContext(opts);
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript((t) => localStorage.setItem('ta.theme', JSON.stringify(t)), process.env.THEME || 'notturna');
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    const h = await page.evaluate(() => [...document.querySelectorAll('a.mrow')].find((a) => a.textContent.includes('Lazio')).getAttribute('href'));
    await page.goto(FILE + h + '?tab=statistiche'); await page.waitForSelector('.cmp'); await page.waitForTimeout(700);
    out[tag] = {
      rows: await page.locator('.cmp-row').count(), groups: await page.locator('.cmp-group h3').allInnerTexts(),
      ladderCols: await page.locator('.ladder rect.col').count(), streaks: await page.locator('.streak').allInnerTexts(),
      sig: (await page.locator('.signals-box').first().innerText()).replace(/\s+/g, ' ').slice(0, 260),
      overflow: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    };
    await page.locator('.card:has(.cmp)').screenshot({ path: `e2e/shots/st-${tag}-bars.png` });
    await page.locator('.card:has(.ladder)').screenshot({ path: `e2e/shots/st-${tag}-ladder.png` });
    await page.locator('.card:has(.signals-grid)').screenshot({ path: `e2e/shots/st-${tag}-signals.png` });
    // vista tabella
    await page.locator('.stats-bar .seg button:has-text("Tabella")').click(); await page.waitForTimeout(400);
    out[tag].groupsTable = await page.locator('.stat-t tr.grp').first().innerText();
    out[tag].tableRows = await page.locator('.stat-t').first().locator('tbody tr').count();
    await page.locator('.card').filter({ has: page.locator('.stat-t') }).first().screenshot({ path: `e2e/shots/st-${tag}-table.png` });
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close();
})();
