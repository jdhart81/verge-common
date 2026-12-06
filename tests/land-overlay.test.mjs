// "From above" (lib/land-overlay.mjs):
//  AB1 nothing loads until the member asks, and the screen says who is contacted;
//  AB2 the engine's own geometry, placed with the private placement; rows clipped to the outline;
//  AB3 outline and layout stay in the browser; a tile address carries zoom, column and row only;
//  AB4 public-domain USGS photos, credited; no key or paid service;
//  AB5 no placement, no map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PHOTO_NOTICE, PHOTO_SOURCE, clipLine, overlayFeatures, photoStyle, pixelsFor, toLonLat, usablePlacement } from '../lib/land-overlay.mjs';

const placement = { lon0: -73.25, lat0: 44.05, m_per_deg_lon: 80000, m_per_deg_lat: 111000, rows: 20, cols: 20, cell_m: 5 };
const square = [[0, 0], [100, 0], [100, 100], [0, 100]];
const frame = (extra = {}) => ({ frame: 'x east, y north', width_m: 100, height_m: 100, cell_m: 5, field_outline: [square], field_holes: [], rows: null, hedge: null, ...extra });

await test('AB2 points land where the site builder puts them', () => {
  assert.deepEqual(toLonLat(placement, [0, 0]), [-73.25, 44.05]);
  const [lon, lat] = toLonLat(placement, [80, 111]);
  assert.ok(Math.abs(lon - -73.249) < 1e-12 && Math.abs(lat - 44.051) < 1e-12);
  const out = overlayFeatures(placement, frame());
  const ring = out.collection.features[0].geometry.coordinates[0];
  assert.equal(ring.length, 5, 'the outline is closed');
  assert.deepEqual(ring[0], ring[4]);
  assert.deepEqual(out.bounds, [[-73.25, 44.05], [-73.25 + 100 / 80000, 44.05 + 100 / 111000]]);
});

await test('AB2 rows are clipped to the outline and holes', () => {
  assert.deepEqual(clipLine([[-50, 50], [150, 50]], [square]), [[[0, 50], [100, 50]]]);
  const hole = [[40, 40], [60, 40], [60, 60], [40, 60]];
  assert.deepEqual(clipLine([[-50, 50], [150, 50]], [square, hole]), [[[0, 50], [40, 50]], [[60, 50], [100, 50]]]);
  assert.deepEqual(clipLine([[-50, 150], [150, 150]], [square]), [], 'a row outside the field is not drawn');
  assert.deepEqual(clipLine([[10, 10], [50, 10], [50, 90]], [square]), [[[10, 10], [50, 10], [50, 90]]], 'a row inside is kept whole');
  const out = overlayFeatures(placement, frame({ rows: { row_m: 5, centrelines: [[[-50, 50], [150, 50]], [[-50, 500], [150, 500]]] } }));
  const rows = out.collection.features.filter((f) => f.properties.kind === 'row');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].properties.widthM, 5);
  assert.deepEqual(rows[0].geometry.coordinates, [toLonLat(placement, [0, 50]), toLonLat(placement, [100, 50])]);
});

await test('AB2 a hedge is a band on the inner side of the outline, at its own width', () => {
  const ccw = overlayFeatures(placement, frame({ hedge: { width_m: 10 } })).collection.features.find((f) => f.properties.kind === 'hedge');
  assert.deepEqual([ccw.properties.widthM, ccw.properties.side], [10, -1]);
  const cw = overlayFeatures(placement, frame({ field_outline: [[...square].reverse()], hedge: { width_m: 10 } })).collection.features.find((f) => f.properties.kind === 'hedge');
  assert.equal(cw.properties.side, 1, 'the band follows the field whichever way the outline runs');
  assert.equal(overlayFeatures(placement, frame()).collection.features.length, 1, 'no hedge, no band');
  const px = pixelsFor(10, 16, 44.05);
  assert.ok(Math.abs(px - 10 / (78271.51696402048 * Math.cos((44.05 * Math.PI) / 180) / 65536)) < 1e-9);
  assert.ok(Math.abs(pixelsFor(10, 17, 44.05) / px - 2) < 1e-9, 'twice as wide one zoom closer');
});

await test('AB5 no placement, no map', () => {
  assert.equal(overlayFeatures(null, frame()), null);
  assert.equal(overlayFeatures({ lon0: -73, lat0: 44 }, frame()), null);
  assert.equal(overlayFeatures({ ...placement, lat0: 200 }, frame()), null);
  assert.equal(overlayFeatures(placement, null), null);
  assert.equal(overlayFeatures(placement, { field_outline: [] }), null);
  assert.equal(usablePlacement(placement), placement);
});

await test('AB3 AB4 one public photo source, credited, and a tile address that names only a tile', () => {
  const style = photoStyle();
  assert.deepEqual(Object.keys(style.sources), ['photo']);
  assert.deepEqual(style.layers.map((l) => l.type), ['raster']);
  assert.doesNotMatch(JSON.stringify(style), /glyphs|sprite|key=|token|apikey/i);
  const url = new URL(PHOTO_SOURCE.tiles.replace('{z}', '16').replace('{y}', '1').replace('{x}', '2'));
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, PHOTO_SOURCE.host);
  assert.ok(url.hostname.endsWith('.nationalmap.gov'));
  assert.equal(url.search, '');
  assert.deepEqual(PHOTO_SOURCE.tiles.match(/\{\w+\}/g).sort(), ['{x}', '{y}', '{z}']);
  assert.match(PHOTO_SOURCE.attribution, /USGS/);
  assert.match(PHOTO_SOURCE.attribution, /public domain/);
});

await test('AB1 AB3 the screen asks first, says who is contacted, and sends nothing itself', () => {
  const screen = readFileSync(new URL('../components/land-from-above.tsx', import.meta.url), 'utf8');
  assert.match(screen, /PHOTO_NOTICE/);
  assert.match(PHOTO_NOTICE, /US Geological Survey/);
  assert.match(PHOTO_NOTICE, /stay in your browser/);
  assert.doesNotMatch(screen, /fetch\(|XMLHttpRequest|sendBeacon|openfreemap|GeolocateControl/);
  const asked = screen.indexOf('setAsked(true)'), map = screen.indexOf("import('maplibre-gl')");
  assert.ok(asked > 0 && map > 0);
  assert.match(screen, /if \(!asked/);
});
