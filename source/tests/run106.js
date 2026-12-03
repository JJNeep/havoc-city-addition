// voxel holes in multiplayer: an explosion and a ram on one screen knock out the same blocks on the other
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], MAP = 'neon';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const mock = fs.readFileSync(SP + '/test/mockroom-strict.js', 'utf8');
  const errs = [];
  const mk = async tag => {
    const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } }); const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(tag + ' pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
    await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
    await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('**/fonts.gstatic.com/**', r => r.abort());
    await page.addInitScript(mock);
    return page;
  };
  const A = await mk('A'), B = await mk('B');
  const relay = (from, to) => from.exposeFunction('__netOut', msg => { to.evaluate(m => window.__netIn && window.__netIn(m), msg).catch(() => { }); });
  await relay(A, B); await relay(B, A);
  const start = async P => { await P.goto('file://' + SP + '/test/index.html'); await P.waitForTimeout(800); await P.evaluate(m => Object.assign(window.__havoc.settings, { map: m, trafficDensity: 30, pedDensity: 30, quality: 'low', time: 'day', police: 'off' }), MAP); await P.click(`.mapcard[data-map="${MAP}"]`); await P.click('#playBtn'); };
  const waitFor = async (P, fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await P.evaluate(fn)) return true; await P.waitForTimeout(250); } return false; };
  await start(A); await A.waitForTimeout(1500); await start(B);
  console.log('connected:', await waitFor(B, () => window.__havoc.NET.players.size > 0, 20000));
  // a building near A, the same index on both sides
  const idx = await A.evaluate(() => { const H = window.__havoc, v = H.G.player; const s = H.STR.list.filter(s => !s.state && s.kind === 'bldg' && s.top - s.y0 > 12).sort((a, b) => Math.hypot(a.x0 - v.x, a.z0 - v.z) - Math.hypot(b.x0 - v.x, b.z0 - v.z))[0]; return H.STR.list.indexOf(s); });
  // an explosion against its wall (sent to B as an ordinary blast), and a ram (sent as a voxel message)
  await A.evaluate(i => { const H = window.__havoc, s = H.STR.list[i]; H.explode(s.x0 - 0.5, s.y0 + 2, (s.z0 + s.z1) / 2, 2, 'hero', null, false); H.voxCarve(s, s.x1, s.y0 + 1, (s.z0 + s.z1) / 2, 2.2, 5, true); }, idx);
  const left = P => P.evaluate(i => { const s = window.__havoc.STR.list[i]; return s.vox ? s.vox.left + '/' + s.vox.total + ' cells ' + Array.from(s.vox.occ).reduce((a, b) => a + b, 0) : 'not voxelised'; }, idx);
  console.log('A:', await left(A));
  await waitFor(B, () => window.__havoc.STR.list.some(s => s.vox), 15000);
  await B.waitForTimeout(3000);
  console.log('B:', await left(B));
  console.log('A later:', await left(A));   // the weight above a hole settles a moment after the hit, on both screens
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
