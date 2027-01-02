#!/usr/bin/env python3
"""Cuts a continent into landscapes (docs/WORLD_MAP.md, WM1): every stream of the HydroSHEDS v2 river
network goes to exactly one of them, each small enough to draw, each a whole piece of a watershed.

    cut-landscapes.py <folder with the RIV .gdb> <layer, such as north_america> <out.npz>

From the headwaters down: what drains to a stream is gathered until it is too large for one landscape.
Then the largest branch is cut off as a landscape of its own, and its water is noted as coming in.
Short streams that run straight to the sea are put together with their neighbors on the same shore.
"""
import sys, glob
import numpy as np, pyogrio, shapely
from numba import njit

KM2, DEGREES = 560.0, 0.45   # LM6 leaves 600 km2 and the engine half a degree, and the ground above the streams needs some of it

@njit
def cut(down, own, box, order):
    n = len(down); area = own.copy(); first = np.full(n, -1, np.int64); after = np.full(n, -1, np.int64); home = np.zeros(n, np.bool_)
    def too(a, b): return a > KM2 or b[2] - b[0] > DEGREES or b[3] - b[1] > DEGREES
    for r in order:
        parts = []; k = first[r]
        while k >= 0: parts.append(k); k = after[k]
        keep = [True] * len(parts)
        while True:
            a = own[r]; b = box[r].copy(); big = -1
            for i, p in enumerate(parts):
                if keep[i]:
                    a += area[p]; b[0] = min(b[0], box[p, 0]); b[1] = min(b[1], box[p, 1]); b[2] = max(b[2], box[p, 2]); b[3] = max(b[3], box[p, 3])
                    if big < 0 or area[p] > area[parts[big]]: big = i
            if big < 0 or not too(a, b): break
            keep[big] = False; home[parts[big]] = True
        area[r] = a; box[r] = b
        d = down[r]
        if d < 0: home[r] = True
        else: after[r] = first[d]; first[d] = r
    return area, home

@njit
def owners(down, home, order):
    own = np.empty(len(down), np.int64)
    for r in order[::-1]: own[r] = r if home[r] else own[down[r]]
    return own

@njit
def downhill(down):
    n = len(down); left = np.zeros(n, np.int32); out = np.empty(n, np.int64); top = 0
    for d in down:
        if d >= 0: left[d] += 1
    for r in range(n):
        if left[r] == 0: out[top] = r; top += 1
    i = 0
    while i < top:
        d = down[out[i]]; i += 1
        if d >= 0:
            left[d] -= 1
            if left[d] == 0: out[top] = d; top += 1
    return out[:top]

def shores(roots, area, box):
    """Small streams to the sea, put together along the shore. Returns the landscape each root goes to."""
    to = {int(r): int(r) for r in roots}; small = [int(r) for r in roots if area[r] < 200]
    cells = {}
    for r in sorted(small, key=lambda r: -area[r]): cells.setdefault((int((box[r, 0] + 180) // .26), int((box[r, 1] + 90) // .26)), []).append(r)
    for group in cells.values():
        head = None
        for r in group:
            if head is not None:
                b = [min(hb[0], box[r, 0]), min(hb[1], box[r, 1]), max(hb[2], box[r, 2]), max(hb[3], box[r, 3])]
                if ha + area[r] <= KM2 and b[2] - b[0] <= DEGREES and b[3] - b[1] <= DEGREES: to[r] = head; ha += area[r]; hb = b; continue
            head, ha, hb = r, area[r], list(box[r])
    return to

if __name__ == "__main__":
    gdb, land, out = sys.argv[1:]
    _, _, points, (node,) = pyogrio.raw.read(gdb, layer=f"{land}_RIV_NODES_1s_v2r0", columns=["NODE_ID"])
    xy = shapely.get_coordinates(shapely.from_wkb(points)); del points
    at = np.full(node.max() + 1, -1, np.int64); at[node] = np.arange(len(node))
    meta, _, _, f = pyogrio.raw.read(gdb, layer=f"{land}_RIV_STREAMS_1s_v2r0", columns=["STRM_ID", "STRM_DN", "NODE_ID_UP", "NODE_ID_DOWN", "UPLAND_SKM", "ORD_STRAH"], read_geometry=False)
    f = dict(zip(meta["fields"], f)); n = len(f["STRM_ID"])
    where = np.full(f["STRM_ID"].max() + 2, -1, np.int64); where[f["STRM_ID"]] = np.arange(n)
    down = np.where(f["STRM_DN"] > 0, where[np.maximum(f["STRM_DN"], 0)], -1); up = f["UPLAND_SKM"].astype(np.float64)
    a, b = xy[at[f["NODE_ID_UP"]]], xy[at[f["NODE_ID_DOWN"]]]
    own = up.copy(); has = down >= 0; np.subtract.at(own, down[has], up[has]); own = np.maximum(own, 0)
    order = downhill(down)
    if len(order) != n: raise SystemExit("the river network runs in a circle")
    box = np.c_[np.minimum(a, b), np.maximum(a, b)].astype(np.float64)
    area, home = cut(down, own, box, order); mine = owners(down, home, order)
    roots = np.nonzero(home & (down < 0))[0]; to = shores(roots, area, box)
    join = np.arange(n); join[list(to)] = list(to.values()); mine = join[mine]
    np.savez(out, down=down, up=up, strahler=f["ORD_STRAH"], start=a, end=b, mine=mine, home=home, area=area)
    heads, size = np.unique(mine, return_inverse=True); total = np.bincount(size, own)
    print(f"{n} streams, {total.sum() / 1e6:.2f} million km2, {len(heads)} landscapes; km2: " + ", ".join(f"{p}% {np.percentile(total, p):.0f}" for p in (5, 25, 50, 75, 95)) + f"; under 50 km2: {(total < 50).mean():.0%} of them, {total[total < 50].sum() / total.sum():.1%} of the land")
