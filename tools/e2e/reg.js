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
  const ctx = await chromium.launchPersistentContext(path.resolve('e2e/profile-reg'), { headless: true, ...(process.env.DESKTOP ? { viewport: { width: 1360, height: 900 } } : require('playwright').devices['Pixel 7']) });
  await ctx.clock.setFixedTime(new Date('2026-12-05T12:00:00')); // il registro di prova finisce il 30 novembre: "30 giorni" deve trovarci dei trade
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
  const shots = async (name, loc) => (loc ? loc.screenshot({ path: `e2e/shots/reg-mob-${name}.png` }) : page.screenshot({ path: `e2e/shots/reg-mob-${name}.png`, fullPage: false }));
  await page.evaluate(() => { location.hash = '#/registro'; }); await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123');
  await page.click('form button.primary');
  await page.waitForSelector('.today-strip', { timeout: 15000 }); await page.waitForTimeout(400);
  t.strip = (await page.locator('.today-strip').innerText()).replace(/\s+/g, ' ');
  t.pause = await page.locator('.pause').count();
  const list = page.locator('#trade-list');
  await list.locator('.seg button:has-text("Tutti")').click(); await page.waitForTimeout(200);
  t.rowsPage1 = await list.locator('tbody tr').count();
  t.pagerInfo = (await list.locator('.pager-info').innerText()).replace(/\s+/g, ' ');
  await list.locator('.pager button:has-text("Succ.")').click(); await page.waitForTimeout(300);
  t.pagerInfo2 = (await list.locator('.pager-info').innerText()).replace(/\s+/g, ' ');
  // periodo a pulsanti
  await list.locator('.fchips .chip.add').click(); await page.waitForSelector('#trade-filters');
  await page.locator('.period-chips button:has-text("30 giorni")').click(); await page.waitForTimeout(200);
  t.after30 = (await list.locator('.card-h').innerText()).split('\n')[0];
  t.chips = await list.locator('.fchips .chip.on').allInnerTexts();
  // riga della tabella per strategia → filtro
  const trend = async () => { await page.evaluate(() => { location.hash = '#/registro?tab=andamento'; }); await page.waitForSelector('.kpis-reg'); await page.locator('.more-sec summary:has-text("Per strategia")').click(); };
  await trend();
  const strat = page.locator('.more-sec .card', { hasText: 'Per strategia' }).locator('tbody tr.pick').first();
  t.pickName = (await strat.locator('td').first().innerText());
  await strat.click(); await page.waitForSelector('#trade-list'); await page.waitForTimeout(500);
  t.afterPick = (await list.locator('.card-h').innerText()).split('\n')[0];
  t.chipsAfterPick = await list.locator('.fchips .chip.on').allInnerTexts();
  await shots('top');
  await list.screenshot({ path: 'e2e/shots/reg-mob-list.png' });
  await trend();
  t.pickOn = await page.locator('.more-sec .card', { hasText: 'Per strategia' }).locator('tbody tr.on').count();
  await page.locator('.more-sec[open]').first().screenshot({ path: 'e2e/shots/reg-mob-breakdown.png' });
  // togli il filtro dall'etichetta
  await page.evaluate(() => { location.hash = '#/registro'; }); await page.waitForSelector('#trade-list');
  await list.locator('.fchips .chip.on').last().click(); await page.waitForTimeout(200);
  t.afterUnchip = (await list.locator('.card-h').innerText()).split('\n')[0];
  // control room
  await page.evaluate(() => { location.hash = '#/personale'; }); await page.waitForSelector('#cr-balance', { timeout: 15000 }); await page.waitForTimeout(500);
  await page.locator('.more-sec summary:has-text("Giorno per giorno")').click();
  t.crTiles = (await page.locator('.card', { hasText: 'Disciplina' }).locator('.tile').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  t.bars = await page.locator('.day-bar').count();
  t.daysRows = await page.locator('.more-sec .card', { hasText: 'Giorno per giorno' }).locator('tbody tr').count();
  await page.screenshot({ path: 'e2e/shots/reg-mob-control.png', fullPage: true });
  // link "vedi" di un giorno → registro filtrato
  const vedi = page.locator('.more-sec .card', { hasText: 'Giorno per giorno' }).locator('a.mini-btn').first();
  const dayHref = await vedi.getAttribute('href');
  await vedi.click(); await page.waitForSelector('#trade-list'); await page.waitForTimeout(500);
  t.dayLink = dayHref;
  t.dayChips = await page.locator('#trade-list .fchips .chip.on').allInnerTexts();
  t.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // 1.41.1 · back azzurro e lay rosa in ogni tema, leggibili (contrasto almeno 4,5) e mai con il verde e il rosso di vinto e perso
  await page.goto(page.url().split('#')[0] + '#/registro'); await page.waitForSelector('.pill.back', { state: 'attached' }); // nell'elenco: una copia per il telefono, una per il computer
  t.lati = await page.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const root = document.documentElement, was = root.dataset.theme, box = document.querySelector('.pill.back').parentElement, out = {};
    for (const th of ['telecronaca', 'diurna', 'notturna', 'azzurri', 'classica']) {
      root.dataset.theme = th;
      const one = (k) => { const e = document.createElement('span'); e.className = `pill ${k}`; box.append(e); const s = getComputedStyle(e), r = { bg: rgb(s.backgroundColor), fg: rgb(s.color) }; e.remove(); return r; };
      const b = one('back'), l = one('lay'), up = one('up'), down = one('down');
      out[th] = { back: +ratio(b.bg, b.fg).toFixed(1), lay: +ratio(l.bg, l.fg).toFixed(1), blu: b.bg[2] > b.bg[0] && b.bg[2] > b.bg[1], rosa: l.bg[0] > l.bg[1] && l.bg[2] > l.bg[1], soli: `${b.fg}` !== `${up.fg}` && `${l.fg}` !== `${down.fg}` };
    }
    root.dataset.theme = was ?? 'telecronaca';
    return out;
  });
  const fails = [];
  for (const [th, x] of Object.entries(t.lati)) if (x.back < 4.5 || x.lay < 4.5 || !x.blu || !x.rosa || !x.soli) fails.push(`back e lay, tema ${th}`);
  if (t.pickOn !== 1 || !t.chipsAfterPick.some((x) => x.includes('Strategia'))) fails.push('dalla tabella ai trade');
  if (!t.dayChips.length || t.overflow > 0 || !t.daysRows || !t.bars) fails.push('giorno per giorno');
  console.log(JSON.stringify({ t, fails, errors }, null, 1));
  await ctx.close(); process.exit(fails.length || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
