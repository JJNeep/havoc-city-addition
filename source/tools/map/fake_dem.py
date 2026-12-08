#!/usr/bin/env python3
"""TEST ONLY: writes a made-up elevation mosaic in the same format as fetch_inputs.py, so the terrain code can be
tested without network access. A few smooth bumps where the real hills are (Kings Park, Reabold Hill, the Mount Lawley
ridge, the coastal dunes) plus a hole near South Perth to exercise the nodata fill. Never commit its output.

  python3 source/tools/map/fake_dem.py /tmp/fake-dem.npz
"""
import math, sys
import numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from fetch_inputs import bbox_ll, tile_range, ZOOM, HERE
import json

head = json.load(open(HERE + '/base-header.json')); lat0, lon0, mlat, mlon = head['origin']
x0, x1, y0, y1 = tile_range(*bbox_ll()); N = 2 ** ZOOM
H, W = (y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256
px = (np.arange(W) + 0.5 + x0 * 256) / (N * 256); py = (np.arange(H) + 0.5 + y0 * 256) / (N * 256)
lon = px * 360 - 180; lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py))))
X, Z = np.meshgrid((lon - lon0) * mlon, -(lat - lat0) * mlat)
h = 4 + 0.0012 * (X + 10000)                                                   # coastal plain rising inland
h += 25 * np.exp(-((X + 9000) / 700) ** 2) * (0.7 + 0.3 * np.sin(Z / 900))     # dunes behind the beaches
for cx, cz, r, top in [(-2364, 965, 900, 58), (-7563, -2029, 700, 80), (1607, -2473, 1400, 32), (-500, -3000, 1200, 20)]:
    h += top * np.exp(-((X - cx) ** 2 + (Z - cz) ** 2) / (r * r))
valid = np.ones(h.shape, bool)
hx, hz = -400, 2400                                                              # a hole near South Perth
valid &= ~((np.abs(X - hx) < 300) & (np.abs(Z - hz) < 200))
np.savez_compressed(sys.argv[1], h=np.round(np.where(valid, h, 0) * 10).astype(np.int16), valid=valid, zoom=ZOOM, tx0=x0, ty0=y0)
print('fake DEM', h.shape, sys.argv[1])
