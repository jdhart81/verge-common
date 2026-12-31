// "Bring in a neighbor": the ways this member may invite someone, and the words they send
// themselves. Invariants (tests in tests/neighbor-invite.test.mjs; see docs/NEIGHBOR_INVITES.md):
//  IV1 the software sends nothing and looks nobody up. The member shares a link through their own
//      device or by copying it;
//  IV2 a member is offered only what the co-op allows: a steward makes a one-time invitation; any
//      member of a public co-op shares its public page; in a private co-op a member who is not a
//      steward is told to ask one;
//  IV3 the message holds the co-op's name and the link, and says truthfully what the link does.
//      It holds nothing about land, members or where anything is. A steward inviting someone
//      along an open stretch of the corridor may add one fixed sentence saying why, which
//      still names no place, size or person;
//  IV4 an archived co-op invites nobody.
//  WJ2 every member of a public co-op gets a ready message, a copy button, the share sheet and
//      a printable card. Their link is the co-op's short link when it has one (VL6), else its
//      public page;
//  WJ3 the message is truthful for the join policy: an open co-op says you can join straight
//      away; otherwise it says a steward approves each request. It still holds only the co-op's
//      name and the link (IV3).
import { invitedPath } from './second-neighbor.mjs';
import { LINK_PATTERN, linkUrl } from './valley-link.mjs';

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** IV2, IV4: what this viewer can do. `view` is memberView(...).state. */
export function inviteWays(view, { steward = false } = {}) {
  if (!view || view.visibility === 'archived') return { invitation: false, publicPage: false, askSteward: false };
  const publicPage = view.visibility === 'public';
  return { invitation: steward, publicPage, askSteward: !steward && !publicPage };
}

function https(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new Error('That is not a link.');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('An invitation needs an https link.');
  return url.href;
}

export const CORRIDOR_REASON = 'I am asking because part of the woodland corridor we have mapped has no member’s land on it yet, and your land may help join it. Your land stays yours, and each owner agrees only for their own plot.';

/** WJ2: the link a member shares: the short link when the co-op has one (VL6), else its landscape (SN1). */
export function shareLink(origin, { id, link } = {}) {
  if (typeof link === 'string' && LINK_PATTERN.test(link)) return linkUrl(origin, link);
  if (!id) throw new Error('Choose a public co-op first.');
  return `${new URL(origin).origin}${invitedPath(id)}`;
}

/** WJ3: what joining involves, in the words a neighbor reads. */
export const JOIN_WORDS = Object.freeze({
  open: 'See the landscape and tap your land; you can join straight away if it suits you.',
  approval: 'See the landscape and tap your land, and ask to join if it suits you: a steward approves each request.',
});

/**
 * IV3: the words a member sends. `kind` is 'invitation' or 'public'; `reason` may be 'corridor';
 * `policy` is the co-op's join policy, 'open' or 'approval' (WJ3).
 * @param {{ coopName?: string, link: string, kind: string, expiresAt?: number, reason?: string, policy?: string }} input
 */
export function inviteMessage({ coopName, link, kind, expiresAt, reason, policy }) {
  const why = reason === 'corridor' ? ` ${CORRIDOR_REASON}` : '';
  const name = clean(coopName, 120) || 'Our co-op';
  const url = https(link);
  if (kind === 'invitation') {
    const until = Number.isFinite(expiresAt) ? ` until ${new Date(expiresAt).toISOString().slice(0, 10)}` : ' for seven days';
    return {
      title: `Join ${name}`,
      text: `${name} is a neighborhood conservation co-op on VergeCommon, and I would like you in it. This link is for you: it works once, ${until.trim()}. ${policy === 'open' ? 'You can join straight away' : 'A steward approves each request'}, and joining commits you to nothing.${why}`,
      url,
    };
  }
  if (kind === 'public')
    return {
      title: name,
      text: `${name} is a group of neighbors looking after our land together on VergeCommon. ${policy === 'open' ? JOIN_WORDS.open : JOIN_WORDS.approval} Your land stays yours, and joining commits you to nothing.`,
      url,
    };
  throw new Error('Choose an invitation or the public page.');
}

/** The message as one block of text, for copying. */
export const inviteText = (message) => `${message.text}\n${message.url}`;
