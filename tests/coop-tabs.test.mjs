// Which tabs a co-op shows first (lib/coop-tabs.mjs):
//  TB1 one active member: Plan my land, Parcels, Map & monitor, Members, Community;
//  TB2 two or more: five tabs too, with the corridor first among the tools;
//  TB3 no tab is ever removed; woodland only where it is on;
//  TB4 an open tab is always shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUP_TABS, LATER_TABS, MORE_GROUP, MORE_SOLO, SOLO_TABS, TOOL_TABS, coopTabs, shownTabs } from '../lib/coop-tabs.mjs';
import { nextStep } from '../lib/next-step.mjs';

const one = [{ status: 'active' }];
const two = [{ status: 'active' }, { status: 'active' }];

await test('TB1 a landowner alone sees five tabs, plan first', () => {
  for (const members of [one, [], undefined, [{ status: 'active' }, { status: 'pending' }, { status: 'removed' }]]) {
    const tabs = coopTabs({ members, woodland: true });
    assert.deepEqual(tabs.everyday, ['design', 'parcels', 'monitoring', 'members', 'community']);
    assert.equal(tabs.moreLabel, MORE_SOLO);
  }
  assert.deepEqual([...SOLO_TABS], coopTabs({ members: one }).everyday);
});

await test('TB2 a group sees five tabs, the conversation and the corridor first', () => {
  const tabs = coopTabs({ members: two, woodland: true });
  assert.deepEqual(tabs.everyday, ['community', 'woodland', 'design', 'parcels', 'members']);
  assert.deepEqual(tabs.more, [...TOOL_TABS, ...LATER_TABS]);
  assert.deepEqual(coopTabs({ members: two }).everyday, ['community', 'monitoring', 'design', 'parcels', 'members'], 'the map where the corridor tools are off');
  assert.equal(tabs.moreLabel, MORE_GROUP);
  assert.ok(!coopTabs({ members: two }).everyday.includes('woodland'));
});

await test('TB3 every tab is in exactly one list', () => {
  for (const members of [one, two]) for (const woodland of [true, false]) {
    const { everyday, more } = coopTabs({ members, woodland });
    const all = [...everyday, ...more];
    assert.equal(new Set(all).size, all.length);
    assert.deepEqual([...all].sort(), [...GROUP_TABS, ...TOOL_TABS, ...LATER_TABS].filter((t) => woodland || t !== 'woodland').sort());
  }
  for (const odd of [1, 'true', null]) assert.ok(!coopTabs({ members: two, woodland: odd }).everyday.includes('woodland'));
});

await test('TB4 an open tab is always shown, so no step lands on a hidden tab', () => {
  const solo = coopTabs({ members: one, woodland: true });
  assert.deepEqual(shownTabs(solo, 'design', false), { list: solo.everyday, expanded: false, locked: false });
  for (const open of solo.more) {
    const shown = shownTabs(solo, open, false);
    assert.ok(shown.list.includes(open), open);
    assert.deepEqual([shown.expanded, shown.locked], [true, true]);
  }
  assert.equal(shownTabs(solo, 'design', true).list.length, solo.everyday.length + solo.more.length);
  // every tab the next-step card can open is reachable for a landowner alone
  const ring = [[0, 0], [0, 1], [1, 1], [0, 0]];
  const land = { id: 'p', mine: true, status: 'submitted', boundaries: [{ status: 'submitted', geometry: { coordinates: [ring] } }] };
  const views = [
    { members: one, parcels: [], projects: [] },
    { members: one, parcels: [], projects: [{ id: 'j' }] },
    { members: one, parcels: [{ ...land, boundaries: [] }], projects: [{ id: 'j' }] },
    { members: one, parcels: [land], projects: [{ id: 'j' }] },
    { members: one, parcels: [land], projects: [{ id: 'j' }], fieldDesigns: [{ parcelId: 'p' }] },
  ];
  assert.deepEqual(views.map((v) => nextStep(v).tab), ['projects', 'parcels', 'monitoring', 'design', 'members']);
  for (const v of views) assert.ok(shownTabs(solo, nextStep(v).tab, false).list.includes(nextStep(v).tab));
  const app = readFileSync(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /MORE_TABS/);
  assert.match(app, /shownTabs\(\s*coopTabs\(\{/);
});
