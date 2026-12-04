// v45 Perth jobs at real places: Terminal Transfer, Ground Stop, Umbrella Season, Hot Chips
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'pj';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'medium', trafficDensity: 10, pedDensity: 20, police: 'off', time: 'night', weather: 'clear' }); });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(2500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const IDS = ['jxtransfer', 'jxgrounded', 'jxbrollies', 'jxchips'];
  const L = await page.evaluate(ids => { const H = window.__havoc, W = H.getW(), M = H.MISSIONS[W.id]; return ids.map(id => { const d = M.find(q => q.id === id); return d ? { id, name: d.name, tier: d.tier, area: d.area, giver: d.giver.map(Math.round), steps: d.steps.map(s => s.t + (s.at ? '@' + s.at.map(Math.round) : '')), blurb: d.blurb } : { id, missing: 1 }; }); }, IDS);
  for (const l of L) console.log('job', JSON.stringify(l));
  ok(L.every(l => !l.missing), 'all four jobs are on the board');
  // how far T1 to T4 is by road, against the time limit
  const RD = await page.evaluate(() => { const H = window.__havoc, W = H.getW(), d = H.MISSIONS[W.id].find(q => q.id === 'jxtransfer'); if (!d) return null;
    const near = (x, z) => { let b = -1, bd = 1e18; W.nodes.forEach((n, i) => { if (!n.edges.some(e => (W.edges[e].cls || 0) <= 2)) return; const q = (n.x - x) ** 2 + (n.z - z) ** 2; if (q < bd) { bd = q; b = i; } }); return b; };
    const a = d.steps[0].at, b = d.steps[1].at, na = near(a[0], a[1]), nb = near(b[0], b[1]), r = H.routeTo(W, nb);
    return { road: Math.round(r.dist[na]), straight: Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])), time: d.time }; });
  console.log('T1 to T4', JSON.stringify(RD));
  // --- Terminal Transfer: pick up at T1, drop at T4
  const st = async () => page.evaluate(() => { const H = window.__havoc, M = H.MIS; return { active: M.active ? M.active.id : null, idx: M.idx, t: M.s ? M.s.st.t : null, obj: (document.querySelector('#objective') || {}).textContent || '', cash: M.cash, done: Object.keys(M.done).filter(k => k.startsWith('jx')) }; });
  const startJob = id => page.evaluate(id => { const H = window.__havoc, W = H.getW(), d = H.MISSIONS[W.id].find(q => q.id === id); H.startMission(d); }, id);
  await startJob('jxtransfer'); await sleep(1500);
  await page.evaluate(() => { const H = window.__havoc, s = H.MIS.s, a = s.st.at, v = H.G.player; v.place(a[0] + 6, a[1] + 6, 0, 0); v.speed = 0; });
  let S = null; for (let i = 0; i < 90; i++) { await sleep(1000); await page.evaluate(() => { const v = window.__havoc.G.player; if (v) v.speed = 0; }); S = await st(); if (S.idx >= 1 || !S.active) break; }
  console.log('transfer after pickup', JSON.stringify(S)); ok(S.active === 'jxtransfer' && S.idx === 1, 'Terminal Transfer: the pilot gets in at T1');
  await page.evaluate(() => { const H = window.__havoc, a = H.MIS.s.st.at, v = H.G.player; v.place(a[0], a[1], 0, 0); v.speed = 0; });
  for (let i = 0; i < 40; i++) { await sleep(1000); S = await st(); if (!S.active) break; }
  console.log('transfer end', JSON.stringify(S)); ok(!S.active && S.done.includes('jxtransfer'), 'Terminal Transfer passes at T4');
  // --- Hot Chips: a gentle drive to Cottesloe
  await startJob('jxchips'); await sleep(1500); S = await st(); console.log('chips', JSON.stringify(S)); ok(S.t === 'goto', 'Hot Chips is a delivery');
  await page.evaluate(() => { const H = window.__havoc, a = H.MIS.s.st.at, v = H.G.player; v.place(a[0], a[1], 0, 0); v.speed = 0; });
  for (let i = 0; i < 40; i++) { await sleep(1000); S = await st(); if (!S.active) break; }
  console.log('chips end', JSON.stringify(S)); ok(!S.active && S.done.includes('jxchips'), 'Hot Chips passes at Cottesloe');
  // --- Umbrella Season: at night every umbrella goes up for the job, and running them over counts
  await startJob('jxbrollies'); await sleep(1500);
  await page.evaluate(() => { const H = window.__havoc, a = H.MIS.s.st.at, v = H.G.player; v.place(a[0] + 40, a[1], 0, 0); v.speed = 0; });
  let U = null; for (let i = 0; i < 60; i++) { await sleep(1000); U = await page.evaluate(() => { const H = window.__havoc, B = H.BEACH, a = H.MIS.s.st.at; return { all: B.allUmb, frac: +B.frac.toFixed(2), umbs: B.umbs.length, inZone: B.umbs.filter(s => Math.hypot(s.x - a[0], s.z - a[1]) < H.MIS.s.st.r).length, on: B.polys.filter(p => p.on).length }; }); if (U.umbs >= 15) break; }
  console.log('umbrellas', JSON.stringify(U)); ok(U.all && U.inZone >= 15, 'Umbrella Season: at least 15 umbrellas up at night');
  await page.evaluate(() => { const H = window.__havoc, a = H.MIS.s.st.at; H.CAM.free = [[a[0] + 70, 22, a[1] + 40], [a[0], 0, a[1]]]; });
  await sleep(3000); await page.screenshot({ path: `${SP}/${TAG}_brollies.png` });
  await page.evaluate(() => { window.__havoc.CAM.free = null; });
  for (let k = 0; k < 40; k++) {
    const go = await page.evaluate(() => { const H = window.__havoc, B = H.BEACH, V = H.G.player; if (!V || !H.MIS.active) return null; const s = B.umbs.slice().sort((a, b) => Math.hypot(a.x - V.x, a.z - V.z) - Math.hypot(b.x - V.x, b.z - V.z))[0]; if (!s) return null; const h = s.h + Math.PI / 2; V.place(s.x - Math.sin(h) * 9, s.z - Math.cos(h) * 9, h, 0); return H.MIS.s.n; });
    if (go === null) break;
    await page.keyboard.down('KeyW');
    for (let j = 0; j < 40; j++) { await sleep(150); const dn = await page.evaluate(() => { const H = window.__havoc; return H.MIS.s && H.MIS.s.st.t === 'brollies' ? H.MIS.s.n : -1; }); if (dn === -1 || dn > go) break; }
    await page.keyboard.up('KeyW');
    S = await st(); if (!S.active) break;
  }
  console.log('brollies props', await page.evaluate(() => window.__havoc.G.stats.props));
  await page.evaluate(() => { const v = window.__havoc.G.player; if (v) v.speed = 0; });
  S = await st(); console.log('brollies end', JSON.stringify(S)); ok(!S.active && S.done.includes('jxbrollies'), 'Umbrella Season passes after 15 umbrellas');
  const after = await page.evaluate(() => ({ all: window.__havoc.BEACH.allUmb })); ok(after.all === false, 'umbrellas go back to the time of day afterwards');
  // --- Ground Stop: bring T1 down
  await startJob('jxgrounded'); await sleep(1500); S = await st(); console.log('grounded', JSON.stringify(S)); ok(S.t === 'termdown', 'Ground Stop asks for T1');
  await page.evaluate(() => { const H = window.__havoc, R = H.termByK('T1'), v = H.G.player; v.place(R.kerb.x + R.kerb.nx * 60, R.kerb.z + R.kerb.nz * 60, 0, 0); v.speed = 0; });
  await sleep(4000); S = await st(); console.log('grounded near', JSON.stringify(S)); ok(S.active === 'jxgrounded', 'Ground Stop still running while T1 stands');
  await page.evaluate(() => { const H = window.__havoc, R = H.termByK('T1'); H.OSMB.gone.add(R.id); });
  for (let i = 0; i < 30; i++) { await sleep(1000); S = await st(); if (!S.active) break; }
  console.log('grounded end', JSON.stringify(S)); ok(!S.active && S.done.includes('jxgrounded'), 'Ground Stop passes when T1 is down');
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
