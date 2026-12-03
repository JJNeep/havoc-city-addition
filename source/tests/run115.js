// roofs: any car can come down on a roof and stay there (not only the flying ones), getting out on a roof leaves you
// on the roof, a flipped car on a roof is put back on the roof, and a car dropped hard onto a roof goes through it
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'perth';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear', voxel: 1 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__havoc.settings.damage = 'arcade'; });
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  // flat-topped buildings with room to park on: one to land on, one to smash through
  const bs = await page.evaluate(() => {
    const H = window.__havoc, p = H.G.player, W = H.getW();
    const L = H.STR.list.filter(s => s.kind === 'bldg' && !s.state && !s.vox && s.top - s.y0 > 7 && s.top - s.y0 < 26 && s.x1 - s.x0 > 14 && s.z1 - s.z0 > 14)
      .filter(s => { const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, t = []; W.boxGrid.query(cx - 3, cz - 3, cx + 3, cz + 3, t); return !t.some(b => b.h > s.top + 0.3 && cx + 3 > b.x0 && cx - 3 < b.x1 && cz + 3 > b.z0 && cz - 3 < b.z1); })
      .sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - p.x, (a.z0 + a.z1) / 2 - p.z) - Math.hypot((b.x0 + b.x1) / 2 - p.x, (b.z0 + b.z1) / 2 - p.z));
    return L.slice(0, 2).map(s => ({ i: H.STR.list.indexOf(s), x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, top: +s.top.toFixed(2), y0: s.y0 }));
  });
  check(bs.length === 2, 'two flat roofs to try ' + JSON.stringify(bs.map(b => [b.i, b.top, +(b.x1 - b.x0).toFixed(0), +(b.z1 - b.z0).toFixed(0)])));
  const [A, B] = bs;
  const drop = (b, up, vy) => page.evaluate(([b, up, vy]) => { const H = window.__havoc, v = H.G.player; v.x = (b.x0 + b.x1) / 2; v.z = (b.z0 + b.z1) / 2; v.y = b.top + up; v.vx = v.vz = 0; v.vy = vy; v.av = 0; v.onGround = false; v.tumble = v.flipped = false; v.pit = v.roll = v.pitV = v.rollV = 0; v.health = v.st.hp; v.wrecked = false; H.CAM.h = v.h; }, [b, up, vy]);
  const where = b => page.evaluate(b => { const H = window.__havoc, v = H.G.player; return { y: +(v.y - b.top).toFixed(2), inside: v.x > b.x0 && v.x < b.x1 && v.z > b.z0 && v.z < b.z1, onGround: v.onGround, kmh: Math.round(Math.hypot(v.vx, v.vz) * 3.6), vox: !!H.STR.list[b.i].vox }; }, b);
  // 1. a gentle drop onto a roof (an ordinary car, no thrusters): it lands and stays up there
  await drop(A, 3, 0); await page.waitForTimeout(2500);
  const land = await where(A);
  check(Math.abs(land.y) < 0.4 && land.inside && land.onGround && !land.vox, 'an ordinary car dropped onto a roof lands on it and stays there ' + JSON.stringify(land));
  // drive a little along the roof
  await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW'); await page.waitForTimeout(800);
  const drove = await where(A);
  check(Math.abs(drove.y) < 0.4 && drove.inside, 'drives along the roof ' + JSON.stringify(drove));
  await page.evaluate(() => { const v = window.__havoc.G.player; v.vx = v.vz = 0; v.av = 0; });
  await page.waitForTimeout(400);
  // 2. get out: you're on the roof next to the car, and you stay up there
  await page.evaluate(() => window.__havoc.toggleVehicle());
  await page.waitForTimeout(1500);
  const out = await page.evaluate(b => { const H = window.__havoc, p = H.HERO.p; return { onFoot: H.G.onFoot, y: +(p.y - b.top).toFixed(2), inside: p.x > b.x0 - 0.5 && p.x < b.x1 + 0.5 && p.z > b.z0 - 0.5 && p.z < b.z1 + 0.5, rag: !!p.rag, ground: +H.heightAt(p.x, p.z).toFixed(1) }; }, A);
  check(out.onFoot && Math.abs(out.y) < 0.5 && out.inside && !out.rag, 'getting out on the roof leaves you on the roof, not down in the street ' + JSON.stringify(out));
  await page.screenshot({ path: SP + `/test/roof-out-${MAP}.png` });
  // ...and back in
  await page.evaluate(() => { const H = window.__havoc, v = H.G.player || H.G.myCar; H.enterVehicle(H.G.myCar); });
  await page.waitForTimeout(800);
  // 3. a car flipped on its roof up there: R puts it back on the roof
  const flip = await page.evaluate(b => { const H = window.__havoc, v = H.G.player; if (!v) return 'not in the car'; v.flipped = true; v.roll = Math.PI; v.onGround = false; H.G.resetCd = 0; H.resetPlayerCar(); return { y: +(v.y - b.top).toFixed(2) }; }, A);
  await page.waitForTimeout(1500);
  const flip2 = await where(A);
  check(flip.y !== undefined && flip.y > 0 && Math.abs(flip2.y) < 0.4 && flip2.inside, 'a flipped car on a roof is put back on the roof ' + JSON.stringify({ flip, flip2 }));
  // 4. dropped hard (25 m) onto another roof: it smashes through into the building
  const cells0 = await page.evaluate(b => { const s = window.__havoc.STR.list[b.i]; return s.vox ? s.vox.left : null; }, B);
  await drop(B, 1, -24);
  let thru = null;
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(250); thru = await where(B); if (thru.y < -2.5) break; }
  const hole = await page.evaluate(b => { const s = window.__havoc.STR.list[b.i]; return s.vox ? { left: s.vox.left, total: s.vox.total, state: s.state } : null; }, B);
  check(cells0 === null && hole && hole.left < hole.total && thru.y < -2.5 && thru.inside, 'dropped hard onto a roof: it goes through ' + JSON.stringify({ thru, hole }));
  await page.waitForTimeout(1500);
  await page.evaluate(b => { const H = window.__havoc, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; H.CAM.free = [[cx + 22, b.top + 16, cz + 22], [cx, b.top - 3, cz]]; }, B);
  await page.waitForTimeout(1500); await page.screenshot({ path: SP + `/test/roof-smash-${MAP}.png` }); await page.evaluate(() => { window.__havoc.CAM.free = null; });
  // 5. on the street nothing changed: a car driving along sits on the road
  const street = await page.evaluate(() => { const H = window.__havoc, v = H.G.player, W = H.getW(), n = W.nodes[0]; v.x = n.x; v.z = n.z; v.y = H.heightAt(v.x, v.z); v.vx = v.vz = 0; v.vy = 0; v.onGround = true; v.tumble = v.flipped = false; v.pit = v.roll = 0; return true; });
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { dy: +(v.y - H.heightAt(v.x, v.z)).toFixed(2), onGround: v.onGround }; });
  check(Math.abs(st.dy) < 0.2 && st.onGround, 'on the street it sits on the road as before ' + JSON.stringify(st));
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
