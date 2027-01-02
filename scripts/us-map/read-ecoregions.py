#!/usr/bin/env python3
"""LM8 without asking anybody: the EPA's level III ecoregion at every hundredth of a degree of a box.

    read-ecoregions.py <folder with us_eco_l3.shp> <west> <south> <east> <north> <out.json>
"""
import json, sys
import numpy as np, pyogrio, shapely

source, out = sys.argv[1], sys.argv[6]
west, south, east, north = map(float, sys.argv[2:6])
meta, _, geometry, fields = pyogrio.raw.read(source, layer="us_eco_l3", columns=["US_L3NAME", "NA_L1CODE"])
data = dict(zip(meta["fields"], fields))
xs, ys = np.meshgrid(np.arange(round(west * 100), round(east * 100) + 1) / 100, np.arange(round(south * 100), round(north * 100) + 1) / 100)
xs, ys = xs.ravel(), ys.ravel()
# lon, lat to the Albers sheet of the shapefile (NAD83, GRS80)
a, e2, rad = 6378137.0, 0.00669438002290, np.radians
e = np.sqrt(e2)
q = lambda p: (1 - e2) * (np.sin(p) / (1 - e2 * np.sin(p) ** 2) - np.log((1 - e * np.sin(p)) / (1 + e * np.sin(p))) / (2 * e))
m = lambda p: np.cos(p) / np.sqrt(1 - e2 * np.sin(p) ** 2)
p1, p2, p0, l0 = rad(29.5), rad(45.5), rad(23.0), rad(-96.0)
k = (m(p1) ** 2 - m(p2) ** 2) / (q(p2) - q(p1))
c = m(p1) ** 2 + k * q(p1)
rho = lambda p: a * np.sqrt(c - k * q(p)) / k
theta = k * (rad(xs) - l0)
points = shapely.points(rho(rad(ys)) * np.sin(theta), rho(p0) - rho(rad(ys)) * np.cos(theta))
shapes = shapely.from_wkb(geometry)
hit, where = shapely.STRtree(shapes).query(points, predicate="within")
names, seen, at = [], {}, {}
for i, j in zip(hit.tolist(), where.tolist()):
    key = (data["US_L3NAME"][j], str(data["NA_L1CODE"][j]))
    if key not in seen:
        seen[key] = len(names)
        names.append({"US_L3NAME": key[0], "NA_L1CODE": key[1]})
    at[f"{xs[i]:.2f},{ys[i]:.2f}"] = seen[key]
json.dump({"names": names, "at": at}, open(out, "w"), separators=(",", ":"))
print(len(at), "places,", len(names), "regions")
