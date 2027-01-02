"""Streams and watersheds from flow directions (HydroSHEDS v2, one cell for each second of arc: about 30 m)."""
import math, os
import numpy as np, rasterio
from numba import njit
from rasterio.windows import Window

D8 = {1: (0, 1), 2: (1, 1), 4: (1, 0), 8: (1, -1), 16: (0, -1), 32: (-1, -1), 64: (-1, 0), 128: (-1, 1)}
DR = np.zeros(256, np.int64); DC = np.zeros(256, np.int64)
for k, (r, c) in D8.items(): DR[k], DC[k] = r, c
def window(tiles, box):
    """Flow directions of a box, from the 10 degree tiles it lies in."""
    px = 1 / 3600; c0, r0, c1, r1 = round(box[0] * 3600), round(box[3] * 3600), round(box[2] * 3600), round(box[1] * 3600); out = np.full((r0 - r1, c1 - c0), 255, np.uint8)
    for lat in range(math.floor(box[1] / 10) * 10, math.ceil(box[3] / 10) * 10, 10):
        for lon in range(math.floor(box[0] / 10) * 10, math.ceil(box[2] / 10) * 10, 10):
            p = f"{tiles}/{'n' if lat >= 0 else 's'}{abs(lat):02d}{'e' if lon >= 0 else 'w'}{abs(lon):03d}.tif"
            if not os.path.exists(p): continue
            x0, y0 = lon * 3600, (lat + 10) * 3600; a, b = max(c0, x0), min(c1, x0 + 36000); c, d = min(r0, y0), max(r1, y0 - 36000)
            if a < b and d < c:
                with rasterio.open(p) as s: out[r0 - c:r0 - d, a - c0:b - c0] = s.read(1, window=Window(a - x0, y0 - c, b - a, c - d))
    return out, (c0 * px, r0 * px, px)
@njit
def above(d, cell, DR, DC):
    """km2 above each cell, inside the window only."""
    H, W = d.shape; deg = np.zeros((H, W), np.int8); a = np.zeros((H, W), np.float64); st = np.empty(H * W, np.int64); top = 0
    for r in range(H):
        for c in range(W):
            a[r, c] = cell[r]
            if d[r, c] in (0, 255): continue
            x, y = r + DR[d[r, c]], c + DC[d[r, c]]
            if 0 <= x < H and 0 <= y < W: deg[x, y] += 1
    for r in range(H):
        for c in range(W):
            if deg[r, c] == 0: st[top] = r * W + c; top += 1
    while top:
        top -= 1; r, c = st[top] // W, st[top] % W
        if d[r, c] in (0, 255): continue
        x, y = r + DR[d[r, c]], c + DC[d[r, c]]
        if 0 <= x < H and 0 <= y < W:
            a[x, y] += a[r, c]; deg[x, y] -= 1
            if deg[x, y] == 0: st[top] = x * W + y; top += 1
    return a
def area(d, org):
    lat = org[1] - (np.arange(d.shape[0]) + .5) * org[2]; return above(d, (org[2] * 111.195) ** 2 * np.cos(np.radians(lat)), DR, DC)
@njit
def links(d, aca, mask, thr, DR, DC, inflow_order):
    """Strahler order of each stream cell, and the lines between joins."""
    H, W = d.shape; n = H * W
    s = np.zeros((H, W), np.bool_); ups = np.zeros((H, W), np.int16)
    for r in range(H):
        for c in range(W): s[r, c] = mask[r, c] and aca[r, c] >= thr
    for r in range(H):
        for c in range(W):
            if s[r, c]:
                a, b = r + DR[d[r, c]], c + DC[d[r, c]]
                if d[r, c] not in (0, 255) and 0 <= a < H and 0 <= b < W and s[a, b]: ups[a, b] += 1
    order = np.zeros((H, W), np.int16); best = np.zeros((H, W), np.int16); twice = np.zeros((H, W), np.int16); left = ups.copy()
    st = np.empty(n, np.int64); top = 0
    for r in range(H):
        for c in range(W):
            if s[r, c] and ups[r, c] == 0: st[top] = r * W + c; top += 1
    while top:
        top -= 1; r, c = st[top] // W, st[top] % W
        if ups[r, c] == 0: order[r, c] = inflow_order[r, c] if inflow_order[r, c] else 1
        else: order[r, c] = max(best[r, c] + (1 if twice[r, c] > 1 else 0), inflow_order[r, c])
        if d[r, c] in (0, 255): continue
        a, b = r + DR[d[r, c]], c + DC[d[r, c]]
        if 0 <= a < H and 0 <= b < W and s[a, b]:
            o = order[r, c]
            if o > best[a, b]: best[a, b] = o; twice[a, b] = 1
            elif o == best[a, b]: twice[a, b] += 1
            left[a, b] -= 1
            if left[a, b] == 0: st[top] = a * W + b; top += 1
    return s, ups, order

@njit
def upstream(d, outlets, stops, DR, DC):
    """Every cell whose water reaches one of `outlets`, without what comes in above `stops` (the last cell of a stream that is another landscape's)."""
    H, W = d.shape; m = np.zeros((H, W), np.bool_); no = np.zeros((H, W), np.bool_); st = np.empty(H * W, np.int64); top = 0
    for k in range(len(stops)):
        if stops[k, 0] >= 0: no[stops[k, 0], stops[k, 1]] = True
    for k in range(len(outlets)):
        r, c = outlets[k]
        if not m[r, c]: m[r, c] = True; st[top] = r * W + c; top += 1
    while top:
        top -= 1; r, c = st[top] // W, st[top] % W
        for i in range(-1, 2):
            for j in range(-1, 2):
                a, b = r + i, c + j
                if (i or j) and 0 <= a < H and 0 <= b < W and not m[a, b] and d[a, b] not in (0, 255) and DR[d[a, b]] == -i and DC[d[a, b]] == -j and not no[a, b]: m[a, b] = True; st[top] = a * W + b; top += 1
    return m
def trace(d, flow, mask, org, thr, infl):
    """The stream lines of a landscape: where `thr` km2 or more drains through a cell. `infl` holds the order of a stream that comes in."""
    H, W = d.shape; s, ups, order = links(d, flow, mask, thr, DR, DC, infl); lines = []; x0, y0, px = org
    for r, c in zip(*np.nonzero(s & (ups != 1))):
        pts = [(r, c)]; o = int(order[r, c]); a, b = r, c
        while d[a, b] not in (0, 255):
            a, b = a + DR[d[a, b]], b + DC[d[a, b]]
            if not (0 <= a < H and 0 <= b < W): break
            pts.append((a, b))
            if not s[a, b] or ups[a, b] != 1: break
        if len(pts) > 1: p = np.array(pts, float); lines.append((o, np.c_[x0 + (p[:, 1] + .5) * px, y0 - (p[:, 0] + .5) * px]))
    return lines
def smooth(p, turns=3):
    """A line of cells as a stream runs: each place drawn toward its neighbors. Both ends stay where they are."""
    for _ in range(turns):
        if len(p) > 2: p = np.r_[p[:1], (p[:-2] + 2 * p[1:-1] + p[2:]) / 4, p[-1:]]
    return p
