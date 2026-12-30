// How the parts of a path become one (docs/THREE_LAYERS.md). Pure; tests in tests/path-pieces.test.mjs.
// Everything is worked out on the device from shapes it already has. Invariants:
//  PC1 it is given only a person's own parts, parts neighbors agreed to show (OP7), and land the
//      national list says is managed for nature (AR4). It knows of no other part, and hints at none;
//  PC2 parts that touch along the path are one piece. Land beside the path joins nothing;
//  PC3 the next link is the shortest way along the path from the largest piece to another, in metres
//      of path. It is a stretch of the plan: it names no owner and shows no property line;
//  PC4 sizes and lengths come from a grid, and are said as "about".
const ACRE = 4046.8564224;
/** Rings of metres painted on a grid by the even-odd rule: 1 inside. */
export function painted(shapes, nx, ny, cx, cy = cx) {
  const out = new Uint8Array(nx * ny), rows = Array.from({ length: ny }, () => []);
  for (const r of shapes) for (let i = 0, j = r.length - 1; i < r.length; j = i, i++) {
    const [a, b] = r[i], [c, d] = r[j];
    if (b === d) continue;
    for (let row = Math.max(0, Math.ceil(Math.min(b, d) / cy - 0.5)); row < ny && (row + 0.5) * cy < Math.max(b, d); row++) rows[row].push(a + (((row + 0.5) * cy - b) / (d - b)) * (c - a));
  }
  rows.forEach((xs, row) => { xs.sort((p, q) => p - q); for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(xs[k] / cx - 0.5)); c < nx && (c + 0.5) * cx < xs[k + 1]; c++) out[row * nx + c] = 1; });
  return out;
}
export const LEAST_KEPT = 20;
/**
 * @param {{ width: number, height: number, path: number[][][], parts: number[][][][], kept?: number[][][], across?: number }} input shapes in metres; each part is its own list of rings
 * @returns {{ nx: number, ny: number, cell: number, on: Uint8Array, live: Uint8Array, pathAcres: number, partAcres: number, largest: { acres: number, parts: number, kept: boolean, cells: number[] } | null, link: { cells: number[], metres: number, to: 'part' | 'kept' } | null }}
 */
export function pathPieces({ width, height, path, parts, kept = [], across = 800 }) {
  const cell = Math.max(width, height) / across, nx = Math.max(1, Math.ceil(width / cell)), ny = Math.max(1, Math.ceil(height / cell)), on = painted(path, nx, ny, cell), live = new Uint8Array(nx * ny), whose = new Int32Array(nx * ny).fill(-1);
  const wild = kept.length ? painted(kept, nx, ny, cell) : null;
  let all = 0, added = 0;
  for (let i = 0; i < on.length; i++) if (on[i]) { all++; if (wild?.[i]) live[i] = 2; }
  parts.forEach((rings, p) => {
    const here = painted(rings, nx, ny, cell); let any = 0;
    for (let i = 0; i < on.length; i++) if (here[i] && on[i]) { if (live[i] !== 1) added++; live[i] = 1; whose[i] = p; any++; }
    if (any || !rings[0]?.length) return;
    // A part smaller than a cell still stands somewhere: on the nearest cell of the path
    const x = Math.floor(rings[0].reduce((t, q) => t + q[0], 0) / rings[0].length / cell), y = Math.floor(rings[0].reduce((t, q) => t + q[1], 0) / rings[0].length / cell);
    for (let r = 0; r < 4 && !any; r++) for (let v = -r; v <= r && !any; v++) for (let u = -r; u <= r && !any; u++) { const i = (y + v) * nx + x + u; if (x + u >= 0 && x + u < nx && y + v >= 0 && y + v < ny && on[i]) { live[i] = 1; whose[i] = p; any = 1; added++; } }
  });
  const beside = (i, f) => { const x = i % nx; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && x + u >= 0 && x + u < nx) { const j = i + v * nx + u; if (j >= 0 && j < on.length) f(j); } };
  const of = new Int32Array(nx * ny).fill(-1), groups = [], acre = (cell * cell) / ACRE;
  for (let i = 0; i < live.length; i++) if (live[i] && of[i] < 0) {
    const g = { cells: [i], people: new Set(), kept: 0 }; of[i] = groups.length;
    for (let q = 0; q < g.cells.length; q++) { const c = g.cells[q]; if (live[c] === 1) g.people.add(whose[c]); else g.kept++; beside(c, (j) => { if (live[j] && of[j] < 0) { of[j] = groups.length; g.cells.push(j); } }); }
    groups.push(g);
  }
  const mine = groups.filter((g) => g.people.size).sort((a, b) => b.people.size - a.people.size || b.cells.length - a.cells.length)[0];
  const out = { nx, ny, cell, on, live, pathAcres: all * acre, partAcres: added * acre, largest: null, link: null };
  if (!mine) return out;
  out.largest = { acres: mine.cells.length * acre, parts: mine.people.size, kept: mine.kept * acre >= 1, cells: mine.cells };
  // PC3: the nearest other piece worth reaching, along the path
  const from = new Int32Array(nx * ny).fill(-2), line = [...mine.cells];
  for (const c of line) from[c] = -1;
  for (let q = 0; q < line.length; q++) {
    let hit = -1;
    beside(line[q], (j) => { if (on[j] && from[j] === -2) { from[j] = line[q]; line.push(j); const g = groups[of[j]]; if (hit < 0 && g && (g.people.size || g.kept * acre >= LEAST_KEPT)) hit = j; } });
    if (hit < 0) continue;
    const cells = []; let metres = 0;
    for (let c = hit; from[c] >= 0; c = from[c]) { metres += Math.hypot((c % nx) - (from[c] % nx), Math.floor(c / nx) - Math.floor(from[c] / nx)) * cell; if (!live[c]) cells.push(c); }
    out.link = { cells, metres, to: groups[of[hit]].people.size ? 'part' : 'kept' };
    break;
  }
  return out;
}
const miles = (m) => (m < 400 ? `${Math.max(100, Math.round((m * 3.281) / 100) * 100)} feet` : `${(m / 1609.344).toFixed(1)} ${(m / 1609.344).toFixed(1) === '1.0' ? 'mile' : 'miles'}`);
/** PC3, PC4: the next link in words, or nothing. @param {ReturnType<typeof pathPieces>} p */
export function linkWords(p) {
  if (!p.link) return '';
  const what = p.largest.parts > 1 ? 'the largest piece' : 'it';
  return `In gold: about ${miles(p.link.metres)} of path would join ${what} to ${p.link.to === 'part' ? 'the next piece' : 'land already conserved'}.`;
}
