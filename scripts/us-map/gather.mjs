#!/usr/bin/env node
// Puts the indexes of finished regions together into the one the server reads (RL2).
//   node scripts/us-map/gather.mjs <out folder>
import { readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const folder = process.argv[2], rows = new Map(), why = new Map(); let bytes = 0, regions = 0;
for (const name of (await readdir(folder)).filter((n) => n.endsWith('.index.json')).sort()) {
  const { drawn, skipped } = JSON.parse(await readFile(resolve(folder, name), 'utf8'));
  regions++;
  for (const d of drawn) { rows.set(d.code, [d.code, ...d.box]); bytes += d.bytes; }
  for (const s of skipped) why.set(s.skipped, (why.get(s.skipped) ?? 0) + 1);
}
// TS1: where the water of every small watershed goes
const water = {};
for (const name of (await readdir(folder)).filter((n) => /^\d{4}\.water\.json$/.test(n))) Object.assign(water, JSON.parse(await readFile(resolve(folder, name), 'utf8')));
await writeFile(resolve(folder, 'water.json.tmp'), JSON.stringify(water));
await rename(resolve(folder, 'water.json.tmp'), resolve(folder, 'water.json'));
await writeFile(resolve(folder, 'index.json.tmp'), JSON.stringify([...rows.values()]));
await rename(resolve(folder, 'index.json.tmp'), resolve(folder, 'index.json'));
console.log(`${regions} regions, ${rows.size} landscapes, ${(bytes / 1e9).toFixed(2)} GB. Left out: ${[...why].map(([w, n]) => `${n} (${w})`).join(', ') || 'none'}`);
