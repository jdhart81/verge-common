// The regeneration story: one landscape, drawn once as the page opens, in which the farm hedge,
// the working woodlot and veins of woods left to grow old become a single system that neighbors
// share. Used on the sign-in page (tall) and the home page (wide).
// Invariants (tests in tests/regeneration-story.test.mjs):
//  RS1 the story runs in one order: neighbors' land lines, fruit and nut hedges along them, tree
//      rows in the fields, the working woodlot, the veins that join them, the links between
//      homes as neighbors agree, the old trees along the veins, and birds last;
//  RS2 motion plays only for people who have not asked for reduced motion. Everyone else, and
//      any browser without animation, sees the finished picture at once;
//  RS3 it is drawing and style only: no script, no outside file. It plays once and stops on the
//      finished picture, and it is small enough to send with the page;
//  RS4 it is an illustration. Its label says what is drawn and counts or claims nothing;
//  RS5 it is one system: the tall picture is a window onto the wide one, never a second drawing;
//  RS6 working wood is drawn only outside the veins: no stump and no log stack sits on a vein,
//      because inside a corridor the crown trees are never cut;
//  RS8 nothing grows in the air: every vein, and the crown of every old tree on it, lies below
//      the skyline of the far ridge;
//  RS7 the same call always gives the same picture, and `ids` keeps several pictures on one page
//      from sharing an id.

export const REGEN_LABEL = 'Illustration: neighbors’ fields edged with fruit and nut hedges, tree rows in the fields, a working woodlot, and veins of woods left to grow old that join them into one landscape the neighbors share.';

// Seconds at which each part begins, and the gap between one plant and the next.
export const REGEN_STEPS = Object.freeze({ lines: 0.3, hedges: 1.1, hedgeGap: 0.025, rows: 4.3, rowGap: 0.02, woodlot: 5.5, woodGap: 0.03, veins: 7.6, shared: 8.8, old: 9.9, oldGap: 0.025, birds: 13.2 });
// The six scenes the home page names, and the second each begins: your land, field edges, a
// corridor sketched through the woods, neighbors agree, the woods grow old, the whole.
export const REGEN_SCENES = Object.freeze([0, REGEN_STEPS.hedges, REGEN_STEPS.woodlot, REGEN_STEPS.shared, REGEN_STEPS.old, REGEN_STEPS.birds]);

export const WIDE = Object.freeze({ x: 0, y: 0, w: 1200, h: 560 });
export const TALL = Object.freeze({ x: 372, y: 0, w: 436, h: 560 });

// ---- the land ---------------------------------------------------------------------------
const FIELDS = [
  ['#b3b374', [[0, 352], [232, 322], [330, 432], [118, 520], [0, 498]]],
  ['#728650', [[232, 322], [472, 326], [522, 432], [330, 432]]],
  ['#a5a868', [[472, 326], [702, 332], [762, 442], [522, 432]]],
  ['#7f9259', [[702, 332], [962, 320], [1042, 422], [762, 442]]],
  ['#b3b374', [[962, 320], [1200, 304], [1200, 442], [1042, 422]]],
  ['#9fa267', [[0, 498], [118, 520], [330, 432], [522, 432], [562, 560], [0, 560]]],
  ['#bdb97b', [[522, 432], [762, 442], [822, 560], [562, 560]]],
  ['#728650', [[762, 442], [1042, 422], [1200, 442], [1200, 560], [822, 560]]],
];
// Field edges that carry a hedge.
const HEDGES = [
  [[232, 322], [330, 432]],
  [[472, 326], [522, 432]],
  [[702, 332], [762, 442]],
  [[962, 320], [1042, 422]],
  [[118, 520], [330, 432], [522, 432], [762, 442], [1042, 422], [1200, 442]],
  [[522, 432], [562, 560]],
  [[762, 442], [822, 560]],
];
// Tree rows on the contour, with open alleys between them.
const ROWS = [
  [[18, 392], [110, 372], [214, 352]],
  [[10, 436], [120, 412], [262, 386]],
  [[20, 478], [140, 452], [296, 420]],
  [[1068, 356], [1130, 346], [1192, 338]],
  [[1090, 398], [1146, 390], [1196, 384]],
  [[586, 470], [660, 474], [748, 482]],
  [[600, 516], [690, 520], [786, 528]],
];
// The far ridge, as quadratic segments [start, control, end]. It is the skyline: above it is air.
const RIDGE = [[[0, 232], [160, 150], [340, 204]], [[340, 204], [520, 258], [652, 176]], [[652, 176], [784, 94], [900, 150]], [[900, 150], [1016, 206], [1200, 214]]];
/** RS8: the height of the land's skyline at `x`. */
export const skyline = (x) => {
  const [a, c, b] = RIDGE.find(([start, , end]) => x >= start[0] && x <= end[0]) ?? RIDGE.at(-1);
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2;
    if ((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t ** 2 * b[0] < x) lo = t; else hi = t;
  }
  const t = (lo + hi) / 2;
  return (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t ** 2 * b[1];
};
const CREEK = 'M652 200C604 250 704 286 646 338S566 418 612 470S700 520 664 572';
// The working woodlots: [centre x, centre y, half width, half height, trees].
const WOODLOTS = [[500, 284, 104, 36, 30], [842, 288, 86, 30, 23], [150, 290, 100, 28, 23], [1078, 282, 76, 24, 14]];
// Veins of woods left to grow old: a trunk down the creek and branches into every woodlot and
// out along the hedges, the way a stream gathers its tributaries.
const VEINS = [
  [24, [[652, 210], [628, 244], [672, 286], [646, 338], [590, 392], [596, 440]]],
  [13, [[650, 214], [604, 238], [552, 248]]],
  [15, [[652, 210], [722, 178], [800, 180], [880, 174]]],
  [9, [[800, 178], [820, 200]]],
  [18, [[664, 292], [590, 286], [520, 270], [440, 282]]],
  [10, [[520, 270], [498, 244]]],
  [10, [[590, 286], [566, 312]]],
  [18, [[672, 286], [760, 292], [838, 282], [906, 292]]],
  [10, [[838, 282], [862, 258]]],
  [10, [[760, 292], [786, 314]]],
  [14, [[440, 282], [330, 274], [226, 290], [128, 280]]],
  [9, [[226, 290], [196, 306]]],
  [9, [[330, 274], [352, 252]]],
  [14, [[906, 292], [990, 300], [1078, 282], [1160, 276]]],
  [9, [[1078, 282], [1052, 262]]],
  [13, [[646, 338], [560, 352], [498, 380]]],
  [13, [[646, 338], [706, 352], [732, 388]]],
];
const HOMES = [[176, 470], [436, 392], [906, 484], [1118, 478]];
// Working wood: stumps and a log stack at the woodlot's outer edge (RS6).
export const WORKED = Object.freeze([[452, 318], [474, 322], [884, 316], [96, 310], [1110, 302]]);
const LOGS = [430, 322];

// ---- helpers ----------------------------------------------------------------------------
const r1 = (n) => Math.round(n * 10) / 10;
const pts = (list) => list.map(([x, y]) => `${x} ${y}`).join(' ');
// A small fixed generator, so the picture never changes between calls (RS7).
const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
// Points every `step` along a polyline.
export const along = (line, step, offset = 0) => {
  const out = [];
  let carry = offset;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const len = Math.hypot(bx - ax, by - ay);
    for (; carry <= len; carry += step) out.push([ax + ((bx - ax) * carry) / len, ay + ((by - ay) * carry) / len]);
    carry -= len;
  }
  return out;
};
// A smooth path through the points of a polyline.
const smooth = (line) => {
  if (line.length < 3) return `M${pts(line).replace(' ', ' ')}`.replace(/^M(\S+ \S+) /, 'M$1L');
  const mid = (a, b) => [r1((a[0] + b[0]) / 2), r1((a[1] + b[1]) / 2)];
  let d = `M${line[0][0]} ${line[0][1]}L${mid(line[0], line[1]).join(' ')}`;
  for (let i = 1; i < line.length - 1; i++) d += `Q${line[i][0]} ${line[i][1]} ${mid(line[i], line[i + 1]).join(' ')}`;
  return `${d}L${line.at(-1)[0]} ${line.at(-1)[1]}`;
};
// Things farther up the picture are farther away, so they are drawn smaller.
const depth = (y) => r1(0.5 + Math.max(0, y - 150) / 520);
export const veinPoints = () => VEINS.flatMap(([, line]) => along(line, 6));
export const veinEdges = () => VEINS.flatMap(([width, line]) => along(line, 6).map(([x, y]) => [x, y - width / 2]));
export const OLD_TREE_HEIGHT = 58;

const CSS =
  '@media (prefers-reduced-motion: no-preference){' +
  '.regen .fade{animation:regen-fade 1.1s ease-out both;animation-delay:var(--d)}' +
  '.regen .grow use{transform-origin:0 0;animation:regen-grow .7s cubic-bezier(.2,.8,.3,1.25) both;animation-delay:var(--d)}' +
  '.regen .draw path{stroke-dasharray:1;animation:regen-draw 2.6s ease-in-out both;animation-delay:var(--d)}' +
  '.regen .arrive{animation:regen-arrive 1.8s ease-out both;animation-delay:var(--d)}' +
  '@keyframes regen-fade{from{opacity:0}}' +
  '@keyframes regen-grow{from{opacity:0;transform:scale(.05)}}' +
  '@keyframes regen-draw{from{stroke-dashoffset:1;opacity:0}}' +
  '@keyframes regen-arrive{from{opacity:0;transform:translate(-80px,22px)}}' +
  '}';

const DEFS =
  '<linearGradient id="rsky" x2="0" y2="1"><stop stop-color="#8cb6a3"/><stop offset="1" stop-color="#e6e8bd"/></linearGradient>' +
  '<linearGradient id="rshade" x2="0" y2="1"><stop offset=".42" stop-color="#123c32" stop-opacity="0"/><stop offset="1" stop-color="#102d24" stop-opacity=".95"/></linearGradient>' +
  // hedge plants: a shrub, a fruiting shrub, a nut tree
  '<g id="rh0"><ellipse cy="-6" rx="8" ry="7" fill="#4f7a45"/><ellipse cx="-2" cy="-8" rx="5" ry="4" fill="#6f9a5c"/></g>' +
  '<g id="rh1"><ellipse cy="-6" rx="8" ry="7" fill="#557f49"/><circle cx="-3" cy="-7" r="1.7" fill="#c9573f"/><circle cx="3" cy="-4" r="1.7" fill="#c9573f"/><circle cx="1" cy="-10" r="1.5" fill="#e08a5a"/></g>' +
  '<g id="rh2"><path d="M0 2V-9" stroke="#5a4a36" stroke-width="2"/><ellipse cy="-14" rx="8" ry="9" fill="#77893d"/><circle cx="-3" cy="-13" r="1.6" fill="#dcae4a"/><circle cx="3" cy="-17" r="1.6" fill="#dcae4a"/><circle cx="2" cy="-10" r="1.4" fill="#dcae4a"/></g>' +
  // a row tree, a woodlot tree, an old tree
  '<g id="rrow"><path d="M0 2V-8" stroke="#5a4a36" stroke-width="2"/><circle cy="-12" r="7" fill="#5c8a52"/><circle cx="-2" cy="-14" r="4" fill="#86ad70"/></g>' +
  '<g id="rwood"><path d="M0 3V-14" stroke="#415744" stroke-width="3"/><ellipse cy="-22" rx="12" ry="16" fill="#4c7d50"/><ellipse cx="-4" cy="-26" rx="7" ry="10" fill="#7ba468"/></g>' +
  '<g id="rold"><path d="M0 4V-24" stroke="#33402f" stroke-width="5"/><path d="M0-12l-9-9M0-16l9-8" stroke="#33402f" stroke-width="2.5" fill="none"/><ellipse cy="-36" rx="19" ry="22" fill="#24493a"/><ellipse cx="-9" cy="-30" rx="11" ry="12" fill="#2f5a43"/><ellipse cx="8" cy="-42" rx="11" ry="12" fill="#3d6e4f"/><ellipse cx="-3" cy="-47" rx="8" ry="8" fill="#5a8a5f"/></g>' +
  '<g id="rhome"><path d="M-9-1V10H9V-1" fill="#f9f5e9"/><path d="M-12-1 0-11 12-1Z" fill="#697d65"/><path d="M-2 10V3h4v7" fill="#6b4a33"/></g>' +
  '<g id="rstump"><ellipse rx="4.5" ry="2.2" fill="#c9b48a"/><path d="M-4.5 0v3q4.5 2.4 9 0V0" fill="#7a5c3e"/></g>';

/**
 * The picture as one SVG string. `shape` is 'wide' or 'tall' (RS5), `still` leaves the motion
 * out, and `ids` is added to the drawing's own ids so two pictures can share a page (RS7).
 */
export function regenerationStory({ shape = 'wide', still = false, ids = '' } = {}) {
  const view = shape === 'tall' ? TALL : WIDE;
  const s = REGEN_STEPS;
  const rand = seeded(20261208);
  const d = (seconds) => ` style="--d:${String(Number(seconds.toFixed(2)))}s"`;
  const plant = (id, [x, y], scale, when) => `<g transform="translate(${Math.round(x)} ${Math.round(y)})scale(${scale})"><use href="#${id}"${d(when)}/></g>`;

  const fields = FIELDS.map(([fill, shape_]) => `<path fill="${String(fill)}" d="M${pts(shape_)}Z"/>`).join('');
  // furrows: faint lines that follow each row, so the alleys read as cropped ground
  const furrows = ROWS.map((line) => `<path d="${smooth(line.map(([x, y]) => [x, y + 11]))}"/>`).join('');
  const lines = HEDGES.map((line) => `<path d="M${pts(line)}"/>`).join('');

  // RS1: hedges grow plant by plant, left to right across the whole picture
  const hedgePlants = HEDGES.flatMap((line) => along(line, 15, 6)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hedges = hedgePlants.map((p, i) => plant(`rh${(i * 7 + Math.floor(p[1])) % 3}`, p, depth(p[1]), s.hedges + i * s.hedgeGap)).join('');
  const rowPlants = ROWS.flatMap((line) => along(line, 24, 4)).sort((a, b) => a[0] - b[0]);
  const rows = rowPlants.map((p, i) => plant('rrow', p, depth(p[1]), s.rows + i * s.rowGap)).join('');

  const woodPlants = WOODLOTS.flatMap(([cx, cy, rx, ry, n]) =>
    Array.from({ length: n }, () => {
      const a = rand() * Math.PI * 2, k = Math.sqrt(rand());
      return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
    }),
  );
  const order = woodPlants.map((p, i) => [p, i]).sort((a, b) => a[0][1] - b[0][1]);       // far trees first, so near ones overlap them
  const woods = order.map(([p, i]) => plant('rwood', p, depth(p[1]), s.woodlot + i * s.woodGap)).join('');
  const worked = WORKED.map(([x, y]) => `<use href="#rstump" x="${x}" y="${y}"/>`).join('') +
    `<g transform="translate(${LOGS[0]} ${LOGS[1]})" fill="#8a6a48" stroke="#5a4a36" stroke-width=".8"><circle r="3.2"/><circle cx="6.5" r="3.2"/><circle cx="13" r="3.2"/><circle cx="3.2" cy="-5.5" r="3.2"/><circle cx="9.8" cy="-5.5" r="3.2"/></g>`;

  const veinPaths = VEINS.map(([width, line]) => `<path pathLength="1" stroke-width="${String(width)}" d="${smooth(line)}"/>`).join('');
  // old trees stand to either side of a vein, so the creek and the vein itself stay in view
  const oldPlants = VEINS.flatMap(([width, line], v) =>
    along(line, width > 12 ? 31 : 23, v ? 12 : 8).map(([x, y], i) => [x + (i % 2 ? 1 : -1) * (v ? 5 : 15) + (rand() - 0.5) * 6, y + (rand() - 0.5) * 5]),
  );
  const oldOrder = oldPlants.map((p, i) => [p, i]).sort((a, b) => a[0][1] - b[0][1]);
  const old = oldOrder.map(([p, i]) => plant('rold', p, r1(depth(p[1]) * 0.74), s.old + i * s.oldGap)).join('');

  const homes = HOMES.map(([x, y]) => `<use href="#rhome" transform="translate(${x} ${y})scale(${String(r1(depth(y) * 1.5))})"/>`).join('');
  const shared =
    `<path d="M${HOMES[0][0]} ${HOMES[0][1] - 26}Q300 366 ${HOMES[1][0]} ${HOMES[1][1] - 24}"/>` +
    `<path d="M${HOMES[1][0]} ${HOMES[1][1] - 24}Q680 366 ${HOMES[2][0]} ${HOMES[2][1] - 26}"/>` +
    `<path d="M${HOMES[2][0]} ${HOMES[2][1] - 26}Q1012 426 ${HOMES[3][0]} ${HOMES[3][1] - 26}"/>`;
  const nodes = HOMES.map(([x, y], i) => `<circle cx="${x}" cy="${y - (i === 1 ? 24 : 26)}" r="4.5"/>`).join('');

  const body =
    `<path fill="url(#rsky)" d="M0 0h1200v560H0z"/><circle cx="676" cy="96" r="50" fill="#f0f1cf" opacity=".75"/>` +
    `<path d="M${RIDGE[0][0].join(' ')}${RIDGE.map(([, c, b]) => `Q${c.join(' ')} ${b.join(' ')}`).join('')}V560H0Z" fill="#7da07c"/>` +
    `<path d="M0 268Q210 214 430 262T770 234T1200 262V560H0Z" fill="#5d8762"/>` +
    `<path d="M0 316Q300 286 600 312T1200 300V560H0Z" fill="#84935b"/>` +
    fields +
    `<g fill="none" stroke="#f4f1ea" stroke-width="1.4" opacity=".22">${furrows}</g>` +
    `<path d="${CREEK}" fill="none" stroke="#7fa8a3" stroke-width="13" stroke-linecap="round"/><path d="${CREEK}" fill="none" stroke="#a9c9c2" stroke-width="3" stroke-linecap="round" opacity=".6"/>` +
    `<g class="fade lines"${d(s.lines)} fill="none" stroke="#f1ecc0" stroke-width="1.6" stroke-dasharray="5 7" opacity=".6">${lines}</g>` +
    `<g class="draw veins"${d(s.veins)} fill="none" stroke="#dbe8a4" stroke-linecap="round" stroke-linejoin="round" opacity=".5">${veinPaths}</g>` +
    `<g class="grow hedges">${hedges}</g>` +
    `<g class="grow rows">${rows}</g>` +
    `<g class="fade worked"${d(s.woodlot + 0.6)}>${worked}</g>` +
    `<g class="grow woods">${woods}</g>` +
    `<g class="grow old">${old}</g>` +
    homes +
    `<g class="fade shared"${d(s.shared)} fill="none" stroke="#f9f5e9" stroke-width="2.6" stroke-dasharray=".1 7" stroke-linecap="round" opacity=".9">${shared}</g>` +
    `<g class="fade nodes"${d(s.shared + 0.9)} fill="#f9f5e9" stroke="#2f5a43" stroke-width="2">${nodes}</g>` +
    `<g class="arrive birds"${d(s.birds)} fill="none" stroke="#294b3c" stroke-width="2.4" stroke-linecap="round"><path d="M470 108q9-8 18 0 9-8 18 0m38 26q7-6 14 0 7-6 14 0m-150 14q6-5 12 0 6-5 12 0M930 96q8-7 16 0 8-7 16 0"/></g>`;

  const drawing =
    `<svg class="landscape regen regen-${shape === 'tall' ? 'tall' : 'wide'}" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${REGEN_LABEL}">` +
    `<style>${CSS}</style><defs>${DEFS}</defs>${body}` +
    (shape === 'tall' ? `<path fill="url(#rshade)" d="M0 0h1200v560H0z"/>` : '') +
    `</svg>`;
  const quiet = still ? drawing.replace(`<style>${CSS}</style>`, '').replace(/ style="--d:[^"]*"/g, '') : drawing;
  return ids ? quiet.replace(/(id="|url\(#|href="#)(r[a-z0-9]+)\b/g, `$1$2-${ids}`) : quiet;
}
