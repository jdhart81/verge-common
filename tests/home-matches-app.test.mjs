// The public home page and the app tell one story. Invariants:
//  WS1 the home page's first action is the app's first action, Plan my land, and it uses the same
//      sign-up link as before (register, then the workspace);
//  WS2 the three steps on the home page are the app's own next steps, in the app's order and with
//      the app's titles: your land, a plan for it, a neighbor;
//  WS3 the Plan my land section says only what the app does today, in the app's words: sketches
//      carry the app's own label, scored field plans and yard sketches are said to be off, the
//      corridor caveat is stated, and there is no price, promise or endorsement;
//  WS4 no landscape is favored: all four of the sign-in landscapes are drawn, each a still picture
//      with ids of its own, and the page says they are illustrations and what the tools cover;
//  WS5 natural tones: the new section and the closing band use the app's moss, stone and fern;
//  WS6 every new word has an entry in both dictionaries (order checked in home-locale.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nextStep } from '../lib/next-step.mjs';
import { SKETCH_VERDICT } from '../lib/land-sketch.mjs';
import { FIELDS_OFF } from '../lib/field-design-flow.mjs';
import { LANDSCAPE_NAMES, signInStory, storyLabel } from '../self-hosted/sign-in-story.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const strings = (source) =>
  Object.fromEntries([...source.matchAll(/^  (\w+):\s*'((?:[^'\\]|\\.)*)',$/gm)].map((m) => [m[1], m[2]]));
const home = await read('components/home-content.tsx');
const en = strings(await read('lib/i18n/en.ts'));
const hi = strings(await read('lib/i18n/hi.ts'));
const css = await read('app/home.css');
const planKeys = Object.keys(en).filter((key) => key !== 'planFirstProject' && /^(plan[A-Z]|landscapes|landscape(Woodland|Grassland|Wetland|Dryland))/.test(key));

await test('WS1 the first action on the home page is Plan my land, through the same sign-up link', () => {
  assert.equal(en.planMyLand, 'Plan my land');
  const hero = home.slice(home.indexOf('className="actions"'), home.indexOf('className="home-try"'));
  assert.match(hero, /href=\{startLink\}>\s*\{publicPreview \? t\.planFirstProject : t\.planMyLand\}/);
  assert.match(home, /'\/account\?mode=register&returnTo=%2Fworkspace%2F'/);
});

await test('WS2 the three steps are the app’s next steps, in its order and with its titles', () => {
  const outline = { id: 'b', status: 'submitted', geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] } };
  const mine = { id: 'p', mine: true, status: 'submitted', boundaries: [outline] };
  const active = { status: 'active' };
  const place = [{ id: 'j' }];
  const land = nextStep({ parcels: [], members: [active], projects: place });
  const plan = nextStep({ parcels: [mine], members: [active], projects: place });
  const neighbor = nextStep({ parcels: [mine], members: [active], projects: place, fieldDesigns: [{ id: 'd', parcelId: 'p' }] });
  assert.deepEqual([land.id, plan.id, neighbor.id], ['land', 'plan', 'neighbor']);
  assert.deepEqual([en.stepOneTitle, en.stepTwoTitle, en.stepThreeTitle], [land.title, plan.title, neighbor.title]);
  const order = ['stepOneTitle', 'stepTwoTitle', 'stepThreeTitle'].map((key) => home.indexOf(`t.${key}`));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
});

await test('WS3 the Plan my land section says only what the app does today', () => {
  assert.ok(en.planSketchDescription.includes(`“${SKETCH_VERDICT}”`), 'sketches carry the app’s own label');
  // The hosted site runs the planning services (docs/FIELD_DESIGN.md), so the page says what
  // works there, where, and how long a scored plan takes. A site without them says so in the app.
  assert.match(FIELDS_OFF, /not switched on/);
  assert.match(en.planToday, /^Working today on this site: sketches for woods, hedge sketches for yards and scored plans for fields in the United States\./);
  assert.match(en.planToday, /about ten minutes/);
  assert.match(en.planCaveat, /structural connectivity only/);
  assert.match(en.planCaveat, /not a claim about wildlife movement/);
  assert.match(en.planNetworkDescription, /never who owns them/);
  const words = planKeys.map((key) => en[key]).join(' ') + ' ' + [en.stepOneDescription, en.stepTwoDescription, en.stepThreeDescription, en.heroIntroSecond].join(' ');
  assert.doesNotMatch(words, /\$|\bper month\b|certif|proven|guarantee|\bAI\b|artificial|verified|old[- ]growth condition/i);
  for (const key of ['planToday', 'planCaveat']) assert.ok(home.includes(`t.${key}`), `${key} is on the page`);
  assert.match(home, /\{!publicPreview && \(\s*<p className="home-plan-today">\{t\.planToday\}<\/p>/, 'only the hosted site says what works on this site');
});

await test('WS4 all four landscapes are drawn, still, each with its own ids', () => {
  assert.match(home, /LANDSCAPE_NAMES\.map\(\(name\) =>/);
  assert.match(home, /signInStory\(name, \{ still: true, ids: name \}\)/);
  assert.deepEqual([...LANDSCAPE_NAMES], ['woodland', 'grassland', 'wetland', 'dryland']);
  const ids = new Set();
  for (const name of LANDSCAPE_NAMES) {
    const svg = signInStory(name, { still: true, ids: name });
    assert.ok(svg.includes(storyLabel(name)), 'it keeps its illustration label');
    assert.doesNotMatch(svg, /animation|<style/);
    const own = [...svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(own.length, 4);
    for (const id of own) {
      assert.ok(id.endsWith(`-${name}`) && !ids.has(id));
      ids.add(id);
    }
    for (const [, ref] of svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) assert.ok(own.includes(ref), `${ref} points inside its own picture`);
    assert.ok(home.includes(`${name}: t.landscape${name === 'dryland' ? 'Dryland' : name[0].toUpperCase() + name.slice(1)}`));
  }
  assert.equal(signInStory('wetland', {}), signInStory('wetland'), 'the sign-in page’s own picture is unchanged');
  assert.match(en.landscapesNote, /^Illustrations only\./);
  assert.match(en.landscapesNote, /woods, fields and hedges.*United States/);
});

await test('WS5 the new section and the closing band use the app’s natural tones', () => {
  const block = css.slice(css.indexOf('/* Plan my land and the four landscapes'), css.indexOf('@media (max-width: 1050px) {\n  .home-plan-list'));
  const allowed = new Set(['#f4f1ea', '#d9d3c4', '#2f7d55', '#183d2e', '#a8baaa', '#c9d4cb']);
  const used = [...block.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase());
  assert.ok(used.length > 0);
  for (const color of used) assert.ok(allowed.has(color), `${color} is not one of the app’s tones`);
  assert.match(css, /\.home-invitation \{\n  background: #cfe3d3;/);
});

await test('WS6 every new word is in both dictionaries', () => {
  assert.equal(planKeys.length, 22);
  for (const key of planKeys) {
    assert.ok(en[key]?.length > 0, `English ${key}`);
    assert.ok(hi[key]?.length > 0, `Hindi ${key}`);
  }
});

// The hero animation is a picture of how the project works. Invariants:
//  HA1 its six scenes follow the app's order (your land, a sketch, neighbors agree, field edges,
//      grows old, next co-op), with one step and one caption per scene on the same timing;
//  HA2 a legend names every mark, drawn with the picture's own styles, and no legend mark is
//      hidden by a scene's timing;
//  HA3 nothing is told by motion alone: the still view lists all six steps and the summary, and
//      every new animation is off in it;
//  HA4 it stays an illustration in the app's words: the crown trees are never cut, the next
//      co-op is an aim, and nothing is promised;
//  HA5 natural tones: tree rows and hedge use the app's greens.
const landscape = await read('components/conservation-landscape.tsx');
const landscapeCss = await read('components/conservation-landscape.css');
const frames = (name) => landscapeCss.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}\\n`))?.[0] ?? '';
const stops = (name) => [...frames(name).matchAll(/(\d+)%/g)].map((m) => Number(m[1]));

await test('HA1 six scenes in the app’s order, each with a step and a caption on the same timing', () => {
  const steps = ['Land', 'Sketch', 'Join', 'Edge', 'Age', 'Next'];
  const captions = ['Valley', 'Plan', 'Join', 'Edge', 'Age', 'Next'];
  const at = (keys, prefix) => keys.map((key) => landscape.indexOf(`t.${prefix}${key},`));
  for (const order of [at(steps, 'landscapeStep'), at(captions, 'landscapeStory')]) {
    assert.ok(order.every((index) => index > 0), 'every scene is on the page');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'in scene order');
  }
  assert.deepEqual([en.landscapeStepLand, en.landscapeStepSketch, en.landscapeStepJoin, en.landscapeStepEdge, en.landscapeStepAge, en.landscapeStepNext],
    ['Your land', 'A sketch', 'Neighbors agree', 'Field edges', 'Grows old', 'Next co-op']);
  for (let scene = 1; scene <= 6; scene++) {
    assert.ok(landscapeCss.includes(`.vc-landscape-step-${scene} {\n  animation: vc-story-step-${scene} 40s linear infinite both;`));
    assert.deepEqual(stops(`vc-story-step-${scene}`), stops(`vc-story-caption-${scene}`), `scene ${scene}: step and caption change together`);
  }
  assert.match(en.landscapeStoryValley, /^Start with your own land\./);
  assert.match(en.landscapeStoryPlan, /^Plan my land sketches a corridor/);
  assert.match(frames('vc-story-draw'), /stroke-dashoffset: 1;[\s\S]*stroke-dashoffset: 0;/);
});

await test('HA2 a legend names every mark and is never hidden by the scene timing', () => {
  const legend = landscape.slice(landscape.indexOf('className="vc-landscape-legend"'), landscape.indexOf('<figcaption'));
  for (const key of ['Sketch', 'Agreed', 'Hedge', 'Rows', 'Owner', 'Vote']) assert.ok(legend.includes(`t.landscapeLegend${key}`), key);
  const animated = [...landscapeCss.matchAll(/\.vc-landscape:not\(\[data-motion='static'\]\) ([^{]+?) \{\s*animation: vc-story-/g)].flatMap((m) => m[1].split(',').map((sel) => sel.trim().split(' ').pop().slice(1)));
  for (const [, name] of legend.matchAll(/className="([\w-]+)"/g)) assert.ok(!animated.includes(name), `${name} would be hidden by a scene`);
  const colorOf = (selector) => landscapeCss.match(new RegExp(`\\${selector} \\{[^}]*stroke: (#[0-9a-f]{6})`))?.[1];
  assert.equal(colorOf('.vc-landscape-legend-sketch'), colorOf('.vc-landscape-story-plan'));
  assert.equal(colorOf('.vc-landscape-legend-agreed'), colorOf('.vc-landscape-story-segment'));
});

await test('HA3 nothing is told by motion alone', () => {
  assert.match(landscape, /<ol className="vc-landscape-steps" aria-label=\{t\.landscapeStepsLabel\}>/);
  assert.match(landscape, /vc-landscape-story-summary[\s\S]*t\.landscapeStorySummary/);
  for (const name of ['vc-story-draw', ...[1, 2, 3, 4, 5, 6].map((n) => `vc-story-step-${n}`)]) {
    const rule = landscapeCss.match(new RegExp(`([^{}]*)\\{\\s*animation: ${name} `))?.[1] ?? '';
    assert.ok(rule.includes(":not([data-motion='static'])"), `${name} is off in the still view`);
  }
  assert.match(landscapeCss, /\.vc-landscape-story-draw \{[^}]*opacity: 0;/, 'the drawn outline gives way to the joined one in the still view');
  for (const part of ['draw your own land|draws their own land', 'sketches a corridor', 'agrees for their own plot', 'hedge and tree rows', 'vote', 'never cut', 'next co-op'])
    assert.match(en.landscapeStorySummary, new RegExp(part), `the summary says: ${part}`);
});

await test('HA4 an illustration in the app’s words', () => {
  assert.match(en.landscapeStoryAge, /crown trees are never cut/);
  assert.match(en.landscapeStoryNext, /^The aim: /);
  assert.match(en.landscapeCaptionDisclaimer, /^Illustration only/);
  const words = Object.keys(en).filter((key) => /^landscape(Story|Step|Legend|Heading)/.test(key)).map((key) => en[key]).join(' ');
  assert.doesNotMatch(words, /\$|certif|proven|guarantee|carbon credit|verified|\bAI\b|wildlife (will|can) move/i);
});

await test('HA5 tree rows and hedge use the app’s greens', () => {
  assert.match(landscapeCss, /\.vc-landscape-story-band circle \{\n  fill: #2f7d55;\n  stroke: #17513b;/);
  assert.match(landscapeCss, /\.vc-landscape-story-hedge \{[^}]*stroke: #2f5d3a;/);
  assert.equal((landscape.match(/\[0\.1, 0\.37, 0\.63, 0\.9\]/g) ?? []).length, 1, 'four trees on each of three rows');
});
