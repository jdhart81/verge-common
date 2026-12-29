import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import * as engine from '@viridis/dfm-core';
import * as maker from '../lib/valley-maker.mjs';
import { DRAFT, firstBreaks, landAccount, planFiles, roadBreaks, roadsFrom, townPlan } from '../lib/town-plan.mjs';
import { drawValley } from '../self-hosted/valley-maker.mjs';
import { makeDue, valleysOf } from '../self-hosted/town-plan.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const B = [-72.9, 44.1, -72.86, 44.13], square = ([w, s, e, n]) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const line = (order, ...at) => ({ type: 'Feature', properties: { streamorde: order }, geometry: { type: 'LineString', coordinates: at } });
const shed = maker.shedFrom({ features: [{ properties: { huc10: '0499999999', name: 'Example Brook' }, geometry: square(B) }] }, 5);
const pages = [{ features: [line(2, [-72.88, 44.115], [-72.88, 44.102]), line(1, [-72.89, 44.125], [-72.88, 44.115]), line(1, [-72.87, 44.125], [-72.88, 44.115])] }];
const flat = new Uint8Array(256 * 256 * 4).fill(129), pixels = new Map(maker.heightTiles(shed.box).tiles.map(({ key }) => [key, flat]));
const maps = { shed, pages, lakes: [], pixels }, plan = drawValley(maps);
const road = (id, code, at, more = {}) => ({ type: 'Feature', properties: { permanent_identifier: id, mtfcc_code: code, ...more }, geometry: { type: 'LineString', coordinates: at } });
const roads = roadsFrom([
  { layer: 30, features: [road('a', 'S1200', [[-72.89, 44.108], [-72.87, 44.108]], { state_route: '100' }), road('a', 'S1200', [[-72.89, 44.108], [-72.87, 44.108]])] },
  { layer: 32, features: [road('b', 'S1400', [[-72.889, 44.12], [-72.881, 44.12]], { name: '<b>Hill</b> Rd' }), road('c', 'S1740', [[-72.89, 44.105], [-72.87, 44.105]])] },
]);
const units = [{ properties: { FeatClass: 'Easement', Mang_Type: 'NGO' }, geometry: square([-72.9, 44.1, -72.88, 44.13]) }, { properties: { FeatClass: 'Fee', Mang_Type: 'STAT' }, geometry: square([-72.9, 44.115, -72.88, 44.13]) }, { properties: { FeatClass: 'Proclamation', Mang_Type: 'FED' }, geometry: square(B) }];
const t = townPlan({ maps, plan, roads, units, engine, made: '2026-12-28' }), files = planFiles(plan, t, { town: 'Elmore, Vermont' });

await test('TP3, TP4 public roads once each, and breaks ranked by the path above them', () => {
  assert.deepEqual(roads.map((r) => r.properties.name), ['Route 100', '<b>Hill</b> Rd']);
  assert.deepEqual([t.linesCrossed, t.crossings], [2, 2]);
  assert.deepEqual(t.breaks.map((b) => b.road), ['Route 100', '<b>Hill</b> Rd']);
  assert.ok(t.breaks[0].aboveHa > t.breaks[1].aboveHa);
  assert.ok(Math.abs(t.breaks[0].place[1] - 44.108) < 1e-4 && Math.abs(t.breaks[0].place[0] + 72.88) < 1e-4);
  const chain = roadBreaks({ lines: [], roads: [], branches: [], crossed: [] });
  assert.deepEqual(chain, []);
  assert.equal(firstBreaks(t.breaks, plan.box).length, 1, 'one for each stretch');
});
await test('TP3 whose ground: fee land over an easement, planning boundaries left out, the whole valley counted', () => {
  const rows = Object.fromEntries(t.land.map((r) => [r.name, r.valleyHa])), all = t.land.reduce((s, r) => s + r.valleyHa, 0);
  assert.equal(rows.Federal, undefined);
  assert.ok(Math.abs(rows.State / (all / 4) - 1) < 0.05); assert.ok(Math.abs(rows['Private land under a conservation easement'] / (all / 4) - 1) < 0.05);
  assert.ok(Math.abs(all / shed.hectares - 1) < 0.02);
  assert.equal(landAccount({ ...plan, units: [] }).length, 1);
});
await test('TP2, TP5, TP6 every sheet says draft, what falls short is said, and nothing is claimed for animals', () => {
  const page = files['town-plan.html'];
  assert.equal(page.split(DRAFT).length - 1, 5); assert.equal((page.match(/<section>/g) ?? []).length, 4);
  assert.doesNotMatch(page, /certified|\bAI\b|guarantee|\$/i); assert.match(page, /structural connectivity only/); assert.match(page, /no claim about species movement/);
  const odd = planFiles(plan, t, { town: '<b>Hill</b>' })['town-plan.html'];
  assert.match(odd, /&lt;b&gt;Hill&lt;\/b&gt;/); assert.doesNotMatch(odd, /<script|<b>Hill/);
  const bare = townPlan({ maps, plan, roads: [], units: null, engine, made: '2026-12-28' });
  assert.equal(bare.crossings, null); assert.equal(bare.land, null); assert.ok(bare.reasons.length >= 2);
  assert.match(planFiles(plan, bare)['town-plan.html'], /still to do/);
});
await test('TR1, TR2, TP1 one plan for each valley a co-op is in, once, and nothing of the co-op in it', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'town-')), db = new DatabaseSync(':memory:'), { reviewed: _r, ...shape } = exampleValley();
  db.exec('CREATE TABLE workspaces (id TEXT, name TEXT, region TEXT, visibility TEXT, state_json TEXT)');
  const add = (region, visibility = 'private') => db.prepare('INSERT INTO workspaces VALUES (?,?,?,?,?)').run('id-secret', 'Secret Woods', region, visibility, JSON.stringify({ members: [{ name: 'Secret Person' }] }));
  add('Elmore, Vermont'); add('Elmore, Vermont'); add('Barton, Vermont', 'archived'); add('Whitefish, Montana'); add('Nowhere');
  const drawn = { ...shape, slug: 'living-0499999999', living: true, of: { hectares: 100, lines: 5 } }, valleys = await valleysOf(db, { get: async () => null });
  assert.equal(valleys.length, 2);
  await mkdir(join(dataDir, 'valley-plans')); await writeFile(join(dataDir, 'valley-plans', 'living-0499999999.json'), JSON.stringify(drawn));
  await writeFile(join(dataDir, 'valley-plans', 'places.json'), JSON.stringify({ [valleys[0].place.join()]: { slug: drawn.slug, at: 1 } }));
  const made = [], said = [], make = async (place, { town }) => { made.push([place.join(), town]); return { t: { slug: drawn.slug, version: drawn.version }, files }; };
  assert.equal(await makeDue({ db, dataDir, make, say: (x) => said.push(x) }), 0); await makeDue({ db, dataDir, make, say: () => {} });
  assert.equal(made.length, 1); assert.ok(said.some((x) => /not drawn yet/.test(x)));
  const at = join(dataDir, 'town-plans', `${drawn.slug}-${drawn.version}`);
  assert.deepEqual((await readdir(at)).sort(), Object.keys(files).sort());
  for (const name of await readdir(at)) assert.doesNotMatch(await readFile(join(at, name), 'utf8'), /Secret|id-secret/);
  assert.equal(await makeDue({ db, dataDir: await mkdtemp(join(tmpdir(), 'town-')), make, say: () => {} }), 0);
});
