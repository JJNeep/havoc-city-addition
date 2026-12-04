// =====================================================================
//  PEOPLE INSIDE: when a building is first broken open (it turns into blocks, 61v-voxels.js), the
//  people on the storeys around the damage are there: office workers, shoppers, people at home. They
//  stand about or wander their floor, run when the building is hit, fall when the floor under them
//  goes, and are killed if it comes down on them. Each storey is only filled once.
// =====================================================================
const INDOOR = { max: 40 };
function indoorCount() { let n = 0; for (const p of PED.list) if (p.active && p.indoor) n++; return n; }
// the storey a standing person on block layer iy is on: the ground, or a floor slab right under them
function indoorStand(V, ix, iy, iz) {
  if (ix < 0 || iz < 0 || ix >= V.nx || iz >= V.nz || iy < 0 || iy >= V.ny) return false;
  if (V.inside && !V.inside[iz * V.nx + ix]) return false;   // a real building's box takes in some of the yard
  if (iy > 0 && !(V.occ[V.id(ix, iy - 1, iz)] && V.kind[V.id(ix, iy - 1, iz)] !== VK.ROOF)) return false;
  const head = Math.max(2, Math.ceil(1.7 / V.sy));
  for (let k = 0; k < head; k++) { if (iy + k >= V.ny) return false; if (V.occ[V.id(ix, iy + k, iz)]) return false; }
  return true;
}
function indoorPopulate(s, hy) {
  const V = s.vox; if (!V || s.state || (CON.site && s === CON.site.towerBox.struct)) return;   // nobody works on the unfinished tower
  if (!s.indoorFloors) s.indoorFloors = new Set();
  // the storey levels: the ground, and every layer with floor slab under it
  if (!V.levels) {
    V.levels = [0];
    for (let iy = 1; iy < V.ny - 1; iy++) { let slab = false; for (let iz = 1; iz < V.nz - 1 && !slab; iz++) for (let ix = 1; ix < V.nx - 1; ix++) { const k = V.id(ix, iy - 1, iz); if (V.occ[k] && V.kind[k] === VK.FLOOR) { slab = true; break; } } if (slab) V.levels.push(iy); }
  }
  const levels = V.levels.slice();
  const hl = clamp(Math.floor((hy - s.y0) / V.sy), 0, V.ny - 1);
  levels.sort((a, b) => Math.abs(a - hl) - Math.abs(b - hl));   // the storeys nearest the hit first: those are the ones you can see into
  let room = INDOOR.max - indoorCount();
  for (const iy of levels.slice(0, 3)) {
    if (s.indoorFloors.has(iy) || room <= 0) continue; s.indoorFloors.add(iy);
    const spots = [];
    for (let iz = 1; iz < V.nz - 1; iz++) for (let ix = 1; ix < V.nx - 1; ix++) if (indoorStand(V, ix, iy, iz)) spots.push([ix, iz]);
    if (spots.length < 4) continue;
    const area = spots.length * V.sx * V.sz, n = Math.min(room, clamp(Math.round(area / 38), 1, 5)), put = [];
    for (let t = 0; t < n * 12 && put.length < n; t++) {
      const [ix, iz] = spots[(Math.random() * spots.length) | 0];
      if (put.some(q => Math.abs(q[0] - ix) * V.sx + Math.abs(q[1] - iz) * V.sz < 2)) continue;
      put.push([ix, iz]);
    }
    for (const [ix, iz] of put) {
      const p = spawnPedAt(s.x0 + (ix + 0.5) * V.sx, s.z0 + (iz + 0.5) * V.sz, 'civ'); if (!p) { room = 0; break; }
      p.indoor = { s, iy }; p.y = s.y0 + iy * V.sy; p.state = 'idle'; p.idleT = rand(0.5, 5); p.h = rand(0, TAU); room--;
    }
  }
}
// the building just got hit: everyone on the storeys near it runs from the noise
function indoorAlarm(s, x, y, z) {
  let yell = false;
  for (const p of PED.list) {
    if (!p.active || !p.indoor || p.indoor.s !== s || p.rag) continue;
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz, (p.y - y) * 2); if (d > 30) continue;
    if (p.state !== 'flee' && !yell) { SFX.scream(p.x, p.z); yell = true; }
    const l = Math.hypot(dx, dz) || 1; p.state = 'flee'; p.fleeT = rand(3, 6); p.fx = dx / l; p.fz = dz / l;
  }
}
function indoorFree(s, V, x, z, iy) {
  for (const [ox, oz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    const ix = Math.floor((x + ox - s.x0) / V.sx), iz = Math.floor((z + oz - s.z0) / V.sz);
    if (!indoorStand(V, ix, iy, iz)) return false;
  }
  return true;
}
// lose your footing: the floor went, or the whole building came down on you
function indoorFall(p, crushed) {
  p.indoor = null; toRagdoll(p, rand(-1, 1), rand(-1, 1), 1, null);
  if (crushed) { killPed(p, false); if (settings.gore !== 'off') bloodBurst(p.x, p.y + 1, p.z, 0, 0, 10, 0.8); }
  else if (Math.random() < 0.6) SFX.scream(p.x, p.z);
}
function indoorAI(p, dt) {
  const I = p.indoor, s = I.s, V = s.vox;
  if (s.state || !V || V.dead) { indoorFall(p, true); return; }
  const iy = I.iy, ix = clamp(Math.floor((p.x - s.x0) / V.sx), 0, V.nx - 1), iz = clamp(Math.floor((p.z - s.z0) / V.sz), 0, V.nz - 1);
  if (iy > 0 && !V.occ[V.id(ix, iy - 1, iz)]) { indoorFall(p, false); return; }   // the floor under them is gone
  if (V.occ[V.id(ix, iy, iz)] || (iy + 1 < V.ny && V.occ[V.id(ix, iy + 1, iz)])) { indoorFall(p, true); return; }   // something landed on them
  let desH = p.h, sp = 0;
  if (p.state === 'flee') {
    p.fleeT -= dt; sp = p.run * 0.8; desH = Math.atan2(p.fx, p.fz) + Math.sin(GT * 2.3 + p.slot) * 0.5;
    if (p.fleeT <= 0) { p.state = 'idle'; p.idleT = rand(2, 5); }
  } else if (p.state === 'goto') {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { p.state = 'idle'; p.idleT = rand(3, 9); } else { desH = Math.atan2(dx, dz); sp = p.walk * 0.7; }
  } else {
    p.state = 'idle'; p.idleT = (p.idleT || 0) - dt;
    if (p.idleT <= 0) {   // stroll somewhere else on this floor
      p.idleT = rand(3, 8);
      for (let t = 0; t < 8; t++) { const a = rand(0, TAU), r = rand(1.5, 5), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (indoorFree(s, V, x, z, iy)) { p.state = 'goto'; p.tx = x; p.tz = z; break; } }
    }
  }
  p.h = lerpA(p.h, desH, damp(9, dt)); p.sp = lerp(p.sp, sp, damp(6, dt));
  const nx = p.x + Math.sin(p.h) * p.sp * dt, nz = p.z + Math.cos(p.h) * p.sp * dt;
  if (indoorFree(s, V, nx, nz, iy)) { p.x = nx; p.z = nz; }
  else { p.sp *= 0.3; if (p.state === 'flee') { p.fx = -p.fx + rand(-0.6, 0.6); p.fz = -p.fz + rand(-0.6, 0.6); } else if (p.state === 'goto') { p.state = 'idle'; p.idleT = rand(1, 3); } }
  p.running = p.state === 'flee'; p.phase += p.sp * dt * TAU / (p.running ? 2.4 : 1.4);
  p.y = s.y0 + iy * V.sy;
}
// someone getting up off a floor inside a broken building carries on in there
function indoorAdopt(p, y) {
  if (!STR.grid) return false;
  STR.grid.query(p.x - 0.1, p.z - 0.1, p.x + 0.1, p.z + 0.1, _sq);
  for (const s of _sq) {
    const V = s.vox; if (!V || V.dead || s.state || p.x < s.x0 || p.x > s.x1 || p.z < s.z0 || p.z > s.z1) continue;
    const iy = clamp(Math.floor((y - s.y0) / V.sy + 0.3), 0, V.ny - 1), ix = Math.floor((p.x - s.x0) / V.sx), iz = Math.floor((p.z - s.z0) / V.sz);
    if (!indoorStand(V, ix, iy, iz)) continue;
    p.indoor = { s, iy }; p.y = s.y0 + iy * V.sy; return true;
  }
  return false;
}
