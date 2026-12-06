// "My woods on the corridor network": where an owner's woods sit on the network their co-op has
// mapped with the DFM engine, and the corridor sketch that follows it.
// Invariants (tests in tests/woodlot-network.test.mjs; see docs/FIELD_DESIGN.md):
//  ON1 the network is the co-op's latest reviewed corridor layers and nothing else. A draft that
//      no second steward has reviewed is never shown as the network;
//  ON2 the share of the woods on the network is measured from the two shapes, and the sketch
//      that follows the network is exactly the network clipped to the owner's outline;
//  ON3 it is worked out in the owner's browser. Nothing is stored or sent, and no one else learns
//      where a member's land sits unless the owner keeps and shares a sketch;
//  ON4 the words say what was measured and carry the standing limit: structural connectivity only;
//  ON5 a co-op with no reviewed network is told so plainly and still gets its own sketches.
import { area } from '@turf/area';
import { intersect } from '@turf/intersect';

const collection = (features) => ({ type: 'FeatureCollection', features });
const POLYGONS = new Set(['Polygon', 'MultiPolygon']);

/** ON1: the corridor polygons of the latest reviewed layers of each woodland project. `view` is memberView(...).state. */
export function coopNetwork(view) {
  const latest = new Map();
  for (const version of view?.woodlandLayers ?? []) if (version?.status === 'reviewed' && version.layers) latest.set(version.projectId, version);
  const features = [];
  for (const version of latest.values())
    for (const layer of ['retained', 'coreAreas'])
      for (const f of version.layers[layer] ?? [])
        if (POLYGONS.has(f?.geometry?.type)) features.push({ type: 'Feature', properties: { kind: 'network' }, geometry: f.geometry });
  return { mapped: features.length > 0, features };
}

export const NETWORK_WORDS = Object.freeze({
  on: (percent) => `About ${percent}% of your woods lies on the corridor network your co-op has mapped. Leaving that part to grow old joins your woods to it.`,
  off: 'Your woods are not on the corridor network your co-op has mapped. A corridor here can still become a link toward it.',
  none: 'Your co-op has not mapped its corridor network yet. These sketches are for your own woods.',
  limit: 'Measured from the two outlines: structural connectivity only, not a claim about wildlife movement.',
});

/**
 * ON2: the owner's woods against the network. `woods` is a polygon feature of the owner's outline.
 * Returns { state: 'on' | 'off' | 'none', share, words, option } where option is a ready sketch
 * shaped like the others (one step, no width) or null.
 */
export function landOnNetwork(woods, network, { bounds, latitude }) {
  if (!network?.mapped) return { state: 'none', share: 0, words: NETWORK_WORDS.none, option: null };
  const total = area(woods);
  const parts = [];
  for (const f of network.features) {
    let inside = null;
    try {
      inside = intersect(collection([woods, f]));
    } catch {
      inside = null;                               // a broken shape in the layers is skipped, never guessed at
    }
    if (inside) parts.push({ type: 'Feature', properties: { kind: 'corridor' }, geometry: inside.geometry });
  }
  const raw = parts.reduce((sum, f) => sum + area(f), 0) / total;
  const share = Math.min(1, Math.round(raw * 1000) / 1000);
  if (!parts.length || share <= 0) return { state: 'off', share: 0, words: `${NETWORK_WORDS.off} ${NETWORK_WORDS.limit}`, option: null };
  const percent = Math.round(share * 1000) / 10;
  return {
    state: 'on',
    share,
    words: `${NETWORK_WORDS.on(percent)} ${NETWORK_WORDS.limit}`,
    option: {
      id: 'network',
      title: 'Follow your co-op’s corridor',
      summary: 'The part of your woods that lies on the network your co-op has mapped, left to grow old.',
      label: 'derived',
      start: 0,
      steps: [{
        widthM: null,
        share,
        overlay: { collection: collection([{ type: 'Feature', properties: { kind: 'field' }, geometry: woods.geometry }, ...network.features, ...parts]), bounds, latitude },
      }],
    },
  };
}
