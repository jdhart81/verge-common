// How much of the kept ground works as one piece. A co-op that keeps 100 ha in one block and one
// that keeps 100 ha in twenty scattered pieces keep the same area and not the same thing. This
// reading gives the equivalent connected area of the co-op's reviewed core areas, first alone and
// then with its retained corridors: what the corridors do. Pure; the reading is the `connected`
// analysis (lib/woodland-spine-run.mjs), the card is in components/woodland-spine-panel.tsx.
// Invariants (tests in tests/connected-area.test.mjs):
//  CN1 it is the engine's own measure: connectedArea of dfm-core (Saura and Pascual-Hortal 2007;
//      Saura and others 2011). Nothing is scored here;
//  CN2 the kept ground is the reviewed layers' core areas and retained corridors, and nothing
//      else: no woodlot outline, consent, owner or note reaches the engine (LA3). Ground that
//      touches or overlaps is first made one piece, so no hectare is counted twice;
//  CN3 two pieces that do not touch are linked by the gap between them, through the engine's
//      kernel, when the gap is at most CONNECTED_LIMITS.reachM. Pieces farther apart are left
//      unlinked, which can only lower the answer; the result says how many pairs that was;
//  CN4 it is read twice: the core areas alone, and the core areas with the retained corridors.
//      The difference is what the corridors do. A corridor is counted as kept ground because the
//      layers are reviewed and every harvest plan is checked against them;
//  CN5 every member sees the same result: it is drawn from the reviewed layers and names no
//      woodlot. It changes nothing in the project;
//  CN6 structure only. It does not show that any plant or animal moves between pieces, and kept
//      is not the same as old.
import { area } from '@turf/area';
import { union } from '@turf/union';

export const CONNECTED_LIMITS = Object.freeze({ reachM: 3000, pieces: 400 });
const M_PER_DEG = 111194.93;
const r3 = (v) => Math.round(v * 1e3) / 1e3;
const isPoly = (f) => f?.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon');

/** CN2: touching or overlapping ground as single pieces: [{rings: outer rings in metres, areaHa}]. */
export function pieces(features) {
  const polys = (features ?? []).filter(isPoly);
  if (!polys.length) return [];
  const one = polys.length === 1 ? polys[0] : union({ type: 'FeatureCollection', features: polys.map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry })) });
  if (!one) return [];
  const parts = one.geometry.type === 'Polygon' ? [one.geometry.coordinates] : one.geometry.coordinates;
  const lat0 = parts[0][0][0][1], k = Math.cos((lat0 * Math.PI) / 180) * M_PER_DEG;
  return parts
    .map((rings) => ({
      areaHa: area({ type: 'Polygon', coordinates: rings }) / 1e4,
      outer: rings[0].map(([x, y]) => [x * k, y * M_PER_DEG]),
      at: rings[0][0],
    }))
    .filter((p) => p.areaHa > 0)
    // an order that does not depend on the order the layers were given in
    .sort((a, b) => b.areaHa - a.areaHa || a.at[0] - b.at[0] || a.at[1] - b.at[1]);
}

const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};
/** The gap between two outlines that do not touch: the least distance from a corner of one to an edge of the other. */
export function gapM(a, b) {
  let best = Infinity;
  for (const [p, q] of [[a, b], [b, a]])
    for (const pt of p) for (let i = 0; i + 1 < q.length; i += 1) { const d = segDist(pt, q[i], q[i + 1]); if (d < best) best = d; }
  return best;
}

/** CN2, CN3: what the engine is given for one set of ground, and how many pairs were left unlinked. */
export function connectedInput(features) {
  const ps = pieces(features);
  const links = []; let beyond = 0;
  const box = ps.map((p) => p.outer.reduce((m, [x, y]) => [Math.min(m[0], x), Math.min(m[1], y), Math.max(m[2], x), Math.max(m[3], y)], [Infinity, Infinity, -Infinity, -Infinity]));
  for (let i = 0; i < ps.length; i += 1)
    for (let j = i + 1; j < ps.length; j += 1) {
      const apart = Math.max(box[j][0] - box[i][2], box[i][0] - box[j][2], box[j][1] - box[i][3], box[i][1] - box[j][3], 0);
      const d = apart > CONNECTED_LIMITS.reachM ? Infinity : gapM(ps[i].outer, ps[j].outer);
      if (d <= CONNECTED_LIMITS.reachM) links.push({ from: `piece-${i + 1}`, to: `piece-${j + 1}`, distanceM: Math.round(d * 10) / 10 });
      else beyond += 1;
    }
  return { input: { patches: ps.map((p, i) => ({ id: `piece-${i + 1}`, areaHa: r3(p.areaHa) })), links }, beyond };
}

const fail = (reasons) => ({ status: 'incomplete', reasons: [].concat(reasons), warnings: [] });

/** CN1, CN4: the reading. `connectedArea` is the engine's. */
export function connectedReading(connectedArea, input) {
  const cores = (input.coreAreas ?? []).filter(isPoly), kept = [...cores, ...(input.retained ?? []).filter(isPoly)];
  if (!kept.length) return fail('No core area or retained corridor is in the reviewed layers yet.');
  const read = (features) => {
    const g = connectedInput(features);
    if (!g.input.patches.length) return null;
    if (g.input.patches.length > CONNECTED_LIMITS.pieces) return { status: 'incomplete', reasons: [`The kept ground is in more than ${CONNECTED_LIMITS.pieces} separate pieces.`] };
    return { ...connectedArea(g.input), beyond: g.beyond };
  };
  const all = read(kept);
  if (!all || all.status !== 'ok') return fail(all?.reasons ?? 'The connected area could not be read.');
  const alone = cores.length ? read(cores) : null;
  if (alone && alone.status !== 'ok') return fail(alone.reasons);
  const row = (r) => ({ pieces: r.summary.counted, areaHa: r.summary.areaHa, connectedHa: r.summary.ecaHa, connectedShare: r.summary.connectedShare, groups: r.summary.groups, largestGroupHa: r.summary.largestGroupHa, pairsBeyondReach: r.beyond });
  const a = alone ? row(alone) : null, b = row(all);
  return {
    status: 'ok',
    engine: all.engine,
    reasons: [],
    warnings: [
      ...(a ? [] : ['No core area is in the reviewed layers, so the corridors are read on their own.']),
      ...(b.pairsBeyondReach ? [`${b.pairsBeyondReach} ${b.pairsBeyondReach === 1 ? 'pair of pieces lies' : 'pairs of pieces lie'} more than ${CONNECTED_LIMITS.reachM / 1000} km apart and ${b.pairsBeyondReach === 1 ? 'was' : 'were'} left unlinked.`] : []),
    ],
    summary: {
      coresAlone: a,
      withCorridors: b,
      ...(a ? { change: { areaRatio: r3(b.areaHa / a.areaHa), connectedRatio: r3(b.connectedHa / a.connectedHa), connectedHa: r3(b.connectedHa - a.connectedHa) } } : {}),
      kernel: all.kernel,
      reachM: CONNECTED_LIMITS.reachM,
    },
    limitations: [
      ...all.limitations,
      'The kept ground is the reviewed core areas and retained corridors. A corridor is counted because the layers are reviewed and every harvest plan is checked against them; nothing here shows that it is protected in law.',
    ],
  };
}
