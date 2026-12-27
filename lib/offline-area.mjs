// "Save this area": how many map tiles an area takes. The phones do the saving with MapLibre's own
// downloader; this file holds the rule they share, and tests/land-marks.test.mjs writes the
// answers they are tested against (ios/CoreTests/Fixtures/land-marks.json). Invariants:
//  OA1 a saved area is one the person chose, on their screen, with a press. Nothing is saved ahead;
//  OA2 one area is at most `maxTiles` tiles over both maps and `maxBytes` bytes. OpenFreeMap allows
//      3,000 tiles and 50 MB for each download a person starts (openfreemap.org/tos, December 2026);
//  OA3 outside the Survey's photos only the street map is saved.
import content from '../content/land-map.json' with { type: 'json' };
import { surveyCovers } from './coverage.mjs';

const column = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const row = (lat, z) => { const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
/** Tiles that touch a box [west, south, east, north], over whole zoom levels. */
export function tileCount([west, south, east, north], from, to) {
  let n = 0;
  for (let z = from; z <= to; z += 1) n += (column(east, z) - column(west, z) + 1) * (row(south, z) - row(north, z) + 1);
  return n;
}
/** What saving this box takes, and whether it is allowed. */
export function areaPlan(box) {
  const o = content.offline;
  const photo = surveyCovers([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
  const tiles = tileCount(box, o.streetMinZoom, o.streetMaxZoom) + (photo ? tileCount(box, o.photoMinZoom, o.photoMaxZoom) : 0);
  return { photo, tiles, allowed: box[0] < box[2] && box[1] < box[3] && tiles <= o.maxTiles };
}
