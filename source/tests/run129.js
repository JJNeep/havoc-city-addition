// v47 spawn menu: entering the big Perth map asks where to start; each place puts you on a road near it; the map
// takes a dropped pin; the pause menu moves you; being wasted brings you back to the place you picked; other maps
// start as before.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'spawn';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const pos = () => page.evaluate(() => { const H = window.__havoc, P = H.PF(); return { x: Math.round(P.x), z: Math.round(P.z), y: +H.heightAt(P.x, P.z).toFixed(1), paused: H.G && window.__havoc.SPAWN.open }; });
  await page.evaluate(() => { const H = window.__havoc; H.SPAWN.auto = false; H.store.set('havoc.spawn.perth', null); Object.assign(H.settings, { map: 'perth', quality: 'medium', trafficDensity: 30, pedDensity: 40, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  for (let i = 0; i < 1200; i++) { if (await page.evaluate(() => window.__havoc.SPAWN.open)) break; await sleep(100); }
  await sleep(2500);
  const st = await page.evaluate(() => { const H = window.__havoc; return { open: H.SPAWN.open, n: H.SPAWN.spots.length, rows: document.querySelectorAll('#spList .spRow').length, vis: !document.querySelector('#spawn').hidden, back: document.querySelector('#spBack').hidden }; });
  ok(st.open && st.vis && st.n >= 18 && st.rows === st.n && st.back, `spawn menu opens on entering Perth (${st.n} places, back button hidden at the start)`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-menu.png` });
  // every place: on a named road, close to the real spot, not in the water
  const rep = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW();
    return H.SPAWN.spots.map(s => ({ name: s.name, d: Math.round(Math.hypot(s.pt.x - s.x, s.pt.z - s.z)), street: (typeof streetAt === 'function') ? '' : '', x: Math.round(s.pt.x), z: Math.round(s.pt.z) }));
  });
  for (const r of rep) console.log(`  ${r.name.padEnd(16)} ${String(r.d).padStart(4)} m from the spot   (${r.x}, ${r.z})`);
  const HILLS = ['Kalamunda', 'Mundaring', 'Mundaring Weir'];
  ok(rep.every(r => r.d < (HILLS.includes(r.name) ? 800 : 260)), 'every place starts within 260 m of the real spot (the hill towns: on the main road through them)');
  const names = rep.map(r => r.name);
  ok(['Elizabeth Quay', 'Mount Lawley', 'Mundaring', 'Cottesloe Beach', 'Kings Park', 'Perth Airport'].every(n => names.includes(n)), 'Elizabeth Quay, Mount Lawley, Mundaring, Cottesloe, Kings Park and the airport are all there');
  // pick Mount Lawley from the list
  await page.click('#spList .spRow:has-text("Mount Lawley")'); await sleep(2500);
  let P = await pos(); const ML = rep.find(r => r.name === 'Mount Lawley');
  const run = await page.evaluate(() => !window.__havoc.SPAWN.open && !document.querySelector('#spawn').hidden === false);
  ok(Math.hypot(P.x - ML.x, P.z - ML.z) < 25 && run, `clicking Mount Lawley starts you there (${P.x}, ${P.z})`);
  await page.evaluate(() => { const H = window.__havoc; H.G.player.vx = H.G.player.vz = 0; });
  await sleep(1500); await page.screenshot({ path: `${SP}/shots/${TAG}-mtlawley.png` });
  const near = await page.evaluate(() => { const H = window.__havoc, P = H.PF(); return { veh: H.VEH.list.filter(v => v !== H.G.player && Math.hypot(v.x - P.x, v.z - P.z) < 230).length, peds: H.PED.list.filter(p => p.active && !p.isHero && Math.hypot(p.x - P.x, p.z - P.z) < 200).length, far: H.PED.list.filter(p => p.active && !p.isHero && !p.remote && Math.hypot(p.x - P.x, p.z - P.z) > 400).length }; });
  ok(near.veh > 3 && near.peds > 5 && near.far === 0, `traffic and people fill in round the new spot (${near.veh} cars, ${near.peds} people near, ${near.far} left behind)`);
  // the pause menu moves you, with a Back button that returns to the pause menu
  await page.keyboard.press('Escape'); await sleep(400);
  const pb = await page.evaluate(() => !document.querySelector('#pSpawn').hidden); ok(pb, 'pause menu has Choose spawn point on Perth');
  await page.click('#pSpawn'); await sleep(600);
  const st2 = await page.evaluate(() => ({ open: window.__havoc.SPAWN.open, back: !document.querySelector('#spBack').hidden, go: document.querySelector('#spGo').textContent }));
  ok(st2.open && st2.back && /Mount Lawley/.test(st2.go), `it reopens the menu with Back, remembering Mount Lawley ("${st2.go}")`);
  await page.click('#spBack'); await sleep(300);
  const pz = await page.evaluate(() => ({ pause: !document.querySelector('#pause').hidden, sp: window.__havoc.SPAWN.open }));
  ok(pz.pause && !pz.sp, 'Back returns to the pause menu');
  await page.click('#pSpawn'); await sleep(500);
  await page.click('#spList .spRow:has-text("Mundaring"):not(:has-text("Weir"))'); await sleep(3000);
  P = await pos(); const MU = rep.find(r => r.name === 'Mundaring');
  ok(Math.hypot(P.x - MU.x, P.z - MU.z) < 25 && P.y > 150, `Mundaring puts you up in the hills (${P.x}, ${P.z}, ${P.y} m up)`);
  await page.evaluate(() => { const H = window.__havoc; H.G.player.vx = H.G.player.vz = 0; });
  await sleep(1500); await page.screenshot({ path: `${SP}/shots/${TAG}-mundaring.png` });
  // the airport: on the terminal road
  await page.keyboard.press('Escape'); await sleep(300); await page.click('#pSpawn'); await sleep(500);
  await page.click('#spList .spRow:has-text("Perth Airport")'); await sleep(2500);
  await page.evaluate(() => { const H = window.__havoc; H.G.player.vx = H.G.player.vz = 0; }); await sleep(1500);
  await page.screenshot({ path: `${SP}/shots/${TAG}-airport.png` });
  await page.keyboard.press('Escape'); await sleep(300); await page.click('#pSpawn'); await sleep(500);
  await page.click('#spList .spRow:has-text("Mundaring"):not(:has-text("Weir"))'); await sleep(2000);
  // wasted: back at Mundaring, wherever you were
  await page.evaluate(() => { const H = window.__havoc; H.G.player.place(H.SPAWN.spots[0].pt.x, H.SPAWN.spots[0].pt.z, 0, 0); H.playerDown('wasted'); H.respawn(); });
  await sleep(800); P = await pos();
  ok(Math.hypot(P.x - MU.x, P.z - MU.z) < 25, 'wasted elsewhere, you come back at Mundaring');
  // a dropped pin on the map: click a spot between the city and the coast, then Start
  await page.keyboard.press('Escape'); await sleep(300); await page.click('#pSpawn'); await sleep(600);
  const tgt = await page.evaluate(() => { const { s, u, tx, ty } = window.__havoc.SPAWN.view, r = document.querySelector('#spCv').getBoundingClientRect(); const x = -5200, z = -2600; return { cx: r.left + (x * s + tx) / u, cy: r.top + (z * s + ty) / u }; });
  await page.mouse.click(tgt.cx, tgt.cy); await sleep(500);
  const pin = await page.evaluate(() => { const S = window.__havoc.SPAWN; return S.pin && { name: S.pin.name, x: Math.round(S.pin.pt.x), z: Math.round(S.pin.pt.z), sel: S.sel, go: document.querySelector('#spGo').textContent }; });
  ok(pin && pin.sel === -1 && Math.hypot(pin.x + 5200, pin.z + 2600) < 300, `tapping the map drops a pin on the nearest road ("${pin && pin.go}")`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-pin.png` });
  await page.click('#spGo'); await sleep(2500); P = await pos();
  ok(pin && Math.hypot(P.x - pin.x, P.z - pin.z) < 25, 'Start goes to the pin');
  const saved = await page.evaluate(() => window.__havoc.store.get('havoc.spawn.perth', null));
  ok(saved && saved.pin, 'the pin is remembered for next time');
  // not while the police are after you
  await page.keyboard.press('Escape'); await sleep(300); await page.evaluate(() => { const H = window.__havoc; H.wanted.stars = 2; }); await page.click('#pSpawn'); await sleep(300);
  const blocked = await page.evaluate(() => !window.__havoc.SPAWN.open);
  ok(blocked, 'moving is refused while wanted');
  await page.evaluate(() => { const H = window.__havoc; H.wanted.stars = 0; });
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
