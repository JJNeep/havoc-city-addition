// =====================================================================
//  PERTH 1:1: the real city from OpenStreetMap (35o-perth-osm-data.js). Every road with its name, the river,
//  the ocean and lakes, parks, beaches, golf courses, sports grounds and car parks, the trees, and every building.
//  The data is one deflated block of varints. Roads, water and the ground are built when the map loads;
//  buildings stream in around you in tiles (see the PERTH BUILDINGS part below).
//  Map data (c) OpenStreetMap contributors, ODbL 1.0.
// =====================================================================

// ---------- unpacking: raw deflate (RFC 1951) ----------
const INF_L = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], INF_LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const INF_D = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], INF_DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
function inflateRaw(src) {
  let pos = 0, bb = 0, bc = 0, out = new Uint8Array(src.length * 3), op = 0;
  const bits = n => { while (bc < n) { bb |= src[pos++] << bc; bc += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v; };
  const table = (lens, n) => { const cnt = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(n); for (let i = 0; i < n; i++) cnt[lens[i]]++; cnt[0] = 0; for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1]; for (let i = 0; i < n; i++) if (lens[i]) sym[off[lens[i]]++] = i; return { cnt, sym }; };
  const dec = h => { let code = 0, first = 0, idx = 0; for (let len = 1; len < 16; len++) { code |= bits(1); const c = h.cnt[len]; if (code - c < first) return h.sym[idx + code - first]; idx += c; first = (first + c) << 1; code <<= 1; } throw new Error('bad map data'); };
  const grow = n => { if (op + n > out.length) { const o = new Uint8Array(Math.max(out.length * 2, op + n)); o.set(out); out = o; } };
  let fixL = null, fixD = null;
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(2);
    if (type === 0) { bb = 0; bc = 0; const len = src[pos] | src[pos + 1] << 8; pos += 4; grow(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len; continue; }
    let lt, dt;
    if (type === 1) {
      if (!fixL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); fixL = table(l, 288); fixD = table(new Uint8Array(30).fill(5), 30); }
      lt = fixL; dt = fixD;
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], cl = new Uint8Array(19);
      for (let i = 0; i < nc; i++) cl[ord[i]] = bits(3);
      const ct = table(cl, 19), lens = new Uint8Array(nl + nd);
      for (let i = 0; i < nl + nd;) { const s = dec(ct); if (s < 16) lens[i++] = s; else { let r, v = 0; if (s === 16) { v = lens[i - 1]; r = 3 + bits(2); } else if (s === 17) r = 3 + bits(3); else r = 11 + bits(7); lens.fill(v, i, i + r); i += r; } }
      lt = table(lens.subarray(0, nl), nl); dt = table(lens.subarray(nl), nd);
    }
    for (;;) {
      const s = dec(lt);
      if (s < 256) { if (op >= out.length) grow(1); out[op++] = s; }
      else if (s === 256) break;
      else { const k = s - 257, len = INF_L[k] + bits(INF_LX[k]), dk = dec(dt), dist = INF_D[dk] + bits(INF_DX[dk]); grow(len); for (let i = 0; i < len; i++, op++) out[op] = out[op - dist]; }
    }
  }
  return out.subarray(0, op);
}

// ---------- the map data, unpacked once ----------
// buildings: t type (0 house, 1 flats, 2 shops, 3 offices, 4 industrial, 5 civic, 6 shed), h height, outline in v from off for n points
// fill: houses along streets the map has no buildings for; ground kinds: 1 park, 2 bush, 3 beach, 4 golf, 5 sports, 6 car park, 7 airfield, 8 wetland, 9 track, 10 industrial
function perthOSMData() {
  const P = PERTH_OSM; if (P.d) return P.d;
  const s = atob(P.bin), src = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) src[i] = s.charCodeAt(i);
  const buf = inflateRaw(src); let p = 0;
  const u = () => { let v = 0, m = 1, b; do { b = buf[p++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
  const zz = () => { const v = u(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const D = {}, td = new TextDecoder();
  // street names
  { const n = u(); D.names = new Array(n); for (let i = 0; i < n; i++) { const l = u(); D.names[i] = td.decode(buf.subarray(p, p + l)); p += l; } }
  // road nodes and edges
  { const n = u(), nx = new Float32Array(n), nz = new Float32Array(n); let X = 0, Z = 0; for (let i = 0; i < n; i++) { X += zz(); Z += zz(); nx[i] = X / 2; nz[i] = Z / 2; } D.nx = nx; D.nz = nz; D.nn = n; }
  { const n = u(), ea = new Int32Array(n), eb = new Int32Array(n), ef = new Uint8Array(n), en = new Int32Array(n); let pa = 0;
    for (let i = 0; i < n; i++) { const a = pa + zz(), b = a + zz(); pa = a; ea[i] = a; eb[i] = b; ef[i] = u(); en[i] = u(); }
    Object.assign(D, { ea, eb, ef, en, ne: n }); }
  // buildings
  { const n = u(), t = new Uint8Array(n), h = new Float32Array(n), off = new Uint32Array(n), cnt = new Uint8Array(n), bx = new Float32Array(n * 4);
    let v = new Float32Array(n * 16), vn = 0, FX = 0, FZ = 0;
    for (let i = 0; i < n; i++) {
      const hd = u(), k = (hd >> 3) + 3; t[i] = hd & 7; h[i] = u() / 2; off[i] = vn; cnt[i] = k;
      if ((vn + k) * 2 > v.length) { const o = new Float32Array(v.length * 2); o.set(v); v = o; }
      FX += zz(); FZ += zz(); let X = FX, Z = FZ, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let j = 0; j < k; j++) { if (j) { X += zz(); Z += zz(); } const x = X / 4, z = Z / 4; v[vn * 2] = x; v[vn * 2 + 1] = z; vn++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      bx[i * 4] = x0; bx[i * 4 + 1] = z0; bx[i * 4 + 2] = x1; bx[i * 4 + 3] = z1;
    }
    D.B = { n, t, h, off, cnt, v: v.subarray(0, vn * 2), bx }; }
  // filled-in houses
  { const n = u(), x = new Float32Array(n), z = new Float32Array(n), a = new Float32Array(n), w = new Float32Array(n), d = new Float32Array(n), st = new Uint8Array(n); let X = 0, Z = 0;
    for (let i = 0; i < n; i++) { X += zz(); Z += zz(); x[i] = X / 2; z[i] = Z / 2; a[i] = u() / 256 * Math.PI; w[i] = u() / 4; d[i] = u() / 4; st[i] = u(); }
    D.F = { n, x, z, a, w, d, st }; }
  // water: runs of wet cells per row
  { const MW = u(), MH = u(), RES = u() / 4, raw = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) { const nr = u(); let prev = 0; for (let k = 0; k < nr; k++) { const a = prev + u(), l = u(); raw.fill(1, y * MW + a, y * MW + a + l); prev = a + l; } }
    D.water = { MW, MH, RES, raw }; }
  // ground
  { const n = u(); D.G = new Array(n); let FX = 0, FZ = 0;
    for (let i = 0; i < n; i++) {
      const k = u(), m = u(), pts = new Float32Array(m * 2); FX += zz(); FZ += zz(); let X = FX, Z = FZ, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let j = 0; j < m; j++) { if (j) { X += zz(); Z += zz(); } const x = X / 2, z = Z / 2; pts[j * 2] = x; pts[j * 2 + 1] = z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      D.G[i] = { k, pts, x0, z0, x1, z1 };
    } }
  // trees
  { const n = u(), t = new Float32Array(n * 2); let X = 0, Z = 0; for (let i = 0; i < n; i++) { X += zz(); Z += zz(); t[i * 2] = X / 2; t[i * 2 + 1] = Z / 2; } D.trees = t; }
  // points of interest
  { const n = u(); D.poi = new Array(n); let X = 0, Z = 0;
    for (let i = 0; i < n; i++) { const k = P.poiKinds[u()]; X += zz(); Z += zz(); D.poi[i] = { k, x: X / 2, z: Z / 2, a: u(), n: P.poiNames[i] || '' }; } }
  // v2: the extra sections from the map builder (terrain, road heights and widths, house types), unpacked in 35m-mapv2.js.
  // No apostrophes in here: the Havoc GPS mod copies this function out of the page by matching its braces.
  if (P.v >= 2) { D.ext = {}; for (let n = u(); n > 0; n--) { const tag = u(), len = u(); D.ext[tag] = buf.subarray(p, p + len); p += len; } if (typeof v2Unpack === 'function') v2Unpack(D, D.B.n); }
  // buildings by 256 m tile, for streaming, the map and the collision tiles
  { const B = D.B, T = OSM_BT, [X0, , Z0] = P.bounds, NX = Math.ceil((P.bounds[1] - X0) / T), NZ = Math.ceil((P.bounds[3] - Z0) / T), cells = new Int32Array(NX * NZ + 1), key = new Int32Array(B.n);
    for (let i = 0; i < B.n; i++) { const cx = (B.bx[i * 4] + B.bx[i * 4 + 2]) / 2, cz = (B.bx[i * 4 + 1] + B.bx[i * 4 + 3]) / 2, k = clamp(Math.floor((cz - Z0) / T), 0, NZ - 1) * NX + clamp(Math.floor((cx - X0) / T), 0, NX - 1); key[i] = k; cells[k + 1]++; }
    for (let k = 0; k < NX * NZ; k++) cells[k + 1] += cells[k];
    const fill = cells.slice(0, NX * NZ), list = new Int32Array(B.n); for (let i = 0; i < B.n; i++) list[fill[key[i]]++] = i;
    D.bt = { T, X0, Z0, NX, NZ, start: cells, list };
    const F = D.F, fc = new Int32Array(NX * NZ + 1), fk = new Int32Array(F.n);
    for (let i = 0; i < F.n; i++) { const k = clamp(Math.floor((F.z[i] - Z0) / T), 0, NZ - 1) * NX + clamp(Math.floor((F.x[i] - X0) / T), 0, NX - 1); fk[i] = k; fc[k + 1]++; }
    for (let k = 0; k < NX * NZ; k++) fc[k + 1] += fc[k];
    const ff = fc.slice(0, NX * NZ), fl = new Int32Array(F.n); for (let i = 0; i < F.n; i++) fl[ff[fk[i]]++] = i;
    D.ft = { start: fc, list: fl }; }
  P.d = D; P.bin = null;   // the text isn't needed once it's unpacked
  return D;
}
const OSM_BT = 256;   // building tile size (m)
const OSM_CLS_NAME = ['street', 'road', 'road', 'road', 'highway', 'freeway'];

// ---------- the map ----------
function genPerthOSM(W, rng, addNode, addEdge) {
  const D = perthOSMData(), P = PERTH_OSM, hw = W.hw, [X0, X1, Z0, Z1] = P.bounds;
  W.name = 'Perth'; W.style = 'perth'; W.osm = D; W.hideWalls = true;
  W.groundCol = '#a9a874'; W.miniBg = 'rgba(30,40,26,.92)'; W.miniFlat = '#3d4c31';
  W.cityC = { x: 0, z: 0, r: 400, max: 150, min: 22 };
  W.big = { tile: 512, hills: 0 }; W.treeTile = 384;
  W.bounds = { x0: X0, x1: X1, z0: Z0, z1: Z1 };
  W.waters = [];
  // water: the mask at 4 m, softened in place (a separable 3x3 box)
  { const { MW, MH, RES, raw } = D.water, f = raw, row = new Uint8Array(MW), prev = new Uint8Array(MW), cur = new Uint8Array(MW);
    for (let y = 0; y < MH; y++) { const o = y * MW; row.set(f.subarray(o, o + MW)); for (let x = 0; x < MW; x++) f[o + x] = row[x > 0 ? x - 1 : 0] + row[x] + row[x < MW - 1 ? x + 1 : x]; }
    for (let y = 0; y < MH; y++) {
      const o = y * MW; cur.set(f.subarray(o, o + MW)); const no = (y < MH - 1 ? y + 1 : y) * MW;
      for (let x = 0; x < MW; x++) { const s9 = (y ? prev[x] : cur[x]) + cur[x] + f[no + x]; f[o + x] = (s9 * 255 / 9 + 0.5) | 0; }
      prev.set(cur);
    }
    W.wmask = { f, w: MW, h: MH, x0: X0, z0: Z0, s: RES, oceanX: X0 + 560 };   // past the edges only the Indian Ocean goes on
    // which 64 m cells hold any water, so the road and tree passes can skip the dry ones quickly
    const C = 64 / RES, CW = Math.ceil(MW / C), CH = Math.ceil(MH / C), any = new Uint8Array(CW * CH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (f[y * MW + x]) any[((y / C) | 0) * CW + ((x / C) | 0)] = 1;
    W.wetCells = { any, CW, CH, C: 64 };
  }
  const wet = (x, z) => maskWater(W.wmask, x, z);
  const nearWet = (x, z) => { const c = W.wetCells, i = Math.floor((x - X0) / c.C), j = Math.floor((z - Z0) / c.C); for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < c.CW && b < c.CH && c.any[b * c.CW + a]) return true; return false; };
  // roads
  for (let i = 0; i < D.nn; i++) addNode(D.nx[i], D.nz[i]);
  for (let i = 0; i < D.ne; i++) {
    const f = D.ef[i], e = addEdge(D.ea[i], D.eb[i]);
    e.cls = f & 7; if (f & 8) e.one = 1; if (f & 16) e.br = 1; e.tr = (f >> 5) - 1; e.nm = D.en[i];
    if (e.cls >= 2) e.major = true;
    if (e.cls >= 5) e.noPed = true;
  }
  hillsSetup(W, addNode, addEdge);   // the Darling Scarp beyond the east edge, and the roads up it (35h-hills.js)
  v2Setup(W);   // terrain, road heights and widths, bridges and tunnels (35m-mapv2.js)
  for (const nd of W.nodes) nd.major = nd.edges.some(id => W.edges[id].major);
  W.litNode = nd => { if (nd.hill || nd.edges.length < 3) return false; let m = 0, big = false; for (const id of nd.edges) { const c = W.edges[id].cls; if (c >= 1 && c <= 4) m++; if (c >= 2 && c <= 4) big = true; if (c === 5) return false; } return m >= 2 && big; };
  // bridges: a deck wherever a road runs over the water
  W.bridges = [];
  for (const e of W.edges) {
    const A = W.nodes[e.a], Bn = W.nodes[e.b];
    let wetNear = false; for (let s = 0; s <= e.len; s += 48) { if (nearWet(A.x + (Bn.x - A.x) * s / e.len, A.z + (Bn.z - A.z) * s / e.len)) { wetNear = true; break; } }
    if (!wetNear && !nearWet(Bn.x, Bn.z)) continue;
    const ux = (Bn.x - A.x) / e.len, uz = (Bn.z - A.z) / e.len, n = Math.ceil(e.len / 2.5);
    let s0 = -1;
    for (let k = 0; k <= n; k++) {
      const s = k * e.len / n, x = A.x + ux * s, z = A.z + uz * s, w = wet(x, z) || wet(x - uz * hw, z + ux * hw) || wet(x + uz * hw, z - ux * hw);
      if (w && s0 < 0) s0 = s;
      if ((!w || k === n) && s0 >= 0) { const s1 = w ? e.len : s, a = Math.max(0, s0 - 8), b = Math.min(e.len, s1 + 8);
        addDeck(W, A.x + ux * a, A.z + uz * a, A.x + ux * b, A.z + uz * b, (e.hw || hw) + 0.8); W.bridges.push({ e, ax: A.x + ux * a, az: A.z + uz * a, bx: A.x + ux * b, bz: A.z + uz * b, w0: s0 - a, w1: s1 - a, ux, uz }); s0 = -1; }
    }
  }
  osmPlaces(W, rng);
  osmTrees(W, rng);
  hillsTrees(W, rng);
  // the player starts in the city
  const near = (x, z) => { let best = null, bd = 1e9; for (const e of W.edges) { if (e.len < 50 || e.cls < 1 || e.cls > 3) continue; const A = W.nodes[e.a], Bn = W.nodes[e.b], d = Math.hypot((A.x + Bn.x) / 2 - x, (A.z + Bn.z) / 2 - z); if (d < bd) { bd = d; best = e; } } return [best.one ? best.a : best.b, best.one ? best.b : best.a]; };
  W.spawnEdges = [near(60, 40), near(-420, -260), near(380, 250)];
  W.miniDraw = osmMapDraw;
  W.osmMeshes = osmGroundMeshes;
  W.post = (W.post || []).concat([root => osmPost(W, root)]);
}

// ---------- trees: the mapped ones, the bush, scattered park trees and street trees ----------
function osmTrees(W, rng) {
  const D = W.osm, hw = W.hw, max = 70000, eq = [];
  const clearOfRoads = (x, z, r) => { W._eg.query(x - r - hw, z - r - hw, x + r + hw, z + r + hw, eq); for (const e of eq) { const A = W.nodes[e.a], B = W.nodes[e.b]; if (segD(x, z, A.x, A.z, B.x, B.z) < hw + r) return false; } return true; };
  const ok = (x, z) => !maskWater(W.wmask, x, z) && !osmHidden(W, x, z, 2) && !osmInBuilding(W, x, z, 1.2);
  let n = 0;
  const put = (type, x, z, s) => { if (n >= max) return; addTree(W, type, x, z, s); n++; };
  for (let i = 0; i < D.trees.length; i += 2) { const x = D.trees[i], z = D.trees[i + 1]; if (ok(x, z) && clearOfRoads(x, z, 0.8)) put(rng() < 0.12 ? 'palm' : 'oak', x, z, 0.8 + rng() * 0.5); }
  // ground: thick in the bush, light in parks and on golf courses, a few by the sports grounds
  const dens = { 2: 1 / 230, 1: 1 / 900, 4: 1 / 1100, 5: 1 / 4000, 8: 1 / 700 };
  for (const g of D.G) {
    const dn = dens[g.k]; if (!dn) continue;
    const area = Math.abs(polyArea(g.pts)), want = Math.min(4000, Math.round(area * dn));
    for (let t = 0, got = 0; t < want * 3 && got < want; t++) {
      const x = lerp(g.x0, g.x1, rng()), z = lerp(g.z0, g.z1, rng());
      if (!pointInPoly(g.pts, x, z) || !ok(x, z) || !clearOfRoads(x, z, 1.5)) continue;
      put(g.k === 2 && rng() < 0.25 ? 'pine' : g.k === 5 && rng() < 0.5 ? 'palm' : 'oak', x, z, 0.75 + rng() * 0.6); got++;
    }
  }
  // street trees along the quiet streets
  for (const e of W.edges) {
    if (e.cls > 1 || e.br || e.len < 30) continue;
    const A = W.nodes[e.a], B = W.nodes[e.b], ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len;
    for (let s = 14; s < e.len - 14; s += 17) for (const side of [-1, 1]) {
      if (rng() > 0.16) continue;
      const o = hw + 3.4, x = A.x + ux * s - uz * o * side, z = A.z + uz * s + ux * o * side;
      if (ok(x, z) && clearOfRoads(x, z, 2.2)) put(rng() < 0.2 ? 'palm' : 'oak', x, z, 0.7 + rng() * 0.4);
    }
  }
  W.osmTreeCount = n;
}
function polyArea(p) { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] - p[i]) * (p[j + 1] + p[i + 1]); return a / 2; }
function pointInPoly(p, x, z) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
// inside a mapped building (outline test), or a filled-in house (box test)
function osmInBuilding(W, x, z, pad) {
  const D = W.osm, t = D.bt, B = D.B, i = Math.floor((x - t.X0) / t.T), j = Math.floor((z - t.Z0) / t.T);
  for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
    if (a < 0 || b < 0 || a >= t.NX || b >= t.NZ) continue;
    const k = b * t.NX + a;
    for (let q = t.start[k]; q < t.start[k + 1]; q++) { const id = t.list[q], o = id * 4; if (x < B.bx[o] - pad || x > B.bx[o + 2] + pad || z < B.bx[o + 1] - pad || z > B.bx[o + 3] + pad) continue; if (pointInPoly(B.v.subarray(B.off[id] * 2, (B.off[id] + B.cnt[id]) * 2), x, z)) return true; }
    const F = D.F;
    for (let q = D.ft.start[k]; q < D.ft.start[k + 1]; q++) { const id = D.ft.list[q], dx = x - F.x[id], dz = z - F.z[id], c = Math.cos(F.a[id]), s = Math.sin(F.a[id]), u = dx * c + dz * s, v = -dx * s + dz * c; if (Math.abs(u) < F.w[id] / 2 + pad && Math.abs(v) < F.d[id] / 2 + pad) return true; }
  }
  return false;
}
// the game's own places (gas stations, stores...) clear the map's buildings and trees from their plots
function osmHidden(W, x, z, pad) {
  const g = W.osmHide; if (!g) return false;
  for (const r of g) if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return true;
  return false;
}

// ---------- the game's places, put at the real ones ----------
// An axis-lined plot of w x d beside a road that runs (almost) square to the map, near (x, z), with nothing else on it.
function segHitsRect(ax, az, bx, bz, x0, z0, x1, z1) {   // Liang-Barsky
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  const clip = (p, q) => { if (p === 0) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
  return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az);
}
function osmPlotFree(W, r, road) {
  const hw = W.hw, q = W._eg.query(r.x0 - hw - 1, r.z0 - hw - 1, r.x1 + hw + 1, r.z1 + hw + 1, []);
  for (const e of q) { if (e === road) continue; const A = W.nodes[e.a], B = W.nodes[e.b]; if (segHitsRect(A.x, A.z, B.x, B.z, r.x0 - hw - 0.6, r.z0 - hw - 0.6, r.x1 + hw + 0.6, r.z1 + hw + 0.6)) return false; }
  for (const o of W.osmHide) if (r.x0 < o.x1 + 6 && r.x1 > o.x0 - 6 && r.z0 < o.z1 + 6 && r.z1 > o.z0 - 6) return false;
  const B = W.bounds; if (r.x0 < B.x0 + 50 || r.x1 > B.x1 - 50 || r.z0 < B.z0 + 50 || r.z1 > B.z1 - 50) return false;
  for (let z = r.z0; z <= r.z1; z += 5) for (let x = r.x0; x <= r.x1; x += 5) if (maskWater(W.wmask, x, z)) return false;
  return true;
}
function osmSite(W, x, z, w, d, o = {}) {
  const hw = W.hw, R = o.R || 400, minCls = o.minCls != null ? o.minCls : 1, maxCls = o.maxCls != null ? o.maxCls : 4, tan = 0.06, q = W._eg.query(x - R, z - R, x + R, z + R, []);
  let best = null, bd = 1e18;
  for (const e of q) {
    if (e.cls < minCls || e.cls > maxCls || e.br || e.len < w + 2 * hw + 6) continue;
    const A = W.nodes[e.a], B = W.nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, alongX = Math.abs(dx) > Math.abs(dz);
    if (Math.abs(alongX ? dz / dx : dx / dz) > tan) continue;
    // the plot's centre along the road, kept clear of the junctions at either end
    const a0 = Math.min(alongX ? A.x : A.z, alongX ? B.x : B.z) + hw + 3 + w / 2, a1 = Math.max(alongX ? A.x : A.z, alongX ? B.x : B.z) - hw - 3 - w / 2;
    if (a1 < a0) continue;
    const c = clamp(alongX ? x : z, a0, a1), roadAt = s => alongX ? A.z + dz * (s - A.x) / dx : A.x + dx * (s - A.z) / dz;
    for (const side of [-1, 1]) {
      const lo = c - w / 2, hi = c + w / 2, n0 = roadAt(lo), n1 = roadAt(hi), gap = hw + 1.2;
      let r;
      if (alongX) r = side > 0 ? { x0: lo, x1: hi, z0: Math.max(n0, n1) + gap, z1: Math.max(n0, n1) + gap + d, face: 'z0' } : { x0: lo, x1: hi, z1: Math.min(n0, n1) - gap, z0: Math.min(n0, n1) - gap - d, face: 'z1' };
      else r = side > 0 ? { z0: lo, z1: hi, x0: Math.max(n0, n1) + gap, x1: Math.max(n0, n1) + gap + d, face: 'x0' } : { z0: lo, z1: hi, x1: Math.min(n0, n1) - gap, x0: Math.min(n0, n1) - gap - d, face: 'x1' };
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, sc = Math.hypot(cx - x, cz - z) - (o.preferMajor ? e.cls * 25 : 0);
      if (sc >= bd || !osmPlotFree(W, r, e)) continue;
      bd = sc; best = Object.assign(r, { cx, cz, edge: e });
    }
  }
  if (best) W.osmHide.push(best);
  return best;
}
// v36 Perth's coordinates (traced from a picture) onto the real map
function perthFromV36(x, z) { const [s, th, tx, tz] = PERTH_OSM.fit, px = x / 2.86 + 740, py = z / 2.86 + 590, c = Math.cos(th), sn = Math.sin(th); return [s * (c * px - sn * py) + tx, s * (sn * px + c * py) + tz]; }
// the nearest point on a road (on its lane), and that road's heading
function osmSnap(W, x, z, minCls) {
  let best = null, bd = 1e18;
  for (let R = 60; !best && R < 4000; R *= 2) for (const e of W._eg.query(x - R, z - R, x + R, z + R, [])) {
    if (minCls != null && e.cls < minCls) continue; if (e.cls >= 5) continue;
    const A = W.nodes[e.a], B = W.nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, t = clamp(((x - A.x) * dx + (z - A.z) * dz) / (e.len * e.len), 0.15, 0.85), px = A.x + dx * t, pz = A.z + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd && d < R * R) { bd = d; best = { x: px, z: pz, h: Math.atan2(dx, dz), e }; }
  }
  return best;
}
function osmPoi(W, kind, x, z, R, n) {
  const out = []; for (const p of W.osm.poi) if (p.k === kind && Math.hypot(p.x - x, p.z - z) < R) out.push(p);
  out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); return n ? out.slice(0, n) : out;
}
function osmPlaces(W, rng) {
  const hw = W.hw;
  W.osmHide = [];
  W._eg = new Grid(64, 'E'); for (const e of W.edges) { const A = W.nodes[e.a], B = W.nodes[e.b]; W._eg.insert(e, Math.min(A.x, B.x), Math.min(A.z, B.z), Math.max(A.x, B.x), Math.max(A.z, B.z)); }
  const block = (r, type, extra) => { const b = Object.assign({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, h: 0.15, type, face: r.face, sides: {} }, extra || {}); W.blocks.push(b); return b; };
  // the stadium: on Burswood, where Perth Stadium is
  { const st = W.osm.poi.find(p => p.k === 'stadium' && /^Perth Stadium/.test(p.n)) || { x: 2938, z: -135 };
    const r = { x0: st.x - 69, z0: st.z - 57, x1: st.x + 69, z1: st.z + 57 }; W.osmHide.push(Object.assign({}, r, { x0: r.x0 - 60, z0: r.z0 - 60, x1: r.x1 + 60, z1: r.z1 + 60 })); block(r, 'stadium'); W.perthLM = { stadium: [st.x, st.z] }; }
  // gas stations at real servos: one in the city and one in each part of town
  GAS_SITES.perth = [];
  for (const [ax, az] of [[300, -300], [-3236, -77], [3541, 2224], [-4132, -5432], [4262, -6525], [-7000, 3100], [1800, -2700], [7900, 1300], [-1600, -2100], [600, 3200]]) {
    for (const p of osmPoi(W, 'fuel', ax, az, 2500, 6)) { const s = osmSite(W, p.x, p.z, 44, 36, { R: 140, preferMajor: true }); if (s) { GAS_SITES.perth.push([s.cx, s.cz, s.face]); block(s, 'city'); break; } }
  }
  // stores: the real kind of shop where there is one, in or near the city
  STORE_SITES.perth = [];
  for (const [kind, pk, ax, az, w, d] of [['gun', 'hunt', -400, 30, 30, 26], ['jewel', 'jewel', -100, 150, 30, 26], ['disguise', 'clothes', -1500, -1700, 30, 26], ['bank', 'bank', 0, 100, 40, 36], ['mech', 'mech', 1500, -600, 34, 30]]) {
    let s = null; for (const p of osmPoi(W, pk, ax, az, 3000, 8)) { s = osmSite(W, p.x, p.z, w, d, { R: 160 }); if (s) break; }
    if (!s) s = osmSite(W, ax, az, w, d, { R: 900 });
    if (s) { STORE_SITES.perth.push([s.cx, s.cz, s.face, kind]); block(s, 'city'); }
  }
  // the car dealer on Albany Highway's car yards, the school, the construction site in East Perth
  { let s = null; for (const p of osmPoi(W, 'cardealer', 3045, -2625, 4000, 10)) { s = osmSite(W, p.x, p.z, 44, 34, { R: 160 }); if (s) break; } DEALER_SITES.perth = s ? [s.cx, s.cz, s.face] : null; if (s) block(s, 'city'); }
  { let s = null; for (const p of osmPoi(W, 'school', 1200, -1800, 4000, 12)) { s = osmSite(W, p.x, p.z, 72, 48, { R: 220, minCls: 0, maxCls: 2 }); if (s) break; } SCHOOL_SITES.perth = s ? [s.cx, s.cz, s.face] : null; if (s) block(s, 'phouse'); }
  { const s = osmSite(W, 1500, 200, 128, 48, { R: 900, minCls: 0, maxCls: 3 }); CONSTRUCT_SITES.perth = s ? { b: [s.x0, s.z0, s.x1, s.z1], face: s.face } : null; if (s) block(s, 'city'); }
  // the pug hides in Kings Park; the hideout is a lock-up in East Perth
  { const k = osmSnap(W, -1700, 900, 0); PUG_SITES.perth = k ? [k.x + 14, k.z + 14] : [-1700, 900]; }
  { const k = osmSnap(W, 1300, -350, 0); if (k) { HIDEOUTS.perth[0] = k.x; HIDEOUTS.perth[1] = k.z; } }   // in place: the heist mission holds this array
  // the airport, on the real airfield between the runways
  osmAirportSite(W);
}
function osmAirportSite(W) {
  const A = AIRPORT_SITES.perth = { ox: 10180, oz: -1500, ux: 1, uz: 0, vx: 0, vz: -1, tex: 'grass' };
  A.from = Wd => { const s = osmSnap(Wd, A.ox - 380, A.oz + 30, 1); return s ? (W.nodes[s.e.a].x < W.nodes[s.e.b].x ? s.e.a : s.e.b) : 0; };
  W.osmHide.push({ x0: A.ox - 420, z0: A.oz - 400, x1: A.ox + 420, z1: A.oz + 40, air: true });
}

// ---------- roads, junctions, footpaths and the ground, as one buffer per map tile ----------
function osmAcc(T) {
  const m = new Map();
  const get = (layer, x, z) => { const k = layer + ':' + Math.floor(x / T) + ',' + Math.floor(z / T); let b = m.get(k); if (!b) m.set(k, b = { layer, p: [], uv: [] }); return b; };
  return {
    m,
    // a flat triangle at height y, turned to face up
    tri(b, y, ax, az, au, av, bx, bz, bu, bv, cx, cz, cu, cv) {
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) { let t = bx; bx = cx; cx = t; t = bz; bz = cz; cz = t; t = bu; bu = cu; cu = t; t = bv; bv = cv; cv = t; }
      if (TERR.on) { terrDrape(this.tri3, y, [ax, az, au, av], [bx, bz, bu, bv], [cx, cz, cu, cv], 0); return; }
      b.p.push(ax, y, az, bx, y, bz, cx, y, cz); b.uv.push(au, av, bu, bv, cu, cv);
    },
    tri3: null,   // a triangle with its own height at each corner (set by osmGroundMeshes)
    get,
    geos(layer) {
      const out = [];
      for (const b of m.values()) {
        if (b.layer !== layer || !b.p.length) continue;
        const g = new THREE.BufferGeometry(), n = b.p.length / 3, nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) nor[i * 3 + 1] = 1;
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        if (TERR.on) { g.computeVertexNormals(); g.attributes.position.terrDone = true; }
        out.push(g);
      }
      return out;
    }
  };
}
const OSM_GROUND = { 1: ['grass', 0.004], 2: ['grass', 0.004], 3: ['sand', 0.006], 4: ['grass', 0.0045], 5: ['grass', 0.005], 6: ['lot', 0.007], 7: ['lot', 0.0065], 8: ['grass', 0.004], 9: ['dirt', 0.006], 10: ['dirt', 0.003] };
function osmGroundMeshes(W, L, add) {
  const hw0 = W.hw, A = osmAcc(W.big.tile), N = W.nodes, E = W.edges, ehw = e => e.hw || hw0;
  let cur = null; A.tri3 = (ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv) => {
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) { let t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = bz; bz = cz; cz = t; t = bu; bu = cu; cu = t; t = bv; bv = cv; cv = t; }
    cur.p.push(ax, ay, az, bx, by, bz, cx, cy, cz); cur.uv.push(au, av, bu, bv, cu, cv);
  };
  { const tri = A.tri; A.tri = function (b, ...r) { cur = b; return tri.call(A, b, ...r); }; }
  const nhw = nd => { let m = 0; for (const id of nd.edges) m = Math.max(m, ehw(E[id])); return m || hw0; };
  // per edge, how far short of each end its strip stops, on its left (+) and right (-) edge
  const trim = new Float32Array(E.length * 4);   // [a+, a-, b+, b-]
  const caps = new Float32Array(N.length), patch = new Uint8Array(N.length);
  const nrm = e => { const a = N[e.a], b = N[e.b]; return [(b.x - a.x) / e.len, (b.z - a.z) / e.len]; };
  const setTrim = (e, nd, ox, oz, t) => { const [ux, uz] = nrm(e), side = (ox * -uz + oz * ux) >= 0 ? 0 : 1; trim[e.id * 4 + (e.a === nd.id ? 0 : 2) + side] = t; };
  for (const nd of N) {
    const deg = nd.edges.length; if (!deg) continue;
    const D = nd.edges.map(id => { const e = E[id], [ux, uz] = nrm(e), s = e.a === nd.id ? 1 : -1; return { e, dx: ux * s, dz: uz * s, a: Math.atan2(uz * s, ux * s) }; });
    if (deg === 1) continue;
    const hw = nhw(nd);
    if (deg === 2) {
      const [p, q] = D, det = -p.dx * q.dz + q.dx * p.dz;
      if (Math.abs(det) < 1e-4) continue;   // runs dead straight through
      // left borders of travel in along p and out along q meet here
      const L1x = p.dz, L1z = -p.dx, L2x = -q.dz, L2z = q.dx, rx = hw * (L2x - L1x), rz = hw * (L2z - L1z);
      const t = (-rx * q.dz + q.dx * rz) / det, t2 = (p.dx * rz - p.dz * rx) / det;
      if (Math.abs(t) < hw * 2.2 && Math.abs(t2) < hw * 2.2 && p.dx * q.dx + p.dz * q.dz < 0.5) {
        setTrim(p.e, nd, L1x, L1z, t); setTrim(p.e, nd, -L1x, -L1z, -t); setTrim(q.e, nd, L2x, L2z, t2); setTrim(q.e, nd, -L2x, -L2z, -t2);
        continue;
      }
    }
    // a junction (or a hairpin): roads stop where they'd start to overlap and a patch fills the middle
    D.sort((u, v) => u.a - v.a);
    let cap = hw;
    for (let i = 0; i < D.length; i++) { const u = D[i], v = D[(i + 1) % D.length]; let g = v.a - u.a; if (g <= 0) g += TAU; if (g < Math.PI) cap = Math.max(cap, hw / Math.tan(g / 2) + 0.6); }
    cap = Math.min(cap, hw * 3.2); caps[nd.id] = cap; patch[nd.id] = 1; nd.cap = cap;
    for (const d of D) for (const s of [1, -1]) setTrim(d.e, nd, -d.dz * s, d.dx * s, cap);
  }
  // road strips
  for (const e of E) {
    if (e.hill || e.lay) continue;   // bridges and tunnels are drawn at their own heights (35m-mapv2.js)
    const hw = ehw(e), a = N[e.a], b = N[e.b], [ux, uz] = nrm(e), nx = -uz, nz = ux, o = e.id * 4;
    let ap = trim[o], am = trim[o + 1], bp = trim[o + 2], bm = trim[o + 3];
    const room = e.len - 0.2;
    if (ap + bp > room) { const f = room / (ap + bp); ap *= f; bp *= f; } if (am + bm > room) { const f = room / (am + bm); am *= f; bm *= f; }
    const y = 0.01 + (e.id % 3) * 0.002, B = A.get(e.lk ? 'road:' + e.lk : 'road', (a.x + b.x) / 2, (a.z + b.z) / 2);   // each road's own lane markings (35m-mapv2.js)
    const P = [a.x + ux * ap + nx * hw, a.z + uz * ap + nz * hw, 1, ap / 8], M = [a.x + ux * am - nx * hw, a.z + uz * am - nz * hw, 0, am / 8];
    const Q = [b.x - ux * bp + nx * hw, b.z - uz * bp + nz * hw, 1, (e.len - bp) / 8], R = [b.x - ux * bm - nx * hw, b.z - uz * bm - nz * hw, 0, (e.len - bm) / 8];
    A.tri(B, y, ...M, ...P, ...Q); A.tri(B, y, ...M, ...Q, ...R);
  }
  // junction patches, and the zebra crossings and stop lines where there are lights
  for (const nd of N) {
    if (!patch[nd.id] || nd.hill || nd.lay) continue;
    const cap = caps[nd.id], pts = [];
    for (const id of nd.edges) { const e = E[id], hw = ehw(e), O = N[e.a === nd.id ? e.b : e.a], l = Math.hypot(O.x - nd.x, O.z - nd.z) || 1, ux = (O.x - nd.x) / l, uz = (O.z - nd.z) / l, t = Math.min(cap, l), px = -uz * hw, pz = ux * hw; pts.push([nd.x + ux * t + px, nd.z + uz * t + pz], [nd.x + ux * t - px, nd.z + uz * t - pz], [nd.x + px, nd.z + pz], [nd.x - px, nd.z - pz]); }
    const H = hull2(pts); if (H.length < 3) continue;
    const B = A.get('asph', nd.x, nd.z);
    for (let i = 1; i + 1 < H.length; i++) A.tri(B, 0.015, H[0][0], H[0][1], H[0][0] / 16, H[0][1] / 16, H[i][0], H[i][1], H[i][0] / 16, H[i][1] / 16, H[i + 1][0], H[i + 1][1], H[i + 1][0] / 16, H[i + 1][1] / 16);
  }
  const mark = A.get.bind(null, 'mark'), quad = (B, y, cx, cz, ux, uz, hl, hwid) => { const nx = -uz, nz = ux; A.tri(B, y, cx - ux * hl - nx * hwid, cz - uz * hl - nz * hwid, 0, 0, cx + ux * hl - nx * hwid, cz + uz * hl - nz * hwid, 0, 0, cx + ux * hl + nx * hwid, cz + uz * hl + nz * hwid, 0, 0); A.tri(B, y, cx - ux * hl - nx * hwid, cz - uz * hl - nz * hwid, 0, 0, cx + ux * hl + nx * hwid, cz + uz * hl + nz * hwid, 0, 0, cx - ux * hl + nx * hwid, cz - uz * hl + nz * hwid, 0, 0); };
  for (const nd of N) {
    if (!W.litNode(nd)) continue;
    const hw = nhw(nd), B = mark(nd.x, nd.z), c0 = caps[nd.id] || hw;
    for (const id of nd.edges) {
      const e = E[id], O = N[e.a === nd.id ? e.b : e.a], l = Math.hypot(O.x - nd.x, O.z - nd.z); if (l < c0 + 8 || e.inner) continue;   // no zebra on the links inside a big junction
      const ux = (O.x - nd.x) / l, uz = (O.z - nd.z) / l;
      for (let k = 0; k < 6; k++) { const c = -hw + 1.3 + k * (2 * hw - 2.6) / 5; quad(B, 0.019, nd.x + ux * (c0 + 1.8) - uz * c, nd.z + uz * (c0 + 1.8) + ux * c, ux, uz, 1.2, 0.42); }
      quad(B, 0.019, nd.x + ux * (c0 + 3.9) + uz * LO, nd.z + uz * (c0 + 3.9) - ux * LO, -uz, ux, 2.8, 0.25);
    }
  }
  // footpaths beside the streets (not the freeways)
  for (const e of E) {
    if (e.cls >= 4 || e.br || e.lay || e.hill || e.len < 8) continue;
    const hw = ehw(e), a = N[e.a], b = N[e.b], [ux, uz] = nrm(e), nx = -uz, nz = ux, B = A.get('side', (a.x + b.x) / 2, (a.z + b.z) / 2), x0 = a.x - ux * 2, z0 = a.z - uz * 2, x1 = b.x + ux * 2, z1 = b.z + uz * 2;
    for (const s of [1, -1]) {
      const i0 = hw * s, i1 = (hw + 2.4) * s, p = [[x0 + nx * i0, z0 + nz * i0], [x1 + nx * i0, z1 + nz * i0], [x1 + nx * i1, z1 + nz * i1], [x0 + nx * i1, z0 + nz * i1]];
      A.tri(B, 0.006, p[0][0], p[0][1], p[0][0] / 3, p[0][1] / 3, p[1][0], p[1][1], p[1][0] / 3, p[1][1] / 3, p[2][0], p[2][1], p[2][0] / 3, p[2][1] / 3);
      A.tri(B, 0.006, p[0][0], p[0][1], p[0][0] / 3, p[0][1] / 3, p[2][0], p[2][1], p[2][0] / 3, p[2][1] / 3, p[3][0], p[3][1], p[3][0] / 3, p[3][1] / 3);
    }
  }
  // parks, bush, beaches, golf courses, ovals, car parks, airfield, wetlands, tracks, industrial yards
  const V2 = THREE.Vector2;
  for (const g of W.osm.G) {
    const [layer, y] = OSM_GROUND[g.k] || ['grass', 0.004];
    if (g.k === 7) continue;   // the game's own airfield replaces the real aprons and runways
    const n = g.pts.length / 2, ct = []; for (let i = 0; i < n; i++) ct.push(new V2(g.pts[i * 2], g.pts[i * 2 + 1]));
    let tris; try { tris = THREE.ShapeUtils.triangulateShape(ct, []); } catch (err) { continue; }
    const B = A.get(layer, (g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2), s = layer === 'lot' ? 8 : 6;
    for (const [i, j, k] of tris) A.tri(B, y, ct[i].x, ct[i].y, ct[i].x / s, ct[i].y / s, ct[j].x, ct[j].y, ct[j].x / s, ct[j].y / s, ct[k].x, ct[k].y, ct[k].x / s, ct[k].y / s);
  }
  // these lie on the ground plane, so far off they're nudged in the depth buffer rather than in height
  const off = (mat, f) => { const m = mat.clone(); m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = f * 2; return m; };
  W.osmMats = W.osmMats || { grass: off(WMAT.grass, 3), sand: off(WMAT.sand, 2.5), lot: off(WMAT.lot, 2), dirt: off(WMAT.dirt, 2.8), side: off(WMAT.side, 1.5), road: off(WMAT.road, 0.5), asph: off(WMAT.asph, 0), mark: off(WMAT.mark, -0.5) };
  for (const ly of ['grass', 'sand', 'lot', 'dirt', 'side', 'road', 'asph', 'mark']) add(A.geos(ly), W.osmMats[ly]);
  for (const ly of new Set([...A.m.values()].map(b => b.layer).filter(l => l.startsWith('road:')))) add(A.geos(ly), laneMat(W, ly.slice(5)));
}

// ---------- footpath loops for the people: along each side of the streets ----------
// A footpath only runs where it's clear of every other road: on a divided road the far carriageway is right where
// the inner footpath would be, and parallel streets, slip lanes and sharp junctions overlap too. So each side is
// walked in short steps and only the clear stretches become footpaths.
function osmEdgeLoops(W, loops) {
  const hw = W.hw, N = W.nodes, q = [], oth = [], lim = (hw + 0.8) ** 2, STEP = 2.5, MIN = 6;
  const clear = (x, z) => {
    if (maskWater(W.wmask, x, z)) return false;
    for (let i = 0; i < oth.length; i += 5) {
      const t = clamp(((x - oth[i]) * oth[i + 2] + (z - oth[i + 1]) * oth[i + 3]) / oth[i + 4], 0, 1), ex = oth[i] + oth[i + 2] * t - x, ez = oth[i + 1] + oth[i + 3] * t - z;
      if (ex * ex + ez * ez < lim) return false;
    }
    return true;
  };
  for (const e of W.edges) {
    if (e.cls > 3 || e.br || e.lay || e.hill || e.len < 26) continue;
    const ehw = e.hw || hw;   // its own width (35m-mapv2.js)
    const a = N[e.a], b = N[e.b], ux = (b.x - a.x) / e.len, uz = (b.z - a.z) / e.len, nx = -uz, nz = ux, s0 = ehw + 3, s1 = e.len - ehw - 3, R = ehw * 2 + 3;
    W.edgeGrid.query(Math.min(a.x, b.x) - R, Math.min(a.z, b.z) - R, Math.max(a.x, b.x) + R, Math.max(a.z, b.z) + R, q);
    oth.length = 0; for (const o of q) { if (o === e) continue; const A = N[o.a], B = N[o.b], dx = B.x - A.x, dz = B.z - A.z; oth.push(A.x, A.z, dx, dz, dx * dx + dz * dz || 1); }
    const n = Math.max(1, Math.ceil((s1 - s0) / STEP));
    for (const sd of [1, -1]) {
      const o = (ehw + 1.1) * sd, o2 = (ehw + 1.7) * sd, om = (ehw + 1.4) * sd, P = (s, w) => [a.x + ux * s + nx * w, a.z + uz * s + nz * w];
      let sA = -1, sB = -1;
      for (let i = 0; i <= n + 1; i++) {
        const s = s0 + (s1 - s0) * Math.min(i, n) / n, ok = i <= n && clear(a.x + ux * s + nx * om, a.z + uz * s + nz * om);
        if (ok) { if (sA < 0) sA = s; sB = s; continue; }
        if (sA >= 0 && sB - sA >= MIN) {
          const pts = [P(sA, o), P(sB, o), P(sB, o2), P(sA, o2)];
          let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
          loops.push({ b: { x0, z0, x1, z1 }, pts, cross: [[], [], [], []], cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, edge: e.id });
        }
        sA = -1;
      }
    }
  }
}

// ---------- water: the 4 m mask as see-through cut-outs of one big plane (in halves, for small GPUs) ----------
function osmWater(W, root) {
  const m = W.wmask, B = W.bounds, half = Math.ceil(m.w / 2 / 4) * 4, pad = 6000;
  for (let c = 0; c < 2; c++) {
    const i0 = c * half, w = Math.min(half, m.w - i0); if (w <= 0) continue;
    const tw = w + c, th = m.h + 2, data = new Uint8Array(tw * th), oc = Math.max(0, Math.round((m.oceanX - m.x0) / m.s) - i0);
    for (let j = 0; j < m.h; j++) data.set(m.f.subarray(j * m.w + i0, j * m.w + i0 + w), (j + 1) * tw);
    for (let i = 0; i < Math.min(oc, w); i++) { data[i] = m.f[i0 + i]; data[(th - 1) * tw + i] = m.f[(m.h - 1) * m.w + i0 + i]; }   // the sea carries on north and south
    const tex = new THREE.DataTexture(data, tw, th, THREE.LuminanceFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
    const xa = m.x0 + i0 * m.s, xb = xa + w * m.s, gx0 = c ? xa : B.x0 - pad, gx1 = c ? B.x1 + pad : xb, gz0 = B.z0 - pad, gz1 = B.z1 + pad;
    const g = new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0, 1, 1); g.rotateX(-Math.PI / 2); g.translate((gx0 + gx1) / 2, -0.015, (gz0 + gz1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - xa) / (tw * m.s), ((p.getZ(i) - m.z0) / m.s + 1) / th);
    const mat = WMAT.water.clone(); mat.alphaMap = tex; mat.alphaTest = 0.5;
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
  }
}
function osmPost(W, root) {
  osmWater(W, root);
}

// ---------- the minimap and big map: pictures of the map in tiles, drawn when first needed ----------
// level 0: 512 m tiles at 2 m a pixel (buildings and all), 1: 2 km at 8 m, 2: 8 km at 32 m (water, parks, main roads)
const OSM_MAP = { cache: new Map(), mpp: [2, 8, 32], max: 110, gone: new Set() };
const OSM_MAPCOL = { 1: '#2b5132', 2: '#244a2b', 3: '#8f8258', 4: '#2f5c35', 5: '#33603a', 6: '#363b44', 7: '#3a3f48', 8: '#2b4d45', 9: '#6b4a3a', 10: '#363a37' };
function osmMapTile(W, lv, i, j) {
  const key = lv + ':' + i + ':' + j, C = OSM_MAP.cache; let c = C.get(key);
  if (c) { C.delete(key); C.set(key, c); return c; }   // most recently used last
  const mpp = OSM_MAP.mpp[lv], T = 256 * mpp, x0 = i * T, z0 = j * T, D = W.osm;
  c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  // land and water, straight from the mask
  const m = W.wmask, im = g.createImageData(256, 256), d = im.data, land = [61, 76, 49], sea = [27, 74, 99];
  for (let py = 0; py < 256; py++) {
    const mj = clamp(Math.floor((z0 + (py + 0.5) * mpp - m.z0) / m.s), 0, m.h - 1);
    const zo = z0 + (py + 0.5) * mpp, zout = zo < m.z0 || zo > m.z0 + m.h * m.s;
    for (let px = 0; px < 256; px++) { const xw = x0 + (px + 0.5) * mpp, mi = clamp(Math.floor((xw - m.x0) / m.s), 0, m.w - 1), out = xw >= m.oceanX && (zout || xw > m.x0 + m.w * m.s), wv = !out && m.f[mj * m.w + mi] > 127 ? sea : land, o = (py * 256 + px) * 4; d[o] = wv[0]; d[o + 1] = wv[1]; d[o + 2] = wv[2]; d[o + 3] = 255; }
  }
  hillsMapShade(d, x0, z0, mpp);
  g.putImageData(im, 0, 0);
  g.setTransform(1 / mpp, 0, 0, 1 / mpp, -x0 / mpp, -z0 / mpp);
  const x1 = x0 + T, z1 = z0 + T, poly = (p, n) => { g.moveTo(p[0], p[1]); for (let k = 1; k < n; k++) g.lineTo(p[k * 2], p[k * 2 + 1]); g.closePath(); };
  // parks, beaches and so on, then the water again over them (the shore is the mask's)
  for (const q of D.G) { if (q.x1 < x0 || q.x0 > x1 || q.z1 < z0 || q.z0 > z1 || q.k === 7) continue; g.fillStyle = OSM_MAPCOL[q.k] || '#2b5132'; g.beginPath(); poly(q.pts, q.pts.length / 2); g.fill(); }
  // the game's own plots and buildings
  g.fillStyle = '#2a2f39'; for (const b of W.blocks) if (b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
  if (W.airport) { g.fillStyle = '#3d434d'; for (const p of W.airport.pave) g.fillRect(p.x0, p.z0, p.x1 - p.x0, p.z1 - p.z0); }
  // buildings
  if (lv < 2) {
    const t = D.bt, B = D.B, F = D.F, ia = Math.max(0, Math.floor((x0 - 60 - t.X0) / t.T)), ib = Math.min(t.NX - 1, Math.floor((x1 + 60 - t.X0) / t.T)), ja = Math.max(0, Math.floor((z0 - 60 - t.Z0) / t.T)), jb = Math.min(t.NZ - 1, Math.floor((z1 + 60 - t.Z0) / t.T));
    const live = new Path2D(), dead = new Path2D();
    for (let b = ja; b <= jb; b++) for (let a = ia; a <= ib; a++) {
      const k = b * t.NX + a;
      for (let q = t.start[k]; q < t.start[k + 1]; q++) { const id = t.list[q]; if (osmBldHidden(W, id)) continue; const P = OSM_MAP.gone.has(id) ? dead : live; if (lv) { const q4 = id * 4; P.rect(B.bx[q4], B.bx[q4 + 1], Math.max(B.bx[q4 + 2] - B.bx[q4], 4), Math.max(B.bx[q4 + 3] - B.bx[q4 + 1], 4)); continue; } const o = B.off[id] * 2, n = B.cnt[id]; P.moveTo(B.v[o], B.v[o + 1]); for (let s = 1; s < n; s++) P.lineTo(B.v[o + s * 2], B.v[o + s * 2 + 1]); P.closePath(); }
      for (let q = D.ft.start[k]; q < D.ft.start[k + 1]; q++) { const id = D.ft.list[q]; if (osmFillHidden(W, id)) continue; const P = OSM_MAP.gone.has(-1 - id) ? dead : live, c2 = Math.cos(F.a[id]), s2 = Math.sin(F.a[id]), hx = F.w[id] / 2, hz = F.d[id] / 2; if (lv) { P.rect(F.x[id] - hx, F.z[id] - hz, hx * 2, hz * 2); continue; }
        for (let s = 0; s < 4; s++) { const u = s === 0 || s === 3 ? -hx : hx, v = s < 2 ? -hz : hz, x = F.x[id] + u * c2 - v * s2, z = F.z[id] + u * s2 + v * c2; s ? P.lineTo(x, z) : P.moveTo(x, z); } P.closePath(); }
    }
    g.fillStyle = '#48505f'; g.fill(live); g.fillStyle = '#6b5640'; g.fill(dead);
  }
  for (const b of W.bldgs) if (b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1) { g.fillStyle = '#48505f'; g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); }
  // roads: streets, main roads, highways and freeways
  const es = W.edgeGrid.query(x0 - 20, z0 - 20, x1 + 20, z1 + 20, []), RC = ['#6f7888', '#7f889a', '#8c95a6', '#9aa3b3', '#b9a774', '#c9a45a'];
  for (let cls = 0; cls <= 5; cls++) {
    if (lv === 2 && cls < 2) continue;
    g.beginPath(); for (const e of es) { if (e.cls !== cls) continue; const A = W.nodes[e.a], B = W.nodes[e.b]; g.moveTo(A.x, A.z); g.lineTo(B.x, B.z); }
    g.strokeStyle = RC[cls]; g.lineWidth = Math.max(W.hw * 2 + (cls >= 4 ? 2 : 0), mpp * (cls >= 4 ? 1.6 : 1.1)); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  }
  if (W.airport) { const r = W.airport.runway; g.fillStyle = '#7a818c'; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
  C.set(key, c); if (C.size > OSM_MAP.max) C.delete(C.keys().next().value);
  return c;
}
// forget the pictures that show a building that has just come down
function osmMapDirty(x, z) { for (const key of [...OSM_MAP.cache.keys()]) { const [lv, i, j] = key.split(':').map(Number), T = 256 * OSM_MAP.mpp[lv]; if (x > i * T - 30 && x < (i + 1) * T + 30 && z > j * T - 30 && z < (j + 1) * T + 30) OSM_MAP.cache.delete(key); } }
// g already maps world metres to the screen; ppm is screen pixels per metre. Draws at most `budget` new tiles,
// standing in coarser ones for the rest (the next frame carries on).
function osmMapDraw(g, x0, z0, x1, z1, ppm, budget) {
  const lv = ppm > 0.22 ? 0 : ppm > 0.05 ? 1 : 2, tEnd = performance.now() + 10;
  let made = 0, left = false;
  const draw = (l, i, j, tryOnly) => { const T = 256 * OSM_MAP.mpp[l], key = l + ':' + i + ':' + j; if (!OSM_MAP.cache.has(key)) { if (tryOnly) return false; if (made >= (budget || 99) || (made && performance.now() > tEnd)) { left = true; return false; } made++; } g.drawImage(osmMapTile(W, l, i, j), i * T, j * T, T, T); return true; };
  const T = 256 * OSM_MAP.mpp[lv];
  g.imageSmoothingEnabled = true;
  for (let j = Math.floor(z0 / T); j * T < z1; j++) for (let i = Math.floor(x0 / T); i * T < x1; i++) {
    if (draw(lv, i, j)) continue;
    // not drawn yet: the coarser picture of the same spot
    for (let l = lv + 1; l <= 2; l++) { const T2 = 256 * OSM_MAP.mpp[l], i2 = Math.floor(i * T / T2), j2 = Math.floor(j * T / T2); g.save(); g.beginPath(); g.rect(i * T, j * T, T, T); g.clip(); const ok = draw(l, i2, j2, l < 2); g.restore(); if (ok) break; }
  }
  return left ? Math.max(made, budget || 1) : made;   // left over: the caller draws again next frame
}
// the menu's little map, straight from the data (the full map isn't built until you play it)
function osmPreview(canvas) {
  const D = perthOSMData(), P = PERTH_OSM, [X0, X1, Z0, Z1] = P.bounds, g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  g.fillStyle = '#263122'; g.fillRect(0, 0, w, h);
  const s = Math.min(w / (X1 - X0), h / (Z1 - Z0)) * 1.25, cx = 0, cz = -800;   // a little closer in than the whole map, on the city
  const im = g.getImageData(0, 0, w, h), d = im.data, wa = D.water, sea = [29, 77, 102], land = [59, 74, 48];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const x = cx + (px - w / 2) / s, z = cz + (py - h / 2) / s, i = clamp(Math.floor((x - X0) / wa.RES), 0, wa.MW - 1), j = clamp(Math.floor((z - Z0) / wa.RES), 0, wa.MH - 1), c = wa.raw[j * wa.MW + i] ? sea : land, o = (py * w + px) * 4;
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2];
  }
  g.putImageData(im, 0, 0);
  g.save(); g.translate(w / 2, h / 2); g.scale(s, s); g.translate(-cx, -cz);
  for (const q of D.G) { if (q.k !== 1 && q.k !== 2 && q.k !== 4) continue; g.fillStyle = '#2f5a35'; g.beginPath(); g.moveTo(q.pts[0], q.pts[1]); for (let k = 2; k < q.pts.length; k += 2) g.lineTo(q.pts[k], q.pts[k + 1]); g.fill(); }
  g.lineCap = 'round';
  for (const [minC, col, lw] of [[0, 'rgba(255,178,30,.35)', 1.2], [2, 'rgba(255,178,30,.9)', 2.2], [4, '#ffd27a', 3]]) {
    g.beginPath(); for (let k = 0; k < D.ne; k++) { const c = D.ef[k] & 7; if (c < minC || (minC === 0 && c >= 2) || (minC === 2 && c >= 4)) continue; g.moveTo(D.nx[D.ea[k]], D.nz[D.ea[k]]); g.lineTo(D.nx[D.eb[k]], D.nz[D.eb[k]]); }
    g.strokeStyle = col; g.lineWidth = lw / s; g.stroke();
  }
  g.restore();
}
// is a mapped building / filled-in house cleared away for one of the game's own places?
function osmBldHidden(W, id) { if (W.termHide && W.termHide.has(id)) return true; const b = W.osm.B.bx, o = id * 4; return osmHidden(W, (b[o] + b[o + 2]) / 2, (b[o + 1] + b[o + 3]) / 2, 4); }
function osmFillHidden(W, id) { const F = W.osm.F; return osmHidden(W, F.x[id], F.z[id], 4); }
