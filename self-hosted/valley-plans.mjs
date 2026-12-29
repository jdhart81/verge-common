#!/usr/bin/env node
// Where valley plans live (VP1, VP3 in lib/valley-plan.mjs), and the host's way to put one in:
//
//   node self-hosted/valley-plans.mjs add <plan.json>     check a plan and put it in, replacing its older version
//   node self-hosted/valley-plans.mjs remove <slug>       take a plan out
//   node self-hosted/valley-plans.mjs list
//
// Run it on the server, inside the app container. There is deliberately no web address for this.
import { chmod, lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cleanPlan, PLAN_BYTES } from '../lib/valley-plan.mjs';

export const plansRoot = (dataDir) => resolve(dataDir, 'valley-plans');
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const file = (root, slug) => { if (!SLUG.test(slug ?? '')) throw new Error('Not a plan name.'); return resolve(root, `${slug}.json`); };

/** Reads a plan once and again only when its file changes. A missing or bad file is no plan. */
export function planStore(root, { most = 12 } = {}) {
  const kept = new Map(); // the plans asked for last: there can be hundreds on a server, of a few megabytes each
  return {
    async get(slug) {
      if (!SLUG.test(slug ?? '')) return null;
      const path = file(root, slug);
      try {
        const info = await lstat(path);
        if (!info.isFile() || info.size > PLAN_BYTES) return null;
        const mark = `${info.mtimeMs}/${info.size}/${info.ino}`, had = kept.get(slug);
        if (had?.mark === mark) { kept.delete(slug); kept.set(slug, had); return had.plan; }
        const plan = cleanPlan(JSON.parse(await readFile(path, 'utf8')));
        if (plan.slug !== slug) return null;
        kept.delete(slug); kept.set(slug, { mark, plan });
        if (kept.size > most) kept.delete(kept.keys().next().value);
        return plan;
      } catch {
        kept.delete(slug);
        return null;
      }
    },
  };
}

export async function addPlan(root, source) {
  const text = await readFile(source, 'utf8');
  if (Buffer.byteLength(text) > PLAN_BYTES) throw new Error('That plan file is too large.');
  const plan = cleanPlan(JSON.parse(text));
  await mkdir(root, { recursive: true, mode: 0o700 });
  const temp = resolve(root, `.${randomUUID()}.tmp`);
  await writeFile(temp, JSON.stringify(plan), { mode: 0o600, flag: 'wx' });
  await rename(temp, file(root, plan.slug));
  await chmod(file(root, plan.slug), 0o600);
  return plan;
}
export const removePlan = (root, slug) => unlink(file(root, slug));
export const listPlans = async (root) => (await readdir(root).catch(() => [])).filter((name) => /^[a-z0-9-]+\.json$/.test(name)).map((name) => name.slice(0, -5));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = plansRoot(resolve(process.env.VERGE_DATA_DIR || '.verge-data')), [what, which] = process.argv.slice(2);
  try {
    if (what === 'add' && which) { const p = await addPlan(root, which); console.log(`Added "${p.title}" (${p.slug}, version ${p.version}). It shows in co-ops whose corridor design is that published design.`); }
    else if (what === 'remove' && which) { await removePlan(root, which); console.log(`Removed ${which}.`); }
    else if (what === 'list') for (const slug of await listPlans(root)) console.log(slug, (await planStore(root).get(slug))?.version ?? 'cannot be read');
    else throw new Error('Usage: valley-plans.mjs add <plan.json> | remove <slug> | list');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
