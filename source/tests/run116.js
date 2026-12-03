// AC-130: N calls it in, it arrives and circles, the sight comes up (black and white, the car parked), clicks fire
// shells down at what's under the cursor, every gun does its job, Q / E change gun, N leaves and re-enters the sight,
// the nuke flattens the block (once a sortie), and it goes home when its time is up
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'nyc';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear', voxel: 1, gore: 'low' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__havoc.settings.damage = 'arcade'; });
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  const st = () => page.evaluate(() => { const H = window.__havoc, A = H.AC; return { state: A.state, view: A.view, w: A.w, left: Math.round(A.left), cool: Math.round(A.cool), y: Math.round(A.y), shells: A.shells.length, filter: H.renderer ? H.renderer.domElement.style.filter : document.querySelector('canvas').style.filter, hud: !document.querySelector('#acHud').hidden, camY: Math.round(H.camera.position.y) }; });
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const waitGame = async (sec, maxMs) => { const g0 = await gt(), t0 = Date.now(); while (Date.now() - t0 < (maxMs || 90000)) { await page.waitForTimeout(250); if (await gt() - g0 >= sec) return true; } return false; };
  // N calls it in
  await page.keyboard.press('KeyN');
  const s0 = await st();
  check(s0.state === 'inbound' && !s0.view, 'N: the gunship is on its way ' + JSON.stringify(s0));
  await page.screenshot({ path: SP + `/test/ac-inbound-${MAP}.png` });
  let s1 = null; for (let i = 0; i < 80; i++) { await page.waitForTimeout(500); s1 = await st(); if (s1.state === 'station') break; }
  await page.waitForTimeout(1500); s1 = await st();
  check(s1.state === 'station' && s1.view && s1.hud && /grayscale/.test(s1.filter) && s1.camY > 120, 'on station: the sight comes up, black and white, from high above ' + JSON.stringify(s1));
  // the car stays put while you're in the sight, and WASD moves the view instead
  const before = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { x: v.x, z: v.z, ax: H.AC.ax, az: H.AC.az }; });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { x: v.x, z: v.z, ax: H.AC.ax, az: H.AC.az, kmh: Math.round(v.speed * 3.6) }; });
  check(Math.hypot(after.x - before.x, after.z - before.z) < 1 && Math.hypot(after.ax - before.ax, after.az - before.az) > 5, 'W moves the view, not the car ' + JSON.stringify({ car: +Math.hypot(after.x - before.x, after.z - before.z).toFixed(2), view: +Math.hypot(after.ax - before.ax, after.az - before.az).toFixed(1) }));
  await page.screenshot({ path: SP + `/test/ac-sight-${MAP}.png` });
  // Q / E change gun
  await page.keyboard.press('KeyE'); const wE = (await st()).w; await page.keyboard.press('KeyE'); await page.keyboard.press('KeyQ'); const wQ = (await st()).w;
  check(wE === 1 && wQ === 1, 'E / Q step through the guns ' + JSON.stringify({ wE, wQ }));
  // a click fires at what's under the cursor
  await page.evaluate(() => window.__havoc.acPick(2));
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.up();
  // where it's going should be under the cursor (the middle of the 1000x600 view)
  const shot = await page.evaluate(() => { const H = window.__havoc, A = H.AC, s = A.shells[0]; if (!s) return { shells: 0 }; const v = new H.camera.position.constructor(s.x, s.y, s.z).project(H.camera); return { shells: A.shells.length, rel: +A.rel[2].toFixed(1), scr: [Math.round((v.x + 1) * 500), Math.round((1 - v.y) * 300)] }; });
  check(shot.shells === 1 && shot.rel > 2 && Math.hypot(shot.scr[0] - 500, shot.scr[1] - 300) < 30, 'a click sends a 105 mm shell to the spot under the cursor ' + JSON.stringify(shot));
  // move the sight well away from the car (shells near you hurt you too), then each gun on a building there
  await page.evaluate(() => { const H = window.__havoc, A = H.AC, v = H.G.player; A.ax = v.x + 120; A.az = v.z + 40; A.cx = A.ax; A.cz = A.az; });
  await waitGame(0.5);
  const tgt = await page.evaluate(() => {
    const H = window.__havoc, A = H.AC;
    const L = H.STR.list.filter(s => s.kind === 'bldg' && !s.state && s.top - s.y0 > 8).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - A.ax, (a.z0 + a.z1) / 2 - A.az) - Math.hypot((b.x0 + b.x1) / 2 - A.ax, (b.z0 + b.z1) / 2 - A.az));
    return L.slice(0, 3).map(s => ({ i: H.STR.list.indexOf(s), x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, top: s.top }));
  });
  const fireAt = (w, t, n) => page.evaluate(([w, t, n]) => { const H = window.__havoc, A = H.AC; H.acPick(w); let k = 0; for (let i = 0; i < n; i++) { A.rel[w] = 0; if (H.acFireAt(t.x + i * 0.7, t.top, t.z)) k++; } return k; }, [w, t, n]);
  const cells = t => page.evaluate(t => { const s = window.__havoc.STR.list[t.i]; return s.vox ? s.vox.left + '/' + s.vox.total : (s.state ? 'down' : 'whole'); }, t);
  const n25 = await fireAt(0, tgt[0], 8); await waitGame(2);
  const c25 = await cells(tgt[0]);
  check(n25 === 8 && /\//.test(c25) && +c25.split('/')[0] < +c25.split('/')[1], '25 mm: a burst chews into the roof ' + JSON.stringify({ n25, c25 }));
  const t2 = tgt[1] || tgt[0];   // the Testing Zone only has one big enough
  await fireAt(3, t2, 1); await waitGame(2.5);
  const c240 = await cells(t2);
  check(c240 === 'down' || (/\//.test(c240) && +c240.split('/')[0] < +c240.split('/')[1] - 60), '240 mm: a big hole ' + JSON.stringify(c240));
  // napalm in a crowd
  const crowd = await page.evaluate(() => { const H = window.__havoc, A = H.AC, x = A.ax + 6, z = A.az + 6, g = H.heightAt(x, z), out = []; for (let k = 0; k < 6; k++) { const p = H.spawnPedAt ? H.spawnPedAt(x + (k % 3) * 1.5, z + Math.floor(k / 3) * 1.5, 'civ') : null; if (p) out.push(p.slot); } return { slots: out, x, z, y: g }; });
  await page.evaluate(c => { const H = window.__havoc; H.acPick(4); H.AC.rel[4] = 0; H.acFireAt(c.x, c.y, c.z); }, crowd);
  await waitGame(6);
  const burnt = await page.evaluate(c => ({ burns: window.__havoc.AC.burns.length, dead: c.slots.filter(i => window.__havoc.PED.list[i].dead).length, of: c.slots.length }), crowd);
  check(burnt.burns === 1 && burnt.of > 0 && burnt.dead >= Math.ceil(burnt.of / 2), 'napalm: the fire burns on and the people in it die ' + JSON.stringify(burnt));
  await page.screenshot({ path: SP + `/test/ac-napalm-${MAP}.png` });
  // N leaves the sight (the plane is still up there), N goes back in
  await page.keyboard.press('KeyN'); const off = await st(); await page.waitForTimeout(800);
  await page.screenshot({ path: SP + `/test/ac-ground-${MAP}.png` });
  const plane = await page.evaluate(() => { const H = window.__havoc, A = H.AC, v = H.G.player; return { visible: !!(A.model && A.model.visible), alt: Math.round(A.y - H.heightAt(A.x, A.z)), dist: Math.round(Math.hypot(A.x - A.cx, A.z - A.cz)) }; });
  await page.keyboard.press('KeyN'); const on = await st();
  check(!off.view && off.filter === '' && !off.hud && plane.visible && plane.alt > 120 && on.view, 'N out of the sight and back in; from the ground you see it circling ' + JSON.stringify({ off: off.view, plane, on: on.view }));
  // the nuke, well away from you: the block goes, and it's once a sortie
  const nk = await page.evaluate(() => {
    const H = window.__havoc, A = H.AC, P = H.G.player, W = H.getW();
    // somewhere with buildings, 250 m or more from the car
    const L = H.STR.list.filter(s => s.kind === 'bldg' && !s.state && Math.hypot((s.x0 + s.x1) / 2 - P.x, (s.z0 + s.z1) / 2 - P.z) > 250);
    const s = L[0]; if (!s) return null; const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
    const near = H.STR.list.filter(q => !q.state && Math.hypot((q.x0 + q.x1) / 2 - x, (q.z0 + q.z1) / 2 - z) < 60).map(q => H.STR.list.indexOf(q));
    H.acPick(5); A.rel[5] = 0; const ok = H.acFireAt(x, s.top, z); A.rel[5] = 0; const again = H.acFireAt(x, s.top, z);
    return { ok, again, near, x, z };
  });
  await waitGame(5);
  const after2 = nk && await page.evaluate(n => { const H = window.__havoc; return { down: n.near.filter(i => H.STR.list[i].state).length, of: n.near.length, nuked: H.AC.nuked, carOk: !H.G.player.wrecked, down2: H.G.down, hp: Math.round(H.G.player.health) }; }, nk);
  check(nk && nk.ok && !nk.again && after2.of > 0 && after2.down >= Math.ceil(after2.of * 0.7) && after2.carOk && !after2.down2, 'the nuke flattens the block, once a sortie, and you (far away) are fine ' + JSON.stringify({ ok: nk && nk.ok, again: nk && nk.again, ...after2 }));
  await page.screenshot({ path: SP + `/test/ac-nuke-${MAP}.png` });
  // out of time: it leaves, then it needs to rearm
  await page.evaluate(() => { window.__havoc.AC.left = 0.3; });
  let s3 = null; for (let i = 0; i < 240; i++) { await page.waitForTimeout(500); s3 = await st(); if (!s3.state) break; }
  await page.keyboard.press('KeyN'); const s4 = await st(); const fd = await page.evaluate(() => document.querySelector('#feed') ? document.querySelector('#feed').textContent.slice(0, 160) : '');
  check(!s3.state && !s3.view && s3.cool > 0 && !s4.state && /rearm/i.test(fd), 'out of time: it flies home and has to rearm ' + JSON.stringify({ s3, s4: s4.state, fd }));
  // driving again works
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
  const drive = await page.evaluate(() => Math.round(window.__havoc.G.player.speed * 3.6));
  check(drive > 5, 'back to driving ' + drive + ' km/h');
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
