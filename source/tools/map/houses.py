"""House types: one per building, picked from real data only (OSM type + height, footprint shape, lot and
street, what's around it), stored as 2 bytes:

  byte0: type (bits 0-3) | roof (4-5: 0 hip, 1 gable, 2 flat, 3 skillion) | verandah (6) | garage (7)
  byte1: storeys-1 (0-1) | garage on the right (2) | street direction (3-5: 8 compass steps, 0 = +x, counter-clockwise) | colour (6-7)
"""
import math
import numpy as np

TYPES = ['brick_tile_hip', 'federation_cottage', 'modern_two_storey', 'villa_units', 'townhouse_row', 'walkup_flats',
         'apartment_tower', 'shops', 'warehouse', 'office', 'civic', 'garage_carport', 'named_tower']
T = {n: i for i, n in enumerate(TYPES)}
INNER = 5500     # within this of the CBD most houses are pre-war (Mount Lawley, Highgate, North Perth, Subiaco, Leederville...)


def _hash(i, k=0):
    h = (i * 2654435761 + k * 40503) & 0xffffffff; h ^= h >> 15; h = (h * 2246822519) & 0xffffffff; h ^= h >> 13
    return (h & 0xffffffff) / 4294967296


def shape(ring):
    p = np.array(ring, dtype=np.float64) / 4; x, z = p[:, 0], p[:, 1]
    area = 0.5 * abs(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))
    c = p.mean(axis=0); q = p - c
    # minimum-area rectangle over the edge directions
    best = (1e18, 1.0, 0.0)
    for k in range(len(p)):
        d = p[(k + 1) % len(p)] - p[k]; L = math.hypot(*d)
        if L < 0.5: continue
        u = d / L; a = q @ u; b = q @ np.array([-u[1], u[0]])
        ra = (a.max() - a.min()) * (b.max() - b.min())
        if ra < best[0]: best = (ra, max(a.max() - a.min(), b.max() - b.min()) / max(0.5, min(a.max() - a.min(), b.max() - b.min())), math.atan2(u[1], u[0]))
    rect = area / best[0] if best[0] > 0 else 1
    return area, best[1], rect, len(p), c


def classify(D, head, width, nb_osm):
    from scipy.spatial import cKDTree
    B = D['B']; n = len(B)
    nodes = np.array(D['nodes'], dtype=np.float64) / 2; E = D['edges']
    mids = np.array([(nodes[a] + nodes[b]) / 2 for a, b, _, _ in E]); ecls = np.array([f & 7 for _, _, f, _ in E])
    etree = cKDTree(mids)
    feats = [shape(r) for _, _, r in B]
    cen = np.array([f[4] for f in feats]); btree = cKDTree(cen)
    dens = np.array([len(x) for x in btree.query_ball_point(cen, 40)])
    cbd = np.array(next((p[1], p[2]) for p in head['places'] if p[0] == 'Perth City'), dtype=np.float64)
    out = np.zeros((n, 2), np.int64); counts = {}
    dd, ei = etree.query(cen, k=1)
    for i, (t, h2, ring) in enumerate(B):
        area, aspect, rect, corners, c = feats[i]; h = h2 / 2; r = _hash(i)
        dist = math.hypot(c[0] - cbd[0], c[1] - cbd[1])
        e = E[ei[i]]; A, Bn = nodes[e[0]], nodes[e[1]]
        # direction from the building to its street (the nearest road's closest point)
        d = Bn - A; L = math.hypot(*d) or 1; u = d / L; tt = min(max(np.dot(c - A, u), 0), L); sp = A + u * tt
        sdir = math.atan2(sp[1] - c[1], sp[0] - c[0]); s8 = int(round(sdir / (math.pi / 4))) % 8
        if t == 6: ty = T['garage_carport'] if area < 70 else T['warehouse']
        elif t == 4: ty = T['warehouse']
        elif t == 5: ty = T['civic']
        elif t == 3: ty = T['apartment_tower'] if h >= 45 else T['office']
        elif t == 2: ty = T['shops']
        elif t == 1: ty = T['apartment_tower'] if h >= 22 else T['walkup_flats'] if h >= 8 or area > 700 else T['townhouse_row'] if aspect > 2.6 else T['villa_units']
        else:
            if area < 38: ty = T['garage_carport']
            elif area > 420 and aspect > 2.6 and rect > 0.8: ty = T['townhouse_row']
            elif area > 320 and corners >= 8: ty = T['villa_units']
            elif h >= 6.5 or (area > 230 and dist > INNER and r < 0.35): ty = T['modern_two_storey']
            elif dist < INNER and area < 280 and r < 0.8: ty = T['federation_cottage']
            elif ecls[ei[i]] >= 2 and dd[i] < 14 and area > 120 and dens[i] > 6 and r < 0.15: ty = T['shops']   # corner shop on a main road
            else: ty = T['brick_tile_hip']
        storeys = max(1, min(4, int(round(h / 3.1)) if h > 0 else 1))
        if ty == T['modern_two_storey']: storeys = max(2, storeys)
        roof = {T['brick_tile_hip']: 0, T['federation_cottage']: 0 if r < 0.6 else 1, T['modern_two_storey']: 0 if r < 0.5 else 3,
                T['villa_units']: 0, T['townhouse_row']: 1 if r < 0.5 else 3, T['civic']: 1, T['garage_carport']: 3 if r < 0.5 else 2}.get(ty, 2)
        ver = 1 if ty == T['federation_cottage'] or (ty == T['brick_tile_hip'] and r > 0.7) else 0
        gar = 1 if ty in (T['brick_tile_hip'], T['modern_two_storey']) and area > 110 and _hash(i, 3) < 0.6 else 0
        right = 1 if _hash(i, 4) < 0.5 else 0
        out[i, 0] = ty | roof << 4 | ver << 6 | gar << 7
        out[i, 1] = (storeys - 1) | right << 2 | s8 << 3 | int(_hash(i, 5) * 4) << 6
        counts[TYPES[ty]] = counts.get(TYPES[ty], 0) + 1
    for bid, _ in head.get('tall', []):
        if bid < n: out[bid, 0] = T['named_tower'] | 2 << 4; counts['named_tower'] = counts.get('named_tower', 0) + 1
    # spot check: what the classifier says in a few suburbs (nearest place), for tuning
    places = [(p[0], p[1], p[2]) for p in head['places'] if p[3] == 'suburb']
    ptree = cKDTree(np.array([(x, z) for _, x, z in places])); _, pi = ptree.query(cen, k=1)
    by = {}
    for want in ('Mount Lawley', 'Floreat', 'Northbridge', 'Scarborough', 'Subiaco', 'Morley'):
        idx = [k for k, (nm, _, _) in enumerate(places) if nm == want]
        if not idx: continue
        sel = np.where(pi == idx[0])[0]; tc = {}
        for k in sel: tc[TYPES[out[k, 0] & 15]] = tc.get(TYPES[out[k, 0] & 15], 0) + 1
        by[want] = dict(sorted(tc.items(), key=lambda kv: -kv[1]))
    return out, dict(types=dict(sorted(counts.items(), key=lambda kv: -kv[1])), by_suburb=by)


def apply_overrides(types, ov):
    """overrides.json: {"buildings": {"<id>": {"type": "federation_cottage", "storeys": 1, "roof": "gable", "verandah": true, "garage": "left"}}}"""
    roofs = {'hip': 0, 'gable': 1, 'flat': 2, 'skillion': 3}; n = 0
    for k, o in ov.items():
        i = int(k)
        if i >= len(types): continue
        b0, b1 = int(types[i, 0]), int(types[i, 1])
        if 'type' in o: b0 = (b0 & ~15) | T[o['type']]
        if 'roof' in o: b0 = (b0 & ~(3 << 4)) | roofs[o['roof']] << 4
        if 'verandah' in o: b0 = (b0 & ~(1 << 6)) | (1 << 6 if o['verandah'] else 0)
        if 'garage' in o: b0 = (b0 & ~(1 << 7)) | (1 << 7 if o['garage'] else 0); b1 = (b1 & ~4) | (4 if o['garage'] == 'right' else 0)
        if 'storeys' in o: b1 = (b1 & ~3) | (max(1, min(4, int(o['storeys']))) - 1)
        types[i] = (b0, b1); n += 1
    return n
