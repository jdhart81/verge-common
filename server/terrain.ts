// The network side of slope and water for one piece of land (lib/land-terrain.mjs, LT1 to LT7).
import { linesFromElevation } from '@viridis/dfm-core';
import { terrainOf, terrainPlan } from '@/lib/land-terrain.mjs';
import { pngPixels } from '@/lib/png-pixels.mjs';
import { gridFromTiles, TILE_SIZE } from '@/lib/public-elevation.mjs';
import { mapFor } from '@/server/social';
import { DomainError } from '@/server/workspaces';

const QUIET = 'The public elevation map did not answer. Try again later.';
const TILE_BYTES = 400_000, KEEP = 200, EACH = 20, WINDOW = 10 * 60_000;
type Answer = ReturnType<typeof terrainOf>;
const kept = new Map<string, Answer>();
const asked = new Map<string, number[]>();

async function tile(url: string) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' }).catch(() => null);
  if (!answer?.ok) throw new DomainError(QUIET, 503);
  const bytes = new Uint8Array(await answer.arrayBuffer());
  if (bytes.length > TILE_BYTES) throw new DomainError(QUIET, 503);
  return pngPixels(bytes, TILE_SIZE).catch(() => { throw new DomainError(QUIET, 503); });
}

/** LT7: only for land this person recorded, and only when they ask. */
export async function terrainFor(userId: string, landId: string) {
  const piece = (await mapFor(userId)).land.find((l: { id: string; who: string }) => l.id === landId && l.who === 'mine');
  if (!piece) throw new DomainError('That land is not on your map.', 404);
  const key = JSON.stringify(piece.ring), had = kept.get(key);
  if (had) return { landId, ...had };
  const now = Date.now(), recent = (asked.get(userId) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= EACH) throw new DomainError('That is a lot of land at once. Try again in a few minutes.', 429);
  for (const [id, times] of asked) if (times.every((t) => now - t >= WINDOW)) asked.delete(id);
  asked.set(userId, [...recent, now]);
  let plan: ReturnType<typeof terrainPlan>;
  try { plan = terrainPlan(piece.ring); } catch (e) { throw new DomainError((e as Error).message); }
  const decoded = new Map(await Promise.all(plan.tiles.map(async (t) => [`${t.z}/${t.x}/${t.y}`, await tile(t.url)] as const)));
  const answer = terrainOf(piece.ring, plan, gridFromTiles(plan, decoded), linesFromElevation);
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value!);
  kept.set(key, answer);
  return { landId, ...answer };
}
