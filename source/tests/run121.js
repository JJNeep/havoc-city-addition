// v41 quest board: boards on the map, take/drop quests, progress from wrecks, combos, blocks, rewards, save/load
const { chromium } = require('playwright');
const SP = process.argv[2], MAP = process.argv[3] || 'neon', TAG = process.argv[4] || 'q';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  const start = async () => {
    await page.goto('file://' + SP + '/test/index.html'); await sleep(1200);
    await page.evaluate(m => { Object.assign(window.__havoc.settings, { map: m, quality: 'medium', trafficDensity: 40, pedDensity: 40, police: 'normal', time: 'day', weather: 'clear' }); }, MAP);
    await page.click(`.mapcard[data-map="${MAP}"]`); await page.click('#playBtn');
    for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await sleep(100); }
    await sleep(2500);
  };
  await start();
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  // a clean slate
  await page.evaluate(() => { const H = window.__havoc; H.QST.act = []; H.QST.done = 0; H.QST.legend = 0; H.QST.off = [[], [], [], []]; H.qSave(); H.qLoad(); });
  const A = await page.evaluate(() => { const H = window.__havoc; return { boards: H.QST.boards.length, off: H.QST.off.map(o => o.length), ids: H.QST.off.flat().join(','), police: H.settings.police }; });
  console.log('board', JSON.stringify(A)); ok(A.boards >= 2, 'quest boards placed'); ok(A.off.every(n => n === 3), 'three offers per tier');
  // the board by the spawn: walk up, prompt, F opens it
  await page.evaluate(() => window.__havoc.toggleVehicle()); await sleep(2500);
  const nb = await page.evaluate(() => { const H = window.__havoc, F = H.PF(); let best = null, bd = 1e9; for (const b of H.QST.boards) { const d = Math.hypot(b.x - F.x, b.z - F.z); if (d < bd) { bd = d; best = b; } } return { d: bd, b: best }; });
  console.log('nearest board', Math.round(nb.d), 'm');
  await page.evaluate(b => { const H = window.__havoc, p = H.HERO.p; const x = b.x + Math.sin(b.h) * 1.6, z = b.z + Math.cos(b.h) * 1.6; p.x = x; p.z = z; if (p.pos) { } H.HERO.focus.x = x; H.HERO.focus.z = z; }, nb.b);
  await sleep(800);
  const near = await page.evaluate(() => ({ near: !!window.__havoc.QST.near, prompt: (document.querySelector('#prompt') || {}).textContent || '' }));
  console.log('near', JSON.stringify(near)); ok(near.near, 'standing at a board');
  await page.screenshot({ path: `${SP}/${TAG}_board.png` });
  await page.keyboard.press('KeyF'); await sleep(600);
  const open1 = await page.evaluate(() => ({ open: window.__havoc.QST.open, rows: document.querySelectorAll('#qList .qRow').length, heads: [...document.querySelectorAll('#qList .qHead')].map(h => h.textContent).join(' | ') }));
  console.log('open via F', JSON.stringify(open1)); ok(open1.open && open1.rows === 12, 'board opens with 12 offers');
  // take three: click the first Easy, then pick two by id
  await page.click('#qList .qRow[data-q^="e_"]'); await sleep(300);
  await page.evaluate(() => { const H = window.__havoc; H.questAccept(H.QST.off[1].includes('m_combo') ? 'm_combo' : (H.QST.act.push({ id: 'm_combo', p: 0 }), 'x')); });
  await page.evaluate(() => { const H = window.__havoc; H.QST.act = H.QST.act.filter(a => a.id === 'm_combo'); H.questAccept('e_cars'); H.questAccept('e_blocks'); H.renderQuests(); });
  await sleep(300);
  await page.screenshot({ path: `${SP}/${TAG}_open.png` });
  const four = await page.evaluate(() => { const H = window.__havoc; H.questAccept(H.QST.off[0][0]); return H.QST.act.map(a => a.id).join(','); });
  console.log('active', four); ok(four.split(',').length === 3, 'max three quests');
  await page.keyboard.press('Escape'); await sleep(400);
  ok(!(await page.evaluate(() => window.__havoc.QST.open)), 'Escape closes the board');
  // wreck vehicles near you with explosions: the combo and the car quest count up
  const cash0 = await page.evaluate(() => window.__havoc.MIS.cash);
  for (let r = 0; r < 4; r++) {
    await page.evaluate(() => { const H = window.__havoc, F = H.PF(); const cars = H.VEH.list.filter(v => v.ai && !v.wrecked && !v.police).sort((a, b) => Math.hypot(a.x - F.x, a.z - F.z) - Math.hypot(b.x - F.x, b.z - F.z)).slice(0, 2); for (const v of cars) H.explode(v.x, v.y + 0.5, v.z, 2.5, 'hero'); });
    await sleep(900);
  }
  await sleep(1500);
  const B = await page.evaluate(() => { const H = window.__havoc; return { act: H.QST.act.map(a => a.id + ':' + a.p.toFixed(1)).join(','), done: H.QST.done, cars: H.G.stats.cars, cash: H.MIS.cash, hud: [...document.querySelectorAll('#qtrack .qt')].map(q => q.textContent).join(' | '), banner: document.querySelector('#mbTitle').textContent + ' ' + document.querySelector('#mbSub').textContent }; });
  console.log('after wrecks', JSON.stringify(B), 'cash', cash0, '->', B.cash);
  ok(B.done >= 1, 'a quest completed'); ok(B.cash > cash0 + 1000, 'reward paid');
  await page.screenshot({ path: `${SP}/${TAG}_done.png` });
  // knock blocks out of a building
  const blk0 = await page.evaluate(() => window.__havoc.G.stats.blocks || 0);
  await page.evaluate(() => { const H = window.__havoc, F = H.PF(); const s = H.STR.list.filter(s => s.kind === 'bldg' && !s.state).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - F.x, (a.z0 + a.z1) / 2 - F.z) - Math.hypot((b.x0 + b.x1) / 2 - F.x, (b.z0 + b.z1) / 2 - F.z))[0]; if (s) { H.explode(s.x0 + 0.5, H.heightAt(s.x0, s.z0) + 2, (s.z0 + s.z1) / 2, 3, 'hero'); H.damageStructsAt(s.x0 + 0.5, H.heightAt(s.x0, s.z0) + 2, (s.z0 + s.z1) / 2, 5, 'hero'); } });
  await sleep(2500);
  const C2 = await page.evaluate(() => { const H = window.__havoc; return { blocks: H.G.stats.blocks || 0, act: H.QST.act.map(a => a.id + ':' + Math.floor(a.p)).join(','), done: H.QST.done }; });
  console.log('blocks', blk0, '->', JSON.stringify(C2)); ok(C2.blocks > blk0, 'blocks counted');
  // air and stars
  await page.evaluate(() => { const H = window.__havoc; H.QST.act = []; H.QST.act.push({ id: 'm_air', p: 0 }); H.questAir(30); H.questAir(64); });
  await sleep(600);
  ok(await page.evaluate(() => !window.__havoc.QST.act.some(a => a.id === 'm_air')), 'big air completes');
  // drop needs two clicks
  await page.evaluate(() => { const H = window.__havoc; H.QST.act = []; H.questAccept('l_bldg'); H.questAccept('h_hold'); });
  await page.keyboard.press('KeyY'); await sleep(500);
  await page.click('#qList .qRow[data-q="l_bldg"]'); await sleep(200);
  const dr1 = await page.evaluate(() => window.__havoc.QST.act.length);
  await page.click('#qList .qRow[data-q="l_bldg"]'); await sleep(200);
  const dr2 = await page.evaluate(() => window.__havoc.QST.act.map(a => a.id).join(','));
  console.log('drop', dr1, dr2); ok(dr1 === 2 && dr2 === 'h_hold', 'drop on the second click');
  await page.keyboard.press('KeyY'); await sleep(400);
  // the hold quest only counts with the stars up
  await page.evaluate(() => { const H = window.__havoc; H.wanted.stars = 4; H.wanted.heat = 4.5; });
  await sleep(4000);
  const hold = await page.evaluate(() => { const H = window.__havoc; return H.QST.act.find(a => a.id === 'h_hold').p; });
  console.log('hold seconds', hold.toFixed(2)); ok(hold > 0.05, 'hold counts at 4 stars');
  // save and reload: the quests are still there
  await page.evaluate(() => window.__havoc.qSave());
  await start();
  const D = await page.evaluate(() => { const H = window.__havoc; return { act: H.QST.act.map(a => a.id).join(','), done: H.QST.done, boards: H.QST.boards.length, hud: !document.querySelector('#qtrack').hidden }; });
  console.log('after reload', JSON.stringify(D)); ok(D.act === 'h_hold' && D.done >= 2, 'quests saved');
  // big map badges
  await page.keyboard.press('KeyM'); await sleep(1200); await page.screenshot({ path: `${SP}/${TAG}_map.png` }); await page.keyboard.press('KeyM');
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
