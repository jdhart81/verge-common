// The aerial photo of the place a person looks at closely in the valley (FD5, docs/FRONT_DOOR.md).
// Invariants (tests in tests/valley-door.test.mjs):
//  PH1 only whole tiles are asked for, from the one address the land map already uses. No outline,
//      name or exact spot is sent: the US Geological Survey sees which tiles were wanted;
//  PH2 at most `most` tiles for one look, taking a coarser level rather than more of them;
//  PH3 a tile that does not come leaves the plan's own picture: with too many missing there is no photo.
import map from '../content/land-map.json' with { type: 'json' };
export const PHOTO_CREDIT = map.photoCredit;
export const PHOTO_NOTICE = 'Up close, aerial photos come from the US Geological Survey. It sees your internet address and the area you view.';
const across = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const down = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z; };

/** PH1, PH2: the tiles that cover a box (west, south, east, north), and where each goes in a square picture. */
export function photoTiles([w, s, e, n], width, { most = 49, zoom = map.photoZoom } = {}) {
  for (let z = zoom; z >= 8; z--) {
    const x0 = across(w, z), x1 = across(e, z), y0 = down(n, z), y1 = down(s, z), out = [];
    if ((Math.floor(x1) - Math.floor(x0) + 1) * (Math.floor(y1) - Math.floor(y0) + 1) > most) continue;
    const kx = width / (x1 - x0), ky = width / (y1 - y0);
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++)
      out.push({ url: map.photoTiles.replace('{z}', z).replace('{y}', y).replace('{x}', x), x: (x - x0) * kx, y: (y - y0) * ky, w: kx, h: ky });
    return out;
  }
  return [];
}
/** The photo as a canvas. Runs in a browser. */
export async function aerialPhoto(box, width) {
  const tiles = photoTiles(box, width), canvas = Object.assign(document.createElement('canvas'), { width, height: width }), g = canvas.getContext('2d');
  const came = await Promise.all(tiles.map((t) => new Promise((ok) => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer';
    i.onload = () => { g.drawImage(i, t.x, t.y, t.w + 1, t.h + 1); ok(true); }; i.onerror = () => ok(false); i.src = t.url;
  })));
  if (!tiles.length || came.filter(Boolean).length < tiles.length * 0.9) throw new Error('photo');
  return canvas;
}
