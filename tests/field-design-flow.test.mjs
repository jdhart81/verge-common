// The "Plan my land" screen (lib/field-design-flow.mjs):
//  FX1 only the viewer's own land is offered; land missing a boundary or the landowner's permission cannot be started;
//  FX2 one thing at a time, and the choices are exactly the ones the server accepts;
//  FX3 every figure keeps its label, and a verdict is shown whole;
//  FX4 the engine's drawing is a picture, never markup in the page;
//  FX5 a plan always carries the model note and the lines naming whose rules apply; never "lawful";
//  FX6 accept, share and remove are offered only to those the commands allow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAND_COVERS, REGIONS } from '../server/field-design.mjs';
import { LAND_COVER_CHOICES, MODEL_NOTE, REGION_CHOICES, SVG_LIMIT, landChoices, optionCards, planCards, savedCards, svgImage } from '../lib/field-design-flow.mjs';

const ring = [[0, 0], [0, 1], [1, 1], [0, 0]];
const boundary = (extra = {}) => ({ id: 'b', status: 'submitted', geometry: { type: 'Polygon', coordinates: [ring] }, externalSearchAllowed: true, ...extra });

await test('FX1 only my land, and only land with a boundary and my permission can start', () => {
  const view = { parcels: [
    { id: 'ready', name: 'Back field', mine: true, status: 'submitted', boundaries: [boundary()] },
    { id: 'undrawn', name: 'Meadow', mine: true, status: 'submitted', boundaries: [] },
    { id: 'rejected', mine: true, status: 'submitted', boundaries: [boundary({ status: 'rejected' })] },
    { id: 'closed', name: 'Orchard', mine: true, status: 'submitted', boundaries: [boundary({ externalSearchAllowed: false })] },
    { id: 'revoked', name: 'Paddock', mine: true, status: 'submitted', boundaries: [boundary({ consentRevokedAt: 5 })] },
    { id: 'theirs', name: 'Neighbor wood', mine: false, status: 'submitted', boundaries: [boundary()] },
    { id: 'gone', name: 'Sold', mine: true, status: 'withdrawn', boundaries: [boundary()] },
  ] };
  const lands = landChoices(view);
  assert.deepEqual(lands.map((l) => [l.id, l.ready, l.missing]), [['ready', true, null], ['undrawn', false, 'boundary'], ['rejected', false, 'boundary'], ['closed', false, 'permission'], ['revoked', false, 'permission']]);
  assert.equal(lands[2].name, 'Unnamed land');
  assert.match(lands[3].message, /That choice is yours/);
  assert.match(lands[1].message, /Draw its boundary/);
  assert.deepEqual(landChoices({}), []);
});

await test('FX2 the choices are exactly the ones the server accepts', () => {
  assert.deepEqual(LAND_COVER_CHOICES.map((c) => c.id), [...LAND_COVERS]);
  assert.deepEqual(REGION_CHOICES.map((c) => c.id), [...REGIONS]);
  for (const choice of [...LAND_COVER_CHOICES, ...REGION_CHOICES]) assert.ok(choice.label);
});

const site = {
  fieldAreaHa: 10.234, jurisdiction: { lines: ['This plan is for land in Testtown, Example County, Testland.', 'Town, county, state and federal rules can limit where and what you plant. VergeCommon has not checked this plan against them.'] }, limits: ['United States only'],
  options: [
    { id: 'hedge', title: 'A native hedge', summary: 'Round the edge', layout: { mode: 'perimeter_hedge' }, preview: { label: 'derived', figures: { treeShare: 0.0834 }, exceptions: [], mapSvg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect/></svg>' } },
    { id: 'rows', title: 'Alley rows', summary: 'Rows on the contour', layout: { mode: 'parallel_contour' }, preview: { label: 'derived', figures: { treeShare: 0.2 }, exceptions: ['one row shortened'], mapSvg: 'not a drawing' } },
  ],
  notOffered: [{ id: 'hedge-and-rows', reason: 'over the tree cover cap', secret: 'x' }], jobLayouts: [{ id: 'designer-choice', label: 'Designer choice' }],
};

await test('FX3 FX4 FX5 options keep their label, show the drawing as a picture and name whose rules apply', () => {
  const cards = optionCards(site);
  assert.equal(cards.areaHa, '10.23');
  assert.equal(cards.place.length, 2);
  assert.deepEqual(cards.options.map((o) => [o.id, o.treeShare, o.label]), [['hedge', '8.3%', 'derived'], ['rows', '20%', 'derived']]);
  assert.match(cards.options[0].image, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  assert.doesNotMatch(cards.options[0].image, /[<>]/, 'the drawing is encoded, so it cannot become markup');
  assert.equal(cards.options[1].image, null, 'something that is not a drawing is not shown');
  assert.deepEqual(cards.notOffered, [{ id: 'hedge-and-rows', reason: 'over the tree cover cap' }]);
  assert.equal(svgImage('<svg>' + 'x'.repeat(SVG_LIMIT)), null);
  assert.equal(svgImage(undefined), null);
  assert.equal(svgImage('<script>alert(1)</script>'), null);
  // the screen itself never places engine output in the page as markup
  const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /dangerouslySetInnerHTML|innerHTML/);
  assert.doesNotMatch(panel, /lawful|certif|guarantee[sd]? that/i);
  assert.deepEqual(optionCards(undefined).options, []);
});

const result = {
  jobId: 'job', date: '2027-05-01', engine: { name: 'contour-alley-designer', version: '0.8.0' },
  layouts: [
    { id: 'hedge', label: 'A native hedge', state: 'imported', verdict: 'confirmed (model)', exceptions: [], failing: [], links: [{ type: 'hedgerow' }],
      figures: [{ id: 'c1', statement: 'Tree cover', label: 'derived', value: 8.34, unit: '%' }, { id: 'npv_usd', statement: 'npv usd', label: 'modelled', value: 12345.678, unit: 'USD' }, { id: 'c3', statement: 'Planting is native', label: 'stated', value: null, unit: null }] },
    { id: 'rows', label: 'Alley rows', state: 'imported', verdict: 'not confirmed (model)', exceptions: [], failing: ['soil carbon'], links: [], figures: [] },
    { id: 'bad', label: 'Bad', state: 'refused', reason: 'the Land Package holds a map layer' },
  ],
};

await test('FX3 FX5 a plan shows each verdict whole, every figure with its label, and the model note', () => {
  const cards = planCards(result);
  assert.equal(cards.note, MODEL_NOTE);
  assert.match(MODEL_NOTE, /not a guarantee/);
  assert.equal(cards.engine, 'contour-alley-designer 0.8.0');
  assert.deepEqual(cards.layouts.map((l) => [l.id, l.verdict ?? null, l.held ?? null]), [['hedge', 'confirmed (model)', true], ['rows', 'not confirmed (model)', false], ['bad', null, null]]);
  assert.deepEqual(cards.layouts[0].figures, [
    { id: 'c1', text: 'Tree cover: 8.34 %', label: 'derived' },
    { id: 'npv_usd', text: 'npv usd: 12,346 USD', label: 'modelled' },
    { id: 'c3', text: 'Planting is native', label: 'stated' },
  ]);
  for (const layout of cards.layouts.filter((l) => !l.refused)) for (const f of layout.figures) assert.ok(f.label, f.id);
  assert.equal(cards.layouts[0].hedges, 1);
  assert.deepEqual(cards.layouts[1].failing, ['soil carbon']);
  assert.deepEqual([cards.layouts[2].refused, cards.layouts[2].reason], [true, 'the Land Package holds a map layer']);
  assert.doesNotMatch(JSON.stringify(cards), /"confirmed"|lawful/);
});

await test('FX6 accept, share and remove follow the commands', () => {
  const view = {
    parcels: [{ id: 'mine', name: 'Back field', mine: true }, { id: 'theirs', name: 'Their wood', mine: false }],
    fieldDesigns: [
      { id: 'd1', parcelId: 'mine', label: 'Hedge', verdict: 'confirmed (model)', date: '2027-05-01', accepted: true, shared: false, figures: [] },
      { id: 'd2', parcelId: 'mine', label: 'Proposed by a steward', verdict: 'confirmed (model)', accepted: false, shared: false },
      { id: 'd3', parcelId: 'theirs', label: 'For a member', verdict: 'confirmed (model)', accepted: false, shared: false },
      { id: 'd4', shared: true, label: 'A neighbor shared', verdict: 'confirmed (model)', figures: [] },
    ],
  };
  assert.deepEqual(savedCards(view).map((d) => [d.id, d.canAccept, d.canShare, d.canRemove, d.proposal, d.fromNeighbor]), [
    ['d1', false, true, true, false, false],
    ['d2', true, false, true, true, false],
    ['d3', false, false, true, true, false],      // a steward sees it and may remove it, but only the landowner accepts or shares
    ['d4', false, false, false, false, true],
  ]);
  assert.equal(savedCards(view)[3].landName, '', 'a shared design shows no land');
  assert.deepEqual(savedCards({}), []);
});

// Yards (engine YD1-YD5):
//  YS1 a yard is one of the land choices and the server accepts it;
//  YS2 a yard's answer is a sketch: no layout to score, no field layouts mentioned, and it says so;
//  YS3 other land is unchanged.
await test('YS1 YS2 YS3 a yard gets a sketch and nothing to score', async () => {
  const flow = await import('../lib/field-design-flow.mjs');
  const { LAND_COVERS } = await import('../server/field-design.mjs');
  assert.ok(flow.LAND_COVER_CHOICES.some((c) => c.id === 'yard'));
  assert.deepEqual(flow.LAND_COVER_CHOICES.map((c) => c.id), [...LAND_COVERS]);
  const site = {
    fieldAreaHa: 0.2,
    sketchOnly: true,
    options: [{ id: 'hedge', title: 'A native hedge around your yard', summary: 's', layout: { mode: 'perimeter_hedge' }, preview: { figures: { treeShare: 0.4 }, label: 'derived' } }],
    notOffered: [{ id: 'rows', reason: 'tree rows are for fields; a yard is offered a hedge' }, { id: 'hedge-and-rows', reason: 'x' }],
    jobLayouts: [{ id: 'designer-choice' }],
  };
  const yard = flow.optionCards(site);
  assert.equal(yard.sketchOnly, true);
  assert.deepEqual(yard.jobLayouts, [], 'nothing can be sent to be scored');
  assert.deepEqual(yard.notOffered, []);
  assert.equal(yard.note, flow.SKETCH_NOTE);
  assert.match(flow.SKETCH_NOTE, /not given carbon, money or a verdict/);
  assert.equal(yard.options.length, 1);
  const tooSmall = flow.optionCards({ ...site, options: [], notOffered: [{ id: 'hedge', reason: 'plants 0.889 of the field' }, { id: 'rows', reason: 'x' }] });
  assert.deepEqual(tooSmall.notOffered, [{ id: 'hedge', reason: 'plants 0.889 of the field' }]);
  const field = flow.optionCards({ ...site, sketchOnly: false });
  assert.equal(field.sketchOnly, false);
  assert.equal(field.note, '');
  assert.equal(field.jobLayouts.length, 1);
  assert.equal(field.notOffered.length, 2);
});

// Plan my land is open to every member:
//  OT1 the tab is always there; OT2 a field or yard plan needs the planning services and the
//  owner's permission, and says which is missing; OT3 an outline is enough to start, for woods.
await test('OT1 OT2 OT3 the tab is open; only field and yard plans wait on services and permission', async () => {
  const flow = await import('../lib/field-design-flow.mjs');
  const { readFileSync } = await import('node:fs');
  const ring = [[-73, 44], [-72.99, 44], [-72.99, 44.01], [-73, 44]];
  const parcel = (boundary) => ({ id: 'p', name: 'Back woods', mine: true, boundaries: boundary ? [boundary] : [] });
  const lands = (boundary) => flow.landChoices({ parcels: [parcel(boundary)] });
  const [bare] = lands(null), [drawn] = lands({ status: 'submitted', geometry: { type: 'Polygon', coordinates: [ring] } }), [allowed] = lands({ status: 'submitted', externalSearchAllowed: true, geometry: { type: 'Polygon', coordinates: [ring] } });
  assert.deepEqual([bare.drawn, drawn.drawn, allowed.drawn], [false, true, true]);
  assert.deepEqual([drawn.ready, allowed.ready], [false, true]);
  assert.equal(flow.fieldChoiceBlock(allowed, true), '');
  assert.equal(flow.fieldChoiceBlock(allowed, false), flow.FIELDS_OFF);
  assert.match(flow.fieldChoiceBlock(drawn, true), /Allow outside services for this boundary/);
  assert.match(flow.FIELDS_OFF, /Woods plans work now/);
  const app = readFileSync(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /features\?\.fieldDesign \? \['design'\]/, 'the tab does not wait on the planning services');
  assert.match(app, /fields=\{!!data\.features\?\.fieldDesign\}/);
  const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /item\.drawn \?/, 'an outline is enough to start');
  assert.match(panel, /disabled=\{!!fieldChoiceBlock\(land, fields\)\}/);
});

await test('FX7 the region question says plant lists exist for these regions only, and what works elsewhere', async () => {
  const { REGION_NOTE } = await import('../lib/field-design-flow.mjs');
  assert.deepEqual(REGION_CHOICES.map((choice) => choice.id).sort(), [...REGIONS].sort(), 'the choices are the engine’s regions');
  assert.match(REGION_NOTE, /these three regions so far/);
  assert.match(REGION_NOTE, /choose Woods, whose sketches work anywhere/);
  assert.equal(REGION_CHOICES.length, 3, 'the note says three');
  assert.match(readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8'), /data-region-note>\s*\{REGION_NOTE\}/);
});
