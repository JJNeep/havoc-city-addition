// =====================================================================
//  QUESTS: the quest board. Challenges you take on in free roam, mostly about breaking things,
//  in four tiers: Easy, Medium, Hard and Absolute Legend. Take up to three at a time from a board
//  in the street (or Y anywhere); they count up while you play and pay out cash and loot.
// =====================================================================
const QUEST_MAX = 3, QUEST_OFFER = 3;
// type: count (a counter going up), combo (that many within a few seconds), hold (keep the stars up), stars (reach a wanted level), air (one jump that far)
const QDEFS = [
  // ---- Easy ----
  { id: 'e_cars', t: 0, name: 'Fender bender', text: 'Wreck 5 vehicles', key: 'wrecks', n: 5, cash: 400, loot: [['dynamite', 3]] },
  { id: 'e_crates', t: 0, name: 'Treasure hunter', text: 'Open 3 loot crates', key: 'crates', n: 3, cash: 300, loot: [['medkit', 2], ['plate1', 1]] },
  { id: 'e_tnt', t: 0, name: 'Fire in the hole', text: 'Throw 4 sticks of dynamite', key: 'dynamite', n: 4, cash: 350, loot: [['dynamite', 5]] },
  { id: 'e_barrels', t: 0, name: 'Hot barrels', text: 'Blow up 2 fuel barrels', key: 'barrels', n: 2, cash: 400, loot: [['gascan', 2]] },
  { id: 'e_props', t: 0, name: 'Street sweeper', text: 'Smash 20 lamp posts, signs and bins with a vehicle', key: 'props', n: 20, cash: 350, loot: [['plate1', 1]] },
  { id: 'e_burn', t: 0, name: 'Light it up', text: 'Set 3 people on fire', key: 'burned', n: 3, cash: 400, loot: [['gascan', 2], ['armor1', 1]] },
  { id: 'e_blocks', t: 0, name: 'Knock knock', text: 'Knock 60 blocks out of buildings', key: 'blocks', n: 60, cash: 400, loot: [['dynamite', 4]] },
  { id: 'e_flips', t: 0, name: 'Show off', text: 'Land 3 flips in a vehicle', key: 'flips', n: 3, cash: 300, loot: [['medkit', 3]] },
  { id: 'e_stars', t: 0, name: 'Wanted', text: 'Get a 2-star wanted level', type: 'stars', n: 2, cash: 300, loot: [['armor1', 1]], need: 'cops' },
  // ---- Medium ----
  { id: 'm_cars', t: 1, name: 'Demolition derby', text: 'Wreck 15 vehicles', key: 'wrecks', n: 15, cash: 1500, loot: [['armor2', 1]] },
  { id: 'm_cops', t: 1, name: 'Cop crusher', text: 'Wreck 4 police cruisers', key: 'copCars', n: 4, cash: 1800, loot: [['plate2', 1]], need: 'cops' },
  { id: 'm_servo', t: 1, name: 'Servo inferno', text: 'Blow up a gas station', key: 'servos', n: 1, cash: 1600, loot: [['dynamite', 6], ['gascan', 2]], need: 'servo' },
  { id: 'm_bldg', t: 1, name: 'Wrecking ball', text: 'Bring down a building', key: 'buildings', n: 1, cash: 2000, loot: [['x:mag', 1], ['dynamite', 4]] },
  { id: 'm_blocks', t: 1, name: 'Teardown', text: 'Knock 400 blocks out of buildings', key: 'blocks', n: 400, cash: 1800, loot: [['dynamite', 8]] },
  { id: 'm_combo', t: 1, name: 'Pile-up', text: 'Wreck 3 vehicles within 10 seconds', key: 'wrecks', type: 'combo', n: 3, win: 10, cash: 2000, loot: [['plate2', 1]] },
  { id: 'm_burn', t: 1, name: 'Arsonist', text: 'Set 10 people on fire', key: 'burned', n: 10, cash: 1500, loot: [['g:flamer', 1]] },
  { id: 'm_stars', t: 1, name: 'Most wanted', text: 'Get a 3-star wanted level', type: 'stars', n: 3, cash: 1200, loot: [['armor2', 1]], need: 'cops' },
  { id: 'm_air', t: 1, name: 'Big air', text: 'Fly 60 m in one jump in a vehicle', type: 'air', n: 60, cash: 1500, loot: [['x:scope', 1]] },
  { id: 'm_tnt', t: 1, name: 'Demo expert', text: 'Throw 15 sticks of dynamite', key: 'dynamite', n: 15, cash: 1400, loot: [['dynamite', 10]] },
  // ---- Hard ----
  { id: 'h_cars', t: 2, name: 'Scrapyard', text: 'Wreck 40 vehicles', key: 'wrecks', n: 40, cash: 5000, loot: [['armor3', 1], ['plate3', 1]] },
  { id: 'h_bldg', t: 2, name: 'Skyline changer', text: 'Bring down 3 buildings', key: 'buildings', n: 3, cash: 6000, loot: [['g:sniper', 1], ['dynamite', 8]] },
  { id: 'h_servo', t: 2, name: 'Petrol head', text: 'Blow up 3 gas stations', key: 'servos', n: 3, cash: 6000, loot: [['armor3', 1], ['gascan', 4]], need: 'servo' },
  { id: 'h_heli', t: 2, name: 'Clipped wings', text: 'Shoot down the police helicopter', key: 'helis', n: 1, cash: 6500, loot: [['g:minigun', 1]], need: 'cops' },
  { id: 'h_cops', t: 2, name: 'Thin blue line', text: 'Wreck 12 police cruisers', key: 'copCars', n: 12, cash: 5500, loot: [['plate3', 1]], need: 'cops' },
  { id: 'h_blocks', t: 2, name: 'Earthquake', text: 'Knock 2,000 blocks out of buildings', key: 'blocks', n: 2000, cash: 5000, loot: [['g:gl', 1], ['am:grenade', 12]] },
  { id: 'h_combo', t: 2, name: 'Chain reaction', text: 'Wreck 5 vehicles within 10 seconds', key: 'wrecks', type: 'combo', n: 5, win: 10, cash: 6000, loot: [['plate3', 1], ['dynamite', 6]] },
  { id: 'h_hold', t: 2, name: 'Hold the line', text: 'Stay at 4 stars or more for 60 seconds in one go', type: 'hold', stars: 4, n: 60, cash: 6000, loot: [['armor3', 1]], need: 'cops' },
  { id: 'h_snipe', t: 2, name: 'Long shot', text: 'Take down 3 people from 100 m or more with the Barrett', key: 'snipes', n: 3, cash: 5000, loot: [['x:sup', 1], ['am:50', 20]] },
  // ---- Absolute Legend ----
  { id: 'l_bldg', t: 3, name: 'City breaker', text: 'Bring down 10 buildings', key: 'buildings', n: 10, cash: 20000, loot: [['armor4', 1], ['plate4', 1]] },
  { id: 'l_blocks', t: 3, name: 'Ground zero', text: 'Knock 10,000 blocks out of buildings', key: 'blocks', n: 10000, cash: 18000, loot: [['plate4', 1], ['dynamite', 15]] },
  { id: 'l_servo', t: 3, name: 'Scorched earth', text: 'Blow up 6 gas stations', key: 'servos', n: 6, cash: 16000, loot: [['armor4', 1], ['gascan', 6]], need: 'servo' },
  { id: 'l_cars', t: 3, name: 'Road to ruin', text: 'Wreck 100 vehicles', key: 'wrecks', n: 100, cash: 15000, loot: [['plate4', 1], ['g:minigun', 1]] },
  { id: 'l_heli', t: 3, name: 'Grounded for good', text: 'Shoot down the police helicopter 3 times', key: 'helis', n: 3, cash: 22000, loot: [['armor4', 1], ['g:sniper', 1]], need: 'cops' },
  { id: 'l_hold', t: 3, name: 'Untouchable', text: 'Stay at 5 stars for 3 minutes in one go', type: 'hold', stars: 5, n: 180, cash: 25000, loot: [['armor4', 1], ['plate4', 1]], need: 'cops' },
  { id: 'l_combo', t: 3, name: 'Apocalypse', text: 'Wreck 8 vehicles within 10 seconds', key: 'wrecks', type: 'combo', n: 8, win: 10, cash: 20000, loot: [['plate4', 1], ['dynamite', 12]] },
  { id: 'l_tower', t: 3, name: 'Skyline wrecker', text: 'Bring down one of Perth’s landmark towers: BHP, Central Park, Mia Yellagonga or 108 St Georges Terrace', key: 'towers', n: 1, cash: 30000, loot: [['armor4', 1], ['plate4', 1], ['dynamite', 20]], need: 'towers' },
  { id: 'l_cops', t: 3, name: 'Public enemy', text: 'Wreck 30 police cruisers', key: 'copCars', n: 30, cash: 18000, loot: [['armor4', 1], ['plate3', 2]], need: 'cops' }];
const QBY = {}; for (const q of QDEFS) QBY[q.id] = q;
const QST = { act: [], off: [[], [], [], []], done: 0, legend: 0, open: false, last: {}, wt: [], hudKey: null, boards: [], mesh: null, near: null, saveT: 0, confirm: null };
// the counters the quests follow (G.stats starts again on a fresh game, so progress is counted in steps)
const QKEYS = ['wrecks', 'copCars', 'crates', 'dynamite', 'barrels', 'props', 'burned', 'blocks', 'flips', 'buildings', 'servos', 'helis', 'snipes', 'towers'];
function qStat(k) { const s = G.stats; return k === 'wrecks' ? (s.cars || 0) + (s.copCars || 0) : s[k] || 0; }
function qOk(d) {
  if (d.need === 'cops') return settings.police !== 'off';
  if (d.need === 'servo') return SHOP.list.length > 0;
  if (d.need === 'towers') return typeof TWR !== 'undefined' && TWR.list.length > 0;
  return true;
}
function qActive(id) { return QST.act.find(a => a.id === id); }
// fill each tier back up to three offers from the quests you're not already on
function qRefill() {
  for (let t = 0; t < 4; t++) {
    const off = QST.off[t] = QST.off[t].filter(id => QBY[id] && !qActive(id) && qOk(QBY[id]));
    const pool = QDEFS.filter(d => d.t === t && qOk(d) && !off.includes(d.id) && !qActive(d.id) && d.id !== QST.justDone);
    while (off.length < QUEST_OFFER && pool.length) { const i = (Math.random() * pool.length) | 0; off.push(pool[i].id); pool.splice(i, 1); }
  }
}
function qProgText(d, p) {
  if (d.type === 'hold') return `${Math.floor(p)} of ${d.n} s`;
  if (d.type === 'air') { const u = settings.units === 'mph'; return u ? `best ${Math.round(p * 3.281)} of ${Math.round(d.n * 3.281)} ft` : `best ${Math.round(p)} of ${d.n} m`; }
  if (d.type === 'stars') return `${Math.min(p, d.n)} of ${d.n} stars`;
  return `${Math.min(Math.floor(p), d.n).toLocaleString()} of ${d.n.toLocaleString()}`;
}
function questAccept(id) {
  const d = QBY[id]; if (!d || qActive(id)) return;
  if (QST.act.length >= QUEST_MAX) { feed(`You can take on ${QUEST_MAX} quests at a time. Drop one first`, 'red'); return; }
  QST.act.push({ id, p: 0 }); QST.justDone = null; qRefill(); qSave(); QST.hudKey = null;
  feed(`Quest taken: ${d.name}`, 'green'); SFX.ding();
}
function questDrop(id) { QST.act = QST.act.filter(a => a.id !== id); qRefill(); qSave(); QST.hudKey = null; }
function questDone(a) {
  const d = QBY[a.id]; QST.act = QST.act.filter(x => x !== a); QST.done++; if (d.t === 3) QST.legend++;
  QST.justDone = d.id; qRefill(); QST.justDone = null; QST.hudKey = null;
  addCash(d.cash);
  const want = d.loot.length, got = lootGive(d.loot, 'Quest reward');
  if (got < want) feed('Backpack full: part of the quest reward was left behind', 'red');
  mbanner('Quest complete', `${d.name} · ${JOB_TIERS[d.t].name} · +$${d.cash.toLocaleString()}`, 'passed', 4); SFX.passed();
  qSave();
}
// a jump landed (from the stunt-jump code)
function questAir(dist) { for (const a of QST.act) { const d = QBY[a.id]; if (d && d.type === 'air') a.p = Math.max(a.p, dist); } }
function updateQuests(dt) {
  if (QST.boards.length) questBoardNear();
  // counters: how far each one moved since last frame
  const now = GT;
  for (const k of QKEYS) {
    const v = qStat(k), was = QST.last[k]; QST.last[k] = v;
    if (was == null || v <= was) continue;
    const dv = v - was;
    if (k === 'wrecks') for (let i = 0; i < dv; i++) QST.wt.push(now);
    for (const a of QST.act) { const d = QBY[a.id]; if (d && d.key === k && !d.type) a.p += dv; }
  }
  if (QST.wt.length) { while (QST.wt.length && now - QST.wt[0] > 10) QST.wt.shift(); }
  for (const a of QST.act.slice()) {
    const d = QBY[a.id]; if (!d) { QST.act = QST.act.filter(x => x !== a); continue; }
    if (d.type === 'combo') { let n = 0; for (const t of QST.wt) if (now - t <= d.win) n++; a.p = Math.max(a.p, n); }
    else if (d.type === 'stars') a.p = Math.max(a.p, wanted.stars || 0);
    else if (d.type === 'hold') a.p = (wanted.stars >= d.stars && !G.down) ? a.p + dt : 0;
    if (a.p >= d.n) questDone(a);
  }
  QST.saveT -= dt; if (QST.saveT <= 0) { QST.saveT = 5; if (QST.act.length) qSave(); }
  questHud();
}
// ---------- the HUD: your quests under the cash ----------
function questHud() {
  const box = $('#qtrack'); if (!box) return;
  const key = QST.act.map(a => a.id + ':' + Math.floor(a.p)).join('|');
  if (key === QST.hudKey) return; QST.hudKey = key;
  box.hidden = !QST.act.length; box.textContent = '';
  for (const a of QST.act) {
    const d = QBY[a.id], r = document.createElement('div'), f = Math.min(1, a.p / d.n);
    r.className = 'qt'; r.innerHTML = '<b></b><small></small><i><em></em></i>';
    r.querySelector('b').textContent = d.name; r.querySelector('b').style.color = JOB_TIERS[d.t].col;
    r.querySelector('small').textContent = qProgText(d, a.p);
    const em = r.querySelector('em'); em.style.width = (f * 100).toFixed(1) + '%'; em.style.background = JOB_TIERS[d.t].col;
    box.append(r);
  }
}
// ---------- the board screen ----------
function openQuests() {
  if (APP.mode !== 'game') return;
  if (!APP.paused) togglePause(true);
  $('#pause').hidden = true; QST.open = true; QST.confirm = null; $('#qboard').hidden = false; qRefill(); renderQuests();
}
function closeQuests(resume) { QST.open = false; $('#qboard').hidden = true; if (resume) togglePause(false); else $('#pause').hidden = !APP.paused; }
function qRow(d, a) {
  const tier = JOB_TIERS[d.t], b = document.createElement('button');
  b.className = 'jobRow qRow' + (a ? ' on' : ''); b.dataset.q = d.id;
  const chip = document.createElement('span'); chip.className = 'jobT'; chip.style.background = tier.col; chip.textContent = tier.name;
  const nm = document.createElement('span'); nm.className = 'jobN'; nm.textContent = d.name;
  const sub = document.createElement('small'); sub.textContent = d.text; nm.append(sub);
  if (a) { const bar = document.createElement('i'); bar.className = 'qbar'; const em = document.createElement('em'); em.style.width = (Math.min(1, a.p / d.n) * 100).toFixed(1) + '%'; em.style.background = tier.col; bar.append(em); nm.append(bar); }
  const rw = document.createElement('span'); rw.className = 'jobR'; rw.textContent = '$' + d.cash.toLocaleString();
  const ds = document.createElement('small');
  ds.textContent = a ? (QST.confirm === d.id ? 'Click again to drop' : qProgText(d, a.p)) : d.loot.map(([id, n]) => (ITEMS[id] ? ITEMS[id].name : id) + (n > 1 ? ' ×' + n : '')).join(', ');
  rw.append(ds); b.append(chip, nm, rw);
  return b;
}
function renderQuests() {
  const list = $('#qList'); if (!list) return; list.textContent = '';
  const frag = document.createDocumentFragment(), head = t => { const h = document.createElement('h3'); h.className = 'qHead'; h.textContent = t; frag.append(h); };
  head(`Your quests (${QST.act.length} of ${QUEST_MAX})`);
  if (!QST.act.length) { const p = document.createElement('p'); p.className = 'frEmpty'; p.textContent = 'None yet. Pick one below.'; frag.append(p); }
  for (const a of QST.act) {
    const d = QBY[a.id], b = qRow(d, a);
    b.onclick = () => { if (QST.confirm === d.id) { QST.confirm = null; questDrop(d.id); feed(`Dropped: ${d.name}`); } else QST.confirm = d.id; renderQuests(); };
    frag.append(b);
  }
  for (let t = 0; t < 4; t++) {
    head(JOB_TIERS[t].name);
    for (const id of QST.off[t]) {
      const d = QBY[id], b = qRow(d, null);
      if (QST.act.length >= QUEST_MAX) b.classList.add('done');
      b.onclick = () => { questAccept(id); renderQuests(); };
      frag.append(b);
    }
  }
  list.append(frag);
  $('#qNote').textContent = `Quests done: ${QST.done}${QST.legend ? ` · Absolute Legend: ${QST.legend}` : ''}. Progress counts anywhere, on any map. Click a quest to take it on; click one of yours twice to drop it.`;
}
// ---------- saving ----------
function qSave() { store.set('havoc.quests', { v: 1, act: QST.act.map(a => ({ id: a.id, p: Math.round(a.p * 10) / 10 })), off: QST.off, done: QST.done, legend: QST.legend }); }
function qLoad() {
  const d = store.get('havoc.quests', null);
  if (d && d.v === 1) {
    QST.act = (Array.isArray(d.act) ? d.act : []).filter(a => a && QBY[a.id]).slice(0, QUEST_MAX).map(a => ({ id: a.id, p: +a.p || 0 }));
    for (let t = 0; t < 4; t++) QST.off[t] = (d.off && Array.isArray(d.off[t]) ? d.off[t] : []).filter(id => QBY[id] && QBY[id].t === t);
    QST.done = d.done | 0; QST.legend = d.legend | 0;
  }
  qRefill(); QST.hudKey = null;
}
// ---------- the boards in the street ----------
function questBoardGeo() {
  const G0 = [], wood = C('#6b4a2b'), cork = C('#b98a55'), roof = C('#3a2a1c');
  G0.push(boxG(0.14, 2.5, 0.14, -1.05, 1.25, 0, wood), boxG(0.14, 2.5, 0.14, 1.05, 1.25, 0, wood));
  G0.push(boxG(2.3, 1.35, 0.1, 0, 1.75, 0, wood), boxG(2.12, 1.18, 0.06, 0, 1.75, 0.06, cork));
  G0.push(boxG(2.6, 0.08, 0.6, 0, 2.55, 0, roof));
  const notes = [['#f4f1e6', -0.7, 2.0], ['#4fc3f7', -0.2, 1.95], ['#ffb21e', 0.35, 2.02], ['#ff5a3d', 0.75, 1.9], ['#c86bff', -0.5, 1.5], ['#f4f1e6', 0.1, 1.45], ['#f4f1e6', 0.62, 1.48]];
  for (const [c, x, y] of notes) G0.push(boxG(0.36, 0.42, 0.02, x, y, 0.1, C(c)));
  G0.push(boxG(2.3, 0.26, 0.05, 0, 2.38, 0.07, C('#ffb21e')), boxG(0.12, 0.16, 0.02, 0, 2.38, 0.1, C('#1a1a1a')));
  return mergeGeos(G0);
}
function setupQuests() {
  if (QST.mesh) { scene.remove(QST.mesh); QST.mesh.dispose && QST.mesh.dispose(); QST.mesh = null; }
  QST.boards = []; QST.near = null; QST.last = {}; QST.wt = [];
  for (const k of QKEYS) QST.last[k] = qStat(k);
  if (!W.edges || !W.edges.length || typeof lootSpot !== 'function') { qRefill(); return; }
  const rng = mulberry32(7331 + (W.id || 'x').length * 17), big = !!W.big, gap = big ? 1300 : 260, cap = big ? 40 : 5;
  const add = p => { if (!p || QST.boards.length >= cap) return; for (const b of QST.boards) if (Math.hypot(b.x - p.x, b.z - p.z) < gap) return; QST.boards.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), h: p.h }); };
  // one by where you start, then spread out along the pavements
  try { const sp = W.spawns && W.spawns[0] && laneSpawnPoint(W.spawns[0]); if (sp) { const p = lootNear(sp.x, sp.z, 7, 16, rng); if (p) { p.h = Math.atan2(sp.x - p.x, sp.z - p.z); QST.boards.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), h: p.h }); } } } catch (e) { }
  const E = W.edges, order = E.map((e, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
  for (const i of order) { if (QST.boards.length >= cap) break; add(lootSpot(E[i], rng)); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  QST.mesh = new THREE.InstancedMesh(questBoardGeo(), mat, Math.max(1, QST.boards.length)); QST.mesh.castShadow = true; QST.mesh.frustumCulled = false;
  QST.boards.forEach((b, i) => { _v1.set(b.x, b.y, b.z); _q.setFromAxisAngle(UP, b.h); _s.set(1, 1, 1); _m.compose(_v1, _q, _s); QST.mesh.setMatrixAt(i, _m); });
  QST.mesh.count = QST.boards.length; QST.mesh.instanceMatrix.needsUpdate = true; scene.add(QST.mesh);
  qRefill();
}
function questBoardNear() {
  QST.near = null; const F = PF();
  if (!F || !G.onFoot || G.down || !HERO.p || HERO.p.rag) return;
  for (const b of QST.boards) if (Math.abs(b.x - F.x) < 3 && Math.abs(b.z - F.z) < 3 && Math.hypot(b.x - F.x, b.z - F.z) < 2.6) { QST.near = b; return; }
}
function questMinimap(g, toS, size, R) {
  const F = PF(); if (!F) return; const R2 = R * R;
  for (const b of QST.boards) {
    if ((b.x - F.x) ** 2 + (b.z - F.z) ** 2 > R2) continue;
    const [x, y] = toS(b.x, b.z), q = size * 0.03; g.fillStyle = '#ffb21e'; g.strokeStyle = '#0c0e13'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#0c0e13'; g.fillRect(x - q * 0.14, y - q * 0.6, q * 0.28, q * 0.7); g.fillRect(x - q * 0.14, y + q * 0.25, q * 0.28, q * 0.28);
  }
}
function questBigMap(badge, toS, s, w, h) {
  if (W.big && s <= 0.03) return;
  for (const b of QST.boards) { const [x, y] = toS(b.x, b.z); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue; badge(b.x, b.z, '!', '#ffb21e', { t: 'qboard' }); }
}
function initQuests() {
  $('#qClose').onclick = () => closeQuests(false);
  const pb = $('#pQuests'); if (pb) pb.onclick = openQuests;
  qLoad();
}
