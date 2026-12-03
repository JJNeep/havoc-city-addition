// breakables: trees, crates, containers and the farm water tanks give way to a fast car, not a slow one;
// trees fall over; blasts break them; no errors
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
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear', debris: 1500, voxel: 1 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__havoc.settings.damage = 'arcade'; });
  const survey = await page.evaluate(() => {
    const H = window.__havoc, c = {};
    for (const b of H.BRK.list) { const k = b.brk.tree ? 'tree:' + b.brk.tree.type : b.kind; c[k] = (c[k] || 0) + 1; }
    return c;
  });
  console.log(MAP, 'breakables:', JSON.stringify(survey));
  // one target of each sort, with 9 m of clear ground in front of one face
  const targets = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), seen = {}, out = [], tmp = [];
    for (const b of H.BRK.list) {
      const k = b.brk.tree ? 'tree:' + b.brk.tree.type : b.kind; if ((seen[k] || 0) >= 2) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ex = dx ? (dx > 0 ? b.x1 : b.x0) : cx, ez = dz ? (dz > 0 ? b.z1 : b.z0) : cz;
        let ok = Math.abs(H.heightAt(ex + dx * 6, ez + dz * 6) - H.heightAt(cx, cz)) < 0.4;
        for (let d = 1.2; d < 10 && ok; d += 0.8) { const x = ex + dx * d, z = ez + dz * d; W.boxGrid.query(x - 1.4, z - 1.4, x + 1.4, z + 1.4, tmp); if (tmp.some(q => q !== b && !q.gone && q.h > H.heightAt(x, z) + 0.2 && x + 1.4 > q.x0 && x - 1.4 < q.x1 && z + 1.4 > q.z0 && z - 1.4 < q.z1)) ok = false; }
        if (ok) { seen[k] = (seen[k] || 0) + 1; out.push({ i: b.brk.i, k, tough: +b.brk.tough.toFixed(1), x: ex + dx * 7, z: ez + dz * 7, h: Math.atan2(-dx, -dz) }); break; }
      }
    }
    return out;
  });
  console.log('targets:', targets.length, JSON.stringify(targets.map(t => t.k + ' ' + t.tough)));
  const ram = (t, ms) => page.evaluate(([t, ms]) => {
    const H = window.__havoc, v = H.G.player, b = H.BRK.list[t.i];
    v.x = t.x; v.z = t.z; v.y = H.heightAt(v.x, v.z); v.h = t.h; v.vx = Math.sin(v.h) * ms; v.vz = Math.cos(v.h) * ms; v.vy = 0; v.av = 0; v.health = v.st.hp; v.hitCd = 0; v.wdmg = [0, 0, 0, 0]; v.lostCount = 0; v.wlost = [false, false, false, false]; v.engineDmg = 0; const lost0 = 0;   // a fresh car each time (the physics side of it)
    let first = null;
    let stop = null; const tmp = [];
    for (let s = 0; s < 150; s++) {
      const sp0 = Math.hypot(v.vx, v.vz); H.stepVehicle(v, 1 / 120); const sp1 = Math.hypot(v.vx, v.vz); H.collideStatic(v); const sp2 = Math.hypot(v.vx, v.vz);
      if (b.gone && first == null) first = s;
      if (stop != null && !stop.next && (sp2 < sp1 - 2 || sp1 < sp0 - 2)) { H.getW().boxGrid.query(v.x - 3, v.z - 3, v.x + 3, v.z + 3, tmp); stop.next = s + ' ' + tmp.filter(q => !q.gone && v.x + 3 > q.x0 && v.x - 3 < q.x1 && v.z + 3 > q.z0 && v.z - 3 < q.z1).map(q => q.kind + (q.brk ? 'B' + q.brk.tough.toFixed(0) : '') + (q.struct ? 'S' : '') + '[' + [q.x1 - q.x0, q.z1 - q.z0, q.h].map(n => n.toFixed(1)) + ']').join(','); }
      if (stop == null && (sp2 < sp1 - 2 || sp1 < sp0 - 2)) { H.getW().boxGrid.query(v.x - 3, v.z - 3, v.x + 3, v.z + 3, tmp); stop = { s, sp: [sp0, sp1, sp2].map(n => +n.toFixed(1)), y: +v.y.toFixed(2), near: tmp.filter(q => !q.gone && v.x + 3 > q.x0 && v.x - 3 < q.x1 && v.z + 3 > q.z0 && v.z - 3 < q.z1).map(q => (q === b ? '*' : '') + q.kind + (q.brk ? 'B' : '') + (q.struct ? 'S' : '')).join(',') }; }
      if (first != null && s > first + 20) break;
    }
    return { gone: !!b.gone, at: first, kmhAfter: Math.round(Math.hypot(v.vx, v.vz) * 3.6), wheelsLost: v.lostCount - lost0, health: Math.round(v.health), mass: v.mass, stop };
  }, [t, ms]);
  let pass = 0, fail = 0;
  const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  for (const t of targets) {
    const mass = await page.evaluate(() => window.__havoc.G.player.mass), need = t.tough * 1400 / mass;
    const slow = await ram(t, Math.max(3, need * 0.6));
    check(!slow.gone, `${t.k} (tough ${t.tough}) at ${Math.round(need * 0.6 * 3.6)} km/h stays: ${JSON.stringify(slow)}`);
    const fast = await ram(t, need * 1.35 + 3);
    await page.evaluate(() => { const v = window.__havoc.G.player; v.vx = v.vz = 0; });
    check(fast.gone && (!fast.stop || fast.kmhAfter / 3.6 > fast.stop.sp[1] * 0.3 || fast.stop.next) && !fast.wheelsLost, `${t.k} at ${Math.round((need * 1.35 + 3) * 3.6)} km/h breaks: ${JSON.stringify(fast)}`);
  }
  // fallen trees lie down after a moment
  await page.waitForTimeout(4000);
  const lying = await page.evaluate(() => {
    const H = window.__havoc, out = [], m = new H.camera.matrix.constructor(), e = m.elements;
    for (const b of H.BRK.list) if (b.gone && b.brk.tree && !H.BRK.fall.some(f => f.t === b.brk.tree)) { const t = b.brk.tree; t.im[0].getMatrixAt(t.ii, m); const up = e[5] / Math.hypot(e[4], e[5], e[6]); out.push(+up.toFixed(2)); }
    return { lying: out, falling: H.BRK.fall.length };
  });
  check(lying.lying.length > 0 && lying.lying.every(u => u < 0.25), 'felled trees are lying down: ' + JSON.stringify(lying));
  // a blast in the middle of a group of breakables
  const blast = await page.evaluate(() => {
    const H = window.__havoc, L = H.BRK.list.filter(b => !b.gone); if (!L.length) return null;
    let best = null, bn = 0;
    for (const b of L.slice(0, 400)) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; const n = L.filter(q => Math.hypot((q.x0 + q.x1) / 2 - cx, (q.z0 + q.z1) / 2 - cz) < 7).length; if (n > bn) { bn = n; best = [cx, cz]; } }
    const before = L.filter(q => Math.hypot((q.x0 + q.x1) / 2 - best[0], (q.z0 + q.z1) / 2 - best[1]) < 7).length;
    H.brkBlast(best[0], H.heightAt(best[0], best[1]) + 1, best[1], 2, false);
    const after = L.filter(q => !q.gone && Math.hypot((q.x0 + q.x1) / 2 - best[0], (q.z0 + q.z1) / 2 - best[1]) < 7).length;
    return { before, after };
  });
  if (blast) check(blast.after < blast.before, 'a blast breaks things near it: ' + JSON.stringify(blast));
  // a look at the last fast hit
  const last = targets[targets.length - 1];
  if (last) {
    await page.evaluate(t => { const H = window.__havoc, b = H.BRK.list[t.i], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, g = H.heightAt(cx, cz); H.CAM.free = [[cx + 12, g + 7, cz + 12], [cx, g + 1, cz]]; }, last);
    await page.waitForTimeout(1500); await page.screenshot({ path: SP + `/test/brk-${MAP}.png` });
  }
  await page.waitForTimeout(1500);
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
