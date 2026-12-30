import test from 'node:test';
import assert from 'node:assert/strict';
import { layerWords } from '../lib/layer-words.mjs';

const seen = { around: null, open: false, own: 0, neighbors: 0, acres: 30_501, joined: null };
const around = { path: { woods: 65, farmed: 15, built: 9 }, cover: { land: { trees: 53, farmed: 22, built: 11 } } };
const largest = (more) => ({ largest: { acres: 164.6, parts: 3, kept: false, cells: [], ...more }, link: null });
void test('AR2 each layer says what is known and leaves out the rest', () => {
  assert.equal(layerWords(1, seen), 'The land as it is today.');
  assert.match(layerWords(1, { ...seen, around }), /53% under trees, 22% farmed/);
  assert.equal(layerWords(2, seen), 'One branching path, about 30,500 acres.');
  assert.match(layerWords(2, { ...seen, around }), /The 65% in dark green is under trees already/);
  assert.doesNotMatch(layerWords(2, { ...seen, around, open: true }), /trees/, 'open country is not measured in trees');
});
void test('the growing layer promises nothing that is not there', () => {
  assert.match(layerWords(3, seen), /Nobody has added a part yet/);
  assert.equal(layerWords(3, { ...seen, own: 1, joined: largest({ parts: 1 }) }), 'Your part stands here.');
  assert.match(layerWords(3, { ...seen, neighbors: 3, joined: largest({ kept: true }) }), /about 165 acres in one, joined to land already conserved/);
  for (const n of [1, 2, 3]) assert.doesNotMatch(layerWords(n, { ...seen, around, own: 1, joined: largest() }), /old.growth|certif|habitat|\$/i);
});
