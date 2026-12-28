// 1.24 · In diretta: partita vera (live.json simulato), quota equa adesso, entrare adesso, uscire con il piano.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
// pagina servita da un indirizzo finto: con file:// Chromium a volte perde localStorage (e l'accesso) al cambio pagina
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
const seed = () => new Map(JSON.parse(fs.readFileSync('e2e/trades-big.json', 'utf8')).map((t) => [`trade|${t.id}`, { kind: 'trade', key: String(t.id), value: t }]));
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
  let live = { v: 1, at: '2026-11-08T15:11:30Z', m: {} };
  const db = seed(), ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
  const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
  await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => d.accept());
  await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
  await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && m[1] === 'v1/live.json') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(live), headers: H });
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
  await page.clock.setFixedTime(new Date('2026-11-08T15:12:00Z'));
  // accesso (serve per vedere i trade aperti)
  await page.goto(FILE + '#/registro'); await page.waitForSelector('input[type=email]');
  await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
  await page.waitForSelector('.today-strip', { timeout: 15000 });
  await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
  const link = await page.$eval('a.mrow:has-text("Napoli")', (a) => a.getAttribute('href'));
  const id = Number(link.match(/partita\/(\d+)/)[1]);
  // diretta: 67', 1-1, Lazio in dieci; trade aperto Over 2,5 back a 2,10 inserito al 20'
  live = { v: 1, at: '2026-11-08T15:11:30Z', m: { [id]: {
    eid: '1', ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'STATUS_SECOND_HALF', period: 2, clock: "67'", h: 1, a: 1, rh: 0, ra: 1,
    sh: { sh: 12, sot: 5, co: 6, poss: 58.2, fo: 9 }, sa: { sh: 7, sot: 3, co: 2, poss: 41.8, fo: 13 },
    ev: [{ k: 'g', min: "12'", side: 'h', by: 'Attaccante Uno' }, { k: 'g', min: "45'+2'", side: 'a', by: 'Attaccante Due', pen: 1 }, { k: 'r', min: "58'", side: 'a', by: 'Difensore Tre' }],
  } } };
  const tid = Date.parse('2026-11-08T14:20:00Z');
  db.set(`trade|${tid}`, { kind: 'trade', key: String(tid), value: { id: tid, d: '2026-11-08', lg: 'I1', m: 'Napoli – Lazio', mk: 'Over 2,5', side: 'back', q: 2.1, s: 10, comm: 5, res: 'open', exitpl: null, mid: id, mkey: 'o25', plan: { t: 1.5, s: 3.5, m: 70 } } });
  await page.reload(); await page.waitForSelector('.mrow .lv-sc-row', { timeout: 10000 }).catch(() => {});
  const rowL = page.locator('a.mrow:has-text("Napoli")');
  ok('lista: punteggio e minuto', (await rowL.locator('.lv-sc-row').count()) === 1 && /1–1/.test(await rowL.locator('.lv-sc-row').innerText()) && /67'/.test(await rowL.locator('.lv-ko').innerText()));
  ok('lista larghezza', await wide());
  await rowL.screenshot({ path: `e2e/shots/diretta-${tag}-lista.png` });
  await page.goto(FILE + link); await page.waitForSelector('.lv-big');
  ok('punteggio in testa', /1 – 1/.test(await page.locator('.lv-big').innerText()) && /67'/.test(await page.locator('.lv-big').innerText()));
  ok('scheda "In diretta"', await page.locator('.tabs a:has-text("In diretta"), nav a:has-text("In diretta")').count() > 0);
  await page.locator('.lv-big').click(); await page.waitForSelector('[data-cid="partita.diretta"]'); await page.waitForSelector('.lv-trade');
  const card = page.locator('[data-cid="partita.diretta"]');
  const t1 = (await card.innerText()).replace(/\s+/g, ' '); o.testo = t1.slice(0, 900);
  ok('eventi', /Gol 12'/i.test(t1) && /Rosso 58'/i.test(t1) && /rigore/.test(t1));
  ok('avviso espulsione', /Lazio in 10/.test(t1));
  ok('statistiche', /Tiri/.test(t1) && /58%/.test(t1));
  // il minuto per minuto segue la diretta
  const mm = await page.locator('[data-cid="partita.live"] .lv-min b').innerText();
  ok('minuto seguito', mm === "67'");
  ok('punteggio seguito', (await page.locator('[data-cid="partita.live"] .lv-score output').allInnerTexts()).join('-') === '1-1');
  // entrare adesso: Over 2,5 back a 1,60
  await card.locator('.lv-form select').selectOption('o25');
  await card.locator('.lv-form input').first().fill('1,60'); await page.waitForTimeout(200);
  const ent = (await card.locator('.lv-sig').first().innerText()).replace(/\s+/g, ' '); o.entrata = ent;
  // ricalcolo dal testo: stima p, resa = p·0,6·0,95 − (1 − p)
  const p = Number(ent.match(/Stima del modello: (\d+)%/)[1]) / 100;
  const ev = Math.round((p * 0.6 * 0.95 - (1 - p)) * 100);
  o.ricalcolo = { p, ev };
  ok('resa coerente (±1 per gli arrotondamenti)', (() => { const m = ent.match(/resa attesa secondo il modello è ([+−]?)(\d+)%/); if (!m) return false; const v = (m[1] === '−' ? -1 : 1) * Number(m[2]); return Math.abs(v - ev) <= 1; })());
  // 1.36 · giudizio: ricalcolo delle quote di confine con la stima mostrata (margine 3 punti, commissione 5%)
  const be = (x) => 1 + (1 - x) / (x * 0.95);
  const head = (await card.locator('.lv-vhead').first().innerText()).replace(/\s+/g, ' ');
  o.giudizio = head;
  const want = 1.6 >= be(p - 0.03) ? 'Di valore' : 1.6 <= be(p + 0.03) ? 'Non di valore' : 'Al limite';
  ok('giudizio coerente con la stima', head.includes(want) || Math.abs(1.6 - be(p - 0.03)) < 0.03 || Math.abs(1.6 - be(p + 0.03)) < 0.03);
  ok('barra delle quote con la tacca', (await card.locator('.lv-scale .lv-scale-q').count()) === 1);
  const archT = (await card.locator('.lv-arch').innerText()).replace(/\s+/g, ' '); o.archivio = archT;
  ok('secondo parere dall\'archivio', /partite come questa|troppo poche|Nessuna partita/.test(archT));
  // tutti i mercati: apri, controlla la soglia del back sull'Over 2,5, tocca un mercato
  await card.locator('.lv-all summary').click();
  const allRows = card.locator('.lv-allt tbody tr');
  ok('tutti i mercati: righe', (await allRows.count()) >= 4);
  const ovRow = (await card.locator('.lv-allt tbody tr:has-text("Over 2,5")').innerText()).split(/\t|\n/).map((x) => x.trim()).filter(Boolean);
  o.rigaOver = ovRow;
  const pm = Number(ovRow[1].replace('%', '')) / 100, backFrom = Number(ovRow[3].replace(',', '.'));
  ok('tutti i mercati: back da ricalcolato', Math.abs(backFrom - be(pm - 0.03)) < 0.06);
  await card.locator('.lv-allt button:has-text("Under 2,5")').click(); await page.waitForTimeout(150);
  ok('tutti i mercati: tocco sceglie il mercato', (await card.locator('.lv-form select').inputValue()) === 'u25');
  ok('larghezza con tutti i mercati', await wide());
  await card.locator('.lv-entry').screenshot({ path: `e2e/shots/diretta-${tag}-entrare.png` });
  await card.locator('.lv-form select').selectOption('o25');
  // 1.36 · minuto per minuto: vista "Archivio"
  const lm = page.locator('[data-cid="partita.live"]');
  await lm.locator('.lv-what button:has-text("Archivio")').click(); await page.waitForSelector('.sit');
  const sitT = (await lm.locator('.sit').innerText()).replace(/\s+/g, ' '); o.sit = sitT.slice(0, 400);
  ok('archivio: frase con il numero di partite', /\d+ partite? .*sul 1-1 al 67'|nessuna partita/i.test(sitT));
  ok('archivio: tabella con modello e accordo', (await lm.locator('.sit-t tbody tr').count()) >= 6 || /nessuna partita/i.test(sitT));
  await lm.locator('.sit-scope button:has-text("Tutti i campionati")').click(); await page.waitForTimeout(150);
  ok('archivio: tutti i campionati', /di tutti i campionati/.test(await lm.locator('.sit-intro').innerText()));
  ok('archivio: larghezza', await wide());
  await lm.locator('.sit').screenshot({ path: `e2e/shots/diretta-${tag}-archivio.png` });
  await lm.locator('.lv-what button:has-text("Esito")').click();
  // uscire adesso: quota 3,60 → stop raggiunto; minuto 67 < 70; rosso dopo l'ingresso
  await card.locator('.lv-now-q input').fill('3,60'); await page.waitForTimeout(200);
  const tr = (await card.locator('.lv-trade').innerText()).replace(/\s+/g, ' '); o.uscita = tr;
  // lay di 10·2,10/3,60 = 5,83 €, risultato 10·(2,10/3,60 − 1) = −4,17 €
  ok('chiusura', tr.includes('lay di 5,83 €') && tr.includes('−4,17 €'));
  ok('stop', /Stop raggiunto/.test(tr) && !/Minuto massimo/.test(tr) && /a mente fredda/.test(tr));
  ok('rosso dopo ingresso', /Espulsione per Lazio al 58'/.test(tr) && /Gol di Lazio al 45'\+2'/.test(tr) && !/al 12'/.test(tr));
  ok('larghezza', await wide());
  await card.screenshot({ path: `e2e/shots/diretta-${tag}.png` });
  // cambio a mano e ritorno alla diretta
  await page.locator('[data-cid="partita.live"] .lv-quick button:has-text("85\'")').click(); await page.waitForTimeout(200);
  ok('caso a mano', /Torna alla diretta/.test(await page.locator('[data-cid="partita.live"] .lv-follow').innerText()));
  await page.locator('[data-cid="partita.live"] .lv-follow button').click();
  const back = await page.waitForFunction(() => document.querySelector('[data-cid="partita.live"] .lv-min b')?.textContent === "67'", null, { timeout: 3000 }).then(() => true, () => false);
  o.minDopo = await page.locator('[data-cid="partita.live"] .lv-min b').innerText();
  ok('ritorno', back);
  // 1.28 · correggere ESPN a mano
  await card.locator('button:has-text("Correggi a mano")').click(); await page.waitForSelector('.lv-man');
  ok('a mano: fonte', /Scritta da te/.test(await card.innerText()) && !/Fonte: ESPN/.test(await card.innerText()));
  await card.locator('button[aria-label="Gol Napoli: più uno"]').click(); await page.waitForTimeout(150);
  await card.locator('.lv-man-min input').fill('75'); await card.locator('.lv-man-min input').dispatchEvent('change'); await page.waitForTimeout(150);
  ok('a mano: punteggio e minuto', /2–1/.test(await card.locator('.lv-sc').innerText()) && (await card.locator('.lv-clock').innerText()) === "75'");
  ok('a mano: segue il minuto per minuto', (await page.locator('[data-cid="partita.live"] .lv-min b').innerText()) === "75'" && (await page.locator('[data-cid="partita.live"] .lv-score output').allInnerTexts()).join('-') === '2-1');
  ok('a mano: evento', /Gol 67' Napoli/i.test(await card.locator('.lv-ev').innerText()));
  ok('a mano: testa', /2 – 1/.test(await page.locator('.lv-big').innerText()));
  await card.locator('.lv-man').screenshot({ path: `e2e/shots/diretta-${tag}-mano-chiuso.png` });
  await card.locator('.lv-man-st summary').click();
  await card.locator('input[aria-label^="Tiri Napoli"]').fill('15'); await card.locator('input[aria-label^="Tiri Napoli"]').dispatchEvent('change');
  await card.locator('input[aria-label^="Possesso"]').fill('60'); await card.locator('input[aria-label^="Possesso"]').dispatchEvent('change'); await page.waitForTimeout(150);
  ok('a mano: possesso complementare', (await card.locator('.lv-man-auto').innerText()) === '40');
  ok('a mano: larghezza', await wide());
  await card.screenshot({ path: `e2e/shots/diretta-${tag}-mano.png` });
  await page.reload(); await page.waitForSelector('.lv-man');
  ok('a mano: resta dopo il ricarico', (await page.locator('[data-cid="partita.diretta"] .lv-clock').innerText()) === "75'" && (await page.locator('input[aria-label^="Tiri Napoli"]').inputValue()) === '15');
  await page.locator('button:has-text("Smetti di scrivere a mano")').click(); await page.waitForTimeout(150);
  ok('a mano: torna a ESPN', (await page.locator('.lv-clock').innerText()) === "67'" && await page.locator('.lv-man').count() === 0);
  // senza ESPN (es. Romania): si segue a mano dal fischio, minuto stimato 72 − 15 = 57'
  const saved = live.m; live = { v: 1, at: '2026-11-08T15:11:30Z', m: {} };
  await page.reload(); await page.waitForSelector('[data-cid="partita.live"]');
  await page.locator('button:has-text("Segui a mano")').click(); await page.waitForSelector('.lv-man');
  ok('senza ESPN: minuto stimato', (await page.locator('.lv-clock').innerText()) === "57'" && /0–0/.test(await page.locator('.lv-sc').innerText()));
  await page.locator('.lv-man button:has-text("Smetti")').click();
  live = { v: 1, at: '2026-11-08T15:11:30Z', m: saved };
  // intervallo e fine
  live.m[id] = { ...live.m[id], ht: true, period: 1, clock: "45'+2'", st: 'in' };
  live.at = '2026-11-08T15:12:00Z';
  await page.clock.setFixedTime(new Date('2026-11-08T15:13:00Z'));
  await page.reload(); await page.waitForSelector('[data-cid="partita.diretta"]');
  ok('intervallo', /Intervallo/.test(await page.locator('.lv-clock').innerText()) && (await page.locator('[data-cid="partita.live"] .lv-min b').innerText()) === 'Intervallo');
  await page.screenshot({ path: `e2e/shots/diretta-${tag}-pagina.png`, fullPage: false });
  // partita fuori dalla finestra: niente diretta
  await page.clock.setFixedTime(new Date('2026-11-08T19:30:00Z'));
  await page.reload(); await page.waitForSelector('[data-cid="partita.live"]');
  ok('fuori finestra', await page.locator('[data-cid="partita.diretta"]').count() === 0 && await page.locator('.lv-big').count() === 0);
  // prima della partita: si spiega dove comparirà la diretta
  await page.clock.setFixedTime(new Date('2026-11-08T10:00:00Z'));
  await page.reload(); await page.waitForSelector('[data-cid="partita.live"]');
  ok('avviso prima del via', /dal fischio d'inizio \(ore/.test(await page.locator('.lv-soon').innerText()));
  await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
})();
