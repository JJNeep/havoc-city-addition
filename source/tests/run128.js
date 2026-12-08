// v46 splat: a long fall on foot (or a ragdoll coming down from high up) ends in a flat, gory splat; short falls and
// parachute landings don't.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'splat', MAP = process.argv[5] || 'neon';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', trafficDensity: 10, pedDensity: 40, police: 'off', time: 'day', weather: 'clear', gore: 'low' }); }, MAP);
  await page.click(`.mapcard[data-map="${MAP}"]`); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
  await sleep(2500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const out = async () => { await page.evaluate(() => { const H = window.__havoc; if (!H.G.onFoot) H.toggleVehicle(); }); await sleep(900); };
  const st = () => page.evaluate(() => { const H = window.__havoc, p = H.HERO.p, R = p && p.rag; return { foot: H.G.onFoot, down: H.G.down, hp: Math.round(H.HERO.hp), y: p ? +p.y.toFixed(1) : null, rag: !!R, splat: !!(R && R.splat), det: R ? Object.keys(R.det).length : 0, banner: document.querySelector('#bannerSub') ? document.querySelector('#bannerSub').textContent : '', bannerOn: !document.querySelector('#banner').hidden }; });
  // drop the hero from h metres up already falling at v m/s (the test browser runs the game slowly, so a long fall
  // starts just above the ground at the speed it would have reached)
  const drop = async (h, v, chute) => {
    await page.evaluate(([h, v, chute]) => { const H = window.__havoc, p = H.HERO.p; p.y = H.heightAt(p.x, p.z) + h; H.HERO.vy = -v; if (chute) H.HERO.chute = { t: 1, turn: 0, bank: 0, pitch: 0 }; }, [h, v, chute]);
    let S = null;
    for (let i = 0; i < 80; i++) { await sleep(250); S = await st(); if (S.down || S.splat) break; const g = await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; return p && !p.rag ? +(p.y - H.heightAt(p.x, p.z)).toFixed(2) : 0; }); if (g < 0.05 && i > 1) break; }
    await sleep(400); return st();
  };
  const heal = () => page.evaluate(() => { const H = window.__havoc; H.HERO.hp = 100; H.HERO.hurtT = 0; });
  // 1) a 6 m drop: hurts, no splat
  await out(); let S = await drop(6, 0); console.log('6 m', JSON.stringify(S));
  ok(S.foot && !S.down && !S.splat && S.hp > 0, 'a 6 m drop is survivable, no splat');
  // 2) coming in under a parachute: no splat
  await heal(); S = await drop(3, 5, true); console.log('parachute', JSON.stringify(S));
  ok(!S.down && !S.splat, 'landing under a parachute is no splat');
  // 3) hitting the ground at 21 m/s (a 14 m drop): a hard landing, still no splat
  await heal(); S = await drop(2, 21); console.log('21 m/s', JSON.stringify(S));
  ok(!S.down && !S.splat, 'a 14 m drop hurts but is no splat');
  // 4) hitting the ground at 34 m/s (a 36 m drop, no parachute): splat
  await heal(); await page.evaluate(() => { window.__havoc.HERO.chute = { t: 0, free: true }; });
  S = await drop(3, 34);
  await page.screenshot({ path: `${SP}/${TAG}_0.png` });
  await sleep(1200); S = await st(); console.log('34 m/s', JSON.stringify(S));
  ok(S.down && S.splat, 'a long fall is a splat');
  ok(/^Splat\. You hit the ground at \d+ km\/h$/.test(S.banner), 'the Wasted banner says splat: ' + S.banner);
  ok(S.det >= 2, 'limbs came off (' + S.det + ')');
  const D = await page.evaluate(() => { const H = window.__havoc, R = H.HERO.p.rag, P = R.pos; let top = -1e9, lo = 1e9; for (let i = 0; i < 15; i++) { top = Math.max(top, P[i * 3 + 1]); lo = Math.min(lo, P[i * 3 + 1]); } return { spread: +(top - lo).toFixed(2), y: R.splat.y, growing: H.DECALS.grow.length }; });
  console.log('body', JSON.stringify(D)); ok(D.spread < 1.2, 'the body is down flat');
  await page.screenshot({ path: `${SP}/${TAG}_1.png` });
  await page.evaluate(() => { const H = window.__havoc, P = H.HERO.p.rag.pos, x = P[24], z = P[26], y = H.heightAt(x, z); H.CAM.free = [[x + 3.5, y + 4.5, z + 3.5], [x, y, z]]; });
  await sleep(2500); await page.evaluate(() => { document.querySelector('#banner').style.visibility = 'hidden'; document.querySelector('canvas').style.filter = 'none'; for (const e of document.querySelectorAll('#keys,.keys,#help')) e.style.visibility = 'hidden'; }); await page.screenshot({ path: `${SP}/${TAG}_2.png` });
  // 5) gore high: a pedestrian falling from high up is a splat
  await sleep(1000);
  await page.evaluate(() => { const H = window.__havoc; H.settings.gore = 'high'; H.CAM.free = null; });
  for (let i = 0; i < 30; i++) { if (!(await page.evaluate(() => window.__havoc.G.down))) break; await sleep(500); }
  await sleep(1500);
  const ped = await page.evaluate(() => { const H = window.__havoc, pl = H.G.player || H.HERO.p; let best = null, bd = 1e9;
    for (const p of H.PED.list) { if (!p.active || p.isHero || p.rag || p.remote || p.indoor) continue; const d = Math.hypot(p.x - pl.x, p.z - pl.z); if (d < bd) { bd = d; best = p; } }
    if (!best) return null; H.toRagdoll(best, 0, 0, 0, null); const R = best.rag; for (let i = 0; i < R.n; i++) { R.pos[i * 3 + 1] += 3; R.prev[i * 3 + 1] = R.pos[i * 3 + 1] + 30 / 60; R.prev[i * 3] = R.pos[i * 3]; R.prev[i * 3 + 2] = R.pos[i * 3 + 2]; } window.__sp = best;
    return { d: Math.round(bd), x: best.x, z: best.z }; });
  console.log('ped thrown up', JSON.stringify(ped));
  let P2 = null; for (let i = 0; i < 40; i++) { await sleep(250); P2 = await page.evaluate(() => { const p = window.__sp, R = p.rag; return R ? { splat: !!R.splat, dead: p.dead, det: Object.keys(R.det).length, y: +R.pos[25].toFixed(1) } : { gone: true }; }); if (P2.splat) break; }
  console.log('ped', JSON.stringify(P2)); ok(P2 && P2.splat && P2.dead, 'a pedestrian coming down at 30 m/s is a splat');
  ok(P2 && P2.det >= 4, 'gore high: everything comes off (' + (P2 && P2.det) + ')');
  await page.evaluate(() => { const H = window.__havoc, P = window.__sp.rag.pos, x = P[24], z = P[26], y = H.heightAt(x, z); H.CAM.free = [[x + 0.6, y + 6.5, z + 0.6], [x, y, z]]; });
  await sleep(2000); await page.screenshot({ path: `${SP}/${TAG}_3.png` });
  await page.evaluate(() => { document.querySelector('#banner').style.visibility = ''; });
  // 6) the hero tumbling (thrown, blown up) into the ground from high up
  await page.evaluate(() => { window.__havoc.CAM.free = null; });
  for (let i = 0; i < 30; i++) { if (!(await page.evaluate(() => window.__havoc.G.down))) break; await sleep(500); }
  await sleep(1500); await out(); await heal();
  await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; H.toRagdoll(p, 0, 0, 0, null); const R = p.rag; for (let i = 0; i < R.n; i++) { R.pos[i * 3 + 1] += 3; R.prev[i * 3 + 1] = R.pos[i * 3 + 1] + 31 / 60; R.prev[i * 3] = R.pos[i * 3]; R.prev[i * 3 + 2] = R.pos[i * 3 + 2]; } });
  for (let i = 0; i < 40; i++) { await sleep(250); S = await st(); if (S.down) break; }
  await sleep(500); S = await st(); console.log('tumbling', JSON.stringify(S)); ok(S.down && S.splat, 'the hero tumbling in from high up is a splat');
  console.log('errors', errs.length, errs.slice(0, 5).join('\n')); ok(errs.length === 0, 'no page errors');
  await browser.close();
})();
