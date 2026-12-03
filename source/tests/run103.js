// voxel destruction: ram a building and blast it; holes you can drive through, unsupported blocks fall, the colliders follow
// the holes, Z clears the debris, the debris limit is obeyed
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'neon';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', police: 'off', time: 'day', weather: 'clear', debris: 800 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  // a mid-size building with a clear run-up at one of its walls
  const setup = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), v = H.G.player;
    const cands = H.STR.list.filter(s => !s.state && s.kind === 'bldg' && s.top - s.y0 > 12 && s.top - s.y0 < 40 && s.x1 - s.x0 > 10 && s.z1 - s.z0 > 10);
    for (const s of cands.sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z))) {
      const cz = (s.z0 + s.z1) / 2;
      for (const side of [-1, 1]) {
        const wx = side < 0 ? s.x0 : s.x1, sx = wx + side * 22; let clear = true;
        for (let d = 1.5; d < 22 && clear; d += 1) { const x = wx + side * d; for (const b of W.boxes) if (x > b.x0 - 1.4 && x < b.x1 + 1.4 && cz > b.z0 - 1.4 && cz < b.z1 + 1.4) { clear = false; break; } }
        if (!clear) continue;
        window.__s = s; window.__run = { sx, cz, side, wx };
        v.x = sx; v.z = cz; v.y = H.heightAt(sx, cz); v.h = Math.atan2(-side, 0); v.vx = -side * 24; v.vz = 0; v.vy = 0; H.CAM.h = v.h; v.health = v.maxHp;
        return { top: Math.round(s.top - s.y0), w: Math.round(s.x1 - s.x0), d: Math.round(s.z1 - s.z0) };
      }
    }
    return null;
  });
  console.log('target:', JSON.stringify(setup));
  const vs = () => page.evaluate(() => { const H = window.__havoc, s = window.__s, V = s.vox; return V ? JSON.stringify({ blocks: V.total, left: V.left, ground: V.ground, groundLeft: V.groundLeft, size: [V.sx, V.sy, V.sz].map(x => +x.toFixed(2)), colliders: [...V.cols.values()].reduce((a, b) => a + b.length, 0), floating: [...V.cols.values()].flat().filter(b => b.y0 != null).length, debris: H.RUB.active, state: s.state }) : 'not voxelised (state ' + s.state + ')'; });
  // ram the wall at ~90 km/h
  await page.keyboard.down('KeyW'); await page.waitForTimeout(4500); await page.keyboard.up('KeyW');
  console.log('after ramming:', await vs(), '| car', await page.evaluate(() => { const v = window.__havoc.G.player, s = window.__s, R = window.__run; return JSON.stringify({ kmh: Math.round(Math.abs(v.vf) * 3.6), hp: Math.round(v.health), pastTheWall: (v.x - R.wx) * R.side < 0, inside: v.x > s.x0 && v.x < s.x1 && v.z > s.z0 && v.z < s.z1 }); }));
  // look at the hole from outside
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => { const H = window.__havoc, R = window.__run, c = H.camera; document.getElementById('pause').hidden = true; document.getElementById('hud').hidden = true; c.position.set(R.wx + R.side * 13, 4, R.cz + 7); c.lookAt(R.wx, 2, R.cz); c.updateMatrixWorld(); });
  await page.waitForTimeout(700); await page.screenshot({ path: SP + '/test/vox-ram.png' });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.evaluate(() => { document.getElementById('hud').hidden = false; });
  // blast a hole low in the wall, twice, then try to drive through it
  await page.evaluate(() => { const H = window.__havoc, R = window.__run, s = window.__s; for (const dz of [-1.5, 1.5]) H.explode(R.wx + R.side * 0.5, s.y0 + 1.2, R.cz + dz, 2.2, 'hero', null, false); });
  await page.waitForTimeout(1500);
  console.log('after two blasts:', await vs());
  // can the car get inside now? reset it 15 m out and drive in
  await page.evaluate(() => { const H = window.__havoc, R = window.__run, v = H.G.player; v.x = R.wx + R.side * 15; v.z = R.cz; v.y = H.heightAt(v.x, v.z); v.h = Math.atan2(-R.side, 0); v.vx = -R.side * 10; v.vz = 0; H.CAM.h = v.h; v.wrecked = false; v.health = v.maxHp; });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(3500); await page.keyboard.up('KeyW');
  console.log('drove in:', await page.evaluate(() => { const v = window.__havoc.G.player, s = window.__s; return JSON.stringify({ inside: v.x > s.x0 && v.x < s.x1 && v.z > s.z0 && v.z < s.z1, x: Math.round(v.x), wall: Math.round(window.__run.wx) }); }));
  await page.screenshot({ path: SP + '/test/vox-inside.png' });
  // cut right through the building's ground floor: the rest should come down
  await page.evaluate(() => { const H = window.__havoc, s = window.__s; for (let x = s.x0; x <= s.x1; x += 3) for (const z of [s.z0, s.z1]) H.voxCarve(s, x, s.y0 + 1, z, 2.2, 3, false); for (let z = s.z0; z <= s.z1; z += 3) for (const x of [s.x0, s.x1]) H.voxCarve(s, x, s.y0 + 1, z, 2.2, 3, false); });
  await page.waitForTimeout(2500);
  console.log('ground floor cut:', await vs());
  await page.screenshot({ path: SP + '/test/vox-cut.png' });
  // Z clears every loose block
  await page.keyboard.press('KeyZ'); await page.waitForTimeout(300);
  console.log('after Z:', await page.evaluate(() => JSON.stringify({ debris: window.__havoc.RUB.active, feed: [...document.querySelectorAll('#feed .msg')].map(e => e.textContent).filter(t => /debris/i.test(t)).join(' | ') })));
  // the debris limit: set it to 50 and blast another building
  await page.evaluate(() => { const H = window.__havoc; H.settings.debris = 50; H.openSettings && 0; });
  await page.evaluate(() => { const H = window.__havoc; const el = document.createElement('div'); });
  await page.evaluate(() => { const H = window.__havoc; H.settings.debris = 50; });
  await page.evaluate(() => { const H = window.__havoc, v = H.G.player; const s = H.STR.list.filter(s => !s.state && s.kind === 'bldg' && s !== window.__s).sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z))[0]; window.__s2 = s; });
  await page.evaluate(() => { const H = window.__havoc; H.settings.debris = 50; });
  // apply the limit the way the settings slider does
  await page.evaluate(() => { const H = window.__havoc; const i = document.createElement('input'); });
  await page.evaluate(() => { window.__havoc.settings.debris = 50; });
  await page.evaluate(() => { const H = window.__havoc; if (H.resizeRubble) H.resizeRubble(); });
  await page.evaluate(() => { const H = window.__havoc, s = window.__s2; for (let k = 0; k < 6; k++) H.explode((s.x0 + s.x1) / 2 + (k - 3) * 2, s.y0 + 2, s.z0, 3, 'hero', null, false); });
  await page.waitForTimeout(800);
  console.log('limit 50:', await page.evaluate(() => JSON.stringify({ active: window.__havoc.RUB.active, pool: window.__havoc.RUB.N })));
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
