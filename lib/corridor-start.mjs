// "Draw our corridor": a first corridor for the co-op, from the woods members already added, for a
// steward who has never used a mapping tool. The DFM engine draws and checks it; another steward
// reviews it. Pure; the screen is components/corridor-guide.tsx.
// Invariants (tests in tests/corridor-start.test.mjs; see docs/WOODLAND.md):
//  CG1 only woods in this corridor project, with an outline that is drawn and not rejected, whose
//      owner has not said no. The steward picks which; at least two;
//  CG2 the width is the published DFM standard for temperate forest, 115 m for links, and only
//      when the steward says the woods are temperate forest. Anywhere else the steward gives a
//      width and who set it. No width is ever filled in without its source;
//  CG3 the heart of each woods is a circle around its most inland point, at most a quarter of the
//      woods and never past its edge. It is a circle on purpose: every member receives the
//      co-op's corridor, and a smaller copy of an outline would give away land its owner chose
//      not to show (SL5). No heart or link carries the name of anyone's land;
//  CG4 a heart is entered as a candidate to grow old, never as old growth;
//  CG5 the links are the fewest and shortest that join every heart: one line fewer than there are
//      hearts, no loops. They go around land whose owner said no (RR1 to RR3 in
//      lib/corridor-reroute.mjs), or there is no drawing. They
//      are straight suggestions: the words say to walk them;
//  CG6 the corridors are the engine's own draft and the check is the engine's own check. The
//      words give the share on members' woods and the length across other land, measured from
//      the drawing, and say that nobody there has been asked;
//  CG7 it never replaces a map made another way: it is offered when the project has no map yet,
//      or when the last map came from here;
//  CG8 roads and open water are not known here. The drawing can be sent only when the steward
//      says none crosses a link. Otherwise it opens in the map tools, where they are added;
//  CG9 drawing commits nobody and saves nothing. Sending puts it before another steward (the
//      usual save_woodland_layers), with notes that say how it was made and what it does not claim.
import { area } from '@turf/area';
import { intersect } from '@turf/intersect';
import { union } from '@turf/union';
import { declinedLand, rerouteAround } from './corridor-reroute.mjs';
import { drawnRing } from './shared-land.mjs';
import { emptyLayers, mergeSpineDraft } from './woodland-editor.mjs';
import { woodlandCheckInput } from './woodland-input.mjs';

export const STANDARD_WIDTH = Object.freeze({
  widthM: 115,
  source: 'DFM standard corridor widths, temperate forest, version 1 (24 December 2026): 115 m for links, a floor.',
  url: 'https://github.com/jdhart81/hdfm-framework/blob/main/docs/CORRIDOR_WIDTHS.md',
});
export const HEART_SHARE = 0.25;
export const MAX_WOODS = 40;
export const START_LIMIT =
  'A first drawing to talk over, not a design. The lines are straight; walk them and move them. A corridor this wide is mostly edge. It shows which woods are joined on the ground, and makes no claim about wildlife movement.';
const CORE_ID = 'start-core-', LINK_ID = 'start-link-';
const M_PER_DEG = 111_320;

const collection = (features) => ({ type: 'FeatureCollection', features });
const feature = (geometry, properties = {}) => ({ type: 'Feature', properties, geometry });
const polygon = (ring) => feature({ type: 'Polygon', coordinates: [ring] });
const merged = (features) => (features.length < 2 ? (features[0] ?? null) : union(collection(features)));
const r7 = (v) => Math.round(v * 1e7) / 1e7;

/** CG1: the woods that can be joined, and how many more are waiting for an outline. */
export function woodsToJoin(view, projectId) {
  const woods = [];
  let undrawn = 0, declined = 0;
  for (const parcel of view?.parcels ?? []) {
    if (parcel?.projectId !== projectId || parcel.status === 'withdrawn') continue;
    const consent = parcel.consents?.at(-1);
    if (consent?.status === 'declined' || (consent?.status === 'revoked' && consent.revokedBy === parcel.createdBy)) { declined += 1; continue; }
    const ring = drawnRing(parcel);
    if (!ring || !ring.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1])) || !(area(polygon(ring)) > 0)) { undrawn += 1; continue; }
    woods.push({ id: parcel.id, name: parcel.name ?? 'Woods', ring, areaHa: area(polygon(ring)) / 10_000 });
  }
  return { woods, undrawn, declined };
}

/** CG7: whether this path may offer a drawing for the project. */
export function mayStart(versions) {
  const list = versions ?? [];
  if (list.some((v) => v.status === 'submitted')) return false;
  const last = list.filter((v) => v.status === 'reviewed').at(-1) ?? list.at(-1);
  if (!last) return true;
  const cores = last.layers?.coreAreas ?? [];
  return cores.length > 0 && cores.every((f) => String(f.properties?.dfm_id ?? '').startsWith(CORE_ID));
}

const plane = ([lon0, lat0]) => {
  const k = Math.cos((lat0 * Math.PI) / 180) * M_PER_DEG;
  return { to: ([lon, lat]) => [(lon - lon0) * k, (lat - lat0) * M_PER_DEG], from: ([x, y]) => [r7(lon0 + x / k), r7(lat0 + y / M_PER_DEG)] };
};
const edgeDistance = ([x, y], ring) => {
  let least = Infinity, within = false;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within ? least : -least;
};

/** CG3: the most inland point of a ring in metres, by a grid made finer around the best point. */
function inland(ring) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best = { at: [(x0 + x1) / 2, (y0 + y1) / 2], d: -Infinity };
  for (let round = 0; round < 6; round += 1) {
    const sx = (x1 - x0) / 24, sy = (y1 - y0) / 24;
    for (let i = 0; i <= 24; i += 1)
      for (let j = 0; j <= 24; j += 1) {
        const at = [x0 + i * sx, y0 + j * sy], d = edgeDistance(at, ring);
        if (d > best.d) best = { at, d };
      }
    [x0, x1, y0, y1] = [best.at[0] - 2 * sx, best.at[0] + 2 * sx, best.at[1] - 2 * sy, best.at[1] + 2 * sy];
  }
  return best;
}

function heart(ring) {
  const flat = plane(ring[0]);
  const metres = ring.map(flat.to);
  const { at, d } = inland(metres);
  if (!(d > 1)) return null;
  const r = Math.min(d * 0.98, Math.sqrt((HEART_SHARE * area(polygon(ring))) / Math.PI));
  const circle = Array.from({ length: 32 }, (_, i) => flat.from([at[0] + r * Math.cos((i * Math.PI) / 16), at[1] + r * Math.sin((i * Math.PI) / 16)]));
  return { centre: flat.from(at), r, ring: [...circle, circle[0]] };
}

/** CG5: the shortest set of joins that reaches every heart (Prim). Pairs of indexes. */
export function shortestJoins(hearts) {
  if (!hearts.length) return [];
  const { to } = plane(hearts[0].centre), at = hearts.map((h) => to(h.centre));
  const gap = (i, j) => Math.max(0, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) - hearts[i].r - hearts[j].r);
  const joined = [0], joins = [];
  while (joined.length < hearts.length) {
    let best = null;
    for (const i of joined)
      for (let j = 0; j < hearts.length; j += 1)
        if (!joined.includes(j) && (!best || gap(i, j) < best.d)) best = { i, j, d: gap(i, j) };
    joined.push(best.j);
    joins.push([best.i, best.j]);
  }
  return joins;
}

/** CG2: the width settings, or the reason there are none. */
export function widthSettings({ temperate, widthM, source } = {}) {
  if (temperate === true) return { params: { minWidthM: STANDARD_WIDTH.widthM, minWidthSource: STANDARD_WIDTH.source, roadWidthM: 6 } };
  if (temperate !== false) return { problem: 'Say whether these woods are temperate forest.' };
  const width = Number(widthM), who = String(source ?? '').trim();
  if (!(width >= 10 && width <= 2000)) return { problem: 'Give a width between 10 and 2,000 meters.' };
  if (!who) return { problem: 'Say who set that width, such as your forester or a published guide.' };
  return { params: { minWidthM: width, minWidthSource: who.slice(0, 300), roadWidthM: 6 } };
}

const inMetres = (line) => {
  const { to } = plane(line[0]), p = line.map(to);
  return p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
};
/** CG6: metres of a line outside every ring, sampled every 5 m or finer. */
function metresOutside(line, rings) {
  const { to } = plane(line[0]), points = line.map(to), shapes = rings.map((ring) => ring.map(to));
  let out = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b] = [points[i], points[i + 1]], length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(length / 5));
    for (let k = 0; k < n; k += 1) {
      const t = (k + 0.5) / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (!shapes.some((ring) => edgeDistance(p, ring) >= 0)) out += length / n;
    }
  }
  return out;
}

/**
 * CG1 to CG6: the first drawing. `core` is the DFM engine module (loaded by the screen when asked).
 * Returns { ok: false, problem } or { ok: true, layers, params, check, facts }.
 * @param {any} view @param {string} projectId @param {string[]} picked
 * @param {{ temperate?: boolean, widthM?: unknown, source?: unknown }} width @param {any} core
 */
export function firstCorridor(view, projectId, picked, width, core) {
  const no = (problem) => ({ ok: false, problem });
  const woods = woodsToJoin(view, projectId).woods.filter((w) => picked.includes(w.id));
  if (woods.length < 2) return no('Pick at least two woods to join.');
  if (woods.length > MAX_WOODS) return no(`Pick at most ${MAX_WOODS} woods at once.`);
  const { params, problem } = widthSettings(width);
  if (!params) return no(problem);
  const hearts = woods.map((w) => heart(w.ring));
  if (hearts.some((h) => !h)) return no('One of these outlines is too thin to draw in. Leave it out, or draw it again.');

  const layers = emptyLayers();
  layers.coreAreas = hearts.map((h, i) => feature({ type: 'Polygon', coordinates: [h.ring] }, { dfm_id: `${CORE_ID}${i + 1}`, name: `Heart ${i + 1}`, core_class: 'old-growth-candidate' }));   // CG3, CG4
  const links = shortestJoins(hearts).map(([a, b], i) =>
    feature({ type: 'LineString', coordinates: [hearts[a].centre, hearts[b].centre] }, { dfm_id: `${LINK_ID}${i + 1}`, name: `Link ${i + 1}`, kind: 'planned' }));
  let next = links.length;
  const around = rerouteAround({ streams: [], connectors: links }, declinedLand(view, projectId), { params, newId: () => `${LINK_ID}${++next}` });
  if (around.gaps.length || around.removed) return no('Land whose owner said no lies too close to one of these woods to go around it. Leave those woods out, or draw it in the map tools.');
  layers.connectors = around.connectors;

  const draft = core.deriveSpine({ streams: [], connectors: layers.connectors, water: [], params });
  if (draft.status !== 'ok') return no(draft.reasons.join(' ') || 'These woods could not be joined.');
  layers.retained = mergeSpineDraft([], draft.features, layers.connectors);
  const check = core.checkConnectivitySync(woodlandCheckInput(layers, [], [], params));

  const all = merged(woods.map((w) => polygon(w.ring)));
  const kept = merged([...layers.retained, ...layers.coreAreas]);
  const inside = kept && all ? intersect(collection([kept, all])) : null;
  const woodsM2 = area(all);
  const lines = layers.connectors.map((f) => f.geometry.coordinates);
  return {
    ok: true, layers, params, check,
    facts: {
      woods: woods.length,
      links: links.length,
      detours: around.detours,
      woodsHa: woodsM2 / 10_000,
      keptShare: inside ? area(inside) / woodsM2 : 0,
      linkM: lines.reduce((sum, line) => sum + inMetres(line), 0),
      outsideM: lines.reduce((sum, line) => sum + metresOutside(line, woods.map((w) => w.ring)), 0),
    },
  };
}

const metresWords = (m) => (m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);
/** CG5, CG6: what the drawing shows, in plain words. */
export function corridorWords({ check, facts, params }) {
  const joined = check.status === 'pass' && (check.linkedAfter?.length ?? 0) === (facts.woods * (facts.woods - 1)) / 2;
  const share = Math.round(facts.keptShare * 100);
  return {
    joined,
    lines: [
      joined ? `All ${facts.woods} woods are joined.` : 'These woods are not all joined yet.',
      `The corridor is at least ${params.minWidthM} m (about ${Math.round((params.minWidthM * 3.2808) / 10) * 10} ft) wide everywhere.`,
      `It covers about ${share}% of these woods. Inside it the tall trees that make the canopy would be left to grow old.`,
      ...(share > 30 ? ['That is more than the 20 to 30% a finished network aims for. Narrower would break the width above, so talk it over with the owners.'] : []),
      facts.outsideM >= 10
        ? `About ${metresWords(facts.outsideM)} of it crosses land that is not one of these woods. Nobody there has been asked.`
        : 'It stays on these woods from one end to the other.',
      ...(facts.detours ? ['It goes around land whose owner said no.'] : []),
    ],
    reasons: check.reasons ?? [],
  };
}

/** CG9: the notes the reviewing steward reads. */
export function startNotes({ facts }, extra = '') {
  return [
    String(extra ?? '').trim() && `From the steward: ${String(extra).trim()}`,
    `First drawing, made with "Draw our corridor" from ${facts.woods} members’ woods.`,
    'Each heart is a circle inside one woods, entered as a candidate to grow old, not as old growth.',
    'The links are straight lines, not walked unless noted here. The steward says no public road, river or lake crosses them.',
    START_LIMIT,
  ].filter(Boolean).join(' ').slice(0, 1500);
}
