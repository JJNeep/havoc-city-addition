// =====================================================================
//  VOXEL DESTRUCTION (Teardown style): the first time a building takes a real hit it turns into blocks.
//  The blocks wear the building's own facade (same texture, same windows, lit at night), so it looks the same
//  until it breaks; inside are floors on every storey, partition walls with doorways, furniture, and now and
//  then a storeroom packed with crates. Explosions and rams knock blocks out and leave holes you can drive
//  through; anything no longer connected to the ground falls away as debris (61b-rubble.js), and a building
//  that loses its footing comes down. Block size is a setting. The grid and the interior are worked out from
//  the building alone, so players with the same block size carve the same holes.
// =====================================================================
const VOX = { list: [], _q: [] };
const _vxM = new THREE.Matrix4(), _vxQ = new THREE.Quaternion(), _vxP = new THREE.Vector3(), _vxS = new THREE.Vector3(), _vxC = new THREE.Color(), _vxS2 = [];
const VK = { WALL: 1, ROOF: 2, FLOOR: 3, PART: 4, FURN: 5 };
// world-space texture coordinates on the outward faces, so the blocks show exactly the facade the building had
const VOX_UV_GLSL = `#ifdef USE_UV
  vec4 vxW = modelMatrix * instanceMatrix * vec4(position, 1.0);
  int vxI = int(aVx.y + 0.5);
  vec4 vxB = uSecBox[vxI]; vec4 vxT = uSecUV[vxI];
  float vxK = normal.x > 0.5 ? 0.0 : (normal.x < -0.5 ? 1.0 : (normal.z > 0.5 ? 2.0 : (normal.z < -0.5 ? 3.0 : (normal.y > 0.5 ? 4.0 : 5.0))));
  vFacade = vxK < 4.5 ? mod(floor(aVx.x / pow(2.0, vxK) + 0.001), 2.0) : 0.0;
  float vxV = (vxW.y - uSecY[vxI]) / vxT.y + vxT.w;
  if (vxK < 0.5) vUv = vec2((vxB.w - vxW.z) / vxT.x + vxT.z, vxV);
  else if (vxK < 1.5) vUv = vec2((vxW.z - vxB.y) / vxT.x + vxT.z, vxV);
  else if (vxK < 2.5) vUv = vec2((vxW.x - vxB.x) / vxT.x + vxT.z, vxV);
  else if (vxK < 3.5) vUv = vec2((vxB.z - vxW.x) / vxT.x + vxT.z, vxV);
  else vUv = uRoof[vxI];
#endif`;
// a face pressed against another block can never be seen: collapse it (no overdraw, and no seams between blocks)
const VOX_HIDE_GLSL = `#include <begin_vertex>
  float vxF = normal.x > 0.5 ? 0.0 : (normal.x < -0.5 ? 1.0 : (normal.z > 0.5 ? 2.0 : (normal.z < -0.5 ? 3.0 : (normal.y > 0.5 ? 4.0 : 5.0))));
  if (mod(floor(aHide / pow(2.0, vxF) + 0.001), 2.0) > 0.5) transformed = vec3(0.0);`;
const VOX_MAP_GLSL = `#ifdef USE_MAP
  vec4 texelColor = texture2D( map, vUv );
  texelColor = mapTexelToLinear( texelColor );
  diffuseColor *= mix( vec4( 1.0 ), texelColor, vFacade );
#endif`;
const VOX_EMIS_GLSL = `#ifdef USE_EMISSIVEMAP
  vec4 emissiveColor = texture2D( emissiveMap, vUv );
  emissiveColor.rgb = emissiveMapTexelToLinear( emissiveColor ).rgb;
  totalEmissiveRadiance *= emissiveColor.rgb * vFacade;
#else
  totalEmissiveRadiance *= vFacade;
#endif`;
function voxMaterial(s, tex) {
  const m = (WMAT[tex] || WMAT.office).clone(); m.vertexColors = false;
  const U = { uSecBox: { value: [] }, uSecUV: { value: [] }, uSecY: { value: [] }, uRoof: { value: [] } };
  for (let i = 0; i < 4; i++) {
    const b = s.bldgs[Math.min(i, s.bldgs.length - 1)], p = b._uvp || [32, 28.8, 0, 0];
    U.uSecBox.value.push(new THREE.Vector4(b.x0, b.z0, b.x1, b.z1)); U.uSecUV.value.push(new THREE.Vector4(p[0], p[1], p[2], p[3])); U.uSecY.value.push(b.y); U.uRoof.value.push(new THREE.Vector2(p[2] + 0.004, 0.004));
  }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec2 aVx;\nattribute float aHide;\nvarying float vFacade;\nuniform vec4 uSecBox[4];\nuniform vec4 uSecUV[4];\nuniform float uSecY[4];\nuniform vec2 uRoof[4];\n' + sh.vertexShader.replace('#include <uv_vertex>', VOX_UV_GLSL).replace('#include <begin_vertex>', VOX_HIDE_GLSL);
    sh.fragmentShader = 'varying float vFacade;\n' + sh.fragmentShader.replace('#include <map_fragment>', VOX_MAP_GLSL).replace('#include <emissivemap_fragment>', VOX_EMIS_GLSL);
  };
  m.customProgramCacheKey = () => 'vox-' + tex;
  return m;
}
// hide parts of the building's normal mesh: at first only the walls themselves (the blocks wear the same facade);
// shopfronts, roof details and signs stay until damage reaches them
function hideStructVisual(s, which) {
  const dirty = new Set();
  for (const p of s.parts) {
    if (p.hid || !which(p)) continue; p.hid = true;
    const a = p.mesh.geometry.attributes.position.array;
    if (!p.home) p.home = a.slice(p.start * 3, (p.start + p.count) * 3);
    for (let i = p.start * 3, e = (p.start + p.count) * 3; i < e; i += 3) a[i + 1] = -500;
    dirty.add(p.mesh);
  }
  for (const m of dirty) { const at = m.geometry.attributes.position; at.updateRange.offset = 0; at.updateRange.count = -1; at.needsUpdate = true; }
  for (const g of s.groups) if (g) g.visible = false;
  for (const m of s.hide) if (m) m.visible = false;
}
// block size: the setting, made bigger on huge buildings so the block count stays playable
function voxSize(s) {
  const b0 = s.bldgs[0]; if (b0.vs) return b0.vs;
  const H = s.top - s.y0, w = s.x1 - s.x0, d = s.z1 - s.z0, est = vs => (2 * (w + d) * H + w * d * (H / 3.6 + 1) + (w + d) * H * 0.7) / (vs * vs);
  let vs = clamp(+settings.voxel || 1, 0.4, 3);
  while (est(vs) > 42000) vs *= 1.1;
  return vs;
}
const FURN = {   // [width, depth, height] in metres, and colours
  desk: [1.6, 0.8, 0.8, ['#8b5a3c', '#a8794f', '#d9d4cb']], shelf: [1.8, 0.5, 2, ['#5f4a3a', '#7d8187']], sofa: [2, 0.9, 0.85, ['#7b3b3b', '#3b5a7b', '#5a6b3b', '#6b6258']],
  bed: [2, 1.5, 0.6, ['#e9eef2', '#c9d8e8', '#e8d9c9']], plant: [0.6, 0.6, 1.4, ['#3f7d3a', '#4d8c3f']], cabinet: [0.8, 0.7, 1.8, ['#d9dde2', '#2a2c30']], table: [1.3, 1.3, 0.75, ['#a8794f', '#6b4a33']]
};
const FURN_BY = { office: ['desk', 'desk', 'shelf', 'plant', 'cabinet', 'table'], glass: ['desk', 'desk', 'plant', 'sofa', 'table'], brick: ['sofa', 'bed', 'table', 'shelf', 'plant', 'cabinet'], house: ['bed', 'sofa', 'table', 'shelf', 'plant'] };
const hexN = h => parseInt(h.slice(1), 16);
function voxelize(s) {
  if (s.vox) return s.vox;
  if (s.state || s.kind !== 'bldg' || !s.bldgs.length) return null;
  const vs = voxSize(s), H = s.top - s.y0, w = s.x1 - s.x0, d = s.z1 - s.z0;
  const nx = Math.max(2, Math.round(w / vs)), nz = Math.max(2, Math.round(d / vs)), ny = Math.max(2, Math.round(H / vs));
  const sx = w / nx, sz = d / nz, sy = H / ny, N = nx * ny * nz, L = nx * nz;
  const occ = new Uint8Array(N), kind = new Uint8Array(N), sec = new Uint8Array(N), mask = new Uint8Array(N), col = new Uint32Array(N);
  const id = (ix, iy, iz) => iy * L + iz * nx + ix, fh = Math.max(2, Math.round(3.6 / sy)), rng = mulberry32(Math.round(s.x0 * 7.3 + s.z0 * 13.1 + s.top * 3.7));
  const put = (k, kd, c, si, m) => { occ[k] = 1; kind[k] = kd; col[k] = c; sec[k] = si; mask[k] = m || 0; };
  const tex = s.bldgs[0].tex || 'office';
  s.bldgs.slice(0, 4).forEach((b, si) => {
    const ix0 = clamp(Math.round((b.x0 - s.x0) / sx), 0, nx - 1), ix1 = clamp(Math.round((b.x1 - s.x0) / sx) - 1, ix0, nx - 1);
    const iz0 = clamp(Math.round((b.z0 - s.z0) / sz), 0, nz - 1), iz1 = clamp(Math.round((b.z1 - s.z0) / sz) - 1, iz0, nz - 1);
    const iy0 = clamp(Math.round((b.y - s.y0) / sy), 0, ny - 1), iy1 = clamp(Math.round((b.y + b.h - s.y0) / sy) - 1, iy0, ny - 1);
    const tint = hexN(b.lookCol || b.col || '#9a958c'), plain = !!b.plain;
    // the shell: walls wearing the facade, and the roof
    for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const ex = ix === ix0 || ix === ix1, ez = iz === iz0 || iz === iz1, top = iy === iy1;
      if (!ex && !ez && !top && !plain) continue;   // a plain wall (the crash wall) is solid all through
      const m = plain ? 0 : (ix === ix1 ? 1 : 0) | (ix === ix0 ? 2 : 0) | (iz === iz1 ? 4 : 0) | (iz === iz0 ? 8 : 0) | (top ? 16 : 0);
      put(id(ix, iy, iz), ex || ez || plain ? VK.WALL : VK.ROOF, tint, si, m);
    }
    if (plain || ix1 - ix0 < 4 || iz1 - iz0 < 4) return;   // too small (or just a wall) to furnish
    // inside: a slab every storey, then each storey's rooms
    const slabs = []; for (let iy = iy0 + fh; iy < iy1; iy += fh) slabs.push(iy);
    for (const iy of slabs) for (let iz = iz0 + 1; iz < iz1; iz++) for (let ix = ix0 + 1; ix < ix1; ix++) put(id(ix, iy, iz), VK.FLOOR, rng() < 0.5 ? 0x8e8a83 : 0x948f87, si);
    const floors = [iy0, ...slabs.map(y => y + 1)];
    floors.forEach((fy, fi) => {
      const ceil = fi < slabs.length ? slabs[fi] : iy1, room = ceil - fy; if (room < 1) return;
      const free = (x, y, z) => !occ[id(x, y, z)];
      // partition walls with a doorway, splitting big floors into rooms
      const plaster = rng() < 0.5 ? 0xe6e0d4 : 0xd8d2c6, door = Math.max(1, Math.round(2.1 / sy)), dw = Math.max(1, Math.round(1.2 / sx));
      if (ix1 - ix0 >= 9) {
        const px = ix0 + Math.round((ix1 - ix0) * (0.35 + rng() * 0.3)), dz = iz0 + 1 + ((rng() * (iz1 - iz0 - 1 - dw)) | 0);
        for (let iz = iz0 + 1; iz < iz1; iz++) for (let y = fy; y < ceil; y++) if (!(iz >= dz && iz < dz + dw && y < fy + door)) put(id(px, y, iz), VK.PART, plaster, si);
      }
      if (iz1 - iz0 >= 13) {
        const pz = iz0 + Math.round((iz1 - iz0) * (0.35 + rng() * 0.3)), dx = ix0 + 1 + ((rng() * (ix1 - ix0 - 1 - dw)) | 0);
        for (let ix = ix0 + 1; ix < ix1; ix++) for (let y = fy; y < ceil; y++) if (free(ix, y, pz) && !(ix >= dx && ix < dx + dw && y < fy + door)) put(id(ix, y, pz), VK.PART, plaster, si);
      }
      // now and then a storeroom packed with crates
      if (fi > 0 && rng() < 0.2) {
        const cw = Math.min(ix1 - ix0 - 2, Math.max(2, Math.round(3 / sx))), cd = Math.min(iz1 - iz0 - 2, Math.max(2, Math.round(3 / sz))), cx = ix0 + 1 + ((rng() * (ix1 - ix0 - 1 - cw)) | 0), cz = iz0 + 1 + ((rng() * (iz1 - iz0 - 1 - cd)) | 0);
        for (let y = fy; y < ceil; y++) for (let z = cz; z < cz + cd; z++) for (let x = cx; x < cx + cw; x++) if (free(x, y, z)) put(id(x, y, z), VK.FURN, (x + y + z) % 2 ? 0x9b7a4c : 0x86683f, si);
      }
      // furniture standing on the floor
      const types = fi === 0 && b.street ? ['shelf', 'shelf', 'cabinet', 'table'] : FURN_BY[b.tex] || FURN_BY.office;
      const n = Math.min(26, Math.round((ix1 - ix0 - 1) * (iz1 - iz0 - 1) * sx * sz / 20));
      for (let k = 0; k < n; k++) {
        const t = FURN[types[(rng() * types.length) | 0]], rot = rng() < 0.5;
        const fx = Math.max(1, Math.round((rot ? t[1] : t[0]) / sx)), fz = Math.max(1, Math.round((rot ? t[0] : t[1]) / sz)), fyh = Math.min(room, Math.max(1, Math.round(t[2] / sy)));
        const x0 = ix0 + 1 + ((rng() * Math.max(1, ix1 - ix0 - 1 - fx)) | 0), z0 = iz0 + 1 + ((rng() * Math.max(1, iz1 - iz0 - 1 - fz)) | 0), c = hexN(t[3][(rng() * t[3].length) | 0]);
        let ok = x0 + fx < ix1 && z0 + fz < iz1;
        for (let y = fy; y < fy + fyh && ok; y++) for (let z = z0; z < z0 + fz && ok; z++) for (let x = x0; x < x0 + fx && ok; x++) if (!free(x, y, z)) ok = false;
        if (!ok) continue;
        for (let y = fy; y < fy + fyh; y++) for (let z = z0; z < z0 + fz; z++) for (let x = x0; x < x0 + fx; x++) put(id(x, y, z), VK.FURN, c, si);
      }
    });
  });
  let n = 0; for (let k = 0; k < N; k++) if (occ[k]) n++;
  const geo = new THREE.BoxGeometry(1, 1, 1), aVx = new Float32Array(Math.max(1, n) * 2), aHide = new Float32Array(Math.max(1, n));
  const mesh = new THREE.InstancedMesh(geo, voxMaterial(s, tex), Math.max(1, n));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const inst = new Int32Array(N).fill(-1);
  let ii = 0;
  for (let k = 0; k < N; k++) {
    if (!occ[k]) continue;
    const ix = k % nx, iz = ((k / nx) | 0) % nz, iy = (k / L) | 0;
    _vxP.set(s.x0 + (ix + 0.5) * sx, s.y0 + (iy + 0.5) * sy, s.z0 + (iz + 0.5) * sz); _vxS.set(sx * 1.002, sy * 1.002, sz * 1.002); _vxM.compose(_vxP, _vxQ, _vxS);   // a hair bigger than the grid, so no cracks show between blocks
    mesh.setMatrixAt(ii, _vxM);
    const h = mask[k] ? 1 : 0.9 + _hash(ix, iy, iz) * 0.18;   // the facade is uniform; inside, a little variation block to block
    mesh.setColorAt(ii, _vxC.setHex(col[k]).convertSRGBToLinear().multiplyScalar(h));
    aVx[ii * 2] = mask[k]; aVx[ii * 2 + 1] = sec[k];
    let hm = 0; if (ix < nx - 1 && occ[k + 1]) hm |= 1; if (ix > 0 && occ[k - 1]) hm |= 2; if (iz < nz - 1 && occ[k + nx]) hm |= 4; if (iz > 0 && occ[k - nx]) hm |= 8; if (iy < ny - 1 && occ[k + L]) hm |= 16; if (iy > 0 && occ[k - L]) hm |= 32;
    aHide[ii] = hm;
    inst[k] = ii++;
  }
  geo.setAttribute('aVx', new THREE.InstancedBufferAttribute(aVx, 2));
  const hideAttr = new THREE.InstancedBufferAttribute(aHide, 1); hideAttr.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aHide', hideAttr);
  W.group.add(mesh);
  hideStructVisual(s, p => p.facade); clearStructBoxes(s);
  let ground = 0; for (let k = 0; k < L; k++) if (occ[k] && (kind[k] === VK.WALL || kind[k] === VK.PART)) ground++;
  s.vox = { nx, ny, nz, sx, sy, sz, fh, occ, kind, col, inst, mesh, tex, hide: hideAttr, cols: new Map(), slabs: new Map(), total: n, left: n, ground, groundLeft: ground, id };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) voxColumn(s, ix, iz);
  for (let iy = 0; iy < ny; iy++) voxLayer(s, iy);
  VOX.list.push(s);
  return s.vox;
}
// colliders. Walls (and anything on the ground storey) get one box per solid stretch of a column, with a bottom (y0)
// when it doesn't reach the ground; floors and roofs get as few boxes per layer as cover what's left of them.
function voxSolid(V, k, iy) { const kd = V.kind[k]; return V.occ[k] && (kd === VK.WALL || ((kd === VK.PART || kd === VK.FURN) && iy < V.fh)); }
function voxAddBox(s, b) { b.kind = 'b'; b.struct = s; b.vox = true; W.boxes.push(b); W.boxGrid.insert(b, b.x0, b.z0, b.x1, b.z1); if (b.h - (b.y0 || 0) > 2.5) W.tallBoxes.push(b); return b; }
function voxColumn(s, ix, iz) {
  const V = s.vox, key = ix * 4096 + iz, old = V.cols.get(key);
  if (old) for (const b of old) voxDropBox(b);
  const boxes = [];
  for (let iy = 0; iy < V.ny;) {
    if (!voxSolid(V, V.id(ix, iy, iz), iy)) { iy++; continue; }
    let e = iy; while (e < V.ny && voxSolid(V, V.id(ix, e, iz), e)) e++;
    const b = { x0: s.x0 + ix * V.sx, z0: s.z0 + iz * V.sz, x1: s.x0 + (ix + 1) * V.sx, z1: s.z0 + (iz + 1) * V.sz, h: s.y0 + e * V.sy };
    if (iy > 0) b.y0 = s.y0 + iy * V.sy;
    boxes.push(voxAddBox(s, b)); iy = e;
  }
  V.cols.set(key, boxes);
}
function voxLayer(s, iy) {   // greedy rectangles over the floor / roof blocks of one layer
  const V = s.vox, old = V.slabs.get(iy);
  if (old) for (const b of old) voxDropBox(b);
  const boxes = [], seen = new Uint8Array(V.nx * V.nz), on = (x, z) => { const k = V.id(x, iy, z), kd = V.kind[k]; return V.occ[k] && (kd === VK.FLOOR || kd === VK.ROOF) && !seen[z * V.nx + x]; };
  for (let z = 0; z < V.nz; z++) for (let x = 0; x < V.nx; x++) {
    if (!on(x, z)) continue;
    let x1 = x; while (x1 + 1 < V.nx && on(x1 + 1, z)) x1++;
    let z1 = z; outer: while (z1 + 1 < V.nz) { for (let q = x; q <= x1; q++) if (!on(q, z1 + 1)) break outer; z1++; }
    for (let zz = z; zz <= z1; zz++) for (let q = x; q <= x1; q++) seen[zz * V.nx + q] = 1;
    boxes.push(voxAddBox(s, { x0: s.x0 + x * V.sx, z0: s.z0 + z * V.sz, x1: s.x0 + (x1 + 1) * V.sx, z1: s.z0 + (z1 + 1) * V.sz, y0: s.y0 + iy * V.sy, h: s.y0 + (iy + 1) * V.sy }));
  }
  if (boxes.length) V.slabs.set(iy, boxes); else V.slabs.delete(iy);
}
function voxDropBox(b) {
  if (b.gone) return; b.gone = true;
  W.boxGrid.remove(b, b.x0, b.z0, b.x1, b.z1);
  let i = W.boxes.lastIndexOf(b); if (i >= 0) W.boxes.splice(i, 1);
  i = W.tallBoxes.lastIndexOf(b); if (i >= 0) W.tallBoxes.splice(i, 1);
}
function voxHide(V, k) { const ii = V.inst[k]; if (ii < 0) return; V.mesh.setMatrixAt(ii, _zeroM); V.inst[k] = -1; }
function voxCenter(s, V, k) { const L = V.nx * V.nz, ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0; return [s.x0 + (ix + 0.5) * V.sx, s.y0 + (iy + 0.5) * V.sy, s.z0 + (iz + 0.5) * V.sz, ix, iy, iz]; }
function voxLoose(s, V, k, vx, vy, vz) {   // a loose block: a rubble chunk the size and colour of the block
  const [x, y, z] = voxCenter(s, V, k);
  rubbleChunk(x, y, z, vx, vy, vz, V.sx * 0.92, V.sy * 0.92, V.sz * 0.92, '#' + V.col[k].toString(16).padStart(6, '0'));
}
// removing a block: its collider pieces need redoing (its column, and its layer if it was floor or roof)
function voxRemove(s, V, k, cols, layers) {
  const L = V.nx * V.nz, ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0, kd = V.kind[k];
  V.occ[k] = 0; voxHide(V, k); V.left--;
  // the neighbours' faces that were pressed against it can be seen now
  const A = V.hide.array, un = (m, bit) => { const ii = V.inst[m]; if (ii >= 0 && V.occ[m]) { A[ii] = A[ii] & ~bit; V.hideDirty = true; } };
  if (ix < V.nx - 1) un(k + 1, 2); if (ix > 0) un(k - 1, 1); if (iz < V.nz - 1) un(k + V.nx, 8); if (iz > 0) un(k - V.nx, 4); if (iy < V.ny - 1) un(k + L, 32); if (iy > 0) un(k - L, 16);
  if (iy === 0 && (kd === VK.WALL || kd === VK.PART)) V.groundLeft--;
  if (kd === VK.FLOOR || kd === VK.ROOF) layers.add(iy); else cols.add(ix * 4096 + iz);
}
// knock out every block within r of a point; fling sends the ones in the blast flying outwards
function voxCarve(s, x, y, z, r, fling, net) {
  if (s.state || x + r < s.x0 || x - r > s.x1 || z + r < s.z0 || z - r > s.z1 || y + r < s.y0 || y - r > s.top) return 0;
  const V = voxelize(s); if (!V) return 0;
  const ix0 = clamp(Math.floor((x - r - s.x0) / V.sx), 0, V.nx - 1), ix1 = clamp(Math.floor((x + r - s.x0) / V.sx), 0, V.nx - 1);
  const iz0 = clamp(Math.floor((z - r - s.z0) / V.sz), 0, V.nz - 1), iz1 = clamp(Math.floor((z + r - s.z0) / V.sz), 0, V.nz - 1);
  const iy0 = clamp(Math.floor((y - r - s.y0) / V.sy), 0, V.ny - 1), iy1 = clamp(Math.floor((y + r - s.y0) / V.sy), 0, V.ny - 1);
  const cols = new Set(), layers = new Set(); let n = 0, flung = 0;
  const loose = Math.max(40, Math.round(60 / (V.sx * V.sx)));   // smaller blocks: more of them fly
  for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const k = V.id(ix, iy, iz); if (!V.occ[k]) continue;
    const cx = s.x0 + (ix + 0.5) * V.sx, cy = s.y0 + (iy + 0.5) * V.sy, cz = s.z0 + (iz + 0.5) * V.sz, dx = cx - x, dy = cy - y, dz = cz - z, dd = Math.hypot(dx, dy, dz);
    if (dd > r) continue;
    if (flung < loose && Math.random() < 0.75) { const f = (1 - dd / (r + 0.01)) * fling + 1.5, l = dd || 1; voxLoose(s, V, k, dx / l * f + rand(-1, 1), dy / l * f * 0.6 + rand(0, 2.5), dz / l * f + rand(-1, 1)); flung++; }
    voxRemove(s, V, k, cols, layers); n++;
  }
  if (!n) return 0;
  for (let k = 0; k < Math.min(6, n); k++) FX.smoke.emit(x + rand(-r, r) * 0.5, y + rand(-1, 1), z + rand(-r, r) * 0.5, rand(-1, 1), rand(0.3, 1.5), rand(-1, 1), rand(2.5, 4.5), rand(1.5, 3), W.id === 'sand' ? COL.dust : COL.smoke, 0.5, -0.15, 0.6, 1.4, 4);
  hideStructVisual(s, p => p.shop ? y - r < s.y0 + 4.8 && x + r > p.cx - 30 && x - r < p.cx + 30 && z + r > p.cz - 30 && z - r < p.cz + 30 : Math.hypot(p.cx - x, p.cy - y, p.cz - z) < r + Math.max(2, p.h));
  const fell = voxSupport(s, cols, layers);   // what's left hanging falls away
  for (const key of cols) voxColumn(s, (key / 4096) | 0, key % 4096);
  for (const iy of layers) voxLayer(s, iy);
  V.mesh.instanceMatrix.needsUpdate = true; if (V.hideDirty) { V.hide.needsUpdate = true; V.hideDirty = false; }
  const camD = Math.hypot(x - camera.position.x, z - camera.position.z);
  if (camD < 160) SFX.play(fell > 30 ? 'collapseS' : 'thud', clamp(0.25 + n * 0.02 + fell * 0.004, 0.2, 1) * clamp(1.1 - camD / 160, 0.1, 1), SFX.vary(0.12));
  if (net) netFx(['vx', STR.list.indexOf(s), nr1(x), nr1(y), nr1(z), nr1(r)]);
  if (V.groundLeft < V.ground * 0.18 || V.left < V.total * 0.12) collapseStruct(s, x, z);   // knocked off its feet, or mostly gone
  return n;
}
// flood fill from the blocks touching the ground; anything not reached is unsupported and falls as debris
function voxSupport(s, cols, layers) {
  const V = s.vox, N = V.occ.length, seen = new Uint8Array(N), q = VOX._q.length >= N ? VOX._q : (VOX._q = new Int32Array(N)), L = V.nx * V.nz;
  let h = 0, t = 0;
  for (let k = 0; k < L; k++) if (V.occ[k]) { seen[k] = 1; q[t++] = k; }
  while (h < t) {
    const k = q[h++], ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0;
    if (ix > 0 && V.occ[k - 1] && !seen[k - 1]) { seen[k - 1] = 1; q[t++] = k - 1; }
    if (ix < V.nx - 1 && V.occ[k + 1] && !seen[k + 1]) { seen[k + 1] = 1; q[t++] = k + 1; }
    if (iz > 0 && V.occ[k - V.nx] && !seen[k - V.nx]) { seen[k - V.nx] = 1; q[t++] = k - V.nx; }
    if (iz < V.nz - 1 && V.occ[k + V.nx] && !seen[k + V.nx]) { seen[k + V.nx] = 1; q[t++] = k + V.nx; }
    if (iy > 0 && V.occ[k - L] && !seen[k - L]) { seen[k - L] = 1; q[t++] = k - L; }
    if (iy < V.ny - 1 && V.occ[k + L] && !seen[k + L]) { seen[k + L] = 1; q[t++] = k + L; }
  }
  let fell = 0, lowest = 1e9;
  for (let k = 0; k < N; k++) {
    if (!V.occ[k] || seen[k]) continue;
    lowest = Math.min(lowest, s.y0 + ((k / L) | 0) * V.sy);
    if (fell < 260 || Math.random() < 0.12) voxLoose(s, V, k, rand(-1.2, 1.2), rand(-1, 0.5), rand(-1.2, 1.2));
    voxRemove(s, V, k, cols, layers); fell++;
  }
  if (fell) {
    hideStructVisual(s, p => p.cy > lowest - 1);   // signs and roof details on the part that fell go with it
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    for (let k = 0; k < Math.min(14, 3 + fell / 20); k++) FX.smoke.emit(cx + rand(-1, 1) * (s.x1 - s.x0) / 2, s.y0 + rand(1, 6), cz + rand(-1, 1) * (s.z1 - s.z0) / 2, rand(-3, 3), rand(0.5, 2), rand(-3, 3), rand(4, 8), rand(3, 5), W.id === 'sand' ? COL.dust : COL.smoke, 0.55, -0.15, 0.9, 1.6, 4);
    if (s.byPlayer || fell > 60) addHeat(Math.min(0.6, fell * 0.004), 1, true);
  }
  return fell;
}
// a voxel building coming down for good: its blocks drop as debris (as many as the limit allows) and the colliders go
function voxDissolve(s, quiet) {
  const V = s.vox; if (!V || V.dead) return; V.dead = true;
  if (!quiet) { const cand = []; for (let k = 0; k < V.occ.length; k++) if (V.occ[k]) cand.push(k); const want = Math.min(cand.length, 300); for (let i = 0; i < want; i++) { const j = i + ((Math.random() * (cand.length - i)) | 0), t = cand[i]; cand[i] = cand[j]; cand[j] = t; voxLoose(s, V, cand[i], rand(-2, 2), rand(-1, 2), rand(-2, 2)); } }
  for (const boxes of V.cols.values()) for (const b of boxes) voxDropBox(b);
  for (const boxes of V.slabs.values()) for (const b of boxes) voxDropBox(b);
  V.cols.clear(); V.slabs.clear(); V.occ.fill(0);
  W.group.remove(V.mesh); V.mesh.geometry.dispose(); V.mesh.material.dispose(); V.mesh.dispose && V.mesh.dispose();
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
function updateVox() {   // lit windows at night, exactly like the building's normal material
  for (const s of VOX.list) { const V = s.vox, base = WMAT[V.tex]; if (base && V.mesh.material.emissiveIntensity !== base.emissiveIntensity) V.mesh.material.emissiveIntensity = base.emissiveIntensity; }
}
function voxReset() { VOX.list.length = 0; }
// Z: sweep up every loose block, rubble chunk and broken car part
function clearAllDebris() {
  const n = RUB.active + DEBRIS.length;
  clearRubble(); clearDebris();
  feed(n ? `Cleared ${n} pieces of debris` : 'No debris to clear', 'blue');
}
