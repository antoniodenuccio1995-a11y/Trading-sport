// 1.22 · Capire la partita: Sintesi, minuto per minuto, onda, reazione, collegamenti delle vecchie schede.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [], fails = [];
  for (const [tag, opts] of [['desk', { viewport: { width: 1360, height: 900 } }], ['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }]]) {
    const ctx = await b.newContext(opts);
    await ctx.addInitScript(() => { localStorage.setItem('ta.theme', JSON.stringify(window.name || 'telecronaca')); localStorage.setItem('ta.fulvio.on', 'false'); });
    const page = await ctx.newPage(), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${tag}: ${m.text().slice(0, 200)}`); });
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const m = new URL(route.request().url()).pathname.match(/ta-data\/(.*)$/), headers = { 'access-control-allow-origin': '*' };
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers });
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    const link = await page.$eval('a.mrow', (a) => a.getAttribute('href'));
    // Sintesi: si apre da sola, è corta e porta alle altre schede
    await page.goto(FILE + link); await page.waitForSelector('[data-cid="partita.sintesi"]'); await page.waitForTimeout(500);
    ok('sintesi larghezza', await wide());
    o.altezzaSchermi = await page.evaluate(() => +(document.documentElement.scrollHeight / innerHeight).toFixed(1));
    ok('sintesi corta', o.altezzaSchermi <= 2.6);
    await page.screenshot({ path: `e2e/shots/capire-${tag}-sintesi.png`, fullPage: true });
    await page.locator('.sy-row:has-text("intervallo")').click(); await page.waitForSelector('[data-cid="partita.live"]'); await page.waitForTimeout(500);
    ok('minuti larghezza', await wide());
    const pct = async (row) => Number((await page.locator(`.lv-t tr:has(td:text-is("${row}")) td:nth-child(2)`).innerText()).replace(/\D/g, ''));
    const first = async () => (await page.locator('.lv-t tbody td:nth-child(2)').allInnerTexts()).slice(0, 3).map((x) => Number(x.replace(/\D/g, '')));
    // al fischio d'inizio i numeri sono quelli della barra in alto
    await page.locator('.lv-quick button:has-text("Inizio")').click();
    const bar = await page.$$eval('.vs ~ .bar3 > div, .card .bar3 > div', (d) => d.slice(0, 3).map((x) => Number(x.textContent.split('·')[1].replace(/\D/g, ''))));
    ok('inizio uguale alla vigilia', JSON.stringify(await first()) === JSON.stringify(bar));
    await page.locator('.lv-quick button:has-text("60")').click();
    const g60 = await pct('Almeno un altro gol'); await page.locator('.lv-quick button:has-text("85")').click(); const g85 = await pct('Almeno un altro gol');
    ok('meno tempo, meno gol', g85 < g60);
    const x0 = (await first())[0]; await page.locator('.lv-step button:has-text("+")').first().click();
    ok('col vantaggio il segno 1 sale', (await first())[0] > x0 + 30);
    ok('somma 1X2 circa 100', Math.abs((await first()).reduce((a, c) => a + c, 0) - 100) <= 1);
    await page.locator('.lv-min input').focus(); await page.keyboard.press('ArrowLeft');
    ok('cursore da tastiera', (await page.locator('.lv-min label b').innerText()) === "84'");
    if (tag === 'mob') ok('tasti grandi', await page.evaluate(() => [...document.querySelectorAll('.lv-step .btn, .lv-quick .chip')].every((x) => x.offsetHeight >= 40)));
    await page.locator('.lv-ct button:has-text("Over")').click();
    ok('onda presente', await page.locator('.wv-area').count() === 2);
    ok('reazione presente', await page.locator('.rx-row').count() >= 6);
    ok('niente simboli di troppo', !/[$]/.test(await page.locator('main').first().innerText()));
    ok('tabelle intere', await page.evaluate(() => [...document.querySelectorAll('.lv-t, .wv-t')].every((x) => x.parentElement.scrollWidth <= x.parentElement.clientWidth + 1)));
    // valore al tocco sull'onda
    await page.locator('.wv').scrollIntoViewIfNeeded(); await page.locator('.wv .hit').first().click(); await page.waitForTimeout(150);
    ok('valore al tocco', /segna/.test(await page.locator('.chart-tip').innerText()));
    await page.mouse.wheel(0, 40); await page.waitForTimeout(300);
    await page.screenshot({ path: `e2e/shots/capire-${tag}-minuti.png`, fullPage: true });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'classica'; }); await page.waitForTimeout(200);
    await page.screenshot({ path: `e2e/shots/capire-${tag}-chiaro.png`, fullPage: true });
    if (tag === 'mob') for (const w of [320, 360, 430]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(150); ok(`larghezza ${w}`, await wide() && await page.evaluate(() => [...document.querySelectorAll('.lv-t, .wv-t')].every((x) => x.parentElement.scrollWidth <= x.parentElement.clientWidth + 1))); }
    if (tag === 'mob') await page.setViewportSize({ width: 390, height: 844 });
    for (const [t, sel] of [['panoramica', '[data-cid="partita.sintesi"]'], ['classifica', '[data-cid="partita.classifica"]'], ['mercati', '[data-tour=poisson]'], ['tempi', '[data-tour=halves]'], ['statistiche', '[data-cid="partita.profili"]'], ['forma', '[data-tour=last10]']]) {
      await page.goto(FILE + link + '?tab=' + t); await page.waitForSelector(sel); await page.waitForTimeout(200);
      ok(`scheda ${t}`, await page.locator('.tabs a.on').count() === 1 && await wide());
    }
    // un campionato in cui la fonte dice chi ha segnato: compare anche il primo gol
    await page.goto(FILE + '#/lega/D1?tab=calendario'); await page.waitForSelector('a[href*="partita"]');
    const de = await page.$eval('a[href*="partita"]', (a) => a.getAttribute('href').split('?')[0]);
    await page.goto(FILE + de + '?tab=minuti'); await page.waitForSelector('[data-cid="partita.reazione"]'); await page.waitForTimeout(300);
    ok('primo gol', await page.locator('.rx h3:has-text("segna per prima")').count() === 1 && await wide());
    await page.locator('[data-cid="partita.reazione"]').screenshot({ path: `e2e/shots/capire-${tag}-reazione.png` });
    await ctx.close();
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  await b.close();
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
