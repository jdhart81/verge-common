// Draws living valleys one at a time beside the web process (docs/LIVING_VALLEY.md). Invariants
// (tests in tests/valley-drawing.test.mjs):
//  VD1 one drawing at a time, in a worker thread with its own memory limit and a deadline; at most
//      `waiting` more wait their turn. A drawing never holds up a page;
//  VD2 a place is drawn once. What came of it is kept in <valley-plans>/places.json, so a restart
//      loses at most the drawing it interrupted, which starts again when somebody next looks;
//  VD3 a drawing that failed says why in plain words. When the public maps were quiet it may be
//      tried again after `rest`, and until then the answer says `again`; a place that cannot be drawn stays so until another is chosen;
//  VD5 the whole country can be asked for, so a server draws at most `daily` places a day that
//      people asked for, and none while `room` says the disk is short. Nobody is stuck by that: the
//      page's map works without a drawing (AN2 in docs/FRONT_DOOR.md);
//  RL3 a place that was drawn ahead of time (self-hosted/ready-landscapes.mjs) is answered from that;
//  WM6 where nothing can be drawn on request, a ready landscape is the only answer. Without one the
//      place says so, and nothing is kept, so a landscape that comes later is found;
//  VD4 a plan is put in place only after it passed the same check as any other (cleanPlan), and only
//      under a name that starts with "living-", so it can never replace a reviewed one.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { OUTSIDE, canDraw } from '../lib/valley-maker.mjs';
import { cleanPlan } from '../lib/valley-plan.mjs';
import { readyLandscapes } from './ready-landscapes.mjs';

export const VALLEY_DRAWING = Symbol.for('vergecommon.valley-drawing');
export const BUSY = 'Many landscapes are being drawn right now. Yours will get its turn.';
const TROUBLE = 'The drawing stopped before it was done. Try again in a few minutes.';

/** One drawing in a worker of its own. */
export function drawInWorker(place, { answers, deadline = 25 * 60_000, workerUrl = new URL('./valley-drawing-worker.mjs', import.meta.url) } = {}) {
  return new Promise((ok, no) => {
    const w = new Worker(workerUrl, { workerData: { place, answers }, resourceLimits: { maxOldGenerationSizeMb: 420 } });
    const end = (f, v) => { clearTimeout(timer); w.removeAllListeners(); w.on('error', () => {}); void w.terminate(); f(v); };
    const timer = setTimeout(() => end(no, Object.assign(new Error(TROUBLE), { status: 503 })), deadline);
    w.once('message', (m) => (m.plan ? end(ok, m.plan) : end(no, Object.assign(new Error(m.error), { status: m.status }))));
    w.once('error', () => end(no, Object.assign(new Error(TROUBLE), { status: 503 })));
    w.once('exit', () => end(no, Object.assign(new Error(TROUBLE), { status: 503 })));
  });
}

export function createValleyDrawing({ root, draw = (place) => drawInWorker(place, { answers: resolve(root, 'answers') }), waiting = 6, rest = 3 * 60_000, now = Date.now, daily = 200, room = async () => true, ready = readyLandscapes(root) }) {
  const file = resolve(root, 'places.json'), queue = [];
  let places = null, current = null, saving = Promise.resolve(), closed = false, started = [];
  const keyOf = (place) => place.join(',');
  const put = async (path, text) => { await mkdir(root, { recursive: true, mode: 0o700 }); const temp = resolve(root, `.${randomUUID()}.tmp`); await writeFile(temp, text, { mode: 0o600, flag: 'wx' }); await rename(temp, path); };
  const read = async () => (places ??= await readFile(file, 'utf8').then(JSON.parse, () => ({})));
  const remember = async (key, what) => { (await read())[key] = what; saving = saving.then(() => put(file, JSON.stringify(places))).catch(() => console.error('A valley drawing could not be saved')); await saving; };
  async function next() {
    if (current || closed || !queue.length) return;
    current = queue.shift();
    const { key, place } = current;
    try {
      const plan = cleanPlan(await draw(place));
      if (!plan.living) throw new Error('not a living plan');
      await put(resolve(root, `${plan.slug}.json`), JSON.stringify(plan));
      await remember(key, { slug: plan.slug, at: now() });
    } catch (e) {
      const known = Number.isInteger(e?.status);
      if (!known) console.error('A valley could not be drawn:', e?.message);
      await remember(key, { failed: known ? e.message : TROUBLE, again: e?.status !== 409, at: now() });
    }
    current = null;
    void next();
  }
  return {
    /** What there is for a place. With `start`, a place not drawn yet is put in line. */
    async look(place, { start = false, ahead = false } = {}) {
      const key = keyOf(place), had = (await read())[key];
      if (current?.key === key || queue.some((q) => q.key === key)) return { state: 'drawing' };
      if (had?.slug) return { state: 'ready', slug: had.slug };
      if (start) {                                                               // RL3
        const slug = await ready.find(place);
        if (slug) { await remember(key, { slug, at: now() }); return { state: 'ready', slug }; }
        if (!canDraw(place)) return { state: 'failed', why: OUTSIDE, outside: true };   // WM6
        if (current?.key === key || queue.some((q) => q.key === key)) return { state: 'drawing' };
      }
      if (had?.failed && !(had.again && now() - had.at >= rest)) return { state: 'failed', why: had.failed, again: !!had.again };
      if (!start) return canDraw(place) ? { state: 'waiting' } : { state: 'failed', why: OUTSIDE, outside: true };
      if (queue.length >= waiting) return { state: 'failed', why: BUSY, again: true };
      if (!ahead) {
        started = started.filter((t) => now() - t < 86_400_000);                   // VD5
        if (started.length >= daily || !(await room())) return { state: 'failed', why: BUSY, again: true };
        if (current?.key === key || queue.some((q) => q.key === key)) return { state: 'drawing' };
        started.push(now());
      }
      queue.push({ key, place });
      void next();
      return { state: 'drawing' };
    },
    close() { closed = true; queue.length = 0; },
  };
}
export const registerValleyDrawing = (drawing) => { globalThis[VALLEY_DRAWING] = drawing; return drawing; };
