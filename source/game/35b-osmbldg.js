// =====================================================================
//  1:1 PERTH BUILDINGS: every building in the map data, streamed in around you.
//  Real footprints with walls, hip roofs on the houses, flat roofs on the rest, shopfronts on the shops.
//  The ones near you get colliders (the footprint cut into boxes) and can be knocked down; what falls stays down.
// =====================================================================
const OSMB = { on: false, RT: 512, tiles: new Map(), col: new Map(), gone: new Set(), byBid: new Map(), bufs: null, sky: [], busy: null, stats: { built: 0, ms: 0 }, wrecked: new Set(), WRECKS: 48, WRECK_BLOCKS: 260000 };
const OSMB_MATS = ['house', 'brick', 'office', 'glass', 'render', 'clad', 'lime', 'shopf', 'roof'];
const OSMB_FAC = { office: [32, 28.8], house: [27.2, 27.2], brick: [28, 28.8], glass: [24, 28.8], render: [32, 28.8], clad: [27.2, 27.2], lime: [28, 32], shopf: [64, 4.4] };
const OSMB_COL = {
  flats: ['#e8dcc4', '#d9c9a3', '#f0ede6', '#cfc2a8', '#ddd3bf', '#c97b58', '#efe6d6'],
  shops: ['#efe9dd', '#e6ddd0', '#d9c6b6', '#f2dccd', '#cfc2a8', '#b9664c', '#e8e2d2'],
  office: ['#ffffff', '#e6ddd0', '#d6dce4', '#cfd6dc', '#f0e6dc'],
  brick: ['#ffffff', '#f2dccd', '#e6ddd0', '#d9c6b6', '#f0e6dc'],
  glass: ['#ffffff', '#d6ecff', '#cfe8dc', '#c8d4e8', '#e6dcc4'],
  ind: ['#c9c4b8', '#b8b8b2', '#a9aeb3', '#d4cfc4', '#9ea3a8', '#c2c8cc'],
  civic: ['#d9c6b6', '#c97b58', '#e6ddd0', '#b9664c', '#efe9dd'],
  roofFlat: ['#5f6265', '#6d6f70', '#7a7a76', '#4e5256', '#83817a', '#696b6d', '#8a8780', '#575b5f', '#3a3c3e', '#9b988f', '#56605a', '#4a4f57'],
  roofInd: ['#b5b9bd', '#9fa5ab', '#c4c7ca', '#8b9297', '#a8b0b5', '#7d8a8f', '#6f7c74'],
  // what Perth's houses are really made of: brick and tile, render, weatherboard, limestone; terracotta and Colorbond roofs
  hBrick: ['#ffffff', '#f4e2c8', '#e8d2bd', '#d9c2ae', '#fff0dc', '#cbbfb4', '#f7d9bd'],
  hRender: ['#f1ece2', '#e9dfcc', '#dcd3c2', '#f4f1ea', '#d8d0c4', '#c9d3d6', '#e6e0d0', '#efe2c8', '#d3dccf', '#b9c2c6', '#e8d6c6'],
  clad: ['#f3f0e8', '#dfe8ea', '#e7efe2', '#f3e7c9', '#d7dfe6', '#ece2d6', '#c9d7d3', '#eadfe6', '#9fb3b8', '#b8c6b0', '#d9c3a5'],
  lime: ['#ffffff', '#f6efe0', '#efe6d2', '#fbf5ea'],
  render: ['#f4f1ea', '#e6e1d6', '#d9d6cf', '#c8ccce', '#e9dfcf', '#b8bfc4', '#d7cbb7', '#a7aeb3', '#ece6dc', '#cfc4b0', '#bfb3a3', '#dfe3e2'],
  roofTile: ['#9c4a32', '#b5603f', '#7e3a2a', '#a8553a', '#3f4448', '#5e6366', '#2f4f5f', '#6a2f2a', '#4d5a44', '#8d9293', '#545a5e', '#c7c3b7', '#8a3f2c'],
  awn: ['#2f5d3a', '#1f3a5a', '#7a2a2a', '#333a40', '#8a6a2a', '#4a3a5a', '#2a6a6a', '#b03a2e', '#e0dcd0']
};
const OSMB_WALLCOL = { brick: 'hBrick', house: 'hRender', clad: 'clad', lime: 'lime', render: 'render' };
// a stable random number for each building, so it looks the same every time it streams back in
function osmbRand(id, k) { let h = (id * 2654435761 + (k || 0) * 40503) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; }
const osmbPick = (id, k, a) => a[(osmbRand(id, k) * a.length) | 0];
// colours go into the vertex buffers in linear space (three.js r128 takes vertex colours as linear), so a dark roof stays dark
const OSMB_LIN = new Map();
function osmbLin(hex) { let c = OSMB_LIN.get(hex); if (!c) { c = new THREE.Color(hex).convertSRGBToLinear(); OSMB_LIN.set(hex, c); } return c; }
// ---------- growable vertex buffers, one per material, reused for every tile ----------
class OsmBuf {
  constructor() { this.p = new Float32Array(48000); this.n = new Float32Array(48000); this.c = new Float32Array(48000); this.u = new Float32Array(32000); this.v = 0; }
  need(k) {
    const want = (this.v + k) * 3; if (want <= this.p.length) return;
    const L = Math.max(this.p.length * 2, want + 3000), g = (a, m) => { const b = new Float32Array(m); b.set(a); return b; };
    this.p = g(this.p, L); this.n = g(this.n, L); this.c = g(this.c, L); this.u = g(this.u, L / 3 * 2);
  }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    const i = this.v * 3, j = this.v * 2;
    this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z; this.n[i] = nx; this.n[i + 1] = ny; this.n[i + 2] = nz;
    this.c[i] = col.r; this.c[i + 1] = col.g; this.c[i + 2] = col.b; this.u[j] = u; this.u[j + 1] = v; this.v++;
  }
  geo() {
    const g = new THREE.BufferGeometry(), v = this.v;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, v * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, v * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, v * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.u.slice(0, v * 2), 2));
    g.computeBoundingSphere(); return g;
  }
}
// ---------- what a building looks like: its outline, how tall, which walls and roof ----------
const _ox = new Float64Array(80), _oz = new Float64Array(80), _ocol = new THREE.Color(), _rcol = new THREE.Color();
// the outline into _ox/_oz, counter-clockwise (x right, z up), returns the number of points
function osmbRing(D, id) {
  let n = 0;
  if (id >= 0) {
    const B = D.B, o = B.off[id] * 2, k = B.cnt[id];
    for (let j = 0; j < k; j++) { _ox[n] = B.v[o + j * 2]; _oz[n] = B.v[o + j * 2 + 1]; n++; }
    if (n > 3 && Math.abs(_ox[n - 1] - _ox[0]) < 0.01 && Math.abs(_oz[n - 1] - _oz[0]) < 0.01) n--;
  } else {
    const F = D.F, f = -1 - id, c = Math.cos(F.a[f]), s = Math.sin(F.a[f]), hx = F.w[f] / 2, hz = F.d[f] / 2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { _ox[n] = F.x[f] + c * hx * sx - s * hz * sz; _oz[n] = F.z[f] + s * hx * sx + c * hz * sz; n++; }
  }
  let A = 0; for (let i = 0, j = n - 1; i < n; j = i++) A += _ox[j] * _oz[i] - _ox[i] * _oz[j];
  if (A < 0) for (let i = 0, j = n - 1; i < j; i++, j--) { let t = _ox[i]; _ox[i] = _ox[j]; _ox[j] = t; t = _oz[i]; _oz[i] = _oz[j]; _oz[j] = t; }
  return n;
}
// its shape: wall height, roof, materials, colours (the same answer every time for the same building)
function osmbShape(D, id, n) {
  const t = id >= 0 ? D.B.t[id] : 0, h = id >= 0 ? D.B.h[id] : 5, R = k => osmbRand(id < 0 ? 5e6 - id : id, k);
  const S = { t, wallH: Math.max(2.6, h), hip: false, rise: 0, wall: 'brick', col: '#e6ddd0', roofCol: '#8c8f93', shop: false };
  // the box that best fits it, lined up with its longest side (hip roofs go on this)
  let best = 0, ax = 1, az = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) { const dx = _ox[i] - _ox[j], dz = _oz[i] - _oz[j], l = dx * dx + dz * dz; if (l > best) { best = l; const L = Math.sqrt(l); ax = dx / L; az = dz / L; } }
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, A = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) { const a = _ox[i] * ax + _oz[i] * az, b = -_ox[i] * az + _oz[i] * ax; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; A += _ox[j] * _oz[i] - _ox[i] * _oz[j]; }
  A /= 2; const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
  S.obb = { cx: ca * ax - cb * az, cz: ca * az + cb * ax, ax, az, L: (a1 - a0) / 2, W: (b1 - b0) / 2, fit: A / Math.max(1, (a1 - a0) * (b1 - b0)) };
  S.area = A;
  if (t === 0 || (t === 1 && h < 9) || t === 6) {   // houses (and small flats and sheds): walls, then a hip roof if it is near enough to a rectangle
    const small = Math.min(S.obb.L, S.obb.W);
    S.hip = (id < 0 || S.obb.fit > 0.78) && small < 14 && small > 1.6;
    S.wallH = t === 6 ? Math.max(2.4, Math.min(h, 3.4)) : h < 6.5 ? (R(1) < 0.12 ? 5.9 : 3.1) : Math.max(5.6, h - 2.2);
    if (S.hip) S.rise = Math.min(t === 6 ? 1.2 : 2.6, (small + 0.4) * (t === 6 ? 0.25 : 0.47));
    const r = R(2);
    S.wall = t === 6 ? 'roof' : t === 1 ? (r < 0.4 ? 'brick' : r < 0.8 ? 'render' : 'house') : r < 0.42 ? 'brick' : r < 0.68 ? 'house' : r < 0.84 ? 'clad' : r < 0.94 ? 'render' : 'lime';
    S.col = t === 6 ? osmbPick(id, 3, OSMB_COL.ind) : osmbPick(id, 3, OSMB_COL[OSMB_WALLCOL[S.wall]]);
    S.roofCol = t === 6 ? osmbPick(id, 4, OSMB_COL.roofInd) : osmbPick(id, 4, OSMB_COL.roofTile);
    S.gable = S.hip && t !== 6 && R(5) < 0.38;
  } else if (t === 1) { const r = R(2); S.wall = r < 0.38 ? 'brick' : r < 0.78 ? 'render' : r < 0.9 ? 'house' : 'lime'; S.col = osmbPick(id, 3, OSMB_COL[OSMB_WALLCOL[S.wall]]); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  else if (t === 2) { const r = R(2); S.shop = true; S.wallH = Math.max(4.8, h); S.wall = r < 0.34 ? 'brick' : r < 0.62 ? 'render' : r < 0.84 ? 'office' : 'lime'; S.col = osmbPick(id, 3, S.wall === 'office' ? OSMB_COL.shops : OSMB_COL[OSMB_WALLCOL[S.wall]]); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  else if (t === 3) {
    const r = R(2); S.wall = h >= 48 ? (r < 0.62 ? 'glass' : 'office') : h <= 32 ? (r < 0.34 ? 'brick' : r < 0.6 ? 'office' : r < 0.82 ? 'render' : r < 0.9 ? 'lime' : 'glass') : (r < 0.3 ? 'brick' : r < 0.6 ? 'office' : r < 0.75 ? 'render' : 'glass');
    S.col = osmbPick(id, 3, OSMB_COL[OSMB_WALLCOL[S.wall]] || OSMB_COL[S.wall] || OSMB_COL.office); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat);
  } else if (t === 4) { S.wall = 'roof'; S.col = osmbPick(id, 3, OSMB_COL.ind); S.roofCol = osmbPick(id, 4, OSMB_COL.roofInd); S.wallH = Math.max(4, Math.min(h, 14)); }
  else { const r = R(2); S.wall = r < 0.5 ? 'brick' : r < 0.8 ? 'lime' : 'render'; S.col = osmbPick(id, 3, S.wall === 'brick' ? OSMB_COL.civic : OSMB_COL[OSMB_WALLCOL[S.wall]]); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  // a parapet round the flat roofs of anything bigger than a house (with plant and air-conditioners on top)
  S.par = !S.hip && t !== 0 && t !== 6 && t !== 4 && S.wallH > 5.5 && S.area > 60 ? (S.wall === 'glass' ? 1.3 : 0.9) : 0;
  v2HouseShape(D, id, S);   // the builder's house type (35m-mapv2.js)
  [S.base, S.skirt] = v2Base(D, id);
  if (id >= 0 && (TWR_LOOK.has(id) || ATRM.look.has(id))) { towerLook(id, S); S.par = 0; }   // BHP, Central Park and the rest (35t-towers.js)
  S.top = S.wallH + S.rise + S.par;
  return S;
}
// ---------- geometry ----------
function osmbWalls(bufs, n, y0, y1, mat, col, ou, ov) {
  const b = bufs[mat], [tu, tv] = OSMB_FAC[mat] || [8, 8]; b.need(n * 6);
  let per = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = _ox[i], z0 = _oz[i], x1 = _ox[j], z1 = _oz[j], dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 0.05) continue;
    const nx = dz / L, nz = -dx / L, u0 = ou - per / tu, u1 = ou - (per + L) / tu, v0 = y0 / tv + ov, v1 = y1 / tv + ov; per += L;
    b.vert(x0, y0, z0, nx, 0, nz, u0, v0, col); b.vert(x0, y1, z0, nx, 0, nz, u0, v1, col); b.vert(x1, y1, z1, nx, 0, nz, u1, v1, col);
    b.vert(x0, y0, z0, nx, 0, nz, u0, v0, col); b.vert(x1, y1, z1, nx, 0, nz, u1, v1, col); b.vert(x1, y0, z1, nx, 0, nz, u1, v0, col);
  }
}
const _rv = [];
function osmbFlatRoof(bufs, n, y, col) {
  const b = bufs.roof; while (_rv.length < n) _rv.push(new THREE.Vector2());
  const cont = _rv.slice(0, n); for (let i = 0; i < n; i++) cont[i].set(_ox[i], _oz[i]);
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(cont, []); } catch (e) { tris = []; }
  b.need(tris.length * 3);
  for (const [a, c, d] of tris) {
    let ia = a, ib = c, ic = d;
    // seen from above, three.js wants them clockwise in x/z
    if ((_ox[ib] - _ox[ia]) * (_oz[ic] - _oz[ia]) - (_ox[ic] - _ox[ia]) * (_oz[ib] - _oz[ia]) > 0) { const t = ib; ib = ic; ic = t; }
    b.vert(_ox[ia], y, _oz[ia], 0, 1, 0, 0.004, 0.004, col); b.vert(_ox[ib], y, _oz[ib], 0, 1, 0, 0.004, 0.004, col); b.vert(_ox[ic], y, _oz[ic], 0, 1, 0, 0.004, 0.004, col);
  }
}
function osmbTri(b, ax, ay, az, bx, by, bz, cx, cy, cz, col) {
  let ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (ny < 0) { const tx = bx, ty = by, tz = bz; bx = cx; by = cy; bz = cz; cx = tx; cy = ty; cz = tz; nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  b.vert(ax, ay, az, nx, ny, nz, 0.01, 0.01, col); b.vert(bx, by, bz, nx, ny, nz, 0.01, 0.01, col); b.vert(cx, cy, cz, nx, ny, nz, 0.01, 0.01, col);
}
function osmbHipRoof(bufs, O, y0, rise, col) {
  const b = bufs.roof; b.need(18);
  let ax = O.ax, az = O.az, L = O.L + 0.38, S = O.W + 0.38;
  if (S > L) { const t = L; L = S; S = t; const tx = ax; ax = -az; az = tx; }
  const bx = -az, bz = ax, k = L - S, cx = O.cx, cz = O.cz, y1 = y0 + rise, ye = y0 - 0.06;
  const c00x = cx - ax * L - bx * S, c00z = cz - az * L - bz * S, c10x = cx + ax * L - bx * S, c10z = cz + az * L - bz * S;
  const c11x = cx + ax * L + bx * S, c11z = cz + az * L + bz * S, c01x = cx - ax * L + bx * S, c01z = cz - az * L + bz * S;
  const r0x = cx - ax * k, r0z = cz - az * k, r1x = cx + ax * k, r1z = cz + az * k;
  osmbTri(b, c00x, ye, c00z, c10x, ye, c10z, r1x, y1, r1z, col); osmbTri(b, c00x, ye, c00z, r1x, y1, r1z, r0x, y1, r0z, col);
  osmbTri(b, c11x, ye, c11z, c01x, ye, c01z, r0x, y1, r0z, col); osmbTri(b, c11x, ye, c11z, r0x, y1, r0z, r1x, y1, r1z, col);
  osmbTri(b, c10x, ye, c10z, c11x, ye, c11z, r1x, y1, r1z, col); osmbTri(b, c01x, ye, c01z, c00x, ye, c00z, r0x, y1, r0z, col);
  // the underside of the eaves, so the roof doesn't look paper-thin from below
  const sh = _rcol.copy(col).multiplyScalar(0.55);
  for (const [px, pz, qx, qz] of [[c00x, c00z, c10x, c10z], [c10x, c10z, c11x, c11z], [c11x, c11z, c01x, c01z], [c01x, c01z, c00x, c00z]]) {
    b.need(3); b.vert(px, ye, pz, 0, -1, 0, 0.01, 0.01, sh); b.vert(cx, ye, cz, 0, -1, 0, 0.01, 0.01, sh); b.vert(qx, ye, qz, 0, -1, 0, 0.01, 0.01, sh);
  }
}
// a gable roof: the ridge runs the full length, with the wall carried up into a triangle at each end
function osmbGableRoof(bufs, O, y0, rise, col, wallCol) {
  const b = bufs.roof; b.need(30);
  let ax = O.ax, az = O.az, L = O.L, S = O.W + 0.38;
  if (S > L + 0.38) { const t = L; L = S - 0.38; S = t + 0.38; const tx = ax; ax = -az; az = tx; }
  L += 0.12;
  const bx = -az, bz = ax, cx = O.cx, cz = O.cz, y1 = y0 + rise, ye = y0 - 0.06;
  const c00x = cx - ax * L - bx * S, c00z = cz - az * L - bz * S, c10x = cx + ax * L - bx * S, c10z = cz + az * L - bz * S;
  const c11x = cx + ax * L + bx * S, c11z = cz + az * L + bz * S, c01x = cx - ax * L + bx * S, c01z = cz - az * L + bz * S;
  const r0x = cx - ax * L, r0z = cz - az * L, r1x = cx + ax * L, r1z = cz + az * L;
  osmbTri(b, c00x, ye, c00z, c10x, ye, c10z, r1x, y1, r1z, col); osmbTri(b, c00x, ye, c00z, r1x, y1, r1z, r0x, y1, r0z, col);
  osmbTri(b, c11x, ye, c11z, c01x, ye, c01z, r0x, y1, r0z, col); osmbTri(b, c11x, ye, c11z, r0x, y1, r0z, r1x, y1, r1z, col);
  // the gable ends, facing out
  const end = (px, pz, qx, qz, rx, rz, nx, nz) => { const k = S - 0.38, ex = bx * k, ez = bz * k, mx = (px + qx) / 2, mz = (pz + qz) / 2;
    const A = [mx - ex, y0 - 0.06, mz - ez], B = [mx + ex, y0 - 0.06, mz + ez], Cc = [rx, y1 - 0.12, rz];
    // wound so its face points out (the cross product's x and z against the outward direction)
    const fx = (B[1] - A[1]) * (Cc[2] - A[2]) - (B[2] - A[2]) * (Cc[1] - A[1]), fz = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
    const P = fx * nx + fz * nz > 0 ? [A, B, Cc] : [B, A, Cc];
    for (const v of P) b.vert(v[0], v[1], v[2], nx, 0, nz, 0.01, 0.01, wallCol); };
  end(c00x, c00z, c01x, c01z, r0x, r0z, -ax, -az); end(c10x, c10z, c11x, c11z, r1x, r1z, ax, az);
  const sh = _rcol.copy(col).multiplyScalar(0.55);
  for (const [px, pz, qx, qz] of [[c00x, c00z, c10x, c10z], [c11x, c11z, c01x, c01z]]) { b.need(3); b.vert(px, ye, pz, 0, -1, 0, 0.01, 0.01, sh); b.vert(cx, ye, cz, 0, -1, 0, 0.01, 0.01, sh); b.vert(qx, ye, qz, 0, -1, 0, 0.01, 0.01, sh); }
}
// the inside face of a parapet (the outline the other way round)
function osmbWallsIn(b, n, y0, y1, col) {
  b.need(n * 6);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = _ox[i], z0 = _oz[i], x1 = _ox[j], z1 = _oz[j], dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 0.05) continue;
    const nx = -dz / L, nz = dx / L;
    b.vert(x1, y0, z1, nx, 0, nz, 0.01, 0.01, col); b.vert(x1, y1, z1, nx, 0, nz, 0.01, 0.01, col); b.vert(x0, y1, z0, nx, 0, nz, 0.01, 0.01, col);
    b.vert(x1, y0, z1, nx, 0, nz, 0.01, 0.01, col); b.vert(x0, y1, z0, nx, 0, nz, 0.01, 0.01, col); b.vert(x0, y0, z0, nx, 0, nz, 0.01, 0.01, col);
  }
}
// a box lined up with (ax, az): top and four sides
const _ccol = new THREE.Color();
function osmbCube(b, cx, cz, ax, az, hl, hw2, y0, h, col) {
  b.need(30); const bx = -az, bz = ax, y1 = y0 + h, sd = _ccol.copy(col).multiplyScalar(0.82);
  const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + ax * hl * u + bx * hw2 * v, cz + az * hl * u + bz * hw2 * v]);
  b.vert(P[0][0], y1, P[0][1], 0, 1, 0, 0.01, 0.01, col); b.vert(P[2][0], y1, P[2][1], 0, 1, 0, 0.01, 0.01, col); b.vert(P[1][0], y1, P[1][1], 0, 1, 0, 0.01, 0.01, col);
  b.vert(P[0][0], y1, P[0][1], 0, 1, 0, 0.01, 0.01, col); b.vert(P[3][0], y1, P[3][1], 0, 1, 0, 0.01, 0.01, col); b.vert(P[2][0], y1, P[2][1], 0, 1, 0, 0.01, 0.01, col);
  for (let i = 0; i < 4; i++) {
    const A = P[i], B = P[(i + 1) % 4], dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L;
    const [p, q] = (nx * (A[0] - cx) + nz * (A[1] - cz)) > 0 ? [A, B] : [B, A], s2 = (nx * (A[0] - cx) + nz * (A[1] - cz)) > 0 ? 1 : -1;
    b.vert(p[0], y0, p[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd); b.vert(p[0], y1, p[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd); b.vert(q[0], y1, q[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd);
    b.vert(p[0], y0, p[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd); b.vert(q[0], y1, q[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd); b.vert(q[0], y0, q[1], nx * s2, 0, nz * s2, 0.01, 0.01, sd);
  }
}
function osmbInside(n, x, z) { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { if ((_oz[i] > z) !== (_oz[j] > z) && x < (_ox[j] - _ox[i]) * (z - _oz[i]) / (_oz[j] - _oz[i]) + _ox[i]) c = !c; } return c; }
const OSMB_BITS = [['#c9cbc8', 0.7, 0.5, 1.0], ['#b4b8bb', 0.9, 0.6, 1.2], ['#8a8f94', 1.1, 1.1, 1.8], ['#d5d2c8', 0.6, 0.6, 0.9]];
// air-conditioners, plant rooms and a lift overrun on a flat roof
function osmbRoofBits(bufs, n, id, S) {
  const O = S.obb, y = S.wallH, k = S.area < 300 ? 1 + (osmbRand(id, 11) * 2 | 0) : 2 + (osmbRand(id, 11) * 3 | 0);
  for (let i = 0; i < k; i++) {
    const u = (osmbRand(id, 20 + i) - 0.5) * 1.3 * Math.max(0, O.L - 2), v = (osmbRand(id, 40 + i) - 0.5) * 1.3 * Math.max(0, O.W - 2);
    const x = O.cx + O.ax * u - O.az * v, z = O.cz + O.az * u + O.ax * v; if (!osmbInside(n, x, z)) continue;
    const big = i === 0 && S.wallH > 13 && S.area > 250, B = big ? null : OSMB_BITS[(osmbRand(id, 60 + i) * OSMB_BITS.length) | 0];
    if (big) osmbCube(bufs.roof, x, z, O.ax, O.az, 1.7, 1.5, y, 2.8, _rcol.copy(osmbLin(S.col)).multiplyScalar(0.85));
    else osmbCube(bufs.roof, x, z, O.ax, O.az, B[1], B[2], y, B[3], _rcol.copy(osmbLin(B[0])).multiplyScalar(0.55));
  }
}
// a shop's awning over the footpath, on the walls that face a road
const _aq = [];
function osmbAwnings(bufs, n, id) {
  if (!W._eg) return;
  const b = bufs.roof, hw = W.hw, col = _rcol.copy(osmbLin(osmbPick(id, 9, OSMB_COL.awn))), under = new THREE.Color().copy(col).multiplyScalar(0.5), y0 = 3.25, y1 = 3.45, out = 2.3;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = _ox[i], z0 = _oz[i], x1 = _ox[j], z1 = _oz[j], dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 5) continue;
    const ux = dx / L, uz = dz / L, nx = uz, nz = -ux, mx = (x0 + x1) / 2 + nx * 8, mz = (z0 + z1) / 2 + nz * 8;
    W._eg.query(mx - hw - 6, mz - hw - 6, mx + hw + 6, mz + hw + 6, _aq);
    let near = false;
    for (const e of _aq) { const A = W.nodes[e.a], B = W.nodes[e.b], ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez || 1e-9, t = clamp(((mx - A.x) * ex + (mz - A.z) * ez) / L2, 0, 1); if (Math.hypot(mx - A.x - ex * t, mz - A.z - ez * t) < hw + 5) { near = true; break; } }
    if (!near) continue;
    const ax = x0 + ux * 0.4, az = z0 + uz * 0.4, bx = x1 - ux * 0.4, bz = z1 - uz * 0.4, ox = nx * out, oz = nz * out;
    b.need(18);
    b.vert(ax, y1, az, 0, 1, 0, 0.01, 0.01, col); b.vert(bx + ox, y1, bz + oz, 0, 1, 0, 0.01, 0.01, col); b.vert(bx, y1, bz, 0, 1, 0, 0.01, 0.01, col);
    b.vert(ax, y1, az, 0, 1, 0, 0.01, 0.01, col); b.vert(ax + ox, y1, az + oz, 0, 1, 0, 0.01, 0.01, col); b.vert(bx + ox, y1, bz + oz, 0, 1, 0, 0.01, 0.01, col);
    b.vert(ax, y0, az, 0, -1, 0, 0.01, 0.01, under); b.vert(bx, y0, bz, 0, -1, 0, 0.01, 0.01, under); b.vert(bx + ox, y0, bz + oz, 0, -1, 0, 0.01, 0.01, under);
    b.vert(ax, y0, az, 0, -1, 0, 0.01, 0.01, under); b.vert(bx + ox, y0, bz + oz, 0, -1, 0, 0.01, 0.01, under); b.vert(ax + ox, y0, az + oz, 0, -1, 0, 0.01, 0.01, under);
    b.vert(ax + ox, y0, az + oz, nx, 0, nz, 0.01, 0.01, col); b.vert(bx + ox, y1, bz + oz, nx, 0, nz, 0.01, 0.01, col); b.vert(ax + ox, y1, az + oz, nx, 0, nz, 0.01, 0.01, col);
    b.vert(ax + ox, y0, az + oz, nx, 0, nz, 0.01, 0.01, col); b.vert(bx + ox, y0, bz + oz, nx, 0, nz, 0.01, 0.01, col); b.vert(bx + ox, y1, bz + oz, nx, 0, nz, 0.01, 0.01, col);
  }
}
// one building into the tile's buffers; returns where its vertices went, for knocking it down later
function osmbEmit(D, id, bufs) {
  const n = osmbRing(D, id); if (n < 3) return null;
  const S = osmbShape(D, id, n), seg = [], mark = m => [m, bufs[m].v];
  const ou = ((osmbRand(id, 7) * 8) | 0) / 8, ov = ((osmbRand(id, 8) * 8) | 0) / 8;
  _ocol.copy(osmbLin(S.col));
  const used = new Set([S.wall, 'roof']); if (S.shop) used.add('shopf');
  const st = {}; for (const m of used) st[m] = bufs[m].v;
  if (S.shop) { osmbWalls(bufs, n, 0, 4.4, 'shopf', _rcol.setRGB(1, 1, 1), ou, 0); osmbWalls(bufs, n, 4.4, S.wallH, S.wall, _ocol, ou, ov); }
  else osmbWalls(bufs, n, 0, S.wallH, S.wall, _ocol, ou, ov);
  if (S.skirt > 0.05) osmbWalls(bufs, n, -S.skirt, 0, S.shop ? 'shopf' : S.wall, _ocol, ou, ov);   // down to the ground on its low side
  if (S.par) {   // the parapet: a band of trim, a shade off the walls
    const tr = osmbLin(S.col).clone().multiplyScalar(osmbRand(id, 12) < 0.5 ? 0.72 : 1.08);
    osmbWalls(bufs, n, S.wallH, S.wallH + S.par, 'roof', tr, 0, 0); osmbWallsIn(bufs.roof, n, S.wallH, S.wallH + S.par, tr.multiplyScalar(0.8));
  }
  const wallCol = S.wall === 'brick' ? osmbLin(S.col).clone().multiply(_rcol.setRGB(0.55, 0.24, 0.16)) : osmbLin(S.col).clone().multiplyScalar(0.85);   // a gable end in the colour the brick texture gives the walls
  _ocol.copy(osmbLin(S.roofCol));
  if (S.hip && S.gable) osmbGableRoof(bufs, S.obb, S.wallH, S.rise, _ocol, wallCol);
  else if (S.hip) osmbHipRoof(bufs, S.obb, S.wallH, S.rise, _ocol); else osmbFlatRoof(bufs, n, S.wallH, _ocol.multiplyScalar(0.45));
  if (S.par && S.area > 80) osmbRoofBits(bufs, n, id, S);
  if (S.shop) osmbAwnings(bufs, n, id);
  v2HouseExtras(bufs, n, id, S);
  v2Lift(bufs, st, S.base);
  for (const m of used) if (bufs[m].v > st[m]) seg.push([m, st[m], bufs[m].v - st[m]]);
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < n; i++) { if (_ox[i] < x0) x0 = _ox[i]; if (_ox[i] > x1) x1 = _ox[i]; if (_oz[i] < z0) z0 = _oz[i]; if (_oz[i] > z1) z1 = _oz[i]; }
  return { id, seg, x0, z0, x1, z1, top: S.top, col: S.col, wall: S.wall, wallH: S.wallH, hip: S.hip, rise: S.rise, shop: S.shop };
}
// ---------- knocking them down: each building is a structure (61-destruct.js), made when it first streams in ----------
// The same as the game's own buildings: the first real hit turns it into blocks (61v-voxels.js, in its own footprint's
// shape), which explosions, rams and planes knock out; it falls when its footing goes.
function osmbStruct(D, id, box) {
  let s = OSMB.byBid.get(id); if (s) return s;
  const b = box && box.wall ? box : osmbBox(D, id); if (!b) return null;
  const base = b.base || 0; s = newStruct(b.x0, b.z0, b.x1, b.z1, base, base + b.top, b.col, 'bldg'); s.osm = id; s.refs = 0;
  const pitched = b.hip && b.wall !== 'roof'; if (pitched) s.voxTop = b.wallH;   // blocks up to the eaves; the roof stays a roof
  const [tu, tv] = OSMB_FAC[b.wall] || [8, 8], ov = ((osmbRand(id, 8) * 8) | 0) / 8;   // the blocks' windows line up with the walls' rows
  s.bldgs.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: base, h: pitched ? b.wallH : b.top, tex: b.wall, col: b.col, street: !!b.shop, _uvp: [tu, tv, 0, ov], osm: true });
  OSMB.byBid.set(id, s); STR.grid.insert(s, s.x0, s.z0, s.x1, s.z1);
  return s;
}
function osmbBox(D, id) { const n = osmbRing(D, id); if (n < 3) return null; const S = osmbShape(D, id, n); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < n; i++) { if (_ox[i] < x0) x0 = _ox[i]; if (_ox[i] > x1) x1 = _ox[i]; if (_oz[i] < z0) z0 = _oz[i]; if (_oz[i] > z1) z1 = _oz[i]; } return { x0, z0, x1, z1, top: S.top, col: S.col, wall: S.wall, wallH: S.wallH, hip: S.hip, rise: S.rise, shop: S.shop, base: S.base }; }
// the footprint, for the blocks
function osmbFoot(s) { const n = osmbRing(W.osm, s.osm), P = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P[i * 2] = _ox[i]; P[i * 2 + 1] = _oz[i]; } return P; }
function osmbRelease(s) {
  if (--s.refs > 0 || STR.active.includes(s)) return;
  if (s.vox && !s.state) {   // in blocks, and nothing near it is loaded any more
    if (s.vox.left < s.vox.total) { OSMB.wrecked.add(s); osmbWreckCap(); return; }   // knocked about: kept as it is, holes and all, for when you come back
    voxDissolve(s, true); s.vox = null;   // not a block gone: it's a whole building again
  }
  osmbForget(s);
}
function osmbForget(s) {
  OSMB.wrecked.delete(s);
  if (s.rubbleM) { const rm = s.rubbleM; W.group.remove(rm); rm.geometry.dispose(); const i = STR.rubble.indexOf(rm); if (i >= 0) STR.rubble.splice(i, 1); s.rubbleM = null; }
  OSMB.byBid.delete(s.osm); STR.grid.remove(s, s.x0, s.z0, s.x1, s.z1);
}
// Too many wrecks kept out of sight (or too many blocks in them): the one furthest away is dealt with. Badly
// smashed, it has come down by the time you get back; a few holes, and they've been patched up.
function osmbWreckCap() {
  for (let k = 0; k < 8; k++) {
    let blocks = 0; for (const s of OSMB.wrecked) blocks += s.vox ? s.vox.total : 0;
    if (OSMB.wrecked.size <= OSMB.WRECKS && blocks <= OSMB.WRECK_BLOCKS) return;
    const c = camera.position; let far = null, fd = -1;
    for (const s of OSMB.wrecked) { if (s.refs > 0) continue; const d = Math.hypot((s.x0 + s.x1) / 2 - c.x, (s.z0 + s.z1) / 2 - c.z); if (d > fd) { fd = d; far = s; } }
    if (!far) return;
    const fell = far.vox && far.vox.left < far.vox.total * 0.6;
    voxDissolve(far, true); far.vox = null;
    if (fell) { far.state = 2; osmbCollapsed(far); }   // remembered, on the map, and the other players hear
    osmbForget(far);
  }
}
// collapseStruct (61-destruct.js) calls this: remember it, update the map, tell the other players
function osmbCollapsed(s) {
  OSMB.gone.add(s.osm); OSM_MAP.gone.add(s.osm); osmMapDirty((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
  if (!s.netRemote && !BOOM.quietNet) netFx(['co', s.osm]);
}
function osmbNetCollapse(id, quiet) {
  if (!OSMB.on || !Number.isFinite(id) || OSMB.gone.has(id)) return;
  const s = OSMB.byBid.get(id);
  if (s && !s.state) { s.netRemote = true; s.byPlayer = false; collapseStruct(s, (s.x0 + s.x1) / 2 + rand(-5, 5), (s.z0 + s.z1) / 2 + rand(-5, 5), quiet); return; }
  OSMB.gone.add(id); OSM_MAP.gone.add(id);
  const b = osmbBox(W.osm, id); if (b) osmMapDirty((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  for (const T of OSMB.tiles.values()) if (T.state === 2 && T.ids.includes(id)) T.stale = true;   // drawn but not loaded as a structure: redraw that tile without it
}
// ---------- streaming: draw tiles (512 m) out to the fog, collider tiles (256 m) close by ----------
function osmbInit() {
  osmbClear(); if (!W || !W.osm) { OSMB.on = false; return; }
  OSMB.on = true; OSMB.gone = new Set(OSM_MAP.gone);
  if (!OSMB.bufs) { OSMB.bufs = {}; for (const m of OSMB_MATS) OSMB.bufs[m] = new OsmBuf(); }
  const D = W.osm, t = D.bt; OSMB.RNX = Math.ceil(t.NX / 2); OSMB.RNZ = Math.ceil(t.NZ / 2);
  osmbSkyline();
  const sp = W.spawns && W.spawns[0] ? laneSpawnPoint(W.spawns[0]) : { x: 0, z: 0 };
  osmbStream(0, sp.x, sp.z, 420);   // what you can see from where you start, before the first frame
}
function osmbClear() {
  for (const T of OSMB.tiles.values()) osmbDropTile(T, true);
  for (const C of OSMB.col.values()) osmbDropCol(C, true);
  for (const m of OSMB.sky) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
  OSMB.tiles.clear(); OSMB.col.clear(); OSMB.byBid.clear(); OSMB.sky = []; OSMB.busy = null; OSMB.wrecked = new Set();
}
// the city towers, drawn simply, so the skyline is there from right across the map
function osmbSkyline() {
  const D = W.osm, B = D.B, mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  OSMB.skyMat = mat; const bufs = { roof: new OsmBuf() }, col = new THREE.Color();
  for (let id = 0; id < B.n; id++) {
    if (B.h[id] < 55 || osmBldHidden(W, id)) continue;
    const n = osmbRing(D, id); if (n < 3) continue;
    const b = bufs.roof; b.v = 0; col.set('#9aa6b4').lerp(C(osmbRand(id, 2) < 0.5 ? '#c8d4e2' : '#7f8c9a'), osmbRand(id, 3)); if (TWR_LOOK.has(id)) col.set(TWR_LOOK.get(id).col).multiplyScalar(0.85);
    osmbWalls({ roof: b }, n, 0, B.h[id], 'roof', col, 0, 0); osmbFlatRoof({ roof: b }, n, B.h[id], col);
    const m = new THREE.Mesh(b.geo(), mat); m.userData.bid = id; m.userData.rk = osmbRKey((B.bx[id * 4] + B.bx[id * 4 + 2]) / 2, (B.bx[id * 4 + 1] + B.bx[id * 4 + 3]) / 2);
    m.renderOrder = -1; W.group.add(m); OSMB.sky.push(m);
  }
}
function osmbRKey(x, z) { const t = W.osm.bt, ri = clamp(Math.floor((x - t.X0) / OSMB.RT), 0, OSMB.RNX - 1), rj = clamp(Math.floor((z - t.Z0) / OSMB.RT), 0, OSMB.RNZ - 1); return rj * OSMB.RNX + ri; }
function osmbStream(dt, px, pz, forceR, qx, qz) {
  if (qx == null) { qx = px; qz = pz; }
  if (!OSMB.on) return;
  const D = W.osm, t = D.bt, RT = OSMB.RT;
  const far = forceR || Math.min(1700, (scene.fog ? scene.fog.far : 600) + 260), keep = far + 380;
  // draw tiles: queue the ones in range, drop the far ones
  const i0 = clamp(Math.floor((px - far - t.X0) / RT), 0, OSMB.RNX - 1), i1 = clamp(Math.floor((px + far - t.X0) / RT), 0, OSMB.RNX - 1);
  const j0 = clamp(Math.floor((pz - far - t.Z0) / RT), 0, OSMB.RNZ - 1), j1 = clamp(Math.floor((pz + far - t.Z0) / RT), 0, OSMB.RNZ - 1);
  let want = null, wd = 1e18;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cx = t.X0 + (i + 0.5) * RT, cz = t.Z0 + (j + 0.5) * RT, dx = Math.max(0, Math.abs(px - cx) - RT / 2), dz = Math.max(0, Math.abs(pz - cz) - RT / 2), d = dx * dx + dz * dz;
    if (d > far * far) continue;
    const k = j * OSMB.RNX + i, T = OSMB.tiles.get(k);
    if (T && T.state === 2 && !T.stale) continue;
    if (d < wd) { wd = d; want = k; }
  }
  for (const T of OSMB.tiles.values()) {
    const dx = Math.max(0, Math.abs(px - T.cx) - RT / 2), dz = Math.max(0, Math.abs(pz - T.cz) - RT / 2);
    if (dx * dx + dz * dz > keep * keep && !T.structs.some(s => STR.active.includes(s))) osmbDropTile(T);
  }
  // build: a slice of a tile per frame (all of it when loading)
  const t0 = performance.now(), budget = forceR ? 1e9 : 5;
  if (!OSMB.busy && want != null) OSMB.busy = osmbStartTile(want);
  while (OSMB.busy && performance.now() - t0 < budget) {
    if (osmbStep(OSMB.busy, forceR ? 1e9 : 60)) {
      OSMB.busy = null;
      if (!forceR) break;
      let next = null, nd = 1e18;   // loading: keep going until everything in range is built
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * OSMB.RNX + i, T = OSMB.tiles.get(k); if (T && T.state === 2) continue; const cx = t.X0 + (i + 0.5) * RT, cz = t.Z0 + (j + 0.5) * RT, dx = Math.max(0, Math.abs(px - cx) - RT / 2), dz = Math.max(0, Math.abs(pz - cz) - RT / 2), d = dx * dx + dz * dz; if (d <= far * far && d < nd) { nd = d; next = k; } }
      if (next != null) OSMB.busy = osmbStartTile(next);
    }
  }
  OSMB.stats.ms = performance.now() - t0;
  // colliders close by
  const CR = 400, ci0 = clamp(Math.floor((qx - CR - t.X0) / t.T), 0, t.NX - 1), ci1 = clamp(Math.floor((qx + CR - t.X0) / t.T), 0, t.NX - 1), cj0 = clamp(Math.floor((qz - CR - t.Z0) / t.T), 0, t.NZ - 1), cj1 = clamp(Math.floor((qz + CR - t.Z0) / t.T), 0, t.NZ - 1);
  let made = 0;
  for (let j = cj0; j <= cj1; j++) for (let i = ci0; i <= ci1; i++) {
    const k = j * t.NX + i; if (OSMB.col.has(k)) continue;
    const cx = t.X0 + (i + 0.5) * t.T, cz = t.Z0 + (j + 0.5) * t.T; if (Math.hypot(qx - cx, qz - cz) > CR + 60) continue;
    if (made++ < (forceR ? 99 : 2)) osmbMakeCol(k);
  }
  for (const C of OSMB.col.values()) if (Math.hypot(qx - C.cx, qz - C.cz) > CR + 420 && !C.structs.some(s => STR.active.includes(s))) osmbDropCol(C);
  // the simple skyline towers stand in until their tile is drawn properly
  for (const m of OSMB.sky) { const T = OSMB.tiles.get(m.userData.rk); m.visible = !(T && T.state === 2) && !OSMB.gone.has(m.userData.bid); }
}
function osmbStartTile(k) {
  const old = OSMB.tiles.get(k); if (old) osmbDropTile(old);
  const D = W.osm, t = D.bt, RT = OSMB.RT, ri = k % OSMB.RNX, rj = (k / OSMB.RNX) | 0, ids = [];
  for (let j = rj * 2; j < Math.min(t.NZ, rj * 2 + 2); j++) for (let i = ri * 2; i < Math.min(t.NX, ri * 2 + 2); i++) {
    const c = j * t.NX + i;
    for (let q = t.start[c]; q < t.start[c + 1]; q++) { const id = t.list[q]; if (!OSMB.gone.has(id) && !osmBldHidden(W, id)) ids.push(id); }
    for (let q = D.ft.start[c]; q < D.ft.start[c + 1]; q++) { const f = D.ft.list[q], id = -1 - f; if (!OSMB.gone.has(id) && !osmFillHidden(W, f)) ids.push(id); }
  }
  for (const m of OSMB_MATS) OSMB.bufs[m].v = 0;
  const T = { k, ri, rj, cx: t.X0 + (ri + 0.5) * RT, cz: t.Z0 + (rj + 0.5) * RT, ids, i: 0, recs: [], state: 1, meshes: [], structs: [], rubble: [] };
  OSMB.tiles.set(k, T); return T;
}
function osmbStep(T, n) {
  const D = W.osm, bufs = OSMB.bufs;
  for (let e = Math.min(T.ids.length, T.i + n); T.i < e; T.i++) { const r = osmbEmit(D, T.ids[T.i], bufs); if (r) T.recs.push(r); }
  if (T.i < T.ids.length) return false;
  // finished: one mesh per material, and every building becomes something you can knock down
  const M = {};
  for (const m of OSMB_MATS) {
    if (!bufs[m].v) continue;
    const mesh = new THREE.Mesh(bufs[m].geo(), WMAT[m]); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    W.group.add(mesh); T.meshes.push(mesh); M[m] = mesh;
  }
  for (const r of T.recs) {
    const s = osmbStruct(D, r.id, r); if (!s) continue;
    s.refs++; T.structs.push(s);
    const pitched = r.hip && r.wall !== 'roof';   // a pitched roof is its own part: it comes off when a blast reaches it
    for (const [m, start, count] of r.seg) { const rp = pitched && m === 'roof'; s.parts.push({ mesh: M[m], start, count, cx: (r.x0 + r.x1) / 2, cy: rp ? r.wallH + r.rise / 2 : r.top / 2, cz: (r.z0 + r.z1) / 2, h: rp ? Math.max(2, r.rise) : r.top, top: r.top, used: true, facade: !rp, roofPart: rp, osmT: T }); }
    if (s.vox) hideStructVisual(s, p => p.osmT === T && (p.facade || (p.roofPart && s.roofHid)));   // already in blocks: only the blocks show
  }
  // rubble where buildings have already come down
  for (const id of OSMB.gone) {
    const b = id >= 0 ? W.osm.B.bx : null; let cx, cz;
    if (b) { cx = (b[id * 4] + b[id * 4 + 2]) / 2; cz = (b[id * 4 + 1] + b[id * 4 + 3]) / 2; } else { const F = W.osm.F, f = -1 - id; cx = F.x[f]; cz = F.z[f]; }
    if (osmbRKey(cx, cz) !== T.k) continue;
    const ex = OSMB.byBid.get(id); if (ex) { if (ex.state === 2 && !ex.rubbleM) buildRubble(ex); continue; }   // still loaded: its own rubble
    const bb = osmbBox(D, id); if (!bb) continue;
    const s = newStruct(bb.x0, bb.z0, bb.x1, bb.z1, 0, bb.top, bb.col, 'osm'); buildRubble(s); if (s.rubbleM) T.rubble.push(s.rubbleM);
  }
  T.recs = []; T.state = 2; T.stale = false; OSMB.stats.built++;
  return true;
}
function osmbDropTile(T, all) {
  for (const m of T.meshes) { W.group.remove(m); m.geometry.dispose(); }
  for (const m of T.rubble) { W.group.remove(m); m.geometry.dispose(); const i = STR.rubble.indexOf(m); if (i >= 0) STR.rubble.splice(i, 1); }
  for (const s of T.structs) { s.parts = s.parts.filter(p => p.osmT !== T); if (!all) osmbRelease(s); }
  T.meshes = []; T.structs = []; T.rubble = [];
  if (OSMB.busy === T) OSMB.busy = null;
  if (!all) OSMB.tiles.delete(T.k);
}
// ---------- colliders: the footprint cut into strips 1 m deep, neighbouring strips merged where they line up ----------
const _xs = [];
function osmbRaster(n, h, out, s) {
  let z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { if (_oz[i] < z0) z0 = _oz[i]; if (_oz[i] > z1) z1 = _oz[i]; }
  const rows = Math.max(1, Math.round(z1 - z0)), dz = (z1 - z0) / rows; let open = [];
  for (let r = 0; r < rows; r++) {
    const za = z0 + r * dz, zm = za + dz / 2; _xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) { const ai = _oz[i], aj = _oz[j]; if ((ai > zm) !== (aj > zm)) _xs.push(_ox[i] + (zm - ai) / (aj - ai) * (_ox[j] - _ox[i])); }
    _xs.sort((a, b) => a - b);
    const spans = []; for (let k = 0; k + 1 < _xs.length; k += 2) if (_xs[k + 1] - _xs[k] > 0.3) spans.push([_xs[k], _xs[k + 1]]);
    const next = [];
    if (spans.length === open.length && spans.every((sp, k) => Math.abs(sp[0] - open[k].mx0) < 0.7 && Math.abs(sp[1] - open[k].mx1) < 0.7)) {
      spans.forEach((sp, k) => { const o = open[k]; o.z1 = za + dz; o.sx0 += sp[0]; o.sx1 += sp[1]; o.n++; o.mx0 = o.sx0 / o.n; o.mx1 = o.sx1 / o.n; next.push(o); });
    } else {
      for (const o of open) out.push(o);
      for (const sp of spans) next.push({ z0: za, z1: za + dz, sx0: sp[0], sx1: sp[1], n: 1, mx0: sp[0], mx1: sp[1] });
    }
    open = next;
  }
  for (const o of open) out.push(o);
}
function osmbMakeCol(k) {
  const D = W.osm, t = D.bt, i = k % t.NX, j = (k / t.NX) | 0, C = { k, cx: t.X0 + (i + 0.5) * t.T, cz: t.Z0 + (j + 0.5) * t.T, boxes: [], structs: [] }, strips = [];
  const one = id => {
    if (OSMB.gone.has(id)) return;
    const n = osmbRing(D, id); if (n < 3) return;
    const S = osmbShape(D, id, n), h = S.hip ? S.wallH + S.rise * 0.6 : S.top;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let q = 0; q < n; q++) { if (_ox[q] < x0) x0 = _ox[q]; if (_ox[q] > x1) x1 = _ox[q]; if (_oz[q] < z0) z0 = _oz[q]; if (_oz[q] > z1) z1 = _oz[q]; }
    const s = osmbStruct(D, id, { x0, z0, x1, z1, top: S.top, col: S.col, wall: S.wall, wallH: S.wallH, hip: S.hip, rise: S.rise, shop: S.shop, base: S.base }); if (!s || s.state) return;
    s.refs++; C.structs.push(s);
    if (s.vox) return;   // in blocks already: the blocks are its colliders
    strips.length = 0; osmbRaster(n, h, strips);
    for (const o of strips) {
      const b = { x0: o.mx0, z0: o.z0, x1: o.mx1, z1: o.z1, h: h + S.base, kind: 'b', struct: s, osm: true }; if (S.base || S.skirt) b.y0 = S.base - S.skirt;
      W.boxes.push(b); W.boxGrid.insert(b, b.x0, b.z0, b.x1, b.z1); s.boxes.push(b); C.boxes.push(b);
    }
  };
  for (let q = t.start[k]; q < t.start[k + 1]; q++) { const id = t.list[q]; if (!osmBldHidden(W, id)) one(id); }
  for (let q = D.ft.start[k]; q < D.ft.start[k + 1]; q++) { const f = D.ft.list[q]; if (!osmFillHidden(W, f)) one(-1 - f); }
  OSMB.col.set(k, C);
}
function osmbDropCol(C, all) {
  const gone = new Set(C.boxes);
  for (const b of C.boxes) if (!b.gone) W.boxGrid.remove(b, b.x0, b.z0, b.x1, b.z1);
  if (gone.size) { let w = 0; for (let r = 0; r < W.boxes.length; r++) { const b = W.boxes[r]; if (!gone.has(b)) W.boxes[w++] = b; } W.boxes.length = w; }
  for (const s of C.structs) { s.boxes = s.boxes.filter(b => !gone.has(b)); if (!all) osmbRelease(s); }
  C.boxes = []; C.structs = [];
  if (!all) OSMB.col.delete(C.k);
}
