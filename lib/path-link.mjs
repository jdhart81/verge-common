// How a place joins the path (docs/FRONT_DOOR.md, AD5): the shortest way from it to the planned path
// of its landscape. Worked out on the person's own device, and shown to nobody else. Pure.
import { planFrame, planHolds, planRings } from './valley-plan.mjs';

const FOOT = 0.3048, MILE = 1609.344;
/** @returns {{ metres: number, to: [number, number] } | null} null when the place lies outside the landscape */
export function linkToPath(plan, place) {
  if (!plan || !planHolds(plan, place)) return null;
  const frame = planFrame(plan.box), [x, y] = frame.toMetres(place); let inside = false, least = Infinity, to = [x, y];
  for (const ring of planRings(plan.corridor, frame))
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i], dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy;
      if (ay > y !== by > y && x < (dx * (y - ay)) / dy + ax) inside = !inside;
      const t = long ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long)) : 0, px = ax + t * dx, py = ay + t * dy, d = (px - x) ** 2 + (py - y) ** 2;
      if (d < least) { least = d; to = [px, py]; }
    }
  if (!Number.isFinite(least)) return null;
  return inside ? { metres: 0, to: [place[0], place[1]] } : { metres: Math.sqrt(least), to: frame.toLonLat(to) };
}
/** The distance as people say it. */
export function farWords(metres) {
  const feet = metres / FOOT, miles = metres / MILE;
  if (feet < 1000) return `about ${Math.max(50, Math.round(feet / 50) * 50)} feet`;
  if (miles < 0.95) { const q = Math.max(1, Math.round(miles * 4)); return ['', 'about a quarter mile', 'about half a mile', 'about three quarters of a mile', 'about a mile'][q]; }
  const r = Math.round(miles * 2) / 2;
  return `about ${r} ${r === 1 ? 'mile' : 'miles'}`;
}
