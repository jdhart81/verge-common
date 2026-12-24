// Try it without an account (app/try, components/try-plan.tsx): draw your woods and see corridor
// sketches, worked out in the browser. Pure helpers. Invariants (tests in tests/try-plan.test.mjs):
//  TP1 no account and nothing sent: the page makes no request that carries the outline. The map
//      and the aerial photo load only after their own buttons, each with its note;
//  TP2 nothing is stored unless the visitor asks to keep the sketch. Then only the outline is
//      kept, in this tab's session storage, and the page says so beside the button;
//  TP3 a kept outline is offered in the short start after sign-up, read with the same checks as
//      any outline (corner count, size). It stays in this tab through a refresh, and is removed
//      once the land is saved, or when it cannot be read;
//  TP4 the page says what it is: a sketch, not a scored plan, with the corridor caveat, and that
//      field and yard plans need an account because they ask outside services about the land;
//  TP5 the home page's "Try a plan without an account" leads here.
import { corners, drawWords } from './draw-land.mjs';

export const TRY_KEY = 'vergecommon.try.outline';
export const TRY_KEEP_NOTE = 'Keeping it saves only this outline, in this browser tab, until you finish signing up. Nothing is sent before then.';
export const TRY_SCOPE = 'This is a sketch for woods, worked out in your browser. It is not a scored plan. Plans for a field or a yard need a free account, because they ask public elevation, climate and soil services about your land, and only with your say-so.';
export const TRY_SIGNUP = '/account?mode=register&returnTo=%2Fworkspace%2F';

/** TP2: keep the outline for the sign-up that follows. Returns whether it was kept. */
export function stashOutline(text, storage) {
  if (!drawWords(text).ready) return false;
  try {
    storage.setItem(TRY_KEY, String(text));
    return true;
  } catch {
    return false;
  }
}

/** TP3: the kept outline, or ''. One that cannot be read is removed; a good one stays until used. */
export function keptOutline(storage) {
  let text = '';
  try {
    text = storage.getItem(TRY_KEY) ?? '';
  } catch {
    return '';
  }
  if (drawWords(text).ready) return text;
  dropOutline(storage);
  return '';
}

/** TP3: forget the kept outline. */
export function dropOutline(storage) {
  try {
    storage.removeItem(TRY_KEY);
  } catch {
    // nothing is held where storage is refused
  }
}

/** The ring the sketch is made from, or null until the outline is usable. */
export const tryRing = (text) => (drawWords(text).ready ? corners(text).points : null);
