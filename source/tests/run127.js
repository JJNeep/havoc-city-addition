// v46 built-in mods (Havoc Replay, Havoc GPS, Havoc Pad by JJNeep): they load from the page itself, nothing is fetched,
// F2 opens the Mods menu, and the game still runs with all three on.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'mods';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = [], fetched = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  page.on('requestfailed', r => { if (!/fonts\.g|jsdelivr|peerjs/.test(r.url())) errs.push('request failed: ' + r.url()); });
  page.on('request', r => { const u = r.url(); if (/github|raw\.|havoc-mods/i.test(u)) fetched.push(u); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/mods.html`); await sleep(2500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const M0 = await page.evaluate(() => { const H = window.HavocMods; return H ? { host: H.host, mods: H.mods().map(m => m.id + ' ' + m.version), loaded: ['havoc-replay', 'havoc-gps', 'havoc-pad'].map(H.isLoaded), toast: (document.querySelector('#havoc-mods .hm-toast') || {}).textContent || '' } : null; });
  console.log('menu screen', JSON.stringify(M0));
  ok(M0 && M0.host === 'builtin', 'the Mod API is built in');
  ok(M0 && M0.loaded.every(Boolean), 'all three mods are on from the start');
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 10, pedDensity: 20, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(3000);
  // F2: the Mods menu
  await page.keyboard.press('F2'); await sleep(600);
  const menu = await page.evaluate(() => { const H = window.HavocMods, el = document.querySelector('#havoc-mods'); return { open: H.menu.isOpen(), text: el ? el.innerText.replace(/\s+/g, ' ') : '' }; });
  console.log('F2 menu', JSON.stringify(menu).slice(0, 400));
  ok(menu.open && /Havoc Replay/.test(menu.text) && /Havoc GPS/.test(menu.text) && /Havoc Pad/.test(menu.text), 'F2 opens the Mods menu with all three mods');
  ok(/built into the game/.test(menu.text), 'the menu says the mods are built in');
  await page.screenshot({ path: `${SP}/${TAG}_menu.png` });
  await page.keyboard.press('F2'); await sleep(400);
  ok(!(await page.evaluate(() => window.HavocMods.menu.isOpen())), 'F2 closes it again');
  // drive a bit with everything on, and see the frame rate
  await page.keyboard.down('KeyW'); await sleep(4000); await page.keyboard.up('KeyW');
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
  console.log('fps with mods', fps.toFixed(1));
  // GPS: its map data comes from the page
  await page.keyboard.press('Slash'); await sleep(2500);
  const gps = await page.evaluate(() => { const g = window.__hgps; const vis = [...document.querySelectorAll('input')].filter(i => i.offsetParent).map(i => i.placeholder || i.id); return { has: !!g, v: g && g.v, inputs: vis }; });
  console.log('gps', JSON.stringify(gps));
  ok(gps.has, 'Havoc GPS is running');
  await page.screenshot({ path: `${SP}/${TAG}_gps.png` });
  await page.keyboard.press('Escape'); await sleep(500);
  // Replay: ` opens it
  await page.keyboard.press('Backquote'); await sleep(1500);
  const rp = await page.evaluate(() => ({ has: !!window.__hcr, v: window.__hcr && window.__hcr.v }));
  console.log('replay', JSON.stringify(rp));
  ok(rp.has, 'Havoc Replay is running');
  await page.screenshot({ path: `${SP}/${TAG}_replay.png` });
  await page.keyboard.press('Backquote'); await sleep(800);
  ok(!!(await page.evaluate(() => window.__hpad)), 'Havoc Pad is running');
  console.log('requests to the mods repo', fetched.length, fetched.slice(0, 3).join(' '));
  ok(fetched.length === 0, 'nothing is downloaded from the mods repo');
  console.log('errors', errs.length, errs.slice(0, 6).join('\n'));
  ok(errs.length === 0, 'no page errors');
  await browser.close();
})();
