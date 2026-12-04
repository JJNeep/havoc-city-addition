// =====================================================================
//  THE BEACH: umbrellas, towels and beachgoers on Perth's real beaches (the sand comes from the map data),
//  busiest at Cottesloe, which also gets its pylon off the beach, the red and yellow flags and a lifeguard
//  tower. People sunbake, sit and look at the water, wander along the sand and swim in the shallows; they
//  scatter when trouble starts, and the umbrellas go flying if you drive through them.
// =====================================================================
const BEACH_COLS = ['#e8433a', '#f2b632', '#2f8fd8', '#36b37e', '#f07aa8', '#ffffff', '#7a5cd6', '#ff8a1e', '#1fb5b0'];
const SWIM_COLS = ['#e8433a', '#1d3f8f', '#f2b632', '#111317', '#2f8fd8', '#f07aa8', '#36b37e', '#ff8a1e', '#ffffff'];
const BEACH = { polys: [], t: 0, frac: 1, dirty: true, PED_CAP: 26, CAP: 150, grp: null, pole: null, umb: null, towel: null, esky: null, umbs: [], main: null };
// a repeatable dice roll, so the same beach always has its umbrellas in the same places
function beachRng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function beachIn(g, x, z) {
  const P = g.pts, n = P.length / 2; let c = false;
  for (let i = 0, j = n - 1; i < n; j = i++) { const xi = P[i * 2], zi = P[i * 2 + 1], xj = P[j * 2], zj = P[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
  return c;
}
function beachArea(g) { const P = g.pts, n = P.length / 2; let A = 0; for (let i = 0, j = n - 1; i < n; j = i++) A += P[j * 2] * P[i * 2 + 1] - P[i * 2] * P[j * 2 + 1]; return Math.abs(A / 2); }
function beachPoint(B, r) {
  const g = B.g;
  for (let t = 0; t < 14; t++) { const x = lerp(g.x0, g.x1, r()), z = lerp(g.z0, g.z1, r()); if (beachIn(g, x, z) && !waterAt(x, z)) return [x, z]; }
  return null;
}
function setupBeach() {
  for (const B of BEACH.polys) if (B.spots) for (const s of B.spots) s.ped = null;
  if (BEACH.grp) { scene.remove(BEACH.grp); BEACH.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  BEACH.polys = []; BEACH.grp = null; BEACH.main = null; BEACH.allUmb = false; BEACH.umbs = []; BEACH.dirty = true; BEACH.t = 0;
  if (!W.osm || !W.osm.G) return;
  const pyl = W.osm.poi.find(p => p.n === 'Cottesloe Pylon'), cx = pyl ? pyl.x : -10186, cz = pyl ? pyl.z : 4752;
  W.osm.G.forEach((g, i) => {
    if (g.k !== 3) return;
    const A = beachArea(g); if (A < 500) return;
    const mx = (g.x0 + g.x1) / 2, mz = (g.z0 + g.z1) / 2, cott = Math.hypot(mx - cx, mz - cz) < 520;
    BEACH.polys.push({ g, i, A, cx: mx, cz: mz, cott, spots: null, on: false, sea: 0 });
  });
  const grp = BEACH.grp = new THREE.Group(); scene.add(grp);
  // umbrellas (a pole and a coloured canopy), towels, eskies
  const pole = new THREE.CylinderGeometry(0.035, 0.035, 2.3, 5); pole.translate(0, 1.15, 0);
  const umb = new THREE.ConeGeometry(1.25, 0.45, 10, 1, true); umb.translate(0, 2.2, 0);
  const towel = new THREE.BoxGeometry(0.95, 0.025, 1.85); towel.translate(0, 0.015, 0);
  const esky = mergeGeos([boxG(0.6, 0.36, 0.38, 0, 0.18, 0, C('#2f6fd8')), boxG(0.62, 0.07, 0.4, 0, 0.39, 0, C('#f4f4f2'))]);
  const mk = (geo, mat, n, col) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; if (col) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); grp.add(m); return m; };
  BEACH.pole = mk(pole, new THREE.MeshStandardMaterial({ color: C('#e9ecef'), roughness: 0.4, metalness: 0.5 }), BEACH.CAP);
  BEACH.umb = mk(umb, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), BEACH.CAP, true); BEACH.umb.castShadow = true;
  BEACH.towel = mk(towel, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), BEACH.CAP * 2, true);
  BEACH.esky = mk(esky, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), BEACH.CAP);
  if (pyl) beachCottesloe(pyl);
}
// Cottesloe's own bits: the pylon off the beach, the flags and the lifeguard tower between them
function beachCottesloe(pyl) {
  const geo = [], conc = C('#8d877c');
  const base = new THREE.CylinderGeometry(2.1, 2.6, 2.2, 6); base.translate(pyl.x, -0.6, pyl.z); geo.push(colorize(base, conc));
  const col = new THREE.CylinderGeometry(0.75, 1.55, 9.5, 4); col.rotateY(Math.PI / 4); col.translate(pyl.x, 5.2, pyl.z); geo.push(colorize(col, conc));
  geo.push(boxG(1.5, 0.45, 1.5, pyl.x, 10.15, pyl.z, C('#7d776d')));
  // the main beach: the sand nearest the pylon
  let M = null, bd = 1e9; for (const B of BEACH.polys) { if (!B.cott) continue; const d = Math.hypot(B.cx - pyl.x, B.cz - pyl.z); if (d < bd) { bd = d; M = B; } }
  if (M) {
    beachSea(M); BEACH.main = M;
    // walk from the middle of the sand towards the water to find the shoreline
    const sx = Math.sin(M.sea), sz = Math.cos(M.sea); let wx = M.cx, wz = M.cz;
    for (let k = 0; k < 120; k++) { if (waterAt(wx + sx, wz + sz)) break; wx += sx; wz += sz; }
    const ax = sz, az = -sx, fx = wx - sx * 7, fz = wz - sz * 7;
    for (const side of [-1, 1]) {
      const x = fx + ax * side * 22, z = fz + az * side * 22, y = heightAt(x, z);
      geo.push(boxG(0.08, 4.2, 0.08, x, y + 2.1, z, C('#dcdfe3')));
      const fl = boxG(1.3, 0.42, 0.03, 0, 0, 0, C('#d8261c')), fl2 = boxG(1.3, 0.42, 0.03, 0, -0.42, 0, C('#f2c12e'));
      for (const f of [fl, fl2]) { f.rotateY(M.sea); f.translate(x + ax * 0.68, y + 3.85, z + az * 0.68); geo.push(f); }
    }
    // the lifeguard tower: legs, a deck, a yellow hut with a red roof
    const tx = fx - sx * 9, tz = fz - sz * 9, ty = heightAt(tx, tz), yel = C('#f2c12e'), red = C('#c8321e'), wood = C('#c9b08a');
    for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) geo.push(boxG(0.16, 2.4, 0.16, tx + lx, ty + 1.2, tz + lz, wood));
    geo.push(boxG(3, 0.16, 3, tx, ty + 2.45, tz, wood));
    const hut = boxG(2.3, 1.7, 2.3, 0, 0, 0, yel), roof = boxG(2.7, 0.2, 2.7, 0, 0.95, 0, red), win = boxG(1.6, 0.6, 0.04, 0, 0.25, 1.17, C('#2a3440'));
    for (const g of [hut, roof, win]) { g.rotateY(M.sea); g.translate(tx, ty + 3.4, tz); geo.push(g); }
    BEACH.tower = { x: tx, z: tz };
  }
  const m = new THREE.Mesh(mergeGeos(geo), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); m.castShadow = true; m.receiveShadow = true;
  BEACH.grp.add(m);
}
// which way the water is from the middle of a beach
function beachSea(B) {
  if (B.seaOk) return; B.seaOk = true;
  // the middle of the sand itself (a curved beach's box can have its middle out in the water)
  const r = beachRng(B.i * 31 + 7); let sx = 0, sz = 0, n = 0;
  for (let k = 0; k < 40; k++) { const p = beachPoint(B, r); if (p) { sx += p[0]; sz += p[1]; n++; } }
  if (n) { const mx = sx / n, mz = sz / n; if (beachIn(B.g, mx, mz) && !waterAt(mx, mz)) { B.cx = mx; B.cz = mz; } else { const p = beachPoint(B, r); if (p) { B.cx = p[0]; B.cz = p[1]; } } }
  // then which way the water mostly is: add up the directions of the wet samples round about
  let vx = 0, vz = 0;
  for (const R of [30, 60, 100, 150]) for (let k = 0; k < 24; k++) { const a = k / 24 * TAU, x = B.cx + Math.sin(a) * R, z = B.cz + Math.cos(a) * R; if (waterAt(x, z)) { vx += Math.sin(a) / R; vz += Math.cos(a) / R; } }
  B.sea = vx || vz ? Math.atan2(vx, vz) : 0;
}
// a beach's spots: who's where, under what
function beachSpots(B) {
  beachSea(B);
  const r = beachRng(B.i * 7919 + 13), n = Math.round(Math.min(B.cott ? 64 : 22, B.A / (B.cott ? 230 : 1500))), out = [];
  for (let t = 0; t < n * 8 && out.length < n; t++) {
    const pt = beachPoint(B, r); if (!pt) continue; const [x, z] = pt;
    if (out.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 20)) continue;
    const q = r(), kind = q < 0.3 ? 'umb' : q < 0.58 ? 'towel' : q < 0.7 ? 'sit' : q < 0.8 ? 'stand' : q < 0.9 ? 'stroll' : 'swim';
    const h = B.sea + (r() - 0.5) * 0.7, s = { B, x, z, y: heightAt(x, z), kind, h, col: BEACH_COLS[(r() * BEACH_COLS.length) | 0], ucol: BEACH_COLS[(r() * BEACH_COLS.length) | 0], r: r(), r2: r(), esky: r() < 0.35, tilt: (r() - 0.5) * 0.22, ped: null, gone: false, down: 0 };
    // the towel: beside the umbrella, or right here
    s.tx = kind === 'umb' ? x + Math.cos(h) * 0.95 : x; s.tz = kind === 'umb' ? z - Math.sin(h) * 0.95 : z;
    if (kind === 'swim') {   // out past the shoreline, in the shallows
      const sx = Math.sin(B.sea), sz = Math.cos(B.sea); let wx = x, wz = z, k = 0;
      for (; k < 90; k++) { if (waterAt(wx, wz)) break; wx += sx * 2; wz += sz * 2; }
      const extra = 3 + r() * 10; wx += sx * extra; wz += sz * extra;
      if (k < 90 && waterAt(wx, wz)) { s.wx = wx; s.wz = wz; } else s.kind = 'stand';
    }
    out.push(s);
  }
  B.spots = out;
}
const _bq = new THREE.Quaternion(), _be = new THREE.Euler();
function beachDraw() {
  if (!BEACH.grp) return;
  let nu = 0, nt = 0, ne = 0; BEACH.umbs.length = 0; _s.set(1, 1, 1);
  for (const B of BEACH.polys) {
    if (!B.on || !B.spots) continue;
    for (const s of B.spots) {
      if ((s.r >= BEACH.frac && !(BEACH.allUmb && s.kind === 'umb')) || s.kind === 'stand' || s.kind === 'stroll' || s.kind === 'swim') continue;
      if (nt < BEACH.CAP * 2) { _be.set(0, s.h, 0); _q.setFromEuler(_be); _v1.set(s.tx, heightAt(s.tx, s.tz), s.tz); _s.set(1, 1, 1); _m.compose(_v1, _q, _s); BEACH.towel.setMatrixAt(nt, _m); _c1.set(s.col).multiplyScalar(0.78); BEACH.towel.setColorAt(nt, _c1); nt++; }
      if (s.kind !== 'umb' || nu >= BEACH.CAP) continue;
      // standing, or knocked flat on the sand
      if (s.down) _be.set(1.3, s.h + s.down, 0, 'YXZ'); else _be.set(s.tilt, s.h, 0, 'YXZ');
      _q.setFromEuler(_be); _v1.set(s.x, s.y + (s.down ? 0.25 : 0), s.z); _m.compose(_v1, _q, _s);
      BEACH.pole.setMatrixAt(nu, _m); BEACH.umb.setMatrixAt(nu, _m); _c1.set(s.ucol).multiplyScalar(0.78); BEACH.umb.setColorAt(nu, _c1); nu++;
      if (!s.down) BEACH.umbs.push(s);
      if (s.esky && ne < BEACH.CAP) { const ex = s.x - Math.cos(s.h) * 0.7, ez = s.z + Math.sin(s.h) * 0.7; _be.set(0, s.h + 0.4, 0); _q.setFromEuler(_be); _v1.set(ex, heightAt(ex, ez), ez); _m.compose(_v1, _q, _s); BEACH.esky.setMatrixAt(ne++, _m); }
    }
  }
  BEACH.pole.count = BEACH.umb.count = nu; BEACH.towel.count = nt; BEACH.esky.count = ne;
  for (const m of [BEACH.pole, BEACH.umb, BEACH.towel, BEACH.esky]) m.instanceMatrix.needsUpdate = true;
  BEACH.umb.instanceColor.needsUpdate = true; BEACH.towel.instanceColor.needsUpdate = true;
}
// bathers: bare skin or a rashie on top, bright boardies or togs below
function beachColors(p, swim) {
  const s = p.slot, M = PED.mesh, skin = C(pick(SKIN)), top = Math.random() < 0.5 ? skin : C(pick(SWIM_COLS)), bot = C(pick(SWIM_COLS));
  M.head.setColorAt(s, skin); M.hair.setColorAt(s, C(pick(HAIR))); M.torso.setColorAt(s, top);
  M.ua.setColorAt(s * 2, top); M.ua.setColorAt(s * 2 + 1, top); M.la.setColorAt(s * 2, skin); M.la.setColorAt(s * 2 + 1, skin);
  M.ul.setColorAt(s * 2, bot); M.ul.setColorAt(s * 2 + 1, bot); M.ll.setColorAt(s * 2, skin); M.ll.setColorAt(s * 2 + 1, skin);
  for (const k in M) M[k].instanceColor.needsUpdate = true;
}
function beachSpawn(s) {
  const sw = s.kind === 'swim', x = sw ? s.wx : s.kind === 'stand' || s.kind === 'stroll' ? s.x : s.tx, z = sw ? s.wz : s.kind === 'stand' || s.kind === 'stroll' ? s.z : s.tz;
  const p = spawnPedAt(x, z, 'civ'); if (!p) return false;
  p.beach = s; s.ped = p; p.state = 'idle'; p.sp = 0; p.panicCd = 0;
  p.bmode = s.kind === 'umb' ? (s.r2 < 0.6 ? 'lie' : 'sit') : s.kind === 'towel' ? 'lie' : s.kind;
  if (p.bmode === 'lie') { p.h = s.h + Math.PI; }   // head up the beach, feet to the water
  else if (p.bmode === 'sit') { p.h = s.h; p.x -= Math.sin(s.h) * 0.3; p.z -= Math.cos(s.h) * 0.3; }
  else p.h = s.h + rand(-1, 1);
  p.y = sw ? SWIM_Y : heightAt(p.x, p.z); p.bT = rand(2, 8); p.bh = p.h;
  if (Math.random() < 0.85) beachColors(p, sw);
  return true;
}
function beachFree(s) {
  const p = s.ped; s.ped = null; if (!p) return;
  if (p.active && p.beach === s) { p.beach = null; if (!p.rag) { hidePed(p); p.active = false; } }
}
function updateBeach(dt) {
  if (!BEACH.polys.length) return;
  const F = PF(); if (!F) return;
  BEACH.t -= dt;
  if (BEACH.t <= 0) {
    BEACH.t = 0.5;
    // how busy: full in the day, a few at dawn and dusk, hardly anyone at night or in the rain
    const u = ENV.u, day = u > SUNRISE + 0.05 && u < SUNSET - 0.05 ? 1 : u > SUNRISE && u < SUNSET ? 0.45 : 0.12;
    const frac = Math.round(day * (1 - 0.8 * clamp((ENV.w.rain || 0) * 1.5, 0, 1)) * 20) / 20;
    if (frac !== BEACH.frac) { BEACH.frac = frac; BEACH.dirty = true; }
    for (const B of BEACH.polys) {
      const d = Math.hypot(Math.max(B.g.x0 - F.x, 0, F.x - B.g.x1), Math.max(B.g.z0 - F.z, 0, F.z - B.g.z1));
      if (!B.on && d < 260) { if (!B.spots) beachSpots(B); B.on = true; BEACH.dirty = true; }
      else if (B.on && d > 330) { B.on = false; BEACH.dirty = true; for (const s of B.spots) { beachFree(s); s.gone = false; s.down = 0; } }
    }
    // people: fill the spots close by, let go of the ones far away
    let n = 0;
    for (const B of BEACH.polys) if (B.on) for (const s of B.spots) {
      const p = s.ped; if (!p) continue;
      if (!p.active || p.beach !== s) { s.ped = null; s.gone = true; continue; }
      if (p.rag) { p.beach = null; s.ped = null; s.gone = true; continue; }   // knocked flying: not a beachgoer any more
      n++;
    }
    for (const B of BEACH.polys) if (B.on) for (const s of B.spots) {
      const d2 = (s.x - F.x) ** 2 + (s.z - F.z) ** 2;
      if (s.ped && (d2 > 175 * 175 || s.r >= BEACH.frac)) { beachFree(s); n--; }
      else if (!s.ped && !s.gone && s.r < BEACH.frac && d2 < 140 * 140 && n < BEACH.PED_CAP && beachSpawn(s)) n++;
    }
  }
  // drive through the umbrellas and they go flying
  const V = G.player;
  if (V && BEACH.umbs.length && Math.abs(V.speed || 0) > 3) for (const s of BEACH.umbs) {
    if ((s.x - V.x) ** 2 + (s.z - V.z) ** 2 > 2.6) continue;
    s.down = rand(-0.6, 0.6); BEACH.dirty = true; G.stats.props++; SFX.clank(0.35); jobBrolly(s.x, s.z);
    if (s.ped && s.ped.active && !s.ped.rag) panic(s.ped, V.x, V.z, 4);
  }
  if (BEACH.dirty) { BEACH.dirty = false; beachDraw(); }
}
// ---------- beachgoers' behaviour (50-peds.js calls this for anyone with p.beach) ----------
function beachAI(p, dt) {
  const s = p.beach; p.panicCd -= dt;
  if (p.state === 'flee') {
    if (p.bmode === 'swim') {   // swim away from the trouble, as long as it's still water
      const nx = p.x + p.fx * 1.4 * dt, nz = p.z + p.fz * 1.4 * dt; if (waterAt(nx, nz)) { p.x = nx; p.z = nz; p.h = Math.atan2(p.fx, p.fz); }
      p.fleeT -= dt; if (p.fleeT <= 0) p.state = 'idle'; p.phase += dt * 6; return true;
    }
    p.beach = null; if (s) { s.ped = null; s.gone = true; } p.y = heightAt(p.x, p.z); return false;   // up and running: the usual fleeing takes over
  }
  const P = G.player;
  if (P && p.bmode !== 'swim' && p.panicCd <= 0) {
    const dx = p.x - P.x, dz = p.z - P.z; if (dx * dx + dz * dz < 196 && P.speed > 7 && (dx * P.vx + dz * P.vz) > 0) { p.panicCd = 1; panic(p, P.x, P.z, rand(3, 5)); return false; }
  }
  if (p.bmode === 'swim') { p.sp = 0; p.y = SWIM_Y - 0.15 + Math.sin(GT * 1.7 + p.slot) * 0.07; p.phase += dt * 3; p.h += Math.sin(GT * 0.3 + p.slot) * dt * 0.25; return true; }
  if (p.bmode === 'stroll') {
    if (p.state === 'goto') {
      const dx = p.tx - p.x, dz = p.tz - p.z; if (dx * dx + dz * dz < 1) { p.state = 'idle'; p.bT = rand(2, 7); }
      else { const ox = p.x, oz = p.z; pedMove(p, Math.atan2(dx, dz), p.walk * 0.85, dt, false); if (Math.abs(p.x - ox) + Math.abs(p.z - oz) < 1e-4) { p.state = 'idle'; p.bT = 1; } return true; }
    }
    pedMove(p, p.h, 0, dt, false); p.bT -= dt;
    if (p.bT <= 0) { const pt = s && beachPoint(s.B, Math.random); if (pt && Math.hypot(pt[0] - p.x, pt[1] - p.z) < 70) { p.state = 'goto'; p.tx = pt[0]; p.tz = pt[1]; } else p.bT = 2; }
    return true;
  }
  if (p.bmode === 'stand') {
    p.sp = 0; p.bT -= dt; if (p.bT <= 0) { p.bT = rand(4, 10); p.bh = (s ? s.h : p.h) + rand(-1.3, 1.3); }
    p.h = lerpA(p.h, p.bh, damp(2, dt)); return true;
  }
  p.sp = 0; return true;   // lying or sitting on the towel
}
// poses, in the person's own frame (z forward / towards the head when lying); same 15 points as poseWalk
const BEACH_LIE = [[0, 0.14, 0.95], [0, 0.13, 0.74], [-0.21, 0.12, 0.66], [0.21, 0.12, 0.66], [-0.27, 0.1, 0.38], [0.27, 0.1, 0.38], [-0.29, 0.08, 0.1], [0.29, 0.08, 0.1],
  [0, 0.12, 0], [-0.1, 0.11, -0.02], [0.1, 0.11, -0.02], [-0.12, 0.1, -0.44], [0.12, 0.1, -0.44], [-0.13, 0.08, -0.88], [0.13, 0.08, -0.88]];
const BEACH_SIT = [[0, 0.88, -0.12], [0, 0.68, -0.14], [0.21, 0.63, -0.14], [-0.21, 0.63, -0.14], [0.26, 0.38, -0.3], [-0.26, 0.38, -0.3], [0.27, 0.1, -0.42], [-0.27, 0.1, -0.42],
  [0, 0.14, 0], [0.1, 0.13, 0.02], [-0.1, 0.13, 0.02], [0.12, 0.38, 0.36], [-0.12, 0.38, 0.36], [0.13, 0.06, 0.72], [-0.13, 0.06, 0.72]];
function beachPose(p) {
  const m = p.bmode; if (m !== 'lie' && m !== 'sit' && m !== 'swim') return;
  const P = p.pts, c = Math.cos(p.h), sn = Math.sin(p.h), sc = p.scale;
  if (m === 'swim') {   // treading water: arms sculling out to the sides
    const w = Math.sin(p.phase) * 0.12;
    const L = [[0, 1.72, 0.02], [0, 1.5, 0], [0.21, 1.45, 0], [-0.21, 1.45, 0], [0.46, 1.36, w], [-0.46, 1.36, -w], [0.7, 1.33, w * 2], [-0.7, 1.33, -w * 2],
      [0, 0.96, -0.04], [0.1, 0.94, -0.04], [-0.1, 0.94, -0.04], [0.13, 0.55, 0.12 + w], [-0.13, 0.55, 0.12 - w], [0.13, 0.15, -0.05], [-0.13, 0.15, -0.05]];
    for (let i = 0; i < 15; i++) { const [lx, ly, lz] = L[i]; P[i * 3] = p.x + (lx * c + lz * sn) * sc; P[i * 3 + 1] = p.y + ly * sc; P[i * 3 + 2] = p.z + (-lx * sn + lz * c) * sc; }
    return;
  }
  const L = m === 'lie' ? BEACH_LIE : BEACH_SIT, br = Math.sin(GT * 1.3 + p.slot) * 0.008;
  for (let i = 0; i < 15; i++) { const [lx, ly, lz] = L[i]; P[i * 3] = p.x + (lx * c + lz * sn) * sc; P[i * 3 + 1] = p.y + ly * sc + (i >= 1 && i <= 3 ? br : 0); P[i * 3 + 2] = p.z + (-lx * sn + lz * c) * sc; }
}
function beachBigMap(badge) {
  const M = BEACH.main; if (!M) return;
  badge(M.cx, M.cz, '⛱', '#f2b632', { t: 'beach' });
}
function beachInfo() {
  return { k: 'Beach', title: 'Cottesloe Beach', text: 'Perth’s favourite beach: umbrellas and towels all along the sand, swimmers between the red and yellow flags, the lifeguard tower, and the old pylon off the beach. Busiest on a sunny day.', meta: ['Marine Parade, Cottesloe'] };
}
