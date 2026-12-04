// Perth traced from a real live-traffic map: the road network is one piece and every route works, the shops,
// stores, school, dealer and construction site are all placed, every Perth job point is on dry land and clear,
// job cars appear where they should, bridges hold a car up and the river sinks one, traffic is heavier and
// slower on the roads that were red, and the legacy Perth is still there as its own map
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 600 } })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  const ev = (f, a) => page.evaluate(f, a);
  check(await ev(() => !!document.querySelector('.mapcard[data-map="perthlegacy"]') && !!document.querySelector('.mapcard[data-map="perth"]')), 'the menu has both Perths');
  await ev(() => Object.assign(window.__havoc.settings, { map: 'perth', quality: 'low', police: 'off', time: 'day', weather: 'clear' }));
  await page.click('.mapcard[data-map="perth"]'); await ev(() => document.querySelector('#playBtn').click());
  for (let i = 0; i < 150; i++) { if (await ev(() => !!window.__havoc.G.player)) break; await page.waitForTimeout(100); }
  await page.waitForTimeout(2500);

  // ---- the road network ----
  const net = await ev(() => { const W = window.__havoc.getW(), n = W.nodes.length; let bad = 0, far = 0;
    for (let k = 0; k < 6; k++) { const t = (k * 233 + 17) % n; for (let j = 0; j < 40; j++) { const a = (j * 97 + k * 31) % n, d = W.routeDist(a, t); if (!(d < 1e8)) bad++; else far = Math.max(far, d); if (a !== t && W.routeNext(a, t) < 0) bad++; } }
    const tr = [0, 0, 0, 0, 0]; for (const e of W.edges) tr[(e.tr == null ? -1 : e.tr) + 1] += e.len;
    return { n, e: W.edges.length, big: !!W.big, bad, far: Math.round(far), lit: W.nodes.filter(q => q.lit).length, km: tr.map(v => Math.round(v / 100) / 10), bridges: W.bridges.length, ang: W.edges.filter(e => e.ang).length }; });
  check(net.big && net.n > 1000 && net.bad <= 24, 'one road network, routes found (a few real-map islands allowed) ' + JSON.stringify(net));
  check(net.km[3] + net.km[4] > 0.5 && net.km[1] > 20 && net.bridges >= 8 && net.ang > 300, 'main roads keep their traffic colours, angled roads and bridges');

  // ---- places ----
  const pl = await ev(() => { const H = window.__havoc, W = H.getW(), c = {}; for (const b of W.blocks) c[b.type] = (c[b.type] || 0) + 1;
    return { c, st: W.blocks.filter(b => b.type === 'store1').map(b => b.store).sort(), stations: (W.stations || []).map(s => s.kind).sort(), mechs: (W.mechs || []).length, schools: (W.schools || []).map(s => s.name), forSale: (W.forSale || []).length, pug: H.getW().id && [Math.round(H.PUG.obj.position.x), Math.round(H.PUG.obj.position.z)], lm: W.perthLM }; });
  const C = pl.c;
  check(C.gas >= 2 && C.bank === 1 && C.mech === 1 && C.school === 1 && C.construct === 1 && C.stadium === 1 && C.store1 === 3, 'every special block is placed ' + JSON.stringify(C));
  check(JSON.stringify(pl.st) === '["disguise","gun","jewel"]' && pl.mechs === 1 && pl.schools.length === 1, 'stores, mechanic, school and the dealer lot are built ' + JSON.stringify({ st: pl.st, stations: pl.stations, mechs: pl.mechs, schools: pl.schools, forSale: pl.forSale }));
  const real = await ev(() => { const H = window.__havoc, W = H.getW(); return { tiles: H.OSMB.tiles.size, structs: H.OSMB.byBid.size, hills: !!W.hills, top: Math.round(H.heightAt(17000, -2000)), roads: W.hills ? W.hills.roads.length : 0 }; });
  check(real.tiles > 0 && real.structs > 100, 'the real buildings stream in around you ' + JSON.stringify(real));
  check(real.hills && real.top > 150 && real.roads >= 8, 'the Darling Scarp is real ground with roads up it ' + JSON.stringify(real));

  // ---- every job point on dry land, clear of walls, and the car steps near a road ----
  const jobs = await ev(() => { const H = window.__havoc, W = H.getW(), bad = [];
    const box = (x, z) => W.boxes.some(b => b.kind !== 'tree' && x > b.x0 - 0.8 && x < b.x1 + 0.8 && z > b.z0 - 0.8 && z < b.z1 + 0.8);
    const road = (x, z) => { let d = 1e9; for (const e of W.edges) { const A = W.nodes[e.a], B = W.nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz; let t = ((x - A.x) * dx + (z - A.z) * dz) / l2; t = Math.max(0, Math.min(1, t)); d = Math.min(d, Math.hypot(A.x + dx * t - x, A.z + dz * t - z)); } return d; };
    const pt = (id, what, p, needRoad) => { if (!p) return; const [x, z] = p; if (H.waterAt(x, z)) bad.push(id + ' ' + what + ' in water'); if (box(x, z)) bad.push(id + ' ' + what + ' in a wall'); if (needRoad && road(x, z) > needRoad) bad.push(id + ' ' + what + ' ' + Math.round(road(x, z)) + ' m off the road'); };
    const defs = H.MISSIONS.perth; const ids = defs.map(d => d.id);
    for (const d of defs) { const own = /^j/.test(d.id);   // the shared jobs (airport heist, school) keep their own layouts off the street
      pt(d.id, 'giver', d.giver, own && 16);
      for (const s of d.steps) { if (s.t === 'sink') { if (!H.waterAt(s.at[0], s.at[1])) bad.push(d.id + ' sink point is dry'); continue; }
        if (s.t === 'cps') (s.pts || s.route || []).forEach((p, i) => pt(d.id, 'cp' + i, p, own && !s.route && 7));
        else if (s.at && s.t !== 'land' && s.t !== 'crack') pt(d.id, s.t, s.at, own && !s.foot && s.t !== 'steal' && s.t !== 'servo' && 12); } }
    return { ids, bad }; });
  check(jobs.ids.filter(i => /^j/.test(i)).length >= 200 && ['heist', 'flip', 'chain'].every(i => jobs.ids.includes(i)), 'Perth jobs: 200+ of its own across the city plus the heist, Flip It and Chain Reaction (' + jobs.ids.length + ')');
  check(jobs.bad.length === 0, 'every job point is on dry land and clear, and Perth\'s own driving ones are on the road ' + JSON.stringify(jobs.bad));
  const legacyIds = await ev(() => window.__havoc.MISSIONS.perthlegacy.map(d => d.id));
  check(['p1', 'p2', 'p3', 'p4', 'p5'].every(i => legacyIds.includes(i)), 'the legacy Perth keeps its own jobs (and their ids) ' + JSON.stringify(legacyIds));

  // ---- job cars appear where the job says ----
  for (const id of await ev(() => window.__havoc.MISSIONS.perth.filter(d => d.steps[0] && d.steps[0].t === 'steal' && d.steps[0].at).slice(0, 2).map(d => d.id))) {
    const r = await ev(id => { const H = window.__havoc, d = H.MISSIONS.perth.find(q => q.id === id), s = d.steps[0]; H.startMission(d);
      return new Promise(res => setTimeout(() => { const c = H.MIS.car; const out = c ? { d: Math.round(Math.hypot(c.x - s.at[0], c.z - s.at[1]) * 10) / 10, y: Math.round(c.y * 100) / 100, gy: Math.round(H.heightAt(c.x, c.z) * 100) / 100, sunk: !!c.sunk } : null; while (H.MIS.active) H.nextStep(); res(out); }, 1200)); }, id);
    check(r && r.d < 3 && !r.sunk && Math.abs(r.y - r.gy) < 1.2, id + ': the job car is waiting where it should be ' + JSON.stringify(r));
  }

  // ---- bridges hold a car up; the river sinks it ----
  const place = (x, z, h) => ev(([x, z, h]) => { const H = window.__havoc, v = H.G.player; v.place ? v.place(x, z, h, 0) : Object.assign(v, { x, z, h }); v.vx = v.vz = v.vy = 0; v.sunk = false; }, [x, z, h]);
  const decks = await ev(() => window.__havoc.getW().bridges.slice().sort((a, b) => (b.w1 - b.w0) - (a.w1 - a.w0)).slice(0, 3).map(b => { const s = (b.w0 + b.w1) / 2; return [b.ax + b.ux * s, b.az + b.uz * s, Math.atan2(b.ux, b.uz)]; }));
  for (const [x, z, h] of decks) {
    await place(x, z, h); await page.waitForTimeout(1500);
    const r = await ev(() => { const v = window.__havoc.G.player; return { x: Math.round(v.x), z: Math.round(v.z), y: Math.round(v.y * 100) / 100, sunk: !!v.sunk, wet: window.__havoc.waterAt(v.x, v.z) }; });
    check(!r.sunk && r.y > -0.3 && !r.wet, 'a car on the bridge deck stays up ' + JSON.stringify(r));
  }
  const wetAt = await ev(() => { const H = window.__havoc; for (let r = 0; r < 3000; r += 20) for (let a = 0; a < 6.28; a += 0.2) { const x = Math.round(Math.cos(a) * r), z = Math.round(500 + Math.sin(a) * r); if (H.waterAt(x, z) && H.waterAt(x + 30, z) && H.waterAt(x - 30, z) && H.waterAt(x, z + 30) && H.waterAt(x, z - 30)) return [x, z]; } return [0, 214]; });   // Perth Water, south of the city
  await place(wetAt[0], wetAt[1], 0); await page.waitForTimeout(2500);
  const sink = await ev(w => { const H = window.__havoc, v = H.G.player; return { at: w, wet: H.waterAt(w[0], w[1]), y: Math.round(v.y * 100) / 100, sunk: !!v.sunk, onFoot: !!H.G.onFoot }; }, wetAt);
  check(sink.wet && (sink.sunk || sink.onFoot || sink.y < -0.3), 'Perth Water sinks a car ' + JSON.stringify(sink));
  await ev(() => { const H = window.__havoc; if (H.G.onFoot && H.resetPlayerCar) H.resetPlayerCar(); });

  // ---- traffic: heavier and slower where the map was red ----
  const tw = await ev(() => { const H = window.__havoc, W = H.getW(), pick = [0, 0, 0, 0, 0], len = [0, 0, 0, 0, 0];
    const p = H.lanePool(0, 0, 900); for (const e of p.es) len[(e.tr == null ? -1 : e.tr) + 1] += e.len;
    for (let k = 0; k < 4000; k++) { const e = H.poolPick(p); pick[(e.tr == null ? -1 : e.tr) + 1]++; }
    const per = pick.map((n, i) => len[i] ? n / 4000 / (len[i] / len.reduce((a, b) => a + b)) : 0);
    const spd = W.edges.reduce((o, e) => { const i = (e.tr == null ? -1 : e.tr) + 1; o[i] = H.roadSpeed(e); return o; }, []);
    const busy = H.trafficMul(-14, -45); W._tm = null; const quiet = H.trafficMul(-1700, -1300); W._tm = null;
    return { per: per.map(v => Math.round(v * 100) / 100), spd, busy: Math.round(busy * 100) / 100, quiet: Math.round(quiet * 100) / 100 }; });
  check(tw.per[3] > tw.per[1] && tw.per[1] > tw.per[0] && tw.per[2] > tw.per[1], 'cars appear more often on red roads than green, and least on back streets ' + JSON.stringify(tw.per));
  check(tw.spd[1] > tw.spd[2] && tw.spd[2] > tw.spd[3] && tw.spd[3] > tw.spd[4], 'green roads are quick, red ones slow ' + JSON.stringify(tw.spd));
  check(tw.busy > tw.quiet, 'more cars around the city than out in the suburbs ' + JSON.stringify({ busy: tw.busy, quiet: tw.quiet }));
  await place(-14, -45, 0); await page.waitForTimeout(20000);
  const cars = await ev(() => { const H = window.__havoc, L = H.VEH.list.filter(v => v.kind === 'traffic'); return { n: L.length, moving: L.filter(v => Math.hypot(v.vx, v.vz) > 1.5).length, routed: L.filter(v => v.ai && v.ai.next != null && v.ai.next >= 0).length }; });
  check(cars.n >= 8 && cars.moving >= cars.n * 0.4 && cars.routed >= cars.n * 0.8, 'traffic drives around the city ' + JSON.stringify(cars));

  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`perth: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
