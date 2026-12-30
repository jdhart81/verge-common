// "Pick your part" (docs/PICK_YOUR_PART.md): the plan file, the pieces, the record and the words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanPlan, cosDegrees, planSlug } from '../lib/valley-plan.mjs';
import { acresWords, awayFrom, joinsUp, landM2, landSides, onSide, openPlan, partM2, pieceAt, sidesWords, smallestThatJoins, startSmall, valleyPieces } from '../lib/valley-part.mjs';
import { TOPICS, cleanAction, understand } from '../lib/valley-words.mjs';
import { applyCommand, memberView, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { isCurrent, partsTogether } from '../lib/open-part.mjs';
import { isWorkspaceSafetyCommand } from '../lib/workspace-capacity.mjs';
import { addPlan, listPlans, planStore, removePlan } from '../self-hosted/valley-plans.mjs';
import { createValleyGuide, readAnswer } from '../self-hosted/valley-guide.mjs';
import { exampleAway, exampleLand, exampleValley, roundTrip } from './helpers/example-valley.mjs';

const plan = exampleValley();

await test('VP2 VP3 VP4 a plan file is checked, cleaned and tied to a co-op by its published design only', () => {
  assert.equal(planSlug({ kind: 'public', url: 'https://dendriticforest.com/designs/example-valley/' }), 'example-valley');
  for (const design of [null, undefined, { kind: 'private', url: 'https://dendriticforest.com/s/abc/' }, { kind: 'public', url: 'https://dendriticforest.com/designs/../x/' }]) assert.equal(planSlug(design), null);
  assert.equal(cleanPlan({ ...plan, owners: ['someone'], parcels: [1] }).owners, undefined);
  for (const bad of [{ schema: 2 }, { slug: 'No Good' }, { reviewed: undefined }, { reviewed: 'soon' }, { box: [1, 2, 3] }, { corridor: [] }, { corridor: ['<script>'] }, { ground: 'https://elsewhere.example/a.png' }, { heights: 'data:text/html;base64,AAAA' }, { acres: 0 }, { title: '' }])
    assert.throws(() => cleanPlan({ ...plan, ...bad }), /Valley plan:/, JSON.stringify(bad).slice(0, 60));
  for (const lat of [0, 12.5, 44.165, 60, 74]) assert.ok(Math.abs(cosDegrees(lat) - Math.cos((lat * Math.PI) / 180)) < 1e-12);
  const [lon, lat] = roundTrip(plan)[0][0];
  assert.ok(lon > plan.box[0] && lon < plan.box[2] && lat > plan.box[1] && lat < plan.box[3]);
});
await test('VP1 VP3 the store answers only a checked file under its own name, and sees a new version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plans-'));
  try {
    const root = join(dir, 'valley-plans'), store = planStore(root), source = join(dir, 'in.json');
    assert.equal(await store.get('example-valley'), null);
    await writeFile(source, JSON.stringify(plan));
    await addPlan(root, source);
    const first = await store.get('example-valley');
    assert.equal(first.version, 'example-1');
    assert.equal(await store.get('example-valley'), first, 'read once');
    assert.deepEqual(await listPlans(root), ['example-valley']);
    await writeFile(source, JSON.stringify({ ...plan, version: 'example-two' }));
    await addPlan(root, source);
    assert.equal((await store.get('example-valley')).version, 'example-two');
    await writeFile(source, JSON.stringify({ ...plan, reviewed: '' }));
    await assert.rejects(addPlan(root, source), /reviewed/);
    await writeFile(join(root, 'other.json'), JSON.stringify(plan));
    assert.equal(await store.get('other'), null);
    for (const slug of ['../example-valley', '', null, 'A']) assert.equal(await store.get(slug), null);
    await removePlan(root, 'example-valley');
    assert.equal(await store.get('example-valley'), null);
  } finally { await rm(dir, { recursive: true }); }
});

const land = valleyPieces(exampleLand, plan);
await test('PK1 PK2 PK5 the plan on this land falls into pieces that cover it once', () => {
  assert.ok(land.pieces.length >= 4 && land.pieces.length <= 40, `${land.pieces.length} pieces`);
  const seen = new Set(land.pieces.flatMap((p) => p.cells));
  assert.equal(seen.size, land.pieces.reduce((t, p) => t + p.cells.length, 0), 'no cell in two pieces');
  assert.equal(seen.size, land.cellCount);
  assert.equal(partM2(land, land.pieces.map((p) => p.id)), landM2(land));
  for (const p of land.pieces) { assert.ok((p.cells.length * land.cellM2) / 4046.86 < 6, 'a piece stays small'); for (const n of p.next) assert.ok(land.pieces[n].next.includes(p.id)); }
  // closed or open, the same land gives the same pieces
  assert.equal(JSON.stringify(valleyPieces([...exampleLand, exampleLand[0]], exampleValley())), JSON.stringify(land));
  // against the band's own width: 0.028 of the box high, across 0.115 of it wide
  const { frame } = openPlan(plan), about = 0.028 * frame.height * 0.115 * frame.width;
  assert.ok(Math.abs(landM2(land) / about - 1) < 0.25, `${landM2(land)} against about ${about}`);
  const p = land.pieces[0], i = p.cells[0], a = i % land.nx;
  assert.equal(pieceAt(land, land.x0 + (a + 0.5) * land.cell, land.z0 + ((i - a) / land.nx + 0.5) * land.cell), 0);
  assert.equal(pieceAt(land, -1e6, 0), -1);
});
await test('PK1 large land stays quick and within the limits, and land off the plan says where the path is', () => {
  const [w, s, e, n] = plan.box, big = valleyPieces([[w + 0.001, s + 0.001], [e - 0.001, s + 0.001], [e - 0.001, n - 0.001], [w + 0.001, n - 0.001]], plan);
  assert.ok(big.pieces.length > 10 && big.pieces.length <= 60 && big.nx * big.nz <= 160_000);
  const off = valleyPieces(exampleAway, plan);
  assert.equal(off.pieces.length, 0);
  assert.equal(off.toward, 'west');
  assert.equal(joinsUp(off, []).ok, false);
  assert.deepEqual(startSmall(off), []);
  assert.equal(valleyPieces([[0, 0], [1, 0], [1, 1]], plan), null, 'outside the plan');
});
await test('PK3 PK4 joining up means one unbroken run between two sides', () => {
  const all = land.pieces.map((p) => p.id);
  assert.deepEqual(landSides(land), ['east', 'west']);
  assert.deepEqual(joinsUp(land, all), { sides: ['east', 'west'], all: ['east', 'west'], missing: [], ok: true });
  assert.equal(joinsUp(land, []).ok, false);
  assert.equal(land.ways.length, 2);
  const small = startSmall(land);
  assert.equal(small.length, 1);
  assert.equal(joinsUp(land, small).ok, false);
  const least = smallestThatJoins(land);
  assert.ok(joinsUp(land, least).ok);
  assert.ok(partM2(land, least) <= landM2(land));
  for (const drop of least) assert.equal(joinsUp(land, least.filter((x) => x !== drop)).ok, false, 'nothing in it can be left out');
});
await test('PK3 a corner of the land is one way out, though it touches two sides', () => {
  // land whose corner alone cuts the branch: the plan leaves past the north and the west edge there
  const { frame } = openPlan(plan), at = (u, v) => frame.toLonLat([u * frame.width, v * frame.height]);
  const corner = valleyPieces([at(0.3, 0.335), at(0.46, 0.335), at(0.46, 0.45), at(0.3, 0.45)], plan);
  assert.ok(corner.ways.length >= 1);
  for (const p of corner.pieces) if (p.exit.length < 2) assert.equal(joinsUp(corner, [p.id]).ok, corner.ways.length === 1);
});
await test('PK5 keeping clear of a place leaves out exactly the pieces near it', () => {
  const { frame } = openPlan(plan), p = land.pieces[2], i = p.cells[0], a = i % land.nx;
  const place = frame.toLonLat([land.x0 + (a + 0.5) * land.cell, land.z0 + ((i - a) / land.nx + 0.5) * land.cell]);
  const kept = awayFrom(land, place, plan);
  assert.ok(!kept.includes(2) && kept.length > 0 && kept.length < land.pieces.length);
  assert.equal(awayFrom(land, exampleAway[0], plan).length, land.pieces.length);
  assert.ok(onSide(land, 'east').length && !onSide(land, 'east').some((x) => onSide(land, 'west').includes(x)));
  assert.equal(acresWords(4046.86 * 2.44), '2.4');
  assert.equal(acresWords(4046.86 * 1234), '1,234');
  assert.equal(sidesWords(['north', 'east', 'south']), 'north, east and south');
});

const NOW = 1_800_000_000_000, ana = { id: 'ana' };
const run = (s, user, op, payload, context) => applyCommand(s, user, { op, payload }, NOW, randomUUID(), context);
function coop() {
  let s = newWorkspace({ name: 'Example Woods', region: 'A valley', summary: 'Neighbors', displayName: 'Ana' }, ana, NOW, randomUUID());
  s = run(s, ana, 'update_coop', { name: 'Example Woods', region: 'A valley', summary: 'Neighbors', visibility: 'public' });
  s = run(s, ana, 'create_project', { name: 'Our woodland corridor', summary: 'Woods', region: 'A valley', kind: 'woodland', visibility: 'members' });
  return s;
}
function landOf(s, user) {
  s = run(s, user, 'record_parcel', { name: `${user.id} woods`, projectId: s.projects[0].id, landReference: 'Self', areaSquareMetres: 100000, consentReference: 'Self' });
  const id = s.parcels.at(-1).id;
  s = run(s, user, 'save_boundary', { parcelId: id, geometry: { type: 'Polygon', coordinates: [[...exampleLand, exampleLand[0]]] }, consentReference: 'Self', externalSearchAllowed: false });
  return { s, id };
}
function joinCoop(s, user) {
  s = run(s, user, 'request_membership', { name: user.id });
  return run(s, ana, 'member_status', { id: s.members.at(-1).id, status: 'active' });
}
const made = (s, id, extra = {}) => ({ openPart: { outline: s.parcels.find((p) => p.id === id).boundaries.at(-1).id, plan: plan.slug, version: plan.version, picks: [0, 1], areaM2: 20000, ofM2: 60000, ...extra } });

await test('OP1 to OP6 a part is the owner’s own word, seen by the owner and stewards, counted from three', () => {
  const start = landOf(joinCoop(coop(), { id: 'ben' }), { id: 'ben' }), id = start.id;
  let s = start.s;
  const ben = { id: 'ben' }, before = structuredClone(s);
  assert.throws(() => run(s, ben, 'set_open_part', { parcelId: id, picks: [0] }), /landscape page/, 'OP3 not without the server');
  assert.throws(() => run(s, ana, 'set_open_part', { parcelId: id }, made(s, id)), /Only the member/, 'OP2 not by a steward');
  assert.throws(() => run(s, ben, 'set_open_part', { parcelId: id }, made(s, id, { outline: 'old' })), /landscape page/);
  s = run(s, ben, 'set_open_part', { parcelId: id }, made(s, id));
  for (const key of Object.keys(before)) if (!['openParts', 'audit', 'updatedAt'].includes(key)) assert.deepEqual(s[key], before[key], `OP1 ${key} is unchanged`);
  assert.equal(isCurrent(s, s.openParts[0], plan), true);
  assert.equal(partsTogether(s, plan), null, 'OP4 one owner is not told of');
  assert.equal(memberView(s, 'ben').state.openParts.length, 1);
  assert.equal(memberView(s, 'ana').state.openParts.length, 1, 'a steward sees it');
  s = joinCoop(s, { id: 'cy' });
  assert.equal(memberView(s, 'cy').state.openParts, undefined);
  assert.doesNotMatch(JSON.stringify(publicWorkspace(s)), /openPart|areaM2/);
  for (const user of [{ id: 'cy' }, { id: 'dee' }]) {
    if (user.id === 'dee') s = joinCoop(s, user);
    const next = landOf(s, user);
    s = run(next.s, user, 'set_open_part', { parcelId: next.id }, made(next.s, next.id));
  }
  assert.deepEqual(partsTogether(s, plan), { neighbors: 3, areaM2: 60000 });
  assert.equal(partsTogether(s, { ...plan, version: 'later' }), null, 'OP6 a new plan asks again');
  // choosing again replaces, a new outline puts it out of date
  s = run(s, ben, 'set_open_part', { parcelId: id }, made(s, id, { picks: [2], areaM2: 9000 }));
  assert.equal(s.openParts.length, 3);
  s = run(s, ben, 'save_boundary', { parcelId: id, geometry: { type: 'Polygon', coordinates: [[...exampleLand, exampleLand[0]]] }, consentReference: 'Self', externalSearchAllowed: false });
  assert.equal(isCurrent(s, s.openParts.find((x) => x.parcelId === id), plan), false);
  const back = run(s, ben, 'set_open_part', { parcelId: id, takeBack: true });
  assert.equal(back.openParts.length, 2);
  assert.throws(() => run(back, ben, 'set_open_part', { parcelId: id, takeBack: true }), /No part/);
  assert.equal(isWorkspaceSafetyCommand(s, ben, { op: 'set_open_part', payload: { parcelId: id, takeBack: true } }), true);
  assert.equal(isWorkspaceSafetyCommand(s, ben, { op: 'set_open_part', payload: { parcelId: id } }), false);
  s = run(s, ben, 'withdraw_parcel', { parcelId: id, reason: 'Sold' });
  assert.equal(s.openParts.length, 2, 'OP5');
});

await test('VW1 VW2 VW4 wishes become fixed actions, and answers are fixed texts', () => {
  for (const [say, want] of [
    ['keep it away from my house', { do: 'away' }], ['Not near the sugarbush', { do: 'away' }], ["I don't want it by the road", { do: 'away' }],
    ['I want to start small', { do: 'small' }], ['the least that joins up', { do: 'least' }], ['all of it', { do: 'all' }], ['clear', { do: 'none' }],
    ['only the north side', { do: 'only_side', side: 'north' }], ['nothing on the western side, avoid it', { do: 'not_side', side: 'west' }],
    ['Can I still cut firewood?', { do: 'tell', topic: 'cutting' }], ['Who can see this?', { do: 'tell', topic: 'seen' }], ['Is it binding?', { do: 'tell', topic: 'bound' }], ['will i get paid', { do: 'tell', topic: 'money' }], ['What happens next?', { do: 'tell', topic: 'after' }],
    ['purple monkeys', null], ['', null], ['What is the capital of France?', null],
  ]) assert.deepEqual(understand(say), want, say);
  assert.equal(cleanAction({ do: 'sell' }), null);
  assert.equal(cleanAction({ do: 'only_side', side: 'up' }), null);
  assert.equal(cleanAction({ do: 'tell', topic: 'constructor' }), null);
  assert.deepEqual(cleanAction({ do: 'all', acres: 900, text: 'promise' }), { do: 'all' });
  assert.doesNotMatch(Object.values(TOPICS).join(' '), /certif|proven|guarantee|will use|wildlife corridor/i);
});
await test('GV1 to GV5 the outside model gets one sentence and can only answer with an action', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('ben')");
  assert.equal(createValleyGuide(db, { config: null }), null);
  const sent = [];
  let says = '{"do":"away"}';
  const guide = createValleyGuide(db, { config: { key: 'k', model: 'm' }, now: () => NOW, fetchImpl: async (url, init) => { sent.push([url, JSON.parse(init.body)]); return { ok: true, json: async () => ({ content: [{ type: 'text', text: says }] }) }; } });
  const ask = (body, principal = { id: 'ben' }, method = 'POST') => guide.handle({ req: { method }, principal, readBody: async () => Buffer.from(JSON.stringify(body)), json: (status, value) => ({ status, ...value }) });
  assert.equal((await ask({ say: 'x', agreed: true }, null)).status, 401);
  assert.equal((await ask({ say: 'x' })).status, 409);
  assert.equal((await ask({ agreed: true })).status, 400);
  assert.match((await ask({}, null, 'GET')).note, /Anthropic/);
  assert.equal(sent.length, 0);
  assert.deepEqual((await ask({ say: 'not where we hang the laundry', agreed: true, land: exampleLand })).action, { do: 'away' });
  assert.equal(sent[0][0], 'https://api.anthropic.com/v1/messages');
  assert.deepEqual(sent[0][1].messages, [{ role: 'user', content: 'not where we hang the laundry' }]);
  assert.doesNotMatch(JSON.stringify(sent), /-72\./);
  says = 'You will earn 900 dollars';
  assert.deepEqual(await ask({ say: 'y', agreed: true }), { status: 200, action: null });
  assert.equal(readAnswer('{"do":"tell","topic":"money","text":"$900"}').text, undefined);
  for (let i = 2; i < 60; i++) await ask({ say: 'y', agreed: true });
  assert.equal((await ask({ say: 'y', agreed: true })).status, 429);
});
await test('no plan and no real place is in this repository', async () => {
  const page = await readFile(new URL('../docs/PICK_YOUR_PART.md', import.meta.url), 'utf8');
  for (const rule of ['VP1', 'PK3', 'OP4', 'VW1', 'GV3']) assert.match(page, new RegExp(rule));
});
