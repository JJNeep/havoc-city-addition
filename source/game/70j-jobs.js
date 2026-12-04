// =====================================================================
//  JOBS: loads of missions spread right across a big map, made from the map itself
//  (its suburbs, streets and landmarks). Every job has a difficulty: Easy, Medium, Hard or Absolute Legend.
//  Most of them are about breaking things. The job board (U, or Job board in the pause menu) lists them all,
//  and picking one puts it on your GPS.
// =====================================================================
const JOB_TIERS = [
  { k: 'easy', name: 'Easy', col: '#4fc3f7' },
  { k: 'medium', name: 'Medium', col: '#ffb21e' },
  { k: 'hard', name: 'Hard', col: '#ff5a3d' },
  { k: 'legend', name: 'Absolute Legend', col: '#c86bff' }];
const JOB_KINDS = { wreck: 'Destruction', cops: 'Destruction', hit: 'Destruction', hitlist: 'Destruction', demolish: 'Destruction', servo: 'Destruction', carnage: 'Destruction',
  deliver: 'Theft', race: 'Race', cargo: 'Delivery', getaway: 'Getaway', taxi: 'Taxi', sink: 'Insurance job', survive: 'Survival', chopper: 'Destruction', story: 'Story' };
const JOBS = { open: false, tab: -1, wp: null, beam: null, listN: 0 };
// what tier a mission is: the generated jobs say so, the hand-made ones go by how much they pay
function jobTier(d) { if (d.tier != null) return d.tier; const r = d.reward || 0; return r < 1500 ? 0 : r < 2600 ? 1 : r < 6000 ? 2 : 3; }
function jobKind(d) { return d.kind ? JOB_KINDS[d.kind] || 'Job' : d.heist ? 'Heist' : 'Story'; }
// a small seeded random number generator, so the same jobs (and their ids) come out every time
function jobHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function jobRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const jPick = (r, a) => a[(r() * a.length) | 0], jIn = (r, a, b) => a + r() * (b - a);
const jRound = n => Math.max(50, Math.round(n / 50) * 50);
const jDist = d => d < 950 ? Math.round(d / 50) * 50 + ' m' : (d / 1000).toFixed(d < 9500 ? 1 : 0) + ' km';
const jSlug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
// ---------- the map, as the jobs see it ----------
const _jq = [], _jn = [];
// the nearest stretch of ordinary road (no freeways, no bridges): its middle, the footpath beside it and a parking spot at the kerb
function jobRoad(x, z, maxCls, R0) {
  let best = null, bd = 1e18;
  for (let R = R0 || 90; !best && R <= 2900; R *= 2) {
    const list = W._eg ? W._eg.query(x - R, z - R, x + R, z + R, _jq) : W.edges;
    for (const e of list) {
      if ((e.cls || 0) > maxCls || e.br || e.len < 34) continue;
      const A = W.nodes[e.a], B = W.nodes[e.b], dx = B.x - A.x, dz = B.z - A.z;
      const t = clamp(((x - A.x) * dx + (z - A.z) * dz) / (e.len * e.len), 0.3, 0.7), px = A.x + dx * t, pz = A.z + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd && d < R * R) { bd = d; best = { e, x: px, z: pz, ux: dx / e.len, uz: dz / e.len }; }
    }
  }
  if (!best) return null;
  const { e, ux, uz } = best, hw = W.hw;
  let sd = 1; if (waterAt(best.x - uz * (hw + 2), best.z + ux * (hw + 2))) sd = -1;   // the dry side of the road
  const sx = best.x - uz * (hw + 1.6) * sd, sz = best.z + ux * (hw + 1.6) * sd;
  if (waterAt(sx, sz) || waterAt(best.x, best.z)) return null;
  const nm = W.osm && e.nm != null ? W.osm.names[e.nm] || '' : '';
  return { x: best.x, z: best.z, h: Math.atan2(ux, uz), sx, sz, px: best.x - uz * (hw - 1.6) * sd, pz: best.z + ux * (hw - 1.6) * sd, ph: Math.atan2(ux, uz), street: nm, e };
}
// somewhere a set distance from (x, z), on a road
function jobSpotAt(r, x, z, dMin, dMax, maxCls) {
  for (let t = 0; t < 10; t++) {
    const a = r() * TAU, d = jIn(r, dMin, dMax), tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
    const B = W.bounds; if (B && (tx < B.x0 + 300 || tx > B.x1 - 300 || tz < B.z0 + 300 || tz > B.z1 - 300)) continue;
    const s = jobRoad(tx, tz, maxCls == null ? 3 : maxCls); if (!s) continue;
    const dd = Math.hypot(s.x - x, s.z - z); if (dd < dMin * 0.7 || dd > dMax * 1.3) continue;
    return s;
  }
  return null;
}
function jobPlaces() {
  if (W.osm && typeof PERTH_OSM !== 'undefined') { const B = W.bounds; return PERTH_OSM.places.filter(p => p[3] !== 'neighbourhood' && p[1] > B.x0 + 200 && p[1] < B.x1 - 200 && p[2] > B.z0 + 200 && p[2] < B.z1 - 200).map(p => ({ n: p[0], x: p[1], z: p[2] })); }
  return [];
}
function jobPlaceAt(x, z) { let best = null, bd = 1e18; for (const p of JOBS.places || []) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } } return best ? best.n : W.name || 'town'; }
// "on Walcott Street, Mount Lawley"
function jobWhere(s, noStreet) { const pl = jobPlaceAt(s.x, s.z); return !noStreet && s.street ? `${s.street}, ${pl}` : pl; }
// named places people would head for: stations, museums, stadiums and hospitals (the hospitals only as somewhere to drop a passenger)
function jobLandmarks() {
  if (!W.osm) return [];
  const bad = /memorial|grave|cemetery|church|chapel|mosque|temple|synagogue|shrine|victim|plaque|admin/i;
  return W.osm.poi.filter(p => p.n && ['station', 'museum', 'stadium', 'hospital', 'sight'].includes(p.k) && !bad.test(p.n)).map(p => ({ n: p.n, k: p.k, x: p.x, z: p.z }));
}
function jobLandmark(r, x, z, dMin, dMax, kinds) {
  const ok = JOBS.marks.filter(p => (!kinds || kinds.includes(p.k)) && (d => d > dMin && d < dMax)(Math.hypot(p.x - x, p.z - z)));
  if (!ok.length) return null;
  const p = jPick(r, ok), s = jobRoad(p.x, p.z, 3, 60); if (!s || Math.hypot(s.x - p.x, s.z - p.z) > 260) return null;
  let n = p.n; if (p.k === 'station' && !/station|bus|port|interchange/i.test(n)) n += ' station';
  return Object.assign(s, { mark: n, mk: p.k });
}
function jobBuildings(x, z, r) {   // how many real buildings stand within r of (x, z)
  const D = W.osm; if (!D || !D.bt) return 0; const t = D.bt, B = D.B; let n = 0;
  const i0 = clamp(Math.floor((x - r - t.X0) / t.T), 0, t.NX - 1), i1 = clamp(Math.floor((x + r - t.X0) / t.T), 0, t.NX - 1), j0 = clamp(Math.floor((z - r - t.Z0) / t.T), 0, t.NZ - 1), j1 = clamp(Math.floor((z + r - t.Z0) / t.T), 0, t.NZ - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * t.NX + i; for (let q = t.start[k]; q < t.start[k + 1]; q++) { const id = t.list[q], o = id * 4; if (Math.hypot((B.bx[o] + B.bx[o + 2]) / 2 - x, (B.bx[o + 1] + B.bx[o + 3]) / 2 - z) < r) n++; } }
  return n;
}
const JOB_PAINT = [['red', '#c0262e'], ['white', '#e8e8e6'], ['black', '#15171b'], ['silver', '#b8bcc2'], ['blue', '#1f4fd1'], ['yellow', '#f5c400'], ['green', '#2f7d3a'], ['orange', '#e66a1f'], ['purple', '#6b3fa0'], ['gold', '#c9a227']];
function jobCar(r, tier, bodies) {
  const body = jPick(r, bodies || ['viper', 'brute', 'ranger', 'comet', 'bubble', 'viper', 'brute', tier >= 2 ? 'cybertruck' : 'comet']), [pn, paint] = jPick(r, JOB_PAINT);
  const car = { body, paint, finish: r() < 0.5 ? 'metallic' : 'gloss', rim: jPick(r, ['sport', 'disc', 'classic', 'mesh']), rimColor: '#2a2c30', tint: 1 };
  return { car, desc: `${pn} ${BODIES[body] ? BODIES[body].name : 'car'}` };
}
function jobWater(x, z, R) {   // the nearest open water to (x, z)
  let best = null, bd = 1e18;
  for (let d = 80; d <= R; d += 80) { for (let k = 0; k < 24; k++) { const a = k / 24 * TAU, wx = x + Math.cos(a) * d, wz = z + Math.sin(a) * d; if (waterAt(wx, wz) && waterAt(wx + 30, wz) && waterAt(wx - 30, wz) && waterAt(wx, wz + 30) && waterAt(wx, wz - 30)) { const q = d * d; if (q < bd) { bd = q; best = [wx, wz]; } } } if (best) break; }
  return best;
}
function jobWaterName(p) {
  if (!W.osm) return 'the water';
  if (p[0] < -8700) return 'the Indian Ocean';
  if (Math.hypot(p[0] + 5100, p[1] + 3440) < 1300) return 'Herdsman Lake';
  if (Math.hypot(p[0] + 2600, p[1] + 1600) < 700) return 'Lake Monger';
  return 'the Swan River';
}
// ---------- the job makers: each one turns a place, a giver spot and a difficulty into a mission ----------
const JOB_BASE = [900, 2000, 4500, 11000];
function jobPay(r, tier, mul, travel) { return jRound(JOB_BASE[tier] * mul * jIn(r, 0.88, 1.15) + (travel || 0) * [0.08, 0.12, 0.17, 0.24][tier]); }
const JOB_MAKE = {
  wreck(r, g, tier, A) {
    const n = [6, 12, 20, 32][tier], time = [110, 150, 190, 240][tier];
    return { kind: 'wreck', name: jPick(r, ['Wrecking Crew', 'Scrap Run', 'Smash Hits', 'Panel Beater\'s Dream', 'Bumper Cars', 'Write-Offs', 'Crash Test']), reward: jobPay(r, tier, 1, 0), time,
      blurb: jPick(r, [`A panel beater in ${A} is short on work. Write off ${n} cars any way you like and the jobs will roll in.`,
        `The scrapyard in ${A} pays by the wreck. Total ${n} cars before the clock runs out.`,
        `An insurance assessor wants ${A}'s claims to go through the roof. Wreck ${n} cars, any cars, as fast as you can.`]),
      steps: [{ t: 'destroy', n, text: 'Wreck cars' }] };
  },
  cops(r, g, tier, A) {
    const n = [2, 4, 7, 12][tier], stars = [2, 3, 4, 5][tier], time = [160, 200, 250, 330][tier];
    return { kind: 'cops', name: jPick(r, ['Blue Light Disco', 'Badge Basher', 'Copper Scrapper', 'Siren Song', 'Thin Blue Line', 'Roadblock Rumble']), reward: jobPay(r, tier, 1.25, 0), time,
      blurb: jPick(r, [`Someone in ${A} has a grudge against the police. Kick up ${stars}-star trouble and wreck ${n} police cruisers.`,
        `The cops keep towing a mate's car in ${A}. Return the favour: wreck ${n} cruisers while they chase you.`]),
      steps: [{ t: 'wanted', stars }, { t: 'copwreck', n, stars, text: 'Wreck police cruisers' }] };
  },
  hit(r, g, tier, A) {
    const s = jobSpotAt(r, g.x, g.z, [500, 1100, 1900, 3000][tier], [1200, 2400, 3800, 6000][tier], 2); if (!s) return null;
    const { car, desc } = jobCar(r, tier), moving = tier >= 2, armor = tier + 1, d = Math.hypot(s.x - g.x, s.z - g.z), B = jobWhere(s, moving);
    car.armor = armor; if (armor >= 3) car.height = 'lifted';
    const plated = armor >= 3 ? ' It has armour plating, so bring something heavy.' : '';
    return { kind: 'hit', name: jPick(r, ['Hit Job', 'Marked Car', 'Repo Gone Wrong', 'Scorched Earth', 'No More Rides', 'Lemon']), reward: jobPay(r, tier, 1.1, d), time: Math.round(d * 1.4 / [12, 15, 18, 21][tier] + 70),
      blurb: (moving ? `A ${desc} is cruising around ${B}. Its owner crossed the wrong people. Find it and wreck it before the clock runs out.` : `A ${desc} parked on ${B} belongs to someone who owes a lot of money. Make sure it never drives again.`) + plated,
      steps: [{ t: 'hit', targets: [{ at: [s.px, s.pz, s.ph], car, moving }], text: 'Wreck the marked car' }] };
  },
  hitlist(r, g, tier, A) {
    const n = [3, 4, 5, 7][tier], R = [450, 800, 1300, 2200][tier], c = jobSpotAt(r, g.x, g.z, 300, R, 3); if (!c) return null;
    const T = []; let path = Math.hypot(c.x - g.x, c.z - g.z), lx = c.x, lz = c.z;
    for (let k = 0; k < n * 3 && T.length < n; k++) {
      const s = jobSpotAt(r, c.x, c.z, 60, R, 2); if (!s || T.some(t => Math.hypot(t.at[0] - s.px, t.at[1] - s.pz) < 140)) continue;
      const { car } = jobCar(r, tier); car.armor = clamp(tier + (r() < 0.5 ? 0 : 1), 1, 4);
      T.push({ at: [s.px, s.pz, s.ph], car, moving: r() < [0, 0.25, 0.5, 0.7][tier] }); path += Math.hypot(s.px - lx, s.pz - lz); lx = s.px; lz = s.pz;
    }
    if (T.length < n) return null;
    const B = jobPlaceAt(c.x, c.z);
    return { kind: 'hitlist', name: jPick(r, ['Hit List', 'Clean Sweep', 'Grudge Match', 'Payback', 'Spring Cleaning', 'Car Park Massacre']), reward: jobPay(r, tier, 1.35, path), time: Math.round(path * 1.35 / [12, 15, 18, 21][tier] + 40 * n),
      blurb: jPick(r, [`Payback time. ${n} cars around ${B} belong to a rival crew. Wreck every one of them.`,
        `A crew from ${B} has been muscling in on ${A}. Their ${n} cars are marked on your map. Leave nothing drivable.`]) + (tier >= 2 ? ' Some of them are on the move.' : ''),
      steps: [{ t: 'hit', targets: T, text: 'Wreck the marked cars' }] };
  },
  demolish(r, g, tier, A) {
    const n = [3, 6, 12, 24][tier], rad = [260, 340, 440, 600][tier];
    let c = null; for (let k = 0; k < 6 && !c; k++) { const s = k ? jobSpotAt(r, g.x, g.z, 150, 900, 2) : jobRoad(g.x, g.z, 2); if (s && jobBuildings(s.x, s.z, rad) >= n * 4) c = s; }
    if (!c) return null;
    const B = jobWhere(c);
    return { kind: 'demolish', name: jPick(r, ['Wrecking Ball', 'Knock It Down', 'Urban Renewal', 'Bulldozer', 'Flatten It', 'Tear Down This Wall', 'Brick by Brick']), reward: jobPay(r, tier, 1.3, 0), time: [200, 260, 330, 450][tier],
      blurb: jPick(r, [`A developer wants a chunk of ${jobPlaceAt(c.x, c.z)} cleared for apartments and doesn't care how. Knock down ${n} buildings within ${rad} m of the marker on ${B}.`,
        `Urban renewal, ${jobPlaceAt(c.x, c.z)} style: flatten ${n} buildings near ${c.street || 'the marker'}. Ram them at speed, blow them up, or crash something big into them.`]),
      steps: [{ t: 'demolish', at: [c.x, c.z], r: rad, n, text: 'Knock down buildings' }] };
  },
  deliver(r, g, tier, A) {
    const s = jobSpotAt(r, g.x, g.z, [250, 350, 450, 600][tier], [650, 900, 1200, 1500][tier], 2); if (!s) return null;
    const dst = (r() < 0.35 && jobLandmark(r, s.x, s.z, [1400, 2400, 3800, 6500][tier], [3000, 5200, 8500, 15000][tier], ['station', 'stadium', 'museum'])) || jobSpotAt(r, s.x, s.z, [1400, 2400, 3800, 6500][tier], [3000, 5200, 8500, 15000][tier], 2); if (!dst) return null;
    const { car, desc } = jobCar(r, tier), d = Math.hypot(s.x - g.x, s.z - g.z) + Math.hypot(dst.x - s.x, dst.z - s.z), minH = [0.3, 0.5, 0.65, 0.8][tier];
    const where = dst.mark ? `the car park at ${dst.mark}` : `a lock-up on ${jobWhere(dst)}`;
    return { kind: 'deliver', name: jPick(r, ['Hot Wheels', 'Special Order', 'Five Finger Discount', 'Boosted', 'Shopping List', 'Collector\'s Item']), reward: jobPay(r, tier, 1, d), time: Math.round(d * 1.35 / [13, 16, 19, 22][tier] + 35),
      blurb: `A buyer in ${jobPlaceAt(dst.x, dst.z)} wants a ${desc}. One is parked on ${jobWhere(s)}. Get it to ${where} with at least ${Math.round(minH * 100)}% of it left.`,
      steps: [{ t: 'steal', at: [s.px, s.pz, s.ph], car, text: `Steal the ${desc}` }, { t: 'deliver', at: [dst.x, dst.z], r: 9, minHealth: minH, text: `Deliver it to ${dst.mark || jobPlaceAt(dst.x, dst.z)}` }] };
  },
  race(r, g, tier, A) {
    const dst = jobSpotAt(r, g.x, g.z, [1800, 3000, 5000, 9000][tier], [3200, 5500, 9000, 17000][tier], 3); if (!dst) return null;
    const d = Math.hypot(dst.x - g.x, dst.z - g.z), pace = [15, 19, 23, 27][tier], B = jobPlaceAt(dst.x, dst.z);
    return { kind: 'race', name: B !== A && r() < 0.6 ? `${A} to ${B}` : jPick(r, ['Cross Town', 'Long Way Round', 'Red Light Run', 'Rat Run', 'Sprint', 'Commute']), reward: jobPay(r, tier, 0.9, d), time: Math.round(d * 1.3 / pace + 20),
      blurb: `${A} to ${B} on real roads, against the clock. Hit every checkpoint. The clock is set from the route, so take it fast.`,
      steps: [{ t: 'cps', route: [[g.x, g.z], [dst.x, dst.z]], gap: [260, 320, 380, 450][tier], pace, slack: 20, text: 'Checkpoint' }] };
  },
  cargo(r, g, tier, A) {
    const lo = [1000, 2000, 3500, 6000][tier], hi = [2600, 4200, 6800, 12000][tier];
    const dst = (r() < 0.6 && jobLandmark(r, g.x, g.z, lo, hi, ['station', 'stadium', 'museum'])) || jobSpotAt(r, g.x, g.z, lo, hi, 2); if (!dst) return null;
    const [item, short] = jPick(r, [['a wedding cake', 'cake'], ['a crate of champagne', 'champagne'], ['a tray of meat pies', 'pies'], ['an antique mirror', 'mirror'], ['a crate of fine wine', 'wine'], ['a glass sculpture', 'sculpture'], ['a fish tank, with the fish', 'fish tank'], ['six dozen eggs', 'eggs'], ['a priceless vase', 'vase']]);
    const d = Math.hypot(dst.x - g.x, dst.z - g.z), maxLoss = [0.45, 0.32, 0.22, 0.12][tier], to = dst.mark || jobWhere(dst);
    return { kind: 'cargo', name: jPick(r, ['Fragile', 'Handle With Care', 'This Way Up', 'Glass Act', 'Precious Cargo']), reward: jobPay(r, tier, 0.9, d), time: Math.round(d * 1.35 / [11, 13, 15, 17][tier] + 25),
      blurb: `${item[0].toUpperCase() + item.slice(1)} has to get from ${A} to ${to}. Every bump costs you, so drive like your nan is in the back.`,
      steps: [{ t: 'goto', car: true, at: [dst.x, dst.z], r: 9, maxLoss, text: `Deliver the ${short} to ${dst.mark || jobPlaceAt(dst.x, dst.z)}` }] };
  },
  getaway(r, g, tier, A) {
    const stars = [2, 3, 4, 5][tier], dst = jobSpotAt(r, g.x, g.z, [1500, 3000, 5000, 8000][tier], [3000, 5200, 8500, 15000][tier], 1); if (!dst) return null;
    const d = Math.hypot(dst.x - g.x, dst.z - g.z), B = jobWhere(dst);
    return { kind: 'getaway', name: jPick(r, ['Getaway', 'Lie Low', 'Heat Off', 'Skip Town', 'Hide and Seek', 'Off the Radar']), reward: jobPay(r, tier, 1.1, d),
      blurb: `Stir up ${stars}-star trouble in ${A}, shake the police, then lie low on ${B}.`,
      steps: [{ t: 'wanted', stars }, { t: 'evade', text: 'Lose the police' }, { t: 'goto', car: true, at: [dst.x, dst.z], r: 9, text: `Lie low in ${jobPlaceAt(dst.x, dst.z)}` }] };
  },
  taxi(r, g, tier, A) {
    const p = jobSpotAt(r, g.x, g.z, 60, 180, 2); if (!p) return null;
    const lo = [1400, 2400, 4000, 6500][tier], hi = [3000, 5000, 7500, 13000][tier];
    const dst = (r() < 0.7 && jobLandmark(r, p.x, p.z, lo, hi)) || jobSpotAt(r, p.x, p.z, lo, hi, 2); if (!dst) return null;
    const fare = dst.mk === 'hospital' ? 'A surgeon who is on call' : jPick(r, ['A nervous accountant', 'A famous footballer', 'A bride running late', 'A rock star', 'A tourist with far too much luggage', 'A getaway driver who forgot his car', 'A magician late for a show', 'A very important cat breeder']);
    const d = Math.hypot(p.x - g.x, p.z - g.z) + Math.hypot(dst.x - p.x, dst.z - p.z), to = dst.mark || jobWhere(dst);
    return { kind: 'taxi', name: jPick(r, ['Fare Game', 'Running Late', 'Express Service', 'Meter Running', 'Rideshare Rush', 'Airport Run']), reward: jobPay(r, tier, 0.8, d), time: Math.round(d * 1.35 / [13, 16, 19, 22][tier] + 35),
      blurb: `${fare} needs to get from ${A} to ${to}, fast. Pick them up in a car and floor it.`,
      steps: [{ t: 'pickup', at: [p.sx, p.sz], who: 'fare', text: 'Pick up your passenger', lost: 'Your passenger was killed', got: 'Your passenger is in. Go!' },
        { t: 'goto', car: true, at: [dst.x, dst.z], r: 9, text: `Drop them at ${dst.mark || jobPlaceAt(dst.x, dst.z)}` }] };
  },
  sink(r, g, tier, A) {
    const wp = jobWater(g.x, g.z, [1800, 2600, 3400, 4000][tier]); if (!wp) return null;
    const s = jobSpotAt(r, g.x, g.z, 200, 700, 2); if (!s) return null;
    const { car, desc } = jobCar(r, tier), wn = jobWaterName(wp), d = Math.hypot(s.x - g.x, s.z - g.z) + Math.hypot(wp[0] - s.x, wp[1] - s.z);
    return { kind: 'sink', name: jPick(r, ['Swan Dive', 'Splashdown', 'Sleep With the Fishes', 'Car Wash', 'Deep End', 'Making Waves']), reward: jobPay(r, tier, 0.9, d), time: tier ? Math.round(d * 1.4 / [12, 14, 17, 20][tier] + 40) : 0,
      blurb: `An insurance job. Take the ${desc} parked on ${jobWhere(s)} and drive it into ${wn}. Don't blow it up first.`,
      steps: [{ t: 'steal', at: [s.px, s.pz, s.ph], car, text: `Steal the ${desc}` }, { t: 'sink', text: `Drive it into ${wn}`, at: wp }] };
  },
  survive(r, g, tier, A) {
    const stars = [2, 3, 4, 5][tier], dur = [45, 75, 110, 180][tier];
    return { kind: 'survive', name: jPick(r, ['Heat Wave', 'Hold the Line', 'Siege', 'Last One Standing', 'Pressure Cooker']), reward: jobPay(r, tier, 1, 0),
      blurb: `Hold out in and around ${A} for ${dur} seconds with ${stars} stars on your tail.`,
      steps: [{ t: 'wanted', stars }, { t: 'survive', dur, stars, text: 'Survive the police' }] };
  },
  chopper(r, g, tier, A) {
    if (tier < 2) return null;
    return { kind: 'chopper', name: jPick(r, ['Chopper Down', 'Eye in the Sky', 'Grounded', 'Rotor Wash']), reward: jobPay(r, tier, 1.2, 0),
      blurb: `The police chopper keeps buzzing ${A}. Kick up enough trouble to bring it out, then bring it down. Homing missiles (V) help, so does a lot of lead.`,
      steps: [{ t: 'wanted', stars: 3 }, { t: 'heli', text: 'Shoot down the police chopper' }] };
  }
};
// spare names for when a suburb gets two of the same kind
const JOB_ALT = { wreck: ['Smash and Dash', 'Pile-Up', 'Fender Bender'], cops: ['Hot Pursuit', 'Cop Shop'], hit: ['Contract', 'Last Ride', 'Bad Debt'], hitlist: ['Rival Crew', 'Turf War', 'Scorched Streets'],
  demolish: ['Demolition Man', 'Rubble Rouser', 'Wrecking Crew'], deliver: ['Lifted', 'Joyride', 'Car Shopping'], race: ['Time Trial', 'Pedal to the Metal'], cargo: ['Gently Does It', 'Fragile Freight'],
  getaway: ['Clean Escape', 'Gone to Ground'], taxi: ['Hurry Up', 'Next Stop'], sink: ['Dunked', 'Belly Flop'], survive: ['Stand Your Ground', 'Under Siege'], chopper: ['Clipped Wings'] };
// which kind of job, by weight: mostly destruction
const JOB_MIX = [['wreck', 10], ['cops', 7], ['hit', 10], ['hitlist', 8], ['demolish', 11], ['deliver', 8], ['race', 7], ['cargo', 5], ['getaway', 6], ['taxi', 5], ['sink', 4], ['survive', 4], ['chopper', 3]];
function jobPickKind(r, avoid) {
  let tot = 0; for (const [k, w] of JOB_MIX) if (!avoid.includes(k)) tot += w;
  let x = r() * tot; for (const [k, w] of JOB_MIX) { if (avoid.includes(k)) continue; x -= w; if (x <= 0) return k; } return 'wreck';
}
function jobPickTier(r, d) {   // the further out of the city, the harder the jobs tend to be
  const w = d < 3000 ? [0.42, 0.34, 0.17, 0.07] : d < 7000 ? [0.28, 0.34, 0.26, 0.12] : [0.18, 0.3, 0.3, 0.22];
  let x = r(); for (let k = 0; k < 4; k++) { x -= w[k]; if (x <= 0) return k; } return 3;
}
// ---------- all the jobs for this map ----------
function buildJobs() {
  JOBS.places = jobPlaces(); JOBS.marks = jobLandmarks();
  if (!JOBS.places.length) return [];
  const out = [], givers = [], free = (x, z) => givers.every(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 > 140 * 140);
  const names = new Set();   // no two jobs with the same name in one suburb
  const add = (d, g, tier, area, id) => {
    if (!d) return false;
    if (names.has(area + '|' + d.name)) { const alt = JOB_ALT[d.kind]; if (alt) d.name = alt.find(n => !names.has(area + '|' + n)) || d.name; }
    names.add(area + '|' + d.name);
    Object.assign(d, { id, tier, area, giver: [g.sx, g.sz], job: true }); out.push(d); givers.push(d.giver); return true;
  };
  for (const pl of JOBS.places) {
    const r = jobRng(jobHash('jobs1:' + pl.n)), count = pl.n === 'Perth City' ? 8 : Math.hypot(pl.x, pl.z) < 4000 ? 4 : 3, used = [];
    for (let k = 0; k < count; k++) {
      let g = null; for (let t = 0; t < 10 && !g; t++) { const s = jobSpotAt(r, pl.x, pl.z, k ? 120 : 0, k ? 750 : 260, 2); if (s && free(s.sx, s.sz)) g = s; }
      if (!g) continue;
      const tier = jobPickTier(r, Math.hypot(g.x, g.z));
      for (let tries = 0; tries < 5; tries++) {
        const kind = k === 0 && !used.length ? jPick(r, ['wreck', 'hit', 'demolish', 'hitlist']) : jobPickKind(r, used.slice(-3));
        if (add(JOB_MAKE[kind](r, g, tier, pl.n), g, tier, pl.n, 'j' + jSlug(pl.n) + k)) { used.push(kind); break; }
      }
    }
  }
  // every servo can go up: one job per gas station
  (GAS_SITES[W.id] || []).forEach((gs, i) => {
    const r = jobRng(jobHash('servo' + i)), g = jobSpotAt(r, gs[0], gs[1], 260, 700, 2); if (!g || !free(g.sx, g.sz)) return;
    const tier = 1 + (i % 2), A = jobPlaceAt(gs[0], gs[1]);
    add({ kind: 'servo', name: jPick(r, ['Servo Inferno', 'Fuel to the Fire', 'Gas Leak', 'Pump Action', 'Unleaded']), reward: jobPay(r, tier, 1.4, 0), time: tier === 2 ? 150 : 0,
      blurb: `The owner of the servo in ${A} wants the insurance money. Blow the place sky high: shoot the pumps, or ram them with something heavy.${tier === 2 ? ' The police are already watching it.' : ''}`,
      steps: tier === 2 ? [{ t: 'wanted', stars: 2 }, { t: 'servo', at: gs, text: 'Blow up the gas station' }] : [{ t: 'servo', at: gs, text: 'Blow up the gas station' }] }, g, tier, A, 'jservo' + i);
  });
  // the big ones: right across the map
  if (W.osm) for (const S of JOB_SPECIALS) {
    const r = jobRng(jobHash('sp:' + S.id)), g = jobRoad(S.at[0], S.at[1], 2); if (!g) continue;
    const d = S.make(r, g); if (d) add(d, g, S.tier != null ? S.tier : 3, jobPlaceAt(g.x, g.z), S.id);
  }
  return out;
}
const JOB_SPECIALS = [
  { id: 'jxtour', at: [244, 399], make(r, g) {
    const via = [[g.x, g.z], [-3236, -77], [-9340, -6245], [-7488, -9062], [590, -9907], [4262, -6525], [10610, -5965], [9649, -2078], [3541, 2224], [562, 3179]];
    return { kind: 'race', name: 'The Grand Tour', reward: 28000, time: 1500,
      blurb: 'The whole of Perth in one go: the city, Subiaco, Scarborough, Karrinyup, Mirrabooka, Morley, Guildford, the airport, Victoria Park and back to South Perth. Every checkpoint, against the clock.',
      steps: [{ t: 'cps', route: via, gap: 600, pace: 26, slack: 40, text: 'Checkpoint' }] }; } },
  { id: 'jxcoast', at: [-9659, 4798], make(r, g) {
    const d = jobRoad(10610, -5965, 1);
    return d && { kind: 'getaway', name: 'Coast to Coast', reward: 24000,
      blurb: 'Five stars at Cottesloe Beach, then all the way across Perth to Guildford with every cop in the city behind you. Lose them before you get there.',
      steps: [{ t: 'wanted', stars: 5 }, { t: 'goto', car: true, at: [d.x, d.z], r: 10, text: 'Get to Guildford' }, { t: 'evade', text: 'Lose the police' }] }; } },
  { id: 'jxcarnage', at: [-43, -493], make() {
    return { kind: 'carnage', name: 'Total Carnage', reward: 22000, time: 300,
      blurb: 'Northbridge on a Saturday night, but worse. Wreck 40 cars in five minutes. Anything goes.',
      steps: [{ t: 'destroy', n: 40, text: 'Wreck cars' }] }; } },
  { id: 'jxflatten', at: [-3236, -77], make(r, g) {
    return { kind: 'demolish', name: 'Flatten Subiaco', reward: 30000, time: 600,
      blurb: 'Someone wants Subiaco gone. Knock down 30 buildings within 600 m of the marker in ten minutes. Planes, tanks, fuel tankers, whatever it takes.',
      steps: [{ t: 'demolish', at: [g.x, g.z], r: 600, n: 30, text: 'Knock down buildings in Subiaco' }] }; } },
  { id: 'jxwanted', at: [3618, 878], make() {
    return { kind: 'cops', name: 'Most Wanted', reward: 26000, time: 420,
      blurb: 'Five stars over Burswood. Wreck 10 police cruisers, then stay alive another two minutes.',
      steps: [{ t: 'wanted', stars: 5 }, { t: 'copwreck', n: 10, stars: 5, text: 'Wreck police cruisers' }, { t: 'survive', dur: 120, stars: 5, text: 'Survive' }] }; } },
  { id: 'jxzigzag', at: [12300, -3000], make(r, g) {
    if (!W.hills) return null;
    const via = [[g.x, g.z], [14700, -3050], [16900, -1500], [15900, -1800], [14650, -2300], [13300, -2600]];
    return { kind: 'race', name: 'The Zig Zag', reward: 18000, time: 600,
      blurb: 'Up Kalamunda Road into the hills, then back down the Zig Zag, every hairpin of it, to Roe Highway. Against the clock, and the edge is a long way down.',
      steps: [{ t: 'cps', route: via, gap: 260, pace: 17, slack: 45, text: 'Checkpoint' }] }; } },
  { id: 'jxhills', at: [11000, -5900], make(r, g) {
    if (!W.hills) return null;
    return { kind: 'getaway', name: 'Head for the Hills', reward: 16000,
      blurb: 'Four stars in Guildford, then up the Great Eastern Highway onto the scarp, all the way to Mundaring Weir Road. Lose the police up there among the trees.',
      steps: [{ t: 'wanted', stars: 4 }, { t: 'goto', car: true, at: [18600, -5350], r: 14, text: 'Get up into the hills' }, { t: 'evade', text: 'Lose the police' }] }; } },
  { id: 'jxairport', at: [9649, -2078], make(r, g) {
    const T = []; for (let k = 0; k < 8 && T.length < 6; k++) { const s = jobSpotAt(r, 9800, -2600, 200, 1600, 2); if (s && !T.some(t => Math.hypot(t.at[0] - s.px, t.at[1] - s.pz) < 200)) { const { car } = jobCar(r, 3); car.armor = 4; T.push({ at: [s.px, s.pz, s.ph], car, moving: k % 2 === 1 }); } }
    return T.length >= 4 && { kind: 'hitlist', name: 'Departure Lounge', reward: 25000, time: 480,
      blurb: `A smuggling ring is moving out through Perth Airport tonight in ${T.length} armour-plated cars. None of them gets to the terminal.`,
      steps: [{ t: 'hit', targets: T, text: 'Wreck the smugglers\' cars' }] }; } }
];
// ---------- the new kinds of objective ----------
// wreck one or more marked cars (parked, or driving around); sinking them counts too
STEP.hit = {
  start(st, s) {
    s.cars = []; s.n = 0;
    for (const t of st.targets) {
      const cfg = Object.assign(randomTrafficCfg(), t.car || {}, { plate: 'TARGET' });
      let v = null;
      if (t.moving) { const pt = randomLanePoint(t.at[0], t.at[1], 0, 160, false); if (pt) { v = new Vehicle(cfg, 'traffic'); v.place(pt.x, pt.z, pt.h, 9); aiInit(v, pt.edge, pt.from); } }
      if (!v) { clearArea(t.at[0], t.at[1], 6); v = new Vehicle(cfg, 'parked'); v.place(t.at[0], t.at[1], t.at[2], 0); }
      v.mission = true; v.target = true; VEH.list.push(v); s.cars.push(v);
    }
  },
  update(st, s) {
    const T = PF(); let near = null, nd = 1e18;
    for (const v of s.cars) {
      if (v.hitDone) continue;
      if (v.wrecked || v.sunk || !VEH.list.includes(v)) { v.hitDone = true; s.n++; SFX.ding(); if (s.n < s.cars.length) feed(`Target down: ${s.cars.length - s.n} to go`, 'green'); continue; }
      const d = (v.x - T.x) ** 2 + (v.z - T.z) ** 2; if (d < nd) { nd = d; near = v; }
    }
    if (!near) { MIS.arrow.visible = false; nextStep(); return; }
    setObj(`${st.text}${s.cars.length > 1 ? ` <small>${s.n} of ${s.cars.length}</small>` : ''}`, near.x, near.z);
    if (nd < 350 * 350 && G.player !== near) arrowOver(near.x, near.y + near.height + 1.8, near.z); else MIS.arrow.visible = false;
  },
  stop(st, s) { for (const v of s.cars || []) { v.mission = false; v.target = false; if (v !== G.player) { v.abandoned = true; v.abandonT = GT; } } }
};
// wreck police cruisers while they chase you
STEP.copwreck = {
  start(st, s) { s.base = G.stats.cops; if (settings.police === 'off') failMission('The police are switched off in Settings, so there is nobody to wreck'); },
  update(st, s) {
    if (wanted.stars < st.stars) { wanted.heat = Math.max(wanted.heat, st.stars + 0.4); wanted.stars = st.stars; }
    const n = G.stats.cops - s.base; setObj(`${st.text} <small>${Math.min(n, st.n)} of ${st.n}</small>`);
    if (n >= st.n) nextStep();
  }
};
// knock down buildings near a spot
STEP.demolish = {
  start(st, s) { s.n = 0; s.marker = makeMarker(st.at[0], st.at[1], 9, MIS.mat.obj, 7); },
  update(st, s) {
    const T = PF(), d = Math.hypot(T.x - st.at[0], T.z - st.at[1]);
    setObj(`${st.text} <small>${s.n} of ${st.n}${d < st.r ? ' · you are in the zone' : ' · within ' + st.r + ' m of the marker'}</small>`, st.at[0], st.at[1]);
    if (s.n >= st.n) nextStep();
  }
};
function jobCollapse(x, z) {   // 61-destruct.js calls this whenever you bring a building down
  const s = MIS.s; if (!MIS.active || !s || s.st.t !== 'demolish') return;
  if (Math.hypot(x - s.st.at[0], z - s.st.at[1]) > s.st.r) return;
  s.n++; if (s.n < s.st.n) feed(`Building down: ${s.st.n - s.n} to go`, 'green');
}
// blow up one particular gas station
STEP.servo = {
  start(st, s) {
    let best = null, bd = 1e18; for (const q of SHOP.list) { if (q.kind !== 'gas') continue; const d = Math.hypot(q.gx - st.at[0], q.gz - st.at[1]); if (d < bd) { bd = d; best = q; } }
    s.stn = best;
    if (!best || bd > 120) failMission('That servo is not there any more');
    else if (best.blown || best.wrecked) failMission('That servo is still a smoking hole. Come back once it is rebuilt');
  },
  update(st, s) {
    const q = s.stn; if (!q) return;
    if (q.blown) { feed('Up she goes', 'green'); nextStep(); return; }
    setObj(st.text, q.gx, q.gz);
    const T = PF(); if (Math.hypot(T.x - q.gx, T.z - q.gz) < 300) arrowOver(q.gx, q.h + 9, q.gz); else MIS.arrow.visible = false;
  }
};
// checkpoints laid along the actual roads between places, with the clock set from the route
function jobNearestNode(x, z) {
  let best = -1, bd = 1e18;
  for (let R = 60; best < 0 && R < 6000; R *= 2) for (const nd of W.nodeGrid.query(x - R, z - R, x + R, z + R, _jn)) { if (!nd.edges.length) continue; const d = (nd.x - x) ** 2 + (nd.z - z) ** 2; if (d < bd) { bd = d; best = nd.id; } }
  return best;
}
function jobRoute(via, gap) {
  const pts = []; let len = 0, acc = 0, lx = 0, lz = 0;
  for (let k = 0; k + 1 < via.length; k++) {
    const a = jobNearestNode(via[k][0], via[k][1]), t = jobNearestNode(via[k + 1][0], via[k + 1][1]); if (a < 0 || t < 0) return null;
    const R = routeTo(W, t); if (!(R.dist[a] < 1e9)) return null;
    for (let v = a, guard = 0; v !== t && guard < 50000; guard++) {
      const u = R.next[v], A = W.nodes[v], B = W.nodes[u], l = Math.hypot(B.x - A.x, B.z - A.z); len += l; acc += l; v = u;
      if (acc >= gap) { pts.push([B.x, B.z]); acc = 0; lx = B.x; lz = B.z; }
    }
    const T = W.nodes[t]; if (Math.hypot(T.x - lx, T.z - lz) > 40) { pts.push([T.x, T.z]); lx = T.x; lz = T.z; acc = 0; }   // every place on the tour gets a checkpoint
  }
  return pts.length ? { pts, len } : null;
}
{ const cpsStart = STEP.cps.start;
  STEP.cps.start = function (st, s) {
    if (st.route) {
      const R = jobRoute(st.route, st.gap || 320);
      if (!R) { failMission('Could not find a way there by road'); return; }
      st.pts = R.pts; if (st.pace) MIS.timeLeft = Math.round(R.len / st.pace + (st.slack || 20));
    }
    cpsStart.call(this, st, s);
  }; }
// ---------- GPS: a beam of light over where you are going ----------
function initJobVisuals() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true); g.translate(0, 0.5, 0);
  JOBS.beamMat = new THREE.MeshBasicMaterial({ color: C('#ffb21e'), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  JOBS.beam = new THREE.Mesh(g, JOBS.beamMat); JOBS.beam.visible = false; JOBS.beam.renderOrder = 5; JOBS.beam.frustumCulled = false; scene.add(JOBS.beam);
  JOBS.giverMat = JOB_TIERS.map(t => { const m = MIS.mat.giver.clone(); m.color = C(t.col); return m; });
}
function jobSetGPS(d) {
  JOBS.wp = d; if (!d) return;
  const T = PF(); feed(`GPS: ${d.name}${d.area ? ' in ' + d.area : ''}, ${jDist(Math.hypot(T.x - d.giver[0], T.z - d.giver[1]))} away`, 'blue');
}
function updateJobs(dt) {
  if (!JOBS.beam) return;
  if (JOBS.wp && (MIS.active || !MIS.defs.includes(JOBS.wp))) JOBS.wp = null;
  let tx = null, tz = null, col = '#ffe14a';
  if (MIS.active) { if (MIS.objX != null) { tx = MIS.objX; tz = MIS.objZ; } }
  else if (JOBS.wp) { tx = JOBS.wp.giver[0]; tz = JOBS.wp.giver[1]; col = JOB_TIERS[jobTier(JOBS.wp)].col; }
  const T = PF(); const d = tx == null || !T ? 0 : Math.hypot(tx - T.x, tz - T.z);
  JOBS.beam.visible = tx != null && d > 45 && !(AC && AC.view);
  if (!JOBS.beam.visible) return;
  const w = clamp(d / 220, 1.2, 14), y = heightAt(tx, tz);
  JOBS.beam.position.set(tx, y, tz); JOBS.beam.scale.set(w, 260 + d * 0.06, w);
  if (JOBS.beamCol !== col) { JOBS.beamCol = col; JOBS.beamMat.color = C(col); }
  JOBS.beamMat.opacity = 0.14 + Math.sin(GT * 3) * 0.04;
}
// ---------- the job board ----------
function openJobs() {
  if (APP.mode !== 'game') return;
  if (!APP.paused) togglePause(true);
  $('#pause').hidden = true; JOBS.open = true; $('#jobs').hidden = false; renderJobs();
  setTimeout(() => { const b = $('#jobsList .jobRow'); if (b) b.focus(); }, 0);
}
function closeJobs(resume) { JOBS.open = false; $('#jobs').hidden = true; if (resume) togglePause(false); else $('#pause').hidden = !APP.paused; }
function renderJobs() {
  const T = PF() || { x: 0, z: 0 }, tabs = $('#jobsTabs'), list = $('#jobsList');
  const defs = MIS.defs.map(d => ({ d, t: jobTier(d), dist: Math.hypot(d.giver[0] - T.x, d.giver[1] - T.z) }));
  tabs.textContent = '';
  [[-1, 'All'], ...JOB_TIERS.map((t, i) => [i, t.name])].forEach(([i, name]) => {
    const n = defs.filter(q => i < 0 || q.t === i).length, b = document.createElement('button');
    b.textContent = `${name} ${n}`; b.setAttribute('aria-pressed', JOBS.tab === i ? 'true' : 'false'); b.onclick = () => { JOBS.tab = i; renderJobs(); }; tabs.append(b);
  });
  const show = defs.filter(q => JOBS.tab < 0 || q.t === JOBS.tab).sort((a, b) => a.dist - b.dist);
  list.textContent = '';
  const frag = document.createDocumentFragment();
  for (const q of show) {
    const d = q.d, tier = JOB_TIERS[q.t], done = !!MIS.done[d.id], b = document.createElement('button');
    b.className = 'jobRow' + (done ? ' done' : '') + (JOBS.wp === d ? ' on' : '');
    const chip = document.createElement('span'); chip.className = 'jobT'; chip.style.background = tier.col; chip.textContent = tier.name;
    const nm = document.createElement('span'); nm.className = 'jobN'; nm.textContent = (done ? '✓ ' : '') + d.name;
    const sub = document.createElement('small'); sub.textContent = `${jobKind(d)}${d.area ? ' · ' + d.area : ''}${d.time ? ' · ' + fmtTime(d.time) + ' limit' : ''}`; nm.append(sub);
    const rw = document.createElement('span'); rw.className = 'jobR'; rw.textContent = '$' + d.reward.toLocaleString();
    const ds = document.createElement('small'); ds.textContent = jDist(q.dist); rw.append(ds);
    b.append(chip, nm, rw); b.title = d.blurb;
    b.onclick = () => { if (MIS.active) { feed('Finish or abandon your current job first', 'red'); return; } jobSetGPS(d); closeJobs(true); };
    frag.append(b);
  }
  list.append(frag);
  const doneN = defs.filter(q => MIS.done[q.d.id]).length;
  $('#jobsNote').textContent = `${defs.length} jobs in ${W.name || 'this city'}, ${doneN} done. Pick one to put it on your GPS, then walk or drive into its marker. Nearest first.`;
}
function initJobBoard() {
  $('#jobsClose').onclick = () => closeJobs(false);
  $('#pJobs').onclick = openJobs;
}
