// WM7 (docs/WORLD_MAP.md): the towns of other countries, read once when the server starts from
// <valley-plans>/ready/towns.json (scripts/world-map/read-towns.py). They are left where every copy of
// lib/valley-towns.mjs in this process finds them. Without the file, only towns of the United States are known.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MORE_TOWNS } from '../lib/valley-towns.mjs';
import { readyRoot } from './ready-landscapes.mjs';

/** A town abroad carries its province, so that two of one name can be told apart: "Sutton, Quebec, Canada". */
export function townRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => typeof r?.state === 'string' && Array.isArray(r.towns)).map(({ state, towns }) => ({
    state, short: state,        // a country has no two letters here: CA is California
    towns: towns.flatMap((text) => {
      const [called, province, lon, lat, size] = String(text).split('|'), place = [Number(lon), Number(lat)];
      if (!called || !place.every(Number.isFinite) || Math.abs(place[0]) > 180 || Math.abs(place[1]) > 90) return [];
      const name = province && province !== called ? `${called}, ${province}` : called;
      return [{ name, called, state, label: `${name}, ${state}`, place, size: Number(size) || 1 }];
    }),
  }));
}
export async function readWorldTowns(root) {
  try { const rows = townRows(JSON.parse(await readFile(resolve(readyRoot(root), 'towns.json'), 'utf8'))); globalThis[MORE_TOWNS] = rows; return rows.reduce((t, r) => t + r.towns.length, 0); }
  catch { return 0; }
}
