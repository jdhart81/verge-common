// A photo on a post. Members see it; the public sees it only on a public post. Invariants (tests in
// tests/social-core.test.mjs; see docs/SOCIAL_CORE.md):
//  PH1 a photo never carries where it was taken. The phone and the browser redraw it upright and
//      small first; the server then keeps only the parts of the file that draw the picture, so
//      EXIF, XMP, comments and anything after the end of the picture (a phone's "live" video) are
//      gone before a byte is stored, whatever sent it;
//  PH2 a post photo is a still JPEG, PNG or WebP, at most PHOTO_BYTES and PHOTO_SIDE;
//  PH3 a post photo is its own kind of file. Its stored name holds a space, which the evidence
//      upload can never produce, so private evidence can never be put on a post, and photos and
//      evidence have separate limits;
//  PH4 only the member who uploaded a photo can post it, once.
import { DomainError } from './domain-error.mjs';

export const PHOTO_BYTES = 2 * 1024 * 1024;
export const PHOTO_SIDE = 4096;
export const PHOTO_LIMIT = 500;
export const PHOTO_ALT = 200;
const NAME = 'post photo.';
export const photoName = (type) => `${NAME}${type.split('/')[1]}`;
export const isPostPhoto = (asset) => typeof asset?.filename === 'string' && asset.filename.startsWith(NAME);

const bad = (message = 'That photo could not be read. Choose a JPEG, PNG or WebP photo.') => {
  throw new DomainError(message);
};
const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function jpeg(bytes) {
  const keep = [bytes.subarray(0, 2)];
  let at = 2, size = null, scanned = false;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) bad();
    while (bytes[at + 1] === 0xff) at++;                    // fill bytes before a marker
    const marker = bytes[at + 1];
    if (marker === 0xd9) {
      if (!size || !scanned) bad();
      keep.push(new Uint8Array([0xff, 0xd9]));              // the picture ends here; nothing after it is kept
      return { bytes: join(keep), ...size };
    }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (!(length >= 2) || at + 2 + length > bytes.length) bad();
    let end = at + 2 + length;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      size = { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    if (marker === 0xda) {                                  // a scan: the coded picture follows its header
      scanned = true;
      while (end < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0 && !(bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7) && bytes[end + 1] !== 0xff)) end++;
    }
    const app = marker >= 0xe0 && marker <= 0xef;
    const drawing =
      (marker === 0xe0 && ascii(bytes, at + 4, 4) === 'JFIF') ||
      (marker === 0xe2 && ascii(bytes, at + 4, 11) === 'ICC_PROFILE') ||
      (marker === 0xee && ascii(bytes, at + 4, 5) === 'Adobe');
    if (drawing || (!app && marker !== 0xfe)) keep.push(bytes.subarray(at, end));
    at = end;
  }
  return bad();
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT']);
function png(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep = [bytes.subarray(0, 8)];
  let at = 8, size = null;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at), type = ascii(bytes, at + 4, 4), end = at + 12 + length;
    if (end > bytes.length) bad();
    if (type === 'IHDR') size = { width: view.getUint32(at + 8), height: view.getUint32(at + 12) };
    if (PNG_KEEP.has(type)) keep.push(bytes.subarray(at, end));
    if (type === 'IEND') return size ? { bytes: join(keep), ...size } : bad();
    at = end;
  }
  return bad();
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP']);
function webp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep = [];
  let at = 12, size = null;
  const limit = Math.min(bytes.length, 8 + view.getUint32(4, true));
  while (at + 8 <= limit) {
    const type = ascii(bytes, at, 4), length = view.getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    if (at + 8 + length > limit) bad();
    if (type === 'ANIM' || type === 'ANMF') bad('Choose a still photo, not an animation.');
    if (WEBP_KEEP.has(type)) {
      const chunk = bytes.slice(at, end);
      const d = at + 8;
      if (type === 'VP8X') {
        chunk[8] &= ~0x0c;                                  // no EXIF, no XMP: the flags say so too
        size = { width: 1 + (bytes[d + 4] | (bytes[d + 5] << 8) | (bytes[d + 6] << 16)), height: 1 + (bytes[d + 7] | (bytes[d + 8] << 8) | (bytes[d + 9] << 16)) };
      } else if (type === 'VP8 ' && !size) size = { width: view.getUint16(d + 6, true) & 0x3fff, height: view.getUint16(d + 8, true) & 0x3fff };
      else if (type === 'VP8L' && !size) {
        const bits = view.getUint32(d + 1, true);
        size = { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
      }
      keep.push(chunk);
    }
    at = end;
  }
  if (!size || !keep.length) bad();
  const body = join(keep), head = new Uint8Array(12);
  head.set(bytes.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return { bytes: join([head, body]), ...size };
}

/**
 * PH1, PH2: the picture alone, its true type and its size in pixels. Throws when it is not a photo.
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {{ bytes: Uint8Array<ArrayBuffer>, width: number, height: number, type: string }}
 */
export function cleanPhoto(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > PHOTO_BYTES) throw new DomainError('Choose a photo no larger than 2 MB.', 413);
  let type, out;
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) [type, out] = ['image/jpeg', jpeg(bytes)];
    else if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') [type, out] = ['image/png', png(bytes)];
    else if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') [type, out] = ['image/webp', webp(bytes)];
    else bad();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    bad();
  }
  if (!out.width || !out.height || out.width > PHOTO_SIDE || out.height > PHOTO_SIDE)
    bad(`Choose a photo no more than ${PHOTO_SIDE} pixels on a side.`);
  return { ...out, type };
}

/** PH3, PH4: the record a post keeps. `asset` comes from the server's own file table. */
export function photoForPost(state, asset, alt, userId) {
  if (!isPostPhoto(asset) || asset.uploaderId !== userId) throw new DomainError('Add the photo again, then post.');
  if ((state.updates ?? []).some((u) => u.photo?.assetId === asset.id)) throw new DomainError('That photo is already on a post.');
  const words = alt === undefined || alt === null ? '' : alt;
  if (typeof words !== 'string' || words.length > PHOTO_ALT) throw new DomainError(`Describe the photo in up to ${PHOTO_ALT} characters.`);
  return { assetId: asset.id, alt: words.trim() };
}
/** What a reader is told about a photo: never the file's own id. */
export const photoView = (photo) => (photo ? { alt: photo.alt ?? '' } : undefined);
