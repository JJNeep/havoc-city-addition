// =====================================================================
//  PERTH, traced from a live-traffic map of the real city: the coast from Scarborough to Swanbourne,
//  the Swan River from Melville Water through the Narrows, round Burswood and Maylands and up to
//  Guildford, Herdsman Lake and Lake Monger, the freeways and main roads (each keeping the traffic
//  colour it had on the map), and the suburbs, parks and airport between them.
//  One pixel of the source picture is 2.86 m, so the city is about a fifth of its real size.
//  x = east, z = south, metres; the CBD is near the origin.
// =====================================================================
const PERTH_S = 2.86, PERTH_O = [740, 590];
const pW = (px, py) => [(px - PERTH_O[0]) * PERTH_S, (py - PERTH_O[1]) * PERTH_S];
const pP = (x, z) => [x / PERTH_S + PERTH_O[0], z / PERTH_S + PERTH_O[1]];
// areas of the picture, in its pixels. First match wins.
//   no streets: bush (Kings Park, Bold Park), wet (Herdsman wetland), golf, race (racecourses), lake, beach, air, stadium
//   what gets built: cbd, city (inner suburbs), indus (industrial), pk (a small park), anything else is houses
const PERTH_ZONES = [
  { k: 'air', n: 'Perth Airport', p: [[1325, 385], [1500, 385], [1500, 672], [1325, 672]] },
  { k: 'beach', n: 'the beach', p: [[0, 0], [94, 0], [94, 825], [0, 825]] },
  { k: 'bush', n: 'Kings Park', p: [[470, 640], [500, 600], [540, 585], [600, 590], [635, 600], [645, 625], [640, 660], [620, 690], [590, 712], [560, 725], [520, 745], [495, 760], [475, 740], [465, 700]] },
  { k: 'bush', n: 'Bold Park', p: [[100, 485], [150, 478], [200, 480], [232, 492], [232, 530], [220, 555], [205, 590], [180, 618], [150, 615], [115, 600], [102, 560]] },
  { k: 'wet', n: 'Herdsman Lake', p: [[300, 245], [445, 245], [445, 415], [300, 415]] },
  { k: 'lake', n: 'Lake Monger', p: [[478, 360], [562, 360], [562, 440], [478, 440]] },
  { k: 'golf', n: 'Wembley Golf Course', p: [[185, 340], [285, 340], [285, 400], [185, 400]] },
  { k: 'golf', n: 'Mount Lawley Golf Club', p: [[800, 260], [860, 260], [860, 330], [800, 330]] },
  { k: 'golf', n: 'Karrakatta', p: [[265, 600], [355, 600], [355, 650], [265, 650]] },
  { k: 'stadium', n: 'Burswood', p: [[868, 468], [962, 468], [962, 642], [868, 642]] },
  { k: 'golf', n: 'Maylands', p: [[950, 490], [1020, 490], [1020, 570], [950, 570]] },
  { k: 'race', n: 'Ascot Racecourse', p: [[1095, 395], [1150, 395], [1150, 445], [1095, 445]] },
  { k: 'pk', n: 'Hyde Park', p: [[700, 460], [762, 460], [762, 490], [700, 490]] },
  { k: 'cbd', n: 'the CBD', p: [[652, 545], [830, 545], [830, 628], [652, 628]] },
  { k: 'city', n: 'the inner city', p: [[560, 455], [872, 455], [872, 650], [650, 650], [600, 600], [560, 560]] },
  { k: 'indus', n: 'Osborne Park', p: [[350, 190], [500, 190], [500, 290], [350, 290]] },
  { k: 'indus', n: 'Belmont and Kewdale', p: [[1150, 650], [1330, 650], [1330, 800], [1150, 800]] }
];
const PERTH_NOST = { bush: 1, wet: 1, golf: 1, race: 1, beach: 1, air: 1, lake: 1, stadium: 1 };
for (const Z of PERTH_ZONES) { Z.bx0 = Math.min(...Z.p.map(q => q[0])); Z.bx1 = Math.max(...Z.p.map(q => q[0])); Z.by0 = Math.min(...Z.p.map(q => q[1])); Z.by1 = Math.max(...Z.p.map(q => q[1])); }
function inPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function perthZone(x, z) { const [px, py] = pP(x, z); for (const Z of PERTH_ZONES) if (px >= Z.bx0 && px <= Z.bx1 && py >= Z.by0 && py <= Z.by1 && inPoly(Z.p, px, py)) return Z; return null; }
const segD = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
function segX(ax, az, bx, bz, cx, cz, dx, dz) {   // [t, u] where two segments properly cross
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t > 0.002 && t < 0.998 && u > 0.002 && u < 0.998 ? [t, u] : null;
}
function dpIdx(pts, eps) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); if (b - a < 2) continue;
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    let m = -1, md = eps;
    for (let i = a + 1; i < b; i++) { const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - az) : Math.abs(dx * (pts[i][1] - az) - dz * (pts[i][0] - ax)) / L; if (d > md) { md = d; m = i; } }
    if (m >= 0) { keep[m] = 1; st.push([a, m], [m, b]); }
  }
  const out = []; keep.forEach((k, i) => { if (k) out.push(i); }); return out;
}
// merge nodes in groups (root of each), drop loops, keep one edge per pair (the busiest level)
function netRemap(nodes, edges, root) {
  const nid = new Map(), acc = [];
  nodes.forEach((n, i) => { const r = root(i); let k = nid.get(r); if (k === undefined) { k = acc.length; nid.set(r, k); acc.push({ x: 0, z: 0, c: 0, g: false }); } const a = acc[k]; a.x += n.x; a.z += n.z; a.c++; a.g = a.g || !!n.g; });
  const out = acc.map(a => ({ x: a.x / a.c, z: a.z / a.c, g: a.g })), seen = new Map(), oe = [];
  for (const e of edges) { const a = nid.get(root(e.a)), b = nid.get(root(e.b)); if (a === b) continue; const k = a < b ? a + ',' + b : b + ',' + a; const o = seen.get(k); if (o) { o.lv = Math.max(o.lv, e.lv); continue; } const ne = { a, b, lv: e.lv }; seen.set(k, ne); oe.push(ne); }
  return { nodes: out, edges: oe };
}
function unionFind(n) { const p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i; const f = i => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; }; return { f, u: (a, b) => { a = f(a); b = f(b); if (a !== b) p[Math.max(a, b)] = Math.min(a, b); } }; }

// ---------- roads: the traced main roads, then a grid of side streets between them ----------
function perthRoads(W) {
  const hw = W.hw, B = W.bounds, wet = (x, z) => maskWater(W.wmask, x, z);
  // 1. the traced roads, in metres, welded where points come within 11 m
  const lines = PERTH_ROADS.map(r => { const p = [], l = []; for (let i = 0; i < r.length; i += 3) { p.push(pW(r[i] / 10, r[i + 1] / 10)); if (i + 2 < r.length) l.push(r[i + 2]); } return { p, l }; });
  const P = []; for (const L of lines) L.id = L.p.map(q => (P.push(q), P.length - 1));
  const U = unionFind(P.length);
  { const H = new Map(), c = 11, key = (i, j) => i * 65536 + j;
    P.forEach(([x, z], k) => { const i = Math.floor(x / c), j = Math.floor(z / c);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = H.get(key(i + di, j + dj)); if (a) for (const o of a) if (Math.hypot(P[o][0] - x, P[o][1] - z) < 11) U.u(k, o); }
      const kk = key(i, j); if (!H.has(kk)) H.set(kk, []); H.get(kk).push(k); }); }
  const cen = new Map(); P.forEach((q, k) => { const r = U.f(k), a = cen.get(r) || [0, 0, 0]; a[0] += q[0]; a[1] += q[1]; a[2]++; cen.set(r, a); });
  const pos = r => { const a = cen.get(r); return [a[0] / a[2], a[1] / a[2]]; };
  const seqs = [];
  for (const L of lines) {
    const ids = [], lv = []; let carry = -1;
    L.id.forEach((k, i) => { const r = U.f(k); if (i > 0) carry = Math.max(carry, L.l[i - 1]); if (!ids.length || ids[ids.length - 1] !== r) { if (ids.length) lv.push(carry); ids.push(r); carry = -1; } });
    if (carry >= 0 && lv.length) lv[lv.length - 1] = Math.max(lv[lv.length - 1], carry);
    if (ids.length >= 2) seqs.push({ ids, lv });
  }
  // 2. keep the junctions and line ends; thin out the points between them (bends stay within 3.5 m, points at least 18 m apart)
  const use = new Map(); for (const s of seqs) s.ids.forEach((r, i) => use.set(r, (use.get(r) || 0) + (i === 0 || i === s.ids.length - 1 ? 2 : 1)));
  const rootIdx = new Map(), nodes0 = [], edges0 = [];
  const nodeOf = r => { let k = rootIdx.get(r); if (k === undefined) { k = nodes0.length; rootIdx.set(r, k); const [x, z] = pos(r); nodes0.push({ x, z }); } return k; };
  for (const s of seqs) {
    let i0 = 0;
    for (let i = 1; i < s.ids.length; i++) {
      if (use.get(s.ids[i]) < 2 && i < s.ids.length - 1) continue;
      const pts = s.ids.slice(i0, i + 1).map(pos), k = dpIdx(pts, 3.5), keep = [k[0]], last = pts[k[k.length - 1]];
      for (let q = 1; q < k.length - 1; q++) { const p = pts[k[q]], pr = pts[keep[keep.length - 1]]; if (Math.hypot(p[0] - pr[0], p[1] - pr[1]) >= 18 && Math.hypot(p[0] - last[0], p[1] - last[1]) >= 18) keep.push(k[q]); }
      keep.push(k[k.length - 1]);
      for (let q = 0; q + 1 < keep.length; q++) { let l = -1; for (let t = keep[q]; t < keep[q + 1]; t++) l = Math.max(l, s.lv[i0 + t]); edges0.push({ a: nodeOf(s.ids[i0 + keep[q]]), b: nodeOf(s.ids[i0 + keep[q + 1]]), lv: Math.max(0, l) }); }
      i0 = i;
    }
  }
  let net = netRemap(nodes0, edges0, i => i);
  const collapse = () => { for (let it = 0; it < 6; it++) { const u = unionFind(net.nodes.length); let any = false; for (const e of net.edges) { const A = net.nodes[e.a], Bn = net.nodes[e.b]; if (Math.hypot(A.x - Bn.x, A.z - Bn.z) < 15) { u.u(e.a, e.b); any = true; } } if (!any) break; net = netRemap(net.nodes, net.edges, u.f); } };
  collapse();
  // 3. where two traced roads cross without meeting, make a junction
  { const g = new Grid(64, 'x'), q = []; net.edges.forEach((e, i) => { e.i = i; const A = net.nodes[e.a], Bn = net.nodes[e.b]; g.insert(e, Math.min(A.x, Bn.x), Math.min(A.z, Bn.z), Math.max(A.x, Bn.x), Math.max(A.z, Bn.z)); });
    const cuts = new Map(), add = (e, t, n) => { if (!cuts.has(e)) cuts.set(e, []); cuts.get(e).push([t, n]); };
    for (const e of net.edges) { const A = net.nodes[e.a], Bn = net.nodes[e.b]; g.query(Math.min(A.x, Bn.x), Math.min(A.z, Bn.z), Math.max(A.x, Bn.x), Math.max(A.z, Bn.z), q);
      for (const f of q) { if (f.i <= e.i || f.a === e.a || f.a === e.b || f.b === e.a || f.b === e.b) continue; const C = net.nodes[f.a], D = net.nodes[f.b], r = segX(A.x, A.z, Bn.x, Bn.z, C.x, C.z, D.x, D.z); if (!r) continue;
        const n = net.nodes.length; net.nodes.push({ x: A.x + (Bn.x - A.x) * r[0], z: A.z + (Bn.z - A.z) * r[0] }); add(e, r[0], n); add(f, r[1], n); } }
    const ne = []; for (const e of net.edges) { const c = cuts.get(e); if (!c) { ne.push(e); continue; } c.sort((p, q2) => p[0] - q2[0]); let pr = e.a; for (const [, n] of c) { ne.push({ a: pr, b: n, lv: e.lv }); pr = n; } ne.push({ a: pr, b: e.b, lv: e.lv }); }
    net.edges = ne; collapse(); }
  const nodes = net.nodes, majors = net.edges;
  const SG = new Grid(64, 'm'), _q = [];
  majors.forEach(e => { const A = nodes[e.a], Bn = nodes[e.b]; SG.insert(e, Math.min(A.x, Bn.x), Math.min(A.z, Bn.z), Math.max(A.x, Bn.x), Math.max(A.z, Bn.z)); });
  const distMajor = (x, z, R) => { SG.query(x - R, z - R, x + R, z + R, _q); let d = R; for (const e of _q) { const A = nodes[e.a], Bn = nodes[e.b]; d = Math.min(d, segD(x, z, A.x, A.z, Bn.x, Bn.z)); } return d; };
  const CS = CONSTRUCT_SITES.perth.b;   // the construction site's plot stays clear of side streets
  const blocked = (x, z) => { if (x < B.x0 + 20 || x > B.x1 - 20 || z < B.z0 + 20 || z > B.z1 - 20) return true; if (x > CS[0] - 3 && x < CS[2] + 3 && z > CS[1] - 3 && z < CS[3] + 3) return true; const Z = perthZone(x, z); return !!(Z && PERTH_NOST[Z.k]); };
  const wetNear = (x, z, r) => wet(x, z) || wet(x + r, z) || wet(x - r, z) || wet(x, z + r) || wet(x, z - r);
  // 4. side streets on a grid, kept off the water, the parks and the main roads
  const GX = PERTH_GRID[0], GZ = PERTH_GRID[1], i0 = Math.ceil((B.x0 + 30) / GX), i1 = Math.floor((B.x1 - 30) / GX), j0 = Math.ceil((B.z0 + 30) / GZ), j1 = Math.floor((B.z1 - 30) / GZ);
  const NI = i1 - i0 + 1, gid = new Int32Array(NI * (j1 - j0 + 1)).fill(-1), Gi = (i, j) => i < i0 || i > i1 || j < j0 || j > j1 ? -1 : gid[(j - j0) * NI + (i - i0)];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * GX, z = j * GZ; if (blocked(x, z) || wetNear(x, z, 12) || distMajor(x, z, 30) < 26) continue; gid[(j - j0) * NI + (i - i0)] = nodes.length; nodes.push({ x, z, g: true }); }
  const clear = (ax, az, ux, uz, len, skipEnd) => {   // a stretch of street: dry, allowed, and no main road running alongside
    const n = Math.ceil(len / 5);
    for (let k = 1; k < n; k++) { const s = k * len / n; const x = ax + ux * s, z = az + uz * s;
      if (wet(x, z) || wet(x - uz * 5, z + ux * 5) || wet(x + uz * 5, z - ux * 5) || blocked(x, z)) return false;
      if (s < len - skipEnd && distMajor(x, z, 16) < 15) return false; }
    return true;
  };
  const local = [], has = new Set();
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = Gi(i, j); if (a < 0) continue;
    for (const [di, dj, s0, s1] of [[1, 0, 'e', 'w'], [0, 1, 's', 'n']]) { const b = Gi(i + di, j + dj); if (b < 0) continue; const A = nodes[a];
      if (clear(A.x, A.z, di, dj, di ? GX : GZ, 0)) { local.push([a, b]); has.add(a + s0); has.add(b + s1); } } }
  // where a grid street stops short of a main road, run it on to meet the road (a new junction on the main road)
  const splits = new Map(), passed = new Set();
  for (const [nm, dx, dz] of [['e', 1, 0], ['w', -1, 0], ['s', 0, 1], ['n', 0, -1]]) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const a = Gi(i, j); if (a < 0 || has.has(a + nm)) continue;
    const A = nodes[a], step = dx ? GX : GZ, Lmax = step * 1.45, bx = A.x + dx * Lmax, bz = A.z + dz * Lmax;
    SG.query(Math.min(A.x, bx) - 1, Math.min(A.z, bz) - 1, Math.max(A.x, bx) + 1, Math.max(A.z, bz) + 1, _q);
    let best = null; for (const e of _q) { const C = nodes[e.a], D = nodes[e.b], r = segX(A.x, A.z, bx, bz, C.x, C.z, D.x, D.z); if (r && (!best || r[0] < best.t)) best = { t: r[0], u: r[1], e }; }
    if (!best) continue;
    const t = best.t * Lmax, e = best.e, C = nodes[e.a], D = nodes[e.b], el = Math.hypot(D.x - C.x, D.z - C.z);
    if (Math.abs(dx * (D.z - C.z) - dz * (D.x - C.x)) / el < 0.5) continue;   // meets the road at too shallow an angle
    if (Gi(i + dx, j + dz) >= 0 && t > step - 10) continue;                     // would run past the next grid junction
    const pk = (i + dx) + ',' + (j + dz); if (t > step + 1 && passed.has(pk)) continue;   // another street already crosses there
    if (!clear(A.x, A.z, dx, dz, t, 22)) continue;
    if (t > step + 1) passed.add(pk);
    const hx = A.x + dx * t, hz = A.z + dz * t;
    let n;
    if (Math.hypot(C.x - hx, C.z - hz) < 18) n = e.a; else if (Math.hypot(D.x - hx, D.z - hz) < 18) n = e.b;
    else { const sl = splits.get(e) || []; let s = sl.find(q => Math.abs(q.u - best.u) * el < 18); if (!s) { s = { u: best.u, n: nodes.length }; nodes.push({ x: hx, z: hz }); sl.push(s); splits.set(e, sl); } n = s.n; }
    local.push([a, n]);
  }
  const edges = [];
  for (const e of majors) { const sl = splits.get(e); if (!sl) { edges.push(e); continue; } sl.sort((p, q) => p.u - q.u); let pr = e.a; for (const s of sl) { edges.push({ a: pr, b: s.n, lv: e.lv }); pr = s.n; } edges.push({ a: pr, b: e.b, lv: e.lv }); }
  for (const [a, b] of local) edges.push({ a, b, lv: -1 });
  // 4b. where a traced road just stops (a label, a route shield or the traffic legend hid it in the picture),
  //     carry it on to the nearest junction ahead, over dry land and without crossing another road
  { const deg = new Int32Array(nodes.length); for (const e of edges) { deg[e.a]++; deg[e.b]++; }
    const NG = new Grid(48, 'k'), nq = [], EG = new Grid(64, 'y'), eq = [], R = 90, add = [];
    nodes.forEach((n, i) => { n.i = i; if (deg[i]) NG.insert(n, n.x, n.z, n.x, n.z); });
    for (const e of edges) { const A = nodes[e.a], Bn = nodes[e.b]; EG.insert(e, Math.min(A.x, Bn.x), Math.min(A.z, Bn.z), Math.max(A.x, Bn.x), Math.max(A.z, Bn.z)); }
    for (const e of edges) { if (e.lv < 0) continue;
      for (const [end, from] of [[e.a, e.b], [e.b, e.a]]) { if (deg[end] !== 1) continue;
        const A = nodes[end], F = nodes[from], l = Math.hypot(A.x - F.x, A.z - F.z) || 1, ux = (A.x - F.x) / l, uz = (A.z - F.z) / l;
        NG.query(A.x - 120, A.z - 120, A.x + 120, A.z + 120, nq);
        let best = null, bs = 1e9;
        for (const [cmin, rmax] of [[0.86, 120], [0.5, R], [-0.08, 80]]) { if (best) break;   // straight on if possible, else off to the side
        for (const n of nq) { if (n.i === end || n.i === from) continue;
          const dx = n.x - A.x, dz = n.z - A.z, d = Math.hypot(dx, dz); if (d > rmax || d < 1) continue;
          const cos = (dx * ux + dz * uz) / d, score = d * (2 - cos); if (cos < cmin || score >= bs) continue;
          let ok = true;
          for (let s2 = 3; s2 < d && ok; s2 += 3) { const x = A.x + dx * s2 / d, z = A.z + dz * s2 / d; if (wet(x, z) || x < B.x0 + 20 || x > B.x1 - 20 || z < B.z0 + 20 || z > B.z1 - 20) ok = false; }
          if (!ok) continue;
          EG.query(Math.min(A.x, n.x), Math.min(A.z, n.z), Math.max(A.x, n.x), Math.max(A.z, n.z), eq);
          for (const f of eq) { if (f.a === end || f.b === end || f.a === n.i || f.b === n.i) continue; const C = nodes[f.a], D = nodes[f.b]; if (segX(A.x, A.z, n.x, n.z, C.x, C.z, D.x, D.z)) { ok = false; break; } }
          if (ok) { bs = score; best = n; } } }
        if (best) { add.push({ a: end, b: best.i, lv: e.lv }); deg[end]++; deg[best.i]++; }
      } }
    W.perthJoins = add.length;
    for (const e of add) edges.push(e); }
  net = netRemap(nodes, edges, i => i);
  // 5. tidy up: short dead ends go, and only the network you can drive around stays
  for (let it = 0; it < 3; it++) {
    const deg = new Int32Array(net.nodes.length); for (const e of net.edges) { deg[e.a]++; deg[e.b]++; }
    const before = net.edges.length;
    net.edges = net.edges.filter(e => { const A = net.nodes[e.a], Bn = net.nodes[e.b], l = Math.hypot(A.x - Bn.x, A.z - Bn.z); return !((deg[e.a] === 1 || deg[e.b] === 1) && l < 40 && e.lv < 0); });
    if (net.edges.length === before) break;
  }
  { const u = unionFind(net.nodes.length); for (const e of net.edges) u.u(e.a, e.b); const sz = new Map(); for (const e of net.edges) sz.set(u.f(e.a), (sz.get(u.f(e.a)) || 0) + 1);
    let big = -1, bs = 0; for (const [r, s] of sz) if (s > bs) { bs = s; big = r; }
    net.edges = net.edges.filter(e => u.f(e.a) === big);
    const used = new Uint8Array(net.nodes.length); for (const e of net.edges) used[e.a] = used[e.b] = 1;
    const map = new Int32Array(net.nodes.length).fill(-1), nn = []; net.nodes.forEach((n, i) => { if (used[i]) { map[i] = nn.length; nn.push(n); } });
    net = { nodes: nn, edges: net.edges.map(e => ({ a: map[e.a], b: map[e.b], lv: e.lv })) }; }
  return net;
}
const PERTH_GRID = [108, 96];

// ---------- the map ----------
function genPerth(W, rng, addNode, addEdge) {
  W.name = 'Perth'; W.style = 'perth'; W.hideWalls = true; W.fenceWalls = true;
  W.groundCol = '#a9a874'; W.miniBg = 'rgba(30,40,26,.92)'; W.miniFlat = '#3d4c31';
  W.cityC = { x: -14, z: -45, r: 330, max: 150, min: 22 };
  W.big = { tile: 320, hills: 9600 };
  const S = PERTH_S, hw = W.hw;
  W.bounds = { x0: -2088, x1: 2148, z0: -1666, z1: 598 };
  W.waters = [];   // the water itself is the mask below (waterAt reads it)
  buildWaterMask(W, PERTH_WATER, PERTH_SRC.w, PERTH_SRC.h, -PERTH_O[0] * S, -PERTH_O[1] * S, S);
  const wet = (x, z) => maskWater(W.wmask, x, z);
  // roads
  const net = perthRoads(W);
  for (const n of net.nodes) addNode(n.x, n.z);
  for (const e of net.edges) { const E = addEdge(e.a, e.b); E.tr = e.lv; if (e.lv >= 0) E.major = true; }
  for (const nd of W.nodes) nd.major = nd.edges.some(id => W.edges[id].major);
  W.litNode = nd => nd.edges.length >= 3 && nd.major;   // lights where a side street meets a main road; the back streets give way
  // the road to the airport terminal: from the nearest junction west of it
  { const A = AIRPORT_SITES.perth; let best = null, bd = 1e9; for (const nd of W.nodes) { if (nd.x > A.ox - 30) continue; const d = Math.hypot(nd.x - (A.ox - 60), (nd.z - A.oz) * 1.6); if (d < bd) { bd = d; best = nd; } }
    let id = best.id; if (Math.abs(best.z - A.oz) > 60 || A.ox - best.x > 90) { id = addNode(A.ox - 40, A.oz); addEdge(best.id, id); }
    W.airportNode = id; }
  // bridges: a deck wherever a road runs over the water
  W.bridges = [];
  for (const e of W.edges) {
    const A = W.nodes[e.a], Bn = W.nodes[e.b], ux = (Bn.x - A.x) / e.len, uz = (Bn.z - A.z) / e.len, n = Math.ceil(e.len / 2.5);
    let s0 = -1;
    for (let k = 0; k <= n; k++) {
      const s = k * e.len / n, x = A.x + ux * s, z = A.z + uz * s, w = wet(x, z) || wet(x - uz * hw, z + ux * hw) || wet(x + uz * hw, z - ux * hw);
      if (w && s0 < 0) s0 = s;
      if ((!w || k === n) && s0 >= 0) { const s1 = w ? e.len : s, a = Math.max(0, s0 - 8), b = Math.min(e.len, s1 + 8);
        addDeck(W, A.x + ux * a, A.z + uz * a, A.x + ux * b, A.z + uz * b, hw + 0.8); W.bridges.push({ e, ax: A.x + ux * a, az: A.z + uz * a, bx: A.x + ux * b, bz: A.z + uz * b, w0: s0 - a, w1: s1 - a, ux, uz }); s0 = -1; }
    }
  }
  perthLand(W, rng);
  // the player starts in the city
  const near = (px, py) => { const [x, z] = pW(px, py); let best = null, bd = 1e9; for (const e of W.edges) { if (e.len < 50) continue; const A = W.nodes[e.a], Bn = W.nodes[e.b], d = Math.hypot((A.x + Bn.x) / 2 - x, (A.z + Bn.z) / 2 - z); if (d < bd) { bd = d; best = e; } } return [best.a, best.b]; };
  W.spawnEdges = [near(735, 590), near(610, 545), near(760, 520)];
  W.miniExtra = mini => {   // parks without blocks, and the ocean past the edge of the picture
    for (const Z of PERTH_ZONES) if (Z.k === 'bush' || Z.k === 'golf' || Z.k === 'wet') { Z.p.forEach(([px, py], i) => { const [x, z] = pW(px, py); i ? mini.parks.lineTo(x, z) : mini.parks.moveTo(x, z); }); mini.parks.closePath(); }
    const m = W.wmask; mini.water.rect(m.x0 - 4000, m.z0 - 4000, 4000 + 2, m.h * m.s + 8000);
  };
}

// ---------- blocks, parks and landmarks on the land between the roads ----------
function perthLand(W, rng) {
  const hw = W.hw, B = W.bounds, R = 2, NX = Math.round((B.x1 - B.x0) / R), NZ = Math.round((B.z1 - B.z0) / R), occ = new Uint8Array(NX * NZ);
  const ci = x => Math.floor((x - B.x0) / R), cj = z => Math.floor((z - B.z0) / R), wx = i => B.x0 + (i + 0.5) * R, wz = j => B.z0 + (j + 0.5) * R;
  const paint = (x0, z0, x1, z1, v, test) => { for (let j = Math.max(0, cj(z0)); j <= Math.min(NZ - 1, cj(z1)); j++) for (let i = Math.max(0, ci(x0)); i <= Math.min(NX - 1, ci(x1)); i++) if (!test || test(wx(i), wz(j))) occ[j * NX + i] = v; };
  // 1 road, 2 water, 3 no blocks (parks etc.), 4 landmark, 5 block, 6 open ground by a block
  for (const e of W.edges) { const A = W.nodes[e.a], Bn = W.nodes[e.b], r = e.ang ? hw + 1.6 : hw + 0.3;
    paint(Math.min(A.x, Bn.x) - r, Math.min(A.z, Bn.z) - r, Math.max(A.x, Bn.x) + r, Math.max(A.z, Bn.z) + r, 1, (x, z) => segD(x, z, A.x, A.z, Bn.x, Bn.z) <= r); }
  for (const nd of W.nodes) { const r = hw * 1.42 + 0.6; paint(nd.x - r, nd.z - r, nd.x + r, nd.z + r, 1, (x, z) => Math.hypot(x - nd.x, z - nd.z) <= r); }
  const m = W.wmask;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (occ[j * NX + i] !== 1 && maskWater(m, wx(i), wz(j))) occ[j * NX + i] = 2;
  { const w2 = occ.slice(); for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; if (w2[k] === 0 && (w2[k - 1] === 2 || w2[k + 1] === 2 || w2[k - NX] === 2 || w2[k + NX] === 2)) occ[k] = 2; } }
  // parks and other open zones, in 16 m tiles
  const zt = new Map();
  for (let j = 0; j < NZ; j += 8) for (let i = 0; i < NX; i += 8) { const Z = perthZone(wx(i + 4), wz(j + 4)); if (!Z) continue; zt.set(j * NX + i, Z); if (PERTH_NOST[Z.k]) for (let jj = j; jj < Math.min(NZ, j + 8); jj++) for (let ii = i; ii < Math.min(NX, i + 8); ii++) if (!occ[jj * NX + ii]) occ[jj * NX + ii] = 3; }
  const zoneAt = (x, z) => zt.get(Math.floor(cj(z) / 8) * 8 * NX + Math.floor(ci(x) / 8) * 8) || null;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (i < 4 || j < 4 || i >= NX - 4 || j >= NZ - 4) occ[j * NX + i] = occ[j * NX + i] || 3;
  const free = (x0, z0, x1, z1, ok) => { for (let j = Math.max(0, cj(z0)); j <= Math.min(NZ - 1, cj(z1)); j++) for (let i = Math.max(0, ci(x0)); i <= Math.min(NX - 1, ci(x1)); i++) if (!ok.includes(occ[j * NX + i])) return false; return true; };
  // the clear spot of w x d metres nearest a point of the picture (every 2 m position, tested through a summed-area table)
  const spot = (px, py, w, d, ok) => {
    const sat = new Int32Array((NX + 1) * (NZ + 1));
    for (let j = 0; j < NZ; j++) { let row = 0; for (let i = 0; i < NX; i++) { row += ok.includes(occ[j * NX + i]) ? 0 : 1; sat[(j + 1) * (NX + 1) + i + 1] = sat[j * (NX + 1) + i + 1] + row; } }
    const [x, z] = pW(px, py), wi = Math.ceil(w / R), dj = Math.ceil(d / R), c0 = ci(x), r0 = cj(z), RR = 220;
    let best = null, bd = 1e18;
    for (let j = Math.max(0, r0 - RR); j <= Math.min(NZ - dj, r0 + RR); j++) for (let i = Math.max(0, c0 - RR); i <= Math.min(NX - wi, c0 + RR); i++) {
      const dd = (i + wi / 2 - c0) ** 2 + (j + dj / 2 - r0) ** 2; if (dd >= bd) continue;
      if (sat[(j + dj) * (NX + 1) + i + wi] - sat[j * (NX + 1) + i + wi] - sat[(j + dj) * (NX + 1) + i] + sat[j * (NX + 1) + i] === 0) { bd = dd; best = [B.x0 + (i + wi / 2) * R, B.z0 + (j + dj / 2) * R]; }
    }
    return best;
  };
  W.perth = { occ, NX, NZ, R, zoneAt };
  // ---- landmarks that need room of their own ----
  const L = W.perthLM = {};
  { const s = spot(905, 565, 138, 114, [0, 3]); if (s) { const [x, z] = s, b = { x0: x - 69, z0: z - 57, x1: x + 69, z1: z + 57, h: 0.15, type: 'stadium', sides: {} }; W.blocks.push(b); paint(b.x0 - 2, b.z0 - 2, b.x1 + 2, b.z1 + 2, 4); L.stadium = [x, z]; } }
  { const s = spot(724, 632, 24, 20, [0, 3]); if (s) { L.bell = s; paint(s[0] - 12, s[1] - 10, s[0] + 12, s[1] + 10, 4); } }
  { const s = spot(560, 650, 12, 12, [3]); if (s) { L.dna = s; paint(s[0] - 6, s[1] - 6, s[0] + 6, s[1] + 6, 4); } }
  { const s = spot(640, 640, 14, 14, [3]); if (s) { L.memorial = s; paint(s[0] - 7, s[1] - 7, s[0] + 7, s[1] + 7, 4); } }
  { const s = spot(66, 395, 30, 24, [0, 3]); if (s) { L.surf = s; paint(s[0] - 15, s[1] - 12, s[0] + 15, s[1] + 12, 4); } }
  // the construction site's plot (68c-construct.js turns this city block into the site)
  { const c = CONSTRUCT_SITES.perth, [x0, z0, x1, z1] = c.b; paint(x0 - 1, z0 - 1, x1 + 1, z1 + 1, 4); W.blocks.push({ x0, z0, x1, z1, h: 0.15, type: 'city', face: c.face, sides: {} }); }
  // ---- blocks: the biggest clear rectangles in each grid cell ----
  const MINC = 11;
  const maxRect = (ri0, ri1, rj0, rj1) => {
    const w = ri1 - ri0; if (w < MINC || rj1 - rj0 < MINC) return null;
    const hgt = new Int32Array(w); let best = null, ba = 0;
    for (let j = rj0; j < rj1; j++) {
      for (let i = 0; i < w; i++) hgt[i] = occ[j * NX + ri0 + i] ? 0 : hgt[i] + 1;
      const st = [];
      for (let i = 0; i <= w; i++) { const h = i < w ? hgt[i] : 0; let start = i;
        while (st.length && st[st.length - 1][1] >= h) { const [s, sh] = st.pop(); if (sh >= MINC && i - s >= MINC && sh * (i - s) > ba) { ba = sh * (i - s); best = { i0: ri0 + s, j0: j - sh + 1, w: i - s, h: sh }; } start = s; }
        st.push([start, h]); }
    }
    return best;
  };
  const [GX, GZ] = PERTH_GRID, roadFrac = (x0, z0, x1, z1) => { let n = 0, r = 0; const L2 = Math.max(x1 - x0, z1 - z0); for (let s = 1; s < L2; s += 4) { const t = s / L2, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; n++; const k = cj(z) * NX + ci(x); if (k >= 0 && k < occ.length && occ[k] === 1) r++; } return n ? r / n : 0; };
  const sideRoad = (b, side, o) => side === 'n' ? roadFrac(b.x0, b.z0 - o, b.x1, b.z0 - o) : side === 's' ? roadFrac(b.x0, b.z1 + o, b.x1, b.z1 + o) : side === 'w' ? roadFrac(b.x0 - o, b.z0, b.x0 - o, b.z1) : roadFrac(b.x1 + o, b.z0, b.x1 + o, b.z1);
  const mg = new Grid(48, 'M'), mq = []; for (const e of W.edges) if (e.major) { const A = W.nodes[e.a], Bn = W.nodes[e.b]; mg.insert(e, Math.min(A.x, Bn.x), Math.min(A.z, Bn.z), Math.max(A.x, Bn.x), Math.max(A.z, Bn.z)); }
  const majorNear = (x, z, r) => { mg.query(x - r, z - r, x + r, z + r, mq); for (const e of mq) { const A = W.nodes[e.a], Bn = W.nodes[e.b]; if (segD(x, z, A.x, A.z, Bn.x, Bn.z) < r) return true; } return false; };
  const blocks = [];
  for (let gi = Math.floor(B.x0 / GX); gi * GX < B.x1; gi++) for (let gj = Math.floor(B.z0 / GZ); gj * GZ < B.z1; gj++) {
    const ri0 = Math.max(0, ci(gi * GX)), ri1 = Math.min(NX, ci((gi + 1) * GX)), rj0 = Math.max(0, cj(gj * GZ)), rj1 = Math.min(NZ, cj((gj + 1) * GZ));
    for (let k = 0; k < 4; k++) {
      const r = maxRect(ri0, ri1, rj0, rj1); if (!r || r.w * r.h * R * R < 800) break;
      for (let j = r.j0; j < r.j0 + r.h; j++) occ.fill(6, j * NX + r.i0, j * NX + r.i0 + r.w);
      const b = { x0: B.x0 + r.i0 * R, z0: B.z0 + r.j0 * R, x1: B.x0 + (r.i0 + r.w) * R, z1: B.z0 + (r.j0 + r.h) * R, h: 0.15, sides: {}, roadSides: [] };
      for (const s of ['n', 's', 'w', 'e']) if (Math.max(sideRoad(b, s, 1), sideRoad(b, s, 3), sideRoad(b, s, 5)) > 0.3) b.roadSides.push(s);
      if (!b.roadSides.length) continue;
      for (let j = r.j0; j < r.j0 + r.h; j++) occ.fill(5, j * NX + r.i0, j * NX + r.i0 + r.w);
      blocks.push(b);
    }
  }
  // what each block becomes
  const sideMid = (b, s) => s === 'n' ? [(b.x0 + b.x1) / 2, b.z0 - 8] : s === 's' ? [(b.x0 + b.x1) / 2, b.z1 + 8] : s === 'w' ? [b.x0 - 8, (b.z0 + b.z1) / 2] : [b.x1 + 8, (b.z0 + b.z1) / 2];
  const FACE = { n: 'z0', s: 'z1', w: 'x0', e: 'x1' };
  for (const b of blocks) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, Z = zoneAt(cx, cz), k = Z ? Z.k : 'house', w = b.x1 - b.x0, d = b.z1 - b.z0;
    const majSides = b.roadSides.filter(s => { const [x, z] = sideMid(b, s); return majorNear(x, z, 14); });
    b.face = FACE[majSides[0] || b.roadSides[0]];
    if (k === 'cbd') { b.type = 'city'; b.tex = 'office'; for (const s of b.roadSides) b.sides[s] = 1; }
    else if (k === 'city') { b.type = 'city'; b.hMax = 34; b.hMin = 8; b.neon = 0.5; if (rng() < 0.4) b.tex = 'house'; for (const s of b.roadSides) b.sides[s] = 1; }
    else if (k === 'indus') { b.type = 'indus'; for (const s of majSides) b.sides[s] = 1; }
    else if (k === 'pk' || rng() < 0.05) b.type = 'ppark';
    else if (majSides.length && rng() < 0.28 && Math.min(w, d) > 34) { b.type = 'pshops'; b.face = FACE[majSides[0]]; for (const s of majSides) b.sides[s] = 1; }
    else { b.type = 'phouse'; for (const s of majSides) b.sides[s] = 1; }
    W.blocks.push(b);
  }
  // a few special blocks: the station, the zoo, the malls
  const nearestBlock = (px, py, ok) => { const [x, z] = pW(px, py); let best = null, bd = 1e9; for (const b of blocks) { if (!ok(b)) continue; const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z); if (d < bd) { bd = d; best = b; } } return best; };
  { const b = nearestBlock(735, 553, b => b.x1 - b.x0 > 50 && b.z1 - b.z0 > 24); if (b) { b.type = 'rail'; b.station = true; b.sides = {}; } }
  { const b = nearestBlock(712, 700, b => b.type === 'phouse' && b.x1 - b.x0 > 60 && b.z1 - b.z0 > 50); if (b) { b.type = 'zoo'; b.sides = {}; } }
  for (const [px, py] of [[190, 25], [360, 140], [640, 255], [960, 165], [1190, 655]]) { const b = nearestBlock(px, py, b => (b.type === 'phouse' || b.type === 'pshops' || b.type === 'indus') && b.x1 - b.x0 >= 56 && b.z1 - b.z0 >= 64); if (b) b.type = 'mall'; }
  // ---- the game's own places, each on a real street near where it would be ----
  // (the gas/store/dealer/school tables are read right after this, when the blocks are filled)
  { const used = new Set(), cover = (b, s) => Math.max(sideRoad(b, s, 1), sideRoad(b, s, 3), sideRoad(b, s, 5));
    const site = (px, py, minW, minD, types) => {
      const [x, z] = pW(px, py); let best = null, bd = 1e9, bf = null;
      for (const b of blocks) { if (used.has(b) || !types.includes(b.type)) continue;
        for (const s of b.roadSides) { const ns = s === 'n' || s === 's', along = ns ? b.x1 - b.x0 : b.z1 - b.z0, deep = ns ? b.z1 - b.z0 : b.x1 - b.x0;
          if (along < minW || deep < minD || cover(b, s) < 0.6) continue;
          const [mx, mz] = sideMid(b, s), d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z) - (majorNear(mx, mz, 14) ? 60 : 0);
          if (d < bd) { bd = d; best = b; bf = FACE[s]; } } }
      if (!best) return null; used.add(best); return [(best.x0 + best.x1) / 2, (best.z0 + best.z1) / 2, bf];
    };
    const T = ['phouse', 'pshops', 'indus', 'city'], put = (tab, v) => { if (v) tab.push(v); };
    GAS_SITES.perth = []; put(GAS_SITES.perth, site(600, 505, 44, 36, T)); put(GAS_SITES.perth, site(960, 742, 44, 36, T));
    STORE_SITES.perth = [];
    for (const [px, py, w, d, types, kind] of [[722, 527, 30, 26, ['city', 'pshops'], 'gun'], [745, 574, 30, 26, ['city'], 'jewel'], [790, 470, 30, 26, ['city', 'pshops', 'phouse'], 'disguise'],
      [712, 590, 40, 36, ['city'], 'bank'], [845, 580, 34, 30, T, 'mech']]) { const v = site(px, py, w, d, types); if (v) STORE_SITES.perth.push([...v, kind]); }
    DEALER_SITES.perth = site(990, 760, 44, 34, ['pshops', 'indus', 'phouse']);
    SCHOOL_SITES.perth = site(700, 420, 72, 48, ['phouse']);
  }
  // ---- trees: thick in the bush, scattered on golf courses and open ground ----
  const treeOK = (x, z, vals) => { const i = ci(x), j = cj(z); if (i < 2 || j < 2 || i >= NX - 2 || j >= NZ - 2) return false; for (let jj = j - 1; jj <= j + 1; jj++) for (let ii = i - 1; ii <= i + 1; ii++) if (!vals.includes(occ[jj * NX + ii])) return false; return true; };
  for (let z = B.z0 + 6; z < B.z1 - 6; z += 11) for (let x = B.x0 + 6; x < B.x1 - 6; x += 11) {
    const tx = x + (rng() - 0.5) * 9, tz = z + (rng() - 0.5) * 9, Z = zoneAt(tx, tz), k = Z ? Z.k : '', r = rng();
    const p = k === 'bush' ? 0.85 : k === 'golf' ? 0.16 : k === 'wet' ? 0.2 : k === 'lake' ? 0.25 : k === 'stadium' ? 0.12 : k === 'race' || k === 'air' || k === 'beach' ? 0 : 0.09;
    if (r >= p || !treeOK(tx, tz, [0, 3, 6])) continue;
    addTree(W, k === 'bush' && rng() < 0.15 ? 'pine' : k === 'stadium' && rng() < 0.6 ? 'palm' : 'oak', tx, tz, 0.75 + rng() * 0.6);
  }
  perthLandmarks(W, rng);
}

// ---------- landmarks ----------
function perthLandmarks(W, rng) {
  const D = W.details, L = W.perthLM, hw = W.hw;
  // bridge decks, piers and railings
  W.custom.push(Lm => {
    for (const br of W.bridges) {
      const len = Math.hypot(br.bx - br.ax, br.bz - br.az), ry = Math.atan2(-br.uz, br.ux), cx = (br.ax + br.bx) / 2, cz = (br.az + br.bz) / 2;
      Lm.roof.push(boxG(len, 1.0, hw * 2 + 1.6, cx, -0.5, cz, C('#9ea2a7'), ry));
      for (let s = br.w0 + 14; s < br.w1 - 6; s += 30) Lm.roof.push(boxG(2.2, 6, hw * 1.4, br.ax + br.ux * s, -3.9, br.az + br.uz * s, C('#8b8f95'), ry));
      const wl = br.w1 - br.w0, ws = (br.w0 + br.w1) / 2;
      for (const o of [-(hw + 0.5), hw + 0.5]) Lm.roof.push(boxG(wl, 1.1, 0.5, br.ax + br.ux * ws - br.uz * o, 0.55, br.az + br.uz * ws + br.ux * o, C('#c9ccd1'), ry));
    }
  });
  for (const br of W.bridges) for (const o of [-(hw + 0.5), hw + 0.5]) for (let s = br.w0; s <= br.w1; s += 2.5) { const x = br.ax + br.ux * s - br.uz * o, z = br.az + br.uz * s + br.ux * o; W.addBox(x - 0.45, z - 0.45, x + 0.45, z + 0.45, 1.1, 'rail'); }
  // Bell Tower on the foreshore below the city, with Spanda beside it
  if (L.bell) { const [x, z] = L.bell; D.push([11, 7, 11, x, 3.5, z, '#c8b48a']);
    for (let k = 0; k < 6; k++) { const w = 7 - k * 1.05, h = 10.5; D.push([w, h, w, x, 7 + k * h + h / 2, z, k % 2 ? '#6e9cc0' : '#5f8fb0']); }
    for (const s of [1, -1]) D.push([1.0, 56, 7, x + s * 4.6, 30, z, '#b87333']);
    D.push([0.5, 8, 0.5, x, 74, z, '#d0d4d8']);
    W.addBox(x - 5.5, z - 5.5, x + 5.5, z + 5.5, 7, 'b');
    for (let k = 0; k < 6; k++) { const h2 = (7 - k * 1.05) / 2; W.addBox(x - h2, z - h2, x + h2, z + h2, 7 + (k + 1) * 10.5, 'b'); }
    for (const s of [1, -1]) W.addBox(x + s * 4.6 - 0.5, z - 3.5, x + s * 4.6 + 0.5, z + 3.5, 58, 'b');
    for (let k = 0; k < 9; k++) { const h = 16 + rng() * 13, a = (k - 4) * 0.2, px = x - 9 + Math.sin(a) * 3, pz = z + 1 + Math.cos(a) * 1.5; D.push([0.45, h, 0.45, px, h / 2, pz, '#f4f4f2', a]); W.addBox(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, h, 'p'); } }
  // Kings Park: the DNA Tower, and the State War Memorial looking over the river
  if (L.dna) { const [x, z] = L.dna; for (let k = 0; k < 16; k++) D.push([3.4, 0.9, 1.0, x, 0.6 + k * 1.05, z, '#e7e1d3', k * 0.42]); D.push([0.7, 17.5, 0.7, x, 8.8, z, '#b9b3a6']); W.addBox(x - 2, z - 2, x + 2, z + 2, 18, 'b'); }
  if (L.memorial) { const [x, z] = L.memorial; D.push([9, 1.6, 9, x, 0.8, z, '#c9b99a'], [3, 21, 3, x, 12, z, '#e6dcc4'], [2.2, 1.6, 2.2, x, 23.2, z, '#d4c8ae'], [1.6, 0.8, 1.6, x - 7, 0.4, z, '#ff7a2e']); W.addBox(x - 4.5, z - 4.5, x + 4.5, z + 4.5, 24, 'b'); }
  // City Beach: the surf club on the dunes
  if (L.surf) { const [x, z] = L.surf;
    W.bldgs.push({ x0: x - 13, z0: z - 10, x1: x + 13, z1: z + 10, y: 0, h: 6.5, col: '#efe6d2', tex: 'house' }); W.addBox(x - 13, z - 10, x + 13, z + 10, 6.5, 'b');
    W.bldgs.push({ x0: x - 8, z0: z - 6, x1: x + 8, z1: z + 6, y: 6.5, h: 3.6, col: '#efe6d2', tex: 'house' });
    W.roofs.push({ x0: x - 9, z0: z - 7, x1: x + 9, z1: z + 7, y: 10.1, h: 3.4, col: '#2f6fa8' }); W.addBox(x - 8, z - 6, x + 8, z + 6, 10.1, 'b'); }
  // the beach: a strip of sand down the coast, umbrellas, and Norfolk pines along the dunes
  { const m = W.wmask, rows = [];
    for (let j = 0; j < m.h; j++) { let i = 0; while (i < 160 && m.f[j * m.w + i] > 127) i++; rows.push(i < 160 ? i : -1); }
    const pts = []; for (let j = 0; j < m.h; j += 2) { let s = 0, n = 0; for (let k = Math.max(0, j - 3); k <= Math.min(m.h - 1, j + 3); k++) if (rows[k] >= 0) { s += rows[k]; n++; } if (n) pts.push([m.x0 + (s / n) * m.s, m.z0 + (j + 0.5) * m.s]); }
    W.coast = pts;
    W.custom.push(Lm => { const pos = [], nor = [], uv = [], w = 34;
      for (let k = 0; k + 1 < pts.length; k++) { const [x0, z0] = pts[k], [x1, z1] = pts[k + 1]; for (const [x, z] of [[x0 - 1.5, z0], [x1 - 1.5, z1], [x1 + w, z1], [x0 - 1.5, z0], [x1 + w, z1], [x0 + w, z0]]) { pos.push(x, 0.004, z); nor.push(0, 1, 0); uv.push(x / 8, z / 8); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      // keep the winding facing up
      const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) { const ax = p.getX(i + 1) - p.getX(i), az = p.getZ(i + 1) - p.getZ(i), bx = p.getX(i + 2) - p.getX(i), bz = p.getZ(i + 2) - p.getZ(i); if (az * bx - ax * bz < 0) { const tx = p.getX(i + 1), tz = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), 0.004, p.getZ(i + 2)); p.setXYZ(i + 2, tx, 0.004, tz); } }
      Lm.sand.push(g); });
    for (let k = 0; k < pts.length; k += 7) { const [x, z] = pts[k]; if (z < W.bounds.z0 + 20 || z > W.bounds.z1 - 20) continue; addTree(W, 'pine', x + 30 + rng() * 3, z, 0.9 + rng() * 0.3); if (rng() < 0.55) W.props.push({ type: 'umbrella', x: x + 8 + rng() * 16, z: z + (rng() - 0.5) * 8, ry: rng() * TAU, col: rp(rng, ['#e8473a', '#2f8fd8', '#f2c02e', '#ffffff', '#3ab37a']) }); }
  }
  // Matagarup Bridge: a footbridge with a tall arch across the river to the stadium
  if (L.stadium) {
    const [sx, sz] = L.stadium, z = sz - 40; let x = sx - 80, x1 = null, x0 = null;
    for (; x > sx - 400; x -= 2) { const w = maskWater(W.wmask, x, z); if (w && x1 === null) x1 = x; if (!w && x1 !== null) { x0 = x; break; } }
    if (x0 !== null && x1 - x0 > 20) { const a = x0 - 6, b = x1 + 6, mid = (a + b) / 2, len = b - a;
      W.custom.push(Lm => {
        Lm.roof.push(boxG(len, 0.7, 4.5, mid, 4.2, z, C('#a7adb4')));
        for (const px of [a + 2, b - 2]) Lm.roof.push(boxG(3, 4.2, 3, px, 2.1, z, C('#8f959c')));
        const pts = []; for (let k = 0; k <= 18; k++) { const t = k / 18; pts.push([a + 4 + t * (len - 8), 4.5 + Math.sin(t * Math.PI) * Math.min(58, len * 0.7)]); }
        for (let k = 0; k < 18; k++) { const [p0, y0] = pts[k], [p1, y1] = pts[k + 1]; const g = new THREE.BoxGeometry(Math.hypot(p1 - p0, y1 - y0) + 0.3, 1.4, 1.4); g.rotateZ(Math.atan2(y1 - y0, p1 - p0)); g.translate((p0 + p1) / 2, (y0 + y1) / 2, z); Lm.roof.push(colorize(g, C('#f4f4f4')));
          if (k % 2 === 0 && k > 0) Lm.roof.push(boxG(0.12, y0 - 4.5, 0.12, p0, (y0 + 4.5) / 2, z, C('#d9dde2'))); }
      }); }
  }
}

// ---------- Perth block fillers ----------
// houses on lots round the edge of the block, gardens and pools in the middle
BLOCK_FILL.phouse = (W, b, rng) => {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, nx = Math.max(1, Math.round((w - 4) / 24)), nz = Math.max(1, Math.round((d - 4) / 26)), lw = (w - 4) / nx, ld = (d - 4) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const lx0 = b.x0 + 2 + i * lw, lz0 = b.z0 + 2 + j * ld, edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
    if (!edge || lw < 11 || ld < 11) { if (rng() < 0.4 && lw > 12 && ld > 12) W.decor.push({ type: 'pool', x: lx0 + lw / 2, z: lz0 + ld / 2, w: lw * 0.4, d: ld * 0.3 }); else if (rng() < 0.7) addTree(W, rng() < 0.5 ? 'palm' : 'oak', lx0 + lw / 2, lz0 + ld / 2, 0.9 + rng() * 0.3); continue; }
    if (rng() < 0.07) { addTree(W, 'oak', lx0 + lw / 2, lz0 + ld / 2, 1); continue; }
    const hwid = Math.min(lw - 4, 9 + rng() * 5), hdep = Math.min(ld - 4, 9 + rng() * 5);
    const x0 = lx0 + (lw - hwid) * (i === 0 ? 0.25 : i === nx - 1 ? 0.75 : 0.5), z0 = lz0 + (ld - hdep) * (j === 0 ? 0.25 : j === nz - 1 ? 0.75 : 0.5);
    const h = (rng() < 0.25 ? 2 : 1) * 3.4 + rng() * 0.6;
    W.bldgs.push({ x0, z0, x1: x0 + hwid, z1: z0 + hdep, y: b.h, h, col: rp(rng, PERTH_HOUSE), tex: 'house' });
    W.addBox(x0, z0, x0 + hwid, z0 + hdep, b.h + h, 'b');
    W.roofs.push({ x0, z0, x1: x0 + hwid, z1: z0 + hdep, y: b.h + h, h: 1.8 + rng() * 1.4, col: rp(rng, PERTH_ROOF) });
    if (rng() < 0.45) addTree(W, rng() < 0.6 ? 'palm' : 'oak', i === 0 ? x0 + hwid + 2.4 : x0 - 2.4, z0 + hdep * rng(), 0.85 + rng() * 0.35);
  }
};
// a strip of shops along the main road with a car park out front
BLOCK_FILL.pshops = (W, b, rng) => {
  b.top = 'lot';
  const F = gsFrame(b, b.face), hw = F.W / 2, v0 = Math.min(F.D - 15, 18), v1 = Math.min(F.D - 3, v0 + 14);
  let u = -hw + 3;
  while (u < hw - 10) {
    const w = Math.min(hw - 3 - u, 8 + rng() * 10), r = gsRect(F, u, v0, u + w, v1), h = rng() < 0.3 ? 8 : 4.6;
    W.bldgs.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, y: b.h, h, col: rp(rng, CITY_COLORS), tex: rng() < 0.5 ? 'brick' : 'office', street: true, keepTex: true }); W.addBox(r.x0, r.z0, r.x1, r.z1, b.h + h, 'b');
    if (rng() < 0.45) W.neons.push(gsNeon(F, u + w / 2, v0 - 0.08, b.h + 3.4, Math.min(w - 2, 4.5), 0.9, rp(rng, NEON_COLORS)));
    u += w + 0.5;
  }
  for (let uu = -hw + 5; uu < hw - 5; uu += 3.2) { const r = gsRect(F, uu - 0.06, 3, uu + 0.06, 8.5); W.marks.push([r.x0, r.z0, r.x1, r.z1, b.h + 0.012]); if (rng() < 0.2) { const [x, z] = gsPt(F, uu + 1.6, 5.8); W.parked.push({ x, z, h: gsYaw(F, 0, 1) }); } }
  if (F.D > v1 + 12) for (let k = 0; k < 3; k++) { const [x, z] = gsPt(F, lerp(-hw + 6, hw - 6, rng()), lerp(v1 + 4, F.D - 4, rng())); addTree(W, 'oak', x, z, 0.9); }
};
// warehouses and yards
BLOCK_FILL.indus = (W, b, rng) => {
  b.top = 'lot';
  const w = b.x1 - b.x0, d = b.z1 - b.z0, along = w >= d, n = Math.max(1, Math.round((along ? w : d) / 46));
  for (let k = 0; k < n; k++) {
    const s0 = (along ? w : d) * k / n + 4, s1 = (along ? w : d) * (k + 1) / n - 4, t0 = 6, t1 = (along ? d : w) - 6 - (rng() < 0.5 ? 10 : 0);
    if (s1 - s0 < 10 || t1 - t0 < 10) continue;
    const x0 = along ? b.x0 + s0 : b.x0 + t0, x1 = along ? b.x0 + s1 : b.x0 + t1, z0 = along ? b.z0 + t0 : b.z0 + s0, z1 = along ? b.z0 + t1 : b.z0 + s1, h = 7 + rng() * 5;
    W.bldgs.push({ x0, z0, x1, z1, y: b.h, h, col: rp(rng, ['#b8bcc0', '#c9c2ad', '#9aa3ab', '#d6d0c2', '#a85a42']), tex: rng() < 0.6 ? 'brick' : 'office', keepTex: true }); W.addBox(x0, z0, x1, z1, b.h + h, 'b');
    for (let q = 0; q < 3; q++) W.details.push([2, 1.2, 2, lerp(x0 + 3, x1 - 3, rng()), b.h + h + 0.6, lerp(z0 + 3, z1 - 3, rng()), '#8b8e93']);
    if (rng() < 0.5) W.parked.push({ x: along ? (x0 + x1) / 2 : x1 + 3.5, z: along ? z1 + 3.5 : (z0 + z1) / 2, h: along ? Math.PI / 2 : 0 });
  }
};
// a local park: grass, a path, trees (only checks its own trees, so it stays quick on a big map)
BLOCK_FILL.ppark = (W, b, rng) => {
  b.top = 'grass';
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, mine = [];
  b.paths = [[b.x0 + 3, cz - 1.6, b.x1 - 3, cz + 1.6]];
  if (b.x1 - b.x0 > 50 && b.z1 - b.z0 > 40) { W.decor.push({ type: 'fountain', x: cx, z: cz }); W.addBox(cx - 4.2, cz - 4.2, cx + 4.2, cz + 4.2, b.h + 1.0, 'f'); }
  const n = Math.round((b.x1 - b.x0) * (b.z1 - b.z0) / 260);
  for (let t = 0; t < n * 4 && mine.length < n; t++) {
    const x = lerp(b.x0 + 5, b.x1 - 5, rng()), z = lerp(b.z0 + 5, b.z1 - 5, rng());
    if (Math.abs(z - cz) < 4 || Math.hypot(x - cx, z - cz) < 9 || mine.some(q => Math.hypot(q[0] - x, q[1] - z) < 6)) continue;
    mine.push([x, z]); addTree(W, rng() < 0.3 ? 'palm' : 'oak', x, z, 0.8 + rng() * 0.5);
  }
};
