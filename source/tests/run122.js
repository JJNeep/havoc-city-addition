// v41 landmark towers on 1:1 Perth: signs, masts, the Bell Tower spire, map badges, and the signs going when a tower falls
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'tw';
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
  const A = await page.evaluate(() => { const H = window.__havoc; return H.TWR.list.map(T => ({ k: T.L.k, x: Math.round(T.x), z: Math.round(T.z), top: Math.round(T.top), h: Math.round(T.h), parts: T.grp.children.length })); });
  console.log(JSON.stringify(A)); ok(A.length === 5, 'five landmarks'); ok(A.filter(t => t.k !== 'bell').every(t => t.parts >= 3), 'signs on the towers');
  // from Northbridge, looking south at the skyline
  await page.evaluate(() => { const H = window.__havoc; H.G.player.place(-200, -330, 0, 0); H.CAM.free = [[-640, 190, -420], [-230, 190, 220]]; });
  await sleep(6000);
  await page.screenshot({ path: `${SP}/${TAG}_skyline.png` });
  // from the river, looking north at the city and the Bell Tower
  await page.evaluate(() => { const H = window.__havoc; H.CAM.free = [[60, 70, 1180], [-180, 150, 230]]; });
  await sleep(6000);
  await page.screenshot({ path: `${SP}/${TAG}_river2.png` });
  await page.evaluate(() => { const H = window.__havoc; H.CAM.free = [[-120, 215, 60], [-230, 225, 158]]; });
  await sleep(3000);
  await page.screenshot({ path: `${SP}/${TAG}_river.png` });
  // the big map: badges for the towers
  await page.evaluate(() => { window.__havoc.CAM.free = null; });
  await page.keyboard.press('KeyM'); await sleep(800);
  await page.evaluate(() => { const H = window.__havoc; if (H.BM) { H.BM.s = Math.max(H.BM.s || 0, 0.6); } });
  await sleep(800); await page.screenshot({ path: `${SP}/${TAG}_map.png` }); await page.keyboard.press('KeyM'); await sleep(300);
  // knock BHP Tower down: the sign goes, the counter (and the quest) go up
  await page.evaluate(() => { const H = window.__havoc; H.QST.act = []; H.QST.act.push({ id: 'l_tower', p: 0 }); const T = H.TWR.list.find(t => t.L.k === 'bhp'); H.G.player.place(T.x, T.z + 90, Math.PI, 0); });
  await sleep(5000);
  const B = await page.evaluate(() => { const H = window.__havoc, T = H.TWR.list.find(t => t.L.k === 'bhp'); let s = H.OSMB.byBid.get(T.id); if (!s) s = H.osmbStruct(H.getW().osm, T.id); const had = !!s; if (s) H.collapseStruct(s, T.x, T.z); return { had, state: s && s.state }; });
  console.log('collapse', JSON.stringify(B));
  await sleep(12000);
  const C2 = await page.evaluate(() => { const H = window.__havoc, T = H.TWR.list.find(t => t.L.k === 'bhp'); return { vis: T.grp.visible, towers: H.G.stats.towers || 0, done: H.QST.done, act: H.QST.act.map(a => a.id).join(',') }; });
  console.log('after', JSON.stringify(C2)); ok(!C2.vis, 'BHP sign gone'); ok(C2.towers === 1, 'tower counted'); ok(!C2.act.includes('l_tower'), 'Skyline wrecker quest done');
  await page.screenshot({ path: `${SP}/${TAG}_fall.png` });
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
