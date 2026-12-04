// =====================================================================
//  1:1 PERTH BUILDINGS: every building in the map data, streamed in around you.
//  Real footprints with walls, hip roofs on the houses, flat roofs on the rest, shopfronts on the shops.
//  The ones near you get colliders (the footprint cut into boxes) and can be knocked down; what falls stays down.
// =====================================================================
const OSMB = { on: false, RT: 512, tiles: new Map(), col: new Map(), gone: new Set(), byBid: new Map(), bufs: null, sky: [], busy: null, stats: { built: 0, ms: 0 }, wrecked: new Set(), WRECKS: 48, WRECK_BLOCKS: 260000 };
const OSMB_MATS = ['house', 'brick', 'office', 'glass', 'shopf', 'roof'];
const OSMB_FAC = { office: [32, 28.8], house: [27.2, 27.2], brick: [28, 28.8], glass: [24, 28.8], shopf: [64, 4.4] };
const OSMB_COL = {
  flats: ['#e8dcc4', '#d9c9a3', '#f0ede6', '#cfc2a8', '#ddd3bf', '#c97b58', '#efe6d6'],
  shops: ['#efe9dd', '#e6ddd0', '#d9c6b6', '#f2dccd', '#cfc2a8', '#b9664c', '#e8e2d2'],
  office: ['#ffffff', '#e6ddd0', '#d6dce4', '#cfd6dc', '#f0e6dc'],
  brick: ['#ffffff', '#f2dccd', '#e6ddd0', '#d9c6b6', '#f0e6dc'],
  glass: ['#ffffff', '#d6ecff', '#cfe8dc', '#c8d4e8', '#e6dcc4'],
  ind: ['#c9c4b8', '#b8b8b2', '#a9aeb3', '#d4cfc4', '#9ea3a8', '#c2c8cc'],
  civic: ['#d9c6b6', '#c97b58', '#e6ddd0', '#b9664c', '#efe9dd'],
  roofFlat: ['#8c8f93', '#9a9c9e', '#7d8084', '#a7a59f', '#6f7276', '#b3b1aa'],
  roofInd: ['#b5b9bd', '#9fa5ab', '#c4c7ca', '#8b9297', '#a8b0b5']
};
// a stable random number for each building, so it looks the same every time it streams back in
function osmbRand(id, k) { let h = (id * 2654435761 + (k || 0) * 40503) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; }
const osmbPick = (id, k, a) => a[(osmbRand(id, k) * a.length) | 0];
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
    S.wall = t === 6 ? 'roof' : t === 1 && R(2) < 0.4 ? 'brick' : 'house';
    S.col = t === 6 ? osmbPick(id, 3, OSMB_COL.ind) : t === 1 ? osmbPick(id, 3, OSMB_COL.flats) : osmbPick(id, 3, PERTH_HOUSE);
    S.roofCol = t === 6 ? osmbPick(id, 4, OSMB_COL.roofInd) : osmbPick(id, 4, PERTH_ROOF);
  } else if (t === 1) { S.wall = R(2) < 0.55 ? 'brick' : 'house'; S.col = osmbPick(id, 3, OSMB_COL.flats); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  else if (t === 2) { S.shop = true; S.wallH = Math.max(4.8, h); S.wall = R(2) < 0.55 ? 'brick' : 'office'; S.col = osmbPick(id, 3, OSMB_COL.shops); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  else if (t === 3) {
    const r = R(2); S.wall = h >= 48 ? (r < 0.62 ? 'glass' : 'office') : h <= 32 ? (r < 0.5 ? 'brick' : r < 0.85 ? 'office' : 'glass') : (r < 0.35 ? 'brick' : r < 0.72 ? 'office' : 'glass');
    S.col = osmbPick(id, 3, OSMB_COL[S.wall] || OSMB_COL.office); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat);
  } else if (t === 4) { S.wall = 'roof'; S.col = osmbPick(id, 3, OSMB_COL.ind); S.roofCol = osmbPick(id, 4, OSMB_COL.roofInd); S.wallH = Math.max(4, Math.min(h, 14)); }
  else { S.wall = 'brick'; S.col = osmbPick(id, 3, OSMB_COL.civic); S.roofCol = osmbPick(id, 4, OSMB_COL.roofFlat); }
  if (id >= 0 && (TWR_LOOK.has(id) || ATRM.look.has(id))) towerLook(id, S);   // BHP, Central Park and the rest (35t-towers.js)
  S.top = S.wallH + S.rise;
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
// one building into the tile's buffers; returns where its vertices went, for knocking it down later
function osmbEmit(D, id, bufs) {
  const n = osmbRing(D, id); if (n < 3) return null;
  const S = osmbShape(D, id, n), seg = [], mark = m => [m, bufs[m].v];
  const ou = ((osmbRand(id, 7) * 8) | 0) / 8, ov = ((osmbRand(id, 8) * 8) | 0) / 8;
  _ocol.set(S.col);
  const used = new Set([S.wall, 'roof']); if (S.shop) used.add('shopf');
  const st = {}; for (const m of used) st[m] = bufs[m].v;
  if (S.shop) { osmbWalls(bufs, n, 0, 4.4, 'shopf', _rcol.setRGB(1, 1, 1), ou, 0); osmbWalls(bufs, n, 4.4, S.wallH, S.wall, _ocol, ou, ov); }
  else osmbWalls(bufs, n, 0, S.wallH, S.wall, _ocol, ou, ov);
  _ocol.set(S.roofCol);
  if (S.hip) osmbHipRoof(bufs, S.obb, S.wallH, S.rise, _ocol); else osmbFlatRoof(bufs, n, S.wallH, _ocol);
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
  s = newStruct(b.x0, b.z0, b.x1, b.z1, 0, b.top, b.col, 'bldg'); s.osm = id; s.refs = 0;
  const pitched = b.hip && b.wall !== 'roof'; if (pitched) s.voxTop = b.wallH;   // blocks up to the eaves; the roof stays a roof
  const [tu, tv] = OSMB_FAC[b.wall] || [8, 8], ov = ((osmbRand(id, 8) * 8) | 0) / 8;   // the blocks' windows line up with the walls' rows
  s.bldgs.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: 0, h: pitched ? b.wallH : b.top, tex: b.wall, col: b.col, street: !!b.shop, _uvp: [tu, tv, 0, ov], osm: true });
  OSMB.byBid.set(id, s); STR.grid.insert(s, s.x0, s.z0, s.x1, s.z1);
  return s;
}
function osmbBox(D, id) { const n = osmbRing(D, id); if (n < 3) return null; const S = osmbShape(D, id, n); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < n; i++) { if (_ox[i] < x0) x0 = _ox[i]; if (_ox[i] > x1) x1 = _ox[i]; if (_oz[i] < z0) z0 = _oz[i]; if (_oz[i] > z1) z1 = _oz[i]; } return { x0, z0, x1, z1, top: S.top, col: S.col, wall: S.wall, wallH: S.wallH, hip: S.hip, rise: S.rise, shop: S.shop }; }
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
    const s = osmbStruct(D, id, { x0, z0, x1, z1, top: S.top, col: S.col, wall: S.wall, wallH: S.wallH, hip: S.hip, rise: S.rise, shop: S.shop }); if (!s || s.state) return;
    s.refs++; C.structs.push(s);
    if (s.vox) return;   // in blocks already: the blocks are its colliders
    strips.length = 0; osmbRaster(n, h, strips);
    for (const o of strips) {
      const b = { x0: o.mx0, z0: o.z0, x1: o.mx1, z1: o.z1, h, kind: 'b', struct: s, osm: true };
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
