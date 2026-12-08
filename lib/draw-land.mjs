// Drawing land by tapping its corners on a map (components/draw-land.tsx). Pure: it turns taps
// into the same outline text the coordinate editor reads and writes. Invariants (tests in
// tests/draw-land.test.mjs):
//  DP1 the aerial photo is asked for only after the member presses its button: until then the
//      map has no photo source at all, so no request goes to the Geological Survey;
//  DP2 the button's note says who will see what before it is pressed, and the outline's lines
//      stay above the photo;
//  DP3 a tap adds a corner, a drag moves one, Undo takes the last one off and Start again clears
//      them; the outline text and the coordinate editor always show the same corners;
//  DP4 the member is told where they are in plain words: what to do next, how many corners,
//      and from three corners the size in acres and hectares. A shape that crosses itself or
//      encloses nothing is said to be so and gives no size, and a shape larger than
//      MAX_DRAWN_HECTARES, which is a tap made before zooming in, is said to be too large;
//  DP5 drawing sends nothing: the outline stays in the browser until the member asks for plans.
import { MAX_CORNERS, draftPoints, draftText } from './boundary-editor.mjs';
import { validateBoundary } from './monitoring.mjs';

export const SQUARE_METRES_PER_ACRE = 4046.8564224;
export const MAX_DRAWN_HECTARES = 20000;                                          // about 49,000 acres, 77 square miles
export const PHOTO_BUTTON_NOTE = 'The aerial photo loads from the US Geological Survey, which will see your internet address and the area you look at. Your outline is not sent.';

const fixed = (value) => Number(value.toFixed(6));                               // about 10 cm; no stray float digits

/** The corners in an outline text; an unreadable text gives none and says why. */
export function corners(text) {
  try {
    return { points: draftPoints(String(text ?? '')), error: '' };
  } catch (error) {
    return { points: [], error: error.message };
  }
}

/** DP3: the outline text after a tap, a drag, an undo or a clear. */
export function withCorner(text, point) {
  const { points } = corners(text);
  if (points.length >= MAX_CORNERS) return text;
  return draftText([...points, [fixed(point[0]), fixed(point[1])]]);
}
export function movedCorner(text, index, point) {
  const { points } = corners(text);
  if (!Number.isInteger(index) || index < 0 || index >= points.length) return text;
  return draftText(points.map((p, i) => (i === index ? [fixed(point[0]), fixed(point[1])] : p)));
}
export const withoutLast = (text) => draftText(corners(text).points.slice(0, -1));

const size = (squareMetres) => {
  const acres = squareMetres / SQUARE_METRES_PER_ACRE;
  const hectares = squareMetres / 10000;
  const show = (value) => (value >= 100 ? Math.round(value).toLocaleString('en-US') : value >= 10 ? value.toFixed(1) : value.toFixed(2));
  return `about ${show(acres)} acres (${show(hectares)} hectares)`;
};

/** DP4: what the member is told under the map. */
export function drawWords(text) {
  const { points, error } = corners(text);
  if (error) return { ready: false, text: `This outline cannot be read. ${error}` };
  if (!points.length) return { ready: false, text: 'Tap each corner of your land, going around its edge.' };
  if (points.length < 3) return { ready: false, text: `${points.length} ${points.length === 1 ? 'corner' : 'corners'}. Tap the next one.` };
  try {
    const { areaSquareMetres } = validateBoundary({ type: 'Polygon', coordinates: [[...points, points[0]]] });
    if (areaSquareMetres > MAX_DRAWN_HECTARES * 10000) return { ready: false, text: `${points.length} corners, ${size(areaSquareMetres)}. That is far larger than one piece of land. Zoom in until you can see your land, then press Start again.` };
    return { ready: true, text: `${points.length} corners, ${size(areaSquareMetres)}. Drag a corner to move it, or tap to add another.` };
  } catch (problem) {
    return { ready: false, text: `${points.length} corners, but the shape is not usable yet. ${problem.message}` };
  }
}
