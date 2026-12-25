import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activityFor, isQuiet, regionOf, seasonAt } from '../lib/season-guide.mjs';
// SA1 Every season has something to do, so a newcomer never meets an empty first screen.
// SA2 A note started from an activity can always be saved: its method is within the journal's limit
//     and says only how it was done. What was found is left to the person.
// SA3 Activities are content anyone can use alone. They name no business, place or person, and make
//     no claim about what a corridor does for wildlife, for carbon or for old growth.
// SA4 Both phone apps read this one file.
const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const guide = JSON.parse(read('content/season-activities.json'));
const seasons = ['winter', 'spring', 'summer', 'autumn'];

await test('SA1 every season has at least four activities, each complete', () => {
  assert.equal(guide.version, 1);
  for (const season of seasons) assert.ok(guide.activities.filter((a) => a.seasons.includes(season)).length >= 4, season);
  assert.equal(new Set(guide.activities.map((a) => a.id)).size, guide.activities.length);
  for (const a of guide.activities) {
    assert.match(a.id, /^[a-z-]{3,40}$/);
    assert.ok(a.seasons.length && a.seasons.every((s) => seasons.includes(s)), a.id);
    assert.ok(a.minutes >= 5 && a.minutes <= 60, a.id);
    assert.ok(a.steps.length >= 3 && a.steps.length <= 5, a.id);
    for (const text of [a.title, a.why, a.record, a.method, a.together, ...a.steps]) assert.ok(text.trim().length > 5, a.id);
    assert.match(a.together, /^[a-z].*[^.]$/, `${a.id} is read inside a sentence`);
  }
  assert.ok(guide.southern.length > 20 && guide.southern.every((code) => /^[A-Z]{2}$/.test(code)));
});
await test('SA2 a started note fits the journal', () => {
  for (const a of guide.activities) assert.ok(a.method.length <= 900, a.id);
});
await test('SA3 no claims and no names', () => {
  const words = JSON.stringify(guide);
  assert.doesNotMatch(words, /certif|guarantee|carbon|credit|Viridis|genetic|proves|https?:/i);
  assert.match(guide.permission, /own land/);
});
await test('SA4 both apps use the shared file', () => {
  assert.match(read('ios/VergeCommon.xcodeproj/project.pbxproj'), /\.\.\/content\/season-activities\.json/);
  assert.match(read('android/app/build.gradle.kts'), /\.\.\/\.\.\/content/);
});
const noon = (day) => Date.parse(`${day}T12:00:00Z`);
await test('SA5 the season follows the month and the hemisphere', () => {
  assert.equal(seasonAt(guide, noon('2026-12-25'), 'US'), 'winter');
  assert.equal(seasonAt(guide, noon('2026-12-25'), 'NZ'), 'summer');
  assert.equal(seasonAt(guide, noon('2026-03-15'), ''), 'spring');
  assert.equal(seasonAt(guide, noon('2026-10-15'), 'ZA'), 'spring');
  assert.deepEqual([regionOf('en-NZ'), regionOf('en'), regionOf(undefined)], ['NZ', '', '']);
});
await test('SA6 the suggestion lasts a week', () => {
  const id = (day) => activityFor(guide, 'winter', noon(day)).id;
  assert.equal(id('2026-12-25'), id('2026-12-26'));
  assert.notEqual(id('2026-12-25'), id('2027-01-01'));
});
await test('SA7 one public thing is enough not to be quiet', () => {
  assert.ok(isQuiet({ projects: [], updates: [], events: [] }) && isQuiet({ projects: [], updates: [] }));
  for (const key of ['projects', 'updates', 'events'])
    assert.ok(!isQuiet({ projects: [], updates: [], events: [], [key]: [{}] }));
});
