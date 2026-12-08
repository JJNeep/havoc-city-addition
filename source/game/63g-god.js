// =====================================================================
//  GOD MODE: chosen on the main menu. You can't be hurt, wasted or busted, guns never run dry, and the God menu
//  (F1, the GOD button, or the pause menu) spawns any car, bike, tank, plane, helicopter, gun, item or person,
//  plus a bit of chaos. Its switches: whether your car and your plane take damage, and bombing mode, where any car
//  you get into is down to 1 HP and goes up the moment it hits anything. When your ride blows up or your plane
//  crashes, you're thrown clear without a scratch.
// =====================================================================
const GOD = { open: false, tab: 'cars', ejectV: null, ejectPl: null, chip: null, live: null };
// off while other real players share your map, so nobody online is up against someone who can't die
const godOn = () => settings.mode === 'god' && !(NET.on && NET.players.size);
const godBombing = () => godOn() && settings.godBomb === 'on';
// the car you're driving, with car damage off (a car bomb still goes up)
const godCarSafe = v => godOn() && settings.godCarDmg === 'off' && !!v && v === G.player && !v.bomb;
const godPlaneSafe = pl => godOn() && settings.godPlaneDmg === 'off' && !!pl && pl === G.plane;
const GOD_PLANE_LOOK = { sparrow: ['#f4f4f2', '#c8352b'], stinger: ['#6b7580', '#1b1f24'], heli: ['#1b2a4a', '#f2f2f2'], hornet: ['#4b5a3a', '#2a2f26'], mule: ['#4b5a3a', '#2a2f26'] };
const GOD_MAX = { cars: 14, planes: 6 };

// ---------- every frame ----------
function godUpdate(dt) {
  const on = godOn(), want = settings.mode === 'god';
  if (GOD.chip !== want) { GOD.chip = want; const c = $('#godChip'); if (c) c.hidden = !want; }
  if (GOD.live !== null && GOD.live !== on && want) feed(on ? 'God mode is back on' : 'God mode is off while other players are here', on ? 'green' : 'red');
  GOD.live = on; if (want) { const c = $('#godChip'); if (c) c.classList.toggle('off', !on); }
  if (!on) { const v = G.player; if (v && v.bomb) { v.bomb = false; v.health = Math.max(v.health, v.bombHp || v.maxHp); } return; }
  HERO.hp = HERO.maxHp; wanted.bust = 0;
  const v = G.player;
  if (v && !v.wrecked && !v.remote) {
    if (godBombing() && !v.bomb) { v.bomb = true; v.bombHp = v.health; v.health = 1; feed('Bombing mode: this one blows up when it hits anything', 'red'); }
    else if (!godBombing() && v.bomb) { v.bomb = false; v.health = Math.max(v.health, v.bombHp || v.maxHp); }
    if (!v.bomb && settings.godCarDmg === 'off') v.health = v.maxHp;
  }
  if (G.plane && settings.godPlaneDmg === 'off') { G.plane.hp = G.plane.def.hp; G.plane.dead = false; }
  if (G.plane && G.plane.def.rockets) G.plane.rocketsLeft = G.plane.def.rockets;   // the Hornet's rocket pods never run dry
  if (ARMS.cur && ARMS.mag[ARMS.cur] < magSize(ARMS.cur) && ARMS.reloadT <= 0) ARMS.mag[ARMS.cur] = magSize(ARMS.cur);
  // thrown clear of your wreck (done here, not in the middle of the crash that wrecked it)
  const ev = GOD.ejectV; GOD.ejectV = null;
  if (ev && G.player === ev) {
    if (headSpot.parent) headSpot.parent.remove(headSpot, headSpot.target);
    ev.kind = 'parked'; ev.abandoned = true; ev.abandonT = GT; Object.assign(ev.input, { throttle: 0, brake: 0, steer: 0, hand: 0, nitro: 0 });
    G.player = null; SFX.hornSet(false); hornOn = false;
    godThrow(ev.x, ev.z, ev.y + 0.8, ev.h, ev.vx, ev.vz, ev);
  }
  const ep = GOD.ejectPl; GOD.ejectPl = null;
  if (ep && G.plane === ep) { G.plane = null; ep.pilot = false; SFX.hornSet(false); godThrow(ep.x, ep.z, planeGround(ep) + 1, ep.yaw, 0, 0, null); }
}
function godThrow(x, z, y, h, vx, vz, car) {
  if (W.waters && waterAt(x, z)) { heroShow(x, z, h); HERO.p.y = SWIM_Y; HERO.swim = true; HERO.chute = null; feed('Blown clear into the water. Swim for it', 'blue'); return; }
  heroShow(x, z, h, y); const p = HERO.p; if (!p) return;
  HERO.bailCar = car; HERO.bailUntil = GT + 4; HERO.chute = null;
  const a = rand(0, TAU); toRagdoll(p, vx * 0.4 + Math.sin(a) * 7, vz * 0.4 + Math.cos(a) * 7, 14, null);
  updateFocus(); feed('Blown clear. Not a scratch on you', 'blue');
}
// a plane with damage off doesn't crash: it bounces off what it hit, or settles where it came down
function godPlaneSave(pl, water) {
  const g = planeGround(pl), V = pl.V, s = V.length(), loud = GT - (pl.godSaveT || -9) > 0.5;
  pl.hp = pl.def.hp; pl.dead = false; pl.godSaveT = GT;
  if (loud) { G.shake = Math.max(G.shake, 0.35); SFX.thud(12, pl.x, pl.z); if (water) splash(pl.x, pl.z, 6); }
  if (pl.y - g > 2.5) {
    // hit a building up in the air: back out of it and turn round, still flying
    const k = s > 0.1 ? Math.min(8, s * 0.12) / s : 0; pl.x -= V.x * k; pl.z -= V.z * k;
    pl.yaw = wrapA(pl.yaw + Math.PI); V.x *= -0.6; V.z *= -0.6; V.y = Math.max(V.y, 0); pl.roll = 0; pl.pitch = 0; pl.sync(); return;
  }
  // came down too hard, or on water: settle upright, or, on water, hop back up into a hover
  pl.x -= V.x * 0.05; pl.z -= V.z * 0.05; pl.roll = 0; pl.pitch = 0; pl.gs = 0;
  if (water) { pl.y = g + 3; pl.ground = false; V.set(0, pl.def.kind === 'heli' ? 2 : 0, 0); if (pl.def.kind !== 'heli') { pl.y = g + 40; const sp = Math.max(pl.def.vstall * 1.4, 30); V.set(Math.sin(pl.yaw) * sp, 3, Math.cos(pl.yaw) * sp); } }
  else { pl.y = g; pl.ground = true; V.set(0, 0, 0); }
  pl.sync();
}

// ---------- spawning ----------
// a clear spot about d metres in front of you
function godAhead(d) {
  const F = PF(), h = G.plane ? G.plane.yaw : F.h, fx = Math.sin(h), fz = Math.cos(h);
  for (const [dd, side] of [[d, 0], [d, 4], [d, -4], [d + 7, 0], [d * 0.5, 5], [d * 0.5, -5], [-d, 0]]) {
    const x = F.x + fx * dd + fz * side, z = F.z + fz * dd - fx * side;
    if (!pointBlocked(x, z) && !(W.waters && waterAt(x, z))) return { x, z, h };
  }
  return { x: F.x + fx * d, z: F.z + fz * d, h };
}
// out of whatever you're in, ready to be put in something else
function godOut() {
  if (G.plane) { const pl = G.plane; G.plane = null; pl.pilot = false; if (pl.godSpawned) pl.remove(); }
  const v = G.player;
  if (v) {
    if (headSpot.parent) headSpot.parent.remove(headSpot, headSpot.target);
    Object.assign(v.input, { throttle: 0, brake: 0, steer: 0, hand: 0, nitro: 0 }); SFX.hornSet(false); hornOn = false;
    G.player = null;
    if (v.godSpawned && !v.wrecked) v.remove(); else { v.kind = 'parked'; v.abandoned = true; v.abandonT = GT; G.myCar = v; }
  }
}
function godTrim(list, max, keep) {
  const mine = list.filter(o => o.godSpawned && !keep(o));
  for (let i = 0; i < mine.length - max; i++) mine[i].remove();
}
function godCar(cfg, opts, label) {
  const ride = settings.godRide !== 'off', F = PF(); if (!F) return;
  let s;
  if (ride && G.onFoot && HERO.p) s = { x: HERO.p.x, z: HERO.p.z, h: HERO.p.h };
  else if (ride && G.player && G.player.godSpawned) s = { x: G.player.x, z: G.player.z, h: G.player.h };
  else s = godAhead(ride ? 9 : 8);
  if (ride) godOut();
  for (const o of [...VEH.list]) if (o !== G.player && o !== MIS.car && o !== G.myCar && !o.remote && Math.hypot(o.x - s.x, o.z - s.z) < 5) o.remove();
  const v = new Vehicle(cfg, 'parked', opts); v.place(s.x, s.z, s.h, 0); v.godSpawned = true; VEH.list.push(v);
  godTrim(VEH.list, GOD_MAX.cars, o => o === G.player || o === G.myCar);
  if (ride) { if (G.onFoot) heroHide(); enterVehicle(v); }
  feed(`Spawned: ${label}`, 'green');
  return v;
}
function godPlane(type) {
  const D = PLANE_DEFS[type], ride = settings.godRide !== 'off', F = PF(); if (!D || !F) return;
  const heli = D.kind === 'heli', look = GOD_PLANE_LOOK[type] || ['#f4f4f2', '#c8352b'];
  const h = G.plane ? G.plane.yaw : F.h, s = ride ? { x: F.x, z: F.z } : godAhead(D.len + 8);
  if (ride) godOut();
  const pl = new Plane({ type, x: s.x, z: s.z, yaw: h, col: look[0], trim: look[1] }); pl.godSpawned = true; PLANES.list.push(pl);
  godTrim(PLANES.list, GOD_MAX.planes, o => o === G.plane);
  if (ride) {
    // straight into the sky: a plane already flying (no runway needed), a helicopter hovering
    pl.ground = false; pl.y = planeGround(pl) + (heli ? 70 : 160);
    if (!heli) { const sp = Math.max(D.vstall * 1.6, 34); pl.V.set(Math.sin(h) * sp, 0, Math.cos(h) * sp); pl.T = 0.85; }
    pl.sync();
    if (G.onFoot) heroHide();
    enterPlane(pl);
    feed(`Spawned a ${D.name} in the air`, 'green');
  } else feed(`Spawned: ${D.name}`, 'green');
}
function godGun(i) {
  const w = WEAPONS[i]; if (!w || !i) return;
  if (!invHasGun(w.id)) invAdd('g:' + w.id, 1, true);
  const am = AMMO_OF[w.id]; if (am && invCount(am) < (w.ammo0 || 0)) invSetCount(am, w.ammo0);
  ARMS.mag[i] = magSize(i); selectWeapon(i);
}
function godPeople(n, kind) {
  const F = PF(); if (!F) return;
  let made = 0;
  for (let k = 0; k < n * 3 && made < n; k++) {
    const a = rand(0, TAU), r = n > 1 ? rand(3, 10) : 0, c = godAhead(5), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (pointBlocked(x, z) || (W.waters && waterAt(x, z))) continue;
    const p = spawnPedAt(x, z, kind); if (!p) break;
    p.h = Math.atan2(F.x - x, F.z - z); made++;
  }
  feed(made ? `Spawned ${made === 1 ? 'a person' : made + ' people'}` : 'Nobody to spawn right now', made ? 'green' : 'red');
}
function godCarRain() {
  const F = PF(); if (!F) return;
  for (let k = 0; k < 8; k++) {
    const a = rand(0, TAU), r = rand(8, 26), x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r;
    if (pointBlocked(x, z) || (W.waters && waterAt(x, z))) continue;
    const v = new Vehicle(randomTrafficCfg(), 'parked'); v.place(x, z, rand(0, TAU), 0); v.godSpawned = true;
    v.y += rand(22, 45); v.onGround = false; v.vy = -rand(0, 4); v.rollV = rand(-1.5, 1.5); v.pitV = rand(-1, 1); v.av = rand(-1, 1); v.abandoned = true; v.abandonT = GT;
    VEH.list.push(v);
  }
  godTrim(VEH.list, GOD_MAX.cars + 8, o => o === G.player || o === G.myCar);
  feed('It is raining cars', 'red');
}
function godClearWanted() {
  resetWanted();
  for (const v of [...VEH.list]) if (isCop(v)) v.remove();
  for (const p of PED.list) if (p.active && p.cop && !p.remote) { hidePed(p); p.active = false; p.rag = null; }
  if (HELI.active) { HELI.active = false; scene.remove(HELI.obj, HELI.beam, HELI.spot); }
  feed('Wanted level cleared', 'green');
}
function godRepair() {
  const v = G.player, pl = G.plane;
  if (v && !v.wrecked) { if (v.bomb) { feed('Not in bombing mode: this car is a bomb', 'red'); return; } v.health = v.maxHp; feed('Good as new', 'green'); }
  else if (pl && !pl.wreck) { pl.hp = pl.def.hp; pl.dead = false; feed('Good as new', 'green'); }
  else feed('Get in something first', 'blue');
}

// ---------- the menu ----------
function godTabs() {
  const T = {
    cars: { name: 'Cars', items: [] },
    air: { name: 'Aircraft', items: [] },
    guns: { name: 'Weapons', items: [] },
    items: { name: 'Items', items: [] },
    people: { name: 'People', items: [] },
    chaos: { name: 'Chaos', items: [] }
  };
  for (const k in BODIES) {
    const B = BODIES[k]; if (k === 'tank') continue;
    T.cars.items.push({ name: B.name, sub: B.bike ? 'Motorbike' : (B.blurb || '').split('.')[0], go: () => godCar(Object.assign({}, carCfg, { body: k }), {}, B.name) });
  }
  if (BODIES.tank) T.cars.items.push({ name: BODIES.tank.name, sub: 'Army battle tank, with a cannon', go: () => godCar(tankCfg(), {}, BODIES.tank.name) });
  T.cars.items.push({ name: 'Police cruiser', sub: 'Lights and all', go: () => godCar(Object.assign({}, POLICE_CFG), { police: true }, 'Police cruiser') });
  T.cars.items.push({ name: 'Random car', sub: 'Whatever turns up', go: () => godCar(randomTrafficCfg(), {}, 'a random car') });
  for (const k in PLANE_DEFS) { const D = PLANE_DEFS[k]; T.air.items.push({ name: D.name[0].toUpperCase() + D.name.slice(1), sub: D.kind === 'heli' ? 'Helicopter' : D.kind === 'jet' ? 'Jet' : 'Propeller plane', go: () => godPlane(k) }); }
  WEAPONS.forEach((w, i) => { if (i) T.guns.items.push({ name: w.name, sub: 'With ammo, in your hands', go: () => godGun(i) }); });
  T.guns.items.push({ name: 'Every weapon', sub: 'The whole lot', go: () => { for (let i = WEAPONS.length - 1; i >= 1; i--) godGun(i); feed('Every weapon', 'green'); } });
  T.items.items.push(
    { name: 'Dynamite', sub: '10 sticks', go: () => { invAdd('dynamite', 10); feed('+10 dynamite', 'green'); } },
    { name: 'Gasoline', sub: '3 cans', go: () => { invAdd('gascan', 3); feed('+3 gasoline cans', 'green'); } },
    { name: 'Best body armour', sub: ARMOR[4].name, go: () => { HERO.armorTier = 0; wearArmor(4); } },
    { name: 'Best car plating', sub: PLATE[4].name + ' (on your car, or in the bag)', go: () => { if (G.player && !G.player.wrecked) { if (G.player.bomb) feed("Not on a car bomb", 'red'); else plateCar(G.player, 4); return; } invAdd('plate4', 1); feed('+1 ' + PLATE[4].name, 'green'); } },
    { name: 'Carrots', sub: '5: tailpipe car bombs (G)', go: () => { HERO.carrots = (HERO.carrots || 0) + 5; feed('+5 carrots', 'green'); } },
    { name: 'Cash', sub: '+$10,000', go: () => addCash(10000, 'god mode') }
  );
  T.people.items.push(
    { name: 'A person', sub: 'Right in front of you', go: () => godPeople(1, 'civ') },
    { name: 'A crowd', sub: '12 people', go: () => godPeople(12, 'civ') }
  );
  T.chaos.items.push(
    { name: 'Explosion', sub: '20 m ahead', go: () => { const s = godAhead(20); explode(s.x, heightAt(s.x, s.z) + 1, s.z, 2.2, 'hero'); } },
    { name: 'Car rain', sub: '8 cars from the sky', go: godCarRain },
    { name: 'Airstrike', sub: 'The AC-130 gunship (N)', go: () => { godClose(); callGunship(); } },
    { name: 'Clear wanted level', sub: 'The police lose interest', go: godClearWanted },
    { name: 'Fix my ride', sub: 'Full health for your car or plane', go: godRepair },
    { name: 'Clear debris', sub: 'Rubble and wreckage', go: () => clearAllDebris() }
  );
  return T;
}
const GOD_SWITCHES = [
  ['godCarDmg', 'Car damage', 'Off: the car you drive can\'t be hurt'],
  ['godPlaneDmg', 'Plane damage', 'Off: the plane you fly can\'t crash'],
  ['godBomb', 'Bombing mode', 'Any car you get in has 1 HP and blows up when it hits something'],
  ['godRide', 'Put me in it', 'Spawned cars and aircraft: you start in them (aircraft in the air)']
];
function godRender() {
  const sw = $('#godToggles'); sw.textContent = '';
  for (const [k, name, sub] of GOD_SWITCHES) {
    const on = settings[k] !== 'off', b = document.createElement('button'); b.type = 'button'; b.className = 'godSw' + (on ? ' on' : '') + (k === 'godBomb' ? ' bomb' : '');
    b.setAttribute('aria-pressed', String(on)); b.dataset.k = k;
    const t = document.createElement('b'), s = document.createElement('span'), st = document.createElement('i');
    t.textContent = name; s.textContent = sub; st.textContent = on ? 'ON' : 'OFF'; b.append(st, t, s);
    b.onclick = () => { settings[k] = on ? 'off' : 'on'; saveSettings(); godRender(); if (k === 'godBomb') feed(on ? 'Bombing mode off' : 'Bombing mode on: every car you get in is a bomb', on ? 'blue' : 'red'); };
    sw.append(b);
  }
  const T = godTabs(), tabs = $('#godTabs'), grid = $('#godGrid'); tabs.textContent = ''; grid.textContent = '';
  for (const k in T) { const b = document.createElement('button'); b.type = 'button'; b.textContent = T[k].name; b.dataset.tab = k; b.setAttribute('aria-pressed', String(GOD.tab === k)); b.onclick = () => { GOD.tab = k; godRender(); }; tabs.append(b); }
  for (const it of (T[GOD.tab] || T.cars).items) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'godItem';
    const t = document.createElement('b'), s = document.createElement('span'); t.textContent = it.name; s.textContent = it.sub || ''; b.append(t, s);
    b.onclick = () => {
      // what puts you in something closes the menu, so you're straight into it
      const rides = (GOD.tab === 'cars' || GOD.tab === 'air') && settings.godRide !== 'off';
      if (rides || GOD.tab === 'chaos') godClose();
      try { it.go(); } catch (e) { console.error(e); feed('Could not spawn that here', 'red'); }
    };
    grid.append(b);
  }
}
function openGod() {
  if (APP.mode !== 'game' || !godOn() || G.down) return;
  if (!APP.paused) togglePause(true);
  $('#pause').hidden = true; GOD.open = true; $('#god').hidden = false; godRender();
  setTimeout(() => { const b = $('#godTabs button[aria-pressed="true"]'); if (b) b.focus(); }, 0);
}
function godClose(back) { if (!GOD.open) return; GOD.open = false; $('#god').hidden = true; if (back) $('#pause').hidden = false; else togglePause(false); }
function godKey(e) { if (e.code === 'Escape' || e.code === 'F1') { e.preventDefault(); if (!e.repeat) godClose(); } }
// the main menu's mode cards
function godModeCards() { for (const c of $$('.modecard')) c.setAttribute('aria-checked', String(c.dataset.mode === (settings.mode || 'normal'))); }
function initGod() {
  for (const c of $$('.modecard')) c.onclick = () => { settings.mode = c.dataset.mode; saveSettings(); godModeCards(); };
  godModeCards();
  $('#godClose').onclick = () => godClose();
  $('#pGod').onclick = openGod;
  $('#godChip').onclick = openGod;
}
