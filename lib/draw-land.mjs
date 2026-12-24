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
// Drawing on a phone (tests in tests/phone-draw.test.mjs):
//  PH1 a tap adds a corner only when the map's zoom is at least DRAW_MIN_ZOOM. Below that no
//      corner is added and the line under the map reads ZOOM_IN_WORDS (tapAddsCorner);
//  PH2 only a single tap adds a corner. A tap is held for TAP_WAIT_MS and dropped if a second
//      tap, a double-tap, a pinch or a second finger arrives first; two taps further apart than
//      that add two corners (tapGate, tapsThatAdd);
//  PH3 "Go to my location" is a full-width button under the map, at least TOUCH_TARGET_PX tall.
//      Only when it is pressed does the browser ask for the location; the map then flies to
//      LOCATE_ZOOM. The location is never sent or stored; only map pictures for that area load.
//      LOCATE_NOTE says so beside it; if the location is refused or unavailable the map stays
//      where it is and LOCATE_UNAVAILABLE is shown;
//  PH4 each corner marker has a hit area of TOUCH_TARGET_PX square (the dot stays MARKER_DOT_PX),
//      and Undo last corner and Start again are at least TOUCH_TARGET_PX tall;
//  PH5 the map is never taller than min(420px, 60svh), so on a phone part of the screen is
//      always outside it and the page can be scrolled from there;
//  PH6 on screens 720 px wide or less, a public co-op's page shows "Try it on your woods" before
//      its projects and updates (app/globals.css only);
//  PH7 DP1 to DP5, MS1 to MS5, TP1 to TP5, QS1 to QS6 and VG1 to VG6 stay true.
// The zoom hint and choosing a corner (tests in tests/phone-draw.test.mjs and draw-land.test.mjs):
//  ZH1 while there are no corners and the map is below DRAW_MIN_ZOOM, the line under the map reads
//      ZOOM_IN_WORDS before any tap, and stops at DRAW_MIN_ZOOM or closer (showZoomHint). An
//      outline that cannot be read still says so instead. The line sits right under the map,
//      above the map's buttons, so a phone shows the map and the words together;
//  ZH2 the zoom-hint step (lib/step-counts.mjs) still counts a tap made too far out, never the
//      hint shown from the start;
//  RC1 choosing a corner's marker shows REMOVE_CORNER_LABEL under the map, at least
//      TOUCH_TARGET_PX tall. Only pressing it removes that corner; the others keep their order;
//  RC2 a drag never chooses or removes a corner, and neither a tap on a marker nor the click a
//      browser sends after a drag adds one (clickAfterDrag). Choosing and removing work by keyboard;
//  RC3 the map, the outline text and the coordinate editor show the same corners afterwards. An
//      index out of range changes nothing (withoutCorner), and a choice lasts only while the
//      outline is the one it was made on, so the button never removes another corner (chosenCorner);
//  RC4 DP1 to DP5 and PH1 to PH7 stay true. Nothing new is sent off the device.
import { middle, sizeWords } from './coverage.mjs';
import { MAX_CORNERS, draftPoints, draftText } from './boundary-editor.mjs';
import { validateBoundary } from './monitoring.mjs';

export const MAX_DRAWN_HECTARES = 20000;                                          // about 49,000 acres, 77 square miles
export const PHOTO_BUTTON_NOTE = 'The aerial photo loads from the US Geological Survey, which will see your internet address and the area you look at. Your outline is not sent.';

export const DRAW_MIN_ZOOM = 14;                                                  // a few fields across the screen
export const ZOOM_IN_WORDS = 'Zoom in until you can see your own woods, then tap its corners.';
export const TAP_WAIT_MS = 300;
export const LOCATE_ZOOM = 16;
export const TOUCH_TARGET_PX = 44;
export const MARKER_DOT_PX = 28;
export const REMOVE_CORNER_LABEL = 'Remove this corner';
export const CHOOSE_CORNER_WORDS = 'To remove a corner, tap its number on the map.';
export const MAP_HEIGHT = 'min(420px, 60svh)';
export const LOCATE_LABEL = 'Go to my location';
export const LOCATE_NOTE = 'Your browser asks first. VergeCommon never sends or keeps your location; only the map pictures for that area load, as when you move the map.';
export const LOCATE_UNAVAILABLE = "Your location isn't available. Zoom in on the map instead.";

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
/** RC1, RC3: the outline without one corner; the others keep their order. */
export function withoutCorner(text, index) {
  const { points } = corners(text);
  if (!Number.isInteger(index) || index < 0 || index >= points.length) return text;
  return draftText(points.filter((_, i) => i !== index));
}

/** RC3: the chosen corner's index, or -1 once the outline is no longer the one it was chosen on. */
export function chosenCorner(choice, text) {
  if (!choice || choice.text !== text) return -1;
  return Number.isInteger(choice.index) && choice.index >= 0 && choice.index < corners(text).points.length ? choice.index : -1;
}

/** DP4: what the member is told under the map. */
export function drawWords(text) {
  const { points, error } = corners(text);
  if (error) return { ready: false, text: `This outline cannot be read. ${error}` };
  if (!points.length) return { ready: false, text: 'Tap each corner of your land, going around its edge.' };
  if (points.length < 3) return { ready: false, text: `${points.length} ${points.length === 1 ? 'corner' : 'corners'}. Tap the next one.` };
  try {
    const { areaSquareMetres } = validateBoundary({ type: 'Polygon', coordinates: [[...points, points[0]]] });
    if (areaSquareMetres > MAX_DRAWN_HECTARES * 10000) return { ready: false, tooBig: true, text: `${points.length} corners, ${sizeWords(areaSquareMetres, middle(points))}. That is far larger than one piece of land. Zoom in until you can see your land, then press Start again.` };
    return { ready: true, text: `${points.length} corners, ${sizeWords(areaSquareMetres, middle(points))}. Drag a corner to move it, or tap to add another.` };
  } catch (problem) {
    return { ready: false, text: `${points.length} corners, but the shape is not usable yet. ${problem.message}` };
  }
}

/** PH1: whether a tap at this zoom adds a corner. */
export const tapAddsCorner = ({ zoom } = {}) => Number.isFinite(zoom) && zoom >= DRAW_MIN_ZOOM;

/** ZH1: whether the line under the map says to zoom in: from the start while too far out, or after a tap made there. */
export function showZoomHint({ tooFarOut, tapped, text }) {
  const { points, error } = corners(text);
  return !!tapped || (!!tooFarOut && !points.length && !error);
}

/** RC2: whether a click is only the end of a drag. Both times in ms; no drag yet is null. */
export const clickAfterDrag = (endedAt, now) => endedAt !== null && now - endedAt < TAP_WAIT_MS;

/**
 * PH2: holds each tap for `wait` ms. A second tap in that time (a double-tap) drops both, and
 * cancel() (a dblclick, a pinch or a second finger) drops the one held. `later` and `stop` are
 * setTimeout and clearTimeout, passed in so a test can run its own clock.
 */
export function tapGate({ onTap, wait = TAP_WAIT_MS, later = setTimeout, stop = clearTimeout }) {
  let held = null;
  const cancel = () => {
    if (held !== null) stop(held);
    held = null;
  };
  return {
    tap(value) {
      if (held !== null) return cancel();
      held = later(() => {
        held = null;
        onTap(value);
      }, wait);
    },
    cancel,
  };
}

/**
 * PH2: the taps of a timeline that add corners, run through tapGate on a synthetic clock.
 * Events: { at: ms, type: 'tap' | 'dblclick' | 'zoomstart' | 'touches2' }.
 */
export function tapsThatAdd(events, wait = TAP_WAIT_MS) {
  const added = [];
  const timers = new Map();
  let id = 0;
  let clock = 0;
  const later = (fn, ms) => {
    timers.set(++id, { at: clock + ms, fn });
    return id;
  };
  const stop = (key) => timers.delete(key);
  const runUntil = (time) => {
    for (const [key, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at > time) break;
      timers.delete(key);
      clock = timer.at;
      timer.fn();
    }
    clock = time;
  };
  const gate = tapGate({ onTap: (at) => added.push(at), wait, later, stop });
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    runUntil(event.at);
    if (event.type === 'tap') gate.tap(event.at);
    else gate.cancel();
  }
  runUntil(Number.POSITIVE_INFINITY);
  return added;
}
