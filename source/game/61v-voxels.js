// =====================================================================
//  VOXEL DESTRUCTION (Teardown style): the first time a building takes a real hit it turns into a shell of
//  blocks. Explosions and cars ramming it knock blocks out and leave holes you can drive through; anything
//  no longer connected to the ground falls away as loose debris (the rubble physics in 61b-rubble.js), and
//  a building that loses its footing comes down. Collisions follow the holes: every column of blocks becomes
//  one collider per solid stretch, so a gap at street level with wall above it is a doorway.
//  The voxel grid is worked out from the building alone, so every player carves the same holes.
// =====================================================================
const VOX = { list: [], wallMat: null, winMat: null, _q: [] };
const _vxM = new THREE.Matrix4(), _vxQ = new THREE.Quaternion(), _vxP = new THREE.Vector3(), _vxS = new THREE.Vector3(), _vxC = new THREE.Color(), _vxS2 = [];
function voxMats() {
  if (VOX.wallMat) return;
  VOX.wallMat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02 });
  VOX.winMat = new THREE.MeshStandardMaterial({ color: C('#3b5466'), roughness: 0.22, metalness: 0.55, emissive: C('#ffcf8a'), emissiveIntensity: 0 });
}
// hide the building's normal (textured) mesh while its blocks stand in for it
function hideStructVisual(s) {
  const dirty = new Map();
  for (const p of s.parts) {
    const at = p.mesh.geometry.attributes.position, a = at.array;
    if (!p.home) p.home = a.slice(p.start * 3, (p.start + p.count) * 3);
    for (let i = p.start * 3, e = (p.start + p.count) * 3; i < e; i += 3) a[i + 1] = -500;
    const r = dirty.get(p.mesh) || [1e9, -1]; r[0] = Math.min(r[0], p.start); r[1] = Math.max(r[1], p.start + p.count); dirty.set(p.mesh, r);
  }
  for (const [m, r] of dirty) { const at = m.geometry.attributes.position; at.updateRange.offset = 0; at.updateRange.count = -1; at.needsUpdate = true; }
  for (const g of s.groups) if (g) g.visible = false;
  for (const m of s.hide) if (m) m.visible = false;
}
function voxelize(s) {
  if (s.vox) return s.vox;
  if (s.state || s.kind !== 'bldg' || !s.bldgs.length) return null;
  voxMats();
  const H = s.top - s.y0, w = s.x1 - s.x0, d = s.z1 - s.z0, per = 2 * (w + d);
  const vs = s.bldgs[0].vs || Math.max(1.25, Math.sqrt(per * H / 3000));   // about 1.25 m blocks; bigger on big towers so the count stays sensible
  const nx = Math.max(2, Math.round(w / vs)), nz = Math.max(2, Math.round(d / vs)), ny = Math.max(2, Math.round(H / vs));
  const sx = w / nx, sz = d / nz, sy = H / ny, N = nx * ny * nz;
  const occ = new Uint8Array(N), win = new Uint8Array(N), id = (ix, iy, iz) => (iy * nz + iz) * nx + ix;
  const fh = Math.max(2, Math.round(3.6 / sy));   // blocks per storey
  for (const b of s.bldgs) {   // each section: four walls, a roof, and a floor every few storeys
    const ix0 = clamp(Math.round((b.x0 - s.x0) / sx), 0, nx - 1), ix1 = clamp(Math.round((b.x1 - s.x0) / sx) - 1, ix0, nx - 1);
    const iz0 = clamp(Math.round((b.z0 - s.z0) / sz), 0, nz - 1), iz1 = clamp(Math.round((b.z1 - s.z0) / sz) - 1, iz0, nz - 1);
    const iy0 = clamp(Math.round((b.y - s.y0) / sy), 0, ny - 1), iy1 = clamp(Math.round((b.y + b.h - s.y0) / sy) - 1, iy0, ny - 1);
    const glass = b.tex === 'glass', house = b.tex === 'house' || b.tex === 'brick', plain = !!b.plain;
    for (let iy = iy0; iy <= iy1; iy++) {
      const roof = iy === iy1, floor = iy > iy0 && (iy - iy0) % (fh * 3) === 0;
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const ex = ix === ix0 || ix === ix1, ez = iz === iz0 || iz === iz1;
        if (!ex && !ez && !roof && !floor) continue;
        const k = id(ix, iy, iz); occ[k] = 1;
        if ((ex || ez) && !(ex && ez) && !roof) {   // windows on the walls: not on corners, not on the band between storeys
          const along = ex ? iz - iz0 : ix - ix0, band = (iy - iy0) % fh === 0;
          win[k] = !plain && !band && (glass || (house ? along % 3 === 1 : along % 2 === 1)) ? 1 : 0;
        }
      }
    }
  }
  let nW = 0, nG = 0; for (let k = 0; k < N; k++) if (occ[k]) { if (win[k]) nG++; else nW++; }
  const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), VOX.wallMat, Math.max(1, nW)), gm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), VOX.winMat, Math.max(1, nG));
  for (const m of [wm, gm]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
  const inst = new Int32Array(N).fill(-1);
  let iw = 0, ig = 0; const base = _vxC.set(s.col).convertSRGBToLinear().clone();
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const k = id(ix, iy, iz); if (!occ[k]) continue;
    _vxP.set(s.x0 + (ix + 0.5) * sx, s.y0 + (iy + 0.5) * sy, s.z0 + (iz + 0.5) * sz); _vxS.set(sx, sy, sz); _vxM.compose(_vxP, _vxQ, _vxS);
    if (win[k]) { gm.setMatrixAt(ig, _vxM); inst[k] = -(ig + 2); ig++; }
    else { wm.setMatrixAt(iw, _vxM); const h = _hash(ix, iy, iz); wm.setColorAt(iw, _vxC.copy(base).multiplyScalar(0.86 + h * 0.2)); inst[k] = iw; iw++; }
  }
  wm.count = Math.max(1, nW); gm.count = Math.max(1, nG); if (!nW) wm.visible = false; if (!nG) gm.visible = false;
  W.group.add(wm, gm);
  hideStructVisual(s); clearStructBoxes(s);
  let ground = 0; for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) if (occ[id(ix, 0, iz)]) ground++;
  s.vox = { nx, ny, nz, sx, sy, sz, occ, win, inst, wm, gm, cols: new Map(), total: nW + nG, left: nW + nG, ground, groundLeft: ground, id };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) voxColumn(s, ix, iz);
  VOX.list.push(s);
  return s.vox;
}
// one collider for every solid stretch of a column; a stretch that doesn't reach the ground gets a bottom (y0)
function voxColumn(s, ix, iz) {
  const V = s.vox, key = ix * 4096 + iz, old = V.cols.get(key);
  if (old) for (const b of old) voxDropBox(b);
  const boxes = [];
  for (let iy = 0; iy < V.ny;) {
    if (!V.occ[V.id(ix, iy, iz)]) { iy++; continue; }
    let e = iy; while (e < V.ny && V.occ[V.id(ix, e, iz)]) e++;
    const b = { x0: s.x0 + ix * V.sx, z0: s.z0 + iz * V.sz, x1: s.x0 + (ix + 1) * V.sx, z1: s.z0 + (iz + 1) * V.sz, h: s.y0 + e * V.sy, kind: 'b', struct: s, vox: true };
    if (iy > 0) b.y0 = s.y0 + iy * V.sy;
    W.boxes.push(b); W.boxGrid.insert(b, b.x0, b.z0, b.x1, b.z1); if (b.h - (b.y0 || 0) > 2.5) W.tallBoxes.push(b);
    boxes.push(b); iy = e;
  }
  V.cols.set(key, boxes);
}
function voxDropBox(b) {
  if (b.gone) return; b.gone = true;
  W.boxGrid.remove(b, b.x0, b.z0, b.x1, b.z1);
  let i = W.boxes.indexOf(b); if (i >= 0) W.boxes.splice(i, 1);
  i = W.tallBoxes.indexOf(b); if (i >= 0) W.tallBoxes.splice(i, 1);
}
function voxHide(V, k) {
  const ii = V.inst[k]; if (ii === -1) return;
  if (ii >= 0) V.wm.setMatrixAt(ii, _zeroM); else V.gm.setMatrixAt(-ii - 2, _zeroM);
  V.inst[k] = -1;
}
function voxCenter(s, V, k) { const ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / (V.nx * V.nz)) | 0; return [s.x0 + (ix + 0.5) * V.sx, s.y0 + (iy + 0.5) * V.sy, s.z0 + (iz + 0.5) * V.sz, ix, iy, iz]; }
// a loose block: a rubble chunk the size and colour of the block
function voxLoose(s, V, k, vx, vy, vz) {
  const [x, y, z] = voxCenter(s, V, k);
  rubbleChunk(x, y, z, vx, vy, vz, V.sx * 0.92, V.sy * 0.92, V.sz * 0.92, V.win[k] ? '#3b5466' : s.col);
}
// knock out every block within r of a point; fling sends the ones in the blast flying outwards
function voxCarve(s, x, y, z, r, fling, net) {
  if (s.state || x + r < s.x0 || x - r > s.x1 || z + r < s.z0 || z - r > s.z1 || y + r < s.y0 || y - r > s.top) return 0;
  const V = voxelize(s); if (!V) return 0;
  const ix0 = clamp(Math.floor((x - r - s.x0) / V.sx), 0, V.nx - 1), ix1 = clamp(Math.floor((x + r - s.x0) / V.sx), 0, V.nx - 1);
  const iz0 = clamp(Math.floor((z - r - s.z0) / V.sz), 0, V.nz - 1), iz1 = clamp(Math.floor((z + r - s.z0) / V.sz), 0, V.nz - 1);
  const iy0 = clamp(Math.floor((y - r - s.y0) / V.sy), 0, V.ny - 1), iy1 = clamp(Math.floor((y + r - s.y0) / V.sy), 0, V.ny - 1);
  const cols = new Set(); let n = 0, flung = 0;
  for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const k = V.id(ix, iy, iz); if (!V.occ[k]) continue;
    const cx = s.x0 + (ix + 0.5) * V.sx, cy = s.y0 + (iy + 0.5) * V.sy, cz = s.z0 + (iz + 0.5) * V.sz, dx = cx - x, dy = cy - y, dz = cz - z, dd = Math.hypot(dx, dy, dz);
    if (dd > r) continue;
    V.occ[k] = 0; voxHide(V, k); n++; cols.add(ix * 4096 + iz); if (iy === 0) V.groundLeft--;
    if (flung < 40 && Math.random() < 0.75) { const f = (1 - dd / (r + 0.01)) * fling + 1.5, l = dd || 1; voxLoose(s, V, k, dx / l * f + rand(-1, 1), dy / l * f * 0.6 + rand(0, 2.5), dz / l * f + rand(-1, 1)); flung++; }
  }
  if (!n) return 0;
  V.left -= n;
  for (let k = 0; k < Math.min(6, n); k++) FX.smoke.emit(x + rand(-r, r) * 0.5, y + rand(-1, 1), z + rand(-r, r) * 0.5, rand(-1, 1), rand(0.3, 1.5), rand(-1, 1), rand(2.5, 4.5), rand(1.5, 3), W.id === 'sand' ? COL.dust : COL.smoke, 0.5, -0.15, 0.6, 1.4, 4);
  // what's left hanging: blocks with no path to the ground through other blocks fall away
  const fell = voxSupport(s, cols);
  for (const key of cols) voxColumn(s, (key / 4096) | 0, key % 4096);
  V.wm.instanceMatrix.needsUpdate = true; V.gm.instanceMatrix.needsUpdate = true;
  const camD = Math.hypot(x - camera.position.x, z - camera.position.z);
  if (camD < 160) SFX.play(fell > 30 ? 'collapseS' : 'thud', clamp(0.25 + n * 0.02 + fell * 0.004, 0.2, 1) * clamp(1.1 - camD / 160, 0.1, 1), SFX.vary(0.12));
  if (net) netFx(['vx', STR.list.indexOf(s), nr1(x), nr1(y), nr1(z), nr1(r)]);
  // knocked off its feet, or mostly gone: the rest comes down
  if (V.groundLeft < V.ground * 0.18 || V.left < V.total * 0.12) collapseStruct(s, x, z);
  return n;
}
// flood fill from the blocks touching the ground; anything not reached is unsupported and falls as debris
function voxSupport(s, cols) {
  const V = s.vox, N = V.occ.length, seen = new Uint8Array(N), q = VOX._q.length >= N ? VOX._q : (VOX._q = new Int32Array(N));
  let h = 0, t = 0;
  for (let iz = 0; iz < V.nz; iz++) for (let ix = 0; ix < V.nx; ix++) { const k = V.id(ix, 0, iz); if (V.occ[k]) { seen[k] = 1; q[t++] = k; } }
  const L = V.nx * V.nz;
  while (h < t) {
    const k = q[h++], ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0;
    const nb = [ix > 0 ? k - 1 : -1, ix < V.nx - 1 ? k + 1 : -1, iz > 0 ? k - V.nx : -1, iz < V.nz - 1 ? k + V.nx : -1, iy > 0 ? k - L : -1, iy < V.ny - 1 ? k + L : -1];
    for (const m of nb) if (m >= 0 && V.occ[m] && !seen[m]) { seen[m] = 1; q[t++] = m; }
  }
  let fell = 0;
  for (let k = 0; k < N; k++) {
    if (!V.occ[k] || seen[k]) continue;
    V.occ[k] = 0; voxHide(V, k); fell++;
    const ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz; cols.add(ix * 4096 + iz);
    if (fell <= 220 || Math.random() < 0.15) voxLoose(s, V, k, rand(-1.2, 1.2), rand(-1, 0.5), rand(-1.2, 1.2));
  }
  if (fell) {
    V.left -= fell;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    for (let k = 0; k < Math.min(14, 3 + fell / 20); k++) FX.smoke.emit(cx + rand(-1, 1) * (s.x1 - s.x0) / 2, s.y0 + rand(1, 6), cz + rand(-1, 1) * (s.z1 - s.z0) / 2, rand(-3, 3), rand(0.5, 2), rand(-3, 3), rand(4, 8), rand(3, 5), W.id === 'sand' ? COL.dust : COL.smoke, 0.55, -0.15, 0.9, 1.6, 4);
    if (s.byPlayer || fell > 60) addHeat(Math.min(0.6, fell * 0.004), 1, true);
  }
  return fell;
}
// a voxel building coming down for good: its blocks drop as debris (as many as the limit allows) and the colliders go
function voxDissolve(s, quiet) {
  const V = s.vox; if (!V || V.dead) return; V.dead = true;
  const cand = []; for (let k = 0; k < V.occ.length; k++) if (V.occ[k]) cand.push(k);
  const want = quiet ? 0 : Math.min(cand.length, 260);
  for (let i = 0; i < want; i++) { const j = i + ((Math.random() * (cand.length - i)) | 0), t = cand[i]; cand[i] = cand[j]; cand[j] = t; voxLoose(s, V, cand[i], rand(-2, 2), rand(-1, 2), rand(-2, 2)); }
  for (const boxes of V.cols.values()) for (const b of boxes) voxDropBox(b);
  V.cols.clear(); V.occ.fill(0);
  W.group.remove(V.wm, V.gm); V.wm.geometry.dispose(); V.gm.geometry.dispose(); V.wm.dispose && V.wm.dispose(); V.gm.dispose && V.gm.dispose();
  const i = VOX.list.indexOf(s); if (i >= 0) VOX.list.splice(i, 1);
}
// explosions bite chunks out of every building in reach (called from explode, for remote blasts too)
function voxBlast(x, y, z, r, power) {
  if (!STR.grid) return;
  STR.grid.query(x - r, z - r, x + r, z + r, _vxS2);
  for (const s of _vxS2.slice()) {
    if (s.state || s.kind !== 'bldg') continue;
    const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1), dy = Math.max(s.y0 - y, 0, y - s.top);
    if (Math.hypot(dx, dy, dz) > r) continue;
    voxCarve(s, x, y, z, r, 6 + power * 4, false);
  }
}
function updateVox() {
  if (VOX.winMat) VOX.winMat.emissiveIntensity = TNOW().win * 0.55;   // lit windows at night, like the normal buildings
}
function voxReset() { VOX.list.length = 0; }
// Z: sweep up every loose block, rubble chunk and broken car part
function clearAllDebris() {
  const n = RUB.active + DEBRIS.length;
  clearRubble(); clearDebris();
  feed(n ? `Cleared ${n} pieces of debris` : 'No debris to clear', 'blue');
}
