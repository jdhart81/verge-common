// Landscapes drawn ahead of time for the whole country (docs/READY_LANDSCAPES.md). Invariants
// (tests in tests/ready-landscapes.test.mjs):
//  RL1 a ready landscape comes from the same public maps, the same engine and the same rules as one
//      somebody asks for (scripts/us-map). It is a living plan and says so: nobody has reviewed it;
//  RL2 they lie in <valley-plans>/ready/: one <slug>.json.gz each, and index.json with their boxes.
//      A server without that folder behaves as before;
//  RL3 a place inside a ready landscape is answered at once, with no outside service asked, no
//      waiting line and no count against the day's drawings;
//  RL4 a ready landscape never takes the place of a plan the server already has, so nobody's pick
//      is put on hold. It is copied out the first time somebody looks there;
//  WM6 landscapes outside the United States lie there too, under codes of thirteen digits;
//  RL5 a file that is missing, broken or not what its name says is passed over, and the place is
//      drawn the old way.
import { lstat, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { PLAN_BYTES, cleanPlan, planHolds } from '../lib/valley-plan.mjs';

const unzip = promisify(gunzip), CODE = /^\d{10}(?:\d{2,3})?$/;
export const readyRoot = (root) => resolve(root, 'ready');

export function readyLandscapes(root, { recheck = 60_000, now = Date.now } = {}) {
  const folder = readyRoot(root), path = resolve(folder, 'index.json');
  let mark = '', seen = -Infinity, list = [];
  /** The index, read again only when its file changes. */
  async function index() {
    if (now() - seen < recheck) return list;
    seen = now();
    try {
      const info = await stat(path), next = `${info.mtimeMs}/${info.size}`;
      if (next !== mark) {
        const rows = JSON.parse(await readFile(path, 'utf8'));
        list = (Array.isArray(rows) ? rows : []).filter((r) => Array.isArray(r) && r.length === 5 && CODE.test(r[0]) && r.slice(1).every(Number.isFinite));
        mark = next;
      }
    } catch { list = []; mark = ''; }
    return list;
  }
  async function open(code) {
    const body = await unzip(await readFile(resolve(folder, `living-${code}.json.gz`)), { maxOutputLength: PLAN_BYTES }), plan = cleanPlan(JSON.parse(body.toString('utf8')));
    if (!plan.living || plan.slug !== `living-${code}`) throw new Error('not what its name says');
    return plan;
  }
  return {
    /** The ready landscape that holds a place, or null. Nothing is copied. */
    async holding([lon, lat]) {
      for (const [code, w, s, e, n] of await index()) {
        if (lon < w || lon > e || lat < s || lat > n) continue;
        try { const plan = await open(code); if (planHolds(plan, [lon, lat])) return plan; } catch { /* RL5 */ }
      }
      return null;
    },
    /** RL3 @returns {Promise<string | null>} the slug of a landscape that holds the place, now on the server. */
    async find([lon, lat]) {
      for (const [code, w, s, e, n] of await index()) {
        if (lon < w || lon > e || lat < s || lat > n) continue;
        try {
          const plan = await open(code), to = resolve(root, `${plan.slug}.json`);
          if (!planHolds(plan, [lon, lat])) continue;
          if (!(await lstat(to).then(() => true, () => false))) {                   // RL4
            await mkdir(root, { recursive: true, mode: 0o700 });
            const temp = resolve(root, `.${randomUUID()}.tmp`);
            await writeFile(temp, JSON.stringify(plan), { mode: 0o600, flag: 'wx' });
            await rename(temp, to);
          }
          return plan.slug;
        } catch { /* RL5 */ }
      }
      return null;
    },
  };
}
