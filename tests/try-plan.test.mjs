// Try it without an account (lib/try-plan.mjs):
//  TP1 no account and nothing sent; TP2 nothing stored unless asked, then only the outline in session storage;
//  TP3 a kept outline is offered until it is used, checked like any outline, and removed when used or unreadable; TP4 the page says what it is;
//  TP5 the home page's link leads here;
//  EX1 to EX7 the example a visitor sees before drawing (lib/try-example.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRY_EDITOR_WORDS, TRY_KEEP_NOTE, TRY_KEY, TRY_SCOPE, TRY_SIGNUP, dropOutline, keptOutline, stashOutline, tryRing } from '../lib/try-plan.mjs';
import { withCorner } from '../lib/draw-land.mjs';
import { CORRIDOR_NOTE, woodlotOptions } from '../lib/woodlot-options.mjs';
import { EXAMPLE_LABEL, EXAMPLE_RING, EXAMPLE_STEPS, exampleFrom, exampleSketch } from '../lib/try-example.mjs';
import { STEP_KEYS } from '../lib/step-counts.mjs';
import { shapePicture } from '../lib/woods-picture.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const screen = read('../components/try-plan.tsx');
const square = [[-40, 30], [-39.996, 30], [-39.996, 30.003], [-40, 30.003]];
const drawn = (points) => points.reduce((text, point) => withCorner(text, point), '');
const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };

await test('TP1 no account, and no request carries the outline', () => {
  for (const source of [screen, read('../lib/try-plan.mjs'), read('../app/try/page.tsx')]) assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|\/api\//);
  assert.match(screen, /<DrawLand value=\{outline\} onChange=\{setOutline\} disabled=\{false\} corridor=\{ring \? corridor : null\} \/>/);
  assert.match(screen, /state=\{null\}/);
  // the sketch is made from the drawn ring by the same browser code the app uses
  const made = woodlotOptions(tryRing(drawn(square)), null);
  assert.ok(made.options.length >= 1);
  assert.equal(tryRing(drawn(square.slice(0, 2))), null);
  assert.equal(tryRing(''), null);
});

await test('TP2 nothing is stored until the visitor keeps the sketch', () => {
  assert.equal((screen.match(/sessionStorage/g) ?? []).length, 1);
  // VG2 (lib/viral-loop.mjs): from a co-op, keeping goes to that co-op's page instead of the plain sign-up
  assert.match(screen, /onKeep=\{\(\) => \{\s*stashOutline\(outline, window\.sessionStorage\);[\s\S]*?window\.location\.assign\([\s\S]*?: TRY_SIGNUP,\s*\);/);
  assert.doesNotMatch(screen, /localStorage|document\.cookie/);
  const s = storage();
  assert.equal(stashOutline(drawn(square.slice(0, 2)), s), false, 'an unfinished outline is not kept');
  assert.equal(s.m.size, 0);
  assert.equal(stashOutline(drawn(square), s), true);
  assert.deepEqual([...s.m.keys()], [TRY_KEY]);
  assert.equal(stashOutline(drawn(square), { setItem() { throw new Error('full'); } }), false);
  assert.match(TRY_KEEP_NOTE, /only this outline, in this browser tab/);
  assert.match(screen, /\{TRY_KEEP_NOTE\}/);
  assert.equal(TRY_SIGNUP, '/account?mode=register&returnTo=%2Fworkspace%2F');
});

await test('TP3 a kept outline survives a refresh, is checked, and is removed once used', () => {
  const s = storage();
  stashOutline(drawn(square), s);
  assert.equal(keptOutline(s), drawn(square));
  assert.equal(keptOutline(s), drawn(square), 'a refresh does not lose it');
  dropOutline(s);
  assert.equal(s.m.size, 0);
  assert.equal(keptOutline(s), '');
  for (const bad of ['{not json', '{"type":"Point"}', drawn(square.slice(0, 2)), drawn([[-80, 40], [-78, 40], [-78, 42], [-80, 42]]), 'x'.repeat(40000)]) {
    s.setItem(TRY_KEY, bad);
    assert.equal(keptOutline(s), '', bad.slice(0, 20));
    assert.equal(s.m.size, 0, 'removed even when unreadable');
  }
  assert.doesNotThrow(() => dropOutline({ removeItem() { throw new Error('blocked'); } }));
  assert.equal(keptOutline({ getItem() { throw new Error('blocked'); }, removeItem() {} }), '');
  assert.match(read('../components/quick-start.tsx'), /typeof window === 'undefined' \? '' : keptOutline\(window\.sessionStorage\)/);
  assert.match(read('../components/quick-start.tsx'), /if \(result\.ok && result\.id\) \{\s*dropOutline\(window\.sessionStorage\);/);
});

await test('TP4 the page says what it is', () => {
  assert.match(TRY_SCOPE, /a sketch for woods, worked out in your browser/);
  assert.match(TRY_SCOPE, /not a scored plan/);
  assert.match(TRY_SCOPE, /need a free account, because they ask public elevation, climate and soil services/);
  assert.match(screen, /\{TRY_SCOPE\}/);
  assert.match(screen, /\bsolo\b/);
  const panel = read('../components/field-design-panel.tsx');
  assert.match(panel, /\{!solo && \(\s*<p className="notice" data-woods-network/);
  assert.match(panel, /data-woods-note>\s*\{made\.note\}/, 'the corridor caveat is shown with every woods sketch');
});

await test('TP5 the home page leads here, and the page is listed', () => {
  assert.match(read('../components/home-content.tsx'), /<Link href="\/try\/">\{t\.tryWithoutAccount\}<\/Link>/);
  assert.match(read('../public/sitemap.xml'), /<loc>https:\/\/vergecommon\.com\/try\/<\/loc>/);
});

const page = read('../app/try/page.tsx');
const example = read('../components/try-example.tsx');
const exampleMaker = read('../lib/try-example.mjs');
const made = woodlotOptions(EXAMPLE_RING);
const first = made.options[0], start = first.steps[first.start];

await test('EX1 the example is what the tool makes from one made-up outline', () => {
  const sketch = exampleSketch();
  assert.deepEqual(sketch.corridor, start.overlay.collection.features.find((f) => f.properties.kind === 'corridor').geometry);
  assert.ok(shapePicture(EXAMPLE_RING, sketch.corridor).band, 'the band is drawn');
  assert.ok(tryRing(drawn(EXAMPLE_RING)), 'the outline is one a visitor could draw');
  assert.equal(EXAMPLE_LABEL, 'Example, not a real property');
  assert.match(example, /<h2>\{EXAMPLE_LABEL\}<\/h2>\s*<WoodsPicture\s+ring=\{EXAMPLE_RING\}\s+corridor=\{sketch\.corridor\}/);
  for (const [lon, lat] of EXAMPLE_RING) assert.ok(lon > -41 && lon < -39 && lat > 43 && lat < 45, 'out in the Atlantic, nobody’s land');
  assert.equal(exampleFrom(null), null);
  assert.equal(exampleFrom({ options: [], note: '' }), null, 'no sketch, no example');
});

await test('EX2 the figures are read from the result', () => {
  assert.match(exampleSketch().words, new RegExp(`${start.widthM} m wide .* ${String(Math.round(start.share * 1000) / 10).replace('.', '\\.')}% of the woods`));
  const other = exampleFrom({ ...made, options: [{ ...first, start: 0, steps: [{ ...start, widthM: 70, share: 0.333 }] }] });
  for (const text of [other.words, other.title]) assert.match(text, /70 m wide \(about 230 feet\) and takes 33\.3% of the woods/);
  for (const source of [example, screen, page, exampleMaker]) assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), /\d+(\.\d+)?\s?(%|m wide|feet|acres|hectares)/, 'no figure is typed in');
});

await test('EX3 the example asks for nothing and stores nothing', () => {
  for (const source of [example, exampleMaker]) assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|\/api\/|https?:|<img|BoundaryMap|LandFromAbove|maplibre|Storage|cookie|indexedDB/);
  assert.match(page, /<ExampleSketch sketch=\{exampleSketch\(\)\}>/, 'the server works it out and sends it with the page');
});

await test('EX4 the example comes before the map button, and never beside the visitor’s own land', () => {
  assert.ok(screen.indexOf('{example && <TryExample />}') > 0 && screen.indexOf('{example && <TryExample />}') < screen.indexOf('<DrawLand '));
  assert.match(screen, /const example = !mapOpen && !ring;/);
  assert.equal((screen.match(/<TryExample\b/g) ?? []).length, 1);
  assert.match(screen, /onMap: \(\) => setMapOpen\(true\)/);
  assert.match(read('../components/draw-land.tsx'), /setMap\(true\);\s*visitor\?\.onMap\(\);/);
  assert.equal(EXAMPLE_STEPS.length, 3);
  for (const step of EXAMPLE_STEPS) assert.ok(step.length <= 30, step);
  assert.match(example, /<ol>\s*\{EXAMPLE_STEPS\.map/);
});

await test('EX5 a visitor has their own words, and members keep theirs', () => {
  for (const words of Object.values(TRY_EDITOR_WORDS)) assert.doesNotMatch(words, /review|submit|parcel|save/i);
  assert.match(TRY_EDITOR_WORDS.limits, /not a boundary survey/);
  assert.match(screen, /words: TRY_EDITOR_WORDS/);
  const editor = read('../components/boundary-editor.tsx');
  for (const words of [
    'Draw corners on a map, enter coordinates, or import a boundary file. Save for review or download your draft before switching parcels or leaving this page.',
    'Boundary imported. Check its shape before saving for review.',
    'Boundary shape is ready to submit for review.',
    'One WGS84 polygon, no holes. A drawn boundary is an estimate and requires independent review; it is not a boundary survey.',
  ]) assert.ok(editor.includes(words), words);
  assert.match(editor, /words = MEMBER_WORDS,/);
  assert.doesNotMatch(editor.slice(editor.indexOf('export function BoundaryEditor')), /review|switching parcels/i, 'every such line goes through the words');
  // only the try page gives other words
  for (const member of ['monitoring-board', 'woodland-kept-ground', 'quick-start', 'invitation-map']) assert.doesNotMatch(read(`../components/${member}.tsx`), /VisitorDrawing|TRY_EDITOR_WORDS/, member);
});

await test('EX6 the example is never counted as a step', () => {
  for (const source of [example, exampleMaker]) assert.doesNotMatch(source, /countStep|sendStep|STEP_KEYS|step-counts/);
  assert.deepEqual([...screen.matchAll(/countStep\(STEP_KEYS\.(\w+)\)/g)].map((m) => m[1]), ['seen', 'keep']);
  assert.deepEqual(Object.values(STEP_KEYS), ['step:try-seen', 'step:map', 'step:zoom-hint', 'step:first-corner', 'step:too-big', 'step:shape-ready', 'step:keep', 'step:qs-shown', 'step:qs-done']);
});

await test('EX7 the example keeps the caveat, claims nothing more, and reads well on a phone and aloud', () => {
  const sketch = exampleSketch();
  assert.equal(sketch.note, CORRIDOR_NOTE);
  assert.match(example, /data-try-example-note>\{sketch\.note\}/);
  assert.match(screen, /\{example && <TryExampleNote \/>\}\s*<p className="small">\{TRY_SCOPE\}<\/p>/);
  for (const text of [sketch.words, sketch.title, EXAMPLE_LABEL, ...EXAMPLE_STEPS]) assert.doesNotMatch(text, /wildlife|animal|habitat|carbon|money|\$|old.growth|certif/i);
  assert.match(sketch.title, /^Example, not a real property\. A made-up woodlot, north at the top, with one dark band of trees/);
  assert.match(example, /title=\{sketch\.title\}/);
  assert.match(read('../components/woods-picture.tsx'), /<figcaption className="sr-only">\{title\}<\/figcaption>/);
  // the example does not depend on where the try started
  assert.doesNotMatch(example, /coop/i);
  const css = read('../app/globals.css');
  assert.match(css, /\.try-example \{ display: grid; grid-template: 'label label' 'picture steps' 'words words' \/ min\(9rem, 40%\) 1fr;/, 'side by side on a phone, so the map button stays on the first screen');
});
