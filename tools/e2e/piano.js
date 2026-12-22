// 1.23 · Piano di uscita dal trade: si scrive prima, si risponde a trade chiuso, si confronta nella control room.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
const seed = () => new Map(JSON.parse(fs.readFileSync('e2e/trades-big.json', 'utf8')).map((t) => [`trade|${t.id}`, { kind: 'trade', key: String(t.id), value: t }]));
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
  const db = seed(), ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
  const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
  await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => d.accept());
  await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
    if (u.pathname.startsWith('/auth/v1/token')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session), headers: H });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user), headers: H });
    if (u.pathname === '/rest/v1/rpc/ta_request_refresh') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, wait_seconds: 300 }), headers: H });
    if (u.pathname === '/rest/v1/ta_user_data') {
      if (req.method() === 'GET') {
        const kinds = (u.searchParams.get('kind') || '').replace(/^in\.\(|\)$/g, '').replace(/^eq\./, '').split(',').filter(Boolean);
        const key = (u.searchParams.get('key') || '').replace(/^eq\./, '');
        let rows = [...db.values()].filter((r) => !kinds.length || kinds.includes(r.kind)).filter((r) => !key || r.key === key);
        if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return route.fulfill({ status: rows.length ? 200 : 406, contentType: 'application/json', body: JSON.stringify(rows[0] ?? { code: 'PGRST116', message: 'no rows' }), headers: H });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows), headers: H });
      }
      if (req.method() === 'POST') { const b = JSON.parse(req.postData()); for (const r of [].concat(b)) db.set(`${r.kind}|${r.key}`, r); return route.fulfill({ status: 201, contentType: 'application/json', body: '[]', headers: H }); }
      if (req.method() === 'DELETE') { db.delete(`trade|${(u.searchParams.get('key') || '').replace(/^eq\./, '')}`); return route.fulfill({ status: 204, headers: H }); }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
  });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const mine = () => [...db.values()].map((r) => r.value).find((x) => x && x.m === 'Prova A – Prova B');
  await page.goto(FILE + '#/registro'); await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
  await page.waitForSelector('.today-strip', { timeout: 15000 });
  // nuovo trade: piano con gli euro accanto
  await page.click('button:has-text("Nuovo trade")'); await page.waitForSelector('.plan');
  await page.fill('input[placeholder="Partita (testo libero)"]', 'Prova A – Prova B');
  await page.fill('input[placeholder="es. 2,50"]', '2,50'); await page.fill('input[placeholder="es. 10"]', '10');
  const inp = page.locator('.plan-in input');
  await inp.nth(0).fill('3'); ok('obiettivo dalla parte sbagliata', /sotto 2,50/.test(await page.locator('.plan').innerText()));
  await inp.nth(0).fill('1,80'); await inp.nth(1).fill('3,40'); await inp.nth(2).fill('70');
  const txt = (await page.locator('.plan').innerText()).replace(/\s+/g, ' '); o.testo = txt;
  // 10·(2,5/1,8 − 1)·0,95 = 3,69; 10·(2,5/3,4 − 1) = −2,65
  ok('euro del piano', txt.includes('+3,69 €') && txt.includes('−2,65 €') && txt.includes('−10,00 €'));
  ok('modulo larghezza', await wide());
  await page.locator('.form-anchor').screenshot({ path: `e2e/shots/piano-${tag}-modulo.png` });
  await page.click('.form-anchor button:has-text("Salva")'); await page.waitForSelector('.form-anchor', { state: 'detached' });
  ok('salvato', JSON.stringify(mine().plan) === JSON.stringify({ t: 1.8, s: 3.4, m: 70 }) && mine().kept == null);
  const row = page.locator('#trade-list tbody tr', { hasText: 'Prova A' });
  if (!(await row.count())) await page.locator('#trade-list .seg button:has-text("Aperti")').click();
  ok('piano nell\'elenco', /obiettivo 1,80 · stop 3,40 · fuori entro il 70'/.test(await row.first().innerText()));
  ok('nessuna domanda a trade aperto', await page.locator('.snap.ask').count() === 0);
  // chiuso: arriva la domanda, che si annulla insieme all'esito
  await page.locator('#trade-list .seg button:has-text("Tutti")').click();
  await row.first().locator('select').selectOption('lost'); await page.waitForSelector('.snap.ask');
  ok('domanda larghezza', await wide()); await page.locator('.card:has(.snap.ask)').screenshot({ path: `e2e/shots/piano-${tag}-domanda.png` });
  await page.locator('.snap.ask button:has-text("No")').click(); await page.waitForSelector('.snap.ask', { state: 'detached' }); ok('risposta salvata', mine().kept === 0);
  await page.locator('.hide-toast button:has-text("Annulla")').click(); await page.waitForTimeout(400); ok('annulla toglie anche la risposta', mine().res === 'open' && mine().kept == null);
  // uscita allo stop: vale sì anche se in perdita
  await row.first().locator('select').selectOption('exit'); await page.waitForSelector('.partial .amount');
  await page.locator('.partial .amount input').fill('-2,65'); await page.locator('.plan-q button:has-text("Sì")').click();
  await page.click('.form-anchor button:has-text("Salva")'); await page.waitForSelector('.form-anchor', { state: 'detached' });
  ok('uscita con risposta', mine().kept === 1 && mine().exitpl === -2.65 && /piano seguito/.test(await row.first().innerText()));
  // control room: confronto
  await page.evaluate(() => { location.hash = '#/personale'; }); await page.waitForSelector('[data-tour=discipline] .sub-h');
  const dis = (await page.locator('[data-tour=discipline]').innerText()).replace(/\s+/g, ' ');
  ok('confronto', dis.includes('1 con il piano seguito') && dis.includes('−2,65 €') && dis.includes('0 con il piano non seguito') && await wide());
  await page.locator('[data-tour=discipline]').screenshot({ path: `e2e/shots/piano-${tag}-disciplina.png` });
  await ctx.close();
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  await b.close();
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
