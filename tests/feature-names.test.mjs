// Corridor check sentences use the names people gave their features (FN1 to FN3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { featureNames, withNames } from '../lib/feature-names.mjs';

const A = '4c9bb15b-fa11-4335-83b9-a7266f9e5fb1', B = '55bc563b-c6b4-4784-be9c-ece87a7d370d', H = '7b1d0c5e-4f55-4c0b-8b1a-0a1b2c3d4e5f';
const f = (dfm_id, name) => ({ type: 'Feature', geometry: null, properties: { dfm_id, ...(name === undefined ? {} : { name }) } });

await test('FN1 FN2 a lost link reads with names, and an unnamed ID stays as it is', () => {
  const names = featureNames({ coreAreas: [f(A, 'North heart'), f(B, ' South heart ')], retained: null }, [f(H, 'Winter cut')]);
  assert.equal(withNames(`Link ${A}–${B} is lost (caused by ${H}).`, names), 'Link North heart–South heart is lost (caused by Winter cut).');
  const some = featureNames({ coreAreas: [f(A, 'North heart'), f(B)] });
  assert.equal(withNames(`Cores ${A} and ${B} are not linked at 100 m.`, some), `Cores North heart and ${B} are not linked at 100 m.`);
  assert.equal(withNames('Nothing to name.', names), 'Nothing to name.');
  assert.equal(featureNames(null).size, 0);
});

await test('FN1 an ID that is part of another is not replaced inside it', () => {
  const names = featureNames({ coreAreas: [f('core-1', 'East'), f('core-12', 'West')] });
  assert.equal(withNames('Link core-1–core-12 is lost.', names), 'Link East–West is lost.');
});

await test('FN3 the screens name mapped features and units, never woodlots', async () => {
  for (const file of ['components/woodland-panel.tsx', 'components/woodland-map-editor.tsx']) {
    const text = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    const calls = [...text.matchAll(/featureNames\(([^;]*?)\)/g)].map((m) => m[1]);
    assert.ok(calls.length >= 1, file);
    for (const call of calls) assert.doesNotMatch(call, /parcel/i, file);
    assert.match(text, /withNames\(r, names\)/, file);
  }
});
