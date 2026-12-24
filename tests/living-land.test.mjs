// The living picture (lib/living-land.mjs):
//  LL1 every element stands for a record the viewer may already see;
//  LL2 plants and animals are illustration, never the result of a link or a count, and the picture says so;
//  LL3 the picture places nothing: no boundary, name or location is used;
//  LL4 the same records give the same picture, for every member;
//  LL5 at most 4 woods, 3 hedges and 6 homes are drawn; the numbers give the true totals;
//  LL6 the picture has a text equivalent with the same totals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newWorkspace, applyCommand, memberView } from '../lib/network.mjs';
import { SCENE_CAPTION, SCENE_LIMITS, landScene } from '../lib/living-land.mjs';

const member = (i) => ({ id: `m${i}`, status: 'active', name: `Member ${i}` });
const design = (i, extra = {}) => ({ id: `d${i}`, shared: true, mode: 'perimeter_hedge', links: [{ type: 'hedgerow', placement: 'perimeter' }], ...extra });
const view = (extra = {}) => ({ members: [member(1)], helpers: [], parcels: [], ...extra });

await test('LL1 an empty co-op draws one home and bare ground; each record adds its element', () => {
  const empty = landScene(view());
  assert.deepEqual([empty.homes, empty.woods, empty.hedges, empty.alleys, empty.stream, empty.bare], [1, [], 0, false, false, true]);
  const scene = landScene(view({
    members: [member(1), member(2), { id: 'p', status: 'pending' }, { id: 'r', status: 'removed' }],
    corridorProgress: { a: { woodlots: 3, joined: 1, reached: { map: true } } },
    fieldDesigns: [design(1), design(2, { mode: 'parallel_contour', links: [] }), { ...design(3), shared: false }],
  }));
  assert.equal(scene.homes, 2, 'only active members');
  assert.deepEqual(scene.woods, ['joined', 'mapped', 'mapped']);
  assert.equal(scene.hedges, 1, 'an unshared plan and a plan without a hedge draw no hedge');
  assert.equal(scene.alleys, true);
  assert.equal(scene.stream, true);
  assert.equal(scene.bare, false);
  assert.equal(landScene(view({ corridorProgress: { a: { woodlots: 1, joined: 0, reached: { map: false } } } })).stream, false);
});

await test('LL2 the picture says it is an illustration, and nothing in it is an animal or a species', () => {
  const scene = landScene(view({ corridorProgress: { a: { woodlots: 2, joined: 2, reached: { map: true } } }, fieldDesigns: [design(1), design(2)] }));
  assert.equal(scene.caption, SCENE_CAPTION);
  assert.match(SCENE_CAPTION, /not a count or sighting of wildlife/);
  assert.deepEqual(Object.keys(scene).sort(), ['alleys', 'bare', 'caption', 'chips', 'hedges', 'homes', 'label', 'stream', 'totals', 'woods']);
  assert.doesNotMatch(JSON.stringify({ ...scene, caption: '' }), /bird|deer|fox|butterfl|species|habitat|wildlife/i);
  // the drawing puts its plants and animals on kinds of element, never on a link or a number
  const drawing = readFileSync(new URL('../components/living-land.tsx', import.meta.url), 'utf8');
  assert.match(drawing, /LL2/);
  assert.doesNotMatch(drawing, /totals\.|scene\.hedges\s*[><=]+\s*\d+\s*&&\s*<(Bird|Butterfly)/);
});

await test('LL3 no name, boundary or place from the co-op reaches the picture', () => {
  const secret = view({
    members: [{ ...member(1), name: 'PRIVATE PERSON' }],
    parcels: [{ id: 'p', name: 'PRIVATE FIELD', mine: true, landReference: 'PRIVATE LOT 12', boundaries: [{ geometry: { type: 'Point', coordinates: [-72.123, 44.456] } }] }],
    corridorProgress: { a: { woodlots: 1, joined: 1, reached: { map: true }, rows: [{ parcelId: 'p', name: 'PRIVATE FIELD' }] } },
    fieldDesigns: [design(1, { label: 'PRIVATE PLAN' })],
    helpers: [{ id: 'h', name: 'PRIVATE HELPER', kind: 'forester', status: 'reviewed', sourceUrl: 'https://private.example.org/' }],
  });
  const text = JSON.stringify(landScene(secret));
  assert.doesNotMatch(text, /PRIVATE|72\.123|44\.456|example\.org/);
});

await test('LL4 the same records give the same picture, and a steward and a member see the same one', () => {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = 'owner') => { s = applyCommand(s, { id: actor }, { op, payload }, 100 + n, `id-${n++}`); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  run('member_status', { id: run('request_membership', { name: 'member' }, 'member'), status: 'active' });
  const a = landScene(memberView(s, 'owner').state), b = landScene(memberView(s, 'member').state);
  assert.deepEqual(a, b);
  assert.deepEqual(a, landScene(memberView(s, 'owner').state));
  assert.equal(a.homes, 2);
  assert.deepEqual(a.chips, ['2 neighbors', 'No land mapped yet', 'No hedge planned yet', '0 of 5 crew seats']);
});

await test('LL5 LL6 a large co-op is drawn within the limits while the numbers and the text give the true totals', () => {
  const scene = landScene(view({
    members: Array.from({ length: 40 }, (_, i) => member(i)),
    corridorProgress: { a: { woodlots: 9, joined: 5, reached: { map: true } }, b: { woodlots: 3, joined: 1, reached: { map: false } } },
    fieldDesigns: Array.from({ length: 7 }, (_, i) => design(i)),
  }));
  assert.deepEqual([scene.homes, scene.woods.length, scene.hedges], [SCENE_LIMITS.homes, SCENE_LIMITS.woods, SCENE_LIMITS.hedges]);
  assert.deepEqual(scene.woods, ['joined', 'joined', 'joined', 'joined']);
  assert.deepEqual(scene.totals, { members: 40, woodlots: 12, joined: 6, hedges: 7, crewFilled: 0, crewSeats: 5 });
  assert.deepEqual(scene.chips, ['40 neighbors', '12 woodlots mapped, 6 joined', '7 hedges planned', '0 of 5 crew seats']);
  for (const chip of scene.chips) assert.ok(scene.label.includes(chip), chip);
  assert.match(scene.label, /^Illustration of your co-op: /);
  assert.equal(landScene(view({ corridorProgress: { a: { woodlots: 1, joined: 1 } }, fieldDesigns: [design(1)] })).chips[1], '1 woodlot mapped, 1 joined');
  // drawn by its owner and not reviewed yet: on the picture from the first day, never as joined
  const drawn = landScene(view({ corridorProgress: { a: { woodlots: 0, recorded: 2, joined: 0 } }, sharedLand: { total: 3 } }));
  assert.deepEqual([drawn.woods, drawn.chips[1]], [['mapped', 'mapped'], '2 woodlots mapped, 0 joined']);
  assert.equal(landScene(view({ sharedLand: { total: 1 } })).chips[1], '1 piece of land mapped');
});
