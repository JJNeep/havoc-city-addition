// Perth v2 map: time until you can drive, memory and FPS at phone size; the terrain, bridges and tunnels; screenshots of the test spots
//   node tests/run130.js <work folder> [noshots]
const { chromium } = require('playwright');
const SP = process.argv[2], SHOTS = process.argv[3] !== 'noshots';
const SPOTS = [   // name, x, z, camera offset
  ['kings-park', -2553, 909, [-260, 120, 260]], ['narrows-bridge', -1059, 1153, [-140, 45, -160]], ['mount-lawley', 1324, -2140, [-60, 35, 70]],
  ['floreat', -6429, -1364, [-60, 35, 70]], ['northbridge', 95, -477, [-90, 55, 110]], ['reabold-hill', -7563, -2029, [-400, 160, 300]],
  ['street-mount-lawley', 1324, -2140, [-22, 9, 26]], ['street-floreat', -6429, -1364, [-22, 9, 26]], ['street-northbridge', 95, -477, [-30, 12, 34]]];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/net::|ERR_/.test(m.text())) errs.push(m.text()); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' })); await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.route('**/three@0.128.0/examples/js/**', r => { const u = r.request().url(); r.fulfill({ path: SP + '/vendor/package/examples/js/' + u.split('/examples/js/')[1], contentType: 'application/javascript' }); });
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(() => Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 20, pedDensity: 20, police: 'off', time: 'day' }));
  await page.click('.mapcard[data-map="perth"]'); const t0 = Date.now(); await page.click('#playBtn');
  await page.waitForFunction(() => { const H = window.__havoc; return H.G && H.G.player && H.getW() && H.getW().group; }, null, { timeout: 180000, polling: 100 });
  const tDrive = Date.now() - t0; await page.waitForTimeout(3000);
  const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null);
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 5000) requestAnimationFrame(f); else res(Math.round(n / 5 * 10) / 10); }; requestAnimationFrame(f); }));
  const info = await page.evaluate(() => {
    const H = window.__havoc; if (!H.TERR) return null; const W = H.getW();
    // layered surfaces: on a deck you stay on it, under it you stay under it
    const s = H.V2.segs.find(s => { if (s.tun || s.len < 20) return false; const x = s.ax + s.ux * s.len / 2, z = s.az + s.uz * s.len / 2; return H.terrainAt(x, z) < (s.ha + s.hb) / 2 - 3; }); let lay = null;
    if (s) { const x = s.ax + s.ux * s.len / 2, z = s.az + s.uz * s.len / 2, deck = (s.ha + s.hb) / 2; lay = { at: [Math.round(x), Math.round(z)], deck: +deck.toFixed(2), top: +H.heightAt(x, z, null).toFixed(2), fromAbove: +H.heightAt(x, z, deck + 0.3).toFixed(2), fromBelow: +H.heightAt(x, z, -1.4).toFixed(2) }; }
    const widths = {}; for (const e of W.edges) if (e.hw) { const k = e.cls + ':' + (e.hw * 2).toFixed(1); widths[k] = (widths[k] || 0) + 1; }
    return { v: W.osm.ext ? 2 : 1, terr: H.TERR.on, grid: [H.TERR.NX, H.TERR.NZ, H.TERR.S], chunks: H.TERR.chunks.size, stats: H.TERR.stats, segs: H.V2.segs.length, tunnels: H.V2.tunnels.length, badJoins: H.V2.badJoins, lay,
      widths: Object.entries(widths).sort((a, b) => b[1] - a[1]).slice(0, 8) };
  });
  const verts = await page.evaluate(() => { const W = window.__havoc.getW(), c = {}, seen = new Set(); W.group.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position; if (seen.has(p)) return; seen.add(p); const k = (o.material.map && o.material.map.image && o.material.map.image.width ? 'tex' : 'col') + ':' + (o.material.color ? o.material.color.getHexString() : '') + (o.isInstancedMesh ? ':inst' : ''); c[k] = (c[k] || 0) + p.count; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => k + '=' + Math.round(v / 1000) + 'k'); });
  console.log(JSON.stringify({ tDrive, mem, fps, info, verts, errors: errs.slice(0, 5) }));
  await page.evaluate(() => { const h = document.getElementById('help'); if (h) h.style.display = 'none'; });
  // the bridge shot: the longest deck near the Narrows, seen from the side
  const br = await page.evaluate(() => { const H = window.__havoc; let b = null, bd = 1e9; for (const s of H.V2.segs) { const x = s.ax + s.ux * s.len / 2, z = s.az + s.uz * s.len / 2, d = Math.hypot(x + 1059, z - 1153) - s.len * 3; if (!s.tun && d < bd) { bd = d; b = { x, z, nx: -s.uz, nz: s.ux }; } } return b; });
  if (br) SPOTS[1] = ['narrows-bridge', br.x, br.z, [br.nx * 70 - br.nz * 40, 18, br.nz * 70 + br.nx * 40]];
  // the house review shots: the house of a type nearest each suburb's centre, seen from its street
  const pick = await page.evaluate(() => { const H = window.__havoc, D = H.getW().osm, B = D.B, out = {};
    for (const [nm, ty, key] of [['Mount Lawley', 1, 'street-mount-lawley'], ['Floreat', 0, 'street-floreat'], ['Northbridge', 7, 'street-northbridge']]) {
      const pl = H.PERTH_OSM.places.find(p => p[0] === nm); if (!pl || !D.ht0) continue; let best = -1, bd = 1e9;
      for (let i = 0; i < B.n; i++) { if ((D.ht0[i] & 15) !== ty) continue; const cx = (B.bx[i * 4] + B.bx[i * 4 + 2]) / 2, cz = (B.bx[i * 4 + 1] + B.bx[i * 4 + 3]) / 2, d = Math.hypot(cx - pl[1], cz - pl[2]); if (d < bd) { bd = d; best = i; } }
      if (best < 0) continue; const cx = (B.bx[best * 4] + B.bx[best * 4 + 2]) / 2, cz = (B.bx[best * 4 + 1] + B.bx[best * 4 + 3]) / 2, a = ((D.ht1[best] >> 3) & 7) * Math.PI / 4;
      out[key] = [cx, cz, [Math.cos(a) * 30 + Math.sin(a) * 12, 8, Math.sin(a) * 30 - Math.cos(a) * 12], best]; }
    return out; });
  for (const sp of SPOTS) if (pick[sp[0]]) { const [x, z, off, id] = pick[sp[0]]; sp[1] = x; sp[2] = z; sp[3] = off; console.log(sp[0], 'building', id); }
  if (SHOTS && info) for (const [name, x, z, [dx, dy, dz]] of SPOTS) {
    const r = await page.evaluate(([x, z, dx, dy, dz]) => { const H = window.__havoc, v = H.G.player; if (v && v.place) v.place(x + 40, z + 40, 0, 0); const y = H.heightAt(x, z, null); H.CAM.free = [[x + dx, y + dy, z + dz], [x, y, z]]; return { ground: +H.terrainAt(x, z).toFixed(1) }; }, [x, z, dx, dy, dz]);
    await page.waitForTimeout(3500);
    const id = name === 'northbridge' ? await page.evaluate(() => window.__havoc.v2BuildingAhead()) : undefined;
    await page.screenshot({ path: `${SP}/test/v2-${name}.png` }); console.log(name, JSON.stringify(r), id !== undefined ? 'building ahead: ' + id : '');
  }
  // the tunnel: a look inside, one at a portal, and a drive through it that must stay on the tunnel floor
  const tun = await page.evaluate(() => { const H = window.__havoc, s = H.V2.segs.filter(s => s.tun).sort((a, b) => b.len - a.len)[0]; return s && { ax: s.ax, az: s.az, ux: s.ux, uz: s.uz, len: s.len, ha: s.ha, hb: s.hb }; });
  if (tun) {
    const P = f => [tun.ax + tun.ux * tun.len * f, tun.ha + (tun.hb - tun.ha) * f, tun.az + tun.uz * tun.len * f];
    const [x1, y1, z1] = P(0.3), [x2, y2, z2] = P(0.7);
    await page.evaluate(([x1, y1, z1, x2, y2, z2]) => { window.__havoc.CAM.free = [[x1, y1 + 3, z1], [x2, y2 + 2, z2]]; }, [x1, y1, z1, x2, y2, z2]);
    await page.waitForTimeout(1500); if (SHOTS) await page.screenshot({ path: `${SP}/test/v2-tunnel-inside.png` });
    const drive = await page.evaluate(([x, y, z, ux, uz]) => new Promise(res => { const H = window.__havoc, v = H.G.player; if (!v || !v.place) return res([]); H.CAM.free = null; H.setHCTX(y); v.place(x, z, Math.atan2(ux, uz), 14); const ys = [];
      const t0 = performance.now(), f = () => { ys.push([Math.round(v.x), +v.y.toFixed(1), +H.terrainAt(v.x, v.z).toFixed(1)]); if (performance.now() - t0 < 4000) setTimeout(f, 400); else res(ys); }; f(); }), [x1, y1, z1, tun.ux, tun.uz]);
    console.log('tunnel drive [x, car y, ground above]:', JSON.stringify(drive));
    const [px, py, pz] = P(0);
    await page.evaluate(([px, py, pz, ux, uz]) => { const H = window.__havoc; H.CAM.free = [[px - ux * 90, py + 22, pz - uz * 90], [px + ux * 10, py + 2, pz + uz * 10]]; }, [px, py, pz, tun.ux, tun.uz]);
    await page.waitForTimeout(2500); if (SHOTS) await page.screenshot({ path: `${SP}/test/v2-tunnel-portal.png` });
    if (process.env.PICK) console.log('pick', await page.evaluate(([sx, sy]) => { const H = window.__havoc, rc = new THREE.Raycaster(); rc.setFromCamera({ x: sx * 2 - 1, y: -(sy * 2 - 1) }, H.camera);
      const hit = rc.intersectObjects(H.scene.children, true).filter(h => h.object.visible)[0]; if (!hit) return 'none'; const m = hit.object.material;
      return JSON.stringify({ d: hit.distance.toFixed(1), p: hit.point.toArray().map(v => v.toFixed(1)), type: hit.object.type, col: m.color && m.color.getHexString(), tex: !!m.map, osm: Object.entries(H.getW().osmMats).find(([k, v]) => v === m)?.[0], terr: m === H.TERR.mat, cnt: hit.object.geometry.attributes.position.count }); }, [480 / 844, 260 / 390]));
  }
  console.log('errors', errs.length, errs.slice(0, 3).join(' | '));
  await browser.close();
})();
