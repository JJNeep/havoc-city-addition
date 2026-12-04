// =====================================================================
//  PERTH AIRPORT'S FOUR TERMINALS, on the real buildings from the map data: T1 International and T2 by
//  Airport Central station, T3 and T4 on the western side. Each gets a glass terminal look, its sign over a
//  covered kerb with travellers waiting, and airliners at jet bridges on the apron. (The game's own walk-in
//  terminal and runway, 62-air.js and 62b-airport.js, sit in the middle of the airfield.)
// =====================================================================
const AIR_TERMS = [
  { k: 'T1', name: 'Terminal 1', sub: 'International', sign: 'T1  INTERNATIONAL', at: [10855, -1201], h: 19, gates: 4,
    text: 'Perth’s international terminal: flights to Singapore, Dubai, Bali, Johannesburg and London, with Airport Central station out the front.' },
  { k: 'T2', name: 'Terminal 2', sub: 'Regional', sign: 'T2  REGIONAL', at: [10615, -905], h: 13, gates: 2,
    text: 'Regional and fly-in fly-out flights up to the Pilbara and the Goldfields, next door to T1.' },
  { k: 'T3', name: 'Terminal 3', sub: 'Domestic', sign: 'T3  DOMESTIC', at: [9683, -1888], h: 14, gates: 3,
    text: 'Domestic flights on the western side of the airport, beside T4.' },
  { k: 'T4', name: 'Terminal 4', sub: 'Domestic', sign: 'T4  DOMESTIC', at: [9743, -2145], h: 15, gates: 3, poi: 'Terminal 4',
    text: 'Domestic flights to the eastern states, on the western side of the airport.' }
];
const TERM_LIVERY = [['#1f4f8a', '#f5b700'], ['#c8352b', '#1b2a3a'], ['#1e8a4c', '#f4f4f2'], ['#6b2fa0', '#f5b700'], ['#f07a1a', '#1b2a3a'], ['#0f7f8a', '#e9ecef']];
const ATRM = { list: [], look: new Map(), t: 0, mats: null };
// the real building under each terminal: the biggest one at that spot
function termsFind() {
  ATRM.look.clear(); ATRM.found = []; W.termHide = new Set();
  if (!W.osm || !W.osm.B) return;
  const B = W.osm.B;
  for (const T of AIR_TERMS) {
    let [x, z] = T.at; if (T.poi) { const p = W.osm.poi.find(q => q.n === T.poi); if (p) { x = p.x; z = p.z; } }
    let best = -1, bs = -1e9;
    for (let i = 0; i < B.n; i++) {
      const x0 = B.bx[i * 4], z0 = B.bx[i * 4 + 1], x1 = B.bx[i * 4 + 2], z1 = B.bx[i * 4 + 3], a = (x1 - x0) * (z1 - z0); if (a < 4000) continue;
      const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), d = Math.hypot(dx, dz); if (d > 80) continue;
      const sc = a / 1000 - d * 4; if (sc > bs) { bs = sc; best = i; }
    }
    if (best < 0 || ATRM.look.has(best)) continue;
    ATRM.look.set(best, { k: T.k, wall: 'glass', col: '#cfdde6', wallH: T.h, roofCol: '#e4e7ea', T });
    ATRM.found.push({ id: best, T });
    // the map's little sheds and "houses" round the terminal (gate piers, bridges, huts) would stand in the way of the planes
    const X0 = B.bx[best * 4] - 150, Z0 = B.bx[best * 4 + 1] - 150, X1 = B.bx[best * 4 + 2] + 150, Z1 = B.bx[best * 4 + 3] + 150;
    for (let i = 0; i < B.n; i++) {
      const x0 = B.bx[i * 4], z0 = B.bx[i * 4 + 1], x1 = B.bx[i * 4 + 2], z1 = B.bx[i * 4 + 3];
      if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1 || i === best) continue;
      if ((x1 - x0) * (z1 - z0) < 1500 && (B.t[i] === 0 || B.t[i] === 6 || B.h[i] <= 4.5)) W.termHide.add(i);
    }
  }
}
// is this spot clear for a parked airliner: no road, building or water about
function termClear(x, z, r, skip) {
  for (const e of W._eg.query(x - r, z - r, x + r, z + r, [])) {
    const A = W.nodes[e.a], Bn = W.nodes[e.b], dx = Bn.x - A.x, dz = Bn.z - A.z, t = clamp(((x - A.x) * dx + (z - A.z) * dz) / (e.len * e.len || 1), 0, 1);
    if (Math.hypot(A.x + dx * t - x, A.z + dz * t - z) < r * 0.8) return false;
  }
  const B = W.osm.B, bt = W.osm.bt;
  if (bt) for (let tz = Math.floor((z - r - bt.Z0) / bt.T); tz <= Math.floor((z + r - bt.Z0) / bt.T); tz++) for (let tx = Math.floor((x - r - bt.X0) / bt.T); tx <= Math.floor((x + r - bt.X0) / bt.T); tx++) {
    if (tx < 0 || tz < 0 || tx >= bt.NX || tz >= bt.NZ) continue; const k = tz * bt.NX + tx;
    for (let j = bt.start[k]; j < bt.start[k + 1]; j++) { const i = bt.list[j]; if (i === skip || W.termHide.has(i)) continue; if (B.bx[i * 4] < x + r && B.bx[i * 4 + 2] > x - r && B.bx[i * 4 + 1] < z + r && B.bx[i * 4 + 3] > z - r) return false; }
  }
  for (let k = 0; k < 8; k++) if (waterAt(x + Math.sin(k) * r * 0.7, z + Math.cos(k) * r * 0.7)) return false;
  return true;
}
function termWall(n, cx, cz, dx, dz) {
  let best = null;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = _ox[j], az = _oz[j], ex = _ox[i] - ax, ez = _oz[i] - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) continue;
    const t = ((ax - cx) * ez - (az - cz) * ex) / den, u = ((ax - cx) * dz - (az - cz) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && (!best || t > best.t)) { const L = Math.hypot(ex, ez); let nx = ez / L, nz = -ex / L; if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; } best = { t, mx: ax + ex / 2, mz: az + ez / 2, len: L, nx, nz }; }
  }
  return best;
}
function termBox(x0, z0, x1, z1, h, list) { const b = { x0, z0, x1, z1, h, kind: 'b' }; W.boxes.push(b); W.boxGrid.insert(b, x0, z0, x1, z1); list.push(b); }
function termsInit() {
  for (const R of ATRM.list) { W.group.remove(R.grp); W.group.remove(R.air); }
  ATRM.list = [];
  if (!W.osm || !ATRM.found || !ATRM.found.length) return;
  const D = W.osm;
  if (!ATRM.mats) ATRM.mats = { vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }) };
  let liv = 0;
  for (const { id, T } of ATRM.found) {
    const n = osmbRing(D, id); if (n < 3) continue;
    const S = osmbShape(D, id, n), O = S.obb, top = S.wallH;
    // the kerb faces the nearest road; the apron is round the other side
    const rd = osmSnap(W, O.cx, O.cz, 0); let rx = rd ? rd.x - O.cx : 1, rz = rd ? rd.z - O.cz : 0; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const faces = [[O.ax, O.az, O.W], [-O.ax, -O.az, O.W], [-O.az, O.ax, O.L], [O.az, -O.ax, O.L]];
    let land = faces[0], bd = -2; for (const f of faces) { const d = f[0] * rx + f[1] * rz; if (d > bd) { bd = d; land = f; } }
    const air = faces.find(f => Math.abs(f[0] + land[0]) < 1e-6 && Math.abs(f[1] + land[1]) < 1e-6);
    const grp = new THREE.Group(), airG = new THREE.Group(), geo = [], R = { id, T, grp, air: airG, x: O.cx, z: O.cz, boxes: [], peds: [], st: null };
    // the sign over the kerb, and the canopy along it
    { const w = termWall(n, O.cx, O.cz, land[0], land[1]);
      if (w) {
        // on the wall itself: the middle of the stretch of wall the kerb runs along, square to it
        const { nx, nz } = w, ax = -nz, az = nx, yaw = Math.atan2(nx, nz), wx = w.mx, wz = w.mz;
        if (!T.tex) T.tex = towerSignTex({ sign: T.sign, fg: '#ffffff', bg: '#1d3557' });
        const sh = T.k === 'T1' ? 4.4 : 3.4, ph = sh * 256 / 220, fw = Math.min(w.len * 0.8, sh * T.tex.aspect);
        const sc = fw / (sh * T.tex.aspect), sg = new THREE.Mesh(new THREE.PlaneGeometry(ph * 4 * sc, ph * sc), new THREE.MeshBasicMaterial({ map: T.tex.t, transparent: true, alphaTest: 0.35, fog: true, toneMapped: false }));
        sg.position.set(wx + nx * 0.4, top - sh * sc / 2 - 1.2, wz + nz * 0.4); sg.rotation.y = yaw; grp.add(sg);
        const len = Math.min(w.len * 0.9, 170), cx = wx + nx * 4.6, cz = wz + nz * 4.6;
        const cn = boxG(len, 0.45, 9, 0, 0, 0, C('#e9ecef')); cn.rotateY(yaw); cn.translate(cx, 5.4, cz); geo.push(cn);
        for (let u = -len / 2 + 4; u <= len / 2 - 4; u += 16) { const c = new THREE.CylinderGeometry(0.22, 0.22, 5.2, 8); c.translate(cx + ax * u + nx * 3.6, 2.6, cz + az * u + nz * 3.6); geo.push(colorize(c, C('#8d949e'))); }
        R.kerb = { x: wx, z: wz, nx, nz, ax, az, len };
      }
    }
    // gates: jet bridges out to airliners on the apron
    // the apron side first; if that's built up, round the ends
    const placed = [], order = [air, ...faces.filter(f => f !== land && f !== air)];
    for (const face of order) {
      if (!face || placed.length >= T.gates) continue;
      const [nx, nz, half] = face, ax = -nz, az = nx, yaw = Math.atan2(nx, nz), g = Math.max(1, Math.min(T.gates * 2, Math.floor((half * 2 - 30) / 46) + 1)), span = g > 1 ? Math.min(46, (half * 2 - 30) / (g - 1)) : 0;
      for (let k = 0; k < g && placed.length < T.gates; k++) {
        const o = g > 1 ? (k - (g - 1) / 2) * span : 0, sx = O.cx + ax * (o - 3.6), sz = O.cz + az * (o - 3.6);
        const r = towerReach(n, sx, sz, nx, nz); if (r < 1) continue;
        const spot = d => [sx + 3.6 * ax + nx * (r + 42 + d), sz + 3.6 * az + nz * (r + 42 + d)];
        let out = 0; while (out < 30 && (!termClear(...spot(out), 22, id) || placed.some(([x, z]) => Math.hypot(x - spot(out)[0], z - spot(out)[1]) < 44))) out += 15;
        if (out >= 30) continue;
        placed.push(spot(out));
        const wx = sx + nx * r, wz = sz + nz * r, bl = 21 + out;
        // the walkway, its rotunda at the plane end, and its legs
        const wk = boxG(3.2, 3, bl, 0, 0, 0, C('#c9ccd1')); wk.rotateY(yaw); wk.translate(wx + nx * bl / 2, 5.7, wz + nz * bl / 2); geo.push(wk);
        const wn = boxG(3.24, 0.8, bl, 0, 0, 0, C('#3a4a5a')); wn.rotateY(yaw); wn.translate(wx + nx * bl / 2, 5.8, wz + nz * bl / 2); geo.push(wn);
        const ro = boxG(4.4, 4, 4, 0, 0, 0, C('#b8bcc2')); ro.rotateY(yaw); ro.translate(wx + nx * (bl - 3), 5.6, wz + nz * (bl - 3)); geo.push(ro);
        for (const d of [6, bl - 4]) for (const s of [-1, 1]) { const lg = boxG(0.4, 4.2, 0.4, 0, 0, 0, C('#5f6670')); lg.translate(wx + nx * d + ax * s * 1.2, 2.1, wz + nz * d + az * s * 1.2); geo.push(lg); }
        // the lead-in line
        for (let d = bl + 2; d < bl + 60; d += 6) { const ln = boxG(0.3, 0.02, 3.4, 0, 0, 0, C('#e8c547')); ln.rotateY(yaw); ln.translate(wx + ax * 3.6 + nx * d, 0.03, wz + az * 3.6 + nz * d); geo.push(ln); }
        // the airliner, nose to the bridge
        const px = wx + ax * 3.6 + nx * (bl + 21), pz = wz + az * 3.6 + nz * (bl + 21), [c1, c2] = TERM_LIVERY[liv++ % TERM_LIVERY.length];
        const m = buildAirliner(c1, c2, true); m.position.set(px, heightAt(px, pz), pz); m.rotation.y = Math.atan2(-nx, -nz); airG.add(m);
        for (let d = -17; d <= 17; d += 8.5) { const bx = px - nx * d, bz = pz - nz * d; termBox(bx - 2.4, bz - 2.4, bx + 2.4, bz + 2.4, 5.6, R.boxes); }
      }
    }
    if (geo.length) { const mm = new THREE.Mesh(mergeGeos(geo), ATRM.mats.vc); mm.castShadow = true; mm.receiveShadow = true; grp.add(mm); }
    W.group.add(grp); W.group.add(airG); ATRM.list.push(R);
  }
}
function termDown(R) {
  if (OSMB.gone && OSMB.gone.has(R.id)) return true;
  const s = OSMB.byBid && OSMB.byBid.get(R.id); if (!s) return false;
  if (s.state) return true; const V = s.vox; return !!(V && V.left < V.total * 0.55);
}
// travellers waiting under the canopy for a lift; they hit the floor when the shooting starts
function updateTerms(dt) {
  if (!ATRM.list.length) return;
  ATRM.t -= dt; if (ATRM.t > 0) return; ATRM.t = 0.5;
  const F = PF(); if (!F) return;
  for (const R of ATRM.list) {
    const d = Math.hypot(R.x - F.x, R.z - F.z), down = termDown(R);
    R.air.visible = d < 2600;
    if (down && R.grp.visible) { R.grp.visible = false; if (!R.counted) { R.counted = true; feed(`${R.T.name} is coming down!`, 'red'); } }
    else if (!down && !R.grp.visible) R.grp.visible = true;
    const st = R.st;
    if (R.peds.length && (d > 220 || down)) { for (const p of R.peds) if (p.active && p.customer === st && !p.rag) { hidePed(p); p.active = false; p.customer = null; } R.peds = []; }
    else if (!R.peds.length && d < 170 && !down && R.kerb) {
      const K = R.kerb;
      R.st = { kind: 'kerb', panicT: 0, wrecked: false, rest: [6, 14], speed: 1.1, ix0: 0, ix1: 0, iz0: 0, iz1: 0, cx: R.x, cz: R.z };
      for (let k = 0; k < 9; k++) {
        const u = rand(-K.len / 2 + 4, K.len / 2 - 4), v = rand(1.5, 7), x = K.x + K.ax * u + K.nx * v, z = K.z + K.az * u + K.nz * v;
        if (pointBlocked(x, z)) continue;
        const p = spawnPedAt(x, z, 'civ'); if (!p) continue;
        p.customer = R.st; p.state = 'idle'; p.browseT = 1e9; p.h = Math.atan2(K.nx, K.nz) + rand(-0.8, 0.8); R.peds.push(p);
      }
    }
    if (R.st && d < 90 && GT - ARMS.lastShot < 1) R.st.panicT = GT + 10;
  }
}
function termsBigMap(badge, toS, s, w, h) {
  for (const R of ATRM.list) { const [x, y] = toS(R.x, R.z); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue; badge(R.x, R.z, R.T.k, '#9fd0ff', { t: 'term', R }); }
}
function termInfo(R) { return { k: 'Airport', title: `${R.T.name} · ${R.T.sub}`, text: R.T.text, meta: ['Perth Airport', `${R.T.gates} gates`] }; }
