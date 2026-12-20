// The DFM watershed fixture moved from the equator into Vermont's parcel-map area, for the
// checks of public parcel outlines (lib/context-parcels.mjs), which are accepted only inside a
// named source's area. Still fictional: the streams, cores and woodlots are the fixture's
// drawing, set down at a round coordinate. East-west distances shrink by the cosine of the
// latitude; nothing here depends on them.
import { watershed, withAges } from './dfm-watershed-fixture.mjs';
import { deriveSpine } from '@viridis/dfm-core';

export const VERMONT_AT = Object.freeze([-72.8, 44.2]);
const move = (c) => (typeof c[0] === 'number' ? [Math.round((c[0] + VERMONT_AT[0]) * 1e7) / 1e7, Math.round((c[1] + VERMONT_AT[1]) * 1e7) / 1e7] : c.map(move));
const moved = (f) => ({ ...f, geometry: { ...f.geometry, coordinates: move(f.geometry.coordinates) } });

/** { layers, params, parcels }: reviewed-layer input and the nine woodlots, in Vermont. */
export function vermontWatershed() {
  const input = watershed({ treatments: [] });
  const at = Object.fromEntries(['coreAreas', 'roads', 'water', 'crossings', 'streams', 'connectors', 'parcels'].map((k) => [k, (input[k] ?? []).map(moved)]));
  const drafted = deriveSpine({ ...input, ...at });
  if (drafted.status !== 'ok') throw new Error(drafted.reasons.join(' '));
  const { parcels, ...layers } = at;
  return { layers: { ...layers, retained: withAges(drafted.features) }, params: { ...input.params }, parcels };
}

/** A square public outline of side `m` metres centred on a point, closed as GeoJSON is. */
export function squareAt([lon, lat], m) {
  const dx = m / 2 / (Math.cos((lat * Math.PI) / 180) * 111320), dy = m / 2 / 111320;
  return [[lon - dx, lat - dy], [lon + dx, lat - dy], [lon + dx, lat + dy], [lon - dx, lat + dy], [lon - dx, lat - dy]];
}
