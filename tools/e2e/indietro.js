// Tasto Indietro sul telefono: la lista si ritrova dove era, le schede non sono passi in più,
// menu e moduli si chiudono senza cambiare pagina, il trade che si stava scrivendo non si perde; Rigio segue la pagina.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'http://ta.test/TradingAnalytics.html', HTML = fs.readFileSync(path.resolve('e2e/TradingAnalytics.html'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email: 'test@example.com', role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.c2ln`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
(async () => {
  const out = {}, fails = [], errors = [], b = await chromium.launch({ args: ['--disable-3d-apis'] });
  const ok = (n, v) => { out[n] = !!v; if (!v) fails.push(n); };
  const open = async (rigio) => {
    const db = new Map(JSON.parse(fs.readFileSync('e2e/trades-big.json', 'utf8')).map((t) => [`trade|${t.id}`, { kind: 'trade', key: String(t.id), value: t }]));
    const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }), page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
    await ctx.addInitScript((r) => { if (!r) localStorage.setItem('ta.fulvio.on', 'false'); }, rigio);
    await ctx.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    await ctx.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const req = route.request(), u = new URL(req.url()), m = u.pathname.match(/ta-data\/(.*)$/), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const J = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x), headers });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers });
      if (u.pathname.startsWith('/auth/v1/token')) return J(session);
      if (u.pathname.startsWith('/auth/v1/')) return J(session.user);
      if (u.pathname === '/rest/v1/ta_user_data' && req.method() === 'POST') { for (const r of [].concat(JSON.parse(req.postData()))) db.set(`${r.kind}|${r.key}`, r); return J([], 201); }
      if (u.pathname === '/rest/v1/ta_user_data' && req.method() === 'GET') {
        const kinds = (u.searchParams.get('kind') || '').replace(/^in\.\(|\)$/g, '').replace(/^eq\./, '').split(',').filter(Boolean), key = (u.searchParams.get('key') || '').replace(/^eq\./, '');
        const rows = [...db.values()].filter((r) => (!kinds.length || kinds.includes(r.kind)) && (!key || r.key === key));
        return (req.headers().accept || '').includes('vnd.pgrst.object') ? J(rows[0] ?? { code: 'PGRST116', message: 'no rows' }, rows.length ? 200 : 406) : J(rows);
      }
      return J([]);
    });
    return page;
  };
  const indietro = async () => {
    const page = await open(false), Y = () => page.evaluate(() => Math.round(scrollY)), at = () => page.evaluate(() => location.hash), back = async () => { await page.goBack(); await page.waitForTimeout(350); };
    await page.goto(FILE + '#/?d=2026-11-14'); await page.waitForSelector('a.mrow'); await page.locator('.mg-all button').click();
    // lista → partita → due schede → Indietro una volta sola: la lista è dove era
    await page.evaluate(() => scrollTo(0, 1500)); await page.waitForTimeout(300);
    await page.evaluate(() => [...document.querySelectorAll('a.mrow')].find((x) => x.getBoundingClientRect().top > 200).click()); await page.waitForSelector('.tabs a');
    ok('la partita parte dall\'alto', (await Y()) === 0);
    await page.locator('.tabs a:has-text("Mercati")').click(); await page.waitForTimeout(150); await page.locator('.tabs a:has-text("Squadre")').click(); await page.waitForTimeout(150); await page.locator('.sub-tabs a').nth(1).click(); await page.waitForTimeout(150);
    ok('la scheda ha il suo indirizzo', /tab=/.test(await at()));
    await back(); ok('un solo Indietro dalle schede', /^#\/\?d=2026-11-14/.test(await at())); out.y = await Y(); ok('lista dove era', Math.abs(out.y - 1500) <= 2);
    await page.goForward(); await page.waitForTimeout(300); ok('Avanti torna alla partita', /partita/.test(await at())); await back();
    // menu
    await page.locator('.top-menu').click(); await page.waitForSelector('.side.open'); let h = await at(); await back();
    ok('Indietro chiude il menu', (await page.locator('.side.open').count()) === 0 && (await at()) === h);
    await page.locator('.top-menu').click(); await page.waitForSelector('.side.open'); await page.locator('.side .nav a:has-text("Schedina")').click(); await page.waitForTimeout(300);
    ok('dal menu alla pagina', (await at()) === '#/schedina' && (await page.locator('.side.open').count()) === 0);
    await back(); ok('dal menu: un solo Indietro', (await at()) === h); await page.waitForTimeout(200);
    // registro: modulo
    await page.locator('.bnav a:has-text("Trade")').click(); await page.fill('input[type=email]', 'test@example.com'); await page.fill('input[type=password]', 'segreta123'); await page.click('form button.primary'); await page.waitForSelector('.today-strip');
    const nuovo = page.locator('.reg-actions button:has-text("Nuovo trade")'), nome = page.locator('input[placeholder="Partita (testo libero)"]'), quota = page.locator('input[placeholder="es. 2,50"]');
    await nuovo.click(); await nome.fill('Prova – Bozza'); await quota.fill('2,35'); await back();
    ok('Indietro chiude il modulo', (await nome.count()) === 0 && (await at()) === '#/registro');
    await nuovo.click(); ok('quello scritto è rimasto', (await nome.inputValue()) === 'Prova – Bozza' && /2,35/.test(await quota.inputValue()) && (await page.locator('text=Riprendi da dove').count()) === 1);
    ok('resta un trade nuovo', (await page.locator('.form-anchor .card-h, .form-anchor h2, .form-anchor h3').first().innerText()).toLowerCase().includes('nuovo trade'));
    await page.reload(); await page.waitForSelector('.today-strip'); await nuovo.click(); ok('anche dopo una chiusura dell\'app', (await nome.inputValue()) === 'Prova – Bozza');
    await page.locator('.form-anchor button:has-text("Annulla")').click(); await page.waitForTimeout(300); ok('Annulla resta nella pagina', (await at()) === '#/registro');
    await nuovo.click(); ok('Annulla cancella la bozza', (await nome.inputValue()) === ''); await nome.fill('Prova – Salva'); await quota.fill('2,10');
    await page.locator('.form-anchor button:has-text("Salva")').click(); await page.waitForTimeout(500); ok('salvato', (await page.locator('.form-anchor').count()) === 0 && (await page.locator('text=Prova – Salva').count()) > 0 && (await at()) === '#/registro');
    // dal modulo di un trade a quello di un altro: un solo passo
    const mod = page.locator('button[aria-label^="Modifica"], button[title^="Modifica"]'); out.matite = await mod.count();
    if (out.matite > 1) { await mod.nth(0).click(); await page.waitForTimeout(200); await mod.nth(1).click(); await page.waitForTimeout(300); ok('secondo modulo aperto', (await page.locator('.form-anchor').count()) === 1); await back(); ok('chiuso con un Indietro', (await page.locator('.form-anchor').count()) === 0 && (await at()) === '#/registro'); }
    await back(); ok('poi Indietro cambia pagina', (await at()) === h);
    // gli altri moduli: Indietro li chiude e lascia la pagina dov'è
    const modulo = async (nome, hash, apri, dentro) => {
      await page.evaluate((x) => { location.hash = x; }, hash); await page.locator(apri).first().click(); await page.waitForSelector(dentro); await page.waitForTimeout(150);
      const qui = await at(); await back(); ok(`Indietro chiude: ${nome}`, (await page.locator(dentro).count()) === 0 && (await at()) === qui && (await page.locator(apri).count()) > 0);
    };
    await modulo('saldo e limiti', '#/registro', '.reg-actions button:has-text("Saldo e limiti")', '.card:has-text("Saldo di partenza (€)")');
    await modulo('obiettivi', '#/registro?tab=andamento', '#cr-goals button:has-text("Parti da una proposta")', '#cr-goals button:has-text("Salva obiettivi")');
    await modulo('prova', '#/registro?tab=prova', 'button:has-text("Prepara la prova")', '.tr-form');
    await modulo('strategia sul passato', '#/impostazioni?tab=strategie&tipo=passato', 'button:has-text("Nuova strategia")', '.strat-form');
    await modulo('prima del via', '#/impostazioni?tab=strategie&tipo=prima', 'button:has-text("Parti da zero")', '#prima-del-via button:has-text("Salva")');
    await modulo('avviso in diretta', '#/impostazioni?tab=strategie&tipo=diretta', 'button:has-text("Parti da zero")', '#strategie-avvisi button:has-text("Salva")');
    // modulo aperto da un'altra pagina: Indietro riporta lì
    await page.evaluate(() => { location.hash = '#/strategie'; }); await page.locator('button:has-text("Copia e modifica")').first().click(); await page.waitForSelector('.strat-form'); await back();
    ok('da «Copia e modifica» si torna a Strategie', (await at()) === '#/strategie');
    await page.close();
  };
  const rigio = async () => {
    const page = await open(true); await page.addInitScript(() => { localStorage.setItem('ta.fulvio.offered', '["welcome"]'); });
    await page.goto(FILE + '#/schedina'); const strip = page.locator('.fstrip');
    await strip.waitFor({ timeout: 15000 }); const primo = await strip.innerText(); await page.screenshot({ path: 'e2e/shots/indietro-rigio.png' });
    await page.evaluate(() => { location.hash = '#/impostazioni'; }); await page.waitForTimeout(400);
    ok('Rigio non propone il giro di un\'altra pagina', /Schedina/.test(primo) && ((await strip.count()) === 0 || !/Schedina/.test(await strip.innerText())));
    await page.close();
  };
  await Promise.all([indietro(), rigio()].map((p) => p.catch((e) => errors.push(e.message.slice(0, 300)))));
  console.log(JSON.stringify({ ...out, fails, errors }, null, 1));
  await b.close(); if (fails.length || errors.length) process.exitCode = 1;
})();
