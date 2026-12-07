// Schedina: + dalla previsione della partita (anche due giocate sulla stessa partita), chip delle altre giocate,
// pagina con il conto (ricalcolato qui da zero), valore e statistiche per scelta, punto debole, scelta a mano con la virgola, importo, togli/svuota; telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');

// tabella dei risultati esatti rifatta qui (Poisson + Dixon-Coles, rho −0,1, fino a 10 gol)
const fact = (k) => (k <= 1 ? 1 : k * fact(k - 1)), po = (k, l) => Math.exp(-l) * l ** k / fact(k);
function joint(lh, la, f) {
  let tot = 0, hit = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const t = i === 0 && j === 0 ? 1 + lh * la * 0.1 : i === 0 && j === 1 ? 1 - lh * 0.1 : i === 1 && j === 0 ? 1 - la * 0.1 : i === 1 && j === 1 ? 1.1 : 1;
    const p = po(i, lh) * po(j, la) * t; tot += p; if (f(i, j)) hit += p;
  }
  return hit / tot;
}

(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    const ctx = await b.newContext(opts);
    await ctx.addInitScript(() => { localStorage.setItem('ta.theme', JSON.stringify('notturna')); localStorage.setItem('ta.fulvio.on', 'false'); });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    page.on('dialog', (d) => d.accept());
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    const o = out[tag] = {};
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    const links = await page.$$eval('a.mrow', (as) => as.map((a) => a.getAttribute('href')));
    // partita 1: "1" e "Over 2,5" dalla tabella; partita 2: "X2" dalle altre giocate
    await page.goto(FILE + links[0]); await page.waitForSelector('[data-tour=poisson] .addleg');
    await page.click('[data-tour=poisson] tr:has(td:text-is("1")) .addleg');
    await page.click('[data-tour=poisson] tr:has(td:text-is("Over 2,5")) .addleg');
    o.pressed = await page.locator('[data-tour=poisson] .addleg.on').count();
    o.navCount = await page.locator('.nav-count').innerText();
    await page.locator('[data-tour=poisson]').screenshot({ path: `e2e/shots/sch-${tag}-partita.png` });
    await page.goto(FILE + links[1]); await page.waitForSelector('.moreleg');
    await page.click('.moreleg .chip:has-text("X2")');
    o.chipOn = await page.locator('.moreleg .chip.on').count();
    await page.click('.moreleg a.chip.go');
    await page.waitForSelector('.legs .leg');
    o.legs = await page.locator('.legs .leg').count();
    const legs = await page.evaluate(() => JSON.parse(localStorage.getItem('ta.schedina')));
    // ricalcolo indipendente: (1 e Over 2,5 insieme sulla partita 1) × X2 della partita 2
    const [a1, a2, b1] = legs;
    const pA = joint(a1.lh, a1.la, (i, j) => i > j && i + j > 2), pB = joint(b1.lh, b1.la, (i, j) => i <= j);
    const expP = pA * pB, expOdd = a1.odd * a2.odd;
    o.expected = { p: Math.round(expP * 100), oddNoX2: +expOdd.toFixed(2) };
    o.tileP = await page.locator('.sch-tiles .tile').nth(0).innerText();
    o.okP = o.tileP.startsWith(`${Math.round(expP * 100)}%`);
    o.oddMissing = (await page.locator('.sch-tiles .tile').nth(2).locator('b').innerText()) === '—'; // X2 senza quota dalle fonti
    // scrivo la quota del X2 con la virgola: la quota della schedina è il prodotto
    await page.locator('.legs .leg').nth(2).locator('.leg-q input').fill('1,45');
    const oddShown = await page.locator('.sch-tiles .tile').nth(2).locator('b').innerText();
    o.okOdd = oddShown === (expOdd * 1.45).toFixed(2);
    // importo 10 → se entra tutta = 10 × quota
    await page.locator('.sch-stake input').fill('10');
    const win = (await page.locator('.sch-stake dd').first().innerText()).replace(/\s/g, ' ');
    o.okWin = win === `${(10 * expOdd * 1.45).toFixed(2).replace('.', ',')} €`;
    o.notes = (await page.locator('.sch-notes').innerText()).replace(/\s+/g, ' ').slice(0, 400);
    o.sameMatchNote = o.notes.includes('stessa partita');
    // scelta per scelta: equa, valore, stagione; il punto debole segnato
    o.legMore = (await page.locator('.legs .leg').first().locator('.leg-more').innerText()).replace(/\s+/g, ' ');
    o.weak = await page.locator('.legs .leg.weak').count();
    o.weakNote = o.notes.includes('punto debole');
    // scelta a mano
    await page.click('button:has-text("+ Aggiungi a mano")');
    await page.fill('.manual input >> nth=0', 'Roma – Lazio, GG');
    await page.locator('.manual input').nth(1).fill('55,5');
    await page.locator('.manual input').nth(2).fill('1,8');
    await page.click('.manual button[type=submit]');
    o.legsAfterManual = await page.locator('.legs .leg').count();
    o.okManual = (await page.locator('.sch-tiles .tile').nth(0).innerText()).startsWith(`${Math.round(expP * 0.555 * 100)}%`);
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `e2e/shots/sch-${tag}-pagina.png`, fullPage: true });
    // togli e svuota
    await page.locator('.legs .leg .leg-x').first().click();
    o.afterRemove = await page.locator('.legs .leg').count();
    await page.click('button:has-text("Svuota")');
    o.empty = await page.locator('.legs').count() === 0 && await page.locator('.nav-count').count() === 0;
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close();
})();
