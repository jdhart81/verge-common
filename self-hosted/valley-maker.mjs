#!/usr/bin/env node
// Draws a living valley (lib/valley-maker.mjs, LM1 to LM7): asks the public maps, then has the
// engine draw it. On a developer's machine:  node self-hosted/valley-maker.mjs -72.59 44.52 out.json
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deriveSpine } from '@viridis/dfm-core';
import { pngPixels } from '../lib/png-pixels.mjs';
import { planFrame } from '../lib/valley-plan.mjs';
import { CREDIT, LIMITS, askPlace, corridorsOf, groundPalette, groundPicture, heightGrid, heightPicture, heightTiles, lakesFrom, lakesQuery, planShapes, shedFrom, shedQuery, streamLines, streamsQuery } from '../lib/valley-maker.mjs';
import { pngData } from './valley-png.mjs';

const QUIET = 'The public maps did not answer. Try again in a few minutes.';
const quiet = () => Object.assign(new Error(QUIET), { status: 503 });
async function ask(fetchImpl, url, bytes, read) {
  for (let turn = 0; ; turn++) {
    try {
      const answer = await fetchImpl(url, { signal: AbortSignal.timeout(45_000), redirect: 'error' });
      if (!answer.ok) throw quiet();
      const body = new Uint8Array(await answer.arrayBuffer());
      if (body.length > bytes) throw quiet();
      return await read(body);
    } catch { if (turn >= 2) throw quiet(); await new Promise((r) => { setTimeout(r, 1500 * (turn + 1)); }); }
  }
}
const asJson = (body) => { const answer = JSON.parse(Buffer.from(body).toString('utf8')); if (answer.error) throw quiet(); return answer; };

/** LM1, LM6: everything the drawing needs, from the public maps. */
export async function askMaps(place, { fetchImpl = fetch } = {}) {
  const at = askPlace(place);
  const shed = shedFrom(await ask(fetchImpl, shedQuery(at, 5), 12_000_000, asJson), 5) ?? shedFrom(await ask(fetchImpl, shedQuery(at, 6), 12_000_000, asJson), 6);
  if (!shed) throw Object.assign(new Error('That place drains straight to a very large lake or river, which is too large to draw as one valley. Pick a town up the nearest smaller river.'), { status: 409 });
  const pages = [];
  for (;;) {
    const page = await ask(fetchImpl, streamsQuery(shed.box, pages.length), 30_000_000, asJson);
    pages.push(page);
    if ((page.features?.length ?? 0) < LIMITS.page) break;
    if (pages.length >= LIMITS.pages) throw Object.assign(new Error('That valley has more streams than can be drawn at once.'), { status: 409 });
  }
  const lakes = [];
  do lakes.push(await ask(fetchImpl, lakesQuery(shed.box, lakes.length), 30_000_000, asJson)); while (lakes.at(-1).features?.length === 500 && lakes.length < 4);
  const tiles = heightTiles(shed.box), pixels = new Map();
  for (let i = 0; i < tiles.tiles.length; i += 6) await Promise.all(tiles.tiles.slice(i, i + 6).map(async ({ key, url }) => pixels.set(key, (await ask(fetchImpl, url, 400_000, (b) => pngPixels(b, 256))).data)));
  return { shed, pages, lakes, pixels };
}

/** LM2 to LM4, LM7: the drawing. Takes some seconds of work, so the server runs it in a worker. */
export function drawValley({ shed, pages, lakes = [], pixels }) {
  const lines = streamLines(pages, shed), shapes = planShapes(shed, corridorsOf(lines, deriveSpine), lakesFrom(lakes)), frame = planFrame(shed.box);
  const size = (wide) => [wide, Math.max(2, Math.min(wide * 2, Math.round((wide * frame.height) / frame.width)))];
  const tiles = heightTiles(shed.box), [hx, hy] = size(400), [gx, gy] = size(1000);
  return {
    schema: 1, slug: `living-${shed.code}`, version: createHash('sha256').update(JSON.stringify([shed.box, shapes.corridor])).digest('hex').slice(0, 16), living: true,
    title: `${shed.name} watershed`, place: `the ${shed.name} watershed`, credit: CREDIT, acres: Math.round(shapes.m2 / 4046.8564224), box: shed.box, corridor: shapes.corridor, shed: shapes.shed,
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
