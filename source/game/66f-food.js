// =====================================================================
//  FOOD: takeaway counters on the footpath outside Perth's real fish & chip shops, cafés, bakeries,
//  burger bars, pizza places, gelato bars, delis, pubs and restaurants (from the map data). Walk up,
//  press F and order: food heals you, coffee makes you run faster, a thickshake tops up your nitro.
// =====================================================================
const FOOD_KINDS = {
  fish: { label: 'Fish & chips', sign: 'FISH & CHIPS', col: '#2b7bd6', menu: [['Fish & chips', 'heal', 60, 14], ['Chips', 'heal', 25, 6], ['Calamari rings', 'heal', 35, 9]] },
  cafe: { label: 'Café', sign: 'CAFÉ', col: '#7a4a2a', menu: [['Flat white', 'rush', 0, 5], ['Iced coffee', 'rush', 15, 6], ['Banana bread', 'heal', 25, 5]] },
  bakery: { label: 'Bakery', sign: 'BAKERY', col: '#e0a03a', menu: [['Meat pie', 'heal', 45, 7], ['Sausage roll', 'heal', 30, 5], ['Vanilla slice', 'heal', 20, 5]] },
  burger: { label: 'Burger bar', sign: 'BURGERS', col: '#d8261c', menu: [['Burger', 'heal', 50, 12], ['Fries', 'heal', 20, 5], ['Thickshake', 'nitro', 0, 7]] },
  pizza: { label: 'Pizza place', sign: 'PIZZA', col: '#2f8f3a', menu: [['Slice', 'heal', 30, 6], ['Whole pizza', 'heal', 999, 20]] },
  icecream: { label: 'Gelato bar', sign: 'GELATO', col: '#f07aa8', menu: [['Gelato', 'heal', 15, 6], ['Sundae', 'heal', 25, 9], ['Affogato', 'rush', 10, 8]] },
  deli: { label: 'Deli', sign: 'DELI', col: '#b08a3a', menu: [['Sandwich', 'heal', 40, 9], ['Coffee', 'rush', 0, 5]] },
  pub: { label: 'Pub', sign: 'PUB', col: '#1f5a3a', menu: [['Chicken parma', 'heal', 999, 26], ['Lemon squash', 'heal', 10, 4]] },
  restaurant: { label: 'Restaurant', sign: 'RESTAURANT', col: '#8a2a4a', menu: [['Main course', 'heal', 999, 30], ['Dessert', 'heal', 30, 12], ['Espresso', 'rush', 0, 5]] },
  takeaway: { label: 'Takeaway', sign: 'TAKEAWAY', col: '#e86a1a', menu: [['Noodle box', 'heal', 50, 13], ['Spring rolls', 'heal', 25, 6], ['Bubble tea', 'rush', 10, 7]] }
};
const FOOD_KEYS = Object.keys(FOOD_KINDS);
const FOOD = { list: [], vis: [], near: null, visT: 0, body: null, awn: null, signs: {}, CAP: 48 };
// ---------- where the counters go: on the footpath in front of each real shop ----------
function setupFood() {
  if (FOOD.body) { for (const m of [FOOD.body, FOOD.awn, ...Object.values(FOOD.signs)]) { scene.remove(m); m.dispose && m.dispose(); } }
  FOOD.list = []; FOOD.vis = []; FOOD.near = null; FOOD.body = null; FOOD.awn = null; FOOD.signs = {};
  if (!W.osm || !W.osm.poi || !W._eg) return;
  const taken = new Set(), hw = W.hw || 6;
  for (const p of W.osm.poi) {
    const F = FOOD_KINDS[p.k]; if (!F) continue;
    const k = osmSnap(W, p.x, p.z, 0); if (!k) continue;
    const dx = Math.sin(k.h), dz = Math.cos(k.h), nx = -dz, nz = dx, side = ((p.x - k.x) * nx + (p.z - k.z) * nz) >= 0 ? 1 : -1;
    if (Math.hypot(p.x - k.x, p.z - k.z) > 70) continue;   // deep inside a shopping centre: no counter on the street
    const o = hw + 2.9, x = k.x + nx * side * o, z = k.z + nz * side * o;
    const key = Math.round(x / 10) + ',' + Math.round(z / 10); if (taken.has(key)) continue;
    if (!lootFree(x, z)) continue;
    taken.add(key);
    // it faces the road
    FOOD.list.push({ x, z, y: heightAt(x, z), h: Math.atan2(-nx * side, -nz * side), k: p.k, st: { kind: 'food', fk: p.k, name: p.n || F.label } });
  }
  // the counter, its awning, and a sign for each kind
  const body = [], wood = C('#efe9dd'), dark = C('#3a3d42'), steel = C('#b9bec4');
  body.push(boxG(2.6, 1.05, 0.7, 0, 0.53, 0.2, wood), boxG(2.7, 0.08, 0.85, 0, 1.08, 0.25, steel), boxG(2.6, 2.6, 0.12, 0, 1.3, -0.25, dark), boxG(0.1, 2.6, 0.6, -1.3, 1.3, 0, dark), boxG(0.1, 2.6, 0.6, 1.3, 1.3, 0, dark));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  FOOD.body = new THREE.InstancedMesh(mergeGeos(body), mat, FOOD.CAP); FOOD.body.castShadow = true;
  const awn = new THREE.BoxGeometry(2.9, 0.12, 1.3); awn.rotateX(-0.28); awn.translate(0, 2.62, 0.45);
  FOOD.awn = new THREE.InstancedMesh(awn, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), FOOD.CAP);
  FOOD.awn.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FOOD.CAP * 3), 3);
  for (const m of [FOOD.body, FOOD.awn]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
  for (const kk of FOOD_KEYS) {
    const F = FOOD_KINDS[kk]; if (!F.tex) F.tex = signTex(F.sign, '#ffffff', F.col);
    const g = new THREE.PlaneGeometry(2.6, 0.55); g.translate(0, 3.05, 0.95);
    const m = new THREE.InstancedMesh(g, F.tex, 16); m.count = 0; m.frustumCulled = false; scene.add(m); FOOD.signs[kk] = m;
  }
  foodVis();
}
function foodVis() {
  const F = PF(); if (!F || !FOOD.body) return;
  const R2 = 230 * 230, ns = {}; let n = 0; FOOD.vis.length = 0;
  for (const s of FOOD.list) {
    if (n >= FOOD.CAP || (s.x - F.x) ** 2 + (s.z - F.z) ** 2 > R2) continue;
    _v1.set(s.x, s.y, s.z); _q.setFromAxisAngle(UP, s.h); _s.set(1, 1, 1); _m.compose(_v1, _q, _s);
    FOOD.body.setMatrixAt(n, _m); FOOD.awn.setMatrixAt(n, _m); _c1.set(FOOD_KINDS[s.k].col); FOOD.awn.setColorAt(n, _c1); n++;
    const sm = FOOD.signs[s.k], i = ns[s.k] || 0; if (sm && i < 16) { sm.setMatrixAt(i, _m); ns[s.k] = i + 1; }
    FOOD.vis.push(s);
  }
  FOOD.body.count = FOOD.awn.count = n;
  for (const m of [FOOD.body, FOOD.awn]) m.instanceMatrix.needsUpdate = true; FOOD.awn.instanceColor.needsUpdate = true;
  for (const kk of FOOD_KEYS) { const m = FOOD.signs[kk]; m.count = ns[kk] || 0; m.instanceMatrix.needsUpdate = true; }
}
function updateFood(dt) {
  if (!FOOD.list.length) return;
  FOOD.visT -= dt; if (FOOD.visT <= 0) { FOOD.visT = 0.5; foodVis(); }
  FOOD.near = null; const F = PF();
  if (F && G.onFoot && !G.down && HERO.p && !HERO.p.rag) for (const s of FOOD.vis) {
    const fx = s.x + Math.sin(s.h) * 1.1, fz = s.z + Math.cos(s.h) * 1.1;   // the customer's side of the counter
    if (Math.abs(fx - F.x) < 2.6 && Math.abs(fz - F.z) < 2.6 && Math.hypot(fx - F.x, fz - F.z) < 2.2) { FOOD.near = s; break; }
  }
  if (MENU.st && MENU.st.kind === 'food' && (!FOOD.near || FOOD.near.st !== MENU.st)) closeMenu();
  if (HERO.rushT && HERO.rushT < GT) { HERO.rushT = 0; feed('The caffeine wears off'); }
}
function foodMenu(st) {
  const F = FOOD_KINDS[st.fk]; if (!F) return [];
  return F.menu.map(([label, fx, n, price]) => {
    if (fx === 'heal') return { label, sub: n >= 999 ? 'Full health' : `+${n} health`, price, can: () => HERO.hp < HERO.maxHp, buy: () => { HERO.hp = Math.min(HERO.maxHp, HERO.hp + n); SFX.ding(); feed(`${label}: ${n >= 999 ? 'back to full health' : '+' + n + ' health'}`, 'green'); } };
    if (fx === 'rush') return { label, sub: `Caffeine rush: run 40% faster for 2 minutes${n ? `, +${n} health` : ''}`, price, can: () => true, buy: () => { HERO.rushT = GT + 120; if (n) HERO.hp = Math.min(HERO.maxHp, HERO.hp + n); SFX.ding(); feed('Caffeine rush: you run faster for 2 minutes', 'green'); } };
    const car = () => { const v = G.player || G.myCar; return v && !v.wrecked && VEH.list.includes(v) ? v : null; };
    return { label, sub: 'Tops up your car’s nitro', price, can: () => { const v = car(); return !!v && v.nitro < 0.99; }, buy: () => { car().nitro = 1; SFX.ding(); feed('Sugar rush: your car’s nitro is full', 'green'); } };
  });
}
function foodMinimap(g, toS, size, R) {
  const F = PF(); if (!F) return; const R2 = R * R, k = size * 0.014;
  for (const s of FOOD.vis) {
    if ((s.x - F.x) ** 2 + (s.z - F.z) ** 2 > R2) continue;
    const [x, y] = toS(s.x, s.z); g.fillStyle = FOOD_KINDS[s.k].col; g.strokeStyle = '#f4f1e6'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, k, 0, TAU); g.fill(); g.stroke();
  }
}
function foodBigMap(g, toS, s, u, w, h, poi) {
  if (s < 0.45) return;
  for (const f of FOOD.list) {
    const [x, y] = toS(f.x, f.z); if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
    const k = 4.2 * u; g.fillStyle = FOOD_KINDS[f.k].col; g.strokeStyle = '#f4f1e6'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(x, y, k, 0, TAU); g.fill(); g.stroke(); poi(x, y, 8 * u, { t: 'food', f });
  }
}
function foodInfo(f) {
  const F = FOOD_KINDS[f.k];
  return { k: 'Food', title: f.st.name, text: `${F.label}. Walk up to the counter and press F to order: ` + F.menu.map(m => `${m[0]} ($${m[3]})`).join(', ') + '.', meta: [] };
}
