// ramp clipping: drive up and over every kind of Testing Zone ramp at several speeds, both ways, and measure how far the drawn
// wheels sink below the ramp surface (and whether the car ever ends up inside a ramp)
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 900, height: 540 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'test', quality: 'low', police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="test"]'); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  // drive the car by stepping the game ourselves at 60 fps, holding the throttle, and sample the drawn wheels each frame
  const res = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), v = H.G.player, out = [], process_dbg = true;
    const T = new H.camera.position.constructor();
    const ride = (label, x, z, h, kmh, secs) => {
      v.x = x; v.z = z; v.y = H.heightAt(x, z); v.h = h; const s = kmh / 3.6; v.vx = Math.sin(h) * s; v.vz = Math.cos(h) * s; v.vy = 0; v.av = 0; v.onGround = true; v.tumble = v.flipped = false; v.pit = v.roll = v.pitV = v.rollV = 0; v.health = v.maxHp; v.wrecked = false; v.ry = v.y; v.ghF = null;
      v.syncModel(0);
      let worst = 0, inside = 0, peak = 0, wx = null;
      for (let f = 0; f < secs * 60; f++) { const warm = f < 25;
        v.input.throttle = 1; v.input.brake = 0; v.input.steer = 0; v.input.hand = 0; v.input.nitro = 0; v.input.park = 0;
        H.stepVehicle(v, 1 / 120); H.collideStatic(v); H.stepVehicle(v, 1 / 120); H.collideStatic(v);
        v.syncModel(1 / 60); v.obj.updateMatrixWorld(true);
        const gh = H.heightAt(v.x, v.z); if (gh - v.y > 0.3) inside = Math.max(inside, gh - v.y);
        peak = Math.max(peak, v.y);
        if (!warm && !v.tumble && !v.flipped && !v.sunk && !(W.waters && H.heightAt(v.x, v.z) < -0.5)) for (const w of v.model.wheels) { w.spin.getWorldPosition(T); const sink = H.heightAt(T.x, T.z) - (T.y - v.wr); if (sink > worst) { worst = sink; wx = [+T.x.toFixed(1), +T.z.toFixed(1), Math.round(Math.hypot(v.vx, v.vz) * 3.6)]; if (process_dbg) wx.push({ f, gnd: v.onGround, tum: v.tumble, x: +v.x.toFixed(2), y: +v.y.toFixed(2), gh: +gh.toFixed(2), wy: +T.y.toFixed(2), gw: +H.heightAt(T.x, T.z).toFixed(2), pitch: +v.pitch.toFixed(3), pit: +v.pit.toFixed(3), bank: +(v.bank||0).toFixed(3), lift: +(v.lift||0).toFixed(2), ry: +v.ry.toFixed(2), vx: +v.vx.toFixed(1), vy: +v.vy.toFixed(1), h: +v.h.toFixed(2) }); } }
        if (v.wrecked) break;
      }
      out.push(label.padEnd(34) + ' wheel sink ' + worst.toFixed(2) + ' m ' + JSON.stringify(wx) + ' | body inside ramp ' + inside.toFixed(2) + ' | peak y ' + peak.toFixed(1) + ' | end x ' + v.x.toFixed(0) + ' z ' + v.z.toFixed(0) + (v.tumble ? ' TUMBLE' : '') + (v.flipped ? ' FLIPPED' : ''));
    };
    const kick = W.shapes.filter(s => s.kind === 'kicker').sort((a, b) => b.len - a.len);
    for (const s of kick.slice(0, 4)) for (const kmh of [40, 90, 150]) {
      ride(`kicker len ${s.len.toFixed(0)} fwd ${kmh}`, s.x - s.dx * 25, s.z - s.dz * 25, Math.atan2(s.dx, s.dz), kmh, 3);
      ride(`kicker len ${s.len.toFixed(0)} back ${kmh}`, s.x + s.dx * (s.len + 25), s.z + s.dz * (s.len + 25), Math.atan2(-s.dx, -s.dz), kmh, 3);
    }
    for (const s of W.shapes.filter(s => s.kind === 'table')) for (const kmh of [50, 110]) ride(`table ${s.len} ${kmh}`, s.x - s.dx * 20, s.z - s.dz * 20, Math.atan2(s.dx, s.dz), kmh, 3);
    const mega = W.shapes.filter(s => s.kind === 'mega')[0]; ride('mega ramp climb 120', mega.x - 10, mega.z, Math.PI / 2, 120, 6);
    const pipe = W.shapes.find(s => s.kind === 'pipe'); if (pipe) ride('half-pipe across 60', pipe.x + pipe.dx * 40 - pipe.dz * -14, pipe.z + pipe.dz * 40 + pipe.dx * -14, Math.atan2(-pipe.dz, pipe.dx), 60, 2.5);
    return out;
  });
  console.log(res.join('\n'));
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
