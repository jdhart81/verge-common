// The neighbor loop: one landowner invites the next, who joins and adds their own land. A walk
// through it as two neighbors (8 December 2026) found the places it stalled. Invariants (tests in
// tests/neighbor-loop.test.mjs):
//  NL1 a member with exactly one co-op is taken straight into it. The list of co-ops, with its
//      form for starting another, opens only when they ask for it;
//  NL2 someone following an invitation is offered "Create an account" first and "Sign in" second.
//      Both come back to the invitation, and neither address carries the invitation itself;
//  NL3 the member name on the join page starts as the name already on the account;
//  NL4 a steward with a request to join waiting is shown that as their next step, before any
//      other (lib/next-step.mjs);
//  NL5 a member with no land of their own in a co-op gets the short start there: name the land,
//      draw it, confirm. It adds a place and the land to that co-op and makes no new co-op
//      (lib/quick-start.mjs);
//  NL6 the members list says how people are invited in the co-op's own terms: a private co-op is
//      never told to share a public link.

/**
 * NL1: the co-op to open on arriving at the workspace, or '' for the list.
 * @param {{ mine?: any[], selected?: string, search?: string }} [input]
 */
export function landingCoop({ mine, selected = '', search = '' } = {}) {
  if (selected || !Array.isArray(mine) || mine.length !== 1) return '';
  if (new URLSearchParams(search).has('all')) return '';
  const id = mine[0]?.id;
  return typeof id === 'string' && id ? id : '';
}
/** NL1: the address for a chosen co-op, or for the list the member asked for. */
export const workspaceSearch = (id) => (id ? `?coop=${encodeURIComponent(id)}` : '?all=1');

// NL2: where each button on an invitation leads. The invitation stays in the tab (see
// lib/invitation-handoff.mjs); these addresses hold only the way back.
export const JOIN_REGISTER_PATH = '/account?mode=register&returnTo=%2Fjoin%2F';
export const JOIN_HELP = 'New here? Create an account in this tab. Your invitation will be waiting when you come back. Save the recovery code you are shown.';

/** NL5: whether this member should be offered the short start inside this co-op. */
export function needsOwnLand(step) {
  return !!step && (step.id === 'project' || step.id === 'land');
}

/** NL6 */
export function inviteLine(visibility) {
  return visibility === 'public'
    ? 'Invite people by sharing the public co-op link, or a steward can make a single-use invitation. Nothing is sent automatically.'
    : 'This co-op is private: a steward makes a single-use invitation and sends it themselves. Nothing is sent automatically.';
}
