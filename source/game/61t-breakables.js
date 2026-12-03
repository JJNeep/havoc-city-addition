// =====================================================================
//  BREAKABLES: trees snap and fall over, crates and shipping containers burst, the farm water tanks,
//  benches, tyre stacks and planters smash, when something heavy hits them fast enough (a car, a
//  plane, a blast). Slow knocks still stop you dead, as before. Each player breaks their own copy;
//  a ram is sent to the others so their world matches.
// =====================================================================
const BRK = { list: [], fall: [] };
const _bkm = new THREE.Matrix4(), _bkq = new THREE.Quaternion(), _bkq2 = new THREE.Quaternion(), _bkv = new THREE.Vector3(), _bks = new THREE.Vector3(), _bka = new THREE.Vector3(), _bkb = [], _bkb2 = [];
const BRK_KINDS = { c: 1, b: 1, rock: 1, bench: 1, tyres: 1, planter: 1 };
const BRK_TREE = { oak: 20, pine: 16, palm: 13, cactus: 6 };   // m/s for a 1400 kg car, times the tree's size
const BRK_WOOD = ['#6b4a2f', '#7a5236', '#5a3d26'], BRK_LEAF = { oak: '#4f7a34', pine: '#2f5a32', palm: '#6c8f3a', cactus: '#5f8a4a' };
function initBreakables() {
  BRK.list = []; BRK.fall = [];
  const M = W.meshes || {}, own = new Set(), usedP = new Set();
  for (const s of STR.list) { for (const b of s.boxes) own.add(b); for (const p of s.parts) if (p.mesh === M.roof) usedP.add(p.start); }
  const CS = W.construct; if (CS) for (const b of [CS.towerBox, CS.mastBox, CS.tankBox, CS.pipeBox]) if (b) own.add(b);   // the chain-reaction mission needs these
  const add = (b, o) => { o.i = BRK.list.length; b.brk = o; BRK.list.push(b); };
  // trees: the box knows its tree, the tree knows its instance
  for (const b of W.boxes) if (b.kind === 'tree' && b.tree && b.tree.im && !b.gone) add(b, { tree: b.tree, tough: (BRK_TREE[b.tree.type] || 16) * clamp(b.tree.s, 0.7, 1.6) });
  // crates, containers, tanks and street furniture: a free-standing box drawn by details that fill it
  if (!M.roof || !W.detIdx) return;
  const cand = new Set();
  for (const b of W.boxes) {
    if (b.gone || b.struct || b.keep || b.trig || b.brk || b.tierOf || own.has(b) || !BRK_KINDS[b.kind]) continue;
    const w = b.x1 - b.x0, d = b.z1 - b.z0, g = heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), h = b.h - g;
    if (Math.min(w, d) < 0.6 || Math.max(w, d) > 13 || w * d > 90 || h > 8.5 || h < 0.3 || (b.y0 != null && b.y0 > g + 0.5)) continue;
    if (b.kind === 'b' && w * d * h < 6) continue;   // short stubs of wall
    b._bkParts = []; b._bkG = g; cand.add(b);
  }
  if (!cand.size) return;
  for (let i = 0; i < W.details.length; i++) {
    const li = W.detIdx[i]; const r = M.roof.geometry.userData.ranges && M.roof.geometry.userData.ranges[li]; if (!r || usedP.has(r[0])) continue;
    const dt = W.details[i], x = dt[3], y = dt[4], z = dt[5], hw = dt[0] / 2, hh = dt[1] / 2, hd = dt[2] / 2;
    W.boxGrid.query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, _bkb);
    for (const b of _bkb) {
      if (!cand.has(b) || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const rot = dt[7] ? Math.max(hw, hd) : 0;   // a turned detail: allow for its corners
      if (x - Math.max(hw, rot) < b.x0 - 0.45 || x + Math.max(hw, rot) > b.x1 + 0.45 || z - Math.max(hd, rot) < b.z0 - 0.45 || z + Math.max(hd, rot) > b.z1 + 0.45) continue;
      if (y + hh > b.h + 0.6 || y - hh < b._bkG - 0.6) continue;
      b._bkParts.push({ i, start: r[0], count: r[1], col: dt[6], vol: dt[0] * dt[1] * dt[2], x, y, z, sx: dt[0], sy: dt[1], sz: dt[2] });
      break;
    }
  }
  for (const b of cand) {
    const P = b._bkParts; delete b._bkParts; const g = b._bkG; delete b._bkG;
    if (!P.length) continue;
    const vol = (b.x1 - b.x0) * (b.z1 - b.z0) * (b.h - g), got = P.reduce((a, p) => a + p.vol, 0);
    if (got < vol * 0.45) continue;   // most of what you see isn't one of our details: leave it solid
    let tough;
    if (b.kind === 'c') tough = Math.min(30, 11 + vol * 0.25);
    else if (b.kind === 'b') tough = Math.min(34, 14 + vol * 0.1);   // shipping containers
    else if (b.kind === 'rock') tough = 10;   // the corrugated water tanks out in the bush
    else tough = b.kind === 'bench' ? 6 : b.kind === 'tyres' ? 8 : 12;
    for (const p of P) usedP.add(p.start);
    add(b, { parts: P, tough, g, metal: b.kind === 'b' || b.kind === 'rock' });
  }
}
// a car ploughing into a breakable box: does it give? (true: it's gone, drive on)
function brkHit(v, b, nx, nz, px, pz) {
  const o = b.brk, vin = -(v.vx * nx + v.vz * nz); if (vin < 4) return false;
  const e = vin * v.mass / 1400; if (e < o.tough) return false;
  const sp = Math.hypot(v.vx, v.vz) || 1, k = clamp(1 - 0.38 * o.tough / e, 0.35, 0.94), lost = vin * (1 - k);
  brkBreak(b, v.vx / sp, v.vz / sp, sp * k, v === G.player);
  v.vx *= k; v.vz *= k;
  if (v.hitCd <= 0 || lost > 8) { vehicleImpact(v, Math.min(lost * (o.tree ? 0.9 : 1.1), 14), px, v.y + 0.6, pz); if (v === G.player && lost > 7) crashCam(lost, px, pz); }
  return true;
}
// break it: hide it, drop its collider, throw the pieces the way the hit was going
function brkBreak(b, dx, dz, sp, net) {
  if (b.gone || !b.brk) return;
  const o = b.brk; voxDropBox(b);
  if (net && typeof netFx === 'function') netFx(['bk', o.i, nr1(dx), nr1(dz), nr1(sp)]);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, near = clamp(1 - Math.hypot(cx - camera.position.x, cz - camera.position.z) / 110, 0, 1);
  if (o.tree) { brkFell(o.tree, dx, dz, sp, near); return; }
  W.boxGrid.query(b.x0, b.z0, b.x1, b.z1, _bkb2);   // a tree growing in a planter goes with it
  for (const q of _bkb2) if (q.brk && q.brk.tree && !q.gone && (q.x0 + q.x1) / 2 > b.x0 && (q.x0 + q.x1) / 2 < b.x1 && (q.z0 + q.z1) / 2 > b.z0 && (q.z0 + q.z1) / 2 < b.z1) brkBreak(q, dx, dz, sp * 0.8, false);
  const a = M_roofPos(); if (a) {
    for (const p of o.parts) for (let i = p.start * 3, e = (p.start + p.count) * 3; i < e; i += 3) a.array[i + 1] = -500;
    a.updateRange.offset = 0; a.updateRange.count = -1; a.needsUpdate = true;
  }
  // the pieces: a share of the debris budget by size, flat panels for metal, blocks for wood and stone
  const total = o.parts.reduce((s, p) => s + p.vol, 0), budget = clamp(Math.round(6 + total * 0.35), 6, 34);
  for (const p of o.parts) {
    const n = Math.max(1, Math.round(budget * p.vol / total)), sz = clamp(Math.cbrt(p.vol / n), 0.25, 1.6);
    for (let k = 0; k < n; k++) {
      const x = p.x + rand(-0.5, 0.5) * p.sx, y = p.y + rand(-0.5, 0.5) * p.sy, z = p.z + rand(-0.5, 0.5) * p.sz, f = rand(0.35, 1.0);
      const s1 = sz * rand(0.8, 1.5), s2 = o.metal ? sz * rand(0.12, 0.3) : sz * rand(0.6, 1.1), s3 = sz * rand(0.7, 1.4);
      rubbleChunk(x, y, z, dx * sp * f + rand(-3, 3), rand(1.5, 4.5) + sp * 0.06, dz * sp * f + rand(-3, 3), s1, s2, s3, p.col);
    }
  }
  for (let k = 0; k < 5; k++) FX.smoke.emit(cx + rand(-1.5, 1.5), o.g + rand(0.5, 2), cz + rand(-1.5, 1.5), dx * sp * 0.12 + rand(-1, 1), rand(0.6, 2), dz * sp * 0.12 + rand(-1, 1), rand(1.8, 3), rand(1.2, 2.2), COL.smoke, 0.4, -0.2, 0.6, 1.2, 4);
  if (near > 0) { if (o.metal) SFX.clank(0.6 + near * 0.6); else SFX.crash(4 + near * 8); }
}
function M_roofPos() { const m = W.meshes && W.meshes.roof; return m ? m.geometry.attributes.position : null; }
// a tree goes over: it tips about its foot, picks up speed, and lands with a bounce
function brkFell(t, dx, dz, sp, near) {
  const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  BRK.fall.push({ t, ax: dz, az: -dx, a: 0, om: clamp(sp * 0.05, 0.25, 1.6), H: (t.type === 'cactus' ? 3 : t.type === 'palm' ? 8 : 6) * t.s, end: t.type === 'cactus' ? 1.35 : 1.42, bounce: 0, done: false });
  const top = t.y + (t.type === 'cactus' ? 2 : 4.5) * t.s;
  for (let k = 0; k < 4; k++) rubbleChunk(t.x + rand(-0.3, 0.3), t.y + rand(0.3, 1.2), t.z + rand(-0.3, 0.3), dx * sp * rand(0.2, 0.5) + rand(-2, 2), rand(1, 4), dz * sp * rand(0.2, 0.5) + rand(-2, 2), rand(0.15, 0.35), rand(0.1, 0.25), rand(0.4, 0.9), pick(BRK_WOOD));
  if (t.type !== 'cactus') for (let k = 0; k < 8; k++) FX.debris.emit(t.x + rand(-1.5, 1.5), top + rand(-1, 1.5), t.z + rand(-1.5, 1.5), dx * sp * 0.15 + rand(-2, 2), rand(0.5, 3), dz * sp * 0.15 + rand(-2, 2), 1.4, rand(0.08, 0.16), brkLeaf(t.type), 1, 5, 0.5, 0, 3);
  if (near > 0) SFX.crash(3 + near * 6);
}
const _bkLeaf = {}; function brkLeaf(type) { return _bkLeaf[type] || (_bkLeaf[type] = C(BRK_LEAF[type] || '#4f7a34')); }
function brkTreeMatrix(t, ax, az, a) {
  _bkq.setFromAxisAngle(UP, t.r); _bka.set(ax, 0, az); _bkq2.setFromAxisAngle(_bka, a); _bkq2.multiply(_bkq);
  _bkv.set(t.x, t.y, t.z); _bks.setScalar(t.s); _bkm.compose(_bkv, _bkq2, _bks);
  for (const m of t.im) { m.setMatrixAt(t.ii, _bkm); m.instanceMatrix.needsUpdate = true; }
}
function updateBreakables(dt) {
  if (!BRK.fall.length) return;
  for (let i = BRK.fall.length - 1; i >= 0; i--) {
    const f = BRK.fall[i];
    f.om += 1.5 * GRAV / Math.max(2, f.H) * Math.sin(f.a + 0.08) * dt; f.a += f.om * dt;
    if (f.a >= f.end) {   // hits the ground: a little bounce, then it lies there
      f.a = f.end;
      if (f.om > 0.6 && f.bounce < 2) { f.om = -f.om * 0.22; f.bounce++; if (f.bounce === 1) { const tx = f.t.x + f.az * -f.H * 0.6, tz = f.t.z - f.ax * -f.H * 0.6; for (let k = 0; k < 4; k++) FX.smoke.emit(tx + rand(-1.5, 1.5), f.t.y + 0.3, tz + rand(-1.5, 1.5), rand(-1, 1), rand(0.4, 1.2), rand(-1, 1), rand(1.5, 2.5), rand(1, 1.8), COL.smoke, 0.3, -0.3, 0.6, 1.2, 4); } }
      else { brkTreeMatrix(f.t, f.ax, f.az, f.a); BRK.fall.splice(i, 1); continue; }
    }
    brkTreeMatrix(f.t, f.ax, f.az, f.a);
  }
}
// a blast knocks over trees and bursts crates near it
function brkBlast(x, y, z, power, big) {
  if (!BRK.list.length) return;
  const R = big ? 26 : 4 + power * 4.5;
  W.boxGrid.query(x - R, z - R, x + R, z + R, _bkb);
  for (const b of _bkb.slice()) {
    if (!b.brk || b.gone) continue;
    const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1), d = Math.hypot(cx - x, cz - z, Math.max(0, y - b.h)); if (d > R) continue;
    const f = 1 - d / R, e = f * (big ? 60 : power * 26); if (e < b.brk.tough) continue;
    let dx = (b.x0 + b.x1) / 2 - x, dz = (b.z0 + b.z1) / 2 - z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; if (l < 0.01) { dx = 1; dz = 0; }
    brkBreak(b, dx, dz, 6 + e * 0.6, false);
  }
}
// another player knocked one over
function brkNet(e) {
  const b = BRK.list[nnum(e[2], -1)]; if (!b || b.gone) return;
  const dx = clamp(nnum(e[3]), -1, 1), dz = clamp(nnum(e[4]), -1, 1);
  brkBreak(b, dx, dz, clamp(nnum(e[5], 10), 0, 120), false);
}
