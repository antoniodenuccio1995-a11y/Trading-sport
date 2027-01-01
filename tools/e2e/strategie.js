// 1.25 · Strategie: spiegazioni, numeri del passato, filtri, minuto di entrata, quota scritta; telefono e computer.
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
    await page.goto(FILE + '#/strategie');
    await page.waitForSelector('h1:has-text("Strategie")', { timeout: 20000 });
    await page.waitForSelector('.card:has-text("Lay del pareggio in diretta") .kpi');
    // menu: voce Strategie
    ok('voce di menu', await page.$('nav.nav a[href="#/strategie"]') !== null);
    const card = page.locator('.card:has-text("Lay del pareggio in diretta")');
    ok('spiegazione chiusa', /Come funziona/.test(await card.innerText()) && !/Cosa fai/i.test(await card.innerText()));
    await card.locator('summary:has-text("Come funziona")').click();
    const txt = await card.innerText();
    ok('spiegazione lay al 65', /Cosa fai/i.test(txt) && /65'/.test(txt) && /Come si esce/i.test(txt));
    const p65 = await card.locator('.kpi b').first().innerText();
    ok('percentuale vincente', /^\d+%$/.test(p65));
    ok('quota di pareggio', /\d,\d\d/.test(await card.locator('.kpi').nth(1).innerText()));
    ok('gol dopo il 65', /dopo il 65'/.test(txt));
    // quota scritta: 1,50 nel lay deve dare un rendimento più alto di 3,00
    const inp = card.locator('.strat-ctl input.input');
    await inp.fill('1,5'); await inp.blur();
    const r1 = await card.locator('.strat-mine b').innerText();
    await inp.fill('3'); await inp.blur();
    const r2 = await card.locator('.strat-mine b').innerText();
    const num = (s) => Number(s.replace('−', '-').replace('+', '').replace('%', '').replace(',', '.'));
    ok('rendimento alla quota scritta', num(r1) > num(r2) && /%$/.test(r1));
    // minuto di entrata e solo 0-0
    await card.locator('select').selectOption('75');
    ok('minuto cambiato', /dal 75'/.test(await card.innerText()));
    const n75 = await card.locator('.kpi span').first().innerText();
    await card.locator('input[type=checkbox]').check();
    const nNil = await card.locator('.kpi span').first().innerText();
    const cnt = (s) => Number((s.match(/su ([\d.]+)/) || [])[1]?.replace(/\./g, ''));
    ok('solo 0-0 riduce le partite', cnt(nNil) > 0 && cnt(nNil) < cnt(n75));
    await page.screenshot({ path: `e2e/shots/strategie-live-${tag}.png`, fullPage: tag === 'mob' });
    ok('niente scorrimento orizzontale (diretta)', await wide());
    // prima della partita
    await page.click('.seg button:has-text("Prima del via")');
    await page.waitForSelector('.card:has-text("Over 2,5 prima della partita") .kpi');
    const over = page.locator('.card:has-text("Over 2,5 prima della partita")');
    ok('rendimento prima', /rendimento sul rischio/.test(await over.innerText()));
    await over.locator('summary:has-text("Stagione per stagione")').click();
    ok('stagioni', (await over.locator('tbody tr').count()) >= 3);
    const before = await over.locator('.kpi span').nth(3).innerText();
    await page.locator('label:has-text("Quota della favorita") select').selectOption('strong');
    const after = await over.locator('.kpi span').nth(3).innerText();
    ok('filtro favorita', before !== after);
    ok('chip affidabilità', (await page.locator('.card .chip').count()) >= 5);
    await page.screenshot({ path: `e2e/shots/strategie-pre-${tag}.png`, fullPage: tag === 'mob' });
    ok('niente scorrimento orizzontale (prima)', await wide());
    // le scelte si salvano nella memoria del browser (il riavvio vero lo prova personalizza.js con un server locale:
    // da file:// Chromium a volte perde la memoria al riavvio)
    ok('scelte salvate', await page.evaluate(() => localStorage.getItem('ta.strat.kind')) === '"pre"');
    // strategie tue: copia di una pronta, numeri uguali; nuova da zero; avviso; elimina
    await page.click('.seg button:has-text("In diretta")');
    const lay = page.locator('.card:has-text("Lay del pareggio in diretta")').last();
    await lay.locator('input[type=checkbox]').uncheck().catch(() => {});
    const origP = await lay.locator('.kpi b').first().innerText();
    await lay.locator('select').selectOption('65');
    const orig65 = await lay.locator('.kpi span').first().innerText();
    await lay.locator('button:has-text("Copia e modifica")').click();
    await page.waitForSelector('.card:has-text("Modifica la strategia")');
    await page.click('.card:has-text("Modifica la strategia") button:has-text("Salva")');
    const myc = page.locator('.my-strat:has-text("(mia)")').first();
    await myc.locator('.kpi').first().waitFor();
    ok('copia con gli stessi numeri', (await myc.locator('.kpi span').first().innerText()) === orig65);
    ok('link avviso', /#\/impostazioni\?nuova=/.test(await myc.locator('a:has-text("Crea un avviso")').getAttribute('href')));
    await myc.locator('a:has-text("Crea un avviso")').click();
    await page.waitForTimeout(800);
    ok('avviso precompilato', /impostazioni/.test(page.url()) && await page.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value.includes('(mia)'))));
    await page.goBack(); await page.waitForSelector('.my-strat:has-text("(mia)")');
    ok('elenco chiuso e corto', await page.locator('.my-strat[open]').count() === 0 && /%/.test(await page.locator('.my-strat .my-n').first().innerText()));
    // 1.41 · nuova da zero: tasti al posto dei menu, risultato sul passato mentre si sceglie
    await page.click('button:has-text("+ Nuova")');
    const ed = page.locator('.card:has(.strat-form)'), res = ed.locator('.ed-res');
    const first = await res.innerText();
    await ed.locator('label:has-text("Minuto") input').fill('55'); await ed.locator('label:has-text("Minuto") input').blur();
    await ed.locator('label:has-text("Punteggio") select').selectOption('nil');
    await ed.locator('button:has-text("Back (punti)")').click();
    await ed.locator('.ed-chips button', { hasText: /^Over$/ }).click();
    await ed.locator('.ed-chips button', { hasText: /^1,5$/ }).click(); await page.waitForTimeout(600);
    ok('frase riassuntiva', /Back Over 1,5 dal 55', 0-0/i.test(await ed.locator('.strat-short').innerText()));
    const live = await res.innerText(); o.risultato = live.replace(/\s+/g, ' ');
    ok('risultato mentre si sceglie', live !== first && /\d+%\s*vincente/.test(live) && /partite/.test(live));
    ok('filtri facoltativi chiusi', !(await ed.locator('.ed-fold').evaluate((d) => d.open)));
    await ed.locator('label:has-text("La tua stima") input').fill('40'); await ed.locator('label:has-text("La tua stima") input').blur();
    ok('niente scorrimento orizzontale (modulo)', await wide());
    await ed.screenshot({ path: `e2e/shots/strategie-modulo-${tag}.png` });
    // senza nome prende quello proposto
    await ed.locator('button:has-text("Salva")').click();
    const nw = page.locator('.my-strat:has-text("Back Over 1,5 dal 55\'")');
    await nw.locator('.kpi').first().waitFor();
    ok('nuova strategia', /La tua stima: 40,0%/.test(await nw.innerText()));
    ok('stessi numeri di prima', (await nw.locator('.my-n b').innerText()).trim() === (live.match(/(\d+%)\s*vincente/) || [])[1]);
    await page.screenshot({ path: `e2e/shots/strategie-mie-${tag}.png`, fullPage: tag === 'mob' });
    ok('niente scorrimento orizzontale (mie)', await wide());
    ok('strategie salvate', await page.evaluate(() => JSON.parse(localStorage.getItem('ta.strat.mine') || '[]').length) === 2);
    await nw.locator('button:has-text("Elimina")').click();
    await nw.locator('button:has-text("Sì, elimina")').click();
    ok('eliminata', (await nw.count()) === 0 && await page.evaluate(() => JSON.parse(localStorage.getItem('ta.strat.mine') || '[]').length) === 1);
    void origP;
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
})();
