// Proposed links a steward can put into a layers draft. Invariants OF1 to OF4 in lib/offered-links.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offeredLinks, linkInDraft, offeredFeature } from '../lib/offered-links.mjs';
import { LINK_KINDS } from '../lib/woodland-spine.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const join = { gapM: 111.4, at: [-72.79, 44.2125], ends: [[-72.79, 44.212], [-72.79, 44.213]], roads: 1, highway: false };
const tie = { line: [[-72.795, 44.2075], [-72.795, 44.2092]], label: 'Tie for Woodlot 4, 189 m' };
const second = { line: [[-72.796, 44.2092], [-72.799, 44.2092]], second: true };

await test('OF1 only what a reading returned is offered, each as two ends and a label', () => {
  assert.deepEqual(offeredLinks(), []);
  const offered = offeredLinks({ joins: [join], ties: [tie, second] });
  assert.deepEqual(offered.map((o) => o.label), ['Join between two forest blocks, 111 m, across 1 road', 'Tie for Woodlot 4, 189 m', 'Second way out for a woodlot']);
  for (const o of offered) assert.deepEqual(Object.keys(o), ['id', 'label', 'line']);
  assert.deepEqual(offered[0].line, join.ends);
  // a link that adjoins (no line), a broken line and a repeat are not offered
  assert.equal(offeredLinks({ joins: [join, join], ties: [{ line: null }, { line: [[1, 2]] }, { line: [[1, 2], [1, 2]] }, { line: [[1, 'x'], [2, 3]] }] }).length, 1);
  assert.equal(offeredLinks({ joins: [{ ...join, roads: 0 }] })[0].label, 'Join between two forest blocks, 111 m');
});

await test('OF2, OF4 adding makes a planned link for the draft, and one already there is not offered again', () => {
  const [offered] = offeredLinks({ joins: [join] });
  const f = offeredFeature(offered, 'fixed-id');
  assert.deepEqual(f.geometry, { type: 'LineString', coordinates: join.ends });
  assert.deepEqual({ id: f.properties.dfm_id, kind: f.properties.kind, name: f.properties.name }, { id: 'fixed-id', kind: 'planned', name: 'Join between two forest blocks, 111 m, across 1 road' });
  assert.ok(LINK_KINDS.includes('planned'));
  assert.notEqual(offeredFeature(offered).properties.dfm_id, offeredFeature(offered).properties.dfm_id);
  assert.equal(linkInDraft([], offered.line), false);
  assert.equal(linkInDraft([f], offered.line), true);
  assert.equal(linkInDraft([{ ...f, geometry: { type: 'LineString', coordinates: [...join.ends].reverse() } }], offered.line), true, 'the same two ends the other way round');
  assert.equal(linkInDraft([{ ...f, geometry: { type: 'LineString', coordinates: [join.ends[0], [-72.7, 44.3]] } }], offered.line), false);
});

await test('OF2, OF3 the button only changes the draft, and only a steward is offered links', () => {
  const editor = read('../components/woodland-map-editor.tsx');
  assert.match(editor, /data-offered-links/);
  // the add goes through the editor's own draft edit, with no command and no fetch of its own
  const block = editor.slice(editor.indexOf('data-offered-links'), editor.indexOf('data-offered-links') + 2600);
  assert.match(block, /offeredFeature\(/);
  assert.ok(!/mutate\(|fetch\(/.test(block));
  assert.match(block.replace(/\s+/g, ' '), /Nothing is saved or committed/);
  const panel = read('../components/woodland-panel.tsx');
  assert.match(panel, /offered=\{steward \? offered : \[\]\}/);
});
