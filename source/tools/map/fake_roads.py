#!/usr/bin/env python3
"""TEST ONLY: an Overpass-style roads file made from the v1 edges themselves, so the tag matching, widths and tunnel
code can be tested offline. Every edge gets highway + lanes; the Graham Farmer Freeway under Northbridge gets
tunnel=yes, layer=-1. Never commit its output.   python3 source/tools/map/fake_roads.py /tmp/fake-roads.json.gz"""
import gzip, json, os, sys
sys.path.insert(0, os.path.dirname(__file__)); import perthmap as pm
HERE = os.path.dirname(os.path.abspath(__file__))
head = json.load(open(HERE + '/base-header.json')); lat0, lon0, mlat, mlon = head['origin']
D = pm.decode(pm.inflate(open(HERE + '/../../data/perth-osm-v1.deflate', 'rb').read()))
HW = ['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway']; els = []; nt = 0
for i, (a, b, f, nm) in enumerate(D['edges']):
    (ax, az), (bx, bz) = [(p[0] / 2, p[1] / 2) for p in (D['nodes'][a], D['nodes'][b])]
    g = [{'lon': lon0 + x / mlon, 'lat': lat0 - z / mlat} for x, z in ((ax, az), (bx, bz))]
    t = {'highway': HW[f & 7], 'lanes': str([2, 2, 2, 4, 2, 3][f & 7])}
    if f & 8: t['oneway'] = 'yes'
    if D['names'][nm] == 'Graham Farmer Freeway' and -450 < (ax + bx) / 2 < 1100 and abs((az + bz) / 2 + 700) < 250: t.update(tunnel='yes', layer='-1'); nt += 1
    els.append({'type': 'way', 'id': i, 'tags': t, 'geometry': g})
# the Northbridge Tunnel isn't in v1: a fake one between the freeway ends either side of Northbridge
import numpy as np
N = np.array(D['nodes']) / 2
def near(x, z): d = np.hypot(N[:, 0] - x, N[:, 1] - z); return N[int(d.argmin())]
w, e = near(-660, -450), near(1045, -255)
line = [tuple(w), (-300, -470), (200, -460), (650, -400), tuple(e)]
els.append({'type': 'way', 'id': 10 ** 9, 'tags': {'highway': 'motorway', 'tunnel': 'yes', 'layer': '-1', 'lanes': '4', 'name': 'Graham Farmer Freeway'}, 'geometry': [{'lon': lon0 + x / mlon, 'lat': lat0 - z / mlat} for x, z in line]})
json.dump({'elements': els}, gzip.open(sys.argv[1], 'wt')); print('fake roads', len(els), 'tunnel edges', nt)
