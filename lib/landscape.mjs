// The look the website shares with the phone apps: one valley, and a color for each neighbor.
// Invariants (docs/LOOK.md; tests in tests/look.test.mjs):
//  LK1 one drawing: content/landscape.json, read by the website, the iPhone app and the Android app;
//  LK2 the same colors of paper and moss everywhere, and every letter on them can be read (4.5 to 1);
//  LK3 the valley grows once and only as decoration: nothing moves for a person who asked for less motion;
//  LK4 the same name has the same color on every device. A color says nothing about a person;
//  LK5 the drawing is an illustration. It is never of a member's land and claims nothing about it.
import art from '../content/landscape.json' with { type: 'json' };

/** LK4. @param {string} name */
export function personColor(name) {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + /** @type {number} */ (letter.codePointAt(0))) % 9973;
  return art.people[sum % art.people.length];
}
/** The first letters of at most two words. @param {string} name */
export const letters = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => /[\p{L}\p{Nd}]/u.exec(word)?.[0] ?? '').join('').toUpperCase();

const [WIDE, HIGH] = art.size;
/** Two units past each edge, so no line shows where it meets its mirror image. @param {number[]} heights */
const hill = (heights) => `M-2 ${HIGH} L-2 ${heights[0]} ${heights.map((y, i) => `L${i * art.step} ${y}`).join(' ')} L${WIDE + 2} ${heights[heights.length - 1]} L${WIDE + 2} ${HIGH} Z`;
/** The shapes of the valley from back to front, each with its color. `order` is above 0 for a tree that grows. @param {string} season */
export function valley(season) {
  const c = art.seasons[/** @type {keyof typeof art.seasons} */ (season)];
  return {
    size: art.size, sky: c.sky, ink: c.ink, last: Math.max(...art.trees.map((t) => t[4])),
    sun: { x: art.sun[0], y: art.sun[1], r: art.sun[2], fill: c.sun },
    shapes: [
      ...[[art.far, c.far], [art.mid, c.mid], [art.near, c.near], [art.front, c.front]].map(([h, fill]) => ({ d: hill(/** @type {number[]} */ (h)), fill: String(fill) })),
      { d: `M${art.stream.map((p) => p.join(' ')).join(' L')} Z`, fill: c.stream },
    ],
    trees: art.trees.map(([x, foot, h, kind, order]) => {
      const n = (/** @type {number} */ v) => Math.round(v * 10) / 10;
      const crown = kind === 0
        ? [[1, 0.55, 0.19], [0.78, 0.32, 0.26], [0.55, 0.12, 0.33]].map(([tip, base, half]) => `M${x} ${n(foot - h * tip)} L${n(x + h * half)} ${n(foot - h * base)} L${n(x - h * half)} ${n(foot - h * base)} Z`).join(' ')
        : `M${n(x - h * 0.3)} ${n(foot - h * 0.56)} a${n(h * 0.3)} ${n(h * 0.38)} 0 1 1 ${n(h * 0.6)} 0 a${n(h * 0.3)} ${n(h * 0.38)} 0 1 1 ${n(-h * 0.6)} 0 Z`;
      return { x, foot, order, crown, fill: kind === 0 ? c.conifer : c.broad, trunk: `M${n(x - h * 0.05)} ${foot} v${n(-h * 0.22)} h${n(h * 0.1)} v${n(h * 0.22)} Z`, bark: c.trunk };
    }),
  };
}
/** @param {number[]} heights @param {string} fill */
const quiet = (heights, fill) => `<path d="M0 630 ${heights.map((y, i) => `L${i * art.step * 1.2} ${Math.round((630 - (HIGH - y) * 0.9) * 10) / 10}`).join(' ')} L1200 630 Z" fill="${fill}"/>`;
/** LK5: quiet hills under the progress picture, 1200 by 630. The phones draw the same. */
export const quietHills = () => quiet(art.near, '#1c5c42') + quiet(art.front, '#21664a');
