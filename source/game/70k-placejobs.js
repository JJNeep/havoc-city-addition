// ===================== Perth: jobs at real places =====================
// the airport terminals (35u-terms.js), Cottesloe Beach (66b-beach.js) and a real fish and chips shop
function termByK(k) { return ATRM.list.find(R => R.T.k === k); }
function termKerbAt(R, out) { const K = R.kerb; return K ? [K.x + K.nx * out, K.z + K.nz * out] : null; }
JOB_SPECIALS.push(
  { id: 'jxtransfer', tier: 2, at: [10855, -1201], make(r, g) {
    const A = termByK('T1'), B = termByK('T4'); if (!A || !B || !A.kerb || !B.kerb) return null;
    return { kind: 'taxi', name: 'Terminal Transfer', reward: 12000, time: 270,
      blurb: 'A pilot just landed at T1 International and their next flight leaves from T4 in four minutes. By road that is the long way round. The airfield is right there.',
      steps: [{ t: 'pickup', at: termKerbAt(A, 7), who: 'fare', text: 'Pick up the pilot at T1', lost: 'The pilot was killed', got: 'The pilot is in. T4, fast!' },
        { t: 'goto', car: true, at: termKerbAt(B, 11), r: 12, text: 'Drop the pilot at T4' }] }; } },
  { id: 'jxgrounded', tier: 3, at: [10615, -905], make() {
    if (!termByK('T1')) return null;
    return { kind: 'demolish', name: 'Ground Stop', reward: 32000, time: 600,
      blurb: 'Somebody wants every international flight out of Perth cancelled. Bring T1 International down, the whole terminal, in ten minutes. Tanks, planes, fuel tankers, dynamite: whatever it takes.',
      steps: [{ t: 'termdown', k: 'T1', text: 'Bring down T1 International' }] }; } },
  { id: 'jxbrollies', tier: 1, at: [-10060, 4752], make() {
    return { kind: 'carnage', name: 'Umbrella Season', reward: 9000, time: 180,
      blurb: 'Someone wants the umbrella hire gone from Cottesloe Beach, and nobody asked nicely. Drive along the sand and flatten 15 beach umbrellas in three minutes. Try not to hit the sunbakers.',
      steps: [{ t: 'brollies', at: [-10110, 4752], r: 520, n: 15, text: 'Flatten beach umbrellas at Cottesloe' }] }; } },
  { id: 'jxchips', tier: 1, at: [-8294, 3343], make(r, g) {
    let f = null, fd = 1e18; for (const p of W.osm.poi) { if (p.k !== 'fish') continue; const d = Math.hypot(p.x - g.x, p.z - g.z); if (d < fd) { fd = d; f = p; } }
    const d = jobRoad(-10050, 4752, 2); if (!d) return null;
    const shop = f && fd < 300 ? (f.n || 'the fish and chips shop in ' + jobPlaceAt(f.x, f.z)) : 'a fish and chips shop in ' + jobPlaceAt(g.x, g.z);
    return { kind: 'cargo', name: 'Hot Chips', reward: 7000, time: 170,
      blurb: `The lifeguards at Cottesloe ordered fish and chips for the whole patrol from ${shop}. Get it to them while it is hot, and go easy on the car: crash too hard and the chips go everywhere.`,
      steps: [{ t: 'goto', car: true, at: [d.x, d.z], r: 12, maxLoss: 0.4, text: 'Get the fish and chips to the Cottesloe lifeguards' }] }; } }
);
// bring one of the airport terminals down
STEP.termdown = {
  start(st, s) {
    s.R = termByK(st.k);
    if (!s.R) return failMission('That terminal is not there');
    if (termDown(s.R)) return failMission('That terminal is already a pile of rubble');
    s.marker = makeMarker(s.R.x, s.R.z, 30, MIS.mat.obj, 7);
  },
  update(st, s) {
    const R = s.R; if (!R) return;
    if (termDown(R)) { feed(`${R.T.k} is coming down`, 'green'); nextStep(); return; }
    const b = OSMB.byBid && OSMB.byBid.get(R.id), v = b && b.vox;
    const pc = v ? Math.min(99, Math.max(0, Math.round((v.total - v.left) / (v.total * 0.45) * 100))) : 0;
    setObj(`${st.text}${v && pc > 0 ? ` <small>${pc}% of the way there</small>` : ''}`, R.x, R.z);
  }
};
// knock over the beach umbrellas: while this runs every umbrella is up, day or night
STEP.brollies = {
  start(st, s) { s.n = 0; s.marker = makeMarker(st.at[0], st.at[1], 14, MIS.mat.obj, 5); BEACH.allUmb = true; BEACH.dirty = true; },
  stop() { BEACH.allUmb = false; BEACH.dirty = true; },
  update(st, s) {
    const T = PF(), far = Math.hypot(T.x - st.at[0], T.z - st.at[1]) > st.r;
    setObj(`${st.text} <small>${s.n} of ${st.n}${far ? ' · get down to the beach' : ''}</small>`, st.at[0], st.at[1]);
    if (s.n >= st.n) nextStep();
  }
};
function jobBrolly(x, z) {   // 66b-beach.js calls this whenever an umbrella gets knocked flat
  const s = MIS.s; if (!MIS.active || !s || s.st.t !== 'brollies') return;
  if (Math.hypot(x - s.st.at[0], z - s.st.at[1]) > s.st.r) return;
  s.n++; if (s.n < s.st.n) feed(`Umbrella down: ${s.st.n - s.n} to go`, 'green');
}
