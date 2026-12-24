// Drawing on a phone (lib/draw-land.mjs, PH1 to PH7). Synthetic data only.
//  PH1 a tap adds a corner only at DRAW_MIN_ZOOM or closer, and says to zoom in otherwise;
//  PH2 only a single tap adds a corner: double-taps, pinches and second fingers add nothing;
//  PH3 "Go to my location" asks for the location only when pressed, and never sends it;
//  PH4 finger-sized corners and buttons; PH5 the map never fills a phone screen;
//  PH6 a public co-op's page shows the try first on a phone; PH7 the earlier invariants hold;
//  ZH1 the words to zoom in show before any tap; ZH2 only a tap made too far out is counted;
//  RC1 a chosen corner has a finger-sized button to remove it; RC2 a drag never chooses, removes
//  or adds a corner. tests/browser-draw-corners.mjs checks these in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  DRAW_MIN_ZOOM,
  LOCATE_LABEL,
  LOCATE_NOTE,
  LOCATE_UNAVAILABLE,
  LOCATE_ZOOM,
  MAP_HEIGHT,
  MARKER_DOT_PX,
  REMOVE_CORNER_LABEL,
  TAP_WAIT_MS,
  TOUCH_TARGET_PX,
  ZOOM_IN_WORDS,
  clickAfterDrag,
  drawWords,
  showZoomHint,
  tapAddsCorner,
  tapGate,
  tapsThatAdd,
  withCorner,
} from '../lib/draw-land.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const map = read('../components/boundary-map.tsx');
const screen = read('../components/draw-land.tsx');
const css = read('../app/globals.css');
const rule = (selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `${selector} has a rule`);
  return css.slice(at, css.indexOf('}', at) + 1);
};

await test('PH1 a tap adds a corner only when zoomed in to 14 or closer', () => {
  assert.equal(DRAW_MIN_ZOOM, 14);
  assert.equal(tapAddsCorner({ zoom: 13.9 }), false);
  assert.equal(tapAddsCorner({ zoom: 14 }), true);
  assert.equal(tapAddsCorner({ zoom: 18 }), true);
  for (const bad of [{}, { zoom: NaN }, { zoom: '15' }, undefined]) assert.equal(tapAddsCorner(bad), false);
  assert.equal(ZOOM_IN_WORDS, 'Zoom in until you can see your own woods, then tap its corners.');
  // the map refuses below the zoom and says so; the screen shows the words in the line under the map
  assert.match(map, /if \(!instance \|\| !tapAddsCorner\(\{ zoom: instance\.getZoom\(\) \}\)\) \{\s*gate\.cancel\(\);\s*latest\.current\.onZoomHint\?\.\(true\);\s*return;/);
  assert.match(screen, /tapToDraw\s+onZoomHint=\{\(shown\) => setHintAt\(shown \? points\.length : null\)\}/);
  assert.match(screen, /const zoomHint = hintAt === points\.length;/);
  assert.match(screen, /\{sayZoomIn \? \(\s*<p className="draw-land-words" aria-live="polite" data-zoom-hint>\s*\{ZOOM_IN_WORDS\}/);
  // a refused tap never reaches onAdd, the only way a corner is added
  const click = map.slice(map.indexOf("instance.on('click'"), map.indexOf("instance.on('dblclick'"));
  assert.ok(click.indexOf('onZoomHint?.(true)') < click.indexOf('gate.tap(point)'));
});

await test('PH2 only a single tap adds a corner', () => {
  assert.equal(TAP_WAIT_MS, 300);
  // a double-tap: two taps 150 ms apart, then the map's dblclick
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 150, type: 'tap' }, { at: 160, type: 'dblclick' }]), []);
  // a double-tap where the browser sends only one click before dblclick
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 200, type: 'dblclick' }]), []);
  // two taps 400 ms apart are two corners
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 400, type: 'tap' }]), [0, 400]);
  // a pinch: the tap is followed by a gesture zoom, or by a second finger
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 80, type: 'zoomstart' }]), []);
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 40, type: 'touches2' }]), []);
  // a gesture long after a tap does not take the corner back
  assert.deepEqual(tapsThatAdd([{ at: 0, type: 'tap' }, { at: 350, type: 'zoomstart' }]), [0]);
  // one tap alone
  assert.deepEqual(tapsThatAdd([{ at: 5, type: 'tap' }]), [5]);
  // the gate the map uses is the one tested above
  const added = [];
  const timers = [];
  const gate = tapGate({ onTap: (p) => added.push(p), later: (fn) => timers.push(fn), stop: () => timers.splice(0) });
  gate.tap('a');
  gate.cancel();
  assert.equal(timers.length, 0);
  gate.tap('b');
  timers.shift()();
  assert.deepEqual(added, ['b']);
  assert.match(map, /const gate = tapGate\(\{/);
  assert.match(map, /instance\.on\('dblclick', \(\) => gate\.cancel\(\)\);/);
  assert.match(map, /instance\.on\('zoomstart', \(event\) => \{\s*if \(event\.originalEvent\) gate\.cancel\(\);/);
  assert.match(map, /if \(event\.originalEvent\.touches\.length > 1\) gate\.cancel\(\);/);
  assert.match(map, /gate\.tap\(point\);/);
});

await test('PH3 "Go to my location" asks only when pressed and sends nothing', () => {
  assert.equal(LOCATE_LABEL, 'Go to my location');
  assert.equal(LOCATE_ZOOM, 16);
  assert.equal(LOCATE_UNAVAILABLE, "Your location isn't available. Zoom in on the map instead.");
  assert.match(LOCATE_NOTE, /never sends or keeps your location/);
  // the one call for a position is inside the button's press
  assert.equal((map.match(/getCurrentPosition\(/g) ?? []).length, 1);
  const press = map.indexOf('onClick={() => {\n              setLocateFailed(false);');
  assert.ok(press > 0 && press < map.indexOf('getCurrentPosition('), 'asked for only after a press');
  assert.match(map, /zoom: LOCATE_ZOOM,/);
  assert.match(map, /\(\) => setLocateFailed\(true\),/);
  assert.match(rule('.draw-land-locate-button'), /width: 100%;\s*min-height: 44px;/);
  // the position goes only to the map's own view
  const block = map.slice(map.indexOf('getCurrentPosition('), map.indexOf('{LOCATE_LABEL}'));
  assert.doesNotMatch(block, /fetch\(|sendBeacon|XMLHttpRequest|Storage|countStep/);
});

await test('PH4 finger-sized corners and buttons', () => {
  assert.equal(TOUCH_TARGET_PX, 44);
  assert.equal(MARKER_DOT_PX, 28);
  assert.match(map, /button\.style\.cssText = `width:\$\{TOUCH_TARGET_PX\}px;height:\$\{TOUCH_TARGET_PX\}px;/);
  assert.match(map, /dot\.style\.cssText = `width:\$\{MARKER_DOT_PX\}px;height:\$\{MARKER_DOT_PX\}px;/);
  assert.match(screen, /<div className="button-row draw-land-buttons">/);
  assert.match(rule('.draw-land-buttons button'), /min-height: 44px;/);
});

await test('PH5 the map is at most min(420px, 60svh) tall', () => {
  assert.equal(MAP_HEIGHT, 'min(420px, 60svh)');
  assert.match(rule('.boundary-map-canvas'), /height: min\(420px, 60svh\);/);
  assert.match(map, /className="boundary-map-canvas w-full/);
  assert.doesNotMatch(map, /h-\[420px\]/);
  // at 390 x 844 the map is at most 420 px, so at least 30% of the screen is outside it
  const height = Math.min(420, 0.6 * 844);
  assert.ok(1 - height / 844 >= 0.3);
});

await test('PH6 on a phone, a public co-op page offers the try first', () => {
  const at = css.indexOf('.network-columns > aside:has([data-try-from-coop])');
  assert.ok(at > 0);
  const media = css.lastIndexOf('@media', at);
  assert.match(css.slice(media, at), /^@media \(max-width: 720px\) \{\s*$/);
  assert.match(css.slice(at, css.indexOf('}', at)), /order: -1;/);
});

await test('ZH1 while too far out with no corners, the words to zoom in show before any tap', () => {
  const one = withCorner('', [-40, 30]);
  assert.equal(showZoomHint({ tooFarOut: true, tapped: false, text: '' }), true);
  assert.equal(showZoomHint({ tooFarOut: false, tapped: false, text: '' }), false, 'gone at the drawing zoom');
  assert.equal(showZoomHint({ tooFarOut: true, tapped: false, text: one }), false, 'not while looking at a drawn outline from far out');
  assert.equal(showZoomHint({ tooFarOut: true, tapped: true, text: one }), true, 'PH1: a tap made too far out still says so');
  assert.equal(showZoomHint({ tooFarOut: true, tapped: false, text: '{not json' }), false, 'an unreadable outline says that instead');
  // the map says how far out it is when it opens and after every zoom, by the rule a tap follows
  assert.match(map, /const reportZoom = \(\) => \{\s*if \(!cancelled && instance\)\s*latest\.current\.onTooFarOut\?\.\(\s*!tapAddsCorner\(\{ zoom: instance\.getZoom\(\) \}\),\s*\);\s*\};\s*reportZoom\(\);\s*instance\.on\('zoomend', reportZoom\);/);
  assert.match(screen, /onTooFarOut=\{setTooFarOut\}/);
  // right under the map, above its buttons: further down, a phone does not show it
  assert.match(screen, /under=\{\s*<div className="draw-land-under">\s*\{sayZoomIn \?/);
  assert.ok(map.indexOf('ref={container}') < map.indexOf('{props.under}') && map.indexOf('{props.under}') < map.lastIndexOf('Fit boundary'));
  assert.match(screen, /const sayZoomIn = showZoomHint\(\{ tooFarOut, tapped: zoomHint, text: value \}\);/);
});

await test('ZH2 the zoom-hint step still counts only a tap made too far out', () => {
  assert.match(screen, /if \(zoomHint\) countStep\(STEP_KEYS\.zoomHint\);/);
  assert.equal((screen.match(/STEP_KEYS\.zoomHint/g) ?? []).length, 1);
  // zoomHint comes from hintAt, and only a refused tap sets that
  assert.equal((map.match(/onZoomHint\?\.\(true\)/g) ?? []).length, 1);
  const counted = screen.slice(screen.indexOf('if (!steps) return;'), screen.indexOf('return (\n    <div className="draw-land"'));
  assert.doesNotMatch(counted, /sayZoomIn|tooFarOut/i);
});

await test('RC1 a chosen corner has a finger-sized button under the map, and only it removes', () => {
  assert.equal(REMOVE_CORNER_LABEL, 'Remove this corner');
  assert.match(map, /\{props\.onRemove && chosen >= 0 && \(\s*<Button[^>]*className="draw-land-remove-corner"/);
  assert.match(rule('.draw-land-remove-corner'), new RegExp(`min-height: ${TOUCH_TARGET_PX}px;`));
  assert.ok(map.indexOf('data-remove-corner') < map.lastIndexOf('Fit boundary'), 'right under the map, before its other buttons');
  assert.equal((map.match(/onRemove\?\.\(/g) ?? []).length, 1, 'called from the button only');
  assert.match(map, /onClick=\{\(\) => \{\s*props\.onRemove\?\.\(chosen\);/);
  // the coordinate editor's own map is as it was
  assert.doesNotMatch(read('../components/boundary-editor.tsx'), /onRemove|selected=\{|onTooFarOut/);
});

await test('RC2 a drag never chooses, removes or adds a corner', () => {
  assert.equal(clickAfterDrag(null, 5000), false, 'nothing dragged yet');
  assert.equal(clickAfterDrag(5000, 5000), true);
  assert.equal(clickAfterDrag(5000, 5000 + TAP_WAIT_MS - 1), true);
  assert.equal(clickAfterDrag(5000, 5000 + TAP_WAIT_MS), false, 'the next tap counts');
  // both ways a click arrives are checked first, on the marker and on the map
  assert.match(map, /marker\.on\('dragend', \(\) => \{\s*dragEnded\.current = performance\.now\(\);/);
  assert.match(map, /event\.stopPropagation\(\);\s*if \(clickAfterDrag\(dragEnded\.current, performance\.now\(\)\)\) return;\s*latest\.current\.onSelect\(index\);/);
  assert.match(map, /instance\.on\('click', \(event\) => \{\s*\/\/ RC2:[^\n]*\n\s*if \(clickAfterDrag\(dragEnded\.current, performance\.now\(\)\)\) return;/);
  // the marker is a real button, so the keyboard chooses it
  assert.match(map, /const button = document\.createElement\('button'\);/);
});

await test('PH7 the drawing, map-start, try and short-start tests still pass unchanged', () => {
  const files = ['draw-land', 'map-start', 'try-plan', 'quick-start', 'viral-loop'].map((n) => `tests/${n}.test.mjs`);
  // a clean environment: inside node --test, a child run reports to the parent and exits 0
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: new URL('..', import.meta.url), encoding: 'utf8', env });
  assert.match(run.stdout, /# fail 0/);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  // the too-large words are still there for a tap made before zooming in
  assert.equal(drawWords([[-80, 40], [-78, 40], [-78, 42], [-80, 42]].reduce((t, p) => withCorner(t, p), '')).tooBig, true);
  // the privacy step before the map is still there
  assert.match(screen, /Show the map/);
});
