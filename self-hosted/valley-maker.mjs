#!/usr/bin/env node
// Draws a living valley (lib/valley-maker.mjs, LM1 to LM7): asks the public maps, then has the
// engine draw it. On a developer's machine:  node self-hosted/valley-maker.mjs -72.59 44.52 out.json
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deriveSpine } from '@viridis/dfm-core';
import { pngPixels } from '../lib/png-pixels.mjs';
import { planFrame } from '../lib/valley-plan.mjs';
import { CREDIT, LIMITS, askPlace, corridorsOf, coverAt, groundPalette, groundPicture, heightGrid, heightPicture, heightTiles, lakesFrom, lakesQuery, mostly, planShapes, regionFrom, regionQuery, roomAt, samplePlaces, shedFrom, shedQuery, squares, streamLines, streamsQuery } from '../lib/valley-maker.mjs';
import { pngData } from './valley-png.mjs';

const QUIET = 'The public maps did not answer. Try again in a few minutes.';
const quiet = () => Object.assign(new Error(QUIET), { status: 503 });
async function ask(fetchImpl, url, bytes, read, kept) {
  const had = await kept?.get(url);
  if (had) try { return await read(had); } catch { /* asked again */ }
  for (let turn = 0; ; turn++) {
    try {
      const answer = await fetchImpl(url, { signal: AbortSignal.timeout(75_000), redirect: 'error' });
      if (!answer.ok) throw quiet();
      const body = new Uint8Array(await answer.arrayBuffer());
      if (body.length > bytes) throw quiet();
      const value = await read(body);
      await kept?.put(url, body);
      return value;
    } catch { if (turn >= 2) throw quiet(); await new Promise((r) => { setTimeout(r, 1500 * (turn + 1)); }); }
  }
}
const asJson = (body) => { const answer = JSON.parse(Buffer.from(body).toString('utf8')); if (answer.error) throw quiet(); return answer; };

/** One answer of a public map service, asked up to three times. */
export const askPublic = (url, { fetchImpl = fetch, bytes = 30_000_000, kept } = {}) => ask(fetchImpl, url, bytes, asJson, kept);
/** Does `work` for each of `list`, a few at a time. One that fails does not stop the others, so what did answer is kept for the next try. */
async function each(list, few, work) {
  const out = [], left = list.map((one, i) => [one, i]); let trouble = null;
  await Promise.all(Array.from({ length: few }, async () => { for (let next; (next = left.shift());) try { out[next[1]] = await work(next[0]); } catch (e) { trouble ??= e; if (e?.status !== 503) left.length = 0; } }));
  if (trouble) throw trouble;
  return out;
}
/** LM1, LM6: everything the drawing needs, from the public maps. `kept` holds answers from an earlier try (KA1). */
export async function askMaps(place, { fetchImpl = fetch, kept } = {}) {
  const at = askPlace(place), room = roomAt(at), get = (url, bytes, read = asJson) => ask(fetchImpl, url, bytes, read, kept);
  const shed = shedFrom(await get(shedQuery(at, 5), 12_000_000), 5, room) ?? shedFrom(await get(shedQuery(at, 6), 12_000_000), 6, room);
  if (!shed) throw Object.assign(new Error('That place drains straight to a very large lake or river, which is too large to draw as one landscape. A town on the nearest smaller river can be drawn.'), { status: 409 });
  const country = coverAt(at) ? { cover: coverAt(at) } : mostly(await each(samplePlaces(shed).length ? samplePlaces(shed) : [at], 4, async (one) => regionFrom(await get(regionQuery(one), 400_000)))); // LM8
  const pages = (await each(squares(shed.box), 3, async (box) => {
    const out = [];
    for (;;) {
      const page = await get(streamsQuery(box, out.length), 30_000_000);
      out.push(page);
      if ((page.features?.length ?? 0) < LIMITS.page) return out;
      if (out.length >= LIMITS.pages) throw Object.assign(new Error('That landscape has more streams than can be drawn at once.'), { status: 409 });
    }
  })).flat();
  const lakes = [];
  do lakes.push(await get(lakesQuery(shed.box, lakes.length), 30_000_000)); while (lakes.at(-1).features?.length === 500 && lakes.length < 4);
  const tiles = heightTiles(shed.box), pixels = new Map();
  await each(tiles.tiles, 6, async ({ key, url }) => { pixels.set(key, (await get(url, 400_000, (b) => pngPixels(b, 256))).data); });
  return { shed, pages, lakes, pixels, country };
}

/** LM2 to LM4, LM7, LM8: the drawing. Takes some seconds of work, so the server runs it in a worker. */
export function drawValley({ shed, pages, lakes = [], pixels, country = { cover: 'woods' } }) {
  const lines = streamLines(pages, shed), shapes = planShapes(shed, corridorsOf(lines, deriveSpine), lakesFrom(lakes)), frame = planFrame(shed.box);
  const size = (wide) => [wide, Math.max(2, Math.min(wide * 2, Math.round((wide * frame.height) / frame.width)))];
  const tiles = heightTiles(shed.box), [hx, hy] = size(400), [gx, gy] = size(1000);
  return {
    schema: 1, slug: `living-${shed.code}`, version: createHash('sha256').update(JSON.stringify([shed.box, shapes.corridor])).digest('hex').slice(0, 16), living: true, ...country,
    title: shed.title ?? `${shed.name} watershed`, place: shed.place ?? `the ${shed.name} watershed`, credit: shed.credit ? `${shed.credit}${country.region ? ' Ecoregion: RESOLVE 2017.' : ''}` : country.region ? `${CREDIT} Ecoregion from the US Environmental Protection Agency.` : CREDIT, acres: Math.round(shapes.m2 / 4046.8564224), box: shed.box, corridor: shapes.corridor, shed: shapes.shed,
    heights: pngData(hx, hy, heightPicture(heightGrid(shed.box, tiles, pixels, hx, hy))),
    ground: pngData(gx, gy, groundPicture(heightGrid(shed.box, tiles, pixels, gx, gy), gx, gy, shed.box, lines), groundPalette()),
    of: { hectares: Math.round(shed.hectares), lines: lines.length },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [lon, lat, out] = process.argv.slice(2), began = Date.now();
  const maps = await askMaps([Number(lon), Number(lat)]), asked = Date.now(), plan = drawValley(maps);
  if (out) writeFileSync(out, JSON.stringify(plan));
  console.log(`${plan.title}: ${plan.of.lines} stream lines, ${plan.acres} acres of path on ${plan.of.hectares} ha (${((plan.acres * 0.40468564) / plan.of.hectares * 100).toFixed(1)}%). Asked ${((asked - began) / 1000).toFixed(1)} s, drew ${((Date.now() - asked) / 1000).toFixed(1)} s, ${JSON.stringify(plan).length} bytes.`);
}
