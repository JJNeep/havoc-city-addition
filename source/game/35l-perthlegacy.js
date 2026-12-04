// =====================================================================
//  PERTH (LEGACY): the original hand-built, game-scale Perth WA
//  (Swan River, CBD, Northbridge, Kings Park, Elizabeth Quay, South Perth,
//   Burswood stadium, Cottesloe Beach). x = east, z = south.
//  Kept as its own map next to the Perth traced from a real map (35g-perthgen.js);
//  its rail, zoo, stadium and roof helpers are shared from 35-perth.js.
// =====================================================================
function genPerthLegacy(W, rng, addNode, addEdge) {
  W.name = 'Perth (Legacy)'; W.style = 'perth'; W.hideWalls = true;
  W.groundCol = '#a9a874'; W.miniBg = 'rgba(30,40,26,.92)'; W.miniFlat = '#3d4c31';
  W.cityC = { x: 60, z: -60, r: 210, max: 150, min: 20 };
  const hw = 6;
  const V = [[-490, -310, 30], [-410, -310, 30], [-330, -310, 30], [-120, -310, 450], [-50, -310, 30], [20, -310, 30], [90, -310, 30], [160, -310, 30], [230, -310, 30], [300, -310, 450],
    [400, -90, 30], [540, -90, 30], [-20, 290, 450], [80, 290, 450], [180, 290, 450],
    [-490, -470, -310], [-410, -470, -310], [-330, -470, -310], [-230, -470, -310], [-120, -470, -310], [-50, -470, -310], [20, -470, -310], [90, -470, -310], [160, -470, -310], [230, -470, -310], [300, -470, -310],
    [-120, 450, 530], [-20, 450, 530], [80, 450, 530], [180, 450, 530], [300, 450, 530]];
  const H = [[-310, -490, 300], [-250, -120, 300], [-190, -330, 300], [-150, -490, 300], [-90, -120, 540], [-60, -490, -120], [-30, -120, 300], [30, -490, 300], [30, 400, 540],
    [290, -120, 300], [370, -120, 300], [450, -120, 300],
    [-390, -490, 300], [-470, -490, 300], [530, -120, 300]];
  const node = roadsFromLines(addNode, addEdge, V, H);
  const all = { n: 1, s: 1, e: 1, w: 1 };
  const cell = (xa, xb, za, zb, type, extra) => { const b = Object.assign({ x0: xa + hw, x1: xb - hw, z0: za + hw, z1: zb - hw, h: 0.15, type, sides: all }, extra || {}); W.blocks.push(b); return b; };
  const XS = [-120, -50, 20, 90, 160, 230, 300];
  for (let i = 0; i < 6; i++) {
    const a = XS[i], c = XS[i + 1];
    cell(a, c, -310, -250, 'city', { hMax: 22, hMin: 8, neon: 0.85, tex: i % 2 ? 'house' : 'office' });   // Northbridge
    cell(a, c, -250, -190, i === 2 ? 'plaza' : 'city', { hMax: 26, hMin: 9, neon: 0.8 });                    // Northbridge / Cultural Centre
    cell(a, c, -190, -150, 'rail', { station: i === 2 });                                                     // the railway, Perth Station
    cell(a, c, -150, -90, 'city');
    cell(a, c, -90, -30, 'city');
    cell(a, c, -30, 30, i === 3 ? 'park' : 'city', i === 3 ? {} : { hMax: 110 });                             // Supreme Court Gardens
  }
  cell(-330, -120, -310, -190, 'city', { hMax: 45, hMin: 12 });   // West Perth
  cell(-330, -120, -190, -150, 'city', { hMax: 38, hMin: 12 });
  cell(-330, -120, -150, -60, 'kingspark', { kp: 'n' });            // Kings Park
  cell(-330, -120, -60, 30, 'kingspark', { kp: 's' });
  for (const [xa, xb] of [[-490, -410], [-410, -330]]) for (const [za, zb] of [[-310, -150], [-150, -60], [-60, 30]]) cell(xa, xb, za, zb, 'house', { pitched: true });
  const SX = [-120, -20, 80, 180, 300];
  for (let i = 0; i < 4; i++) {
    cell(SX[i], SX[i + 1], 290, 370, i === 0 ? 'city' : 'house', i === 0 ? { hMax: 70, hMin: 22 } : { pitched: true });  // Mill Point towers, South Perth
    cell(SX[i], SX[i + 1], 370, 450, i === 2 ? 'zoo' : 'house', { pitched: true });
  }
  cell(400, 540, -90, 30, 'stadium');
  // the northern suburbs and Como to the south
  const NX = [-490, -410, -330, -230, -120, -50, 20, 90, 160, 230, 300];
  for (let i = 0; i < NX.length - 1; i++) for (const [za, zb] of [[-470, -390], [-390, -310]]) cell(NX[i], NX[i + 1], za, zb, (i === 4 && za === -390) || (i === 7 && za === -470) ? 'park' : 'house', { pitched: true });
  for (let i = 0; i < 4; i++) cell(SX[i], SX[i + 1], 450, 530, i === 1 ? 'park' : 'house', { pitched: true });
  W.waters = [
    { x0: -1400, x1: -560, z0: -1400, z1: 1400, name: 'Indian Ocean' },
    { x0: -560, x1: -130, z0: 50, z1: 1400, name: 'Melville Water' },
    { x0: -130, x1: -100, z0: 50, z1: 270, name: 'the Narrows' },
    { x0: -100, x1: 330, z0: 50, z1: 270, name: 'the Swan River' },
    { x0: 330, x1: 380, z0: -262, z1: 270, name: 'the Swan River' },
    { x0: 28, x1: 82, z0: 37, z1: 50, name: 'Elizabeth Quay' }
  ];
  W.dry = [
    { x0: -127, x1: -113, z0: 40, z1: 280, deck: 'z' },   // Narrows Bridge
    { x0: 293, x1: 307, z0: 40, z1: 280, deck: 'z' },     // the Causeway
    { x0: 325, x1: 385, z0: -97, z1: -83, deck: 'x' },    // Windan Bridge
    { x0: 250, x1: 350, z0: 130, z1: 190 }                // Heirisson Island
  ];
  W.flats.push({ x0: -560, x1: -496, z0: -340, z1: 50, type: 'cott', tex: 'sand' });
  W.flats.push({ x0: -496, x1: 330, z0: 36, z1: 50, type: 'fore', tex: 'none' });
  W.flats.push({ x0: -100, x1: 330, z0: 270, z1: 284, type: 'fore', tex: 'none' });
  W.flats.push({ x0: 250, x1: 350, z0: 130, z1: 190, type: 'island', tex: 'grass' });
  W.flats.push({ x0: 386, x1: 580, z0: 36, z1: 480, type: 'green', tex: 'none' });
  W.flats.push({ x0: 306, x1: 330, z0: -262, z1: 36, type: 'green', tex: 'none' });
  W.flats.push({ x0: 306, x1: 580, z0: 284, z1: 480, type: 'green', tex: 'none' });
  // open bushland around the edge of town, then a farm fence (you can see it, so it's no invisible wall)
  W.flats.push({ x0: -560, x1: 1000, z0: -820, z1: -476, type: 'green', tex: 'none' });
  W.flats.push({ x0: -126, x1: 1000, z0: 536, z1: 880, type: 'green', tex: 'none' });
  W.flats.push({ x0: 306, x1: 580, z0: 480, z1: 536, type: 'green', tex: 'none' });
  W.flats.push({ x0: -560, x1: -496, z0: -476, z1: -340, type: 'green', tex: 'none' });
  W.flats.push({ x0: 586, x1: 1000, z0: -476, z1: 536, type: 'green', tex: 'none' });
  W.bounds = { x0: -780, x1: 1000, z0: -820, z1: 880 }; W.fenceWalls = true;
  W.spawnEdges = [[node(20, -30), node(90, -30)], [node(-120, -150), node(-120, -90)], [node(-20, 370), node(80, 370)]];
  perthLegacyLandmarks(W, rng);
}
function perthLegacyLandmarks(W, rng) {
  const D = W.details;
  // bridge decks, railings and lamps
  for (const d of W.dry) {
    if (!d.deck) continue;
    const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, w = d.x1 - d.x0, l = d.z1 - d.z0;
    D.push([w, 1.0, l, cx, -0.5, cz, '#9ea2a7']);
    if (d.deck === 'z') {
      for (const x of [d.x0 + 0.5, d.x1 - 0.5]) { W.addBox(x - 0.4, d.z0 + 4, x + 0.4, d.z1 - 4, 1.1, 'rail'); D.push([0.5, 1.1, l - 8, x, 0.55, cz, '#c9ccd1']); }
      for (let z = d.z0 + 18; z < d.z1 - 10; z += 34) W.props.push({ type: 'lamp', x: d.x0 + 0.9, z, ry: Math.PI / 2 }, { type: 'lamp', x: d.x1 - 0.9, z: z + 17, ry: -Math.PI / 2 });
    } else {
      for (const z of [d.z0 + 0.5, d.z1 - 0.5]) { W.addBox(d.x0 + 3, z - 0.4, d.x1 - 3, z + 0.4, 1.1, 'rail'); D.push([w - 6, 1.1, 0.5, cx, 0.55, z, '#c9ccd1']); }
    }
  }
  // guard rail where the Kwinana Freeway runs beside Melville Water
  W.addBox(-131.6, 296, -130.6, 470, 1.0, 'rail'); D.push([1, 1, 174, -131.1, 0.5, 383, '#b9bcc1']);
  // Bell Tower at Barrack Square
  { const x = 118, z = 43; D.push([11, 7, 11, x, 3.5, z, '#c8b48a']);
    for (let k = 0; k < 6; k++) { const w = 7 - k * 1.05, h = 10.5; D.push([w, h, w, x, 7 + k * h + h / 2, z, k % 2 ? '#6e9cc0' : '#5f8fb0']); }
    for (const s of [1, -1]) D.push([1.0, 56, 7, x + s * 4.6, 30, z, '#b87333']);
    D.push([0.5, 8, 0.5, x, 74, z, '#d0d4d8']);
    // hitboxes that follow the shape: the stone base, each narrowing glass section, the two copper sails
    W.addBox(x - 5.5, z - 5.5, x + 5.5, z + 5.5, 7, 'b');
    for (let k = 0; k < 6; k++) { const hw = (7 - k * 1.05) / 2; W.addBox(x - hw, z - hw, x + hw, z + hw, 7 + (k + 1) * 10.5, 'b'); }
    for (const s of [1, -1]) W.addBox(x + s * 4.6 - 0.5, z - 3.5, x + s * 4.6 + 0.5, z + 3.5, 58, 'b'); }
  // Spanda sculpture
  for (let k = 0; k < 9; k++) { const h = 16 + rng() * 13, a = (k - 4) * 0.2, px = 18 + Math.sin(a) * 3, pz = 44 + Math.cos(a) * 1.5 - 1; D.push([0.45, h, 0.45, px, h / 2, pz, '#f4f4f2', a]); W.addBox(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, h, 'p'); }   // each pole is solid, and you can walk between them
  // Elizabeth Quay footbridge + Matagarup Bridge arch (custom geometry)
  W.custom.push(L => {
    const deck = boxG(56, 0.5, 3, 55, 1.6, 43.5, C('#e9e9e6')); L.roof.push(deck);
    for (let k = 0; k < 12; k++) { const t0 = k / 12, t1 = (k + 1) / 12, x0 = 30 + t0 * 50, x1 = 30 + t1 * 50, y0 = 1.8 + Math.sin(t0 * Math.PI) * 7, y1 = 1.8 + Math.sin(t1 * Math.PI) * 7;
      const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), 0.35, 0.35); g.rotateZ(Math.atan2(y1 - y0, x1 - x0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 43.5); L.roof.push(colorize(g, C('#f2f2f2'))); }
    // Matagarup: walkway across the upper Swan with a tall single arch
    L.roof.push(boxG(92, 0.7, 4.5, 353, 4.2, -30, C('#a7adb4')));
    for (const x of [312, 394]) L.roof.push(boxG(3, 4.2, 3, x, 2.1, -30, C('#8f959c')));
    const pts = []; for (let k = 0; k <= 18; k++) { const t = k / 18; pts.push([316 + t * 74, 4.5 + Math.sin(t * Math.PI) * 58]); }
    for (let k = 0; k < 18; k++) { const [x0, y0] = pts[k], [x1, y1] = pts[k + 1]; const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.3, 1.4, 1.4); g.rotateZ(Math.atan2(y1 - y0, x1 - x0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, -30); L.roof.push(colorize(g, C('#f4f4f4')));
      if (k % 2 === 0 && k > 0 && k < 18) { const cy = (y0 + 4.5) / 2; L.roof.push(boxG(0.12, y0 - 4.5, 0.12, x0, cy, -30, C('#d9dde2'))); } }
  });
  // Cottesloe: the teahouse on the sand, Norfolk pines, the pylon off the beach
  W.bldgs.push({ x0: -541, z0: -130, x1: -515, z1: -110, y: 0, h: 6.5, col: '#efe6d2', tex: 'house' });
  W.bldgs.push({ x0: -536, z0: -126, x1: -520, z1: -114, y: 6.5, h: 3.6, col: '#efe6d2', tex: 'house' });
  W.roofs.push({ x0: -537, z0: -127, x1: -519, z1: -113, y: 10.1, h: 3.4, col: '#a44a32' });
  W.addBox(-541, -130, -515, -110, 10, 'b');
  D.push([1.6, 11, 1.6, -608, 3.5, -70, '#3a3d42'], [7, 0.8, 0.8, -608, 8.2, -70, '#3a3d42'], [0.8, 0.8, 7, -608, 6.4, -70, '#3a3d42']);
}
function kingsParkBlock(W, b, rng) {
  b.top = 'grass';
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, north = b.kp === 'n';
  b.paths = [[b.x0 + 3, cz - 1.8, b.x1 - 3, cz + 1.8]];
  let lx = 0, lz = 0;
  if (north) { // DNA Tower
    lx = cx - 30; lz = cz; for (let k = 0; k < 16; k++) W.details.push([3.4, 0.9, 1.0, lx, b.h + 0.6 + k * 1.05, lz, '#e7e1d3', k * 0.42]);
    W.details.push([0.7, 17.5, 0.7, lx, b.h + 8.8, lz, '#b9b3a6']); W.addBox(lx - 2, lz - 2, lx + 2, lz + 2, 18, 'b');
  } else { // State War Memorial, looking over the river
    lx = cx + 20; lz = b.z1 - 16;
    W.details.push([9, 1.6, 9, lx, b.h + 0.8, lz, '#c9b99a'], [3, 21, 3, lx, b.h + 12, lz, '#e6dcc4'], [2.2, 1.6, 2.2, lx, b.h + 23.2, lz, '#d4c8ae'], [1.6, 0.8, 1.6, lx - 7, b.h + 0.4, lz, '#ff7a2e']);
    W.addBox(lx - 4.5, lz - 4.5, lx + 4.5, lz + 4.5, 24, 'b');
  }
  // Fraser Avenue's lemon-scented gums line the road between the two halves
  const edgeZ = north ? b.z1 - 2.5 : b.z0 + 2.5;
  for (let x = b.x0 + 8; x < b.x1 - 6; x += 13) addTree(W, 'oak', x, edgeZ, 0.95 + rng() * 0.3);
  let n = 0;
  for (let t = 0; t < 400 && n < 34; t++) {
    const x = lerp(b.x0 + 5, b.x1 - 5, rng()), z = lerp(b.z0 + 6, b.z1 - 6, rng());
    if (Math.abs(z - cz) < 4 || Math.hypot(x - lx, z - lz) < 10 || Math.abs(z - edgeZ) < 5) continue;
    if (W.trees.some(tr => Math.hypot(tr.x - x, tr.z - z) < 6)) continue;
    addTree(W, 'oak', x, z, 0.8 + rng() * 0.7); n++;
  }
}
