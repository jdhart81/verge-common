// The sign-in story (self-hosted/sign-in-story.mjs):
//  SS1 runs in the order the app works: land lines, trees across them one at a time, flowers, birds last;
//  SS2 motion only for people who have not asked for reduced motion; otherwise the finished picture;
//  SS3 drawing and style only, no script or outside file; plays once;
//  SS4 an illustration whose label says what the app does and counts or claims nothing;
//  SS5 no landscape is favored: woodland, grassland, wetland and dry country tell the same story.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LANDSCAPES, LANDSCAPE_NAMES, STORY_LABEL, STORY_STEPS, signInStory, storyLabel } from '../self-hosted/sign-in-story.mjs';
import { welcomePage } from '../self-hosted/account-welcome.mjs';

const svg = signInStory();
const delays = (group) => {
  const body = svg.slice(svg.indexOf(`<g class="${group}"`));
  const next = body.indexOf('<g class="', 1);
  return [...body.slice(0, next < 0 ? body.length : next).matchAll(/animation-delay:([\d.]+)s/g)].map((m) => Number(m[1]));
};

await test('SS1 the story runs in the order the app works', () => {
  const lines = delays('lines'), trees = delays('trees'), blooms = delays('blooms'), birds = delays('birds');
  assert.deepEqual(lines, [STORY_STEPS.lines]);
  assert.ok(trees.length >= 8, 'the woods are grown tree by tree');
  assert.deepEqual(trees, [...trees].sort((a, b) => a - b));
  assert.equal(new Set(trees).size, trees.length, 'one tree at a time');
  assert.ok(lines[0] < trees[0]);
  assert.ok(trees.at(-1) < blooms[0], 'flowers follow the last tree');
  assert.ok(blooms.at(-1) < birds[0], 'birds arrive last');
  assert.ok(birds[0] < 8, 'the whole story is short');
});

await test('SS2 motion is only for people who have not asked for less', () => {
  const style = svg.slice(svg.indexOf('<style>') + 7, svg.indexOf('</style>'));
  assert.ok(style.startsWith('@media (prefers-reduced-motion: no-preference){'));
  assert.ok(style.endsWith('}}'));
  assert.equal(style.split('@media').length, 2, 'every rule sits inside the one motion query');
  // the hidden start of each part exists only inside a keyframe, so without animation it is never applied
  assert.doesNotMatch(style.replace(/@keyframes[^}]*\{[^}]*\}\}/g, ''), /opacity:0|scale\(/);
  assert.doesNotMatch(svg.replace(/<style>.*<\/style>/, ''), /(?<![-\w])opacity="0"|visibility|display:none/);
});

await test('SS3 drawing and style only, played once', () => {
  assert.doesNotMatch(svg, /<script|on\w+=|https?:|url\((?!#)|@import|<image|<foreignObject/i);
  assert.doesNotMatch(svg, /infinite|animation-iteration/);
  for (const ref of svg.matchAll(/href="([^"]+)"/g)) assert.match(ref[1], /^#(tree|flower)$/);
  assert.ok(svg.length < 6000, 'small enough to send with the page');
});

await test('SS4 an illustration with an honest label, on the sign-in page', () => {
  assert.ok(svg.includes(`role="img" aria-label="${STORY_LABEL}"`));
  for (const name of LANDSCAPE_NAMES) {
    assert.match(storyLabel(name), /^Illustration:/);
    assert.doesNotMatch(storyLabel(name), /\d|species|carbon|earn|certif|genetic|old.growth/i);
    const page = welcomePage({ mode: 'login', returnTo: '/workspace/', landscapeName: name });
    assert.ok(page.includes(signInStory(name)), `the sign-in page carries the ${name} story`);
  }
});

await test('SS5 no landscape is favored', () => {
  assert.deepEqual(LANDSCAPE_NAMES, ['woodland', 'grassland', 'wetland', 'dryland']);
  const timing = (text) => [...text.matchAll(/animation-delay:([\d.]+)s/g)].map((m) => m[1]).join();
  const drawings = LANDSCAPE_NAMES.map((name) => signInStory(name));
  assert.equal(new Set(drawings).size, LANDSCAPE_NAMES.length, 'each landscape is its own picture');
  for (const [i, name] of LANDSCAPE_NAMES.entries()) {
    assert.equal(timing(drawings[i]), timing(svg), `${name} tells the same story at the same pace`);
    assert.ok(drawings[i].includes(`<g id="tree">${LANDSCAPES[name].plant}</g>`), `${name} grows its own plants`);
    assert.ok(drawings[i].includes(storyLabel(name)));
    assert.doesNotMatch(drawings[i], /<script|on\w+=|https?:|infinite/i);
    assert.ok(drawings[i].length < 6000);
  }
  assert.equal(new Set(LANDSCAPE_NAMES.map((name) => LANDSCAPES[name].plants)).size, 4);
  assert.equal(signInStory('nowhere'), svg, 'an unknown name falls back to a drawn landscape');
  // every visit may open on any of them
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const page = welcomePage({ mode: 'login' });
    seen.add(LANDSCAPE_NAMES.find((name) => page.includes(storyLabel(name))));
  }
  assert.equal(seen.size, 4);
});
