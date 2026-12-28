import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { letters, personColor, quietHills, valley } from '../lib/landscape.mjs';

const read = (path) => readFileSync(new URL(path, new URL('../', import.meta.url)), 'utf8');
const art = JSON.parse(read('content/landscape.json'));
const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

void test('LK1 one drawing for the website and both apps, inside its frame', () => {
  assert.match(read('ios/VergeCommon.xcodeproj/project.pbxproj'), /content\/landscape\.json/);
  assert.match(read('android/app/src/main/java/org/vergecommon/app/Stores.kt'), /landscape\.json/);
  const [wide, high] = art.size;
  for (const ridge of ['far', 'mid', 'near', 'front']) { assert.equal((art[ridge].length - 1) * art.step, wide, ridge); assert.ok(art[ridge].every((y) => y > 0 && y < high), ridge); }
  assert.deepEqual(Object.keys(art.seasons).sort(), ['autumn', 'night', 'spring', 'summer', 'winter']);
  const orders = art.trees.map((t) => t[4]);
  assert.ok(orders.filter((n) => n === 0).length > 10 && orders.filter((n) => n > 0).length > 10);
  for (const season of Object.keys(art.seasons)) { const v = valley(season); assert.equal(v.trees.length, art.trees.length); assert.doesNotMatch(JSON.stringify(v), /NaN|undefined|null/); }
});
void test('LK2 letters can be read on every sky, on moss, on paper and on each neighbor’s color', () => {
  for (const [name, c] of Object.entries(art.seasons)) for (const sky of c.sky) assert.ok(contrast(c.ink, sky) >= 4.5, `${name} ${sky}`);
  for (const color of art.people) assert.ok(contrast('#ffffff', color) >= 4.5, color);
  for (const [ink, under] of [['#17513B', '#DDEBD9'], ['#17513B', '#F4F1EA'], ['#9AD3B5', '#1F3D2E'], ['#B0334F', '#FFFFFF'], ['#07301F', '#9AD3B5']]) assert.ok(contrast(ink, under) >= 4.5, `${ink} on ${under}`);
});
void test('LK3 the website’s trees stand still for a person who asked for less motion', () => {
  assert.match(read('components/look.css'), /prefers-reduced-motion: reduce\) \{ \.valley \.grows \{ animation: none/);
});
void test('LK4 a name has one color, the same as in the apps', () => {
  // The same three are in ios/Tests and android CoreTest.
  assert.deepEqual(['Nora Alder', 'Ed', 'Åsa Öberg'].map(personColor), ['#345A9A', '#345A9A', '#3F6B1F']);
  assert.deepEqual(['Nora Alder', ' ed ', 'Åsa van Öberg', '"Sam" (Mill)', '🌲'].map(letters), ['NA', 'E', 'ÅV', 'SM', '']);
  assert.ok(new Set(['Ana', 'Ben', 'Cleo', 'Dov', 'Eve', 'Finn', 'Gus', 'Hana'].map(personColor)).size >= 4);
});
void test('LK5 the hills under the progress picture hold no words and no numbers of a co-op', () => {
  assert.equal(quietHills.length, 0); assert.match(quietHills(), /^(<path d="[\d. MLZ-]+" fill="#[0-9a-f]{6}"\/>){2}$/);
});
