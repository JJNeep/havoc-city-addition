// voxel buildings keep their look: the same building before and after it turns into blocks, then a big hole to see the
// furnished floors inside; block counts at three block sizes
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'neon';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/Failed to load resource|GL Driver|flatShading/.test(m.text())) errs.push('console: ' + m.text().slice(0, 400)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', police: 'off', time: 'day', weather: 'clear', voxel: 1 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  // pick three mid-size buildings near the player, one of each facade if possible
  const picks = await page.evaluate(() => {
    const H = window.__havoc, v = H.G.player, near = H.STR.list.filter(s => !s.state && s.kind === 'bldg' && s.top - s.y0 > 14 && s.top - s.y0 < 60 && s.x1 - s.x0 > 12 && s.z1 - s.z0 > 12).sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z));
    const out = [], seen = new Set(); for (const s of near) { const t = s.bldgs[0].tex; if (seen.has(t)) continue; seen.add(t); out.push(H.STR.list.indexOf(s)); if (out.length === 3) break; }
    window.__picks = out; return out.map(i => H.STR.list[i].bldgs[0].tex);
  });
  console.log('buildings:', picks.join(', '));
  // the camera goes out in the street in front of whichever face has open space, low down, looking at the face
  const frame = i => page.evaluate(i => {
    const H = window.__havoc, W = H.getW(), s = H.STR.list[i], c = H.camera; document.getElementById('hud').hidden = true; document.getElementById('pause').hidden = true;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, faces = [[cx, s.z0, 0, -1], [cx, s.z1, 0, 1], [s.x0, cz, -1, 0], [s.x1, cz, 1, 0]];
    const blocked = (x, z) => W.boxes.some(b => b.struct !== s && !b.gone && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    let f = faces.find(([fx, fz, nx, nz]) => { for (let d = 1; d <= 14; d += 1) if (blocked(fx + nx * d, fz + nz * d)) return false; return true; }) || faces[0];
    if (!window.__face) window.__face = {}; if (window.__face[i]) f = window.__face[i]; else window.__face[i] = f;
    const [fx, fz, nx, nz] = f; c.position.set(fx + nx * 13 - nz * 3, s.y0 + 6, fz + nz * 13 + nx * 3); c.lookAt(fx, s.y0 + 6, fz); c.updateMatrixWorld();
    window.__faceHit = [fx, fz];
  }, i);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  for (let n = 0; n < picks.length; n++) {
    const i = (await page.evaluate(() => window.__picks))[n];
    await frame(i); await page.waitForTimeout(600); await page.screenshot({ path: `${SP}/test/vlook-${n}-before.png` });
    await page.evaluate(i => window.__havoc.voxelize(window.__havoc.STR.list[i]), i);
    await frame(i); await page.waitForTimeout(900); await page.screenshot({ path: `${SP}/test/vlook-${n}-after.png` });
    // a big bite out of the front, to see the floors inside
    await page.evaluate(i => { const H = window.__havoc, s = H.STR.list[i]; const [fx, fz] = window.__faceHit; H.voxCarve(s, fx, s.y0 + 6, fz, 4.5, 3, false); }, i);
    await frame(i); await page.waitForTimeout(900); await page.screenshot({ path: `${SP}/test/vlook-${n}-hole.png` });
    console.log(n, await page.evaluate(i => { const s = window.__havoc.STR.list[i], V = s.vox; if (!V) return 'gone: state ' + s.state; const kinds = [0, 0, 0, 0, 0, 0]; for (let k = 0; k < V.occ.length; k++) if (V.occ[k]) kinds[V.kind[k]]++; return JSON.stringify({ block: +V.sx.toFixed(2), total: V.total, left: V.left, walls: kinds[1], roof: kinds[2], floors: kinds[3], partitions: kinds[4], furniture: kinds[5], colliders: [...V.cols.values()].reduce((a, b) => a + b.length, 0) + [...V.slabs.values()].reduce((a, b) => a + b.length, 0) }); }, i));
  }
  // block size setting: the same building at 0.5 m and 2 m
  for (const size of [0.5, 2]) {
    const r = await page.evaluate(sz => { const H = window.__havoc; H.settings.voxel = sz; const v = H.G.player; const s = H.STR.list.filter(s => !s.state && !s.vox && s.kind === 'bldg' && s.top - s.y0 > 14 && s.top - s.y0 < 40).sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z))[0]; const t0 = performance.now(); const V = H.voxelize(s); return { size: sz, block: +V.sx.toFixed(2), blocks: V.total, ms: Math.round(performance.now() - t0), dims: [Math.round(s.x1 - s.x0), Math.round(s.top - s.y0), Math.round(s.z1 - s.z0)] }; }, size);
    console.log('block size', JSON.stringify(r));
  }
  console.log('errors', errs.length, errs.slice(0, 5).join('\n'));
  await browser.close();
})();
