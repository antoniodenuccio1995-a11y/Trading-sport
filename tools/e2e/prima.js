// 1.37 · Prima del via: regola da un modello, controllo sul passato, lista di oggi e domani con il massimo al giorno,
// strategia in diretta collegata alla lista, salvataggio sull'account (regole e partite per il server), eliminazione.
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
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: H });
    });
    // l'orologio è fermo all'8 novembre (giorno con partite nei dati di prova), anche per l'accesso
    const open = async (url) => {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
      p.on('dialog', (d) => d.accept());
      await p.clock.setFixedTime(new Date('2026-11-08T15:12:00Z'));
      await p.goto(FILE + url);
      return p;
    };
    let page = await open('#/?d=2026-11-08'); await page.waitForSelector('a.mrow');
    const dayCount = (await page.locator('.mg-n').allInnerTexts()).reduce((a, x) => a + parseInt(x), 0);
    const id = Number((await page.$eval('a.mrow:has-text("Napoli")', (a) => a.getAttribute('href'))).match(/partita\/(\d+)/)[1]);
    o.partiteDelGiorno = dayCount;
    await page.close();
    // Napoli–Lazio in diretta: 62', 0-0, 7 tiri in porta in tutto
    live = { v: 1, at: '2026-11-08T15:11:30Z', m: { [id]: {
      eid: '1', ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'STATUS_SECOND_HALF', period: 2, clock: "62'", h: 0, a: 0, rh: 0, ra: 0,
      sh: { sh: 12, sot: 4, co: 5, poss: 58, fo: 9 }, sa: { sh: 7, sot: 3, co: 2, poss: 42, fo: 13 }, ev: [],
    } } };
    page = await open('#/personale'); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary');
    for (let i = 0; i < 80 && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith('-auth-token')))); i++) await page.waitForTimeout(250);
    const until = async (sel, test) => { for (let i = 0; i < 120; i++) { const n = await page.locator(sel).count(); if (n && (!test || test(await page.locator(sel).first().innerText().catch(() => '')))) return; await page.waitForTimeout(250); } };
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const txt = async (sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    const SET = FILE + '#/impostazioni?tab=strategie&tipo=prima', SETL = FILE + '#/impostazioni?tab=strategie&tipo=diretta', AV = FILE + '#/avvisi';
    const unfold = () => page.evaluate(() => document.querySelectorAll('.ed-fold').forEach((d) => { d.open = true; }));
    const PF = '#prima-del-via .al-form', LF = '#strategie-avvisi .al-form';

    // Avvisi senza regole: invito alle Impostazioni
    await page.goto(AV); await until('.card:has-text("Prima del via")');
    ok('invito a creare', /Nessuna regola ancora/.test(await txt('.card:has-text("Prima del via")')));
    ok('larghezza avvisi vuota', await wide());

    // modello "Gol nel 1° tempo", soglia abbassata all'1% perché entrino le partite di prova
    await page.goto(SET); await until('#prima-del-via .al-tpl-b');
    ok('quattro modelli prima del via', await page.locator('#prima-del-via .al-tpl-b').count() === 4);
    await page.locator('#prima-del-via .al-tpl-b:has-text("Gol nel 1° tempo")').click();
    await page.waitForSelector(PF); await unfold();
    ok('modulo compilato', (await page.locator(`${PF} input.input`).first().inputValue()) === 'Gol nel 1° tempo'
      && (await page.locator(`${PF} .al-prob select`).first().inputValue()) === 'ht05'
      && (await page.locator(`${PF} .al-prob label:has-text("almeno") input`).first().inputValue()) === '75'
      && (await page.locator(`${PF} label:has-text("vuoto = tutte") input`).inputValue()) === '5');
    await page.locator(`${PF} .al-prob label:has-text("almeno") input`).first().fill('1'); await page.waitForTimeout(200);
    await page.locator(`${PF} button:has-text("Controlla sul passato")`).click();
    await until(`${PF} .pre-check`);
    const chk = await txt(`${PF} .pre-check`); o.controllo = chk;
    const nChk = Number(((chk.match(/in lista ([\d.]+) partite/) || [])[1] || '0').replace(/\./g, ''));
    ok('controllo sul passato', nChk > 0 && /Gol nel 1° tempo: è uscito \d+,\d% · il modello diceva \d+,\d%/.test(chk) && /\(±\d+ punti, [\d.]+ partite\)/.test(chk));
    ok('larghezza modulo', await wide());
    await page.locator(PF).screenshot({ path: `e2e/shots/prima-${tag}-modulo.png` });
    // senza filtri non si salva
    await page.locator(`${PF} .al-prob button:has-text("Togli")`).click(); await page.waitForTimeout(200);
    ok('almeno un filtro', /Scegli almeno un filtro/.test(await txt(PF)) && await page.locator(`${PF} button.primary`).isDisabled());
    await page.locator(`${PF} button:has-text("Aggiungi una probabilità")`).click();
    await page.locator(`${PF} .al-prob select`).first().selectOption('ht05');
    await page.locator(`${PF} .al-prob label:has-text("almeno") input`).first().fill('1'); await page.waitForTimeout(200);
    await page.locator(`${PF} button.primary`).click();
    for (let i = 0; i < 80 && !db.get('alert|rules')?.value.pre?.length; i++) await page.waitForTimeout(250);
    const saved = db.get('alert|rules')?.value.pre?.[0];
    ok('salvata sull\'account con il controllo', !!saved && saved.probs[0].k === 'ht05' && saved.probs[0].min === 1 && saved.cap === 5 && saved.check?.n > 0 && saved.check.ev[0].k === 'ht05');
    ok('salvata sul telefono', await page.evaluate(() => JSON.parse(localStorage.getItem('ta.alerts.pre') || '[]').length === 1));
    await until('#prima-del-via .al-rules li');
    const sum = await txt('#prima-del-via .al-rules li'); o.riassunto = sum;
    ok('riassunto', /gol nel 1° tempo almeno 1%/.test(sum) && /al massimo 5 al giorno/.test(sum) && /tutti i campionati/.test(sum));

    // lista di oggi: al massimo 5, le altre contate a parte
    await page.goto(AV); await until('.pre-rule');
    const card = '.card:has-text("Prima del via")';
    const shown = await page.locator(`${card} .al-hits li`).count();
    const cutTxt = await txt(`${card} .pre-rule .note`);
    const cut = /Un'altra partita/.test(cutTxt) ? 1 : Number((cutTxt.match(/Altre (\d+) partite/) || [])[1] || 0);
    o.oggi = { shown, cut };
    ok('massimo 5 al giorno', shown === Math.min(5, shown + cut) && shown + cut <= dayCount && shown > 0);
    ok('numeri della partita', /Gol nel 1° tempo \d+%/.test(await txt(`${card} .al-hits li`)));
    ok('controllo in breve', /Ultimi 12 mesi: [\d.]+ partite/.test(await txt(`${card} .pre-check`)));
    ok('giorno', /Oggi · domenica 8 novembre 2026/.test(await txt(`${card} .pre-day`)));
    ok('larghezza avvisi', await wide());
    await page.screenshot({ path: `e2e/shots/prima-${tag}-oggi.png`, fullPage: true });
    await page.locator(`${card} .seg button:has-text("Domani")`).click(); await page.waitForTimeout(300);
    ok('domani', /Domani · lunedì 9 novembre 2026/.test(await txt(`${card} .pre-day`)));

    // senza massimo: entrano tutte quelle contate prima
    await page.goto(SET); await until('#prima-del-via .al-rules li');
    await page.locator('#prima-del-via .al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector(PF); await unfold();
    await page.locator(`${PF} label:has-text("vuoto = tutte") input`).fill(''); await page.waitForTimeout(200);
    await page.locator(`${PF} button.primary`).click();
    for (let i = 0; i < 80 && db.get('alert|rules').value.pre[0].cap !== null; i++) await page.waitForTimeout(250);
    ok('controllo rifatto', db.get('alert|rules').value.pre[0].check.n >= saved.check.n);
    await page.goto(AV); await until('.pre-rule');
    ok('tutte senza massimo', await page.locator(`${card} .al-hits li`).count() === shown + cut);

    // strategia in diretta collegata alla lista
    await page.goto(SETL); await until('#strategie-avvisi .al-tpl-b');
    await page.locator('#strategie-avvisi .al-tpl-b:has-text("0-0 con tanti tiri")').click();
    await page.waitForSelector(LF); await unfold();
    await page.locator(`${LF} label:has-text("Quali partite") select`).selectOption({ label: 'Solo le partite di «Gol nel 1° tempo» (Prima del via)' });
    await page.locator(`${LF} button.primary`).click();
    for (let i = 0; i < 40 && !db.get('alert|rules')?.value.rules?.length; i++) await page.waitForTimeout(250);
    const preId = db.get('alert|rules').value.pre[0].id;
    ok('collegata', db.get('alert|rules').value.rules[0].pre === preId);
    await until('#strategie-avvisi .al-rules li');
    ok('riassunto collegato', /solo le partite di «Gol nel 1° tempo»/.test(await txt('#strategie-avvisi .al-rules li')));
    await page.goto(SET); await until('#prima-del-via .al-rules li');
    ok('collegamento nella regola', /In diretta: «0-0 con tanti tiri»/.test(await txt('#prima-del-via .al-rules li')));
    for (let i = 0; i < 60 && !db.get('alert|xg')?.value.p?.[preId]; i++) await page.waitForTimeout(250);
    const px = db.get('alert|xg')?.value.p?.[preId]; o.partiteServer = px ? px.length : null;
    ok('partite della lista sull\'account', Array.isArray(px) && px.includes(id));
    await page.goto(AV); await until('.card:has-text("Adesso in diretta") .al-hits li');
    ok('segnalata in diretta', /Napoli/.test(await txt('.card:has-text("Adesso in diretta") .al-hits')));
    ok('nota collegamento', /In diretta ti avviso solo su queste partite con «0-0 con tanti tiri»/.test(await txt(card)));

    // soglia impossibile: lista vuota e quindi nessun avviso in diretta
    await page.goto(SET); await until('#prima-del-via .al-rules li');
    await page.locator('#prima-del-via .al-rules li button:has-text("Modifica")').click();
    await page.waitForSelector(PF); await unfold();
    await page.locator(`${PF} .al-prob label:has-text("almeno") input`).first().fill('100'); await page.waitForTimeout(200);
    await page.locator(`${PF} button.primary`).click();
    for (let i = 0; i < 80 && db.get('alert|rules').value.pre[0].probs[0].min !== 100; i++) await page.waitForTimeout(250);
    await page.goto(AV); await until('.pre-rule'); await page.waitForTimeout(500);
    ok('lista vuota', /Nessuna partita oggi rispetta questa regola/.test(await txt(card)));
    ok('niente avviso fuori lista', /Nessuna partita rispetta/.test(await txt('.card:has-text("Adesso in diretta")')));
    await page.screenshot({ path: `e2e/shots/prima-${tag}-vuota.png`, fullPage: true });

    // eliminata: la strategia in diretta torna a guardare tutte le partite
    await page.goto(SET); await until('#prima-del-via .al-rules li');
    await page.locator('#prima-del-via .al-rules li button:has-text("Elimina")').click();
    for (let i = 0; i < 40 && db.get('alert|rules').value.pre.length; i++) await page.waitForTimeout(250);
    ok('eliminata e scollegata', db.get('alert|rules').value.pre.length === 0 && db.get('alert|rules').value.rules[0].pre === null);
    await page.goto(SETL); await until('#strategie-avvisi .al-rules li');
    ok('riassunto senza lista', !/solo le partite di/.test(await txt('#strategie-avvisi .al-rules li')));
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  if (fails.length || errors.length) process.exitCode = 1;
})();
