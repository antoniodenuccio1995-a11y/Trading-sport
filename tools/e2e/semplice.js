// 1.40 · Vista semplice di partenza: poche schede, tre numeri con la quota in pari, il resto a un tocco (telefono e computer).
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
// servita come un sito: su file:// il browser ridotto delle prove a volte rilegge una memoria vecchia dopo un ricarico (7 volte su 233; Chrome completo e http mai)
const FILE = 'http://ta.test/TradingAnalytics.html', DATA = path.resolve('e2e/data');
(async () => {
  const out = {}, fails = [], errors = [];
  await Promise.all([['mob', { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }], ['desk', { viewport: { width: 1360, height: 900 } }]].map(async ([tag, opts]) => {
    const b = await chromium.launch(), mob = tag === 'mob', ctx = await b.newContext(opts), page = await ctx.newPage(), o = out[tag] = {};
    const ok = (n, v) => { o[n] = !!v; if (!v) fails.push(`${tag}: ${n}`); };
    page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    await ctx.addInitScript(() => localStorage.setItem('ta.fulvio.on', 'false'));
    await ctx.route('http://ta.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync('e2e/TradingAnalytics.html') }));
    await ctx.route('https://r2.thesportsdb.com/**', (r) => r.fulfill({ status: 404 }));
    await ctx.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
      const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/), headers = { 'access-control-allow-origin': '*' };
      if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers });
    });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const inView = (sel) => page.evaluate((x) => [...document.querySelectorAll(x)].every((a) => { const r = a.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 40; }), sel);
    const go = async (h, sel) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForSelector(sel); await page.waitForTimeout(250); };

    // Partite: un campionato aperto, gli altri a un tocco, scelta ricordata
    await page.goto(FILE + '#/?d=2026-11-08'); await page.waitForSelector('a.mrow'); await page.waitForTimeout(300);
    ok('menu: cinque voci', (await page.locator('aside.side .nav > a:not(.lg)').count()) === 5);
    if (mob) ok('barra: quattro voci', (await page.locator('.bnav > *').count()) === 4);
    const groups = page.locator('.mgroup'), n = await groups.count();
    ok('un campionato aperto', n > 2 && (await page.locator('.mgroup:not(.shut)').count()) === 1 && (await page.locator('.mg-h[aria-expanded=false]').count()) === n - 1);
    ok('conto delle partite', await page.evaluate(() => { const g = document.querySelector('.mgroup:not(.shut)'); return parseInt(g.querySelector('.mg-n').textContent) === g.querySelectorAll('a.mrow').length; }));
    await groups.nth(1).locator('.mg-h').click();
    ok('si apre con un tocco', (await groups.nth(1).locator('a.mrow').count()) > 0);
    await page.reload(); await page.waitForSelector('a.mrow');
    ok('resta aperto', (await page.locator('.mgroup:not(.shut)').count()) === 2);
    await page.locator('.mg-all button').click(); ok('apri tutti', (await page.locator('.mgroup.shut').count()) === 0);
    ok('giorni vuoti nascosti', await page.evaluate(() => [...document.querySelectorAll('.days a')].every((a) => a.classList.contains('on') || /oggi/i.test(a.textContent) || !/ 0$/.test(a.textContent.trim()))));
    ok('globo in una riga', (await page.locator('.globe-row').count()) === 1 && (await page.locator('canvas.globe').count()) === 0);
    ok('partite: larghezza', await wide());
    const link = await page.evaluate(() => [...document.querySelectorAll('a.mrow')].find((a) => a.textContent.includes('Napoli')).getAttribute('href').replace(/\?.*$/, ''));

    // Partita: cinque schede tutte visibili, Sintesi corta
    await go(link, '.sy-k3');
    ok('cinque schede', (await page.locator('.tabs a').count()) === 5);
    if (mob) for (const w of [360, 390, 412]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(150); ok(`schede in vista a ${w}`, await inView('.tabs a') && await wide()); }
    if (mob) await page.setViewportSize({ width: 390, height: 844 });
    o.schermi = await page.evaluate(() => { const c = document.querySelector('.content'); return +((c.getBoundingClientRect().height - parseFloat(getComputedStyle(c).paddingBottom)) / innerHeight).toFixed(2); });
    ok('Sintesi corta', o.schermi <= 1.4);
    ok('niente riquadri secondari', (await page.locator('[data-cid="partita.punti"]').count()) === 0);
    // tre numeri: la quota in pari è ricalcolata a parte dalla percentuale mostrata (arrotondata), commissione 5%
    const tiles = page.locator('.kpi-btn'), be = async () => parseFloat((await page.locator('.pq-be b').innerText()).replace(',', '.'));
    ok('tre numeri', (await tiles.count()) === 3 && (await tiles.nth(1).getAttribute('aria-pressed')) === 'true');
    const say = page.locator('.pq-say'), see = page.locator('.pq-see input'), colour = () => say.evaluate((e) => getComputedStyle(e).color);
    const css = (v) => page.evaluate((x) => { const e = document.createElement('i'); e.style.color = `var(${x})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }, v);
    const pos = await css('--pos'), neg = await css('--neg');
    for (const i of [0, 1, 2]) {
      await tiles.nth(i).click();
      const p = parseInt(await tiles.nth(i).locator('b').innerText()) / 100, x = await be();
      const f = (q) => 1 + (1 - q) / (q * 0.95);
      ok(`quota in pari ${i}`, x >= f(p + 0.0051) - 0.006 && x <= f(p - 0.0051) + 0.006);
      await see.fill((x - 0.1).toFixed(2).replace('.', ',')); await page.waitForTimeout(80);
      ok(`bassa ${i}: rosso e quota minima`, (await say.innerText()).includes(x.toFixed(2).replace('.', ',')) && (await colour()) === neg);
      await see.fill((x + 0.15).toFixed(2).replace('.', ',')); await page.waitForTimeout(80);
      ok(`alta ${i}: mai verde`, /sopra la stima/i.test(await say.innerText()) && (await colour()) !== pos && (await colour()) !== neg);
      ok(`la stima non si sposta ${i}`, parseInt(await tiles.nth(i).locator('b').innerText()) / 100 === p);
    }
    await page.screenshot({ path: `e2e/shots/semplice-${tag}-sintesi.png` });
    const wrote = await see.inputValue();
    await page.reload(); await page.waitForSelector('.kpi-btn');
    ok('scelta e quota ricordate', (await tiles.nth(2).getAttribute('aria-pressed')) === 'true' && (await see.inputValue()) === wrote);

    // Mercati: la stessa quota, righe chiuse sul telefono
    await go(link + '?tab=mercati', '.mkt');
    ok('quota ritrovata in Mercati', (await page.locator('input[aria-label="Quota back Goal (GG)"]').inputValue()) === wrote);
    if (mob) {
      const first = page.locator('.mkt tr.shut').first(), inp = first.locator('input').first();
      ok('mercato chiuso', !(await inp.isVisible()));
      const name = await first.locator('.m-open').innerText(); await first.locator('.m-open').click();
      ok('mercato aperto', await page.locator(`.mkt tr:has(.m-open:text-is("${name}")) input`).first().isVisible());
    } else ok('campi subito in vista', await page.locator('.mkt input').first().isVisible());
    ok('mercati: larghezza', await wide());

    // Altri numeri: uno alla volta, tutti, e ritorno
    await page.locator('[data-open="partita.poisson"]').click(); await page.waitForSelector('[data-tour=poisson]');
    ok('un riquadro aperto', (await page.locator('[data-open="partita.poisson"]').count()) === 0 && (await page.locator('.more-nums').count()) === 1);
    await page.reload(); await page.waitForSelector('.mkt'); ok('resta aperto dopo il ricarico', (await page.locator('[data-tour=poisson]').count()) === 1);
    await page.locator('.mn-all').click(); await page.waitForSelector('[data-tour=allmarkets]');
    await page.waitForFunction(() => document.querySelectorAll('.jump button').length >= 5, null, { timeout: 3000 }).catch(() => {}); // la barra "Vai a" conta i riquadri un attimo dopo che sono comparsi
    ok('tutti i numeri', (await page.locator('.more-nums').count()) === 0 && (await page.locator('.jump button').count()) >= 5);
    await page.locator('.more-back button').click(); ok('torna semplice', (await page.locator('[data-tour=allmarkets]').count()) === 0 && (await page.locator('[data-tour=poisson]').count()) === 1);
    // ogni tasto di "Altri numeri" porta a un riquadro vero, anche quelli che stanno solo in tabella
    for (const t of ['statistiche', 'tempi', 'forma', 'simili', 'minuti']) {
      await go(`${link}?tab=${t}`, '.more-nums');
      for (const c of await page.locator('[data-open]').evaluateAll((l) => l.map((e) => e.dataset.open))) {
        await page.locator(`[data-open="${c}"]`).click();
        ok(`apre ${c}`, await page.waitForSelector(`[data-cid="${c}"]`, { timeout: 3000 }).then(() => true, () => false));
      }
      ok(`${t}: larghezza`, await wide());
      if (t !== 'simili' && t !== 'minuti') ok(`${t}: scheda Squadre`, (await page.locator('.tabs a.on').innerText()).toLowerCase() === 'squadre' && (await page.locator('.sub-tabs a.on').count()) === 1);
    }

    // Campionato: quattro schede, indirizzi vecchi validi
    for (const [t, m, sub] of [['classifica', 'classifica', 'classifica'], ['forma', 'classifica', 'forma'], ['andamento', 'classifica', 'nel tempo'], ['gol', 'gol', 'per squadra'], ['tempi', 'gol', 'per tempo'], ['risultati', 'partite', 'risultati'], ['calendario', 'partite', 'prossime'], ['quote', 'quote', '']]) {
      await go(`#/lega/I1?tab=${t}`, '.tabs a.on');
      ok(`campionato ${t}`, (await page.locator('.tabs a.on').innerText()).toLowerCase() === m && (sub ? (await page.locator('.sub-tabs a.on').innerText()).toLowerCase() === sub : true) && (await page.locator('.content .card').count()) > 0 && await wide());
    }
    if (mob) ok('campionato: schede in vista', await inView('.tabs a'));
    // pagine spostate: gli indirizzi di prima portano al posto giusto
    await go('#/personale', '.tabs a.on'); ok('Area personale → Andamento', (await page.locator('.tabs a.on').innerText()).toLowerCase() === 'andamento');
    await go('#/avvisi', '.tabs a.on'); ok('Avvisi dentro Strategie', (await page.locator('h1').innerText()).toLowerCase() === 'strategie' && (await page.locator('.tabs a.on').innerText()).toLowerCase() === 'avvisi');
    await go('#/impostazioni?tab=account', 'a[href="#/dati"]'); ok('Account: larghezza', await wide() && (!mob || await inView('.tabs a')));
    // interruttore in Impostazioni
    await go('#/impostazioni?tab=vedere', '.vis-full'); await page.locator('.vis-full').click();
    ok('interruttore', await page.evaluate(() => JSON.parse(localStorage.getItem('ta.layout')).full === true));
    await page.locator('.vis-full').click();
    // chi aveva già nascosto un riquadro lo ritrova nascosto, con la riga per riaverlo
    await page.evaluate(() => localStorage.setItem('ta.layout', JSON.stringify({ hidden: ['partita.confronto'], t: 5 })));
    await page.goto(FILE + link + '?tab=statistiche'); await page.reload(); await page.waitForSelector('.hidden-note');
    ok('scelte di prima rispettate', (await page.locator('[data-cid="partita.confronto"]').count()) === 0 && /1 sezione nascosta/.test(await page.locator('.hidden-note').innerText()));
    await b.close();
  }));
  console.log(JSON.stringify({ out, fails, errors }, null, 1));
  process.exit(fails.length || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
