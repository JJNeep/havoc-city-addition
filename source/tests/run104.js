// the new Testing Zone: smaller map, kickers from both sides, ramp faces you hit instead of clipping into, bowling, crash wall, long jump, half-pipe
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'test', quality: 'medium', police: 'off', time: 'day', weather: 'clear', debris: 800 }); });
  await page.click('.mapcard[data-map="test"]'); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  console.log('map:', await page.evaluate(() => { const W = window.__havoc.getW(); return JSON.stringify({ bounds: W.bounds, shapes: W.shapes.length, pins: W.tz.pins.length, pois: W.tz.pois.length, wall: !!(window.__havoc.TZ.wall && window.__havoc.TZ.wall.vox) }); }));
  // put the car somewhere, pointing somewhere, at a speed, and keep the throttle on
  const run = async (label, setup, ms, report) => {
    for (let i = 0; i < 60; i++) { const st = await page.evaluate(() => { const H = window.__havoc; return { car: !!H.G.player && !H.G.onFoot, down: H.G.down }; }); if (st.car && !st.down) break; if (i === 0) console.log('   (waiting for a car:', JSON.stringify(st), ')'); await page.waitForTimeout(500); }
    await page.evaluate(setup);
    let peak = -1e9, trace = [];
    await page.keyboard.down('KeyW');
    for (let t = 0; t < ms; t += 200) { await page.waitForTimeout(200); const r = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return v ? [v.x, v.y - H.heightAt(v.x, v.z), v.y, v.onGround ? 1 : 0, Math.hypot(v.vx, v.vz)] : null; }); if (r) { peak = Math.max(peak, r[2]); trace.push(r); } }
    await page.keyboard.up('KeyW');
    await page.evaluate(() => 0);
    console.log(label.padEnd(28), await page.evaluate(report).catch(e => 'n/a: ' + e.message.slice(0, 60)), '| peak y', peak.toFixed(1), '| lowest clearance', Math.min(...trace.map(r => r[1])).toFixed(2), '| car', await page.evaluate(() => { const H = window.__havoc; return H.G.player ? 'yes' : 'none, onFoot ' + H.G.onFoot + ' down ' + H.G.down; }));
    return trace;
  };
  const place = (x, z, h, kmh) => `(() => { const H = window.__havoc, v = H.G.player; v.x = ${x}; v.z = ${z}; v.y = H.heightAt(v.x, v.z); v.h = ${h}; const s = ${kmh} / 3.6; v.vx = Math.sin(v.h) * s; v.vz = Math.cos(v.h) * s; v.vy = 0; v.av = 0; v.onGround = true; v.tumble = false; v.flipped = false; v.pit = v.roll = 0; v.health = v.maxHp; v.wrecked = false; H.CAM.h = v.h; })()`;
  // 1. the big kicker in the ramp row, ridden backwards: up its back slope and off the top
  const k3 = await page.evaluate(() => { const W = window.__havoc.getW(); const s = W.shapes.filter(s => s.kind === 'kicker' && Math.abs(s.z + 70) < 1).sort((a, b) => b.len - a.len)[0]; return { x0: s.x, len: s.len }; });
  await run('kicker from behind', place(k3.x0 + k3.len + 25, -70, -Math.PI / 2, 75), 2600, () => { const v = window.__havoc.G.player; return JSON.stringify({ x: Math.round(v.x), hp: Math.round(v.health) }); });
  // 2. straight into the cliff face of the gap-jump landing ramp, slowly: you hit it, you don't end up on top
  const land = await page.evaluate(() => { const W = window.__havoc.getW(); const s = W.shapes.filter(s => s.kind === 'land' && Math.abs(s.z + 70) < 1).sort((a, b) => a.x - b.x)[0]; return { x: s.x }; });
  const tr = await run('into a ramp face at 30 km/h', place(land.x - 10, -70, Math.PI / 2, 30), 2200, () => { const v = window.__havoc.G.player; return JSON.stringify({ x: +v.x.toFixed(1), face: 0, onTop: v.y > 2 }); });
  console.log('   face at x', land.x.toFixed(1), '| furthest x reached', Math.max(...tr.map(r => r[0])).toFixed(1));
  // 3. bowling: down the lane at 70 km/h
  await run('bowling', place(-70, -120, -Math.PI / 2, 70), 4500, () => { const H = window.__havoc; return JSON.stringify({ down: H.getW().tz.pins.filter(p => p.st !== 0).length }); });
  await page.waitForTimeout(2500);
  console.log('   banner:', await page.evaluate(() => document.getElementById('mbTitle').textContent + ' ' + document.getElementById('mbSub').textContent), '| style', await page.evaluate(() => window.__havoc.STY.pts));
  await page.screenshot({ path: SP + '/test/tz-bowling.png' });
  // 4. crash wall at the end of the slalom lane
  const w0 = await page.evaluate(() => window.__havoc.TZ.wall.vox.left);
  await run('crash wall', place(400, -40, Math.PI / 2, 90), 2200, () => { const H = window.__havoc, w = H.TZ.wall; return JSON.stringify({ left: w.vox ? w.vox.left : 'gone', x: Math.round(H.G.player.x), kmh: Math.round(Math.hypot(H.G.player.vx, H.G.player.vz) * 3.6) }); });
  console.log('   blocks before', w0);
  await page.screenshot({ path: SP + '/test/tz-wall.png' });
  // 5. long jump at 110 km/h
  await run('long jump', place(-10, -225, Math.PI / 2, 110), 6500, () => { const H = window.__havoc; return JSON.stringify({ best: H.TZ.longBest ? +H.TZ.longBest.toFixed(1) : null, banner: document.getElementById('mbTitle').textContent }); });
  // 6. half-pipe: across it, up the far wall
  await run('half-pipe', place(280, -150, Math.atan2(0.6, 0.8), 50), 3000, () => { const v = window.__havoc.G.player; return JSON.stringify({ z: Math.round(v.z), hp: Math.round(v.health) }); });
  // 7. car jump at 125 km/h from the boost pad side
  await run('car jump', place(60, 115, -Math.PI / 2, 125), 4500, () => { const v = window.__havoc.G.player; return JSON.stringify({ x: Math.round(v.x), hp: Math.round(v.health), pops: [...document.querySelectorAll('#styPops .stypop')].map(e => e.textContent).join(' / ') }); });
  // the wall rebuilds once you're far away
  await page.evaluate(() => { const H = window.__havoc, v = H.G.player; v.x = -200; v.z = 0; v.vx = v.vz = 0; });
  await page.waitForTimeout(2500);
  console.log('wall rebuilt:', await page.evaluate(() => { const w = window.__havoc.TZ.wall; return JSON.stringify({ left: w.vox && w.vox.left, total: w.vox && w.vox.total, state: w.state }); }));
  // overview from high above the hub
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => { const H = window.__havoc, c = H.camera; document.getElementById('pause').hidden = true; document.getElementById('hud').hidden = true; c.position.set(-60, 230, 330); c.lookAt(-40, 0, -20); c.updateMatrixWorld(); });
  await page.waitForTimeout(900); await page.screenshot({ path: SP + '/test/tz-overview.png' });
  await page.evaluate(() => { const H = window.__havoc, c = H.camera; c.position.set(-60, 40, -60); c.lookAt(-60, 0, -120); c.updateMatrixWorld(); });
  await page.waitForTimeout(700); await page.screenshot({ path: SP + '/test/tz-hub.png' });
  console.log('errors', errs.length, errs.slice(0, 5).join('\n'));
  await browser.close();
})();
