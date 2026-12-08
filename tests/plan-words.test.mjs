// A scored plan in plain words (lib/plan-words.mjs):
//  RW1 every number is the engine's own; only the sentence and the unit change;
//  RW2 an unknown figure is shown as the engine stated it; only a repeat of a shown number is left out;
//  RW3 each figure keeps its label; RW4 the order is land, planting, plants, carbon, money;
//  RW5 nothing is described as income, a payment or a promise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plainFigures } from '../lib/plan-words.mjs';
import { planCards, savedCards } from '../lib/field-design-flow.mjs';

// the figures of a real hedge plan, as the engine returned them on 7 December 2026
const hedge = [
  { id: 'field-area', statement: 'Field area on the supplied elevation grid', label: 'derived', value: 107200, unit: 'm2' },
  { id: 'tree-row-area', statement: 'Area planted to tree rows in the best design', label: 'modelled', value: 12700, unit: 'm2' },
  { id: 'plants-total', statement: 'Plants needed for the tree rows (central draw)', label: 'modelled', value: 1456, unit: 'plants' },
  { id: 'hedge-area', statement: 'Area of the permanent perimeter hedge on the outer field edge', label: 'modelled', value: 12700, unit: 'm2' },
  { id: 'hedge-width', statement: 'Width of the perimeter hedge, set by the owner', label: 'modelled', value: 10, unit: 'm' },
  { id: 'upfront-support-year25', statement: 'Upfront support that would bring breakeven to year 25 (central draw)', label: 'modelled', value: 0, unit: 'USD' },
  { id: 'worst_case_net_tCO2e', statement: 'worst case net tCO2e', label: 'modelled', value: 124, unit: 'tCO2e' },
  { id: 'worst_case_score_usd', statement: 'worst case score usd', label: 'modelled', value: 24506, unit: 'USD' },
  { id: 'plants_total', statement: 'plants total', label: 'modelled', value: 1456 },
];
const text = (figures) => plainFigures(figures).map((f) => f.text);

await test('RW1 the numbers are the engine’s; only the sentence and unit change', () => {
  assert.deepEqual(text(hedge), [
    'Your land: 26.5 acres (10.7 hectares)',
    'Hedge width: 10 m (33 feet)',
    'Hedge around the edge: 3.14 acres (1.27 hectares)',
    'Trees and shrubs to plant: 1,456',
    'Net carbon stored in the worst simulated run: 124 tonnes of CO2e',
    'Help needed up front for the planting to pay for itself by year 25: $0',
    'Design score, the engine’s own figure for ranking layouts, not income: $24,506',
  ]);
  // the conversions are fixed: one acre is 4046.8564224 m2, one foot 0.3048 m
  assert.equal(text([{ id: 'field-area', value: 4046.8564224, unit: 'm2' }])[0], 'Your land: 1 acre (0.4 hectares)');
  assert.equal(text([{ id: 'alley-width', value: 30.48, unit: 'm' }])[0], 'Open alley between tree rows: 30.5 m (100 feet)');
});

await test('RW2 unknown figures are shown as stated; only a repeat is left out', () => {
  assert.deepEqual(text([{ id: 'new-thing', statement: 'Something the engine added', label: 'estimated', value: 12.345, unit: 'kg' }]), ['Something the engine added: 12.3 kg']);
  assert.deepEqual(text([{ id: 'bare' }]), ['bare']);
  // a known id in a unit this module does not expect is not converted
  assert.deepEqual(text([{ id: 'field-area', statement: 'Field area', value: 26, unit: 'acres' }]), ['Field area: 26 acres']);
  assert.deepEqual(text([{ id: 'field-area', statement: 'Field area', value: 'large', unit: 'm2' }]), ['Field area: large m2']);
  // repeats: left out only when the number is the same and the other is shown
  assert.equal(plainFigures(hedge).length, hedge.length - 2);
  const differs = hedge.map((f) => (f.id === 'tree-row-area' ? { ...f, value: 9000 } : f));
  assert.ok(text(differs).includes('Planted in tree rows: 2.22 acres (0.9 hectares)'));
  assert.deepEqual(text([{ id: 'plants_total', statement: 'plants total', value: 7 }]), ['plants total: 7']);
  for (const odd of [undefined, null, 'x', [null, 3, { value: 1 }]]) assert.deepEqual(plainFigures(odd), []);
  // sketches, which carry their own words, pass through
  assert.deepEqual(text([{ id: 'tree-share', statement: 'Trees and shrubs', label: 'derived', value: 20.4, unit: '% of the woods' }]), ['Trees and shrubs: 20.4 % of the woods']);
});

await test('RW3 each figure keeps its label', () => {
  const out = plainFigures(hedge);
  assert.equal(out.find((f) => f.id === 'field-area').label, 'derived');
  assert.ok(out.filter((f) => f.id !== 'field-area').every((f) => f.label === 'modelled'));
  assert.equal(plainFigures([{ id: 'cost-share-indicative', value: 5000, unit: 'USD', label: 'estimated' }])[0].label, 'estimated');
});

await test('RW4 land, planting, plants, carbon, then money', () => {
  const shuffled = [...hedge].reverse();
  assert.deepEqual(plainFigures(shuffled).map((f) => f.id), ['field-area', 'hedge-width', 'hedge-area', 'plants-total', 'worst_case_net_tCO2e', 'upfront-support-year25', 'worst_case_score_usd']);
  const alleys = plainFigures([{ id: 'zz-unknown', statement: 'Later thing', value: 1 }, { id: 'tree-row-area', value: 20000, unit: 'm2' }, { id: 'alley-width', value: 20, unit: 'm' }, { id: 'field-area', value: 100000, unit: 'm2' }]);
  assert.deepEqual(alleys.map((f) => f.id), ['field-area', 'alley-width', 'tree-row-area', 'zz-unknown']);
});

await test('RW5 nothing is called income, a payment or a promise, and the screens use these words', () => {
  const all = text([...hedge, { id: 'cost-share-indicative', value: 5000, unit: 'USD' }, { id: 'alley-width', value: 20, unit: 'm' }]).join(' | ');
  assert.doesNotMatch(all, /you will (earn|receive|get)|guarantee|profit|\bpays you\b|revenue/i);
  assert.match(all, /not income/);
  assert.match(all, /not an offer or an eligibility decision/);
  const cards = planCards({ layouts: [{ id: 'hedge', state: 'imported', label: 'A native hedge', verdict: 'confirmed (model)', figures: hedge }] });
  assert.equal(cards.layouts[0].verdict, 'confirmed (model)');
  assert.equal(cards.layouts[0].figures[0].text, 'Your land: 26.5 acres (10.7 hectares)');
  const saved = savedCards({ parcels: [{ id: 'p', mine: true, name: 'Field' }], fieldDesigns: [{ id: 'd', parcelId: 'p', label: 'x', verdict: 'confirmed (model)', figures: hedge }] });
  assert.equal(saved[0].figures[0].text, 'Your land: 26.5 acres (10.7 hectares)');
  assert.match(readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8'), /className="plan-drawing"/);
});
