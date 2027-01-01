// 1.39 · Pro e contro: scelta una strategia, le statistiche della partita che c'entrano divise in pro e contro, quota in pari e quando entrare; telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const C = '[data-cid="partita.procontro"]';
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  fs.mkdirSync('e2e/shots', { recursive: true });
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await page.clock.setFixedTime(new Date('2026-11-08T10:00:00Z')); // la mattina della partita: dopo il via le quote scritte sono già quote in diretta
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const m = new URL(route.request().url()).pathname.match(/ta-data\/(.*)$/), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow', { timeout: 20000 });
    const link = await page.evaluate(() => [...document.querySelectorAll('a.mrow')].find((a) => a.textContent.includes('Napoli')).getAttribute('href')), id = link.match(/partita\/(\d+)/)[1];
    const card = page.locator(C), kpi = (i) => card.locator('.kpi').nth(i).innerText();
    // dalla Sintesi: una riga con il conto porta al riquadro completo, in cima alla scheda Strategie
    const row = page.locator('.sy-row', { hasText: 'Lay the draw' });
    await page.goto(FILE + link.replace(/\?.*$/, '') + '?tab=sintesi'); await row.waitFor();
    const line = await row.innerText();
    await row.click(); await page.waitForSelector(C);
    ok('riga in Sintesi: stesso conto', line.includes(await card.locator('.pc-n').innerText()));
    ok('riga in Sintesi: stessa percentuale', line.includes('Riesce ' + (await kpi(0)).match(/\d+%/)[0]));
    ok('primo riquadro della scheda', await page.evaluate((c) => document.querySelector('.content [data-cid]:not([data-cid="partita.sintesi"])')?.getAttribute('data-cid') === c, 'partita.procontro'));
    ok('parte da lay the draw', (await card.locator('select').inputValue()) === 'layDrawPre');
    ok('dieci strategie in due gruppi', (await card.locator('option').count()) === 10 && (await card.locator('optgroup').count()) === 2);
    // il conto in alto è quello delle righe, e ogni riga pro riesce più della media, ogni contro meno
    const seen = {};
    for (const v of await card.locator('option').evaluateAll((e) => e.map((x) => x.value))) {
      await card.locator('select').selectOption(v); await page.waitForTimeout(60);
      const r = await card.evaluate((el) => {
        const g = (c) => { const b = [...el.querySelectorAll('.pc-g')].find((x) => x.querySelector('.pc-h.' + c)); return b ? { avg: parseInt(b.querySelector('small').textContent.match(/\d+/)[0]), p: [...b.querySelectorAll('li > b.' + c)].map((x) => parseInt(x.textContent)) } : { avg: null, p: [] }; };
        return { out: el.textContent.includes('non rientra'), head: el.querySelector('.pc-n')?.textContent ?? '', pro: g('pos'), con: g('neg'), steps: el.querySelectorAll('.pc-when tbody tr').length, k: el.querySelectorAll('.kpi').length };
      });
      seen[v] = r;
      if (r.out) { ok(`${v}: fuori`, v === 'drawEven' && !r.pro.p.length && !r.k); continue; }
      ok(`${v}: conto`, r.head === `${r.pro.p.length} pro · ${r.con.p.length} contro`);
      ok(`${v}: verso`, r.pro.p.every((x) => x >= r.pro.avg) && r.con.p.every((x) => x <= r.con.avg));
      ok(`${v}: quando entrare`, r.steps >= 4 && r.k >= 2);
      ok(`${v}: larghezza`, await wide());
    }
    ok("Under specchio dell'Over", seen.under25.con.p.length === seen.over25.pro.p.length && seen.under25.pro.p.length === seen.over25.con.p.length);
    // la scelta resta dopo il ricarico
    await card.locator('select').selectOption('layDrawPre'); await card.locator('select').selectOption('over25'); await page.reload(); await page.waitForSelector(C);
    ok('scelta ricordata', (await card.locator('select').inputValue()) === 'over25');
    await page.goto(FILE + link.replace(/\?.*$/, '') + '?tab=sintesi'); await page.waitForSelector('.sy-row');
    ok('Sintesi segue la scelta', (await page.locator('.sy-row').first().innerText()).includes('Over 2,5'));
    await page.goto(FILE + link.replace(/\?.*$/, '') + '?tab=simili'); await page.waitForSelector(C);
    // quota lay scritta in Mercati: si confronta con quella in pari
    await card.locator('select').selectOption('layDrawPre');
    const be = parseFloat((await kpi(1)).replace(',', '.'));
    for (const [q, w] of [[be - 0.3, 'più bassa'], [be + 0.3, 'più alta']]) {
      await page.evaluate(([i, l]) => localStorage.setItem('ta.quotes.' + i, JSON.stringify({ snaps: [], draft: { X: { l } }, draftT: Date.now(), draftEx: 'betfair', draftComm: 5 })), [id, +q.toFixed(2)]);
      await page.reload(); await page.waitForSelector(C); const t = await kpi(2);
      ok(`quota tua ${w}`, t.includes(q.toFixed(2).replace('.', ',')) && t.includes('tua') && t.includes(w));
    }
    // aprendo le parti chiuse niente esce dal riquadro
    for (const t of ['Nella media', 'Contano poco']) await card.locator('.pc-more > summary', { hasText: t }).click();
    ok('contano poco', (await card.locator('.pc-w tbody tr').count()) >= 3);
    ok('tutto aperto: larghezza', await wide());
    ok('testo dentro le celle', await card.evaluate((el) => [...el.querySelectorAll('td, th, .kpi, li')].every((x) => x.scrollWidth <= x.clientWidth + 1)));
    await card.screenshot({ path: `e2e/shots/procontro-${tag}.png` });
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  process.exit(errors.length || fails.length ? 1 : 0);
})();
