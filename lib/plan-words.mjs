// A scored plan's figures in plain words. The engine's statements are written for a report
// ("Area planted to tree rows in the best design: 12,700 m2"); a landowner reads acres. Pure.
// Invariants (tests in tests/plan-words.test.mjs):
//  RW1 every number shown is the engine's own. Plain words change the sentence and the unit
//      only: square metres become acres and hectares, metres gain feet, by fixed conversion;
//  RW2 a figure this module does not know is shown as the engine stated it. Nothing is dropped
//      except a figure that repeats another shown figure's number for the same thing;
//  RW3 each figure keeps its label (derived, modelled, estimated) exactly as checked;
//  RW4 the order is the land, what is planted, what to plant, carbon, then money;
//  RW5 no figure is described as income, a payment or a promise. The design score is said to be
//      the engine's ranking figure, and the cost-share figure is said not to be an offer.
const ACRE = 4046.8564224;
const FOOT = 0.3048;

const digits = (value) => (value >= 100 ? 0 : value >= 10 ? 1 : 2);
const show = (value, places = digits(Math.abs(value))) => value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: places });
const unit = (shown, one, many) => `${shown} ${shown === '1' ? one : many}`;
const area = (m2) => `${unit(show(m2 / ACRE), 'acre', 'acres')} (${unit(show(m2 / 10000), 'hectare', 'hectares')})`;
const length = (m) => `${show(m)} m (${show(m / FOOT, 0)} feet)`;
const dollars = (value) => `$${show(value, 0)}`;

// id -> [order, sentence, how to show the value, the unit the engine must have used]
const KNOWN = {
  'field-area': [10, 'Your land', area, 'm2'],
  'hedge-width': [20, 'Hedge width', length, 'm'],
  'hedge-area': [21, 'Hedge around the edge', area, 'm2'],
  'alley-width': [22, 'Open alley between tree rows', length, 'm'],
  'tree-row-area': [23, 'Planted in tree rows', area, 'm2'],
  'plants-total': [30, 'Trees and shrubs to plant', (n) => show(n, 0), 'plants'],
  worst_case_net_tCO2e: [40, 'Net carbon stored in the worst simulated run', (t) => `${show(t)} tonnes of CO2e`, 'tCO2e'],
  'upfront-support-year25': [50, 'Help needed up front for the planting to pay for itself by year 25', dollars, 'USD'],
  'cost-share-indicative': [51, 'Indicative cost-share from published schedules, not an offer or an eligibility decision', dollars, 'USD'],
  worst_case_score_usd: [52, 'Design score, the engine’s own figure for ranking layouts, not income', dollars, 'USD'],
};
// RW2: [left out, when this one is shown with the same number]
const REPEATS = [['plants_total', 'plants-total'], ['tree-row-area', 'hedge-area']];

const fallback = ({ id, statement, value, unit }) => [String(statement ?? id), [typeof value === 'number' && Number.isFinite(value) ? show(value) : value === null || value === undefined ? '' : String(value), unit].filter(Boolean).join(' ')].filter(Boolean).join(': ');

/** RW1 to RW5: figures as { id, text, label }, in reading order. */
export function plainFigures(figures) {
  const list = (Array.isArray(figures) ? figures : []).filter((f) => f && typeof f.id === 'string');
  const byId = new Map(list.map((f) => [f.id, f]));
  const repeated = new Set(REPEATS.filter(([drop, keep]) => byId.has(drop) && byId.has(keep) && byId.get(drop).value === byId.get(keep).value).map(([drop]) => drop));
  return list
    .filter((f) => !repeated.has(f.id))
    .map((f, index) => {
      const known = KNOWN[f.id];
      const usable = known && typeof f.value === 'number' && Number.isFinite(f.value) && (f.unit ?? known[3]) === known[3];
      return { order: usable ? known[0] : 90, index, id: f.id, text: usable ? `${known[1]}: ${known[2](f.value)}` : fallback(f), label: f.label ?? 'modelled' };   // RW3
    })
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(({ id, text, label }) => ({ id, text, label }));
}
