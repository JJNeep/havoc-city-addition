// =====================================================================
//  PERTH HILLS: the Darling Scarp east of the mapped city, as real ground you can drive up.
//  One height field on a 20 m grid is both what heightAt() reads and what the terrain is drawn from, so
//  what you see is what you drive on. The real roads that leave the map on its east side carry on into
//  the hills (they're part of the road network, so traffic and the GPS use them), each with its own
//  smooth profile cut into the slope. Far off, the ridge line is drawn against the sky.
// =====================================================================
const HILL = { on: false, X0: 12400, Z0: -13400, X1: 26400, Z1: 10200, S: 20, CH: 32, NX: 0, NZ: 0, H: null, nh: null, rg: null, roads: [], chunks: new Map(), mat: null, idx: null, rw: 6, far: null, farAt: [1e9, 0, 0], east: 23400 };
const hsm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// where the climb starts, wandering a little north to south
function hillFoot(z) { return 13900 + 430 * Math.sin(z / 3100 + 0.6) + 210 * Math.sin(z / 1170 + 2.1); }
// the ground as nature left it: a few low rises, a climb of about 300 m over 2.7 km cut by gullies, then a rolling plateau
function hillsRaw(x, z) {
  const u = (x - hillFoot(z)) / 2250; if (u < -0.3) return 0;
  const n1 = Math.sin(x / 610 + Math.sin(z / 830)) * Math.cos(z / 540 - 0.7), n2 = Math.sin((x + z * 0.6) / 260 + 1.3) * Math.sin((z - x * 0.4) / 310);
  const n3 = Math.sin(x / 1900 - z / 2300) * Math.cos(z / 1500 + x / 4100);
  const up = u <= 0 ? 0 : u >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * u), face = u <= 0 || u >= 1.25 ? 0 : Math.sin(Math.PI * Math.min(1, u / 1.25));
  const top = 285 + 35 * Math.sin(z / 2600 + 1.1) + 18 * Math.sin(z / 1100);
  const gully = (1 - Math.pow(Math.abs(Math.sin(z / 520 + 0.9 * Math.sin(x / 1300) + 1.4 * Math.sin(z / 1730 + 0.5))), 0.55)) * (0.55 + 0.45 * Math.sin(z / 2100 + x / 3000));   // 1 in the bottom of a deep gully
  const plat = hsm((u - 0.7) / 0.6);
  const h = hsm((u + 0.3) / 0.3) * (7 + 5 * n1) + up * top - gully * face * 48 + face * 7 * n2 + plat * (26 * n1 + 9 * n2 + 40 * n3 + Math.min(60, Math.max(0, u - 1) * 25));
  return h > 0 ? h : 0;
}
// the ground as it is: the grid (roads cut in), and on a road its own smooth surface
function hillsAt(x, z) {
  const S = HILL.S, fx = (x - HILL.X0) / S, fz = (z - HILL.Z0) / S;
  if (!(fx >= 0 && fz >= 0 && fx < HILL.NX && fz < HILL.NZ)) return 0;
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, W1 = HILL.NX + 1, H = HILL.H, k = j * W1 + i;
  const h = tx > tz ? H[k] + (H[k + 1] - H[k]) * tx + (H[k + W1 + 1] - H[k + 1]) * tz : H[k] + (H[k + W1] - H[k]) * tz + (H[k + W1 + 1] - H[k + W1]) * tx;
  const g = HILL.rg, a = g && g.m.get(g.k(Math.floor(x / g.c), Math.floor(z / g.c)));
  if (a) {
    let bd = 1e9, bh = 0;
    for (const s of a) { const px = x - s.ax, pz = z - s.az, t = clamp(px * s.ux + pz * s.uz, 0, s.len), dx = px - s.ux * t, dz = pz - s.uz * t, d = dx * dx + dz * dz; if (d < bd) { bd = d; bh = s.ha + (s.hb - s.ha) * t / s.len; } }
    const RW = HILL.rw;
    if (bd < (RW + 1.6) * (RW + 1.6)) { const d = Math.sqrt(bd); return d <= RW ? bh : bh + (h - bh) * hsm((d - RW) / 1.6); }
  }
  return h;
}
// how far to the nearest hill road (up to 64 m; further is 1e9)
function hillsRoadDist(x, z) {
  const g = HILL.rg, a = g && g.m.get(g.k(Math.floor(x / g.c), Math.floor(z / g.c))); if (!a) return 1e9;
  let bd = 1e18; for (const s of a) { const px = x - s.ax, pz = z - s.az, t = clamp(px * s.ux + pz * s.uz, 0, s.len), dx = px - s.ux * t, dz = pz - s.uz * t; bd = Math.min(bd, dx * dx + dz * dz); }
  return Math.sqrt(bd);
}
function hillsSlope(x, z) { return Math.hypot(hillsAt(x + 4, z) - hillsAt(x - 4, z), hillsAt(x, z + 4) - hillsAt(x, z - 4)) / 8; }

// ---------- the roads ----------
// [name, class, points]: each point [x, z]; a third value 's' snaps it to the road end already on the map there.
// A point that two roads share is a junction between them.
const HILL_ROADS = [
  ['Great Eastern Highway', 4, [[12006, -6529, 's'], [12700, -6480], [13180, -6330], [14200, -6250], [15000, -6000], [15700, -5700], [16400, -5550], [17300, -5500], [18600, -5350], [20000, -5250], [21500, -5100], [22900, -5000]]],
  ['Great Eastern Highway', 4, [[11985, -6573, 's'], [12700, -6480]]],
  ['Great Eastern Highway', 4, [[11989, -6555, 's'], [12700, -6480]]],
  ['Kalamunda Road', 3, [[12025, -3433, 's'], [12600, -3400], [13290, -3340], [14100, -3250], [14700, -3050], [15200, -2700], [15600, -2250], [16200, -1900], [16900, -1500], [17600, -900], [18300, -200], [18700, 600], [18900, 1500]]],
  ['Great Eastern Highway Bypass', 4, [[11974, -3857, 's'], [12600, -3870], [13260, -3880]]],
  ['Great Eastern Highway Bypass', 4, [[11971, -3833, 's'], [12600, -3870]]],
  ['Roe Highway', 5, [[11999, 3910, 's'], [12500, 3800], [13000, 3400], [13200, 2500], [13250, 1000], [13300, -500], [13300, -2000], [13300, -2600], [13290, -3340], [13260, -3880], [13200, -5000], [13180, -6330], [13000, -7200], [12700, -7800], [11925, -7703, 's']]],
  ['Roe Highway', 5, [[12007, 3921, 's'], [12500, 3800]]],
  ['Welshpool Road East', 2, [[12034, 5359, 's'], [12700, 5300], [13400, 5150], [14300, 5000], [14900, 4700], [15400, 4250], [15700, 3700], [16100, 3500], [16700, 3600], [17300, 3300], [18000, 2900], [18600, 2300], [18900, 1500]]],
  ['Zig Zag Scenic Drive', 1, [[16900, -1500], [16500, -1650], [16300, -2300], [16050, -2470], [15900, -1800], [15650, -1640], [15500, -2350], [15250, -2510], [15100, -1850], [14850, -1690], [14650, -2300], [14300, -2560], [13900, -2600], [13300, -2600]]],
  ['Mundaring Weir Road', 2, [[18600, -5350], [18750, -4200], [18550, -3000], [18450, -1700], [18300, -200]]],
];
function hillsRoads(W, addNode, addEdge) {
  const D = W.osm, keyed = new Map(), fixed = new Set(), mine = [], segs = [];
  const nameIdx = n => { let i = D.names.indexOf(n); if (i < 0) { D.names.push(n); i = D.names.length - 1; } return i; };
  const snap = (x, z) => { let best = -1, bd = 45; for (const nd of W.nodes) { if (nd.x < 11800 || nd.hill) continue; const d = Math.hypot(nd.x - x, nd.z - z); if (d < bd) { bd = d; best = nd.id; } } return best; };
  const nodeAt = (p) => {
    const k = Math.round(p[0]) + ',' + Math.round(p[1]); if (keyed.has(k)) return keyed.get(k);
    let id = p[2] === 's' ? snap(p[0], p[1]) : -1;
    if (id >= 0) fixed.add(id); else { id = addNode(p[0], p[1]); W.nodes[id].hill = 1; mine.push(id); }
    keyed.set(k, id); return id;
  };
  HILL.roads = [];
  for (const [name, cls, P] of HILL_ROADS) {
    const ids = [nodeAt(P[0])], nm = nameIdx(name);
    for (let i = 0; i + 1 < P.length; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 28));
      for (let k = 1; k <= n; k++) {
        let id;
        if (k === n) id = nodeAt(p2);
        else { const t = k / n, t2 = t * t, t3 = t2 * t, cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
          id = addNode(cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])); W.nodes[id].hill = 1; mine.push(id); }
        const e = addEdge(ids[ids.length - 1], id); e.cls = cls; e.hill = 1; e.nm = nm; e.tr = cls >= 4 ? 0 : -1; e.noPed = true; if (cls >= 2) e.major = true;
        ids.push(id);
      }
    }
    HILL.roads.push({ name, cls, ids });
  }
  // the profile: the ground under each node, smoothed along the roads, then no steeper than a road should be
  const N = W.nodes, h = HILL.nh = new Float32Array(N.length), adj = new Map();
  for (const id of mine) h[id] = hillsRaw(N[id].x, N[id].z);
  for (const r of HILL.roads) for (let i = 0; i + 1 < r.ids.length; i++) { const a = r.ids[i], b = r.ids[i + 1]; for (const [p, q] of [[a, b], [b, a]]) { let l = adj.get(p); if (!l) adj.set(p, l = []); if (!l.includes(q)) l.push(q); } }
  const tmp = new Float32Array(N.length);
  for (let it = 0; it < 90; it++) { for (const id of mine) { const l = adj.get(id) || []; let s = h[id]; for (const q of l) s += h[q]; tmp[id] = s / (l.length + 1); } for (const id of mine) h[id] = tmp[id]; }
  for (let it = 0; it < 60; it++) for (const r of HILL.roads) {
    const g = r.cls <= 1 ? 0.15 : 0.11;
    for (let i = 0; i + 1 < r.ids.length; i++) {
      const a = r.ids[i], b = r.ids[i + 1], len = Math.hypot(N[b].x - N[a].x, N[b].z - N[a].z), d = h[b] - h[a], m = g * len;
      if (Math.abs(d) <= m) continue;
      const ex = (Math.abs(d) - m) * Math.sign(d), fa = fixed.has(a), fb = fixed.has(b);
      if (fa && fb) continue; if (fa) h[b] -= ex; else if (fb) h[a] += ex; else { h[a] += ex / 2; h[b] -= ex / 2; }
    }
  }
  for (const id of mine) h[id] = Math.max(0, h[id]);
  for (const id of fixed) h[id] = 0;
  // cut each road into the ground: flat to the road for 36 m either side, easing back to the hillside by 100 m
  const S = HILL.S, W1 = HILL.NX + 1, H = HILL.H, best = new Float32Array(H.length).fill(1e9), tgt = new Float32Array(H.length), R1 = 36, R2 = 100;
  HILL.rg = new Grid(64, 'H');
  for (const r of HILL.roads) for (let i = 0; i + 1 < r.ids.length; i++) {
    const A = N[r.ids[i]], B = N[r.ids[i + 1]], len = Math.hypot(B.x - A.x, B.z - A.z); if (len < 0.5) continue;
    const s = { ax: A.x, az: A.z, ux: (B.x - A.x) / len, uz: (B.z - A.z) / len, len, ha: h[A.id], hb: h[B.id] }; segs.push(s);
    HILL.rg.insert(s, Math.min(A.x, B.x) - HILL.rw - 2, Math.min(A.z, B.z) - HILL.rw - 2, Math.max(A.x, B.x) + HILL.rw + 2, Math.max(A.z, B.z) + HILL.rw + 2);
    const i0 = Math.max(0, Math.floor((Math.min(A.x, B.x) - R2 - HILL.X0) / S)), i1 = Math.min(HILL.NX, Math.ceil((Math.max(A.x, B.x) + R2 - HILL.X0) / S));
    const j0 = Math.max(0, Math.floor((Math.min(A.z, B.z) - R2 - HILL.Z0) / S)), j1 = Math.min(HILL.NZ, Math.ceil((Math.max(A.z, B.z) + R2 - HILL.Z0) / S));
    for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
      const x = HILL.X0 + ii * S, z = HILL.Z0 + j * S, px = x - s.ax, pz = z - s.az, t = clamp(px * s.ux + pz * s.uz, 0, len), d = Math.hypot(px - s.ux * t, pz - s.uz * t), k = j * W1 + ii;
      if (d < best[k]) { best[k] = d; tgt[k] = s.ha + (s.hb - s.ha) * t / len - 0.3; }
    }
  }
  for (let k = 0; k < H.length; k++) { const d = best[k]; if (d >= R2) continue; const w = d <= R1 ? 1 : 1 - hsm((d - R1) / (R2 - R1)); H[k] += (tgt[k] - H[k]) * w; }
  HILL.segs = segs;
}

// ---------- making the map: called from genPerthOSM once its own roads are in ----------
function hillsSetup(W, addNode, addEdge) {
  const S = HILL.S, NX = HILL.NX = Math.round((HILL.X1 - HILL.X0) / S), NZ = HILL.NZ = Math.round((HILL.Z1 - HILL.Z0) / S), W1 = NX + 1;
  const H = HILL.H = new Float32Array(W1 * (NZ + 1));
  for (let j = 0; j <= NZ; j++) { const z = HILL.Z0 + j * S, i0 = Math.max(0, Math.floor((hillFoot(z) - 700 - HILL.X0) / S)); for (let i = i0; i <= NX; i++) H[j * W1 + i] = hillsRaw(HILL.X0 + i * S, z); }
  HILL.rw = W.hw; W.hills = HILL; W.bounds.x1 = HILL.east;
  hillsRoads(W, addNode, addEdge);
}
// bush on the scarp and the plateau, pine plantations here and there, granite where it's steep
function hillsTrees(W, rng) {
  const B = W.bounds, G = 30; let n = 0;
  for (let z = B.z0 + 60; z < B.z1 - 60; z += G) for (let x = 12800; x < B.x1 - 60; x += G) {
    const px = x + (rng() - 0.5) * G * 0.9, pz = z + (rng() - 0.5) * G * 0.9, u = (px - hillFoot(pz)) / 2250;
    if (u < -0.15) continue;
    const clump = Math.sin(px / 380 + Math.sin(pz / 510) * 1.7) * Math.cos(pz / 430 - px / 900) + 0.25 * Math.sin(px / 97 + pz / 131);
    const forest = hsm((u + 0.05) / 0.3) * hsm((clump + 0.15) / 0.5);
    if (rng() > forest * 0.32) continue;
    if (hillsRoadDist(px, pz) < 15) continue;
    const sl = hillsSlope(px, pz);
    if (sl > 0.55) { if (rng() < 0.35) { addTree(W, 'rock', px, pz, 0.8 + rng() * 1.4); n++; } continue; }
    const pine = Math.sin(px / 1700 + 2) * Math.sin(pz / 1300 - 1) > 0.72;   // the plantations
    addTree(W, pine ? 'pine' : 'oak', px, pz, (pine ? 1.0 : 1.05) + rng() * 0.55); n++;
  }
  return n;
}

// ---------- drawing ----------
const HILL_COL = {};
function hillsCols() {
  if (HILL_COL.plain) return HILL_COL;
  // these multiply a strongly green grass texture, so they lean red to come out straw, khaki and olive
  for (const [k, v] of Object.entries({ plain: '#c8c48e', paddock: '#efb0a0', dry: '#e6a28e', bush: '#9a7970', forest: '#7a6459', green: '#8c8866', rock: '#cfa6b8', earth: '#d4927f' })) HILL_COL[k] = C(v);
  return HILL_COL;
}
const _hc = new THREE.Color();
function hillsColour(x, z, h, sl, out) {
  const P = hillsCols(), n = Math.sin(x / 170 + Math.sin(z / 230) * 2) * Math.cos(z / 190 - x / 410), n2 = Math.sin(x / 47 + z / 61) * 0.5;
  _hc.copy(P.plain);
  if (h > 0.4) {
    const a = hsm((h - 0.4) / 30);
    _hc.lerp(P.paddock, a);
    _hc.lerp(n > 0.1 ? P.forest : n < -0.4 ? P.dry : P.bush, hsm((h - 25) / 60) * 0.9);
    if (n2 > 0.35 && h > 60) _hc.lerp(P.green, 0.35);
    _hc.lerp(P.earth, hsm((sl - 0.3) / 0.2) * 0.7);
    _hc.lerp(P.rock, hsm((sl - 0.5) / 0.25) * 0.85);
  }
  out[0] = _hc.r; out[1] = _hc.g; out[2] = _hc.b;
}
function hillsMat() {
  if (!HILL.mat) HILL.mat = new THREE.MeshStandardMaterial({ map: TEX.grass, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  return HILL.mat;
}
function hillsIndex() {
  if (HILL.idx) return HILL.idx;
  const C1 = HILL.CH + 1, a = [];
  for (let j = 0; j < HILL.CH; j++) for (let i = 0; i < HILL.CH; i++) { const p = j * C1 + i, q = p + 1, r = p + C1, s = r + 1; a.push(p, s, q, p, r, s); }   // the same split as hillsAt
  return HILL.idx = new THREE.Uint16BufferAttribute(a, 1);
}
// one 640 m square of the terrain; null if it's all flat plain (the ground plane covers that)
function hillsChunk(ci, cj) {
  const CH = HILL.CH, C1 = CH + 1, S = HILL.S, W1 = HILL.NX + 1, H = HILL.H, i0 = ci * CH, j0 = cj * CH;
  if (i0 >= HILL.NX || j0 >= HILL.NZ) return null;
  const at = (i, j) => H[clamp(j, 0, HILL.NZ) * W1 + clamp(i, 0, HILL.NX)];
  let mx = 0; for (let j = 0; j <= CH; j++) for (let i = 0; i <= CH; i++) mx = Math.max(mx, Math.abs(at(i0 + i, j0 + j)));
  if (mx < 0.05) return null;
  const n = C1 * C1, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), c3 = [0, 0, 0];
  for (let j = 0; j <= CH; j++) for (let i = 0; i <= CH; i++) {
    const gi = i0 + i, gj = j0 + j, x = HILL.X0 + gi * S, z = HILL.Z0 + gj * S, y = at(gi, gj), v = j * C1 + i;
    const dx = (at(gi + 1, gj) - at(gi - 1, gj)) / (2 * S), dz = (at(gi, gj + 1) - at(gi, gj - 1)) / (2 * S), L = Math.hypot(dx, 1, dz);
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = -dx / L; nor[v * 3 + 1] = 1 / L; nor[v * 3 + 2] = -dz / L;
    hillsColour(x, z, y, Math.hypot(dx, dz), c3); col[v * 3] = c3[0]; col[v * 3 + 1] = c3[1]; col[v * 3 + 2] = c3[2];
    uv[v * 2] = x / 8; uv[v * 2 + 1] = z / 8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(hillsIndex()); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, hillsMat()); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}
// the roads: a strip along each road at its own height, gravel shoulders easing down to the cut either side
function hillsRoadMeshes(W) {
  const N = W.nodes, h = HILL.nh, hw = W.hw, out = [], mk = () => ({ p: [], n: [], u: [] });
  const tri = (B, a, b, c) => {   // [x, y, z, u, v] each; wound to face up
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; } const L = Math.hypot(nx, ny, nz) || 1;
    for (const p of [a, b, c]) { B.p.push(p[0], p[1], p[2]); B.n.push(nx / L, ny / L, nz / L); B.u.push(p[3], p[4]); }
  };
  const flush = (B, mat) => { if (!B.p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; out.push(m); };
  const roadM = (W.osmMats && W.osmMats.road) || WMAT.road, dirtM = (W.osmMats && W.osmMats.dirt) || WMAT.dirt;
  HILL.roads.forEach((r, ri) => {
    const ids = r.ids, lift = 0.03 + (ri % 5) * 0.004;
    let R = mk(), Dt = mk(), s = 0, prev = null;
    for (let k = 0; k < ids.length; k++) {
      const P = N[ids[k]], A = N[ids[Math.max(0, k - 1)]], B = N[ids[Math.min(ids.length - 1, k + 1)]];
      let dx = B.x - A.x, dz = B.z - A.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      let mi = 1; if (k > 0 && k < ids.length - 1) { const ax = P.x - A.x, az = P.z - A.z, al = Math.hypot(ax, az) || 1, c = (ax / al) * dx + (az / al) * dz; mi = Math.min(1.5, 1 / Math.max(0.6, Math.sqrt((1 + c) / 2))); }
      const nx = -dz * mi, nz = dx * mi, y = h[P.id] + lift, yo = h[P.id] - 0.27;
      if (k) s += Math.hypot(P.x - prev.x, P.z - prev.z);
      const cur = { x: P.x, z: P.z, Lp: [P.x + nx * hw, y, P.z + nz * hw, 1, s / 8], Rp: [P.x - nx * hw, y, P.z - nz * hw, 0, s / 8],
        Lo: [P.x + nx * (hw + 1.6), yo, P.z + nz * (hw + 1.6)], Ro: [P.x - nx * (hw + 1.6), yo, P.z - nz * (hw + 1.6)] };
      if (prev) {
        tri(R, prev.Rp, prev.Lp, cur.Lp); tri(R, prev.Rp, cur.Lp, cur.Rp);
        const du = (q) => [q[0], q[1], q[2], q[0] / 3, q[2] / 3];
        tri(Dt, du(prev.Lp), du(prev.Lo), du(cur.Lo)); tri(Dt, du(prev.Lp), du(cur.Lo), du(cur.Lp));
        tri(Dt, du(prev.Rp), du(cur.Ro), du(prev.Ro)); tri(Dt, du(prev.Rp), du(cur.Rp), du(cur.Ro));
      }
      prev = cur;
      if (k && k % 40 === 0 && k < ids.length - 1) { flush(R, roadM); flush(Dt, dirtM); R = mk(); Dt = mk(); }
    }
    flush(R, roadM); flush(Dt, dirtM);
  });
  return out;
}
// the ridge line far off, drawn against the sky: what the scarp looks like from down in the city
function hillsFarInit() {
  const NA = 192, pos = new Float32Array((NA + 1) * 2 * 3), idx = [];
  for (let k = 0; k < NA; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x8090a0, fog: false, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = -3; m.frustumCulled = false; m.userData.NA = NA; HILL.far = m; scene.add(m);
}
function hillsFarUpdate(cx, cy, cz) {
  const m = HILL.far; if (!m) return;
  m.position.set(cx, cy, cz);
  if (scene.fog) m.material.color.copy(scene.fog.color).lerp(_hc.setRGB(0.16, 0.2, 0.17), 0.2);
  const F = HILL.farAt; if (Math.hypot(cx - F[0], cz - F[2]) < 120 && Math.abs(cy - F[1]) < 15) return;
  F[0] = cx; F[1] = cy; F[2] = cz;
  const NA = m.userData.NA, P = m.geometry.attributes.position, R = 1350;
  for (let k = 0; k <= NA; k++) {
    const a = k / NA * TAU, sx = Math.sin(a), sz = Math.cos(a);
    let best = -0.05;
    for (let d = 1500; d < 30000; d *= 1.035) {
      const x = cx + sx * d, z = cz + sz * d; if (x < HILL.X0 || x > HILL.X1 || z < HILL.Z0 || z > HILL.Z1) { if ((sx <= 0 && x < HILL.X0) || (sx >= 0 && x > HILL.X1)) break; continue; }
      const t = (hillsAt(x, z) - cy) / d; if (t > best) best = t;
    }
    const y = best > 0.0005 ? R * best : -40;
    P.setXYZ(k * 2, sx * R, y, sz * R); P.setXYZ(k * 2 + 1, sx * R, -40, sz * R);
  }
  P.needsUpdate = true;
}
// a fresh world: hills meshes for Perth, nothing anywhere else
function hillsInit() {
  HILL.chunks.clear(); HILL.farAt = [1e9, 0, 0];
  HILL.on = !!(W && W.hills);
  if (HILL.far) HILL.far.visible = HILL.on;
  if (!HILL.on) return;
  for (const m of hillsRoadMeshes(W)) W.group.add(m);
  if (!HILL.far) hillsFarInit();
  hillsStream(camera.position.x, camera.position.z, 99);
}
// the terrain squares near the camera; at most `budget` new ones a frame
function hillsStream(px, pz, budget) {
  if (!HILL.on) return;
  hillsFarUpdate(px, camera.position.y, pz);
  const T = HILL.CH * HILL.S, R = Math.min(2100, camera.far + 500), keep = R + 400;
  for (const [k, c] of HILL.chunks) if (Math.hypot(c.cx - px, c.cz - pz) > keep) { if (c.m) { W.group.remove(c.m); c.m.geometry.dispose(); } HILL.chunks.delete(k); }
  if (px + R < HILL.X0) return;
  let made = 0; const lim = budget || 2;
  const i0 = Math.max(0, Math.floor((px - R - HILL.X0) / T)), i1 = Math.floor((px + R - HILL.X0) / T), j0 = Math.max(0, Math.floor((pz - R - HILL.Z0) / T)), j1 = Math.floor((pz + R - HILL.Z0) / T);
  const want = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = i * 1000 + j; if (HILL.chunks.has(k)) continue;
    const cx = HILL.X0 + (i + 0.5) * T, cz = HILL.Z0 + (j + 0.5) * T, d = Math.hypot(cx - px, cz - pz); if (d > R) continue;
    want.push([d, i, j, k, cx, cz]);
  }
  want.sort((a, b) => a[0] - b[0]);
  for (const [, i, j, k, cx, cz] of want) { if (made++ >= lim) break; const m = hillsChunk(i, j); if (m) W.group.add(m); HILL.chunks.set(k, { m, cx, cz }); }
}
// the map's picture of the hills: the land shaded by height and lit from the north-west
function hillsMapShade(d, x0, z0, mpp) {
  if (!HILL.on && !(W && W.hills)) return;
  if (x0 + 256 * mpp < HILL.X0) return;
  for (let py = 0; py < 256; py++) {
    const z = z0 + (py + 0.5) * mpp;
    for (let px = 0; px < 256; px++) {
      const x = x0 + (px + 0.5) * mpp; if (x < HILL.X0) continue;
      const o = (py * 256 + px) * 4; if (d[o + 2] > 80) continue;   // water stays water
      const h = hillsAt(x, z); if (h < 0.5) continue;
      const s = mpp * 1.5, gx = (hillsAt(x + s, z) - hillsAt(x - s, z)) / (2 * s), gz = (hillsAt(x, z + s) - hillsAt(x, z - s)) / (2 * s);
      const lit = clamp(1 + (gx + gz) * -1.3, 0.78, 1.22), t = Math.min(1, h / 320), road = hillsRoadDist(x, z) < Math.max(7, mpp);
      if (road) continue;
      d[o] = clamp((61 + t * 22) * lit, 0, 255); d[o + 1] = clamp((76 + t * 4) * lit, 0, 255); d[o + 2] = clamp((49 - t * 6) * lit, 0, 255);
    }
  }
}
