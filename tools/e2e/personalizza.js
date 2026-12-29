// Personalizza ("Cosa vedere"): nascondere una sezione dalla partita con l'occhio barrato, "Annulla", ritrovarla dalla riga
// in fondo alla pagina ("Mostra" e "Personalizza") e dalla pagina Impostazioni; scelta per scheda, ricordata al riavvio;
// colonne della lista partite; telefono e computer, nessuno scorrimento orizzontale.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const http = require('http');
const DATA = path.resolve('e2e/data');
let FILE; // l'app servita da un piccolo server locale: sui file aperti direttamente (file://) la memoria del browser
          // a volte non passa da una scheda all'altra, e qui serve proprio controllare che la scelta resti

(async () => {
  const srv = http.createServer((req, res) => {
    const f = path.resolve('e2e', '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(path.resolve('e2e')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  FILE = `http://127.0.0.1:${srv.address().port}/TradingAnalytics.html`;
  const out = {}, errors = [], fails = [];
  const check = (tag, name, ok) => { if (!ok) fails.push(`${tag}: ${name}`); return ok; };
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    // profilo vero (su disco): con i contesti temporanei, sui file locali la memoria a volte si perde al riavvio
    const dir = path.resolve(`e2e/profile-pers-${tag}`);
    fs.rmSync(dir, { recursive: true, force: true });
    const ctx = await chromium.launchPersistentContext(dir, { headless: true, ...opts });
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript(() => {
      if (!localStorage.getItem('ta.theme')) localStorage.setItem('ta.theme', JSON.stringify('telecronaca'));
      localStorage.setItem('ta.fulvio.on', 'false');
    });
    const page = ctx.pages()[0] ?? await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    await ctx.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    const o = out[tag] = {};
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const sec = (cid) => page.locator(`section[data-cid="${cid}"]`);

    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    const link = await page.$eval('a.mrow', (a) => a.getAttribute('href'));
    await page.goto(FILE + link + '?tab=mercati'); await page.waitForSelector('[data-tour=poisson]');
    o.hideButtons = await page.locator('.card-hide').count();
    check(tag, 'tasti nascondi nei mercati', o.hideButtons >= 2);
    // la sezione da nascondere: la previsione statistica (c'è sempre sulle partite da giocare)
    const cid = 'partita.poisson';
    const btn = sec(cid).locator('.card-hide');
    o.aria = await btn.getAttribute('aria-label');
    check(tag, 'aria-label del tasto', o.aria === 'Nascondi Probabilità stimate');
    const box = await btn.boundingBox();
    o.tapArea = box && [Math.round(box.width), Math.round(box.height)];
    check(tag, 'area di tocco 44 px', box && box.width >= 44 && box.height >= 44);
    await btn.click();
    o.goneAfterHide = await sec(cid).count() === 0;
    o.note = (await page.locator('.hidden-note').innerText()).replace(/\s+/g, ' ');
    o.toast = (await page.locator('.hide-toast').innerText()).replace(/\s+/g, ' ');
    check(tag, 'sezione sparita', o.goneAfterHide);
    check(tag, 'riga in fondo', o.note.includes('1 sezione nascosta: Probabilità stimate') && o.note.includes('Personalizza'));
    check(tag, 'avviso con Annulla', o.toast.includes('Nascosta:') && o.toast.includes('Annulla'));
    o.overflowMatch = await overflow();
    await page.screenshot({ path: `e2e/shots/pers-${tag}-partita-nascosta.png`, fullPage: true });
    // Annulla
    await page.click('.hide-toast button');
    o.backAfterUndo = await sec(cid).count() === 1 && await page.locator('.hidden-note').count() === 0 && await page.locator('.hide-toast').count() === 0;
    check(tag, 'Annulla la riporta', o.backAfterUndo);
    // nascondi di nuovo → "Mostra" dalla riga in fondo
    await sec(cid).locator('.card-hide').click();
    await page.locator('.hidden-note button').click();
    o.backAfterShow = await sec(cid).count() === 1 && await page.locator('.hidden-note').count() === 0;
    check(tag, 'Mostra dalla riga in fondo', o.backAfterShow);
    // nascondi di nuovo → "Personalizza" porta in Impostazioni, con l'interruttore spento
    await sec(cid).locator('.card-hide').click();
    await page.locator('.hidden-note a:has-text("Personalizza")').click();
    await page.waitForSelector('[data-tour=vis]');
    o.hash = await page.evaluate(() => location.hash);
    const sw = page.locator(`.vis-row[data-cid="${cid}"]`);
    o.switchOff = await sw.getAttribute('aria-checked') === 'false';
    o.partitaOpen = await page.locator('details.vis-page:has(.vis-row[data-cid="partita.poisson"])').evaluate((d) => d.open);
    o.homeClosed = await page.locator('details.vis-page:has(.vis-row[data-cid="home.col.gg"])').evaluate((d) => !d.open);
    o.summary = (await page.locator('details.vis-page[open] > summary').first().innerText()).replace(/\s+/g, ' ');
    check(tag, 'Impostazioni aperta', o.hash === '#/impostazioni?tab=vedere');
    check(tag, 'interruttore spento e pagina aperta', o.switchOff && o.partitaOpen && o.homeClosed && /^Pagina partita \d+ accese su \d+$/.test(o.summary));
    o.overflowSettings = await overflow();
    await page.screenshot({ path: `e2e/shots/pers-${tag}-impostazioni.png`, fullPage: true });
    await sw.click();
    o.switchOn = await sw.getAttribute('aria-checked') === 'true';
    check(tag, 'interruttore riacceso', o.switchOn);
    await page.goto(FILE + link + '?tab=mercati'); await page.waitForSelector('[data-tour=poisson]');
    check(tag, 'sezione tornata sulla partita', await sec(cid).count() === 1);

    // scelta per scheda e ricordata al riavvio: nascondo la prima sezione della scheda Statistiche
    await page.locator('.tabs a:has-text("Squadre")').first().click();
    const STATS = ['partita.profili', 'partita.confronto', 'partita.scala', 'partita.segnali', 'partita.sede', 'partita.storico', 'partita.periodo'];
    await page.waitForFunction(() => /tab=(squadre|statistiche)/.test(location.hash) && !document.querySelector('[data-tour=poisson]'));
    await page.waitForSelector(STATS.map((c) => `section[data-cid="${c}"] .card-hide`).join(', '));
    const cid2 = await page.locator(STATS.map((c) => `section[data-cid="${c}"]`).join(', ')).first().getAttribute('data-cid');
    await sec(cid2).locator('.card-hide').click();
    o.cid2 = cid2;
    // riapro l'app in una scheda nuova del browser, dopo che la scelta è stata salvata
    await page.waitForFunction((c) => (localStorage.getItem('ta.layout') ?? '').includes(c), cid2);
    const again = await ctx.newPage();
    again.on('pageerror', (e) => errors.push(`${tag} (riaperta): ${e.message}`));
    await again.bringToFront(); // una scheda in secondo piano non si disegna
    await again.goto(page.url());
    await again.waitForFunction(() => document.querySelector('.hidden-note') && document.querySelector('.vs'), null, { polling: 250, timeout: 30000 });
    o.stillHiddenAfterRestart = await again.locator(`section[data-cid="${cid2}"]`).count() === 0 && await again.locator('.vs').count() === 1;
    check(tag, 'ricordata riaprendo l\'app', o.stillHiddenAfterRestart);
    await again.close(); await page.bringToFront();
    await page.locator('.tabs a:has-text("Mercati")').first().click();
    await page.waitForSelector('[data-tour=poisson]');
    o.noteOnOtherTab = await page.locator('.hidden-note').count();
    check(tag, 'la riga in fondo conta solo la scheda aperta', o.noteOnOtherTab === 0);
    // Impostazioni: "Mostra tutto (1)"
    await page.goto(FILE + '#/impostazioni?tab=vedere'); await page.waitForSelector('[data-tour=vis]');
    await page.locator('[data-tour=vis] button:has-text("Mostra tutto (1)")').click();
    o.allShown = await page.evaluate(() => JSON.parse(localStorage.getItem('ta.layout')).hidden.length === 0);
    check(tag, 'Mostra tutto', o.allShown);

    // colonne della lista partite: tolgo GG (e su computer anche 1 X 2)
    await page.locator('.vis-page:has(.vis-row[data-cid="home.col.gg"]) > summary').click();
    await page.locator('.vis-row[data-cid="home.col.gg"]').click();
    if (tag === 'desk') await page.locator('.vis-row[data-cid="home.col.1x2"]').click();
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    o.ggCells = await page.locator('a.mrow .gg').count();
    o.o25Cells = await page.locator('a.mrow .o25').count();
    o.x12Cells = await page.locator('a.mrow .x12').count();
    const row = page.locator('a.mrow').first();
    o.rowFits = await row.evaluate((a) => { const r = a.getBoundingClientRect(); return [...a.children].every((c) => c.getBoundingClientRect().right <= r.right + 1); });
    o.cols = await row.evaluate((a) => getComputedStyle(a).gridTemplateColumns.split(' ').length);
    o.homeNote = (await page.locator('.hidden-note').innerText()).replace(/\s+/g, ' ');
    check(tag, 'colonna GG tolta, O2,5 rimasta', o.ggCells === 0 && o.o25Cells > 0 && (tag === 'mob' || o.x12Cells === 0));
    check(tag, 'riga della lista senza celle fuori posto', o.rowFits);
    o.overflowHome = await overflow();
    await page.screenshot({ path: `e2e/shots/pers-${tag}-lista.png` });
    await page.locator('.hidden-note button').click();
    o.ggBack = await page.locator('a.mrow .gg').count() > 0;
    check(tag, 'colonne di nuovo tutte', o.ggBack);
    for (const k of ['overflowMatch', 'overflowSettings', 'overflowHome']) check(tag, `nessuno scorrimento orizzontale (${k})`, o[k] <= 0);
    await ctx.close();
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length) process.exitCode = 1;
  srv.close();
})();
