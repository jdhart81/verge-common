// Keeping a sketch: a woods corridor, a yard hedge or an unscored layout kept with its land so the
// owner can share it with the co-op.
// Invariants (tests in tests/land-sketch.test.mjs; see docs/FIELD_DESIGN.md):
//  SK1 only the member who recorded the land keeps a sketch for it, and never for withdrawn land;
//  SK2 a sketch holds no position and nothing free-typed: a kind, a width or spacing, a direction
//      word and a share of the land. Anything else in the request is dropped;
//  SK3 a sketch is never a result. It says "Sketch, not scored", its figures are labelled derived,
//      and it carries no carbon, money or verdict;
//  SK4 it is shared, shown and removed by the same rules as a saved plan: the owner shares it, and
//      other members then see it without the land it belongs to;
//  SK5 the same sketch is kept once, within the same limits as saved plans.
export const SKETCH_VERDICT = 'Sketch, not scored';
export const SKETCH_KINDS = Object.freeze({
  'woods-corridor': { label: 'A corridor through the woods', size: 'widthM', sizeWord: 'Corridor width', of: 'of the woods', direction: true },
  'hedge': { label: 'A native hedge', size: 'widthM', sizeWord: 'Hedge width', of: 'of the land', links: [{ type: 'hedgerow' }], mode: 'perimeter_hedge' },
  'tree-rows': { label: 'Tree rows', size: 'alleyM', sizeWord: 'Rows every', of: 'of the land', mode: 'parallel_contour' },
  'hedge-and-rows': { label: 'Hedge and tree rows', size: 'alleyM', sizeWord: 'Rows every', of: 'of the land', links: [{ type: 'hedgerow' }], mode: 'hedge_and_rows' },
});
// 'network': the corridor follows the network the co-op has mapped; it has no width of its own (ON2).
export const SKETCH_DIRECTIONS = Object.freeze(['along', 'across', 'network']);
const MAX_SIZE_M = 400, STEP_M = 5;

class SketchError extends Error {}

/** SK2, SK3: the record to keep, built only from the few values a sketch may hold. Throws on anything else. */
export function sketchRecord(input, today) {
  const kind = SKETCH_KINDS[input?.kind];
  if (!kind) throw new SketchError('Choose a kind of sketch.');
  if (kind.direction && !SKETCH_DIRECTIONS.includes(input.direction)) throw new SketchError('Choose which way the corridor runs.');
  const mapped = kind.direction && input.direction === 'network';      // set by the co-op's map, not by a width
  const size = mapped ? null : input[kind.size];
  if (!mapped && (!Number.isFinite(size) || size < STEP_M || size > MAX_SIZE_M || size % 1 !== 0)) throw new SketchError('A sketch needs a width or spacing of 5 to 400 whole metres.');
  const most = mapped ? 1 : 0.5;
  if (!Number.isFinite(input.share) || input.share <= 0 || input.share > most) throw new SketchError(mapped ? 'A sketch covers more than none of the land.' : 'A sketch covers more than none and at most half of the land.');
  const share = Math.round(input.share * 1000) / 1000;
  return {
    sketch: true,
    kind: input.kind,
    label: kind.label,
    verdict: SKETCH_VERDICT,
    claimClass: 'derived',
    date: today,
    ...(kind.mode ? { mode: kind.mode } : {}),
    ...(kind.direction ? { direction: input.direction } : {}),
    ...(mapped ? {} : { [kind.size]: size }),
    share,
    links: kind.links ?? [],
    figures: [
      { id: 'share', statement: 'Trees and shrubs', value: Math.round(share * 1000) / 10, unit: `% ${kind.of}`, label: 'derived' },
      ...(mapped ? [{ id: 'follows', statement: 'Follows', value: 'the co-op’s mapped corridor', unit: '', label: 'derived' }] : [{ id: 'size', statement: kind.sizeWord, value: size, unit: 'm', label: 'derived' }]),
    ],
  };
}

/** SK5: whether two sketches are the same sketch. */
export const sameSketch = (a, b) => a.sketch && b.sketch && a.kind === b.kind && a.widthM === b.widthM && a.alleyM === b.alleyM && a.direction === b.direction;

/** The kind and values to keep for a field layout from the engine. Null for a layout this screen cannot keep. */
export function sketchFromLayout(layout, share) {
  if (!layout || !Number.isFinite(share)) return null;
  if (layout.mode === 'perimeter_hedge' && layout.with_alleys) return { kind: 'hedge-and-rows', alleyM: layout.with_alleys.alley_m, share };
  if (layout.mode === 'perimeter_hedge') return { kind: 'hedge', widthM: layout.hedge_width_m, share };
  if (layout.mode === 'parallel_contour') return { kind: 'tree-rows', alleyM: layout.alley_m, share };
  return null;
}
