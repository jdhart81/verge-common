// The example on the no-account page (EX1 to EX7 in lib/try-plan.mjs). One made-up woodlot, put
// through the same corridor sketches a visitor gets. Pure: it reads no map, photo or storage and
// sends nothing. Tests in tests/try-plan.test.mjs.
import { woodlotOptions } from './woodlot-options.mjs';

export const EXAMPLE_LABEL = 'Example, not a real property';
// Out in the Atlantic, so that it can be nobody's land.
export const EXAMPLE_RING = Object.freeze([
  [-40.0032, 44.0004], [-40.0009, 44.0013], [-39.999, 44.0011], [-39.9968, 44.0017],
  [-39.9961, 44.0003], [-39.9975, 43.9989], [-40.0004, 43.9992], [-40.0027, 43.9986],
]);
export const EXAMPLE_STEPS = Object.freeze([
  'Draw your edges.',
  'Compare the sketches.',
  'Keep one, or show a neighbor.',
]);

/**
 * EX1, EX2: the sketch the tool offers first for a woodlot, at the width it starts with, and the
 * words beside it. Every figure is read from the result. Null when the tool offers no sketch.
 * @param {ReturnType<typeof woodlotOptions>} made
 */
export function exampleFrom(made) {
  const option = made?.options[0], step = option?.steps[option.start];
  const corridor = step?.overlay.collection.features.find((f) => f.properties.kind === 'corridor')?.geometry;
  if (!corridor) return null;
  const share = `${Math.round(step.share * 1000) / 10}%`, wide = `${step.widthM} m wide (about ${Math.round(step.widthM / 0.3048)} feet)`;
  return {
    corridor,
    words: `The dark band is where trees would be left to grow old. Here it is ${wide} and takes ${share} of the woods.`,
    title: `${EXAMPLE_LABEL}. A made-up woodlot, north at the top, with one dark band of trees running ${option.id === 'along' ? 'the long way' : 'the short way'} across it. The band is ${wide} and takes ${share} of the woods.`,
    note: made.note,
  };
}

let kept;
/** The example, worked out once by the server and sent with the page. */
export const exampleSketch = () => (kept ??= exampleFrom(woodlotOptions(EXAMPLE_RING)));
