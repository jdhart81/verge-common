#!/usr/bin/env node
// Draws every landscape of one region ahead of time (docs/READY_LANDSCAPES.md, RL1 and RL2) from
// what read-region.py read. Same rules and same engine as a drawing somebody asks for.
//
//   node scripts/us-map/draw-region.mjs <in.ndjson.gz> <out folder> <tiles folder> <ecoregions.json, or - for scripts/world-map> [jobs]
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createGunzip, gzipSync } from 'node:zlib';
import { pngPixels } from '../../lib/png-pixels.mjs';
import { coverAt, heightTiles, mostly, regionFrom, roomAt, samplePlaces, shedFrom, worldShed } from '../../lib/valley-maker.mjs';
import { cleanPlan } from '../../lib/valley-plan.mjs';
import { drawValley } from '../../self-hosted/valley-maker.mjs';

const there = (path) => stat(path).then(() => true, () => false);
async function tile(folder, url) {
  const path = resolve(folder, url.split('/').slice(-3).join('-'));
  if (await there(path)) return readFile(path);
  for (let turn = 0; ; turn++) {
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!answer.ok) throw new Error(`height tile ${answer.status}`);
      const body = Buffer.from(await answer.arrayBuffer()), temp = `${path}.${process.pid}.${Math.random()}`;
      await writeFile(temp, body); await rename(temp, path);
      return body;
    } catch (e) { if (turn >= 4) throw e; await new Promise((r) => { setTimeout(r, 1000 * 2 ** turn); }); }
  }
}
/** The middle of a watershed's box decides which local rules hold there, as the asked-for place does for a live drawing. */
const middle = ([w, s, e, n]) => [(w + e) / 2, (s + n) / 2].map((v) => Math.round(v * 100) / 100);
export async function drawOne(unit, { tiles, regions }) {
  if (unit.world) { const shed = worldShed(unit); return shed && cleanPlan(drawValley({ shed, pages: unit.pages, lakes: unit.lakes, pixels: await heights(shed, tiles), country: unit.country })); } // WM3
  const ring = unit.shed.features[0].geometry.coordinates.flat(unit.shed.features[0].geometry.type === 'MultiPolygon' ? 2 : 1), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const at = middle([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), shed = shedFrom(unit.shed, unit.level, roomAt(at));
  if (!shed) return null;
  const say = ([lon, lat]) => regionFrom({ features: [{ attributes: regions.names[regions.at[`${lon.toFixed(2)},${lat.toFixed(2)}`]] }] });
  const places = samplePlaces(shed), country = coverAt(at) ? { cover: coverAt(at) } : mostly((places.length ? places : [at]).map(say));
  return cleanPlan(drawValley({ shed, pages: unit.pages, lakes: unit.lakes, pixels: await heights(shed, tiles), country }));
}
async function heights(shed, tiles) {
  const pixels = new Map(), todo = [...heightTiles(shed.box).tiles];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let t; (t = todo.shift());) pixels.set(t.key, (await pngPixels(await tile(tiles, t.url), 256)).data); }));
  return pixels;
}

if (!isMainThread && workerData?.usMap) {
  const { out, tiles, ecoregions } = workerData, regions = ecoregions === '-' ? null : JSON.parse(await readFile(ecoregions, 'utf8'));
  /** One landscape, or the smaller ones inside it when it holds too many streams to draw at once. */
  async function draw(unit) {
    const began = Date.now();
    try {
      const plan = await drawOne(unit, { tiles, regions });
      if (!plan) return [{ code: unit.code, skipped: 'too large' }];
      const path = resolve(out, `${plan.slug}.json.gz`), body = gzipSync(JSON.stringify(plan), { level: 9 });
      await writeFile(`${path}.tmp`, body); await rename(`${path}.tmp`, path);
      return [{ code: unit.code, box: plan.box, version: plan.version, acres: plan.acres, ...plan.of, cover: plan.cover, region: plan.region, title: plan.title, bytes: body.length, ms: Date.now() - began }];
    } catch (e) {
      if (e?.status === 409 && unit.smaller?.length) { const all = []; for (const one of unit.smaller) all.push(...(await draw(one))); return all; }
      return [{ code: unit.code, skipped: e?.message ?? 'trouble', again: e?.status !== 409 }];
    }
  }
  parentPort.on('message', async (text) => parentPort.postMessage(await draw(JSON.parse(text))));
} else if (isMainThread && process.argv[1]?.endsWith('draw-region.mjs')) {
  const [source, out, tiles, ecoregions, jobs = '2'] = process.argv.slice(2), only = new Set((process.env.ONLY ?? '').split(',').filter(Boolean));
  await mkdir(out, { recursive: true }); await mkdir(tiles, { recursive: true });
  const lines = createInterface({ input: createReadStream(source).pipe(createGunzip()), crlfDelay: Infinity })[Symbol.asyncIterator](), made = [], began = Date.now();
  async function next() { for (;;) { const { value, done } = await lines.next(); if (done) return null; if (!only.size || only.has(/"code":"(\d+)"/.exec(value)[1])) return value; } }
  await Promise.all(Array.from({ length: Number(jobs) }, async () => {
    const w = new Worker(new URL(import.meta.url), { workerData: { usMap: true, out, tiles, ecoregions }, resourceLimits: { maxOldGenerationSizeMb: 1500 } });
    for (let text; (text = await next());) {
      const said = await new Promise((ok, no) => { w.once('message', ok); w.once('error', no); w.postMessage(text); });
      w.removeAllListeners('error'); made.push(...said);
      for (const one of said) if (one.skipped) console.error(one.code, one.skipped);
    }
    await w.terminate();
  }));
  const name = source.split('/').at(-1).replace(/\.ndjson\.gz$/, ''), drawn = made.filter((m) => !m.skipped).sort((a, b) => a.code.localeCompare(b.code));
  await writeFile(resolve(out, `${name}.index.json`), JSON.stringify({ region: name, drawn, skipped: made.filter((m) => m.skipped) }));
  console.log(`${name}: ${drawn.length} drawn, ${made.length - drawn.length} left out, ${(drawn.reduce((t, m) => t + m.bytes, 0) / 1e6).toFixed(0)} MB, ${((Date.now() - began) / 1000).toFixed(0)} s`);
  if (made.some((m) => m.again)) process.exitCode = 1;
}
