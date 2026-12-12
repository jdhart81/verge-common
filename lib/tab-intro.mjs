// UC6 (lib/site-nav.mjs): every co-op tab opens the same way: the tab's name as the eyebrow, one
// title and one line. The words come from what each tab already said about itself.
export const TAB_INTRO = Object.freeze({
  design: { title: 'A plan for your land', lead: 'See ready sketches for your woods, field or yard, and keep the one you like.' },
  parcels: { title: 'Your land records', lead: 'Each owner records their own parcel privately, with its consent reference.' },
  monitoring: { title: 'Map and monitor your land', lead: 'Review a boundary, find satellite scenes, and record what you observe on the ground.' },
  members: { title: 'People in the co-op', lead: 'Bring in a neighbor, answer requests to join and appoint a second steward.' },
  community: { title: 'Your local circle', lead: 'Plan the next workday, ask a question, and keep each other up to date.' },
  start: { title: 'Your next steps', lead: 'Start with people and a place. Build the shared records as your group grows.' },
  projects: { title: 'Places and projects', lead: 'Describe each place your co-op cares for, and the next useful action there.' },
  woodland: { title: 'Woodland corridors', lead: 'Map the corridor where the crown trees are never cut, and check every harvest plan around it.' },
  evidence: { title: 'Evidence', lead: 'Files and references that back a record. A second steward reviews each one.' },
  care: { title: 'Participation and continuing care', lead: 'Reminders when something needs you, and the care your land needs over the years.' },
  helpers: { title: 'Your land’s crew', lead: 'A plan lasts when local people stand behind it. Fill the seats.' },
  organizations: { title: 'Your organizing group', lead: 'The group that organizes this co-op, and the partners it works with.' },
  pooling: { title: 'Bring compatible parcels into one pathway', lead: 'Reviewed parcels can be assessed together for one program and method. An area total is a planning measure, not a carbon-credit approval.' },
  agreements: { title: 'Agreements', lead: 'Records of agreements the co-op has authorized. Recording one does not execute it.' },
  governance: { title: 'Shared decisions', lead: 'Work out a fair distribution, then adopt a policy by member vote.' },
  ledger: { title: 'Records ledger', lead: 'Holdings, settlements, allocations and retirements recorded from outside receipts, each reviewed by a second steward.' },
  history: { title: 'History', lead: 'Every change in order, with linked hashes. An application audit trail, not notarized proof.' },
  settings: { title: 'Co-op settings', lead: 'Region and currency, the public profile, the short link and who can join.' },
});

/** UC6: the intro for a tab, or null for a tab that has none. */
export const tabIntro = (tab) => (Object.hasOwn(TAB_INTRO, tab) ? TAB_INTRO[tab] : null);
