import test from 'node:test';
import assert from 'node:assert/strict';
import { linkWords, painted, pathPieces } from '../lib/path-pieces.mjs';

const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// A straight path 10 km long and 200 m wide, in a landscape of 10 by 4 km
const land = { width: 10_000, height: 4000, path: [box(0, 1900, 10_000, 200)], across: 200 };

void test('PC2 parts that touch along the path are one piece, and land beside it joins nothing', () => {
  const two = pathPieces({ ...land, parts: [[box(1000, 1800, 500, 400)], [box(1500, 1800, 500, 400)]] });
  assert.equal(two.largest.parts, 2);
  assert.ok(Math.abs(two.largest.acres - 49.4) < 6, String(two.largest.acres));
  assert.equal(two.link, null, 'there is nothing else to reach');
  const off = pathPieces({ ...land, parts: [[box(1000, 100, 400, 400)]] });
  assert.equal(off.partAcres, 0); assert.equal(off.largest, null);
});
void test('PC3 the next link is the stretch of path between the largest piece and the next', () => {
  const p = pathPieces({ ...land, parts: [[box(1000, 1800, 500, 400)], [box(3000, 1800, 300, 400)]] });
  assert.equal(p.link.to, 'part'); assert.ok(p.link.metres > 1400 && p.link.metres < 1700, String(p.link.metres));
  assert.ok(p.link.cells.every((c) => p.on[c] && !p.live[c]), 'only path nobody added yet');
  assert.match(linkWords(p), /^In gold: about 1\.0 mile of path would join it to the next piece\.$/);
});
void test('PC1 a first part reaches for conserved land, and a scrap of it is not a goal', () => {
  const kept = pathPieces({ ...land, parts: [[box(1000, 1800, 500, 400)]], kept: [box(5000, 0, 2000, 4000)] });
  assert.equal(kept.link.to, 'kept'); assert.equal(kept.largest.kept, false); assert.match(linkWords(kept), /land already conserved/);
  assert.equal(pathPieces({ ...land, parts: [[box(1000, 1800, 500, 400)]], kept: [box(5000, 1900, 100, 50)] }).link, null);
  assert.equal(pathPieces({ ...land, parts: [[box(5000, 1800, 500, 400)]], kept: [box(5000, 0, 2000, 4000)] }).largest.kept, true);
  const none = pathPieces({ ...land, parts: [], kept: [box(5000, 0, 2000, 4000)] });
  assert.equal(none.largest, null); assert.equal(linkWords(none), '');
});
void test('PC4 a part smaller than a cell still stands on the path, and holes stay holes', () => {
  assert.ok(pathPieces({ ...land, parts: [[box(2010, 1990, 8, 8)]] }).largest);
  const g = painted([box(0, 0, 100, 100), box(30, 30, 40, 40)], 10, 10, 10);
  assert.equal(g[0], 1); assert.equal(g[55], 0);
});
