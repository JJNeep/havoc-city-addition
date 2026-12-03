// people inside buildings: breaking a building open shows the people on the storeys around the hole; they stay on
// their floor, run from the noise, fall to the floor below when theirs is knocked out, and die when it comes down
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'nyc';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear', voxel: 1 }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  // a mid-rise building near the player, 3-8 storeys, big enough to furnish
  const b = await page.evaluate(() => {
    const H = window.__havoc, p = H.G.player;
    const L = H.STR.list.filter(s => s.kind === 'bldg' && !s.state && !s.vox && s.top - s.y0 > 10 && s.top - s.y0 < 30 && (s.x1 - s.x0) > 9 && (s.z1 - s.z0) > 9).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - p.x, (a.z0 + a.z1) / 2 - p.z) - Math.hypot((b.x0 + b.x1) / 2 - p.x, (b.z0 + b.z1) / 2 - p.z));
    const s = L[0]; if (!s) return null;
    return { i: H.STR.list.indexOf(s), x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, y0: s.y0, top: s.top };
  });
  check(!!b, 'found a building ' + JSON.stringify(b));
  // knock a hole in its side at the second storey
  const hole = await page.evaluate(b => {
    const H = window.__havoc, s = H.STR.list[b.i], z = (b.z0 + b.z1) / 2;
    const n = H.voxCarve(s, b.x0, b.y0 + 5, z, 2.6, 3, false, 0);
    const V = s.vox, ppl = H.PED.list.filter(p => p.active && p.indoor && p.indoor.s === s);
    return { n, levels: V && V.levels, floors: [...(s.indoorFloors || [])], people: ppl.length, ys: ppl.map(p => +(p.y - s.y0).toFixed(1)), inside: ppl.every(p => p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1) };
  }, b);
  check(hole.people >= 2 && hole.inside, 'people on the storeys around the hole ' + JSON.stringify(hole));
  await page.evaluate(b => { const H = window.__havoc, z = (b.z0 + b.z1) / 2; H.CAM.free = [[b.x0 - 9, b.y0 + 6, z - 3], [b.x0 + 4, b.y0 + 4.5, z]]; }, b);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: SP + `/test/indoor-${MAP}.png` });
  const after = await page.evaluate(b => {
    const H = window.__havoc, s = H.STR.list[b.i], V = s.vox, ppl = H.PED.list.filter(p => p.active && p.indoor && p.indoor.s === s);
    return { people: ppl.length, onFloors: ppl.every(p => Math.abs((p.y - s.y0) / V.sy - Math.round((p.y - s.y0) / V.sy)) < 0.01), inside: ppl.every(p => p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1), states: ppl.map(p => p.state), moved: ppl.some(p => p.sp > 0.1 || p.state !== 'idle') };
  }, b);
  check(after.people >= 2 && after.onFloors && after.inside, 'still standing on their floors, inside, a few seconds later ' + JSON.stringify(after));
  // knock the floor out from under someone upstairs
  const drop = await page.evaluate(b => {
    const H = window.__havoc, s = H.STR.list[b.i], V = s.vox, up = H.PED.list.find(p => p.active && p.indoor && p.indoor.s === s && p.indoor.iy > 0);
    if (!up) return null;
    const y0 = up.y, iy = up.indoor.iy; H.voxCarve(s, up.x, up.y - V.sy * 0.5, up.z, 2.2, 0, false, 0);
    const ix = Math.floor((up.x - s.x0) / V.sx), iz = Math.floor((up.z - s.z0) / V.sz);
    return { slot: up.slot, y0: +(y0 - s.y0).toFixed(1), slabUnder: V.occ[V.id(ix, iy - 1, iz)], rag: !!up.rag };
  }, b);
  if (drop) {
    // ragdolls take at most 3 physics steps a frame, so on a slow test machine the fall plays in slow motion: give it time
    let fell;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(500);
      fell = await page.evaluate(([b, slot]) => {
      const H = window.__havoc, s = H.STR.list[b.i], p = H.PED.list[slot], R = p.rag;
      const x = R ? R.pos[24] : p.x, z = R ? R.pos[26] : p.z, y = R ? R.pos[25] : p.y;
      const st = R ? { still: R.still, asleep: R.asleep } : null; return { st, rag: !!R, indoorAgain: !!p.indoor, y: +(y - s.y0).toFixed(1), inBounds: x > s.x0 - 1 && x < s.x1 + 1 && z > s.z0 - 1 && z < s.z1 + 1 };
      }, [b, drop.slot]);
      if ((fell.rag || fell.indoorAgain) && fell.y < drop.y0 - 0.5) break;
    }
    fell.fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
    check((fell.rag || fell.indoorAgain) && fell.y < drop.y0 - 0.5 && fell.inBounds, 'the floor went: they dropped to the storey below, still in the building ' + JSON.stringify({ drop, ...fell }));
  } else check(false, 'nobody upstairs to drop');
  // bring it down
  const down = await page.evaluate(b => { const H = window.__havoc, s = H.STR.list[b.i]; const ppl = H.PED.list.filter(p => p.active && p.indoor && p.indoor.s === s); H.collapseStruct(s, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2); return ppl.map(p => p.slot); }, b);
  await page.waitForTimeout(2500);
  const dead = await page.evaluate(slots => slots.map(i => { const p = window.__havoc.PED.list[i]; return { dead: !!p.dead, indoor: !!p.indoor }; }), down);
  check(dead.length > 0 && dead.every(d => d.dead && !d.indoor), 'the building came down on them ' + JSON.stringify(dead));
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
