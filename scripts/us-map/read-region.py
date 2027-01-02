#!/usr/bin/env python3
"""Reads one region of the US Geological Survey's bulk files into the questions the maker asks
(docs/READY_LANDSCAPES.md, RL1). One line of JSON for each landscape.

    read-region.py <WBD_National_GDB.gdb> <NHDPLUS_H_xxxx_HU4_GDB.gdb> <region, 4 digits> <out.ndjson.gz>

It also writes <out>.water.json: where the water of each small watershed leaves it (docs/TO_THE_SEA.md, TS1).

Needs pyogrio, shapely and numpy. Nothing here chooses a route, a width or a shape: it hands the
Survey's own outlines and lines to self-hosted/valley-maker.mjs, in the words its live service uses.
"""
import gzip, json, sys, warnings
import numpy as np, pyogrio, shapely

warnings.filterwarnings("ignore")
wbd, nhd, region, out = sys.argv[1:5]
ROOM, WIDE_ROOM, WIDE_BOX, DEGREES, PAD = 60_000, 85_000, (-114.95, 47.85, -113.4, 49), 0.6, 0.008
LAKE_KM2, LAKE_KINDS = 0.05, (390, 436)


def read(path, layer, columns, where=None, shapes=True):
    # Some regions spell the same columns in small letters.
    names = {n.lower(): n for n in pyogrio.read_info(path, layer=layer)["fields"]}
    columns = [names[c.lower()] for c in columns]
    meta, _, geometry, fields = pyogrio.raw.read(path, layer=layer, columns=columns, where=where, read_geometry=shapes, force_2d=True)
    return dict(zip([f.lower() for f in meta["fields"]], fields)), (shapely.from_wkb(geometry) if shapes else None)


def rounded(shape):
    return json.loads(shapely.to_geojson(shapely.transform(shape, lambda p: np.round(p, 5))))


def sheds(layer, code, more=()):
    return read(wbd, layer, [code, "name", *more], f"{code} LIKE '{region}%'")


def fits(shape):
    """LM6, as shedFrom in lib/valley-maker.mjs works it out. The maker checks again."""
    w, s, e, n = shape.bounds
    at = shape.representative_point()
    room = WIDE_ROOM if WIDE_BOX[0] <= at.x <= WIDE_BOX[2] and WIDE_BOX[1] <= at.y <= WIDE_BOX[3] else ROOM
    x, y = np.cos(np.radians((s + n) / 2)) * 111_195, 111_195
    hectares = shape.area * x * y / 10_000
    return hectares <= room * 1.01 and e - w + 2 * PAD <= DEGREES + 0.002 and n - s + 2 * PAD <= DEGREES + 0.002


big, big_shapes = sheds("WBDHU10", "huc10")
small, small_shapes = sheds("WBDHU12", "huc12", ["tohuc"])
units, left = [], set()
for code, name, shape in zip(big["huc10"], big["name"], big_shapes):
    (units.append((5, code, name, shape)) if fits(shape) else left.add(code))
inside = {}
for code, name, shape in zip(small["huc12"], small["name"], small_shapes):
    inside.setdefault(code[:10], []).append((6, code, name, shape))
units += [u for code in sorted(left) for u in inside.get(code, [])]

order, _ = read(nhd, "NHDPlusFlowlineVAA", ["NHDPlusID", "StreamOrde", "TotDASqKm"], shapes=False)
drains = dict(zip(order["nhdplusid"].astype("int64").tolist(), order["totdasqkm"].tolist()))
orders = dict(zip(order["nhdplusid"].astype("int64").tolist(), order["streamorde"].tolist()))
line, lines = read(nhd, "NHDFlowline", ["NHDPlusID", "InNetwork", "FType", "GNIS_Name"])
kinds = np.array([orders.get(i, 0) if use == 1 else 0 for i, use in zip(line["nhdplusid"].astype("int64").tolist(), line["innetwork"].tolist())])
used = kinds > 0
ids, types, named = line["nhdplusid"].astype("int64")[used], line["ftype"][used], line["gnis_name"][used]
lines, kinds = lines[used], kinds[used]
water, lakes = read(nhd, "NHDWaterbody", ["AreaSqKm", "FType"])
keep = (water["areasqkm"].astype(float) >= LAKE_KM2) & np.isin(water["ftype"], LAKE_KINDS)
lakes = lakes[keep]
line_tree, lake_tree = shapely.STRtree(lines), shapely.STRtree(lakes)

MANY = 4000  # LIMITS.lines: one with more pieces than this may turn out to hold too many to draw at once


def question(level, code, name, shape):
    w, s, e, n = shape.bounds
    shapely.prepare(shape)
    near = np.sort(line_tree.query(shape, predicate="intersects"))
    wet = np.sort(lake_tree.query(shapely.box(w - PAD, s - PAD, e + PAD, n + PAD)))
    return {
        "level": level, "code": code,
        "shed": {"features": [{"geometry": rounded(shape), "properties": {"name": name, f"huc{level * 2}": code}}]},
        "pages": [{"features": [{"properties": {"streamorde": int(kinds[i]), "ftype": int(types[i])}, "geometry": rounded(lines[i])} for i in near]}],
        "lakes": [{"features": [{"geometry": rounded(lakes[i])} for i in wet]}],
        # Drawn in its place when it holds too many streams.
        "smaller": [question(*u) for u in inside.get(code, [])] if level == 5 and len(near) > MANY else [],
    }


with gzip.open(out, "wt", compresslevel=4) as f:
    for unit in units:
        json.dump(question(*unit), f, separators=(",", ":"))
        f.write("\n")
print(f"{region}: {len(units)} landscapes, {len(lines)} stream lines, {len(lakes)} lakes")

# TS1: in each small watershed, the line that drains the most land, and its last point inside.
water = {}
size = np.array([drains.get(i) or 0.0 for i in ids.tolist()])
for code, to, name, shape in zip(small["huc12"], small["tohuc"], small["name"], small_shapes):
    near = line_tree.query(shape, predicate="intersects")
    near = near[np.isin(types[near], (460, 558, 334))] if len(near) else near
    at, river = shape.representative_point(), None
    if len(near):
        best = near[np.argmax(size[near])]
        inside_it = shapely.get_coordinates(lines[best])
        held = inside_it[shapely.contains_xy(shape, inside_it[:, 0], inside_it[:, 1])]
        at, river = shapely.Point(held[-1] if len(held) else inside_it[-1]), named[best]
    water[code] = [to or "", round(at.x, 4), round(at.y, 4), river or "", name]
with open(out.replace(".ndjson.gz", ".water.json"), "w") as f:
    json.dump(water, f, separators=(",", ":"))
