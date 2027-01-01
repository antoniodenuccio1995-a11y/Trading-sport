// 1.43 · Ora vera delle quote scaricate (dallo storico del server) in Mercati; CLV senza margine e senza i trade in diretta nel registro. Telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const NOW = new Date('2026-11-08T10:00:00Z'), FRI = '2026-11-06T17:00:00+00:00', SAT = Date.parse('2026-11-07T11:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), sec = Math.floor(NOW / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: sec + 86400, iat: sec })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: sec + 86400, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: NOW.toISOString() } };
// due partite vere dell'archivio di prova: una di oggi (da giocare) e una finita
const snap = JSON.parse(fs.readFileSync(path.join(DATA, 'v1', fs.readdirSync(path.join(DATA, 'v1')).find((f) => f.startsWith('m-2627')))));
const day = Date.UTC(2026, 10, 8) / 86400000, at = (i) => Object.fromEntries(Object.keys(snap).filter((k) => Array.isArray(snap[k])).map((k) => [k, snap[k][i]]));
const today = at(snap.d.findIndex((d, i) => d === day && snap.fh[i] === null && snap.oh[i])), done = at(snap.fh.findIndex((x, i) => x !== null && snap.co[i] && snap.cu[i]));
const trade = (id, o) => ({ id, d: '2026-11-01', lg: 'Serie A', m: 'Casa – Ospite', mk: 'Over 2,5', mkey: 'o25', mid: done.id, side: 'back', q: 2.1, s: 10, comm: 5, res: 'won', exitpl: null, cl: done.co, ...o });
const trades = [trade(1, { st: 'Prima del via' }), trade(2, { st: 'Over tardi', q: 4.5, em: 60 }), trade(3, { st: 'In diretta', q: 4.5 })];
const fair = done.co * (1 / done.co + 1 / done.cu), clv = 2.1 / fair - 1;
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  fs.mkdirSync('e2e/shots', { recursive: true });
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); localStorage.setItem('ta.fulvio.on', 'false'); });
    await page.clock.setFixedTime(NOW);
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
    let hist = true;
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
      const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x), headers: H });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      if (u.pathname.startsWith('/auth/v1/token')) return json(session);
      if (u.pathname.startsWith('/auth/v1/')) return json(session.user);
      if (u.pathname === '/rest/v1/ta_odds_hist') return hist ? json([{ taken_at: FRI, src: 'fd', o_h: today.oh, o_d: today.od, o_a: today.oa, o_o25: today.oo, o_u25: today.ou, bf_h: today.bh ?? null, bf_d: today.bd ?? null, bf_a: today.ba ?? null }]) : json({ message: 'giù' }, 500);
      if (u.pathname === '/rest/v1/ta_user_data' && req.method() === 'GET') return json(/trade/.test(u.searchParams.get('kind') || '') ? trades.map((t) => ({ kind: 'trade', key: String(t.id), value: t })) : []);
      return json([]);
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    // quota 1 scritta sabato; quella scaricata è di venerdì ma questo dispositivo la vede solo oggi, domenica
    await page.goto(FILE); await page.evaluate(([id, t]) => localStorage.setItem('ta.quotes.' + id, JSON.stringify({ snaps: [{ t, label: 'mattina', ex: 'exchange', comm: 5, q: { 1: { b: 7.7 } } }] })), [today.id, SAT]);
    await page.goto(FILE + `#/partita/${today.id}?tab=mercati`);
    const row = (n) => page.locator('.mkt tbody tr').filter({ has: page.locator(`input[aria-label^="Quota back ${n}"]`) });
    await row('X').first().waitFor({ timeout: 20000 });
    await page.waitForFunction(() => /6\/11/.test(document.querySelector('.mkt')?.innerText ?? ''), null, { timeout: 8000 }).catch(() => {});
    o.riga1 = (await row('1').first().innerText()).replace(/\s+/g, ' '); o.rigaX = (await row('X').first().innerText()).replace(/\s+/g, ' ');
    ok('vale la quota scritta sabato', /tua, exchange, 0?7\/11/.test(o.riga1) && (await row('1').first().locator('input').first().getAttribute('placeholder')) === '7,70');
    ok('la quota scaricata dice venerdì', /media, 0?6\/11/.test(o.rigaX));
    ok('partita da giocare: niente pulsanti che copiano quote vecchie', (await page.locator('button:has-text("Usa quote medie"), button:has-text("Usa Betfair")').count()) === 0);
    ok('mercati: niente scorrimento orizzontale', await wide());
    await page.locator('.mkt').first().screenshot({ path: `e2e/shots/quote-${tag}-mercati.png` });
    // senza storico la pagina resta in piedi; l'ora giusta già trovata resta sul dispositivo
    hist = false; await page.reload(); await row('X').first().waitFor({ timeout: 20000 }); await page.waitForTimeout(400);
    ok("senza rete resta l'ora vera già trovata", /media, 0?6\/11/.test((await row('X').first().innerText()).replace(/\s+/g, ' ')));
    await page.goto(FILE + `#/partita/${done.id}?tab=mercati`); await page.waitForSelector('button:has-text("Usa quote medie")', { timeout: 8000 }).catch(() => {});
    ok('partita finita: i pulsanti restano', (await page.locator('button:has-text("Usa quote medie")').count()) === 1);
    // registro
    await page.goto(FILE + '#/registro'); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
    await page.waitForSelector('#trade-list', { timeout: 15000 });
    await page.locator('#trade-list .seg button:has-text("Tutti")').click(); await page.waitForTimeout(200);
    const tr = (s) => page.locator('#trade-list tbody tr').filter({ hasText: s }).first();
    const num = (s) => { const x = s.replace(/\s+/g, ' ').match(/CLV\s*([+−-]?[\d,]+)%/); return x ? Number(x[1].replace('−', '-').replace(',', '.')) : null; };
    o.atteso = (clv * 100).toFixed(1);
    if (tag === 'mob') {
      o.pre = num(await tr('Prima del via').innerText()); ok('CLV senza margine', o.pre !== null && Math.abs(o.pre - clv * 100) < 0.11);
      ok('in diretta niente CLV', num(await tr('Over tardi').innerText()) === null && num(await tr('In diretta').innerText()) === null);
    } else {
      const cells = async (s) => (await tr(s).locator('td').allInnerTexts()).slice(6, 8);
      o.pre = await cells('Prima del via'); o.live = await cells('Over tardi');
      ok('CLV senza margine', o.pre[0] === fair.toFixed(2).replace('.', ',') && Math.abs(Number(o.pre[1].replace('−', '-').replace(',', '.').replace('%', '')) - clv * 100) < 0.11);
      ok('in diretta niente CLV', o.live.join() === '—,—');
    }
    await page.locator('#trade-list').screenshot({ path: `e2e/shots/quote-${tag}-registro.png` });
    await tr('Over tardi').locator('button[aria-label="Modifica"]').click(); await page.waitForSelector('.form-anchor');
    ok('modulo in diretta senza quota di chiusura', (await page.locator('.form-anchor label:has-text("Quota di chiusura")').count()) === 0);
    await page.locator('.form-anchor button:has-text("Annulla")').click();
    await tr('Prima del via').locator('button[aria-label="Modifica"]').click(); await page.waitForSelector('.form-anchor');
    o.campo = await page.locator('.form-anchor label:has-text("Quota di chiusura") input').inputValue();
    ok('modulo con la chiusura corretta', Math.abs(Number(o.campo.replace(',', '.')) - fair) < 0.0006);
    await page.goto(FILE + '#/registro?tab=andamento'); await page.waitForSelector('.kpis-reg');
    const tile = page.locator('.kpis-reg .tile', { hasText: 'CLV medio' });
    o.riquadro = (await tile.innerText()).replace(/\s+/g, ' ');
    ok('media solo sui trade di prima del via', /1 trade di prima del via/.test(o.riquadro));
    await page.locator('.kpis-reg').screenshot({ path: `e2e/shots/quote-${tag}-andamento.png` });
    ok('registro: niente scorrimento orizzontale', await wide());
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
