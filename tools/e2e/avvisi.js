// 1.26 · Avvisi: strategia da un modello, partita in diretta che la rispetta, modifica, spegnimento, salvataggio sull'account.
// 1.33 · strategie in Impostazioni, partite segnalate in Avvisi, filtri sulle probabilità del modello.
// 1.37 · in Impostazioni ci sono anche i modelli di "Prima del via" (verificati in prima.js).
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
(async () => {
  const b = await chromium.launch(), errors = [], fails = [], out = {};
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    let live = { v: 1, at: '2026-11-08T15:11:30Z', m: {} };
    const db = new Map(), ctx = await b.newContext(opts), o = out[tag] = {};
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    await ctx.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
    await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', async (route) => {
      const req = route.request(), u = new URL(req.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && m[1] === 'v1/live.json') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(live), headers: H });
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: H });
      if (u.pathname.startsWith('/auth/v1/token')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session), headers: H });
      if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user), headers: H });
      if (u.pathname === '/rest/v1/ta_user_data') {
        if (req.method() === 'GET') {
          const kind = (u.searchParams.get('kind') || '').replace(/^eq\./, ''), key = (u.searchParams.get('key') || '').replace(/^eq\./, '');
          const rows = [...db.values()].filter((r) => (!kind || r.kind === kind) && (!key || r.key === key));
          if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return route.fulfill({ status: rows.length ? 200 : 406, contentType: 'application/json', body: JSON.stringify(rows[0] ?? { code: 'PGRST116', message: 'no rows' }), headers: H });
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows), headers: H });
        }
        if (req.method() === 'POST') { for (const r of [].concat(JSON.parse(req.postData()))) db.set(`${r.kind}|${r.key}`, r); return route.fulfill({ status: 201, contentType: 'application/json', body: '[]', headers: H }); }
      }
      if (u.pathname === '/rest/v1/ta_alerts_sent') return route.fulfill({ status: 200, contentType: 'application/json', headers: H,
        body: JSON.stringify([{ rule_name: 'Favorita sotto', match_id: 1, text: 'Roma–Lecce 0-1 al 52\' · tiri in porta 6 · corner 4', sent_at: '2026-11-07T15:40:00Z' }]) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
    });
    // pagina nuova; l'orologio fermo serve solo per trovare la partita del giorno di prova
    const open = async (url, fixed) => {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
      p.on('dialog', (d) => d.accept());
      if (fixed) await p.clock.setFixedTime(new Date('2026-11-08T15:12:00Z'));
      await p.goto(FILE + url);
      return p;
    };
    // la partita: Napoli–Lazio dell'8 novembre
    let page = await open('#/?d=2026-11-08', true); await page.waitForSelector('a.mrow');
    const link = await page.$eval('a.mrow:has-text("Napoli")', (a) => a.getAttribute('href'));
    const id = Number(link.match(/partita\/(\d+)/)[1]);
    ok('voce di menu', await page.locator('aside.side a[href="#/strategie"]').count() === 1);
    await page.close();
    // 62', 0-0, 7 tiri in porta in tutto, 7 corner
    live = { v: 1, at: '2026-11-08T15:11:30Z', m: { [id]: {
      eid: '1', ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'STATUS_SECOND_HALF', period: 2, clock: "62'", h: 0, a: 0, rh: 0, ra: 0,
      sh: { sh: 12, sot: 4, co: 5, poss: 58, fo: 9 }, sa: { sh: 7, sot: 3, co: 2, poss: 42, fo: 13 }, ev: [],
    } } };
    page = await open('#/personale', false); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
    for (let i = 0; i < 80 && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith('-auth-token')))); i++) await page.waitForTimeout(250);
    // attese controllate a mano, fino a 30 secondi
    const until = async (sel) => { for (let i = 0; i < 120 && !(await page.locator(sel).count()); i++) await page.waitForTimeout(250); };
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    // 1.41: i campi facoltativi sono chiusi finché non servono
    const unfold = () => page.evaluate(() => document.querySelectorAll('.ed-fold').forEach((d) => { d.open = true; }));
    const SET = FILE + '#/impostazioni?tab=strategie&tipo=diretta', AV = FILE + '#/avvisi';
    const nowTxt = async () => (await page.locator('.card:has-text("Adesso in diretta")').innerText().catch(() => '')).replace(/\s+/g, ' ');
    await page.goto(AV); await page.waitForSelector('.card:has-text("Adesso in diretta")');
    // l'accesso è pronto quando compaiono gli avvisi già mandati (solo con l'accesso)
    await until('.card:has-text("Ultimi avvisi")');
    ok('ultimi avvisi', /Roma–Lecce 0-1/.test(await page.locator('.card:has-text("Ultimi avvisi")').innerText().catch(() => '')));
    ok('nessuna attiva', /Nessuna strategia attiva/.test(await nowTxt()));
    ok('avvisi senza modulo', await page.locator('.al-tpl-b, .al-form, .al-rules').count() === 0);
    ok('link alle impostazioni', await page.locator('.card:has-text("Adesso in diretta") a[href="#/impostazioni"]').count() >= 1);
    ok('larghezza avvisi vuota', await wide());
    await page.screenshot({ path: `e2e/shots/avvisi-${tag}-vuota.png`, fullPage: true });
    await page.goto(SET); await until('.al-tpl-b');
    ok('quattro modelli in impostazioni', await page.locator('#strategie-avvisi .al-tpl-b').count() === 4 && await page.locator('#prima-del-via').count() === 0);
    ok('larghezza impostazioni', await wide());
    // modello "0-0 con tanti tiri": 55'–70', 0-0, almeno 6 tiri in porta
    await page.locator('.al-tpl-b:has-text("0-0 con tanti tiri")').click();
    await page.waitForSelector('.al-form'); await unfold();
    ok('modulo compilato', (await page.locator('.al-form input.input').first().inputValue()) === '0-0 con tanti tiri' && (await page.locator('.al-form select').first().inputValue()) === 'nil');
    ok('larghezza modulo', await wide());
    await page.locator('.al-form').screenshot({ path: `e2e/shots/avvisi-${tag}-modulo.png` });
    await page.locator('.al-form button.primary').click();
    await page.waitForSelector('.al-rules li');
    for (let i = 0; i < 40 && !db.get('alert|rules'); i++) await page.waitForTimeout(250);
    const sum = await page.locator('.al-rules li').first().innerText(); o.riassunto = sum.replace(/\s+/g, ' ');
    ok('riassunto', /dal 55' al 70'/.test(sum) && /ancora 0-0/.test(sum) && /almeno 6 tiri in porta/.test(sum) && /tutti i campionati/.test(sum));
    const saved = db.get('alert|rules');
    ok('salvata sull\'account', !!saved && saved.value.rules.length === 1 && saved.value.rules[0].sotMin === 6);
    ok('salvata sul telefono', await page.evaluate(() => JSON.parse(localStorage.getItem('ta.alerts.rules') || '[]').length === 1));
    ok('nessun xg senza filtri', !db.get('alert|xg'));
    await page.goto(AV); await until('.al-hits li');
    const hit = (await page.locator('.card:has-text("Adesso in diretta") .al-hits').innerText().catch(() => '')).replace(/\s+/g, ' ');
    o.adesso = hit;
    ok('partita che la rispetta', /Napoli/.test(hit) && /0-0/.test(hit) && /62'/.test(hit) && /0-0 con tanti tiri/.test(hit));
    ok('link alla diretta', /tab=minuti/.test(await page.locator('.al-hits a').first().getAttribute('href')));
    ok('larghezza piena', await wide());
    await page.screenshot({ path: `e2e/shots/avvisi-${tag}.png`, fullPage: true });
    // filtro in percentuale: "Almeno un altro gol" almeno 1% → resta segnalata, con la percentuale
    await page.goto(SET); await until('.al-rules li');
    await page.locator('.al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector('.al-form'); await unfold();
    await page.locator('.al-form button:has-text("filtro in percentuale")').click();
    await page.locator('.al-prob select').selectOption('more');
    await page.locator('.al-prob label:has-text("almeno") input').fill('1'); await page.waitForTimeout(200);
    ok('larghezza filtro', await wide());
    await page.locator('.al-form').screenshot({ path: `e2e/shots/avvisi-${tag}-filtro.png` });
    await page.locator('.al-form button.primary').click();
    for (let i = 0; i < 40 && !db.get('alert|rules')?.value.rules[0].probs?.length; i++) await page.waitForTimeout(250);
    ok('filtro salvato', JSON.stringify(db.get('alert|rules').value.rules[0].probs) === JSON.stringify([{ k: 'more', min: 1, max: null }]));
    ok('filtro nel riassunto', /almeno un altro gol almeno 1%/i.test(await page.locator('.al-rules li').innerText()));
    for (let i = 0; i < 40 && !db.get('alert|xg'); i++) await page.waitForTimeout(250);
    const xg = db.get('alert|xg'); o.xg = xg ? Object.keys(xg.value.m).length : null;
    ok('gol attesi sull\'account', !!xg && typeof xg.value.m === 'object' && Object.values(xg.value.m).every((v) => v.length === 2 && v[0] > 0 && v[1] > 0));
    await page.goto(AV); await until('.al-hits li');
    const hit2 = (await nowTxt()); o.conFiltro = hit2;
    ok('segnalata con la percentuale', /Napoli/.test(hit2) && /Almeno un altro gol \d+%/.test(hit2));
    // filtro sul passato: Lay del pareggio in diretta, vincenti almeno 0% nelle partite simili → resta segnalata con i numeri
    const hist = async (win, remove) => {
      await page.goto(SET); await until('.al-rules li');
      await page.locator('.al-rules li button:has-text("Modifica")').click();
      await page.waitForSelector('.al-form'); await unfold();
      if (remove) await page.locator('.al-hist button:has-text("Togli")').click();
      else {
        if (!(await page.locator('.al-hist').count())) await page.locator('.al-form button:has-text("filtro sul passato")').click();
        await page.locator('.al-hist label:has-text("Strategia") select').selectOption('layDrawLive');
        await page.locator('.al-hist label:has-text("Partite, almeno") input').fill('1');
        await page.locator('.al-hist label:has-text("Vincenti") input').fill(String(win));
      }
      await page.waitForTimeout(200);
      if (win === 0) { ok('larghezza filtro passato', await wide()); await page.locator('.al-form').screenshot({ path: `e2e/shots/avvisi-${tag}-passato.png` }); }
      await page.locator('.al-form button.primary').click();
      for (let i = 0; i < 40 && JSON.stringify(db.get('alert|rules').value.rules[0].hist?.win ?? null) !== JSON.stringify(remove ? null : win); i++) await page.waitForTimeout(250);
      await page.goto(AV); await page.waitForSelector('.card:has-text("Adesso in diretta")'); await page.waitForTimeout(800);
      return nowTxt();
    };
    const h0 = await hist(0); o.passato = h0;
    ok('segnalata con il passato', /Napoli/.test(h0) && /Lay X con il punteggio in parità: \d+% vincenti su \d+ \(partite simili\)/.test(h0));
    for (let i = 0; i < 40 && !db.get('alert|xg')?.value.h; i++) await page.waitForTimeout(250);
    const hx = db.get('alert|xg').value.h, rid = db.get('alert|rules').value.rules[0].id;
    o.passatoServer = hx && hx[rid] ? hx[rid].length : null;
    ok('partite del passato sull\'account', !!hx && Array.isArray(hx[rid]));
    ok('riassunto passato', /«Lay del pareggio in diretta» nelle partite simili: almeno 0% vincenti, almeno 1 partite/.test(await (async () => { await page.goto(SET); await until('.al-rules li'); return page.locator('.al-rules li').innerText(); })()));
    ok('passato non rispettato', /Nessuna partita rispetta/.test(await hist(100)));
    ok('passato tolto', /Napoli/.test(await hist(null, true)) && db.get('alert|rules').value.rules[0].hist === null);
    // almeno 100%: il modello non ci arriva mai al 62'
    await page.goto(SET); await until('.al-rules li');
    await page.locator('.al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector('.al-prob'); await unfold();
    await page.locator('.al-prob label:has-text("almeno") input').fill('100'); await page.waitForTimeout(200);
    await page.locator('.al-form button.primary').click();
    for (let i = 0; i < 40 && db.get('alert|rules').value.rules[0].probs[0].min !== 100; i++) await page.waitForTimeout(250);
    await page.goto(AV); await page.waitForSelector('.card:has-text("Adesso in diretta")'); await page.waitForTimeout(500);
    ok('filtro non rispettato', /Nessuna partita rispetta/.test(await nowTxt()));
    // filtro senza numeri o con minimo sopra il massimo: non si salva
    await page.goto(SET); await until('.al-rules li');
    await page.locator('.al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector('.al-prob'); await unfold();
    await page.locator('.al-prob label:has-text("al massimo") input').fill('50'); await page.waitForTimeout(200);
    ok('controllo filtro', /il minimo è più alto del massimo/.test(await page.locator('.al-form').innerText()) && await page.locator('.al-form button.primary').isDisabled());
    await page.locator('.al-prob button:has-text("Togli")').click();
    await page.locator('.al-form label:has-text("Tiri in porta") input').fill('8');
    await page.waitForTimeout(300);
    await page.locator('.al-form button.primary').click();
    for (let i = 0; i < 40 && db.get('alert|rules')?.value.rules[0].sotMin !== 8; i++) await page.waitForTimeout(250);
    ok('modifica', db.get('alert|rules').value.rules[0].sotMin === 8 && db.get('alert|rules').value.rules[0].probs.length === 0 && /almeno 8 tiri in porta/.test(await page.locator('.al-rules li').innerText()));
    await page.goto(AV); await page.waitForSelector('.card:has-text("Adesso in diretta")'); await page.waitForTimeout(500);
    ok('non più rispettata', /Nessuna partita rispetta/.test(await nowTxt()));
    // minuto di inizio dopo quello di fine: non si salva
    await page.goto(SET); await until('.al-rules li');
    await page.locator('.al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector('.al-form'); await unfold();
    await page.locator('.al-form label:has-text("Dal minuto") input').fill('80'); await page.waitForTimeout(200);
    ok('controllo minuti', /dopo quello di fine/.test(await page.locator('.al-form').innerText()) && await page.locator('.al-form button.primary').isDisabled());
    await page.locator('.al-form button:has-text("Annulla")').click();
    // spenta
    await page.locator('.al-switch input').click();
    for (let i = 0; i < 40 && db.get('alert|rules').value.rules[0].on !== false; i++) await page.waitForTimeout(250);
    ok('spenta', db.get('alert|rules').value.rules[0].on === false && await page.locator('.al-rules li.off').count() === 1);
    // cambiata da un altro dispositivo: tornando nella pagina si vede quella dell'account
    const other = db.get('alert|rules'); other.value = { rules: [{ ...other.value.rules[0], name: 'Dal computer' }] };
    await page.goto(FILE + '#/'); await page.waitForSelector('a.mrow, .card'); await page.goto(SET);
    for (let i = 0; i < 40 && !/Dal computer/.test(await page.locator('.al-rules').innerText().catch(() => '')); i++) await page.waitForTimeout(250);
    ok('dall\'account', /Dal computer/.test(await page.locator('.al-rules').innerText()));
    // eliminata
    await page.locator('.al-rules li button:has-text("Elimina")').click();
    for (let i = 0; i < 40 && db.get('alert|rules').value.rules.length; i++) await page.waitForTimeout(250);
    ok('eliminata', db.get('alert|rules').value.rules.length === 0 && await page.locator('.al-rules li').count() === 0);
    // precompilata dall'indirizzo (pagina Strategie → Crea un avviso)
    await page.goto(FILE + '#/impostazioni?nuova=' + encodeURIComponent(JSON.stringify({ name: 'Da Strategie', from: 60, to: 75, score: 'favAhead', favMax: 1.7 })));
    await until('.al-form');
    ok('precompilata', (await page.locator('.al-form input.input').first().inputValue()) === 'Da Strategie' && (await page.locator('.al-form select').first().inputValue()) === 'favAhead'
      && (await page.locator('.al-form label:has-text("Dal minuto") input').inputValue()) === '60');
    ok('scorre al modulo', await page.evaluate(() => { const r = document.getElementById('strategie-avvisi').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
    await page.locator('.al-form button:has-text("Annulla")').click(); // le notifiche sono sotto l'elenco, non sotto il modulo
    o.notifiche = (await page.locator('.card:has-text("Notifiche su questo dispositivo")').innerText()).replace(/\s+/g, ' ').slice(0, 200);
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exitCode = 1;
})();
