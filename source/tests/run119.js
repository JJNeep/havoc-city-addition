// place names: the HUD location in a few spots, and the big map's labels at three zooms
const { chromium } = require('playwright');
const SP = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto('file://' + SP + '/test/index.html'); await page.waitForTimeout(1200);
  await page.evaluate(() => { Object.assign(window.__havoc.settings, { map: 'perth', quality: 'low', trafficDensity: 20, pedDensity: 10, police: 'off', time: 'day', weather: 'clear' }); });
  await page.click(`.mapcard[data-map="perth"]`); await page.click('#playBtn');
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__havoc.G.player))) break; await page.waitForTimeout(100); }
  await page.waitForTimeout(1500);
  const where = () => page.evaluate(() => ({ street: document.querySelector('#locStreet').hidden ? '' : document.querySelector('#locStreet').textContent, area: document.querySelector('#locArea').textContent, shown: !document.querySelector('#loc').hidden, p: [Math.round(window.__havoc.G.player.x), Math.round(window.__havoc.G.player.z)] }));
  console.log('start', JSON.stringify(await where()));
  await page.screenshot({ path: `${SP}/names_hud.png` });
  // a few spots: put the car on the nearest road to each and read the display
  for (const [x, z] of [[0, 300], [-9300, -6200], [-2400, -3300], [-8900, 1500], [15400, -2000], [18700, 1000], [21500, -5100]]) {
    await page.evaluate(([x, z]) => { const H = window.__havoc, L = H.randomLanePoint(x, z, 0, 300, false); if (L) H.G.player.place(L.x, L.z, 0, 0); }, [x, z]);
    await page.waitForTimeout(900);
    console.log('at', x, z, JSON.stringify(await where()));
  }
  await page.screenshot({ path: `${SP}/names_hills.png` });
  // the big map: whole, then zoomed on the city, then right in
  await page.evaluate(() => { const H = window.__havoc; H.G.player.place(0, 300, 0, 0); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__havoc.openBigMap()); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SP}/names_map0.png` });
  const zoomAt = (n, fx, fy) => page.evaluate(([n, fx, fy]) => { const cv = document.querySelector('#bmCv'), r = cv.getBoundingClientRect(); for (let k = 0; k < n; k++) cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -260, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, bubbles: true, cancelable: true })); }, [n, fx, fy]);
  await zoomAt(3, 0.47, 0.6); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SP}/names_map1.png` });
  await zoomAt(3, 0.5, 0.5); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SP}/names_map2.png` });
  console.log('errors', errs.length, errs.slice(0, 4).join('\n'));
  await browser.close();
})();
