// =====================================================================
//  INVENTORY: the backpack you spawn with (125 slots) and the hotbar (1 to 9). Everything you carry lives here:
//  guns and their ammo, dynamite, gasoline, medkits, body armour, plating for your car and gun attachments.
//  Found in crates and bought at the gun store (57j-loot.js, 66-stores.js); attachments go on at a workbench.
// =====================================================================
const BAG_SIZE = 125, HOT_SIZE = 9;
const RAR = ['#9aa3ad', '#4fc46b', '#3d8bfd', '#b06cff', '#f5b301'], RAR_NAME = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
const AMMO_OF = { pistol: 'am:pistol', smg: 'am:smg', shotgun: 'am:shells', rpg: 'am:rocket', ak: 'am:rifle', sniper: 'am:50', minigun: 'am:heavy', gl: 'am:grenade', flamer: 'am:fuel' };
// body armour: how much it soaks up, and how much of each hit goes into it instead of you
const ARMOR = [null,
  { name: 'Light vest', max: 50, abs: 0.6, rar: 1, col: '#8d9399' },
  { name: 'Tactical vest', max: 100, abs: 0.7, rar: 2, col: '#5d6b45' },
  { name: 'Heavy armour', max: 175, abs: 0.8, rar: 3, col: '#2f4566' },
  { name: 'Juggernaut suit', max: 300, abs: 0.9, rar: 4, col: '#3a3222' }];
// plating for a car: more body, and bullets do less
const PLATE = [null,
  { name: 'Steel plating', hp: 1.5, bullet: 0.6, blast: 0.9, rar: 1, col: '#80868d' },
  { name: 'Composite plating', hp: 2, bullet: 0.4, blast: 0.8, rar: 2, col: '#59636d' },
  { name: 'Reinforced plating', hp: 2.8, bullet: 0.22, blast: 0.7, rar: 3, col: '#3c434a' },
  { name: 'Tank-grade plating', hp: 4, bullet: 0.08, blast: 0.55, rar: 4, col: '#363b2a' }];
const ATTS = {
  scope: { name: 'Scope', desc: 'Tighter aim and longer reach', fits: ['pistol', 'smg', 'shotgun', 'ak', 'gl', 'minigun'] },
  mag: { name: 'Extended mag', desc: 'Half as many rounds again before you reload', fits: ['pistol', 'smg', 'shotgun', 'ak', 'sniper', 'gl'] },
  sup: { name: 'Suppressor', desc: 'Quiet shots: the street and the police barely notice', fits: ['pistol', 'smg', 'ak', 'sniper'] },
  laser: { name: 'Laser sight', desc: 'A red dot where you aim, and less spread', fits: ['pistol', 'smg', 'shotgun', 'ak', 'minigun'] }
};
const GUN_DESC = {
  pistol: 'Reliable sidearm', smg: 'Sprays fast at close range', shotgun: 'Nine pellets, huge stopping power up close',
  rpg: 'One rocket, one wrecked car', ak: 'Kalashnikov assault rifle: hard-hitting, accurate, full auto',
  sniper: 'Barrett .50 anti-materiel rifle. Hold fire to look down the scope, let go to shoot. Goes through cars and people, and knocks chunks out of buildings',
  minigun: 'Six spinning barrels. Takes a moment to wind up, then shreds cars and chews through walls',
  gl: 'Lobs grenades that go off on contact', flamer: 'Sets cars, people and gasoline alight'
};
const ITEMS = {};
function defItem(id, o) { ITEMS[id] = Object.assign({ id, stack: 1, rar: 0, desc: '' }, o); }
for (const [w, r] of [['pistol', 0], ['smg', 1], ['shotgun', 1], ['rpg', 3], ['ak', 2], ['sniper', 4], ['minigun', 4], ['gl', 3], ['flamer', 3]]) {
  const W0 = WEAPONS.find(q => q.id === w); defItem('g:' + w, { kind: 'gun', w, rar: r, name: W0 ? W0.name : w, desc: GUN_DESC[w] });
}
for (const [id, name, col] of [['am:pistol', 'Pistol rounds', '#d9b45a'], ['am:smg', 'SMG rounds', '#d9b45a'], ['am:shells', 'Shotgun shells', '#c4402f'], ['am:rocket', 'Rockets', '#56633f'], ['am:rifle', '7.62 rifle rounds', '#c98f3a'], ['am:50', '.50 cal rounds', '#e0c27a'], ['am:heavy', 'Minigun belt', '#d9b45a'], ['am:grenade', 'Grenades', '#56633f'], ['am:fuel', 'Flamethrower fuel', '#2f6fd1']])
  defItem(id, { kind: 'ammo', name, col, stack: 999, desc: 'Ammo' });
defItem('dynamite', { kind: 'throw', name: 'Dynamite', stack: 25, rar: 2, desc: 'Lit and thrown: a 3 second fuse, then a very big bang. Brings buildings down' });
defItem('gascan', { kind: 'pour', name: 'Gasoline can', stack: 10, rar: 1, desc: 'Hold fire to pour a trail of gasoline (on foot or from a car). Shoot it, blow it up or set it alight and the whole trail goes up' });
defItem('medkit', { kind: 'heal', name: 'Medkit', stack: 10, rar: 1, desc: 'Heals you, or patches up your ride (X)' });
for (let t = 1; t <= 4; t++) defItem('armor' + t, { kind: 'armor', tier: t, name: ARMOR[t].name, stack: 3, rar: ARMOR[t].rar, desc: `Body armour, tier ${t}: ${ARMOR[t].max} armour, takes ${Math.round(ARMOR[t].abs * 100)}% of every hit` });
for (let t = 1; t <= 4; t++) defItem('plate' + t, { kind: 'plate', tier: t, name: PLATE[t].name, stack: 5, rar: PLATE[t].rar, desc: `Vehicle plating, tier ${t}: ${PLATE[t].hp}× the body, bullets do ${Math.round(PLATE[t].bullet * 100)}% damage. Use it in a car or right next to one` });
for (const k in ATTS) defItem('x:' + k, { kind: 'att', att: k, name: ATTS[k].name, stack: 10, rar: 2, desc: ATTS[k].desc + '. Fits: ' + ATTS[k].fits.map(w => WEAPONS.find(q => q.id === w).name).join(', ') + '. Fit it at a workbench' });

const INV = { bag: new Array(BAG_SIZE).fill(null), hot: new Array(HOT_SIZE).fill(null), sel: 0, att: {}, open: false, pick: null, tool: null, toolHeld: false, dirty: false, saveT: 0, uiDirty: true, built: false, hovered: null };

// ---------- counting, adding, taking ----------
function invCount(id) { let n = 0; for (const A of [INV.hot, INV.bag]) for (const s of A) if (s && s.id === id) n += s.n; return n; }
function invUsed() { let n = 0; for (const s of INV.bag) if (s) n++; return n; }
function invHasGun(w) { return invCount('g:' + w) > 0; }
function invAdd(id, n, quiet) {
  const it = ITEMS[id]; if (!it || !(n > 0)) return 0; let left = n;
  for (const A of [INV.hot, INV.bag]) for (const s of A) if (left > 0 && s && s.id === id && s.n < it.stack) { const k = Math.min(left, it.stack - s.n); s.n += k; left -= k; }
  if (left > 0 && it.kind !== 'ammo' && it.kind !== 'att') for (let i = 0; i < HOT_SIZE && left > 0; i++) if (!INV.hot[i]) { const k = Math.min(left, it.stack); INV.hot[i] = { id, n: k }; left -= k; }   // straight onto the hotbar when there's room
  for (let i = 0; i < BAG_SIZE && left > 0; i++) if (!INV.bag[i]) { const k = Math.min(left, it.stack); INV.bag[i] = { id, n: k }; left -= k; }
  if (left > 0 && !quiet) feed(`Backpack full (${BAG_SIZE} / ${BAG_SIZE}): no room for ${it.name}`, 'red');
  invChanged(); return n - left;
}
function invTake(id, n) {
  let left = n;
  for (const A of [INV.bag, INV.hot]) for (let i = A.length - 1; i >= 0 && left > 0; i--) { const s = A[i]; if (!s || s.id !== id) continue; const k = Math.min(left, s.n); s.n -= k; left -= k; if (s.n <= 0) A[i] = null; }
  invChanged(); return n - left;
}
function invSetCount(id, n) { const d = n - invCount(id); if (d > 0) invAdd(id, d, true); else if (d < 0) invTake(id, -d); }
function invChanged() { INV.dirty = true; INV.uiDirty = true; invApplySel(); }
// ammo for each gun comes out of the backpack (57-weapons.js reads and writes ARMS.ammo[i] as before)
ARMS.ammo = new Proxy([], {
  get(t, k) { if (typeof k === 'string' && /^\d+$/.test(k)) { const w = WEAPONS[+k]; return w && AMMO_OF[w.id] ? invCount(AMMO_OF[w.id]) : 0; } return t[k]; },
  set(t, k, v) { if (typeof k === 'string' && /^\d+$/.test(k)) { const w = WEAPONS[+k]; if (w && AMMO_OF[w.id]) invSetCount(AMMO_OF[w.id], Math.max(0, Math.round(v))); return true; } t[k] = v; return true; }
});
// pocket medkits are backpack medkits (68-extras.js counts HERO.meds)
Object.defineProperty(HERO, 'meds', { get: () => invCount('medkit'), set: v => invSetCount('medkit', Math.max(0, v | 0)), configurable: true });
function attOn(w, k) { const a = INV.att[w]; return !!(a && a[k]); }
function magSize(i) { const w = WEAPONS[i]; return w && w.mag && attOn(w.id, 'mag') ? Math.round(w.mag * 1.5) : (w ? w.mag : 0); }

// ---------- what's in your hand ----------
function invApplySel() {
  const s = INV.hot[INV.sel], it = s && ITEMS[s.id];
  let wi = 0; INV.tool = null;
  if (INV.holster) { }
  else if (it && it.kind === 'gun') wi = gunsOn() ? Math.max(0, WEAPONS.findIndex(w => w.id === it.w)) : 0;
  else if (it) INV.tool = s.id;
  if (INV.tool !== 'gascan') GAS.pouring = false;
  if (wi !== ARMS.cur) { ARMS.cur = wi; ARMS.reloadT = 0; ARMS.cool = Math.max(ARMS.cool, 0.25); ARMS.spin = 0; }
  if (INV.tool !== INV.lastTool) { INV.lastTool = INV.tool; INV.toolHeld = true; }   // a fresh pick: wait for the button to come up first
}
function invSelect(k) {
  k = ((k % HOT_SIZE) + HOT_SIZE) % HOT_SIZE;
  if (k === INV.sel) { INV.holster = !INV.holster && !!INV.hot[k]; invApplySel(); INV.uiDirty = true; SFX.click(0.5); return; }   // the same key again puts it away (fists)
  INV.sel = k; INV.holster = false; invApplySel(); INV.uiDirty = true; INV.dirty = true; SFX.click(0.6);
  const s = INV.hot[k]; if (s && HUD) HUD.wt = null;
}
function invCycle(d) { for (let k = 1; k <= HOT_SIZE; k++) { const j = (INV.sel + d * k + HOT_SIZE * 9) % HOT_SIZE; if (INV.hot[j]) { invSelect(j); return; } } }
// the fire button with something other than a gun in hand
function invToolInput(hold, mouse) {
  const id = INV.tool, it = ITEMS[id]; if (!it) { INV.toolHeld = hold; return; }
  const press = hold && !INV.toolHeld; INV.toolHeld = hold;
  if (it.kind === 'pour') { GAS.pouring = hold; return; }
  GAS.pouring = false;
  if (!press) return;
  if (it.kind === 'throw') throwDynamite(mouse);
  else invUse(id);
}
// use an item: from the hotbar (fire button) or the backpack (Use)
function invUse(id) {
  const it = ITEMS[id]; if (!it || !invCount(id)) return false;
  if (it.kind === 'heal') { useMedkit(); return true; }
  if (it.kind === 'armor') { if (wearArmor(it.tier)) invTake(id, 1); return true; }
  if (it.kind === 'plate') { const v = plateTarget(); if (!v) { feed('Get in a car (or stand right next to one) to bolt plating on', 'red'); return false; } if (plateCar(v, it.tier)) invTake(id, 1); return true; }
  if (it.kind === 'att') { feed('Attachments go on at a workbench (the wrench on the map)', 'blue'); return false; }
  if (it.kind === 'throw') { throwDynamite(false); return true; }
  if (it.kind === 'pour') { feed('Hold the fire button with the can in hand to pour', 'blue'); return false; }
  return false;
}
// ---------- armour ----------
function wearArmor(t) {
  const A = ARMOR[t];
  if ((HERO.armorTier || 0) > t && HERO.armor > (HERO.armorMax || 100) * 0.5) { feed(`You're already wearing better: ${ARMOR[HERO.armorTier].name}`); return false; }
  if ((HERO.armorTier || 0) === t && HERO.armor >= A.max - 0.5) { feed(`Your ${A.name} is as good as new`); return false; }
  HERO.armorTier = t; HERO.armorMax = A.max; HERO.armorAbs = A.abs; HERO.armor = A.max;
  SFX.reload(); feed(`Put on ${A.name}: ${A.max} armour`, 'green'); return true;
}
function armorReset() { HERO.armor = 0; HERO.armorTier = 0; HERO.armorMax = 100; HERO.armorAbs = 0.75; }
// ---------- vehicle plating ----------
function plateTarget() {
  if (!G.onFoot && G.player && !G.plane) return G.player;
  if (G.onFoot && HERO.p) { let best = null, bd = 5; for (const v of VEH.list) { if (v.remote || v.wrecked || v.ai) continue; const d = Math.hypot(v.x - HERO.p.x, v.z - HERO.p.z); if (d < bd) { bd = d; best = v; } } return best; }
  return null;
}
function plateCar(v, t) {
  if (!v || v.wrecked) return false;
  const P = PLATE[t], nm = v.tank ? 'tank' : v.bike ? 'bike' : 'car';
  if ((v.plate || 0) >= t) { feed(`This ${nm} already has ${PLATE[v.plate].name}`); return false; }
  const old = v.maxHp; v.plate = t; v.maxHp = v.st.hp * P.hp; v.health = Math.min(v.maxHp, v.health + (v.maxHp - old));
  plateModel(v); SFX.reload(); SFX.door && SFX.door();
  feed(`Bolted ${P.name} onto the ${nm}: ${Math.round(v.maxHp)} body`, 'green'); return true;
}
function plateQuiet(v, t) { v.plate = t; v.maxHp = v.st.hp * PLATE[t].hp; v.health = v.maxHp; plateModel(v); }
// heavy panels bolted over the doors, a ram plate front and back; higher tiers add a bonnet plate, window bars and a roof plate
function plateModel(v) {
  const M = v.model; if (M.plates) { if (M.plates.parent) M.plates.parent.remove(M.plates); M.plates = null; }
  const t = v.plate; if (!t) return;
  const host = M.inner || M.pivot || M.root, hw = v.halfW || 0.9, f = v.front, r = v.rear, H = v.height || 1.4, P = PLATE[t];
  const mat = PLATE_MAT[t] || (PLATE_MAT[t] = new THREE.MeshStandardMaterial({ color: C(P.col), roughness: 0.5, metalness: 0.7 }));
  const parts = [], add = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); parts.push(b); };
  if (v.bike) { for (const s of [-1, 1]) add(0.05, 0.32, 0.8, s * 0.26, 0.55, 0.05); }
  else if (v.tank) { for (const s of [-1, 1]) add(0.12, H * 0.32, (f - r) * 0.86, s * (hw + 0.06), H * 0.32, (f + r) / 2); add(hw * 1.7, H * 0.3, 0.14, 0, H * 0.3, f + 0.06); if (t >= 3) add(hw * 1.2, 0.1, (f - r) * 0.35, 0, H * 0.62, (f + r) / 2 + (f - r) * 0.1); }
  else {
    const L = (f - r) * 0.72, zc = (f + r) / 2, yb = H * 0.26, hb = H * 0.28;
    for (const s of [-1, 1]) add(0.07, hb, L, s * (hw + 0.035), yb + hb / 2, zc);
    for (const s of [-1, 1]) for (const z of [zc - L * 0.42, zc - L * 0.14, zc + L * 0.14, zc + L * 0.42]) add(0.05, 0.05, 0.05, s * (hw + 0.08), yb + hb * 0.8, z);   // bolt heads
    add(hw * 1.8, H * 0.22, 0.09, 0, H * 0.27, f + 0.04); add(hw * 1.7, H * 0.2, 0.09, 0, H * 0.27, r - 0.04);
    if (t >= 2) add(hw * 1.55, 0.06, (f - r) * 0.24, 0, H * 0.56, f - (f - r) * 0.16);
    if (t >= 3) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) add(0.05, 0.045, L * 0.5, s * (hw - 0.03), H * (0.64 + k * 0.08), zc - L * 0.06);
    if (t >= 4) { add(hw * 1.45, 0.08, (f - r) * 0.36, 0, H * 0.98, zc - (f - r) * 0.06); add(hw * 1.5, H * 0.16, 0.08, 0, H * 0.72, f - (f - r) * 0.3); }
  }
  const m = new THREE.Mesh(mergeGeos(parts), mat); m.castShadow = true; host.add(m); M.plates = m;
}
const PLATE_MAT = [];

// ---------- saving: the backpack stays with you between games ----------
function invSave() {
  const pack = A => A.map(s => s ? [s.id, s.n] : 0);
  store.set('havoc.inv', { v: 1, bag: pack(INV.bag), hot: pack(INV.hot), sel: INV.sel, att: INV.att, mag: ARMS.mag.slice(), gas: GAS.left });
  INV.dirty = false;
}
function invStarter() {
  INV.bag.fill(null); INV.hot.fill(null); INV.att = {};
  const hot = [['g:pistol', 1], ['g:smg', 1], ['g:shotgun', 1], ['g:rpg', 1], ['dynamite', 5], ['gascan', 2], ['medkit', 3], ['armor1', 1]];   // slot 9 is left empty: your fists
  hot.forEach(([id, n], i) => { INV.hot[i] = { id, n }; });
  [['am:pistol', 84], ['am:smg', 210], ['am:shells', 30], ['am:rocket', 5], ['plate1', 1]].forEach(([id, n], i) => { INV.bag[i] = { id, n }; });
  GAS.left = 60;
  for (let i = 1; i < WEAPONS.length; i++) ARMS.mag[i] = WEAPONS[i].mag;
  INV.sel = 1;
}
function invLoad() {
  const d = store.get('havoc.inv', null);
  const unpack = (src, n) => { const out = new Array(n).fill(null); if (Array.isArray(src)) src.slice(0, n).forEach((e, i) => { if (Array.isArray(e) && ITEMS[e[0]] && e[1] > 0) out[i] = { id: e[0], n: Math.min(ITEMS[e[0]].stack, e[1] | 0) }; }); return out; };
  if (d && d.v === 1) {
    INV.bag = unpack(d.bag, BAG_SIZE); INV.hot = unpack(d.hot, HOT_SIZE); INV.sel = clamp(d.sel | 0, 0, HOT_SIZE - 1);
    INV.att = {}; if (d.att && typeof d.att === 'object') for (const w in d.att) if (ITEMS['g:' + w]) { INV.att[w] = {}; for (const k in ATTS) if (d.att[w][k]) INV.att[w][k] = true; }
    for (let i = 1; i < WEAPONS.length; i++) ARMS.mag[i] = clamp(Array.isArray(d.mag) && Number.isFinite(d.mag[i]) ? d.mag[i] : WEAPONS[i].mag, 0, magSize(i));
    GAS.left = clamp(Number.isFinite(d.gas) ? d.gas : 60, 1, 60);
  } else invStarter();
  invApplySel(); INV.uiDirty = true;
}
function invUpdate(dt) {
  INV.saveT -= dt; if (INV.dirty && INV.saveT <= 0) { INV.saveT = 2; invSave(); }
  if (INV.uiDirty) { INV.uiDirty = false; invRender(); }
}

// ---------- icons: drawn once into little pictures ----------
const ICON = {};
function itemIcon(id) {
  if (ICON[id]) return ICON[id];
  const it = ITEMS[id], S = 96, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'); g.translate(S / 2, S / 2); g.scale(S / 48, S / 48); g.lineJoin = 'round';
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const P = (pts, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
  const O = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const dk = '#25282d', md = '#3b3f46', wood = '#8a5a33';
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 2; g.shadowOffsetY = 1;
  if (it.kind === 'gun') {
    const w = it.w;
    if (w === 'pistol') { R(-11, -8, 22, 7, dk); R(9, -7, 5, 4, md); P([-10, -1, -3, -1, -5, 12, -12, 12], md); R(-3, -1, 5, 1.5, md); }
    else if (w === 'smg') { R(-14, -6, 26, 8, dk); R(12, -4, 8, 3, md); R(-2, 2, 5, 13, md); R(-11, 2, 5, 9, md); R(-22, -5, 9, 3.5, md); }
    else if (w === 'shotgun') { R(-8, -7, 31, 3.6, dk); R(-8, -3, 30, 3, md); R(5, -3.5, 12, 4.5, wood); P([-23, -6, -8, -7, -8, 1, -23, 5], wood); }
    else if (w === 'rpg') { R(-23, -4, 42, 8, '#56633f'); P([19, -6, 25, 0, 19, 6], '#3f4a2e'); R(-6, 4, 4, 8, dk); R(4, 4, 4, 6, dk); R(-23, -5, 4, 10, dk); }
    else if (w === 'ak') { P([-23, -4, -9, -6, -9, 1, -23, 5], wood); R(-9, -7, 18, 7, dk); R(9, -6, 14, 2.5, dk); R(5, -7.5, 9, 5, wood); P([0, 0, 5, 0, 9, 12, 4, 13], dk); R(-7, 0, 4, 7, md); R(16, -9, 1.5, 3, dk); }
    else if (w === 'sniper') { R(-2, -4, 25, 2.6, dk); R(-14, -6, 15, 6, dk); P([-23, -6, -14, -6, -14, 1, -23, 4], '#4a4d40'); R(-12, -12, 13, 4, dk); O(-12, -10, 2.4, '#7fb7d9'); R(-6, 0, 4, 7, md); R(12, -1, 1.4, 11, md); R(17, -1, 1.4, 11, md); R(22, -5, 3, 4.6, md); }
    else if (w === 'minigun') { for (let k = 0; k < 5; k++) R(-4, -8 + k * 3, 27, 2, k % 2 ? md : dk); R(-21, -10, 18, 18, md); R(-21, -2, 18, 2, dk); R(-15, 8, 4, 6, dk); R(-23, -12, 22, 3, dk); }
    else if (w === 'gl') { O(-5, 2, 8, '#3f4a2e'); O(-5, 2, 3, '#56633f'); R(2, -6, 20, 7, '#56633f'); R(-23, -4, 12, 4, dk); R(-11, 6, 4, 7, dk); }
    else if (w === 'flamer') { g.save(); g.scale(1, 1); P([-21, -11, -9, -11, -9, 12, -21, 12], '#b8352b'); R(-21, -2, 12, 2, '#7d241d'); R(-9, -3, 24, 4, md); R(15, -4, 4, 6, dk); P([19, -3, 24, -6, 23, 0, 25, 4, 19, 2], '#ff9a2e'); g.restore(); }
  } else if (it.kind === 'ammo') {
    if (id === 'am:rocket') { R(-18, -4, 28, 8, '#56633f'); P([10, -5, 20, 0, 10, 5], '#3f4a2e'); P([-18, -4, -22, -8, -22, 8, -18, 4], '#3f4a2e'); }
    else if (id === 'am:grenade') { for (const x of [-8, 8]) { O(x, 3, 8, '#56633f'); R(x - 3, -9, 6, 5, '#3b3f46'); } }
    else if (id === 'am:fuel') { P([-12, -14, 12, -14, 14, 16, -14, 16], '#2f6fd1'); R(-4, -19, 8, 6, '#3b3f46'); P([0, -4, 5, 6, 0, 12, -5, 6], '#ffb347'); }
    else if (id === 'am:shells') { for (const x of [-12, -2, 8]) { R(x, -10, 7, 16, '#c4402f'); R(x, 6, 7, 5, '#d9b45a'); } }
    else { const big = id === 'am:50' || id === 'am:rifle'; for (const x of big ? [-10, 3] : [-13, -4, 5]) { R(x, -6, big ? 8 : 6.5, big ? 20 : 16, it.col); P([x, -6, x + (big ? 4 : 3.25), big ? -15 : -12, x + (big ? 8 : 6.5), -6], '#b5733a'); } }
  } else if (id === 'dynamite') {
    for (const x of [-10, -3.5, 3]) { R(x, -11, 6.5, 23, '#c8302b'); R(x, -11, 6.5, 2, '#e85a4a'); }
    R(-11, -2, 22, 4, '#3a2a1a'); g.strokeStyle = '#3a2a1a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(4, -18, 11, -16); g.stroke(); O(12, -16, 2.6, '#ffd36b');
  } else if (id === 'gascan') {
    P([-13, -8, -6, -15, 13, -15, 13, 16, -13, 16], '#c62f2f'); R(-4, -13, 12, 4, '#8f1f1f'); R(-15, -13, 6, 4, '#3b3f46'); g.strokeStyle = '#8f1f1f'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-9, 0); g.lineTo(9, 12); g.moveTo(9, 0); g.lineTo(-9, 12); g.stroke();
  } else if (id === 'medkit') { R(-15, -11, 30, 24, '#f2f2ef'); R(-4, -7, 8, 16, '#d22f3c'); R(-8, -3, 16, 8, '#d22f3c'); R(-5, -15, 10, 4, '#3b3f46'); }
  else if (it.kind === 'armor') {
    const c = ARMOR[it.tier].col; P([-15, -14, -7, -16, -4, -9, 4, -9, 7, -16, 15, -14, 16, 14, -16, 14], c);
    R(-11, -4, 22, 5, 'rgba(0,0,0,.22)'); R(-11, 4, 22, 5, 'rgba(0,0,0,.22)'); R(-3, -9, 6, 23, 'rgba(255,255,255,.12)');
  } else if (it.kind === 'plate') {
    const c = PLATE[it.tier].col; P([-15, -12, 15, -12, 17, 12, -17, 12], c); g.shadowBlur = 0; R(-15, -12, 30, 3, 'rgba(255,255,255,.18)');
    for (const [x, y] of [[-12, -8], [12, -8], [-13, 8], [13, 8]]) O(x, y, 1.8, '#c9ced4');
  } else if (it.kind === 'att') {
    if (it.att === 'scope') { R(-15, -6, 30, 10, dk); O(-15, -1, 6, md); O(15, -1, 6, md); O(15, -1, 3.5, '#7fb7d9'); R(-4, 4, 8, 6, md); }
    else if (it.att === 'mag') { P([-6, -16, 4, -16, 10, 16, -1, 17], dk); R(-6, -16, 10, 3, md); }
    else if (it.att === 'sup') { R(-20, -5, 40, 10, dk); R(-20, -5, 40, 2.5, md); R(16, -4, 4, 8, md); }
    else if (it.att === 'laser') { R(-14, -6, 14, 10, dk); O(-2, -1, 2.5, '#ff3b3b'); g.shadowBlur = 0; R(0, -2, 22, 1.6, 'rgba(255,60,60,.85)'); }
  }
  g.shadowBlur = 0;
  if (it.tier) { g.font = '800 9px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2.5; const tx = ['', 'I', 'II', 'III', 'IV'][it.tier]; g.strokeText(tx, 22, -23); g.fillText(tx, 22, -23); }
  return ICON[id] = cv.toDataURL();
}

// ---------- the backpack screen and the hotbar ----------
function invBuildUI() {
  if (INV.built) return; INV.built = true;
  const mk = (a, i, k) => { const d = document.createElement('div'); d.className = 'islot'; d.dataset.a = a; d.dataset.i = i; if (k) d.dataset.k = k; return d; };
  const bag = $('#invBag'), hot = $('#invHot'), bar = $('#hotbar');
  for (let i = 0; i < BAG_SIZE; i++) bag.appendChild(mk('bag', i));
  for (let i = 0; i < HOT_SIZE; i++) { hot.appendChild(mk('hot', i, i + 1)); bar.appendChild(mk('bar', i, i + 1)); }
  // drag an item onto another slot (or click one, then another); double-click flips it between backpack and hotbar
  const slotAt = (x, y) => { const e = document.elementFromPoint(x, y); return e && e.closest ? e.closest('#inv .islot') : null; };
  let drag = null;
  $('#inv').addEventListener('pointerdown', e => {
    const s = e.target.closest('.islot'); if (!s || e.button > 0) return;
    const A = s.dataset.a === 'hot' ? INV.hot : INV.bag, i = +s.dataset.i; if (!A[i]) { if (INV.pick) { invMoveTo(INV.pick, { a: s.dataset.a, i }); INV.pick = null; invRender(); } return; }
    drag = { a: s.dataset.a, i, x: e.clientX, y: e.clientY, moved: false, ghost: null }; e.preventDefault();
  });
  window.addEventListener('pointermove', e => {
    if (INV.open) { const s = slotAt(e.clientX, e.clientY); const h = s ? { a: s.dataset.a, i: +s.dataset.i } : null; if (h && (!INV.hovered || h.a !== INV.hovered.a || h.i !== INV.hovered.i)) { INV.hovered = h; invInfo(h); } }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) { drag.moved = true; const gimg = document.createElement('div'); gimg.className = 'islot ghost'; const s = (drag.a === 'hot' ? INV.hot : INV.bag)[drag.i]; gimg.style.backgroundImage = `url(${itemIcon(s.id)})`; document.body.appendChild(gimg); drag.ghost = gimg; }
    if (drag.ghost) { drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; }
  });
  window.addEventListener('pointerup', e => {
    if (!drag) return; const d = drag; drag = null; if (d.ghost) d.ghost.remove();
    if (!d.moved) { if (INV.pick && (INV.pick.a !== d.a || INV.pick.i !== d.i)) { invMoveTo(INV.pick, d); INV.pick = null; } else INV.pick = INV.pick ? null : { a: d.a, i: d.i }; invInfo(INV.pick || d); invRender(); return; }
    const s = slotAt(e.clientX, e.clientY); if (s) invMoveTo(d, { a: s.dataset.a, i: +s.dataset.i }); INV.pick = null; invRender();
  });
  $('#inv').addEventListener('dblclick', e => { const s = e.target.closest('.islot'); if (!s) return; invQuickMove({ a: s.dataset.a, i: +s.dataset.i }); INV.pick = null; invRender(); });
  $('#invClose').onclick = () => closeInv();
  $('#inv').addEventListener('contextmenu', e => e.preventDefault());
  bar.addEventListener('pointerdown', e => { const s = e.target.closest('.islot'); if (!s) return; e.preventDefault(); e.stopPropagation(); invSelect(+s.dataset.i); });
  const bb = $('#bagBtn'); if (bb) bb.onclick = () => toggleInv();
}
function invArr(a) { return a === 'hot' || a === 'bar' ? INV.hot : INV.bag; }
function invMoveTo(from, to) {
  const A = invArr(from.a), B = invArr(to.a), s = A[from.i], t = B[to.i]; if (!s || (A === B && from.i === to.i)) return;
  if (t && t.id === s.id && ITEMS[s.id].stack > 1) { const k = Math.min(s.n, ITEMS[s.id].stack - t.n); t.n += k; s.n -= k; if (s.n <= 0) A[from.i] = null; }
  else { B[to.i] = s; A[from.i] = t || null; }
  SFX.click(0.4); invChanged();
}
function invQuickMove(from) {
  const A = invArr(from.a), s = A[from.i]; if (!s) return;
  const B = A === INV.hot ? INV.bag : INV.hot, j = B.indexOf(null);
  if (j < 0) { feed(B === INV.hot ? 'The hotbar is full: drag it onto a slot to swap' : 'Backpack full'); return; }
  B[j] = s; A[from.i] = null; SFX.click(0.4); invChanged();
}
function invInfo(at) {
  const box = $('#invInfo'); if (!box) return;
  const s = at && invArr(at.a)[at.i], it = s && ITEMS[s.id];
  if (!it) { box.innerHTML = '<small>Drag items between the backpack and the hotbar · double-click to swap one over · 1–9 puts the item under the cursor on that hotbar key</small>'; return; }
  const att = it.kind === 'gun' ? Object.keys(ATTS).filter(k => attOn(it.w, k)).map(k => ATTS[k].name) : [];
  box.innerHTML = `<b style="color:${RAR[it.rar]}"></b><em>${RAR_NAME[it.rar]}${s.n > 1 ? ' · ×' + s.n : ''}</em><p></p>${att.length ? '<small class="att"></small>' : ''}<div class="ibtns"></div>`;
  box.querySelector('b').textContent = it.name; box.querySelector('p').textContent = it.desc || '';
  if (att.length) box.querySelector('.att').textContent = 'Fitted: ' + att.join(', ');
  const btns = box.querySelector('.ibtns'), btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { fn(); invInfo(at); invRender(); }; btns.appendChild(b); };
  if (['heal', 'armor', 'plate'].includes(it.kind)) btn('Use', () => invUse(s.id));
  btn(at.a === 'bag' ? 'To hotbar' : 'To backpack', () => invQuickMove(at));
  if (it.kind !== 'gun' || invCount(s.id) > 1) btn(s.n > 1 ? 'Drop one' : 'Drop', () => { s.n--; if (s.n <= 0) invArr(at.a)[at.i] = null; invChanged(); });
}
function invRender() {
  if (!INV.built) return;
  const paint = (el, s, on) => {
    const it = s && ITEMS[s.id];
    const bg = it ? `url(${itemIcon(s.id)})` : ''; if (el._bg !== bg) { el._bg = bg; el.style.backgroundImage = bg; }
    const n = s && (s.n > 1 || it.kind === 'ammo') ? String(s.n) : ''; if (el.dataset.n !== n) el.dataset.n = n;
    const bc = it ? RAR[it.rar] : ''; if (el._bc !== bc) { el._bc = bc; el.style.borderColor = bc; }
    el.classList.toggle('on', !!on);
  };
  const pk = INV.pick;
  if (INV.open) {
    $$('#invBag .islot').forEach((el, i) => paint(el, INV.bag[i], pk && pk.a === 'bag' && pk.i === i));
    $$('#invHot .islot').forEach((el, i) => paint(el, INV.hot[i], pk && pk.a === 'hot' && pk.i === i));
    $('#invCap').textContent = `${invUsed()} / ${BAG_SIZE}`;
    const a = HERO.armorTier ? `${ARMOR[HERO.armorTier].name}: ${Math.round(HERO.armor)} / ${HERO.armorMax}` : 'No armour';
    const v = !G.onFoot && G.player ? G.player : null, p = v ? (v.plate ? PLATE[v.plate].name : 'No plating') : null;
    $('#invGear').textContent = `Armour: ${a}${p ? ' · Your ride: ' + p : ''}`;
  }
  $$('#hotbar .islot').forEach((el, i) => paint(el, INV.hot[i], i === INV.sel && !INV.holster));
}
function openInv() {
  if (INV.open || APP.mode !== 'game') return; invBuildUI();
  INV.open = true; INV.pick = null; $('#inv').hidden = false; for (const k in KEYS) KEYS[k] = false; ARMS.mouse.down = false; ARMS.mouse.btn = false;
  if (document.pointerLockElement) document.exitPointerLock();
  invInfo(null); invRender();
}
function closeInv() { if (!INV.open) return; INV.open = false; INV.pick = null; $('#inv').hidden = true; $$('.islot.ghost').forEach(e => e.remove()); }
function toggleInv() { if (INV.open) closeInv(); else openInv(); }
// keys while the backpack is open: 1-9 puts the item under the cursor (or the picked one) on that hotbar key
function invKey(code) {
  if (code === 'Tab' || code === 'Escape' || code === 'KeyI' || code === 'KeyB') { closeInv(); return; }
  const m = /^Digit([1-9])$/.exec(code); if (!m) return;
  const from = INV.pick || INV.hovered; if (!from) return;
  invMoveTo(from, { a: 'hot', i: +m[1] - 1 }); INV.pick = null; invRender();
}
