// Answers where a landscape's water goes (docs/TO_THE_SEA.md), from <valley-plans>/ready/water.json.
// It is asked with a landscape's name alone, never with a place (TS2). Without the file there is no
// answer, and the page does not offer it.
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { downToSea } from '../lib/to-the-sea.mjs';
import { townsNear } from '../lib/valley-towns.mjs';
import '../lib/us-towns.mjs';
import { readyRoot } from './ready-landscapes.mjs';

export const SEA_PATH = '/api/valley/to-sea';
/** The larger towns close to the way, in its order. */
export function townsAlong(line, near = townsNear, most = 8) {
  const step = Math.max(1, Math.ceil(line.length / 40)), found = new Map();
  line.forEach((p, i) => { if (i % step && i !== line.length - 1) return; const best = near(p, { most: 6, within: 0.07 }).sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0]; if (best && !found.has(best.label)) found.set(best.label, best); });
  const all = [...found.values()], every = Math.max(1, all.length / most);
  return all.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every)).slice(0, most).map((t) => t.label);
}
export function createToTheSea({ root, plans, ready }) {
  const path = resolve(readyRoot(root), 'water.json'); let mark = '', water = null;
  async function file() {
    const info = await stat(path), next = `${info.mtimeMs}/${info.size}`;
    if (next !== mark) { water = JSON.parse(await readFile(path, 'utf8')); mark = next; }
    return water;
  }
  return {
    async find(slug) {
      try {
        const all = await file();
        let code = /^living-(\d{10}|\d{12})$/.exec(slug ?? '')?.[1];
        if (!code) { // a reviewed plan: the ready landscape at its middle
          const plan = await plans.get(slug);
          if (!plan) return null;
          const held = await ready.holding([(plan.box[0] + plan.box[2]) / 2, (plan.box[1] + plan.box[3]) / 2]);
          code = held?.slug.slice(7);
        }
        const way = code ? downToSea(all, code) : null;
        return way && { ...way, towns: townsAlong(way.line) };
      } catch { return null; }
    },
  };
}
