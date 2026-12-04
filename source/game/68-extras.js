// =====================================================================
//  EXTRAS: shop customers who hit the floor, the jet's cannon, the
//  secret pug, web-swinging, and hijacking + flying the helicopter
// =====================================================================

// ---------- customers browsing in walk-in stores ----------
const CUST_N = { gas: 2, gun: 1, jewel: 2, disguise: 2, bank: 3, dealer: 1 };
function storeFreePoint(st) {
  for (let k = 0; k < 12; k++) {
    const x = lerp(st.ix0 + 0.8, st.ix1 - 0.8, Math.random()), z = lerp(st.iz0 + 0.8, st.iz1 - 0.8, Math.random());
    if (!pointBlocked(x, z) && (!st.kx || Math.hypot(x - st.kx, z - st.kz) > 2)) return [x, z];
  }
  return null;
}
function updateCustomers(dt) {
  const F = PF(); if (!F) return;
  for (const st of SHOP.list) {
    const d = Math.hypot(st.cx - F.x, st.cz - F.z);
    if (st.cust && (d > 120 || st.wrecked)) { for (const p of st.cust) if (p.active && p.customer === st && !p.rag) { hidePed(p); p.active = false; p.customer = null; } st.cust = null; continue; }
    if (!st.cust && d < 75 && !st.wrecked && st.ix0 !== undefined) {
      st.cust = [];
      for (let k = 0; k < (CUST_N[st.kind] || 1); k++) { const pt = storeFreePoint(st); if (!pt) continue; const p = spawnPedAt(pt[0], pt[1], 'civ'); if (!p) continue; p.customer = st; p.state = 'idle'; p.browseT = rand(1, 5); p.h = Math.random() * TAU; st.cust.push(p); }
    }
    if (!st.cust) continue;
    // a gun out inside, a hold-up, smashed glass or gunfire: everybody down
    const inside = SHOP.inside === st && G.onFoot;
    if ((inside && gunsOn() && ARMS.cur > 0) || st.rob > 0 || st.cowerT > GT || (inside && GT - ARMS.lastShot < 1)) {
      if (!(st.panicT > GT)) { const p = st.cust.find(p => p.active && !p.rag && !p.dead); if (p) { SFX.last.scream = 0; SFX.scream(p.x, p.z); } }
      st.panicT = GT + 10;
    }
  }
}
function customerAI(p, dt) {
  const st = p.customer;
  if (!st || st.wrecked) { p.customer = null; p.state = 'walk'; p.prone = false; return; }
  if (st.panicT > GT) { p.prone = true; p.sp = 0; return; }
  p.prone = false;
  if (p.state === 'goto') {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.5) { p.state = 'idle'; p.browseT = rand(st.rest ? st.rest[0] : 2, st.rest ? st.rest[1] : 6); } else { pedMove(p, Math.atan2(dx, dz), st.speed || 1.1, dt, !!st.speed); return; }
  }
  p.browseT -= dt; pedMove(p, p.h, 0, dt, false);
  if (p.browseT <= 0) { const pt = storeFreePoint(st); if (pt) { p.state = 'goto'; p.tx = pt[0]; p.tz = pt[1]; } else p.browseT = 2; }
}
// lying face down with hands on the back of the head
const PRONE = [[0, 0.2, 0.95], [0, 0.18, 0.72], [0.21, 0.18, 0.62], [-0.21, 0.18, 0.62], [0.33, 0.24, 0.84], [-0.33, 0.24, 0.84], [0.08, 0.33, 0.93], [-0.08, 0.33, 0.93],
  [0, 0.15, 0], [0.1, 0.15, -0.02], [-0.1, 0.15, -0.02], [0.12, 0.1, -0.44], [-0.12, 0.1, -0.44], [0.13, 0.12, -0.88], [-0.13, 0.12, -0.88]];
function customerPose(p) {
  if (!p.prone) return;
  const P = p.pts, c = Math.cos(p.h), sn = Math.sin(p.h), s = p.scale, shake = Math.sin(GT * 23 + p.slot) * 0.01;
  for (let i = 0; i < 15; i++) { const [lx, ly, lz] = PRONE[i]; P[i * 3] = p.x + (lx * c + lz * sn) * s; P[i * 3 + 1] = p.y + ly * s + (i >= 4 && i <= 7 ? shake : 0); P[i * 3 + 2] = p.z + (-lx * sn + lz * c) * s; }
}

// ---------- the jet (and the chopper) have a cannon ----------
const PLANE_GUN = { id: 'smg', name: 'Cannon', dmg: 26, range: 240, force: 7, pellets: 1 };
let planeGunT = 0;
function updatePlaneGun(dt) {
  planeGunT -= dt;
  const pl = G.plane; if (!pl || pl.wreck || pl.dead || G.down || !gunsOn() || (pl.type !== 'stinger' && pl.type !== 'heli' && pl.type !== 'hornet')) return;
  const fire = KEYS.KeyQ || ARMS.mouse.btn || TOUCH.horn;
  if (!fire || planeGunT > 0 || weaponsBanned()) return;
  planeGunT = 0.075;
  const cy = Math.cos(pl.yaw), sy = Math.sin(pl.yaw), cp = Math.cos(pl.pitch), sp = Math.sin(pl.pitch), side = (Math.random() < 0.5 ? -1 : 1);
  const hk = pl.def.kind === 'heli', f = { x: sy * cp, y: sp - (hk ? 0.12 : 0), z: cy * cp }, r = { x: -cy, z: sy };
  const nose = pl.type === 'hornet' ? 4.2 : hk ? 2.6 : 5.2, o = { x: pl.x + f.x * nose + r.x * side * (pl.type === 'hornet' ? 0.15 : 0.9), y: pl.y + (pl.type === 'hornet' ? 0.9 : hk ? 0.6 : 1.5) + f.y * nose, z: pl.z + f.z * nose + r.z * side * (pl.type === 'hornet' ? 0.15 : 0.9) };
  const d = { x: f.x + rand(-0.012, 0.012), y: f.y + rand(-0.012, 0.012), z: f.z + rand(-0.012, 0.012) }, l = Math.hypot(d.x, d.y, d.z); d.x /= l; d.y /= l; d.z /= l;
  applyShot(o, d, PLANE_GUN, true, null, true);
  G.flashes.push({ x: o.x, y: o.y, z: o.z, t: 0.05, s: 2.2 });
  SFX.gun('smg', 0.55); ARMS.lastShot = GT;
  if (GT - ARMS.lastHeat > 2) { ARMS.lastHeat = GT; addHeat(0.15, 0, false); }
}

// ---------- the secret pug ----------
const PUG_SITES = { base: [-470, 160], neon: [-58, -14], sand: [270, 150], perth: [-500, 150], perthlegacy: [-300, -20], nyc: [-120, 248] };
const PUG = { obj: null, rain: [], geo: null, mat: null, found: false, squish: 0 };
function buildPug(sc) {
  const g = new THREE.Group(), M = (c, r) => new THREE.MeshStandardMaterial({ color: C(c), roughness: r == null ? 0.95 : r });
  const fur = M('#e9d6b3'), brown = M('#7a4a26'), dark = M('#2a1a12'), white = M('#f6f3ec', 0.6), pink = M('#ef6a86', 0.7);
  const sph = (r, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m); o.position.set(x, y, z); o.scale.set(sx || 1, sy || 1, sz || 1); o.castShadow = true; g.add(o); return o; };
  sph(1, fur, 0, 1.05, 0, 1.0, 1.12, 0.92);
  for (const s of [-1, 1]) { const ear = sph(0.32, brown, s * 0.78, 1.95, 0.05, 1.1, 0.75, 0.45); ear.rotation.z = s * 0.7; }
  sph(0.62, brown, 0, 1.38, 0.62, 1.15, 0.62, 0.32);                       // brown face patch
  for (const s of [-1, 1]) { sph(0.2, white, s * 0.3, 1.5, 0.83, 1, 1, 0.5); sph(0.1, dark, s * 0.3, 1.5, 0.92, 1, 1, 0.5); sph(0.035, white, s * 0.3 + 0.03, 1.54, 0.97); }
  sph(0.12, dark, 0, 1.3, 0.93, 1.3, 0.8, 0.6);                             // nose
  sph(0.11, pink, 0.02, 1.05, 0.86, 0.9, 1.3, 0.35);                        // tongue out
  for (const s of [-1, 1]) for (const [dx, dy, r] of [[0, 0, 0.11], [-0.12, 0.13, 0.045], [0, 0.17, 0.045], [0.12, 0.13, 0.045]]) sph(r, brown, s * 0.45 + dx, 0.32 + dy, 0.83, 1, 1, 0.35);   // paw prints
  g.scale.setScalar(sc); return g;
}
function initPug() {
  if (PUG.obj) { scene.remove(PUG.obj); PUG.obj = null; }
  for (const r of PUG.rain) scene.remove(r.m); PUG.rain.length = 0;
  const s = PUG_SITES[W.id]; if (!s) return;
  PUG.obj = buildPug(1.8); PUG.obj.position.set(s[0], heightAt(s[0], s[1]), s[1]); PUG.obj.rotation.y = Math.random() * TAU; scene.add(PUG.obj);
  PUG.cool = 0;
}
function updatePug(dt) {
  const o = PUG.obj, F = PF(); if (!o || !F) return;
  PUG.squish = Math.max(0, PUG.squish - dt * 2.5);
  const k = Math.sin(PUG.squish * 9) * PUG.squish * 0.18; o.scale.set(1.8 * (1 + k), 1.8 * (1 - k), 1.8 * (1 + k));
  const d = Math.hypot(F.x - o.position.x, F.z - o.position.z);
  if (d < 5.5 && GT > (PUG.cool || 0)) {
    PUG.cool = GT + 6; PUG.squish = 1;
    SFX.squeak(); setTimeout(() => SFX.squeak(0.7), 170);
    const key = 'pug_' + W.id, first = !MIS.unlocked[key];
    if (first) { MIS.unlocked[key] = true; saveProgress(); addCash(5000, 'for finding the secret pug'); mbanner('You found the secret pug!', 'It is raining pugs. +$5,000', 'passed', 4.5); SFX.passed(); }
    else feed('Squeak!', 'blue');
    pugRain(first ? 26 : 4, F);
  }
  if (PUG.held && !pugHeroOK() && !pugCarOK()) pugDrop();   // knocked over, died, got in a plane: it falls out of your hands (a car or bike takes it along)
  for (let i = PUG.rain.length - 1; i >= 0; i--) {
    const r = PUG.rain[i]; r.t += dt;
    if (r.held && pugCarOK()) { pugSeat(r, G.player); continue; }   // riding on the roof (or the bike's tank)
    if (r.held) { pugUnseat(r); const p = HERO.p; r.x = p.x + Math.sin(p.h) * 0.42; r.z = p.z + Math.cos(p.h) * 0.42; r.y = p.y + 0.78; r.m.position.set(r.x, r.y, r.z); r.m.rotation.set(0, p.h, 0); continue; }
    if (r.thrown) {   // a pug bomb in flight: small steps so it can't skip through a car or a wall
      const n = Math.max(1, Math.ceil(Math.hypot(r.vx, r.vy, r.vz) * dt / 0.4)), h = dt / n; let hit = r.t > 8;
      for (let k = 0; k < n && !hit; k++) { r.vy -= 18 * h; r.x += r.vx * h; r.y += r.vy * h; r.z += r.vz * h; hit = pugHit(r); }
      if (hit) { scene.remove(r.m); PUG.rain.splice(i, 1); pugBlast(r.x, Math.max(r.y, heightAt(r.x, r.z)), r.z); continue; }
      r.m.position.set(r.x, r.y, r.z); r.m.rotation.x += r.spin * dt; r.m.rotation.y += r.spin * 0.6 * dt; continue;
    }
    r.vy -= 18 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
    const gh = heightAt(r.x, r.z); if (r.y < gh) { r.y = gh; r.vy = Math.abs(r.vy) * 0.55; r.vx *= 0.7; r.vz *= 0.7; if (Math.abs(r.vy) > 2) SFX.squeak(0.18); }
    r.m.position.set(r.x, r.y, r.z); r.m.rotation.y += r.spin * dt;
    if (r.t > 90) { scene.remove(r.m); PUG.rain.splice(i, 1); }   // they hang around for a while so you can pick them up
  }
}
// ---------- pug bombs: pick up a fallen mini pug (F), throw it (click or Q); it goes off on contact and levels the block ----------
const PUG_BLAST_R = 50;
function pugCarOK() { const v = G.player; return !G.onFoot && !G.plane && !G.down && !!v && !v.wrecked && !v.sunk; }
// in a car the pug sits on the roof, in its frame, so it leans and bumps with the car
function pugSeat(r, v) {
  const M = v.model, host = M.inner || M.pivot || M.root, d = M.dims || {};
  if (r.m.parent !== host) { host.add(r.m); r.seat = v; if (v.bike || M.bike) r.m.position.set(0, 0.78, 0.42); else r.m.position.set(0, d.roofY != null ? d.roofY : (d.H || 1.4), d.roofZ != null ? d.roofZ : 0); r.m.rotation.set(0, 0, 0); }
  r.m.getWorldPosition(_pugV); r.x = _pugV.x; r.y = _pugV.y; r.z = _pugV.z;
}
function pugUnseat(r) { if (!r.seat) return; r.m.getWorldPosition(_pugV); scene.add(r.m); r.m.position.copy(_pugV); r.x = _pugV.x; r.y = _pugV.y; r.z = _pugV.z; r.seat = null; }
function pugHeroOK() { const p = HERO.p; return G.onFoot && !G.down && !!p && p.active && !p.rag && !HERO.swim && !HERO.chute && !HERO.web && !HERO.fly; }
function pugNear() {
  const p = HERO.p; if (!p || PUG.held) return null;
  let best = null, bd = 2.3 * 2.3;
  for (const r of PUG.rain) { if (r.thrown) continue; const d = (r.x - p.x) ** 2 + (r.z - p.z) ** 2; if (d < bd && Math.abs(r.y - p.y) < 1.6) { bd = d; best = r; } }
  return best;
}
// F on foot: pick up the pug next to you, or put down the one you're holding (or drop it and carry on into the car)
function pugToggle() {
  if (!pugHeroOK()) return false;
  if (PUG.held) { const pl = nearPlane(); if (!pl && findEnterable()) return false; pugDrop(); return !pl; }   // next to a car: get in and take it along
  const r = pugNear(); if (!r) return false;
  PUG.held = r; r.held = true; r.vx = r.vy = r.vz = 0; r.t = 0; SFX.squeak(0.8);
  if (!PUG.tip) { PUG.tip = true; feed(APP.touch ? 'Pug bomb! Tap HORN to throw it. It goes off on contact' : 'Pug bomb! Click or press Q to throw it. It goes off on contact', 'red'); }
  return true;
}
function pugDrop() { const r = PUG.held; if (!r) return; pugUnseat(r); PUG.held = null; r.held = false; r.t = 0; r.vx = r.vy = r.vz = 0; }
function throwPug(mouse) {
  const r = PUG.held, p = HERO.p; if (!r || !p) return;
  if (weaponsBanned()) { feed('Not on school grounds', 'red'); return; }
  const T = !mouse || CAM.fpFoot || (CAM.sl && rbxFoot()) || document.pointerLockElement ? centerRayPoint() : mouseRayPoint(null);
  const ox = r.x, oy = r.y + 0.3, oz = r.z;
  let dx = T.x - ox, dy = T.y - oy, dz = T.z - oz, hd = Math.hypot(dx, dz);
  if (hd < 8) {   // aimed at the ground right in front (or the camera looks down): throw it 30 m the way the camera faces
    camera.getWorldDirection(_pugV); const a = Math.hypot(_pugV.x, _pugV.z) > 0.2 ? Math.atan2(_pugV.x, _pugV.z) : p.h;
    dx = Math.sin(a) * 30; dz = Math.cos(a) * 30; dy = heightAt(ox + dx, oz + dz) - oy; hd = 30;
  }
  if (hd > 70) { const k = 70 / hd; dx *= k; dy *= k; dz *= k; hd = 70; }
  const t = clamp(hd / 26, 0.35, 1.8);   // flight time: lands where you aimed
  r.vx = dx / t; r.vz = dz / t; r.vy = Math.min(30, dy / t + 9 * t);
  r.held = false; r.thrown = true; r.t = 0; r.spin = rand(-12, 12); PUG.held = null;
  p.h = Math.atan2(dx, dz); HERO.punchT = 0.45; ARMS.cool = Math.max(ARMS.cool, 0.5);
  SFX.squeak(1); SFX.whoosh();
}
// from a car or bike: it leaves with the car's speed plus the throw (or lands where you click)
function throwPugCar(mouse) {
  const r = PUG.held, v = G.player; if (!r || !v) return;
  if (weaponsBanned()) { feed('Not on school grounds', 'red'); return; }
  pugUnseat(r);
  const ox = r.x, oy = r.y + 0.4, oz = r.z;
  let dx = 0, dy = 0, dz = 0, hd = 0, rel = true;
  if (mouse && !document.pointerLockElement && !APP.touch) { const T = mouseRayPoint(v); dx = T.x - ox; dy = T.y - oy; dz = T.z - oz; hd = Math.hypot(dx, dz); if (hd > 6) rel = false; }
  if (rel) {   // where the camera looks, 32 m out from the moving car
    camera.getWorldDirection(_pugV); const a = Math.hypot(_pugV.x, _pugV.z) > 0.2 ? Math.atan2(_pugV.x, _pugV.z) : v.h;
    dx = Math.sin(a) * 32; dz = Math.cos(a) * 32; dy = heightAt(ox + dx, oz + dz) - oy; hd = 32;
  }
  if (hd > 70) { const k = 70 / hd; dx *= k; dy *= k; dz *= k; hd = 70; }
  const t = clamp(hd / 26, 0.35, 1.8);
  r.vx = dx / t + (rel ? v.vx : 0); r.vz = dz / t + (rel ? v.vz : 0); r.vy = Math.min(30, dy / t + 9 * t) + (rel ? Math.max(0, v.vy || 0) : 0);
  r.held = false; r.thrown = true; r.t = 0; r.spin = rand(-12, 12); r.from = v; r.clear = false; PUG.held = null;
  SFX.squeak(1); SFX.whoosh();
}
const _pugB = [], _pugV = new THREE.Vector3();
function pugHit(r) {
  const x = r.x, y = r.y, z = r.z;
  if (y <= heightAt(x, z) + 0.12) return true;
  if (W.waters && y < 0.2 && waterAt(x, z)) return true;
  W.boxGrid.query(x - 0.3, z - 0.3, x + 0.3, z + 0.3, _pugB);
  for (const b of _pugB) if (x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2 && y < b.h + 0.2 && (b.y0 == null || y > b.y0 - 0.2)) return true;
  for (const v of VEH.list) {
    const ex = x - v.x, ez = z - v.z; if (ex * ex + ez * ez > 16 || v.sunk) continue;
    const fx = Math.sin(v.h), fz = Math.cos(v.h), lf = ex * fx + ez * fz, lr = ex * fz - ez * fx;
    const inside = lf > v.rear - 0.25 && lf < v.front + 0.25 && Math.abs(lr) < (v.halfW || 1) + 0.25 && y > v.y - 0.3 && y < v.y + 1.8;
    if (v === r.from && !r.clear) { if (!inside && (ex * ex + ez * ez > 9 || r.t > 0.3)) r.clear = true; continue; }   // thrown from this car: not until it has left it
    if (inside) return true;
  }
  if (r.t > 0.1) for (const q of PED.list) {
    if (!q.active || q.isHero || q.dead) continue;
    const qx = q.rag ? q.rag.pos[24] : q.x, qz = q.rag ? q.rag.pos[26] : q.z, qy = q.rag ? q.rag.pos[25] - 0.9 : q.y;
    if ((x - qx) ** 2 + (z - qz) ** 2 < 0.5 && y > qy - 0.2 && y < qy + 1.9) return true;
  }
  for (const pl of PLANES.list) if (pl.x !== undefined && (x - pl.x) ** 2 + (y - pl.y) ** 2 + (z - pl.z) ** 2 < 16) return true;
  if (HELI.active && !HELI.down && (x - HELI.x) ** 2 + (y - HELI.y) ** 2 + (z - HELI.z) ** 2 < 16) return true;
  return false;
}
function pugBlast(x, y, z) {
  PUG.lastBlast = { x, y, z };
  BOOM.pug = true;
  try { explode(x, y + 0.6, z, 4, 'hero', null, true); } finally { BOOM.pug = false; }
  pugLevel(x, z, false);
  G.stats.pugBombs = (G.stats.pugBombs || 0) + 1;
}
// every building within 50 m comes down, the nearest first, like a shockwave rolling out
function pugLevel(x, z, remote) {
  for (const s of STR.list) {
    if (s.state) continue;
    const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); if (d > PUG_BLAST_R) continue;
    boomLater(0.05 + d / 110 + rand(0, 0.08), () => {
      if (s.state) return;
      if (remote) { s.netRemote = true; s.byPlayer = false; } else s.byPlayer = true;
      BOOM.quietNet = true; try { collapseStruct(s, x, z); } finally { BOOM.quietNet = false; }   // other players level it themselves from the one blast message
    });
  }
}
function pugRain(n, F) {
  if (!PUG.mini) PUG.mini = buildPug(0.28);
  for (let k = 0; k < n && PUG.rain.length < 40; k++) {
    const m = PUG.mini.clone(); m.rotation.y = Math.random() * TAU; scene.add(m);
    const a = Math.random() * TAU, r = rand(2, 14);
    PUG.rain.push({ m, x: F.x + Math.cos(a) * r, y: (F.y || 0) + rand(14, 30), z: F.z + Math.sin(a) * r, vx: rand(-2, 2), vy: rand(-4, 0), vz: rand(-2, 2), spin: rand(-4, 4), t: 0 });
  }
}

// ---------- grappling hook: aim it, swing on it, zip along it, take cars and the police chopper with it ----------
// The ring on screen shows what the hook will catch: a roof edge, a wall, a tree, a lamp post, a car or a person.
// Hold the hook key to swing from it and let go to fling yourself on. Tap it to be reeled straight there, up and over
// onto the roof if it's an edge. Hook a car to zip onto it and take it; hook someone to yank them off their feet.
const WEB = { held: false, pressT: -9, rope: null, hook: null, shot: null, tgt: null, tgtT: 0, ret: null, yank: null, miss: null, attachT: -9 };
const WEB_RANGE = 120, WEB_SEG = 18, WEB_SIDES = 4, WEB_SHOT = 240, _wd = new THREE.Vector3(), _wq = new THREE.Quaternion(), _wu = new THREE.Vector3();
function webMeshes() {
  if (WEB.rope) return;
  const n = (WEB_SEG + 1) * WEB_SIDES, g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  for (let i = 0; i < WEB_SEG; i++) for (let k = 0; k < WEB_SIDES; k++) { const a = i * WEB_SIDES + k, b = i * WEB_SIDES + (k + 1) % WEB_SIDES, c = a + WEB_SIDES, d = b + WEB_SIDES; idx.push(a, c, b, b, c, d); }
  g.setIndex(idx);
  WEB.rope = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: C('#3a3d42'), roughness: 0.55, metalness: 0.35 })); WEB.rope.frustumCulled = false; WEB.rope.castShadow = true;
  // the hook: a shaft and three prongs, pointing along +y
  const parts = [boxG(0.05, 0.3, 0.05, 0, 0.15, 0, C('#4a4f56'))];
  for (let k = 0; k < 3; k++) { const a = k * TAU / 3, pr = new THREE.BoxGeometry(0.035, 0.16, 0.035); pr.translate(0, 0.08, 0); pr.rotateX(2.3); pr.rotateY(a); pr.translate(0, 0.28, 0); parts.push(colorize(pr, C('#6d737b'))); }
  WEB.hook = new THREE.Mesh(mergeGeos(parts), WMAT.prop); WEB.hook.castShadow = true;
  WEB.rope.visible = WEB.hook.visible = false; scene.add(WEB.rope, WEB.hook);
}
function webHand(p) { const P = p && p.pts; return P && !p.rag ? [P[21], P[22], P[23]] : p ? [p.x, p.y + 1.3, p.z] : [0, 0, 0]; }
// the line through the middle of the screen, starting level with the hero so nothing behind you gets caught
function webAimRay(p) {
  camera.getWorldDirection(_wd); const o = camera.position;
  const s = Math.max(0, (p.x - o.x) * _wd.x + (p.y + 1.4 - o.y) * _wd.y + (p.z - o.z) * _wd.z);
  return { ox: o.x + _wd.x * s, oy: o.y + _wd.y * s, oz: o.z + _wd.z * s, dx: _wd.x, dy: _wd.y, dz: _wd.z };
}
function webCanTake(v) { return !v.wrecked && !(v.flipped && !v.bike) && !v.tumble && !v.sunk && !v.remote && !v.forSale && !(v.showroom && bodyLocked(v.cfg.body)); }
function hookTarget(p) {
  const R = webAimRay(p), h = rayCast(R.ox, R.oy, R.oz, R.dx, R.dy, R.dz, WEB_RANGE, null, true), o = h.obj;
  if (h.type === 'heli') return { kind: 'heli', x: h.x, y: h.y, z: h.z };
  if (h.type === 'car' && !o.remote && h.t < 95) return { kind: 'car', v: o, x: o.x, y: o.y + (o.height || 1.5), z: o.z };
  if (h.type === 'ped' && !o.isHero && !o.remote && h.t < 70) return { kind: 'ped', q: o, x: h.x, y: h.y, z: h.z };
  if (h.type === 'world' && o && o.kind !== 'wall' && !o.gone) {
    if (o.kind === 'tree') return { kind: 'tree', x: (o.x0 + o.x1) / 2, y: o.h - 0.5, z: (o.z0 + o.z1) / 2, b: o };
    if (o.h - h.y < 3.2 && o.h > p.y + 1.2 && o.h - (o.y0 || 0) > 2) return { kind: 'edge', x: h.x, y: o.h, z: h.z, b: o };   // just under the top: the roof edge, to climb onto
    if (h.y < p.y + 6) { const a = webAssist(p, R, true); if (a) return a; }   // low on a wall: something higher that way is better to swing from
    if (h.y > p.y + 0.5 || h.t > 10) return { kind: 'wall', x: h.x, y: h.y, z: h.z, b: o };
  }
  if (h.type === 'ground' && h.t > 20 && h.t < WEB_RANGE) { const a = webAssist(p, R, true); return a || { kind: 'ground', x: h.x, y: h.y, z: h.z }; }
  return webAssist(p, R, false);
}
// nothing useful right under the ring (the sky, the road at your feet): the best thing to swing from round where you're looking
const _wb = [], _wp = [];
function webAssist(p, R, strict) {
  let hx = R.dx, hz = R.dz; const hl = Math.hypot(hx, hz); if (hl < 0.2) { hx = Math.sin(CAM.h); hz = Math.cos(CAM.h); } else { hx /= hl; hz /= hl; }
  const v = HERO.fly && HERO.wv ? HERO.wv : null, sp = v ? Math.hypot(v.x, v.z) : 0, ahead = 24 + Math.min(30, sp * 0.7);
  const tx = p.x + hx * ahead, tz = p.z + hz * ahead, ty = p.y + 18, RR = 78;
  let best = null, bs = strict ? 26 : 1e9;
  const consider = (ax, ay, az, kind, b) => {
    const dx = ax - p.x, dy = ay - p.y, dz = az - p.z, d = Math.hypot(dx, dy, dz); if (d > RR || d < 5 || dy < 4.5) return;
    if (dx * hx + dz * hz < -3) return;   // nothing behind you
    // 10-45 m above you swings best; lower than that is a short, scrappy swing
    const sc = Math.hypot(ax - tx, az - tz) + Math.max(0, p.y + 10 - ay) * 1.6 + Math.max(0, ay - p.y - 45) * 0.4; if (sc < bs) { bs = sc; best = { kind, x: ax, y: ay, z: az, b }; }
  };
  W.boxGrid.query(p.x - RR, p.z - RR, p.x + RR, p.z + RR, _wb);
  for (const b of _wb) {
    if (b.gone || b.kind === 'wall' || b.h < p.y + 4.5 || b.h - (b.y0 || 0) < 2.5) continue;
    if (b.kind === 'tree') consider((b.x0 + b.x1) / 2, b.h - 0.5, (b.z0 + b.z1) / 2, 'tree', b);
    else consider(clamp(tx, b.x0, b.x1), b.h, clamp(tz, b.z0, b.z1), 'edge', b);
  }
  if (W.propGrid) { W.propGrid.query(p.x - RR, p.z - RR, p.x + RR, p.z + RR, _wp); for (const pr of _wp) if (pr.type === 'lamp' && pr.st === 0) consider(pr.x, (pr.y || 0) + 6.4, pr.z, 'lamp', null); }
  return best;
}
function webMiss(p) {
  const R = webAimRay(p), d = 34; WEB.miss = { x: R.ox + R.dx * d, y: R.oy + R.dy * d, z: R.oz + R.dz * d, t: 0 }; SFX.whoosh();
}
function hookPress() {
  if (G.down || APP.paused || !G.onFoot || AC.view) return;
  const p = HERO.p; if (!p || p.dead || HERO.swim || HERO.chute) return;
  WEB.pressT = GT; HERO.enter = null;
  const x = p.rag ? p.rag.pos[24] : p.x, y = p.rag ? p.rag.pos[25] - 0.9 : p.y, z = p.rag ? p.rag.pos[26] : p.z;
  // the police helicopter: get pulled up and throw the pilot out
  if (HELI.active && !HELI.down && Math.hypot(HELI.x - x, HELI.y - y, HELI.z - z) < 85) { hijackHeli(); return; }
  if (p.rag) { if (chuteAlt() < 4) return; const R = p.rag; p.rag = null; p.x = x; p.y = y; p.z = z; HERO.wv = { x: (R.pos[24] - R.prev[24]) / RSTEP, y: (R.pos[25] - R.prev[25]) / RSTEP, z: (R.pos[26] - R.prev[26]) / RSTEP }; HERO.fly = true; HERO.web = null; }
  const T = hookTarget(p); WEB.tgt = T; WEB.tgtT = GT;
  if (!T) { webMiss(p); if (!HERO.fly) feed('Nothing to hook onto there'); return; }
  if (T.kind === 'heli') { hijackHeli(); return; }
  const [hx, hy, hz] = webHand(p);
  WEB.shot = { T, x: hx, y: hy, z: hz, tap: false }; WEB.miss = null; SFX.whoosh();
}
function hookRelease() {
  const quick = GT - WEB.pressT < 0.24;
  if (WEB.shot) { WEB.shot.tap = true; return; }   // let go before it caught: reel in when it does
  const W2 = HERO.web; if (!W2 || W2.zip || W2.kind === 'car') return;
  if (quick && GT - WEB.attachT < 0.3) { W2.zip = true; return; }
  const v = HERO.wv; v.x *= 1.06; v.z *= 1.06; v.y = Math.max(v.y, 0) + 4.5;   // let go: keep the swing, with a bit of lift
  HERO.web = null; SFX.whoosh();
}
// the hook has caught: what happens depends on what it caught
function webAttach(S) {
  const p = HERO.p, T = S.T; if (!p || !G.onFoot || G.down) return;
  WEB.attachT = GT;
  if (T.kind === 'ped') {
    const q = T.q; if (!q.active) return;
    const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1, f = Math.min(16, 6 + d * 0.35);
    if (!q.rag) toRagdoll(q, dx / d * f, dz / d * f, 4, 'hero');
    if (q.cop) addHeat(0.6, 1, true); else addHeat(0.15, 0, false);
    WEB.yank = { q, t: 0 }; feed(q.cop ? 'Yanked a cop off his feet' : 'Yanked!'); return;
  }
  if (!HERO.fly) { HERO.wv = { x: Math.sin(p.h) * p.sp, y: HERO.vy > 0 ? HERO.vy : 2.5, z: Math.cos(p.h) * p.sp }; HERO.fly = true; }
  HERO.vy = 0; p.rag = null;
  const [hx, hy, hz] = webHand(p), d = Math.hypot(T.x - hx, T.y - hy, T.z - hz);
  HERO.web = { kind: T.kind, x: T.x, y: T.y, z: T.z, b: T.b || null, v: T.v || null, L: Math.max(3, d * 0.96), zip: S.tap || T.kind === 'ground' || T.kind === 'car' };
  // swinging from something hardly above you does nothing: reel in instead
  if (!HERO.web.zip && T.y < p.y + 6) HERO.web.zip = true;
}
function webInput(dt) {
  const held = !!(KEYS.KeyH || TOUCH.hook);
  if (held && !WEB.held) hookPress(); else if (!held && WEB.held) hookRelease();
  WEB.held = held;
  dt = dt || 0.016;
  const S = WEB.shot, p = HERO.p;
  if (S) {   // the hook in flight
    if (!p || !G.onFoot || G.down || p.dead) WEB.shot = null;
    else {
      const T = S.T; if (T.kind === 'car') { T.x = T.v.x; T.y = T.v.y + (T.v.height || 1.5); T.z = T.v.z; } else if (T.kind === 'ped') { const q = T.q; T.x = q.rag ? q.rag.pos[24] : q.x; T.y = q.rag ? q.rag.pos[25] : q.y + 1.1; T.z = q.rag ? q.rag.pos[26] : q.z; }
      const dx = T.x - S.x, dy = T.y - S.y, dz = T.z - S.z, d = Math.hypot(dx, dy, dz), st = WEB_SHOT * dt;
      if (d <= st) { WEB.shot = null; webAttach(S); } else { S.x += dx / d * st; S.y += dy / d * st; S.z += dz / d * st; }
    }
  }
  if (WEB.miss) { WEB.miss.t += dt; if (WEB.miss.t > 0.32) WEB.miss = null; }
  if (WEB.yank) { WEB.yank.t += dt; if (WEB.yank.t > 0.4 || !WEB.yank.q.active) WEB.yank = null; }
  const W2 = HERO.web; if (W2 && W2.b && W2.b.gone) { HERO.web = null; feed('It came down under you!', 'red'); }   // what you were hanging from fell
}
// the hook's done reeling you in
function webArrive(p, W2) {
  const v = HERO.wv;
  if (W2.kind === 'car') {
    const c = W2.v; HERO.web = null;
    if (VEH.list.includes(c) && webCanTake(c)) { HERO.fly = false; p.x = c.x; p.z = c.z; p.y = c.y; enterVehicle(c); feed('Grapple-jacked!', 'green'); return true; }
    v.x = c.vx || 0; v.z = c.vz || 0; v.y = 3; return false;   // can't take that one: you bounce off its roof
  }
  if (W2.kind === 'edge' && W2.b && !W2.b.gone) {   // up and over the lip, onto the roof
    const b = W2.b; HERO.web = null; HERO.fly = false; HERO.vy = 0;
    p.x = clamp(p.x, b.x0 + 0.5, b.x1 - 0.5); p.z = clamp(p.z, b.z0 + 0.5, b.z1 - 0.5); p.y = b.h; p.sp = 0;
    if (Math.hypot(v.x, v.z) > 1) p.h = Math.atan2(v.x, v.z);
    return true;
  }
  if (W2.kind === 'ground') { HERO.web = null; v.x *= 0.5; v.z *= 0.5; v.y = Math.min(v.y, 0); return false; }
  // a wall, a tree or a lamp post: hang off it on a short line
  W2.zip = false; W2.L = W2.kind === 'wall' ? 1.6 : 2.4; v.x *= 0.15; v.y *= 0.15; v.z *= 0.15;
  return false;
}
// swinging / zipping / flying physics; returns true while it owns the hero
function webUpdate(p, dt) {
  if (!HERO.fly) return false;
  if (!G.onFoot || G.down || p.rag || HERO.chute || HERO.swim) { HERO.fly = false; HERO.web = null; return false; }
  const v = HERO.wv, I = HERO.in, n = 4, h = dt / n;
  // which way you're steering: camera-relative, like walking
  const fx = Math.sin(CAM.h), fz = Math.cos(CAM.h);
  let mx = I.mx, mz = I.mz; if (mx == null && mz == null) { mz = I.fwd || 0; mx = -(I.turn || 0); }
  mx = mx || 0; mz = mz || 0;
  const wx = fx * mz - fz * mx, wz = fz * mz + fx * mx;
  for (let k = 0; k < n; k++) {
    const W2 = HERO.web;
    if (W2 && (W2.zip || W2.kind === 'car')) {   // reeled in: straight at the hook
      let tx = W2.x, ty = W2.y, tz = W2.z, extra = 0;
      if (W2.kind === 'car') { const c = W2.v; if (!VEH.list.includes(c) || c.wrecked) { HERO.web = null; continue; } tx = W2.x = c.x; ty = W2.y = c.y + (c.height || 1.5) + 0.2; tz = W2.z = c.z; extra = Math.hypot(c.vx || 0, c.vz || 0); }
      else if (W2.kind === 'edge') ty += 1.1;   // aim just over the lip
      const dx = tx - p.x, dy = ty - (p.y + 0.9), dz = tz - p.z, d = Math.hypot(dx, dy, dz) || 1e-3;
      const want = Math.min(40, 9 + d * 2.4) + extra, f = Math.min(1, 10 * h);
      v.x += (dx / d * want - v.x) * f; v.y += (dy / d * want - v.y) * f; v.z += (dz / d * want - v.z) * f;
      if (d < (W2.kind === 'car' ? 3.4 : W2.kind === 'edge' ? 1.4 : 1.8)) { if (webArrive(p, W2) && !HERO.fly) break; continue; }
    } else {
      v.y -= 24 * h;
      const push = W2 ? 11 : 4;
      v.x += wx * push * h; v.z += wz * push * h;
      if (W2) {
        if (I.jump) W2.L = Math.max(3, W2.L - 9 * h);   // jump reels you in
        const gnd = heightAt(p.x, p.z); if (W2.y - W2.L < gnd + 0.7) W2.L = Math.max(2, W2.y - gnd - 0.7);   // clear the ground at the bottom of the swing
      }
    }
    v.x *= Math.exp(-0.03 * h); v.z *= Math.exp(-0.03 * h);
    const sp = Math.hypot(v.x, v.y, v.z); if (sp > 52) { v.x *= 52 / sp; v.y *= 52 / sp; v.z *= 52 / sp; }
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    const W3 = HERO.web;
    if (W3 && !W3.zip && W3.kind !== 'car') {   // the rope: a hard limit on how far you can be from the hook
      const dx = p.x - W3.x, dy = p.y + 1.6 - W3.y, dz = p.z - W3.z, d = Math.hypot(dx, dy, dz);
      if (d > W3.L) { const nx = dx / d, ny = dy / d, nz = dz / d; p.x -= nx * (d - W3.L); p.y -= ny * (d - W3.L); p.z -= nz * (d - W3.L); const vn = v.x * nx + v.y * ny + v.z * nz; if (vn > 0) { v.x -= nx * vn; v.y -= ny * vn; v.z -= nz * vn; } }
    }
    // buildings: slide along walls instead of passing through
    W.boxGrid.query(p.x - 0.6, p.z - 0.6, p.x + 0.6, p.z + 0.6, _pb);
    for (const b of _pb) {
      if (b.gone || p.y > b.h - 0.1 || (b.y0 != null && p.y + 1.8 < b.y0) || p.x < b.x0 - 0.3 || p.x > b.x1 + 0.3 || p.z < b.z0 - 0.3 || p.z > b.z1 + 0.3) continue;
      if (p.y > b.h - 1.2 && v.y <= 0) { p.y = b.h; v.y = 0; continue; }   // land on a roof edge
      const l = p.x - (b.x0 - 0.3), r = (b.x1 + 0.3) - p.x, t = p.z - (b.z0 - 0.3), bt = (b.z1 + 0.3) - p.z, m = Math.min(l, r, t, bt);
      if (m === l) { p.x = b.x0 - 0.3; v.x = Math.min(0, v.x); } else if (m === r) { p.x = b.x1 + 0.3; v.x = Math.max(0, v.x); } else if (m === t) { p.z = b.z0 - 0.3; v.z = Math.min(0, v.z); } else { p.z = b.z1 + 0.3; v.z = Math.max(0, v.z); }
    }
    const gh = Math.max(heightAt(p.x, p.z), roofAt(p.x, p.z, p.y));
    if (p.y <= gh) {
      p.y = gh;
      if (!HERO.web) { HERO.fly = false; const hs = Math.hypot(v.x, v.z); p.sp = Math.min(6.4, hs); if (hs > 16 || v.y < -22) feed('Nice landing', 'green'); v.y = 0; break; }
      v.y = Math.max(0, v.y);
    }
  }
  const sp = Math.hypot(v.x, v.z); if (sp > 1.5) p.h = lerpA(p.h, Math.atan2(v.x, v.z), damp(8, dt));
  if (HERO.fly) { p.sp = 0; HERO.vy = v.y; } else HERO.vy = 0;
  return HERO.fly;
}
function roofAt(x, z, y) { let h = -1e9; W.boxGrid.query(x - 0.2, z - 0.2, x + 0.2, z + 0.2, _pb); for (const b of _pb) if (!b.gone && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.h <= y + 0.6) h = Math.max(h, b.h); return h; }
// the rope, the hook on its end, and the ring showing what it would catch
function webRope(ax, ay, az, bx, by, bz, sag, wob) {
  const g = WEB.rope.geometry, P = g.attributes.position.array, Nn = g.attributes.normal.array;
  let tx = bx - ax, ty = by - ay, tz = bz - az; const L = Math.hypot(tx, ty, tz) || 1e-3; tx /= L; ty /= L; tz /= L;
  // a side vector square to the rope, and a second square to both
  let sx = -tz, sy = 0, sz = tx; let sl = Math.hypot(sx, sz); if (sl < 0.1) { sx = 1; sy = 0; sz = 0; sl = 1; } sx /= sl; sz /= sl;
  const ux = ty * sz - tz * sy, uy = tz * sx - tx * sz, uz = tx * sy - ty * sx, r = 0.04;
  for (let i = 0; i <= WEB_SEG; i++) {
    const t = i / WEB_SEG, bow = 4 * t * (1 - t), w = Math.sin(t * Math.PI * 3 + GT * 40) * wob * bow;
    const cx = ax + (bx - ax) * t + sx * w, cy = ay + (by - ay) * t - sag * bow, cz = az + (bz - az) * t + sz * w;
    for (let k = 0; k < WEB_SIDES; k++) {
      const a = k / WEB_SIDES * TAU, ca = Math.cos(a), sa = Math.sin(a), nx = sx * ca + ux * sa, ny = sy * ca + uy * sa, nz = sz * ca + uz * sa, o = (i * WEB_SIDES + k) * 3;
      P[o] = cx + nx * r; P[o + 1] = cy + ny * r; P[o + 2] = cz + nz * r; Nn[o] = nx; Nn[o + 1] = ny; Nn[o + 2] = nz;
    }
  }
  g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  WEB.hook.position.set(bx, by, bz); _wu.set(tx, ty, tz); _wq.setFromUnitVectors(UP, _wu); WEB.hook.quaternion.copy(_wq);
  WEB.rope.visible = WEB.hook.visible = true;
}
function webVisual() {
  const p = HERO.p, on = !!(p && G.onFoot && p.active && !G.down);
  let end = null, sag = 0, wob = 0;
  if (on && WEB.shot) { const S = WEB.shot; end = [S.x, S.y, S.z]; sag = 0.4; wob = 0.18; }
  else if (on && HERO.web) { const W2 = HERO.web, [hx, hy, hz] = webHand(p), d = Math.hypot(W2.x - hx, W2.y - hy, W2.z - hz); end = [W2.x, W2.y, W2.z]; sag = W2.zip || W2.kind === 'car' ? 0.05 : Math.min(1.2, Math.max(0, W2.L - d) * 0.35); wob = 0.22 * Math.exp(-7 * (GT - WEB.attachT)); }
  else if (on && WEB.yank) { const q = WEB.yank.q; end = q.rag ? [q.rag.pos[24], q.rag.pos[25], q.rag.pos[26]] : [q.x, q.y + 1.1, q.z]; }
  else if (on && WEB.miss) { const M = WEB.miss, [hx, hy, hz] = webHand(p), f = M.t < 0.16 ? M.t / 0.16 : Math.max(0, 1 - (M.t - 0.16) / 0.16); end = [hx + (M.x - hx) * f, hy + (M.y - hy) * f, hz + (M.z - hz) * f]; sag = 1.2 * f; wob = 0.3; }
  if (end) { webMeshes(); const [hx, hy, hz] = webHand(p); webRope(hx, hy, hz, end[0], end[1], end[2], sag, wob); }
  else if (WEB.rope) WEB.rope.visible = WEB.hook.visible = false;
  // the ring: where the hook would go if you pressed it now
  const ret = WEB.ret || (WEB.ret = $('#hookret'));
  if (!ret) return;
  const aim = on && !p.rag && !HERO.swim && !HERO.chute && !HERO.enter && !APP.paused && !AC.view && !SHOP.inside && !WEB.shot && !(HERO.web && (HERO.web.zip || HERO.web.kind === 'car'));
  if (aim && GT - WEB.tgtT > 0.09) { WEB.tgtT = GT; WEB.tgt = hookTarget(p); }
  const T = aim ? WEB.tgt : null;
  if (T && T.kind !== 'heli') {
    _v1.set(T.x, T.y, T.z).project(camera);
    if (_v1.z < 1) {   // off the edge of the screen (a roof high above you): pinned to the edge, pointing the way
      const vw = innerWidth, vh = innerHeight, k = T.kind === 'car' ? 'car' : T.kind === 'ped' ? 'ped' : T.kind === 'edge' ? 'edge' : 'any';
      const sx = clamp((_v1.x + 1) / 2 * vw, 22, vw - 22), sy = clamp((1 - _v1.y) / 2 * vh, 22, vh - 22);
      ret.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      if (ret.dataset.k !== k) { ret.dataset.k = k; ret.querySelector('i').textContent = k === 'car' ? (webCanTake(T.v) ? 'TAKE' : '') : k === 'ped' ? 'YANK' : k === 'edge' ? 'CLIMB' : ''; }
      ret.classList.toggle('hot', WEB.held || !!HERO.web);
      if (ret.hidden) ret.hidden = false;
      return;
    }
  }
  if (!ret.hidden) ret.hidden = true;
}
function webPose(p) {
  const P = p.pts, c = Math.cos(p.h), sn = Math.sin(p.h), s = p.scale, W2 = HERO.web;
  if (W2) {   // right arm reaching up the line, left arm out
    const X = P[9], Y = P[10], Z = P[11], dx = W2.x - X, dy = W2.y - Y, dz = W2.z - Z, d = Math.hypot(dx, dy, dz) || 1;
    P[15] = X + dx / d * 0.28 * s; P[16] = Y + dy / d * 0.28 * s; P[17] = Z + dz / d * 0.28 * s; P[21] = X + dx / d * 0.56 * s; P[22] = Y + dy / d * 0.56 * s; P[23] = Z + dz / d * 0.56 * s;
    const X2 = P[6], Y2 = P[7], Z2 = P[8]; P[12] = X2 + 0.3 * s * c; P[13] = Y2 - 0.05 * s; P[14] = Z2 - 0.3 * s * sn; P[18] = X2 + 0.55 * s * c; P[19] = Y2 - 0.1 * s; P[20] = Z2 - 0.55 * s * sn;
  } else {     // flying: arms swept back
    for (const [sh, el, hd, sx] of [[2, 4, 6, 1], [3, 5, 7, -1]]) { const X = P[sh * 3], Y = P[sh * 3 + 1], Z = P[sh * 3 + 2]; P[el * 3] = X + sx * 0.25 * s * c - sn * 0.12 * s; P[el * 3 + 1] = Y - 0.05 * s; P[el * 3 + 2] = Z - sx * 0.25 * s * sn - c * 0.12 * s; P[hd * 3] = X + sx * 0.45 * s * c - sn * 0.3 * s; P[hd * 3 + 1] = Y - 0.1 * s; P[hd * 3 + 2] = Z - sx * 0.45 * s * sn - c * 0.3 * s; }
  }
}

// ---------- the helicopter you can steal and fly ----------
function hijackHeli() {
  const p = HERO.p, hx = HELI.x, hy = HELI.y, hz = HELI.z, yaw = HELI.obj.rotation.y || 0;
  // the pilot goes for a long fall
  const q = spawnPedAt(hx + 1.5, hz, 'cop'); if (q) { q.y = hy - 0.5; toRagdoll(q, rand(-4, 4), rand(-4, 4), 4, null); killPed(q, true); }
  HELI.active = false; HELI.down = false; scene.remove(HELI.obj, HELI.beam, HELI.spot); HELI.cool = GT + 90;
  const pl = new Plane({ type: 'heli', x: hx, z: hz, yaw, col: '#1b2a4a', trim: '#f2f2f2' });
  pl.y = hy - 1.3; pl.ground = false; pl.T = 0.6; pl.V.set(HELI.vx || 0, 0, HELI.vz || 0); PLANES.list.push(pl);
  HERO.web = null; HERO.fly = false; if (p) { p.rag = null; }
  enterPlane(pl);
  addHeat(1.2, 4, true); G.stats.cops++;
  mbanner('Chopper hijacked!', 'W/S fly forward/back · A/D turn · Space up · Shift down', 'passed', 4);
}
function stepHeli(pl, dt) {
  const I = pl.in, V = pl.V, live = pl.pilot && !pl.dead;
  const up = live ? I.pitch : -1, fwd = live ? I.thr : 0, turn = live ? I.turn : 0;
  pl.T = live ? clamp(0.55 + up * 0.4 + Math.abs(fwd) * 0.1, 0, 1) : Math.max(0, pl.T - dt * 0.3);
  pl.yaw += (live ? turn * 2.3 : pl.dead ? 2.4 : 0) * dt;
  pl.pitch = lerp(pl.pitch, -fwd * 0.26, damp(3, dt)); pl.roll = lerp(pl.roll, -turn * 0.2, damp(3, dt));
  const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
  const D = pl.def, vmax = D.vmax || 48;
  if (!pl.ground || up > 0) { V.x += fx * fwd * (D.hAcc || 15) * dt; V.z += fz * fwd * (D.hAcc || 15) * dt; }
  const k = Math.exp(-(pl.ground ? 5 : 0.55) * dt); V.x *= k; V.z *= k;
  const hs = Math.hypot(V.x, V.z); if (hs > vmax) { V.x *= vmax / hs; V.z *= vmax / hs; }
  const vyT = pl.dead ? -16 : live ? up * (D.climb || 13) : -5;
  V.y = lerp(V.y, vyT, damp(pl.dead ? 0.8 : 2.2, dt));
  const ox = pl.x, oz = pl.z;
  pl.x += V.x * dt; pl.y += V.y * dt; pl.z += V.z * dt; pl.gs = hs;
  const water = W.waters && waterAt(pl.x, pl.z), g = planeGround(pl);
  if (pl.y <= g) {
    pl.y = g;
    if (water) { crashPlane(pl, null, true); return; }
    if (V.y < -11 || pl.dead) { crashPlane(pl, null, false); return; }
    if (!pl.ground && pl === G.plane && V.y < -3) SFX.thud(4, pl.x, pl.z);
    pl.ground = true; V.y = 0;
  } else if (pl.y > g + 0.3) pl.ground = false;
  const h = planeHit(pl);
  if (h) {
    if (hs > 16 || V.y < -12) { if (h.b.struct) hitStruct(h.b.struct, 200 + hs * 6, h.x, h.y, h.z, pl.byPlayer ? 'hero' : null); crashPlane(pl, null, false); return; }
    if (h.y > h.b.h - 1.5 && V.y <= 0) { pl.y = h.b.h + 0.02; V.y = 0; pl.ground = true; }   // touched down on a roof
    else { pl.x = ox; pl.z = oz; V.x *= -0.3; V.z *= -0.3; damagePlane(pl, hs * 1.5); SFX.thud(hs, pl.x, pl.z); }
  }
}
function updateExtras(dt) {
  updateHeal(dt); updateConstruct(dt); webInput(dt); webVisual(); updatePlaneGun(dt); updateCustomers(dt); updatePug(dt);
}

// ---------- healing on the run: regen, first-aid kits in the street, pocket medkits (X) ----------
const MED = { list: [], mesh: null, max: 10 };
function setupMedkits() {
  MED.list = [];
  if (!MED.mesh) {
    const w = new THREE.BoxGeometry(0.62, 0.46, 0.34); colorize(w, C('#f4f4f2'));
    const parts = [w];
    for (const z of [0.175, -0.175]) { const a = new THREE.BoxGeometry(0.34, 0.1, 0.02), b = new THREE.BoxGeometry(0.1, 0.34, 0.02); a.translate(0, 0, z); b.translate(0, 0, z); colorize(a, C('#d22f3c')); colorize(b, C('#d22f3c')); parts.push(a, b); }
    const h = new THREE.BoxGeometry(0.24, 0.06, 0.06); h.translate(0, 0.27, 0); colorize(h, C('#3a3d42')); parts.push(h);
    MED.mesh = new THREE.InstancedMesh(mergeGeos(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: C('#5a1414'), emissiveIntensity: 0.5 }), 24);
    MED.mesh.frustumCulled = false; scene.add(MED.mesh);
  }
  const rng = mulberry32(991 + W.sid.length * 13);
  for (let k = 0; k < 16 && W.loops.length; k++) {
    const L = W.loops[(rng() * W.loops.length) | 0], c = (rng() * 4) | 0, c2 = (c + 1) % 4, f = 0.25 + rng() * 0.5;
    MED.list.push({ x: lerp(L.pts[c][0], L.pts[c2][0], f), z: lerp(L.pts[c][1], L.pts[c2][1], f), t: 0 });
  }
  for (const st of SHOP.list) if (st.kind === 'gas' || st.kind === 'disguise' || st.kind === 'bank') MED.list.push({ x: st.dx, z: st.dz, t: 0 });
}
function useMedkit() {
  if (G.down || !(HERO.meds > 0)) { if (!(HERO.meds > 0)) feed('No medkits. Buy them at gas stations or grab the red-cross boxes'); return; }
  if (G.onFoot) { if (HERO.hp >= HERO.maxHp) { feed('You are already at full health'); return; } HERO.hp = Math.min(HERO.maxHp, HERO.hp + 55); }
  else if (G.player) { const v = G.player; if (v.health >= v.maxHp) { feed('Your ride is in one piece'); return; } v.health = Math.min(v.maxHp, v.health + v.maxHp * 0.4); }
  else if (G.plane) { const pl = G.plane; if (pl.hp >= pl.def.hp || pl.wreck) return; pl.hp = Math.min(pl.def.hp, pl.hp + pl.def.hp * 0.4); if (pl.hp > 0) pl.dead = false; }
  else return;
  HERO.meds--; SFX.ding(); feed(`Patched up · ${HERO.meds} medkit${HERO.meds === 1 ? '' : 's'} left`, 'green');
}
function updateHeal(dt) {
  // catch your breath: after a few seconds out of trouble, health climbs back
  if (G.onFoot && !G.down && HERO.p && !HERO.p.dead && HERO.hp < HERO.maxHp && GT - (HERO.lastHurt || -99) > 6) HERO.hp = Math.min(HERO.maxHp, HERO.hp + 4 * dt);
  const F = PF(), M = MED.mesh; if (!M) return;
  for (let k = 0; k < MED.list.length; k++) {
    const m = MED.list[k]; if (m.t > 0) { m.t -= dt; continue; }
    if (!F || G.down || Math.hypot(F.x - m.x, F.z - m.z) > (G.onFoot ? 1.7 : 3.4) || G.plane) continue;
    if (G.onFoot && HERO.hp < HERO.maxHp - 1) { HERO.hp = Math.min(HERO.maxHp, HERO.hp + 50); feed('+50 health', 'green'); }
    else if (!G.onFoot && G.player && G.player.health < G.player.maxHp - 1) { G.player.health = Math.min(G.player.maxHp, G.player.health + G.player.maxHp * 0.3); feed('Quick patch-up for your ride', 'green'); }
    else if ((HERO.meds || 0) < MED.max) { HERO.meds = (HERO.meds || 0) + 1; feed(`Medkit saved for later (${HERO.meds}) · ${APP.touch ? 'tap HEAL' : 'press X'} to use`, 'green'); }
    else continue;
    SFX.ding(); m.t = 45;
  }
  for (let k = 0; k < 24; k++) {
    const m = MED.list[k];
    if (!m || m.t > 0) { M.setMatrixAt(k, _zeroM); continue; }
    _v1.set(m.x, heightAt(m.x, m.z) + 0.6 + Math.sin(GT * 3 + k) * 0.1, m.z); _q.setFromAxisAngle(UP, GT * 1.5 + k); _m.compose(_v1, _q, _s); M.setMatrixAt(k, _m);
  }
  M.instanceMatrix.needsUpdate = true;
  const n = HERO.meds || 0, el2 = $('#meds'); if (el2 && MED.shown !== n) { MED.shown = n; el2.hidden = !n; el2.textContent = `✚ ${n} medkit${n === 1 ? '' : 's'}${APP.touch ? '' : ' · X'}`; const hb = $('#touch [data-k=heal]'); if (hb) hb.hidden = !n; }
}
// first person on foot: aim where the crosshair points
function centerRayPoint() {
  camera.getWorldDirection(_v1); const o = camera.position;
  const h = rayCast(o.x, o.y, o.z, _v1.x, _v1.y, _v1.z, 320, G.player, true);
  return { x: h.x, y: h.y, z: h.z };
}
