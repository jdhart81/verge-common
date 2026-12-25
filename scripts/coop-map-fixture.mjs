// Writes ios/CoreTests/Fixtures/coop-map.json: what lib/coop-land-map.mjs draws for a few made-up
// co-ops. The iPhone, Android and website tests all read it, so the three maps stay the same.
//   node scripts/coop-map-fixture.mjs
import { writeFile } from 'node:fs/promises';
import { coopLandMap } from '../lib/coop-land-map.mjs';

const ring = (west, south = 44.2, w = 0.004, h = 0.003) => [[west, south], [west + w, south + 0.0004], [west + w - 0.0005, south + h], [west, south + h], [west, south]];
const parcel = (id, west, extra = {}) => ({ id, name: `Land ${id}`, mine: true, status: 'submitted', projectId: 'w', boundaries: [{ id: `b-${id}`, status: 'submitted', geometry: { type: 'Polygon', coordinates: [ring(west)] } }], ...extra });
const co = (extra) => ({ projects: [{ id: 'w', name: 'Our woodland corridor', summary: '', status: 'proposed', kind: 'woodland' }, { id: 'f', name: 'Fields', summary: '', status: 'proposed', kind: 'landscape' }], parcels: [parcel('a', -72.8)], sharedLand: { total: 1, hidden: 0, others: [] }, ...extra });
const layers = (status, projectId = 'w') => ({ id: `${status}-${projectId}`, projectId, status, layers: { retained: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(-72.799, 44.201, 0.005, 0.001)] } }, { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[ring(-72.798, 44.2, 0.001, 0.001)], [ring(-72.794, 44.2, 0.001, 0.001)]] } }], coreAreas: [{ type: 'Feature', properties: {}, geometry: null }] } });

const cases = {
  'one piece': co(),
  'a neighbor beside, two hidden': co({ sharedLand: { total: 4, hidden: 2, others: [{ ring: ring(-72.7957), woods: true }] } }),
  'far apart, one hidden': co({ parcels: [parcel('a', -72.8), parcel('b', -72.78, { mine: false })], sharedLand: { total: 3, hidden: 1, others: [] } }),
  'three in a row with the reviewed corridor': co({ parcels: [parcel('a', -72.8), parcel('b', -72.7958), parcel('c', -72.7916)], woodlandLayers: [layers('reviewed'), layers('submitted')] }),
  'a corridor still waiting for review is not drawn': co({ woodlandLayers: [layers('submitted')] }),
  'layers of a project that is not woodland are not drawn': co({ woodlandLayers: [layers('reviewed', 'f')] }),
  'shapes that cannot be read are counted': co({ sharedLand: { total: 4, hidden: 0, others: [{ ring: [['x', 1]] }, null, { ring: ring(-72.7957) }] } }),
  'withdrawn and rejected land is left out': co({ parcels: [parcel('a', -72.8, { status: 'withdrawn' }), parcel('b', -72.79, { boundaries: [{ id: 'r', status: 'rejected', geometry: { type: 'Polygon', coordinates: [ring(-72.79)] } }] }), parcel('c', -72.78, { boundaries: [] })] }),
};
const points = (d) => d.split('M').filter(Boolean).map((part) => part.replace('Z', '').split('L').map((pair) => pair.split(' ').map(Number)));
export const fixture = Object.entries(cases).map(([name, state]) => {
  const map = coopLandMap(state);
  return {
    name, state,
    expected: map && {
      pieces: map.pieces.map((p) => ({ who: p.who, name: p.name, points: points(p.d)[0] })),
      meets: map.meets.map((p) => p.map((v) => Math.round(v * 10) / 10)),
      network: points(map.network), lines: map.lines, label: map.label,
      scale: { px: Math.round(map.scaleBar.px * 10) / 10, words: map.scaleBar.words },
    },
  };
});
if (process.argv[1]?.endsWith('coop-map-fixture.mjs'))
  await writeFile(new URL('../ios/CoreTests/Fixtures/coop-map.json', import.meta.url), JSON.stringify(fixture, null, 1) + '\n');
