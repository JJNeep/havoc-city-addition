#!/usr/bin/env python3
"""Downloads and clips the map inputs into source/data/ and pins them (url, date, licence, sha256) in inputs.json.
Run by .github/workflows/map-data.yml (the build sandbox can't reach these hosts).

  python3 source/tools/map/fetch_inputs.py [dem] [roads] [ms]      (default: all three)
"""
import csv, datetime, gzip, hashlib, io, json, math, os, sys, time, urllib.request
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.dirname(os.path.dirname(HERE)); DATA = os.path.join(SRC, 'data')
UA = {'User-Agent': 'havoc-city-map-builder (github.com/JJNeep/havoc-city)'}
MARGIN = 2000
ZOOM = 14


def get(url, data=None, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=300) as r: return r.read()
        except Exception as e:
            print('  retry', k + 1, url[:90], e, flush=True); time.sleep(5 * (k + 1))
    raise RuntimeError('failed: ' + url)


def bbox_ll():
    head = json.load(open(os.path.join(HERE, 'base-header.json'))); lat0, lon0, mlat, mlon = head['origin']; b = head['bounds']
    w = lon0 + (b[0] - MARGIN) / mlon; e = lon0 + (b[1] + MARGIN) / mlon; n = lat0 - (b[2] - MARGIN) / mlat; s = lat0 - (b[3] + MARGIN) / mlat
    return s, w, n, e


def tile_range(s, w, n, e, z=ZOOM):
    N = 2 ** z
    tx = lambda lon: int((lon + 180) / 360 * N)
    ty = lambda lat: int((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * N)
    return tx(w), tx(e), ty(n), ty(s)


def pin(key, path, url, licence):
    pins = json.load(open(os.path.join(HERE, 'inputs.json')))
    h = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    pins[key].update(date=datetime.date.today().isoformat(), sha256=h, url=url, licence=licence, bytes=os.path.getsize(path))
    json.dump(pins, open(os.path.join(HERE, 'inputs.json'), 'w'), indent=1)
    print(key, os.path.getsize(path), 'bytes', h, flush=True)


def dem():
    from PIL import Image
    x0, x1, y0, y1 = tile_range(*bbox_ll()); print('terrarium z%d tiles %d..%d x %d..%d' % (ZOOM, x0, x1, y0, y1), flush=True)
    H = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.int16); V = np.ones(H.shape, bool)
    url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            a = np.asarray(Image.open(io.BytesIO(get(url.format(z=ZOOM, x=tx, y=ty)))).convert('RGB')).astype(np.float64)
            h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            ok = (h > -60) & (h < 700)
            H[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = np.round(np.where(ok, h, 0) * 10)
            V[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = ok
    path = os.path.join(DATA, 'dem-terrarium.npz'); np.savez_compressed(path, h=H, valid=V, zoom=ZOOM, tx0=x0, ty0=y0)
    print('nodata pixels:', int((~V).sum()), flush=True)
    pin('dem-terrarium', path, url, 'Terrarium tiles; source data attribution: github.com/tilezen/joerd/blob/master/docs/attribution.md')


def roads():
    s, w, n, e = bbox_ll()
    q = '[out:json][timeout:600];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](%f,%f,%f,%f);out tags geom;' % (s, w, n, e)
    url = 'https://overpass-api.de/api/interpreter'
    raw = get(url, data=('data=' + urllib.request.quote(q)).encode())
    path = os.path.join(DATA, 'osm-roads.json.gz'); open(path, 'wb').write(gzip.compress(raw, 9))
    pin('osm-roads', path, url + ' (query in fetch_inputs.py)', 'ODbL 1.0 (OpenStreetMap contributors)')


def quadkeys(s, w, n, e, z=9):
    x0, x1, y0, y1 = tile_range(s, w, n, e, z); out = []
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            q = ''
            for i in range(z, 0, -1):
                d = 0; m = 1 << (i - 1)
                if x & m: d += 1
                if y & m: d += 2
                q += str(d)
            out.append(q)
    return out


def ms():
    s, w, n, e = bbox_ll(); qk = set(quadkeys(s, w, n, e))
    idx = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv'
    rows = [r for r in csv.DictReader(io.StringIO(get(idx).decode())) if r['Location'] == 'Australia' and r['QuadKey'] in qk]
    print('ms quadkeys', [r['QuadKey'] for r in rows], flush=True)
    path = os.path.join(DATA, 'ms-footprints.geojsonl.gz'); kept = 0
    with gzip.open(path, 'wt', compresslevel=9) as out:
        for r in rows:
            for line in gzip.decompress(get(r['Url'])).decode().splitlines():
                line = line.strip().rstrip(',')
                if not line.startswith('{'): continue
                ft = json.loads(line); c = (ft.get('geometry') or {}).get('coordinates')
                if not c: continue
                lon, lat = c[0][0]
                if w <= lon <= e and s <= lat <= n: out.write(json.dumps(ft, separators=(',', ':')) + '\n'); kept += 1
    print('ms footprints kept', kept, flush=True)
    pin('ms-footprints', path, idx, 'ODbL 1.0')


if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True)
    want = sys.argv[1:] or ['dem', 'roads', 'ms']
    for k in want: globals()[k]()
    for f in os.listdir(DATA):
        sz = os.path.getsize(os.path.join(DATA, f))
        if sz > 25e6: print('WARNING: %s is %.1f MB, over the 25 MB limit for committing' % (f, sz / 1e6))
