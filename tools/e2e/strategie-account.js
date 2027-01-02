// Le strategie scritte da chi gioca nell'account: telefono e computer con lo stesso account finto, rete assente, uscita, copia e ripristino.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
const RULE = { id: '1700000000001', name: 'Scritta prima', when: 'live', minute: 65, score: 'level', favSide: 'any', favMin: null, favMax: null, league: 'all', side: 'lay', market: 'X', line: 2.5, myP: null };
const k = (r) => `${r.kind}|${r.key}`;
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {}, db = new Map();
  const ok = (name, v) => { out[name] = v; if (!v) fails.push(name); };
  const inDb = () => [...db.values()].filter((r) => r.kind === 'studyRule').map((r) => r.value.name).sort().join(', ');
  const device = async (tag, opts) => {
    const ctx = await b.newContext({ ...opts, acceptDownloads: true }), page = await ctx.newPage(), d = { page, offline: false };
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${tag} console: ${m.text().slice(0, 200)}`); });
    await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x), headers: H });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      if (u.pathname.startsWith('/auth/v1/token')) return json(session);
      if (u.pathname.startsWith('/auth/v1/')) return json(session.user);
      if (u.pathname !== '/rest/v1/ta_user_data') return json([]);
      if (d.offline) return route.abort();
      const eq = (n) => (u.searchParams.get(n) || '').replace(/^eq\./, ''), keys = (u.searchParams.get('key') || '').match(/^in\.\((.*)\)$/)?.[1].split(',').map((x) => x.replace(/"/g, ''));
      const hit = [...db.values()].filter((r) => (!eq('kind') || r.kind === eq('kind')) && (keys ? keys.includes(r.key) : !eq('key') || r.key === eq('key'))).sort((x, y) => (k(x) < k(y) ? -1 : 1));
      if (req.method() === 'DELETE') { hit.forEach((r) => db.delete(k(r))); return json([]); }
      if (req.method() === 'POST') { const keep = (req.headers().prefer || '').includes('ignore-duplicates'); for (const r of [].concat(JSON.parse(req.postData()))) if (!keep || !db.has(k(r))) db.set(k(r), { kind: r.kind, key: r.key, value: r.value }); return json([], 201); }
      if ((req.headers().accept || '').includes('vnd.pgrst.object')) return json(hit[0] ?? { code: 'PGRST116', message: 'no rows' }, hit.length ? 200 : 406);
      return json(hit);
    });
    const names = () => page.locator('.my-strat .my-t b').allInnerTexts().then((x) => x.sort().join(', '));
    const has = (t) => page.locator('.card', { hasText: 'Provate sul passato' }).getByText(t).waitFor({ timeout: 20000 });
    const shot = (n) => page.screenshot({ path: `e2e/shots/strat-account-${n}-${tag}.png` });
    const open = async () => { await page.goto(FILE + '#/impostazioni?tab=strategie&tipo=passato'); await page.reload(); await page.locator('.card', { hasText: 'Provate sul passato' }).waitFor({ timeout: 20000 }); };
    const account = async () => { await page.goto(FILE + '#/impostazioni?tab=account'); await page.reload(); };
    const login = async () => { await account(); await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary'); await page.getByText('Copia dei tuoi dati').waitFor(); };
    const add = async (name) => { await page.getByRole('button', { name: '+ Nuova' }).click(); await page.locator('.ed-name input').first().fill(name); await page.getByRole('button', { name: 'Salva' }).click(); };
    const wide = async (n) => ok(`${tag}: larghezza ${n}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    return Object.assign(d, { names, has, shot, open, account, login, add, wide });
  };
  const a = await device('mob', { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }), c = await device('desk', { viewport: { width: 1360, height: 900 } });

  // telefono: una strategia scritta prima di questa versione, senza accesso
  await a.page.goto(FILE); await a.page.evaluate((r) => localStorage.setItem('ta.strat.mine', JSON.stringify([r])), RULE);
  await a.open(); await a.has('Sono solo su questo dispositivo'); ok('senza accesso lo dice', db.size === 0);
  await a.shot('1-senza-accesso'); await a.wide('senza accesso');
  // accesso: sale da sola
  await a.login(); await a.open(); await a.has('Salvate nel tuo account'); ok("con l'accesso sale da sola", inDb() === 'Scritta prima');
  await a.shot('2-salvate'); await a.wide('salvate');
  // computer nuovo: la ritrova, la si cambia lì e ne aggiunge una
  await c.login(); await c.open(); await c.page.locator('.my-strat').first().waitFor(); ok('computer nuovo: la ritrova', await c.names() === 'Scritta prima');
  await c.page.locator('.my-strat summary').first().click(); await c.page.getByRole('button', { name: 'Modifica' }).click();
  await c.page.locator('.ed-name input').first().fill('Cambiata al computer'); await c.page.getByRole('button', { name: 'Salva' }).click();
  await c.add('Nuova dal computer'); await c.has('Salvate nel tuo account'); await c.shot('3-computer'); await c.wide('elenco');
  await a.open(); await a.page.getByText('Nuova dal computer').first().waitFor(); ok('il telefono riceve modifica e aggiunta', await a.names() === 'Cambiata al computer, Nuova dal computer');
  // senza rete: resta sul telefono, lo dice, e poi si salva da sola
  a.offline = true; await a.add('Scritta senza rete'); await a.has('Non ancora nel tuo account'); ok('senza rete non arriva ma resta', !inDb().includes('senza rete') && (await a.names()).includes('Scritta senza rete'));
  await a.shot('4-senza-rete'); await a.wide('senza rete');
  // uscita con cancellazione, mentre una strategia non è ancora salvata: si ferma
  await a.account(); await a.page.getByRole('button', { name: 'Esci', exact: true }).click(); await a.page.getByRole('button', { name: 'Esci e cancella' }).click();
  await a.page.getByText('non ho cancellato niente').waitFor(); ok("uscita: non cancella quello che non è nell'account", await a.page.evaluate(() => JSON.parse(localStorage.getItem('ta.strat.mine')).length) === 3);
  await a.shot('5-uscita'); await a.wide('uscita');
  a.offline = false; await a.open(); await a.has('Salvate nel tuo account'); ok('tornata la rete si salva', inDb().includes('Scritta senza rete'));
  // copia, poi eliminazione (sparisce anche dal computer) e ripristino
  await a.account(); const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('button', { name: 'Scarica copia completa' }).click()]);
  const text = fs.readFileSync(await dl.path(), 'utf8'); ok('nella copia ci sono le 3 strategie', JSON.parse(text).rows.filter((r) => r.kind === 'studyRule').length === 3);
  await a.open(); await a.page.locator('.my-strat', { hasText: 'Nuova dal computer' }).locator('summary').click();
  await a.page.getByRole('button', { name: 'Elimina', exact: true }).click(); await a.page.getByRole('button', { name: 'Sì, elimina' }).click(); await a.has('Salvate nel tuo account');
  ok("eliminata dall'account", !inDb().includes('Nuova dal computer'));
  await c.open(); await c.page.locator('.my-strat', { hasText: 'Nuova dal computer' }).waitFor({ state: 'detached' }); ok('eliminata anche dal computer', await c.names() === 'Cambiata al computer, Scritta senza rete');
  await a.account(); await a.page.locator('.file-btn input').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await a.page.getByRole('button', { name: 'Aggiungi quelli che mancano' }).click(); await a.page.getByText('Ripristino completato').waitFor();
  await a.open(); await a.has('Salvate nel tuo account'); ok('il ripristino la riporta', (await a.names()) === 'Cambiata al computer, Nuova dal computer, Scritta senza rete' && inDb().includes('Nuova dal computer'));
  // uscita con cancellazione: via dal telefono, non dall'account; al nuovo accesso tornano
  await a.account(); await a.page.getByRole('button', { name: 'Esci', exact: true }).click(); await a.page.getByRole('button', { name: 'Esci e cancella' }).click(); await a.page.locator('input[type=email]').waitFor();
  ok('uscita: via dal telefono', await a.page.evaluate(() => !localStorage.getItem('ta.strat.mine')) && inDb().split(', ').length === 3);
  await a.login(); await a.open(); await a.has('Salvate nel tuo account'); ok('nuovo accesso: tornano tutte', (await a.names()).split(', ').length === 3);
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
