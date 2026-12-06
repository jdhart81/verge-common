// Keeping a sketch (lib/land-sketch.mjs, save_land_sketch):
//  SK1 only the member who recorded the land keeps a sketch for it;
//  SK2 no position and nothing free-typed: a kind, a width or spacing, a direction word, a share;
//  SK3 never a result: "Sketch, not scored", figures labelled derived, no carbon, money or verdict;
//  SK4 shared, shown and removed by the same rules as a saved plan;
//  SK5 the same sketch is kept once, within the limits for saved plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, memberView, newWorkspace } from '../lib/network.mjs';
import { SAVED_DESIGNS_PER_PARCEL } from '../lib/field-design.mjs';
import { SKETCH_KINDS, SKETCH_VERDICT, sketchFromLayout, sketchRecord } from '../lib/land-sketch.mjs';
import { savedCards } from '../lib/field-design-flow.mjs';
import { landScene } from '../lib/living-land.mjs';

function coop() {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = { id: 'owner' }) => { s = applyCommand(s, actor, { op, payload }, 1796500000000 + n, `id-${n++}`, {}); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  const projectId = run('create_project', { name: 'Woods', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  for (const who of ['landowner', 'neighbor']) run('member_status', { id: run('request_membership', { name: who }, { id: who }), status: 'active' });
  const parcelId = run('record_parcel', { projectId, name: 'Back woods', landReference: 'Synthetic lot', areaSquareMetres: 80000, consentReference: 'Owner consent on file' }, { id: 'landowner' });
  return { get s() { return s; }, run, parcelId };
}
const woods = (parcelId, extra = {}) => ({ parcelId, kind: 'woods-corridor', direction: 'along', widthM: 40, share: 0.2, ...extra });

await test('SK1 only the member who recorded the land keeps a sketch for it', () => {
  const f = coop();
  assert.throws(() => f.run('save_land_sketch', woods(f.parcelId), { id: 'neighbor' }), /Only the member who recorded this land/);
  assert.throws(() => f.run('save_land_sketch', woods(f.parcelId), { id: 'owner' }), /Only the member who recorded this land/, 'not even a steward');
  const id = f.run('save_land_sketch', woods(f.parcelId), { id: 'landowner' });
  const kept = f.s.fieldDesigns[0];
  assert.deepEqual([kept.id, kept.parcelId, kept.createdBy, kept.accepted, kept.shared], [id, f.parcelId, 'landowner', true, false]);
  assert.equal(f.s.audit.at(-1).action, 'save_land_sketch');
});

await test('SK2 a sketch holds a kind, a size, a direction and a share, and nothing else', () => {
  const record = sketchRecord({ ...woods('p'), geometry: { type: 'Polygon', coordinates: [[[-73.2, 44.1]]] }, lon0: -73.2, note: 'PRIVATE NOTE', label: 'PRIVATE LABEL', verdict: 'confirmed (model)', figures: [{ id: 'carbon', value: 99 }] }, '2026-12-06');
  assert.deepEqual(Object.keys(record).sort(), ['claimClass', 'date', 'direction', 'figures', 'kind', 'label', 'links', 'share', 'sketch', 'verdict', 'widthM']);
  assert.doesNotMatch(JSON.stringify(record), /PRIVATE|-73\.2|44\.1|coordinates|carbon|confirmed/);
  assert.equal(record.label, SKETCH_KINDS['woods-corridor'].label);
  for (const bad of [{ kind: 'forest' }, { widthM: 3 }, { widthM: 405 }, { widthM: 40.5 }, { widthM: '40' }, { share: 0 }, { share: 0.51 }, { share: 'half' }, { direction: 'north' }, { direction: undefined }])
    assert.throws(() => sketchRecord({ ...woods('p'), ...bad }, '2026-12-06'), /sketch|corridor/i, JSON.stringify(bad));
  assert.throws(() => sketchRecord(null, '2026-12-06'), /kind/);
  const f = coop();
  assert.throws(() => f.run('save_land_sketch', woods(f.parcelId, { widthM: 3 }), { id: 'landowner' }), /5 to 400/);
  assert.deepEqual(f.s.fieldDesigns ?? [], [], 'a refused sketch keeps nothing');
});

await test('SK3 a sketch is never a result', () => {
  for (const [input, unit] of [[woods('p'), '% of the woods'], [{ kind: 'hedge', widthM: 10, share: 0.118 }, '% of the land'], [{ kind: 'tree-rows', alleyM: 30, share: 0.14 }, '% of the land'], [{ kind: 'hedge-and-rows', alleyM: 30, share: 0.2 }, '% of the land']]) {
    const record = sketchRecord(input, '2026-12-06');
    assert.equal(record.verdict, SKETCH_VERDICT);
    assert.equal(record.claimClass, 'derived');
    assert.ok(record.figures.every((figure) => figure.label === 'derived'));
    assert.equal(record.figures[0].unit, unit);
    assert.doesNotMatch(JSON.stringify(record), /tCO2|usd|confirmed|simulated|income|credit/i);
  }
  assert.deepEqual(sketchRecord({ kind: 'hedge', widthM: 10, share: 0.118 }, 'd').links, [{ type: 'hedgerow' }]);
  assert.deepEqual(sketchFromLayout({ mode: 'perimeter_hedge', hedge_width_m: 10, planting: 'native' }, 0.118), { kind: 'hedge', widthM: 10, share: 0.118 });
  assert.deepEqual(sketchFromLayout({ mode: 'parallel_contour', alley_m: 30 }, 0.14), { kind: 'tree-rows', alleyM: 30, share: 0.14 });
  assert.deepEqual(sketchFromLayout({ mode: 'perimeter_hedge', hedge_width_m: 10, with_alleys: { mode: 'parallel_contour', alley_m: 30 } }, 0.2), { kind: 'hedge-and-rows', alleyM: 30, share: 0.2 });
  assert.equal(sketchFromLayout({ mode: 'straight', alley_m: 30 }, 0.1), null);
});

await test('SK4 the owner shares it; other members then see it without the land', () => {
  const f = coop();
  const id = f.run('save_land_sketch', { parcelId: f.parcelId, kind: 'hedge', widthM: 10, share: 0.118 }, { id: 'landowner' });
  assert.deepEqual(memberView(f.s, 'neighbor').state.fieldDesigns, []);
  assert.throws(() => f.run('share_field_design', { id, shared: true }, { id: 'owner' }), /Only the member who recorded this land/);
  f.run('share_field_design', { id, shared: true }, { id: 'landowner' });
  const [seen] = memberView(f.s, 'neighbor').state.fieldDesigns;
  assert.deepEqual([seen.id, seen.shared, seen.sketch, seen.claimClass, seen.verdict], [id, true, true, 'derived', SKETCH_VERDICT]);
  for (const hidden of ['parcelId', 'boundaryId', 'createdBy', 'widthM', 'share', 'kind']) assert.equal(seen[hidden], undefined, hidden);
  const [card] = savedCards(memberView(f.s, 'neighbor').state);
  assert.deepEqual([card.fromNeighbor, card.verdict, card.landName], [true, SKETCH_VERDICT, '']);
  assert.match(card.figures[0].text, /Trees and shrubs: 11\.8 % of the land/);
  assert.equal(landScene(memberView(f.s, 'neighbor').state).totals.hedges, 1, 'a shared hedge sketch joins the living picture');
  const mine = savedCards(memberView(f.s, 'landowner').state)[0];
  assert.deepEqual([mine.canShare, mine.canRemove, mine.proposal, mine.landName], [true, true, false, 'Back woods']);
  f.run('remove_field_design', { id }, { id: 'landowner' });
  assert.deepEqual(f.s.fieldDesigns, []);
});

await test('SK5 the same sketch is kept once, within the limit for saved plans', () => {
  const f = coop();
  f.run('save_land_sketch', woods(f.parcelId), { id: 'landowner' });
  assert.throws(() => f.run('save_land_sketch', woods(f.parcelId, { share: 0.21 }), { id: 'landowner' }), /already kept/);
  for (let i = 1; i < SAVED_DESIGNS_PER_PARCEL; i++) f.run('save_land_sketch', woods(f.parcelId, { widthM: 40 + 5 * i }), { id: 'landowner' });
  assert.throws(() => f.run('save_land_sketch', woods(f.parcelId, { direction: 'across' }), { id: 'landowner' }), /Remove one first/);
});
