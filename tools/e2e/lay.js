const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
const db = new Map(JSON.parse(fs.readFileSync('e2e/trades-big.json', 'utf8')).map((t) => [`trade|${t.id}`, { kind: 'trade', key: String(t.id), value: t }]));
(async () => {
  const ctx = await chromium.launchPersistentContext(path.resolve('e2e/profile-lay'), { headless: true, ...(process.env.DESKTOP ? { viewport: { width: 1360, height: 900 } } : require('playwright').devices['Pixel 7']) });
  await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
  const page = ctx.pages()[0];
  const errors = [];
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
  const t = {};
  await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)');
  await page.waitForTimeout(400);
  const row = page.locator('a.mrow').filter({ has: page.locator('.score.vs-chip') }).first();
  t.rowText = (await row.innerText()).replace(/\s+/g, ' ').slice(0, 120);
  t.vsCount = await page.locator('.mrow .score.vs').count();
  t.headMid = await page.locator('.mhead span').nth(2).innerText();
  await page.locator('.mgroup').first().screenshot({ path: 'e2e/shots/v5-1-partite.png' });
  // accesso, poi una partita da giocare (Napoli–Lazio dei dati di prova)
  await page.evaluate(() => { location.hash = '#/personale'; }); await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123');
  await page.click('form button.primary'); await page.waitForSelector('.kpis-reg', { timeout: 15000 });
  await page.evaluate(() => { location.hash = '#/?d=2026-11-08'; }); await page.waitForSelector('a.mrow');
  const href = await page.evaluate(() => [...document.querySelectorAll('a.mrow')].find((a) => a.textContent.includes('Lazio')).getAttribute('href'));
  await page.evaluate((h) => { location.hash = h + '?tab=mercati'; }, href); await page.waitForSelector('input[aria-label^="Quota back"]'); await page.waitForTimeout(300);
  const back = page.locator('input[aria-label^="Quota back"]'), lay = page.locator('input[aria-label^="Quota lay"]');
  await back.nth(0).fill('2,10'); await lay.nth(0).fill('2,14');
  await back.nth(1).fill('3,40'); // seconda riga: solo back
  const form = page.locator('.form-anchor');
  const quota = () => form.getByRole('textbox', { name: /^Quota/ }).first().inputValue();
  await page.locator('button:has-text("＋ Trade")').nth(0).click(); await form.waitFor();
  t.row1 = { start: await quota() };
  await form.locator('.seg button:has-text("Lay")').click(); t.row1.lay = await quota();
  await form.locator('.seg button:has-text("Back")').click(); t.row1.back = await quota();
  t.row1.hint = await form.locator('label', { hasText: 'Quota' }).first().locator('small').count();
  await form.locator('button:has-text("Annulla")').click();
  await page.locator('button:has-text("＋ Trade")').nth(1).click(); await form.waitFor();
  t.row2 = { start: await quota() };
  await form.locator('.seg button:has-text("Lay")').click(); t.row2.lay = await quota();
  t.row2.hint = (await form.locator('label', { hasText: 'Quota' }).first().locator('small').allInnerTexts()).join('');
  await form.screenshot({ path: 'e2e/shots/lay-form.png' });
  console.log(JSON.stringify({ t, errors }, null, 1));
  await ctx.close();
})();
