// The design link: a co-op points its members at its corridor design on dendriticforest.com.
// The DFM site hosts the map; VergeCommon only refers to it and stores no part of it.
// Invariants (tests in tests/design-link.test.mjs; see docs/WOODLAND.md):
//  DL1 a steward sets it, a steward clears it; nobody else;
//  DL2 it is one of two addresses on the DFM site and nothing else: a published design page,
//      /designs/<name>/, or a private share, /s/<32-character token>/. Any other host, scheme,
//      port, user name, query, fragment or path is refused, and what is stored is rebuilt from
//      the parts that were checked, never the text that was pasted;
//  DL3 a private share address is shown to the co-op's members and to no one else: it never
//      appears on the public page, in the directory or in any public answer;
//  DL4 a published design page appears on the public page once the profile has passed
//      moderation and nothing restricts the co-op, like the short link;
//  DL5 the app says which kind it is, and for a private share that anyone given the address
//      can open it.
import { DFM_SITE_URL } from './dfm-site.mjs';

const HOST = new URL(DFM_SITE_URL).hostname;
const PUBLIC_PATH = /^\/designs\/([a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\/?$/;
const PRIVATE_PATH = /^\/s\/([a-z2-7]{32})\/?$/;
export const DESIGN_HELP =
  'Paste the address of your design on dendriticforest.com: a published design page, or the private share link Viridis sent you.';
export const DESIGN_REFUSED =
  'That is not a design address on dendriticforest.com. Paste a published design page (dendriticforest.com/designs/...) or a private share link (dendriticforest.com/s/...).';
export const PRIVATE_NOTE =
  'Private: shown to members of this co-op only. Anyone given the address can open it, so do not post it in public.';

/** DL2: the design as stored ({url, kind}), null to clear it, or an error message. */
export function cleanDesign(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { design: null };
  if (text.length > 200 || /[\s\\<>"'`]/.test(text)) return { error: DESIGN_REFUSED };
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: DESIGN_REFUSED };
  }
  if (u.protocol !== 'https:' || u.hostname !== HOST || u.port || u.username || u.password || u.search || u.hash)
    return { error: DESIGN_REFUSED };
  const pub = PUBLIC_PATH.exec(u.pathname);
  if (pub) return { design: { url: `https://${HOST}/designs/${pub[1]}/`, kind: 'public' } };
  const priv = PRIVATE_PATH.exec(u.pathname);
  if (priv) return { design: { url: `https://${HOST}/s/${priv[1]}/`, kind: 'private' } };
  return { error: DESIGN_REFUSED };
}

/** DL3, DL4: the address a public answer may carry, or undefined. Checked again on the way out. */
export function publicDesign(design) {
  if (!design || design.kind !== 'public') return undefined;
  const again = cleanDesign(design.url);
  return again.design?.kind === 'public' && again.design.url === design.url ? design.url : undefined;
}

/** DL5: the words on the link. A private address is never written out in full on the page. */
export const designWords = (design) =>
  design.kind === 'public' ? design.url.replace(/^https:\/\//, '') : `${HOST} (private share)`;
