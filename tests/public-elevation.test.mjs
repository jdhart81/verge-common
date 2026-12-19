// Stream lines read off public elevation (lib/public-elevation.mjs, EL1 to EL6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { linesFromElevation } from '@viridis/dfm-core';
import {
  ELEVATION_SOURCE,
  ELEVATION_NOTICE,
  MAX_TILES,
  MAX_CELLS,
  TILE_SIZE,
  THRESHOLDS_HA,
  terrariumMeters,
  elevationPlan,
  gridFromTiles,
  streamsFromElevation,
  withElevationStreams,
  elevationNote,
} from '../lib/public-elevation.mjs';
import { STREAM_BUDGET_BYTES, STREAM_SOURCE, streamBox } from '../lib/public-streams.mjs';
import { cleanLayers } from '../lib/woodland-input.mjs';
import { DATA_HOSTS, PAGE_POLICY } from '../self-hosted/page-policy.mjs';

const square = (w, s, e, n) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const project = [square(-72.80, 44.20, -72.74, 44.25)];
// A synthetic surface in terrarium pixels: a valley running south, deepening to the south, with
// side valleys. Elevation depends only on longitude and latitude, so tiles join without a seam.
const elevation = (lon, lat) => 400 + (lat - 44) * 3000 + Math.abs(lon + 72.77) * 9000 + 30 * Math.sin(lat * 900) * Math.abs(lon + 72.77) * 40;
function tilesFor(plan) {
  const n = 2 ** plan.zoom, decoded = new Map();
  for (const t of plan.tiles) {
    const data = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);
    for (let py = 0; py < TILE_SIZE; py++)
      for (let px = 0; px < TILE_SIZE; px++) {
        const lon = ((t.x + (px + 0.5) / TILE_SIZE) / n) * 360 - 180;
        const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (t.y + (py + 0.5) / TILE_SIZE)) / n))) * 180) / Math.PI;
        const v = elevation(lon, lat) + 32768, i = (py * TILE_SIZE + px) * 4;
        data[i] = Math.floor(v / 256); data[i + 1] = Math.floor(v) % 256; data[i + 2] = Math.floor((v - Math.floor(v)) * 256); data[i + 3] = 255;
      }
    decoded.set(`${t.z}/${t.x}/${t.y}`, { width: TILE_SIZE, height: TILE_SIZE, data });
  }
  return decoded;
}

await test('EL1 requests name map tiles only, for the padded box, and never more than the limit', () => {
  assert.equal(elevationPlan([]), null);
  const plan = elevationPlan(project);
  // PS1's box: the project's extent padded and rounded outward to a hundredth of a degree.
  assert.deepEqual(plan.box, streamBox(project));
  assert.ok(plan.box[0] <= -72.81 && plan.box[1] <= 44.19 && plan.box[2] >= -72.73 && plan.box[3] >= 44.26);
  assert.equal(plan.zoom, 12);
  assert.ok(plan.tiles.length >= 1 && plan.tiles.length <= MAX_TILES);
  for (const t of plan.tiles) {
    assert.match(t.url, /^https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium\/12\/\d+\/\d+\.png$/);
    assert.ok(t.url.startsWith(ELEVATION_SOURCE.host + '/'));
    // Nothing of the project is in the address: no coordinate, no query, no fragment.
    assert.ok(!/[?#]|72\.|44\./.test(t.url));
  }
  // A tile is kilometres across: the request cannot place a woodlot.
  assert.ok((360 / 2 ** plan.zoom) * 111.32 * Math.cos((44.2 * Math.PI) / 180) > 5);
  // A wider project is read at a coarser zoom, still within the limit; too wide is refused.
  const wide = elevationPlan([square(-72.9, 44.1, -72.65, 44.35)]);
  assert.ok(wide.zoom <= 12 && wide.tiles.length <= MAX_TILES && wide.grid.cols * wide.grid.rows <= MAX_CELLS);
  assert.ok(wide.cellM > plan.cellM);
  assert.throws(() => elevationPlan([square(-73, 44, -72.5, 44.5)]), /too large to read at once/);
  assert.throws(() => elevationPlan([square(10, 82, 10.05, 82.05)]), /poles/);
  // The page policy lets the browser ask this host and no wider one.
  assert.ok(DATA_HOSTS.includes(ELEVATION_SOURCE.host));
  assert.ok(PAGE_POLICY.includes(`connect-src 'self'`) && PAGE_POLICY.includes(ELEVATION_SOURCE.host));
  assert.ok(!PAGE_POLICY.includes('https://s3.amazonaws.com '));
  assert.match(ELEVATION_NOTICE, /Nothing about your co-op, its woodlots or its members is sent/);
});

await test('EL2 the grid is the engine’s: degrees, north row first, terrarium meters between pixels', () => {
  assert.equal(terrariumMeters(128, 0, 0), 0);
  assert.equal(terrariumMeters(129, 144, 128), 400.5);
  const plan = elevationPlan(project), grid = gridFromTiles(plan, tilesFor(plan));
  assert.deepEqual([grid.west, grid.south, grid.cols, grid.rows], [plan.grid.west, plan.grid.south, plan.grid.cols, plan.grid.rows]);
  assert.equal(grid.values.length, grid.cols * grid.rows);
  assert.ok(grid.cols * grid.rows <= MAX_CELLS);
  // Each cell is the surface at its centre, to within the encoding's step and the sampling.
  for (const [r, c] of [[0, 0], [5, 17], [grid.rows - 1, grid.cols - 1], [Math.floor(grid.rows / 2), Math.floor(grid.cols / 2)]]) {
    const lon = grid.west + (c + 0.5) * grid.cellDeg, lat = grid.south + (grid.rows - r - 0.5) * grid.cellDeg;
    assert.ok(Math.abs(grid.values[r * grid.cols + c] - elevation(lon, lat)) < 1.5, `${r},${c}`);
  }
  // North row first: this surface rises to the north.
  assert.ok(grid.values[Math.floor(grid.cols / 2)] > grid.values[(grid.rows - 1) * grid.cols + Math.floor(grid.cols / 2)]);
  const short = tilesFor(plan);
  short.delete([...short.keys()][0]);
  assert.throws(() => gridFromTiles(plan, short), /did not arrive whole/);
});

await test('EL3 + EL4 the lines are the engine’s, fitted to the budget, each with its source, and saveable', () => {
  const plan = elevationPlan(project), grid = gridFromTiles(plan, tilesFor(plan));
  const made = streamsFromElevation(grid, linesFromElevation, { cellM: plan.cellM });
  assert.equal(made.status, 'ok');
  assert.ok(THRESHOLDS_HA.includes(made.thresholdHa));
  assert.ok(made.streams.length >= 1);
  assert.ok(JSON.stringify(made.streams).length <= STREAM_BUDGET_BYTES);
  // The engine's own reading at that threshold has the same lines.
  const direct = linesFromElevation(grid, { streamAreaM2: made.thresholdHa * 10_000, streamAreaSource: made.thresholdSource, ridges: false, saddles: 0 });
  assert.equal(made.streams.length, direct.streams.length);
  assert.equal(made.highestOrder, direct.summary.highestOrder);
  for (const [i, f] of made.streams.entries()) {
    assert.equal(f.properties.dfm_id, `elev-stream-${i + 1}`);
    assert.ok(Number.isInteger(f.properties.stream_order) && f.properties.stream_order >= 1);
    assert.equal(f.properties.source, ELEVATION_SOURCE.credit);
    assert.ok(f.geometry.coordinates.every(([x, y]) => x >= plan.box[0] && x <= plan.box[2] && y >= plan.box[1] && y <= plan.box[3]));
  }
  // Largest first, so the main stem is line 1.
  assert.equal(made.streams[0].properties.stream_order, made.highestOrder);
  // The main valley of the surface runs along longitude -72.77.
  assert.ok(made.streams[0].geometry.coordinates.some(([x]) => Math.abs(x + 72.77) < 0.004));
  // They pass the layers' own cleaning, with their order and source kept.
  const layers = cleanLayers({ streams: made.streams });
  assert.equal(layers.streams.length, made.streams.length);
  assert.equal(layers.streams[0].properties.stream_order, made.highestOrder);
  // A tighter budget picks a coarser threshold and fewer lines; an impossible one says so.
  const tight = streamsFromElevation(grid, linesFromElevation, { cellM: plan.cellM, budget: Math.floor(JSON.stringify(made.streams).length / 2) });
  assert.ok(tight.status !== 'ok' || (tight.thresholdHa > made.thresholdHa && tight.streams.length < made.streams.length));
  const none = streamsFromElevation(grid, linesFromElevation, { cellM: plan.cellM, budget: 10 });
  assert.ok(none.status === 'incomplete' ? /smaller area/.test(none.reasons[0]) : none.streams.length === 0);
  // A grid too coarse for any threshold is refused, not read as noise.
  assert.equal(streamsFromElevation(grid, linesFromElevation, { cellM: 5000 }).status, 'incomplete');
  const note = elevationNote(made);
  assert.match(note, /read from public elevation, up to stream order/);
  assert.match(note, /not one checked against mapped streams/);
  assert.match(note, new RegExp(`${plan.cellM} m cells`));
  // EL7
  assert.match(note, /runs lower than a stream map’s: check each line’s order before you draft the spine/);
  assert.match(note, /read off a terrain model, not surveyed: check them on the ground/);
  assert.match(note, /have another steward review the map/);
  assert.doesNotMatch(note, /accurate|verified|guarantee/i);
});

await test('EL5 lines read before are replaced; drawn lines and the Survey’s stay', () => {
  const drawn = { type: 'Feature', properties: { dfm_id: 'mine', stream_order: 2 }, geometry: { type: 'LineString', coordinates: [[0, 0], [0, 1]] } };
  const survey = { ...drawn, properties: { dfm_id: 'usgs-stream-1', stream_order: 3, source: STREAM_SOURCE.credit } };
  const old = { ...drawn, properties: { dfm_id: 'elev-stream-1', stream_order: 1, source: ELEVATION_SOURCE.credit } };
  const fresh = [{ ...drawn, properties: { dfm_id: 'elev-stream-1', stream_order: 4, source: ELEVATION_SOURCE.credit } }];
  const merged = withElevationStreams([drawn, survey, old], fresh);
  assert.deepEqual(merged.map((f) => [f.properties.dfm_id, f.properties.stream_order]), [['mine', 2], ['usgs-stream-1', 3], ['elev-stream-1', 4]]);
  assert.deepEqual(withElevationStreams(undefined, fresh), fresh);
  assert.notEqual(ELEVATION_SOURCE.credit, STREAM_SOURCE.credit);
});
