import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveHomeLocale } from '../lib/i18n/locale.mjs';

void test('Hindi is selected for a Hindi-first Accept-Language header', () => {
  assert.equal(resolveHomeLocale('hi-IN,hi;q=0.9,en;q=0.8'), 'hi');
  assert.equal(resolveHomeLocale('hi'), 'hi');
});

void test('English is selected when it has higher preference', () => {
  assert.equal(resolveHomeLocale('en-US,en;q=0.9,hi;q=0.8'), 'en');
  assert.equal(resolveHomeLocale('hi;q=0.4,en;q=0.9'), 'en');
});

void test('quality zero disables a locale, including Hindi', () => {
  assert.equal(resolveHomeLocale('hi;q=0,en;q=0.4'), 'en');
  assert.equal(resolveHomeLocale('hi;q=0'), 'en');
});

void test('unsupported, empty, and invalid preferences fall back to English', () => {
  for (const value of ['fr-FR', '', undefined, null, 'hindi', 'hi;q=bad']) {
    assert.equal(resolveHomeLocale(value), 'en');
  }
});

void test('browser language lists respect their order and locale subtags', () => {
  assert.equal(resolveHomeLocale(['hi-IN', 'en-US']), 'hi');
  assert.equal(resolveHomeLocale(['en-US', 'hi-IN']), 'en');
  assert.equal(resolveHomeLocale(['ur-PK', 'hi-IN']), 'hi');
});

void test('equal preferences preserve the first supported language', () => {
  assert.equal(resolveHomeLocale('hi;q=0.8,en;q=0.8'), 'hi');
  assert.equal(resolveHomeLocale('en;q=0.8,hi;q=0.8'), 'en');
});

void test('the Hindi dictionary has every English key and home content uses only defined keys', async () => {
  const read = (path) =>
    readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const enSource = await read('lib/i18n/en.ts');
  const hiSource = await read('lib/i18n/hi.ts');
  const homeSource = await read('components/home-content.tsx');
  const landscapeSource = await read('components/regeneration-hero.tsx');
  const getKeys = (source) =>
    [...source.matchAll(/^  (\w+):/gm)].map((match) => match[1]);
  const enKeys = getKeys(enSource);
  const hiKeys = getKeys(hiSource);
  assert.ok(
    enKeys.length > 90,
    'homepage and landscape translation keys must be present',
  );
  assert.equal(
    new Set(enKeys).size,
    enKeys.length,
    'no duplicate English keys',
  );
  assert.equal(new Set(hiKeys).size, hiKeys.length, 'no duplicate Hindi keys');
  assert.deepEqual(hiKeys, enKeys, 'same keys in the same order');
  const usedKeys = [homeSource, landscapeSource].flatMap((source) =>
    [...source.matchAll(/\bt\.(\w+)/g)].map((match) => match[1]),
  );
  for (const key of usedKeys) {
    assert.ok(enKeys.includes(key), `missing translated key: ${key}`);
  }
});

void test('hosted and static entry points keep existing URLs and English-first hydration', async () => {
  const read = (path) =>
    readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const home = await read('components/home-content.tsx');
  const route = await read('app/page.tsx');
  const staticClient = await read('public-site/main.tsx');
  const staticRenderer = await read('public-site/render.tsx');
  assert.match(home, /returnTo=%2Fworkspace%2F/);
  assert.match(home, /href=\{startLink\}/);
  assert.match(home, /<UpdatesLink label=\{t\.getUpdates\}/);
  assert.match(
    route,
    /resolveHomeLocale\(requestHeaders\.get\('accept-language'\)\)/,
  );
  assert.match(staticClient, /useSyncExternalStore\(/);
  assert.match(
    staticClient,
    /getServerLocale\(\): HomeLocale \{\s*return 'en';/,
  );
  assert.match(staticRenderer, /publicPreview locale="en"/);
  assert.match(staticClient, /window\.location\.pathname === '\/demo\/'/);
});

void test('the story picture names six steps, each with its caption, and claims nothing', async () => {
  const read = (path) =>
    readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const hero = await read('components/regeneration-hero.tsx');
  const en = await read('lib/i18n/en.ts');
  for (const key of ['Valley', 'Edge', 'Plan', 'Join', 'Age', 'Next'])
    assert.ok(hero.includes(`t.landscapeStory${key}`), key);
  // The junction scene is the aim, not a feature on offer, and nothing claims a real place.
  assert.match(en, /landscapeStoryNext: 'The aim: /);
  assert.match(en, /landscapeStoryJoin: 'Each owner agrees for their own plot/);
  assert.match(en, /regenNote:\s+'Illustration only\./);
  assert.doesNotMatch(
    en.match(/landscapeStory\w+:\s+'[^']*'/g).join(' '),
    /certif|guarantee|carbon credit/i,
  );
});

await test('Hindi is served only once a Hindi speaker has reviewed it', async () => {
  const read = (file) =>
    readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const home = await read('lib/i18n/home.ts');
  // Off until reviewed. Turning it on is a one-line change in a reviewed pull request.
  assert.match(home, /export const HINDI_HOME_REVIEWED = false;/);
  // Both ways the home page is served go through the switch, and fall back to English.
  assert.match(
    await read('app/page.tsx'),
    /locale=\{HINDI_HOME_REVIEWED \? requested : 'en'\}/,
  );
  assert.match(
    await read('public-site/main.tsx'),
    /return HINDI_HOME_REVIEWED \? resolveHomeLocale\(preferences\) : 'en';/,
  );
});

await test('the satellite search tick comes before the form it enables', async () => {
  const board = await readFile(
    new URL('../components/monitoring-board.tsx', import.meta.url),
    'utf8',
  );
  const heading = board.indexOf('Find Sentinel-2 scenes');
  const tick = board.indexOf('Tick to search: send the current boundary');
  const form = board.indexOf('submit="Search and save scene receipt"');
  assert.ok(heading > 0 && heading < tick && tick < form);
  // The search still cannot run without the tick, the consent and a reviewed boundary.
  assert.match(
    board.slice(form, form + 400),
    /boundary\?\.status !== 'reviewed' \|\|\s*!boundary\?\.externalSearchAllowed \|\|\s*!confirm/,
  );
});
