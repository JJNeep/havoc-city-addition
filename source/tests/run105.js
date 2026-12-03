// Roadster: sinks, stays in the car, flies back out with J, and flies as fast as it drives; Cybertruck: 250 km/h and 950 HP
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(800);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'test', quality: 'low', police: 'off', time: 'day', weather: 'clear' }); window.__havoc.MIS.unlocked.roadster = true; });
  await page.click('#garageBtn'); await page.waitForTimeout(800);
  for (let i = 0; i < 2; i++) { await page.evaluate(() => { const b = [...document.querySelectorAll('#garage button')].find(b => /Roadster/.test(b.textContent)); if (b) b.click(); }); await page.waitForTimeout(500); }
  await page.click('#garageBack'); await page.waitForTimeout(600);
  await page.click('.mapcard[data-map="test"]'); await page.evaluate(() => document.querySelector('#playBtn').click()); await page.waitForTimeout(3500);
  console.log('car:', await page.evaluate(() => { const v = window.__havoc.G.player; return v.cfg.body + ' top ' + Math.round(v.st.top * 3.6) + ' km/h'; }));
  // drop it in the gap-jump pond
  await page.evaluate(() => { const H = window.__havoc, W = H.getW(), v = H.G.player, w = W.waters.find(w => w.z1 - w.z0 < 30); v.x = (w.x0 + w.x1) / 2; v.z = (w.z0 + w.z1) / 2; v.y = 0.5; v.vx = v.vz = 0; v.vy = 0; v.onGround = false; });
  for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); if (await page.evaluate(() => { const v = window.__havoc.G.player; return v && v.sunk; })) break; }
  await page.waitForTimeout(3000);
  console.log('sunk:', await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return JSON.stringify({ inCar: !!v && !H.G.onFoot, sunk: v && v.sunk, y: v && +v.y.toFixed(2), tip: [...document.querySelectorAll('#feed .msg')].map(e => e.textContent).filter(t => /Sunk/.test(t)).join('') }); }));
  await page.keyboard.down('KeyJ'); await page.waitForTimeout(1500);
  console.log('J held:', await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return JSON.stringify({ sunk: v.sunk, y: +v.y.toFixed(1), jet: !!v.jetOn, out: v.y > 1 }); }));
  // keep flying, full throttle forward: how fast does it get?
  await page.evaluate(() => { const v = window.__havoc.G.player; v.air = 1; v.h = Math.PI / 2; window.__havoc.CAM.h = v.h; v.x = -300; v.z = -150; v.y = 30; });
  await page.keyboard.down('KeyW');
  let top = 0; for (let i = 0; i < 30; i++) { await page.waitForTimeout(250); const s = await page.evaluate(() => { const v = window.__havoc.G.player; if (v.air < 0.3) v.air = 1; return v.jetOn ? Math.hypot(v.vx, v.vz) * 3.6 : 0; }); top = Math.max(top, s); }
  await page.keyboard.up('KeyW'); await page.keyboard.up('KeyJ');
  console.log('fastest flying speed:', Math.round(top), 'km/h');
  // the Cybertruck's numbers
  console.log('cybertruck:', await page.evaluate(() => { const H = window.__havoc, cfg = Object.assign({}, H.G.player.cfg, { body: 'cybertruck' }); const v = new H.Vehicle(cfg, 'parked'); const r = { top: Math.round(v.st.top * 3.6), hp: v.maxHp, mass: v.st.mass }; v.remove(); const others = Object.entries(window.__havoc.BODIES || {}).length; return JSON.stringify(r); }));
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
