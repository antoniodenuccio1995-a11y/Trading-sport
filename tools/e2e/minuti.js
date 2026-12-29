// 1.20 · Minuti dei gol e forma: casa/trasferta, tipo di competizione (campionato, coppa, Champions), controllo partita per partita.
// Uso (dalla cartella di lavoro): node e2e/minuti.js   → schermate in e2e/shots/minuti-*.png, stampa "fails" (deve essere vuoto)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const DATA = path.resolve('e2e/data'), FILE = 'file://' + path.resolve('e2e/TradingAnalytics.html');
const man = JSON.parse(fs.readFileSync(path.join(DATA, 'v1/manifest.json')));
const snap = JSON.parse(fs.readFileSync(path.join(DATA, man.seasons.find((s) => s.season === '2026/27').path)));
const ref = JSON.parse(fs.readFileSync(path.join(DATA, man.ref.path)));
const tid = (n) => ref.teams.find((t) => t[2] === n)[0];
const day = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);
let id;
for (let i = 0; i < snap.n; i++) if (snap.h[i] === tid('Napoli') && snap.a[i] === tid('Lazio') && snap.d[i] === day(2026, 11, 8)) id = snap.id[i];
(async () => {
  const b = await chromium.launch();
  const out = { id }, errors = [], fails = [];
  for (const [theme, w, tag] of [['telecronaca', 1360, 'pc'], ['telecronaca', 390, 'tel'], ['diurna', 390, 'tel-chiaro']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { if (!localStorage.getItem('ta.layout')) localStorage.setItem('ta.layout', '{"hidden":[],"full":true,"t":1}'); }); // tutti i numeri (la vista semplice si prova in semplice.js)
    await ctx.addInitScript((t) => { localStorage.setItem('ta.theme', JSON.stringify(t)); localStorage.setItem('ta.fulvio.quiet', 'true'); }, theme);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
    });
    // Forma: ultime 10 con etichette
    await page.goto(FILE + `#/partita/${id}?tab=forma`); await page.waitForSelector('.grid2'); await page.waitForTimeout(800);
    const last = page.locator('.grid2');
    out[`${tag}-comp`] = { europe: await last.locator('.comp.europe').count(), cup: await last.locator('.comp.cup').count(), league: await last.locator('.comp.league').count(), venue: await last.locator('.venue').count(), legend: await last.locator('.comp-legend').count() };
    if (!out[`${tag}-comp`].europe || !out[`${tag}-comp`].cup) fails.push(`${tag}: manca Champions o Coppa nelle ultime 10`);
    await last.screenshot({ path: `e2e/shots/minuti-forma-${tag}.png` });
    // Gol e tempi: minuti con filtro casa/trasferta e controllo
    await page.goto(FILE + `#/partita/${id}?tab=tempi`); await page.waitForSelector('[data-cid="partita.minuti"]'); await page.waitForTimeout(500);
    const card = page.locator('[data-cid="partita.minuti"]');
    const count = async () => (await card.locator('tr.ref td').allInnerTexts()).slice(1);
    out[`${tag}-tutte`] = await count();
    await card.locator('.seg button', { hasText: 'In casa' }).click(); await page.waitForTimeout(200);
    out[`${tag}-casa`] = await count();
    await card.locator('.seg button', { hasText: 'In trasferta' }).click(); await page.waitForTimeout(200);
    out[`${tag}-fuori`] = await count();
    const n = (s) => parseInt(s, 10);
    for (const k of [0, 1]) if (n(out[`${tag}-casa`][k]) + n(out[`${tag}-fuori`][k]) !== n(out[`${tag}-tutte`][k])) fails.push(`${tag}: casa + trasferta ≠ tutte (colonna ${k})`);
    if (out[`${tag}-casa`][2] !== out[`${tag}-tutte`][2]) fails.push(`${tag}: il filtro ha cambiato la colonna del campionato`);
    await card.locator('.seg button', { hasText: 'Tutte' }).click();
    // 1.36 · periodo e distribuzione dei gol
    const tot = async () => (await count()).map(n);
    const sSeason = await tot();
    await card.locator('.seg button', { hasText: 'Ultime 3' }).click(); await page.waitForTimeout(300);
    const s3 = await tot();
    await card.locator('.seg button', { hasText: /^Dal / }).click(); await page.waitForTimeout(300);
    const sAll = await tot();
    out[`${tag}-periodi`] = { stagione: sSeason, ultime3: s3, tutte: sAll, titolo: await card.locator('.card-t').first().innerText() };
    for (const k of [0, 1, 2]) if (!(sSeason[k] <= s3[k] && s3[k] <= sAll[k])) fails.push(`${tag}: periodi non crescenti (colonna ${k})`);
    if (!/dal 20\d\d\/\d\d/i.test(out[`${tag}-periodi`].titolo)) fails.push(`${tag}: titolo senza periodo`);
    const rows = card.locator('.gd-row');
    if ((await rows.count()) !== 3) fails.push(`${tag}: distribuzione, righe ${await rows.count()}`);
    // ricalcolo indipendente della riga del campionato (tutte le stagioni, partite prima di questa)
    const lgRow = (await rows.nth(2).locator('.gd-up span').allInnerTexts()).map((x) => parseInt(x, 10));
    const band = [0, 0, 0, 0, 0, 0];
    const target = { d: day(2026, 11, 8) };
    for (const sx of man.seasons) {
      const sn = JSON.parse(fs.readFileSync(path.join(DATA, sx.path)));
      for (let i = 0; i < sn.n; i++) {
        if (sn.lg[i] !== 'I1' || !(sn.d[i] < target.d) || sn.fh[i] === null || sn.gm[i] === null || sn.gm[i] === undefined) continue;
        const toks = sn.gm[i] === '' ? [] : sn.gm[i].split(',');
        if (toks.length !== sn.fh[i] + sn.fa[i]) continue;
        const ht = sn.hh[i] !== null && sn.ha[i] !== null ? sn.hh[i] + sn.ha[i] : null;
        toks.forEach((t, k) => {
          const mn = parseInt(t, 10), first = ht !== null ? k < ht : mn <= 45;
          band[first ? (mn <= 15 ? 0 : mn <= 30 ? 1 : 2) : (mn <= 60 ? 3 : mn <= 75 ? 4 : 5)]++;
        });
      }
    }
    const totG = band.reduce((a, b2) => a + b2, 0), want = band.map((x) => Math.round((100 * x) / totG));
    out[`${tag}-distribuzione`] = { app: lgRow, ricalcolo: want };
    if (lgRow.some((v, k) => Math.abs(v - want[k]) > 0)) fails.push(`${tag}: distribuzione del campionato diversa dal ricalcolo`);
    await card.locator('.gd').screenshot({ path: `e2e/shots/minuti-distribuzione-${tag}.png` });
    await card.locator('.seg button', { hasText: 'Stagione' }).click(); await page.waitForTimeout(200);
    await card.locator('.min-check summary').click(); await page.waitForTimeout(300);
    out[`${tag}-check`] = { summary: await card.locator('.min-check summary').innerText(), ok: await card.locator('.st.ok').count(), part: await card.locator('.st.part').count(), none: await card.locator('.st.none').count() };
    await card.screenshot({ path: `e2e/shots/minuti-tempi-${tag}.png` });
    out[`${tag}-overflow`] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (out[`${tag}-overflow`] > 0) fails.push(`${tag}: scorrimento orizzontale`);
    await ctx.close();
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  await b.close();
})();
