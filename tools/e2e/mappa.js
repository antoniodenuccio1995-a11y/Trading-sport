// Globo dei campionati (pagina Partite): forme caricate a parte, gira da solo, prima si sceglie il continente (Asia da sbloccare),
// si ferma sul paese scelto, tocco sul nome e sul globo, trascinamento, rotellina, zoom, "Torna sull'Europa", link al campionato, sezione nascondibile;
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
    const cv = sec.locator('canvas.globe');
    // vista semplice: il globo si apre con la sua riga
    check(tag, 'globo chiuso in una riga', await cv.count() === 0 && await page.locator('.globe-row').count() === 1);
    await page.locator('.globe-row').click();
    await cv.waitFor({ timeout: 20000 });
    await sec.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    check(tag, 'prima si sceglie il continente', await sec.locator('.lmap-pick').count() === 1 && await sec.locator('.lmap-countries').count() === 0);
    const box = await cv.boundingBox();
    o.globoPx = `${Math.round(box.width)}×${Math.round(box.height)}`;
    check(tag, 'globo quadrato e dentro lo schermo', Math.abs(box.width - box.height) < 2 && box.width >= 280);
    const snap = () => cv.evaluate((c) => c.toDataURL());
    // gira da solo
    const a = await snap(); await page.waitForTimeout(700); const b = await snap();
    check(tag, 'il globo gira da solo', a !== b);
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-1.png` });

    // continenti: Asia da sbloccare (lucchetto), Europa apre i suoi paesi
    o.filtri = await sec.locator('.cfilter button').allInnerTexts();
    check(tag, 'filtri: 6 continenti', o.filtri.length === 6);
    await sec.locator('.cfilter button', { hasText: 'Asia' }).click();
    check(tag, 'Asia da sbloccare', await sec.locator('.globe-locked').count() === 1 && await sec.locator('.lmap-countries').count() === 0);
    await page.waitForTimeout(1800);
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-asia.png` });
    await sec.locator('.cfilter button', { hasText: 'Europa' }).click();
    await page.waitForTimeout(250);
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-esplode.png` });
    await page.waitForTimeout(1600);
    o.nomi = (await sec.locator('.lmap-countries button').allTextContents()).map((t) => t.replace(/\d+( [a-z]+)?$/, '').trim());
    check(tag, 'Europa mostra i suoi paesi, Italia compresa', o.nomi.length >= 4 && o.nomi.includes('Italia'));
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-europa.png` });
    // partite del giorno: i paesi che giocano hanno l'etichetta con il numero
    o.giocano = await sec.locator('.lmap-countries button .today').allTextContents();
    check(tag, 'partite del giorno sui paesi', o.giocano.length > 0);

    // nome del paese: il globo si gira verso l'Italia e compaiono i campionati
    await sec.locator('.lmap-countries button', { hasText: 'Italia' }).click();
    o.campionatiItalia = await sec.locator('.lmap-leagues a').allInnerTexts();
    check(tag, 'tocco sul nome mostra i campionati', o.campionatiItalia.length > 0);
    await page.waitForTimeout(2200);
    await page.emulateMedia({ reducedMotion: 'reduce' }); // senza la luce che pulsa, i fotogrammi devono essere uguali
    await page.waitForTimeout(100);
    const c1 = await snap(); await page.waitForTimeout(400); const c2 = await snap();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    check(tag, 'col paese scelto il globo sta fermo', c1 === c2);
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-italia.png` });
    // chiudo dal nome e tocco il centro del globo (dove ora c'è l'Italia)
    await sec.locator('.lmap-countries button', { hasText: 'Italia' }).click();
    check(tag, 'secondo tocco chiude', await sec.locator('.lmap-leagues').count() === 0);
    await cv.click({ position: { x: box.width / 2, y: box.height / 2 } });
    check(tag, 'tocco sul globo sceglie il paese', await cv.getAttribute('data-sel') === 'ITA' && await sec.locator('.lmap-leagues a').count() > 0);

    // trascinamento (mouse) e zoom
    await sec.locator('.globe-ctl button[aria-label="Allontana"]').click();
    await sec.locator('.globe-ctl button[aria-label="Allontana"]').click();
    await page.waitForTimeout(1500);
    const d1 = await snap();
    if (!tag.endsWith('mob')) {
      // rotellina: avvicina il globo e non fa scorrere la pagina
      const y0 = await page.evaluate(() => scrollY);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -400); await page.waitForTimeout(150);
      check(tag, 'rotellina: il globo cambia', d1 !== await snap());
      check(tag, 'rotellina: la pagina non scorre', await page.evaluate(() => scrollY) === y0);
      await page.mouse.wheel(0, 400); await page.waitForTimeout(150);
      const d1b = await snap();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 + 30, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(100);
      check(tag, 'trascinando il globo gira', d1b !== await snap());
    }
    await sec.screenshot({ path: `${SHOTS}/globo-${tag}-lontano.png` });
    await page.emulateMedia({ reducedMotion: 'reduce' }); // così dopo "Torna sull'Europa" il globo resta sull'Europa
    await sec.locator('.globe-ctl button[aria-label="Torna sull\'Europa"]').click();
    check(tag, 'Torna sull\'Europa toglie la scelta', await sec.locator('.lmap-leagues').count() === 0 && await sec.locator('.lmap-pick').count() === 1);
    // a globo "chiuso", un tocco sull'Italia apre prima il continente (non ancora il paese)
    await page.waitForTimeout(2200);
    await cv.click({ position: { x: box.width / 2, y: box.height / 2 - (box.width / 2 - 16) * 0.16 } }); // Nord Italia (lat 45 circa, con la prospettiva)
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    check(tag, 'tocco sul globo apre il continente', await sec.locator('.cfilter button.on', { hasText: 'Europa' }).count() === 1 && await sec.locator('.lmap-leagues').count() === 0);
    o.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(tag, 'nessuno scorrimento orizzontale', o.overflow <= 0);

    // link al campionato
    await sec.locator('.lmap-countries button', { hasText: 'Italia' }).click();
    await sec.locator('.lmap-leagues a').first().click();
    await page.waitForSelector('table.t tbody tr', { timeout: 20000 });
    o.dopoLink = await page.evaluate(() => location.hash);
    check(tag, 'il link apre il campionato', o.dopoLink.startsWith('#/lega/'));

    // stile del globo da Impostazioni
    if (tag === 'sito-desk') {
      await page.goto(`${ROOT}${file}#/impostazioni?tab=altro`);
      await page.locator('.gstyle button', { hasText: 'Ologramma' }).click();
      check(tag, 'stile scelto', await page.locator('.gstyle button[aria-checked="true"]').innerText() === 'Ologramma');
      o.stile = await page.evaluate(() => localStorage.getItem('ta.globeStyle'));
      await page.goto(`${ROOT}${file}#/?d=2026-11-08`);
      await sec.locator('canvas.globe').waitFor(); await sec.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
      await sec.screenshot({ path: `${SHOTS}/globo-${tag}-ologramma.png` });
      await page.evaluate(() => localStorage.removeItem('ta.globeStyle'));
    }

    // sezione nascondibile con l'occhio barrato
    await page.goto(`${ROOT}${file}#/?d=2026-11-08`);
    await sec.locator('canvas.globe').waitFor();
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
