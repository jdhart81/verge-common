// Woods in "Plan my land": ready corridor sketches for a woodlot, from the DFM engine.
// Invariants (tests in tests/woodlot-options.test.mjs; see docs/FIELD_DESIGN.md):
//  WO1 the corridor is the DFM engine's own draft (dfm-core deriveSpine, a 'planned' link), clipped
//      to the owner's outline. Its share of the woods is measured from that geometry, not estimated;
//  WO2 two ready sketches, along the length of the woods and across the middle, each with width
//      steps of 5 m. The width is the owner's own choice and is recorded as such, never as a
//      reviewed minimum;
//  WO3 the words say what the corridor is (crown trees never cut) and carry the standing limit:
//      structural connectivity only;
//  WO4 a sketch is geometry: no carbon, money or verdict, and it is labelled derived;
//  WO5 it is worked out in the browser from the owner's own outline. Nothing is sent anywhere.
import { deriveSpine } from '@viridis/dfm-core';
import { area } from '@turf/area';
import { intersect } from '@turf/intersect';
import { landOnNetwork } from './woodlot-network.mjs';
const featureCollection = (features) => ({ type: 'FeatureCollection', features });
const polygon = (rings) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings } });

export const WIDTH_STEP_M = 5;
export const MIN_WIDTH_M = 15;
export const MAX_SHARE = 0.5;
export const WIDTH_SOURCE = 'Set by the landowner in a planning sketch; not a reviewed minimum width.';
export const WOODS_CHOICE = Object.freeze({ id: 'woods', label: 'Woods', hint: 'Trees already growing' });
export const CORRIDOR_NOTE = 'Inside the corridor the crown trees, the tall trees that make the canopy, are never cut, so it can grow old. This is a planning sketch: structural connectivity only, not a claim about wildlife movement, and no carbon, money or verdict.';
const TITLES = {
  along: ['A corridor along the length of your woods', 'One band of trees left to grow old, running the long way so it can meet a neighbor’s woods at either end.'],
  across: ['A corridor across the middle', 'One band of trees left to grow old, running the short way across your woods.'],
};

const closedRing = (ring) => (ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring : [...ring, ring[0]]);

// The long axis of the outline, in metres around its middle.
function axes(ring) {
  const pts = ring.slice(0, -1);
  const lon0 = pts.reduce((s, p) => s + p[0], 0) / pts.length, lat0 = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180), m = 111320;
  const xy = pts.map(([lon, lat]) => [(lon - lon0) * m * k, (lat - lat0) * m]);
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of xy) { sxx += x * x; syy += y * y; sxy += x * y; }
  const angle = Math.atan2(2 * sxy, sxx - syy) / 2;
  const reach = 2 * Math.max(...xy.map(([x, y]) => Math.hypot(x, y)));
  const line = (a) => [-1, 1].map((t) => [lon0 + (t * reach * Math.cos(a)) / (m * k), lat0 + (t * reach * Math.sin(a)) / m]);
  return { along: line(angle), across: line(angle + Math.PI / 2) };
}

/** WO1: the engine's corridor for one line and width, clipped to the woods. Null when the engine refuses. */
function corridor(woods, line, widthM) {
  const draft = deriveSpine({
    connectors: [{ type: 'Feature', properties: { dfm_id: 'sketch', kind: 'planned' }, geometry: { type: 'LineString', coordinates: line } }],
    params: { minWidthM: MIN_WIDTH_M - WIDTH_STEP_M, minWidthSource: WIDTH_SOURCE, connectorWidthM: widthM, connectorWidthSource: WIDTH_SOURCE },
  });
  if (draft.status !== 'ok' || !draft.features.length) return null;
  const inside = intersect(featureCollection([woods, draft.features[0]]));
  return inside ? { geometry: inside.geometry, engine: draft.engine } : null;
}

/**
 * WO1, WO2: the ready sketches for a woodlot. `outline` is the owner's boundary ring in longitude
 * and latitude. Returns { areaHa, options: [{ id, title, summary, steps: [{ widthM, share, overlay }], start }] }.
 * @param {unknown} outline
 * @param {{ mapped: boolean, features: object[] } | null} [network] the co-op's mapped network (ON1)
 */
export function woodlotOptions(outline, network = null) {
  if (!Array.isArray(outline) || outline.length < 3 || outline.some((p) => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
  const ring = closedRing(outline.map(([lon, lat]) => [lon, lat]));
  if (ring.length < 4) return null;
  const woods = polygon([ring]);
  const total = area(woods);
  if (!(total > 0)) return null;
  const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
  const bounds = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
  const latitude = (bounds[0][1] + bounds[1][1]) / 2;
  const lines = axes(ring);
  const options = [];
  for (const id of ['along', 'across']) {
    const steps = [];
    for (let widthM = MIN_WIDTH_M; widthM <= 400; widthM += WIDTH_STEP_M) {
      const made = corridor(woods, lines[id], widthM);
      if (!made) continue;
      const share = area({ type: 'Feature', properties: {}, geometry: made.geometry }) / total;
      if (share > MAX_SHARE + 1e-9) break;
      steps.push({
        widthM,
        share: Math.round(share * 1000) / 1000,
        engine: made.engine,
        overlay: {
          collection: featureCollection([
            { type: 'Feature', properties: { kind: 'field' }, geometry: woods.geometry },
            { type: 'Feature', properties: { kind: 'corridor', widthM }, geometry: made.geometry },
          ]),
          bounds,
          latitude,
        },
      });
    }
    if (!steps.length) continue;
    const start = steps.reduce((best, step, i) => (Math.abs(step.share - 0.2) < Math.abs(steps[best].share - 0.2) ? i : best), 0);
    options.push({ id, title: TITLES[id][0], summary: TITLES[id][1], label: 'derived', steps, start });
  }
  // ON2, ON5: where these woods sit on the co-op's mapped network, and the sketch that follows it.
  const onNetwork = landOnNetwork(woods, network, { bounds, latitude });
  if (onNetwork.option) options.unshift(onNetwork.option);
  return { areaHa: Math.round(total / 100) / 100, options, note: CORRIDOR_NOTE, network: { state: onNetwork.state, share: onNetwork.share, words: onNetwork.words } };
}
