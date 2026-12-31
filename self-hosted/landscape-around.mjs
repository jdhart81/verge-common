#!/usr/bin/env node
// Gathers what is already in a landscape (lib/landscape-around.mjs) and keeps it beside its plan.
// Invariants (tests/landscape-around.test.mjs):
//  AG1 one landscape at a time, in a worker with its own memory limit and a deadline, and one question
//      at a time to iNaturalist, at most one a second;
//  AG2 a file is written whole or not at all, in <valley-plans>/around/, and never touches a plan;
//  AG3 a file with something missing is gathered again after `soon`, a whole one after `later`. The old
//      file serves until a new one is there, and a new one with less in it never replaces it;
//  AG4 trouble here never stops a page: the landscape is shown without what is missing.
// By hand:  node self-hosted/landscape-around.mjs <plan.json> <out.json>
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { GROUPS, PAGE, PAGES, aroundFits, aroundFrom, coverGrid, coverQuery, lakesAround, lifeQuery, shapeQueries, streamsAround } from '../lib/landscape-around.mjs';
import { squares } from '../lib/valley-maker.mjs';
import { cleanPlan } from '../lib/valley-plan.mjs';
import { pngData } from './valley-png.mjs';
import { listPlans } from './valley-plans.mjs';

export const AROUND = Symbol.for('vergecommon.landscape-around');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** The colours of the ground today: nothing, trees, shrubs, grass, farmed, built, water, bare. */
const PALETTE = Uint8Array.from([0, 0, 0, 62, 112, 66, 150, 163, 104, 205, 210, 150, 226, 208, 140, 206, 196, 186, 86, 143, 178, 196, 190, 176]);

/** AR2: the answers that came; those that did not are left out. */
export async function gather(plan, { fetchImpl = fetch, pause = 1100, tries = 3 } = {}) {
  const get = async (url, read) => {
    for (let turn = 1; ; turn++) try {
      const r = await fetchImpl(url, { signal: AbortSignal.timeout(90_000), redirect: 'error', headers: { 'user-agent': 'VergeCommon (https://vergecommon.com)' } });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const body = Buffer.from(await r.arrayBuffer());
      if (body.length > 40_000_000) throw new Error('too large');
      return read(body);
    } catch (e) { if (turn >= tries) throw e; await wait(pause * 2 * turn); }
  };
  const json = (b) => { const v = JSON.parse(b.toString('utf8')); if (v.error) throw new Error('refused'); return v; };
  const pages = async (query) => { const out = []; for (;;) { const p = await get(query(out.length), json); if (!Array.isArray(p.features)) throw new Error('no shapes'); out.push(p); if (p.features.length < PAGE) return out; if (out.length >= PAGES) return out; } };
  const { nx, ny, bytes } = coverGrid(plan.box);
  const grid = (b) => { if (b.length < bytes) throw new Error('short'); return Int16Array.from({ length: nx * ny }, (_, i) => b.readInt16LE(i * 2)); };
  const found = {}, trouble = [];
  const put = (id, work) => async () => { try { found[id] = await work(); } catch (e) { trouble.push(`${id}: ${e.message}`); } };
  const byShape = Object.entries(shapeQueries(plan.box)).map(([id, q]) => put(id, () => pages(q)));
  const todo = [...byShape, put('lakes', async () => { const seen = new Map(); for (const b of squares(plan.box)) for (const page of await pages((p) => lakesAround(b, p))) for (const f of page.features) seen.set(JSON.stringify(f.geometry), f); return [{ features: [...seen.values()] }]; }), put('streams', async () => { const out = []; for (const b of squares(plan.box)) out.push(...(await pages((p) => streamsAround(b, p)))); return out; }), put('now', () => get(coverQuery(plan.box, 'now'), grid)), put('natural', () => get(coverQuery(plan.box, 'natural'), grid))];
  const life = async () => { found.life = {}; for (const g of GROUPS) { try { const a = await get(lifeQuery(plan.box, g.taxa), json); if (Number.isInteger(a.total_results) && Array.isArray(a.results)) found.life[g.id] = a; } catch (e) { trouble.push(`${g.id}: ${e.message}`); } await wait(pause); } };   // AG1
  await Promise.all([life(), ...Array.from({ length: 3 }, async () => { for (let next; (next = todo.shift());) await next(); })]);
  return { found, trouble };
}
/** The file as it is kept: the cover as a small picture, half as fine as it was counted. */
export function packAround(plan, found, now = Date.now()) {
  const file = aroundFrom(plan, found, now);
  if (!file.cover) return file;
  const { nx, ny, cells, ...rest } = file.cover, w = Math.ceil(nx / 2), h = Math.ceil(ny / 2), small = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) small[y * w + x] = cells[Math.min(ny - 1, y * 2) * nx + Math.min(nx - 1, x * 2)];
  return { ...file, cover: { ...rest, picture: pngData(w, h, small, PALETTE) } };
}
/** AG1: one landscape in a worker of its own. */
export function gatherInWorker(plan, { deadline = 15 * 60_000, workerUrl = new URL('./landscape-around-worker.mjs', import.meta.url) } = {}) {
  return new Promise((ok, no) => {
    const w = new Worker(workerUrl, { workerData: { plan }, resourceLimits: { maxOldGenerationSizeMb: 420 } });
    const end = (f, v) => { clearTimeout(timer); w.removeAllListeners(); w.on('error', () => {}); void w.terminate(); f(v); };
    const timer = setTimeout(() => end(no, new Error('took too long')), deadline);
    w.once('message', (m) => (m.file ? end(ok, m.file) : end(no, new Error(m.error)))); w.once('error', (e) => end(no, e)); w.once('exit', () => end(no, new Error('stopped')));
  });
}
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
export function createAround({ root, plans, work = gatherInWorker, soon = 24 * 3_600_000, later = 180 * 86_400_000, now = Date.now, room = async () => true, list = () => listPlans(root) }) {
  const folder = resolve(root, 'around'), first = [], tried = new Map(); let busy = false;
  const path = (slug) => resolve(folder, `${slug}.json`);
  const read = async (slug) => { try { return { file: JSON.parse(await readFile(path(slug), 'utf8')), at: (await stat(path(slug))).mtimeMs }; } catch { return null; } };
  const due = (had, slug) => now() - Math.max(had?.at ?? 0, tried.get(slug) ?? 0) >= (had && !had.file.missing?.length ? later : tried.has(slug) || had ? soon : 0);
  return {
    /** The file of a plan, or null. A plan without one goes to the front of the line. */
    async get(slug) {
      if (!SLUG.test(slug ?? '')) return null;
      const plan = await plans.get(slug), had = plan && (await read(slug));
      if (had && aroundFits(had.file, plan)) return had.file;
      if (plan && !first.includes(slug) && first.length < 20) first.push(slug);
      return null;
    },
    /** Gathers for one landscape, if any is due. Asked for ones come first. */
    async tick() {
      if (busy || !(await room())) return null;
      busy = true;
      try {
        for (const slug of [...first.splice(0), ...(await list())]) {
          const plan = await plans.get(slug);
          if (!plan) continue;
          const had = await read(slug), fits = had && aroundFits(had.file, plan) ? had : null;
          if (!due(fits, slug)) continue;
          tried.set(slug, now());
          try {
            const file = await work(plan);
            if (fits && file.missing.length > fits.file.missing.length) return slug;                     // AG3
            await mkdir(folder, { recursive: true, mode: 0o700 });
            const temp = resolve(folder, `.${randomUUID()}.tmp`);
            await writeFile(temp, JSON.stringify(file), { mode: 0o600, flag: 'wx' }); await rename(temp, path(slug));   // AG2
          } catch (e) { console.error('A landscape could not be gathered:', e?.message); }
          return slug;
        }
        return null;
      } finally { busy = false; }
    },
  };
}
export const registerAround = (around) => { globalThis[AROUND] = around; return around; };
export function gatherAhead(around, every = 20_000) { return setInterval(() => void around.tick().catch(() => console.error('Landscapes could not be gathered')), every).unref(); }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = cleanPlan(JSON.parse(readFileSync(process.argv[2], 'utf8'))), began = Date.now(), { found, trouble } = await gather(plan), file = packAround(plan, found);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(file));
  console.log(`${plan.title}: ${((Date.now() - began) / 1000).toFixed(0)} s, ${JSON.stringify(file).length} bytes, missing: ${file.missing.join(', ') || 'nothing'}`, trouble);
}
