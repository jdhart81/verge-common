import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { OUTSIDE, WORLD_CREDIT, canDraw, heightTiles, placeOnEarth, worldShed } from '../lib/valley-maker.mjs';
import { cleanPlan } from '../lib/valley-plan.mjs';
import { MORE_TOWNS, calledTown, townIn, townOf, townsLike } from '../lib/valley-towns.mjs';
import { coverWords } from '../lib/landscape-words.mjs';
import { layerWords } from '../lib/layer-words.mjs';
import { inHectares, sizeWords, unitWords } from '../lib/valley-part.mjs';
import { drawValley } from '../self-hosted/valley-maker.mjs';
import { createValleyDrawing } from '../self-hosted/valley-drawing.mjs';
import { readWorldTowns, townRows } from '../self-hosted/world-towns.mjs';

const B = [-83.70, 9.88, -83.66, 9.91], code = '0346800359580';
const unit = {
  world: true, code, name: 'Turrialba', named: 'town', rings: [[[B[0], B[1]], [B[2], B[1]], [B[2], B[3]], [B[0], B[3]], [B[0], B[1]]]],
  country: { cover: 'woods', widths: 'elsewhere', region: 'Talamancan montane forests' }, lakes: [],
  pages: [{ features: [{ properties: { streamorde: 2 }, geometry: { type: 'LineString', coordinates: [[-83.69, 9.905], [-83.68, 9.895], [-83.67, 9.885]] } }] }],
};
function plan(of = unit) {
  const shed = worldShed(of), pixels = new Map(heightTiles(shed.box).tiles.map((t) => [t.key, new Uint8Array(256 * 256 * 4).fill(128)]));
  return cleanPlan(JSON.parse(JSON.stringify(drawValley({ shed, pages: of.pages, lakes: of.lakes, pixels, country: of.country }))));
}

await test('WM3 a landscape abroad is a living plan of the same engine, with its own sources', () => {
  const made = plan();
  assert.equal(made.slug, `living-${code}`);
  assert.equal(made.living, true); assert.equal(made.reviewed, undefined);
  assert.ok(made.acres > 0);
  assert.equal(made.title, 'The land around Turrialba');
  assert.ok(made.credit.startsWith(WORLD_CREDIT)); assert.match(made.credit, /RESOLVE/); assert.doesNotMatch(made.credit, /US Geological Survey|Environmental Protection/);
  assert.ok(made.credit.length <= 400);
  assert.equal(worldShed({ ...unit, name: 'Río Sirena', named: 'stream' }).title, 'Río Sirena watershed');
  assert.match(worldShed({ ...unit, name: null, named: null }).title, /no name yet/);
  assert.throws(() => worldShed({ ...unit, code: '0430010305' }), /not whole/, 'a US code is never taken');
  assert.equal(worldShed({ ...unit, rings: [[[-84, 9], [-83, 9], [-83, 10], [-84, 10], [-84, 9]]] }), null, 'too large to draw');
});
await test('WM4 tropical forest is woods, and the page says the widths were not set for it', () => {
  const made = plan();
  assert.equal(made.cover, 'woods'); assert.equal(made.widths, 'elsewhere');
  assert.match(coverWords(made).note, /ask a local ecologist/);
  assert.equal(coverWords({ cover: 'woods' }).note, '');
  assert.equal(plan({ ...unit, country: { cover: 'woods', region: 'New England-Acadian forests' } }).widths, undefined);
  assert.match(coverWords({ cover: 'open', widths: 'elsewhere' }).note, /not forest country/);
});
await test('WM6 outside the lower 48 a ready landscape is the only answer, and nothing is kept without one', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'world-')); let asked = 0;
  try {
    const at = placeOnEarth([-83.6801, 9.8999]);
    assert.deepEqual(at, [-83.68, 9.9]); assert.equal(canDraw(at), false); assert.equal(canDraw([-72.6, 44.2]), true);
    assert.throws(() => placeOnEarth([200, 9]));
    const make = () => createValleyDrawing({ root, draw: async () => { asked++; throw new Error('never'); } });
    const before = make();
    assert.deepEqual(await before.look(at, { start: true }), { state: 'failed', why: OUTSIDE, outside: true });
    assert.equal((await before.look(at)).outside, true);
    await mkdir(resolve(root, 'ready'));
    await writeFile(resolve(root, 'ready', `living-${code}.json.gz`), gzipSync(JSON.stringify(plan())));
    await writeFile(resolve(root, 'ready', 'index.json'), JSON.stringify([[code, ...B]]));
    const after = make();
    assert.deepEqual(await after.look(at, { start: true }), { state: 'ready', slug: `living-${code}` });
    assert.equal((await after.look(at)).slug, `living-${code}`, 'remembered');
    assert.equal(asked, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
await test('WM7 towns abroad are known once the file is there, and never mixed up with US ones', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'towns-'));
  try {
    assert.equal(await readWorldTowns(root), 0); assert.equal(townOf('Sutton, Quebec, Canada'), null);
    await mkdir(resolve(root, 'ready'));
    await writeFile(resolve(root, 'ready', 'towns.json'), JSON.stringify([{ state: 'Canada', short: 'CA', towns: ['Sutton|Quebec|-72.617|45.100|5', 'bad|x|y|z|1'] }, { state: 'Costa Rica', short: 'CR', towns: ['San José|San José|-84.083|9.933|8'] }]));
    assert.equal(await readWorldTowns(root), 2);
    const town = townOf('Sutton, Quebec, Canada');
    assert.deepEqual([...town.place], [-72.617, 45.1]); assert.equal(calledTown(town), 'Sutton'); assert.equal(calledTown({ name: 'Boone' }), 'Boone');
    assert.equal(townIn('Sutton, Quebec, Canada')?.label, 'Sutton, Quebec, Canada');
    assert.equal(townsLike('sutton, que')[0].label, 'Sutton, Quebec, Canada');
    assert.equal(townsLike('san jose')[0].label, 'San José, Costa Rica');
    assert.equal(townIn('Waitsfield, Vermont')?.label, 'Waitsfield, Vermont');
    assert.equal(townIn('Sutton, CA'), null, 'two letters are a state, never Canada');
    assert.equal(townIn('Bay Area, Canada'), null);
  } finally { delete globalThis[MORE_TOWNS]; await rm(root, { recursive: true, force: true }); }
  assert.deepEqual(townRows('nonsense'), []);
});
await test('WM8 sizes abroad are in hectares', () => {
  assert.equal(inHectares({ slug: `living-${code}` }), true); assert.equal(inHectares({ slug: 'living-0430010305' }), false); assert.equal(inHectares({ slug: 'living-043001030501' }), false); assert.equal(inHectares(null), false);
  assert.equal(`${sizeWords(50_000, true)} ${unitWords(true)}`, '5 hectares'); assert.equal(`${sizeWords(40468.564224)} ${unitWords()}`, '10 acres');
  const seen = { around: null, open: false, own: 0, neighbors: 0, acres: 28_900, joined: null };
  assert.match(layerWords(2, { ...seen, hectares: true }), /about 11,700 hectares\./); assert.match(layerWords(2, seen), /28,900 acres\./);
});
