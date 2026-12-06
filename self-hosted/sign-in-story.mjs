// The sign-in story: what VergeCommon does, drawn once as the page opens.
// Invariants (tests in tests/sign-in-story.test.mjs):
//  SS1 the story runs in the order the app works: neighbors' land lines appear, trees grow across
//      them one at a time until the woods join, flowers follow, birds arrive last;
//  SS2 motion plays only for people who have not asked for reduced motion. Everyone else, and any
//      browser without animation, sees the finished picture at once;
//  SS3 it is drawing and style only: no script, no outside file, nothing that delays signing in.
//      It plays once and stops on the finished picture;
//  SS4 it is an illustration. Its label says what the app does and counts or claims nothing.
export const STORY_LABEL =
  'Illustration: neighbors’ fields side by side, trees growing across the lines between them until the woods join, then flowers and birds.';

// Seconds at which each part begins.
export const STORY_STEPS = Object.freeze({ lines: 0.3, trees: 1.3, treeGap: 0.32, blooms: 5.2, bloomGap: 0.12, birds: 6.6 });

const TREES = [[99, 475], [139, 445], [184, 413], [232, 463], [250, 519], [276, 579], [315, 629], [362, 640], [575, 428], [620, 420], [669, 399]];
const BLOOMS = [[63, 555], [84, 542], [120, 527], [145, 501], [198, 597], [227, 615], [245, 631], [591, 573], [621, 580]];

const STORY_CSS =
  '@media (prefers-reduced-motion: no-preference){' +
  '.story .lines{animation:story-fade 1s ease-out both}' +
  '.story .trees use{transform-origin:0 0;animation:story-grow .8s cubic-bezier(.2,.8,.3,1.2) both}' +
  '.story .blooms use{transform-origin:0 0;animation:story-grow .5s ease-out both}' +
  '.story .birds{animation:story-arrive 1.6s ease-out both}' +
  '@keyframes story-fade{from{opacity:0}}' +
  '@keyframes story-grow{from{opacity:0;transform:scale(.05)}}' +
  '@keyframes story-arrive{from{opacity:0;transform:translate(-90px,24px)}}' +
  '}';

const delay = (seconds) => `style="animation-delay:${seconds.toFixed(2)}s"`;

/** The sign-in picture as one SVG string. */
export function signInStory() {
  const s = STORY_STEPS;
  const trees = TREES.map(([x, y], i) => `<g transform="translate(${x} ${y})"><use href="#tree" ${delay(s.trees + i * s.treeGap)}/></g>`).join('');
  const blooms = BLOOMS.map(([x, y], i) => `<g transform="translate(${x} ${y})"><use href="#flower" ${delay(s.blooms + i * s.bloomGap)}/></g>`).join('');
  return (
    `<svg class="landscape story" viewBox="0 0 700 900" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${STORY_LABEL}"><style>${STORY_CSS}</style><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#8cb6a3"/><stop offset="1" stop-color="#e3e6b7"/></linearGradient><linearGradient id="shade" x2="0" y2="1"><stop offset=".35" stop-color="#123c32" stop-opacity="0"/><stop offset="1" stop-color="#102d24" stop-opacity=".96"/></linearGradient><g id="tree"><path d="M0 12V-72" stroke="#415744" stroke-width="5"/><ellipse cy="-65" rx="28" ry="43" fill="#365e40"/><ellipse cx="-10" cy="-74" rx="19" ry="30" fill="#628357"/></g><g id="flower"><path d="M0 10V-10m0 13-6-6" stroke="#a2b37a" stroke-width="2"/><circle cy="-11" r="5" fill="#f4f1ea"/><circle cy="-11" r="2" fill="#6b4a33"/></g></defs><path fill="url(#sky)" d="M0 0h700v900H0z"/><circle cx="500" cy="210" r="74" fill="#edf0c9" opacity=".7"/><path d="M0 390Q180 180 390 340T750 260V900H0Z" fill="#729b77"/><path d="M0 415Q130 325 330 450T750 355V900H0Z" fill="#476f54"/><path d="M0 535 210 388 431 460 700 384V900H0Z" fill="#84935b"/><path d="M0 535 210 388 300 625 110 720 0 673Z" fill="#b3b374"/><path d="m210 388 221 72 118 195-249-30Z" fill="#728650"/><path d="m431 460 269-76v294l-151-23Z" fill="#9fa267"/><path d="M490 399q-120 137-39 206t-124 295" fill="none" stroke="#769f9a" stroke-width="25"/>` +
    `<g class="lines" ${delay(s.lines)} fill="none" stroke="#e4dfae" stroke-width="2" stroke-dasharray="5 7" opacity=".6"><path d="m0 535 210-147 90 237L110 720"/><path d="m210 388 221 72 118 195"/><path d="m300 625 249 30 151 23"/></g>` +
    `<g class="trees">${trees}</g>` +
    `<g class="birds" ${delay(s.birds)} fill="none" stroke="#294b3c" stroke-width="3" stroke-linecap="round"><path d="M174 242q10-9 20 0 10-9 20 0m45 31q8-7 16 0 8-7 16 0m-76 25q7-6 14 0 7-6 14 0"/></g>` +
    `<g class="blooms">${blooms}</g>` +
    `<path fill="url(#shade)" d="M0 0h700v900H0z"/></svg>`
  );
}
