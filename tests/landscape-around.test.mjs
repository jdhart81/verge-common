import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GROUPS, aroundFits, aroundFrom, coverGrid, coverQuery, lifeQuery, plainKind, roadSign, shapeQueries, thin } from '../lib/landscape-around.mjs';
import { packRing, planFrame, planRings } from '../lib/valley-plan.mjs';
import { createAround, gather, packAround } from '../self-hosted/landscape-around.mjs';
import vegetation from '../content/vegetation.json' with { type: 'json' };

const box = [-73, 44, -72.9, 44.08], frame = planFrame(box), at = (u, v) => [box[0] + u * 0.1, box[3] - v * 0.08];
const ring = (a, b, c, d) => [at(a, b), at(c, b), at(c, d), at(a, d), at(a, b)];
const plan = { schema: 1, slug: 'living-0101010101', version: 'v1', box, corridor: [packRing(ring(0.1, 0.4, 0.9, 0.6), box)], shed: [packRing(ring(0.05, 0.05, 0.95, 0.95), box)] };
const f = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties }), page = (...features) => [{ features }];
const code = (kind) => Number(vegetation.now.split(';').map((s) => s.split('|')).find(([, k]) => Number(k) === kind)[0]);
const { nx, ny } = coverGrid(box), grid = (left, right) => Int16Array.from({ length: nx * ny }, (_, i) => (i % nx < nx / 2 ? left : right));
const natural = Number(vegetation.natural.split('|')[0]);
const life = Object.fromEntries(GROUPS.map((g) => [g.id, { total_results: 2, results: [{ count: 9, taxon: { name: 'Acer rubrum', preferred_common_name: 'Red Maple' }, location: '44.01,-72.95' }] }]));
const found = () => ({
  main: page(), second: page(f({ type: 'LineString', coordinates: [at(0.5, 0.1), at(0.5, 0.9)] }, { NAME: 'State Rte 100' })), minor: page(f({ type: 'LineString', coordinates: [at(0.2, 0.2), at(0.3, 0.2)] })), rail: page(), trails: page(),
  peaks: page(f({ type: 'Point', coordinates: at(0.4, 0.2) }, { gaz_name: 'Bald Hill', gaz_featureclass: 'Summit' }), f({ type: 'Point', coordinates: at(0.99, 0.99) }, { gaz_name: 'Far Hill', gaz_featureclass: 'Summit' })),
  streams: page(f({ type: 'LineString', coordinates: [at(0.1, 0.5), at(0.5, 0.5), at(0.9, 0.5)] }, { streamorde: 4, gnis_name: 'Clear River' })), lakes: page(),
  kept: page(f({ type: 'Polygon', coordinates: [ring(0.6, 0.3, 0.8, 0.7)] }, { Unit_Nm: 'Big Woods Wilderness', GAP_Sts: '1', Category: 'Designation' }), f({ type: 'Polygon', coordinates: [ring(0.1, 0.1, 0.2, 0.2)] }, { Unit_Nm: 'Smith Family Easement', GAP_Sts: '2', Category: 'Easement' }), f({ type: 'Polygon', coordinates: [ring(0.3, 0.3, 0.4, 0.7)] }, { Unit_Nm: 'Jones Proposed Wilderness', GAP_Sts: '1', Category: 'Proclamation' })),
  now: grid(code(1), code(4)), natural: grid(natural, natural), life,
});

void test('AR1 only the box of the landscape is asked about', () => {
  for (const url of [...Object.values(shapeQueries(box)).map((q) => q(0)), lifeQuery(box, '3'), coverQuery(box, 'now'), coverQuery(box, 'natural')]) { const u = new URL(url); assert.equal(u.protocol, 'https:'); assert.doesNotMatch(url, /living-|coop|slug/); assert.match(decodeURIComponent(url), /-73/); }
});
void test('AR5, AR6 what the maps show, as shares of the path', () => {
  const a = aroundFrom(plan, found(), Date.UTC(2026, 11, 30));
  assert.deepEqual(a.missing, []); assert.equal(a.at, '2026-12-30');
  assert.ok(Math.abs(a.path.woods - 50) <= 2 && Math.abs(a.path.farmed - 50) <= 2); assert.ok(Math.abs(a.path.conserved - 25) < 2, String(a.path.conserved));
  assert.equal(a.roads.crossings, 1); assert.deepEqual(a.roads.signs.map((s) => s.text), ['Route 100']); assert.deepEqual(a.water.signs.map((s) => s.text), ['Clear River']);
  assert.deepEqual(a.peaks.map((p) => p.text), ['Bald Hill'], 'only high places inside the watershed');
  const back = planRings(a.roads.main, frame)[0]; assert.ok(Math.abs(back[0][0] - frame.width / 2) < 2);
  assert.doesNotMatch(JSON.stringify({ ...a, cover: null }), /old.growth|habitat/i);
});
void test('AR3 plants and animals carry no place', () => {
  const a = aroundFrom(plan, found(), 0);
  assert.equal(a.life[0].most[0].name, 'Red Maple'); assert.deepEqual(Object.keys(a.life[0].most[0]).toSorted((x, y) => x.localeCompare(y)), ['latin', 'name', 'seen']);
  assert.doesNotMatch(JSON.stringify(a.life), /44\.01|location/);
});
void test('AR4 no easement is named, and proposed land is not counted as conserved', () => {
  const a = aroundFrom(plan, found(), 0);
  assert.deepEqual(a.kept.signs.map((s) => s.text), ['Big Woods Wilderness']); assert.equal(a.kept.wild.length, 2);
  assert.doesNotMatch(JSON.stringify({ ...a, cover: null }), /Smith|Jones/);
});
void test('AR2 a silent source is named as missing and nothing takes its place', () => {
  const a = aroundFrom(plan, { ...found(), kept: undefined, now: undefined, lakes: undefined, life: { birds: life.birds } }, 0);
  assert.deepEqual(a.missing.toSorted((x, y) => x.localeCompare(y)), ['cover', 'kept', 'lakes', 'life']);
  for (const k of ['kept', 'cover', 'life', 'path']) assert.equal(a[k], undefined);
  assert.equal(a.credits.length, 3, 'only sources that answered are credited');
});
void test('road signs and plain names for vegetation', () => {
  assert.deepEqual(['US Hwy 2 E', 'I- 89', 'State Hwy 206', 'State Rte 100', 'Main St', 'Hwy 83', 'E Idaho St'].map(roadSign), ['US 2', '', 'Hwy 206', 'Route 100', '', 'Hwy 83', '']);
  assert.equal(roadSign('I-89'), 'I-89');
  assert.equal(plainKind('Laurentian-Acadian Northern Hardwoods Forest'), 'Maple-beech-birch Forest'); assert.equal(plainKind('Rocky Mountain Montane Riparian Systems'), 'Streamside woods and thickets');
  assert.equal(plainKind('Northern Rocky Mountain Dry-Mesic Montane Mixed Conifer Forest-Larch'), 'Mixed Conifer Forest: Larch');
  assert.equal(thin([[0, 0], [5, 0.1], [10, 0]], 1).length, 2);
});
void test('AR2, AG4 gathering goes on when a source fails, and the file is packed as a picture', async () => {
  const asked = [];
  const { found: got, trouble } = await gather(plan, { pause: 0, tries: 1, fetchImpl: async (url) => {
    asked.push(url);
    if (url.includes('tigerweb')) return new Response('busy', { status: 503 });
    if (url.includes('exportImage')) { const g = grid(code(1), code(4)); return new Response(Buffer.from(g.buffer)); }
    if (url.includes('inaturalist')) return Response.json({ total_results: 0, results: [] });
    return Response.json({ features: [] });
  } });
  assert.ok(trouble.length >= 4); const file = packAround(plan, got, 0);
  assert.ok(file.missing.includes('roads')); assert.match(file.cover.picture, /^data:image\/png;base64,/); assert.equal(file.cover.cells, undefined); assert.ok(aroundFits(file, plan));
  assert.equal(asked.filter((u) => u.includes('inaturalist')).length, GROUPS.length);
});
void test('AG2, AG3 kept beside the plan, asked for first, and never replaced by less', async () => {
  const root = await mkdtemp(join(tmpdir(), 'around-')), other = { ...plan, slug: 'living-0202020202' }, plans = { get: async (s) => [plan, other].find((p) => p.slug === s) ?? null };
  let now = Date.now(), missing = ['life']; const done = [];
  const make = () => createAround({ root, plans, list: async () => [plan.slug, other.slug], now: () => now, work: async (p) => { done.push(p.slug); return { schema: 1, slug: p.slug, box: p.box, missing, made: done.length }; } });
  const a = make();
  assert.equal(await a.get(other.slug), null); assert.equal(await a.get('../x'), null); assert.equal(await a.get('nothing'), null);
  assert.equal(await a.tick(), other.slug, 'the one somebody looked at'); assert.equal(await a.tick(), plan.slug); assert.equal(await a.tick(), null);
  assert.equal((await a.get(plan.slug)).made, 2); assert.deepEqual(await readdir(root), ['around']);
  now = Date.now() + 2 * 86_400_000; missing = ['life', 'kept'];
  assert.equal(await a.tick(), plan.slug); assert.equal((await a.get(plan.slug)).made, 2, 'the fuller file stays');
  assert.equal(JSON.parse(await readFile(join(root, 'around', `${plan.slug}.json`), 'utf8')).slug, plan.slug);
});
