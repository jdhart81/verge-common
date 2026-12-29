// The outlines of set cells in a grid, shared by the valley maker and the shown parts.
export const twice = (ring) => { let t = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; t += a[0] * b[1] - b[0] * a[1]; } return t; };
/** Rings around the cells where `set(index)` is true, holes and all, to be read by the even-odd rule. Units are cells. */
export function cellRings(set, nx, ny) {
  const at = (c, r) => c >= 0 && r >= 0 && c < nx && r < ny && set(r * nx + c), W = nx + 1, next = new Map();
  const edge = (a, b) => { const had = next.get(a); next.set(a, had === undefined ? b : [had, b]); };
  // The set cell is always on the right, so every ring closes and no edge is used twice.
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) if (set(r * nx + c)) {
    if (!at(c, r - 1)) edge(r * W + c, r * W + c + 1);
    if (!at(c + 1, r)) edge(r * W + c + 1, (r + 1) * W + c + 1);
    if (!at(c, r + 1)) edge((r + 1) * W + c + 1, (r + 1) * W + c);
    if (!at(c - 1, r)) edge((r + 1) * W + c, r * W + c);
  }
  const rings = [];
  while (next.size) {
    const start = next.keys().next().value, ring = [];
    let from = -1, here = start;
    do {
      ring.push(here);
      const to = next.get(here);
      let go = to;
      if (Array.isArray(to)) {
        // Two cells touch at a corner only: turn right, which keeps them apart.
        const dir = here - from, right = dir === 1 ? W : dir === W ? -1 : dir === -1 ? -W : 1;
        go = to.find((t) => t - here === right) ?? to[0];
        next.set(here, to.find((t) => t !== go));
      } else next.delete(here);
      from = here; here = go;
    } while (here !== start);
    rings.push(ring.map((k) => [k % W, Math.floor(k / W)]));
  }
  return rings;
}
/** The fewest points that stay within `within` of a closed ring. */
export function lighter(ring, within) {
  const half = ring.length >> 1, line = (from, to) => { const p = []; for (let i = from; i <= to; i++) p.push(ring[i % ring.length]); return p; };
  const run = (pts) => {
    const keep = new Uint8Array(pts.length), spans = [[0, pts.length - 1]]; keep[0] = keep[pts.length - 1] = 1;
    while (spans.length) {
      const [a, b] = spans.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, long = Math.hypot(dx, dy);
      let far = -1, most = within;
      for (let i = a + 1; i < b; i++) { const x = pts[i][0] - ax, y = pts[i][1] - ay, d = long ? Math.abs(x * dy - y * dx) / long : Math.hypot(x, y); if (d > most) { most = d; far = i; } }
      if (far > 0) { keep[far] = 1; spans.push([a, far], [far, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  return [...run(line(0, half)).slice(0, -1), ...run(line(half, ring.length)).slice(0, -1)];
}
