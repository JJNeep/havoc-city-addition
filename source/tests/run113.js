// bigger construction sites: two blocks with the street closed, a long stunt run; the Flip It job can be done
// there on the dirt bike (full throttle from the start of the run, S in the air), and the chain reaction still works
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'neon';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'low', police: 'off', time: 'day', weather: 'clear' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.__havoc.G.player && !window.__havoc.G.onFoot)) break; await page.waitForTimeout(300); }
  let pass = 0, fail = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); ok ? pass++ : fail++; };
  const site = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), c = W.blocks.find(b => b.type === 'construct'); if (!c) return null;
    const inC = (x, z, pad) => x > c.x0 - (pad || 0) && x < c.x1 + (pad || 0) && z > c.z0 - (pad || 0) && z < c.z1 + (pad || 0);
    const edgesIn = W.edges.filter(e => { const A = W.nodes[e.a], B = W.nodes[e.b]; return inC((A.x + B.x) / 2, (A.z + B.z) / 2); }).length;
    const idsOk = W.edges.every((e, i) => e.id === i) && W.nodes.every(n => n.edges.every(id => W.edges[id] && (W.edges[id].a === n.id || W.edges[id].b === n.id)));
    // mission points that now land inside the site (other than the site's own jobs)
    const stray = [];
    for (const d of H.MISSIONS[W.id] || []) { if (d.id === 'flip' || d.id === 'chain') continue; const pts = [d.giver, ...(d.steps || []).map(s => s.at)].filter(Boolean); for (const p of pts) if (inC(p[0], p[1], -2)) stray.push(d.id); }
    const blocked = [];
    for (const d of (H.MISSIONS[W.id] || []).filter(d => d.id === 'flip' || d.id === 'chain')) for (const p of [d.giver, ...(d.steps || []).map(s => s.at)].filter(Boolean)) { const tmp = []; W.boxGrid.query(p[0] - 0.5, p[1] - 0.5, p[0] + 0.5, p[1] + 0.5, tmp); if (tmp.some(b => p[0] > b.x0 - 0.4 && p[0] < b.x1 + 0.4 && p[1] > b.z0 - 0.4 && p[1] < b.z1 + 0.4 && b.h > H.heightAt(p[0], p[1]) + 0.3)) blocked.push(d.id); }
    const parkedIn = W.parked.filter(p => inC(p.x, p.z)).length;
    return { size: [+(c.x1 - c.x0).toFixed(0), +(c.z1 - c.z0).toFixed(0)], edgesIn, idsOk, stray, blocked, parkedIn, ramps: W.ramps.filter(r => inC(r.x, r.z)).map(r => [r.len, r.h]) };
  });
  check(site && site.size[0] * site.size[1] > 5000 && site.edgesIn === 0 && site.idsOk && !site.stray.length && !site.blocked.length && !site.parkedIn, 'the site is bigger, the street inside it is gone, nothing is in the way ' + JSON.stringify(site));
  // Flip It: take the dirt bike and ride the stunt run
  await page.evaluate(() => { const H = window.__havoc; H.settings.damage = 'arcade'; const d = H.MISSIONS[H.getW().id].find(q => q.id === 'flip'); H.G.player.vx = H.G.player.vz = 0; H.toggleVehicle(); H.startMission(d); });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { const H = window.__havoc; H.enterVehicle(H.MIS.car); });
  await page.waitForTimeout(1500);
  const ride = await page.evaluate(() => new Promise(res => {
    const H = window.__havoc, v = H.G.player, K = H.KEYS; if (!v || !v.bike) return res({ err: 'not on the bike' });
    const x0 = v.x, z0 = v.z; let rel = null, land = null, maxKmh = 0, air = 0, t0 = performance.now(), took = null, phase = 0, airT = 0, last = performance.now();
    H.MIS.lastFlip = null;
    const id = setInterval(() => {
      const now = performance.now(); maxKmh = Math.max(maxKmh, Math.hypot(v.vx, v.vz) * 3.6);
      if (!v.onGround) { airT += (now - last) / 1000; air = Math.max(air, v.y - H.heightAt(v.x, v.z)); if (took == null) took = Math.round(Math.hypot(v.x - x0, v.z - z0)); }
      last = now;
      if (phase === 0) { K.KeyW = true; if (!v.onGround && took != null) { K.KeyW = false; phase = 1; } }
      if (phase === 1) { K.KeyS = true; if (v.flipAcc < -4.6) { K.KeyS = false; phase = 2; rel = { acc: +v.flipAcc.toFixed(2), pitV: +v.pitV.toFixed(2), t: +airT.toFixed(2) }; } }
      if (phase === 2) land = { acc: +v.flipAcc.toFixed(2), pit: +v.pit.toFixed(2), t: +airT.toFixed(2) };
      if ((phase >= 1 && v.onGround) || now - t0 > 90000 || H.G.onFoot) {
        K.KeyW = false; K.KeyS = false; clearInterval(id);
        res({ rel, land, took, maxKmh: Math.round(maxKmh), air: +air.toFixed(1), pit: +v.pit.toFixed(2), flip: H.MIS.lastFlip, onFoot: H.G.onFoot, wrecked: v.wrecked });
      }
    }, 8);
  }));
  await page.waitForTimeout(2500);
  const mis = await page.evaluate(() => ({ active: !!window.__havoc.MIS.active, done: !!(window.__havoc.MIS.done || {}).flip }));
  check(ride.flip && ride.flip.type === 'back' && !ride.onFoot, 'full throttle down the run, S in the air: a backflip, landed ' + JSON.stringify(ride));
  check(!mis.active, 'Flip It passed ' + JSON.stringify(mis));
  await page.screenshot({ path: SP + `/test/site-${MAP}.png` });
  // the chain reaction still runs: ram the pipes
  const chain = await page.evaluate(() => new Promise(res => {
    const H = window.__havoc, S = H.CON.site; if (!S) return res('no site');
    H.conTrigger('hero'); const t0 = performance.now();
    const id = setInterval(() => { const tw = S.towerBox.struct; if (H.CON.state === 'done' || performance.now() - t0 > 60000) { clearInterval(id); res({ state: H.CON.state, tower: tw ? tw.state : null }); } }, 200);
  }));
  check(chain.state === 'done' && chain.tower, 'chain reaction: pipes, tanks, crane, tower ' + JSON.stringify(chain));
  // a look from above
  await page.evaluate(() => { const H = window.__havoc, W = H.getW(), c = W.blocks.find(b => b.type === 'construct'), cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2; H.CAM.free = [[cx + 30, 75, cz + 70], [cx, 0, cz]]; });
  await page.waitForTimeout(2000); await page.screenshot({ path: SP + `/test/site-top-${MAP}.png` });
  check(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 5)));
  console.log(`${MAP}: ${pass} passed, ${fail} failed`);
  await browser.close();
})();
