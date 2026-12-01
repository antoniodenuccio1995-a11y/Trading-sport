const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const DIST = process.argv[2], DATA = path.resolve('e2e/data'), SHOTS = path.resolve('e2e/shots');
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.png') ? 'image/png' : 'application/json';
  res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
}).listen(4174);
const mock = async (page) => page.route('https://cqfxjvrpspvycocvxghv.supabase.co/**', (route) => {
  const u = new URL(route.request().url()), m = u.pathname.match(/ta-data\/(.*)$/);
  if (m && fs.existsSync(path.join(DATA, m[1]))) return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DATA, m[1])), headers: { 'access-control-allow-origin': '*' } });
  return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
});
const URL0 = 'http://localhost:4174/#/?d=2026-11-08';
(async () => {
  const b = await chromium.launch();
  const out = {}, errors = [];
  // 1) Chrome su computer: finestra di installazione del browser (evento simulato)
  {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
    await ctx.addInitScript(() => localStorage.setItem('ta.theme', '"notturna"'));
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); await mock(page);
    await page.goto(URL0); await page.waitForSelector('.mrow:not(.mhead)');
    out.desktopBeforeEvent = await page.locator('.inst-banner, .inst-btn').count();
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => { window.__prompted = true; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: 'accepted' });
      dispatchEvent(e);
    });
    await page.waitForSelector('.inst-banner');
    out.desktopAfterEvent = { banner: await page.locator('.inst-banner').count(), sideBtn: await page.locator('.inst-btn').count() };
    await page.locator('.inst-banner').screenshot({ path: `${SHOTS}/inst-banner-desktop.png` });
    await page.locator('.side-foot').screenshot({ path: `${SHOTS}/inst-side-desktop.png` });
    await page.click('.inst-banner .btn.primary'); await page.waitForTimeout(300);
    out.desktopPrompted = await page.evaluate(() => !!window.__prompted);
    out.desktopAfterInstall = { banner: await page.locator('.inst-banner').count(), ok: await page.locator('.inst-ok').count() };
    await ctx.close();
  }
  // 2) iPhone: passaggi da Safari; "Non ora" ricordato
  {
    const ctx = await b.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); await mock(page);
    await page.goto(URL0); await page.waitForSelector('.mrow:not(.mhead)'); await page.waitForTimeout(500);
    out.iphoneBanner = await page.locator('.inst-banner').count();
    await page.screenshot({ path: `${SHOTS}/inst-iphone-home.png` });
    await page.click('.inst-banner .btn.primary'); await page.waitForSelector('.inst-dlg');
    await page.screenshot({ path: `${SHOTS}/inst-iphone-dialog.png` });
    out.iphoneDialog = (await page.locator('.inst-dlg').innerText()).slice(0, 140);
    await page.keyboard.press('Escape'); out.iphoneDialogClosed = (await page.locator('.inst-dlg').count()) === 0;
    await page.click('.inst-banner .btn:not(.primary)');
    out.iphoneAfterLater = await page.locator('.inst-banner').count();
    await page.reload(); await page.waitForSelector('.mrow:not(.mhead)'); await page.waitForTimeout(300);
    out.iphoneAfterReload = await page.locator('.inst-banner').count();
    out.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await ctx.close();
  }
  // 3) browser senza installazione (es. Firefox su computer): niente pulsanti
  {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0' });
    const page = await ctx.newPage(); await mock(page);
    await page.goto(URL0); await page.waitForSelector('.mrow:not(.mhead)'); await page.waitForTimeout(400);
    out.noSupport = await page.locator('.inst-banner, .inst-btn').count();
    await ctx.close();
  }
  console.log(JSON.stringify({ out, errors }, null, 1));
  await b.close(); srv.close();
})();
