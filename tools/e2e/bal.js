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
  const ctx = await chromium.launchPersistentContext(path.resolve('e2e/profile-bal'), { headless: true, ...(process.env.DESKTOP ? { viewport: { width: 1360, height: 900 } } : require('playwright').devices['Pixel 7']) });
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
  await page.evaluate(() => { location.hash = '#/personale'; }); await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123');
  await page.click('form button.primary');
  await page.waitForSelector('#cr-balance', { timeout: 15000 }); await page.waitForTimeout(400);
  t.before = (await page.locator('#cr-balance .tile').first().innerText()).replace(/\s+/g, ' ');
  await page.locator('#cr-balance button:has-text("Modifica saldo di partenza")').click();
  const form = page.locator('#cr-balance .card');
  const cap = form.getByRole('textbox', { name: 'Saldo di partenza (€)' });
  await cap.click(); await cap.press('Control+A'); await cap.press('Backspace'); await cap.pressSequentially('250,50', { delay: 30 });
  await form.locator('input[type=date]').fill('2026-11-15');
  t.note = (await form.locator('.note').innerText()).slice(0, 120);
  await form.screenshot({ path: 'e2e/shots/bal-form.png' });
  await form.locator('button.primary:has-text("Salva")').click(); await page.waitForTimeout(600);
  t.after = (await page.locator('#cr-balance .tile').first().innerText()).replace(/\s+/g, ' ');
  t.saved = [...db.values()].find((r) => r.kind === 'settings')?.value;
  t.todayTile = (await page.locator('.tile-btn').innerText()).replace(/\s+/g, ' ');
  await page.locator('#cr-balance').screenshot({ path: 'e2e/shots/bal-card.png' });
  // registro: la striscia usa lo stesso saldo ed è cliccabile
  await page.evaluate(() => { location.hash = '#/registro'; }); await page.waitForSelector('.today-strip'); await page.waitForTimeout(300);
  t.strip = (await page.locator('.today-strip .link-btn').innerText());
  await page.locator('.today-strip .link-btn').click(); await page.waitForTimeout(200);
  t.formInRegister = await page.locator('.card', { hasText: 'Saldo e limiti' }).count();
  t.newTradeStake = await (async () => { await page.click('button:has-text("Nuovo trade")'); await page.waitForTimeout(200); return page.locator('.card:has(.form-grid)', { hasText: 'Nuovo trade' }).getByRole('textbox', { name: /^Stake/ }).inputValue(); })();
  t.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(JSON.stringify({ t, errors }, null, 1));
  await ctx.close();
})();
