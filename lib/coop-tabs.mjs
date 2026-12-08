// Which tabs a co-op shows first. A landowner alone in a new co-op needs their land, a plan and
// a way to invite a neighbor; the tools for running a group come forward once there is a group.
// Pure. Invariants (tests in tests/coop-tabs.test.mjs):
//  TB1 with one active member the everyday tabs are: Plan my land, Parcels, Map & monitor,
//      Members and Community, in that order;
//  TB2 with two or more active members the everyday tabs are the full working set, as before;
//  TB3 no tab is ever removed: every tab is in exactly one of the two lists, and the woodland tab
//      appears only where the woodland tools are on;
//  TB4 a tab that is open is always shown, wherever it sits, so a step that opens one never
//      lands on a hidden tab.
export const SOLO_TABS = Object.freeze(['design', 'parcels', 'monitoring', 'members', 'community']);
export const GROUP_TABS = Object.freeze(['community', 'start', 'projects', 'woodland', 'parcels', 'design', 'monitoring', 'evidence', 'care', 'helpers', 'members']);
export const LATER_TABS = Object.freeze(['organizations', 'pooling', 'agreements', 'governance', 'ledger', 'history', 'settings']);
export const MORE_SOLO = 'More tools: projects, evidence, care, local helpers, agreements and settings';
export const MORE_GROUP = 'More: organizations, agreements, carbon records, history and settings';

const active = (members) => (Array.isArray(members) ? members.filter((member) => member?.status === 'active').length : 0);

/**
 * TB1 to TB3: the everyday tabs, the rest, and the label of the button that shows the rest.
 * @param {{ members?: unknown, woodland?: boolean }} [input]
 * @returns {{ everyday: string[], more: string[], moreLabel: string }}
 */
export function coopTabs({ members, woodland = false } = {}) {
  const all = [...GROUP_TABS, ...LATER_TABS].filter((tab) => tab !== 'woodland' || woodland === true);
  const solo = active(members) < 2;
  const everyday = (solo ? SOLO_TABS : GROUP_TABS).filter((tab) => all.includes(tab));
  return { everyday, more: all.filter((tab) => !everyday.includes(tab)), moreLabel: solo ? MORE_SOLO : MORE_GROUP };
}

/**
 * TB4: the tabs to draw, given which one is open and whether More was pressed.
 * @param {{ everyday: string[], more: string[] }} tabs
 * @param {string} open
 * @param {boolean} showMore
 * @returns {{ list: string[], expanded: boolean, locked: boolean }}
 */
export function shownTabs(tabs, open, showMore) {
  const expanded = showMore === true || tabs.more.includes(open);
  return { list: expanded ? [...tabs.everyday, ...tabs.more] : tabs.everyday, expanded, locked: tabs.more.includes(open) };
}
