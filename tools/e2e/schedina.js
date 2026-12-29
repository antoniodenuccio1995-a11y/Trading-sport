// Schedina da bookmaker: una riga per partita. Due giocate sulla stessa partita diventano una combo (una quota),
// giocate incompatibili rifiutate, "Tutti i mercati" (doppia chance, multigol, tempi), conto ricalcolato qui da zero,
// quote con la virgola, importo, giocata a mano, togli una giocata dalla combo, togli/svuota; telefono e computer.
// Dalla 1.14 le quote le inserisce sempre chi gioca: l'app non ne mette nessuna da sola.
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
const tile = (sec, group, k) => `[data-tour=allmarkets] .mk-group:has(h3:text-is("${group}")) .mk:has(.mk-k:text-is("${k}"))`;

(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    const ctx = await b.newContext(opts);
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript(() => { localStorage.setItem('ta.theme', JSON.stringify('telecronaca')); localStorage.setItem('ta.fulvio.on', 'false'); });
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
    // partita 1: "1" e poi "Over 2,5" dalla tabella → combo; "X" viene rifiutata (non può uscire con "1")
    await page.goto(FILE + links[0] + '?tab=mercati'); await page.waitForSelector('[data-tour=poisson] .addleg');
    await page.click('[data-tour=poisson] tr:has(td:text-is("1")) .addleg');
    await page.click('[data-tour=poisson] tr:has(td:text-is("Over 2,5")) .addleg');
    o.comboMsg = (await page.locator('.slip-msg').innerText()).slice(0, 80);
    await page.click('[data-tour=poisson] tr:has(td:text-is("X")) .addleg');
    o.refused = await page.locator('.slip-msg.ko').count() === 1;
    o.pressed = await page.locator('[data-tour=poisson] .addleg.on').count();
    o.slip = (await page.locator('.slip-now').innerText()).replace(/\s+/g, ' ');
    o.navCount = await page.locator('.nav-count').innerText();
    // in "Tutti i mercati" le giocate già prese sono accese anche lì
    o.tilesOn = await page.locator('[data-tour=allmarkets] .mk.on').count();
    await page.locator('[data-tour=allmarkets]').screenshot({ path: `e2e/shots/sch-${tag}-mercati.png` });
    await page.click('[data-tour=allmarkets] .seg button:has-text("Tempi")');
    o.pf = await page.locator(tile('tempi', 'Parziale/Finale', '1/1')).count();
    await page.locator('[data-tour=allmarkets]').screenshot({ path: `e2e/shots/sch-${tag}-tempi.png` });
    // partita 2: X2 da "Tutti i mercati"; partita 3: Multigol 2-4
    await page.goto(FILE + links[1] + '?tab=mercati'); await page.waitForSelector('[data-tour=allmarkets] .mk');
    o.keptSection = await page.locator('[data-tour=allmarkets] .seg button.on').innerText(); // resta "Tempi"
    await page.click('[data-tour=allmarkets] .seg button:has-text("Principali")');
    await page.click(tile('principali', 'Doppia chance', 'X2'));
    await page.goto(FILE + links[2] + '?tab=mercati'); await page.waitForSelector('[data-tour=allmarkets] .mk');
    await page.click('[data-tour=allmarkets] .seg button:has-text("Gol")');
    await page.click(tile('gol', 'Multigol', '2-4'));
    await page.click('.slipbar a.chip.go');
    await page.waitForSelector('.legs .leg');
    o.legs = await page.locator('.legs .leg').count();
    o.comboRow = await page.locator('.legs .leg.combo .pick-chip').count();
    const legs = await page.evaluate(() => JSON.parse(localStorage.getItem('ta.schedina')));
    // ricalcolo indipendente: (1 e Over 2,5 insieme) × X2 × Multigol 2-4
    const [a, bb, c] = legs;
    o.evs = legs.map((l) => l.evs.join('+'));
    const pA = joint(a.mm.lh, a.mm.la, (i, j) => i > j && i + j > 2), pB = joint(bb.mm.lh, bb.mm.la, (i, j) => i <= j), pC = joint(c.mm.lh, c.mm.la, (i, j) => i + j >= 2 && i + j <= 4);
    const expP = pA * pB * pC;
    o.tileP = await page.locator('.sch-tiles .tile').nth(0).innerText();
    o.okP = o.tileP.startsWith(`${Math.round(expP * 100)}%`);
    o.noPrefill = legs.every((l) => l.odd === null) && (await page.locator('.sch-tiles .tile').nth(1).locator('b').innerText()) === '—'; // nessuna quota messa dall'app
    o.missingNote = (await page.locator('.sch-notes').innerText()).includes('Inserisci le 3 quote mancanti');
    // quote scritte con la virgola: la quota della schedina è il prodotto (la combo ha una quota sola)
    const rows = page.locator('.legs .leg');
    await rows.nth(0).locator('.leg-q input').fill('3,1');
    // scritte una cifra alla volta, come con la tastiera del telefono: "1" da solo non è una quota, ma il campo non deve svuotarsi
    await rows.nth(1).locator('.leg-q input').fill('');
    await rows.nth(1).locator('.leg-q input').pressSequentially('1,45', { delay: 40 });
    o.typedShown = await rows.nth(1).locator('.leg-q input').inputValue();
    await rows.nth(2).locator('.leg-q input').fill('');
    await rows.nth(2).locator('.leg-q input').pressSequentially('1,9', { delay: 40 });
    await page.locator('.sch-rule').click(); // esco dal campo
    o.typedAfterBlur = await rows.nth(2).locator('.leg-q input').inputValue();
    o.okTyped = o.typedShown === '1,45' && o.typedAfterBlur === '1,9';
    const expOdd = 3.1 * 1.45 * 1.9;
    o.oddShown = await page.locator('.sch-tiles .tile').nth(1).locator('b').innerText();
    o.okOdd = o.oddShown === expOdd.toFixed(2);
    await page.locator('.sch-stake input').fill('10');
    const win = (await page.locator('.sch-stake dd').first().innerText()).replace(/\s/g, ' ');
    o.okWin = win === `${(10 * expOdd).toFixed(2).replace('.', ',')} €`;
    const notes = (await page.locator('.sch-notes').innerText()).replace(/\s+/g, ' ');
    o.notes = notes.slice(0, 300);
    o.valueNote = /^Value [+−]?\d+%/.test(notes);
    const text = await page.locator('main').innerText();
    o.noOldWords = !/entra tutta|punto debole|salta per una|secondo il modello|valore atteso/i.test(text);
    o.legMore = (await rows.first().locator('.leg-more').innerText()).replace(/\s+/g, ' ');
    o.weak = await page.locator('.legs .leg.weak').count();
    o.rule = (await page.locator('.sch-rule').innerText()).includes('solo puntate a favore');
    o.helpline = (await page.locator('[data-tour=conto] .note').innerText()).includes('800 55 88 22');
    // giocata a mano
    await page.click('button:has-text("+ Aggiungi a mano")');
    await page.fill('.manual input >> nth=0', 'Roma – Lazio, GG');
    await page.locator('.manual input').nth(1).fill('55,5');
    await page.locator('.manual input').nth(2).fill('1,8');
    await page.click('.manual button[type=submit]');
    o.legsAfterManual = await page.locator('.legs .leg').count();
    o.okManual = (await page.locator('.sch-tiles .tile').nth(0).innerText()).startsWith(`${Math.round(expP * 0.555 * 100)}%`);
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `e2e/shots/sch-${tag}-pagina.png`, fullPage: true });
    // tolgo "Over 2,5" dalla combo: resta "1" semplice e la quota va reinserita (quella della combo non vale più)
    await page.click('.legs .leg.combo .pick-chip:has-text("Over 2,5") button');
    o.afterChip = await page.locator('.legs .leg.combo').count() === 0 && (await rows.nth(0).locator('.leg-pick').innerText()).trim() === '1'
      && (await rows.nth(0).locator('.leg-q input').inputValue()) === '';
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
