// Area creatore (v1.15): accesso simulato; il database risponde "sei il creatore" (ADMIN=0 per la prova contraria).
// Controlla numeri del mese, pareggio, da fare, grafico, conti, canali, clienti con filtri e scheda; telefono senza scorrimento orizzontale.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const ADMIN = process.env.ADMIN !== '0', DESK = !!process.env.DESKTOP, tag = `${DESK ? 'desk' : 'mob'}${ADMIN ? '' : '-no'}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
(async () => {
  const ctx = await chromium.launchPersistentContext(path.resolve(`e2e/profile-creator-${tag}`), { headless: true, ...(DESK ? { viewport: { width: 1360, height: 900 } } : devices['Pixel 7']) });
  const page = ctx.pages()[0];
  const errors = [], t = {};
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
  let rpcCalls = 0;
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
    if (u.pathname.startsWith('/auth/v1/token')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session), headers: H });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user), headers: H });
    if (u.pathname === '/rest/v1/rpc/ta_is_admin') { rpcCalls++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ADMIN), headers: H }); }
    if (u.pathname === '/rest/v1/rpc/ta_request_refresh') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, wait_seconds: 300 }), headers: H });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
  });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // dalla 1.40 il collegamento sta in Impostazioni → Account
  const navHas = async () => { await page.evaluate(() => { location.hash = '#/impostazioni?tab=account'; }); await page.waitForSelector('a[href="#/dati"]'); await page.waitForTimeout(500); return page.locator('a[href="#/creatore"]').count(); };

  await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)', { timeout: 20000 });
  t.menuBefore = await navHas();
  await page.evaluate(() => { location.hash = '#/creatore'; });
  await page.waitForSelector('input[type=email]');
  t.loginTitle = (await page.locator('.card h2').first().innerText()).trim();
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123');
  await page.click('form button.primary');
  if (!ADMIN) {
    await page.waitForSelector('text=Pagina riservata', { timeout: 15000 });
    t.denied = true;
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(600);
    t.menuAfter = await navHas();
    t.rpcCalls = rpcCalls;
    console.log(JSON.stringify({ t, errors }, null, 1));
    await ctx.close(); return;
  }
  await page.waitForSelector('.cr-tiles', { timeout: 20000 }); await page.waitForTimeout(400);
  t.demoBanner = await page.locator('.cr-demo').count();
  t.tiles = (await page.locator('.cr-tiles .tile').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  t.breakEven = (await page.locator('.cr-be').innerText()).replace(/\s+/g, ' ');
  t.dueTitle = (await page.locator('.card h2', { hasText: 'Pagamenti da recuperare' }).innerText()).trim();
  t.dueRows = await page.locator('.card', { hasText: 'Pagamenti da recuperare' }).locator('.cr-list li').count();
  t.trialTitle = (await page.locator('.card h2', { hasText: 'Prove che finiscono' }).innerText()).trim();
  t.bars = await page.locator('.chart .cr-bar-up').count();
  await page.screenshot({ path: `e2e/shots/creator-${tag}-top.png`, fullPage: false });
  // grafico: nuovi e persi
  await page.locator('.card', { hasText: 'Andamento' }).locator('.seg button', { hasText: 'Nuovi e persi' }).click(); await page.waitForTimeout(200);
  t.downBars = await page.locator('.chart .cr-bar-down').count();
  await page.locator('.card', { hasText: 'Andamento' }).locator('summary').click();
  t.trendRows = await page.locator('.card', { hasText: 'Andamento' }).locator('tbody tr').count();
  await page.locator('.card', { hasText: 'Andamento' }).screenshot({ path: `e2e/shots/creator-${tag}-trend.png` });
  // conti: contributi Gestione Separata
  const acc = page.locator('.card', { hasText: 'Conti del mese' });
  t.accBefore = (await acc.locator('.cr-row.tot').last().innerText()).replace(/\s+/g, ' ');
  await acc.locator('select').nth(1).selectOption('24'); await page.waitForTimeout(200);
  t.accAfter = (await acc.locator('.cr-row.tot').last().innerText()).replace(/\s+/g, ' ');
  t.accRows = (await acc.locator('.cr-row').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  await acc.screenshot({ path: `e2e/shots/creator-${tag}-conti.png` });
  t.channels = (await page.locator('.cr-ch li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  await page.locator('.card', { hasText: 'Da dove arrivano' }).screenshot({ path: `e2e/shots/creator-${tag}-canali.png` });
  // clienti: filtri, ricerca, scheda
  const cl = page.locator('#cr-clienti');
  t.chips = (await cl.locator('.cr-chips button').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  t.rowsActive = await cl.locator('.cr-cust > li').count();
  await cl.locator('.cr-chips button', { hasText: 'Da recuperare' }).click(); await page.waitForTimeout(150);
  t.rowsDue = await cl.locator('.cr-cust > li').count();
  t.dueStatus = await cl.locator('.cr-st').allInnerTexts();
  await cl.locator('.cr-cust-row').first().click(); await page.waitForTimeout(150);
  t.card = (await cl.locator('.cr-card').innerText()).replace(/\s+/g, ' ').slice(0, 260);
  t.cardFailed = await cl.locator('.cr-pay li', { hasText: 'non riuscito' }).count();
  await cl.screenshot({ path: `e2e/shots/creator-${tag}-clienti.png` });
  await cl.locator('.cr-chips button', { hasText: 'Tutti' }).click();
  await cl.locator('input[type=search]').fill('zzzz'); await page.waitForTimeout(150);
  t.emptySearch = (await cl.locator('.cr-empty').innerText()).trim();
  await cl.locator('input[type=search]').fill(''); await page.waitForTimeout(150);
  t.pager = (await cl.locator('.pager-info').innerText().catch(() => '')).replace(/\s+/g, ' ');
  // mese chiuso: niente sezione "da fare"
  const sel = page.locator('.cr-month select');
  const opts = await sel.locator('option').allInnerTexts();
  await sel.selectOption({ index: 1 }); await page.waitForTimeout(300);
  t.closedMonth = { label: opts[1], note: (await page.locator('.cr-bar .muted').innerText()).trim(), todo: await page.locator('.card h2', { hasText: 'Pagamenti da recuperare' }).count() };
  t.overflow = await overflow();
  await page.screenshot({ path: `e2e/shots/creator-${tag}-full.png`, fullPage: true });
  // voce di menu dopo l'accesso
  await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(600);
  t.menuAfter = await navHas();
  t.rpcCalls = rpcCalls;
  console.log(JSON.stringify({ t, errors }, null, 1));
  await ctx.close();
})();
