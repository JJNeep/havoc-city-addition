// v43 the beach on 1:1 Perth: umbrellas, towels, beachgoers lying/sitting/strolling/swimming, Cottesloe pylon/flags/tower, panic, umbrellas knocked flying
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'bc';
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
  const A = await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main; return { polys: H.BEACH.polys.length, main: !!M, cott: H.BEACH.polys.filter(b => b.cott).length, m: M && { x: M.cx, z: M.cz, sea: M.sea }, tower: H.BEACH.tower }; });
  console.log('beaches', JSON.stringify(A)); ok(A.polys > 50, 'beaches from the map data'); ok(A.main && A.tower, 'Cottesloe found, with its lifeguard tower');
  // park on the sand, 25 m up the beach from the middle, facing along it
  await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main, sx = Math.sin(M.sea), sz = Math.cos(M.sea); H.G.player.place(M.cx - sx * 25, M.cz - sz * 25, M.sea + Math.PI / 2, 0); });
  let P = null;
  for (let i = 0; i < 40; i++) { await sleep(1000); P = await page.evaluate(() => { const H = window.__havoc, by = {}; let n = 0, swimY = 0; for (const p of H.PED.list) if (p.active && p.beach) { n++; by[p.bmode] = (by[p.bmode] || 0) + 1; if (p.bmode === 'swim') swimY = p.y; } return { n, by, swimY, umb: H.BEACH.umb.count, towel: H.BEACH.towel.count, esky: H.BEACH.esky.count, frac: H.BEACH.frac }; }); if (P.n >= 18) break; }
  console.log('people', JSON.stringify(P)); console.log('car', await page.evaluate(() => JSON.stringify({ p: !!window.__havoc.G.player, foot: window.__havoc.G.onFoot })));
  ok(P.umb >= 8 && P.towel >= 15, 'umbrellas and towels on the sand'); ok(P.n >= 12, 'lots of beachgoers'); ok(P.by.lie && P.by.sit, 'people sunbaking and sitting'); ok(!P.by.swim || P.swimY < -1, 'swimmers in the water');
  ok(Object.keys(P.by).length >= 3, 'different things going on');
  // the view: from up the beach, and out to the pylon
  await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main, sx = Math.sin(M.sea), sz = Math.cos(M.sea), ax = sz, az = -sx; H.CAM.free = [[M.cx - sx * 40 + ax * 30, 9, M.cz - sz * 40 + az * 30], [M.cx + sx * 5, 0, M.cz + sz * 5]]; });
  await sleep(2500); await page.screenshot({ path: `${SP}/${TAG}_beach.png` });
  await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main, sx = Math.sin(M.sea), sz = Math.cos(M.sea), t = H.BEACH.tower; H.CAM.free = [[t.x - sx * 14 + sz * 16, 6, t.z - sz * 14 - sx * 16], [t.x + sx * 6, 2.5, t.z + sz * 6]]; });
  await sleep(2500); await page.screenshot({ path: `${SP}/${TAG}_tower.png` });
  // close in on a sunbaker
  await page.evaluate(() => { const H = window.__havoc, p = H.PED.list.find(p => p.active && p.beach && (p.bmode === 'lie' || p.bmode === 'sit')); if (p) H.CAM.free = [[p.x + 3.5, 2.2, p.z + 3.5], [p.x, 0.3, p.z]]; });
  await sleep(2500); await page.screenshot({ path: `${SP}/${TAG}_close.png` });
  await page.evaluate(() => { window.__havoc.CAM.free = null; });
  // trouble: everyone near gets up and runs (swimmers swim off)
  const Q = await page.evaluate(() => { const H = window.__havoc, F = H.PF(); let k = 0; for (const p of H.PED.list) if (p.active && p.beach && p.bmode !== 'swim' && Math.hypot(p.x - F.x, p.z - F.z) < 60) { H.panic(p, F.x, F.z, 5); k++; } return k; });
  await sleep(4000);
  const R = await page.evaluate(() => { const H = window.__havoc; let flee = 0, still = 0; for (const p of H.PED.list) if (p.active && !p.rag && p.state === 'flee' && !p.beach) flee++; for (const p of H.PED.list) if (p.active && p.beach && p.bmode !== 'swim' && p.bmode !== 'stroll' && p.bmode !== 'stand') still++; return { flee, still }; });
  console.log('panicked', Q, JSON.stringify(R)); ok(Q === 0 || R.flee >= 1, 'beachgoers run for it');
  // drive through the umbrellas
  const U = await page.evaluate(() => { const H = window.__havoc, V = H.G.player || H.G.myCar; if (!V) return null; if (!H.G.player) H.toggleVehicle(); const s = H.BEACH.umbs.slice().sort((a, b) => Math.hypot(a.x - V.x, a.z - V.z) - Math.hypot(b.x - V.x, b.z - V.z))[0]; if (!s) return null; const h = s.h + Math.PI / 2; V.place(s.x - Math.sin(h) * 9, s.z - Math.cos(h) * 9, h, 0); return { x: s.x, z: s.z, props: H.G.stats.props }; });
  let D = null;
  if (U) { await page.keyboard.down('KeyW'); for (let i = 0; i < 40; i++) { await sleep(1000); D = await page.evaluate(() => { const H = window.__havoc; let down = 0; for (const B of H.BEACH.polys) if (B.spots) for (const s of B.spots) if (s.down) down++; return { down, props: H.G.stats.props, speed: H.G.player ? H.G.player.speed : -1 }; }); if (D.down) break; } await page.keyboard.up('KeyW'); }
  console.log('umbrellas', JSON.stringify(U), JSON.stringify(D)); ok(D && D.down >= 1 && D.props > U.props, 'umbrellas knocked flying');
  await sleep(1500); await page.screenshot({ path: `${SP}/${TAG}_knock.png` });
  // the big map shows Cottesloe
  const I = await page.evaluate(() => { const H = window.__havoc; return H.beachInfo ? H.beachInfo().title : 'n/a'; });
  console.log('info', I);
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
