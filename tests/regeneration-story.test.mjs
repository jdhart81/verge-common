// The regeneration story (self-hosted/regeneration-story.mjs):
//  RS1 one order: land lines, hedges, tree rows, woodlot, veins, shared links, old trees, birds;
//  RS2 motion only for people who have not asked for less; otherwise the finished picture;
//  RS3 drawing and style only, played once, small enough to send with the page;
//  RS4 an illustration whose label counts and claims nothing;
//  RS5 one system: the tall picture is a window onto the wide one;
//  RS6 working wood is drawn only outside the veins;
//  RS7 the same picture every call, and `ids` keeps two pictures apart;
//  RS8 nothing grows in the air: veins and old trees lie below the skyline.
// At the top of the home page (components/regeneration-hero.tsx, story-steps.tsx):
//  HS1 one picture: the story is on the home page once, under the headline, and the older map
//      and the separate band are gone;
//  HS2 six steps in the app's order, each with its caption, marked as the picture reaches them;
//      choosing a step shows the picture as it stands at that step;
//  HS3 nothing is told by motion or by script alone: without script every step and caption is
//      listed and the picture plays; with reduced motion nothing is timed;
//  HS4 it stays an illustration in the app's words, in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { OLD_TREE_HEIGHT, REGEN_LABEL, REGEN_SCENES, REGEN_STEPS, TALL, WIDE, WORKED, regenerationStory, skyline, veinEdges, veinPoints } from '../self-hosted/regeneration-story.mjs';
import { welcomePage } from '../self-hosted/account-welcome.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const wide = regenerationStory();
const tall = regenerationStory({ shape: 'tall' });
const group = (svg, name) => {
  const start = svg.indexOf(`<g class="${name}"`);
  assert.ok(start > 0, name);
  const rest = svg.slice(start);
  const next = rest.slice(10).search(/<g class="(fade|grow|draw|arrive) /);
  return next < 0 ? rest : rest.slice(0, next + 10);
};
const delays = (svg, name) => [...group(svg, name).matchAll(/--d:([\d.]+)s/g)].map((m) => Number(m[1]));

await test('RS1 the story runs in one order, from the hedge to the shared whole', () => {
  const lines = delays(wide, 'fade lines'), hedges = delays(wide, 'grow hedges'), rows = delays(wide, 'grow rows'), woods = delays(wide, 'grow woods');
  const veins = delays(wide, 'draw veins'), old = delays(wide, 'grow old'), shared = delays(wide, 'fade shared'), birds = delays(wide, 'arrive birds');
  assert.deepEqual(lines, [REGEN_STEPS.lines]);
  assert.ok(hedges.length >= 60 && rows.length >= 30 && woods.length >= 50 && old.length >= 40, 'each part is grown plant by plant');
  for (const part of [hedges, rows, old]) assert.equal(new Set(part).size, part.length, 'one plant at a time');
  const first = (list) => Math.min(...list), last = (list) => Math.max(...list);
  assert.ok(lines[0] < first(hedges));
  assert.ok(last(hedges) < first(rows), 'tree rows follow the hedges');
  assert.ok(last(rows) < first(woods), 'the woodlot follows the fields');
  assert.ok(last(woods) < veins[0] + 1.2, 'the veins begin as the woodlot fills');
  assert.ok(first(woods) < veins[0] && veins[0] < shared[0], 'neighbors link along veins already drawn');
  assert.ok(shared[0] < first(old), 'the woods grow old once neighbors have agreed');
  assert.ok(last(old) < birds[0], 'birds arrive last');
  assert.ok(birds[0] < 14, 'the whole story is short');
  // the parts are layered so nearer things cover farther ones and the links sit on top
  const at = (name) => wide.indexOf(`<g class="${name}"`);
  assert.ok(at('draw veins') < at('grow hedges') && at('grow woods') < at('grow old') && at('grow old') < at('fade shared'));
  // fruit, nut and plain hedge plants are all there
  for (const id of ['rh0', 'rh1', 'rh2']) assert.ok(group(wide, 'grow hedges').includes(`href="#${id}"`), id);
});

await test('RS2 motion is only for people who have not asked for less', () => {
  const style = wide.slice(wide.indexOf('<style>') + 7, wide.indexOf('</style>'));
  assert.ok(style.startsWith('@media (prefers-reduced-motion: no-preference){'));
  assert.ok(style.endsWith('}}'));
  assert.equal(style.split('@media').length, 2, 'every rule sits inside the one motion query');
  // a hidden or undrawn start exists only inside a keyframe, so without animation it never applies
  assert.doesNotMatch(style.replace(/@keyframes[^}]*\{[^}]*\}\}?/g, ''), /opacity:0|scale\(|dashoffset/);
  assert.doesNotMatch(wide.replace(/<style>.*<\/style>/, ''), /(?<![-\w])opacity="0"|visibility|display:none|stroke-dashoffset/);
  const still = regenerationStory({ still: true });
  assert.doesNotMatch(still, /animation|<style|--d:/);
  assert.equal(still.replace(/<[^>]+>/g, '').length, 0, 'the still picture is the same drawing without the motion');
  assert.equal((still.match(/<use /g) ?? []).length, (wide.match(/<use /g) ?? []).length);
});

await test('RS3 drawing and style only, played once, small enough to send with the page', () => {
  for (const svg of [wide, tall]) {
    assert.doesNotMatch(svg, /<script|on\w+=|https?:|url\((?!#)|@import|<image|<foreignObject|javascript:/i);
    assert.doesNotMatch(svg, /infinite|animation-iteration/);
    const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, ref] of svg.matchAll(/(?:href="#|url\(#)([^")]+)/g)) assert.ok(ids.has(ref), `${ref} points inside the picture`);
    assert.ok(svg.length < 42000, `the picture is ${svg.length} characters`);
    assert.ok(gzipSync(svg).length < 8000, `and ${gzipSync(svg).length} bytes as sent`);
  }
});

await test('RS4 an illustration with an honest label, on the sign-in page', () => {
  assert.ok(wide.includes(`role="img" aria-label="${REGEN_LABEL}"`));
  assert.match(REGEN_LABEL, /^Illustration:/);
  assert.match(REGEN_LABEL, /fruit and nut hedges.*working woodlot.*left to grow old.*share/);
  assert.doesNotMatch(REGEN_LABEL, /\d|species|carbon|earn|certif|proven|genetic|old.growth|wildlife|\bAI\b/i);
  assert.doesNotMatch(wide, /<text|<title|<desc/, 'the picture carries no words of its own');
  for (const mode of ['login', 'register']) {
    const page = welcomePage({ mode, returnTo: '/workspace/' });
    assert.ok(page.includes(tall), `the ${mode} page carries the story`);
    assert.equal(page.split('<svg class="landscape').length, 2, 'and only that one picture');
  }
  assert.equal(welcomePage({ mode: 'login' }), welcomePage({ mode: 'login' }), 'every visitor meets the same picture');
});

await test('RS5 one system: the tall picture is a window onto the wide one', () => {
  const inner = (svg) => svg.slice(svg.indexOf('<style>'), svg.lastIndexOf('</svg>'));
  const shade = '<path fill="url(#rshade)" d="M0 0h1200v560H0z"/>';
  assert.ok(inner(tall).endsWith(shade), 'the tall picture adds only the shade its words sit on');
  assert.equal(inner(tall).slice(0, -shade.length), inner(wide));
  assert.ok(wide.includes(`viewBox="${WIDE.x} ${WIDE.y} ${WIDE.w} ${WIDE.h}"`) && tall.includes(`viewBox="${TALL.x} ${TALL.y} ${TALL.w} ${TALL.h}"`));
  assert.ok(TALL.x >= WIDE.x && TALL.x + TALL.w <= WIDE.w && TALL.h === WIDE.h, 'the window lies inside the picture');
  // the window holds every part of the story: a hedge plant, a row tree, a woodlot tree, an old tree and a home
  const inWindow = (id) => [...wide.matchAll(new RegExp(`translate\\((\\d+) (\\d+)\\)scale\\([\\d.]+\\)"?>?<?(?:use )?(?:href="#${id})`, 'g'))].length;
  const xs = (id) => [...wide.matchAll(new RegExp(`<g transform="translate\\((\\d+) \\d+\\)scale\\([\\d.]+\\)"><use href="#${id}"`, 'g'))].map((m) => Number(m[1]));
  for (const id of ['rh1', 'rh2', 'rrow', 'rwood', 'rold']) assert.ok(xs(id).filter((x) => x > TALL.x + 20 && x < TALL.x + TALL.w - 20).length >= 3, `${id} is in the window (${inWindow(id)})`);
  assert.ok([...wide.matchAll(/<use href="#rhome" transform="translate\((\d+) /g)].some((m) => Number(m[1]) > TALL.x + 20 && Number(m[1]) < TALL.x + TALL.w - 20), 'a home is in the window');
});

await test('RS6 working wood is drawn only outside the veins', () => {
  const veins = veinPoints();
  assert.ok(veins.length > 200);
  assert.ok(WORKED.length >= 3);
  const stumps = [...wide.matchAll(/<use href="#rstump" x="(\d+)" y="(\d+)"\/>/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(stumps, WORKED.map(([x, y]) => [x, y]));
  const logs = wide.match(/<g transform="translate\((\d+) (\d+)\)" fill="#8a6a48"/);
  for (const [x, y] of [...stumps, [Number(logs[1]), Number(logs[2])]]) {
    const nearest = Math.min(...veins.map(([vx, vy]) => Math.hypot(vx - x, vy - y)));
    assert.ok(nearest > 22, `the working wood at ${x},${y} is ${Math.round(nearest)} from the nearest vein`);
  }
  assert.doesNotMatch(group(wide, 'grow old'), /rstump/);
});

await test('RS8 nothing grows in the air', () => {
  // the skyline is the far ridge as drawn
  assert.ok(wide.includes('<path d="M0 232Q160 150 340 204Q520 258 652 176Q784 94 900 150Q1016 206 1200 214V560H0Z" fill="#7da07c"/>'));
  assert.equal(Math.round(skyline(340)), 204);
  assert.equal(Math.round(skyline(652)), 176);
  assert.ok(skyline(500) > skyline(800), 'the ridge is lower on the left than on the right');
  for (const [x, top] of veinEdges()) assert.ok(top > skyline(x) + 2, `the vein at ${Math.round(x)} reaches ${Math.round(top)}, skyline ${Math.round(skyline(x))}`);
  const old = [...group(wide, 'grow old').matchAll(/translate\((\d+) (\d+)\)scale\(([\d.]+)\)"><use href="#rold"/g)].map((m) => m.slice(1).map(Number));
  assert.ok(old.length >= 40);
  for (const [x, y, scale] of old) assert.ok(y - OLD_TREE_HEIGHT * scale > skyline(x), `the old tree at ${x},${y} tops out at ${Math.round(y - OLD_TREE_HEIGHT * scale)}, skyline ${Math.round(skyline(x))}`);
  // and the creek rises on the land, not above it
  const creek = wide.match(/<path d="M(\d+) (\d+)C/);
  assert.ok(Number(creek[2]) > skyline(Number(creek[1])) + 10);
});

await test('RS7 the same picture every call, and ids keep two pictures apart', () => {
  assert.equal(regenerationStory(), wide);
  assert.equal(regenerationStory({ shape: 'tall' }), tall);
  assert.equal(regenerationStory({ shape: 'sideways' }), wide, 'an unknown shape is the wide picture');
  const band = regenerationStory({ ids: 'band' });
  const own = [...band.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(own.length >= 9 && own.every((id) => id.endsWith('-band')));
  for (const [, ref] of band.matchAll(/(?:href="#|url\(#)([^")]+)/g)) assert.ok(own.includes(ref), ref);
  const plain = new Set([...wide.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(own.every((id) => !plain.has(id)));
});

const hero = await read('components/regeneration-hero.tsx');
const stepsSource = await read('components/story-steps.tsx');
const home = await read('components/home-content.tsx');
const css = await read('app/home.css');
const { en } = await import('../lib/i18n/en.ts');
const { hi } = await import('../lib/i18n/hi.ts');
const STEP_KEYS = ['Land', 'Edge', 'Sketch', 'Join', 'Age', 'Next'];
const CAPTION_KEYS = ['Valley', 'Edge', 'Plan', 'Join', 'Age', 'Next'];

await test('HS1 one picture, under the headline; the older map and the band are gone', async () => {
  assert.equal(home.split('<RegenerationHero').length, 2, 'the story is on the page once');
  const section = home.slice(home.indexOf('className="hero wrap home-hero"'), home.indexOf('</section>'));
  assert.ok(section.indexOf('id="home-title"') > 0 && section.indexOf('id="home-title"') < section.indexOf('<RegenerationHero'), 'under the headline, in the first section');
  // the order of the top of the page: headline, the picture, then the lead and the first actions
  const order = ['id="home-title"', '<RegenerationHero', 'className="home-hero-lead"', 't.heroIntroFirst', 't.exploreCommunity', 't.tryWithoutAccount', 't.woodlandCorridors'].map((mark) => section.indexOf(mark));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(css, /\.home-hero-copy \{\s+text-align: center;/);
  assert.doesNotMatch(section, /hero-grid/);
  assert.match(hero, /regenerationStory\(\{ shape: 'wide', ids: 'home' \}\)/);
  assert.doesNotMatch(hero, /'use client'/, 'the picture is drawn on the server, not shipped as script');
  assert.doesNotMatch(home, /ConservationLandscape|RegenerationBand/);
  for (const gone of ['components/conservation-landscape.tsx', 'components/conservation-landscape.css', 'components/regeneration-band.tsx', 'components/when-seen.tsx'])
    await assert.rejects(read(gone), { code: 'ENOENT' }, gone);
  assert.doesNotMatch(css, /vc-landscape|home-regen/);
  // heading, lead, steps and note make one figure
  for (const key of ['landscapeHeading', 'regenTitleFirst', 'regenTitleSecond', 'regenIntro', 'landscapeStepsLabel', 'landscapePlayAgain', 'landscapeCaptionMain', 'regenNote']) assert.ok(hero.includes(`t.${key}`), key);
  assert.match(hero, /<figure className="home-story"[^>]*aria-labelledby="story-title">/);
});

await test('HS2 six steps in the app’s order, marked as the picture reaches them', () => {
  const at = (keys, prefix) => keys.map((key) => hero.indexOf(`t.${prefix}${key}`));
  for (const order of [at(STEP_KEYS, 'landscapeStep'), at(CAPTION_KEYS, 'landscapeStory')]) {
    assert.ok(order.every((index) => index > 0), 'every step is on the page');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'in order');
  }
  assert.deepEqual(STEP_KEYS.map((key) => en[`landscapeStep${key}`]), ['Your land', 'Field edges', 'A sketch', 'Neighbors agree', 'Grows old', 'Next co-op']);
  // the six scene times are the picture's own, one per step, each later than the last
  assert.deepEqual([...REGEN_SCENES], [0, REGEN_STEPS.hedges, REGEN_STEPS.woodlot, REGEN_STEPS.shared, REGEN_STEPS.old, REGEN_STEPS.birds]);
  assert.deepEqual([...REGEN_SCENES].sort((a, b) => a - b), [...REGEN_SCENES]);
  assert.equal(new Set(REGEN_SCENES).size, STEP_KEYS.length);
  assert.match(hero, /times=\{\[\.\.\.REGEN_SCENES\]\}/);
  assert.match(stepsSource, /times\.map\(\(seconds, index\) =>\s+window\.setTimeout\(\(\) => setReached\(index\), seconds \* 1000\)/);
  // a chosen step hides exactly the parts that come later, and every part is a group in the picture
  const hidden = (step) => css.match(new RegExp(`\\.home-story-picture\\[data-step='${step}'\\] (?::is\\(([^)]*)\\)|(\\.\\w+))`)).slice(1).find(Boolean).split(',').map((name) => name.trim().slice(1));
  const parts = [['hedges', 'rows'], ['worked', 'woods', 'veins'], ['shared', 'nodes'], ['old'], ['birds']];
  for (let step = 1; step <= 5; step++) assert.deepEqual(hidden(step).sort(), parts.slice(step - 1).flat().sort(), `step ${step}`);
  assert.doesNotMatch(css, /data-step='6'/, 'the last step shows the whole picture');
  for (const part of parts.flat()) assert.match(wide, new RegExp(`<g class="(fade|grow|draw|arrive) ${part}"`), part);
  assert.match(stepsSource, /data-step=\{chosen === null \? undefined : chosen \+ 1\}/);
  assert.match(stepsSource, /aria-pressed=\{shown === index\}/);
});

await test('HS3 nothing is told by motion or by script alone', () => {
  // every caption is in the page as sent; script only chooses which one to show
  assert.match(stepsSource, /<p className="home-story-caption">\{step\.caption\}<\/p>/);
  assert.doesNotMatch(stepsSource, /[^-]hidden=|display: ?'none'/);
  assert.match(stepsSource, /useSyncExternalStore\(\s*never,\s*\(\) => true,\s*\(\) => false,\s*\)/, 'the server marks nothing as enhanced');
  assert.match(css, /\.home-story-stage\[data-enhanced\] button\[aria-pressed='false'\] \+ \.home-story-caption \{\s+display: none;/);
  assert.match(css, /\.home-story-stage:not\(\[data-enhanced\]\) \.home-story-again \{\s+display: none;/);
  // reduced motion: no timers, and the last step stays marked
  assert.match(stepsSource, /if \(chosen !== null \|\| still\(\)\) return stop;/);
  assert.match(stepsSource, /useState\(last\)/);
  // a chosen step is a still view
  assert.match(css, /\.home-story-picture\[data-step\] svg \* \{\s+animation: none !important;/);
  assert.match(stepsSource, /<button\s+type="button"\s+aria-pressed/);
});

await test('HS4 an illustration in the app’s words, in both languages', () => {
  const keys = ['landscapeHeading', 'landscapeStepsLabel', 'landscapePlayAgain', 'landscapeCaptionMain', 'regenTitleFirst', 'regenTitleSecond', 'regenIntro', 'regenNote', ...STEP_KEYS.map((key) => `landscapeStep${key}`), ...CAPTION_KEYS.map((key) => `landscapeStory${key}`)];
  for (const key of keys) assert.ok(en[key] && hi[key] && en[key] !== hi[key], `${key} is written in both languages`);
  assert.match(en.regenNote, /^Illustration only\./);
  assert.match(en.regenNote, /structural connectivity; inside it the crown trees are never cut/);
  assert.match(en.landscapeStoryAge, /crown trees are never cut/);
  assert.match(en.landscapeStoryNext, /^The aim: /);
  assert.match(en.landscapeStoryValley, /^Start with your own land\./);
  assert.match(en.landscapeStoryEdge, /fruit and nut hedge and tree rows are the owner’s call/);
  assert.match(en.landscapeStoryJoin, /Each owner agrees for their own plot.*co-op vote/);
  assert.match(en.regenIntro, /Fruit and nut hedges.*working woodlot.*left to grow old.*co-op shares the whole/);
  assert.doesNotMatch(keys.map((key) => en[key]).join(' '), /\$|certif|proven|guarantee|\bAI\b|wildlife|species|genetic|old[- ]growth|carbon/i);
  for (const gone of ['regenEyebrow', 'landscapeStorySummary', 'landscapeLegendHedge', 'landscapeLocalNonprofit']) assert.equal(en[gone], undefined, `${gone} went with the old map`);
});
