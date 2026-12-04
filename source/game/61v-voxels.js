// =====================================================================
//  VOXEL DESTRUCTION (Teardown style): the first time a building takes a real hit it turns into blocks.
//  The blocks wear the building's own facade (same texture, same windows, lit at night), so it looks the same
//  until it breaks; inside are floors on every storey, partition walls with doorways, furniture, and now and
//  then a storeroom packed with crates. Explosions and rams knock blocks out and leave holes you can drive
//  through; anything no longer connected to the ground falls away as debris (61b-rubble.js), and a building
//  that loses its footing comes down. Block size is a setting. The grid and the interior are worked out from
//  the building alone, so players with the same block size carve the same holes.
// =====================================================================
const VOX = { list: [], groups: [], _q: [] };
const _vxM = new THREE.Matrix4(), _vxQ = new THREE.Quaternion(), _vxP = new THREE.Vector3(), _vxS = new THREE.Vector3(), _vxC = new THREE.Color(), _vxS2 = [];
const VK = { WALL: 1, ROOF: 2, FLOOR: 3, PART: 4, FURN: 5 };
// world-space texture coordinates on the outward faces, so the blocks show exactly the facade the building had
const VOX_UV_GLSL = `#ifdef USE_UV
  vec4 vxW = vec4((instanceMatrix * vec4(position, 1.0)).xyz + uRest, 1.0);   // where the block stood (a falling chunk keeps its facade)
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
function voxMaterial(s, tex, rest) {
  const m = (WMAT[tex] || WMAT.office).clone(); m.vertexColors = false;
  const U = { uSecBox: { value: [] }, uSecUV: { value: [] }, uSecY: { value: [] }, uRoof: { value: [] }, uRest: { value: rest ? rest.clone() : new THREE.Vector3() } };
  for (let i = 0; i < 4; i++) {
    const b = s.bldgs[Math.min(i, s.bldgs.length - 1)], p = b._uvp || [32, 28.8, 0, 0];
    U.uSecBox.value.push(new THREE.Vector4(b.x0, b.z0, b.x1, b.z1)); U.uSecUV.value.push(new THREE.Vector4(p[0], p[1], p[2], p[3])); U.uSecY.value.push(b.y); U.uRoof.value.push(new THREE.Vector2(p[2] + 0.004, 0.004));
  }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec2 aVx;\nattribute float aHide;\nvarying float vFacade;\nuniform vec4 uSecBox[4];\nuniform vec4 uSecUV[4];\nuniform float uSecY[4];\nuniform vec2 uRoof[4];\nuniform vec3 uRest;\n' + sh.vertexShader.replace('#include <uv_vertex>', VOX_UV_GLSL).replace('#include <begin_vertex>', VOX_HIDE_GLSL);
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
    if (p.hid || !which(p)) continue; p.hid = true; if (p.roofPart) s.roofHid = true;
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
  const H = (s.voxTop || s.top) - s.y0, w = s.x1 - s.x0, d = s.z1 - s.z0, est = vs => (2 * (w + d) * H + w * d * (H / 3.6 + 1) + (w + d) * H * 0.7) / (vs * vs);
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
  const vs = voxSize(s), H = (s.voxTop || s.top) - s.y0, w = s.x1 - s.x0, d = s.z1 - s.z0;   // voxTop: under a pitched roof, only up to the eaves
  const nx = Math.max(2, Math.round(w / vs)), nz = Math.max(2, Math.round(d / vs)), ny = Math.max(2, Math.round(H / vs));
  const sx = w / nx, sz = d / nz, sy = H / ny, N = nx * ny * nz, L = nx * nz;
  const occ = new Uint8Array(N), kind = new Uint8Array(N), sec = new Uint8Array(N), mask = new Uint8Array(N), col = new Uint32Array(N);
  const id = (ix, iy, iz) => iy * L + iz * nx + ix, fh = Math.max(2, Math.round(3.6 / sy)), rng = mulberry32(Math.round(s.x0 * 7.3 + s.z0 * 13.1 + s.top * 3.7));
  const put = (k, kd, c, si, m) => { occ[k] = 1; kind[k] = kd; col[k] = c; sec[k] = si; mask[k] = m || 0; };
  const tex = s.bldgs[0].tex || 'office';
  const inside = s.osm != null ? voxFoot(s, { nx, ny, nz, sx, sy, sz, fh, put, id, occ, rng }) : null;   // a real Perth building: its own footprint
  if (!inside) s.bldgs.slice(0, 4).forEach((b, si) => {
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
  mesh.castShadow = true; mesh.receiveShadow = true;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3((s.x0 + s.x1) / 2, s.y0 + H / 2, (s.z0 + s.z1) / 2), Math.hypot(w, H, d) / 2 + 1);   // the blocks never leave the building's own box, so it can be culled off screen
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
  s.vox = { nx, ny, nz, sx, sy, sz, fh, occ, kind, col, inst, mesh, tex, hide: hideAttr, cols: new Map(), slabs: new Map(), total: n, left: n, ground, groundLeft: ground, id, inside };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) voxColumn(s, ix, iz);
  for (let iy = 0; iy < ny; iy++) voxLayer(s, iy);
  // every block weighs something, and can carry a few times what it carried standing up
  const V = s.vox, vol = sx * sy * sz; V.w = new Float32Array(N); V.cap = new Float32Array(N);
  for (let k = 0; k < N; k++) if (occ[k]) V.w[k] = VOX_W[kind[k]] * vol;
  V.small = voxIsSmall(s);   // a house or a shop: a fast car can bring it down; towers are built with more to spare
  const st0 = voxLoads(V), sf = V.small ? VOX_SF : VOX_SF * 1.7;
  for (let k = 0; k < N; k++) if (occ[k]) V.cap[k] = st0[k] * sf + V.w[k] * 3;
  VOX.list.push(s);
  return s.vox;
}
// A real building (35b-osmbldg.js) can be any shape: blocks where the footprint is, walls round its edge (wearing the
// facade on the outward faces), the roof on top, and inside, a floor every storey, a partition and furniture.
function voxFoot(s, c) {
  const { nx, ny, nz, sx, sy, sz, fh, put, id, occ, rng } = c, L = nx * nz, b = s.bldgs[0], P = osmbFoot(s), n = P.length >> 1;
  const inside = new Uint8Array(L);
  for (let iz = 0; iz < nz; iz++) {
    const zc = s.z0 + (iz + 0.5) * sz;
    for (let ix = 0; ix < nx; ix++) {
      const xc = s.x0 + (ix + 0.5) * sx; let k = false;
      for (let i = 0, j = n - 1; i < n; j = i++) { const zi = P[i * 2 + 1], zj = P[j * 2 + 1]; if ((zi > zc) !== (zj > zc) && xc < P[i * 2] + (zc - zi) / (zj - zi) * (P[j * 2] - P[i * 2])) k = !k; }
      if (k) inside[iz * nx + ix] = 1;
    }
  }
  let cnt = 0; for (let q = 0; q < L; q++) cnt += inside[q];
  if (cnt < 4) { inside.fill(1); cnt = L; }   // a sliver thinner than a block: the whole box
  const ins = (ix, iz) => ix >= 0 && iz >= 0 && ix < nx && iz < nz && inside[iz * nx + ix] === 1;
  const tint = hexN(b.col || '#9a958c'), top = ny - 1;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    if (!ins(ix, iz)) continue;
    const m = (ins(ix + 1, iz) ? 0 : 1) | (ins(ix - 1, iz) ? 0 : 2) | (ins(ix, iz + 1) ? 0 : 4) | (ins(ix, iz - 1) ? 0 : 8);
    if (m) for (let iy = 0; iy <= top; iy++) put(id(ix, iy, iz), VK.WALL, tint, 0, m | (iy === top ? 16 : 0));
    else put(id(ix, top, iz), VK.ROOF, tint, 0, 16);
  }
  if (nx < 5 || nz < 5) return inside;   // too small to furnish
  const inner = (ix, iz) => ins(ix, iz) && ins(ix + 1, iz) && ins(ix - 1, iz) && ins(ix, iz + 1) && ins(ix, iz - 1);
  const slabs = []; for (let iy = fh; iy < top; iy += fh) slabs.push(iy);
  for (const iy of slabs) for (let iz = 1; iz < nz - 1; iz++) for (let ix = 1; ix < nx - 1; ix++) if (inner(ix, iz)) put(id(ix, iy, iz), VK.FLOOR, rng() < 0.5 ? 0x8e8a83 : 0x948f87, 0);
  const floors = [0, ...slabs.map(y => y + 1)], free = (x, y, z) => !occ[id(x, y, z)];
  floors.forEach((fy, fi) => {
    const ceil = fi < slabs.length ? slabs[fi] : top, room = ceil - fy; if (room < 1) return;
    // a partition across the middle, with a doorway in it
    const plaster = rng() < 0.5 ? 0xe6e0d4 : 0xd8d2c6, door = Math.max(1, Math.round(2.1 / sy)), dw = Math.max(1, Math.round(1.2 / sz));
    if (nx >= 10) {
      const px = Math.round(nx * (0.35 + rng() * 0.3)), dz = 1 + ((rng() * Math.max(1, nz - 2 - dw)) | 0);
      for (let iz = 1; iz < nz - 1; iz++) if (inner(px, iz)) for (let y = fy; y < ceil; y++) if (free(px, y, iz) && !(iz >= dz && iz < dz + dw && y < fy + door)) put(id(px, y, iz), VK.PART, plaster, 0);
    }
    // furniture standing on the floor (shelves in a shop downstairs)
    const types = fi === 0 && b.street ? ['shelf', 'shelf', 'cabinet', 'table'] : FURN_BY[b.tex] || FURN_BY.office;
    const many = Math.min(26, Math.round(cnt * sx * sz / 20));
    for (let k = 0; k < many; k++) {
      const t = FURN[types[(rng() * types.length) | 0]], rot = rng() < 0.5;
      const fx = Math.max(1, Math.round((rot ? t[1] : t[0]) / sx)), fz = Math.max(1, Math.round((rot ? t[0] : t[1]) / sz)), fyh = Math.min(room, Math.max(1, Math.round(t[2] / sy)));
      const x0 = 1 + ((rng() * Math.max(1, nx - 2 - fx)) | 0), z0 = 1 + ((rng() * Math.max(1, nz - 2 - fz)) | 0), cc = hexN(t[3][(rng() * t[3].length) | 0]);
      let ok = true;
      for (let z = z0; z < z0 + fz && ok; z++) for (let x = x0; x < x0 + fx && ok; x++) { if (!inner(x, z)) ok = false; else for (let y = fy; y < fy + fyh; y++) if (!free(x, y, z)) { ok = false; break; } }
      if (!ok) continue;
      for (let y = fy; y < fy + fyh; y++) for (let z = z0; z < z0 + fz; z++) for (let x = x0; x < x0 + fx; x++) put(id(x, y, z), VK.FURN, cc, 0);
    }
  });
  return inside;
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
  V.occ[k] = 0; voxHide(V, k); V.left--; if (!G.netFx) G.stats.blocks = (G.stats.blocks || 0) + 1;
  // the neighbours' faces that were pressed against it can be seen now
  const A = V.hide.array, un = (m, bit) => { const ii = V.inst[m]; if (ii >= 0 && V.occ[m]) { A[ii] = A[ii] & ~bit; V.hideDirty = true; } };
  if (ix < V.nx - 1) un(k + 1, 2); if (ix > 0) un(k - 1, 1); if (iz < V.nz - 1) un(k + V.nx, 8); if (iz > 0) un(k - V.nx, 4); if (iy < V.ny - 1) un(k + L, 32); if (iy > 0) un(k - L, 16);
  if (iy === 0 && (kd === VK.WALL || kd === VK.PART)) V.groundLeft--;
  if (kd === VK.FLOOR || kd === VK.ROOF) layers.add(iy); else cols.add(ix * 4096 + iz);
}
// knock out every block within r of a point; fling sends the ones in the blast flying outwards
function voxCarve(s, x, y, z, r, fling, net, shock) {
  if (s.state || x + r < s.x0 || x - r > s.x1 || z + r < s.z0 || z - r > s.z1 || y + r < s.y0 || y - r > s.top) return 0;
  const V = voxelize(s); if (!V) return 0;
  indoorPopulate(s, y); indoorAlarm(s, x, y, z);   // the people inside (61p-indoor.js)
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
  if (shock > 0) voxShock(s, V, x, y, z, r, shock);   // a hard hit cracks what's around the hole as well
  if (!n) return 0;
  for (let k = 0; k < Math.min(6, n); k++) FX.smoke.emit(x + rand(-r, r) * 0.5, y + rand(-1, 1), z + rand(-r, r) * 0.5, rand(-1, 1), rand(0.3, 1.5), rand(-1, 1), rand(2.5, 4.5), rand(1.5, 3), W.id === 'sand' ? COL.dust : COL.smoke, 0.5, -0.15, 0.6, 1.4, 4);
  hideStructVisual(s, p => p.shop ? y - r < s.y0 + 4.8 && x + r > p.cx - 30 && x - r < p.cx + 30 && z + r > p.cz - 30 && z - r < p.cz + 30 : Math.hypot(p.cx - x, p.cy - y, p.cz - z) < r + Math.max(2, p.h));
  const fell = voxSupport(s, cols, layers, x, y, z);   // what's left hanging falls away
  for (const key of cols) voxColumn(s, (key / 4096) | 0, key % 4096);
  for (const iy of layers) voxLayer(s, iy);
  V.mesh.instanceMatrix.needsUpdate = true; if (V.hideDirty) { V.hide.needsUpdate = true; V.hideDirty = false; }
  const camD = Math.hypot(x - camera.position.x, z - camera.position.z);
  if (camD < 160) SFX.play(fell > 30 ? 'collapseS' : 'thud', clamp(0.25 + n * 0.02 + fell * 0.004, 0.2, 1) * clamp(1.1 - camD / 160, 0.1, 1), SFX.vary(0.12));
  if (net) netFx([s.osm != null ? 'vxo' : 'vx', s.osm != null ? s.osm : STR.list.indexOf(s), nr1(x), nr1(y), nr1(z), nr1(r), shock ? nr1(shock) : 0]);
  if (V.groundLeft < V.ground * 0.18 || V.left < V.total * 0.12) { collapseStruct(s, x, z); return n; }   // knocked off its feet, or mostly gone
  voxQueueSettle(s, x, y, z, 0.12);   // then the weight above finds out what's left to stand on
  return n;
}
// flood fill from the blocks touching the ground; anything not reached has nothing holding it up and falls
function voxSupport(s, cols, layers, fx, fy, fz) {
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
  const loose = [];
  for (let k = 0; k < N; k++) if (V.occ[k] && !seen[k]) loose.push(k);
  if (loose.length) voxDetach(s, loose, cols, layers, fx, fy, fz);
  return loose.length;
}
// ---------- structure: weight and carry ----------
// Every block has a weight, and a carry limit: a few times the load it carried while the building stood. Loads are worked
// out from the top down: a block hands its weight (and everything resting on it) to the block below, or, with nothing under
// it, sideways along its floor or wall to the nearest block that does have something under it. Knock out enough of a
// building and the blocks round the hole end up carrying more than they can: they give way, and everything whose weight
// went through them breaks off and falls in chunks, which shatter when they land. Everything here depends only on which
// blocks are left, so every player sees the same blocks give way.
const VOX_W = [0, 1, 0.8, 0.9, 0.45, 0.3];   // weight by kind: wall, roof, floor, partition, furniture
const VOX_SF = 2.4, VOX_KINDS = [1, 2, 3, 4, 5];
function voxBuf(name, n, T) { const a = VOX[name]; return a && a.length >= n ? a : (VOX[name] = new (T || Int32Array)(n)); }
function voxLoads(V) {
  const { nx, ny, nz, occ, w } = V, L = nx * nz, N = occ.length;
  const st = V.stress && V.stress.length === N ? V.stress : (V.stress = new Float32Array(N));
  const down = V.down && V.down.length === N ? V.down : (V.down = new Int32Array(N));
  const ord = V.ord && V.ord.length === N ? V.ord : (V.ord = new Int32Array(N));
  const lo = V.lo || (V.lo = new Int32Array(ny + 1));
  const recv = voxBuf('_recv', N, Float32Array), dist = voxBuf('_dist', L), par = voxBuf('_par', L), q = voxBuf('_lq', L);
  recv.fill(0, 0, N);
  let o = N;   // the layers are written into ord from the end backwards, so it ends up bottom layer first
  for (let iy = ny - 1; iy >= 0; iy--) {
    const base = iy * L; let h = 0, t = 0;
    for (let c = 0; c < L; c++) {
      const k = base + c; dist[c] = -1; down[k] = -1;
      if (!occ[k]) { st[k] = 0; continue; }
      st[k] = w[k] + recv[k];
      if (iy === 0 || occ[k - L]) { dist[c] = 0; q[t++] = c; }
    }
    while (h < t) {   // out from the supported blocks along the layer
      const c = q[h++], ix = c % nx, d = dist[c] + 1;
      if (ix > 0 && dist[c - 1] < 0 && occ[base + c - 1]) { dist[c - 1] = d; par[c - 1] = c; q[t++] = c - 1; }
      if (ix < nx - 1 && dist[c + 1] < 0 && occ[base + c + 1]) { dist[c + 1] = d; par[c + 1] = c; q[t++] = c + 1; }
      if (c >= nx && dist[c - nx] < 0 && occ[base + c - nx]) { dist[c - nx] = d; par[c - nx] = c; q[t++] = c - nx; }
      if (c < L - nx && dist[c + nx] < 0 && occ[base + c + nx]) { dist[c + nx] = d; par[c + nx] = c; q[t++] = c + nx; }
    }
    for (let i = t - 1; i >= 0; i--) { const c = q[i]; if (dist[c] > 0) { st[base + par[c]] += st[base + c]; down[base + c] = base + par[c]; } }   // farthest first, inwards
    for (let i = 0; i < t; i++) { const c = q[i]; if (dist[c] === 0 && iy > 0) { recv[base + c - L] += st[base + c]; down[base + c] = base + c - L; } }
    o -= t; for (let i = 0; i < t; i++) ord[o + i] = base + q[i]; lo[iy] = o;
  }
  V.ordStart = o; lo[ny] = N;
  return st;
}
const voxIsSmall = s => s.top - s.y0 < 11 && (s.x1 - s.x0) * (s.z1 - s.z0) < 420;   // a house or a shop
// how hard a crash shakes a building: by the energy in it (a family car at 100 km/h is about 0.5, at 150 about 1.3)
const voxCrashShock = (mass, sp) => Math.max(0, (0.5 * mass * sp * sp - 1.5e5) / 8e5);
// a plane flying into a building at speed: it cuts a band through the floors it hits, wingtip to wingtip, and cracks
// everything round it; what's above has nothing left to stand on
function voxPlaneStrike(s, pl, hx, hy, hz, sp) {
  if (s.state || s.kind !== 'bldg') return;
  const V = pl.V, l = V.length() || 1, dx = V.x / l, dy = V.y / l, dz = V.z / l, span = (pl.def && pl.def.span) || 12;
  const r = clamp(span * 0.24, 2.5, 6.5) * (0.65 + 0.35 * Math.min(1, sp / 60)), depth = clamp(sp * 0.5, 6, 45), shock = clamp((sp - 22) / 12, 0.3, 4);
  const rx = -dz, rz = dx;
  for (const o of [-0.5, 0.5]) voxCarve(s, hx + rx * span * o * 0.8, hy, hz + rz * span * o * 0.8, r * 0.75, sp * 0.35, true, shock * 0.7);   // the wings
  for (let d = 0; d <= depth; d += r * 0.8) { if (s.state) break; voxCarve(s, hx + dx * d, hy + dy * d, hz + dz * d, r, sp * 0.4, true, shock); }
}
// a hard hit (a fast car, a plane) cracks the blocks round it: they can carry less from now on
function voxShock(s, V, x, y, z, r, shock) {
  const R = r * (1.4 + Math.min(shock, 3) * 1.4), k = Math.min(0.93, 0.55 * shock), L = V.nx * V.nz;
  const ix0 = clamp(Math.floor((x - R - s.x0) / V.sx), 0, V.nx - 1), ix1 = clamp(Math.floor((x + R - s.x0) / V.sx), 0, V.nx - 1);
  const iz0 = clamp(Math.floor((z - R - s.z0) / V.sz), 0, V.nz - 1), iz1 = clamp(Math.floor((z + R - s.z0) / V.sz), 0, V.nz - 1);
  const iy0 = clamp(Math.floor((y - R - s.y0) / V.sy), 0, V.ny - 1), iy1 = clamp(Math.floor((y + R - s.y0) / V.sy), 0, V.ny - 1);
  for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const kk = iy * L + iz * V.nx + ix; if (!V.occ[kk]) continue;
    const d = Math.hypot(s.x0 + (ix + 0.5) * V.sx - x, s.y0 + (iy + 0.5) * V.sy - y, s.z0 + (iz + 0.5) * V.sz - z); if (d > R) continue;
    V.cap[kk] *= Math.max(0.06, 1 - k * (1 - d / R));
  }
}
function voxQueueSettle(s, x, y, z, delay) {
  const V = s.vox; if (!V || V.dead) return;
  V.fx = x; V.fy = y; V.fz = z;
  if (V.settleAt == null || V.settleAt > GT + delay) V.settleAt = GT + delay;
  V.settleN = 0;
}
// blocks carrying more than they can (averaged over a couple of metres, the way a wall spreads a load round a hole) give way,
// and everything whose weight went through them breaks off
function voxSettle(s) {
  const V = s.vox; if (!V || V.dead || s.state) return 0; V.settleAt = null;
  const st = voxLoads(V), N = V.occ.length, L = V.nx * V.nz, nx = V.nx, nz = V.nz;
  const ut = voxBuf('_ut', N, Float32Array), tmpS = voxBuf('_tmpS', L, Float32Array), tmpC = voxBuf('_tmpC', L, Float32Array);
  const R = Math.max(1, Math.round(2.4 / V.sx)), fail = voxBuf('_fail', N, Uint8Array); fail.fill(0, 0, N);
  let nf = 0, fx = 0, fy = 0, fz = 0;
  for (let iy = 0; iy < V.ny; iy++) {
    const base = iy * L; let any = false;
    for (let c = 0; c < L; c++) { const k = base + c; if (V.occ[k]) { const u = st[k] / V.cap[k]; ut[k] = u; if (u > 1) any = true; } else ut[k] = 0; }
    if (!any) continue;
    // box-average the load ratio over the blocks within R along the layer (separable: rows, then columns)
    // (only over blocks of the same kind: a wall shares its load with the wall, not with the sofa next to it)
    for (const kd of VOX_KINDS) {
      for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
        let a = 0, b = 0; for (let j = Math.max(0, ix - R), e = Math.min(nx - 1, ix + R); j <= e; j++) { const k = base + iz * nx + j; if (V.occ[k] && V.kind[k] === kd) { a += ut[k]; b++; } }
        tmpS[iz * nx + ix] = a; tmpC[iz * nx + ix] = b;
      }
      for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
        const c = iz * nx + ix, k = base + c; if (!V.occ[k] || V.kind[k] !== kd || ut[k] <= 1) continue;
        let a = 0, b = 0; for (let j = Math.max(0, iz - R), e = Math.min(nz - 1, iz + R); j <= e; j++) { a += tmpS[j * nx + ix]; b += tmpC[j * nx + ix]; }
        if (a <= b) continue;
        fail[k] = 1; nf++; const cc = voxCenter(s, V, k); fx += cc[0]; fy += cc[1]; fz += cc[2];
      }
    }
  }
  if (!nf) return 0;
  fx /= nf; fy /= nf; fz /= nf;
  // everything resting on a failed block (its weight went through it) breaks off; the failed blocks themselves are crushed
  const brk = voxBuf('_brk', N, Uint8Array); brk.fill(0, 0, N);
  const off = [];
  for (let i = V.ordStart; i < N; i++) { const k = V.ord[i], d = V.down[k]; if (d >= 0 && (fail[d] || brk[d])) { brk[k] = 1; if (!fail[k]) off.push(k); } }
  const cols = new Set(), layers = new Set(); let crushed = 0;
  for (let k = 0; k < N; k++) if (fail[k] && V.occ[k]) {
    if (crushed < 40 && Math.random() < 0.5) voxLoose(s, V, k, rand(-1.5, 1.5), rand(-0.5, 1), rand(-1.5, 1.5));
    voxRemove(s, V, k, cols, layers); crushed++;
  }
  if (off.length) voxDetach(s, off, cols, layers, fx, fy, fz);
  const fell = voxSupport(s, cols, layers, fx, fy, fz);
  for (const key of cols) voxColumn(s, (key / 4096) | 0, key % 4096);
  for (const iy of layers) voxLayer(s, iy);
  V.mesh.instanceMatrix.needsUpdate = true; if (V.hideDirty) { V.hide.needsUpdate = true; V.hideDirty = false; }
  for (let k = 0; k < Math.min(10, 2 + crushed / 6); k++) FX.smoke.emit(fx + rand(-3, 3), fy + rand(-1, 1), fz + rand(-3, 3), rand(-2, 2), rand(0.3, 1.5), rand(-2, 2), rand(3, 6), rand(2, 4), W.id === 'sand' ? COL.dust : COL.smoke, 0.55, -0.15, 0.8, 1.5, 4);
  const camD = Math.hypot(fx - camera.position.x, fz - camera.position.z);
  if (camD < 220) SFX.play('collapseS', clamp(0.3 + (crushed + off.length) * 0.003, 0.25, 1) * clamp(1.15 - camD / 220, 0.1, 1), SFX.vary(0.1));
  V.settles = (V.settles || 0) + 1;
  if (V.groundLeft < V.ground * 0.18 || V.left < V.total * 0.12) { collapseStruct(s, fx, fz); return nf; }
  if (V.settleN++ < 30) { V.settleAt = GT + 0.14; V.fx = fx; V.fy = fy; V.fz = fz; }   // the weight shifts onto what's left: check again in a moment
  return nf;
}
// blocks that have lost their support: connected pieces fall as solid chunks (small bits as loose blocks)
function voxDetach(s, cells, cols, layers, fx, fy, fz) {
  const V = s.vox, N = V.occ.length, L = V.nx * V.nz, mark = voxBuf('_mark', N, Uint8Array), q = voxBuf('_dq', cells.length + 1);
  for (const k of cells) mark[k] = 1;
  let lowest = 1e9, fell = 0;
  for (const k0 of cells) {
    if (mark[k0] !== 1) continue;
    let h = 0, t = 0; q[t++] = k0; mark[k0] = 2;
    while (h < t) {
      const k = q[h++], ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0;
      if (ix > 0 && mark[k - 1] === 1) { mark[k - 1] = 2; q[t++] = k - 1; }
      if (ix < V.nx - 1 && mark[k + 1] === 1) { mark[k + 1] = 2; q[t++] = k + 1; }
      if (iz > 0 && mark[k - V.nx] === 1) { mark[k - V.nx] = 2; q[t++] = k - V.nx; }
      if (iz < V.nz - 1 && mark[k + V.nx] === 1) { mark[k + V.nx] = 2; q[t++] = k + V.nx; }
      if (iy > 0 && mark[k - L] === 1) { mark[k - L] = 2; q[t++] = k - L; }
      if (iy < V.ny - 1 && mark[k + L] === 1) { mark[k + L] = 2; q[t++] = k + L; }
    }
    const comp = Array.from(q.subarray(0, t));
    for (const k of comp) lowest = Math.min(lowest, s.y0 + ((k / L) | 0) * V.sy);
    if (comp.length >= 6 && VOX.groups.length < 14) voxGroup(s, comp, fx, fy, fz);
    else for (const k of comp) if (fell++ < 200 || Math.random() < 0.1) voxLoose(s, V, k, rand(-1.2, 1.2), rand(-1, 0.5), rand(-1.2, 1.2));
    for (const k of comp) voxRemove(s, V, k, cols, layers);
  }
  for (const k of cells) mark[k] = 0;
  hideStructVisual(s, p => p.cy > lowest - 1);   // signs and roof details on the part that fell go with it
  const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  for (let k = 0; k < Math.min(14, 3 + cells.length / 20); k++) FX.smoke.emit(cx + rand(-1, 1) * (s.x1 - s.x0) / 2, s.y0 + rand(1, 6), cz + rand(-1, 1) * (s.z1 - s.z0) / 2, rand(-3, 3), rand(0.5, 2), rand(-3, 3), rand(4, 8), rand(3, 5), W.id === 'sand' ? COL.dust : COL.smoke, 0.55, -0.15, 0.9, 1.6, 4);
  if (s.byPlayer || cells.length > 60) addHeat(Math.min(0.6, cells.length * 0.004), 1, true);
}
// a chunk of building breaking away: its own blocks, wearing the same facade, tipping towards the side that gave way
const _vgQ = new THREE.Quaternion(), _vgV = new THREE.Vector3(), _vgW = new THREE.Vector3(), _vgA = new THREE.Vector3();
function voxGroup(s, comp, fx, fy, fz) {
  const V = s.vox, n = comp.length, src = V.mesh, sc = src.instanceColor.array, sv = src.geometry.attributes.aVx.array;
  let cx = 0, cy = 0, cz = 0, y0 = 1e9, y1 = -1e9;
  const P = new Float32Array(n * 3), col = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const c = voxCenter(s, V, comp[i]); P[i * 3] = c[0]; P[i * 3 + 1] = c[1]; P[i * 3 + 2] = c[2]; cx += c[0]; cy += c[1]; cz += c[2]; y0 = Math.min(y0, c[1] - V.sy / 2); y1 = Math.max(y1, c[1] + V.sy / 2); col[i] = V.col[comp[i]]; }
  cx /= n; cy /= n; cz /= n;
  const rest = new THREE.Vector3(cx, cy, cz), geo = new THREE.BoxGeometry(1, 1, 1), aVx = new Float32Array(n * 2), aHide = new Float32Array(n);
  const mesh = new THREE.InstancedMesh(geo, voxMaterial(s, V.tex, rest), n); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const inG = voxBuf('_ing', V.occ.length, Uint8Array); for (const k of comp) inG[k] = 1;
  const L = V.nx * V.nz, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) {
    const k = comp[i], ii = V.inst[k], ix = k % V.nx, iz = ((k / V.nx) | 0) % V.nz, iy = (k / L) | 0;
    const lx = P[i * 3] - cx, ly = P[i * 3 + 1] - cy, lz = P[i * 3 + 2] - cz; P[i * 3] = lx; P[i * 3 + 1] = ly; P[i * 3 + 2] = lz;
    mn[0] = Math.min(mn[0], lx - V.sx / 2); mn[1] = Math.min(mn[1], ly - V.sy / 2); mn[2] = Math.min(mn[2], lz - V.sz / 2); mx[0] = Math.max(mx[0], lx + V.sx / 2); mx[1] = Math.max(mx[1], ly + V.sy / 2); mx[2] = Math.max(mx[2], lz + V.sz / 2);
    _vxP.set(lx, ly, lz); _vxS.set(V.sx * 1.002, V.sy * 1.002, V.sz * 1.002); _vxM.compose(_vxP, _vxQ, _vxS); mesh.setMatrixAt(i, _vxM);
    if (ii >= 0) { mesh.setColorAt(i, _vxC.setRGB(sc[ii * 3], sc[ii * 3 + 1], sc[ii * 3 + 2])); aVx[i * 2] = sv[ii * 2]; aVx[i * 2 + 1] = sv[ii * 2 + 1]; } else mesh.setColorAt(i, _vxC.setHex(col[i]));
    let hm = 0; if (ix < V.nx - 1 && inG[k + 1]) hm |= 1; if (ix > 0 && inG[k - 1]) hm |= 2; if (iz < V.nz - 1 && inG[k + V.nx]) hm |= 4; if (iz > 0 && inG[k - V.nx]) hm |= 8; if (iy < V.ny - 1 && inG[k + L]) hm |= 16; if (iy > 0 && inG[k - L]) hm |= 32;
    aHide[i] = hm;
  }
  for (const k of comp) inG[k] = 0;
  geo.setAttribute('aVx', new THREE.InstancedBufferAttribute(aVx, 2)); geo.setAttribute('aHide', new THREE.InstancedBufferAttribute(aHide, 1));
  mesh.position.copy(rest); W.group.add(mesh);
  // which way it goes over: towards where it gave way, hinging on the far bottom edge; straight down if it went all round
  let dx = fx - cx, dz = fz - cz; const dl = Math.hypot(dx, dz), Hh = y1 - y0, wide = Math.max(mx[0] - mn[0], mx[2] - mn[2]);
  const g = { s, tex: V.tex, mesh, n, P, col, rest, pos: rest.clone(), q: new THREE.Quaternion(), vel: new THREE.Vector3(), ang: new THREE.Vector3(), t: 0, mn, mx, foot: new Set(), H: Hh, vs: V.sx };
  for (const k of comp) g.foot.add(k % L);
  if (dl > Math.max(1.2, wide * 0.12) && Hh > wide * 0.5) {   // tall enough to tip over
    dx /= dl; dz /= dl;
    const ext = Math.abs(dx) * (mx[0] - mn[0]) / 2 + Math.abs(dz) * (mx[2] - mn[2]) / 2;
    g.axis = new THREE.Vector3(dz, 0, -dx); g.hinge = new THREE.Vector3(cx - dx * ext, y0, cz - dz * ext); g.hinge0 = g.hinge.clone(); g.tip = true; g.th = 0; g.om = 0.05 + Math.random() * 0.05; g.hv = 0; g.phase = 1;
  } else { g.phase = 2; g.ang.set(rand(-0.15, 0.15), rand(-0.1, 0.1), rand(-0.15, 0.15)); g.vel.set(rand(-0.4, 0.4), 0, rand(-0.4, 0.4)); }
  VOX.groups.push(g);
  return g;
}
function updateVoxGroups(dt) {
  for (let i = VOX.groups.length - 1; i >= 0; i--) {
    const g = VOX.groups[i]; g.t += dt;
    if (g.phase === 1) {   // tipping over its hinge, the hinge itself sagging as what's under it crumbles
      g.om += 1.6 * GRAV / Math.max(3, g.H) * Math.sin(g.th + 0.12) * dt; g.th += g.om * dt; g.hv += GRAV * 0.35 * dt; g.hinge.y -= g.hv * dt;
      g.q.setFromAxisAngle(g.axis, g.th);
      _vgV.copy(g.rest).sub(g.hinge0).applyQuaternion(g.q);
      g.pos.copy(g.hinge).add(_vgV);
      if (g.th > 0.55 || g.t > 2.5) {   // past the point of no return: it's falling free now
        g.phase = 2; g.ang.copy(g.axis).multiplyScalar(g.om);
        _vgW.copy(g.ang).cross(_vgV); g.vel.copy(_vgW); g.vel.y -= g.hv;
      }
    } else {
      g.vel.y -= GRAV * dt; g.pos.addScaledVector(g.vel, dt);
      const w = g.ang.length(); if (w > 1e-4) { _vgQ.setFromAxisAngle(_vgA.copy(g.ang).divideScalar(w), w * dt); g.q.premultiply(_vgQ); }
    }
    g.mesh.position.copy(g.pos); g.mesh.quaternion.copy(g.q);
    if (g.t > 0.04) { const hit = voxGroupHit(g); if (hit || g.t > 14 || g.pos.y < -60) { voxShatter(g, hit); VOX.groups.splice(i, 1); } }
  }
}
// has the chunk touched the ground, another building, a car (or, after a moment, what's left of its own building)?
const _vgC = new THREE.Vector3(), _vgB = [];
function voxGroupHit(g) {
  let lx = 1e9, hx = -1e9, lz = 1e9, hz = -1e9, ly = 1e9;
  for (let c = 0; c < 9; c++) {
    if (c < 8) _vgC.set(c & 1 ? g.mx[0] : g.mn[0], c & 2 ? g.mx[1] : g.mn[1], c & 4 ? g.mx[2] : g.mn[2]); else _vgC.set((g.mn[0] + g.mx[0]) / 2, g.mn[1], (g.mn[2] + g.mx[2]) / 2);
    _vgC.applyQuaternion(g.q).add(g.pos);
    lx = Math.min(lx, _vgC.x); hx = Math.max(hx, _vgC.x); lz = Math.min(lz, _vgC.z); hz = Math.max(hz, _vgC.z); ly = Math.min(ly, _vgC.y);
    if (_vgC.y < heightAt(_vgC.x, _vgC.z) + 0.05) return { ground: true, x: _vgC.x, y: _vgC.y, z: _vgC.z };
    W.boxGrid.query(_vgC.x - 0.1, _vgC.z - 0.1, _vgC.x + 0.1, _vgC.z + 0.1, _vgB);
    for (const b of _vgB) {
      if (b.gone || _vgC.x < b.x0 || _vgC.x > b.x1 || _vgC.z < b.z0 || _vgC.z > b.z1 || _vgC.y > b.h || (b.y0 != null && _vgC.y < b.y0)) continue;
      if (b.struct === g.s && (g.tip || g.t < 0.35)) continue;   // a chunk tipping off its own building swings clear of it; one dropping straight down lands on it
      return { b, struct: b.struct, x: _vgC.x, y: _vgC.y, z: _vgC.z };
    }
  }
  for (const v of VEH.list) if (!v.sunk && v.x > lx - 0.5 && v.x < hx + 0.5 && v.z > lz - 0.5 && v.z < hz + 0.5 && ly < v.y + ((v.model.dims || {}).H || 1.5) && ly > v.y - 1) return { car: v, x: v.x, y: ly, z: v.z };
  g.box = [lx, lz, hx, hz, ly];
  return null;
}
// a chunk landing: it breaks up into rubble and dust, flattens whatever's under it, and crushes the floors it lands on
function voxShatter(g, hit) {
  const s = g.s, n = g.n, vs = g.vs, speed = g.vel.length() + g.ang.length() * g.H * 0.5;
  W.group.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh.material.dispose(); g.mesh.dispose && g.mesh.dispose();
  const budget = Math.min(n, RUB.N ? Math.max(24, Math.min(320, RUB.N * 0.3)) : 0), sz = vs * clamp(Math.cbrt(n / Math.max(1, budget)), 1, 2.6) * 0.9;
  for (let i = 0; i < budget; i++) {
    const j = (Math.random() * n) | 0; _vgC.set(g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]).applyQuaternion(g.q);
    _vgW.copy(g.ang).cross(_vgC); _vgC.add(g.pos);
    rubbleChunk(_vgC.x, _vgC.y + 0.3, _vgC.z, g.vel.x * 0.35 + _vgW.x * 0.35 + rand(-3, 3), Math.max(-2, g.vel.y * -0.12) + rand(0.5, 4.5), g.vel.z * 0.35 + _vgW.z * 0.35 + rand(-3, 3), sz * rand(0.7, 1.2), sz * rand(0.6, 1.1), sz * rand(0.7, 1.2), '#' + g.col[j].toString(16).padStart(6, '0'));
  }
  const b = g.box || [g.pos.x - 3, g.pos.z - 3, g.pos.x + 3, g.pos.z + 3, g.pos.y], cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2, wx = (b[2] - b[0]) / 2, wz = (b[3] - b[1]) / 2;
  for (let k = 0; k < Math.min(36, 5 + n / 25); k++) FX.smoke.emit(cx + rand(-wx, wx), (hit ? hit.y : g.pos.y) + rand(0, 2), cz + rand(-wz, wz), rand(-4, 4), rand(0.5, 3), rand(-4, 4), rand(5, 10), rand(3, 6), W.id === 'sand' ? COL.dust : COL.smoke, 0.6, -0.12, 0.9, 1.8, 4);
  const camD = Math.hypot(cx - camera.position.x, cz - camera.position.z), big = n > 120;
  if (camD < 300) { SFX.play(big ? 'collapseS' : 'thud', clamp(0.35 + n * 0.002, 0.3, 1) * clamp(1.2 - camD / 300, 0.1, 1), SFX.vary(0.12)); G.shake = Math.max(G.shake, clamp(n / 400, 0.1, 1.2) * clamp(1 - camD / 120, 0, 1)); }
  // whatever's underneath (a car gets crushed, but not wrecked outright)
  const pad = 0.6, mass = n * vs * vs * vs;
  for (const v of VEH.list) if (!v.sunk && v.x > b[0] - pad && v.x < b[2] + pad && v.z > b[1] - pad && v.z < b[3] + pad && v.y < b[4] + 1) { const d = Math.min((v.maxHp || 300) * 0.4, mass * (2 + speed) * 0.12); damageVehicle(v, d, s.byPlayer ? 'hero' : null); deformAt(v, v.x, v.y + 2.5, v.z, Math.min(40, d * 0.3)); if (d > 30) breakGlass(v); }
  for (const p of PED.list) { if (!p.active || p.dead) continue; const x = p.rag ? p.rag.pos[24] : p.x, z = p.rag ? p.rag.pos[26] : p.z, y = p.rag ? p.rag.pos[25] - 0.9 : p.y; if (x > b[0] - pad && x < b[2] + pad && z > b[1] - pad && z < b[3] + pad && y < b[4] + 1.5) { if (p.isHero) { HERO.hurtT = 0; heroDamage(Math.min(250, mass * 6), 'crush'); } else { if (!p.rag) toRagdoll(p, rand(-3, 3), rand(-3, 3), 4, null); killPed(p, s.byPlayer); } } }
  // landing on what's left of its own building: the floors under it give way too (the same blocks for everyone)
  const V = s.vox;
  if (hit && hit.struct === s && V && !V.dead && !s.state) {
    if (n > V.total * 0.08) { collapseStruct(s, hit.x, hit.z); return; }   // a big piece of the building coming down on the rest: floor after floor gives way, and it all goes
    voxCrush(s, g);
  } else if (hit && hit.struct && hit.struct !== s && !NET.on && hit.struct.kind === 'bldg') voxCarve(hit.struct, hit.x, hit.y, hit.z, clamp(Math.cbrt(n) * vs * 0.45, 1.5, 6), 4, false, Math.min(3, mass * speed / 400));   // toppled onto the next building
}
function voxCrush(s, g) {
  const V = s.vox, L = V.nx * V.nz, depth = clamp(Math.round(g.n / Math.max(1, g.foot.size) * 0.55) + 1, 1, V.ny), cols = new Set(), layers = new Set();
  let n = 0, fx = 0, fy = 0, fz = 0;
  for (const c of g.foot) {
    let top = V.ny - 1; while (top >= 0 && !V.occ[top * L + c]) top--;
    for (let iy = top, d = 0; iy >= 0 && d < depth; iy--, d++) { const k = iy * L + c; if (!V.occ[k]) continue; if (n < 120 && Math.random() < 0.3) voxLoose(s, V, k, rand(-2, 2), rand(0, 2), rand(-2, 2)); const cc = voxCenter(s, V, k); fx += cc[0]; fy += cc[1]; fz += cc[2]; voxRemove(s, V, k, cols, layers); n++; }
  }
  if (!n) return;
  fx /= n; fy /= n; fz /= n;
  voxSupport(s, cols, layers, fx, fy, fz);
  for (const key of cols) voxColumn(s, (key / 4096) | 0, key % 4096);
  for (const iy of layers) voxLayer(s, iy);
  V.mesh.instanceMatrix.needsUpdate = true; if (V.hideDirty) { V.hide.needsUpdate = true; V.hideDirty = false; }
  if (V.groundLeft < V.ground * 0.18 || V.left < V.total * 0.12) { collapseStruct(s, fx, fz); return; }
  voxQueueSettle(s, fx, fy, fz, 0.1);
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
function updateVox(dt) {
  for (const s of VOX.list.slice()) {
    const V = s.vox, base = WMAT[V.tex];
    if (base && V.mesh.material.emissiveIntensity !== base.emissiveIntensity) V.mesh.material.emissiveIntensity = base.emissiveIntensity;   // lit windows at night, like the building's normal material
    if (V.settleAt != null && GT >= V.settleAt) voxSettle(s);
    if (s.osm != null) { const c = camera.position, vis = Math.hypot((s.x0 + s.x1) / 2 - c.x, (s.z0 + s.z1) / 2 - c.z) - Math.max(s.x1 - s.x0, s.z1 - s.z0) < scene.fog.far + 40; if (V.mesh.visible !== vis) V.mesh.visible = vis; }
  }
  if (dt) updateVoxGroups(dt);
  for (const g of VOX.groups) { const base = WMAT[g.tex]; if (base) g.mesh.material.emissiveIntensity = base.emissiveIntensity; }
}
function voxReset() { for (const g of VOX.groups) { if (g.mesh.parent) g.mesh.parent.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh.material.dispose(); } VOX.groups.length = 0; VOX.list.length = 0; }
// Z: sweep up every loose block, rubble chunk and broken car part
function clearAllDebris() {
  const n = RUB.active + DEBRIS.length;
  clearRubble(); clearDebris();
  feed(n ? `Cleared ${n} pieces of debris` : 'No debris to clear', 'blue');
}
