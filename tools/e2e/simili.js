// 1.25 · Partite simili (1.30: strategie sulla partita; 1.32: altri mercati, quote di oggi) nella pagina partita: confronto campionato/casa/trasferta, gol per fascia, back e lay; telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  fs.mkdirSync('e2e/shots', { recursive: true });
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
      const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow', { timeout: 20000 });
    const link = await page.$eval('a.mrow', (a) => a.getAttribute('href'));
    // una quota scritta a mano nella scheda Mercati (bozza, adesso): deve valere anche qui
    const mid = link.match(/partita\/(\d+)/)[1];
    await page.evaluate((id) => localStorage.setItem('ta.quotes.' + id, JSON.stringify({ snaps: [], draft: { '1': { b: 9.5 } }, draftT: Date.now(), draftEx: 'betfair', draftComm: 5 })), mid);
    await page.goto(FILE + link.replace(/\?.*$/, '') + '?tab=simili');
    await page.waitForSelector('[data-cid="partita.simconfronto"] tbody tr');
    const st = page.locator('[data-cid="partita.simstrategie"]');
    ok('strategie sulla partita', (await st.locator('.mst').count()) >= 3);
    ok('strategie: tre gruppi', (await st.locator('.mst').first().locator('thead th').count()) === 4);
    ok('strategie: in diretta', (await st.locator('.mst .chip:has-text("In diretta")').count()) >= 3);
    ok('strategie: chiuse', (await st.locator('details.mst[open]').count()) === 0);
    await st.locator('.mst summary').first().click();
    const stTxt = await st.innerText();
    ok('strategie: quota di oggi', /se vince \+[\d,]+ €, se perde −10,00 €/.test(stTxt));
    ok('strategie: non si applicano', (await st.locator('.mst-off li').count()) + (await st.locator('.mst').count()) === 8);
    await st.screenshot({ path: `e2e/shots/simili-strategie-${tag}.png` });
    const conf = page.locator('[data-cid="partita.simconfronto"]');
    ok('confronto tre colonne', (await conf.locator('thead th').count()) === 4);
    ok('righe 1 X 2', /\d+%/.test(await conf.locator('tbody tr').first().innerText()));
    // 1 + X + 2 = 100% in ogni colonna (arrotondamenti a parte)
    const sums = await conf.evaluate((el) => { const rs = [...el.querySelectorAll('tbody tr')].slice(0, 3).map((r) => [...r.querySelectorAll('td')].slice(1).map((td) => parseInt(td.textContent) || 0)); return rs[0].map((_, i) => rs.reduce((s, r) => s + r[i], 0)); });
    ok('1+X+2 = 100', sums.every((x) => x === 0 || Math.abs(x - 100) <= 2));
    const before = await conf.locator('tr.ref').innerText();
    await conf.locator('.seg button:has-text("Stagione")').click();
    ok('periodo stagione', (await conf.locator('tr.ref').innerText()) !== before);
    const bands = page.locator('[data-cid="partita.simminuti"] .sim-row');
    ok('gol per fascia', (await bands.count()) === 12);
    const sim = page.locator('[data-cid="partita.simili"]');
    const row1 = await sim.locator('tbody tr').first().innerText();
    const srcs = await sim.locator('.sim-srcs').innerText();
    ok('quota tua nelle simili', /9,50/.test(row1) && /1: tua, Betfair/.test(srcs));
    ok('quota scaricata con la fonte', /X, 2: media, /.test(srcs));
    ok('back e lay', (await sim.locator('tbody tr').count()) === 3 && /da quota/.test(await sim.innerText()));
    await sim.locator('.sim-grp .seg button:has-text("Gol")').click();
    ok('altri mercati: gol', (await sim.locator('tbody tr').count()) >= 8 && /Over 0,5/.test(await sim.innerText()));
    await sim.locator('.sim-grp .seg button:has-text("1° tempo")').click();
    ok('altri mercati: 1° tempo', (await sim.locator('tbody tr').count()) >= 2);
    await sim.locator('.sim-grp .seg button:has-text("1 X 2")').click();
    const n1 = await sim.locator('.sim-intro').innerText();
    await sim.locator('.seg button:has-text("Tutti")').click();
    ok('tutti i campionati', (await sim.locator('.sim-intro').innerText()) !== n1);
    await page.screenshot({ path: `e2e/shots/simili-${tag}.png`, fullPage: true });
    ok('niente scorrimento orizzontale', await wide());
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
})();
