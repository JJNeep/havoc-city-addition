// =====================================================================
//  PLACE NAMES on the real map: the street and suburb you're in (next to the minimap), and suburb and
//  street labels on the full-screen map. Suburbs come from OpenStreetMap's place points; out in the hills
//  (35h-hills.js, which is the game's own take on the Darling Scarp) the localities are placed by hand.
// =====================================================================
const NAMES = { places: null, t: 0, street: null, area: null, runs: null, runGrid: null };
const HILL_PLACES = [
  ['Bellevue', 12800, -7400], ['Hazelmere', 12800, -5000], ['High Wycombe', 12800, -1500], ['Forrestfield', 12800, 2300],
  ['Swan View', 14800, -8300], ['Greenmount', 14600, -6000], ['Darlington', 16100, -5000], ['Helena Valley', 17300, -3600],
  ['Gooseberry Hill', 15400, -1900], ['Maida Vale', 14200, -300], ['Kalamunda', 18800, 900], ['Lesmurdie', 16400, 4300],
  ['Walliston', 19600, 3300], ['Glen Forrest', 17700, -6400], ['Hovea', 19800, -7600], ['Mundaring', 21800, -5800],
  ['Parkerville', 21600, -8900], ['Mundaring Weir', 19100, -2600], ['Paulls Valley', 21600, -1300], ['Pickering Brook', 21200, 2600]
];
const _nmq = [];
function namesInit() {
  NAMES.places = null; NAMES.street = NAMES.area = null; NAMES.t = 0; NAMES.runs = NAMES.runGrid = null;
  const box = $('#loc'); box.hidden = true;
  if (!W.osm || typeof PERTH_OSM === 'undefined') return;
  const L = PERTH_OSM.places.map(p => ({ n: p[0], x: p[1], z: p[2], k: p[3] }));
  if (W.hills) for (const [n, x, z] of HILL_PLACES) L.push({ n, x, z, k: 'suburb' });
  const rank = { city: 0, suburb: 1, neighbourhood: 2 };
  L.sort((a, b) => (rank[a.k] ?? 1) - (rank[b.k] ?? 1));   // the big map places the city first, then suburbs
  NAMES.places = L; box.hidden = false;
}
// the suburb a point is in: the nearest place point (a neighbourhood only when you're right in it)
function placeAt(x, z) {
  let best = null, bd = 1e18;
  for (const p of NAMES.places || []) { let d = (p.x - x) ** 2 + (p.z - z) ** 2; if (p.k === 'neighbourhood') { if (d > 500 * 500) continue; d *= 0.5; } if (d < bd) { bd = d; best = p; } }
  return best ? best.n : '';
}
// the named road nearest a point, within R metres
function streetAt(x, z, R) {
  const D = W.osm; if (!D || !W.edgeGrid) return '';
  W.edgeGrid.query(x - R, z - R, x + R, z + R, _nmq);
  let best = '', bd = R * R;
  for (const e of _nmq) {
    const nm = e.nm != null ? D.names[e.nm] : ''; if (!nm) continue;
    const A = W.nodes[e.a], B = W.nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - A.x) * dx + (z - A.z) * dz) / l2, 0, 1), d = (A.x + dx * t - x) ** 2 + (A.z + dz * t - z) ** 2;
    if (d < bd) { bd = d; best = nm; }
  }
  return best;
}
function updateNames(dt) {
  if (!NAMES.places) return;
  const now = performance.now(); if (now < NAMES.t) return; NAMES.t = now + 300;   // a few times a second, in real time
  const F = PF(); if (!F) return;
  const air = G.plane && !G.plane.ground, sea = W.wmask && F.x < W.wmask.oceanX && waterAt(F.x, F.z);
  const street = air || sea ? '' : streetAt(F.x, F.z, G.onFoot ? 26 : 16), area = sea ? 'Indian Ocean' : placeAt(F.x, F.z);
  if (street !== NAMES.street) { NAMES.street = street; const el = $('#locStreet'); el.textContent = street; el.hidden = !street; }
  if (area !== NAMES.area) { NAMES.area = area; $('#locArea').textContent = area; }
}
// ---------- the full-screen map ----------
// The map's roads come in short pieces (a new one at every bend and side street), mostly too short for a name.
// Pieces of the same street heading the same way are joined into straight runs, once, the first time the map opens.
function nameRuns() {
  if (NAMES.runs) return NAMES.runs;
  const D = W.osm, N = W.nodes, E = W.edges, used = new Uint8Array(E.length), runs = [], grid = new Grid(256, 'R');
  const dir = (e, fromA) => { const A = N[e.a], B = N[e.b], l = Math.hypot(B.x - A.x, B.z - A.z) || 1; return fromA ? [(B.x - A.x) / l, (B.z - A.z) / l] : [(A.x - B.x) / l, (A.z - B.z) / l]; };
  const next = (nd, nm, ux, uz) => {   // the unused piece of the same street leaving this node closest to straight on (within 14 degrees)
    let best = null, bd = 0.97;
    for (const id of N[nd].edges) { const e = E[id]; if (used[id] || e.nm !== nm) continue; const fa = e.a === nd, [dx, dz] = dir(e, fa), d = dx * ux + dz * uz; if (d > bd) { bd = d; best = [e, fa ? e.b : e.a]; } }
    return best;
  };
  for (const e0 of E) {
    if (used[e0.id] || e0.nm == null || !D.names[e0.nm]) continue;
    used[e0.id] = 1; let cls = e0.cls, a = e0.a, b = e0.b;
    const [ux, uz] = dir(e0, true);
    for (let k = 0; k < 400; k++) { const q = next(b, e0.nm, ux, uz); if (!q) break; used[q[0].id] = 1; b = q[1]; if (q[0].cls > cls) cls = q[0].cls; }
    for (let k = 0; k < 400; k++) { const q = next(a, e0.nm, -ux, -uz); if (!q) break; used[q[0].id] = 1; a = q[1]; if (q[0].cls > cls) cls = q[0].cls; }
    const A = N[a], B = N[b], len = Math.hypot(B.x - A.x, B.z - A.z); if (len < 30) continue;
    const r = { nm: D.names[e0.nm], ax: A.x, az: A.z, bx: B.x, bz: B.z, len, cls };
    runs.push(r); grid.insert(r, Math.min(A.x, B.x), Math.min(A.z, B.z), Math.max(A.x, B.x), Math.max(A.z, B.z));
  }
  NAMES.runGrid = grid; return NAMES.runs = runs;
}
// the part of a line on screen (Liang-Barsky), or null
function nmClip(ax, ay, bx, by, w, h) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax], [dx, w - ax], [-dy, ay], [dy, h - ay]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
}
// s: device pixels per metre, (tx, ty): where the world origin is on the canvas, u: device pixels per CSS pixel
function bmNames(g, s, tx, ty, w, h, u) {
  if (!NAMES.places) return;
  const ppm = s / u, placed = [];
  const fits = (x0, y0, x1, y1) => { for (const r of placed) if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return false; placed.push([x0, y0, x1, y1]); return true; };
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  // suburbs: always, a little bigger as you zoom in, fainter once the streets are named
  const fs = Math.round(clamp(9.5 + ppm * 9, 10, 15) * u), street = ppm > 0.28;
  g.font = `800 ${fs}px system-ui, sans-serif`;
  for (const p of NAMES.places) {
    if (p.k === 'neighbourhood' && ppm < 0.12) continue;
    const x = p.x * s + tx, y = p.z * s + ty; if (x < -120 * u || y < -30 * u || x > w + 120 * u || y > h + 30 * u) continue;
    const t = p.n.toUpperCase(), tw = g.measureText(t).width;
    if (!fits(x - tw / 2 - 6 * u, y - fs * 0.75, x + tw / 2 + 6 * u, y + fs * 0.75)) continue;
    g.lineWidth = 3.5 * u; g.strokeStyle = 'rgba(10,12,16,.8)'; g.strokeText(t, x, y);
    g.fillStyle = street ? 'rgba(238,241,245,.62)' : 'rgba(238,241,245,.9)'; g.fillText(t, x, y);
  }
  // streets: zoomed in, each name once, along its longest stretch that fits the words
  if (street && W.osm && W.edgeGrid) {
    nameRuns();
    const minCls = ppm > 0.75 ? 0 : ppm > 0.42 ? 1 : 2, best = new Map(), m = 24 * u;
    for (const r of NAMES.runGrid.query(-tx / s, -ty / s, (w - tx) / s, (h - ty) / s, [])) {
      if (r.cls < minCls) continue;
      const c = nmClip(r.ax * s + tx, r.az * s + ty, r.bx * s + tx, r.bz * s + ty, w, h); if (!c) continue;
      const L = Math.hypot(c[2] - c[0], c[3] - c[1]) - (c[0] < m || c[2] < m || c[0] > w - m || c[2] > w - m ? m : 0), cur = best.get(r.nm);   // keep clear of the screen edge
      if (!cur || r.cls > cur.cls || (r.cls === cur.cls && L > cur.L)) best.set(r.nm, { L, mx: (c[0] + c[2]) / 2, my: (c[1] + c[3]) / 2, a: Math.atan2(c[3] - c[1], c[2] - c[0]), cls: r.cls });
    }
    const fs2 = Math.round((ppm > 0.8 ? 11.5 : 10.5) * u); g.font = `700 ${fs2}px system-ui, sans-serif`;
    const list = [...best.entries()].sort((a, b) => b[1].cls - a[1].cls || b[1].L - a[1].L);
    let n = 0;
    for (const [nm, q] of list) {
      if (n >= 120) break;
      const tw = g.measureText(nm).width; if (q.L < tw + 14 * u) continue;
      let a = q.a; if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;   // always reads left to right
      const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)), hx = (tw / 2 + 3 * u) * c + fs2 * 0.6 * sn, hy = (tw / 2 + 3 * u) * sn + fs2 * 0.6 * c;
      if (!fits(q.mx - hx, q.my - hy, q.mx + hx, q.my + hy)) continue;
      g.save(); g.translate(q.mx, q.my); g.rotate(a);
      g.lineWidth = 3 * u; g.strokeStyle = 'rgba(14,16,21,.85)'; g.strokeText(nm, 0, 0); g.fillStyle = q.cls >= 4 ? '#ffe3a3' : '#eef1f5'; g.fillText(nm, 0, 0);
      g.restore(); n++;
    }
  }
  g.restore();
}
