// What a landscape's path is called (docs/FRONT_DOOR.md, AN5). Forest country and open country are not
// the same thing, and a page about a prairie must not talk about woods. Pure; tests in
// tests/landscape-words.test.mjs.
export const COVER = Object.freeze({
  woods: Object.freeze({
    title: 'One landscape, one living path', about: 'Where woods could grow old and stay joined.', first: 'These are the woods yours could join.',
    pick: 'Tap the gold pieces you would be open to leaving to grow old. You can change your mind.',
    beside: 'Your woods are beside the path', besideWhy: 'Woods like yours are what it leans on: a hedge or a strip of trees can tie them in.',
    path: 'a path of woods', small: 'It shows how woods lie on the land and whether they join. It does not show that any animal uses them.', note: '',
  }),
  open: Object.freeze({
    title: 'One landscape, one living path', about: 'Where wild ground could stay whole and joined, along the water.', first: 'This is the living path your land could join.',
    pick: 'Tap the gold pieces you would be open to leaving to native plants. You can change your mind.',
    beside: 'Your land is beside the path', besideWhy: 'Land like yours is what it leans on: a strip of native plants can tie it in.',
    path: 'a path of native ground', small: 'It shows how ground lies along the water and whether it joins. It does not show that any animal uses it.',
    note: 'This is not forest country, and trees may not belong here. What belongs is the grass, scrub or wetland that grows by itself. The width of the path was set for forest, so here it is only a place to begin: ask a local ecologist.',
  }),
});
/** WM4: woods of another kind, such as tropical forest. They are woods, and the widths were not set for them. */
const ELSEWHERE = Object.freeze({ ...COVER.woods, note: 'These are not temperate woods. The width of the path was set for temperate forest, so here it is only a place to begin: ask a local ecologist.' });
/** @param {{ cover?: string, widths?: string } | null | undefined} plan */
export const coverWords = (plan) => (plan?.cover === 'open' ? COVER.open : plan?.widths === 'elsewhere' ? ELSEWHERE : COVER.woods);
/** AN2: what the page says while there is no drawing, and why. */
export function drawingWords(drawing) {
  if (!drawing) return '';
  if (drawing.state === 'drawing') return drawing.slow
    ? 'The public maps we draw from are not answering just now. We keep asking by ourselves. You do not have to wait: the map works already.'
    : 'We are drawing this landscape in 3D from public maps. It takes a few minutes. You do not have to wait: find your land on the map now.';
  if (drawing.state === 'failed') return `${drawing.why ?? 'This place could not be drawn in 3D.'}${/map works/.test(drawing.why ?? '') ? '' : ' The map works without it.'}`;
  return drawing.why ?? '';
}
