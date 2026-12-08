// v48 God mode: picked on the main menu. You can't be hurt, wasted or busted; guns never run dry; F1 opens a menu
// that spawns cars, aircraft, guns, items, people and chaos; switches for car damage, plane damage, bombing mode
// (any car you're in has 1 HP and goes up at the first knock) and riding what you spawn. A wreck or crash throws you
// clear. Normal mode is untouched.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'god';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const open = async (vp) => {
    const page = await browser.newPage({ viewport: vp });
    page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
    await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
    await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('**/fonts.gstatic.com/**', r => r.abort());
    await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
    await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 30, pedDensity: 40, police: 'normal', time: 'day', weather: 'clear', mode: 'normal', godCarDmg: 'on', godPlaneDmg: 'on', godBomb: 'off', godRide: 'on' }); H.saveSettings(); });
    await page.reload(); await sleep(1500);
    return page;
  };
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (page, fn, ms = 30000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(150); } return false; };
  const page = await open({ width: 1280, height: 760 });

  // ---- the main menu's mode picker ----
  const cards = await page.evaluate(() => [...document.querySelectorAll('.modecard')].map(c => c.dataset.mode + ':' + c.getAttribute('aria-checked')).join(' '));
  await page.click('.modecard[data-mode="god"]');
  const pick = await page.evaluate(() => ({ mode: window.__havoc.settings.mode, aria: document.querySelector('.modecard[data-mode="god"]').getAttribute('aria-checked'), saved: JSON.parse(localStorage.getItem('havoc.settings') || '{}').mode }));
  ok(cards === 'normal:true god:false' && pick.mode === 'god' && pick.aria === 'true' && pick.saved === 'god', `main menu: Normal / God mode cards, God mode picked and saved (${cards})`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-mainmenu.png` });
  await page.click('#playBtn');
  ok(await until(page, () => { const H = window.__havoc; return H.G && H.G.player && !document.querySelector('#loading').hidden === false; }, 60000), 'game starts');
  await sleep(1500);
  const chip = await page.evaluate(() => !document.querySelector('#godChip').hidden && window.__havoc.godOn());
  ok(chip, 'GOD chip on the HUD');

  // ---- can't be hurt, wasted or busted ----
  await page.evaluate(() => { const H = window.__havoc; H.exitVehicle(); });
  await sleep(600);
  const hurt = await page.evaluate(() => { const H = window.__havoc; H.heroDamage(5000, 'gun'); const p = H.PF(); H.explode(p.x, p.y + 0.5, p.z, 3, null); return { hp: H.HERO.hp, max: H.HERO.maxHp }; });
  await sleep(1500);
  const hurt2 = await page.evaluate(() => { const H = window.__havoc; H.wantedObj().stars = 3; H.wantedObj().bust = 9; return true; });
  await sleep(2500);
  const alive = await page.evaluate(() => { const H = window.__havoc; return { down: H.G.down, hp: H.HERO.hp, max: H.HERO.maxHp, bust: H.wantedObj().bust }; });
  ok(hurt.hp === hurt.max && !alive.down && alive.hp === alive.max && alive.bust === 0, `5000 damage, a blast at your feet and a full bust meter: still standing, full health (${alive.hp}/${alive.max})`);
  // a fall that would splat you
  await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; p.y += 120; H.HERO.vy = -60; H.HERO.chute = null; });
  await until(page, () => { const H = window.__havoc, p = H.HERO.p; return H.G.down || (p && p.y - H.heightAt(p.x, p.z) < 0.3); }, 60000);
  await sleep(800);
  const fall = await page.evaluate(() => ({ down: window.__havoc.G.down, onFoot: window.__havoc.G.onFoot }));
  ok(!fall.down && fall.onFoot, 'a 120 m fall at 216 km/h: you just land');

  // ---- endless ammo ----
  const ammo = await page.evaluate(() => {
    const H = window.__havoc; H.godGun(1); const i = H.ARMS.cur, m0 = H.ARMS.mag[i], p = H.PF();
    for (let k = 0; k < 30; k++) { H.ARMS.cool = 0; H.fireWeapon({ x: p.x + 20, y: p.y + 1, z: p.z + 3 }); }
    H.godGun(4); const j = H.ARMS.cur, r0 = H.ARMS.mag[j]; for (let k = 0; k < 5; k++) { H.ARMS.cool = 0; H.fireWeapon({ x: p.x + 40, y: p.y + 1, z: p.z + 3 }); }
    return { i, m0, m1: H.ARMS.mag[i], name: H.WEAPONS[i].name, j, r0, r1: H.ARMS.mag[j], rname: H.WEAPONS[j].name };
  });
  ok(ammo.m0 > 0 && ammo.m1 === ammo.m0 && ammo.r1 === ammo.r0, `30 ${ammo.name} shots and 5 ${ammo.rname} shots: magazines still full (${ammo.m1}/${ammo.m0}, ${ammo.r1}/${ammo.r0})`);
  await sleep(1500);

  // ---- the God menu ----
  await page.keyboard.press('F1'); await sleep(600);
  const gm = await page.evaluate(() => { const H = window.__havoc; return { open: H.GOD.open, vis: !document.querySelector('#god').hidden, paused: H.APP.paused, pause: !document.querySelector('#pause').hidden, tabs: [...document.querySelectorAll('#godTabs button')].map(b => b.textContent), items: document.querySelectorAll('#godGrid .godItem').length, sws: document.querySelectorAll('#godToggles .godSw').length }; });
  ok(gm.open && gm.vis && gm.paused && !gm.pause && gm.tabs.length === 6 && gm.items >= 14 && gm.sws === 4, `F1 opens the God menu, game paused (${gm.tabs.join(', ')}; ${gm.items} cars, ${gm.sws} switches)`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-menu.png` });
  const counts = {};
  for (const t of ['air', 'guns', 'items', 'people', 'chaos']) { await page.click(`#godTabs button[data-tab="${t}"]`); await sleep(150); counts[t] = await page.evaluate(() => document.querySelectorAll('#godGrid .godItem').length); }
  ok(counts.air === 5 && counts.guns >= 9 && counts.items === 6 && counts.people === 2 && counts.chaos === 6, `every tab is filled (${JSON.stringify(counts)})`);
  await page.click('#godTabs button[data-tab="air"]'); await sleep(200);
  await page.screenshot({ path: `${SP}/shots/${TAG}-menu-air.png` });
  await page.keyboard.press('Escape'); await sleep(400);
  const closed = await page.evaluate(() => ({ open: window.__havoc.GOD.open, paused: window.__havoc.APP.paused, vis: !document.querySelector('#god').hidden }));
  ok(!closed.open && !closed.paused && !closed.vis, 'Esc closes it and the game carries on');
  // from the pause menu
  await page.keyboard.press('Escape'); await sleep(400);
  const pg = await page.evaluate(() => !document.querySelector('#pGod').hidden);
  await page.click('#pGod'); await sleep(400);
  const pg2 = await page.evaluate(() => window.__havoc.GOD.open && document.querySelector('#pause').hidden);
  ok(pg && pg2, 'the pause menu has a God menu button that opens it');

  // ---- spawn a car and ride it; car damage off ----
  await page.click('#godTabs button[data-tab="cars"]'); await sleep(200);
  await page.click('#godGrid .godItem:has-text("Cybertruck")'); await sleep(1200);
  const ct = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { body: v && v.cfg.body, god: v && v.godSpawned, open: H.GOD.open, paused: H.APP.paused, onFoot: H.G.onFoot }; });
  ok(ct.body === 'cybertruck' && ct.god && !ct.open && !ct.paused && !ct.onFoot, 'spawning the Cybertruck puts you straight in it');
  await page.evaluate(() => { const H = window.__havoc; H.settings.godCarDmg = 'off'; });
  const safe = await page.evaluate(() => { const H = window.__havoc, v = H.G.player, h0 = v.health; H.damageVehicle(v, 50000, null); H.vehicleImpact(v, 30, v.x + 2, v.y + 0.6, v.z); return { h0, h1: v.health, max: v.maxHp, wrecked: v.wrecked }; });
  ok(!safe.wrecked && safe.h1 === safe.h0, `car damage off: 50,000 damage and a 30 m/s smash do nothing (${Math.round(safe.h1)}/${Math.round(safe.max)})`);
  // car damage on: it can be wrecked, and you're thrown clear
  await page.evaluate(() => { const H = window.__havoc; H.settings.godCarDmg = 'on'; H.damageVehicle(H.G.player, 50000, null); });
  await sleep(2500);
  const wr = await page.evaluate(() => { const H = window.__havoc; return { down: H.G.down, onFoot: H.G.onFoot, player: !!H.G.player, hp: H.HERO.hp, max: H.HERO.maxHp }; });
  ok(!wr.down && wr.onFoot && !wr.player && wr.hp === wr.max, 'car damage on: the car can be wrecked, and it throws you clear without a scratch');
  await sleep(3000);

  // ---- bombing mode: a real crash into a parked car ----
  await page.evaluate(() => { const H = window.__havoc; H.settings.godBomb = 'on'; H.godTabs().cars.items.find(i => i.name === 'Viper GT').go(); });
  await sleep(800);
  const bm = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { bomb: v && v.bomb, hp: v && v.health }; });
  ok(bm.bomb && bm.hp === 1, `bombing mode: the car you get in is down to ${bm.hp} HP`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-bomb-before.png` });
  const setup = await page.evaluate(() => {
    const H = window.__havoc, v = H.G.player, fx = Math.sin(v.h), fz = Math.cos(v.h);
    const t = new H.Vehicle(Object.assign({}, H.POLICE_CFG, { body: 'brute' }), 'parked'); t.place(v.x + fx * 14, v.z + fz * 14, v.h + Math.PI / 2, 0); H.VEH.list.push(t);
    v.vx = fx * 16; v.vz = fz * 16; window.__tgt = t; return true;
  });
  let boom = await until(page, () => { const H = window.__havoc; const v = H.G.player; if (v && !v.wrecked) { v.vx = Math.sin(v.h) * 16; v.vz = Math.cos(v.h) * 16; } return !H.G.player || H.G.player.wrecked; }, 40000);
  await sleep(500);
  await page.screenshot({ path: `${SP}/shots/${TAG}-bomb-boom.png` });
  await sleep(2500);
  const bm2 = await page.evaluate(() => { const H = window.__havoc; return { down: H.G.down, onFoot: H.G.onFoot, hp: H.HERO.hp, max: H.HERO.maxHp, tgt: window.__tgt.wrecked || window.__tgt.health < window.__tgt.maxHp }; });
  ok(boom && !bm2.down && bm2.onFoot && bm2.hp === bm2.max, `bombing mode: driving into a parked car blows the car up, you're thrown clear unhurt (other car damaged: ${bm2.tgt})`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-bomb-after.png` });
  // bombing mode off: the next car is normal
  await page.evaluate(() => { const H = window.__havoc; H.settings.godBomb = 'off'; H.godTabs().cars.items.find(i => i.name === 'Comet R').go(); });
  await sleep(800);
  const nb = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { bomb: !!(v && v.bomb), hp: v && v.health, max: v && v.maxHp }; });
  ok(!nb.bomb && nb.hp === nb.max, 'bombing mode off: the next car is normal again');

  // ---- aircraft: spawned in the air; plane damage off and on ----
  await page.evaluate(() => window.__havoc.godPlane('stinger')); await sleep(1500);
  const pl = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; return p && { type: p.type, alt: Math.round(p.y - H.heightAt(p.x, p.z)), sp: Math.round(p.V.length()), ground: p.ground }; });
  ok(pl && pl.type === 'stinger' && pl.alt > 100 && pl.sp > 30 && !pl.ground, `spawning the Stinger puts you in it, flying (${pl && pl.alt} m up at ${pl && pl.sp} m/s)`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-stinger.png` });
  await page.evaluate(() => { window.__havoc.settings.godPlaneDmg = 'off'; });
  const ps = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; H.damagePlane(p, 99999); const hp1 = p.hp; H.crashPlane(p, null, false); return { hp1, max: p.def.hp, wreck: p.wreck, still: H.G.plane === p, down: H.G.down }; });
  // fly it into the ground at speed
  await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; p.y = H.heightAt(p.x, p.z) + 6; p.V.y = -30; p.pitch = -0.5; window.__saves = 0; });
  await until(page, () => { const p = window.__havoc.G.plane; return !p || p.wreck || p.ground || p.godSaveT > 0; }, 40000);
  await sleep(1000);
  const ps2 = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; return { has: !!p, wreck: p && p.wreck, down: H.G.down, hp: p && p.hp, max: p && p.def.hp }; });
  ok(ps.hp1 === ps.max && !ps.wreck && ps.still && !ps.down && ps2.has && !ps2.wreck && !ps2.down, 'plane damage off: no damage, and nose-diving into the ground doesn\'t crash it');
  await page.evaluate(() => { const H = window.__havoc; H.settings.godPlaneDmg = 'on'; H.crashPlane(H.G.plane, null, false); });
  await sleep(2500);
  const pc = await page.evaluate(() => { const H = window.__havoc; return { plane: !!H.G.plane, onFoot: H.G.onFoot, down: H.G.down, hp: H.HERO.hp, max: H.HERO.maxHp }; });
  ok(!pc.plane && pc.onFoot && !pc.down && pc.hp === pc.max, 'plane damage on: the plane crashes and burns, you walk away');
  await sleep(2000);
  await page.evaluate(() => window.__havoc.godPlane('hornet')); await sleep(1500);
  const he = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; return p && { type: p.type, alt: Math.round(p.y - H.heightAt(p.x, p.z)), rk: p.rocketsLeft, def: p.def.rockets }; });
  ok(he && he.type === 'hornet' && he.alt > 40, `the Hornet attack chopper spawns hovering (${he && he.alt} m up)`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-hornet.png` });

  // ---- spawning without riding; guns; chaos ----
  await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; p.y = H.heightAt(p.x, p.z); p.ground = true; p.V.set(0, 0, 0); p.sync(); H.leavePlane(); H.settings.godRide = 'off'; });
  await sleep(3000);
  const before = await page.evaluate(() => window.__havoc.VEH.list.filter(v => v.godSpawned).length);
  await page.keyboard.press('F1'); await sleep(400);
  await page.click('#godTabs button[data-tab="cars"]'); await sleep(150);
  await page.click('#godGrid .godItem:has-text("Ironclad tank")'); await sleep(300);
  const stay = await page.evaluate(() => ({ open: window.__havoc.GOD.open, onFoot: window.__havoc.G.onFoot }));
  await page.click('#godTabs button[data-tab="guns"]'); await sleep(150);
  await page.click('#godGrid .godItem:has-text("Every weapon")'); await sleep(200);
  await page.click('#godTabs button[data-tab="people"]'); await sleep(150);
  await page.click('#godGrid .godItem:has-text("A crowd")'); await sleep(200);
  await page.keyboard.press('Escape'); await sleep(1000);
  const sp = await page.evaluate(() => { const H = window.__havoc, P = H.PF(); return { tank: H.VEH.list.some(v => v.godSpawned && v.tank && Math.hypot(v.x - P.x, v.z - P.z) < 30), guns: H.WEAPONS.slice(1).every(w => H.invHasGun(w.id)), near: H.PED.list.filter(p => p.active && !p.isHero && Math.hypot(p.x - P.x, p.z - P.z) < 18).length }; });
  ok(stay.open && stay.onFoot && sp.tank, 'with "Put me in it" off, the tank is parked in front of you and the menu stays open');
  ok(sp.guns, 'Every weapon: the whole armoury is in your bag');
  ok(sp.near >= 8, `A crowd: ${sp.near} people around you`);
  await page.evaluate(() => window.__havoc.godCarRain()); await sleep(5000);
  const rain = await page.evaluate(() => window.__havoc.VEH.list.filter(v => v.godSpawned).length);
  ok(rain > before + 4 && rain <= 30, `car rain drops cars from the sky (${rain} spawned cars, capped)`);
  await page.screenshot({ path: `${SP}/shots/${TAG}-rain.png` });

  // ---- back to Normal: everything as before ----
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'normal'; H.settings.godRide = 'on'; });
  await sleep(800);
  const nm = await page.evaluate(() => { const H = window.__havoc; H.HERO.hurtT = 0; H.heroDamage(30, 'gun'); return { hp: H.HERO.hp, max: H.HERO.maxHp, chip: document.querySelector('#godChip').hidden, god: H.godOn() }; });
  await page.keyboard.press('F1'); await sleep(400);
  const nm2 = await page.evaluate(() => window.__havoc.GOD.open);
  ok(nm.hp < nm.max && nm.chip && !nm.god && !nm2, `Normal mode: you get hurt again (${Math.round(nm.hp)}/${nm.max}), no GOD chip, F1 does nothing`);
  // God mode pauses while other players share the map
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'god'; H.NET.on = true; H.NET.players.set('fake', {}); });
  const mp = await page.evaluate(() => window.__havoc.godOn());
  await page.evaluate(() => { const H = window.__havoc; H.NET.players.delete('fake'); H.NET.on = false; });
  const mp2 = await page.evaluate(() => window.__havoc.godOn());
  ok(!mp && mp2, 'God mode switches off while other players are on your map, and back on when they leave');
  await page.close();

  // ---- phone ----
  const ph = await open({ width: 390, height: 844 });
  await ph.evaluate(() => { const H = window.__havoc; H.settings.mode = 'god'; H.saveSettings(); });
  await ph.reload(); await sleep(1500);
  await ph.screenshot({ path: `${SP}/shots/${TAG}-phone-mainmenu.png`, fullPage: false });
  await ph.click('#playBtn');
  await until(ph, () => window.__havoc.G && window.__havoc.G.player, 60000); await sleep(1500);
  await ph.evaluate(() => window.__havoc.openGod()); await sleep(600);
  const fit = await ph.evaluate(() => { const c = document.querySelector('#god .modal-card').getBoundingClientRect(); return { w: Math.round(c.width), l: Math.round(c.left), r: Math.round(c.right), sw: document.documentElement.scrollWidth, items: document.querySelectorAll('#godGrid .godItem').length }; });
  ok(fit.l >= 0 && fit.r <= 390 && fit.sw <= 390 && fit.items > 10, `phone: the God menu fits the screen (${fit.l}..${fit.r} of 390)`);
  await ph.screenshot({ path: `${SP}/shots/${TAG}-phone-menu.png` });
  await ph.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' || ') : ''));
  await browser.close();
})();
