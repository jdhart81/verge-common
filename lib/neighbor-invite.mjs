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

/**
 * IV3: the words a member sends. `kind` is 'invitation' or 'public'; `reason` may be 'corridor'.
 * @param {{ coopName?: string, link: string, kind: string, expiresAt?: number, reason?: string }} input
 */
export function inviteMessage({ coopName, link, kind, expiresAt, reason }) {
  const why = reason === 'corridor' ? ` ${CORRIDOR_REASON}` : '';
  const name = clean(coopName, 120) || 'Our co-op';
  const url = https(link);
  if (kind === 'invitation') {
    const until = Number.isFinite(expiresAt) ? ` until ${new Date(expiresAt).toISOString().slice(0, 10)}` : ' for seven days';
    return {
      title: `Join ${name}`,
      text: `${name} is a neighborhood conservation co-op on VergeCommon, and I would like you in it. This link is for you: it works once, ${until.trim()}. A steward approves each request, and joining commits you to nothing.${why}`,
      url,
    };
  }
  if (kind === 'public')
    return {
      title: name,
      text: `${name} is a neighborhood conservation co-op on VergeCommon. Have a look, and ask to join if it suits you. Joining commits you to nothing.`,
      url,
    };
  throw new Error('Choose an invitation or the public page.');
}

/** The message as one block of text, for copying. */
export const inviteText = (message) => `${message.text}\n${message.url}`;
