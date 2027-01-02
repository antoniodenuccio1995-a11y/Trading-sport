// 1.45 · Prova del metodo (Trade → Prova): preparazione, collegamento dei trade, numeri ricalcolati a parte, perdita massima, giudizio finale. Telefono e computer.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const NOW = new Date('2026-11-08T10:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), sec = Math.floor(NOW / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: sec + 86400, iat: sec })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: sec + 86400, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: NOW.toISOString() } };
const snap = JSON.parse(fs.readFileSync(path.join(DATA, 'v1', fs.readdirSync(path.join(DATA, 'v1')).find((f) => f.startsWith('m-2627')))));
const day = Date.UTC(2026, 10, 8) / 86400000, at = (i) => Object.fromEntries(Object.keys(snap).filter((k) => Array.isArray(snap[k])).map((k) => [k, snap[k][i]]));
const today = at(snap.d.findIndex((d, i) => d === day && snap.fh[i] === null && snap.oh[i]));
const played = snap.d.map((_, i) => i).filter((i) => snap.fh[i] !== null).map(at);
// 80 trade inventati ma sempre uguali: back Over 2,5 al minuto 60 con il risultato vero delle partite di prova
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const mk = (trial) => Array.from({ length: 80 }, (_, i) => {
  const m = played[i % played.length], over = m.fh + m.fa > 2.5, q = Math.round((1.9 + rnd() * 0.6) * 100) / 100, exit = i % 9 === 0;
  return { id: 5000 + i, d: new Date(Date.UTC(2026, 8, 10 + Math.floor(i * 0.7))).toISOString().slice(0, 10), lg: 'Serie A', m: `Casa ${i} – Ospite ${i}`, mk: 'Over 2,5', mkey: 'o25', mid: m.id, side: 'back', q, s: 5, comm: 5, res: exit ? 'exit' : over ? 'won' : 'lost', exitpl: exit ? 1.5 : null, st: 'Over tardi', em: i % 20 === 3 ? 82 : 60, tr: trial, p: Math.round((0.4 + rnd() * 0.2) * 1000) / 1000 };
});
const pl = (t) => (t.res === 'exit' ? t.exitpl : t.res === 'won' ? t.s * (t.q - 1) * 0.95 : -t.s);
const it = (x, d = 2) => Math.abs(x).toFixed(d).replace('.', ',');
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  fs.mkdirSync('e2e/shots', { recursive: true });
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const db = new Map(), put = (kind, key, value) => db.set(`${kind}|${key}`, { kind, key: String(key), value });
    put('settings', 'tradeset', { cap: 250, pct: 2, dl: 10 });
    const trials = () => db.get('settings|trials')?.value ?? [], trades = () => [...db.values()].filter((r) => r.kind === 'trade').map((r) => r.value);
    const ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); localStorage.setItem('ta.fulvio.on', 'false'); });
    await page.clock.setFixedTime(NOW);
    page.on('dialog', (d) => d.accept());
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
      const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x), headers: H });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      if (u.pathname.startsWith('/auth/v1/token')) return json(session);
      if (u.pathname.startsWith('/auth/v1/')) return json(session.user);
      if (u.pathname === '/rest/v1/ta_user_data') {
        const eq = (k) => (u.searchParams.get(k) || '').replace(/^eq\./, '');
        if (req.method() === 'POST') { for (const r of [].concat(JSON.parse(req.postData()))) put(r.kind, r.key, r.value); return json([], 201); }
        return json([...db.values()].filter((r) => (!eq('kind') || r.kind === eq('kind')) && (!eq('key') || r.key === eq('key'))));
      }
      return json([]);
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const shot = async (n) => { await page.waitForTimeout(700); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `e2e/shots/prova-${tag}-${n}.png`, fullPage: true }); };
    const text = async (s) => (await page.locator(s).first().innerText()).replace(/\s+/g, ' ');
    const open = async (hash) => { await page.goto(FILE + hash); await page.reload(); };
    const box = page.locator('.tr-join input[type=checkbox]');

    await page.goto(FILE + '#/registro?tab=prova'); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
    // 1) preparazione
    await page.click('button:has-text("Prepara la prova")'); await page.waitForSelector('.tr-form');
    ok('tre schede visibili', (await page.locator('.tabs.fit a, .tabs a').allInnerTexts()).join().toLowerCase().includes('prova') && await wide());
    const start = page.locator('button:has-text("Comincia la prova")');
    ok('senza nome non si comincia', await start.isDisabled());
    await page.fill('.tr-form input[placeholder="es. Over tardi"]', 'Over tardi'); await page.selectOption('.tr-form select', 'o25');
    await page.fill('input[aria-label="Minuto, da"]', '55'); await page.fill('input[aria-label="Minuto, a"]', '75'); await page.fill('input[aria-label="Quota, da"]', '2,60'); await page.fill('input[aria-label="Quota, a"]', '1,80');
    ok('quote al contrario: non si comincia', await start.isDisabled());
    await page.fill('input[aria-label="Quota, da"]', '1,80'); await page.fill('input[aria-label="Quota, a"]', '2,60');
    await page.fill('.tr-form textarea', 'Entro se la favorita spinge e il punteggio è ancora aperto. Esco al gol o al minuto 80.');
    o.piano = await text('.tr-plan');
    // rischio 2% di 250 = 5 €; perdita massima proposta: 30% del saldo = 75 €, 15 volte il rischio; quota media 2,20
    const sd = Math.sqrt(1.2 * 0.95), m300 = (196 * sd) / Math.sqrt(300);
    ok('margine previsto', o.piano.includes(`±${Math.round(m300)} punti`)); ok('perdita massima proposta', /\b15 volte il rischio/.test(o.piano));
    await shot('1-prepara'); ok('modulo: niente scorrimento orizzontale', await wide());
    await start.click(); await page.waitForSelector('.tr-count');
    const tr = trials()[0]; o.salvata = tr;
    ok('prova salvata nell’account', trials().length === 1 && tr.name === 'Over tardi' && tr.risk === 5 && tr.maxLoss === 75 && tr.target === 300 && tr.rule.mkey === 'o25' && tr.rule.mins.join() === '55,75' && tr.rule.odds.join() === '1.8,2.6');
    await shot('2-vuota');
    // 2) primo trade dalla prova
    await page.click('button:has-text("＋ Trade della prova")'); await page.waitForSelector('.form-anchor');
    ok('il trade è già nella prova', await box.isChecked());
    await page.fill('.form-anchor input[placeholder="Partita (testo libero)"]', 'Roma – Lazio'); await page.fill('.form-anchor input[placeholder="es. 2,50"]', '3,1'); await page.fill('.tr-min input', '80');
    ok('fuori regola si dice subito', /Fuori regola: minuto 80, quota 3,10/.test(await text('.tr-join')));
    await page.fill('.form-anchor input[placeholder="es. 2,50"]', '2,2'); await page.fill('.tr-min input', '62');
    ok('in regola: nessun appunto', !/Fuori regola/.test(await text('.tr-join')));
    await page.fill('.form-anchor input[placeholder="es. 10"]', '9');
    await page.click('.tr-join button:has-text("Metti stake 5,00")'); await page.waitForTimeout(100);
    ok('stake della prova', (await page.inputValue('.form-anchor input[placeholder="es. 10"]')) === '5');
    await page.locator('.tr-join').screenshot({ path: `e2e/shots/prova-${tag}-3-trade.png` }); await shot('3-modulo');
    await page.click('.form-anchor button:has-text("Salva")'); await page.waitForSelector('.form-anchor', { state: 'detached' });
    const first = trades()[0]; ok('trade collegato', first.tr === tr.id && first.em === 62 && !first.late);
    o.riga = await text('.tr-line'); ok('riga in Operazioni', /Prova «Over tardi» 0 trade su 300/.test(o.riga) && await wide());
    // un trade di un altro mercato non si propone; simulato non entra
    await page.click('button:has-text("Nuovo trade")'); await page.waitForSelector('.form-anchor');
    ok('altro mercato: non proposto', !(await box.isChecked()));
    await page.check('.form-anchor label:has-text("Trade simulato") input'); ok('simulato: fuori dalla prova', (await page.locator('.tr-join').count()) === 0);
    await page.click('.form-anchor button:has-text("Annulla")');
    // 3) ottanta trade: numeri ricalcolati qui
    db.delete(`trade|${first.id}`); put('settings', 'trials', [{ ...tr, from: '2026-09-10', maxLoss: 200 }]);
    const list = mk(tr.id); list.forEach((t) => put('trade', t.id, t));
    put('trade', 9001, { ...list[5], id: 9001, tr: undefined, res: 'lost' }); // uguale ma lasciato fuori
    await open('#/registro?tab=prova'); await page.waitForSelector('.tr-rows');
    const r = list.map((t) => pl(t) / 5), sum = list.reduce((s, t) => s + pl(t), 0), mean = r.reduce((a, x) => a + x, 0) / 80, sdev = Math.sqrt(r.reduce((a, x) => a + (x - mean) ** 2, 0) / 79), marg = (196 * sdev) / Math.sqrt(80);
    let c = 0, low = 0; for (const t of [...list].sort((a, z) => a.d.localeCompare(z.d) || a.id - z.id)) { c += pl(t); low = Math.min(low, c); }
    o.riquadri = await text('.kpis-reg'); o.righe = await text('.tr-rows'); o.testa = await text('[data-tour=trial]');
    ok('risultato', o.riquadri.includes(`${sum >= 0 ? '+' : '−'}${it(sum)} €`)); ok('rendimento e margine', o.riquadri.includes(`${mean >= 0 ? '+' : '−'}${it(mean * 100, 1)}%`) && o.riquadri.includes(`±${Math.round(marg)} punti`));
    ok('vinti', o.riquadri.includes(`vinti (${r.filter((x) => x > 0).length} su 80)`)); ok('punto più basso', low === 0 || o.riquadri.includes(`−${it(low)} €`));
    ok('fuori regola e lasciati fuori', /76 trade su 80/.test(o.righe) && /1 trade, −5,00 €/.test(o.righe));
    const exp = list.reduce((s, t) => s + t.p, 0) / 80, real = list.filter((t) => { const m = played.find((x) => x.id === t.mid); return m.fh + m.fa > 2.5; }).length / 80;
    ok('stima e realtà', o.righe.includes(`${Math.round(exp * 100)}% stimato, ${Math.round(real * 100)}% uscito`));
    ok('ancora nessun giudizio', /Il giudizio arriva a 300 trade/.test(o.testa) && !/oltre il margine/.test(o.testa));
    await page.click('.tr-off summary'); ok('elenco fuori regola', (await page.locator('.tr-off li').count()) === 4 && /minuto 82/.test(await text('.tr-off ul')));
    await page.click('.tr-off summary'); await shot('4-in-corso'); ok('in corso: niente scorrimento orizzontale', await wide());
    await page.locator('.chart-box').screenshot({ path: `e2e/shots/prova-${tag}-5-grafico.png` });
    // un trade chiuso della prova non si toglie più
    await open('#/registro'); await page.waitForSelector('#trade-list'); await page.locator('#trade-list .seg button:has-text("Tutti")').click();
    await page.locator('#trade-list tbody tr button[aria-label="Modifica"]').first().click(); await page.waitForSelector('.form-anchor');
    ok('a risultato noto il collegamento è fermo', (await box.count()) === 0);
    // 4) perdita massima toccata
    const t0 = trials()[0]; put('settings', 'trials', [{ ...t0, maxLoss: Math.max(5, Math.floor(-low)) }]);
    await open('#/registro?tab=prova'); await page.waitForSelector('.brake.limit'); ok('fermata alla perdita massima', /Prova fermata/.test(await text('.brake.limit')) && (await page.locator('button:has-text("＋ Trade della prova")').count()) === 0);
    await shot('6-fermata');
    await open('#/registro'); await page.waitForSelector('.reg-actions'); await page.click('button:has-text("Nuovo trade")'); await page.waitForSelector('.form-anchor'); ok('prova fermata: i trade nuovi non entrano', (await page.locator('.tr-join').count()) === 0);
    // 5) arrivati al numero deciso: giudizio
    put('settings', 'trials', [{ ...t0, target: 80, maxLoss: 9999 }]);
    await open('#/registro?tab=prova'); await page.waitForSelector('.tr-end'); o.giudizio = await text('.tr-end');
    ok('giudizio alla fine', o.giudizio.includes(mean * 100 - marg > 0 ? 'In utile, oltre' : mean * 100 + marg < 0 ? 'In perdita, oltre' : 'Dentro il margine')); await shot('7-finita');
    await page.click('button:has-text("Prepara una prova nuova")'); await page.waitForSelector('.tr-form'); ok('la prova nuova parte dalle stesse regole', (await page.inputValue('.tr-form select')) === 'o25' && (await page.inputValue('input[placeholder="es. Over tardi"]')) === '');
    // 6) prova prima del via: dal confronto con il mercato arriva anche la stima
    for (const k of [...db.keys()]) if (k.startsWith('trade|')) db.delete(k);
    put('settings', 'trials', [{ id: 77, name: 'Casa', from: '2026-11-01', rule: { mkey: '1', side: 'back', when: 'pre' }, risk: 5, target: 100, maxLoss: 75 }]);
    await open(`#/partita/${today.id}?tab=mercati`);
    const row = page.locator('.mkt tbody tr').filter({ has: page.locator('input[aria-label^="Quota back 1"]') }).first(); await row.waitFor({ timeout: 20000 });
    await row.locator('input').first().fill('2,4'); await row.locator('button:has-text("Trade")').click(); await page.waitForSelector('.form-anchor');
    ok('prima del via: proposto da solo', await box.isChecked());
    await page.click('.form-anchor button:has-text("Salva")'); await page.waitForSelector('.form-anchor', { state: 'detached' });
    const pre = trades()[0]; o.pre = { tr: pre.tr, p: pre.p, n: pre.n }; ok('stima salvata con il trade', pre.tr === 77 && pre.p > 0 && pre.p < 1 && pre.n.includes(`${Math.round(pre.p * 100)}%`));
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
