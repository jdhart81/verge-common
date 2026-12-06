// "Share the picture": a member posts the living picture of what their co-op is building.
// Invariants (tests in tests/share-picture.test.mjs; see docs/LIVING_LAND.md):
//  SP1 the software posts nothing. The member shares through their own device or saves the image;
//  SP2 the picture and words are made only from the living picture's own records-based scene.
//      No points, no badges, nothing invented;
//  SP3 nothing identifies land or people: no place, no boundary, no parcel or member name. The
//      co-op's name appears only when the co-op is public;
//  SP4 the words claim nothing about wildlife, carbon, money, genetics or old-growth condition,
//      and the picture carries the caption that it is not a count or sighting of wildlife;
//  SP5 the link is the co-op's public page when it is public and the app's front page otherwise.
//      It is never an invitation. An archived co-op shares nothing.
import { landScene } from './living-land.mjs';

export const PICTURE_SIZE = Object.freeze({ width: 1200, height: 630 });
export const PICTURE_CAPTION = 'An illustration drawn from our co-op’s records. Not a count or sighting of wildlife.';

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const xml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

function siteOrigin(origin) {
  const url = new URL(origin);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('Sharing needs an https site address.');
  return url.origin;
}

/** SP2-SP5: the words and link that go with the picture. `view` is memberView(...).state. Null when nothing may be shared. */
export function shareWords(view, { coopId, origin }) {
  if (!view || view.visibility === 'archived') return null;
  const base = siteOrigin(origin);
  const open = view.visibility === 'public';
  const scene = landScene(view);
  const t = scene.totals;
  const facts = [
    `${t.members} ${t.members === 1 ? 'neighbor' : 'neighbors'}`,
    t.woodlots ? `${t.joined} of ${t.woodlots} ${t.woodlots === 1 ? 'woodlot' : 'woodlots'} joined` : '',
    t.hedges ? `${t.hedges} ${t.hedges === 1 ? 'hedge' : 'hedges'} planned` : '',
  ].filter(Boolean);
  const name = open ? clean(view.name, 80) : '';
  const headline = scene.bare ? 'We are starting a conservation co-op' : 'Our land is growing back together';
  const text = `${name ? `${name}: ` : ''}${headline.toLowerCase().replace(/^./, (c) => c.toUpperCase())}, one piece of land at a time. ${facts.join(', ')} so far.`;
  return {
    title: name || 'Our conservation co-op',
    headline,
    name,
    facts,
    text,
    url: open && coopId ? `${base}/network/?coop=${encodeURIComponent(coopId)}` : `${base}/`,
    caption: PICTURE_CAPTION,
  };
}

/**
 * The shareable image as one SVG. `drawing` is the living picture's own SVG markup (viewBox
 * 0 0 720 260) with its colors already inlined by the screen; everything else is escaped here.
 */
export function pictureSvg(drawing, words) {
  const { width, height } = PICTURE_SIZE;
  const inner = String(drawing ?? '').replace(/<\/?svg[^>]*>/g, '');
  if (/<script|<foreignObject|\son\w+=|href=/i.test(inner)) throw new Error('The picture can hold drawing only.');
  const font = 'font-family="system-ui, -apple-system, Segoe UI, sans-serif"';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#f4f1ea"/>`,
    `<svg x="0" y="0" width="${width}" height="433" viewBox="0 0 720 260" preserveAspectRatio="xMidYMid slice">${inner}</svg>`,
    `<rect y="433" width="${width}" height="197" fill="#f4f1ea"/>`,
    words.name ? `<text x="60" y="482" ${font} font-size="26" fill="#6b4a33">${xml(words.name)}</text>` : '',
    `<text x="60" y="${words.name ? 528 : 508}" ${font} font-size="42" font-weight="600" fill="#17513b">${xml(words.headline)}</text>`,
    `<text x="60" y="${words.name ? 568 : 554}" ${font} font-size="26" fill="#2c6777">${xml(words.facts.join('  ·  '))}</text>`,
    `<text x="60" y="606" ${font} font-size="17" fill="#6b4a33">${xml(words.caption)}</text>`,
    `<text x="${width - 60}" y="606" text-anchor="end" ${font} font-size="20" font-weight="600" fill="#17513b">VergeCommon</text>`,
    '</svg>',
  ].join('');
}
