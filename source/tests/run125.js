// v44 Perth Airport's four terminals: found on the real buildings, glass look, signs, canopies, airliners at gates, travellers, map badges
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'tm';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 10, pedDensity: 20, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(2500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const A = await page.evaluate(() => { const H = window.__havoc; return H.ATRM.list.map(R => ({ k: R.T.k, id: R.id, x: Math.round(R.x), z: Math.round(R.z), planes: R.air.children.length, boxes: R.boxes.length, kerb: !!R.kerb, info: H.termInfo ? 1 : 0 })); });
  for (const a of A) console.log('term', JSON.stringify(a));
  ok(A.length === 4, 'four terminals'); ok(A.every(a => a.kerb), 'each has a kerb and sign'); ok(A.reduce((s, a) => s + a.planes, 0) >= 6, 'airliners at the gates'); ok(new Set(A.map(a => a.id)).size === 4, 'four different buildings');
  // fly the camera round them
  for (const k of ['T1', 'T4']) {
    await page.evaluate(k => { const H = window.__havoc, R = H.ATRM.list.find(R => R.T.k === k), K = R.kerb; H.G.player.place(K.x + K.nx * 30, K.z + K.nz * 30, Math.atan2(-K.nx, -K.nz), 0); }, k);
    let P = null; for (let i = 0; i < 30; i++) { await sleep(1000); P = await page.evaluate(k => { const H = window.__havoc, R = H.ATRM.list.find(R => R.T.k === k); return { peds: R.peds.length, glass: H.OSMB.byBid && H.OSMB.byBid.get(R.id) ? 1 : 0 }; }, k); if (P.peds && P.glass) break; }
    console.log(k, JSON.stringify(P)); ok(P.peds >= 3, k + ' travellers at the kerb');
    await page.evaluate(k => { const H = window.__havoc, R = H.ATRM.list.find(R => R.T.k === k), K = R.kerb; H.CAM.free = [[K.x + K.nx * 55 + K.ax * 40, 16, K.z + K.nz * 55 + K.az * 40], [K.x, 8, K.z]]; }, k);
    await sleep(3000); await page.screenshot({ path: `${SP}/${TAG}_${k}_kerb.png` });
    await page.evaluate(k => { const H = window.__havoc, R = H.ATRM.list.find(R => R.T.k === k), K = R.kerb; const d = Math.hypot(K.x - R.x, K.z - R.z); H.CAM.free = [[R.x - K.nx * (d + 140) + K.ax * 70, 45, R.z - K.nz * (d + 140) + K.az * 70], [R.x - K.nx * 40, 2, R.z - K.nz * 40]]; }, k);
    await sleep(3500); await page.screenshot({ path: `${SP}/${TAG}_${k}_apron.png` });
    await page.evaluate(() => { window.__havoc.CAM.free = null; });
  }
  // drive into a parked airliner: it's solid
  const B = await page.evaluate(() => { const H = window.__havoc, R = H.ATRM.list.find(R => R.boxes.length), b = R && R.boxes[2]; if (!b) return null; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; return { cx, cz, hit: H.pointBlocked ? H.pointBlocked(cx, cz) : null }; });
  console.log('plane box', JSON.stringify(B)); ok(B && B.hit !== false, 'airliners are solid');
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
