// =====================================================================
//  SPLAT: hit the ground hard enough (a long fall with no parachute, or blown sky-high) and nobody gets up:
//  the body lands flat and spread-eagled, limbs come off, and a big pool of blood spreads out from it.
//  The hero on foot (55-hero.js) and any ragdoll, the hero's or a pedestrian's (ragTick in 50-peds.js), come here.
// =====================================================================
const SPLAT_V = 27;   // m/s straight down at impact, about a 23 m drop on foot: any faster is a splat, not a hard landing
// where each skeleton point goes when the body lies flat: [across, along] in metres from the hips, arms and legs spread
const SPLAT_LAY = (() => {
  const L = []; L[0] = [0, 0.74]; L[1] = [0, 0.54]; L[2] = [0.21, 0.49]; L[3] = [-0.21, 0.49]; L[8] = [0, 0]; L[9] = [0.1, -0.02]; L[10] = [-0.1, -0.02];
  for (const sd of [1, -1]) {
    const l = sd > 0 ? 0 : 1, sh = L[2 + l], el = [sh[0] + sd * 0.29 * 0.8, sh[1] + 0.29 * 0.6], hp = L[9 + l], kn = [hp[0] + sd * 0.42 * 0.34, hp[1] - 0.42 * 0.94];
    L[4 + l] = el; L[6 + l] = [el[0] + sd * 0.28 * 0.8, el[1] + 0.28 * 0.6]; L[11 + l] = kn; L[13 + l] = [kn[0] + sd * 0.47 * 0.34, kn[1] - 0.47 * 0.94];
  }
  return L;
})();
const SPLAT_KIDS = { 2: [4, 6], 3: [5, 7], 9: [11, 13], 10: [12, 14], 1: [0] };
const SPLAT_COL = { meat: C('#6b0d12'), gut: C('#8f2a2a'), bone: C('#e3d6c0'), mist: C('#7a0a10'), dust: C('#9a8f80') };
const _sqM = new THREE.Matrix4(), _sqA = new THREE.Matrix4(), _sqC = new THREE.Color();
// the hero: on foot (55-hero.js) or tumbling (ragTick)
function heroSplat(x, gy, z, v) {
  if (godOn()) { G.shake = Math.max(G.shake, 0.5); SFX.thud(14, x, z); return; }   // god mode: you just land
  const p = HERO.p; if (!p || G.down || !G.onFoot) return;
  if (!p.rag) toRagdoll(p, 0, 0, 0, null);
  HERO.armor = 0; HERO.hp = 0; HERO.lastCause = 'splat'; HERO.chute = null;
  splatBody(p, x, gy, z, v);
  const sp = settings.units === 'mph' ? Math.round(v * 2.237) + ' mph' : Math.round(v * 3.6) + ' km/h';
  playerDown('wasted', 'Splat. You hit the ground at ' + sp);
}
// a ragdoll's head or hips hit the ground (or a roof) coming down at v m/s
function splatLand(p, gy, v) {
  const P = p.rag.pos, x = P[24], z = P[26];
  if (W.waters && waterAt(x, z)) return;
  if (p.isHero) { if (G.onFoot && HERO.p === p) heroSplat(x, gy, z, v); return; }
  if (p.remote) return;
  if (!p.dead) killPed(p, false);
  splatBody(p, x, gy, z, v);
}
function splatBody(p, gx, gy, gz, v) {
  const R = p.rag; if (!R || R.splat) return;
  const gore = settings.gore !== 'off', high = settings.gore === 'high', k = Math.min(1.5, v / 30);
  p.dead = true; R.splat = { y: gy, f: gore ? 0.38 : 0.55 }; R.pooled = true; R.asleep = false; R.still = 0;
  // flat on the ground where the hips came down, facing any which way
  const P = R.pos, Q = R.prev, sc = p.scale, a = Math.random() * TAU, dx = Math.sin(a), dz = Math.cos(a), ex = Math.cos(a), ez = -Math.sin(a);
  for (let i = 0; i < 15; i++) {
    const L = SPLAT_LAY[i], j = i * 3, x = gx + (L[0] * ex + L[1] * dx) * sc, z = gz + (L[0] * ez + L[1] * dz) * sc;
    P[j] = Q[j] = x; P[j + 1] = Q[j + 1] = Math.max(gy, heightAt(x, z)) + PT_RAD[i] * sc; P[j + 2] = Q[j + 2] = z;
  }
  G.shake = Math.max(G.shake, p.isHero ? 1.1 : clamp(0.6 - Math.hypot(gx - camera.position.x, gz - camera.position.z) / 80, 0, 0.5));
  const at = SFX.att(gx, gz);
  if (at > 0.02) { SFX.play('thud', clamp(at * 1.1, 0.15, 1), 0.6); SFX.play('punch', at * 0.9, 0.55, 0.02); if (gore) SFX.play('splash', at * 0.55, 1.6, 0.03); }
  for (let n = 0; n < 10; n++) FX.smoke.emit(gx + rand(-0.6, 0.6), gy + 0.15, gz + rand(-0.6, 0.6), rand(-3, 3), rand(0.3, 1.2), rand(-3, 3), rand(0.8, 1.4), rand(0.5, 0.9), gore ? SPLAT_COL.mist : SPLAT_COL.dust, gore ? 0.45 : 0.35, 0.4, 1.4, 1.2, 4);
  if (!gore) return;
  // limbs and head come away and skid off
  const opts = ['armL', 'armR', 'legL', 'legR'], off = high ? opts.concat('head') : [opts.splice((Math.random() * 4) | 0, 1)[0], opts.splice((Math.random() * 3) | 0, 1)[0]];
  for (const name of off) {
    if (R.det[name]) continue; detach(p, name); if (!R.det[name]) continue;
    const ni = R.n - 1, kids = [ni, ...SPLAT_KIDS[LIMBS[name].j]];
    let ox = P[ni * 3] - gx, oz = P[ni * 3 + 2] - gz; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const s = rand(3, 7) * k, up = rand(2, 5) * k;
    for (const i of kids) { Q[i * 3] = P[i * 3] - ox * s * RSTEP; Q[i * 3 + 1] = P[i * 3 + 1] - up * RSTEP; Q[i * 3 + 2] = P[i * 3 + 2] - oz * s * RSTEP; }
  }
  // soaked through
  if (p.slot != null) {
    const M = PED.mesh, s = p.slot;
    for (const [m, per] of [['head', 1], ['hair', 1], ['torso', 1], ['ua', 2], ['la', 2], ['ul', 2], ['ll', 2]]) for (let j = 0; j < per; j++) {
      M[m].getColorAt(s * per + j, _sqC); _sqC.lerp(COL.blood2, rand(0.25, 0.45)); M[m].setColorAt(s * per + j, _sqC);
    }
    for (const m in M) M[m].instanceColor.needsUpdate = true;
  }
  // the spray, bits, and blood everywhere
  const nb = high ? 170 : 80;
  for (let n = 0; n < nb; n++) {
    const b = Math.random() * TAU, sp = rand(1.5, 12) * k;
    FX.blood.emit(gx + rand(-0.4, 0.4), gy + rand(0.05, 0.4), gz + rand(-0.4, 0.4), Math.cos(b) * sp, rand(1, 6) * k, Math.sin(b) * sp, rand(0.8, 1.6), rand(0.06, 0.17), Math.random() < 0.5 ? COL.blood : COL.blood2, 1, 16, 0.3, 0, 1);
  }
  for (let n = 0; n < (high ? 34 : 16); n++) {
    const b = Math.random() * TAU, sp = rand(2, 9) * k, c = Math.random();
    FX.debris.emit(gx + rand(-0.3, 0.3), gy + 0.2, gz + rand(-0.3, 0.3), Math.cos(b) * sp, rand(2, 7) * k, Math.sin(b) * sp, rand(2.5, 4), rand(0.06, 0.16), c < 0.55 ? SPLAT_COL.meat : c < 0.85 ? SPLAT_COL.gut : SPLAT_COL.bone, 1, 18, 0.3, 0, 3);
  }
  const ys = (x, z) => Math.max(heightAt(x, z), roofAt(x, z, gy + 0.3));
  DECALS.splat(gx, gz, 1.6, 0, high ? 5.4 : 4.2, gy, 2.4);   // the splat itself, spreading out in a second or two
  DECALS.splat(gx + rand(-0.4, 0.4), gz + rand(-0.4, 0.4), 2.2, 0, high ? 7 : 5.5, gy, 0.3);   // and the pool that keeps on spreading
  for (let n = 0; n < (high ? 18 : 10); n++) {
    const b = Math.random() * TAU, d = rand(1, 5.5) * Math.min(1.3, k), x = gx + Math.cos(b) * d, z = gz + Math.sin(b) * d;
    DECALS.splat(x, z, rand(0.4, 1.3) * (1.4 - d / 7), 0, 0, ys(x, z));
  }
}
// drawing a splatted body: every part squashed flat (onto the ground where it lies, or around itself if it's flying) and a bit wider
function splatSquash(p, M, s) {
  const S = p.rag.splat;
  for (const [m, per] of [['head', 1], ['hair', 1], ['torso', 1], ['ua', 2], ['la', 2], ['ul', 2], ['ll', 2]]) for (let j = 0; j < per; j++) {
    const mesh = M[m], i = s * per + j; mesh.getMatrixAt(i, _sqA);
    const e = _sqA.elements, cx = e[12], cy = e[13], cz = e[14], ry = cy > S.y + 0.7 ? cy : S.y;
    _sqM.makeScale(1.2, S.f, 1.2); _sqM.setPosition(cx - cx * 1.2, ry - ry * S.f, cz - cz * 1.2);
    _sqA.premultiply(_sqM); mesh.setMatrixAt(i, _sqA);
  }
}
