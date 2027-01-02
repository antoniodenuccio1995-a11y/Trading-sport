// Data vera dei dati (1.47): in alto si vede l'ora in cui hanno risposto le fonti, e chi è rimasto indietro.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data'), SHOTS = path.resolve('e2e/shots');
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(f)] ?? 'application/json';
  res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
}).listen(4176);
const late = (lg, src, at) => ({ lg, src, at });
// l'indice è sempre pubblicato alle 07:55 italiane del 28 novembre; cambia quello che dicono le fonti
const GEN = '2026-11-28T06:55:02Z', AT = '2026-11-28T06:30:07.1+00:00';
const CASES = {
  vecchio: undefined,                                             // manifest di prima della 1.47
  aposto: { at: AT, late: [] },
  una: { at: AT, late: [late('SP1', 'fd', '2026-11-28T00:36:02+00:00')] },
  tutte: { at: '2026-11-27T17:30:05+00:00', late: ['D1', 'E0', 'F1', 'I1', 'SP1'].flatMap((l) => [late(l, 'fd', '2026-11-27T17:36:00+00:00'), late(l, 'om', null)]) },
};
(async () => {
  const b = await chromium.launch(), out = {}, errors = [], fails = [];
  const check = (name, ok, got) => { if (!ok) fails.push(`${name}: ${JSON.stringify(got)}`); };
  for (const [dev, opt] of [['tel', { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } }], ['pc', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }]]) {
    for (const [name, data] of Object.entries(CASES)) {
      const ctx = await b.newContext({ ...opt, timezoneId: 'Europe/Rome', locale: 'it-IT' });
      const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(`${dev} ${name}: ${e.message}`));
      let refresh = false, hold = data;
      await page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
        const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body, headers: h });
        if (m && m[1] === 'v1/manifest.json') return json(JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(DATA, m[1]))), generatedAt: refresh ? '2026-11-28T09:00:00Z' : GEN, data: hold }));
        if (m && fs.existsSync(path.join(DATA, m[1]))) return json(fs.readFileSync(path.join(DATA, m[1])));
        if (u.pathname.endsWith('ta_request_refresh')) { refresh = true; return json('{"ok":true}'); }
        return json('[]');
      });
      await page.goto('http://localhost:4176/#/?d=2026-11-08'); await page.waitForSelector('.mrow:not(.mhead)');
      const pill = (await page.locator('.status-pill').innerText()).replace(/\s+/g, ' ').trim(); out[`${dev} ${name}`] = pill;
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const want = { vecchio: '28/11, 07:55', aposto: '28/11, 07:30', una: '28/11, 07:30', tutte: '27/11, 18:30' }[name];
      check(`${dev} ${name} data`, pill.includes(want), pill);
      const n = { una: dev === 'tel' ? '1 in ritardo' : '1 campionato in ritardo', tutte: dev === 'tel' ? '5 in ritardo' : '5 campionati in ritardo' }[name];
      check(`${dev} ${name} avviso`, n ? pill.endsWith(n) : !pill.includes('ritardo'), pill);
      check(`${dev} ${name} larghezza`, await wide() <= 0, await wide());
      // niente finisce sopra: la barra contiene tutta l'etichetta
      check(`${dev} ${name} barra`, await page.evaluate(() => { const t = document.querySelector('.top').getBoundingClientRect(), p = document.querySelector('.status-pill').getBoundingClientRect(); return p.right <= t.right && p.top >= t.top && p.bottom <= t.bottom; }), 'fuori dalla barra');
      await page.screenshot({ path: `${SHOTS}/eta-${dev}-${name}.png` });
      if (n) {
        await page.locator('.late-link').click(); await page.waitForSelector('.tile');
        const list = page.locator('.card', { hasText: 'in ritardo' }).locator('li');
        check(`${dev} ${name} elenco`, await list.count() === data.late.length, await list.count());
        const first = await list.first().innerText();
        check(`${dev} ${name} riga`, name === 'una' ? /football-data · ultima risposta 28\/11\/26, 01:36/.test(first) : /ultima risposta 27\/11\/26, 18:36/.test(first), first);
        check(`${dev} ${name} larghezza stato`, await wide() <= 0, await wide());
        await page.screenshot({ path: `${SHOTS}/eta-${dev}-${name}-stato.png` });
      } else {
        await page.goto('http://localhost:4176/#/dati'); await page.waitForSelector('.tile');
        check(`${dev} ${name} niente elenco`, await page.locator('.card', { hasText: 'in ritardo' }).count() === 0, 'c’è');
      }
      check(`${dev} ${name} riquadro`, (await page.locator('.tile', { hasText: 'risposta delle fonti' }).innerText()).includes(want.replace(/(\d+\/11), /, '$1/26, ')), want);
      // "Aggiorna" quando una fonte non risponde: il messaggio non dice che è tutto aggiornato
      if (name === 'una' && dev === 'pc') {
        await page.click('.btn.refresh'); await page.waitForFunction(() => /Aggiornat|Dati aggiornati/.test(document.querySelector('.refresh-msg')?.textContent ?? ''), null, { timeout: 20000 });
        const msg = await page.locator('.refresh-msg').innerText(); out.aggiorna = msg;
        check('messaggio di Aggiorna', msg === 'Aggiornato, ma 1 campionato in ritardo: la fonte non risponde.', msg);
      }
      await ctx.close();
    }
  }
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  await b.close(); srv.close(); process.exit(fails.length || errors.length ? 1 : 0);
})();
