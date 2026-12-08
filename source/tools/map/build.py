#!/usr/bin/env python3
"""Builds source/game/35o-perth-osm-data.js (PERTH_OSM v2) from the pinned inputs in source/data/.

  python3 source/tools/map/build.py [--grid auto|5|10|20] [--dem PATH] [--out PATH] [--report PATH]

Every input except the v1 base is optional; a missing one just leaves its part out (and the report says so):
  data/perth-osm-v1.deflate      the v1 map (roads, buildings, water, ground, trees, POIs) - the base everything builds on
  data/dem-terrarium.npz         elevation mosaic (fetch_inputs.py)          -> terrain grid, road profiles, building bases
  data/osm-roads.json.gz         Overpass highway ways with tags             -> widths, bridge/tunnel/layer, roundabouts, links
  data/ms-footprints.geojsonl.gz Microsoft building footprints (clipped)     -> real outlines where OSM has none
  tools/map/overrides.json       hand fixes: building id -> house type + settings, applied last
"""
import argparse, gzip, hashlib, json, math, os, sys, time
import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.dirname(os.path.dirname(HERE)); DATA = os.path.join(SRC, 'data')
sys.path.insert(0, HERE)
import perthmap as pm
import houses

WATER_BED = -1.6
GRADE = {0: 0.10, 1: 0.10, 2: 0.10, 3: 0.10, 4: 0.05, 5: 0.05}       # per road class
LANE_W = 3.4
CLASS_LANES = {0: 2, 1: 2, 2: 2, 3: 4, 4: 4, 5: 6}                    # fallback lanes, two-way roads
CLASS_LANES_1 = {0: 1, 1: 1, 2: 2, 3: 2, 4: 2, 5: 3}                  # one-way (a dual carriageway's half, a ramp)
SHOULDER = {0: 0.6, 1: 0.8, 2: 1.0, 3: 1.0, 4: 1.2, 5: 1.6}
MIN_W = 9.0                                                            # the traffic code keeps cars 3 m off the centre line
EAST_FADE = (10500.0, 12006.0)                                          # real ground eases to 0 here to meet the synthetic scarp


def log(*a): print(*a, flush=True)


def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''): h.update(c)
    return h.hexdigest()


# ------------------------------------------------------------------ projection (same as PERTH_OSM.origin)
class Proj:
    def __init__(self, origin): self.lat0, self.lon0, self.mlat, self.mlon = origin
    def xz(self, lon, lat): return (np.asarray(lon) - self.lon0) * self.mlon, -(np.asarray(lat) - self.lat0) * self.mlat
    def ll(self, x, z): return self.lon0 + np.asarray(x) / self.mlon, self.lat0 - np.asarray(z) / self.mlat


# ------------------------------------------------------------------ water mask (decoded rows -> bool grid, 4 m cells)
def water_grid(D, bounds):
    Wt = D['water']; MW, MH = Wt['MW'], Wt['MH']; m = np.zeros((MH, MW), bool)
    for y, row in enumerate(Wt['rows']):
        p = 0
        for g, l in row: a = p + g; m[y, a:a + l] = True; p = a + l
    return m, Wt['RES4'] / 4, bounds[0], bounds[2]


# ------------------------------------------------------------------ DEM: mercator mosaic -> map grid
def load_dem(path, proj, xs, zs):
    d = np.load(path); h = d['h'].astype(np.float32) / 10.0; Z, tx0, ty0 = int(d['zoom']), int(d['tx0']), int(d['ty0'])
    valid = d['valid'] if 'valid' in d else (h > -60) & (h < 700)
    X, Zg = np.meshgrid(xs, zs); lon, lat = proj.ll(X, Zg)
    n = 2 ** Z; px = (lon + 180) / 360 * n * 256 - tx0 * 256
    lr = np.radians(lat); py = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n * 256 - ty0 * 256
    # fill the holes first (nearest good sample), remembering where they were
    filled = []
    if not valid.all():
        lab, nl = ndimage.label(~valid)
        idx = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
        h = h[idx[0], idx[1]]; h = np.where(valid, h, ndimage.uniform_filter(h, 5))   # soften the seams a little
        for sl in ndimage.find_objects(lab):
            if sl is None: continue
            cy, cx = (sl[0].start + sl[0].stop) / 2 + ty0 * 256, (sl[1].start + sl[1].stop) / 2 + tx0 * 256
            lon_c = cx / (n * 256) * 360 - 180; lat_c = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * cy / (n * 256)))))
            x_c, z_c = proj.xz(lon_c, lat_c); filled.append(dict(x=round(float(x_c)), z=round(float(z_c)), px=int((sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start))))
    out = ndimage.map_coordinates(h, [py.ravel(), px.ravel()], order=1, mode='nearest').reshape(X.shape)
    return out.astype(np.float32), filled


def grid_axes(bounds, S, margin=500):
    x0 = math.floor((bounds[0] - margin) / S) * S; x1 = math.ceil((bounds[1] + margin) / S) * S
    z0 = math.floor((bounds[2] - margin) / S) * S; z1 = math.ceil((bounds[3] + margin) / S) * S
    return np.arange(x0, x1 + S / 2, S, dtype=np.float64), np.arange(z0, z1 + S / 2, S, dtype=np.float64)


def apply_water(H, xs, zs, wm):
    m, res, wx0, wz0 = wm
    X, Z = np.meshgrid(xs, zs)
    i = np.clip(((X - wx0) / res).astype(int), 0, m.shape[1] - 1); j = np.clip(((Z - wz0) / res).astype(int), 0, m.shape[0] - 1)
    inside = (X >= wx0) & (Z >= wz0) & (X < wx0 + m.shape[1] * res) & (Z < wz0 + m.shape[0] * res)
    wet = m[j, i] & inside
    wet |= (X < wx0) & ~inside   # west of the mask is the ocean
    H = np.where(wet, WATER_BED, np.maximum(H, 0.2))
    return H.astype(np.float32), wet


def east_fade(H, xs):
    a, b = EAST_FADE; t = np.clip((xs - a) / (b - a), 0, 1); f = 1 - t * t * (3 - 2 * t)
    return np.where(H > 0, H * f[None, :], H).astype(np.float32)


def sample(H, xs, zs, x, z):
    S = xs[1] - xs[0]; fx = (np.asarray(x) - xs[0]) / S; fz = (np.asarray(z) - zs[0]) / S
    return ndimage.map_coordinates(H, [fz, fx], order=1, mode='nearest')


def measure_grid(H, xs, zs, S):
    q = np.round(H * 10).astype(np.int64)
    b = pm.pack_grid(q, xs[0], zs[0], round(S * 10)); return len(pm.deflate(b)), q.size


# ------------------------------------------------------------------ roads: tags from Overpass, widths
def road_tags(D, proj, path, rep):
    """Match every v1 edge to the OSM way it came from (nearest parallel way segment at its midpoint)."""
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; E = D['edges']; ne = len(E)
    data = json.load(gzip.open(path))
    segs = []; tags = []
    for el in data.get('elements', []):
        if el.get('type') != 'way' or 'geometry' not in el: continue
        g = el['geometry']; lon = np.array([p['lon'] for p in g]); lat = np.array([p['lat'] for p in g])
        x, z = proj.xz(lon, lat); ti = len(tags); tags.append(el.get('tags', {}))
        for k in range(len(g) - 1): segs.append((x[k], z[k], x[k + 1], z[k + 1], ti))
    add_tunnels(D, proj, data, rep)   # tunnels the v1 map left out (the Northbridge Tunnel), joined onto its roads
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; E = D['edges']; ne = len(E)
    S = np.array(segs); C = 16.0
    cells = {}
    for si, (ax, az, bx, bz, _) in enumerate(S):
        for i in range(int(math.floor(min(ax, bx) / C)), int(math.floor(max(ax, bx) / C)) + 1):
            for j in range(int(math.floor(min(az, bz) / C)), int(math.floor(max(az, bz) / C)) + 1):
                cells.setdefault((i, j), []).append(si)
    out = [None] * ne; posoff = []
    for ei, (a, b, f, nm) in enumerate(E):
        A, B = nodes[a], nodes[b]; m = (A + B) / 2; d = B - A; L = np.hypot(*d) or 1; u = d / L
        best, bd = None, 8.0
        ci, cj = int(math.floor(m[0] / C)), int(math.floor(m[1] / C))
        for i in (ci - 1, ci, ci + 1):
            for j in (cj - 1, cj, cj + 1):
                for si in cells.get((i, j), ()):
                    ax, az, bx, bz, ti = S[si]; sx, sz = bx - ax, bz - az; sl = math.hypot(sx, sz) or 1
                    if abs((sx * u[0] + sz * u[1]) / sl) < 0.7: continue
                    t = min(max(((m[0] - ax) * sx + (m[1] - az) * sz) / (sl * sl), 0), 1)
                    dd = math.hypot(ax + sx * t - m[0], az + sz * t - m[1])
                    if dd < bd: bd, best = dd, int(ti)
        out[ei] = tags[best] if best is not None else None
        if best is not None: posoff.append(bd)
    # projection check: v1 edges should sit right on the OSM ways they came from
    rep['projection_check'] = dict(matched_edges=len(posoff), median_offset_m=round(float(np.median(posoff)), 2) if posoff else None,
                                   p95_offset_m=round(float(np.percentile(posoff, 95)), 2) if posoff else None)
    return out


HW_CLASS = {'motorway': 5, 'motorway_link': 5, 'trunk': 4, 'trunk_link': 4, 'primary': 3, 'primary_link': 3, 'secondary': 2, 'secondary_link': 2, 'tertiary': 1, 'tertiary_link': 1}


def add_tunnels(D, proj, data, rep):
    """OSM tunnel ways with no v1 road along them become new nodes and edges; their ends join the nearest v1 node (12 m)."""
    from scipy.spatial import cKDTree
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; E = D['edges']
    mids = np.array([(nodes[a] + nodes[b]) / 2 for a, b, _, _ in E]); et = cKDTree(mids); nt = cKDTree(nodes)
    added = 0; names = D['names']
    for el in data.get('elements', []):
        t = el.get('tags', {})
        if el.get('type') != 'way' or t.get('tunnel') != 'yes' or 'geometry' not in el: continue
        g = el['geometry']; x, z = proj.xz(np.array([p['lon'] for p in g]), np.array([p['lat'] for p in g]))
        pts = np.stack([x, z], 1); m = (pts[:-1] + pts[1:]) / 2
        if len(m) and np.median(et.query(m, k=1)[0]) < 8: continue      # v1 has it already
        nm = t.get('name', ''); ni = names.index(nm) if nm in names else (names.append(nm) or len(names) - 1)
        cls = HW_CLASS.get(t.get('highway'), 0); f = cls | (8 if t.get('oneway') == 'yes' or cls == 5 else 0)
        ids = []
        for k, (px, pz) in enumerate(pts):
            nid = -1
            if k in (0, len(pts) - 1):
                d, j = nt.query([px, pz], k=1)
                if d < 12: nid = int(j)
            if nid < 0: D['nodes'].append((int(round(px * 2)), int(round(pz * 2)))); nid = len(D['nodes']) - 1
            ids.append(nid)
        for a, b in zip(ids[:-1], ids[1:]):
            if a != b: E.append([a, b, f, ni]); added += 1
    rep['tunnels_added'] = dict(edges=added)


def edge_ext(D, tagl, rep):
    E = D['edges']; ne = len(E); width = np.zeros(ne); f2 = np.zeros(ne, np.int64); lanes_out = np.zeros(ne, np.int64)
    n_lanes = n_width = n_match = 0
    for ei, (a, b, f, nm) in enumerate(E):
        cls, one = f & 7, bool(f & 8); t = tagl[ei] if tagl else None
        lanes = None; w = None
        if t:
            n_match += 1
            try: w = float(str(t.get('width', '')).split()[0].replace('m', '')) if 'width' in t else None
            except ValueError: w = None
            try: lanes = int(str(t.get('lanes', '')).split(';')[0]) if 'lanes' in t else None
            except ValueError: lanes = None
            if lanes: n_lanes += 1
            if w: n_width += 1
            if t.get('tunnel') in ('yes', 'building_passage'): f2[ei] |= pm.EF2_TUNNEL
            if t.get('bridge') in ('yes', 'viaduct'): f2[ei] |= pm.EF2_BRIDGE
            if t.get('junction') in ('roundabout', 'circular'): f2[ei] |= pm.EF2_RNDABT
            if str(t.get('highway', '')).endswith('_link'): f2[ei] |= pm.EF2_LINK
            try: layer = int(str(t.get('layer', '0')).split(';')[0])
            except ValueError: layer = 0
            f2[ei] |= (max(-4, min(3, layer)) + 4) << 4
        else:
            f2[ei] |= 4 << 4
        if not w:
            if not lanes: lanes = (CLASS_LANES_1 if one else CLASS_LANES)[cls]
            if f2[ei] & pm.EF2_LINK: lanes = min(lanes, 2 if cls >= 4 else lanes)
            w = lanes * LANE_W + SHOULDER[cls] * 2
        if not lanes: lanes = max(1, int(round((w - SHOULDER[cls] * 2) / LANE_W)))
        lanes_out[ei] = max(1, min(8, lanes))
        width[ei] = max(MIN_W, min(40, w))
    rep['lanes'] = {str(k): int(v) for k, v in zip(*np.unique(lanes_out, return_counts=True))}
    rep['tag_coverage'] = dict(edges=ne, matched_to_osm_way=round(100 * n_match / ne, 1), with_lanes=round(100 * n_lanes / ne, 1),
                               with_width=round(100 * n_width / ne, 1), tunnels=int((f2 & pm.EF2_TUNNEL > 0).sum()), osm_bridges=int((f2 & pm.EF2_BRIDGE > 0).sum()),
                               roundabout_edges=int((f2 & pm.EF2_RNDABT > 0).sum()), link_edges=int((f2 & pm.EF2_LINK > 0).sum()))
    return width, f2, lanes_out


# ------------------------------------------------------------------ road profiles
def real_bridges(nodes, a, b, br, wet, rep):
    """A chain of bridge edges is lifted onto a deck only if it crosses the water or another road (a real crossing,
    not just a road nearby); a bridge over a drain or a bit of open ground stays an ordinary road.
    wet: (x, z) -> bool. Returns (bridge edges, nodes that must clear a road below by 5.5 m)."""
    ne = len(a); nn = len(nodes); par = list(range(ne))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    bi = np.where(br)[0]; by_node = {}
    for e in bi:
        for n in (a[e], b[e]): by_node.setdefault(int(n), []).append(int(e))
    for es in by_node.values():
        for e in es[1:]: par[f(e)] = f(es[0])
    C = 64.0; cells = {}
    for e in np.where(~br)[0]:
        A, B = nodes[a[e]], nodes[b[e]]
        for gi in range(int(min(A[0], B[0]) // C), int(max(A[0], B[0]) // C) + 1):
            for gj in range(int(min(A[1], B[1]) // C), int(max(A[1], B[1]) // C) + 1): cells.setdefault((gi, gj), []).append(int(e))
    def cross(p, q, r, s_):
        d = (q[0] - p[0]) * (s_[1] - r[1]) - (q[1] - p[1]) * (s_[0] - r[0])
        if abs(d) < 1e-9: return False
        t = ((r[0] - p[0]) * (s_[1] - r[1]) - (r[1] - p[1]) * (s_[0] - r[0])) / d; u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
        return 0.02 < t < 0.98 and 0.02 < u < 0.98
    keep = set(); over = np.zeros(nn, bool); n_wet = n_road = 0
    for e in bi:
        A, B = nodes[a[e]], nodes[b[e]]; L = math.hypot(*(B - A)); hit = False
        if any(wet(*(A + (B - A) * t)) for t in np.linspace(0.1, 0.9, max(3, int(L / 4)))): hit = True; n_wet += 1
        seen = set()
        for gi in range(int(min(A[0], B[0]) // C), int(max(A[0], B[0]) // C) + 1):
            for gj in range(int(min(A[1], B[1]) // C), int(max(A[1], B[1]) // C) + 1):
                for o in cells.get((gi, gj), ()):
                    if o in seen or a[o] in (a[e], b[e]) or b[o] in (a[e], b[e]): continue
                    seen.add(o)
                    if cross(A, B, nodes[a[o]], nodes[b[o]]): over[a[e]] = over[b[e]] = True; hit = True; n_road += 1
        if hit: keep.add(f(int(e)))
    out = np.zeros(ne, bool)
    for e in bi:
        if f(int(e)) in keep: out[e] = True
    rep['bridges'] = dict(tagged=int(br.sum()), lifted=int(out.sum()), over_water=n_wet, over_a_road=n_road, left_on_the_ground=int(br.sum() - out.sum()))
    return out, over


def profiles(D, H, xs, zs, f2, rep, wet_any):
    """Road node heights. First the ground roads: the ground under each node, smoothed and graded. Then each bridge
    or tunnel on its own: its deck clears what's under it, and it ramps down (or up) along its OWN road to the next
    junction. Nothing else moves, so a junction is never lifted. A bridge whose ramps don't fit stays on the ground."""
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; E = np.array([e[:3] for e in D['edges']], dtype=np.int64)
    a, b, fl = E[:, 0], E[:, 1], E[:, 2]; cls = fl & 7; nn = len(nodes); ne = len(a)
    L = np.hypot(*(nodes[b] - nodes[a]).T); L[L < 0.5] = 0.5
    tunnel = (f2 & pm.EF2_TUNNEL) > 0; bridge0 = ((f2 & pm.EF2_BRIDGE) > 0) | ((fl & 16) > 0)
    bridge, over_road = real_bridges(nodes, a, b, bridge0 & ~tunnel, wet_any, rep)
    g0 = np.maximum(sample(H, xs, zs, nodes[:, 0], nodes[:, 1]).astype(np.float64), 0.2)   # over water: from the waterline
    h = g0.copy()
    for _ in range(8):
        s_ = np.zeros(nn); c = np.zeros(nn)
        np.add.at(s_, a, h[b]); np.add.at(s_, b, h[a]); np.add.at(c, a, 1); np.add.at(c, b, 1)
        h = np.where(c > 0, (h + s_) / (c + 1), h)
    g = np.vectorize(GRADE.get)(cls)
    for _ in range(80):
        d = h[b] - h[a]; ex = np.sign(d) * np.maximum(np.abs(d) - g * L, 0)
        if not np.any(ex): break
        adj = np.zeros(nn); cnt = np.zeros(nn)
        np.add.at(adj, a, ex / 2); np.add.at(adj, b, -ex / 2); np.add.at(cnt, a, ex != 0); np.add.at(cnt, b, ex != 0)
        h = h + adj / np.maximum(cnt, 1)
    hg = h.copy()                                             # the ground roads' profile
    inc = [[] for _ in range(nn)]
    for e in range(ne): inc[a[e]].append(e); inc[b[e]].append(e)
    other = lambda e, n: int(b[e]) if a[e] == n else int(a[e])
    special = bridge | tunnel; done = np.zeros(ne, bool); keep = np.zeros(ne, bool); n_ok = n_no = 0
    for e0 in np.where(special)[0]:
        if done[e0]: continue
        kind_t = bool(tunnel[e0]); chain = []; st = [int(e0)]; done[e0] = True
        while st:
            e = st.pop(); chain.append(e)
            for n in (a[e], b[e]):
                for o in inc[n]:
                    if not done[o] and special[o] and bool(tunnel[o]) == kind_t: done[o] = True; st.append(o)
        cset = set(chain); cn = set(int(x) for e in chain for x in (a[e], b[e]))
        gr = min(g[e] for e in chain)
        exits = {}
        for n in cn:
            outs = [o for o in inc[n] if o not in cset]
            if not outs and len(inc[n]) > 1: continue
            path = []; avail = 0.0
            if len(outs) == 1 and len(inc[n]) == 2:            # walk out along its own road to the next junction
                e, cur, dist = outs[0], n, 0.0
                while True:
                    nxt = other(e, cur); dist += L[e]
                    if len(inc[nxt]) != 2 or special[[o for o in inc[nxt] if o != e][0]] or dist > 800: avail = dist; break
                    path.append((nxt, dist)); e = [o for o in inc[nxt] if o != e][0]; cur = nxt
            exits[n] = (avail, path)
        if not exits: continue
        # distances inside the chain from each exit
        def dist_from(src):
            dd = {src: 0.0}; q = [(0.0, src)]
            import heapq
            while q:
                d_, n = heapq.heappop(q)
                if d_ > dd.get(n, 1e18): continue
                for e in inc[n]:
                    if e in cset:
                        m = other(e, n); nd_ = d_ + L[e]
                        if nd_ < dd.get(m, 1e18): dd[m] = nd_; heapq.heappush(q, (nd_, m))
            return dd
        dists = {x: dist_from(x) for x in exits}
        inner = [n for n in cn if n not in exits]
        if kind_t:
            req = {n: g0[n] - 8.0 for n in inner}                       # at least 8 m under the ground
            lim = {n: min(hg[x] - gr * (exits[x][0] + dists[x].get(n, 1e9)) for x in exits) for n in cn}
            ok = all(req[n] >= lim[n] for n in inner); bottom = min(req.values()) if req else 0
            hd = {n: max(lim[n], bottom) for n in cn}
        else:
            wet = lambda n: wet_any(*nodes[n])
            # every deck node clears what's under the deck (a one-edge bridge has only its two ends to hold it up)
            req = {n: (0.2 if wet(n) else hg[n]) + (6.5 if over_road[n] else 2.0) for n in cn}
            lim = {n: min(hg[x] + gr * (exits[x][0] + dists[x].get(n, 1e9)) for x in exits) for n in cn}
            ok = all(req[n] <= lim[n] for n in cn); top = max(req.values())
            hd = {n: min(lim[n], top) for n in cn}
        if not ok: n_no += 1; continue
        n_ok += 1
        for e in chain: keep[e] = True
        for n, v in hd.items(): h[n] = v
        for x, (avail, path) in exits.items():
            for n, dist in path:
                h[n] = max(hg[n], hd[x] - gr * dist) if not kind_t else min(hg[n], hd[x] + gr * dist)
    bridge &= keep; tunnel &= keep; layered = bridge | tunnel
    over = np.abs(h[b] - h[a]) - g * L
    shallow = tunnel & (g0[a] - h[a] < 6.5) & (g0[b] - h[b] < 6.5)   # a tunnel's shallow ends are open cuttings
    layered = layered & ~shallow
    rep['road_profiles'] = dict(nodes=int(nn), chains_built=n_ok, chains_left_on_ground_no_room_for_ramps=n_no, bridge_edges=int(bridge.sum()), tunnel_edges=int(tunnel.sum()),
                                edges_over_grade=int((over > 0.05).sum()), max_cut_fill_m=round(float(np.max(np.abs(h - g0))), 1))
    return h.astype(np.float32), layered


def cut_roads(H, xs, zs, D, h, layered, width):
    """Cut/fill the ground to each road's profile: flat to the road edge + 1.6 grid cells (so every grid triangle under the
    road is on its plane and the draped road needs no extra splits), easing back to the ground over 25 m more."""
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; S = xs[1] - xs[0]; F = max(3.0, 1.6 * S)
    best = np.full(H.shape, 1e9, np.float32); tgt = np.zeros(H.shape, np.float32); rr = np.zeros(H.shape, np.float32)
    for ei, (a, b, f, nm) in enumerate(D['edges']):
        if layered[ei]: continue
        A, B = nodes[a], nodes[b]; d = B - A; L = math.hypot(*d)
        if L < 0.3: continue
        u = d / L; hw = width[ei] / 2; R2 = hw + F + 25
        i0 = max(0, int((min(A[0], B[0]) - R2 - xs[0]) / S)); i1 = min(len(xs) - 1, int((max(A[0], B[0]) + R2 - xs[0]) / S) + 1)
        j0 = max(0, int((min(A[1], B[1]) - R2 - zs[0]) / S)); j1 = min(len(zs) - 1, int((max(A[1], B[1]) + R2 - zs[0]) / S) + 1)
        if i1 < i0 or j1 < j0: continue
        X, Z = np.meshgrid(xs[i0:i1 + 1] - A[0], zs[j0:j1 + 1] - A[1])
        t = np.clip(X * u[0] + Z * u[1], 0, L); dist = np.hypot(X - u[0] * t, Z - u[1] * t) - hw
        y = h[a] + (h[b] - h[a]) * t / L - 0.05
        bs = best[j0:j1 + 1, i0:i1 + 1]; upd = dist < bs
        bs[upd] = dist[upd]; tgt[j0:j1 + 1, i0:i1 + 1][upd] = y[upd]
    q = np.clip((best - F) / 25, 0, 1); w = 1 - q * q * (3 - 2 * q)
    w = np.clip(w, 0, 1)
    return (H + (tgt - H) * w).astype(np.float32)


# ------------------------------------------------------------------ Microsoft footprints where OSM has nothing
def ms_footprints(D, proj, path, rep, bounds):
    from scipy.spatial import cKDTree
    B = D['B']; nb0 = len(B); nf0 = len(D['F'])
    bx = np.array([[min(p[0] for p in r), min(p[1] for p in r), max(p[0] for p in r), max(p[1] for p in r)] for _, _, r in B]) / 4
    cell = 32.0; grid = {}
    for i, (x0, z0, x1, z1) in enumerate(bx):
        for gi in range(int(x0 // cell), int(x1 // cell) + 1):
            for gj in range(int(z0 // cell), int(z1 // cell) + 1): grid.setdefault((gi, gj), []).append(i)
    added = []; skipped = 0
    for line in gzip.open(path, 'rt'):
        line = line.strip().rstrip(',')
        if not line.startswith('{'): continue
        ft = json.loads(line); geo = ft.get('geometry', ft)
        if geo.get('type') != 'Polygon': continue
        ring = np.array(geo['coordinates'][0], dtype=np.float64)
        x, z = proj.xz(ring[:, 0], ring[:, 1])
        if x.min() < bounds[0] or x.max() > bounds[1] or z.min() < bounds[2] or z.max() > bounds[3]: continue
        x0, z0, x1, z1 = x.min(), z.min(), x.max(), z.max(); hit = False
        for gi in range(int(x0 // cell), int(x1 // cell) + 1):
            for gj in range(int(z0 // cell), int(z1 // cell) + 1):
                for i in grid.get((gi, gj), ()):
                    o = bx[i]; ix = min(x1, o[2]) - max(x0, o[0]); iz = min(z1, o[3]) - max(z0, o[1])
                    if ix > 0 and iz > 0 and ix * iz > 0.2 * min((x1 - x0) * (z1 - z0), (o[2] - o[0]) * (o[3] - o[1])): hit = True; break
                if hit: break
            if hit: break
        if hit: skipped += 1; continue
        pts = [(int(round(xx * 4)), int(round(zz * 4))) for xx, zz in zip(x[:-1], z[:-1])]
        if len(pts) < 3 or len(pts) > 66: continue
        hgt = ft.get('properties', {}).get('height', -1)
        h2 = int(round((hgt if hgt and hgt > 2 else 4.5) * 2))
        added.append([0, h2, pts])
    D['B'] = B + added
    # drop the made-up fill houses that a real outline now covers
    if added:
        cen = np.array([np.mean(r, axis=0) for _, _, r in added]) / 4; tree = cKDTree(cen)
        F = D['F']; fx = np.array([[f[0] / 2, f[1] / 2] for f in F]); dd, _ = tree.query(fx, k=1, distance_upper_bound=14)
        D['F'] = [f for f, d in zip(F, dd) if not d < 14]
    rep['footprints'] = dict(osm_buildings=nb0, ms_added=len(added), ms_skipped_overlap_osm=skipped, fill_before=nf0, fill_after=len(D['F']))
    return nb0


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--grid', default='auto'); ap.add_argument('--dem', default=os.path.join(DATA, 'dem-terrarium.npz'))
    ap.add_argument('--roads', default=os.path.join(DATA, 'osm-roads.json.gz')); ap.add_argument('--ms', default=os.path.join(DATA, 'ms-footprints.geojsonl.gz'))
    ap.add_argument('--out', default=os.path.join(SRC, 'game', '35o-perth-osm-data.js')); ap.add_argument('--report', default=os.path.join(HERE, 'report.json'))
    ap.add_argument('--budget', type=float, default=4.5e6)
    args = ap.parse_args(); t0 = time.time(); rep = {}
    head = json.load(open(os.path.join(HERE, 'base-header.json')))
    comp = open(os.path.join(DATA, 'perth-osm-v1.deflate'), 'rb').read()
    pins = json.load(open(os.path.join(HERE, 'inputs.json')))
    assert sha(os.path.join(DATA, 'perth-osm-v1.deflate')) == pins['perth-osm-v1']['sha256'], 'v1 base does not match inputs.json'
    raw = pm.inflate(comp); D = pm.decode(raw)
    assert pm.encode(D) == raw, 'v1 round trip failed'
    rep['v1'] = dict(deflated=len(comp), check='decode->encode gives the identical payload')
    proj = Proj(head['origin']); bounds = head['bounds']
    # 4: real outlines first, so everything after sees them
    nb_osm = len(D['B'])
    if os.path.exists(args.ms): nb_osm = ms_footprints(D, proj, args.ms, rep, bounds)
    else: rep['footprints'] = 'skipped (no %s)' % os.path.basename(args.ms)
    # 3: tags and widths
    tagl = road_tags(D, proj, args.roads, rep) if os.path.exists(args.roads) else None
    if tagl is None: rep['tag_coverage'] = 'no Overpass roads input: every width is the class fallback'
    width, f2, lanes = edge_ext(D, tagl, rep)
    # 1: terrain
    wm = water_grid(D, bounds)
    have_dem = os.path.exists(args.dem)
    sizes = {}
    if have_dem:
        for S in (20, 10, 5):
            xs, zs = grid_axes(bounds, S); Hs, filled = load_dem(args.dem, proj, xs, zs)
            Hs, _ = apply_water(Hs, xs, zs, wm); Hs = east_fade(Hs, xs)
            sizes[S] = measure_grid(Hs, xs, zs, S)
            log('grid %d m: %d cells, %.2f MB deflated' % (S, sizes[S][1], sizes[S][0] / 1e6))
        rep['terrain_sizes_deflated'] = {f'{S}m': dict(bytes=v[0], cells=v[1]) for S, v in sizes.items()}
        rep['dem_filled_areas'] = filled
        if args.grid == 'auto':
            left = args.budget - 2.6e6    # what the rest of the map takes (v1 + new columns), roughly
            S = 10 if sizes[10][0] <= min(left, 1.6e6) else 20
        else: S = int(args.grid)
        xs, zs = grid_axes(bounds, S); H, _ = load_dem(args.dem, proj, xs, zs)
        H, wet = apply_water(H, xs, zs, wm); H = east_fade(H, xs)
        rep['terrain'] = dict(grid_m=S, nx=len(xs) - 1, nz=len(zs) - 1, min=round(float(H.min()), 1), max=round(float(H.max()), 1))
    else:
        S = 20; xs, zs = grid_axes(bounds, S); H = np.zeros((len(zs), len(xs)), np.float32); H, wet = apply_water(H, xs, zs, wm)
        rep['terrain'] = 'no DEM: flat ground at 0.2 m (20 m grid), only cut where roads climb onto bridges'
    # 2: road profiles (twice: the decks need the lower roads already cut in)
    m_, res_, wx0_, wz0_ = wm
    def wetxz(x, z):
        i = int((x - wx0_) / res_); j = int((z - wz0_) / res_)
        return 0 <= i < m_.shape[1] and 0 <= j < m_.shape[0] and bool(m_[j, i])
    h, layered = profiles(D, H, xs, zs, f2, rep, wetxz)
    Hc = cut_roads(H, xs, zs, D, h, layered, width)
    h, layered = profiles(D, Hc, xs, zs, f2, rep, wetxz)
    # a road the profile holds more than 1 m over the natural ground is a ramp with retaining walls, not a mound of fill
    nodes_ = np.array(D['nodes'], dtype=np.float64) / 2; ea_ = np.array([e[0] for e in D['edges']]); eb_ = np.array([e[1] for e in D['edges']])
    gn = sample(H, xs, zs, nodes_[:, 0], nodes_[:, 1])
    ramp = ~layered & (h[ea_] - gn[ea_] > 1.0) & (h[eb_] - gn[eb_] > 1.0)
    f2 = f2 | np.where(ramp, pm.EF2_RAMP, 0); layered = layered | ramp
    rep['road_profiles']['ramp_edges'] = int(ramp.sum())
    Hc = cut_roads(H, xs, zs, D, h, layered, width)
    # buildings: base = mean of the ground at its corners, skirt down to the lowest one
    bases = []; skirts = []
    for t, h2, ring in D['B']:
        r = np.array(ring, dtype=np.float64) / 4; g = sample(Hc, xs, zs, r[:, 0], r[:, 1])
        c = sample(Hc, xs, zs, [r[:, 0].mean()], [r[:, 1].mean()])[0]; base = (g.mean() + c) / 2
        bases.append(int(round(base * 10))); skirts.append(int(round(max(0, base - g.min()) * 10)) + 3)
    # 4: house types
    types, hrep = houses.classify(D, head, width, nb_osm)
    rep['houses'] = hrep
    ov_path = os.path.join(HERE, 'overrides.json'); ov = json.load(open(ov_path)) if os.path.exists(ov_path) else {}
    n_ov = houses.apply_overrides(types, ov.get('buildings', {})); rep['houses']['overrides_applied'] = n_ov
    # pack v2
    ext = {}
    ext[pm.EXT_TERRAIN] = pm.pack_grid(np.round(Hc * 10).astype(np.int64), xs[0], zs[0], round(S * 10))
    ext[pm.EXT_NODE_H] = pm.pack_deltas(np.round(h * 10))
    ext[pm.EXT_EDGE] = bytes(np.round(width * 4).clip(0, 255).astype(np.uint8)) + bytes(f2.astype(np.uint8)) + bytes(lanes.astype(np.uint8))
    ext[pm.EXT_BLD_TYPE] = bytes(types[:, 0].astype(np.uint8)) + bytes(types[:, 1].astype(np.uint8))
    w = pm.Wr()
    p = 0
    for v in bases: w.z(v - p); p = v
    for v in skirts: w.u(v)
    ext[pm.EXT_BLD_BASE] = bytes(w.b)
    ext[pm.EXT_SOURCE] = bytes([0] * nb_osm + [1] * (len(D['B']) - nb_osm))
    D['ext'] = ext
    raw2 = pm.encode(D, 2); comp2 = pm.deflate(raw2)
    rep['sections_deflated'] = {name: len(pm.deflate(ext[tag])) for name, tag in [('terrain', 1), ('node_heights', 2), ('edges', 3), ('house_types', 4), ('building_bases', 5), ('source', 6)] if tag in ext}
    rep['total_deflated'] = len(comp2); rep['total_base64'] = (len(comp2) + 2) // 3 * 4
    rep['budget_ok'] = len(comp2) <= args.budget
    head2 = dict(head); head2['v'] = 2
    head2['credits'] = ['Map data © OpenStreetMap contributors, ODbL'] + (['Building footprints © Microsoft, ODbL'] if isinstance(rep['footprints'], dict) else []) + (['Elevation from Terrarium terrain tiles (Mapzen/AWS); source data credits at github.com/tilezen/joerd'] if have_dem else [])
    comments = ['// Perth, 1:1, from OpenStreetMap (c) OpenStreetMap contributors, ODbL 1.0 - openstreetmap.org/copyright',
                '// PERTH_OSM v2, built by source/tools/map/build.py (see source/tools/map/README.md); inputs pinned in source/tools/map/inputs.json']
    pm.write_js(args.out, head2, comp2, comments)
    rep['seconds'] = round(time.time() - t0, 1)
    json.dump(rep, open(args.report, 'w'), indent=1)
    log(json.dumps(rep, indent=1)[:4000])


if __name__ == '__main__':
    main()
