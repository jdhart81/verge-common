import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAddressSearch, handleAddress, tidyAddress } from '../self-hosted/address-search.mjs';
import { farWords, linkToPath } from '../lib/path-link.mjs';
import { planFrame, planRings } from '../lib/valley-plan.mjs';
import { exampleValley } from './helpers/example-valley.mjs';

const match = (label, x, y) => ({ matchedAddress: label, coordinates: { x, y } }), answer = (matches) => async () => new Response(JSON.stringify({ result: { addressMatches: matches } }));
await test('AD3 an address comes back as people write it, with its place and the nearest town', async () => {
  assert.equal(tidyAddress('12 MAIN ST, WAITSFIELD, VT, 05673'), '12 Main St, Waitsfield, VT 05673');
  const { addresses } = await createAddressSearch({ fetchImpl: answer([match('12 MAIN ST, WAITSFIELD, VT, 05673', -72.8235409, 44.1909363), match('12 MAIN ST, WAITSFIELD, VT, 05673', -72.8, 44.1), match('NO PLACE', undefined, 4)]) }).find(' 12  Main St Waitsfield VT ');
  assert.equal(addresses.length, 1);
  assert.deepEqual(addresses[0].place, [-72.82354, 44.19094]);
  assert.equal(addresses[0].town.label, 'Waitsfield, Vermont');
});
await test('AD3 the town whose landscape holds the address goes before a nearer one', async () => {
  const plan = exampleValley(), [w, s, e, n] = plan.box, middle = [(w + e) / 2, (s + n) / 2];
  const near = () => [{ name: 'Near', state: 'X', label: 'Near, X', place: [e + 1, n + 1] }, { name: 'Same', state: 'X', label: 'Same, X', place: middle }];
  const find = (ready) => createAddressSearch({ fetchImpl: answer([match('1 A ST, B, VT, 05000', ...middle)]), near, ready }).find('1 A st B VT');
  assert.equal((await find({ holding: async () => plan })).addresses[0].town.name, 'Same');
  assert.equal((await find({ holding: async () => { throw new Error('x'); } })).addresses[0].town.name, 'Near');
  assert.equal((await find(null)).addresses[0].town.name, 'Near');
});
await test('AD1, AD4 words that are no address are refused, and a quiet Bureau is said plainly', async () => {
  const never = createAddressSearch({ fetchImpl: () => { throw new Error('asked'); } });
  for (const bad of ['', 'Waitsfield', '12', '12 <script> st', 'x'.repeat(200), null]) await assert.rejects(never.find(bad), { status: 400 });
  for (const fetchImpl of [async () => new Response('', { status: 504 }), async () => new Response('{}'), async () => { throw new Error('off'); }]) await assert.rejects(createAddressSearch({ fetchImpl }).find('12 Main St Waitsfield VT'), { status: 503 });
});
await test('AD2 it is read from the body alone, writes nothing to a log, and is limited', async () => {
  const said = [], log = ['log', 'error', 'warn'].map((k) => [k, console[k]]); for (const [k] of log) console[k] = (...a) => said.push(a);
  const json = (status, body) => ({ status, body }), search = createAddressSearch({ fetchImpl: answer([]) }), body = (o) => async () => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o));
  const ask = (more) => handleAddress({ req: { method: 'POST' }, search, client: 'c', readBody: body({ address: '12 Main St Waitsfield VT' }), json, rateLimit: () => true, ...more });
  assert.deepEqual(await ask(), { status: 200, body: { addresses: [] } });
  assert.equal((await ask({ req: { method: 'GET' } })).status, 405);
  assert.equal((await ask({ rateLimit: () => false })).status, 429);
  assert.equal((await ask({ readBody: body('{') })).status, 400);
  assert.equal((await ask({ readBody: body('null') })).status, 400);
  for (const [k, f] of log) console[k] = f;
  assert.deepEqual(said, []);
});
await test('AD5 the link is the shortest way to the path, nothing on it, and none outside the landscape', () => {
  const plan = exampleValley(), frame = planFrame(plan.box), rings = planRings(plan.corridor, frame), [w, s, e, n] = plan.box;
  let off = 0, on = 0;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const place = [w + ((e - w) * i) / 12, s + ((n - s) * j) / 12], link = linkToPath(plan, place);
    if (!link) continue;
    if (link.metres === 0) { on++; continue; }
    off++;
    const [x, y] = frame.toMetres(place), [u, v] = frame.toMetres(link.to);
    assert.ok(Math.abs(Math.hypot(u - x, v - y) - link.metres) < 0.5);
    for (const r of rings) for (const p of r) assert.ok(Math.hypot(p[0] - x, p[1] - y) >= link.metres - 0.5);
  }
  assert.ok(off > 10 && on > 0, `${off} ${on}`);
  assert.equal(linkToPath(plan, [e + 1, n + 1]), null); assert.equal(linkToPath(null, [0, 0]), null);
  assert.deepEqual([10, 120, 300, 800, 1609, 2500, 8000].map(farWords), ['about 50 feet', 'about 400 feet', 'about 1000 feet', 'about half a mile', 'about 1 mile', 'about 1.5 miles', 'about 5 miles']);
});
