// =====================================================================
//  SPAWN MENU: on the big Perth map you pick where to start, from places across the city, the coast and the
//  hills, or anywhere you click on the map. Wasted or busted, you come back to the place you picked. The pause
//  menu opens it again to move somewhere else (not while the police are after you, on a job, or in the air).
// =====================================================================
const SPAWN = { open: false, spots: [], sel: 0, hover: -1, pin: null, cv: null, g: null, view: null, from: '', auto: false, more: 0, home: null, world: null };
// [name, area, what's there, lat, lon]. The hills are the game's own take on the scarp (35h-hills.js), so those
// name a town from its list instead, and the airport is wherever the map put it.
const SPAWN_PERTH = [
  ['Elizabeth Quay', 'City', 'The waterfront by the Bell Tower', -31.9581, 115.8573],
  ['Perth CBD', 'City', 'St Georges Terrace, under the towers', -31.9547, 115.8590],
  ['Northbridge', 'City', 'Bars, clubs and the Cultural Centre', -31.9478, 115.8575],
  ['East Perth', 'City', 'Claisebrook Cove, across from the stadium', -31.9545, 115.8735],
  ['Kings Park', 'City', 'Up on Mount Eliza, above the river', -31.9597, 115.8455],
  ['Mount Lawley', 'Inner suburbs', 'Beaufort Street cafes and bars', -31.9310, 115.8755],
  ['Leederville', 'Inner suburbs', 'Oxford Street', -31.9368, 115.8412],
  ['Subiaco', 'Inner suburbs', 'Rokeby Road', -31.9480, 115.8262],
  ['South Perth', 'Inner suburbs', 'Mends Street, over the water from the city', -31.9738, 115.8540],
  ['Burswood', 'Inner suburbs', 'The stadium and the casino', -31.9580, 115.8920],
  ['Victoria Park', 'Inner suburbs', 'Albany Highway', -31.9768, 115.8985],
  ['Cottesloe Beach', 'Coast and west', 'Norfolk pines and the surf', -31.9940, 115.7530],
  ['Claremont', 'Coast and west', 'Leafy streets by the river', -31.9805, 115.7815],
  ['City Beach', 'Coast and west', 'Long white beach and the dunes', -31.9380, 115.7590],
  ['Scarborough', 'Coast and west', 'The beachfront strip', -31.8945, 115.7578],
  ['Perth Airport', 'East and the hills', 'Terminals 3 and 4, by the runways', 'airport'],
  ['Guildford', 'East and the hills', 'Old town on the Swan', -31.8995, 115.9725],
  ['Kalamunda', 'East and the hills', 'Up the scarp among the trees', 'Kalamunda'],
  ['Mundaring Weir', 'East and the hills', 'The winding road to the dam', 'Mundaring Weir'],
  ['Mundaring', 'East and the hills', 'Great Eastern Highway, top of the hills', 'Mundaring'],
];

// the nearest place a car can start: on a road (no freeway, bridge or tiny stub), in its lane, facing along it.
// Bigger roads win a close call, so you start on the main street rather than a lane behind it.
const _spq = [];
function spawnSnap(x, z) {
  let best = null, bs = 1e18;
  for (let r = 150; !best && r < 7000; r *= 2) {
    W.edgeGrid.query(x - r, z - r, x + r, z + r, _spq);
    for (const e of _spq) {
      if (e.cls > 4 || e.br || e.len < 24) continue;
      const A = W.nodes[e.a], B = W.nodes[e.b], dx = (B.x - A.x) / e.len, dz = (B.z - A.z) / e.len;
      const s = clamp((x - A.x) * dx + (z - A.z) * dz, 9, e.len - 9), px = A.x + dx * s, pz = A.z + dz * s, d = Math.hypot(px - x, pz - z);
      const sc = d - Math.min(e.cls, 3) * 14;
      if (d > r || sc >= bs) continue;
      const lx = px - dz * LO, lz = pz + dx * LO;
      if (W.wmask && maskWater(W.wmask, lx, lz)) continue;
      bs = sc; best = { x: lx, z: lz, h: Math.atan2(dx, dz) };
    }
  }
  return best;
}
// the spots for this map, worked out once per world
function spawnSpots() {
  if (SPAWN.world === W) return SPAWN.spots;
  SPAWN.world = W; SPAWN.spots = []; SPAWN.pin = null; SPAWN.home = null;
  if (W.id !== 'perth' || typeof PERTH_OSM === 'undefined' || !W.edgeGrid) return SPAWN.spots;
  const o = PERTH_OSM.origin;
  for (const [name, area, blurb, a, b] of SPAWN_PERTH) {
    let x, z, pt = null;
    if (a === 'airport') {   // out the front of the domestic terminals, T3 and T4
      if (!W.airport) continue; const T = AIR_TERMS.filter(t => t.k === 'T3' || t.k === 'T4'); if (T.length !== 2) continue;
      x = (T[0].at[0] + T[1].at[0]) / 2; z = (T[0].at[1] + T[1].at[1]) / 2;
    }
    else if (typeof a === 'string') { const h = HILL_PLACES.find(p => p[0] === a); if (!h || !HILL.on) continue; x = h[1]; z = h[2]; }
    else { x = (b - o[1]) * o[3]; z = -(a - o[0]) * o[2]; }
    pt = pt || spawnSnap(x, z); if (!pt) continue;
    SPAWN.spots.push({ name, area, blurb, x, z, pt });
  }
  const last = store.get('havoc.spawn.' + W.id, null);
  if (last && last.pin) { const pt = spawnSnap(last.x, last.z); if (pt) SPAWN.pin = { name: last.name, area: '', blurb: '', x: last.x, z: last.z, pt, pin: true }; }
  const i = last ? SPAWN.spots.findIndex(s => s.name === last.name) : -1;
  SPAWN.sel = SPAWN.pin ? -1 : Math.max(0, i);
  return SPAWN.spots;
}
const spawnCur = () => SPAWN.sel < 0 ? SPAWN.pin : SPAWN.spots[SPAWN.sel];
// the map starts here? (a friend you're joining decides where you go instead)
function spawnWanted() { return spawnSpots().length > 1 && !(typeof FRIENDS !== 'undefined' && FRIENDS.goto) && !SPAWN.auto; }

function openSpawn(from) {
  if (!spawnSpots().length) return false;
  SPAWN.from = from; SPAWN.open = true; SPAWN.hover = -1;
  APP.paused = true; $('#pause').hidden = true; $('#touch').hidden = true; rbxPointer(false);
  SFX.hornSet(false); hornOn = false;
  $('#spawn').hidden = false; $('#spBack').hidden = from !== 'pause';
  $('#spSub').textContent = from === 'pause' ? 'Pick somewhere to go. You get a fresh car there.' : 'Pick a place to start. Tap the map to start anywhere else.';
  spawnList(); spawnFit(); spawnDraw();
  setTimeout(() => { const b = $('#spList .spRow.on') || $('#spList .spRow'); if (b) b.focus({ preventScroll: false }); }, 0);
  return true;
}
function closeSpawn() { SPAWN.open = false; $('#spawn').hidden = true; cancelAnimationFrame(SPAWN.more || 0); }
// Escape or Back: from the pause menu, back to it; at the start, start at the chosen place
function spawnBack() { if (SPAWN.from === 'pause') { closeSpawn(); APP.paused = false; togglePause(true); } else spawnGo(spawnCur()); }

function spawnList() {
  const L = $('#spList'); L.textContent = '';
  let area = null;
  SPAWN.spots.forEach((s, i) => {
    if (s.area !== area) { area = s.area; const h = document.createElement('h3'); h.className = 'spArea'; h.textContent = area; L.append(h); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'spRow' + (i === SPAWN.sel ? ' on' : ''); b.dataset.i = i;
    const t = document.createElement('b'), d = document.createElement('span'); t.textContent = s.name; d.textContent = s.blurb; b.append(t, d);
    b.onclick = () => spawnGo(s);
    b.onmouseenter = b.onfocus = () => { SPAWN.hover = i; spawnDraw(); };
    b.onmouseleave = () => { if (SPAWN.hover === i) { SPAWN.hover = -1; spawnDraw(); } };
    L.append(b);
  });
  spawnGoLabel();
}
function spawnGoLabel() { const c = spawnCur(); $('#spGo').textContent = c ? 'Start at ' + c.name : 'Start'; }

// ---------- the map: the whole city and the hills, every spot a dot ----------
function spawnFit() {
  const cv = SPAWN.cv || (SPAWN.cv = $('#spCv')); SPAWN.g = SPAWN.g || cv.getContext('2d');
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const { pt } of SPAWN.spots) { x0 = Math.min(x0, pt.x); x1 = Math.max(x1, pt.x); z0 = Math.min(z0, pt.z); z1 = Math.max(z1, pt.z); }
  const m = 1600; x0 -= m; x1 += m; z0 -= m; z1 += m;
  const r = cv.parentElement.getBoundingClientRect(), u = Math.min(2, devicePixelRatio || 1), w = Math.max(200, r.width), h = Math.round(innerWidth > 720 ? Math.min(w * 0.56, innerHeight * 0.56, 470) : Math.min(w * 0.62, innerHeight * 0.36));
  cv.style.height = h + 'px'; cv.width = Math.round(w * u); cv.height = Math.round(h * u);
  const s = Math.min(cv.width / (x1 - x0), cv.height / (z1 - z0));
  SPAWN.view = { s, u, tx: cv.width / 2 - (x0 + x1) / 2 * s, ty: cv.height / 2 - (z0 + z1) / 2 * s };
}
function spawnDraw() {
  if (!SPAWN.open || !SPAWN.view) return;
  const cv = SPAWN.cv, g = SPAWN.g, { s, u, tx, ty } = SPAWN.view, w = cv.width, h = cv.height;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = (typeof BM_BG !== 'undefined' && BM_BG[W.id]) || '#1a2119'; g.fillRect(0, 0, w, h);
  g.setTransform(s, 0, 0, s, tx, ty);
  cancelAnimationFrame(SPAWN.more || 0);
  if (W.miniDraw && W.miniDraw(g, -tx / s, -ty / s, (w - tx) / s, (h - ty) / s, s, 3) >= 3) SPAWN.more = requestAnimationFrame(spawnDraw);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const at = p => [p.pt.x * s + tx, p.pt.z * s + ty];
  const label = (x, y, t) => {
    g.font = `700 ${Math.round(13 * u)}px system-ui, sans-serif`; const tw = g.measureText(t).width, pw = tw + 12 * u, ph = 20 * u;
    let lx = x - pw / 2, ly = y - 14 * u - ph; lx = clamp(lx, 2, w - pw - 2); if (ly < 2) ly = y + 14 * u;
    g.fillStyle = 'rgba(12,14,19,.88)'; g.fillRect(lx, ly, pw, ph); g.fillStyle = '#f5f1e8'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, lx + 6 * u, ly + ph / 2);
  };
  const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = '#0c0e13'; g.stroke(); };
  SPAWN.spots.forEach((p, i) => { const [x, y] = at(p); dot(x, y, (i === SPAWN.sel ? 6.5 : 4.5) * u, i === SPAWN.sel ? '#ffb02e' : '#eef1f5'); });
  if (SPAWN.pin) {   // a dropped pin: a teardrop marker
    const [x, y] = at(SPAWN.pin), k = 7 * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x - k, y - k * 1.6); g.arc(x, y - k * 2, k, Math.PI * 0.8, Math.PI * 0.2); g.closePath();
    g.fillStyle = SPAWN.sel < 0 ? '#ffb02e' : '#eef1f5'; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = '#0c0e13'; g.stroke();
  }
  const cur = spawnCur(), hov = SPAWN.hover >= 0 ? SPAWN.spots[SPAWN.hover] : null;
  if (cur) { const [x, y] = at(cur); label(x, cur.pin ? y - 14 * u : y, cur.name); }
  if (hov && hov !== cur) { const [x, y] = at(hov); dot(x, y, 6 * u, '#7fd1ff'); label(x, y, hov.name); }
}
// a tap on the map: a dot picks that place, anywhere else drops a pin on the nearest road
function spawnMapClick(e) {
  const r = SPAWN.cv.getBoundingClientRect(), { s, u, tx, ty } = SPAWN.view, cx = (e.clientX - r.left) * u, cy = (e.clientY - r.top) * u;
  let bi = -1, bd = (16 * u) ** 2;
  SPAWN.spots.forEach((p, i) => { const d = (p.pt.x * s + tx - cx) ** 2 + (p.pt.z * s + ty - cy) ** 2; if (d < bd) { bd = d; bi = i; } });
  if (bi >= 0) SPAWN.sel = bi;
  else {
    const x = (cx - tx) / s, z = (cy - ty) / s, pt = spawnSnap(x, z); if (!pt) return;
    const nm = (typeof streetAt === 'function' && streetAt(pt.x, pt.z, 60)) || '', pl = typeof placeAt === 'function' ? placeAt(pt.x, pt.z) : '';
    SPAWN.pin = { name: nm && pl ? nm + ', ' + pl : nm || pl || 'Dropped pin', area: '', blurb: '', x: pt.x, z: pt.z, pt, pin: true }; SPAWN.sel = -1;
  }
  for (const b of $$('#spList .spRow')) b.classList.toggle('on', +b.dataset.i === SPAWN.sel);
  spawnGoLabel(); spawnDraw();
}

// ---------- going there ----------
function spawnGo(sp) {
  if (!sp) return;
  closeSpawn();
  if (G.plane) { G.plane.pilot = false; G.plane = null; } HERO.chute = null; HERO.chuteDrop = null; HERO.fly = false; HERO.web = null;
  spawnPlayer({ pt: sp.pt });
  if (OSMB.on) osmbStream(0, sp.pt.x, sp.pt.z, 420);   // the buildings you can see from there, before the first frame
  // the traffic and the people round the old spot go, and the new spot fills up
  for (const p of PED.list) if (p.active && !p.isHero && !p.remote && Math.hypot(p.x - sp.pt.x, p.z - sp.pt.z) > 180) { hidePed(p); p.active = false; p.rag = null; p.indoor = null; }
  manageTraffic(0, true); for (let k = 0; k < 120; k++) { PED.spawnT = 0; updatePedsSpawnOnly(); }
  SPAWN.home = sp; if (sp.pin) { SPAWN.pin = sp; SPAWN.sel = -1; } else SPAWN.sel = Math.max(0, SPAWN.spots.indexOf(sp));
  store.set('havoc.spawn.' + W.id, sp.pin ? { name: sp.name, pin: 1, x: sp.x, z: sp.z } : { name: sp.name });
  APP.paused = false; $('#touch').hidden = !APP.touch; rbxPointer(true);
  feed(SPAWN.from === 'pause' ? `Moved to ${sp.name}` : `Starting at ${sp.name}`, 'green');
}
// where you come back after being wasted or busted: the place you picked
function spawnHome() { return SPAWN.world === W && SPAWN.home ? { pt: SPAWN.home.pt } : null; }
// from the pause menu
function spawnFromPause() {
  if (wanted.stars > 0) { feed('Lose the police first', 'red'); return; }
  if (MIS.active) { feed('Finish or abandon the job first', 'red'); return; }
  if (G.plane && !G.plane.ground) { feed('Land the plane first', 'red'); return; }
  if (G.down) return;
  if (G.plane) leavePlane();
  openSpawn('pause');
}
function initSpawn() {
  $('#spCv').addEventListener('click', spawnMapClick);
  $('#spGo').onclick = () => spawnGo(spawnCur());
  $('#spBack').onclick = spawnBack;
  $('#spRandom').onclick = () => { const L = SPAWN.spots; if (L.length) spawnGo(L[Math.floor(Math.random() * L.length)]); };
  $('#pSpawn').onclick = spawnFromPause;
  window.addEventListener('resize', () => { if (SPAWN.open) { spawnFit(); spawnDraw(); } });
}
// keys while the menu is open: arrows move through the list, Enter picks, Escape goes back
function spawnKey(e) {
  if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) spawnBack(); return; }
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
    e.preventDefault();
    const rows = $$('#spList .spRow'), i = rows.indexOf(document.activeElement), n = i < 0 ? 0 : clamp(i + (e.code === 'ArrowDown' ? 1 : -1), 0, rows.length - 1);
    if (rows[n]) rows[n].focus();
  }
}
