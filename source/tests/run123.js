// v42 food counters on 1:1 Perth: placed at real shops, order with F and number keys, effects, menu closes when you walk off
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'fd';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 20, pedDensity: 20, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(2500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const A = await page.evaluate(() => { const H = window.__havoc, by = {}; for (const s of H.FOOD.list) by[s.k] = (by[s.k] || 0) + 1; return { n: H.FOOD.list.length, by, vis: H.FOOD.vis.length }; });
  console.log('stalls', JSON.stringify(A)); ok(A.n > 100, 'lots of food counters'); ok(Object.keys(A.by).length >= 8, 'many kinds');
  // the nearest fish & chip shop to the city
  const S = await page.evaluate(() => { const H = window.__havoc; const L = H.FOOD.list.filter(s => s.k === 'fish').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)); const s = L[0]; H.G.player.place(s.x + Math.sin(s.h) * 14, s.z + Math.cos(s.h) * 14, s.h + Math.PI, 0); return { x: s.x, z: s.z, h: s.h, name: s.st.name }; });
  console.log('fish shop', JSON.stringify(S));
  await sleep(4000);
  await page.evaluate(() => window.__havoc.toggleVehicle()); await sleep(2500);
  await page.evaluate(s => { const H = window.__havoc, p = H.HERO.p, x = s.x + Math.sin(s.h) * 1.7, z = s.z + Math.cos(s.h) * 1.7; p.x = x; p.z = z; H.HERO.focus.x = x; H.HERO.focus.z = z; H.HERO.hp = 30; H.MIS.cash = 500; }, S);
  await sleep(1500);
  const N = await page.evaluate(() => ({ near: !!window.__havoc.FOOD.near, prompt: (document.querySelector('#prompt') || {}).textContent || '' }));
  console.log('near', JSON.stringify(N)); ok(N.near, 'standing at the counter');
  await page.screenshot({ path: `${SP}/${TAG}_counter.png` });
  await page.keyboard.press('KeyF'); await sleep(600);
  const M = await page.evaluate(() => ({ st: window.__havoc.MENU.st && window.__havoc.MENU.st.kind, items: [...document.querySelectorAll('#buyList .buyItem b')].map(b => b.textContent).join(', '), title: document.querySelector('#buyTitle').textContent }));
  console.log('menu', JSON.stringify(M)); ok(M.st === 'food' && /Fish & chips/.test(M.items), 'menu opens');
  await page.screenshot({ path: `${SP}/${TAG}_menu.png` });
  await page.keyboard.press('Digit1'); await sleep(500);
  const B = await page.evaluate(() => ({ hp: window.__havoc.HERO.hp, cash: window.__havoc.MIS.cash }));
  console.log('after fish & chips', JSON.stringify(B)); ok(B.hp >= 89 && B.cash === 486, 'healed and paid');
  // a coffee from the nearest cafe menu (run the menu items directly)
  const R = await page.evaluate(() => { const H = window.__havoc, it = H.foodMenu({ fk: 'cafe' })[0]; it.buy(); return H.HERO.rushT > 0; });
  ok(R, 'coffee gives a caffeine rush');
  const T = await page.evaluate(() => { const H = window.__havoc, P = H.G.player || H.G.myCar; P.nitro = 0.1; const it = H.foodMenu({ fk: 'burger' })[2]; const can = it.can(); it.buy(); return { can, nitro: P.nitro }; });
  ok(T.can && T.nitro === 1, 'thickshake fills the nitro');
  // walk off: the menu closes
  await page.evaluate(s => { const H = window.__havoc, p = H.HERO.p, x = s.x + Math.sin(s.h) * 9, z = s.z + Math.cos(s.h) * 9; p.x = x; p.z = z; H.HERO.focus.x = x; H.HERO.focus.z = z; }, S);
  await sleep(1500);
  ok(await page.evaluate(() => !window.__havoc.MENU.st), 'menu closes when you walk off');
  await page.screenshot({ path: `${SP}/${TAG}_street.png` });
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
