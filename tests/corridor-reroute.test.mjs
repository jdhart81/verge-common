import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { booleanIntersects } from '@turf/boolean-intersects';
import { buffer } from '@turf/buffer';
import { deriveSpine } from '@viridis/dfm-core';
import { declinedLand, rerouteAround, rerouteWords, clearanceM, DETOUR_NAME, REROUTE_LIMIT, REROUTE_MARGIN_M } from '../lib/corridor-reroute.mjs';
import { featureProblems, isUUID } from '../lib/woodland-editor.mjs';
import { LINK_KINDS } from '../lib/woodland-spine.mjs';

// Synthetic geometry at no real place. One degree of longitude here is about 71.7 km.
const box = (x0, y0, x1, y1) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const line = (id, coordinates, properties) => ({ type: 'Feature', properties: { dfm_id: id, name: '', ...properties }, geometry: { type: 'LineString', coordinates } });
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let made = 100;
const newId = () => uuid(++made);
const stream = line(uuid(1), [[10.0, 50.0], [10.01, 50.0], [10.02, 50.0]], { stream_order: 2 });
const link = line(uuid(2), [[10.0, 50.003], [10.02, 50.003]], { kind: 'ridge' });
const land = (geometry) => ({ type: 'Feature', properties: {}, geometry });
const middle = land(box(10.008, 49.999, 10.012, 50.001));
const params = { minWidthM: 60, connectorWidthM: 30 };
const parcel = (id, consent, extra = {}) => ({ id, name: `Secret ${id}`, createdBy: `user-${id}`, projectId: 'w1', status: 'reviewed', boundaries: [{ id: `b-${id}`, status: 'reviewed', geometry: middle.geometry }], consents: consent ? [consent] : [], ...extra });
const near = (f, shape, metres) => booleanIntersects(f, buffer(shape, metres, { units: 'meters' }));

await test('RR1 only the landowner’s own no counts, on a reviewed outline of land still in the project', () => {
  const view = {
    parcels: [
      parcel('declined', { status: 'declined' }),
      parcel('own-revoke', { status: 'revoked', revokedBy: 'user-own-revoke' }),
      parcel('steward-revoke', { status: 'revoked', revokedBy: 'a-steward' }),
      parcel('silent', null),
      parcel('proposed', { status: 'proposed' }),
      parcel('agreed', { status: 'reviewed' }),
      parcel('withdrawn', { status: 'declined' }, { status: 'withdrawn' }),
      parcel('unreviewed', { status: 'declined' }, { boundaries: [{ id: 'b', status: 'submitted', geometry: middle.geometry }] }),
      parcel('elsewhere', { status: 'declined' }, { projectId: 'other' }),
    ],
  };
  const found = declinedLand(view, 'w1');
  assert.equal(found.length, 2);
  assert.doesNotMatch(JSON.stringify(found), /Secret|user-|"id"|createdBy/);   // RR6
  assert.deepEqual(declinedLand({}, 'w1'), []);
});

await test('RR2 after re-routing no line comes within the clearance of land that said no', () => {
  const clearance = clearanceM(params);
  // the engine draws a 60 m minimum 70 m wide (its 10% pinch margin, up to the next 5 m)
  assert.equal(clearance, 35 + REROUTE_MARGIN_M);
  assert.equal(clearanceM({ minWidthM: 60, spineWidthByOrderM: { 5: 220 } }), 110 + REROUTE_MARGIN_M);
  const result = rerouteAround({ streams: [stream], connectors: [link] }, [middle], { params, newId });
  assert.equal(result.changed, true);
  for (const f of [...result.streams, ...result.connectors]) {
    assert.equal(booleanIntersects(f, middle), false, 'no line touches the land');
    assert.equal(near(f, middle, clearance - 1), false, 'no line is inside the clearance');
  }
  // The link far from the land is untouched, object and all.
  assert.ok(result.connectors.includes(link));
});

await test('RR3 a detour joins the cut ends on the shorter clear side; otherwise the gap is reported', () => {
  const result = rerouteAround({ streams: [stream], connectors: [] }, [middle], { params, newId });
  assert.equal(result.streams.length, 2, 'the stream is cut into the part before and the part after');
  assert.equal(result.detours, 1);
  const detour = result.connectors.find((f) => f.properties.name === DETOUR_NAME);
  const [before, after] = result.streams;
  const ends = [detour.geometry.coordinates[0], detour.geometry.coordinates.at(-1)];
  const close = (a, b) => Math.hypot((a[0] - b[0]) * 71_700, (a[1] - b[1]) * 111_000) < 1;
  assert.ok(close(ends[0], before.geometry.coordinates.at(-1)) && close(ends[1], after.geometry.coordinates[0]), 'it starts and ends on the original line');
  assert.ok(result.addedM > 0);
  // The stream crosses nearer the south edge, so the shorter way round is the south side.
  const lowStream = line(uuid(3), [[10.0, 49.9992], [10.02, 49.9992]], { stream_order: 1 });
  const south = rerouteAround({ streams: [lowStream], connectors: [] }, [middle], { params, newId });
  const lats = south.connectors[0].geometry.coordinates.map((p) => p[1]);
  assert.ok(Math.min(...lats) < 49.999 && Math.max(...lats) < 49.9995, 'it goes round the south side');
  // More land that said no close on both sides: the pieces act as one and the detour goes
  // around all of it, never between them inside the clearance.
  const walls = [land(box(10.006, 50.0012, 10.014, 50.004)), land(box(10.006, 49.996, 10.014, 49.9988))];
  const wide = rerouteAround({ streams: [stream], connectors: [] }, [middle, ...walls], { params, newId });
  assert.equal(wide.obstacles, 1);
  assert.equal(wide.detours, 1);
  for (const f of [...wide.streams, ...wide.connectors])
    for (const shape of [middle, ...walls]) assert.equal(near(f, shape, clearanceM(params) - 1), false);
  assert.ok(wide.addedM > result.addedM, 'the way around all three is longer');
  // A line that only ends in the land is cut back, with no detour.
  const spur = line(uuid(4), [[10.0, 50.0], [10.01, 50.0]], { kind: 'valley' });
  const ended = rerouteAround({ streams: [], connectors: [spur] }, [middle], { params, newId });
  assert.equal(ended.detours, 0);
  assert.equal(ended.connectors.length, 1);
  assert.match(ended.gaps.join(' '), /ends in land that said no/);
  // A line wholly on the land is removed.
  const inner = line(uuid(5), [[10.009, 50.0], [10.011, 50.0]], { kind: 'valley' });
  const gone = rerouteAround({ streams: [], connectors: [inner] }, [middle], { params, newId });
  assert.equal(gone.removed, 1);
  assert.equal(gone.connectors.length, 0);
});

await test('RR4 the result is a draft the editor and the engine accept; nothing is saved here', async () => {
  const result = rerouteAround({ streams: [stream], connectors: [link] }, [middle], { params, newId });
  assert.ok(LINK_KINDS.includes('planned'));
  for (const f of result.streams) assert.deepEqual(featureProblems('streams', f), []);
  for (const f of result.connectors) assert.deepEqual(featureProblems('connectors', f), []);
  const ids = [...result.streams, ...result.connectors].map((f) => f.properties.dfm_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(isUUID));
  assert.equal(result.streams[0].properties.dfm_id, stream.properties.dfm_id, 'the first part keeps the line’s id');
  assert.equal(result.streams[1].properties.stream_order, 2);
  const spine = deriveSpine({ streams: result.streams, connectors: result.connectors, water: [], params: { minWidthM: 60, minWidthSource: 'Synthetic', connectorWidthM: 60, connectorWidthSource: 'Synthetic' } });
  assert.equal(spine.status, 'ok', JSON.stringify(spine.reasons));
  for (const f of spine.retained ?? spine.features ?? []) assert.equal(booleanIntersects(f, middle), false, 'the drafted corridor stays off the land');
  const source = await readFile(new URL('../lib/corridor-reroute.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|applyCommand|localStorage|save_woodland_layers/);
  // Nothing to do leaves the layers exactly as they were.
  const same = rerouteAround({ streams: [stream], connectors: [link] }, [], { params, newId });
  assert.equal(same.changed, false);
  assert.equal(same.streams[0], stream);
  const far = rerouteAround({ streams: [stream], connectors: [link] }, [land(box(11, 51, 11.001, 51.001))], { params, newId });
  assert.equal(far.changed, false);
  assert.equal(far.connectors[0], link);
});

await test('RR5 and RR6 the words say what was measured, what was not looked at, and name nobody', () => {
  const result = rerouteAround({ streams: [stream], connectors: [link] }, [middle], { params, newId });
  const words = rerouteWords(result);
  assert.match(words, /1 detour was drawn around it \(about \d+ m longer in all\)/);
  assert.ok(words.endsWith(REROUTE_LIMIT));
  assert.match(REROUTE_LIMIT, /does not know where woods, roads, houses or wet ground are/);
  assert.match(REROUTE_LIMIT, /needs its own owner’s consent/);
  assert.match(REROUTE_LIMIT, /Structural connectivity only/);
  assert.match(words, /second steward’s review/);
  assert.equal(rerouteWords(rerouteAround({ streams: [stream] }, [], { params })), 'No landowner in this project has said no, so there is nothing to route around.');
  assert.doesNotMatch(JSON.stringify(result) + words, /Secret|user-|owner of|refused by|certif|\$/);
});

await test('RR2 the corridors the engine then draws stay off that land, at any recorded width', () => {
  for (const p of [{ minWidthM: 115 }, { minWidthM: 60, connectorWidthM: 90 }, { minWidthM: 115, spineWidthByOrderM: { 1: 115, 2: 220 }, spineWidthSource: 'test' }]) {
    const settings = { minWidthSource: 'test', ...(p.connectorWidthM ? { connectorWidthSource: 'test' } : {}), ...p };
    const result = rerouteAround({ streams: [stream], connectors: [link] }, [middle], { params: settings, newId });
    const drawn = deriveSpine({ streams: result.streams, connectors: result.connectors, water: [], params: settings });
    assert.equal(drawn.status, 'ok', drawn.reasons.join(' '));
    for (const f of drawn.features) assert.equal(booleanIntersects(f, middle), false, JSON.stringify(p));
  }
});
