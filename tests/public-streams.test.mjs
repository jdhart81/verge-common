// A first network from public streams (lib/public-streams.mjs):
//  PS1 asked for by a steward; only a padded, rounded box is sent; PS2 the Survey's own lines and
//  order, none guessed; PS3 fits its budget, smallest left out first and said; PS4 a draft like
//  any other; PS5 hand-drawn streams kept; PS6 public domain, credited on each line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveSpine } from '@viridis/dfm-core';
import { MAX_BOX_DEGREES, STREAMS_NOTICE, STREAM_SOURCE, boxTooLarge, streamBox, streamQuery, streamsFromAnswer, streamsNote, withFetchedStreams } from '../lib/public-streams.mjs';
import { spineProblems } from '../lib/woodland-spine.mjs';

const poly = (x, y) => ({ type: 'Feature', properties: { name: 'PRIVATE WOODLOT', dfm_id: 'PRIVATE-ID' }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.004, y], [x + 0.004, y + 0.003], [x, y]]] } });
const line = (order, n = 3, x = -73.25, y = 44.05) => ({ type: 'Feature', properties: { streamorde: order }, geometry: { type: 'LineString', coordinates: Array.from({ length: n }, (_, i) => [x + i * 0.001, y + i * 0.0005]) } });

await test('PS1 the request is a padded, rounded box and nothing else', () => {
  const box = streamBox([poly(-73.2512, 44.0531)]);
  assert.deepEqual(box, [-73.27, 44.04, -73.23, 44.07]);
  assert.ok(box.every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9), 'hundredths of a degree');
  assert.equal(streamBox([]), null);
  assert.equal(streamBox([{ geometry: null }]), null);
  const url = new URL(streamQuery(box, 1));
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, STREAM_SOURCE.host);
  assert.ok(url.hostname.endsWith('.nationalmap.gov'));
  assert.equal(url.searchParams.get('geometry'), '-73.27,44.04,-73.23,44.07');
  assert.equal(url.searchParams.get('resultOffset'), '1000');
  assert.equal(url.searchParams.get('outFields'), 'streamorde');
  assert.doesNotMatch(url.href, /PRIVATE|73\.2512|44\.0531|token|key=/);
  assert.equal(boxTooLarge([-74, 44, -74 + MAX_BOX_DEGREES + 0.01, 44.1]), true);
  assert.throws(() => streamQuery([-74, 44, -73, 45]), /too large/);
  assert.throws(() => streamQuery(null), /too large/);
  assert.match(STREAMS_NOTICE, /US Geological Survey/);
  assert.match(STREAMS_NOTICE, /No outline, name or woodlot is sent/);
});

await test('PS2 PS6 the lines and order are the Survey\'s own, and each is credited', () => {
  const answer = [{ features: [line(1), line(3, 3, -73.24), { ...line(2), properties: {} }, { ...line(2), properties: { streamorde: 2.5 } }, { ...line(2), properties: { streamorde: 13 } }, { type: 'Feature', properties: { streamorde: 2 }, geometry: { type: 'MultiLineString', coordinates: [[[-73.23, 44.05], [-73.229, 44.05]], [[-73.22, 44.05], [-73.219, 44.05]]] } }] }];
  const made = streamsFromAnswer(answer);
  assert.deepEqual(made.streams.map((f) => f.properties.stream_order), [3, 2, 2, 1], 'largest first; both parts of a split line kept');
  assert.equal(made.leftOut.noOrder, 3, 'a line without a whole order from 1 to 12 is left out, not guessed');
  for (const f of made.streams) {
    assert.deepEqual(Object.keys(f.properties).sort(), ['dfm_id', 'source', 'stream_order']);
    assert.equal(f.properties.source, STREAM_SOURCE.credit);
    assert.match(f.properties.source, /public domain/);
  }
  assert.equal(new Set(made.streams.map((f) => f.properties.dfm_id)).size, 4);
  assert.deepEqual(spineProblems({ streams: made.streams }, { minWidthM: 30, minWidthSource: 'test' }, 2026).filter((p) => p.startsWith('Stream')), [], 'the layers checks accept them');
  const draft = deriveSpine({ streams: made.streams, connectors: [], params: { minWidthM: 30, minWidthSource: 'synthetic test' } });
  assert.equal(draft.status, 'ok', 'the DFM engine drafts corridors along them');
  assert.ok(draft.features.length >= 1);
});

await test('PS3 over budget, the smallest streams are left out first and the note says so', () => {
  const answer = [{ features: [...Array.from({ length: 300 }, (_, i) => line(1, 6, -73.3 + i * 0.0001)), ...Array.from({ length: 20 }, (_, i) => line(2, 6, -73.2 + i * 0.0001)), line(4, 6)] }];
  const all = streamsFromAnswer(answer, { budget: 10_000_000 });
  assert.equal(all.streams.length, 321);
  assert.deepEqual(all.leftOut, { noOrder: 0, small: 0, smallestKept: 1 });
  const fit = streamsFromAnswer(answer, { budget: 8000 });
  assert.ok(JSON.stringify(fit.streams).length <= 8000);
  assert.deepEqual(fit.leftOut, { noOrder: 0, small: 300, smallestKept: 2 });
  assert.match(streamsNote(fit), /21 stream lines added/);
  assert.match(streamsNote(fit), /300 smaller streams were left out to fit: only order 2 and larger are in/);
  const none = streamsFromAnswer([{ features: [] }]);
  assert.match(streamsNote(none), /no mapped streams in this area/);
  const long = streamsFromAnswer([{ features: [{ type: 'Feature', properties: { streamorde: 1 }, geometry: { type: 'LineString', coordinates: Array.from({ length: 200 }, (_, i) => [-73.25 + i * 0.00001, 44.05]) } }] }]);
  const kept = long.streams[0].geometry.coordinates;
  assert.ok(kept.length < 20, 'points closer than 15 m are thinned');
  assert.deepEqual([kept[0], kept.at(-1)], [[-73.25, 44.05], [-73.24801, 44.05]], 'the ends stay');
});

await test('PS4 PS5 a draft like any other, and hand-drawn streams are kept', () => {
  const drawn = { type: 'Feature', properties: { dfm_id: 'my-brook', stream_order: 2 }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } };
  const first = streamsFromAnswer([{ features: [line(3)] }]).streams, second = streamsFromAnswer([{ features: [line(1), line(2)] }]).streams;
  const once = withFetchedStreams([drawn], first);
  assert.deepEqual(once.map((f) => f.properties.dfm_id), ['my-brook', 'usgs-stream-1']);
  assert.deepEqual(withFetchedStreams(once, second).map((f) => f.properties.dfm_id), ['my-brook', 'usgs-stream-1', 'usgs-stream-2'], 'a second fetch replaces the first, not the drawn line');
  assert.match(streamsNote({ streams: first, leftOut: { noOrder: 0, small: 0, smallestKept: 3 } }), /They are a draft: set the corridor width and its source, draft the spine, and have another steward review the map\./);
  const editor = readFileSync(new URL('../components/woodland-map-editor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /STREAMS_NOTICE/);
  assert.match(editor, /withFetchedStreams\(/);
  const at = editor.indexOf('const fetchStreams');
  assert.ok(at > 0);
  const body = editor.slice(at, editor.indexOf('\n    });\n', at));
  assert.match(body, /edit\(/, 'the streams go into the draft');
  assert.doesNotMatch(body, /saveLayers|review|submit|\/api\//, 'fetching saves and reviews nothing');
});
