// Measures what a signed-in member costs the server, against a throwaway copy of the app.
// Usage: node scripts/signed-in-load.mjs [http://127.0.0.1:3100]
// It signs up one synthetic member with a random password it never prints, makes a synthetic
// co-op with drawn land, then times the requests a member's screen makes. Invariants
// (tests/signed-in-load.test.mjs):
//  SL1 it runs only against a loopback address: it can never be pointed at a hosted site;
//  SL2 everything it creates is synthetic and named as such, and its password is random and
//      never written anywhere;
//  SL3 it stays under the app's own limits (per-address requests, per-member commands), so
//      what it measures is the server and not a refusal.
import { randomBytes, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const LOOPBACK = Object.freeze(['127.0.0.1', 'localhost', '[::1]']);
export const PLAN = Object.freeze({ parcels: 12, reads: 150, writes: 10, burst: 300, concurrency: 20 });

/** SL1: the address to measure, or a refusal. */
export function target(value = 'http://127.0.0.1:3100') {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !LOOPBACK.includes(url.hostname)) throw new Error('This measurement runs only against a throwaway copy on a loopback address (SL1).');
  return url.origin;
}

/** SL3: the requests and commands a run makes, for checking against the app's limits. */
export function budget(plan = PLAN) {
  const commands = 1 + plan.parcels * 2 + plan.writes;                 // project, parcel + boundary each, then timed writes
  const requests = 2 + commands + plan.reads * 3 + plan.burst;
  return { commands, requests };
}

export function summary(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const round = (ms) => Math.round(ms * 10) / 10;
  return { n: sorted.length, medianMs: round(at(0.5)), p95Ms: round(at(0.95)), maxMs: round(sorted.at(-1)) };
}

/** A square of about one hectare, in a made-up spot in open ocean (SL2). */
export function syntheticRing(i) {
  const lon = -40 + (i % 6) * 0.002;
  const lat = 30 + Math.floor(i / 6) * 0.002;
  const d = 0.0009;
  return [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]];
}

async function run(base) {
  const origin = base;
  const password = randomBytes(24).toString('base64url');              // SL2: never printed
  const username = `synthetic-${randomBytes(4).toString('hex')}`;
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const register = await fetch(`${base}/auth/register`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ acceptTerms: 'yes', username, displayName: 'Synthetic member', password }),
  });
  const cookie = (register.headers.get('set-cookie') ?? '').split(';')[0];
  if (!cookie) throw new Error(`sign-up did not give a session (status ${register.status})`);
  const headers = { cookie, origin, 'content-type': 'application/json' };
  const post = async (body) => {
    const response = await fetch(`${base}/api/workspaces`, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(`${body.op}: ${response.status} ${data.error ?? ''}`);
    return data;
  };
  const { id } = await post({ op: 'create', requestId: randomUUID(), payload: { name: 'SYNTHETIC load co-op', region: 'Nowhere', summary: 'Synthetic co-op for a load measurement. No real land or people.', displayName: 'Synthetic member' } });
  let version = 0;
  const command = async (op, payload) => {
    const requestId = randomUUID();
    const view = await post({ op, id, requestId, version, payload });
    version = view.version;
    return { view, requestId };
  };
  const { view: withProject } = await command('create_project', { name: 'SYNTHETIC project', summary: 'Synthetic.', region: 'Nowhere', kind: 'landscape' });
  const projectId = withProject.state.projects.at(-1).id;
  for (let i = 0; i < PLAN.parcels; i += 1) {
    const { view } = await command('record_parcel', { projectId, name: `SYNTHETIC lot ${i + 1}`, landReference: `Synthetic ${i + 1}`, areaSquareMetres: 10000, consentReference: 'Synthetic', notes: '' });
    await command('save_boundary', { parcelId: view.state.parcels.at(-1).id, geometry: { type: 'Polygon', coordinates: [syntheticRing(i)] }, consentReference: 'Synthetic', externalSearchAllowed: false });
  }
  const timed = async (work) => { const t = performance.now(); await work(); return performance.now() - t; };
  const get = async (path) => { const response = await fetch(`${base}${path}`, { headers: { cookie } }); const text = await response.text(); if (!response.ok) throw new Error(`${path}: ${response.status}`); return text.length; };
  const out = { coop: { parcels: PLAN.parcels }, bytes: {} };
  out.bytes.page = await get('/network/');
  out.bytes.view = await get(`/api/workspaces?id=${id}`);
  const series = async (path) => { const times = []; for (let i = 0; i < PLAN.reads; i += 1) times.push(await timed(() => get(path))); return summary(times); };
  out.page = await series('/network/');
  out.view = await series(`/api/workspaces?id=${id}`);
  out.unchanged = await series(`/api/workspaces?id=${id}&since=${version}`);
  await pause(61_000);                                                // SL3: a fresh minute for the member's command limit
  const writes = [];
  for (let i = 0; i < PLAN.writes; i += 1) writes.push(await timed(() => command('record_parcel', { projectId, name: `SYNTHETIC extra ${i + 1}`, landReference: 'Synthetic', areaSquareMetres: 10000, consentReference: 'Synthetic', notes: '' })));
  out.write = summary(writes);
  // Many members' screens refreshing at once: the full view, PLAN.concurrency at a time.
  let next = 0;
  const burstTimes = [];
  const started = performance.now();
  await Promise.all(Array.from({ length: PLAN.concurrency }, async () => {
    while (next < PLAN.burst) { next += 1; burstTimes.push(await timed(() => get(`/api/workspaces?id=${id}`))); }
  }));
  const seconds = (performance.now() - started) / 1000;
  out.burst = { ...summary(burstTimes), concurrency: PLAN.concurrency, perSecond: Math.round((burstTimes.length / seconds) * 10) / 10 };
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  run(target(process.argv[2])).then((out) => console.log(JSON.stringify(out, null, 2)), (error) => { console.error(error.message); process.exit(1); });
}
