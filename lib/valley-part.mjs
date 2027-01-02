// "Pick your part": the valley plan where it crosses one piece of land, cut into pieces a person
// can tap (docs/PICK_YOUR_PART.md). Pure, and the same on every device. Invariants (tests in
// tests/valley-part.test.mjs):
//  PK1 every piece is ground that is in the plan and inside the outline, and every such cell is
//      in exactly one piece;
//  PK2 the same outline and plan give the same pieces, in the same order, everywhere (VP5);
//  PK3 what "joins up" means: the chosen pieces that touch each other reach at least two separate
//      places where the plan runs on past the outline (its ways out). A corner piece that touches
//      two edges of the land at one such place reaches one. Where there is only one way out,
//      reaching it is enough. It is about how ground is laid out, never about any animal;
//  PK4 the smallest part that joins up is offered only when it does join up (PK3);
//  PK5 sizes are counted from the cells, so they are "about", and no size comes from anywhere else.
import { cellRings, lighter } from './cell-rings.mjs';
import { packRing, planFrame, planRings } from './valley-plan.mjs';

/**
 * @typedef {{ id: number, a: number, b: number, cells: number[], next: number[], exit: number[], side: string }} Piece
 * @typedef {{ nx: number, nz: number, x0: number, z0: number, cell: number, own: Int16Array, cellM2: number, cellCount: number, toward: string | null, ways: string[], pieces: Piece[] }} ValleyPieces
 */
export const PICK_LIMITS = Object.freeze({ corners: 200, pieces: 60, cells: 160_000, pieceM2: 11_000, awayMetres: 91 });
export const ACRE_M2 = 4046.8564224;
export const SIDES = Object.freeze(['north', 'east', 'south', 'west']);

/** Which cells of a grid lie in the rings, by the even-odd rule. */
function fill(rings, { nx, nz, x0, z0, cell }) {
  const out = new Uint8Array(nx * nz), rows = Array.from({ length: nz }, () => []);
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    if (ay === by) continue;
    const low = Math.max(0, Math.ceil((Math.min(ay, by) - z0) / cell - 0.5)), high = Math.min(nz - 1, Math.floor((Math.max(ay, by) - z0) / cell - 0.5));
    for (let r = low; r <= high; r++) {
      const y = z0 + (r + 0.5) * cell;
      if (ay <= y === by <= y) continue;
      rows[r].push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
  }
  rows.forEach((xs, r) => {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let c = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)); c < nx && x0 + (c + 0.5) * cell < xs[k + 1]; c++) out[r * nx + c] = 1;
  });
  return out;
}

const openPlans = new WeakMap();
/** The plan's frame and rings, worked out once. */
export function openPlan(plan) {
  let ready = openPlans.get(plan);
  if (!ready) { const frame = planFrame(plan.box); ready = { frame, corridor: planRings(plan.corridor, frame) }; openPlans.set(plan, ready); }
  return ready;
}

/**
 * PK1, PK2: the pieces of the plan inside an outline (longitudes and latitudes, open or closed).
 * Null when the outline is not all inside the plan's box.
 * @param {number[][]} outline @param {import('./valley-plan.mjs').ValleyPlan} plan
 * @returns {ValleyPieces | null}
 */
export function valleyPieces(outline, plan) {
  const { frame, corridor } = openPlan(plan);
  const ring = outline.map(frame.toMetres);
  if (ring.length < 3 || ring.some(([x, y]) => !(x >= 0 && y >= 0 && x <= frame.width && y <= frame.height))) return null;
  let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
  for (const [x, y] of ring) { west = Math.min(west, x); east = Math.max(east, x); north = Math.min(north, y); south = Math.max(south, y); }
  let cell = 10;
  while (((east - west) / cell + 4) * ((south - north) / cell + 4) > PICK_LIMITS.cells) cell *= 2;
  const nx = Math.ceil((east - west) / cell) + 4, nz = Math.ceil((south - north) / cell) + 4;
  const grid = { nx, nz, x0: west - 2 * cell, z0: north - 2 * cell, cell };
  const inside = fill([ring], grid), planned = fill(corridor, grid), cells = [];
  for (let i = 0; i < inside.length; i++) if (inside[i] && planned[i]) cells.push(i);
  // One centre for about every 2.7 acres, more on large land, each moved to the middle of its ground
  const target = Math.max(PICK_LIMITS.pieceM2, (cells.length * cell * cell) / 30), apart = (1.33 * target) / (cell * cell);
  let centres = [];
  for (const i of cells) {
    const a = i % nx, b = (i - (i % nx)) / nx;
    if (centres.length < PICK_LIMITS.pieces && centres.every((s) => (s.a - a) * (s.a - a) + (s.b - b) * (s.b - b) > apart)) centres.push({ a, b });
  }
  const nearest = (i) => {
    const a = i % nx, b = (i - a) / nx;
    let best = 0, least = Infinity;
    for (let k = 0; k < centres.length; k++) { const s = centres[k], d = (s.a - a) * (s.a - a) + (s.b - b) * (s.b - b); if (d < least) { least = d; best = k; } }
    return best;
  };
  for (let round = 0; round < 6; round++) {
    const sums = centres.map(() => [0, 0, 0]);
    for (const i of cells) { const s = sums[nearest(i)]; s[0] += i % nx; s[1] += (i - (i % nx)) / nx; s[2]++; }
    centres = sums.filter((s) => s[2]).map((s) => ({ a: s[0] / s[2], b: s[1] / s[2] }));
  }
  const own = new Int16Array(nx * nz).fill(-1);
  const pieces = centres.map((s) => ({ a: s.a, b: s.b, cells: [], next: new Set(), exit: new Set() }));
  for (const i of cells) { own[i] = nearest(i); pieces[own[i]].cells.push(i); }
  const sideOf = (i) => {
    const a = i % nx, u = (a - nx / 2) / nx, v = ((i - a) / nx - nz / 2) / nz;
    return Math.abs(u) > Math.abs(v) ? (u > 0 ? 'east' : 'west') : v > 0 ? 'south' : 'north';
  };
  const edge = new Set();
  for (const i of cells) for (const j of [i + 1, i - 1, i + nx, i - nx]) {
    if (own[j] >= 0 && own[j] !== own[i]) pieces[own[i]].next.add(own[j]);
    if (!inside[j] && planned[j]) edge.add(i);
  }
  // PK3: edge cells that touch each other are one way out, named after the side its middle is on
  const ways = [];
  for (const start of edge) {
    const wait = [start], group = [];
    edge.delete(start);
    while (wait.length) {
      const i = wait.pop();
      group.push(i);
      for (const dz of [-nx, 0, nx]) for (const dx of [-1, 0, 1]) if (edge.delete(i + dz + dx)) wait.push(i + dz + dx);
    }
    if (group.length < 2) continue;
    let a = 0, b = 0;
    for (const i of group) { a += i % nx; b += (i - (i % nx)) / nx; pieces[own[i]].exit.add(ways.length); }
    ways.push(sideOf(Math.round(b / group.length) * nx + Math.round(a / group.length)));
  }
  let toward = null;
  if (!cells.length) {
    const x = (west + east) / 2, y = (north + south) / 2;
    let least = Infinity;
    for (const r of corridor) for (const [px, py] of r) {
      const dx = px - x, dy = py - y, d = dx * dx + dy * dy;
      if (d < least) { least = d; toward = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north'; }
    }
  }
  return {
    ...grid, own, cellM2: cell * cell, cellCount: cells.length, toward, ways,
    pieces: pieces.map((p, id) => ({ id, a: p.a, b: p.b, cells: p.cells, next: [...p.next].sort((m, n) => m - n), exit: [...p.exit].sort((m, n) => m - n), side: sideOf(Math.round(p.b) * nx + Math.round(p.a)) })),
  };
}

const chosen = (land, picks) => { const on = new Set(picks); return land.pieces.filter((p) => on.has(p.id)); };
/** PK5 */
export const partM2 = (land, picks) => chosen(land, picks).reduce((t, p) => t + p.cells.length, 0) * land.cellM2;
export const landM2 = (land) => land.cellCount * land.cellM2;
export const acresOf = (squareMetres) => squareMetres / ACRE_M2;
export const acresWords = (squareMetres) => {
  const acres = acresOf(squareMetres);
  const n = acres < 10 ? Math.round(acres * 10) / 10 : Math.round(acres);
  return n.toLocaleString('en-US');
};
/** WM8: land outside the United States is measured in hectares. @param {{ slug: string } | null | undefined} plan */
export const inHectares = (plan) => /^living-\d{13}$/.test(plan?.slug ?? '');
/** The same size in the unit people use there, and that unit's name. */
export const sizeWords = (squareMetres, hectares = false) => acresWords(hectares ? (squareMetres / 10_000) * ACRE_M2 : squareMetres);
export const unitWords = (hectares = false) => (hectares ? 'hectares' : 'acres');
export const sidesWords = (sides) => (sides.length < 2 ? sides.join('') : `${sides.slice(0, -1).join(', ')} and ${sides.at(-1)}`);
const sidesOf = (land, ways) => SIDES.filter((s) => ways.some((w) => land.ways[w] === s));
/** The sides where the plan runs on past the land. */
export const landSides = (land) => SIDES.filter((s) => land.ways.includes(s));

/** PK3 */
export function joinsUp(land, picks) {
  const on = new Set(picks), seen = new Set();
  let best = [];
  for (const start of land.pieces) {
    if (!on.has(start.id) || seen.has(start.id)) continue;
    const wait = [start], out = new Set();
    seen.add(start.id);
    while (wait.length) {
      const p = wait.pop();
      for (const w of p.exit) out.add(w);
      for (const n of p.next) if (on.has(n) && !seen.has(n)) { seen.add(n); wait.push(land.pieces[n]); }
    }
    if (out.size > best.length) best = [...out];
  }
  const rest = land.ways.map((_, w) => w).filter((w) => !best.includes(w));
  return { sides: sidesOf(land, best), all: landSides(land), missing: sidesOf(land, rest), ok: on.size > 0 && best.length >= Math.min(2, land.ways.length) };
}

/** One piece to begin with: where the plan comes onto the land. */
export function startSmall(land) {
  if (!land.pieces.length) return [];
  return [land.pieces.reduce((m, p) => (p.exit.length > m.exit.length || (p.exit.length === m.exit.length && p.cells.length > m.cells.length) ? p : m)).id];
}

/** PK4: the fewest acres that join two ways out, or null. */
export function smallestThatJoins(land) {
  if (land.ways.length < 2) return null;
  let best = null;
  for (const from of land.pieces) {
    if (!from.exit.length) continue;
    const cost = land.pieces.map(() => Infinity), back = [], left = new Set(cost.keys());
    cost[from.id] = from.cells.length;
    while (left.size) {
      let u = -1;
      for (const k of left) if (u < 0 || cost[k] < cost[u]) u = k;
      left.delete(u);
      if (cost[u] === Infinity) break;
      for (const v of land.pieces[u].next) { const c = cost[u] + land.pieces[v].cells.length; if (c < cost[v]) { cost[v] = c; back[v] = u; } }
    }
    for (const to of land.pieces) {
      if (cost[to.id] === Infinity || (best && cost[to.id] >= best.cost)) continue;
      const path = [to.id];
      while (path[0] !== from.id) path.unshift(back[path[0]]);
      if (joinsUp(land, path).ok) best = { cost: cost[to.id], path };
    }
  }
  return best ? best.path.sort((a, b) => a - b) : null;
}

/** The pieces with no ground within `metres` of a place (longitude, latitude). */
export function awayFrom(land, place, plan, metres = PICK_LIMITS.awayMetres) {
  const [x, y] = openPlan(plan).frame.toMetres(place), far = metres * metres;
  return land.pieces.filter((p) => p.cells.every((i) => {
    const a = i % land.nx, dx = land.x0 + (a + 0.5) * land.cell - x, dy = land.z0 + ((i - a) / land.nx + 0.5) * land.cell - y;
    return dx * dx + dy * dy >= far;
  })).map((p) => p.id);
}
export const onSide = (land, side) => land.pieces.filter((p) => p.side === side).map((p) => p.id);

/** The piece at a place in metres, or -1. */
export function pieceAt(land, x, y) {
  const a = Math.floor((x - land.x0) / land.cell), b = Math.floor((y - land.z0) / land.cell);
  return a < 0 || b < 0 || a >= land.nx || b >= land.nz ? -1 : land.own[b * land.nx + a];
}
/** Sent with a choice, so the server refuses one made on different pieces (PK2). */
export const piecesMark = (land) => `${land.cell}/${land.cellCount}/${land.pieces.length}`;
/** The chosen pieces as packed rings of the plan (OP7 in lib/open-part.mjs). */
export function partShape(land, picks, plan) {
  const on = new Set(picks), { frame } = openPlan(plan);
  return cellRings((i) => land.own[i] >= 0 && on.has(land.own[i]), land.nx, land.nz).filter((r) => r.length > 3).map((r) => packRing(lighter(r, 0.6).map(([x, y]) => frame.toLonLat([land.x0 + x * land.cell, land.z0 + y * land.cell])), plan.box));
}
