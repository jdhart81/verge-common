// Try it without an account (lib/try-plan.mjs):
//  TP1 no account and nothing sent; TP2 nothing stored unless asked, then only the outline in session storage;
//  TP3 a kept outline is offered until it is used, checked like any outline, and removed when used or unreadable; TP4 the page says what it is;
//  TP5 the home page's link leads here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRY_KEEP_NOTE, TRY_KEY, TRY_SCOPE, TRY_SIGNUP, dropOutline, keptOutline, stashOutline, tryRing } from '../lib/try-plan.mjs';
import { withCorner } from '../lib/draw-land.mjs';
import { woodlotOptions } from '../lib/woodlot-options.mjs';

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
