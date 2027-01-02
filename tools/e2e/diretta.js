// 1.24 · In diretta: partita vera (live.json simulato), uscire con il piano, entrare adesso (1.38: stima dalle quote, chiusura dal riquadro, partita senza quote).
// 1.42: vale l'ultima quota scritta, in entrata e in uscita. 1.47: momentum al minuto con possesso e attacchi pericolosi (storico dal server simulato; nel giro da computer il campionato non ha gli attacchi), altezze rifatte a mano.
// 1.41: mercati divisi per gruppi, pro e contro con il punteggio di adesso, gol al 1' e Under 1,5 del 1° tempo.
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
  // senza scheda grafica lo stadio 3D rallenta tutto di 7 volte: qui è spento, lo prova capire.js
  const b = await chromium.launch({ args: ['--disable-3d-apis'] }), errors = [], fails = [], out = {}, DAY = Date.UTC(2026, 10, 8) / 864e5;
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }], ['senza', { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } }]]) {
  if (process.env.SOLO && process.env.SOLO !== tag) continue; // SOLO=mob|desk|senza: un giro solo
  let live = { v: 1, at: '2026-11-08T15:11:30Z', m: {} }, idM = 0, serieN = 0;
  // totali salvati dal server, uno al minuto fino al 66' (tiri, in porta, angoli: casa e ospiti): cambiano al 5', 10', … 65'; al 67' la diretta dice 12/5/6 e 7/3/2
  const C = { sh: [[1, 1, 3, 3, 4, 5, 5, 6, 6, 7, 8, 9, 11], [0, 1, 1, 2, 3, 3, 4, 5, 6, 6, 6, 7, 7]], sot: [[0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 4], [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3]], co: [[0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 5, 6], [0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]] };
  const at = (k, s, m) => m >= 67 ? { sh: [12, 7], sot: [5, 3], co: [6, 2] }[k][s] : m < 5 ? 0 : C[k][s][Math.floor(m / 5) - 1];
  // possesso della casa dall'inizio (con un decimale, come ESPN; al 67' la diretta dice 58,2) e attacchi pericolosi fino a quel minuto
  const poss = (m) => m >= 67 ? 58.2 : Math.round([...Array(m)].reduce((t, _, i) => t + 57 + 35 * Math.sin((i + 1) / 5), 0) / m * 10) / 10;
  const DA = tag !== 'desk', da = (s, m) => DA ? Math.floor(Math.min(m, 66) / (s ? 5 : 3)) : 0;
  const serie = [...Array(66)].map((_, i) => i + 1).flatMap((m) => (m === 46 ? [[2, 45], [2, 46]] : [[m < 46 ? 1 : 2, m]]).map(([p, x]) => ({ p, m5: x, poss: poss(x), da: DA ? [da(0, x), da(1, x)] : null, ...Object.fromEntries(['sh', 'sot', 'co'].map((k) => [k, [at(k, 0, x), at(k, 1, x)]])) })));
  const db = seed(), ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
  const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
  await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
  if (process.env.TEMA) await ctx.addInitScript((x) => localStorage.setItem('ta.theme', JSON.stringify(x)), process.env.TEMA); // foto in un altro tema
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebGL/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => d.accept());
  await page.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
  await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
  await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const m = u.pathname.match(/ta-data\/(.*)$/);
    if (m && m[1] === 'v1/live.json') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(live), headers: H });
    // terzo giro: la stessa giornata senza nessuna quota di prima del via
    if (m && tag === 'senza' && /\/m-/.test(m[1])) {
      const doc = JSON.parse(fs.readFileSync(path.join(DATA, m[1])));
      for (const k of ['oh', 'od', 'oa', 'oo', 'ou', 'ch', 'cd', 'ca', 'co', 'cu', 'bh', 'bd', 'ba']) if (doc[k]) doc[k] = doc[k].map((v, i) => (doc.d[i] === DAY ? null : v));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(doc), headers: H });
    }
    if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
    if (u.pathname.startsWith('/auth/v1/token')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session), headers: H });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user), headers: H });
    if (u.pathname === '/rest/v1/rpc/ta_live_series') { serieN++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(u.searchParams.get('p_match') === String(idM) && tag !== 'senza' ? serie : []), headers: H }); }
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
  const id = idM = Number(link.match(/partita\/(\d+)/)[1]);
  // diretta: 67', 1-1, Lazio in dieci; trade aperto Over 2,5 back a 2,10 inserito al 20'
  live = { v: 1, at: '2026-11-08T15:11:30Z', m: { [id]: {
    eid: '1', ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'STATUS_SECOND_HALF', period: 2, clock: "67'", h: 1, a: 1, rh: 0, ra: 1,
    sh: { sh: 12, sot: 5, co: 6, poss: 58.2, fo: 9 }, sa: { sh: 7, sot: 3, co: 2, poss: 41.8, fo: 13 },
    ev: [{ k: 'g', min: "12'", side: 'h', by: 'Attaccante Uno' }, { k: 'g', min: "45'+2'", side: 'a', by: 'Attaccante Due', pen: 1 }, { k: 'r', min: "58'", side: 'a', by: 'Difensore Tre' }],
  } } };
  const tid = Date.parse('2026-11-08T14:20:00Z');
  db.set(`trade|${tid}`, { kind: 'trade', key: String(tid), value: { id: tid, d: '2026-11-08', lg: 'I1', m: 'Napoli – Lazio', mk: 'Over 2,5', side: 'back', q: 2.1, s: 10, comm: 5, res: 'open', exitpl: null, mid: id, mkey: 'o25', plan: { t: 1.5, s: 3.5, m: 70 } } });
  await page.reload(); await page.waitForSelector('.mrow .lv-sc-row', { timeout: 10000 }).catch(() => {});
  const rowL = page.locator('.lv-group a.mrow:has-text("Napoli")');
  ok('lista: punteggio e minuto', (await rowL.locator('.lv-sc-row').count()) === 1 && /1–1/.test(await rowL.locator('.lv-sc-row').innerText()) && /67'/.test(await rowL.locator('.lv-ko').innerText()));
  ok('lista larghezza', await wide());
  // 1.38 · striscia dei trade aperti, con minuto e punteggio, verso "Uscire adesso?"
  const strip = page.locator('.ot-row:has-text("Napoli")');
  ok('partite: trade aperto in cima', (await strip.count()) === 1 && /67' · 1–1/.test(await strip.innerText()) && /Back Over 2,5 a 2,10/.test(await strip.innerText()) && (await strip.getAttribute('href')).includes('tab=minuti'));
  if (tag === 'senza') {
    await strip.click(); await page.waitForSelector('.lv-ent');
    await page.locator('.lv-ent > summary').click(); await page.locator('.lm-groups button:has-text("Gol")').click(); await page.locator('button[aria-label="Back Over 2,5"]').click(); await page.locator('.lm-odd input').fill('1,60'); await page.waitForTimeout(200);
    const e = (await page.locator('.lv-entry').innerText()).replace(/\s+/g, ' '); o.entrata = e.slice(0, 500);
    ok('senza quote: nessun giudizio', /Mancano le quote/.test(e) && /non do un giudizio/.test(e) && /quota in pari/i.test(e) && (await page.locator('.lm-q').allInnerTexts()).every((x) => x.trim() === '—') && !/Meglio della stima|Peggio della stima/.test(e) && await page.locator('.lv-scale').count() === 0);
    ok('senza quote: larghezza', await wide());
    ok('momentum: senza storico non compare', serieN > 0 && await page.locator('.mom').count() === 0);
    await page.locator('[data-cid="partita.diretta"]').screenshot({ path: 'e2e/shots/diretta-senza.png' });
    await page.locator('.tabs a:has-text("Mercati")').click(); await page.waitForSelector('[data-cid="partita.mercato"]');
    ok('mercati a partita iniziata: si va in diretta', /Partita iniziata/.test(await page.locator('.mkt-live').innerText()) && (await page.locator('.mkt-live a').getAttribute('href')).includes('tab=minuti') && await wide());
    await ctx.close(); continue;
  }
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
  // 1.42 · momentum: barre, altezze rifatte a mano, ultimi minuti, gol e rosso, valori al tocco
  const mom = card.locator('.mom'); await mom.waitFor();
  const mt = (await mom.innerText()).replace(/\s+/g, ' ');
  ok('momentum: ultimi 10 minuti', /Dal 57' a ora/.test(mt) && (DA ? /Napoli 4 tiri, 2 in porta, 2 angoli, 3 attacchi pericolosi, palla \d+%/ : /Napoli 4 tiri, 2 in porta, 2 angoli, palla \d+%/).test(mt) && (DA ? /Lazio 1 tiro, 1 in porta, 2 attacchi pericolosi, palla \d+%/ : /Lazio 1 tiro, 1 in porta, palla \d+%/).test(mt));
  ok('momentum: la nota dice se gli attacchi ci sono', DA ? /attacco pericoloso 1 \(/.test(mt) : /gli attacchi pericolosi non ci sono/.test(mt));
  const gm = await mom.locator('svg > g').evaluateAll((l) => l.map((x) => ['.mom-h', '.mom-a'].map((k) => x.querySelector(k)?.getBBox().height ?? 0)));
  const palla = (m) => Math.min(100, Math.max(0, poss(m) * m - (m > 1 ? poss(m - 1) * (m - 1) : 0))); // possesso della casa in quel minuto solo
  const raw = (s, m) => ['sh', 'sot', 'co'].reduce((t, k) => t + at(k, s, m) - at(k, s, m - 1), 0) + da(s, m) - da(s, m - 1) + Math.max(0, (s ? 50 - palla(m) : palla(m) - 50) / 50);
  const pts = (s) => [...Array(67)].map((_, i) => [1, 0.75, 0.5, 0.25].reduce((t, w, j) => { const m = i + 1 - j; return t + (m > 0 && (m > 45) === (i + 1 > 45) ? w * raw(s, m) : 0); }, 0));
  // 1.51: si disegna solo la differenza, dalla parte di chi spinge di più
  const net = pts(0).map((h, i) => h - pts(1)[i]), top = Math.max(3, ...net.map(Math.abs)); o.momentum = { differenza: net, altezze: gm.map((r) => +(r[0] - r[1]).toFixed(1)) };
  ok('momentum: una barra sola al minuto, altezza e lato giusti', gm.length === 67 && gm.every((r, i) => !(r[0] && r[1]) && Math.abs(r[0] - r[1] - (net[i] / top) * 50) < 0.35) && net.some((v) => v > 0.5) && net.some((v) => v < -0.5));
  ok('momentum: gol e rosso', await mom.locator('.mom-goal').count() === 2 && await mom.locator('.mom-red').count() === 1);
  await mom.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(150); await mom.locator('.mom-hit').nth(64).click(); await page.waitForTimeout(150);
  ok('momentum: valori al tocco', (await page.locator('.chart-tip').innerText()).replace(/\s+/g, ' ') === `Minuto 65'. Napoli: 2 tiri, 1 in porta, 1 angolo, palla ${Math.round(palla(65))}%. Lazio: ${DA ? '1 attacco pericoloso' : 'nessun tiro'}, palla ${Math.round(100 - palla(65))}%.`);
  ok('momentum: una lettura sola finché la riga c\'è', serieN === 1 && await wide());
  await mom.screenshot({ path: `e2e/shots/diretta-${tag}-momentum.png` });
  // il minuto per minuto segue la diretta
  const mm = await page.locator('[data-cid="partita.live"] .lv-min b').innerText();
  ok('minuto seguito', mm === "67'");
  ok('punteggio seguito', (await page.locator('[data-cid="partita.live"] .lv-score output').allInnerTexts()).join('-') === '1-1');
  // con un trade aperto si parte dall'uscita, "Entrare adesso?" è chiuso
  ok('uscire prima di entrare', await page.evaluate(() => { const x = document.querySelector('.lv-exit'), e = document.querySelector('.lv-ent'); return !e.open && x.getBoundingClientRect().top < e.getBoundingClientRect().top; }));
  await card.locator('.lv-ent > summary').click(); await page.waitForSelector('.lm-board');
  const q = (name) => card.locator(`button[aria-label="${name}"]`), group = (name) => card.locator('.lm-groups button', { hasText: new RegExp(`^${name}$`) });
  const row = async (name) => { const r = (await card.locator('.lm-r', { has: page.locator(`b[role="rowheader"]:text-is("${name}")`) }).innerText()).split(/\s*[\n\t]\s*/).filter(Boolean); return { p: parseInt(r[1]) / 100, was: parseInt((r.find((x) => /^era/.test(x)) || '').slice(4)) / 100, back: Number(r.at(-2).replace(',', '.')), lay: Number(r.at(-1).replace(',', '.')) }; };
  // i mercati sono divisi come sull'exchange
  ok('cinque gruppi di mercati', (await card.locator('.lm-groups button').allInnerTexts()).join('|') === 'Esito|Gol|GG / NG|1° tempo|2° tempo');
  ok('larghezza mercati', await wide());
  // entrare adesso: Over 2,5 back a 1,60
  await group('Gol').click(); await q('Back Over 2,5').click(); await card.locator('.lm-odd input').fill('1,60'); await page.waitForTimeout(200);
  const ent = (await card.locator('.lv-entry').innerText()).replace(/\s+/g, ' '); o.entrata = ent.slice(0, 900);
  // ricalcolo dal testo: stima p, resa = p·0,6·0,95 − (1 − p), quota in pari 1 + (1 − p) / (0,95·p)
  const be = (x) => 1 + (1 - x) / (x * 0.95), beLay = (x) => 1 + 0.95 * (1 - x) / x, ov = await row('Over 2,5'), p = ov.p; o.rigaOver = ov;
  const ev = Math.round((p * 0.6 * 0.95 - (1 - p)) * 100), head = (await card.locator('.lv-vhead').first().innerText()).replace(/\s+/g, ' ');
  o.giudizio = head; o.ricalcolo = { p, ev };
  ok('resa coerente (±1 per gli arrotondamenti)', (() => { const m = head.match(/([+−]?)(\d+)% per ogni euro/); return !!m && Math.abs((m[1] === '−' ? -1 : 1) * Number(m[2]) - ev) <= 1; })());
  ok('mai un invito a entrare', !/Di valore/i.test(ent) && (!/Meglio della stima/.test(ent) || /Non è un segnale per entrare/.test(ent)));
  // 1.36 · giudizio: ricalcolo delle quote di confine con la stima mostrata (margine 3 punti, commissione 5%)
  const want = 1.6 >= be(p - 0.03) ? 'Meglio della stima' : 1.6 <= be(p + 0.03) ? 'Peggio della stima' : 'In linea con la stima';
  ok('giudizio coerente con la stima', head.includes(want) || Math.abs(1.6 - be(p - 0.03)) < 0.03 || Math.abs(1.6 - be(p + 0.03)) < 0.03);
  ok('barra delle quote con la tacca', (await card.locator('.lv-scale .lv-scale-q').count()) === 1);
  ok('quote in pari ricalcolate', ov.back <= be(p - 0.006) + 0.01 && ov.back >= be(p + 0.006) - 0.01 && ov.lay <= beLay(p - 0.006) + 0.01 && ov.lay >= beLay(p + 0.006) - 0.01);
  // il contrario: stessa misura, pro e contro scambiati
  const names = async (c) => (await card.locator(`.lm-pc .pc-g:has(.pc-h.${c}) .pc-s`).allTextContents()).map((x) => x.trim()).sort().join('|');
  const over = [await names('pos'), await names('neg')]; await q('Lay Over 2,5').click(); await page.waitForTimeout(150); const layOver = [await names('pos'), await names('neg')];
  o.pro = over[0]; o.contro = over[1];
  ok('lay: pro e contro scambiati', over.join('').length > 0 && layOver[0] === over[1] && layOver[1] === over[0]);
  ok('da qui in poi', /Da qui in poi/.test(ent) && /Se resta 1–1/.test(ent) && /75'/.test(ent) && /Se segna adesso/.test(ent));
  await group('1° tempo').click(); await page.waitForTimeout(150);
  ok('1° tempo finito', /Il 1° tempo è finito/.test(await card.locator('.lv-entry').innerText()) && await card.locator('.lm-board').count() === 0);
  await group('GG / NG').click(); await page.waitForTimeout(150);
  ok('GG già deciso sull\'1-1', /già tutto deciso/.test(await card.locator('.lv-entry').innerText()));
  await group('Gol').click(); await q('Back Under 2,5').click(); await page.waitForTimeout(150);
  ok('tocco sceglie il mercato', /^Back Under 2,5/i.test((await card.locator('.lm-panel h3').innerText()).replace(/\s+/g, ' ').trim()));
  await card.locator('.lv-entry').screenshot({ path: `e2e/shots/diretta-${tag}-entrare.png` });
  await q('Back Over 2,5').click();
  // 1.36 · minuto per minuto: vista "Archivio"
  const lm = page.locator('[data-cid="partita.live"]');
  await lm.locator('.lv-what button:has-text("Archivio")').click(); await page.waitForSelector('.sit');
  const sitT = (await lm.locator('.sit').innerText()).replace(/\s+/g, ' '); o.sit = sitT.slice(0, 400);
  ok('archivio: frase con il numero di partite', /\d+ partite? .*sul 1-1 al 67'|nessuna partita/i.test(sitT));
  ok('archivio: tabella con stima e accordo', (await lm.locator('.sit-t tbody tr').count()) >= 6 || /nessuna partita/i.test(sitT));
  await lm.locator('.sit-scope button:has-text("Tutti i campionati")').click(); await page.waitForTimeout(150);
  ok('archivio: tutti i campionati', /di tutti i campionati/.test(await lm.locator('.sit-intro').innerText()));
  ok('archivio: larghezza', await wide());
  await lm.locator('.sit').screenshot({ path: `e2e/shots/diretta-${tag}-archivio.png` });
  await lm.locator('.lv-what button:has-text("Esito")').click();
  // 1.42 · vale l'ultima quota scritta: resta cambiando mercato, arriva in "Uscire adesso?", dopo 5 minuti va confermata
  const inQ = card.locator('.lm-odd input'), outQ = card.locator('.lv-now-q input');
  ok('quota: resta cambiando mercato', /^1,60?$/.test(await inQ.inputValue()) && /scritta al 67'/.test(await card.locator('.lm-odd').innerText()) && (await outQ.inputValue()) === '');
  await q('Lay Over 2,5').click(); await inQ.fill('1,75'); await inQ.fill('1,72'); await page.waitForTimeout(150);
  ok('quota: la più recente vale anche in uscita', (await outQ.inputValue()) === '1,72' && /lay di 12,21 €/.test((await card.locator('.lv-trade').innerText()).replace(/\s+/g, ' ')));
  await page.clock.setFixedTime(new Date('2026-11-08T15:17:30Z')); live.at = '2026-11-08T15:17:10Z';
  await page.reload(); await outQ.waitFor();
  const oldQ = card.locator('.lv-trade .lv-oldq'), wasEmpty = (await outQ.inputValue()) === '' && /Era 1,72 al 67'/.test(await oldQ.innerText());
  await oldQ.click(); await page.waitForTimeout(150);
  ok('quota: vecchia, si conferma con un tocco', wasEmpty && (await outQ.inputValue()) === '1,72' && await oldQ.count() === 0 && await wide());
  await page.clock.setFixedTime(new Date('2026-11-08T15:12:00Z')); live.at = '2026-11-08T15:11:30Z';
  await page.reload(); await outQ.waitFor();
  if (!(await card.locator('.lv-ent').evaluate((d) => d.open))) await card.locator('.lv-ent > summary').click();
  await q('Back Over 2,5').click();
  // uscire adesso: quota 3,60 → stop raggiunto; minuto 67 < 70; rosso dopo l'ingresso
  await card.locator('.lv-now-q input').fill('3,60'); await page.waitForTimeout(200);
  const tr = (await card.locator('.lv-trade').innerText()).replace(/\s+/g, ' '); o.uscita = tr;
  // lay di 10·2,10/3,60 = 5,83 €, risultato 10·(2,10/3,60 − 1) = −4,17 €
  ok('chiusura', tr.includes('lay di 5,83 €') && tr.includes('−4,17 €'));
  ok('stop', /Stop raggiunto/.test(tr) && !/Minuto massimo/.test(tr) && /a mente fredda/.test(tr));
  ok('rosso dopo ingresso', /Espulsione per Lazio al 58'/.test(tr) && /Gol di Lazio al 45'\+2'/.test(tr) && !/al 12'/.test(tr));
  ok('larghezza', await wide());
  // 1.38 · chiusura registrata da qui: due passi, risultato nel registro, piano, annulla
  await card.locator('button:has-text("Ho chiuso: registra")').click();
  ok('chiusura: prima chiede', /Hai già chiuso sull'exchange/.test(await card.locator('.lv-close').innerText()) && db.get(`trade|${tid}`).value.res === 'open');
  await card.locator('.lv-close').screenshot({ path: `e2e/shots/diretta-${tag}-chiusura.png` });
  await card.locator('.lv-close button.primary').click(); await page.waitForSelector('.lv-done');
  const cl = db.get(`trade|${tid}`).value; o.chiuso = { res: cl.res, exitpl: cl.exitpl, n: cl.n };
  ok('chiusura: registrata', cl.res === 'exit' && cl.exitpl === -4.17 && /Chiuso a 3,60 al 67'/.test(cl.n) && cl.s === 10 && cl.q === 2.1);
  await card.locator('.lv-done button:has-text("Sì, seguito")').click(); await page.waitForTimeout(300);
  ok('chiusura: piano seguito', db.get(`trade|${tid}`).value.kept === 1);
  // 1.38 · Apri il trade subito dopo una perdita: il freno chiede prima di salvare
  if (!(await card.locator('.lv-ent').evaluate((d) => d.open))) await card.locator('.lv-ent > summary').click();
  const nBefore = db.size;
  await card.locator('.lm-odd input').fill('1,60'); await card.locator('.lv-open').click(); await page.waitForSelector('.brake');
  const save = page.locator('.lv-entry .form-anchor button.primary');
  o.freno = (await page.locator('.brake').innerText()).replace(/\s+/g, ' ');
  ok('freno: fermo dopo una perdita', /Pausa|Fermati per oggi/.test(o.freno) && await save.isDisabled());
  ok('freno: larghezza', await wide());
  await page.locator('.brake').screenshot({ path: `e2e/shots/diretta-${tag}-freno.png` });
  await page.locator('.brake input[type=checkbox]').check(); await save.click();
  await page.waitForFunction(() => !document.querySelector('.brake')); await page.waitForTimeout(200);
  const nuovo = [...db.values()].filter((x) => x.kind === 'trade' && x.value.mid === id && x.value.res === 'open').map((x) => x.value)[0];
  o.nuovo = nuovo && { mkey: nuovo.mkey, q: nuovo.q, comm: nuovo.comm, side: nuovo.side, st: nuovo.st };
  ok('apri il trade: salvato', db.size === nBefore + 1 && nuovo.mkey === 'o25' && nuovo.q === 1.6 && nuovo.side === 'back' && nuovo.comm === 5);
  ok('apri il trade: minuto vero, nessun allarme sul rosso di prima', nuovo.em === 67 && !/Espulsione/.test(await card.locator('.lv-trade:has-text("a 1,60")').innerText()));
  ok('apri il trade: compare in Uscire adesso', (await card.locator('.lv-exit').innerText()).includes('Back Over 2,5 a 1,60'));
  // annulla la chiusura del primo
  await card.locator('.lv-done button:has-text("Annulla la chiusura")').click(); await page.waitForTimeout(300);
  ok('annulla la chiusura', db.get(`trade|${tid}`).value.res === 'open' && await card.locator('.lv-trade').count() === 2);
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
  // 1.41 · gol al 1': l'Under 1,5 del 1° tempo, come è cambiato, pro e contro, e il trade da lì
  live.m[id] = { ...live.m[id], ht: false, period: 1, clock: "2'", st: 'in', status: 'STATUS_FIRST_HALF', h: 1, a: 0, ra: 0, ev: [{ k: 'g', min: "1'", side: 'h', by: 'Attaccante Uno' }] };
  await page.clock.setFixedTime(new Date('2026-11-08T15:12:20Z')); // il numero del trade è l'ora: con l'orologio fermo sarebbe lo stesso di prima
  await page.reload(); await page.waitForSelector('[data-cid="partita.diretta"]'); await page.waitForSelector('.lv-ent');
  if (!(await card.locator('.lv-ent').evaluate((d) => d.open))) await card.locator('.lv-ent > summary').click();
  await group('1° tempo').click(); await q('Back Under 1,5 1° tempo').click(); await page.waitForTimeout(200);
  const un = await row('Under 1,5'), pt = (await card.locator('.lm-panel').innerText()).replace(/\s+/g, ' '); o.golAl1 = { un, testo: pt.slice(0, 700) };
  ok('gol al 1\': la stima scende', un.p < un.was - 0.15 && un.p > 0.05 && pt.includes(`${Math.round(un.was * 100)}% → ${Math.round(un.p * 100)}%`));
  ok('gol al 1\': pro e contro misurati con un gol', /Pro e contro misurati al 10' con un gol già segnato, su [\d.]+ partite/.test(pt));
  ok('gol al 1\': Under 0,5 non c\'è più', await q('Back Under 0,5 1° tempo').count() === 0 && await q('Back Over 2,5 1° tempo').count() === 1);
  ok('gol al 1\': larghezza', await wide());
  await card.locator('.lv-entry').screenshot({ path: `e2e/shots/diretta-${tag}-gol1.png` });
  await card.locator('.lm-odd input').fill('4,50'); await card.locator('.lv-open').click(); await page.waitForSelector('.lv-entry .form-anchor');
  ok('modulo breve già compilato', /Under 1,5 1° tempo/.test(await card.locator('.tf-what').innerText()) && !(await card.locator('.tf-more').evaluate((d) => d.open)) && await wide());
  await card.locator('.lv-entry .form-anchor').screenshot({ path: `e2e/shots/diretta-${tag}-modulo.png` });
  const n1 = db.size, br = card.locator('.brake input[type=checkbox]'); if (await br.count()) await br.check();
  await page.waitForTimeout(200); o.modulo = (await card.locator('.lv-entry .form-anchor').innerText()).replace(/\s+/g, ' ') + (await card.locator('.lv-entry .form-anchor button.primary').isDisabled() ? ' [fermo]' : '');
  await card.locator('.lv-entry .form-anchor button.primary').click(); for (let i = 0; i < 20 && db.size === n1; i++) await page.waitForTimeout(150);
  const t15 = [...db.values()].map((x) => x.value).find((x) => x && x.mkey === 'u15h1' && x.mid === id);
  o.trade15 = t15 && { q: t15.q, side: t15.side, em: t15.em, mk: t15.mk };
  ok('trade sul 1° tempo salvato', !!t15 && t15.q === 4.5 && t15.side === 'back' && t15.em === 2 && t15.mk === 'Under 1,5 1° tempo');
  live.m = { ...saved };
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
