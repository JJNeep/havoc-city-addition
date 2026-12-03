// Volt RR backflips made easy: a quick tap of S flips it all the way round and lands it; works off a ramp and on the thrusters;
// holding W still doesn't flip it
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 900, height: 520 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'test', quality: 'low', police: 'off', time: 'day', weather: 'clear' }); });
  await page.click('.mapcard[data-map="test"]'); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  await page.evaluate(() => { window.__havoc.MIS.unlocked.voltbike = true; });
  const ride = async () => {
    for (let i = 0; i < 40; i++) { const ok = await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; return !H.G.down && (!H.G.onFoot || (p && p.active && !p.rag)); }); if (ok) break; await page.waitForTimeout(250); }
    if (await page.evaluate(() => { const H = window.__havoc; return !H.G.onFoot && H.G.player && H.G.player.cfg.body === 'voltbike'; })) return;
    await page.evaluate(() => { const H = window.__havoc; if (!H.G.onFoot) H.toggleVehicle(); });
    for (let i = 0; i < 20; i++) { await page.waitForTimeout(200); if (await page.evaluate(() => window.__havoc.G.onFoot)) break; }
    await page.waitForTimeout(400);
    await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p, v = H.VEH.list.find(v => v.cfg.body === 'voltbike' && !v.wrecked); p.x = v.x + 1.6; p.z = v.z + 0.5; p.y = H.heightAt(p.x, p.z); H.toggleVehicle(); });
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(250); if (await page.evaluate(() => !window.__havoc.G.onFoot && !!window.__havoc.G.player)) break; }
    await page.waitForTimeout(400);
  };
  // drop it from a height (or put it in the air some other way), press keys at the right moments, then watch it land
  const trial = async (label, setup, keys) => {
    await ride();
    await page.evaluate(setup);
    const f0 = await page.evaluate(() => window.__havoc.G.stats.flips || 0);
    for (const [k, down, ms] of keys) { if (down === 'down') await page.keyboard.down(k); else if (down === 'up') await page.keyboard.up(k); else await page.waitForTimeout(ms); }
    let minTurn = 0;
    for (let i = 0; i < 60; i++) { const r = await page.evaluate(() => { const v = window.__havoc.G.player; return v ? { g: v.onGround, t: (v.flipAcc || 0) / (2 * Math.PI) } : null; }); if (!r || r.g) break; minTurn = Math.min(minTurn, r.t); await page.waitForTimeout(100); }
    for (const k of ['KeyS', 'KeyW', 'KeyJ']) await page.keyboard.up(k);
    await page.waitForTimeout(500);
    const r = await page.evaluate(f0 => { const H = window.__havoc, v = H.G.player; return { thrown: !v || H.G.onFoot, flips: (H.G.stats.flips || 0) - f0, feed: [...document.querySelectorAll('#feed .msg')].map(e => e.textContent).filter(t => /flip/i.test(t)).slice(-1)[0] || '' }; }, f0);
    console.log(label.padEnd(34), JSON.stringify(r), '| deepest spin', minTurn.toFixed(2), 'turns');
  };
  const drop = h => `(() => { const H = window.__havoc, v = H.G.player; v.x = 100; v.z = -120; v.h = Math.PI / 2; v.y = H.heightAt(v.x, v.z) + ${h}; v.vx = 20; v.vz = 0; v.vy = 3; v.onGround = false; v.tumble = false; v.pit = v.pitV = v.rollV = v.roll = 0; v.flipAcc = 0; v.air = 1; v.airT = 0; v.jetUsed = false; v.health = v.maxHp; })()`;
  await trial('tap S (0.15 s), 12 m drop', drop(12), [['KeyS', 'down'], [0, 0, 150], ['KeyS', 'up']]);
  await trial('tap S (0.08 s), 8 m drop', drop(8), [['KeyS', 'down'], [0, 0, 80], ['KeyS', 'up']]);
  await trial('hold W only, 12 m drop', drop(12), [['KeyW', 'down'], [0, 0, 900], ['KeyW', 'up']]);
  // off the big kicker in the ramp row at about 85 km/h, tap S once airborne
  await trial('off the 5 m kicker, tap S', `(() => { const H = window.__havoc, W = H.getW(), v = H.G.player; const s = W.shapes.filter(s => s.kind === 'kicker' && Math.abs(s.z + 70) < 1).sort((a, b) => b.len - a.len)[0]; v.x = s.x - 30; v.z = -70; v.y = H.heightAt(v.x, v.z); v.h = Math.PI / 2; v.vx = 24; v.vz = 0; v.vy = 0; v.onGround = true; v.pit = v.pitV = 0; v.flipAcc = 0; v.health = v.maxHp; H.CAM.h = v.h; window.__k = s; })()`,
    [['KeyW', 'down'], [0, 0, 1600], ['KeyW', 'up'], [0, 0, 300], ['KeyS', 'down'], [0, 0, 150], ['KeyS', 'up']]);
  // on the thrusters: hover up with J, tap S, let go of J
  await trial('thrusters: J, tap S, release', drop(2), [['KeyJ', 'down'], [0, 0, 700], ['KeyS', 'down'], [0, 0, 150], ['KeyS', 'up'], [0, 0, 150], ['KeyJ', 'up']]);
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
