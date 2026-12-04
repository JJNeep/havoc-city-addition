// real Perth buildings in blocks: blast a house, ram one, blast a tower, and see a wreck kept while you're away
const { chromium } = require('playwright');
const SP = process.argv[2], TAG = process.argv[3] || 'v';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 5).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(1200);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 10, pedDensity: 10, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click(`.mapcard[data-map="perth"]`); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await page.waitForTimeout(100); }
  await page.waitForTimeout(3000);
  // helpers in the page
  await page.evaluate(() => {
    const H = window.__havoc;
    H._info = s => { const V = s.vox; return { id: s.osm, top: +s.top.toFixed(1), voxTop: s.voxTop ? +s.voxTop.toFixed(1) : null, wall: s.bldgs[0] && s.bldgs[0].tex, size: [+(s.x1 - s.x0).toFixed(1), +(s.z1 - s.z0).toFixed(1)], refs: s.refs, state: s.state, vox: V ? { total: V.total, left: V.left, n: [V.nx, V.ny, V.nz], inside: V.inside ? V.inside.reduce((a, b) => a + b, 0) + '/' + V.inside.length : null, cols: V.cols.size, vis: V.mesh.visible } : null, strips: s.boxes.filter(b => !b.gone).length, partsHid: s.parts.filter(p => p.hid).length + '/' + s.parts.length, gone: H.OSMB.gone.has(s.osm), wrecked: H.OSMB.wrecked.has(s) }; };
    H._find = (x, z, R, ok) => { let best = null, bd = 1e9; for (const s of H.OSMB.byBid.values()) { if (s.state || !s.parts.length || !ok(s)) continue; const d = Math.hypot((s.x0 + s.x1) / 2 - x, (s.z0 + s.z1) / 2 - z); if (d < R && d < bd) { bd = d; best = s; } } return best; };
    H._spot = (s, dmin, dmax) => {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, R = Math.max(s.x1 - s.x0, s.z1 - s.z0) / 2 + dmax;
      for (let t = 0; t < 80; t++) {
        const L = H.randomLanePoint(cx, cz, 0, R, false); if (!L) continue;
        const ex = Math.min(Math.max(L.x, s.x0), s.x1), ez = Math.min(Math.max(L.z, s.z0), s.z1), d = Math.hypot(L.x - ex, L.z - ez); if (d < dmin || d > dmax) continue;
        let ok = true;
        for (let k = 1; k < 24 && ok; k++) { const x = L.x + (ex - L.x) * k / 24, z = L.z + (ez - L.z) * k / 24; for (const o of H.STR.grid.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5, [])) if (o !== s && !o.state && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) { ok = false; break; } }
        if (ok) return { x: L.x, z: L.z, ex, ez, d };
      }
      return null;
    };
    H._go = (s, dmin, dmax, speed) => { const L = H._spot(s, dmin, dmax); if (!L) return null; H.G.player.place(L.x, L.z, Math.atan2(L.ex - L.x, L.ez - L.z), speed || 0); return L; };
    H._face = (s, dist, speed) => { const P = H.G.player, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2; let a = Math.atan2(P.x - cx, P.z - cz); const x = cx + Math.sin(a) * dist, z = cz + Math.cos(a) * dist; P.place(x, z, Math.atan2(cx - x, cz - z), speed || 0); };
  });
  // A: a house, blasted on one side
  const A = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player, s = H._find(P.x, P.z, 400, s => s.bldgs[0].tex === 'house' && s.voxTop && s.boxes.length && H._spot(s, 8, 22));
    if (!s) return 'no house';
    H._go(s, 8, 22);
    await new Promise(r => setTimeout(r, 1500));
    const before = H._info(s); const P2 = H.G.player, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, a = Math.atan2(P2.x - cx, P2.z - cz);
    const hx = cx + Math.sin(a) * (s.x1 - s.x0) * 0.45, hz = cz + Math.cos(a) * (s.z1 - s.z0) * 0.45;
    const t = performance.now(); H.explode(hx, 1.5, hz, 1.2, 'hero'); const ms = performance.now() - t;
    H._A = s;
    return { before, ms: +ms.toFixed(1), after: H._info(s) };
  });
  console.log('A house blast', JSON.stringify(A));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SP}/${TAG}_house.png` });
  // B: more blasts at its base until it goes
  const B = await page.evaluate(async () => {
    const H = window.__havoc, s = H._A; if (!s) return null;
    for (let k = 0; k < 6 && !s.state; k++) { const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2; H.explode(cx + (Math.random() - 0.5) * 6, 1, cz + (Math.random() - 0.5) * 6, 2.2, 'hero'); await new Promise(r => setTimeout(r, 900)); }
    return H._info(s);
  });
  console.log('B house down', JSON.stringify(B));
  await page.screenshot({ path: `${SP}/${TAG}_house2.png` });
  // C: ram a building in a car
  const C = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player, s = H._find(P.x, P.z, 600, s => s !== H._A && !s.vox && s.top > 6 && s.top < 25 && (s.x1 - s.x0) > 10 && (s.z1 - s.z0) > 10 && s.boxes.length);
    if (!s) return 'none';
    // the first row of its wall boxes (its north wall), and the car 5 m short of it heading straight in
    let b = null; for (const q of s.boxes) if (!q.gone && q.x1 - q.x0 > 4 && (!b || q.z0 < b.z0)) b = q;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, bx = (b.x0 + b.x1) / 2;
    H.G.player.place(bx, b.z0 - 14, 0, 0); await new Promise(r => setTimeout(r, 1200));
    const before = H._info(s); H.G.player.place(bx, b.z0 - 5, 0, 30); H._C = s;
    const path = []; for (let k = 0; k < 18; k++) { await new Promise(r => setTimeout(r, 250)); const P = H.G.player; path.push([Math.round(P.x - cx), Math.round(P.z - cz), Math.round(Math.hypot(P.vx, P.vz))]); }
    H._path = path;
    return { before, after: H._info(s), speed: +Math.hypot(H.G.player.vx, H.G.player.vz).toFixed(1), half: [Math.round((s.x1 - s.x0) / 2), Math.round((s.z1 - s.z0) / 2)], path: H._path };
  });
  console.log('C ram', JSON.stringify(C));
  await page.screenshot({ path: `${SP}/${TAG}_ram.png` });
  // D: a city tower
  const D = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player; P.place(150, 300, 0, 0);
    await new Promise(r => setTimeout(r, 5000));
    const s = H._find(150, 300, 700, s => s.top > 70 && s.boxes.length && H._spot(s, 25, 90));
    if (!s) return 'no tower';
    H._go(s, 25, 90);
    await new Promise(r => setTimeout(r, 2500));
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, a = Math.atan2(P.x - cx, P.z - cz);
    const t = performance.now(); H.explode(cx + Math.sin(a) * (s.x1 - s.x0) * 0.5, 2, cz + Math.cos(a) * (s.z1 - s.z0) * 0.5, 2.5, 'hero'); const ms = performance.now() - t;
    H._D = s;
    return { ms: +ms.toFixed(1), after: H._info(s) };
  });
  console.log('D tower blast', JSON.stringify(D));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SP}/${TAG}_tower.png` });
  // E: go a long way off and come back: the rammed building should still have its hole
  const E1 = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player; P.place(-6000, -2000, 0, 0);
    await new Promise(r => setTimeout(r, 9000));
    return { C: H._C ? H._info(H._C) : null, D: H._D ? H._info(H._D) : null, wrecked: H.OSMB.wrecked.size, byBid: H.OSMB.byBid.size };
  });
  console.log('E away', JSON.stringify(E1));
  const E2 = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player, s = H._C; if (!s) return null;
    H._go(s, 14, 40) || H._face(s, 40, 0); P.vx = P.vz = 0;
    await new Promise(r => setTimeout(r, 7000));
    const strip = H.getW().boxes.filter(b => b.struct === s && !b.vox && !b.gone).length, fac = s.parts.filter(p => p.facade && !p.hid).length;
    return { info: H._info(s), sameStruct: H.OSMB.byBid.get(s.osm) === s, stripBoxesBack: strip, facadesShowing: fac };
  });
  console.log('E back', JSON.stringify(E2));
  await page.screenshot({ path: `${SP}/${TAG}_back.png` });
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
  console.log('fps', fps.toFixed(1));
  console.log('errors', errs.length, errs.slice(0, 6).join('\n'));
  await browser.close();
})();
