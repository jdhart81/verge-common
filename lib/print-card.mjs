// Paper for the offline loop (docs/GROWTH.md): a card for a single-use invitation, to hand to a
// neighbor or leave in a mailbox, and a notice for a library or store board.
// Invariants (tests in tests/print-card.test.mjs):
//  PC1 an invitation card says nothing the invitation message does not: the co-op's name, the
//      message, the link, when it ends, and (when the steward chose it) that the link shows the
//      corridor map. No member's name, land or place is printed;
//  PC2 a notice is made from the public page alone (name, region, introduction, the next public
//      event) and the public or short link;
//  PC3 the scan code encodes exactly the link printed beneath it, and the printed words of a
//      link are its host and path, so a person can type them;
//  PC4 the words keep the house rules: no "certified", no promise about land, money or wildlife.
import QRCode from 'qrcode';
import { inviteMessage } from './neighbor-invite.mjs';
import { NOT_SET } from './coverage.mjs';

const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const shorten = (value, max) => {
  const text = clean(value, 10000);
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
};
/** PC3: what a person types: host and path, no scheme. */
export const typedLink = (url) => {
  const u = new URL(url);
  return `${u.host}${u.pathname === '/' ? '' : u.pathname}${u.search}${u.hash}`;
};

export const CARD_FOOT =
  'From a neighbor. VergeCommon is free and open source; it sends nothing and looks nobody up.';
export const MAP_LINE =
  "The link also shows the co-op's corridor map, so you can see where your woods sit before you decide.";

/** PC1: the card for an invitation just made. */
export function invitationCard({ coopName, link, expiresAt, reason, showsMap = false }) {
  const message = inviteMessage({ coopName, link, kind: 'invitation', expiresAt, reason });
  return {
    kind: 'invitation',
    title: message.title,
    lines: [message.text, ...(showsMap ? [MAP_LINE] : [])],
    url: message.url,
    words: typedLink(message.url),
    ask: 'Scan the code, or type the link:',
    foot: CARD_FOOT,
  };
}

/** PC2: the notice for a public co-op. `coop` is the public projection; `url` its public or short link. */
export function noticeCard(coop, url, now = Date.now()) {
  const next = (coop.events ?? [])
    .filter((e) => e.status !== 'cancelled' && Date.parse(e.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const when = next
    ? new Date(next.startsAt).toLocaleString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: next.timeZone || 'UTC',
      })
    : '';
  return {
    kind: 'notice',
    title: clean(coop.name, 120) || 'A conservation co-op',
    region: clean(coop.region, 120) === NOT_SET ? '' : clean(coop.region, 120),
    lines: [
      shorten(coop.summary, 320),
      ...(next ? [`Next: ${clean(next.title, 120)}, ${when}.`] : []),
      'Neighbors here map their land together and decide which stretches of woods to let grow old. Joining is free and commits you to nothing.',
    ].filter(Boolean),
    url,
    words: typedLink(url),
    ask: 'See the co-op and ask to join:',
    foot: 'VergeCommon is free and open source.',
  };
}

/** PC3: the scan code for exactly this link, as SVG markup made by the QR library. */
export async function scanCode(url) {
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
  if (!/^<svg [^>]*>(<path [^>]*\/>)+<\/svg>\s*$/.test(svg)) throw new Error('Unexpected scan code.');
  return svg;
}
