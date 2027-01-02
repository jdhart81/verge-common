import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveSpine } from '@viridis/dfm-core';
import { cellRings, lighter, twice } from '../lib/cell-rings.mjs';
import { cleanPlan, planFrame, planRings, planSlug } from '../lib/valley-plan.mjs';
import { valleyPieces } from '../lib/valley-part.mjs';
import * as maker from '../lib/valley-maker.mjs';
import { drawValley, askMaps } from '../self-hosted/valley-maker.mjs';

const B = [-72.9, 44.1, -72.86, 44.13];
const shedAnswer = (code = '0499999999', box = B) => ({ features: [{ properties: { huc10: code, huc12: `${code}01`, name: 'Example Brook' }, geometry: { type: 'Polygon', coordinates: [[[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]], [box[0], box[1]]]] } }] });
const line = (order, ...at) => ({ type: 'Feature', properties: { streamorde: order }, geometry: { type: 'LineString', coordinates: at } });
const pages = [{ features: [
  line(2, [-72.88, 44.115], [-72.88, 44.11]), line(2, [-72.88, 44.11], [-72.88, 44.102]),
  line(1, [-72.89, 44.125], [-72.88, 44.115]), line(1, [-72.87, 44.125], [-72.88, 44.115]),
  line(1, [-72.5, 44.1], [-72.5, 44.2]), line(null, [-72.88, 44.12], [-72.881, 44.121]),
] }];
const shed = maker.shedFrom(shedAnswer(), 5);
const flat = () => { const data = new Uint8Array(256 * 256 * 4); for (let i = 0; i < data.length; i += 4) { data[i] = 129; data[i + 1] = i % 1024 < 512 ? 10 : 60; data[i + 3] = 255; } return data; };
const pixels = new Map(maker.heightTiles(shed.box).tiles.map(({ key }) => [key, flat()]));

await test('LM1, LM5 only a rounded place is asked about, and only in the lower 48 states', () => {
  assert.deepEqual(maker.askPlace([-72.59412, 44.51777]), [-72.59, 44.52]);
  for (const place of [[-157.85, 21.3], [2, 48]]) assert.throws(() => maker.askPlace(place), /lower 48/);
  for (const place of [null, [1], ['a', 2], [NaN, 44]]) assert.throws(() => maker.askPlace(place), /Say where/);
  assert.deepEqual(maker.askPlace([-110.97, 32.22]), [-110.97, 32.22]);
  const asked = [maker.regionQuery([-72.59, 44.52]), maker.shedQuery([-72.59, 44.52], 5), maker.streamsQuery(shed.box, 0), maker.lakesQuery(shed.box, 0), ...maker.heightTiles(shed.box).tiles.map((t) => t.url)];
  for (const url of asked) assert.match(url, /^https:\/\/(geodata\.epa\.gov|hydro\.nationalmap\.gov|elevation-tiles-prod\.s3\.amazonaws\.com)\//);
});
await test('LM2 lines outside the watershed or with no order are left out, and pieces of one stream are joined', () => {
  const lines = maker.streamLines(pages, shed);
  assert.deepEqual(lines.map((l) => l.properties.stream_order).sort((a, b) => a - b), [1, 1, 2]);
  assert.equal(lines.find((l) => l.properties.stream_order === 2).geometry.coordinates.length, 3);
  assert.throws(() => maker.streamLines([{ features: [] }], shed), /no stream/);
});
await test('LM2, LM3 the area is the engine’s corridors, overlaps once, without the lakes', () => {
  const lines = maker.streamLines(pages, shed), made = maker.corridorsOf(lines, deriveSpine), shape = maker.planShapes(shed, made);
  assert.equal(made.length, lines.length);
  const frame = planFrame(shed.box), area = (rings) => Math.abs(planRings(rings, frame).reduce((t, r) => t + twice(r), 0)) / 2;
  assert.ok(Math.abs(area(shape.corridor) / shape.m2 - 1) < 0.02, 'the outline holds what was counted');
  assert.ok(shape.m2 > 115 * 3000 && shape.m2 < 140 * 5500, `${shape.m2}`);
  const lake = [[[-72.9, 44.1], [-72.86, 44.1], [-72.86, 44.109], [-72.9, 44.109], [-72.9, 44.1]]];
  assert.ok(maker.planShapes(shed, made, [lake]).m2 < shape.m2 - 80_000);
});
await test('LM4, LM7 it says it is living, passes the plan check, and comes out the same twice', () => {
  const plan = drawValley({ shed, pages, pixels }), again = drawValley({ shed, pages, pixels }), clean = cleanPlan(plan);
  assert.deepEqual(plan, again);
  assert.equal(clean.living, true); assert.equal(clean.reviewed, undefined); assert.equal(clean.slug, 'living-0499999999');
  assert.throws(() => cleanPlan({ ...plan, reviewed: '2026-12-28' }), /reviewed/);
  assert.throws(() => cleanPlan({ ...plan, living: undefined, reviewed: '2026-12-28' }), /reviewed/, 'nobody can call it reviewed by its name');
  assert.throws(() => cleanPlan({ ...plan, slug: 'mad' }), /reviewed/);
  assert.equal(planSlug({ kind: 'public', url: 'https://dendriticforest.com/designs/living-0499999999/' }), null);
  const land = [[-72.885, 44.104], [-72.875, 44.104], [-72.875, 44.112], [-72.885, 44.112]];
  assert.ok(valleyPieces(land, clean).pieces.length > 1, 'the same picking works on it');
});
await test('LM6 a watershed too large gives way to the smaller one, or is refused', async () => {
  assert.equal(maker.shedFrom(shedAnswer('0499999999', [-73.4, 43.6, -72.4, 44.6]), 5), null);
  assert.throws(() => maker.shedFrom({ features: [] }, 5), /nothing at that place/);
  const seen = [], big = shedAnswer('0499999999', [-73.4, 43.6, -72.4, 44.6]);
  const answer = (value) => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(value)).buffer });
  await assert.rejects(askMaps([-72.59, 44.52], { fetchImpl: async (url) => { seen.push(url); return answer(big); } }), /too large/);
  assert.equal(seen.length, 2);
});
await test('cell rings close, keep corners apart and hold their holes', () => {
  const grid = [1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1], rings = cellRings((i) => grid[i] === 1, 4, 4);
  assert.equal(rings.reduce((t, r) => t + twice(r), 0) / 2, grid.reduce((a, b) => a + b));
  const square = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
  assert.equal(Math.abs(twice(lighter(square, 0.1))) / 2, 4);
});
await test('LM8 the ecoregion says whether a path is woods; anything else, or no answer, is open country', () => {
  const at = (code, name = 'Somewhere') => maker.regionFrom({ features: [{ attributes: { NA_L1CODE: code, US_L3NAME: name } }] });
  for (const code of ['5', '6', '7', '8', '13']) assert.equal(at(code).cover, 'woods', code);
  for (const code of ['9', '10', '11', '12', '15', undefined]) assert.equal(at(code).cover, 'open', code);
  assert.deepEqual(maker.regionFrom({ features: [] }), { cover: 'open' });
  assert.equal(at('9', 'Western Corn Belt Plains').region, 'Western Corn Belt Plains');
  const w = { cover: 'woods', region: 'Hills' }, o = { cover: 'open', region: 'Plains' };
  assert.deepEqual(maker.mostly([o, w, w]), w, 'a town at the foot of the hills does not decide'); assert.deepEqual(maker.mostly([w, o]), o); assert.deepEqual(maker.mostly([]), { cover: 'open' });
  const places = maker.samplePlaces(shed); assert.ok(places.length >= 1 && places.length <= 15);
  assert.equal(maker.coverAt([-72.59, 44.52]), 'woods'); assert.equal(maker.coverAt([-93.6, 42]), null, 'asked for');
});

await test('LM4 a very long watershed name is cut between words, so its plan is not refused', () => {
  const long = 'Canal Point Canal-West Palm Beach Canal-Hillsboro Canal-North New River Canal';
  for (const name of [long, 'X'.repeat(90), 'City of Winooski', 'Mad River', 'Poultney River-Head of Lake Champlain']) {
    const short = maker.shortName(name);
    assert.ok(short.length > 0 && short.length <= 45 && `the ${short} watershed`.length <= 60, short);
  }
  assert.equal(maker.shortName(long), 'Canal Point Canal-West Palm Beach Canal');
  assert.equal(maker.shortName('City of Winooski'), 'Winooski');
  assert.equal(maker.shortName('Poultney River-Head of Lake Champlain'), 'Poultney River-Head of Lake Champlain');
});

await test('LM9 the path follows streams: canals, ditches, pipes and buried drains are left out', () => {
  const shed = maker.shedFrom(shedAnswer(), 5), at = (y, ftype) => ({ ...line(2, [-72.895, y], [-72.865, y]), properties: { streamorde: 2, ...(ftype ? { ftype } : {}) } });
  const kept = maker.streamLines([{ features: [at(44.105, 460), at(44.11, 336), at(44.115, 428), at(44.12, 420), at(44.125, 558), at(44.128)] }], shed);
  assert.deepEqual(kept.map((f) => f.geometry.coordinates[0][1]), [44.105, 44.125, 44.128]);
  assert.match(new URL(maker.streamsQuery(shed.box, 0)).searchParams.get('outFields'), /ftype/);
  assert.throws(() => maker.streamLines([{ features: [at(44.11, 336)] }], shed), /no stream there/);
});
