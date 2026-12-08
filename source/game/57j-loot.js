// =====================================================================
//  LOOT: crates to crack open, workbenches to fit gun attachments, gasoline that burns, red fuel barrels,
//  and dynamite. Crates sit on the pavements all over every map and open when you walk or drive into them.
// =====================================================================
const CRATE_T = [
  { name: 'Wooden crate', respawn: 240, col: '#a8743f' },
  { name: 'Military crate', respawn: 420, col: '#55623c' },
  { name: 'Gold crate', respawn: 900, col: '#e0ac22' },
  { name: 'Box of dynamite', respawn: 300, col: '#c8302b' }];
const AMMO_DROP = { pistol: 30, smg: 75, shotgun: 12, rpg: 2, ak: 60, sniper: 8, minigun: 220, gl: 4, flamer: 120 };
const LOOT = { crates: [], benches: [], cMesh: [], bMesh: null, visT: 0, vis: [], bVis: [], bench: null, fullT: 0, toastT: 0 };
const _lb = [];

// ---------- what's inside ----------
function lootRoll(tier) {
  const out = [];
  const owned = WEAPONS.filter(w => w.mag && invHasGun(w.id));
  const ammo = big => { const w = pick(owned.length ? owned : [WEAPONS[1]]); out.push([AMMO_OF[w.id], Math.max(1, Math.round(AMMO_DROP[w.id] * (big ? 2.2 : 1) * rand(0.8, 1.3)))]); };
  const roll = (table, n) => {
    const tot = table.reduce((a, t) => a + t[2], 0);
    for (let k = 0; k < n; k++) {
      let r = Math.random() * tot, t = table[0]; for (const q of table) { r -= q[2]; if (r <= 0) { t = q; break; } }
      const n2 = Array.isArray(t[1]) ? Math.round(rand(t[1][0], t[1][1])) : t[1];
      if (t[0] === 'ammo') ammo(false); else if (t[0] === 'att') out.push(['x:' + pick(Object.keys(ATTS)), 1]); else out.push([t[0], n2]);
    }
  };
  if (tier === 3) { out.push(['dynamite', Math.round(rand(3, 6))]); if (Math.random() < 0.4) out.push(['gascan', 1]); return out; }
  if (tier === 0) {
    ammo(false);
    roll([['medkit', 1, 30], ['dynamite', [1, 2], 32], ['gascan', 1, 20], ['armor1', 1, 18], ['plate1', 1, 14], ['att', 1, 8], ['g:ak', 1, 5], ['ammo', 1, 25]], 2);
  } else if (tier === 1) {
    ammo(true); ammo(false);
    roll([['armor2', 1, 30], ['armor3', 1, 8], ['plate2', 1, 26], ['plate3', 1, 7], ['att', 1, 26], ['g:ak', 1, 18], ['g:gl', 1, 10], ['g:flamer', 1, 9], ['g:sniper', 1, 6], ['g:minigun', 1, 5], ['dynamite', [2, 4], 30], ['medkit', [1, 2], 20], ['gascan', 1, 10]], 3);
  } else {
    ammo(true); ammo(true);
    roll([['armor3', 1, 30], ['armor4', 1, 14], ['plate3', 1, 26], ['plate4', 1, 14], ['g:sniper', 1, 22], ['g:minigun', 1, 22], ['g:gl', 1, 10], ['g:flamer', 1, 10], ['att', 1, 30], ['dynamite', [4, 8], 20], ['medkit', [2, 3], 10]], 4);
  }
  return out;
}
// a gun you already carry turns into a pile of its ammo; a new one comes with some
function lootGive(list, title) {
  const got = [];
  for (let [id, n] of list) {
    const it = ITEMS[id]; if (!it) continue;
    if (it.kind === 'gun') {
      const w = WEAPONS.find(q => q.id === it.w), am = AMMO_OF[it.w];
      if (invHasGun(it.w)) { id = am; n = AMMO_DROP[it.w] * 2; }
      else { const k = invAdd(id, 1); if (k) { got.push([id, 1]); const n2 = Math.round(w.ammo0 * 0.5); if (invAdd(am, n2, true)) got.push([am, n2]); feed(`New gun: ${it.name}`, 'green'); } continue; }
    }
    const k = invAdd(id, n, true); if (k) got.push([id, k]);
  }
  if (got.length) lootToast(title, got);
  return got.length;
}
function lootToast(title, got) {
  const box = $('#loot'); if (!box) return;
  box.innerHTML = '<b></b>'; box.querySelector('b').textContent = title;
  for (const [id, n] of got.slice(0, 7)) { const it = ITEMS[id], r = document.createElement('div'); r.innerHTML = `<i style="background-image:url(${itemIcon(id)});border-color:${RAR[it.rar]}"></i><span></span>`; r.querySelector('span').textContent = `${it.name}${n > 1 ? ' ×' + n : ''}`; box.appendChild(r); }
  box.hidden = false; box.classList.remove('go'); void box.offsetWidth; box.classList.add('go'); LOOT.toastT = 4;
}

// ---------- models ----------
function crateGeo(t) {
  const P = [], c = CRATE_T[t].col;
  if (t === 0) { P.push(boxG(1.0, 0.7, 0.7, 0, 0.35, 0, C(c))); for (const y of [0.12, 0.58]) P.push(boxG(1.03, 0.08, 0.73, 0, y, 0, C('#6e4524'))); for (const x of [-0.46, 0.46]) P.push(boxG(0.09, 0.72, 0.73, x, 0.36, 0, C('#6e4524'))); }
  else if (t === 1) { P.push(boxG(1.15, 0.6, 0.62, 0, 0.3, 0, C(c))); P.push(boxG(1.18, 0.07, 0.65, 0, 0.56, 0, C('#3d4729'))); P.push(boxG(0.5, 0.14, 0.01, 0, 0.32, 0.315, C('#e8e2c8'))); for (const x of [-0.6, 0.6]) P.push(boxG(0.04, 0.08, 0.24, x, 0.42, 0, C('#2a2c30'))); for (const x of [-0.5, 0.5]) P.push(boxG(0.06, 0.6, 0.64, x, 0.3, 0, C('#3d4729'))); }
  else if (t === 2) { P.push(boxG(0.9, 0.55, 0.6, 0, 0.3, 0, C('#2b2421'))); P.push(boxG(0.94, 0.07, 0.64, 0, 0.58, 0, C(c))); P.push(boxG(0.94, 0.07, 0.64, 0, 0.04, 0, C(c))); for (const x of [-0.42, 0.42]) for (const z of [-0.28, 0.28]) P.push(boxG(0.08, 0.6, 0.08, x, 0.3, z, C(c))); P.push(boxG(0.12, 0.14, 0.02, 0, 0.42, 0.31, C(c))); }
  else { P.push(boxG(0.85, 0.5, 0.5, 0, 0.25, 0, C(c))); P.push(boxG(0.87, 0.14, 0.52, 0, 0.3, 0, C('#f2f2ef'))); for (let k = 0; k < 5; k++) { const s = new THREE.CylinderGeometry(0.05, 0.05, 0.36, 8); s.rotateZ(Math.PI / 2); s.translate(0, 0.55, -0.2 + k * 0.1); P.push(colorize(s, C('#d8392f'))); } }
  return mergeGeos(P);
}
function benchGeo() {
  const P = [], wood = C('#8a5a33'), dk = C('#3b3f46'), st = C('#7d8288');
  P.push(boxG(1.8, 0.08, 0.8, 0, 0.92, 0, wood));
  for (const x of [-0.82, 0.82]) for (const z of [-0.33, 0.33]) P.push(boxG(0.08, 0.92, 0.08, x, 0.46, z, dk));
  P.push(boxG(1.7, 0.05, 0.7, 0, 0.3, 0, wood));
  P.push(boxG(1.8, 1.1, 0.05, 0, 1.5, -0.4, C('#c9b28a'))); for (const [x, y] of [[-0.6, 1.7], [-0.3, 1.55], [0.2, 1.75], [0.55, 1.5]]) P.push(boxG(0.05, 0.3, 0.04, x, y, -0.36, st));
  P.push(boxG(0.22, 0.16, 0.2, 0.62, 1.04, 0.2, C('#2f5ea8'))); P.push(boxG(0.3, 0.06, 0.08, 0.62, 1.14, 0.2, st));
  P.push(boxG(0.5, 0.22, 0.26, -0.5, 1.07, 0.1, C('#c8302b'))); P.push(boxG(0.3, 0.05, 0.05, -0.5, 1.2, 0.1, dk));
  P.push(boxG(0.6, 0.05, 0.14, 0.05, 0.99, 0.12, dk));
  return mergeGeos(P);
}
function dynGeo() {
  const P = [];
  for (const [x, z] of [[-0.05, 0], [0.05, 0], [0, 0.08]]) { const s = new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8); s.translate(x, 0, z - 0.03); P.push(colorize(s, C('#c8302b'))); }
  P.push(boxG(0.2, 0.06, 0.17, 0, 0, 0.01, C('#3a2a1a')));
  P.push(boxG(0.012, 0.12, 0.012, 0, 0.22, 0, C('#2b2b2b')));
  return mergeGeos(P);
}
function canGeo() {
  const P = [];
  P.push(boxG(0.3, 0.38, 0.14, 0, 0, 0, C('#c62f2f'))); P.push(boxG(0.18, 0.04, 0.05, -0.02, 0.21, 0, C('#8f1f1f')));
  const sp = new THREE.CylinderGeometry(0.025, 0.03, 0.18, 8); sp.rotateZ(-0.8); sp.translate(0.15, 0.24, 0); P.push(colorize(sp, C('#3b3f46')));
  return mergeGeos(P);
}

// ---------- placing crates, benches and barrels ----------
function lootSpot(e, rng) {
  const A = W.nodes[e.a], B = W.nodes[e.b], L = e.len || Math.hypot(B.x - A.x, B.z - A.z); if (!A || !B || L < 36) return null;
  const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, s = (W.hw || 6) + 10 + rng() * (L - 2 * (W.hw || 6) - 20), side = rng() < 0.5 ? 1 : -1, off = (W.hw || 6) + 3.2;
  const x = A.x + dx * s - dz * off * side, z = A.z + dz * s + dx * off * side;
  return lootFree(x, z) ? { x, z, h: Math.atan2(dx, dz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2) } : null;
}
function lootFree(x, z) {
  if (W.waters && waterAt(x, z)) return false;
  if (W.bounds && (x < W.bounds.x0 + 20 || x > W.bounds.x1 - 20 || z < W.bounds.z0 + 20 || z > W.bounds.z1 - 20)) return false;
  W.boxGrid.query(x - 1.4, z - 1.4, x + 1.4, z + 1.4, _lb);
  for (const b of _lb) if (!b.gone && x > b.x0 - 0.9 && x < b.x1 + 0.9 && z > b.z0 - 0.9 && z < b.z1 + 0.9) return false;
  return true;
}
// a free spot within a few metres of a point (a shop door, the site gate)
function lootNear(x, z, r0, r1, rng) {
  for (let k = 0; k < 24; k++) { const a = rng() * TAU, r = r0 + rng() * (r1 - r0), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (lootFree(px, pz)) return { x: px, z: pz, h: rng() * TAU }; }
  return null;
}
function setupLoot() {
  for (const m of LOOT.cMesh) if (m) { scene.remove(m); m.dispose && m.dispose(); }
  if (LOOT.bMesh) { scene.remove(LOOT.bMesh); LOOT.bMesh.dispose && LOOT.bMesh.dispose(); }
  LOOT.crates = []; LOOT.benches = []; LOOT.cMesh = []; LOOT.bMesh = null; LOOT.visT = 0; LOOT.bench = null; closeBench();
  gasReset(); dynReset();
  const rng = mulberry32(5150 + (W.sid || W.id || '').length * 31 + ((W.id || 'x').charCodeAt(0) * 7));
  const big = !!W.big, cell = big ? 400 : 95, cap = big ? 2600 : 60, taken = new Set();
  const key = (x, z, c) => Math.floor(x / c) + ',' + Math.floor(z / c);
  const tierOf = () => { const r = rng(); return r < 0.15 ? 3 : r < 0.68 ? 0 : r < 0.92 ? 1 : 2; };
  const addCrate = (p, t) => { LOOT.crates.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), h: p.h, t, open: 0 }); };
  const addBench = p => { if (!p) return; for (const b of LOOT.benches) if (Math.hypot(b.x - p.x, b.z - p.z) < 60) return; LOOT.benches.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), h: p.h }); };
  // benches and dynamite where you'd expect them: by the gun stores, the building site, the army base
  for (const st of SHOP.list) {
    if (st.kind === 'gun') addBench(lootNear(st.dx != null ? st.dx : st.mx, st.dz != null ? st.dz : st.mz, 2.5, 7, rng));
    if (st.kind === 'gas') for (let k = 0; k < 3; k++) { const p = lootNear(st.gx, st.gz, 9, 16, rng); if (p) gasBarrel(p.x, p.z); }
  }
  if (W.construct) { const c = W.construct; addBench(lootNear(c.cx, c.cz, 8, 22, rng)); for (let k = 0; k < 3; k++) { const p = lootNear(c.cx, c.cz, 6, 24, rng); if (p) addCrate(p, 3); } for (let k = 0; k < 4; k++) { const p = lootNear(c.cx, c.cz, 6, 24, rng); if (p) gasBarrel(p.x, p.z); } }
  if (W.tankSpots && W.tankSpots.length) { const T = W.tankSpots, cx = T.reduce((a, p) => a + p.x, 0) / T.length, cz = T.reduce((a, p) => a + p.z, 0) / T.length; addBench(lootNear(cx, cz, 14, 40, rng)); for (let k = 0; k < 3; k++) { const p = lootNear(cx, cz, 12, 45, rng); if (p) addCrate(p, k ? 1 : 3); } for (let k = 0; k < 5; k++) { const p = lootNear(cx, cz, 12, 45, rng); if (p) gasBarrel(p.x, p.z); } }
  // crates spread along the pavements: at most one per block-sized cell
  const E = W.edges || [], order = E.map((e, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
  let benchN = 0;
  for (const i of order) {
    if (LOOT.crates.length >= cap) break;
    const p = lootSpot(E[i], rng); if (!p) continue;
    const k = key(p.x, p.z, cell); if (taken.has(k)) continue; taken.add(k);
    addCrate(p, tierOf());
    if (rng() < 0.12) { const q = lootNear(p.x, p.z, 3, 8, rng); if (q) { gasBarrel(q.x, q.z); if (rng() < 0.6) gasBarrel(q.x + 0.75, q.z + 0.2); } }
    if (rng() < (big ? 0.05 : 0.12) && benchN < (big ? 160 : 8)) { const q = lootNear(p.x, p.z, 2.5, 6, rng); if (q) { const n0 = LOOT.benches.length; addBench(q); if (LOOT.benches.length > n0) benchN++; } }
  }
  // instanced meshes, filled with the ones near you (lootVis)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  for (let t = 0; t < 4; t++) {
    const m = new THREE.InstancedMesh(crateGeo(t), t === 2 ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6, emissive: C('#5a3d00'), emissiveIntensity: 0.6 }) : mat, 160);
    m.count = 0; m.castShadow = true; m.frustumCulled = false; scene.add(m); LOOT.cMesh.push(m);
  }
  LOOT.bMesh = new THREE.InstancedMesh(benchGeo(), mat, 24); LOOT.bMesh.count = 0; LOOT.bMesh.castShadow = true; LOOT.bMesh.frustumCulled = false; scene.add(LOOT.bMesh);
  lootVis(true);
}
// only the crates and benches within a few hundred metres are drawn
function lootVis(force) {
  const F = PF(); if (!F || !LOOT.cMesh.length) return;
  const R2 = 320 * 320, n = [0, 0, 0, 0];
  LOOT.vis.length = 0;
  for (const c of LOOT.crates) {
    if (c.open > 0 || (c.x - F.x) ** 2 + (c.z - F.z) ** 2 > R2) continue;
    const m = LOOT.cMesh[c.t]; if (n[c.t] >= 160) continue;
    _v1.set(c.x, c.y, c.z); _q.setFromAxisAngle(UP, c.h); _s.set(1, 1, 1); _m.compose(_v1, _q, _s); m.setMatrixAt(n[c.t]++, _m); LOOT.vis.push(c);
  }
  for (let t = 0; t < 4; t++) { LOOT.cMesh[t].count = n[t]; LOOT.cMesh[t].instanceMatrix.needsUpdate = true; }
  let nb = 0; LOOT.bVis.length = 0;
  for (const b of LOOT.benches) { if (nb >= 24 || (b.x - F.x) ** 2 + (b.z - F.z) ** 2 > R2) continue; _v1.set(b.x, b.y, b.z); _q.setFromAxisAngle(UP, b.h); _m.compose(_v1, _q, _s); LOOT.bMesh.setMatrixAt(nb++, _m); LOOT.bVis.push(b); }
  LOOT.bMesh.count = nb; LOOT.bMesh.instanceMatrix.needsUpdate = true;
}
function updateLoot(dt) {
  const F = PF(); if (!F) return;
  LOOT.visT -= dt; let changed = false;
  for (const c of LOOT.crates) if (c.open > 0) { c.open -= dt; if (c.open <= 0) { if (Math.hypot(c.x - F.x, c.z - F.z) < 60) c.open = 20; else changed = true; } }
  if (LOOT.visT <= 0 || changed) { LOOT.visT = 0.4; lootVis(); }
  // walk or drive into a crate to crack it open
  const foot = G.onFoot && HERO.p && !HERO.p.rag && !G.down, car = !G.onFoot && !G.plane && G.player && !G.down;
  if (foot || car) {
    const R = foot ? 1.35 : (G.player.halfW || 1) + 1.6, y = F.y || 0;
    for (const c of LOOT.vis) {
      if (c.open > 0 || Math.abs(c.x - F.x) > R || Math.abs(c.z - F.z) > R || Math.hypot(c.x - F.x, c.z - F.z) > R || Math.abs(y - c.y) > 3) continue;
      if (invUsed() >= BAG_SIZE && INV.hot.indexOf(null) < 0) { if (GT > LOOT.fullT) { LOOT.fullT = GT + 4; feed('Backpack full: drop something (Tab) to open crates', 'red'); } break; }
      c.open = CRATE_T[c.t].respawn; LOOT.visT = 0;
      lootGive(lootRoll(c.t), CRATE_T[c.t].name);
      SFX.ding(); SFX.door();
      for (let k = 0; k < 14; k++) FX.debris.emit(c.x + rand(-0.4, 0.4), c.y + 0.5, c.z + rand(-0.4, 0.4), rand(-3, 3), rand(2, 5), rand(-3, 3), rand(0.8, 1.4), rand(0.06, 0.12), c.t === 2 ? COL.spark : COL.dust, 1, 18, 0.4, 0, 3);
      G.stats.crates = (G.stats.crates || 0) + 1;
    }
  }
  // gold crates glint so you can spot them from down the street
  if (Math.random() < dt * 6) for (const c of LOOT.vis) if (c.t === 2 && (c.x - F.x) ** 2 + (c.z - F.z) ** 2 < 90 * 90 && Math.random() < 0.35) FX.fire.emit(c.x + rand(-0.4, 0.4), c.y + rand(0.5, 0.8), c.z + rand(-0.4, 0.4), 0, rand(0.4, 1), 0, rand(0.3, 0.6), rand(0.08, 0.16), COL.spark, 1, 0, 0.5, 0, 3);
  LOOT.bench = null;
  if (foot) for (const b of LOOT.bVis) if (Math.hypot(b.x - F.x, b.z - F.z) < 2.3) { LOOT.bench = b; break; }
  if (BENCH.open && (!LOOT.bench || !foot)) closeBench();
  if (LOOT.toastT > 0) { LOOT.toastT -= dt; if (LOOT.toastT <= 0) { const b = $('#loot'); if (b) b.hidden = true; } }
  updateGas(dt); updateDynamite(dt); updateHand();
}

// ---------- the workbench: fit and remove attachments ----------
const BENCH = { open: false };
function openBench() {
  if (BENCH.open) return; BENCH.open = true; const box = $('#bench'); if (!box) return;
  for (const k in KEYS) KEYS[k] = false; ARMS.mouse.down = false; if (document.pointerLockElement) document.exitPointerLock();
  box.hidden = false; renderBench(); SFX.door(); const xb = box.querySelector('.ihead button'); if (xb) xb.onclick = closeBench;
}
function closeBench() { if (!BENCH.open) return; BENCH.open = false; const box = $('#bench'); if (box) box.hidden = true; }
function renderBench() {
  const list = $('#benchList'); if (!list) return; list.innerHTML = '';
  const guns = WEAPONS.filter(w => w.mag && invHasGun(w.id));
  if (!guns.length) { list.innerHTML = '<p>You have no guns to work on.</p>'; return; }
  for (const w of guns) {
    const row = document.createElement('div'); row.className = 'brow';
    row.innerHTML = `<i style="background-image:url(${itemIcon('g:' + w.id)})"></i><b></b><div class="bslots"></div>`; row.querySelector('b').textContent = w.name;
    const slots = row.querySelector('.bslots'); if (!Object.keys(ATTS).some(k => ATTS[k].fits.includes(w.id))) slots.innerHTML = '<small style="color:var(--muted)">Nothing fits this one</small>';
    for (const k in ATTS) {
      if (!ATTS[k].fits.includes(w.id)) continue;
      const on = attOn(w.id, k), have = invCount('x:' + k), b = document.createElement('button'); b.type = 'button';
      b.className = on ? 'on' : have ? 'can' : ''; b.disabled = !on && !have;
      b.innerHTML = `<i style="background-image:url(${itemIcon('x:' + k)})"></i><span></span>`;
      b.querySelector('span').textContent = on ? `${ATTS[k].name} · remove` : have ? `Fit ${ATTS[k].name} (${have})` : `${ATTS[k].name}: none`;
      b.title = ATTS[k].desc;
      b.onclick = () => { benchToggle(w.id, k); renderBench(); };
      slots.appendChild(b);
    }
    list.appendChild(row);
  }
}
function benchToggle(w, k) {
  const A = INV.att[w] || (INV.att[w] = {});
  if (A[k]) { if (!invAdd('x:' + k, 1)) return; delete A[k]; const i = WEAPONS.findIndex(q => q.id === w); if (ARMS.mag[i] > magSize(i)) { ARMS.ammo[i] = ARMS.ammo[i] + ARMS.mag[i] - magSize(i); ARMS.mag[i] = magSize(i); } feed(`Took the ${ATTS[k].name} off`); }
  else { if (!invTake('x:' + k, 1)) return; A[k] = true; feed(`Fitted ${/^[AEIOU]/.test(ATTS[k].name) ? 'an' : 'a'} ${ATTS[k].name} to the ${WEAPONS.find(q => q.id === w).name}`, 'green'); }
  SFX.reload(); invChanged(); if (BENCH.open) renderBench();
}

// ---------- gasoline ----------
const GAS = { list: [], grid: new Map(), mesh: null, max: 700, pouring: false, left: 60, lastX: 1e9, lastZ: 1e9, lastT: 0, dirty: true, checkT: 0, barrels: [], bMesh: null, bVisT: 0, peds: new Set(), cars: new Set(), igniteT: 0 };
const GAS_CELL = 2, GAS_COL = new THREE.Color(0.22, 0.17, 0.08), GAS_FRESH = new THREE.Color('#3a3220'), GAS_BURNT = new THREE.Color('#0d0a07');
const gasKey = (x, z) => (Math.floor(x / GAS_CELL) + 40000) * 100000 + (Math.floor(z / GAS_CELL) + 40000);
function gasReset() {
  GAS.list.length = 0; GAS.grid.clear(); GAS.dirty = true; GAS.peds.clear(); GAS.cars.clear(); GAS.pouring = false;
  GAS.barrels.length = 0; GAS.lastX = GAS.lastZ = 1e9;
  if (!GAS.mesh) {
    const g = new THREE.CircleGeometry(1, 18); g.rotateX(-Math.PI / 2);
    GAS.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0.45, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), GAS.max);
    GAS.mesh.frustumCulled = false; GAS.mesh.renderOrder = 3; GAS.mesh.count = 0; GAS.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < GAS.max; k++) GAS.mesh.setColorAt(k, GAS_FRESH);
    scene.add(GAS.mesh);
    const P = [], c = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14); c.translate(0, 0.45, 0); P.push(colorize(c, C('#b3261e')));
    for (const y of [0.3, 0.62]) { const r = new THREE.CylinderGeometry(0.315, 0.315, 0.04, 14); r.translate(0, y, 0); P.push(colorize(r, C('#7d1a14'))); }
    const t = new THREE.CylinderGeometry(0.27, 0.27, 0.02, 14); t.translate(0, 0.905, 0); P.push(colorize(t, C('#3b3f46')));
    P.push(boxG(0.26, 0.13, 0.02, 0, 0.47, 0.305, C('#f2c230')));
    GAS.bMesh = new THREE.InstancedMesh(mergeGeos(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 }), 80);
    GAS.bMesh.frustumCulled = false; GAS.bMesh.castShadow = true; GAS.bMesh.count = 0; scene.add(GAS.bMesh);
  }
  GAS.mesh.count = 0; GAS.bMesh.count = 0;
}
function gasAdd(x, y, z, r) {
  if (GAS.list.length >= GAS.max) { const i = GAS.list.findIndex(p => !p.burn); if (i < 0) return null; gasDrop(GAS.list[i], i); }
  const p = { x, y, z, r, ign: 0, burn: 0, end: 0, rot: Math.random() * TAU, sq: rand(0.75, 1), k: gasKey(x, z) };
  GAS.list.push(p); let a = GAS.grid.get(p.k); if (!a) GAS.grid.set(p.k, a = []); a.push(p); GAS.dirty = true; return p;
}
function gasDrop(p, i) {
  if (i == null) i = GAS.list.indexOf(p); if (i >= 0) GAS.list.splice(i, 1);
  const a = GAS.grid.get(p.k); if (a) { const j = a.indexOf(p); if (j >= 0) a.splice(j, 1); if (!a.length) GAS.grid.delete(p.k); }
  GAS.dirty = true;
}
function gasEach(x, z, R, fn) {
  const c0 = Math.floor((x - R) / GAS_CELL), c1 = Math.floor((x + R) / GAS_CELL), d0 = Math.floor((z - R) / GAS_CELL), d1 = Math.floor((z + R) / GAS_CELL);
  for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) { const a = GAS.grid.get((i + 40000) * 100000 + (j + 40000)); if (a) for (let k = a.length - 1; k >= 0; k--) { const p = a[k]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < (R + p.r) ** 2) fn(p); } }
}
// anything hot enough lights the gasoline it touches; the flame then runs along the trail
function gasIgnite(x, z, R, delay, y) {
  let n = 0; gasEach(x, z, R, p => { if (p.burn || (y != null && Math.abs(p.y - y) > 2.5)) return; const t = GT + (delay || 0) + Math.hypot(p.x - x, p.z - z) * 0.015; if (!p.ign || t < p.ign) p.ign = t; n++; });
  return n;
}
// a bullet landing in (or skimming over) a puddle sets it off
function gasShot(o, d, h) {
  if (!GAS.list.length && !GAS.barrels.length) return;
  if (gasIgnite(h.x, h.z, 1.1, 0, h.y) && GT > GAS.igniteT) { GAS.igniteT = GT + 1; SFX.whoosh(); }
  for (const b of GAS.barrels) {   // the barrels: a 0.3 m drum the ray passes through
    if (b.st) continue; const fx = o.x - b.x, fz = o.z - b.z, a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
    const b2 = 2 * (fx * d.x + fz * d.z), cc = fx * fx + fz * fz - 0.11, disc = b2 * b2 - 4 * a * cc; if (disc < 0) continue;
    const t = (-b2 - Math.sqrt(disc)) / (2 * a); if (t < 0 || t > h.t + 0.3) continue;
    const y = o.y + d.y * t; if (y < b.y - 0.1 || y > b.y + 1.0) continue;
    barrelBurst(b, 'hero', true, 0.9); sparks(b.x, y, b.z, 6); break;
  }
}
function gasBlast(x, y, z, R) {
  if (!GAS.list.length && !GAS.barrels.length) return;
  gasIgnite(x, z, R, 0.02);
  for (const b of GAS.barrels) if (!b.st && (b.x - x) ** 2 + (b.z - z) ** 2 < (R * 0.8) ** 2) barrelBurst(b, null, true, rand(0.25, 0.6));
}
function gasBarrel(x, z) { GAS.barrels.push({ x, z, y: heightAt(x, z), st: 0, t: 0, src: null }); }
function barrelBurst(b, src, ignite, fuse) {
  if (b.st) return; b.st = 1; b.t = GT + (fuse || rand(1, 1.5)); b.src = src || b.src;
  for (let k = 0; k < 9; k++) { const a = Math.random() * TAU, r = k ? rand(0.6, 2.4) : 0; gasAdd(b.x + Math.cos(a) * r, b.y, b.z + Math.sin(a) * r, rand(0.6, 0.85)); }
  if (ignite) gasIgnite(b.x, b.z, 0.8, 0.05);
  GAS.bVisT = 0;
}
function updateGas(dt) {
  // pouring: a trail behind you as you walk, or out of the back of the car
  const can = INV.tool === 'gascan' && invCount('gascan') > 0;
  if (GAS.pouring && can && !G.down) {
    let sx, sy, sz, gy, gap = 0.5;
    if (G.onFoot && HERO.p && !HERO.p.rag) { const p = HERO.p, Q = p.pts; sx = Q[21] + Math.sin(p.h) * 0.3; sy = Q[22]; sz = Q[23] + Math.cos(p.h) * 0.3; gy = p.y; }
    else if (!G.onFoot && G.player && !G.plane) { const v = G.player, P2 = localToWorld(v, 0, 0.5, v.rear - 0.2); sx = P2.x; sy = P2.y; sz = P2.z; gy = v.y; gap = clamp(Math.abs(v.vf || 0) * 0.045, 0.55, 1.4); }
    if (sx != null) {
      if (Math.random() < 0.8) FX.debris.emit(sx, sy, sz, rand(-0.3, 0.3), -1, rand(-0.3, 0.3), 0.4, rand(0.03, 0.05), GAS_COL, 0.9, 14, 0.2, 0, 3);
      const moved = Math.hypot(sx - GAS.lastX, sz - GAS.lastZ);
      if (moved > gap || (GT - GAS.lastT > 0.4 && moved > 0.25)) {
        const ground = Math.max(heightAt(sx, sz), Math.min(gy, roofAt(sx, sz, gy + 0.3)));
        gasAdd(sx, Math.max(ground, gy > ground + 0.5 ? ground : gy), sz, rand(0.55, 0.75)); GAS.lastX = sx; GAS.lastZ = sz; GAS.lastT = GT;
        if (--GAS.left <= 0) { GAS.left = 60; if (!godOn()) invTake('gascan', 1); feed(invCount('gascan') ? 'Can empty. Opened the next one' : 'Out of gasoline', invCount('gascan') ? null : 'red'); INV.dirty = true; }
        INV.uiDirty = true; HUD.wt = null;
      }
    }
  } else if (!GAS.pouring) { GAS.lastX = GAS.lastZ = 1e9; }
  // lighting up and burning down
  let started = 0;
  for (let i = GAS.list.length - 1; i >= 0; i--) {
    const p = GAS.list[i];
    if (p.burn) { if (GT >= p.end) { gasDrop(p, i); if (Math.abs(p.y - heightAt(p.x, p.z)) < 0.3) DECALS.splat(p.x, p.z, p.r * 2.4, 1); } continue; }
    if (p.ign && GT >= p.ign) {
      p.burn = 1; p.end = GT + rand(6, 9); started++; GAS.dirty = true;
      BOOM.fires.push({ x: p.x, z: p.z, r: p.r * 1.25, t: 0, life: p.end - GT, y: p.y, gas: true });
      gasEach(p.x, p.z, 1.7, q => { if (!q.burn && !q.ign) q.ign = GT + rand(0.08, 0.14); });
      for (const b of GAS.barrels) if (!b.st && (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < 2.2) barrelBurst(b, 'hero', true, rand(0.6, 1.2));
    }
  }
  if (started && Math.random() < 0.3) SFX.whoosh();
  // what else sets it off, and what it sets alight: checked a few times a second
  GAS.checkT -= dt;
  if (GAS.checkT <= 0) {
    GAS.checkT = 0.15;
    if (GAS.list.length) {
      for (const f of BOOM.fires) if (!f.gas && f.t < f.life) gasIgnite(f.x, f.z, f.r + 0.5, 0.05);
      for (const v of VEH.list) if ((v.wrecked && v.burnT > 0) || (v.fireT > 0)) gasIgnite(v.x, v.z, 2.6, 0.1);
      const F = PF();
      for (const q of PED.list) {
        if (!q.active || q.isHero || q.dead || q.burnT > GT || (F && (q.x - F.x) ** 2 + (q.z - F.z) ** 2 > 200 * 200)) continue;
        const x = q.rag ? q.rag.pos[24] : q.x, z = q.rag ? q.rag.pos[26] : q.z; let hot = false;
        gasEach(x, z, 0.4, p => { if (p.burn) hot = true; }); if (hot) burnPed(q, true);
      }
      for (const v of VEH.list) {
        if (v.wrecked || v.remote || v.sunk || (F && (v.x - F.x) ** 2 + (v.z - F.z) ** 2 > 200 * 200)) continue;
        let hot = false; gasEach(v.x, v.z, (v.halfW || 1) + 0.6, p => { if (p.burn) hot = true; }); if (hot) burnCar(v, 5);
      }
    }
  }
  // people and cars on fire
  for (const q of GAS.peds) {
    if (!q.active || q.burnT <= GT) { GAS.peds.delete(q); continue; }
    const x = q.rag ? q.rag.pos[24] : q.x, y = q.rag ? q.rag.pos[25] : q.y + 1, z = q.rag ? q.rag.pos[26] : q.z;
    if (Math.random() < 0.7) FX.fire.emit(x + rand(-0.25, 0.25), y + rand(-0.3, 0.5), z + rand(-0.25, 0.25), rand(-0.3, 0.3), rand(1.5, 3), rand(-0.3, 0.3), rand(0.3, 0.5), rand(0.35, 0.6), COL.fire, 0.9, -2, 1.2, 0.4, 4);
    if (!q.dead) { q.hp = (q.hp == null ? 40 : q.hp) - 14 * dt; if (!q.rag) panic(q, x + rand(-2, 2), z + rand(-2, 2), 2); if (q.hp <= 0) killPed(q, q.burnBy); }
  }
  for (const v of GAS.cars) {
    if (!VEH.list.includes(v) || v.wrecked || !(v.fireT > 0)) { GAS.cars.delete(v); continue; }
    v.fireT -= dt; damageVehicle(v, 9 * dt, v.burnBy ? (G.player || 'hero') : null);
    if (Math.random() < 0.8) { const fx = Math.sin(v.h), fz = Math.cos(v.h); FX.fire.emit(v.x + fx * (v.front - 0.9) + rand(-0.5, 0.5), v.y + v.height * 0.8, v.z + fz * (v.front - 0.9) + rand(-0.5, 0.5), rand(-0.4, 0.4), rand(2, 3.5), rand(-0.4, 0.4), rand(0.4, 0.7), rand(0.6, 1.1), COL.fire, 0.9, -1, 0.8, 0.5, 4); }
  }
  // barrels: a burst one blows a few seconds later; taken ones come back while you're away
  const F = PF();
  for (const b of GAS.barrels) {
    if (b.st === 1) { if (Math.random() < 0.5) FX.fire.emit(b.x, b.y + 0.95, b.z, rand(-0.3, 0.3), rand(2, 3), rand(-0.3, 0.3), 0.4, 0.4, COL.fireHot, 1, -1, 1, 0.3, 4); if (GT >= b.t) { b.st = 2; b.t = GT + 300; GAS.bVisT = 0; if (isPlayerSrc(b.src || 'hero')) G.stats.barrels = (G.stats.barrels || 0) + 1; explode(b.x, b.y + 0.5, b.z, 1.6, b.src || 'hero'); gasIgnite(b.x, b.z, 3, 0); } }
    else if (b.st === 2 && GT > b.t && F && Math.hypot(F.x - b.x, F.z - b.z) > 90) { b.st = 0; GAS.bVisT = 0; }
    else if (!b.st && F && !G.onFoot && G.player && Math.abs(F.x - b.x) < 3 && Math.abs(F.z - b.z) < 3 && Math.hypot(F.x - b.x, F.z - b.z) < (G.player.halfW || 1) + 0.5 && F.speed > 5) barrelBurst(b, G.player, true, 0.5);
  }
  GAS.bVisT -= dt;
  if (GAS.bVisT <= 0 && F) {
    GAS.bVisT = 0.5; let n = 0;
    for (const b of GAS.barrels) { if (b.st === 2 || n >= 80 || (b.x - F.x) ** 2 + (b.z - F.z) ** 2 > 250 * 250) continue; _v1.set(b.x, b.y, b.z); _q.identity(); _s.set(1, 1, 1); _m.compose(_v1, _q, _s); GAS.bMesh.setMatrixAt(n++, _m); }
    GAS.bMesh.count = n; GAS.bMesh.instanceMatrix.needsUpdate = true;
  }
  if (GAS.dirty) {
    GAS.dirty = false; const M = GAS.mesh; let n = 0;
    for (const p of GAS.list) { _v1.set(p.x, p.y + 0.035 + (n % 5) * 0.002, p.z); _q.setFromAxisAngle(UP, p.rot); _s.set(p.r, 1, p.r * p.sq); _m.compose(_v1, _q, _s); M.setMatrixAt(n, _m); M.setColorAt(n, p.burn ? GAS_BURNT : GAS_FRESH); n++; }
    _s.set(1, 1, 1); M.count = n; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }
}
function burnPed(q, byPlayer) { if (q.isHero || q.dead) return; if (!(q.burnT > GT)) { q.burnBy = byPlayer; if (byPlayer) { addHeat(0.3, 1, true); G.stats.burned = (G.stats.burned || 0) + 1; } SFX.scream(q.x, q.z); } q.burnT = GT + 5; GAS.peds.add(q); }
function burnCar(v, t, byPlayer) { if (v.wrecked || v.remote) return; v.fireT = Math.max(v.fireT || 0, t); v.burnBy = byPlayer !== false; GAS.cars.add(v); if (v.ai && !v.ai.angry) v.ai.angry = 4; }

// ---------- the flamethrower ----------
function flameShot(o, dx, dy, dz, w) {
  for (let k = 0; k < 7; k++) { const s = rand(16, 24); FX.fire.emit(o.x + dx * 0.3, o.y, o.z + dz * 0.3, dx * s + rand(-1.6, 1.6), dy * s + rand(-0.8, 1.6), dz * s + rand(-1.6, 1.6), rand(0.5, 0.75), rand(0.25, 0.55), Math.random() < 0.3 ? COL.fireHot : COL.fire, 1, -3, 1.6, 2.2, 4); }
  if (Math.random() < 0.3) FX.smoke.emit(o.x + dx * 6, o.y + 1, o.z + dz * 6, dx * 3, rand(1.5, 3), dz * 3, rand(1.5, 2.5), rand(0.6, 1.1), COL.dark, 0.35, -0.2, 0.4, 1, 4);
  const R = w.range, h = rayCast(o.x, o.y, o.z, dx, dy, dz, R, G.player, true), reach = h.t;
  const inCone = (x, y, z) => { const ex = x - o.x, ey = y - o.y, ez = z - o.z, t = ex * dx + ey * dy + ez * dz; if (t < 0 || t > reach + 1.5) return false; const lat = Math.hypot(ex - dx * t, ey - dy * t, ez - dz * t); return lat < 0.8 + t * 0.12; };
  for (const q of PED.list) { if (!q.active || q.isHero || q.dead || q.remote) continue; const x = q.rag ? q.rag.pos[24] : q.x, y = q.rag ? q.rag.pos[25] : q.y + 1, z = q.rag ? q.rag.pos[26] : q.z; if (inCone(x, y, z)) { burnPed(q, true); q.hp = (q.hp == null ? 40 : q.hp) - 4; if (!q.rag && Math.random() < 0.3) toRagdoll(q, dx * 3, dz * 3, 2, null); } }
  for (const v of VEH.list) { if (v === G.player || v.wrecked) continue; if (inCone(v.x, v.y + 0.8, v.z)) { if (v.remote) { netHit(v.remote, 3); continue; } burnCar(v, 4); damageVehicle(v, 2, G.player || 'hero'); v.lastPlayerHit = GT; } }
  gasIgnite(h.x, h.z, 1.4, 0, h.y); for (let t = 2; t < reach; t += 2) gasIgnite(o.x + dx * t, o.z + dz * t, 0.7, 0, o.y + dy * t);
  for (const b of GAS.barrels) if (!b.st && inCone(b.x, b.y + 0.5, b.z)) barrelBurst(b, 'hero', true, 0.8);
  if (h.type === 'heli') heliDamage(3, true);
  if ((h.type === 'ground' || h.type === 'world') && Math.random() < 0.18) BOOM.fires.push({ x: h.x, z: h.z, r: 1, t: 0, life: rand(2.5, 4), y: h.type === 'world' ? h.y : undefined, gas: true });
}

// ---------- dynamite ----------
const TNT = { list: [], geo: null, mat: null, tip: false };
function dynReset() { for (const d of TNT.list) scene.remove(d.m); TNT.list.length = 0; }
function throwDynamite(mouse) {
  if (!invCount('dynamite') || G.plane || G.down) return;
  if (weaponsBanned()) { feed('Not on school grounds', 'red'); return; }
  if (!TNT.geo) { TNT.geo = dynGeo(); TNT.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); }
  let ox, oy, oz, dx, dy, dz, hd, rel = true, from = null, base = null;
  if (G.onFoot) {
    const p = HERO.p; if (!p || p.rag) return;
    const T = !mouse || CAM.fpFoot || (CAM.sl && rbxFoot()) || document.pointerLockElement ? centerRayPoint() : mouseRayPoint(null);
    ox = p.x + Math.sin(p.h) * 0.4; oy = p.y + 1.6; oz = p.z + Math.cos(p.h) * 0.4;
    dx = T.x - ox; dy = T.y - oy; dz = T.z - oz; hd = Math.hypot(dx, dz);
    if (hd < 6) { camera.getWorldDirection(_v1); const a = Math.hypot(_v1.x, _v1.z) > 0.2 ? Math.atan2(_v1.x, _v1.z) : p.h; dx = Math.sin(a) * 22; dz = Math.cos(a) * 22; dy = heightAt(ox + dx, oz + dz) - oy; hd = 22; }
    p.h = Math.atan2(dx, dz); HERO.punchT = 0.45;
  } else {
    const v = G.player; if (!v) return; from = v;
    ox = v.x; oy = v.y + (v.height || 1.4) + 0.3; oz = v.z;
    if (mouse && !document.pointerLockElement && !APP.touch) { const T = mouseRayPoint(v); dx = T.x - ox; dy = T.y - oy; dz = T.z - oz; hd = Math.hypot(dx, dz); if (hd > 6) rel = false; }
    if (rel) { camera.getWorldDirection(_v1); const a = Math.hypot(_v1.x, _v1.z) > 0.2 ? Math.atan2(_v1.x, _v1.z) : v.h; dx = Math.sin(a) * 26; dz = Math.cos(a) * 26; dy = heightAt(ox + dx, oz + dz) - oy; hd = 26; base = v; }
  }
  if (hd > 55) { const k = 55 / hd; dx *= k; dy *= k; dz *= k; hd = 55; }
  const t = clamp(hd / 24, 0.35, 1.7);
  const d = { m: new THREE.Mesh(TNT.geo, TNT.mat), x: ox, y: oy, z: oz, vx: dx / t + (base ? base.vx : 0), vy: Math.min(28, dy / t + 9 * t), vz: dz / t + (base ? base.vz : 0), fuse: 3, t: 0, spin: rand(-10, 10), from, clear: !from };
  d.m.castShadow = true; d.m.position.set(ox, oy, oz); scene.add(d.m); TNT.list.push(d);
  if (!godOn()) invTake('dynamite', 1); ARMS.cool = Math.max(ARMS.cool, 0.4); SFX.whoosh();
  if (!TNT.tip) { TNT.tip = true; feed('Dynamite lit: 3 seconds. Stand well back!', 'red'); }
}
function dynHit(d, px, py, pz) {
  const x = d.x, y = d.y, z = d.z;
  const gh = heightAt(x, z);
  if (y < gh + 0.06) { d.y = gh + 0.06; if (d.vy < -1.5) SFX.thud && SFX.thud(Math.abs(d.vy) * 2, x, z); d.vy = Math.abs(d.vy) * 0.28; d.vx *= 0.55; d.vz *= 0.55; if (d.vy < 0.8) d.vy = 0; d.ground = true; }
  W.boxGrid.query(x - 0.2, z - 0.2, x + 0.2, z + 0.2, _lb);
  for (const b of _lb) {
    if (b.gone || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || y > b.h || (b.y0 != null && y < b.y0)) continue;
    if (py >= b.h - 0.08) { d.y = b.h + 0.06; d.vy = Math.abs(d.vy) * 0.28; d.vx *= 0.55; d.vz *= 0.55; if (d.vy < 0.8) d.vy = 0; d.ground = true; }
    else { if (px <= b.x0 || px >= b.x1) { d.x = px; d.vx = -d.vx * 0.35; } if (pz <= b.z0 || pz >= b.z1) { d.z = pz; d.vz = -d.vz * 0.35; } if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1) { d.x = px; d.z = pz; d.vx *= -0.3; d.vz *= -0.3; } }
    break;
  }
  for (const v of VEH.list) {
    const ex = d.x - v.x, ez = d.z - v.z; if (ex * ex + ez * ez > 20 || v.sunk) continue;
    const fx = Math.sin(v.h), fz = Math.cos(v.h), lf = ex * fx + ez * fz, lr = ex * fz - ez * fx;
    const inside = lf > v.rear - 0.15 && lf < v.front + 0.15 && Math.abs(lr) < (v.halfW || 1) + 0.15 && d.y > v.y - 0.2 && d.y < v.y + (v.height || 1.4) + 0.1;
    if (v === d.from && !d.clear) { if (!inside) d.clear = true; continue; }
    if (inside) { d.x = px; d.z = pz; if (py > v.y + (v.height || 1.4) * 0.7) { d.y = v.y + (v.height || 1.4) + 0.05; d.vy = Math.max(0, d.vy * -0.25); } d.vx = (v.vx || 0) * 0.9 - (d.vx - (v.vx || 0)) * 0.3; d.vz = (v.vz || 0) * 0.9 - (d.vz - (v.vz || 0)) * 0.3; }
  }
}
function updateDynamite(dt) {
  for (let i = TNT.list.length - 1; i >= 0; i--) {
    const d = TNT.list[i]; d.t += dt; d.fuse -= dt;
    const n = Math.max(1, Math.ceil(Math.hypot(d.vx, d.vy, d.vz) * dt / 0.25)), h = dt / n;
    for (let k = 0; k < n; k++) {
      const px = d.x, py = d.y, pz = d.z;
      d.vy -= 18 * h; d.x += d.vx * h; d.y += d.vy * h; d.z += d.vz * h;
      d.ground = false; dynHit(d, px, py, pz);
      if (d.ground) { const f = Math.exp(-5 * h); d.vx *= f; d.vz *= f; }
    }
    if (d.ground) d.spin *= Math.exp(-6 * dt);
    d.m.position.set(d.x, d.y + 0.05, d.z); d.m.rotation.x += d.spin * dt; d.m.rotation.y += d.spin * 0.4 * dt;
    if (d.ground && Math.abs(d.spin) < 1) { d.m.rotation.x = Math.PI / 2; d.m.rotation.z = 0; }
    // the fuse fizzing
    if (Math.random() < 0.9) FX.fire.emit(d.x + rand(-0.05, 0.05), d.y + 0.25, d.z + rand(-0.05, 0.05), rand(-1.5, 1.5), rand(0.5, 2.5), rand(-1.5, 1.5), rand(0.15, 0.3), rand(0.05, 0.1), COL.spark, 1, 6, 1, 0, 3);
    if (d.fuse <= 0) { scene.remove(d.m); TNT.list.splice(i, 1); dynBlast(d.x, Math.max(d.y, heightAt(d.x, d.z)), d.z); }
  }
}
// three times a rocket: a big crater in whatever it was against, and it brings weaker buildings down
function dynBlast(x, y, z) {
  explode(x, y + 0.3, z, 3.3, 'hero');
  voxBlast(x, y + 0.6, z, 7.5, 3.3);
  damageStructsAt(x, y + 1, z, 4.5, 'hero');
  G.shake = Math.max(G.shake, 1.2);
  G.stats.dynamite = (G.stats.dynamite || 0) + 1;
}

// ---------- what's in your hand on foot: a stick of dynamite, the gas can ----------
const HAND = { g: null, m: {} };
function updateHand() {
  const p = HERO.p, id = INV.tool, show = G.onFoot && p && p.active && !p.rag && !PUG.held && (id === 'dynamite' || id === 'gascan') && invCount(id) > 0;
  if (!HAND.g) { if (!show) return; HAND.g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }); HAND.m.dynamite = new THREE.Mesh(dynGeo(), mat); HAND.m.gascan = new THREE.Mesh(canGeo(), mat); for (const k in HAND.m) { HAND.m[k].castShadow = true; HAND.g.add(HAND.m[k]); } scene.add(HAND.g); }
  HAND.g.visible = !!show; if (!show) return;
  for (const k in HAND.m) HAND.m[k].visible = k === id;
  const Q = p.pts; HAND.g.position.set(Q[21], Q[22] + (id === 'gascan' ? -0.12 : 0.05), Q[23]);
  HAND.g.rotation.set(id === 'gascan' && GAS.pouring ? 1.1 : 0, p.h + (id === 'gascan' ? Math.PI / 2 : 0), id === 'gascan' && GAS.pouring ? 0.9 : 0, 'YXZ');
}

// ---------- on the maps ----------
function lootMinimap(g, toS, size, R) {
  const F = PF(); if (!F) return; const k = size * 0.016, R2 = R * R;
  for (const c of LOOT.vis) {
    if (c.open > 0 || (c.x - F.x) ** 2 + (c.z - F.z) ** 2 > R2) continue;
    const [x, y] = toS(c.x, c.z); g.fillStyle = CRATE_T[c.t].col; g.strokeStyle = '#0c0e13'; g.lineWidth = 1.5; g.fillRect(x - k, y - k, k * 2, k * 2); g.strokeRect(x - k, y - k, k * 2, k * 2);
  }
  for (const b of LOOT.bVis) {
    if ((b.x - F.x) ** 2 + (b.z - F.z) ** 2 > R2) continue;
    const [x, y] = toS(b.x, b.z), q = size * 0.03; g.fillStyle = '#d9dde3'; g.strokeStyle = '#0c0e13'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#2a2d33'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - q * 0.5, y + q * 0.5); g.lineTo(x + q * 0.35, y - q * 0.35); g.stroke(); g.beginPath(); g.arc(x + q * 0.4, y - q * 0.4, q * 0.28, 0, TAU); g.stroke();
  }
}
function lootBigMap(g, toS, s, u, badge, w, h, poi) {
  if (s > 0.2) for (const c of LOOT.crates) {
    if (c.open > 0) continue; const [x, y] = toS(c.x, c.z); if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
    const k = 4 * u; g.fillStyle = CRATE_T[c.t].col; g.strokeStyle = '#0c0e13'; g.lineWidth = 1.5 * u; g.fillRect(x - k, y - k, k * 2, k * 2); g.strokeRect(x - k, y - k, k * 2, k * 2); poi(x, y, 9 * u, { t: 'crate', c });
  }
  if (!W.big || s > 0.05) for (const b of LOOT.benches) { const [x, y] = toS(b.x, b.z); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue; badge(b.x, b.z, 'W', '#d9dde3', { t: 'bench' }); }
}
