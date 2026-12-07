// The signed-in load measurement (scripts/signed-in-load.mjs):
//  SL1 it runs only against a loopback address;
//  SL2 what it creates is synthetic and says so, and its password is random and never written;
//  SL3 it stays under the app's own limits, so it measures the server and not a refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOOPBACK, PLAN, budget, summary, syntheticRing, target } from '../scripts/signed-in-load.mjs';
import { validateBoundary } from '../lib/monitoring.mjs';

const source = readFileSync(new URL('../scripts/signed-in-load.mjs', import.meta.url), 'utf8');

await test('SL1 only a loopback address is accepted', () => {
  assert.equal(target(), 'http://127.0.0.1:3100');
  for (const host of LOOPBACK) assert.equal(target(`http://${host}:3100/x`), `http://${host}:3100`);
  for (const bad of ['https://vergecommon.com', 'http://vergecommon.com', 'https://127.0.0.1:3100', 'http://127.0.0.1.example.com', 'http://10.0.0.5:3100', 'http://localhost.example.com', 'http://user@vergecommon.com@127.0.0.1.evil.test'])
    assert.throws(() => target(bad), /SL1/, bad);
  assert.throws(() => target('not a url'));
});

await test('SL2 what it makes is synthetic, and the password is random and never written', () => {
  for (const name of source.match(/name: [`'][^`']+[`']/g)) assert.match(name, /SYNTHETIC/, name);
  assert.match(source, /randomBytes\(24\)/);
  assert.doesNotMatch(source, /console\.(log|error)\([^)]*password/);
  assert.doesNotMatch(source, /writeFile|appendFile/);
  // the land is open ocean, a valid outline, and no two lots overlap
  const rings = Array.from({ length: PLAN.parcels }, (_, i) => syntheticRing(i));
  for (const ring of rings) {
    assert.doesNotThrow(() => validateBoundary({ type: 'Polygon', coordinates: [ring] }));
    for (const [lon, lat] of ring) assert.ok(lon > -41 && lon < -39 && lat > 29 && lat < 31);
  }
  assert.equal(new Set(rings.map((ring) => ring[0].join())).size, PLAN.parcels);
});

await test('SL3 a run stays under the per-address and per-member limits', () => {
  const { commands, requests } = budget();
  assert.equal(commands, 1 + PLAN.parcels * 2 + PLAN.writes);
  // 40 commands a minute per member: the set-up and the timed writes fall in different minutes
  assert.ok(1 + PLAN.parcels * 2 <= 40 && PLAN.writes <= 40);
  assert.match(source, /pause\(61_000\)/);
  // 1,200 requests a minute per address, with the pause splitting the run in two
  assert.ok(requests - PLAN.burst - PLAN.writes < 1200 && PLAN.burst + PLAN.writes < 1200);
  assert.deepEqual(summary([5, 1, 3, 2, 4]), { n: 5, medianMs: 3, p95Ms: 5, maxMs: 5 });
});
