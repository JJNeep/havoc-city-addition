// v40 arsenal: backpack + hotbar, crates, plates, armour, gasoline, dynamite, new guns, workbench
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'neon', TAG = process.argv[4] || 'ars';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 5).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await sleep(1200);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', trafficDensity: 30, pedDensity: 40, police: 'off', time: 'day', weather: 'clear' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(3000);
  const A = await page.evaluate(() => {
    const H = window.__havoc, I = H.INV;
    return { hot: I.hot.map(s => s ? s.id + ':' + s.n : '-').join(' '), bag: I.bag.filter(Boolean).map(s => s.id + ':' + s.n).join(' '), sel: I.sel, cur: H.ARMS.cur, crates: H.LOOT.crates.length, tiers: [0, 1, 2, 3].map(t => H.LOOT.crates.filter(c => c.t === t).length), benches: H.LOOT.benches.length, barrels: H.GAS.barrels.length, ammoPistol: H.ARMS.ammo[1], meds: H.HERO.meds, tanksPlated: H.VEH.list.filter(v => v.tank).map(v => v.plate || 0).join(',') };
  });
  console.log('A start', JSON.stringify(A));
  await page.screenshot({ path: `${SP}/${TAG}_hud.png` });
  // the backpack screen
  await page.keyboard.press('Tab'); await sleep(600);
  const B = await page.evaluate(() => ({ open: window.__havoc.INV.open, vis: !document.querySelector('#inv').hidden, slots: document.querySelectorAll('#invBag .islot').length, cap: document.querySelector('#invCap').textContent }));
  console.log('B backpack', JSON.stringify(B));
  await page.hover('#invBag .islot:nth-child(1)'); await sleep(300);
  await page.screenshot({ path: `${SP}/${TAG}_inv.png` });
  // drag the first bag item onto hotbar slot 9
  const s1 = await page.$('#invBag .islot:nth-child(5)'), s2 = await page.$('#invHot .islot:nth-child(9)');
  const b1 = await s1.boundingBox(), b2 = await s2.boundingBox();
  await page.mouse.move(b1.x + 20, b1.y + 20); await page.mouse.down(); await page.mouse.move(b1.x + 60, b1.y + 40, { steps: 5 }); await page.mouse.move(b2.x + 20, b2.y + 20, { steps: 8 }); await page.mouse.up(); await sleep(300);
  const B2 = await page.evaluate(() => ({ hot9: window.__havoc.INV.hot[8] && window.__havoc.INV.hot[8].id, bag5: window.__havoc.INV.bag[4] && window.__havoc.INV.bag[4].id }));
  console.log('B2 drag', JSON.stringify(B2));
  await page.keyboard.press('Tab'); await sleep(300);
  // hotbar keys
  const C = [];
  for (const k of ['Digit2', 'Digit5', 'Digit6', 'Digit2', 'Digit2']) { await page.keyboard.press(k); await sleep(150); C.push(await page.evaluate(() => [window.__havoc.INV.sel, window.__havoc.ARMS.cur, window.__havoc.INV.tool, window.__havoc.INV.holster, document.querySelector('#wpnName').textContent + ' ' + document.querySelector('#wpnAmmo').textContent].join('|'))); }
  console.log('C keys', JSON.stringify(C));
  // crates: drive into the nearest one
  const D = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player; let best = null, bd = 1e9;
    for (const c of H.LOOT.crates) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd && c.open <= 0) { bd = d; best = c; } }
    if (!best) return 'none';
    const before = H.INV.bag.filter(Boolean).length + H.INV.hot.filter(Boolean).length, nb = JSON.stringify(H.INV.hot) + JSON.stringify(H.INV.bag);
    P.place(best.x, best.z - 0.5, 0, 0); await new Promise(r => setTimeout(r, 1500));
    return { tier: best.t, open: best.open > 0, changed: nb !== JSON.stringify(H.INV.hot) + JSON.stringify(H.INV.bag), toast: !document.querySelector('#loot').hidden ? document.querySelector('#loot').innerText.replace(/\n/g, ' / ') : null };
  });
  console.log('D crate', JSON.stringify(D));
  await page.screenshot({ path: `${SP}/${TAG}_crate.png` });
  // plates on the car: bullets do much less
  const E = await page.evaluate(async () => {
    const H = window.__havoc, P = H.G.player, hp0 = P.maxHp; H.plateCar(P, 3);
    const out = { plate: P.plate, maxHp0: hp0, maxHp: P.maxHp, plates: !!P.model.plates };
    // shoot two parked/AI cars, one plated
    const cars = H.VEH.list.filter(v => v !== P && !v.wrecked && !v.remote && !v.tank).slice(0, 2);
    if (cars.length < 2) return out;
    cars[1].plate = 0; H.plateCar(cars[1], 4);
    const r = []; for (const v of cars) { const h0 = v.health; H.applyShot({ x: v.x + 10, y: v.y + 0.9, z: v.z }, { x: -1, y: 0, z: 0 }, H.WEAPONS[5], true, P, true); r.push(+(h0 - v.health).toFixed(1)); }
    out.dmgPlain = r[0]; out.dmgT4 = r[1];
    return out;
  });
  console.log('E plates', JSON.stringify(E));
  // get out, put on armour, walk a bit
  await page.evaluate(() => window.__havoc.toggleVehicle()); await sleep(2500);
  const F = await page.evaluate(() => { const H = window.__havoc; H.wearArmor(4); return { onFoot: H.G.onFoot, armor: H.HERO.armor, max: H.HERO.armorMax, abs: H.HERO.armorAbs, bar: document.querySelector('#arFill').style.width, label: document.querySelector('#arLabel').textContent }; });
  console.log('F armour', JSON.stringify(F));
  await sleep(500);
  // gasoline: select the can, hold Q and walk forward
  await page.keyboard.press('Digit6'); await sleep(200);
  await page.keyboard.down('KeyQ'); await page.keyboard.down('KeyW'); await sleep(3500); await page.keyboard.up('KeyW'); await page.keyboard.up('KeyQ'); await sleep(300);
  const G1 = await page.evaluate(() => { const H = window.__havoc; return { puddles: H.GAS.list.length, left: H.GAS.left, cans: H.invCount('gascan'), tool: H.INV.tool, hand: !!(window.__havoc.HERO.p) }; });
  console.log('G1 poured', JSON.stringify(G1));
  await page.screenshot({ path: `${SP}/${TAG}_gas.png` });
  // shoot the trail
  const G2 = await page.evaluate(async () => {
    const H = window.__havoc; if (!H.GAS.list.length) return 'no gas';
    const p = H.GAS.list[0], P = H.HERO.p;
    H.applyShot({ x: P.x, y: P.y + 1.4, z: P.z }, (() => { const dx = p.x - P.x, dy = p.y - (P.y + 1.4), dz = p.z - P.z, L = Math.hypot(dx, dy, dz); return { x: dx / L, y: dy / L, z: dz / L }; })(), H.WEAPONS[1], true, null, true);
    await new Promise(r => setTimeout(r, 1500));
    const burning = H.GAS.list.filter(q => q.burn).length, fires = H.BOOM.fires.filter(f => f.gas).length;
    return { burning, total: H.GAS.list.length, fires };
  });
  console.log('G2 lit', JSON.stringify(G2));
  await page.screenshot({ path: `${SP}/${TAG}_fire.png` });
  await sleep(4000);
  const G3 = await page.evaluate(() => ({ left: window.__havoc.GAS.list.length, burning: window.__havoc.GAS.list.filter(q => q.burn).length }));
  console.log('G3 later', JSON.stringify(G3));
  // dynamite against the nearest building
  const H1 = await page.evaluate(async () => {
    const H = window.__havoc, P = H.HERO.p; let best = null, bd = 1e9;
    for (const s of H.STR.list) { if (s.state) continue; const d = Math.hypot((s.x0 + s.x1) / 2 - P.x, (s.z0 + s.z1) / 2 - P.z); if (d < bd) { bd = d; best = s; } }
    const n0 = H.invCount('dynamite');
    H.invSelect(4); await new Promise(r => setTimeout(r, 200));
    const tool = H.INV.tool;
    // throw by "clicking" at the building's wall
    const tx = (best.x0 + best.x1) / 2, tz = best.z0 - 0.3;
    window.__thr = { tx, tz };
    H.throwDynamite(false);
    const d0 = H.TNT.list.length;
    const d = H.TNT.list[0]; const path = []; for (let k = 0; k < 14 && H.TNT.list.length; k++) { await new Promise(r => setTimeout(r, 1000)); if (d) path.push([+d.x.toFixed(1), +d.y.toFixed(1), +d.z.toFixed(1), +d.fuse.toFixed(1)]); }
    window.__dynPath = path;
    return { path, tool, n0, n1: H.invCount('dynamite'), inAir: d0, after: H.TNT.list.length, bld: best ? { state: best.state, hp: best.hp, maxHp: best.maxHp } : null, dist: +bd.toFixed(1) };
  });
  console.log('H dynamite', JSON.stringify(H1));
  await page.screenshot({ path: `${SP}/${TAG}_dyn.png` });
  // the new guns
  const I1 = await page.evaluate(async () => {
    const H = window.__havoc, P = H.HERO.p, out = {};
    for (const g of ['ak', 'sniper', 'minigun', 'gl', 'flamer']) H.invAdd('g:' + g, 1, true);
    for (const a of ['am:rifle', 'am:50', 'am:heavy', 'am:grenade', 'am:fuel']) H.invAdd(a, 200, true);
    out.owned = ['ak', 'sniper', 'minigun', 'gl', 'flamer'].map(g => H.invHasGun(g));
    out.where = ['ak', 'sniper', 'minigun', 'gl', 'flamer'].map(g => { const k = H.INV.hot.findIndex(s => s && s.id === 'g:' + g); return k >= 0 ? 'hot' + (k + 1) : 'bag'; });
    ['ak', 'sniper', 'minigun', 'gl', 'flamer'].forEach((g, j) => { const i = H.INV.bag.findIndex(s => s && s.id === 'g:' + g); if (i >= 0) { const t = H.INV.hot[4 + j]; H.INV.hot[4 + j] = H.INV.bag[i]; H.INV.bag[i] = t; } });
    // the Barrett through two peds lined up
    const peds = H.PED.list.filter(q => q.active && !q.isHero && !q.dead && !q.rag && !q.remote).slice(0, 2);
    if (peds.length === 2) {
      const ax = P.x + Math.sin(P.h) * 12, az = P.z + Math.cos(P.h) * 12;
      peds[0].x = ax; peds[0].z = az; peds[0].y = P.y; peds[1].x = P.x + Math.sin(P.h) * 18; peds[1].z = P.z + Math.cos(P.h) * 18; peds[1].y = P.y;
      H.selectWeapon(6); await new Promise(r => setTimeout(r, 400));
      out.sniperCur = H.ARMS.cur; H.ARMS.cool = 0; H.ARMS.reloadT = 0;
      H.fireWeapon({ x: P.x + Math.sin(P.h) * 40, y: P.y + 1.1, z: P.z + Math.cos(P.h) * 40 });
      out.pierce = peds.map(q => q.dead || (q.hp != null && q.hp < 0));
    }
    // grenade
    H.selectWeapon(8); await new Promise(r => setTimeout(r, 300)); H.ARMS.cool = 0; H.ARMS.reloadT = 0;
    H.fireWeapon({ x: P.x + Math.sin(P.h) * 25, y: P.y, z: P.z + Math.cos(P.h) * 25 });
    out.nade = H.ARMS.rockets.filter(r => r.nade).length;
    await new Promise(r => setTimeout(r, 4000));
    out.nadeLeft = H.ARMS.rockets.filter(r => r.nade).length;
    // flamethrower at a ped
    const q = H.PED.list.find(q => q.active && !q.isHero && !q.dead && !q.remote);
    if (q) { q.x = P.x + Math.sin(P.h) * 6; q.z = P.z + Math.cos(P.h) * 6; q.y = P.y; H.selectWeapon(9); await new Promise(r => setTimeout(r, 300)); for (let k = 0; k < 6; k++) { H.ARMS.cool = 0; H.fireWeapon({ x: q.x, y: P.y + 1, z: q.z }); } out.burning = q.burnT > performance.now() / 1000 - 999; out.burnT = q.burnT; }
    // minigun spin-up
    H.selectWeapon(7); await new Promise(r => setTimeout(r, 300)); out.miniCur = H.ARMS.cur; out.mag = [5, 6, 7, 8, 9].map(i => H.ARMS.mag[i]);
    return out;
  });
  console.log('I guns', JSON.stringify(I1));
  await page.keyboard.down('KeyQ'); await sleep(2500);
  const I2 = await page.evaluate(() => ({ spin: window.__havoc.ARMS.spin, mag: window.__havoc.ARMS.mag[7], hud: document.querySelector('#wpnName').textContent + ' ' + document.querySelector('#wpnAmmo').textContent }));
  await page.keyboard.up('KeyQ');
  console.log('I2 minigun', JSON.stringify(I2));
  await page.screenshot({ path: `${SP}/${TAG}_mini.png` });
  // sniper scope with the mouse
  await page.evaluate(() => window.__havoc.selectWeapon(6)); await sleep(500);
  await page.mouse.move(700, 300); await page.mouse.down(); await sleep(1500);
  const J1 = await page.evaluate(() => ({ scoped: window.__havoc.ARMS.scoped, fov: +window.__havoc.CAM && 0, scopeEl: !document.querySelector('#scope').hidden }));
  await page.screenshot({ path: `${SP}/${TAG}_scope.png` });
  const mag0 = await page.evaluate(() => window.__havoc.ARMS.mag[6]);
  await page.mouse.up(); await sleep(600);
  const J2 = await page.evaluate(() => ({ scoped: window.__havoc.ARMS.scoped, mag: window.__havoc.ARMS.mag[6] }));
  console.log('J scope', JSON.stringify(J1), 'mag', mag0, '->', JSON.stringify(J2));
  // workbench
  const K = await page.evaluate(async () => {
    const H = window.__havoc, P = H.HERO.p; let b = null, bd = 1e9;
    for (const q of H.LOOT.benches) { const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; b = q; } }
    if (!b) return 'no bench';
    H.invAdd('x:scope', 1, true); H.invAdd('x:mag', 1, true);
    P.x = b.x + Math.sin(b.h) * 1.4; P.z = b.z + Math.cos(b.h) * 1.4; await new Promise(r => setTimeout(r, 1500));
    const near = !!H.LOOT.bench; H.toggleVehicle(); await new Promise(r => setTimeout(r, 300));
    const open = H.BENCH.open, rows = document.querySelectorAll('#bench .brow').length;
    H.benchToggle('ak', 'scope'); H.benchToggle('ak', 'mag');
    return { dist: +bd.toFixed(1), near, open, rows, scope: H.attOn('ak', 'scope'), magSize: H.magSize(5), spread: H.gunFx(5).spread, scopesLeft: H.invCount('x:scope') };
  });
  console.log('K bench', JSON.stringify(K));
  await page.screenshot({ path: `${SP}/${TAG}_bench.png` });
  await page.evaluate(() => window.__havoc.closeBench());
  // save and reload: the backpack persists
  const L = await page.evaluate(() => { const H = window.__havoc; H.invSave(); const raw = localStorage.getItem('havoc.inv'); return { saved: !!raw, len: raw ? raw.length : 0 }; });
  console.log('L save', JSON.stringify(L));
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
  console.log('fps', fps.toFixed(1));
  console.log('errors', errs.length, errs.slice(0, 8).join('\n'));
  await browser.close();
})();
