// Draws each co-op's valley before anyone asks (docs/LIVING_VALLEY.md). Invariants (tests in
// tests/valley-ahead.test.mjs):
//  AV1 a co-op whose region names a town that can be drawn (TW1), or whose steward chose a place,
//      has its valley put in line within about a minute, however the co-op was made: on the
//      website, in a phone app, or years ago;
//  AV2 not for an archived co-op, nor one with a reviewed plan on this server (VP2);
//  AV3 it only looks. Nothing is written to a co-op's record;
//  AV4 maps that did not answer are asked again after `hold`, then twice as long each time up to `most`, and a failure here
//      never stops the server;
//  AV5 only where the host asked for it (VERGE_VALLEYS_AHEAD=all) every other town is drawn too, one at a
//      time and only when no co-op is waiting, so that whoever types their town sees it at once. It
//      stops while the disk is short. A town the public maps were quiet about is asked for again later
//      (AV4); one that cannot be drawn is left.
import { planSlug } from '../lib/valley-plan.mjs';
import { askPlace } from '../lib/valley-maker.mjs';
import { valleyPlaceOf } from '../lib/valley-towns.mjs';

const canDraw = (place) => { try { askPlace(place); return true; } catch { return false; } };
export function createValleyAhead({ db, drawings, plans, hold = 4 * 60_000, most = 60 * 60_000, now = Date.now, towns = [], room = async () => true }) {
  const todo = new Map(), left = towns.map((place) => ({ place, after: 0, tries: 0 })); let since = 0;
  const read = db.prepare("SELECT region, updated_at, json_extract(state_json,'$.design') AS design, json_extract(state_json,'$.livingValley') AS living FROM workspaces WHERE visibility != 'archived' AND updated_at >= ? ORDER BY updated_at");
  return {
    async tick() {
      for (const row of read.all(since)) {
        since = Math.max(since, Number(row.updated_at));
        const slug = planSlug(JSON.parse(row.design ?? 'null') ?? undefined);
        if (slug && (await plans.get(slug))) continue;
        const at = valleyPlaceOf({ region: row.region, livingValley: JSON.parse(row.living ?? 'null') ?? undefined });
        if (at && canDraw(at.place) && !todo.has(at.place.join())) todo.set(at.place.join(), { place: at.place, after: 0, tries: 0 });
      }
      for (const [key, one] of todo) {
        if (one.after > now()) continue;
        const { state } = await drawings.look(one.place, { start: true, ahead: true });
        if (state === 'ready') todo.delete(key);
        else if (state === 'failed') one.after = now() + Math.min(most, hold * 2 ** one.tries++);
      }
      // AV5
      while (!todo.size && left.length && (await room())) {
        const i = left.findIndex((t) => t.after <= now());
        if (i < 0) break;
        const [one] = left.splice(i, 1), { state, again } = await drawings.look(one.place, { start: true, ahead: true });
        if (state === 'drawing') { left.unshift(one); break; }
        if (state === 'failed' && again) left.push({ ...one, after: now() + Math.min(24 * 60 * 60_000, hold * 4 ** one.tries), tries: one.tries + 1 });
      }
      return todo.size;
    },
  };
}
export function drawAhead(options, every = 60_000) {
  const ahead = createValleyAhead(options); let busy = false;
  const go = () => { if (busy) return; busy = true; void ahead.tick().catch(() => console.error('Valleys could not be drawn ahead')).finally(() => { busy = false; }); };
  setTimeout(go, 5000).unref();
  return setInterval(go, every).unref();
}
