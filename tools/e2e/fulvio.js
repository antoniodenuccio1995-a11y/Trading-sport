// L'assistente (il capitano): benvenuto, giro con riflettore e camminata, proposta del giro di una scheda,
// trascinamento, striscia con il tempo, pannello, abito per pagina, nascondi/mostra, risultati completi.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    const ctx = await b.newContext(opts);
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript(() => localStorage.setItem('ta.theme', JSON.stringify('notturna')));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    const o = out[tag] = {};
    const dock = () => page.locator('.fulvio-dock');
    const box = async () => { const r = await dock().boundingBox(); return r && { x: Math.round(r.x), y: Math.round(r.y) }; };
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    // 1) benvenuto alla prima apertura
    await page.waitForSelector('.fstrip:has-text("Benvenuto in squadra")', { timeout: 15000 });
    o.welcome = (await page.locator('.fstrip').innerText()).replace(/\s+/g, ' ').slice(0, 160);
    o.outfitHome = await page.getAttribute('.fulvio-dock .fv', 'data-outfit');
    o.start = await box();
    await page.screenshot({ path: `e2e/shots/fv-${tag}-welcome.png` });
    // 2) giro dell'app: riflettore, l'assistente cammina vicino all'elemento, fino a "Fine"
    await page.click('.fstrip button:has-text("Andiamo")');
    await page.waitForSelector('.tour-block');
    await page.click('.fstrip button:has-text("Avanti")');
    await page.waitForSelector('.tour-spot'); await page.waitForTimeout(650);
    o.walking = await page.getAttribute('.fulvio-dock .fv', 'data-action'); // cammina o corre verso il menu
    await page.waitForTimeout(1800);
    o.afterWalk = await box();
    o.tourStep = (await page.locator('.fstrip .fprog').innerText());
    await page.screenshot({ path: `e2e/shots/fv-${tag}-tour.png` });
    for (let i = 0; i < 8 && await page.locator('.fstrip button:has-text("Avanti")').count(); i++) { await page.click('.fstrip button:has-text("Avanti")'); await page.waitForTimeout(500); }
    await page.click('.fstrip button:has-text("Fine")');
    await page.waitForSelector('.fstrip:has-text("Così si fa")', { timeout: 10000 });
    o.tourEnd = await page.locator('.tour-block').count();
    // 3) alla chiusura del messaggio arriva la proposta del giro della scheda "Partite"
    await page.click('.fstrip .fx');
    await page.waitForSelector('.fstrip:has-text("Prima volta qui?")', { timeout: 10000 });
    o.offer = (await page.locator('.fstrip').innerText()).replace(/\s+/g, ' ').slice(0, 120);
    o.timer = await page.evaluate(() => getComputedStyle(document.querySelector('.fstrip'), '::after').animationDuration);
    await page.click('.fstrip button:has-text("Dopo")');
    // 4) trascinamento: in volo mentre lo sposti, posizione ricordata
    await page.waitForTimeout(600);
    const s0 = await box(), sz = await dock().boundingBox();
    await page.mouse.move(s0.x + sz.width / 2, s0.y + sz.height / 2); await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(s0.x + sz.width / 2 - k * 18, s0.y + sz.height / 2 - k * 20);
    o.dragAction = await page.getAttribute('.fulvio-dock .fv', 'data-action');
    await page.screenshot({ path: `e2e/shots/fv-${tag}-drag.png` });
    await page.mouse.up(); await page.waitForTimeout(600);
    o.dropped = await box();
    o.savedPos = await page.evaluate(() => localStorage.getItem('ta.fulvio.pos'));
    // 5) pannello con il tocco e parere nella striscia
    await dock().click(); await page.waitForSelector('.fpanel');
    o.panel = (await page.locator('.fpanel').innerText()).replace(/\s+/g, ' ').slice(0, 220);
    await page.screenshot({ path: `e2e/shots/fv-${tag}-panel.png` });
    await page.click('.fpanel button:has-text("Il parere su questa scheda")');
    await page.waitForSelector('.fstrip .ftag:has-text("Il parere")');
    o.parere = (await page.locator('.fstrip').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await page.waitForTimeout(700); // mezza piroetta del cambio d'abito
    o.outfitParere = await page.getAttribute('.fulvio-dock .fv', 'data-outfit');
    await page.screenshot({ path: `e2e/shots/fv-${tag}-parere.png` });
    await page.click('.fstrip .fx');
    // 6) analisi partita: giro della scheda Statistiche dal pannello, abito da analista nel parere
    const h = await page.getAttribute('a.mrow', 'href');
    await page.goto(FILE + h + '?tab=statistiche'); await page.waitForSelector('[data-tour=compare]');
    await page.evaluate(() => localStorage.setItem('ta.fulvio.quiet', 'true'));
    await page.waitForTimeout(400);
    await dock().click(); await page.waitForSelector('.fpanel');
    await page.click('.fpanel button:has-text("Giro di questa scheda")');
    await page.waitForSelector('.tour-spot'); await page.click('.fstrip button:has-text("Avanti")'); await page.waitForTimeout(1500);
    o.spotOnCompare = await page.evaluate(() => { const s = document.querySelector('.tour-spot').getBoundingClientRect(), c = document.querySelector('[data-tour=compare]').getBoundingClientRect(); return Math.abs(s.top - Math.max(4, c.top - 6)) < 4 && Math.abs(s.left - Math.max(4, c.left - 6)) < 4 && s.bottom <= innerHeight; });
    o.stripAt = await page.evaluate(() => document.querySelector('.fstrip').classList.contains('top') ? 'top' : 'bottom');
    await page.screenshot({ path: `e2e/shots/fv-${tag}-tour-stats.png` });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    o.escClosed = (await page.locator('.tour-block').count()) === 0;
    // 7) registro senza accesso: tuta da allenatore
    await page.goto(FILE + '#/registro'); await page.waitForSelector('[data-tour=login]'); await page.waitForTimeout(900);
    o.outfitRegistro = await page.getAttribute('.fulvio-dock .fv', 'data-outfit');
    // 8) risultati completi: forma (Vedi tutte) e risultati del campionato a pagine
    await page.goto(FILE + h + '?tab=forma'); await page.waitForSelector('[data-tour=last10]');
    const before = await page.locator('[data-tour=last10] .card').first().locator('tbody tr').count();
    await page.locator('[data-tour=last10] .see-all button').first().click();
    o.forma = { before, after: await page.locator('[data-tour=last10] .card').first().locator('tbody tr').count(), label: await page.locator('[data-tour=last10] .see-all button').first().innerText() };
    await page.locator('[data-tour=last10] .card').first().screenshot({ path: `e2e/shots/fv-${tag}-forma-tutte.png` });
    await page.goto(FILE + '#/lega/I1?tab=risultati'); await page.waitForSelector('[data-tour=results] tbody tr');
    o.risultati = { rows: await page.locator('[data-tour=results] tbody tr').count(), pager: (await page.locator('[data-tour=results] .pager-info').innerText()).replace(/\s+/g, ' ') };
    await page.goto(FILE + '#/lega/I1?tab=calendario'); await page.waitForSelector('[data-tour=results]');
    o.calendario = await page.locator('[data-tour=results] tbody tr').count();
    // 9) nascondi dal pannello, rimetti dal menu
    await dock().click(); await page.waitForSelector('.fpanel');
    await page.click('.fpanel button:has-text("Nascondi ")'); await page.waitForTimeout(300);
    o.hidden = (await dock().count()) === 0;
    if (tag === 'mob') { await page.click('.top-menu'); await page.waitForTimeout(300); }
    await page.click('.fulvio-menu button:has-text("Mostra ")'); await page.waitForSelector('.fulvio-dock');
    o.shownAgain = (await dock().count()) === 1;
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close();
})();
