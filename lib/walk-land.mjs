// Drawing land by walking its edge. Pure: position fixes in, corners out. The phone apps hold the
// same rules (ios/VergeCommon/LandWalk.swift, core/LandWalk.kt) and share
// ios/CoreTests/Fixtures/land-walk.json with this file. Invariants (tests in tests/walk-land.test.mjs):
//  WK1 a fix is kept only when the device says it is good to `accuracyMetres` or better, it is at
//      least `stepMetres` from the last one kept, and it is not a jump nobody walks (faster than
//      `jumpMetresPerSecond`). So standing still adds nothing and a stray fix draws no spike;
//  WK2 the outline is the kept path with corners that sit within `looseMetres` of a straight line
//      left out. If more than `maxCorners` remain the tolerance doubles until they fit, so a long
//      walk is always an outline the server accepts;
//  WK3 the end of a walk that comes back within `closeMetres` of its start is joined to the start,
//      not drawn as a second corner beside it;
//  WK4 fixes stay in memory while the walk is on. They are never stored or sent: only the outline
//      the person sees and saves leaves the device.
import content from '../content/land-map.json' with { type: 'json' };

export const WALK = Object.freeze(content.walk);
const M_PER_DEG = 111_195;

/** Metres between two [lon, lat] points, near enough for a field. */
export function metresBetween([ax, ay], [bx, by]) {
  return Math.hypot((bx - ax) * M_PER_DEG * Math.cos((((ay + by) / 2) * Math.PI) / 180), (by - ay) * M_PER_DEG);
}

/** WK1: the kept path after one more fix { lon, lat, accuracy, at }. Returns the same array when it is not kept. */
export function withFix(path, fix) {
  if (![fix?.lon, fix?.lat, fix?.accuracy, fix?.at].every(Number.isFinite)) return path;
  if (fix.accuracy < 0 || fix.accuracy > WALK.accuracyMetres || path.length >= WALK.maxFixes) return path;
  const last = path.at(-1);
  if (last) {
    const metres = metresBetween([last.lon, last.lat], [fix.lon, fix.lat]);
    if (metres < WALK.stepMetres || metres > WALK.jumpMetresPerSecond * Math.max(0, fix.at - last.at) / 1000) return path;
  }
  return [...path, { lon: fix.lon, lat: fix.lat, at: fix.at }];
}

/** Metres from p to the segment a to b. */
function offLine(p, a, b) {
  const kx = M_PER_DEG * Math.cos((a[1] * Math.PI) / 180);
  const [px, py, bx, by] = [(p[0] - a[0]) * kx, (p[1] - a[1]) * M_PER_DEG, (b[0] - a[0]) * kx, (b[1] - a[1]) * M_PER_DEG];
  const length = bx * bx + by * by;
  const t = length ? Math.max(0, Math.min(1, (px * bx + py * by) / length)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}
/** Douglas-Peucker on an open line, without recursion. */
function thinned(points, metres) {
  const keep = new Set([0, points.length - 1]), todo = [[0, points.length - 1]];
  while (todo.length) {
    const [from, to] = todo.pop();
    let far = metres, at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const off = offLine(points[i], points[from], points[to]);
      if (off > far) { far = off; at = i; }
    }
    if (at >= 0) { keep.add(at); todo.push([from, at], [at, to]); }
  }
  return points.filter((_, i) => keep.has(i));
}
/** About 10 cm. Halves round away from zero, as on the phones. */
const fixed = (n) => (Math.sign(n) * Math.round(Math.abs(n) * 1e6)) / 1e6;

/** WK2, WK3: the corners of a walk, without the closing point. */
export function walkedCorners(path) {
  const points = path.map((f) => [f.lon, f.lat]);
  while (points.length > 3 && metresBetween(points[0], points.at(-1)) <= WALK.closeMetres) points.pop();
  if (points.length < 3) return points.map((p) => p.map(fixed));
  // close it for thinning, so the last side is thinned like the others
  const start = points[0];
  let far = 0;
  points.forEach((p, i) => { if (metresBetween(start, p) > metresBetween(start, points[far])) far = i; });
  let corners = points;
  for (let metres = WALK.looseMetres; ; metres *= 2) {
    const out = thinned(points.slice(0, far + 1), metres), back = thinned([...points.slice(far), start], metres);
    corners = [...out, ...back.slice(1, -1)];
    if (corners.length <= WALK.maxCorners) break;
  }
  return corners.map((p) => p.map(fixed)).filter((p, i, all) => i === all.findIndex((q) => q[0] === p[0] && q[1] === p[1]));
}
/** The places along a walked line, thinned like an outline (WK2) but never joined at its ends. */
export function walkedLine(path) {
  const points = path.map((f) => [f.lon, f.lat]);
  if (points.length < 2) return points.map((p) => p.map(fixed));
  let line = points;
  for (let metres = WALK.looseMetres; ; metres *= 2) {
    line = thinned(points, metres);
    if (line.length <= WALK.maxCorners) break;
  }
  return line.map((p) => p.map(fixed));
}
/** How far the person has walked, in metres. */
export const walkedMetres = (path) => path.reduce((n, f, i) => (i ? n + metresBetween([path[i - 1].lon, path[i - 1].lat], [f.lon, f.lat]) : 0), 0);
