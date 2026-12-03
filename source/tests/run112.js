// pug bombs ride along: pick one up, F next to a car gets you in with it (it sits on the roof),
// Q throws it from the moving car (it carries the car's speed and doesn't go off on your own car), F on foot still puts it down
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'sand';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__havoc.settings.damage = 'arcade'; });
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  // out of the car, pugs fall next to us
  await page.evaluate(() => { const H = window.__havoc, v = H.G.player; v.vx = v.vz = 0; H.toggleVehicle(); });
  await page.waitForTimeout(1500);
  const car = await page.evaluate(() => { const H = window.__havoc; return H.G.onFoot && H.HERO.p ? { x: H.HERO.p.x, z: H.HERO.p.z } : null; });
  check(!!car, 'got out of the car');
  await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; H.pugRain(3, { x: p.x + 6, y: p.y, z: p.z + 6 }); });
  await page.waitForTimeout(5000);
  // walk up to one (teleport next to it) and pick it up
  const picked = await page.evaluate(() => {
    const H = window.__havoc, p = H.HERO.p, r = H.PUG.rain.find(q => !q.thrown); if (!r) return 'no pug';
    r.x = p.x + 0.8; r.z = p.z; r.y = p.y; r.vx = r.vy = r.vz = 0; const ok = H.pugToggle(); return ok && !!H.PUG.held ? true : JSON.stringify({ ok, near: !!H.pugNear(), py: p.y, ry: r.y });
  });
  check(picked === true, 'picked up a pug: ' + picked);
  // back to the car: F gets in with it
  await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p, v = H.VEH.list.find(q => q.kind === 'player') || H.VEH.list[0]; p.x = v.x + Math.cos(v.h) * 2.2; p.z = v.z - Math.sin(v.h) * 2.2; p.y = H.heightAt(p.x, p.z); });
  await page.waitForTimeout(300);
  console.log('before F:', await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; return JSON.stringify({ held: !!H.PUG.held, onFoot: H.G.onFoot, rag: !!p.rag, active: p.active, swim: !!H.HERO.swim, chute: !!H.HERO.chute }); }));
  const prompt1 = await page.evaluate(() => document.querySelector('#prompt').textContent);
  await page.keyboard.press('KeyF');
  for (let i = 0; i < 30; i++) { if (await page.evaluate(() => !window.__havoc.G.onFoot)) break; await page.waitForTimeout(200); }
  await page.waitForTimeout(800);
  const ride = await page.evaluate(() => {
    const H = window.__havoc, r = H.PUG.held, v = H.G.player;
    if (!r || !v) return { held: !!r, inCar: !!v };
    const wp = r.m.getWorldPosition(new H.camera.position.constructor());
    return { held: true, inCar: !H.G.onFoot, onCar: r.m.parent === v.model.inner, above: +(wp.y - v.y).toFixed(2), off: +Math.hypot(wp.x - v.x, wp.z - v.z).toFixed(2), prompt: document.querySelector('#prompt').textContent };
  });
  check(ride.held && ride.inCar && ride.onCar && ride.above > 0.6 && ride.off < 2.5, 'F next to the car: in, with the pug on the roof ' + JSON.stringify({ prompt1, ...ride }));
  // drive off, it stays put
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
  const still = await page.evaluate(() => { const H = window.__havoc, r = H.PUG.held, v = H.G.player; return { held: !!r, kmh: Math.round(Math.hypot(v.vx, v.vz) * 3.6), dist: r ? +Math.hypot(r.x - v.x, r.z - v.z).toFixed(2) : null }; });
  check(still.held && still.dist < 2.5, 'still riding along while driving ' + JSON.stringify(still));
  await page.screenshot({ path: SP + `/test/pug-roof-${MAP}.png` });
  // throw it at speed
  const thr = await page.evaluate(() => {
    const H = window.__havoc, v = H.G.player, r = H.PUG.held; v.vx = Math.sin(v.h) * 25; v.vz = Math.cos(v.h) * 25; H.PUG.lastBlast = null;
    H.throwPugCar(false);
    return { thrown: r.thrown, held: !!H.PUG.held, parentIsScene: r.m.parent === H.scene || r.m.parent.type === 'Scene', along: +((r.vx * Math.sin(v.h) + r.vz * Math.cos(v.h))).toFixed(1), x0: v.x, z0: v.z };
  });
  check(thr.thrown && !thr.held && thr.parentIsScene && thr.along > 30, 'Q throws it off the roof, with the car\'s speed ' + JSON.stringify(thr));
  let blast = null;
  for (let i = 0; i < 30 && !blast; i++) { await page.waitForTimeout(250); blast = await page.evaluate(() => window.__havoc.PUG.lastBlast); }
  check(!!blast && Math.hypot(blast.x - thr.x0, blast.z - thr.z0) > 12, 'it goes off away from the car ' + JSON.stringify(blast && { d: Math.round(Math.hypot(blast.x - thr.x0, blast.z - thr.z0)) }));
  // the keyboard path: Q in the car
  await page.waitForTimeout(3000);
  const q = await page.evaluate(() => {
    const H = window.__havoc; if (H.G.onFoot || !H.G.player || H.G.down) return 'not in a car';
    const p = H.G.player; H.pugRain(1, { x: p.x, y: p.y, z: p.z }); const r = H.PUG.rain[H.PUG.rain.length - 1]; r.vx = r.vy = r.vz = 0; r.held = true; H.PUG.held = r; return 'ok';
  });
  if (q === 'ok') {
    await page.waitForTimeout(400);
    await page.keyboard.down('KeyQ'); await page.waitForTimeout(300); await page.keyboard.up('KeyQ');
    const r = await page.evaluate(() => ({ held: !!window.__havoc.PUG.held, flying: window.__havoc.PUG.rain.some(q => q.thrown) || !!window.__havoc.PUG.lastBlast }));
    check(!r.held && r.flying, 'the Q key throws it from the car ' + JSON.stringify(r));
  } else check(false, 'Q test: ' + q);
  await page.waitForTimeout(3000);
  // on foot, F away from cars still puts it down
  const down = await page.evaluate(() => {
    const H = window.__havoc; if (H.G.player) { H.G.player.vx = H.G.player.vz = 0; } if (!H.G.onFoot) H.toggleVehicle(); return true;
  });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => { const H = window.__havoc; return H.G.onFoot && H.HERO.p && !H.HERO.p.rag; })) break; await page.waitForTimeout(250); }
  const putDown = await page.evaluate(() => {
    const H = window.__havoc, p = H.HERO.p; if (!H.G.onFoot || !p) return 'not on foot';
    // stand well away from any car
    p.x += 40; p.y = H.heightAt(p.x, p.z);
    H.pugRain(1, { x: p.x, y: p.y, z: p.z }); const r = H.PUG.rain[H.PUG.rain.length - 1]; r.vx = r.vy = r.vz = 0; r.x = p.x + 0.5; r.z = p.z; r.y = p.y; H.PUG.held = null;
    const got = H.pugToggle(); const after = H.pugToggle(); return { got, putDown: after, held: !!H.PUG.held, down: H.G.down, rag: !!p.rag, active: p.active, near: !!H.pugNear(), enter: !!H.HERO.enter };
  });
  check(putDown.got && putDown.putDown && !putDown.held, 'F on foot away from cars puts it down ' + JSON.stringify(putDown));
  await page.waitForTimeout(1000);
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
