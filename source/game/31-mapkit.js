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
  while (hk.length) {   // (a one-way street only leads here from its start)
    const [d, u] = pop(); if (d > dist[u]) continue;
    for (const eid of Wd.nodes[u].edges) { const e = Wd.edges[eid], v = e.a === u ? e.b : e.a, nd = d + e.len; if (e.one && e.a !== v) continue; if (nd < dist[v]) { dist[v] = nd; next[v] = u; push(nd, v); } }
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
// ---------- junctions made of several nodes ----------
// Real map data draws a big crossing (divided roads, turning lanes) as a few lit nodes a short way apart. They're
// one junction: one set of lights on its kerbs, one shared cycle, and no stopping on the short links inside it.
function litClusters(Wd) {
  const N = Wd.nodes, par = new Int32Array(N.length);
  for (let i = 0; i < N.length; i++) par[i] = i;
  const box = new Map(), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const bx = i => box.get(i) || [N[i].x, N[i].z, N[i].x, N[i].z];
  const join = (a, b) => {
    a = find(a); b = find(b); if (a === b) return;
    const p = bx(a), q = bx(b), u = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])];
    if (u[2] - u[0] > 64 || u[3] - u[1] > 64) return;   // that would swallow the next junction along
    par[b] = a; box.set(a, u); box.delete(b);
  };
  for (const e of Wd.edges) if (e.len < 42 && N[e.a].lit && N[e.b].lit) join(e.a, e.b);
  const C = 24, cells = new Map();
  for (const nd of N) { if (!nd.lit) continue; const k = Math.floor(nd.x / C) + ',' + Math.floor(nd.z / C); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(nd.id); }
  for (const nd of N) {
    if (!nd.lit) continue; const cx = Math.floor(nd.x / C), cz = Math.floor(nd.z / C);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const o of cells.get(i + ',' + j) || []) if (o > nd.id && Math.hypot(N[o].x - nd.x, N[o].z - nd.z) < 26) join(nd.id, o);
  }
  // unlit points inside a junction (where a kerb line bends) belong to it: the lights go on the roads beyond them
  for (let pass = 0; pass < 2; pass++) for (const e of Wd.edges) {
    if (e.len > 30) continue;
    for (const [a, o] of [[e.a, e.b], [e.b, e.a]]) {
      const A = N[a], O = N[o]; if (!A.lit || O.lit || O.hill) continue;
      const r = find(a), q = box.get(r); if (!q || O.x < q[0] - 2 || O.x > q[2] + 2 || O.z < q[1] - 2 || O.z > q[3] + 2) continue;
      O.lit = true; O.lightOff = A.lightOff; par[o] = r;
    }
  }
  const groups = new Map();
  for (const nd of N) { if (!nd.lit) continue; const r = find(nd.id); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(nd); }
  let nc = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const cl = { id: nc++, n: g }, off = g[0].lightOff;
    // the heaviest road in gets the first green, and every node in the junction agrees on it
    let a0 = 0, best = -1;
    for (const nd of g) for (const eid of nd.edges) {
      const e = Wd.edges[eid], O = N[e.a === nd.id ? e.b : e.a];
      if (O.cl === cl || g.includes(O)) { if (e.len < 64) e.inner = true; continue; }
      const w = (e.tr || 0) * 100 + (e.cls || 0) * 40 + Math.min(e.len, 200); if (w > best) { best = w; a0 = Math.atan2(O.z - nd.z, O.x - nd.x); }
    }
    for (const nd of g) {
      nd.cl = cl; nd.lightOff = off; nd.ph = nd.ph || {};
      for (const eid of nd.edges) { const e = Wd.edges[eid], O = N[e.a === nd.id ? e.b : e.a]; let d = Math.abs(((Math.atan2(O.z - nd.z, O.x - nd.x) - a0) % Math.PI + Math.PI) % Math.PI); d = Math.min(d, Math.PI - d); nd.ph[eid] = d < Math.PI / 4 ? 'z' : 'x'; }
    }
  }
  Wd.litClusterN = nc;
}
// where a traffic light goes on a real-shaped map: on the kerb to the right of each road in, just before the
// crossing, and only where it isn't standing in another road. Into a junction of several nodes only from outside it.
function osmSignalHeads(Wd, heads) {
  const hw = Wd.hw, N = Wd.nodes, q = [], side = hw + 1.15, taken = new Map();
  const clear = (x, z) => {
    Wd._eg.query(x - hw - 2, z - hw - 2, x + hw + 2, z + hw + 2, q);
    for (const e of q) { const A = N[e.a], B = N[e.b], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, t = clamp(((x - A.x) * dx + (z - A.z) * dz) / L2, 0, 1); if (Math.hypot(x - A.x - dx * t, z - A.z - dz * t) < hw + 0.55) return false; }
    const cx = Math.floor(x / 4), cz = Math.floor(z / 4);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const h of taken.get(i * 100003 + j) || []) if (Math.abs(h.x - x) < 3.2 && Math.abs(h.z - z) < 3.2) return false;
    return true;
  };
  const keep = h => { const k = Math.floor(h.x / 4) * 100003 + Math.floor(h.z / 4); let a = taken.get(k); if (!a) taken.set(k, a = []); a.push(h); heads.push(h); };
  for (const nd of N) {
    if (!nd.lit) continue;
    for (const eid of nd.edges) {
      const e = Wd.edges[eid]; if (e.inner) continue;
      if (e.one && e.b !== nd.id) continue;   // a one-way road leading out: nobody comes in this way
      // back out along the road (round its bends) to just before the crossing, then onto the kerb: the right one, or
      // on a divided road (Perth keeps left) the outside one
      const pts = [nd]; let cur = nd, ed = e, len = 0;
      for (let k = 0; k < 6; k++) { const O = N[ed.a === cur.id ? ed.b : ed.a]; pts.push(O); len += ed.len; if (len > 40 || O.edges.length !== 2 || O.lit) break; const nx = O.edges[0] === ed.id ? O.edges[1] : O.edges[0]; cur = O; ed = Wd.edges[nx]; }
      const c = nd.cap || hw;
      let done = false;
      for (let t = c + 2.2; !done && t < Math.min(len - 1, c + 26); t += 2.5) {
        let s = t, i = 0; while (i < pts.length - 2 && s > Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z)) { s -= Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z); i++; }
        const P = pts[i], Q = pts[i + 1], l = Math.hypot(Q.x - P.x, Q.z - P.z) || 1, dx = (P.x - Q.x) / l, dz = (P.z - Q.z) / l, bx = P.x - dx * s, bz = P.z - dz * s;
        for (const sd of [1, -1]) {
          const x = bx - dz * side * sd, z = bz + dx * side * sd;
          if (clear(x, z)) { keep({ node: nd, axis: phaseAt(nd, eid, e), x, z, ry: Math.atan2(dx, dz) }); done = true; break; }
        }
      }
    }
  }
}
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
// triangles lying flat at height y: tris = [[x, z, u, v] x 3, ...], each turned to face up
function flatTris(tris, y) {
  const pos = [], uv = [], nor = [];
  for (let [p0, p1, p2] of tris) {
    if ((p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]) < 0) [p1, p2] = [p2, p1];
    for (const p of [p0, p1, p2]) { pos.push(p[0], y, p[1]); nor.push(0, 1, 0); uv.push(p[2], p[3]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// how a road's strip is laid out: where its texture starts (a), which way it runs (dir), which way is across (uax),
// how far short of each end node it stops (s), and its height. UVs anywhere along it: v = (P-a)·dir / 8, u = 0.5 + (P-a)·uax / 2hw
function stripParam(Wd, e) {
  const A = Wd.nodes[e.a], B = Wd.nodes[e.b], hw = Wd.hw;
  if (e.ang) { const ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len, s = Math.min(hw, e.len / 2 - 0.1); return { ax: A.x + ux * s, az: A.z + uz * s, dx: ux, dz: uz, ux: -uz, uz: ux, s, y: 0.01 + (e.id % 3) * 0.002 }; }
  if (e.axis === 'z') return { ax: A.x, az: Math.min(A.z, B.z) + hw, dx: 0, dz: 1, ux: 1, uz: 0, s: hw, y: 0.01 };
  return { ax: Math.min(A.x, B.x) + hw, az: A.z, dx: 1, dz: 0, ux: 0, uz: 1, s: hw, y: 0.01 };
}
// Where angled roads meet. A plain bend joins its two roads with a mitred corner that carries on their lane paint;
// a junction (or a hairpin, or a dead end) gets a patch of plain asphalt the shape of the roads' ends.
function junctionG(Wd, nd, L) {
  const hw = Wd.hw, E = nd.edges.map(eid => { const e = Wd.edges[eid], O = Wd.nodes[e.a === nd.id ? e.b : e.a], l = Math.hypot(O.x - nd.x, O.z - nd.z) || 1; return { e, p: stripParam(Wd, e), ux: (O.x - nd.x) / l, uz: (O.z - nd.z) / l }; });
  if (E.length === 2) {
    const [a, b] = E, cosPhi = -(a.ux * b.ux + a.uz * b.uz);   // 1 when the road runs straight through
    if (cosPhi > 0.26) {   // turns by less than about 75 degrees
      let mx = a.uz - b.uz, mz = -a.ux + b.ux; const ml = Math.hypot(mx, mz); mx /= ml; mz /= ml;   // across the road at the corner
      const k = hw / Math.sqrt((1 + cosPhi) / 2);
      for (const q of E) {
        const P = q.p, s = P.s, cx = nd.x + q.ux * s, cz = nd.z + q.uz * s, sg = Math.sign(mx * P.ux + mz * P.uz) || 1;
        const uv = (x, z) => [x, z, 0.5 + ((x - P.ax) * P.ux + (z - P.az) * P.uz) / (2 * hw), ((x - P.ax) * P.dx + (z - P.az) * P.dz) / 8];
        const c0 = uv(cx - P.ux * hw, cz - P.uz * hw), c1 = uv(cx + P.ux * hw, cz + P.uz * hw), m1 = uv(nd.x + sg * mx * k, nd.z + sg * mz * k), m0 = uv(nd.x - sg * mx * k, nd.z - sg * mz * k);
        L.road.push(flatTris([[c0, c1, m1], [c0, m1, m0]], P.y));
      }
      return;
    }
  }
  const pts = [];
  for (const q of E) { const s = q.p.s, px = -q.uz * hw, pz = q.ux * hw; for (const t of [0, s]) { const cx = nd.x + q.ux * t, cz = nd.z + q.uz * t; pts.push([cx + px, cz + pz], [cx - px, cz - pz]); } }
  const H = hull2(pts); if (H.length < 3) return;
  const tris = []; for (let i = 1; i + 1 < H.length; i++) tris.push([H[0], H[i], H[i + 1]].map(p => [p[0], p[1], p[0] / 16, p[1] / 16]));
  L.asph.push(flatTris(tris, 0.015));
}
function hull2(P) {   // convex hull, monotone chain
  const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
function discG(x, z, r, y, uvConst) {
  const g = new THREE.CircleGeometry(r, 18); g.rotateX(-Math.PI / 2); g.translate(x, y, z);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uvConst[0], uvConst[1]);
  return g;
}
// ---------- water from a mask ----------
// m: { f: Uint8Array w*h (0 land .. 255 water, softened), w, h, x0, z0, s (metres per texel) }
function maskWater(m, x, z) {
  if (m.oceanX != null && x >= m.oceanX && (x < m.x0 || z < m.z0 || x > m.x0 + m.w * m.s || z > m.z0 + m.h * m.s)) return false;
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
    const m = new THREE.Mesh(g, mat); m.castShadow = !!cast; m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m);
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
  for (const e of _lpq) { if ((e.len < W.hw * 2 + 20 && !e.hill) || e.noSpawn) continue; t += TR_W[trIdx(e)] * e.len; es.push(e); cum.push(t); }
  return { es, cum, n: es.length, t };
}
function poolPick(p) { const r = Math.random() * p.t; let lo = 0, hi = p.n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (p.cum[m] < r) lo = m + 1; else hi = m; } return p.es[lo]; }
// how many cars an area gets next to the usual number: more where the roads around you were red, fewer out in
// quiet back streets (measured against the whole map, so the map as a whole keeps the traffic setting)
function trafficMul(x, z) {
  if (W._trAvg == null) { let t = 0, L = 0; for (const e of W.edges) { if ((e.len < W.hw * 2 + 20 && !e.hill) || e.noSpawn) continue; t += TR_W[trIdx(e)] * e.len; L += e.len; } W._trAvg = L ? t / L : 1; }
  const c = W._tm || (W._tm = { x: 1e9, z: 0, v: 1 });
  if (Math.hypot(x - c.x, z - c.z) > 30) { const p = lanePool(x, z, 200); let L = 0; for (const e of p.es) L += e.len; c.v = clamp(L ? p.t / L / W._trAvg : 1, 0.5, 1.8); c.x = x; c.z = z; }
  return c.v;
}
function drawMiniWater(g, M) {
  const w = M.waterImg; if (!w) return;
  g.imageSmoothingEnabled = true; g.drawImage(w.cv, w.x0, w.z0, w.w, w.h);
}
