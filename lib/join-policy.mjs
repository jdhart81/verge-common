// Who can join a co-op: a steward approves each request ('approval'), or anyone can join
// straight away ('open'), a choice the co-op's stewards make. The policy lives in the
// versioned state JSON; there is no SQL column. Invariants (tests in tests/open-joins.test.mjs):
//  OJ1 a co-op has a join policy, 'approval' or 'open'. Absent means 'approval', so every
//      existing co-op behaves exactly as before. A new co-op starts as 'approval';
//  OJ2 only a steward sets it, with the command set_join_policy { policy }. 'open' is refused for
//      a private, archived or operator-restricted co-op. Making a co-op private, or an operator
//      restriction, puts it back to 'approval';
//  OJ3 in an open co-op, request_membership and accept_invitation make the person an active
//      member at once (approvedAt set; the audit records the join as 'open'). In an 'approval'
//      co-op nothing changes: the person waits as 'pending' for a steward;
//  OJ4 open joins never bypass the existing guards: the member limit, a removed or rejected
//      membership, content safety on the name, paused growth and the archive. When growth is
//      paused the join lands as 'pending' (and the capacity guard still applies);
//  OJ5 at most OPEN_JOIN_DAILY open joins per co-op in any rolling 24 hours. Past that a request
//      lands as 'pending' for review, and the pending-request limit still applies;
//  OJ6 a steward can still remove anyone who joined openly, and blocking works as before;
//  OJ7 opening a co-op changes nothing about what members see: a new member sees only what any
//      active member saw before (other members' land stays hidden);
//  OJ8 the public page says joinPolicy: 'open' only when the co-op is public, open, its profile
//      passed moderation and it is not restricted. Otherwise the field is absent;
//  OJ9 only the founding steward appoints or demotes a steward. Any steward, co-stewards
//      included, approves and removes ordinary members and sets the join policy;
//  OJ10 the steward who used to be told a request is waiting is told "{name} joined" for an
//      open join, as an FYI, never an approval ask. The "request to join" step stays for
//      'pending' members only;
//  OJ11 set_join_policy is not reachable from MCP (mcp/server.mjs builds commands from fixed op
//      literals and none of them changes membership, roles or the join policy).

export const JOIN_POLICIES = Object.freeze(['approval', 'open']);
export const OPEN_JOIN_DAILY = 20;
const DAY_MS = 86_400_000;

/** OJ1: the stored policy, with absence read as 'approval'. */
export const storedJoinPolicy = (s) => (s?.joinPolicy === 'open' ? 'open' : 'approval');

/** OJ2: whether a co-op in this state may be open at all. */
export const canBeOpen = (s) =>
  !!s && s.visibility === 'public' && !s.operatorRestriction;

/** OJ1, OJ2: the policy in force. A stored 'open' never applies to a co-op that may not be open. */
export const joinPolicy = (s) =>
  storedJoinPolicy(s) === 'open' && canBeOpen(s) ? 'open' : 'approval';

/** OJ5: open joins recorded in the audit within the 24 hours before `now`. */
export function openJoinsToday(s, now) {
  return (s?.audit ?? []).filter(
    (a) => a?.join === 'open' && a.at > now - DAY_MS && a.at <= now,
  ).length;
}

/**
 * OJ3, OJ4, OJ5: the status a new membership lands in. Every other guard (member limit,
 * pending-request limit, an earlier membership, content safety, archive, capacity) runs in
 * applyCommand before or after this, exactly as before.
 */
export function joinStatus(s, { now, growthPaused = false } = {}) {
  if (joinPolicy(s) !== 'open') return 'pending';
  if (growthPaused) return 'pending';
  if (openJoinsToday(s, now) >= OPEN_JOIN_DAILY) return 'pending';
  return 'active';
}

/** OJ2: apply set_join_policy. The caller has already checked the actor is a steward. */
export function setJoinPolicy(s, policy, fail) {
  if (!JOIN_POLICIES.includes(policy)) fail('Choose who can join: approval or open.');
  if (policy === 'open') {
    if (s.operatorRestriction)
      fail('The operator has restricted public listing while a safety concern is reviewed. Contact support.', 403);
    if (s.visibility !== 'public')
      fail('Only a public co-op can let people join straight away. Make it public first.');
    s.joinPolicy = 'open';
  } else delete s.joinPolicy;
}

/** OJ2: after any change, a co-op that may not be open goes back to approval. */
export function settleJoinPolicy(s) {
  if (s && s.joinPolicy !== undefined && !(s.joinPolicy === 'open' && canBeOpen(s))) delete s.joinPolicy;
}

/** OJ8: the public projection's field, or nothing. `profileOk` is "the profile passed moderation". */
export const publicJoinPolicy = (s, profileOk) =>
  profileOk && joinPolicy(s) === 'open' ? { joinPolicy: 'open' } : {};

/** OJ10: whether this member joined openly (their membership's audit entry says so). */
export const joinedOpenly = (s, member) =>
  !!member && (s?.audit ?? []).some((a) => a?.id === member.id && a.join === 'open');

/** OJ3: the caller's own membership status after a join, for the client to choose where to go. */
export function joinedStatus(s, userId) {
  const status = (s?.members ?? []).find((m) => m.userId === userId)?.status;
  return status === 'active' ? 'active' : 'pending';
}

/** D: the public page's join button: "Join" for an open co-op, "Ask to join" otherwise. */
export const joinButton = (policy) => (policy === 'open' ? 'Join' : 'Ask to join');
