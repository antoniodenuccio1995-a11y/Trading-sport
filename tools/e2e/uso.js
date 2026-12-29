// Uso dal telefono: barra in basso, Vai a…, Annulla dopo un esito cambiato, nessuna sovrapposizione.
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
  const ctx = await chromium.launchPersistentContext(path.resolve('e2e/profile-uso'), { headless: true, ...(process.env.DESKTOP ? { viewport: { width: 1360, height: 900 } } : require('playwright').devices['Pixel 7']) });
  await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
  const page = ctx.pages()[0];
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => d.accept());
  await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
  let slow = 0, lose = false;
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    if (slow && /ta_user_data/.test(route.request().url())) await new Promise((r) => setTimeout(r, slow));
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
      if (req.method() === 'POST') { const b = JSON.parse(req.postData()); for (const r of [].concat(b)) db.set(`${r.kind}|${r.key}`, r); if (lose) { lose = false; return route.abort(); } return route.fulfill({ status: 201, contentType: 'application/json', body: '[]', headers: H }); }
      if (req.method() === 'DELETE') { db.delete(`trade|${(u.searchParams.get('key') || '').replace(/^eq\./, '')}`); return route.fulfill({ status: 204, headers: H }); }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
  });
  const t = {}, fails = [];
  const ok = (name, v) => { t[name] = v; if (!v) fails.push(name); };
  const desk = !!process.env.DESKTOP;
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)'); await page.waitForTimeout(1500);
  ok('barra solo sul telefono', (await page.locator('.bnav').isVisible()) === !desk);
  await page.screenshot({ path: 'e2e/shots/uso-partite.png' });
  if (!desk) {
    ok('barra: 4 voci grandi', await page.evaluate(() => { const l = [...document.querySelectorAll('.bnav > *')]; return l.length === 4 && l.every((x) => x.offsetHeight >= 48 && x.scrollWidth <= x.clientWidth); }));
    ok('Rigio non copre la barra', await page.evaluate(() => { const f = document.querySelector('.fulvio-dock'), b = document.querySelector('.bnav'); return !f || f.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1; }));
    await page.locator('.top-menu').click(); await page.waitForTimeout(300);
    ok('il tasto menu apre il menu', await page.locator('.side.open').count() === 1);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.locator('.search input').first().focus(); await page.waitForTimeout(100);
    ok('mentre si scrive la barra sparisce', !(await page.locator('.bnav').isVisible()));
    await page.keyboard.press('Escape'); await page.evaluate(() => document.activeElement.blur());
  }
  await page.locator('a.mrow').first().click(); await page.waitForSelector('[data-cid="partita.sintesi"]');
  await page.locator('.tabs a:has-text("Mercati")').click(); await page.waitForSelector('.jump'); await page.waitForTimeout(400);
  ok('partita: larghezza', await wide());
  ok('mappa risultati somma circa 100', await page.evaluate(() => { const s = [...document.querySelectorAll('.smap tbody td')].reduce((a, e) => a + (Number(e.textContent) || 0), 0); return s > 92 && s < 106; }));
  await page.screenshot({ path: 'e2e/shots/uso-partita.png' });
  await page.locator('.jump button:has-text("Confronta le tue quote")').click(); await page.waitForTimeout(1300);
  ok('Vai a: confronto in vista', await page.evaluate(() => { const y = document.querySelector('[data-cid="partita.mercato"]').getBoundingClientRect().top; return y > 40 && y < innerHeight * 0.6; }));
  if (!desk) for (const w of [360, 390, 412, 600, 800]) {
    await page.setViewportSize({ width: w, height: 860 }); await page.waitForTimeout(150);
    ok(`quote larghe uguali a ${w}`, await page.evaluate(() => { const r = [...document.querySelectorAll('.mkt tr:not(.grp)')].filter((x) => x.querySelector('.m-q')); return r.length > 5 && r.every((x) => { const [a, b] = [...x.querySelectorAll('.m-q input')].map((i) => i.getBoundingClientRect()); return Math.abs(a.top - b.top) < 3 && a.width > 50 && Math.abs(a.width - b.width) < 25; }); }) && await wide());
  }
  if (!desk) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); }
  await page.screenshot({ path: 'e2e/shots/uso-vai.png' });
  await page.evaluate(() => { location.hash = document.querySelector('a[href*="squadra"]').getAttribute('href'); }); await page.waitForSelector('.jump'); await page.waitForTimeout(400);
  ok('squadra: indice', await page.locator('.jump button').count() >= 8);
  ok('squadra: larghezza', await wide());
  await page.screenshot({ path: 'e2e/shots/uso-squadra.png' });
  if (desk) await page.evaluate(() => { location.hash = '#/registro'; }); else await page.locator('.bnav a:has-text("Trade")').click();
  await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
  await page.waitForSelector('.today-strip', { timeout: 15000 }); await page.waitForTimeout(400);
  const list = page.locator('#trade-list');
  await list.locator('.seg button:has-text("Chiusi")').click(); await page.waitForTimeout(200);
  const snap = () => JSON.stringify([...db.values()].filter((r) => r.kind === 'trade').map((r) => [r.key, r.value.res, r.value.exitpl ?? null, r.value.cl ?? null]).sort());
  const before = snap(), pick = list.locator('tbody tr select').first(), old = await pick.inputValue();
  await pick.selectOption(old === 'won' ? 'lost' : 'won'); await page.waitForSelector('.hide-toast');
  ok('esito cambiato e salvato', snap() !== before);
  await page.waitForTimeout(200); await page.screenshot({ path: 'e2e/shots/uso-annulla.png' });
  await page.locator('.hide-toast button').click(); await page.waitForTimeout(500);
  ok('Annulla rimette tutto', snap() === before);
  ok('avviso chiuso', await page.locator('.hide-toast').count() === 0);
  ok('registro: larghezza', await wide());
  // rete lenta: due cambi di fila devono arrivare tutti e due, senza falso "altro dispositivo"
  slow = 700; const id = () => [...db.values()].filter((r) => r.kind === 'trade').sort((a, b) => (b.value.upd ?? 0) - (a.value.upd ?? 0))[0].value;
  await list.locator('tbody tr select').first().selectOption('won'); await page.waitForTimeout(300);
  await list.locator('tbody tr select').first().selectOption('lost'); await page.waitForTimeout(4200); slow = 0;
  ok('rete lenta: vale l\'ultimo cambio', id().res === 'lost' && await page.locator('.banner.err').count() === 0);
  // risposta persa: riprovando si salva una volta sola; importo scritto con €
  const n0 = [...db.keys()].filter((k) => k.startsWith('trade|')).length;
  await page.locator('button:has-text("Nuovo trade")').first().click();
  await page.fill('input[placeholder="Partita (testo libero)"]', 'Prova – Rete'); await page.fill('input[placeholder="es. 2,50"]', '2,50'); await page.fill('input[placeholder="es. 10"]', '10');
  await page.locator('.form-anchor label:has-text("Esito") select').selectOption('exit'); await page.fill('input[placeholder^="importo"]', '€ -3,20 €');
  lose = true; await page.locator('.form-anchor button.primary').click(); await page.waitForSelector('.form-err', { timeout: 6000 }).catch(async (e) => { await page.screenshot({ path: 'e2e/shots/uso-errore.png' }); t.dbg = [lose, [...db.values()].filter((r) => r.value?.m === 'Prova – Rete').length, await page.locator('.form-anchor').count()]; console.log(JSON.stringify(t)); throw e; });
  t.errore = await page.locator('.form-err').innerText();
  await page.locator('.form-anchor button.primary').click(); await page.waitForSelector('.form-anchor', { state: 'detached' });
  const nu = [...db.values()].filter((r) => r.kind === 'trade' && r.value.m === 'Prova – Rete');
  ok('risposta persa: salvato una volta sola', nu.length === 1 && [...db.keys()].filter((k) => k.startsWith('trade|')).length === n0 + 1);
  ok('importo con € letto', nu[0].value.exitpl === -3.2);
  // nuovi grafici
  await page.evaluate(() => { location.hash = '#/personale'; }); await page.waitForSelector('.cal td.has');
  ok('calendario: caselle dentro e larghezza', await page.evaluate(() => [...document.querySelectorAll('.cal a')].every((a) => a.scrollWidth <= a.clientWidth + 1)) && await wide());
  await page.locator('.cal').screenshot({ path: 'e2e/shots/uso-calendario.png' });
  console.log(JSON.stringify({ t, fails, errors }, null, 1));
  await ctx.close(); process.exit(fails.length || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
