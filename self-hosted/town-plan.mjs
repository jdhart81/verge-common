#!/usr/bin/env node
// Makes and keeps the draft town plans (lib/town-plan.mjs, TP1 to TP6). For the people who run the
// server; there is deliberately no web address for it:
//
//   node self-hosted/town-plan.mjs due                         make a plan for each co-op valley that has none
//   node self-hosted/town-plan.mjs list
//   node self-hosted/town-plan.mjs make "Waitsfield, Vermont" <folder>   on any machine, with no database
//
// Invariants (tests in tests/town-plan.test.mjs):
//  TR1 `due` reads from a co-op's record only its region, a steward's chosen place and its design link,
//      to know which valley. Files hold only what public maps say (TP1);
//  TR2 a valley is worked out once for each version of its drawing; one that could not be is tried
//      again next time, and never stops the others;
//  TR3 it needs up to about 2.5 GB of memory, more than the app is given, so it runs on its own.
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as engine from '@viridis/dfm-core';
import { ROAD_LAYERS, landQuery, planFiles, roadsFrom, roadsQuery, townPlan } from '../lib/town-plan.mjs';
import { planSlug } from '../lib/valley-plan.mjs';
import '../lib/us-towns.mjs';
import { townOf, valleyPlaceOf } from '../lib/valley-towns.mjs';
import { keptAnswers } from './kept-answers.mjs';
import { askMaps, askPublic, drawValley } from './valley-maker.mjs';
import { planStore, plansRoot } from './valley-plans.mjs';

export const townPlansRoot = (dataDir) => resolve(dataDir, 'town-plans');
async function pages(query, size, fetchImpl, most, kept) {
  const out = [];
  for (let n = 0; n < most; n++) { const got = (await askPublic(query(n), { fetchImpl, bytes: 60_000_000, kept })).features ?? []; out.push(...got); if (got.length < size) return out; }
  throw Object.assign(new Error('That landscape has more roads or public land than can be read at once.'), { status: 409 });
}
export async function makeTownPlan(place, { fetchImpl = fetch, today = new Date().toISOString().slice(0, 10), town = '', kept } = {}) {
  const maps = await askMaps(place, { fetchImpl, kept }), plan = drawValley(maps), box = maps.shed.box, layers = [];
  // LM8: the method behind this plan, and its words, are for forest
  if (plan.cover === 'open') throw Object.assign(new Error('This is not forest country, and the town plan is made for forest.'), { status: 409 });
  for (const [layer] of ROAD_LAYERS) layers.push({ layer, features: await pages((n) => roadsQuery(layer, box, n), 1000, fetchImpl, 40, kept) });
  const units = await pages((n) => landQuery(box, n), 200, fetchImpl, 40, kept);
  const t = townPlan({ maps, plan, roads: roadsFrom(layers), units, engine, made: today });
  return { plan, t, files: planFiles(plan, t, { town }) };
}
export async function keep(root, name, files) {
  const temp = resolve(root, `.${randomUUID()}`), to = resolve(root, name);
  await mkdir(temp, { recursive: true, mode: 0o700 });
  for (const [file, text] of Object.entries(files)) await writeFile(resolve(temp, file), text, { mode: 0o600 });
  await rm(to, { recursive: true, force: true });
  await rename(temp, to);
  return to;
}
/** TR1: the valleys that co-ops are in, each once, with the towns they name. */
export async function valleysOf(db, plans) {
  const out = new Map();
  for (const row of db.prepare("SELECT region, json_extract(state_json,'$.design') AS design, json_extract(state_json,'$.livingValley') AS living FROM workspaces WHERE visibility != 'archived'").all()) {
    const slug = planSlug(JSON.parse(row.design ?? 'null') ?? undefined);
    if (slug && (await plans.get(slug))) continue;
    const at = valleyPlaceOf({ region: row.region, livingValley: JSON.parse(row.living ?? 'null') ?? undefined });
    if (at) out.set(at.place.join(), { place: at.place, town: at.town ?? '' });
  }
  return [...out.values()];
}
const kept = async (root) => (await readdir(root).catch(() => [])).filter((n) => !n.startsWith('.')).sort();
export async function makeDue({ db, dataDir, make = makeTownPlan, say = console.log }) {
  const root = townPlansRoot(dataDir), plans = planStore(plansRoot(dataDir)), had = await kept(root), places = JSON.parse(await readFile(resolve(plansRoot(dataDir), 'places.json'), 'utf8').catch(() => '{}'));
  let failed = 0;
  for (const { place, town } of await valleysOf(db, plans)) {
    const slug = places[place.join()]?.slug, drawn = slug && (await plans.get(slug));
    if (!drawn) { say(`${town || place}: its landscape is not drawn yet.`); continue; }
    if (had.includes(`${slug}-${drawn.version}`)) continue;
    try { const { t, files } = await make(place, { town, kept: keptAnswers(resolve(plansRoot(dataDir), 'answers')) }), name = `${t.slug}-${t.version}`; await keep(root, name, files); had.push(name); say(`${town || place}: made ${name}.`); }
    catch (e) { failed++; say(`${town || place}: not made. ${Number.isInteger(e?.status) ? e.message : `It stopped (${e?.message}).`}`); }
  }
  return failed;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, which, folder] = process.argv.slice(2), dataDir = resolve(process.env.VERGE_DATA_DIR || '.verge-data');
  if (what === 'due') process.exitCode = (await makeDue({ db: new DatabaseSync(resolve(dataDir, 'vergecommon.sqlite'), { readOnly: true }), dataDir })) ? 1 : 0;
  else if (what === 'list') console.log((await kept(townPlansRoot(dataDir))).join('\n') || 'No town plan yet.');
  else if (what === 'make' && folder) {
    const town = townOf(which);
    if (!town) throw new Error('Name a town as "Town, State", as in lib/valley-towns.mjs.');
    const { t, files } = await makeTownPlan([...town.place], { town: town.label, kept: keptAnswers(resolve(folder, '.answers')) });
    console.log(await keep(resolve(folder), `${t.slug}-${t.version}`, files));
  } else { console.error('Use: due | list | make "Town, State" <folder>'); process.exitCode = 2; }
}
