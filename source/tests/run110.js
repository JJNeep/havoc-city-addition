// structure: weight and carry. Fast cars bring houses down (slow ones just make a hole), a fast plane brings a tower down,
// a car can't bring a tower down; chunks break away, tip over and shatter when they land
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'sand';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear', debris: 1500, voxel: 1 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__havoc.settings.damage = 'arcade'; });
  // houses with a clear 30 m run-up on one side
  const houses = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), out = [], tmp = [];
    for (const s of H.STR.list) {
      if (s.kind !== 'bldg' || s.state || !H.voxIsSmall(s) || s.top - s.y0 < 3) continue;
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ex = dx ? (dx > 0 ? s.x1 : s.x0) : cx, ez = dz ? (dz > 0 ? s.z1 : s.z0) : cz;
        let ok = true;
        for (let d = 1.5; d < 34 && ok; d += 1) { const x = ex + dx * d, z = ez + dz * d; W.boxGrid.query(x - 1.3, z - 1.3, x + 1.3, z + 1.3, tmp); if (tmp.some(b => !b.gone && b.struct !== s && b.h > 0.3 && x + 1.3 > b.x0 && x - 1.3 < b.x1 && z + 1.3 > b.z0 && z - 1.3 < b.z1)) ok = false; if (Math.abs(H.heightAt(x, z) - H.heightAt(ex + dx * 2, ez + dz * 2)) > 0.3) ok = false; }
        if (ok) { out.push({ i: H.STR.list.indexOf(s), x: ex + dx * 30, z: ez + dz * 30, h: Math.atan2(-dx, -dz), tx: ex, tz: ez, dims: [+(s.x1 - s.x0).toFixed(1), +(s.z1 - s.z0).toFixed(1), +(s.top - s.y0).toFixed(1)] }); break; }
      }
      if (out.length >= 6) break;
    }
    return out;
  });
  console.log('houses with a run-up:', houses.length, JSON.stringify(houses.map(h => h.dims)));
  const ram = async (hs, kmh) => {
    await page.evaluate(([hs, kmh]) => { const H = window.__havoc, v = H.G.player; v.x = hs.x; v.z = hs.z; v.y = H.heightAt(v.x, v.z); v.h = hs.h; const s = kmh / 3.6; v.vx = Math.sin(v.h) * s; v.vz = Math.cos(v.h) * s; v.vy = 0; v.av = 0; v.onGround = true; v.tumble = v.flipped = false; v.pit = v.roll = 0; v.health = v.maxHp; v.wrecked = false; H.CAM.h = v.h; }, [hs, kmh]);
    await page.evaluate(hs => { const H = window.__havoc, ox = hs.x - hs.tx, oz = hs.z - hs.tz, l = Math.hypot(ox, oz); H.CAM.free = [[hs.tx + ox / l * 26 - oz / l * 22, H.heightAt(hs.tx, hs.tz) + 14, hs.tz + oz / l * 26 + ox / l * 22], [hs.tx - ox / l * 4, H.heightAt(hs.tx, hs.tz) + 3, hs.tz - oz / l * 4]]; }, hs);
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1400); await page.keyboard.up('KeyW');
    let maxG = 0;
    for (let t = 0; t < 14; t++) { await page.waitForTimeout(400); maxG = Math.max(maxG, await page.evaluate(() => window.__havoc.VOX.groups.length)); if ((t === 1 || t === 5) && kmh >= 100) await page.screenshot({ path: SP + `/test/house-${kmh}-${t}.png` }); }
    const r = await page.evaluate(i => { const H = window.__havoc, s = H.STR.list[i], V = s.vox; let mu = 0, mc = 1e9; if (V && !V.dead) { const st = H.voxLoads(V); for (let k = 0; k < V.occ.length; k++) if (V.occ[k]) { mu = Math.max(mu, st[k] / V.cap[k]); } } return { state: s.state, left: V ? V.left : null, total: V ? V.total : null, settles: V ? V.settles || 0 : 0, groupsNow: H.VOX.groups.length, maxUtil: +mu.toFixed(2) }; }, hs.i);
    console.log(`house ${JSON.stringify(hs.dims)} rammed at ${kmh} km/h:`, JSON.stringify({ ...r, maxGroups: maxG, carKmh: await page.evaluate(() => Math.round(window.__havoc.G.player.speed * 3.6)) }));
  };
  if (houses[0]) await ram(houses[0], 60);
  if (houses[1]) await ram(houses[1], 100);
  if (houses[2]) await ram(houses[2], 150);
  if (houses[3]) await ram(houses[3], 190);
  // a car into a tall building at 180 km/h: a hole, maybe a bit falls off, but it stays up
  const tower = await page.evaluate(() => { const H = window.__havoc; const t = H.STR.list.filter(s => s.kind === 'bldg' && !s.state && s.top - s.y0 > 30).sort((a, b) => (b.top - b.y0) - (a.top - a.y0)); return t.slice(0, 3).map(s => ({ i: H.STR.list.indexOf(s), h: +(s.top - s.y0).toFixed(0), w: +(s.x1 - s.x0).toFixed(0), d: +(s.z1 - s.z0).toFixed(0) })); });
  console.log('towers:', JSON.stringify(tower));
  if (tower[1]) {
    const r = await page.evaluate(i => { const H = window.__havoc, s = H.STR.list[i], t0 = performance.now(); const n = H.voxCarve(s, s.x0, s.y0 + 1, (s.z0 + s.z1) / 2, 3.6, 15, false, H.voxCrashShock(1400, 50) * 0.15); return { n, ms: Math.round(performance.now() - t0), cells: s.vox.total }; }, tower[1].i);
    await page.waitForTimeout(6000);
    console.log('car-sized hit at the foot of a tower:', JSON.stringify(r), await page.evaluate(i => { const s = window.__havoc.STR.list[i]; return JSON.stringify({ state: s.state, left: s.vox && s.vox.left, settles: s.vox && s.vox.settles }); }, tower[1].i));
  }
  // a jet into the tallest tower at 75 m/s, a third of the way up
  if (tower[0]) {
    const r = await page.evaluate(i => {
      const H = window.__havoc, s = H.STR.list[i], y = s.y0 + (s.top - s.y0) * 0.55, V = new H.camera.position.constructor(60, -6, 40);
      const pl = { V, def: { span: 18 } }; const t0 = performance.now();
      H.voxPlaneStrike(s, pl, s.x0, y, (s.z0 + s.z1) / 2, V.length());
      H.CAM.free = [[s.x0 - 170, s.top + 30, (s.z0 + s.z1) / 2 - 150], [(s.x0 + s.x1) / 2, s.y0 + (s.top - s.y0) * 0.45, (s.z0 + s.z1) / 2]];
      return { ms: Math.round(performance.now() - t0), left: s.vox.left, total: s.vox.total };
    }, tower[0].i);
    console.log('plane strike:', JSON.stringify(r));
    const trace = [];
    for (let t = 0; t < 30; t++) {
      await page.waitForTimeout(350);
      trace.push(await page.evaluate(i => { const H = window.__havoc, s = H.STR.list[i]; return (s.state ? 'C' : 'S') + (s.vox ? s.vox.left : '-') + '/g' + H.VOX.groups.length + '/' + H.VOX.groups.map(g => g.n + (g.tip ? 't' : 'd')).join(','); }, tower[0].i));
      if (t === 1 || t === 3 || t === 6 || t === 12) await page.screenshot({ path: SP + `/test/plane-tower-${t}.png` });
    }
    console.log('after the strike:', trace.join(' | '));
  }
  console.log('errors', errs.length, errs.slice(0, 5).join('\n'));
  await browser.close();
})();
