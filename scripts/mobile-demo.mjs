// Fills a local test server with synthetic records for trying the phone apps and taking
// store pictures. It refuses any address that is not this machine's own.
//   VERGE_TEST_ORIGIN=http://127.0.0.1:3100 node scripts/mobile-demo.mjs demo.json
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const base = process.env.VERGE_TEST_ORIGIN ?? 'http://127.0.0.1:3100';
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/, 'Use a local test server.');
const out = process.argv[2];
assert.ok(out, 'Name a file for the demo sign-in details.');

async function call(path, { token, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Origin: base,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  assert.ok(response.ok, `${path} ${response.status} ${JSON.stringify(result)}`);
  return result;
}
async function person(username, displayName) {
  const password = randomBytes(12).toString('hex');
  const made = await call('/auth/native/register', {
    body: { username, displayName, password, acceptTerms: 'yes' },
  });
  return { username, displayName, password, token: made.token };
}
const suffix = randomBytes(3).toString('hex');
const steward = await person(`june_${suffix}`, 'June');
const reviewer = await person(`theo_${suffix}`, 'Theo');
const member = await person(`rowan_${suffix}`, 'Rowan');

async function coop(name, region, summary, project) {
  const id = randomUUID();
  await call('/api/workspaces', {
    token: steward.token,
    body: { op: 'create', requestId: id, payload: { name, region, summary, displayName: 'June' } },
  });
  const state = () => call(`/api/workspaces?id=${id}`, { token: steward.token });
  const act = async (who, op, payload) => {
    const { version } = await state();
    return call('/api/workspaces', {
      token: who.token,
      body: { id, version, op, payload, requestId: randomUUID() },
    });
  };
  await act(steward, 'update_coop', { name, region, summary, visibility: 'public' });
  if (!project) return { id, state, act };
  const made = await act(steward, 'create_project', { ...project, region, kind: 'restoration' });
  const projectId = made.state.projects[0].id;
  await act(steward, 'project_status', { id: projectId, status: 'active', visibility: 'public' });
  return { id, projectId, state, act };
}
const main = await coop(
  'Cedar Brook Woods',
  'Cedar Brook valley (sample)',
  'Neighbors along the brook deciding together which stretches of woods to let grow old, and caring for the banks in between.',
  { name: 'Brookside corridor', summary: 'Keep the woods along the brook joined, one woodlot at a time.' },
);
for (const [name, region, summary] of [
  ['North Ridge Commons', 'North Ridge (sample)', 'Hedgerows and field edges between three farms, planted and watched by the people who live there.'],
  ['Mill Pond Stewards', 'Mill Pond (sample)', 'A small group looking after the pond, its feeder streams and the old mill woodlot.'],
]) await coop(name, region, summary, { name: 'First season', summary: 'Walk the ground, map it, agree what comes first.' });

// A co-op that has only just started, as most real ones are.
await coop('New Meadow Neighbors', 'New Meadow (sample)', 'Three farms that would like to join up their hedges.');

for (const who of [reviewer, member]) {
  await call('/api/workspaces', {
    token: who.token,
    body: { id: main.id, op: 'request_membership', payload: { name: who.displayName }, requestId: randomUUID() },
  });
  const { state } = await main.state();
  const { id } = state.members.find((m) => m.name === who.displayName);
  if (state.members.find((m) => m.id === id).status !== 'active') await main.act(steward, 'member_status', { id, status: 'active' });
  if (who === reviewer) await main.act(steward, 'member_role', { id, role: 'steward' });
}
const projectId = main.projectId;
await main.act(steward, 'post_update', { projectId, text: 'Spring walk is done. The culvert by the old bridge is clear again.', visibility: 'public' });
const start = Math.ceil((Date.now() + 9 * 86_400_000) / 3_600_000) * 3_600_000;
await main.act(steward, 'create_event', {
  projectId, title: 'Bank planting morning', summary: 'Willow stakes along the open stretch. Gloves and tools provided.',
  meetingDetails: 'Sample meeting details', startsAt: start, endsAt: start + 10_800_000, timeZone: 'UTC', capacity: 20, visibility: 'public',
});
await main.act(steward, 'create_task', { projectId, title: 'Flag the seeps above the lower crossing' });
let result = await main.act(reviewer, 'post_update', { projectId, text: 'Two hemlocks came down across the trail in the wind. I left them for the brook.', visibility: 'members' });
const updateId = result.state.updates.at(-1).id;
await main.act(steward, 'post_comment', { updateId, text: 'Good call. They will hold gravel for the trout.' });
result = await main.act(member, 'record_parcel', { projectId, name: 'Lower woodlot', landReference: 'Synthetic', areaSquareMetres: 40_000, consentReference: 'Synthetic consent' });
const parcelId = result.state.parcels.at(-1).id;
await main.act(reviewer, 'review_parcel', { id: parcelId, decision: 'approve' });
result = await main.act(member, 'save_boundary', {
  parcelId, consentReference: 'Synthetic consent',
  geometry: { type: 'Polygon', coordinates: [[[-73.2, 44.4], [-73.197, 44.4], [-73.197, 44.402], [-73.2, 44.402], [-73.2, 44.4]]] },
});
const boundary = result.state.parcels.find((p) => p.id === parcelId).boundaries.at(-1);
await main.act(reviewer, 'review_boundary', { parcelId, id: boundary.id, decision: 'approve' });
// Theo's woods sit beside Rowan's, and Theo chose to show them: the co-op map has two pieces.
result = await main.act(reviewer, 'record_parcel', { projectId, name: 'Upper woodlot', landReference: 'Synthetic', areaSquareMetres: 50_000, consentReference: 'Synthetic consent' });
const beside = result.state.parcels.at(-1).id;
await main.act(reviewer, 'save_boundary', {
  parcelId: beside, consentReference: 'Synthetic consent',
  geometry: { type: 'Polygon', coordinates: [[[-73.1968, 44.4004], [-73.1935, 44.4009], [-73.1939, 44.4031], [-73.197, 44.4026], [-73.1968, 44.4004]]] },
});
await main.act(reviewer, 'share_land_outline', { parcelId: beside, shared: true });
// The corridor two stewards agreed on runs through both and on past the north and west.
result = await main.act(steward, 'create_project', { name: 'Old growth corridor', summary: 'The stretch we would like to let grow old.', region: 'Cedar Brook valley (sample)', kind: 'woodland' });
const woods = result.state.projects.find((p) => p.kind === 'woodland').id;
result = await main.act(steward, 'save_woodland_layers', { projectId: woods, layers: { retained: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[
  [-73.2025, 44.4006], [-73.199, 44.4008], [-73.1955, 44.4014], [-73.193, 44.4022], [-73.1932, 44.4027], [-73.1957, 44.402], [-73.1978, 44.4016], [-73.1976, 44.4045], [-73.1984, 44.4045], [-73.1987, 44.4015], [-73.2025, 44.4012], [-73.2025, 44.4006],
]] } }], coreAreas: [
  { type: 'Feature', properties: { dfm_id: 'brook-head', core_class: 'old-growth-candidate', name: 'Brook head' }, geometry: { type: 'Polygon', coordinates: [[[-73.205, 44.4], [-73.2025, 44.4], [-73.2025, 44.402], [-73.205, 44.402], [-73.205, 44.4]]] } },
  { type: 'Feature', properties: { dfm_id: 'old-hemlocks', core_class: 'old-growth-candidate', name: 'Old hemlocks' }, geometry: { type: 'Polygon', coordinates: [[[-73.1995, 44.4045], [-73.1965, 44.4045], [-73.1965, 44.4062], [-73.1995, 44.4062], [-73.1995, 44.4045]]] } },
] }, params: { minWidthM: 50, minWidthSource: 'Sample value' }, notes: 'Sample corridor' });
await main.act(reviewer, 'review_woodland_layers', { id: result.state.woodlandLayers.at(-1).id, decision: 'approve', note: 'Sample review' });
await main.act(steward, 'set_link', { link: 'cedar-brook' });
// The made-up valley shows once its plan is on this test server (docs/PICK_YOUR_PART.md).
await main.act(steward, 'set_design', { design: 'https://dendriticforest.com/designs/example-valley/' });
await writeFile(out, JSON.stringify({ origin: base, coopId: main.id, steward, reviewer, member }, null, 2), { mode: 0o600 });
console.log(`Sample co-op ready at ${base}. Sign-in details: ${out}`);
