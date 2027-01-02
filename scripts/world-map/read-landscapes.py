#!/usr/bin/env python3
"""Everything a landscape outside the United States is drawn from, out of our own copies of worldwide
public maps (docs/WORLD_MAP.md). One line for each, as read-region.py writes for the US.

    read-landscapes.py <cut.npz> <maps folder> <out.ndjson.gz> [--at lon,lat ...] [--box w,s,e,n]

The maps folder holds dir/ (flow direction tiles such as n40w080.tif), lakes/ (HydroLAKES .gdb),
eco/ (Ecoregions2017.shp) and names/ (GeoNames files: CA.txt and so on).
"""
import argparse, glob, gzip, json, math, sys
import numpy as np, pyogrio, shapely
from rasterio.features import rasterize, shapes as outlines
from rasterio.transform import from_origin
from scipy.ndimage import binary_dilation
from scipy.spatial import cKDTree
from trace import DC, DR, above, smooth, trace, upstream, window

THREAD = 0.2      # WM2: a stream begins where this many km2 drain together. Set against the US Survey's own lines in Vermont and Montana.
LAKE_KM2, PX = 0.05, 1 / 3600
WOODS, TROPICS = {4, 5, 6}, {1, 2, 3, 14}   # WM4: RESOLVE's numbers for temperate and boreal forest, and for tropical forest and mangrove

ask = argparse.ArgumentParser(); ask.add_argument("cut"); ask.add_argument("maps"); ask.add_argument("out")
ask.add_argument("--at", action="append", default=[]); ask.add_argument("--box")
want = ask.parse_args()
cut = np.load(want.cut); down, up, strahler, start, end, mine = (cut[k] for k in ("down", "up", "strahler", "start", "end", "mine"))
by = np.argsort(mine, kind="stable"); sorted_mine = mine[by]
def streams(head): a, b = np.searchsorted(sorted_mine, [head, head + 1]); return by[a:b]
roots = np.nonzero(down < 0)[0]; shore = cKDTree(end[roots])
feeds = np.nonzero((down >= 0) & (mine != mine[np.maximum(down, 0)]))[0]; feeds = feeds[np.argsort(mine[down[feeds]], kind="stable")]; fed = mine[down[feeds]]

names = []
for path in sorted(glob.glob(f"{want.maps}/names/??.txt")):
    for line in open(path, encoding="utf8"):
        c = line.split("\t")
        if (c[6] == "P" and c[7] not in ("PPLX", "PPLQ", "PPLH", "PPLW")) or c[7] in ("STM", "STMH", "STMM"): names.append((float(c[5]), float(c[4]), c[6], c[1], int(c[14] or 0)))
spot = cKDTree([n[:2] for n in names]) if names else None
eco = glob.glob(f"{want.maps}/eco/*.shp")[0]
meta, _, g, f = pyogrio.raw.read(eco, columns=["ECO_NAME", "BIOME_NUM"]); f = dict(zip(meta["fields"], f)); eco_shape = shapely.from_wkb(g); eco_tree = shapely.STRtree(eco_shape)
lakes_at = glob.glob(f"{want.maps}/lakes/*.gdb")[0]; lakes_layer = pyogrio.list_layers(lakes_at)[0][0]

def country(shape):
    """WM4: what most of fifteen places spread over the landscape say."""
    w, s, e, n = shape.bounds; at = [(w + (e - w) * u / 10, s + (n - s) * v / 6) for v in (1, 3, 5) for u in (1, 3, 5, 7, 9)]
    at = [p for p in at if shape.contains(shapely.Point(p))] or [shape.representative_point().coords[0]]; said = []
    for p in at:
        hit = eco_tree.query(shapely.Point(p), predicate="intersects")
        if len(hit): i = hit[0]; b = int(f["BIOME_NUM"][i]); said.append(("woods" if b in WOODS else "tropics" if b in TROPICS else "open", f["ECO_NAME"][i]))
    kinds = [k for k, _ in said]; kind = next((k for k in ("woods", "tropics") if kinds.count(k) * 2 > len(at)), "open"); regions = [r for k, r in said if k == kind]
    region = max(sorted(set(regions)), key=regions.count) if regions else None
    return {"cover": "open" if kind == "open" else "woods", **({"widths": "elsewhere"} if kind == "tropics" else {}), **({"region": region} if region else {})}

def name(shape, mouth, size):
    """WM5: the stream at the foot of it where the gazetteer has one there, else its largest town."""
    if spot:
        near = [names[i] for i in spot.query_ball_point(mouth, 0.02)]; near = [n for n in near if n[2] == "H"]
        if size == "stream" and near: return min(near, key=lambda n: math.dist(n[:2], mouth))[3], "stream"
        w, s, e, n = shape.bounds; inside = [names[i] for i in spot.query_ball_point(((w + e) / 2, (s + n) / 2), math.hypot(e - w, n - s) / 2)]; inside = [p for p in inside if p[2] == "P" and shape.contains(shapely.Point(p[:2]))]
        if inside: return max(inside, key=lambda p: p[4])[3], "town"
        water = [names[i] for i in spot.query_ball_point(((w + e) / 2, (s + n) / 2), .3)]; water = [p for p in water if p[2] == "H" and shape.contains(shapely.Point(p[:2]))]
        if water: return min(water, key=lambda p: math.dist(p[:2], mouth))[3], "stream"
    return None, None

def read(head, pad=0.03):
    own = streams(head); p = np.r_[start[own], end[own]]; box = (p[:, 0].min() - pad, p[:, 1].min() - pad, p[:, 0].max() + pad, p[:, 1].max() + pad)
    d, org = window(f"{want.maps}/dir", box); H, W = d.shape; x0, y0, px = org
    cell = lambda q: (int((y0 - q[1]) / px), int((q[0] - x0) / px))
    def last(r):
        """The last cell of a stream before it meets the next one."""
        a, b = cell(start[r]); goal = cell(end[r])
        for _ in range(200_000):
            if d[a, b] in (0, 255): return a, b
            x, y = a + DR[d[a, b]], b + DC[d[a, b]]
            if not (0 <= x < H and 0 <= y < W) or ((x, y) == goal and down[r] >= 0): return a, b
            a, b = x, y
        raise ValueError("a stream that does not end")
    here = set(own.tolist()); outs = [r for r in own if down[r] < 0 or down[r] not in here]
    a, b = np.searchsorted(fed, [head, head + 1]); into = feeds[a:b]
    infl = np.zeros(d.shape, np.int16); stops = []
    for r in into:
        # a stream that comes in is another landscape's up to its last cell, and ours has the order it has there
        meet = cell(end[r]); infl[meet] = strahler[down[r]] + 1
        stops += [last(r)] if all(0 <= v < m for v, m in zip(cell(start[r]), (H, W))) else before(d, meet)
    mask = upstream(d, np.array([last(r) for r in outs]), np.array(stops or [(-1, -1)]), DR, DC)
    lat = y0 - (np.arange(H) + .5) * px; size = (px * 111.195) ** 2 * np.cos(np.radians(lat))
    if any(down[r] < 0 for r in outs): mask |= beside(d, mask, org, head, size)
    if (mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any()) and pad < .3: return read(head, pad * 2)
    flow = above(np.where(mask, d, 0), size, DR, DC)
    add(flow, d, mask, [(cell(end[r]), up[r]) for r in into])
    lines = [(o, smooth(l)) for o, l in trace(d, flow, mask, org, THREAD, infl)]
    shape = shapely.union_all([shapely.geometry.shape(g) for g, _ in outlines(mask.astype(np.uint8), mask, 4, from_origin(x0, y0, px, px))]); shape = shapely.make_valid(shape.simplify(px, preserve_topology=True))
    polygons = [g for g in shapely.get_parts(shape) if g.geom_type == "Polygon"]; shape = shapely.multipolygons(polygons)
    main = max(outs, key=lambda r: up[r]); out_at = end[main]; called, by_what = name(shape, out_at, "stream" if up[main] <= 1.5 * (mask * size[:, None]).sum() else "town")
    lon, lat0 = math.floor(round(start[main][0] * 3600, 3)), math.floor(round(start[main][1] * 3600, 3))
    code = f"{lon + 648000:07d}{lat0 + 324000:06d}"
    w, s, e, n = shape.bounds; _, _, g, _ = pyogrio.raw.read(lakes_at, layer=lakes_layer, columns=["Lake_area"], bbox=(w, s, e, n), where=f"Lake_area >= {LAKE_KM2}", force_2d=True)
    round5 = lambda q: [[round(float(x), 5), round(float(y), 5)] for x, y in q]
    poly = lambda g: [round5(r.coords) for r in (g.exterior, *g.interiors)]
    return {"world": True, "code": code, "name": called, "named": by_what, "rings": [r for g in polygons for r in poly(g)], "country": country(shape),
        "pages": [{"features": [{"properties": {"streamorde": min(o, 12)}, "geometry": {"type": "LineString", "coordinates": round5(l)}} for o, l in lines]}],
        "lakes": [{"features": [{"geometry": {"type": "Polygon", "coordinates": poly(q)}} for g1 in shapely.from_wkb(g) for q in shapely.get_parts(shapely.simplify(g1, px / 2))]}]}

def before(d, meet):
    """The cells next to a meeting place that bring water from beyond the window, for a stream that starts out there."""
    H, W = d.shape; out = []
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            x, y = meet[0] + i, meet[1] + j
            if (i or j) and 0 <= x < H and 0 <= y < W and d[x, y] not in (0, 255) and DR[d[x, y]] == -i and DC[d[x, y]] == -j and far(d, x, y): out.append((x, y))
    if not out: raise ValueError("where the water comes in was not found")
    return out
def far(d, x, y):
    m = upstream(d, np.array([(x, y)]), np.array([(-1, -1)]), DR, DC); return m[0].any() or m[-1].any() or m[:, 0].any() or m[:, -1].any()
def add(flow, d, mask, extra):
    """Water that comes in is counted all the way down."""
    for (a, b), km2 in extra:
        for _ in range(200_000):
            if not (0 <= a < d.shape[0] and 0 <= b < d.shape[1]) or not mask[a, b]: break
            flow[a, b] += km2
            if d[a, b] in (0, 255): break
            a, b = a + DR[d[a, b]], b + DC[d[a, b]]
def beside(d, mask, org, head, size):
    """The strips of shore between streams, too small for a stream of their own, go to the landscape of the nearest stream that reaches the sea."""
    sea = d == 255; edge = (binary_dilation(sea, np.ones((3, 3))) | (d == 0)) & ~sea; rr, cc = np.nonzero(edge & ~mask & (d == 0)); x0, y0, px = org
    if not len(rr): return np.zeros_like(mask)
    near, which = shore.query(np.c_[x0 + (cc + .5) * px, y0 - (rr + .5) * px]); ok = (near < .05) & (mine[roots[which]] == head)
    m = upstream(d, np.c_[rr[ok], cc[ok]], np.array([(-1, -1)]), DR, DC) if ok.any() else np.zeros_like(mask)
    return m

def heads():
    if want.box:
        w, s, e, n = map(float, want.box.split(",")); return np.unique(mine[(end[:, 0] > w) & (end[:, 0] < e) & (end[:, 1] > s) & (end[:, 1] < n)])
    near = cKDTree((start + end) / 2); found = []
    for p in want.at:
        p = tuple(map(float, p.split(",")))
        for r in near.query(p, 40)[1]:       # the nearest stream may be over the hill, so the place has to lie inside
            if mine[r] in found: break
            u = read(mine[r]); inside = False
            for ring in u["rings"]: inside ^= shapely.Polygon(ring).contains(shapely.Point(p))
            if inside: found.append(mine[r]); break
    return found

done = bad = 0
with gzip.open(want.out, "wt", compresslevel=5) as out:
    for h in heads():
        try: u = read(int(h)); out.write(json.dumps(u, separators=(",", ":"), ensure_ascii=False) + "\n"); done += 1; print(u["code"], u["name"], u["named"], len(u["pages"][0]["features"]), "streams", len(u["lakes"][0]["features"]), "lakes", u["country"], file=sys.stderr)
        except (ValueError, IndexError) as e: bad += 1; print("left out", h, e, file=sys.stderr)
print(f"{done} landscapes read, {bad} left out")
