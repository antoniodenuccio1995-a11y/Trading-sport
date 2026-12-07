// Il parere da solo: all'apertura di una scheda il capitano dice la sua senza essere toccato (una volta per scheda
// nella sessione, dopo la proposta del giro se c'è); con l'interruttore nel pannello smette; nascosto non parla.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    const ctx = await b.newContext(opts);
    // benvenuto già visto e giri già proposti: resta solo il parere automatico
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1');
      localStorage.setItem('ta.theme', JSON.stringify('notturna'));
      localStorage.setItem('ta.fulvio.seen', JSON.stringify(['welcome']));
      localStorage.setItem('ta.fulvio.offered', JSON.stringify(['welcome', 'home', 'match:panoramica', 'match:statistiche', 'schedina']));
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    const o = out[tag] = {};
    const strip = () => page.locator('.fstrip');
    // 1) home: dopo l'entrata arriva il parere da solo
    const t0 = Date.now();
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    await page.waitForSelector('.fstrip .ftag:has-text("Il parere")', { timeout: 12000 });
    o.homeAfterMs = Date.now() - t0;
    o.home = (await strip().innerText()).replace(/\s+/g, ' ').slice(0, 220);
    o.homeNotes = await page.locator('.fstrip-body li, .fstrip-body p').count();
    await page.screenshot({ path: `e2e/shots/auto-${tag}-home.png` });
    await page.click('.fstrip .fx');
    // 2) partita: parere della scheda (con "Tutto il parere" se le cose da dire sono più di due)
    const h = await page.getAttribute('a.mrow', 'href');
    await page.evaluate((x) => { location.hash = x; }, h);
    await page.waitForSelector('.fstrip .ftag:has-text("Il parere")', { timeout: 8000 });
    o.match = (await strip().innerText()).replace(/\s+/g, ' ').slice(0, 260);
    o.outfit = await page.getAttribute('.fulvio-dock .fv', 'data-outfit');
    await page.screenshot({ path: `e2e/shots/auto-${tag}-partita.png` });
    if (await page.locator('.fstrip button:has-text("Tutto il parere")').count()) {
      await page.click('.fstrip button:has-text("Tutto il parere")');
      o.allNotes = await page.locator('.fstrip-body li').count();
    }
    await page.click('.fstrip .fx');
    // 3) di nuovo in home: già detto in questa sessione, niente ripetizione
    await page.evaluate(() => { location.hash = '#/?d=2026-11-08'; });
    await page.waitForTimeout(3500);
    o.noRepeat = (await strip().count()) === 0;
    // 4) interruttore nel pannello: spento, una scheda nuova non porta il parere
    await page.locator('.fulvio-dock').click(); await page.waitForSelector('.fpanel');
    o.switchBefore = await page.getAttribute('.fpanel .fswitch', 'aria-checked');
    await page.click('.fpanel .fswitch');
    o.switchAfter = await page.getAttribute('.fpanel .fswitch', 'aria-checked');
    o.saved = await page.evaluate(() => localStorage.getItem('ta.fulvio.auto'));
    await page.screenshot({ path: `e2e/shots/auto-${tag}-pannello.png` });
    await page.keyboard.press('Escape');
    await page.evaluate((x) => { location.hash = x + '?tab=statistiche'; }, h);
    await page.waitForSelector('[data-tour=compare]'); await page.waitForTimeout(3500);
    o.offStaysQuiet = (await strip().count()) === 0;
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close();
})();
