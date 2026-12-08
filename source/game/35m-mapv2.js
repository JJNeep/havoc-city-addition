// =====================================================================
//  PERTH v2: what source/tools/map/build.py bakes on top of the v1 map (35o-perth-osm-data.js), and the game side of it.
//  - terrain: one height grid (decimetres) that heightAt() reads and the ground is drawn from, streamed in squares
//    with coarser detail further off; roads, footpaths and the ground pieces are draped over it as they're built
//  - road profiles: a height per road node (graded and smoothed in the builder), a width per road from OSM lanes/width
//  - grade separation: bridges and tunnels are layered surfaces; heightAt(x, z, y) takes the surface you're on,
//    not the deck over your head (HCTX carries the asker's y for the callers that don't pass one)
//  - house types: 2 bytes a building (see source/tools/map/houses.py), a base height and a skirt down to the ground
//  Nothing is decided here that the builder could decide: this file only turns the data into triangles.
// =====================================================================
const TERR = { on: false, x0: 0, z0: 0, S: 10, NX: 0, NZ: 0, H: null, CH: 32, chunks: new Map(), idx: new Map(), mat: null, stats: { made: 0, ms: 0 } };
const V2 = { lay: null, segs: [], tunnels: [], meshes: [] };
let HCTX = null;   // the y of whoever is asking heightAt (a car, a person, the camera); null: the top surface
const HOUSE_TYPES = ['brick-and-tile hip', 'Federation cottage', 'modern two-storey', 'villa units', 'townhouse row', 'walk-up flats', 'apartment tower', 'shops', 'warehouse', 'office', 'church / civic', 'garage / carport', 'named tower'];

// ---------- unpacking the v2 sections ----------
function v2Unpack(D, nB) {
  const E = D.ext || {}, rd = b => { let p = 0; return { u() { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; }, z() { const v = this.u(); return v % 2 ? -(v + 1) / 2 : v / 2; }, get p() { return p; } }; };
  if (E[1]) {   // terrain: predicted residuals, rebuilt row by row
    const r = rd(E[1]), x0 = r.z(), z0 = r.z(), S = r.u() / 10, NX = r.u(), NZ = r.u(), W1 = NX + 1, H = new Int16Array(W1 * (NZ + 1));
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * W1 + i, p = i && j ? H[k - 1] + H[k - W1] - H[k - W1 - 1] : i ? H[k - 1] : j ? H[k - W1] : 0;
      H[k] = p + r.z();
    }
    D.terr = { x0, z0, S, NX, NZ, H };
  }
  if (E[2]) { const r = rd(E[2]), nh = new Float32Array(D.nn); let p = 0; for (let i = 0; i < D.nn; i++) { p += r.z(); nh[i] = p / 10; } D.nh = nh; }
  if (E[3]) { const b = E[3], n = D.ne; D.ew = new Float32Array(n); D.ef2 = b.subarray(n, 2 * n); for (let i = 0; i < n; i++) D.ew[i] = b[i] / 4; if (b.length >= 3 * n) D.el = b.subarray(2 * n, 3 * n); }
  if (E[4]) { const b = E[4]; D.ht0 = b.subarray(0, nB); D.ht1 = b.subarray(nB, 2 * nB); }
  if (E[5]) { const r = rd(E[5]), bb = new Float32Array(nB), bs = new Float32Array(nB); let p = 0; for (let i = 0; i < nB; i++) { p += r.z(); bb[i] = p / 10; } for (let i = 0; i < nB; i++) bs[i] = r.u() / 10; D.bb = bb; D.bs = bs; }
  if (E[6]) D.bsrc = E[6];
}

// ---------- lanes: each road's markings painted for its own lane layout ----------
// t<n>: two-way, n lanes each way; o<n>: one-way, n lanes. The edge lines sit 3.5 % in from each side (as on the old texture).
function laneKey(e) { const n = Math.max(1, e.lanes || 2); return e.one ? 'o' + Math.min(4, n) : 't' + Math.min(3, Math.max(1, Math.round(n / 2))); }
function laneCentres(e) {
  const k = e.lk || laneKey(e), n = +k.slice(1), use = (e.hw || W.hw) * 2 * 0.93, out = [];
  if (k[0] === 'o') { const lw = use / n; for (let i = 0; i < n; i++) out.push(-use / 2 + lw * (i + 0.5)); }
  else { const lw = use / 2 / n; for (let i = 0; i < n; i++) out.push(lw * (i + 0.5)); }
  return out;
}
// where traffic drives, to the right of the centre line: the kerb lane on a two-way road, the right-hand lane on a one-way one
function laneOffset(e) { const c = laneCentres(e); return c[c.length - 1]; }
const LANE_TEX = new Map();
function laneTex(key) {
  let t = LANE_TEX.get(key); if (t) return t;
  const src = TEX.road.image, w = src.width, h = src.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.drawImage(src, 0, 0);
  // paint the old markings out with plain asphalt from beside them
  g.drawImage(src, 34, 0, 10, h, Math.floor(w * 0.035) - 3, 0, 10, h); g.drawImage(src, w - 46, 0, 10, h, Math.ceil(w * 0.965) - 7, 0, 10, h); g.drawImage(src, 96, 0, 12, h, w / 2 - 6, 0, 12, h);
  const WHITE = 'rgba(222,219,208,.9)', YEL = 'rgba(226,176,42,.95)', px = u => u * w;
  const solid = (u, col, lw = 4) => { g.fillStyle = col; g.fillRect(px(u) - lw / 2, 0, lw, h); };
  const dash = (u, col, lw = 4) => { g.fillStyle = col; for (let y = 0; y < h; y += 128) g.fillRect(px(u) - lw / 2, y + 20, lw, 72); };
  const e0 = 0.035, e1 = 0.965, n = +key.slice(1);
  solid(e0 + 0.008, WHITE); solid(e1 - 0.008, WHITE);
  if (key[0] === 'o') for (let i = 1; i < n; i++) dash(e0 + (e1 - e0) * i / n, WHITE);
  else {
    if (n === 1) dash(0.5, YEL, 5); else { solid(0.5 - 0.012, YEL); solid(0.5 + 0.012, YEL); }
    for (let i = 1; i < n; i++) { const f = i / n * 0.5 * (e1 - e0); dash(0.5 - f, WHITE); dash(0.5 + f, WHITE); }
  }
  t = new THREE.CanvasTexture(cv); t.encoding = TEX.road.encoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = TEX.road.anisotropy;
  LANE_TEX.set(key, t); return t;
}
function laneMat(W, key) {
  const k = 'road:' + key; if (W.osmMats[k]) return W.osmMats[k];
  const m = W.osmMats.road.clone(); m.map = laneTex(key); return W.osmMats[k] = m;
}

// ---------- the ground ----------
function terrainAt(x, z) {
  if (!TERR.on) return 0;
  const fx = (x - TERR.x0) / TERR.S, fz = (z - TERR.z0) / TERR.S;
  if (!(fx >= 0 && fz >= 0 && fx < TERR.NX && fz < TERR.NZ)) return 0;
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, W1 = TERR.NX + 1, H = TERR.H, k = j * W1 + i;
  return (tx > tz ? H[k] + (H[k + 1] - H[k]) * tx + (H[k + W1 + 1] - H[k + 1]) * tz : H[k] + (H[k + W1] - H[k]) * tz + (H[k + W1 + 1] - H[k + W1]) * tx) * 0.1;
}
// on a bridge deck or in a tunnel: the surface under y (or the top one when y is null); g is the ground there
function layAt(x, z, y, g) {
  const G = W.lay; if (!G) return g;
  const a = G.m.get(G.k(Math.floor(x / G.c), Math.floor(z / G.c))); if (!a) return g;
  let best = null, top = g, low = g, any = false;
  if (y != null && g <= y + 1.6) best = g;
  for (const s of a) {
    const px = x - s.ax, pz = z - s.az, t = px * s.ux + pz * s.uz; if (t < -0.5 || t > s.len + 0.5) continue;
    const d = Math.abs(px * -s.uz + pz * s.ux); if (d > s.hw) continue;
    const h = s.ha + (s.hb - s.ha) * clamp(t, 0, s.len) / s.len; any = true;
    if (!s.tun && h > top) top = h; if (h < low) low = h;
    if (y != null && h <= y + 1.6 && (best === null || h > best)) best = h;
  }
  if (!any) return g;
  return y == null ? top : best !== null ? best : low;
}

// set up when the map is made (genPerthOSM, after its roads are in)
function v2Setup(W) {
  const D = W.osm; TERR.on = false; TERR.chunks.clear(); V2.lay = null; V2.segs = []; V2.tunnels = [];
  if (D.terr) { Object.assign(TERR, D.terr); TERR.on = true; W.terr = TERR; W.slope = true; }
  const N = W.nodes, E = W.edges;
  for (let i = 0; i < D.ne; i++) {
    const e = E[i]; e.hw = D.ew ? D.ew[i] / 2 : W.hw;
    if (D.ef2) { const f = D.ef2[i]; e.tun = !!(f & 1); e.obr = !!(f & 2); e.rbt = !!(f & 4); e.link = !!(f & 8); e.layer = ((f >> 4) & 7) - 4; }
    e.lanes = D.el ? D.el[i] : e.one ? 1 : 2; e.lk = laneKey(e); e.lo = laneOffset(e);
    e.ramp = !!(D.ef2 && D.ef2[i] & 128); e.lay = !!(e.tun || e.obr || e.br || e.ramp) && !!D.nh;
  }
  if (D.nh) for (let i = 0; i < D.nn; i++) N[i].y = D.nh[i];
  const G = V2.lay = W.lay = new Grid(32, 'L');
  for (const e of E) {
    if (!e.lay) continue;
    const A = N[e.a], B = N[e.b], len = e.len; if (len < 0.3) continue;
    const s = { e, ax: A.x, az: A.z, ux: (B.x - A.x) / len, uz: (B.z - A.z) / len, len, ha: A.y, hb: B.y, hw: e.hw + 0.6, tun: e.tun };
    V2.segs.push(s); G.insert(s, Math.min(A.x, B.x) - s.hw, Math.min(A.z, B.z) - s.hw, Math.max(A.x, B.x) + s.hw, Math.max(A.z, B.z) + s.hw);
    for (const nd of [A, B]) nd.lay = true;
  }
  for (const nd of N) if (nd.lay && nd.edges.some(id => !E[id].lay)) nd.lay = false;   // a deck's end, where it meets the road: on the ground
  // layers don't join: a road that crosses a deck without sharing a node is already apart in the graph; count any that do
  let bad = 0; for (const nd of N) { if (!nd.edges.length) continue; let lay = 0, gnd = 0; for (const id of nd.edges) { const e = E[id]; if (e.lay && e.layer) lay++; else if (!e.lay) gnd++; } if (lay >= 2 && gnd >= 2) bad++; }
  V2.badJoins = bad;
}

// ---------- terrain squares near the camera, coarser further off ----------
function terrIndex(st) {
  let g = TERR.idx.get(st); if (g) return g;
  const n = TERR.CH / st, C1 = n + 1, a = [], sk = C1 * C1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * C1 + i, q = p + 1, r = p + C1, s = r + 1; a.push(p, s, q, p, r, s); }
  // skirts round the edge hide the cracks between squares of different detail
  const ring = []; for (let i = 0; i < n; i++) ring.push(i); for (let j = 0; j < n; j++) ring.push(j * C1 + n); for (let i = n; i > 0; i--) ring.push(n * C1 + i); for (let j = n; j > 0; j--) ring.push(j * C1);
  for (let k = 0; k < ring.length; k++) { const p = ring[k], q = ring[(k + 1) % ring.length], ps = sk + k, qs = sk + (k + 1) % ring.length; a.push(p, q, qs, p, qs, ps, p, qs, q, p, ps, qs); }
  g = { index: new THREE.Uint32BufferAttribute(a, 1), ring }; TERR.idx.set(st, g); return g;
}
function terrChunk(ci, cj, st) {
  const t0 = performance.now(), CH = TERR.CH, n = CH / st, C1 = n + 1, S = TERR.S, W1 = TERR.NX + 1, H = TERR.H, i0 = ci * CH, j0 = cj * CH;
  const at = (i, j) => H[clamp(j, 0, TERR.NZ) * W1 + clamp(i, 0, TERR.NX)] * 0.1, I = terrIndex(st), nv = C1 * C1 + I.ring.length;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), P = hillsCols();
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const gi = i0 + i * st, gj = j0 + j * st, x = TERR.x0 + gi * S, z = TERR.z0 + gj * S, y = at(gi, gj), v = j * C1 + i;
    const dx = (at(gi + 1, gj) - at(gi - 1, gj)) / (2 * S), dz = (at(gi, gj + 1) - at(gi, gj - 1)) / (2 * S), L = Math.hypot(dx, 1, dz), sl = Math.hypot(dx, dz);
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = -dx / L; nor[v * 3 + 1] = 1 / L; nor[v * 3 + 2] = -dz / L;
    _hc.copy(P.plain).lerp(P.earth, hsm((sl - 0.25) / 0.25) * 0.6).lerp(P.rock, hsm((sl - 0.6) / 0.3) * 0.5);
    col[v * 3] = _hc.r; col[v * 3 + 1] = _hc.g; col[v * 3 + 2] = _hc.b; uv[v * 2] = x / 8; uv[v * 2 + 1] = z / 8;
  }
  I.ring.forEach((p, k) => { const v = C1 * C1 + k; pos[v * 3] = pos[p * 3]; pos[v * 3 + 1] = pos[p * 3 + 1] - 3 * st; pos[v * 3 + 2] = pos[p * 3 + 2]; for (let c = 0; c < 3; c++) { nor[v * 3 + c] = nor[p * 3 + c]; col[v * 3 + c] = col[p * 3 + c]; } uv[v * 2] = uv[p * 2]; uv[v * 2 + 1] = uv[p * 2 + 1]; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(I.index); g.computeBoundingSphere(); g.attributes.position.terrDone = true;
  if (!TERR.mat) { TERR.mat = hillsMat().clone(); TERR.mat.polygonOffsetFactor = 4; TERR.mat.polygonOffsetUnits = 8; }   // behind the parks and roads, like the old ground plane
  const m = new THREE.Mesh(g, TERR.mat); m.receiveShadow = true; m.matrixAutoUpdate = false;
  TERR.stats.made++; TERR.stats.ms += performance.now() - t0;
  return m;
}
function terrStream(px, pz, budget) {
  if (!TERR.on || !W || !W.group) return;
  const T = TERR.CH * TERR.S, R = Math.min(2600, camera.far + 300), NCX = Math.ceil(TERR.NX / TERR.CH), NCZ = Math.ceil(TERR.NZ / TERR.CH);
  const lod = d => d < 900 ? 1 : d < 1800 ? 2 : 4;
  for (const [k, c] of TERR.chunks) { const d = Math.hypot(c.cx - px, c.cz - pz); if (d > R + 400 || lod(d) !== c.st) { if (c.m) { W.group.remove(c.m); c.m.geometry.dispose(); } TERR.chunks.delete(k); } }
  const want = [];
  for (let j = 0; j < NCZ; j++) for (let i = 0; i < NCX; i++) {
    const cx = TERR.x0 + (i + 0.5) * T, cz = TERR.z0 + (j + 0.5) * T, d = Math.max(0, Math.hypot(cx - px, cz - pz) - T * 0.7); if (d > R) continue;
    const k = j * 1000 + i; if (TERR.chunks.has(k)) continue; want.push([d, i, j, k, cx, cz]);
  }
  want.sort((a, b) => a[0] - b[0]); let made = 0;
  for (const [d, i, j, k, cx, cz] of want) { if (made++ >= (budget || 3)) break; const st = lod(d), m = terrChunk(i, j, st); W.group.add(m); TERR.chunks.set(k, { m, cx, cz, st }); }
}

// ---------- draping the flat road and ground pieces over the terrain ----------
// split a triangle along any edge the ground bends under (decided per edge, so neighbours split alike and no cracks open)
function terrBends(ax, az, bx, bz, tol) {
  const l = Math.hypot(bx - ax, bz - az); if (l < TERR.S * 0.6) return false;   // inside one grid cell the ground is (nearly) a plane
  const ha = terrainAt(ax, az), hb = terrainAt(bx, bz);
  for (const f of [0.25, 0.5, 0.75]) if (Math.abs(terrainAt(ax + (bx - ax) * f, az + (bz - az) * f) - (ha + (hb - ha) * f)) > tol) return true;
  return false;
}
// a, b, c: [x, z, u, v]; y: the piece's own lift above the ground
function terrDrape(push, y, a, b, c, depth, tol) {
  if (tol === undefined) tol = 0.05;   // each piece keeps its own small lift, so the road, footpath and park layers stay in their order
  if (depth < 7) {
    const e = [[a, b, c], [b, c, a], [c, a, b]].sort((p, q) => Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) - Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]));
    for (const [p, q, r] of e) if (terrBends(p[0], p[1], q[0], q[1], tol)) {
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, (p[3] + q[3]) / 2];
      terrDrape(push, y, p, m, r, depth + 1, tol); terrDrape(push, y, m, q, r, depth + 1, tol); return;
    }
  }
  push(a[0], y + terrainAt(a[0], a[1]), a[1], a[2], a[3], b[0], y + terrainAt(b[0], b[1]), b[1], b[2], b[3], c[0], y + terrainAt(c[0], c[1]), c[1], c[2], c[3]);
}

// ---------- bridges and tunnels: their own decks, at the heights the builder gave their nodes ----------
function v2LayerMeshes(W) {
  if (!V2.segs.length) return;
  const N = W.nodes, mk = () => ({ p: [], u: [] }), road = mk(), conc = mk(), rail = mk(), dark = mk(), lamp = mk(), roads = {};
  const quad = (B, a, b, c, d, uv) => { const P = [a, b, c, a, c, d]; for (const q of P) B.p.push(q[0], q[1], q[2]); if (uv) for (const q of [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]]) B.u.push(q[0], q[1]); else for (let k = 0; k < 6; k++) B.u.push(0, 0); };
  const quad2 = (B, a, b, c, d, uv) => { quad(B, a, b, c, d, uv); quad(B, d, c, b, a, uv ? [uv[3], uv[2], uv[1], uv[0]] : null); };
  for (const s of V2.segs) {
    const e = s.e, A = N[e.a], B = N[e.b], nx = -s.uz, nz = s.ux, hw = e.hw, ya = A.y, yb = B.y, L = s.len;
    const P = (nd, o, dy) => [nd.x + nx * o, nd.y + (dy || 0) + 0.03, nd.z + nz * o];
    quad2(roads[e.lk] || (roads[e.lk] = mk()), P(A, -hw), P(A, hw), P(B, hw), P(B, -hw), [[0, 0], [1, 0], [1, L / 8], [0, L / 8]]);
    if (!s.tun) {   // in 8 m pieces, by how far the deck is over what's under it: nothing on the ground, a walled ramp up to 4.5 m, a bridge above that
      const np = Math.max(1, Math.round(L / 8)), Q = (t, o, dy) => [A.x + s.ux * t + nx * o, ya + (yb - ya) * t / L + 0.03 + (dy || 0), A.z + s.uz * t + nz * o];
      const under = t => { const x = A.x + s.ux * t, z = A.z + s.uz * t; return maskWater(W.wmask, x, z) ? 0 : terrainAt(x, z); };
      const ground = (t, o) => { const x = A.x + s.ux * t + nx * o, z = A.z + s.uz * t + nz * o; return (maskWater(W.wmask, x, z) ? WATER_BED : terrainAt(x, z)) - 0.3; };
      for (let k = 0; k < np; k++) {
        const t0 = L * k / np, t1 = L * (k + 1) / np, tm = (t0 + t1) / 2, c = ya + (yb - ya) * tm / L - under(tm); if (c < 0.6) continue;
        const W0 = hw + 0.6, open = c > 4.5 && !e.ramp;
        for (const o of [-W0, W0]) {
          quad2(conc, Q(t0, o, 0), Q(t0, o, 0.85), Q(t1, o, 0.85), Q(t1, o, 0));   // the parapet
          const p0 = Q(t0, o), p1 = Q(t1, o);
          if (open) { quad2(conc, Q(t0, o, -1.2), Q(t0, o, 0), Q(t1, o, 0), Q(t1, o, -1.2)); quad2(rail, Q(t0, o * 0.99, 0.85), Q(t0, o * 0.99, 1.1), Q(t1, o * 0.99, 1.1), Q(t1, o * 0.99, 0.85)); }
          else quad2(conc, [p0[0], ground(t0, o), p0[2]], p0, p1, [p1[0], ground(t1, o), p1[2]]);   // a retaining wall down to the ground
        }
        if (open) quad2(conc, Q(t0, -W0, -1.2), Q(t0, W0, -1.2), Q(t1, W0, -1.2), Q(t1, -W0, -1.2));
      }
      // piers down to the ground every 28 m or so, wherever the deck is well up
      for (let t = 14; t < L - 4; t += 28) {
        const x = A.x + s.ux * t, z = A.z + s.uz * t, y = ya + (yb - ya) * t / L - 1.2, g = Math.min(terrainAt(x, z), maskWater(W.wmask, x, z) ? WATER_BED : 99); if (y - g < 2.5) continue;
        for (const o of [-hw * 0.55, hw * 0.55]) { const cx = x + nx * o, cz = z + nz * o, r = 0.55;
          for (const [dx, dz, ex, ez] of [[-r, -r, r, -r], [r, -r, r, r], [r, r, -r, r], [-r, r, -r, -r]]) quad(conc, [cx + dx, g, cz + dz], [cx + ex, g, cz + ez], [cx + ex, y, cz + ez], [cx + dx, y, cz + dz]); }
      }
    } else {   // in 16 m pieces: a roof where the ground is well over it, an open cutting with retaining walls where it isn't
      const top = 6.2, np = Math.max(1, Math.round(L / 16));
      for (let k = 0; k < np; k++) {
        const t0 = L * k / np, t1 = L * (k + 1) / np, Q = (t, o, dy) => [A.x + s.ux * t + nx * o, ya + (yb - ya) * t / L + (dy || 0), A.z + s.uz * t + nz * o];
        const tm = (t0 + t1) / 2, gm = terrainAt(A.x + s.ux * tm, A.z + s.uz * tm), fm = ya + (yb - ya) * tm / L, covered = gm > fm + top + 0.6;
        if (covered) {
          quad2(dark, Q(t0, -hw - 0.8, top), Q(t0, hw + 0.8, top), Q(t1, hw + 0.8, top), Q(t1, -hw - 0.8, top));
          for (const o of [-hw - 0.8, hw + 0.8]) quad2(dark, Q(t0, o, -0.2), Q(t0, o, top), Q(t1, o, top), Q(t1, o, -0.2));
          for (const o of [-hw * 0.5, hw * 0.5]) quad2(lamp, Q(tm - 1.2, o, top - 0.05), Q(tm - 1.2, o + 0.3, top - 0.05), Q(tm + 1.2, o + 0.3, top - 0.05), Q(tm + 1.2, o, top - 0.05));
        } else {
          for (const o of [-hw - 0.8, hw + 0.8]) { const g0 = terrainAt(...[Q(t0, o)[0], Q(t0, o)[2]]), g1 = terrainAt(...[Q(t1, o)[0], Q(t1, o)[2]]); const p0 = Q(t0, o), p1 = Q(t1, o); quad2(conc, [p0[0], p0[1] - 0.2, p0[2]], [p0[0], Math.max(p0[1] + 1, g0 + 0.5), p0[2]], [p1[0], Math.max(p1[1] + 1, g1 + 0.5), p1[2]], [p1[0], p1[1] - 0.2, p1[2]]); }
        }
      }
    }
  }
  // where deck pieces meet at a bend, fill the wedge between them (nodes on decks only)
  for (const nd of N) {
    if (!nd.lay || nd.edges.length < 2 || nd.y == null) continue; const pts = [];
    for (const id of nd.edges) { const e = W.edges[id], O = N[e.a === nd.id ? e.b : e.a], l = Math.hypot(O.x - nd.x, O.z - nd.z) || 1, ux = (O.x - nd.x) / l, uz = (O.z - nd.z) / l; pts.push([nd.x - uz * e.hw, nd.z + ux * e.hw], [nd.x + uz * e.hw, nd.z - ux * e.hw]); }
    const H = hull2(pts); for (let i = 1; i + 1 < H.length; i++) quad2(road, [H[0][0], nd.y + 0.035, H[0][1]], [H[i][0], nd.y + 0.035, H[i][1]], [H[i + 1][0], nd.y + 0.035, H[i + 1][1]], [H[i + 1][0], nd.y + 0.035, H[i + 1][1]], [[H[0][0] / 16, H[0][1] / 16], [H[i][0] / 16, H[i][1] / 16], [H[i + 1][0] / 16, H[i + 1][1] / 16], [H[i + 1][0] / 16, H[i + 1][1] / 16]]);
  }
  // portals: a headwall where each tunnel meets open road, from the tunnel roof up through the ground
  for (const nd of N) {
    if (nd.lay || !nd.edges.some(id => W.edges[id].lay && W.edges[id].tun)) continue;
    const e = W.edges[nd.edges.find(id => W.edges[id].lay && W.edges[id].tun)], O = N[e.a === nd.id ? e.b : e.a], l = Math.hypot(O.x - nd.x, O.z - nd.z) || 1, ux = (O.x - nd.x) / l, uz = (O.z - nd.z) / l, nx = -uz, nz = ux, w = e.hw + 4;
    const y0 = nd.y + 6.2, y1 = Math.max(y0 + 1, terrainAt(nd.x + ux * 4, nd.z + uz * 4) + 1.2);
    quad2(conc, [nd.x - nx * w, y0, nd.z - nz * w], [nd.x + nx * w, y0, nd.z + nz * w], [nd.x + nx * w, y1, nd.z + nz * w], [nd.x - nx * w, y1, nd.z - nz * w]);
    V2.tunnels.push({ x: nd.x, z: nd.z, y: nd.y });
  }
  const mat = (k) => k.startsWith('road:') ? laneMat(W, k.slice(5)) : k === 'road' ? ((W.osmMats && W.osmMats.asph) || WMAT.asph) : k === 'lamp' ? new THREE.MeshBasicMaterial({ color: 0xfff1c8 }) : new THREE.MeshStandardMaterial({ color: k === 'rail' ? 0xb9bcbf : k === 'dark' ? 0x5b5e62 : 0x9d9a92, roughness: 0.9, side: k === 'dark' ? THREE.DoubleSide : THREE.FrontSide });
  for (const [k, Bf] of [['road', road], ['conc', conc], ['rail', rail], ['dark', dark], ['lamp', lamp], ...Object.entries(roads).map(([k, b]) => ['road:' + k, b])]) {
    if (!Bf.p.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Bf.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Bf.u, 2)); g.computeVertexNormals(); g.computeBoundingSphere();
    g.attributes.position.terrDone = true;
    const m = new THREE.Mesh(g, mat(k)); m.receiveShadow = true; m.castShadow = k === 'conc'; m.matrixAutoUpdate = false; W.group.add(m); V2.meshes.push(m);
  }
}

// ---------- everything else the game built for flat ground: lift it onto the terrain ----------
// Static meshes made before this (the game's own places, signs, the airport...) get each vertex raised by the ground
// under it (walls stay upright: top and bottom share x/z). Instanced things already asked heightAt. Colliders likewise.
function v2DrapeWorld(W) {
  if (!TERR.on) return;
  const t0 = performance.now(), seen = new Set(), v = new THREE.Vector3(), inv = new THREE.Matrix4(); let nv = 0;
  W.group.updateMatrixWorld(true);
  W.group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.noDrape) return;
    const p = o.geometry && o.geometry.attributes.position; if (!p || p.terrDone || seen.has(p)) return;
    const mat = o.material; if (mat && (mat.alphaMap || mat === WMAT.water)) return;   // the water stays at sea level
    if (W.osmMats && Object.values(W.osmMats).includes(mat)) return;   // the roads and ground pieces, draped as they were built
    seen.add(p); inv.copy(o.matrixWorld).invert(); const sy = o.matrixWorld.elements[5] || 1;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const t = terrainAt(v.x, v.z); if (t) { p.setY(i, p.getY(i) + t / sy); nv++; } }
    p.needsUpdate = true; o.geometry.computeBoundingSphere(); p.terrDone = true;
  });
  for (const b of W.boxes) {
    if (b.kind === 'tree' || b.osm || b.terr) continue;
    const t = terrainAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); if (!t) continue;
    b.y0 = (b.y0 || 0) + Math.min(terrainAt(b.x0, b.z0), terrainAt(b.x1, b.z1), terrainAt(b.x0, b.z1), terrainAt(b.x1, b.z0)); b.h += t; b.terr = 1;
  }
  TERR.stats.drapeMs = Math.round(performance.now() - t0); TERR.stats.drapeVerts = nv;
}
function v2Init() {
  if (!W || !W.osm) { TERR.on = false; return; }
  if (!W.v2done) { v2LayerMeshes(W); v2DrapeWorld(W); W.v2done = true; }
  terrStream(camera.position.x, camera.position.z, 99);
}

// ---------- house types on the 1:1 buildings ----------
function v2Base(D, id) { if (id >= 0) return D.bb ? [D.bb[id], D.bs[id]] : [0, 0]; const F = D.F, f = -1 - id, g = terrainAt(F.x[f], F.z[f]); return [g, 0.4]; }
function v2HouseShape(D, id, S) {
  if (id < 0 || !D.ht0) return;
  const b0 = D.ht0[id], b1 = D.ht1[id], ty = b0 & 15; S.ht = ty; S.roof = (b0 >> 4) & 3; S.ver = !!(b0 & 64); S.gar = !!(b0 & 128); S.garR = !!(b1 & 4); S.sdir = ((b1 >> 3) & 7) * Math.PI / 4;
  const st = (b1 & 3) + 1;
  if (ty <= 4 || ty === 11) {   // the houses: storeys, roof and materials by type
    if (ty !== 11) S.wallH = st * 2.9 + 0.2;
    const pick = (a) => osmbPick(id, 9, a);
    if (ty === 0) { S.wall = 'brick'; S.col = pick(OSMB_COL.hBrick); S.roofCol = pick(['#9c4a32', '#b5603f', '#8a3f2c', '#a8553a', '#7e3a2a']); }
    if (ty === 1) { S.wall = osmbRand(id, 10) < 0.6 ? 'brick' : 'lime'; S.col = S.wall === 'brick' ? pick(['#c97b58', '#b9664c', '#d08a64']) : pick(OSMB_COL.lime); S.roofCol = pick(['#8d9293', '#9c4a32', '#7d8286', '#b5603f']); }
    if (ty === 2) { S.wall = 'render'; S.col = pick(OSMB_COL.render); S.roofCol = pick(['#3f4448', '#545a5e', '#2f4f5f', '#5e6366']); }
    if (ty === 3) { S.wall = 'brick'; S.col = pick(OSMB_COL.hBrick); S.roofCol = pick(OSMB_COL.roofTile); S.wallH = Math.min(S.wallH, 3.1); }
    if (ty === 4) { S.wall = 'render'; S.col = pick(OSMB_COL.render); S.roofCol = pick(['#3f4448', '#545a5e', '#5e6366']); }
    if (ty === 11) { S.wall = 'roof'; S.col = pick(OSMB_COL.ind); S.wallH = Math.min(S.wallH, 2.7); }
    const small = Math.min(S.obb.L, S.obb.W);   // a roof over the footprint's box only fits a footprint that nearly fills it
    if (S.roof === 2 || small > 14 || small < 1.6 || S.obb.fit < 0.82) { S.hip = false; S.gable = false; S.rise = 0; S.par = S.roof === 2 && ty !== 11 ? 0.5 : 0; }
    else { S.hip = true; S.gable = ty === 4 || (S.roof === 1 && osmbRand(id, 5) < 0.5); S.rise = Math.min(S.roof === 3 ? 1.4 : ty === 1 ? 3.0 : 2.6, (small + 0.4) * (S.roof === 3 ? 0.25 : ty === 1 ? 0.52 : 0.47)); }
    if (!S.par) S.par = 0;
  } else if (ty === 5) { S.wall = osmbRand(id, 10) < 0.6 ? 'brick' : 'render'; S.col = osmbPick(id, 9, OSMB_COL[OSMB_WALLCOL[S.wall]]); S.wallH = Math.max(S.wallH, st * 3); }
  else if (ty === 10 && S.area < 900 && S.obb.fit > 0.82 && Math.min(S.obb.L, S.obb.W) < 16) { S.hip = true; S.gable = true; S.rise = Math.min(6, Math.min(S.obb.L, S.obb.W) * 0.6); S.par = 0; S.wall = 'brick'; S.col = osmbPick(id, 9, OSMB_COL.civic); S.roofCol = osmbPick(id, 11, ['#8d9293', '#9c4a32', '#5e6366']); }
  S.top = S.wallH + S.rise + (S.par || 0);
}
// a verandah along the street side, and a garage or carport at one end of it
function v2HouseExtras(bufs, n, id, S) {
  if (!(S.ver || S.gar) || S.ht > 4) return;
  const sx = Math.cos(S.sdir), sz = Math.sin(S.sdir);
  let bi = -1, bd = -2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = _ox[j] - _ox[i], dz = _oz[j] - _oz[i], L = Math.hypot(dx, dz); if (L < 3) continue; const d = (dz / L) * sx + (-dx / L) * sz; if (d > bd) { bd = d; bi = i; } }
  if (bi < 0 || bd < 0.5) return;
  const j = (bi + 1) % n, x0 = _ox[bi], z0 = _oz[bi], x1 = _ox[j], z1 = _oz[j], L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ox = uz, oz = -ux;
  const white = _rcol.setRGB(0.92, 0.92, 0.9).clone(), roofC = osmbLin(S.roofCol).clone().multiplyScalar(0.9), b = bufs.roof;
  if (S.ver && L > 5) {   // a skillion verandah, 2.4 m deep, on posts
    const d = 2.4, a0 = 0.6, a1 = L - 0.6, y0 = 2.75, y1 = 2.35;
    const p = (t, o, y) => [x0 + ux * t + ox * o, y, z0 + uz * t + oz * o];
    const A = p(a0, 0, y0), B = p(a1, 0, y0), C = p(a1, d, y1), Dd = p(a0, d, y1);
    osmbTri(b, ...A, ...B, ...C, roofC); osmbTri(b, ...A, ...C, ...Dd, roofC); osmbTri(b, ...A, ...C, ...B, roofC); osmbTri(b, ...A, ...Dd, ...C, roofC);
    const np = Math.max(2, Math.round((a1 - a0) / 2.6) + 1);
    for (let k = 0; k < np; k++) { const t = a0 + 0.1 + (a1 - a0 - 0.2) * k / (np - 1), [px, , pz] = p(t, d - 0.12, 0); osmbCube(b, px, pz, ux, uz, 0.07, 0.07, 0, y1, white); }
  }
  if (S.gar && L > 6) {   // a garage beside the house, its door to the street
    const w = 3.4, dep = 6, t0 = S.garR ? L + 0.1 : -w - 0.1, cx = x0 + ux * (t0 + w / 2) - ox * (dep / 2 - 0.5), cz = z0 + uz * (t0 + w / 2) - oz * (dep / 2 - 0.5);
    osmbCube(b, cx, cz, ux, uz, w / 2, dep / 2, 0, 2.6, osmbLin(S.col).clone().multiplyScalar(0.95));
    osmbCube(b, cx + ox * (dep / 2 + 0.01), cz + oz * (dep / 2 + 0.01), ux, uz, w / 2 - 0.3, 0.02, 0, 2.2, white);
  }
}
// lift a building's new vertices onto its base (walls already reach down past it by its skirt)
function v2Lift(bufs, st, base) { if (!base) return; for (const m in st) { const b = bufs[m]; for (let i = st[m]; i < b.v; i++) b.p[i * 3 + 1] += base; } }

// ---------- what's this building? (I) ----------
function v2BuildingAhead() {
  if (!W || !W.osm) return null;
  const D = W.osm, d = new THREE.Vector3(); camera.getWorldDirection(d); const p = camera.position;
  for (let s = 2; s < 400; s += 1.5) {
    const x = p.x + d.x * s, y = p.y + d.y * s, z = p.z + d.z * s, t = D.bt, i = Math.floor((x - t.X0) / t.T), j = Math.floor((z - t.Z0) / t.T);
    if (y < terrainAt(x, z) - 1) return null;
    if (i < 0 || j < 0 || i >= t.NX || j >= t.NZ) continue;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      if (a < 0 || b < 0 || a >= t.NX || b >= t.NZ) continue; const k = b * t.NX + a;
      for (let q = t.start[k]; q < t.start[k + 1]; q++) {
        const id = t.list[q], o = id * 4, B = D.B; if (x < B.bx[o] || x > B.bx[o + 2] || z < B.bx[o + 1] || z > B.bx[o + 3]) continue;
        if (!pointInPoly(B.v.subarray(B.off[id] * 2, (B.off[id] + B.cnt[id]) * 2), x, z)) continue;
        const base = D.bb ? D.bb[id] : 0; if (y > base + D.B.h[id] + 8) continue;
        return id;
      }
    }
  }
  return null;
}
function v2InfoKey() {
  const id = v2BuildingAhead(), D = W && W.osm;
  if (id == null) { feed('No mapped building ahead', 'blue'); return; }
  const ty = D.ht0 ? HOUSE_TYPES[D.ht0[id] & 15] : '?', src = D.bsrc && D.bsrc[id] ? 'Microsoft footprint' : 'OSM';
  feed('Building ' + id + ': ' + ty + ' (' + src + ')' + (D.bb ? ', base ' + D.bb[id].toFixed(1) + ' m' : ''), 'blue');
  console.log('[map] building', id, ty, src);
  try { navigator.clipboard && navigator.clipboard.writeText(String(id)); } catch (e) { }
}
window.addEventListener('keydown', e => { if (e.code === 'KeyI' && !e.repeat && APP.mode === 'game' && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) v2InfoKey(); });

// ---------- credits (Settings) ----------
function mapCredits() {
  const d = document.createElement('details'); d.className = 'credits';
  const sm = document.createElement('summary'); sm.textContent = 'Map credits'; d.append(sm);
  const ul = document.createElement('ul');
  for (const s of (PERTH_OSM.credits || ['Map data © OpenStreetMap contributors, ODbL'])) { const li = document.createElement('li'); li.textContent = s; ul.append(li); }
  d.append(ul); return d;
}
