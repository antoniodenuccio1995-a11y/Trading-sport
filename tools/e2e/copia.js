// 1.44 · Copia dei tuoi dati (Impostazioni → Account): scarico, account svuotato e ripristino, sostituzione su richiesta, file rovinato, backup v0.3, rete assente; copie automatiche della notte; telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'segreto-r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
const TRADES = JSON.parse(fs.readFileSync('e2e/trades-big.json', 'utf8'));
const k = (r) => `${r.kind}|${r.key}`;
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const ctx = await b.newContext({ ...opts, acceptDownloads: true }), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (name, v) => { o[name] = v; if (!v) fails.push(`${tag}: ${name}`); };
    let offline = false, nights = null; // null = copia automatica spenta (la tabella non c'è)
    // più di 1000 elementi: la copia deve leggere tutte le pagine
    const db = new Map([...TRADES.map((t) => ({ kind: 'trade', key: String(t.id), value: t })),
      ...Array.from({ length: 1100 }, (_, i) => ({ kind: 'quote', key: `match:${i + 1}`, value: { snaps: [{ t: i + 1, src: 'mia' }] } }))].map((r) => [k(r), r]));
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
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
      if (u.pathname === '/rest/v1/ta_user_backup') {
        if (req.method() !== 'GET') { fails.push(`${tag}: scrittura nelle copie`); return json({ message: 'vietato' }, 403); }
        if (!nights) return json({ code: 'PGRST205', message: 'Could not find the table' }, 404);
        const d = (u.searchParams.get('day') || '').replace(/^eq\./, '');
        return json(d ? { data: nights.find((n) => n.day === d).data } : nights.map(({ day, data }) => ({ day, items: data.length })));
      }
      if (u.pathname === '/rest/v1/ta_user_data') {
        if (offline) return route.abort();
        if (req.method() === 'GET') {
          const eq = (n) => (u.searchParams.get(n) || '').replace(/^eq\./, '');
          const rows = [...db.values()].filter((r) => (!eq('kind') || r.kind === eq('kind')) && (!eq('key') || r.key === eq('key'))).sort((x, y) => (k(x) < k(y) ? -1 : 1));
          if ((req.headers().accept || '').includes('vnd.pgrst.object')) return json(rows[0] ?? { code: 'PGRST116', message: 'no rows' }, rows.length ? 200 : 406);
          const from = +(u.searchParams.get('offset') || 0), lim = Math.min(+(u.searchParams.get('limit') || 1000), 1000);
          return json(rows.slice(from, from + lim));
        }
        if (req.method() === 'POST') {
          const keep = (req.headers().prefer || '').includes('ignore-duplicates');
          for (const r of [].concat(JSON.parse(req.postData()))) if (!keep || !db.has(k(r))) db.set(k(r), { kind: r.kind, key: r.key, value: r.value });
          return json([], 201);
        }
      }
      return json([]);
    });
    await page.goto(FILE + '#/impostazioni?tab=account'); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
    const card = page.locator('.card', { hasText: 'Copia dei tuoi dati' }), file = card.locator('input[type=file]');
    const load = (name, body) => file.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await card.getByText('mai', { exact: true }).waitFor();
    await page.evaluate(() => localStorage.setItem('ta.comm', '4.5'));
    ok('copia automatica spenta: non se ne parla', await card.getByText('Copie automatiche').count() === 0);
    ok('mai fatta: in evidenza', await card.locator('.copy-last.old').count() === 1);
    await card.screenshot({ path: `e2e/shots/copia-1-${tag}.png` });
    // scarico
    const [dl] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Scarica copia completa' }).click()]);
    const text = fs.readFileSync(await dl.path(), 'utf8'), doc = JSON.parse(text), before = new Map(db);
    ok('nome con la data', /^copia_trading_analytics_\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()));
    ok('tutti gli elementi, oltre i primi 1000', doc.rows.length === TRADES.length + 1100 && doc.rows.every((r) => JSON.stringify(before.get(k(r)).value) === JSON.stringify(r.value)));
    ok("nel file niente accesso né email", !/segreto-r|access_token|test@example\.com/.test(text));
    await card.getByText('Copia scaricata').waitFor();
    ok('data di oggi', await card.locator('.copy-last:not(.old)').innerText().then((t) => t.includes(String(new Date().getFullYear()))));
    // account vuoto: torna tutto
    const copiaRow = db.get('settings|copia'); db.clear(); db.set('settings|copia', copiaRow);
    await page.evaluate(() => localStorage.removeItem('ta.comm'));
    await load('copia.json', text); await card.locator('.copy-plan').waitFor();
    ok('anteprima: tutto da aggiungere', (await card.locator('.copy-plan li').first().innerText()).includes(`${doc.rows.length} (${TRADES.length} trade)`));
    ok('prima della conferma non scrive', db.size === 1);
    await card.screenshot({ path: `e2e/shots/copia-2-${tag}.png` }); ok('larghezza', await wide());
    await card.getByRole('button', { name: 'Aggiungi quelli che mancano' }).click(); await card.getByText('Ripristino completato').waitFor();
    ok('ripristinato identico', doc.rows.every((r) => JSON.stringify(db.get(k(r))?.value) === JSON.stringify(r.value)));
    ok('commissione tornata', (await page.evaluate(() => localStorage.getItem('ta.comm'))) === '4.5');
    await card.screenshot({ path: `e2e/shots/copia-3-${tag}.png` });
    // un trade cambiato e uno nuovo: restano, e si sostituisce solo a richiesta
    const t1 = `trade|${TRADES[0].id}`; db.set(t1, { ...db.get(t1), value: { ...TRADES[0], s: 777 } }); db.set('trade|999', { kind: 'trade', key: '999', value: { ...TRADES[1], id: 999 } });
    await load('copia.json', text); await card.locator('.copy-plan').waitFor();
    ok('un trade diverso', (await card.locator('.copy-plan li').nth(1).innerText()).includes('1 (1 trade)') && db.get(t1).value.s === 777);
    await card.screenshot({ path: `e2e/shots/copia-4-${tag}.png` });
    ok('niente da aggiungere: resta solo Sostituisci', await card.getByRole('button', { name: 'Aggiungi' }).count() === 0);
    await card.getByRole('button', { name: 'Sostituisci i diversi' }).click(); await card.getByText('1 sostituito').waitFor();
    ok('sostituito quello, il nuovo resta', db.get(t1).value.s === TRADES[0].s && db.has('trade|999'));
    await load('copia.json', text); await card.getByText('hai già tutto').waitFor();
    ok('già tutto: nessun pulsante per scrivere', await card.getByRole('button', { name: /Aggiungi|Sostituisci/ }).count() === 0);
    // file sbagliati: un messaggio, nessuna scrittura
    const n = JSON.stringify([...db]);
    await load('rotto.json', text.slice(0, -50)); await card.getByRole('alert').waitFor();
    ok('file rovinato', (await card.getByRole('alert').innerText()) === 'File non letto: il file è rovinato o incompleto.');
    await load('altro.json', '{"a":1}'); await card.getByText('non è una copia').waitFor();
    ok('nessuna scrittura', JSON.stringify([...db]) === n && await card.locator('.copy-plan').count() === 0);
    await load('v03.json', JSON.stringify({ format: 'TradingAnalyticsBackup', v3: { trades: [{ ...TRADES[0], id: 5551 }] } })); await card.locator('.copy-plan').waitFor();
    ok('backup della v0.3', (await card.locator('.copy-plan li').first().innerText()).includes('1 (1 trade)'));
    await card.getByRole('button', { name: 'Annulla' }).click();
    offline = true; await card.getByRole('button', { name: 'Scarica copia completa' }).click(); await card.getByRole('alert').waitFor({ timeout: 60000 });
    ok('senza rete lo dice', /rete assente/.test(await card.getByRole('alert').innerText())); offline = false;
    ok('larghezza alla fine', await wide());
    // copie della notte: un trade cancellato torna, quella di due giorni prima ha un trade diverso
    const all = [...db.values()].filter((r) => r.key !== 'copia'), t2 = `trade|${TRADES[1].id}`;
    nights = [{ day: '2027-01-05', data: all }, { day: '2027-01-03', data: all.map((r) => (k(r) === t1 ? { ...r, value: { ...r.value, s: 1 } } : r)) }];
    db.delete(t2); await page.reload(); await card.getByText('Copie automatiche').waitFor();
    ok('due copie, la più recente per prima', (await card.locator('.copy-auto option').allInnerTexts()).join() === `5 gennaio 2027 · ${all.length} elementi,3 gennaio 2027 · ${all.length} elementi`);
    await card.getByRole('button', { name: 'Confronta con adesso' }).click(); await card.locator('.copy-plan').waitFor();
    ok('dalla copia torna il trade cancellato', (await card.locator('.copy-plan li').first().innerText()).includes('1 (1 trade)') && !db.has(t2));
    await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: `e2e/shots/copia-5-${tag}.png` }); ok('larghezza con le copie automatiche', await wide());
    await card.getByRole('button', { name: 'Aggiungi quelli che mancano' }).click(); await card.getByText('Ripristino completato').waitFor();
    ok('tornato identico', JSON.stringify(db.get(t2).value) === JSON.stringify(TRADES[1]));
    await card.getByLabel('Copia automatica', { exact: true }).selectOption('2027-01-03'); await card.getByRole('button', { name: 'Confronta con adesso' }).click(); await card.locator('.copy-plan').waitFor();
    ok('quella di due giorni prima mostra il trade diverso', (await card.locator('.copy-plan li').nth(1).innerText()).includes('1 (1 trade)'));
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exit(1);
})();
