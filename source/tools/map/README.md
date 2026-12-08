# Map builder (PERTH_OSM v2)

Builds `source/game/35o-perth-osm-data.js` from pinned inputs. All the decisions are made here: heights, road widths, house types, deck and tunnel heights, which footprints to add. The game only turns the data into triangles.

## Run it

```bash
pip install numpy scipy pillow
python3 source/tools/map/fetch_inputs.py          # needs network: run by .github/workflows/map-data.yml
python3 source/tools/map/build.py                 # writes the data file and report.json
cd source && ./build.sh
```

`build.py` options: `--grid auto|5|10|20` (terrain cell size), `--budget` (bytes, default 4.5 MB deflated), and `--dem`, `--roads`, `--ms`, `--out` to point at other files.

Any input except the v1 base can be missing. Its part is then left out, and `report.json` says so.

**From GitHub:** go to Actions, pick **Map data (Perth v2)**, then **Run workflow**. It downloads the inputs, builds, runs `build.sh` and `release.py`, and commits the result. On a fork you need to enable Actions first (Actions tab > "I understand my workflows, go ahead and enable them").

## Inputs (`inputs.json` pins each one: URL, date, licence, sha256)

| File in `source/data/` | What | Used for |
| --- | --- | --- |
| `perth-osm-v1.deflate` | The v1 map payload exactly as shipped in v47 | Everything else builds on it. The tool that made v1 is lost, so v1 itself is the base input. |
| `dem-terrarium.npz` | AWS Terrain Tiles (Terrarium), zoom 14, map bounds + 2 km, in decimetres | Terrain grid, road profiles, building bases |
| `osm-roads.json.gz` | Overpass: every highway way in the bounds, with tags and geometry | Widths, bridge / tunnel / layer, roundabouts, links, the tunnels v1 left out |
| `ms-footprints.geojsonl.gz` | Microsoft Global ML Building Footprints, Australia, clipped | Real outlines where OSM has none (they replace made-up fill houses) |

Files over 25 MB aren't committed; the workflow fetches them again each run. Don't use Google Maps data of any kind, Copernicus GLO-30, FABDEM or Landgate's Perth LiDAR (see the licence notes in the original brief).

## Checks

- **Reproduction:** decoding v1 and encoding it again gives back the identical 2,937,616-byte payload. `build.py` asserts this on every run.
- **Projection:** with the roads input, every v1 edge is matched to the OSM way it came from. `report.json > projection_check` gives the median and 95th-percentile offset in metres (they should be near 0).
- **Layers:** `report.json > tag_coverage` gives the percentage of edges with real `lanes` or `width` tags (the rest use the class fallback). In game, `V2.badJoins` counts nodes where layered and ground roads share a junction.

## What gets baked (v2 sections after the v1 ones; a v1 reader stops before them)

| Tag | Section | Encoding |
| --- | --- | --- |
| 1 | Terrain grid: bounds + 500 m, cell 5/10/20 m (`auto`: 10 m if it's ≤ 1.6 MB deflated, else 20 m) | Decimetres, predicted from left + up − upleft, residual as a zigzag varint |
| 2 | Road node heights (graded: streets ≤ 10 %, freeways ≤ 5 %; bridges ≥ 5.5 m over a road below, ≥ 2 m over water; tunnels ≥ 8 m under) | dm, delta |
| 3 | Per edge: width in quarter metres (`lanes` × 3.4 m + shoulders; class fallback; minimum 9 m), then flags2 (tunnel, OSM bridge, roundabout, link, layer + 4) | 1 byte + 1 byte |
| 4 | Per building house type: 2 bytes (see `houses.py`) | Two byte columns |
| 5 | Per building base height and skirt (how far its walls reach down on the low side) | dm, delta / varint |
| 6 | Per building source (0 OSM, 1 Microsoft) | Byte column |

**Terrain rules:**
- Water cells (from the existing mask) are set to −1.6 m and dry land is kept at 0.2 m or more, so the banks meet the water.
- The ground is cut and filled to each road's profile: flat to the road edge plus 1.6 cells, then easing back over 25 m.
- A road tagged as a bridge (OSM `bridge=*` or the v1 bridge flag) only becomes a raised deck if its chain of edges crosses water or properly crosses another road. A bridge over a drain or open ground stays an ordinary road (`report.json > bridges`).
- Each bridge or tunnel chain is built on its own. Its deck clears what's under it (5.5 m over a road, 2 m over water) and ramps down along its own road to the next junction, at most 5 % on freeways and 10 % on other roads. If the ramps don't fit before that junction, the bridge stays on the ground. Nothing else is raised, so a junction is never lifted.
- Lanes: the edge section has a third column, the total lane count (OSM `lanes`, or by class). The game paints each road's markings to match: two-way roads with 1–3 lanes each way get a centre line (dashed for one lane each way, double solid for more) and lane dividers; one-way roads with 1–4 lanes get dividers only. Traffic drives in the kerb lane of its road.
- A road held more than 1 m above the natural ground becomes a ramp (flag bit 7). The game draws it with concrete retaining walls and a parapet instead of building a mound of fill under it, and above 4.5 m it switches to a bridge slab on piers.
- Bridge decks, ramps and deep tunnels aren't cut into the ground.
- East of x = 10,500 the real ground eases down to 0 to meet the synthetic Darling Scarp (`35h-hills.js`). That's a stopgap until you decide on the scarp.

## House types (`houses.py`)

There are 13 types: brick-and-tile hip, Federation cottage, modern two-storey, villa units, townhouse row, walk-up flats, apartment tower, shops, warehouse, office, church/civic, garage/carport, and named tower.

The classifier uses:
- the OSM type and height;
- the footprint's area, minimum-rectangle aspect, rectangularity and number of corners;
- the distance to the CBD (pre-war houses within 5.5 km);
- the nearest street's class and direction, which sets the verandah and garage side;
- how many buildings are within 40 m.

`report.json > houses` has counts per type and per suburb (Mount Lawley, Floreat, Northbridge, Scarborough, Subiaco, Morley) for tuning.

### Hand fixes: `overrides.json`

```json
{"buildings": {"48267": {"type": "federation_cottage", "roof": "gable", "verandah": true, "garage": "left", "storeys": 1}}}
```

The builder applies these last. To find an id in game, look at the building and press **I**. The id shows in the feed, is logged to the console and is copied to the clipboard.

## Test helpers (never commit their output)

- `fake_dem.py`: a made-up elevation mosaic (bumps at Kings Park, Reabold Hill and the Mount Lawley ridge, plus a hole to fill).
- `fake_roads.py`: an Overpass-style file made from the v1 edges, with a fake Northbridge Tunnel.

## Known gaps in this prototype

- **Elevation source:** it uses Terrarium tiles only. The GA 5 m LiDAR WCS isn't wired up yet, and nodata holes are filled from the nearest good sample rather than from SRTM.
- **Not built yet:**
  - turn lanes;
  - kerbs (beyond the existing footpaths);
  - line markings by road class;
  - flattened pads under buildings (walls reach down instead);
  - custom models for the named towers (the existing tower looks still apply);
  - an instancing pass for windows, AC units and fences.
- **Tunnel portals** have only been tested with a coarse fake tunnel.
