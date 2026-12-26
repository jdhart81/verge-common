// Drawing land by tapping corners (lib/draw-land.mjs):
//  DP1 the aerial photo is asked for only after its button is pressed;
//  DP2 the note says who sees what beforehand, and the outline stays above the photo;
//  DP3 tap adds, drag moves, Undo removes the last, Start again clears; one outline for both editors;
//  DP4 plain words: what to do, how many corners, and the size from three corners on;
//  DP5 drawing sends nothing;
//  RC1, RC3 a chosen corner can be removed, and the outline always matches the map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_DRAWN_HECTARES, PHOTO_BUTTON_NOTE, chosenCorner, corners, drawWords, movedCorner, withCorner, withoutCorner, withoutLast } from '../lib/draw-land.mjs';
import { draftPoints } from '../lib/boundary-editor.mjs';
import { PHOTO_SOURCE } from '../lib/land-overlay.mjs';
import { quickStart } from '../lib/quick-start.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const map = read('../components/boundary-map.tsx');
const screen = read('../components/draw-land.tsx');
const square = [[-40, 30], [-39.996, 30], [-39.996, 30.003], [-40, 30.003]];
const drawn = (points) => points.reduce((text, point) => withCorner(text, point), '');

await test('DP1 the photo source exists only after the button is pressed', () => {
  assert.match(map, /const \[photo, setPhoto\] = useState\(false\);/);
  assert.match(map, /if \(photo && !m\.getSource\('photo'\)\) \{\s*m\.addSource\('photo'/);
  assert.equal((map.match(/addSource\('photo'/g) ?? []).length, 1, 'added in one place only');
  assert.doesNotMatch(map.slice(0, map.indexOf('DP1, DP2')), new RegExp(PHOTO_SOURCE.host.replaceAll('.', '\\.')));
  assert.match(map, /setLayoutProperty\('photo', 'visibility', photo \? 'visible' : 'none'\)/);
  assert.match(map, /\{props\.photoToggle && \(\s*<Button/);
  // a map that does not ask for the toggle never offers it
  assert.doesNotMatch(read('../components/boundary-editor.tsx'), /photoToggle/);
});

await test('DP2 the note comes before the press, and the outline stays above the photo', () => {
  assert.match(PHOTO_BUTTON_NOTE, /US Geological Survey/);
  assert.match(PHOTO_BUTTON_NOTE, /internet address and the area you look at/);
  assert.match(PHOTO_BUTTON_NOTE, /Your outline is not sent/);
  assert.match(map, /\{props\.photoToggle && !photo && \(\s*<p className="small" data-photo-note>\s*\{photoOutside \? PHOTO_OUTSIDE : PHOTO_BUTTON_NOTE\}/);
  assert.match(map, /m\.addLayer\(\{ id: 'photo', type: 'raster', source: 'photo' \}, m\.getLayer\('land-fill'\) \? 'land-fill' : 'boundary-fill'\);/);
});

await test('DP3 tap, drag, undo and clear keep one outline', () => {
  let text = '';
  text = withCorner(text, [-40.00000049, 30.1234567891]);
  assert.deepEqual(draftPoints(text), [[-40, 30.123457]], 'no stray float digits');
  text = drawn(square);
  assert.deepEqual(corners(text).points, square);
  assert.deepEqual(JSON.parse(text).coordinates[0].at(-1), square[0], 'the ring is closed for the coordinate editor');
  text = movedCorner(text, 2, [-39.995, 30.004]);
  assert.deepEqual(corners(text).points[2], [-39.995, 30.004]);
  for (const bad of [-1, 4, 1.5, '1']) assert.equal(movedCorner(text, bad, [0, 0]), text);
  text = withoutLast(text);
  assert.equal(corners(text).points.length, 3);
  assert.equal(withoutLast(withoutLast(withoutLast(text))), '');
  assert.equal(withoutLast(''), '');
  const full = drawn(Array.from({ length: 200 }, (_, i) => [-40 + i * 1e-4, 30]));
  assert.equal(withCorner(full, [0, 0]), full, 'no more than 200 corners');
  assert.match(screen, /<BoundaryEditor value=\{value\} onChange=\{onChange\}/);
  assert.match(screen, /onAdd=\{\(point\) => onChange\(withCorner\(value, point\)\)\}/);
  assert.match(screen, /onClick=\{\(\) => onChange\(withoutLast\(value\)\)\}/);
  assert.match(screen, /onClick=\{\(\) => onChange\(''\)\}/);
  // what is drawn is what the short start accepts
  assert.equal(quickStart({ landName: 'x', land: 'woods', geometry: JSON.parse(drawn(square)), confirmed: true }).ok, true);
});

await test('DP4 the member is told where they are', () => {
  assert.deepEqual(drawWords(''), { ready: false, text: 'Tap each corner of your land, going around its edge.' });
  assert.equal(drawWords(drawn(square.slice(0, 1))).text, '1 corner. Tap the next one.');
  assert.equal(drawWords(drawn(square.slice(0, 2))).text, '2 corners. Tap the next one.');
  const done = drawWords(drawn(square));
  assert.equal(done.ready, true);
  assert.match(done.text, /^4 corners, about 12\.\d hectares \(3\d\.\d acres\)\. Drag a corner to move it, or tap to add another\.$/);   // CV5: this test land is outside the United States
  const bow = drawWords(drawn([[0, 0], [1, 1], [1, 0], [0, 1]]));
  assert.equal(bow.ready, false);
  assert.match(bow.text, /^4 corners, but the shape is not usable yet\./);
  assert.doesNotMatch(bow.text, /acres/);
  assert.match(drawWords('{not json').text, /^This outline cannot be read\./);
  // a tap made before zooming in
  const huge = drawWords(drawn([[-80, 40], [-78, 40], [-78, 42], [-80, 42]]));
  assert.equal(huge.ready, false);
  assert.match(huge.text, /far larger than one piece of land\. Zoom in until you can see your land, then press Start again\.$/);
  assert.match(quickStart({ landName: 'x', land: 'woods', geometry: JSON.parse(drawn([[-80, 40], [-78, 40], [-78, 42], [-80, 42]])), confirmed: true }).error, /far larger than one piece of land/);
  assert.equal(MAX_DRAWN_HECTARES, 20000);
  assert.match(drawWords(drawn([[-40, 30], [-39.9999, 30], [-39.9999, 30.0001]])).text, /\(0\.\d\d acres\)/);
  assert.match(screen, /\{words\.text\}/);
});

await test('DP5 drawing sends nothing', () => {
  for (const source of [screen, read('../lib/draw-land.mjs')]) assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|localStorage/);
  // the map itself is not loaded until asked for, and says who will see what
  assert.match(screen, /const \[map, setMap\] = useState\(false\);/);
  assert.match(screen, /OpenFreeMap, which will see your internet\s+address and the area you look at/);
});

await test('RC1 removing a corner keeps the others in order', () => {
  const text = drawn(square);
  square.forEach((_, index) => assert.deepEqual(corners(withoutCorner(text, index)).points, square.filter((__, i) => i !== index)));
  assert.equal(withoutCorner(text, 3), withoutLast(text), 'the same text as Undo last corner gives');
  assert.deepEqual(JSON.parse(withoutCorner(text, 0)).coordinates[0].at(-1), square[1], 'the ring closes on the new first corner');
  assert.equal(withoutCorner(drawn(square.slice(0, 1)), 0), '');
});

await test('RC3 a wrong index changes nothing, and a choice ends when the outline changes', () => {
  const text = drawn(square);
  for (const bad of [-1, 4, 1.5, NaN, '1', null, undefined]) assert.equal(withoutCorner(text, bad), text);
  assert.equal(withoutCorner('', 0), '');
  assert.equal(withoutCorner('{not json', 0), '{not json', 'text that cannot be read is left for the member to correct');
  assert.equal(chosenCorner({ index: 2, text }, text), 2);
  assert.equal(chosenCorner(null, text), -1);
  for (const index of [-1, 4, 1.5, '1']) assert.equal(chosenCorner({ index, text }, text), -1);
  // added to, moved, undone, removed from, cleared or edited as coordinates: nothing stays chosen
  for (const next of [withCorner(text, [-40.001, 30.001]), movedCorner(text, 0, [-40.002, 30]), withoutLast(text), withoutCorner(text, 2), '', JSON.stringify(JSON.parse(text), null, 1)]) {
    assert.equal(chosenCorner({ index: 2, text }, next), -1);
  }
  // one outline: the button's result goes where every other edit goes
  assert.match(screen, /onSelect=\{\(index\) => setChoice\(\{ index, text: value \}\)\}/);
  assert.match(screen, /const chosen = chosenCorner\(choice, value\);/);
  assert.match(screen, /selected=\{chosen\}\s+onRemove=\{\(index\) => onChange\(withoutCorner\(value, index\)\)\}/);
});
