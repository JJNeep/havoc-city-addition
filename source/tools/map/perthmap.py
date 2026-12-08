"""PERTH_OSM map file format: read and write source/game/35o-perth-osm-data.js.

The file is a JS header object (JSON) plus `PERTH_OSM.bin`, a base64 raw-deflate block of LEB128 varints.
Everything is kept as the integers the file stores (coordinates in 1/2 or 1/4 m units), so decode -> encode
gives back the exact same bytes. v2 appends tagged extension sections after the v1 ones (see EXT_* below);
a v1 reader stops before them, so a v2 file still loads in an old build.
"""
import base64, json, zlib

# ---- v2 extension section tags ----
EXT_TERRAIN = 1     # terrain grid: x0, z0, S (dm), NX, NZ, then (NX+1)*(NZ+1) predicted residuals of h in dm
EXT_NODE_H = 2      # road node heights, dm, delta along node order
EXT_EDGE = 3        # per edge: width (quarter metres, 1 byte) column, flags2 column (see EF2_*), total lanes column
EXT_BLD_TYPE = 4    # per building: 2 bytes (byte0 column, then byte1 column), see houses.py
EXT_BLD_BASE = 5    # per building base height, dm, delta along building order
EXT_SOURCE = 6      # per building: 0 OSM, 1 Microsoft footprint (one byte column)

EF2_TUNNEL, EF2_BRIDGE, EF2_RNDABT, EF2_LINK = 1, 2, 4, 8   # bits 0-3; layer+4 in bits 4-6
EF2_RAMP = 128   # bit 7: the road is built up on a ramp (walls down to the ground), not on fill

HEADER_RE_START = 'const PERTH_OSM = '


class R:
    def __init__(self, b): self.b, self.p = b, 0
    def u(self):
        v, m = 0, 1
        while True:
            c = self.b[self.p]; self.p += 1
            v += (c & 127) * m; m *= 128
            if not c & 128: return v
    def z(self):
        v = self.u(); return -(v + 1) // 2 if v % 2 else v // 2
    def raw(self, n):
        s = self.b[self.p:self.p + n]; self.p += n; return s


class Wr:
    def __init__(self): self.b = bytearray()
    def u(self, v):
        assert v >= 0, v
        while True:
            c = v & 127; v >>= 7
            if v: self.b.append(c | 128)
            else: self.b.append(c); return
    def z(self, v): self.u(2 * v if v >= 0 else -2 * v - 1)
    def raw(self, s): self.b += s


def read_js(path):
    s = open(path, encoding='utf-8').read()
    lines = s.split('\n')
    hl = next(l for l in lines if l.startswith(HEADER_RE_START))
    head = json.loads(hl[len(HEADER_RE_START):].rstrip(';'))
    bl = next(l for l in lines if l.startswith('PERTH_OSM.bin = '))
    comp = base64.b64decode(bl[len('PERTH_OSM.bin = "'):-2])
    comments = [l for l in lines if l.startswith('//')]
    return head, comp, comments


def write_js(path, head, comp, comments):
    out = '\n'.join(comments) + '\n' + HEADER_RE_START + json.dumps(head, separators=(',', ':'), ensure_ascii=False) + ';\n'
    out += 'PERTH_OSM.bin = "' + base64.b64encode(comp).decode() + '";\n'
    open(path, 'w', encoding='utf-8').write(out)


def inflate(comp): return zlib.decompress(comp, -15)
def deflate(raw):
    c = zlib.compressobj(9, zlib.DEFLATED, -15, 9); return c.compress(bytes(raw)) + c.flush()


def decode(raw, version=1):
    r, D = R(raw), {}
    D['names'] = [r.raw(r.u()).decode('utf-8') for _ in range(r.u())]
    n = r.u(); X = Z = 0; nodes = []
    for _ in range(n): X += r.z(); Z += r.z(); nodes.append((X, Z))          # half metres
    D['nodes'] = nodes
    n = r.u(); pa = 0; edges = []
    for _ in range(n):
        a = pa + r.z(); b = a + r.z(); pa = a; edges.append([a, b, r.u(), r.u()])   # a, b, flags, name
    D['edges'] = edges
    n = r.u(); FX = FZ = 0; B = []
    for _ in range(n):
        hd = r.u(); h2 = r.u(); k = (hd >> 3) + 3; FX += r.z(); FZ += r.z(); X, Z = FX, FZ; ring = []
        for j in range(k):
            if j: X += r.z(); Z += r.z()
            ring.append((X, Z))                                                 # quarter metres
        B.append([hd & 7, h2, ring])                                            # type, height (half m), ring
    D['B'] = B
    n = r.u(); X = Z = 0; F = []
    for _ in range(n): X += r.z(); Z += r.z(); F.append([X, Z, r.u(), r.u(), r.u(), r.u()])   # x, z (half m), a, w, d, st
    D['F'] = F
    MW, MH, RES4 = r.u(), r.u(), r.u(); rows = []
    for _ in range(MH):
        nr = r.u(); row = []
        for _ in range(nr): row.append((r.u(), r.u()))                          # (gap from previous run end, length)
        rows.append(row)
    D['water'] = dict(MW=MW, MH=MH, RES4=RES4, rows=rows)
    n = r.u(); FX = FZ = 0; G = []
    for _ in range(n):
        k = r.u(); m = r.u(); FX += r.z(); FZ += r.z(); X, Z = FX, FZ; pts = []
        for j in range(m):
            if j: X += r.z(); Z += r.z()
            pts.append((X, Z))
        G.append([k, pts])
    D['G'] = G
    n = r.u(); X = Z = 0; T = []
    for _ in range(n): X += r.z(); Z += r.z(); T.append((X, Z))
    D['trees'] = T
    n = r.u(); X = Z = 0; P = []
    for _ in range(n): k = r.u(); X += r.z(); Z += r.z(); P.append([k, X, Z, r.u()])
    D['poi'] = P
    D['ext'] = {}
    if version >= 2 and r.p < len(raw):
        for _ in range(r.u()):
            tag = r.u(); D['ext'][tag] = bytes(r.raw(r.u()))
    assert r.p == len(raw), (r.p, len(raw))
    return D


def encode(D, version=1):
    w = Wr()
    w.u(len(D['names']))
    for s in D['names']: e = s.encode('utf-8'); w.u(len(e)); w.raw(e)
    w.u(len(D['nodes'])); X = Z = 0
    for x, z in D['nodes']: w.z(x - X); w.z(z - Z); X, Z = x, z
    w.u(len(D['edges'])); pa = 0
    for a, b, f, nm in D['edges']: w.z(a - pa); w.z(b - a); pa = a; w.u(f); w.u(nm)
    w.u(len(D['B'])); FX = FZ = 0
    for t, h2, ring in D['B']:
        w.u(((len(ring) - 3) << 3) | t); w.u(h2)
        w.z(ring[0][0] - FX); w.z(ring[0][1] - FZ); FX, FZ = ring[0]
        for j in range(1, len(ring)): w.z(ring[j][0] - ring[j - 1][0]); w.z(ring[j][1] - ring[j - 1][1])
    w.u(len(D['F'])); X = Z = 0
    for x, z, a, ww, d, st in D['F']: w.z(x - X); w.z(z - Z); X, Z = x, z; w.u(a); w.u(ww); w.u(d); w.u(st)
    Wt = D['water']; w.u(Wt['MW']); w.u(Wt['MH']); w.u(Wt['RES4'])
    for row in Wt['rows']:
        w.u(len(row))
        for g, l in row: w.u(g); w.u(l)
    w.u(len(D['G'])); FX = FZ = 0
    for k, pts in D['G']:
        w.u(k); w.u(len(pts)); w.z(pts[0][0] - FX); w.z(pts[0][1] - FZ); FX, FZ = pts[0]
        for j in range(1, len(pts)): w.z(pts[j][0] - pts[j - 1][0]); w.z(pts[j][1] - pts[j - 1][1])
    w.u(len(D['trees'])); X = Z = 0
    for x, z in D['trees']: w.z(x - X); w.z(z - Z); X, Z = x, z
    w.u(len(D['poi'])); X = Z = 0
    for k, x, z, a in D['poi']: w.u(k); w.z(x - X); w.z(z - Z); X, Z = x, z; w.u(a)
    if version >= 2:
        ext = D.get('ext', {}); w.u(len(ext))
        for tag in sorted(ext): w.u(tag); w.u(len(ext[tag])); w.raw(ext[tag])
    return bytes(w.b)


# ---- helpers for the extension sections ----
def pack_deltas(vals):
    w = Wr(); p = 0
    for v in vals: w.z(int(v) - p); p = int(v)
    return bytes(w.b)


def unpack_deltas(b, n):
    r = R(b); out = []; p = 0
    for _ in range(n): p += r.z(); out.append(p)
    return out


def pack_grid(q, x0, z0, S_dm):
    """q: 2D int array (dm), rows = z. Predict each cell from left + up - upleft, zigzag varint the residual."""
    import numpy as np
    q = np.asarray(q, dtype=np.int64); NZ1, NX1 = q.shape
    pred = np.zeros_like(q)
    pred[0, 1:] = q[0, :-1]
    pred[1:, 0] = q[:-1, 0]
    pred[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    res = (q - pred).ravel()
    zz = np.where(res >= 0, 2 * res, -2 * res - 1)
    w = Wr(); w.z(int(x0)); w.z(int(z0)); w.u(int(S_dm)); w.u(NX1 - 1); w.u(NZ1 - 1)
    head = bytes(w.b)
    # fast varint of a numpy array
    parts = []
    v = zz.astype(np.uint64)
    out = bytearray()
    small = v < 128
    if small.all():
        out = v.astype(np.uint8).tobytes()
    else:
        for x in v.tolist():
            while True:
                c = x & 127; x >>= 7
                if x: out.append(c | 128)
                else: out.append(c); break
        out = bytes(out)
    return head + out


def unpack_grid(b):
    import numpy as np
    r = R(b); x0 = r.z(); z0 = r.z(); S = r.u(); NX = r.u(); NZ = r.u()
    n = (NX + 1) * (NZ + 1); res = np.zeros(n, dtype=np.int64)
    for i in range(n):
        v = r.u(); res[i] = -(v + 1) // 2 if v % 2 else v // 2
    res = res.reshape(NZ + 1, NX + 1); q = np.zeros_like(res)
    for j in range(NZ + 1):
        for i in range(NX + 1):
            if i == 0 and j == 0: p = 0
            elif j == 0: p = q[0, i - 1]
            elif i == 0: p = q[j - 1, 0]
            else: p = q[j, i - 1] + q[j - 1, i] - q[j - 1, i - 1]
            q[j, i] = p + res[j, i]
    return dict(x0=x0, z0=z0, S=S / 10, NX=NX, NZ=NZ, q=q)
