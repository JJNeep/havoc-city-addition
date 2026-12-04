// =====================================================================
//  MAP KIT: what a big, real-shaped map needs on top of the grid maps.
//  Roads at any angle, water drawn from a mask (coastlines, rivers, lakes), bridge decks over it,
//  routes worked out on demand, and the merged city meshes cut into tiles so far-off parts aren't drawn.
// =====================================================================

// ---------- routes: shortest way to a node, worked out when first asked for ----------
function routeTo(Wd, t) {
  let r = Wd.routes.get(t); if (r) return r;
  const n = Wd.nodes.length, dist = new Float64Array(n).fill(1e9), next = new Int32Array(n).fill(-1);
  dist[t] = 0; next[t] = t;
  const hk = [0], hv = [t];   // binary heap of (distance, node)
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= hk[i]) break; [hk[p], hk[i]] = [hk[i], hk[p]]; [hv[p], hv[i]] = [hv[i], hv[p]]; i = p; } };
  const pop = () => { const v = hv[0], k = hk[0], lk = hk.pop(), lv = hv.pop(); if (hk.length) { hk[0] = lk; hv[0] = lv; let i = 0; for (;;) { const l = 2 * i + 1, r2 = l + 1; let m = i; if (l < hk.length && hk[l] < hk[m]) m = l; if (r2 < hk.length && hk[r2] < hk[m]) m = r2; if (m === i) break; [hk[m], hk[i]] = [hk[i], hk[m]]; [hv[m], hv[i]] = [hv[i], hv[m]]; i = m; } } return [k, v]; };
  while (hk.length) {
    const [d, u] = pop(); if (d > dist[u]) continue;
    for (const eid of Wd.nodes[u].edges) { const e = Wd.edges[eid], v = e.a === u ? e.b : e.a, nd = d + e.len; if (nd < dist[v]) { dist[v] = nd; next[v] = u; push(nd, v); } }
  }
  r = { dist, next };
  if (Wd.routes.size > 48) Wd.routes.delete(Wd.routes.keys().next().value);
  Wd.routes.set(t, r); return r;
}
// ---------- traffic light phases ----------
// On a grid the north-south roads share a green and the east-west ones share the other. Where roads meet at an angle,
// the ones that line up with the busiest road get the first green and the rest the second.
function roadPhases(Wd) {
  const hw = Wd.hw;
  for (const nd of Wd.nodes) {
    nd.ph = {}; nd.cap = hw;
    const es = nd.edges.map(eid => { const e = Wd.edges[eid], O = Wd.nodes[e.a === nd.id ? e.b : e.a]; return [eid, Math.atan2(O.z - nd.z, O.x - nd.x), e]; });
    if (!es.some(q => q[2].ang)) { for (const [eid, , e] of es) nd.ph[eid] = e.axis; continue; }
    nd.round = true; nd.cap = hw * 1.42;
    let a0 = es[0][1], best = -1; for (const [, a, e] of es) { const w = (e.tr || 0) * 100 + e.len; if (w > best) { best = w; a0 = a; } }
    for (const [eid, a] of es) { let d = Math.abs(((a - a0) % Math.PI + Math.PI) % Math.PI); d = Math.min(d, Math.PI - d); nd.ph[eid] = d < Math.PI / 4 ? 'z' : 'x'; }
  }
}
function phaseAt(nd, eid, e) { return (nd.ph && nd.ph[eid]) || e.axis; }
// ---------- geometry ----------
// a flat strip from a to b, hw either side, v running along it every 8 m (the road texture's lane marks)
function quadO(ax, az, bx, bz, hw, y, uvConst) {
  const l = Math.hypot(bx - ax, bz - az) || 1e-6, rx = -(bz - az) / l * hw, rz = (bx - ax) / l * hw;
  const P = [[ax - rx, az - rz], [ax + rx, az + rz], [bx + rx, bz + rz], [bx - rx, bz - rz]], V = [0, 0, l / 8, l / 8], U = [0, 1, 1, 0];
  const pos = [], uv = [], nor = [];
  // two triangles wound to face up
  for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i][0], y, P[i][1]); nor.push(0, 1, 0); if (uvConst) uv.push(uvConst[0], uvConst[1]); else uv.push(U[i], V[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function discG(x, z, r, y, uvConst) {
  const g = new THREE.CircleGeometry(r, 18); g.rotateX(-Math.PI / 2); g.translate(x, y, z);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uvConst[0], uvConst[1]);
  return g;
}
// ---------- water from a mask ----------
// m: { f: Uint8Array w*h (0 land .. 255 water, softened), w, h, x0, z0, s (metres per texel) }
function maskWater(m, x, z) {
  let u = (x - m.x0) / m.s - 0.5, v = (z - m.z0) / m.s - 0.5;
  u = u < 0 ? 0 : u > m.w - 1.001 ? m.w - 1.001 : u; v = v < 0 ? 0 : v > m.h - 1.001 ? m.h - 1.001 : v;
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, f = m.f, k = j * m.w + i;
  const a = f[k] + (f[k + 1] - f[k]) * fu, b = f[k + m.w] + (f[k + m.w + 1] - f[k + m.w]) * fu;
  return a + (b - a) * fv > 127.5;
}
function onDeck(Wd, x, z) {
  const g = Wd.deckGrid; if (!g) return false;
  const a = g.m.get(g.k(Math.floor(x / g.c), Math.floor(z / g.c))); if (!a) return false;
  for (const d of a) { const t = clamp(((x - d.ax) * d.dx + (z - d.az) * d.dz), 0, d.len), px = d.ax + d.dx * t - x, pz = d.az + d.dz * t - z; if (px * px + pz * pz <= d.hw * d.hw) return true; }
  return false;
}
function waterAtW(Wd, x, z) {
  if (!Wd || !Wd.waters) return false;
  if (Wd.wmask) return maskWater(Wd.wmask, x, z) && !onDeck(Wd, x, z);
  return waterAtRects(Wd, x, z);
}
// rle: one row per source line, 'start,length,...' in hex, rows split by ';'
function buildWaterMask(Wd, rle, w, h, x0, z0, s, edits) {
  const raw = new Uint8Array(w * h), rows = rle.split(';');
  for (let y = 0; y < h && y < rows.length; y++) { if (!rows[y]) continue; const r = rows[y].split(','); for (let k = 0; k + 1 < r.length; k += 2) { const a = parseInt(r[k], 16), n = parseInt(r[k + 1], 16); raw.fill(1, y * w + a, y * w + a + n); } }
  if (edits) edits(raw, w, h);
  // soften the edges a little (3x3), so the shoreline the bilinear lookup traces is smooth
  const f = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s9 = 0; for (let dy = -1; dy <= 1; dy++) { const yy = y + dy < 0 ? 0 : y + dy >= h ? h - 1 : y + dy; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx; s9 += raw[yy * w + xx]; } }
    f[y * w + x] = Math.round(s9 * 255 / 9);
  }
  Wd.wmask = { f, w, h, x0, z0, s };
}
function waterMaskMesh(Wd) {
  const m = Wd.wmask, data = new Uint8Array(m.w * m.h * 4);
  for (let i = 0; i < m.w * m.h; i++) { const v = m.f[i]; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = data[i * 4 + 3] = v; }
  const tex = new THREE.DataTexture(data, m.w, m.h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
  const B = Wd.bounds, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, size = Math.max(B.x1 - B.x0, B.z1 - B.z0) + 7000;
  const g = new THREE.PlaneGeometry(size, size, 1, 1); g.rotateX(-Math.PI / 2); g.translate(cx, -0.015, cz);
  const p = g.attributes.position, uv = g.attributes.uv, W2 = m.w * m.s, H2 = m.h * m.s;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - m.x0) / W2, (p.getZ(i) - m.z0) / H2);
  const mat = WMAT.water.clone(); mat.alphaMap = tex; mat.alphaTest = 0.5;
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}
// a small picture of the water for the minimap and the big map
function waterCanvas(Wd) {
  const m = Wd.wmask, cv = document.createElement('canvas'); cv.width = m.w; cv.height = m.h;
  const g = cv.getContext('2d'), im = g.createImageData(m.w, m.h);
  for (let i = 0; i < m.w * m.h; i++) { const a = m.f[i] > 127 ? 255 : 0; im.data[i * 4] = 27; im.data[i * 4 + 1] = 74; im.data[i * 4 + 2] = 99; im.data[i * 4 + 3] = a; }
  g.putImageData(im, 0, 0);
  return { cv, x0: m.x0, z0: m.z0, w: m.w * m.s, h: m.h * m.s };
}
function addDeck(Wd, ax, az, bx, bz, hw) {
  const len = Math.hypot(bx - ax, bz - az); if (len < 0.5) return;
  const d = { ax, az, bx, bz, len, dx: (bx - ax) / len, dz: (bz - az) / len, hw };
  (Wd.decks = Wd.decks || []).push(d);
  if (!Wd.deckGrid) Wd.deckGrid = new Grid(24, 'd');
  Wd.deckGrid.insert(d, Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw);
}
// ---------- tiles ----------
// The merged mesh keeps every piece (so breaking a building still finds its vertices), but it isn't drawn itself:
// each map tile gets its own view of the same vertex buffers, with its own bounds, so three.js can skip tiles off screen
// and we can hide the ones lost in the fog.
function tileOrder(list, T) {
  const keys = list.map(g => { if (!g) return 0; const p = g.attributes.position; let x = 0, z = 0; const n = Math.min(p.count, 8); for (let i = 0; i < n; i++) { x += p.getX(i); z += p.getZ(i); } return (Math.floor(x / n / T) + 512) * 1024 + Math.floor(z / n / T) + 512; });
  return { keys, order: list.map((_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b) };
}
function tileViews(geo, keys, order, mat, cast, root, out) {
  const R = geo.userData.ranges, pos = geo.attributes.position;
  let i = 0;
  while (i < order.length) {
    const k = keys[order[i]]; let start = -1, end = -1;
    while (i < order.length && keys[order[i]] === k) { const r = R[order[i]]; if (r) { if (start < 0) start = r[0]; end = r[0] + r[1]; } i++; }
    if (start < 0) continue;
    const g = new THREE.BufferGeometry();
    for (const nm in geo.attributes) g.setAttribute(nm, geo.attributes[nm]);
    g.setDrawRange(start, end - start);
    const bb = new THREE.Box3(); for (let v = start; v < end; v++) { const y = pos.getY(v); if (y < -100) continue; _v1.set(pos.getX(v), y, pos.getZ(v)); bb.expandByPoint(_v1); }
    if (bb.isEmpty()) continue;
    g.boundingBox = bb; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 2;
    const m = new THREE.Mesh(g, mat); m.castShadow = !!cast; m.receiveShadow = true; root.add(m);
    out.push(m);
  }
}
// hide tiles that are wholly inside the fog
function updateTiles() {
  if (!W || !W.tiles || !W.tiles.length) return;
  const c = camera.position, far = (scene.fog ? scene.fog.far : 900) + 30;
  for (const m of W.tiles) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - c.x, s.center.z - c.z) - s.radius < far; }
}
// ---------- traffic from the live map's colours ----------
// e.tr: -1/undefined a side street (not on the live map), 0 green, 1 orange, 2 red, 3 dark red
const TR_W = [0.35, 1, 2.6, 4.6, 6.4], TR_SPD = [0.85, 1.3, 1.0, 0.72, 0.52];
const trIdx = e => (e.tr == null || e.tr < 0 ? -1 : e.tr) + 1;
function roadSpeed(e) { return TR_SPD[trIdx(e)]; }
function turnWeight(e) { return trIdx(e) ? 2.5 : 1; }
const _lpq = [];
// roads within R, each weighted by how busy it is and how long, for picking where a car appears
function lanePool(cx, cz, R) {
  W.edgeGrid.query(cx - R, cz - R, cx + R, cz + R, _lpq);
  const es = [], cum = []; let t = 0;
  for (const e of _lpq) { if (e.len < W.hw * 2 + 20 || e.noSpawn) continue; t += TR_W[trIdx(e)] * e.len; es.push(e); cum.push(t); }
  return { es, cum, n: es.length, t };
}
function poolPick(p) { const r = Math.random() * p.t; let lo = 0, hi = p.n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (p.cum[m] < r) lo = m + 1; else hi = m; } return p.es[lo]; }
// how many cars an area gets next to the usual number: more where the roads around you were red, fewer out in
// quiet back streets (measured against the whole map, so the map as a whole keeps the traffic setting)
function trafficMul(x, z) {
  if (W._trAvg == null) { let t = 0, L = 0; for (const e of W.edges) { if (e.len < W.hw * 2 + 20 || e.noSpawn) continue; t += TR_W[trIdx(e)] * e.len; L += e.len; } W._trAvg = L ? t / L : 1; }
  const c = W._tm || (W._tm = { x: 1e9, z: 0, v: 1 });
  if (Math.hypot(x - c.x, z - c.z) > 30) { const p = lanePool(x, z, 200); let L = 0; for (const e of p.es) L += e.len; c.v = clamp(L ? p.t / L / W._trAvg : 1, 0.5, 1.8); c.x = x; c.z = z; }
  return c.v;
}
function drawMiniWater(g, M) {
  const w = M.waterImg; if (!w) return;
  g.imageSmoothingEnabled = true; g.drawImage(w.cv, w.x0, w.z0, w.w, w.h);
}
