// BeamNG-style wrap: drive into a tree at 110 km/h and into a lamp post; the body folds round them
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'perth';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', police: 'off', time: 'day', weather: 'clear', damage: 'realistic' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  const crash = async (kind, label) => {
    const r = await page.evaluate(kind => {
      const H = window.__havoc, W = H.getW(), v = H.G.player;
      let tx, tz;
      if (kind === 'tree') { const b = W.boxes.filter(b => b.kind === 'tree' && b.x1 - b.x0 < 1.8).sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z))[0]; if (!b) return null; tx = (b.x0 + b.x1) / 2; tz = (b.z0 + b.z1) / 2; }
      else { const p = W.props.filter(p => p.type === 'lamp' && p.st === 0).sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z))[0]; if (!p) return null; tx = p.x; tz = p.z; }
      // come at it from whichever side is clear, 25 m out, already doing 110 km/h, aimed a little off-centre
      let best = null;
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, sx = tx + Math.cos(a) * 14, sz = tz + Math.sin(a) * 14; let clear = true; for (let d = 2; d < 14 && clear; d += 1) { const x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d; for (const b of W.boxes) if (x > b.x0 - 1.2 && x < b.x1 + 1.2 && z > b.z0 - 1.2 && z < b.z1 + 1.2) { clear = false; break; } } if (clear) { best = [sx, sz]; break; } }
      if (!best) return 'no clear approach';
      v.x = best[0]; v.z = best[1]; v.y = H.heightAt(v.x, v.z); v.h = Math.atan2(tx - v.x, tz - v.z); const sp = 110 / 3.6; v.vx = Math.sin(v.h) * sp; v.vz = Math.cos(v.h) * sp; v.vy = 0; v.av = 0; v.onGround = true; v.health = v.maxHp; H.CAM.h = v.h;
      window.__tgt = [tx, tz];
      return { at: [Math.round(tx), Math.round(tz)] };
    }, kind);
    await page.keyboard.down("KeyW"); await page.waitForTimeout(4000); await page.keyboard.up('KeyW');
    const res = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; let maxD = 0, n = 0; for (const m of v.model.deformables) { const o = m.userData.orig; if (!o) continue; const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const d = Math.hypot(a[i] - o[i], a[i + 1] - o[i + 1], a[i + 2] - o[i + 2]); if (d > maxD) maxD = d; if (d > 0.3) n++; } } return { wrapped: !!v.wrapped, maxDent: +maxD.toFixed(2), vertsMovedOver30cm: n, hp: Math.round(v.health), kmh: Math.round(Math.abs(v.vf) * 3.6) }; });
    console.log(label, JSON.stringify(r), '->', JSON.stringify(res));
    // freeze the game and put the camera in front of the crumpled end
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.evaluate(() => { const H = window.__havoc, v = H.G.player, c = H.camera; document.getElementById('pause').hidden = true; document.getElementById('hud').hidden = true; const fx = Math.sin(v.h), fz = Math.cos(v.h), rx = -fz, rz = fx; c.position.set(v.x + fx * 6.5 + rx * 3.5, v.y + 2.6, v.z + fz * 6.5 + rz * 3.5); c.lookAt(v.x + fx * 1.2, v.y + 0.6, v.z + fz * 1.2); c.updateMatrixWorld(); });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SP}/test/wrap-${kind}.png` });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.evaluate(() => { document.getElementById('hud').hidden = false; });
  };
  await crash('tree', 'tree at 110 km/h:');
  // a fresh car for the lamp post
  await page.evaluate(() => { const H = window.__havoc; H.resetPlayerCar && H.resetPlayerCar(); });
  await page.evaluate(() => { const H = window.__havoc; if (H.G.onFoot) return; const v = H.G.player; v.wrapped = false; for (const m of v.model.deformables) { const o = m.userData.orig; if (!o) continue; m.geometry.attributes.position.array.set(o); m.geometry.attributes.position.needsUpdate = true; } });
  await crash('lamp', 'lamp post at 110 km/h:');
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
