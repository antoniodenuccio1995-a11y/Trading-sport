// 1.49 · Il risultato visto in diretta resta anche dopo 4 ore dal via, finché non arriva quello ufficiale:
// lista di oggi, giorno dopo, pagina partita, campionato con tutte le partite in corso; poi vince il risultato ufficiale. Le partite senza risultato restano "vs".
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const ICON = fs.readFileSync(path.join(process.env.REPO || '/home/user/Trading-sport', 'app/public/icon.svg'));
(async () => {
  const b = await chromium.launch({ args: ['--disable-3d-apis'] }), errors = [], fails = [], out = {}, DAY = Date.UTC(2026, 10, 8) / 864e5;
  for (const [tag, opts] of [['mob', { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } }], ['desk', { viewport: { width: 1360, height: 900 } }]]) {
    const ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    let live = { v: 1, at: '2026-11-08T16:30:00Z', m: {} }, lives = 0, official = null;
    const ok = (k, v) => { o[k] = v; if (!v) fails.push(`${tag}: ${k}`); };
    await ctx.addInitScript(() => { try { localStorage.setItem('ta.fulvio.on', 'false'); } catch { /* pagina vuota tra una prova e l'altra */ } });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebGL/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: ICON }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body, headers: H });
      const m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && m[1] === 'v1/live.json') { lives++; return json(JSON.stringify(live)); }
      if (m && fs.existsSync(path.join(DATA, m[1]))) {
        const txt = fs.readFileSync(path.join(DATA, m[1]), 'utf8');
        if (!official || !/\/m-/.test(m[1])) return json(txt);
        const doc = JSON.parse(txt), i = doc.id.indexOf(official[0]);
        if (i >= 0) { doc.fh[i] = official[1]; doc.fa[i] = official[2]; }
        return json(JSON.stringify(doc));
      }
      return json('[]');
    });
    const open = async (at, url) => { await page.clock.setFixedTime(new Date(at)); await page.goto('about:blank'); await page.goto(FILE + url); await page.waitForSelector('a.mrow, .vs .big'); await page.waitForTimeout(400); };
    const row = page.locator('a.mrow:has-text("Napoli")'), text = async () => (await row.innerText()).replace(/\s+/g, ' ');
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await open('2026-11-08T10:00:00Z', '#/?d=2026-11-08');
    const id = Number((await row.getAttribute('href')).match(/partita\/(\d+)/)[1]);
    ok('prima del via: nessun risultato', /vs/i.test(await text()) && !/Fine/.test(await text()));
    ok('prima del via: il file della diretta non si scarica', lives === 0);

    // tutte le partite di un campionato in corso: stanno in cima, ma il campionato resta nella lista con tutte le sue partite
    const serieA = page.locator('.mg-h[data-lg=I1]'), quante = await serieA.locator('.mg-n').innerText();
    const ids = await page.locator('section.mgroup:has(.mg-h[data-lg=I1]) a.mrow').evaluateAll((l) => l.map((a) => a.getAttribute('href').match(/partita\/(\d+)/)[1]));
    await page.locator('.mg-h[data-lg=D2]').click();
    const altri = await page.locator('section.mgroup:has(.mg-h[data-lg=D2]) a.mrow').evaluateAll((l) => l.map((a) => a.getAttribute('href').match(/partita\/(\d+)/)[1]));
    live = { ...live, at: '2026-11-08T14:30:00Z', m: Object.fromEntries([...ids, ...altri].map((x) => [x, { eid: x, ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'X', period: 1, clock: "30'", h: 1, a: 0, rh: 0, ra: 0, sh: {}, sa: {}, ev: [] }])) };
    await open('2026-11-08T14:30:00Z', '#/?d=2026-11-08');
    await page.waitForSelector('.lv-group', { timeout: 5000 }).catch(() => {});
    ok('in corso: in cima', ids.length > 1 && (await page.locator('.lv-group a.mrow').count()) === ids.length + altri.length);
    const lghi = await page.locator('.lv-group .lv-lg').allInnerTexts(); o.campionati = lghi;
    ok('in corso: si legge di che campionato sono', lghi.length === 2 && /Serie A/i.test(lghi[0]) && /2\. Bundesliga/i.test(lghi[1]) && (await page.locator('.lv-group .lv-lg .flag, .lv-group .lv-lg svg, .lv-group .lv-lg img').count()) >= 2);
    ok('in corso: larghezza', await wide());
    if (process.env.FOTO) await page.locator('.lv-group').screenshot({ path: `e2e/shots/in-diretta-${tag}.png` });
    ok('in corso: il campionato resta nella lista', (await serieA.count()) === 1 && (await serieA.locator('.mg-n').innerText()) === quante);
    live = { ...live, m: {} }; lives = 0;

    // cinque ore e mezza dopo il via: la partita non è più in diretta, il server ne tiene solo il risultato
    live = { ...live, f: { [id]: [5, 2] } };
    await open('2026-11-08T20:30:00Z', '#/?d=2026-11-08');
    ok('stessa sera: il risultato resta', /Fine/.test(await text()) && /5–2/.test(await text()) && !/vs/i.test(await text()));
    ok('le altre restano senza risultato', (await page.locator('a.mrow .vs-chip').count()) > 0);
    ok('una sola lettura del file per tutta la lista', lives === 1);
    ok('non compare tra le partite in corso', (await page.locator('.lv-group').count()) === 0);
    ok('lista: larghezza', await wide());
    if (process.env.FOTO) { await row.scrollIntoViewIfNeeded(); await page.screenshot({ path: `e2e/shots/risultati-${tag}.png` }); }
    await open('2026-11-09T07:00:00Z', '#/?d=2026-11-08');
    ok('la mattina dopo: il risultato c’è ancora', /5–2/.test(await text()));

    await open('2026-11-08T20:30:00Z', `#/partita/${id}`);
    const big = (await page.locator('.vs .big').innerText()).replace(/\s+/g, ' ');
    ok('pagina partita: risultato e "Finita"', /5 – 2/.test(big) && /finita/i.test(big));
    ok('pagina partita: larghezza', await wide());
    if (process.env.FOTO) await page.screenshot({ path: `e2e/shots/risultati-partita-${tag}.png` });
    await open('2026-11-08T20:30:00Z', `#/partita/${id}?tab=minuti`);
    const note = await page.locator('.lv-soon').innerText();
    ok('minuti: dice che è finita, non che inizierà', /Finita 5–2/.test(note) && !/fischio d'inizio/.test(note));

    // una riga rimasta "in corso" in un file vecchio non si mostra come diretta
    live = { ...live, f: {}, m: { [id]: { eid: '1', ko: '2026-11-08T14:00Z', st: 'in', ht: false, status: 'X', period: 2, clock: "88'", h: 1, a: 1, rh: 0, ra: 0, sh: {}, sa: {}, ev: [] } } };
    await open('2026-11-08T20:30:00Z', '#/?d=2026-11-08');
    ok('diretta ferma da ore: non è in corso', /vs/i.test(await text()) && (await page.locator('.lv-group').count()) === 0);

    // arriva il risultato ufficiale: vale quello
    official = [id, 4, 2]; live = { ...live, m: {}, f: { [id]: [5, 2] } };
    await ctx.clearCookies(); await page.evaluate(() => indexedDB.databases?.().then((l) => l.forEach((d) => indexedDB.deleteDatabase(d.name))));
    await open('2026-11-09T07:00:00Z', '#/?d=2026-11-08');
    o.ufficiale = await text();
    ok('risultato ufficiale: vale quello', /4–2/.test(o.ufficiale) && !/5–2/.test(o.ufficiale));
    await ctx.close();
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  await b.close();
  process.exit(fails.length || errors.length ? 1 : 0);
})();
