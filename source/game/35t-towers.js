// =====================================================================
//  PERTH'S LANDMARK TOWERS: the big company names lit up on top of the city's tallest towers
//  (BHP Tower, Rio Tinto on Central Park, Woodside on Mia Yellagonga, South32 on 108 St Georges Terrace),
//  their masts with blinking lights, and the Bell Tower's copper spire. The buildings are the real ones from
//  the map data (35b-osmbldg.js); this gives them their own look, and takes the signs away when they come down.
// =====================================================================
const TOWER_DEFS = {
  bhp: { name: 'BHP Tower', addr: '125 St Georges Terrace', sign: 'BHP', fg: '#ff6a13', wall: 'glass', col: '#8ea4c0', mast: 0, badge: 'B',
    text: 'Brookfield Place: the miner BHP’s home in Perth, 204 m of blue glass on St Georges Terrace.' },
  rio: { name: 'Central Park', addr: '152–158 St Georges Terrace', sign: 'Rio Tinto', fg: '#ffffff', bg: '#d8261c', wall: 'office', col: '#e3e7ec', mast: 30, badge: 'R',
    text: 'The tallest tower in Perth at 249 m, with Rio Tinto’s red sign at the top and a mast above that.' },
  wds: { name: 'Mia Yellagonga', addr: '11 Mount Street', sign: 'woodside', fg: '#ffffff', wall: 'glass', col: '#dcebe4', mast: 0, badge: 'W',
    text: 'Woodside’s headquarters at the top of the city, by Kings Park.' },
  s32: { name: '108 St Georges Terrace', addr: 'the old Palace Hotel corner', sign: 'SOUTH32', fg: '#ffffff', wall: 'glass', col: '#b8a68f', mast: 18, badge: 'S',
    text: 'The bronze tower with the South32 sign, 214 m tall, behind the old Palace Hotel.' },
  bell: { name: 'The Bell Tower', addr: 'Barrack Square', spire: true, wall: 'glass', col: '#cfe0de', badge: '♫',
    text: 'The glass and copper spire on the river at Elizabeth Quay, with the bells of St Martin-in-the-Fields inside.' }
};
// building id -> its look, so the tower is drawn in its own colours (35b-osmbldg.js asks)
const TWR_LOOK = new Map();
if (typeof PERTH_OSM !== 'undefined' && PERTH_OSM.marks) for (const [id, k] of PERTH_OSM.marks) if (TOWER_DEFS[k]) TWR_LOOK.set(id, Object.assign({ k }, TOWER_DEFS[k]));
const TWR = { list: [], t: 0, blink: 0, mats: null };
function towerLook(id, S) {
  const L = TWR_LOOK.get(id) || ATRM.look.get(id); if (!L) return;   // the towers, and the airport terminals (35u-terms.js)
  S.wall = L.wall; S.col = L.col; S.hip = false; S.rise = 0; S.shop = false;
  if (L.wallH) S.wallH = L.wallH; if (L.roofCol) S.roofCol = L.roofCol;
  if (L.spire) S.wallH = Math.max(S.wallH, (W.osm && W.osm.B.h[id]) || S.wallH);
}
// the sign's picture: big bold letters, on a coloured panel or on their own
function towerSignTex(L) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 256;
  g.font = '900 170px system-ui, Arial, sans-serif'; const tw = Math.min(980, g.measureText(L.sign).width + (L.bg ? 120 : 30));
  if (L.bg) { g.fillStyle = L.bg; g.fillRect((1024 - tw) / 2, 18, tw, 220); }
  g.fillStyle = L.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L.sign, 512, 134, 960);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding; else if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return { t, aspect: tw / 220 };
}
// how far from (cx, cz) the outline is, going along (dx, dz)
function towerReach(n, cx, cz, dx, dz) {
  let best = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = _ox[j], az = _oz[j], ex = _ox[i] - ax, ez = _oz[i] - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) continue;
    const t = ((ax - cx) * ez - (az - cz) * ex) / den, u = ((ax - cx) * dz - (az - cz) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && t > best) best = t;
  }
  return best;
}
function towersInit() {
  for (const T of TWR.list) { W.group.remove(T.grp); }
  TWR.list = []; if (!W.osm || !TWR_LOOK.size) return;
  const D = W.osm;
  if (!TWR.mats) TWR.mats = { mast: new THREE.MeshStandardMaterial({ color: C('#c9ced4'), roughness: 0.4, metalness: 0.7 }), red: new THREE.MeshBasicMaterial({ color: C('#ff2a1a') }), copper: new THREE.MeshStandardMaterial({ color: C('#6fae9c'), roughness: 0.5, metalness: 0.5 }), glass: new THREE.MeshStandardMaterial({ color: C('#d9ecf0'), roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.65 }) };
  for (const [id, L] of TWR_LOOK) {
    if (id >= D.B.n) continue;
    const n = osmbRing(D, id); if (n < 3) continue;
    const S = osmbShape(D, id, n), O = S.obb, top = S.top, grp = new THREE.Group(), T = { id, L, grp, lights: [], x: O.cx, z: O.cz, top, h: top };
    // the signs: on each of the four faces, a few floors down from the roof
    if (L.sign) {
      if (!L.tex) L.tex = towerSignTex(L);
      const mat = new THREE.MeshBasicMaterial({ map: L.tex.t, transparent: true, alphaTest: 0.35, fog: true, toneMapped: false });
      for (const [dx, dz, half] of [[O.ax, O.az, O.W], [-O.ax, -O.az, O.W], [-O.az, O.ax, O.L], [O.az, -O.ax, O.L]]) {
        const r = towerReach(n, O.cx, O.cz, dx, dz); if (r < 2) continue;
        // the texture is 1024 x 256 with the lettering (or its panel) tw x 220 in the middle: size it so that part fits the face
        const wFace = Math.max(8, half * 2 * 0.78), sh = Math.min(top * 0.045, 11, wFace / L.tex.aspect), ph = sh * 256 / 220;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(ph * 4, ph), mat); m.position.set(O.cx + dx * (r + 0.35), top - sh / 2 - 3, O.cz + dz * (r + 0.35)); m.rotation.y = Math.atan2(dx, dz);
        grp.add(m);
      }
    }
    // a mast with a red light on top
    if (L.mast) {
      const mg = new THREE.CylinderGeometry(0.35, 0.9, L.mast, 8); mg.translate(O.cx, top + L.mast / 2, O.cz);
      const base = new THREE.CylinderGeometry(3.2, 3.6, 3, 10); base.translate(O.cx, top + 1.5, O.cz);
      grp.add(new THREE.Mesh(mergeGeos([mg, base]), TWR.mats.mast));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), TWR.mats.red); lamp.position.set(O.cx, top + L.mast + 0.6, O.cz); grp.add(lamp); T.lights.push(lamp);
      T.h = top + L.mast;
    }
    // the Bell Tower: a glass spire with copper sails
    if (L.spire) {
      const r = Math.min(O.L, O.W) * 0.85;
      const sp = new THREE.ConeGeometry(r, 30, 4, 1, true); sp.rotateY(Math.PI / 4); sp.translate(O.cx, top + 15, O.cz);
      grp.add(new THREE.Mesh(sp, TWR.mats.glass));
      for (let k = 0; k < 2; k++) { const sail = new THREE.ConeGeometry(r * 0.55, 26, 3, 1); sail.scale(1, 1, 0.25); sail.rotateY(k * Math.PI / 2 + Math.atan2(O.az, O.ax)); sail.translate(O.cx + (k ? 1 : -1) * O.ax * r * 0.6, top + 10, O.cz + (k ? 1 : -1) * O.az * r * 0.6); grp.add(new THREE.Mesh(sail, TWR.mats.copper)); }
      T.h = top + 30;
    }
    W.group.add(grp); TWR.list.push(T);
  }
}
// gone or going: the building fell, or it's been blown half away
function towerDown(T) {
  if (OSMB.gone && OSMB.gone.has(T.id)) return true;
  const s = OSMB.byBid && OSMB.byBid.get(T.id); if (!s) return false;
  if (s.state) return true;
  const V = s.vox; return !!(V && V.left < V.total * 0.55);
}
function updateTowers(dt) {
  if (!TWR.list.length) return;
  TWR.t -= dt; TWR.blink += dt;
  const on = (TWR.blink % 1.6) < 0.8;
  for (const T of TWR.list) for (const l of T.lights) l.visible = on;
  if (TWR.t > 0) return; TWR.t = 0.5;
  for (const T of TWR.list) {
    const down = towerDown(T);
    if (down && T.grp.visible) { T.grp.visible = false; if (!T.counted && T.L.sign) { T.counted = true; G.stats.towers = (G.stats.towers || 0) + 1; feed(`${T.L.name} is coming down!`, 'red'); } }
    else if (!down && !T.grp.visible) T.grp.visible = true;
  }
}
function towersBigMap(badge, toS, s, w, h) {
  for (const T of TWR.list) {
    if (!T.grp.visible) continue;
    const [x, y] = toS(T.x, T.z); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
    badge(T.x, T.z, T.L.badge, T.L.bg || (T.L.fg !== '#ffffff' ? T.L.fg : '#9fd0ff'), { t: 'tower', T });
  }
}
function towerInfo(T) { return { k: 'Landmark', title: T.L.name, text: T.L.text + ' Bring it down and it stays down.', meta: [T.L.addr, Math.round(T.h) + ' m'] }; }
