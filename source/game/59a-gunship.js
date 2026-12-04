// =====================================================================
//  AC-130 GUNSHIP. N calls one in over where you are. It circles overhead for a couple of minutes and you
//  watch through its camera (black and white, like a thermal sight) and fire down at whatever's under the
//  cursor: the 25 mm (hold), 40 mm, 105 mm, 240 mm, napalm and, once a sortie, a tactical nuke.
//  Q / E (or 1-6) pick the gun, WASD (or right-drag) moves the view, the wheel zooms, N takes you back down.
// =====================================================================
const AC = {
  state: null,   // null | 'inbound' | 'station' | 'leaving'
  view: false, t: 0, left: 0, cool: 0, w: 0, rel: [0, 0, 0, 0, 0, 0], nuked: false,
  cx: 0, cz: 0,   // the circle it flies round (drifts after the aim)
  ax: 0, az: 0,   // what the camera looks at
  ang: 0, x: 0, y: 0, z: 0, h: 0, fov: 32,
  mx: -1, my: -1, firing: false, drag: null, shells: [], burns: [], model: null, remote: new Map(), hud: null, netT: 0, flash: 0, tip: false,
  hc: {},   // cached flying height
  RAD: 210, ALT: 175, SPEED: 62, STATION: 150, COOL: 30, IN: 6, OUT: 9
};
const AC_GUNS = [
  { id: '25', name: '25 mm', rate: 0.11, power: 0.3, spread: 1.3, speed: 650, auto: true, tr: 0.16, len: 7 },
  { id: '40', name: '40 mm', rate: 0.55, power: 1.1, spread: 0.6, speed: 520, auto: true, tr: 0.26, len: 8 },
  { id: '105', name: '105 mm', rate: 3.2, power: 2.6, spread: 0.2, speed: 380, tr: 0.45, len: 10 },
  { id: '240', name: '240 mm', rate: 7, power: 4, spread: 0, speed: 320, tr: 0.7, len: 12 },
  { id: 'napalm', name: 'NAPALM', rate: 9, power: 0.9, spread: 0, speed: 320, tr: 0.5, len: 10 },
  { id: 'nuke', name: 'NUKE', rate: 1, power: 4, spread: 0, speed: 170, tr: 1.0, len: 16, once: true }
];
const _acS = [], _acV = new THREE.Vector3();
function acReset() {
  if (AC.view) acView(false);
  for (const s of AC.shells) scene.remove(s.m); AC.shells.length = 0; AC.burns.length = 0;
  if (AC.model) AC.model.visible = false;
  for (const r of AC.remote.values()) scene.remove(r.m); AC.remote.clear();
  AC.state = null; AC.cool = 0; AC.flash = 0;
}
// ---------- the plane ----------
function acBuildModel() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); g.userData.inner = inner;
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b737c, roughness: 0.75, metalness: 0.2 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6 });
  const add = (geo, m, x, y, z, rx) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; inner.add(o); return o; };
  add(new THREE.CylinderGeometry(2.1, 2.1, 24, 14), mat, 0, 0, 0, Math.PI / 2);   // fuselage, nose towards +z
  add(new THREE.SphereGeometry(2.1, 14, 8, 0, TAU, 0, Math.PI / 2), mat, 0, 0, 12, Math.PI / 2).scale.set(1, 1.5, 1);
  add(new THREE.CylinderGeometry(0.7, 2.1, 9, 12), mat, 0, 0.7, -16.4, -Math.PI / 2);   // tail cone sweeping up
  add(new THREE.BoxGeometry(40, 0.5, 4.2), mat, 0, 2.0, 1.2);   // high wing
  add(new THREE.BoxGeometry(0.5, 7, 4.6), mat, 0, 4.6, -18.6);  // fin
  add(new THREE.BoxGeometry(14, 0.4, 3), mat, 0, 1.6, -19.2);   // tailplane
  const props = [];
  for (const x of [-12.5, -6.5, 6.5, 12.5]) {
    add(new THREE.BoxGeometry(1.4, 1.4, 4.4), mat, x, 1.4, 2.6);
    const p = add(new THREE.CylinderGeometry(2.3, 2.3, 0.06, 16), new THREE.MeshBasicMaterial({ color: 0x15181c, transparent: true, opacity: 0.35, depthWrite: false }), x, 1.4, 5.0, Math.PI / 2); props.push(p);
  }
  for (const z of [5, 1, -3]) add(new THREE.BoxGeometry(2.6, 0.38, 0.38), dark, 2.4, -0.9, z);   // the guns stick out of the left side
  const red = add(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 20, 2.0, 1.2), green = add(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff5a }), -20, 2.0, 1.2);
  g.userData.lights = [red, green]; g.userData.props = props;
  scene.add(g); return g;
}
function acPose(m, x, y, z, h, bank, t) {
  m.visible = true; m.position.set(x, y, z); m.rotation.set(0, h, 0); m.userData.inner.rotation.z = bank;
  const on = (t * 1.3) % 1 < 0.12; for (const l of m.userData.lights) l.visible = on;
  for (const p of m.userData.props) p.rotation.y = t * 40;
}
// where it is on its circle: it flies round with the guns (left side) towards the middle
function acOrbit(cx, cz, ang, fy) {
  const x = cx + Math.cos(ang) * AC.RAD, z = cz + Math.sin(ang) * AC.RAD;
  return { x, z, y: fy, h: Math.atan2(Math.sin(ang), -Math.cos(ang)) };
}
function acGround(x, z) { let g = heightAt(x, z); for (const [dx, dz] of [[60, 0], [-60, 0], [0, 60], [0, -60]]) g = Math.max(g, heightAt(x + dx, z + dz)); return g; }
// how high to fly: ALT over the ground, and always well clear of the tallest tower anywhere under the circle
const _acB = [];
function acHeight(x, z, c) {
  if (!c.h || Math.hypot(x - c.x, z - c.z) > 25) {
    const R = AC.RAD + 30; let t = 0; W.boxGrid.query(x - R, z - R, x + R, z + R, _acB);
    for (const b of _acB) if (!b.gone && b.h > t && b.kind !== 'wall') t = b.h;   // not the invisible map-edge walls
    c.x = x; c.z = z; c.h = Math.max(acGround(x, z) + AC.ALT, t + 45);
  }
  c.y = c.y == null ? c.h : c.y + (c.h - c.y) * 0.02;
  return c.y;
}
// ---------- calling it in ----------
function callGunship() {
  if (G.down || !PF() || APP.paused) return;
  if (AC.state === 'station') { acView(!AC.view); return; }
  if (AC.state === 'inbound') { feed(`Gunship inbound: ${Math.max(1, Math.ceil(AC.IN - AC.t))} s`, 'blue'); return; }
  if (AC.state === 'leaving') { feed('The gunship is heading home to rearm', 'red'); return; }
  if (AC.cool > 0) { feed(`Gunship rearming: ${Math.ceil(AC.cool)} s`, 'red'); return; }
  if (G.plane) { feed('Land first: the gunship is called in from the ground', 'red'); return; }
  const F = PF(); acInit();
  AC.state = 'inbound'; AC.t = 0; AC.hc = {}; AC.left = AC.STATION; AC.nuked = false; AC.rel.fill(0); AC.firing = false;
  AC.cx = AC.ax = F.x; AC.cz = AC.az = F.z; AC.ang = rand(0, TAU); AC.fov = 32;
  if (!AC.model) AC.model = acBuildModel();
  feed(`AC-130 inbound: on station in ${AC.IN} seconds`, 'blue'); SFX.ping();
}
function acView(on) {
  if (on && AC.state !== 'station') return;
  AC.view = !!on; AC.firing = false; AC.drag = null; acInit();
  AC.hud.hidden = !on; renderer.domElement.style.filter = '';   // the thermal look is drawn by acRender
  renderer.domElement.classList.toggle('acaim', !!on); document.body.classList.toggle('acmode', !!on);
  if (on) for (const k in TOUCH) TOUCH[k] = false;   // the driving buttons hide while you look through the sight
  if (on) {
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { } }
    if (AC.model) AC.model.visible = false;
    if (!AC.tip) { AC.tip = true; feed(APP.touch ? 'Gunship camera: tap to fire, drag to look around' : 'Gunship camera: click to fire · Q / E change gun · WASD look around · N back down', 'blue'); }
    acHud(true);
  } else { rbxPointer(false); }
}
// ---------- each frame ----------
function updateGunship(dt) {
  if (AC.cool > 0 && !AC.state) AC.cool -= dt;
  if (AC.flash > 0) { AC.flash = Math.max(0, AC.flash - dt * 0.45); if (AC.flashEl) AC.flashEl.style.opacity = Math.min(1, AC.flash).toFixed(3); }
  acShells(dt); acBurn(dt); acRemote(dt);
  if (!AC.state) return;
  AC.t += dt;
  if (AC.view && (G.down || G.plane)) acView(false);
  const w = AC.SPEED / AC.RAD;
  AC.ang -= w * dt;
  const fy = acHeight(AC.cx, AC.cz, AC.hc); let P = acOrbit(AC.cx, AC.cz, AC.ang, fy), bank = -0.32;
  if (AC.state === 'inbound') {   // a long straight run in to the circle
    const k = clamp(AC.t / AC.IN, 0, 1), far = (1 - k) * 900, hx = Math.sin(P.h), hz = Math.cos(P.h);
    P = { x: P.x - hx * far, z: P.z - hz * far, y: P.y + (1 - k) * 60, h: P.h }; bank = -0.32 * k;
    if (k >= 1) { AC.state = 'station'; feed('Gunship on station', 'green'); acView(true); }
  } else if (AC.state === 'station') {
    AC.left -= dt; AC.rel = AC.rel.map(r => Math.max(0, r - dt));
    if (AC.view) acAimInput(dt);
    AC.cx += (AC.ax - AC.cx) * Math.min(1, dt * 0.35); AC.cz += (AC.az - AC.cz) * Math.min(1, dt * 0.35);
    const D = AC.drag; if (D && D.touch && !D.moved && GT - D.t0 > 0.3 && AC_GUNS[AC.w].auto) AC.firing = true;
    if (AC.firing && AC.view && AC_GUNS[AC.w].auto) acShoot();
    if (AC.left <= 0) { AC.state = 'leaving'; AC.t = 0; AC.lx = P.x; AC.lz = P.z; AC.lh = P.h; if (AC.view) acView(false); feed('The gunship is out of time and heading home', 'blue'); }
    AC.netT -= dt; if (AC.netT <= 0) { AC.netT = 1.5; netFx(['ac', nr1(AC.cx), nr1(AC.cz), nr2(AC.ang)]); }
  }
  if (AC.state === 'leaving') {
    const d = AC.t * AC.SPEED * 1.4; P = { x: AC.lx + Math.sin(AC.lh) * d, z: AC.lz + Math.cos(AC.lh) * d, y: fy + AC.t * 6, h: AC.lh }; bank = -0.32 * Math.max(0, 1 - AC.t);
    if (AC.t > AC.OUT) { AC.state = null; AC.cool = AC.COOL; if (AC.model) AC.model.visible = false; return; }
  }
  AC.x = P.x; AC.y = P.y; AC.z = P.z; AC.h = P.h;
  if (AC.model) { acPose(AC.model, P.x, P.y, P.z, P.h, bank, GT); if (AC.view) AC.model.visible = false; }
  if (AC.view) acHud(false);
}
// ---------- the thermal sight ----------
// The scene is drawn into a texture, then everything warm (people, cars, planes) is drawn again on top in pure green,
// and a last pass turns the picture into a white-hot thermal image: warm bodies glow white, sun-baked roads are
// light, grass and trees are cooler, water is cold and dark, with sensor grain and a vignette.
const ACFX = { rt: null, w: 0, h: 0, mat: null, qs: null, qc: null, hot: null, lit: false };
const _acSz = new THREE.Vector2();
function acFxInit() {
  ACFX.hot = new THREE.MeshLambertMaterial({ color: 0x00ff00, emissive: 0x008c00, fog: false });
  ACFX.hot.toneMapped = false;
  ACFX.mat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, px: { value: new THREE.Vector2(1, 1) }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tex; uniform vec2 px; uniform float t; varying vec2 vUv;
      float heat(vec2 uv){ vec3 c = texture2D(tex, uv).rgb; return smoothstep(0.38, 0.5, c.g - max(c.r, c.b)); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tex, vUv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114)), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        float veg = smoothstep(0.02, 0.1, c.g - max(c.r, c.b)) * (1.0 - smoothstep(0.38, 0.45, c.g - max(c.r, c.b)));
        float wat = smoothstep(0.04, 0.14, c.b - max(c.r, c.g));
        float v = 0.2 + 0.46 * l;
        v += 0.14 * (1.0 - smoothstep(0.1, 0.34, l)) * (1.0 - smoothstep(0.05, 0.14, sat));
        v = mix(v, v * 0.6, veg); v = mix(v, 0.07 + 0.08 * l, wat);
        float h = heat(vUv), g = 0.0, m = 0.0;
        for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; vec2 o = vec2(cos(a), sin(a)) * px;
          g += heat(vUv + o * 2.5) + heat(vUv + o * 6.0) * 0.6; m += dot(texture2D(tex, vUv + o * 3.0).rgb, vec3(0.299, 0.587, 0.114)); }
        g /= 12.8; m /= 8.0;
        v += (l - m) * 1.1;   // detail enhancement, like a real thermal sight: edges and roofs stand out
        v = mix(v, 0.8 + 0.2 * clamp((c.g - 0.5) / 0.5, 0.0, 1.0), h); v += g * 0.45 * (1.0 - h);
        vec2 d = vUv - 0.5; v *= 1.0 - dot(d, d) * 0.85;
        v += (hash(floor(vUv / px) + fract(t * 7.13) * 91.7) - 0.5) * 0.05;
        gl_FragColor = vec4(vec3(clamp(v, 0.0, 1.0)), 1.0);
      }`,
    depthTest: false, depthWrite: false
  });
  ACFX.qs = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ACFX.mat); q.frustumCulled = false; ACFX.qs.add(q);
  ACFX.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}
function acHotLayer(o) { if (o) o.traverse(m => { if (m.isMesh) m.layers.enable(1); }); }
function acRender() {
  if (!ACFX.mat) acFxInit();
  renderer.getDrawingBufferSize(_acSz); const w = Math.max(2, _acSz.x | 0), h = Math.max(2, _acSz.y | 0);
  if (!ACFX.rt || ACFX.w !== w || ACFX.h !== h) {
    if (ACFX.rt) ACFX.rt.dispose();
    const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, encoding: THREE.sRGBEncoding };
    ACFX.rt = renderer.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget ? new THREE.WebGLMultisampleRenderTarget(w, h, o) : new THREE.WebGLRenderTarget(w, h, o);
    ACFX.w = w; ACFX.h = h; ACFX.mat.uniforms.tex.value = ACFX.rt.texture; ACFX.mat.uniforms.px.value.set(1 / w, 1 / h);
  }
  if (!ACFX.lit) { ACFX.lit = true; scene.traverse(o => { if (o.isLight) o.layers.enable(1); }); }
  renderer.setRenderTarget(ACFX.rt); renderer.render(scene, camera);
  // the warm things, again, in the marker colour (the depth from the first pass keeps walls in front of them)
  for (const v of VEH.list) acHotLayer(v.obj);
  for (const p of PLANES.list) acHotLayer(p.m && p.m.root);
  for (const k in PED.mesh) PED.mesh[k].layers.enable(1);
  if (typeof KIDS !== 'undefined') for (const k in KIDS.mesh) KIDS.mesh[k].layers.enable(1);
  if (HELI.obj) acHotLayer(HELI.obj);
  const ac = renderer.autoClear, sm = renderer.shadowMap.autoUpdate, lm = camera.layers.mask, bg = scene.background;
  renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; scene.background = null; scene.overrideMaterial = ACFX.hot; camera.layers.set(1);
  renderer.render(scene, camera);
  camera.layers.mask = lm; scene.overrideMaterial = null; scene.background = bg; renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sm;
  renderer.setRenderTarget(null);
  ACFX.mat.uniforms.t.value = GT;
  renderer.render(ACFX.qs, ACFX.qc);
}
// the camera rides under the left wing, looking at the middle of the circle
function acCamera() {
  const ox = AC.ax - AC.x, oz = AC.az - AC.z, l = Math.hypot(ox, oz) || 1;
  camera.position.set(AC.x + ox / l * 4, AC.y - 3, AC.z + oz / l * 4);
  camera.lookAt(AC.ax, heightAt(AC.ax, AC.az), AC.az);
  if (Math.abs(camera.fov - AC.fov) > 0.01) { camera.fov = AC.fov; camera.updateProjectionMatrix(); }
  sky.position.copy(camera.position);
}
function acAimInput(dt) {
  const fx0 = AC.ax - AC.x, fz0 = AC.az - AC.z, l = Math.hypot(fx0, fz0) || 1, fx = fx0 / l, fz = fz0 / l;
  const f = (KEYS.KeyW || KEYS.ArrowUp ? 1 : 0) - (KEYS.KeyS || KEYS.ArrowDown ? 1 : 0), r = (KEYS.KeyD || KEYS.ArrowRight ? 1 : 0) - (KEYS.KeyA || KEYS.ArrowLeft ? 1 : 0);
  const sp = 55 * AC.fov / 32 * dt;
  acPan((fx * f - fz * r) * sp, (fz * f + fx * r) * sp);
}
function acPan(dx, dz) {
  AC.ax += dx; AC.az += dz;
  const B = W.bounds; if (B) { AC.ax = clamp(AC.ax, B.x0, B.x1); AC.az = clamp(AC.az, B.z0, B.z1); }
}
// ---------- firing ----------
function acShoot() {
  const gun = AC_GUNS[AC.w]; if (AC.rel[AC.w] > 0 || AC.state !== 'station') return false;
  if (gun.once && AC.nuked) { feed('One nuke a sortie', 'red'); AC.firing = false; return false; }
  const r = renderer.domElement.getBoundingClientRect(), mx = AC.mx < 0 ? r.left + r.width / 2 : AC.mx, my = AC.my < 0 ? r.top + r.height / 2 : AC.my;
  _acV.set((mx - r.left) / r.width * 2 - 1, -((my - r.top) / r.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
  const o = camera.position, hit = rayCast(o.x, o.y, o.z, _acV.x, _acV.y, _acV.z, 900, null, false);
  if (hit.type === 'none') return false;
  return acFireAt(hit.x, hit.y, hit.z);
}
function acFireAt(x, y, z) {
  const gun = AC_GUNS[AC.w]; if (AC.rel[AC.w] > 0) return false;
  if (gun.once) { if (AC.nuked) return false; AC.nuked = true; const F = PF(); if (F && Math.hypot(F.x - x, F.z - z) < 140) feed('DANGER CLOSE', 'red'); }
  if (!gun.auto) AC.firing = false;
  AC.rel[AC.w] = gun.rate;
  const sx = x + rand(-1, 1) * gun.spread, sz = z + rand(-1, 1) * gun.spread, sy = gun.spread ? Math.max(y, heightAt(sx, sz)) : y;
  const ox = AC.x + Math.cos(AC.ang) * -2.4, oy = AC.y - 1, oz = AC.z + Math.sin(AC.ang) * -2.4, T = Math.hypot(sx - ox, sy - oy, sz - oz) / gun.speed;
  let m = _acS.pop(); if (!m) { m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfff3d0, fog: false })); m.frustumCulled = false; }
  m.scale.set(gun.tr, gun.tr, gun.len); m.position.set(ox, oy, oz); m.lookAt(sx, sy, sz); scene.add(m);
  AC.shells.push({ m, ox, oy, oz, x: sx, y: sy, z: sz, t: 0, T, gun });
  G.flashes.push({ x: ox, y: oy, z: oz, t: 0.12, s: 6 + gun.power * 3 });
  if (AC.view) {
    if (gun.id === '25') SFX.play('cannon', 0.3, 1.7 + Math.random() * 0.1); else if (gun.id === '40') SFX.play('cannon', 0.55, 1.3); else if (gun.id === '240' || gun.id === 'nuke') SFX.play('cannon', 1, 0.7); else SFX.cannon();
    G.shake = Math.max(G.shake, gun.power * 0.06);
  }
  return true;
}
function acShells(dt) {
  for (let i = AC.shells.length - 1; i >= 0; i--) {
    const s = AC.shells[i]; s.t += dt; const k = Math.min(1, s.t / s.T);
    s.m.position.set(s.ox + (s.x - s.ox) * k, s.oy + (s.y - s.oy) * k, s.oz + (s.z - s.oz) * k);
    if (k < 1) continue;
    scene.remove(s.m); _acS.push(s.m); AC.shells.splice(i, 1);
    acImpact(s.gun, s.x, s.y, s.z);
  }
}
function acImpact(gun, x, y, z) {
  const id = gun.id;
  if (id === 'nuke') { acNuke(x, y, z); return; }
  explode(x, y + 0.3, z, gun.power, 'hero', null, false);
  if (id === '240') {   // a bigger crater than any ordinary blast, and the street around it goes up too
    voxBlast(x, y, z, 8.5, 4);
    for (let k = 0; k < 4; k++) { const a = rand(0, TAU), d = rand(5, 11), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d; boomLater(rand(0.1, 0.5), () => boomFX(bx, Math.max(y, heightAt(bx, bz)) + 0.5, bz, rand(1.5, 2.5), false)); }
  }
  if (id === 'napalm') { acNapalm(x, y, z); netFx(['np', nr1(x), nr1(y), nr1(z)]); }
}
// napalm: a carpet of fire that burns for a while; people in it don't get out, cars in it cook
function acNapalm(x, y, z) {
  const roof = y > heightAt(x, z) + 1.5 ? y : null;
  for (let k = 0; k < 12; k++) { const a = rand(0, TAU), d = k ? rand(2, roof != null ? 7 : 15) : 0, fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; addFire(fx, fz, rand(2.2, 3.6), rand(14, 22), roof != null ? roof : undefined); }
  AC.burns.push({ x, y, z, r: roof != null ? 9 : 16, until: GT + 18 });
  SFX.play('whoosh', 1, 0.6);
}
function acBurn(dt) {
  for (let i = AC.burns.length - 1; i >= 0; i--) {
    const b = AC.burns[i]; if (GT > b.until) { AC.burns.splice(i, 1); continue; }
    for (const p of PED.list) {
      if (!p.active || p.isHero || p.dead || p.remote) continue;
      const px = p.rag ? p.rag.pos[24] : p.x, pz = p.rag ? p.rag.pos[26] : p.z, py = p.rag ? p.rag.pos[25] : p.y;
      if (Math.hypot(px - b.x, pz - b.z) > b.r || Math.abs(py - b.y) > 6 || Math.random() > dt * 1.6) continue;
      if (!p.rag) toRagdoll(p, rand(-2, 2), rand(-2, 2), 2, null);
      killPed(p, true); if (settings.gore !== 'off') for (let k = 0; k < 6; k++) FX.smoke.emit(px, py + 1, pz, rand(-0.5, 0.5), rand(1, 2.5), rand(-0.5, 0.5), rand(1.5, 3), 1.2, COL.dark, 0.5, -0.2, 0.2, 1.2, 4);
    }
    for (const v of VEH.list) if (!v.remote && !v.wrecked && Math.hypot(v.x - b.x, v.z - b.z) < b.r && Math.abs(v.y - b.y) < 5) damageVehicle(v, 22 * dt, 'hero');
  }
}
// the tactical nuke: everything in a couple of hundred metres goes. The blast itself is an ordinary (very big)
// explosion, so other players get it; the buildings coming down are sent one by one by collapseStruct
function acNuke(x, y, z) {
  explode(x, y + 1, z, 4, 'hero', null, true);
  for (let k = 0; k < 3; k++) boomLater(0.3 + k * 0.35, () => boomFX(x + rand(-16, 16), heightAt(x, z) + rand(8, 22), z + rand(-16, 16), 4, true));
  STR.grid && STR.grid.query(x - 100, z - 100, x + 100, z + 100, _vxS2);
  const near = [...new Set(_vxS2)].filter(s => !s.state && Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)) < 95)
    .sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - x, (a.z0 + a.z1) / 2 - z) - Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z));
  near.slice(0, 14).forEach((s, k) => boomLater(0.15 + k * 0.08, () => { if (!s.state) collapseStruct(s, x, z); }));
  brkBlast(x, y, z, 8, true);
  acNukeLocal(x, y, z);
  addHeat(6, 5, true);
  netFx(['nk', nr1(x), nr1(y), nr1(z)]);
}
function acNukeLocal(x, y, z) {   // what every screen does for itself: its people, its cars, the flash
  const R = 130;
  for (const p of PED.list) {
    if (!p.active || p.dead || p.remote) continue;
    const px = p.rag ? p.rag.pos[24] : p.x, pz = p.rag ? p.rag.pos[26] : p.z, d = Math.hypot(px - x, pz - z); if (d > R) continue;
    if (p.isHero) { if (G.onFoot) heroDamage(999, 'blast'); continue; }
    const f = 1 - d / R, l = d || 1; toRagdoll(p, (px - x) / l * 30 * f, (pz - z) / l * 30 * f, 18 * f, null); killPed(p, true);
  }
  for (const v of VEH.list) {
    if (v.remote) continue; const d = Math.hypot(v.x - x, v.z - z); if (d > R + 10) continue;
    const f = 1 - d / (R + 10), l = d || 1; damageVehicle(v, 600 * f, 'hero'); v.vx += (v.x - x) / l * 30 * f; v.vz += (v.z - z) / l * 30 * f; startTumble(v, rand(-6, 6) * f, rand(-2, 2) * f, 12 * f);
  }
  for (const p of W.props) { if (p.st !== 0) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < R) knockProp(p, { vx: (p.x - x) * 1.5, vz: (p.z - z) * 1.5, kind: 'x' }, 10); }
  const camD = Math.hypot(x - camera.position.x, z - camera.position.z);
  AC.flash = clamp(2.2 - camD / 400, 0.6, 2.2); acInit(); G.shake = Math.max(G.shake, 2.5);
  SFX.boom(1, true, 0);
}
// ---------- other players' gunships ----------
function acNet(N, e) {
  const t = e[1];
  if (t === 'ac') { const key = N.id || N.name || 'r'; let r = AC.remote.get(key); if (!r) { r = { m: acBuildModel() }; AC.remote.set(key, r); } r.cx = nnum(e[2]); r.cz = nnum(e[3]); r.ang = nnum(e[4]); r.seen = GT; }
  else if (t === 'np') acNapalm(nnum(e[2]), nnum(e[3]), nnum(e[4]));
  else if (t === 'nk') acNukeLocal(nnum(e[2]), nnum(e[3]), nnum(e[4]));
}
function acRemote(dt) {
  for (const [k, r] of AC.remote) {
    if (GT - r.seen > 5) { scene.remove(r.m); AC.remote.delete(k); continue; }
    r.ang -= AC.SPEED / AC.RAD * dt; const P = acOrbit(r.cx, r.cz, r.ang, acHeight(r.cx, r.cz, r.hc || (r.hc = {}))); acPose(r.m, P.x, P.y, P.z, P.h, -0.32, GT);
  }
}
// ---------- the sight ----------
function acInit() {
  if (AC.hud) return;
  const st = document.createElement('style');
  st.textContent = `
#acHud{position:fixed;inset:0;pointer-events:none;z-index:30;font:600 13px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#f5f5f5;text-shadow:0 0 3px #000,0 0 1px #000;letter-spacing:.05em}
#acHud[hidden]{display:none}
#acHud .ac-lines{position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,0,.09) 0 1px,transparent 1px 3px)}
#acHud .ac-k{position:absolute;width:36px;height:36px;border:2px solid rgba(255,255,255,.8)}
#acHud .ac-k.a{left:10%;top:12%;border-right:0;border-bottom:0}#acHud .ac-k.b{right:10%;top:12%;border-left:0;border-bottom:0}
#acHud .ac-k.c{left:10%;bottom:16%;border-right:0;border-top:0}#acHud .ac-k.d{right:10%;bottom:16%;border-left:0;border-top:0}
#acRet{position:absolute;left:50%;top:50%;width:70px;height:70px;margin:-35px 0 0 -35px}
#acRet i{position:absolute;background:#fff;box-shadow:0 0 2px #000}
#acRet .h1{left:0;top:34px;width:24px;height:2px}#acRet .h2{right:0;top:34px;width:24px;height:2px}
#acRet .v1{top:0;left:34px;width:2px;height:24px}#acRet .v2{bottom:0;left:34px;width:2px;height:24px}
#acTop{position:absolute;left:16px;top:12px}#acTop b{font-size:15px}
#acInfo{position:absolute;right:16px;top:12px;text-align:right}
#acWarn{position:absolute;left:50%;top:20%;transform:translateX(-50%);font-size:17px;display:none}
#acGuns{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:5px;pointer-events:auto;max-width:94vw}
#acGuns button{font:inherit;color:#fff;text-shadow:inherit;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.3);padding:6px 9px 9px;position:relative;cursor:pointer;border-radius:2px}
#acGuns button.on{border-color:#fff;background:rgba(255,255,255,.2)}
#acGuns button.spent{opacity:.35}
#acGuns button s{position:absolute;left:0;bottom:0;height:3px;background:#fff;text-decoration:none}
#acHelp{position:absolute;left:50%;bottom:62px;transform:translateX(-50%);opacity:.85;font-size:12px;text-align:center;width:min(560px,94vw)}
#acExit{position:absolute;right:14px;top:58px;pointer-events:auto;font:inherit;color:#fff;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.4);padding:7px 12px;border-radius:2px;cursor:pointer}
#acFlash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:31}
canvas.acaim{cursor:crosshair}
body.acmode #hud .hud-tr,body.acmode #hud .hud-br,body.acmode #hud .hud-bl,body.acmode #help,body.acmode #xhair,body.acmode #stunt,body.acmode #prompt,body.acmode #tags,body.acmode #styleHud,body.acmode #touch{display:none!important}
body.acmode #hud .hud-tl{top:64px}
@media (max-width:600px){#acGuns button{padding:5px 6px 8px;font-size:11px}#acHelp{bottom:96px}}`;
  document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'acHud'; d.hidden = true;
  d.innerHTML = `<div class="ac-lines"></div><div class="ac-k a"></div><div class="ac-k b"></div><div class="ac-k c"></div><div class="ac-k d"></div>
<div id="acRet"><i class="h1"></i><i class="h2"></i><i class="v1"></i><i class="v2"></i></div>
<div id="acTop"><b>AC-130</b><br><span id="acTime"></span></div><div id="acInfo"></div><div id="acWarn">DANGER CLOSE</div>
<div id="acHelp"></div><div id="acGuns" role="group" aria-label="Gunship guns">${AC_GUNS.map((g, i) => `<button data-i="${i}">${g.name}<s></s></button>`).join('')}</div>
<button id="acExit">EXIT · N</button>`;
  document.body.appendChild(d);
  const f = document.createElement('div'); f.id = 'acFlash'; document.body.appendChild(f); AC.flashEl = f;
  AC.hud = d;
  d.querySelector('#acGuns').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation(); acPick(+b.dataset.i); });
  d.querySelector('#acExit').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); acView(false); });
  // the mouse and fingers, while looking through the sight (ahead of the game's own handlers, which steer the normal camera)
  const cv = renderer.domElement;
  window.addEventListener('pointerdown', e => {
    if (!AC.view || e.target !== cv || APP.paused) return;
    e.stopImmediatePropagation(); AC.mx = e.clientX; AC.my = e.clientY;
    if (e.button === 2 || e.pointerType === 'touch') AC.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, touch: e.pointerType === 'touch', moved: false };
    if (e.pointerType === 'touch') AC.drag.t0 = GT;   // a finger: a tap fires, holding still keeps an automatic gun going, a drag looks around
    else if (e.button === 0) { AC.firing = true; acShoot(); }
  }, true);
  window.addEventListener('pointermove', e => {
    if (!AC.view) return;
    if (e.pointerType !== 'touch') { AC.mx = e.clientX; AC.my = e.clientY; }
    const D = AC.drag; if (!D || D.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - D.sx, e.clientY - D.sy) > 14) { D.moved = true; if (D.touch) AC.firing = false; }
    if (D.moved) {   // drag the ground along under the sight
      const fx0 = AC.ax - AC.x, fz0 = AC.az - AC.z, l = Math.hypot(fx0, fz0) || 1, fx = fx0 / l, fz = fz0 / l, k = AC.fov / 32 * 0.55;
      const dx = -(e.clientX - D.x) * k, dy = (e.clientY - D.y) * k * 1.6;
      acPan(fx * dy - fz * dx, fz * dy + fx * dx);
    }
    D.x = e.clientX; D.y = e.clientY;
  }, true);
  const up = e => {
    const D = AC.drag;
    if (D && D.id === e.pointerId) { if (D.touch && !D.moved && !AC.firing && AC.view) acShoot(); AC.drag = null; }
    if (e.button === 0 || e.pointerType === 'touch') AC.firing = false;
  };
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  window.addEventListener('wheel', e => { if (!AC.view || e.target !== cv) return; e.stopImmediatePropagation(); AC.fov = clamp(AC.fov * Math.exp(clamp(e.deltaY, -120, 120) * 0.0018), 9, 55); }, { capture: true, passive: true });
}
function acPick(i) { AC.w = (i + AC_GUNS.length) % AC_GUNS.length; AC.firing = false; SFX.click(0.6); acHud(true); }
function acKey(code) {   // keys while looking through the sight; true = used here
  if (code === 'KeyN') { acView(false); return true; }
  if (code === 'KeyQ') { acPick(AC.w - 1); return true; }
  if (code === 'KeyE') { acPick(AC.w + 1); return true; }
  if (/^Digit[1-6]$/.test(code)) { acPick(+code.slice(5) - 1); return true; }
  return ['KeyF', 'KeyC', 'KeyR', 'KeyB', 'KeyV', 'KeyG', 'KeyX', 'KeyL', 'KeyI', 'KeyO', 'Space', 'Tab'].includes(code);
}
function acHud(full) {
  const d = AC.hud; if (!d || d.hidden) return;
  if (full) {
    d.querySelector('#acHelp').textContent = APP.touch ? 'Tap to fire (hold for the 25 and 40 mm) · drag to look around · tap a gun below to switch' : 'Click to fire · Q / E or 1-6 change gun · WASD or right-drag look around · wheel zoom · N back down';
    d.querySelectorAll('#acGuns button').forEach((b, i) => { b.classList.toggle('on', i === AC.w); });
  }
  d.querySelectorAll('#acGuns button').forEach((b, i) => {
    const g = AC_GUNS[i], spent = g.once && AC.nuked; b.classList.toggle('spent', spent);
    b.firstElementChild.style.width = (spent ? 0 : (1 - AC.rel[i] / g.rate) * 100).toFixed(0) + '%';
  });
  const m = Math.max(0, AC.left), s = Math.floor(m % 60);
  d.querySelector('#acTime').textContent = `ON STATION ${Math.floor(m / 60)}:${s < 10 ? '0' : ''}${s}`;
  d.querySelector('#acInfo').textContent = `${AC_GUNS[AC.w].name}  ·  ALT ${Math.round(AC.y)} M  ·  ZOOM ${(32 / AC.fov).toFixed(1)}×`;
  const r = d.querySelector('#acRet'); if (AC.mx >= 0) { r.style.left = AC.mx + 'px'; r.style.top = AC.my + 'px'; }
  const F = PF(), warn = d.querySelector('#acWarn'), wf = AC_GUNS[AC.w].id === 'nuke' && F && Math.hypot(F.x - AC.ax, F.z - AC.az) < 160;
  warn.style.display = wf && (GT * 2) % 1 < 0.6 ? 'block' : 'none';
}
