// Field-design server steps: invariants FS1 to FS6 (server/field-design.mjs), with both engine
// services faked. The receipt is the one the design service produced for a synthetic hillside.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ACTIONS, designableParcel, planResult, planStatus, preview, siteStatus, startPlan, startSite } from '../server/field-design.mjs';
import { DesignHostError } from '../server/design-host.mjs';
import { fieldDesignConfig } from '../lib/field-design-config.mjs';

const receipt = JSON.parse(await readFile(new URL('./field-design-receipt-fixture.json', import.meta.url), 'utf8'));
const ring = [[-95, 41], [-94.9976, 41], [-94.9976, 41.00135], [-95, 41.00135], [-95, 41]];
const SITE = 'site-' + 'a'.repeat(24);
const BUILD = 'build-' + 'b'.repeat(24);
const boundary = (extra = {}) => ({ id: 'b1', geometry: { type: 'Polygon', coordinates: [ring] }, externalSearchAllowed: true, status: 'submitted', createdBy: 'owner', ...extra });
const world = (parcel = {}) => ({
  members: [{ userId: 'owner', status: 'active', role: 'member' }, { userId: 'steward', status: 'active', role: 'steward' }, { userId: 'other', status: 'active', role: 'member' }, { userId: 'gone', status: 'left', role: 'member' }],
  parcels: [{ id: 'p-123456789', name: 'Grandma Smith home farm', landReference: 'Lot 7, Mill Road', notes: 'private', createdBy: 'owner', status: 'submitted', boundaries: [boundary()], ...parcel }],
});
const input = { parcelId: 'p-123456789', landCover: 'cropland', region: 'northeast' };
const previewAnswer = { schema: 'ContourPreview-1', engine: { name: 'contour-alley-designer', version: receipt.engine.version }, claim_class: 'derived', exceptions: [], hedge_width_range: null, figures: { field_area_ha: 3, tree_area_ha: 0.3, tree_share: 0.1, hedge_area_ha: 0, hedge_share: 0 }, geometry: { frame: 'local' }, map_svg: '<svg/>' };
const bundle = { schema: 'ContourSiteBundle-1', site: { name: 'Field p1234567' }, field: { origin_m: [0, 0], crs: 'LOCAL' }, climate_normals: {}, wind: {} };
function hosts(edit = {}) {
  const sent = [];
  const log = (name, value) => { sent.push([name, value]); };
  return {
    sent,
    siteHost: {
      startSiteBuild: async (request) => { log('site.start', request); return { build_id: BUILD, state: 'running' }; },
      siteBuild: async (id) => { log('site.get', id); return edit.build ?? { build_id: id, state: 'done', result: { bundle, private: { placement: { lon0: -95, lat0: 41 }, jurisdiction: { country: 'US', state: { name: 'Teststate', geoid: '99' }, county: { name: 'Test County', geoid: '99001' }, locality: { name: 'Testville town', geoid: '9900112345' } } }, summary: { limits: ['Soil figures are map-unit values.'] } } }; },
    },
    designHost: {
      addSite: async (value) => { log('design.addSite', value); return { site_id: SITE, field_area_ha: 3, landscape: { slope_class: 'rolling' }, hedge_width_range: { min_m: 5, default_m: 5, max_m: 10 } }; },
      options: async (id) => { log('design.options', id); return { options: [{ id: 'rows', title: 'Tree rows across the field', summary: 's', layout: { mode: 'parallel_contour', alley_m: 40 }, preview: previewAnswer }], skipped: [{ id: 'hedge', reason: 'plants 0.286 of the field' }], job_layouts: [{ id: 'designer-choice', label: 'The designer' }, { id: 'rows', label: 'Rows', layout_override: { mode: 'parallel_contour', alley_m: 40 } }] }; },
      preview: async (id, layout) => { log('design.preview', [id, layout]); if (edit.previewError) throw edit.previewError; return previewAnswer; },
      submit: async (request) => { log('design.submit', request); return { schema: 'ContourJobStatus-1', job_id: receipt.job_id, state: 'queued', done: 0, total: 2, layouts: request.layouts.map(({ id }) => ({ id, state: 'queued' })) }; },
      status: async (id) => ({ schema: 'ContourJobStatus-1', job_id: id, state: 'done', done: 2, total: 2, layouts: [{ id: 'hedge-5', state: 'done' }, { id: 'contour-30', state: 'done' }] }),
      receipt: async () => edit.receipt ?? receipt,
    },
    engineVersion: receipt.engine.version,
    today: '2026-12-05',
  };
}
const denied = (status) => (error) => error.status === status;

await test('FS1 only the member who drew the parcel, or a steward, may design it', async () => {
  const state = world();
  assert.equal(designableParcel(state, 'owner', input.parcelId).boundary.id, 'b1');
  assert.equal(designableParcel(state, 'steward', input.parcelId).parcel.id, input.parcelId);
  assert.throws(() => designableParcel(state, 'other', input.parcelId), denied(403));
  assert.throws(() => designableParcel(state, 'gone', input.parcelId), denied(403));
  assert.throws(() => designableParcel(state, 'stranger', input.parcelId), denied(403));
  assert.throws(() => designableParcel(state, 'owner', 'p-none'), denied(404));
  assert.throws(() => designableParcel(world({ status: 'withdrawn' }), 'owner', input.parcelId), denied(409));
  assert.throws(() => designableParcel(world({ boundaries: [boundary({ status: 'rejected' })] }), 'owner', input.parcelId), denied(409));
  assert.throws(() => designableParcel(world({ boundaries: [] }), 'owner', input.parcelId), denied(409));
  const h = hosts();
  for (const [name, action] of Object.entries(ACTIONS)) await assert.rejects(() => action(state, 'other', { ...input, siteId: SITE, jobId: receipt.job_id, buildId: BUILD, layout: { mode: 'straight' }, layouts: [{ id: 'a' }], layoutIds: [] }, h), denied(403), name);
  assert.deepEqual(h.sent, []);                                              // nothing reached either service
});

await test('FS2 the outline leaves only with consent, and only to the site service', async () => {
  for (const edit of [{ externalSearchAllowed: false }, { consentRevokedAt: '2026-12-01' }]) {
    const h = hosts();
    await assert.rejects(() => startSite(world({ boundaries: [boundary(edit)] }), 'owner', input, h), denied(403));
    assert.deepEqual(h.sent, []);
  }
  const h = hosts();
  for (const bad of [{ landCover: 'car_park' }, { region: 'mars' }, { machineryM: 0 }]) await assert.rejects(() => startSite(world(), 'owner', { ...input, ...bad }, h), denied(422));
  assert.deepEqual(h.sent, []);
  assert.deepEqual(await startSite(world(), 'owner', input, h), { buildId: BUILD, state: 'running', boundaryId: 'b1' });
  assert.deepEqual(h.sent, [['site.start', { outline: ring, name: 'Field p1234567', land_cover: 'cropland', region: 'northeast', machinery_m: 5 }]]);
});

await test('FS2 the newest boundary that was not rejected is the one used', async () => {
  const newer = [[-95, 41], [-94.99, 41], [-94.99, 41.002], [-95, 41]];
  const h = hosts();
  await startSite(world({ boundaries: [boundary(), boundary({ id: 'b2', geometry: { type: 'Polygon', coordinates: [newer] }, status: 'reviewed' }), boundary({ id: 'b3', status: 'rejected' })] }), 'owner', input, h);
  assert.deepEqual(h.sent[0][1].outline, newer);
});

await test('FS3 neither service is sent the parcel name, land reference, notes, outline or placement beyond its part', async () => {
  const h = hosts();
  const state = world();
  await startSite(state, 'owner', input, h);
  const done = await siteStatus(state, 'owner', { ...input, buildId: BUILD }, h);
  await preview(state, 'owner', { ...input, siteId: SITE, layout: { mode: 'parallel_contour', alley_m: 40 } }, h);
  await startPlan(state, 'owner', { ...input, siteId: SITE, layouts: done.jobLayouts }, h);
  const all = JSON.stringify(h.sent);
  for (const secret of ['Grandma', 'Mill Road', 'private', 'owner']) assert.ok(!all.includes(secret), `a service was sent ${secret}`);
  const toDesign = JSON.stringify(h.sent.filter(([name]) => name.startsWith('design.')));
  for (const secret of ['-95', '41.00', 'lon0', 'placement', 'Teststate', 'Test County', 'Testville']) assert.ok(!toDesign.includes(secret), `the design service was sent ${secret}`);
  const leaky = hosts({ build: { state: 'done', result: { bundle: { ...bundle, field: { origin_m: [0, 0], centroid: [-95, 41] } }, private: { placement: {} }, summary: {} } } });
  await assert.rejects(() => siteStatus(state, 'owner', { ...input, buildId: BUILD }, leaky), denied(502));
  assert.ok(!leaky.sent.some(([name]) => name === 'design.addSite'));
});

await test('FS4 FS5 a finished site gives the placement and ready options to the person allowed', async () => {
  const h = hosts();
  const done = await siteStatus(world(), 'steward', { ...input, buildId: BUILD }, h);
  assert.equal(done.state, 'done');
  assert.deepEqual(done.placement, { lon0: -95, lat0: 41 });
  assert.equal(done.jurisdiction.place, 'Testville town, Test County, Teststate');
  assert.match(done.jurisdiction.lines[1], /has not checked this plan/);
  assert.equal(done.siteId, SITE);
  assert.deepEqual(done.options.map(({ id, preview: p }) => [id, p.label, p.figures.treeShare]), [['rows', 'derived', 0.1]]);
  assert.deepEqual(done.notOffered, [{ id: 'hedge', reason: 'plants 0.286 of the field' }]);
  assert.deepEqual(done.jobLayouts, [{ id: 'designer-choice', label: 'The designer' }, { id: 'rows', label: 'Rows', layout: { mode: 'parallel_contour', alley_m: 40 } }]);
  assert.deepEqual(await siteStatus(world(), 'owner', { ...input, buildId: BUILD }, hosts({ build: { state: 'running' } })), { state: 'running' });
  assert.deepEqual(await siteStatus(world(), 'owner', { ...input, buildId: BUILD }, hosts({ build: { state: 'failed', error: { source: 'soil', message: 'soil: the soil survey service did not answer' } } })), { state: 'failed', reason: 'soil: the soil survey service did not answer', source: 'soil' });
});

await test('FS5 a service refusal keeps its reason; an outage becomes one plain message', async () => {
  const state = world();
  const refusal = hosts({ previewError: new DesignHostError('CA1: alley width must be a whole number of machinery passes', { status: 422 }) });
  await assert.rejects(() => preview(state, 'owner', { ...input, siteId: SITE, layout: { mode: 'parallel_contour', alley_m: 32 } }, refusal), (error) => error.status === 422 && /CA1/.test(error.message));
  const outage = hosts({ previewError: new DesignHostError('the design service could not be reached') });
  await assert.rejects(() => preview(state, 'owner', { ...input, siteId: SITE, layout: { mode: 'straight', alley_m: 20 } }, outage), (error) => error.status === 502 && /Try again/.test(error.message));
  await assert.rejects(() => preview(state, 'owner', { ...input, siteId: 'nope', layout: { mode: 'straight' } }, hosts()), denied(409));
  await assert.rejects(() => preview(state, 'owner', { ...input, siteId: SITE, layout: { mode: 'spiral' } }, hosts()), denied(422));
});

await test('FS6 a plan is pinned to the configured engine and its receipt is checked', async () => {
  const state = world();
  const h = hosts();
  const layouts = [{ id: 'hedge-5', layout: { mode: 'perimeter_hedge', hedge_width_m: 5, planting: 'native' } }, { id: 'contour-30', layout: { mode: 'parallel_contour', alley_m: 30 } }];
  const started = await startPlan(state, 'owner', { ...input, siteId: SITE, layouts }, h);
  assert.deepEqual([started.jobId, started.state, started.layoutIds], [receipt.job_id, 'queued', ['hedge-5', 'contour-30']]);
  const [, request] = h.sent.at(-1);
  assert.deepEqual([request.engine_version, request.date, request.name, request.site_id], [receipt.engine.version, '2026-12-05', 'Field p1234567', SITE]);
  assert.equal((await planStatus(state, 'owner', { ...input, jobId: receipt.job_id }, h)).finished, true);
  const result = await planResult(state, 'owner', { ...input, jobId: receipt.job_id, layoutIds: started.layoutIds }, h);
  assert.equal(result.imported, 2);
  assert.equal(result.claimClass, 'simulated');
  await assert.rejects(() => planResult(state, 'owner', { ...input, jobId: receipt.job_id, layoutIds: ['contour-30', 'hedge-5'] }, h), denied(422));
  await assert.rejects(() => planResult(state, 'owner', { ...input, jobId: receipt.job_id, layoutIds: started.layoutIds }, { ...h, engineVersion: '9.9.9' }), denied(422));
  await assert.rejects(() => startPlan(state, 'owner', { ...input, siteId: SITE, layouts: [] }, h), denied(422));
});

await test('field designs are off unless every setting is present', () => {
  const full = { VERGE_DESIGN_HOST_URL: 'https://design.example.org', VERGE_SITE_HOST_URL: 'https://site.example.org', VERGE_DESIGN_HOST_TOKEN: 't'.repeat(32), VERGE_DESIGN_ENGINE_VERSION: '0.8.0' };
  assert.equal(fieldDesignConfig({}), null);
  for (const key of Object.keys(full)) assert.equal(fieldDesignConfig({ ...full, [key]: '' }), null, key);
  assert.deepEqual(fieldDesignConfig(full), { designAddress: full.VERGE_DESIGN_HOST_URL, siteAddress: full.VERGE_SITE_HOST_URL, token: full.VERGE_DESIGN_HOST_TOKEN, engineVersion: '0.8.0' });
});

// Saving a design with its parcel: FD9, FD10 and the workspace commands.
import { applyCommand, memberView, newWorkspace } from '../lib/network.mjs';
import { designToSave } from '../server/field-design.mjs';
import { savedDesign } from '../lib/field-design.mjs';

function coop() {
  let s = newWorkspace({ name: 'Test conservation co-op', region: 'Test region', summary: 'Synthetic test only', displayName: 'Founding steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = { id: 'owner' }, context = {}) => { s = applyCommand(s, actor, { op, payload }, 100 + n, `id-${n++}`, context); return s.audit.at(-1).id; };
  run('update_coop', { name: s.name, region: s.region, summary: s.summary, visibility: 'public' });
  return { get s() { return s; }, run };
}
const imported = await importedResult();
async function importedResult() {
  const h = hosts();
  return planResult(world(), 'owner', { ...input, jobId: receipt.job_id, layoutIds: ['hedge-5', 'contour-30'] }, h);
}

await test('FD9 a saved design is built from the checked receipt and holds no position', async () => {
  const record = savedDesign(imported, 'hedge-5', { mode: 'perimeter_hedge', hedge_width_m: 5, planting: 'native' });
  assert.deepEqual([record.jobId, record.layoutId, record.claimClass, record.engine.version], [receipt.job_id, 'hedge-5', 'simulated', receipt.engine.version]);
  assert.equal(record.landPackageSha256, receipt.layouts[0].land_package.integrity.content_sha256);
  assert.equal(record.landPackage.integrity.content_sha256, record.landPackageSha256);
  assert.ok(record.figures.every((figure) => figure.label));
  assert.ok(!/lon0|lat0|origin_m/.test(JSON.stringify(record)));
  assert.throws(() => savedDesign(imported, 'nope'), /imported/);
  const failed = { ...imported, layouts: [{ id: 'hedge-5', state: 'failed', reason: 'x' }] };
  assert.throws(() => savedDesign(failed, 'hedge-5'), /imported/);
  assert.throws(() => savedDesign(imported, 'hedge-5', { mode: 'straight', coordinates: [[1, 2]] }), /position/);
  const viaServer = await designToSave(world(), 'owner', { ...input, jobId: receipt.job_id, layoutIds: ['hedge-5', 'contour-30'], layoutId: 'contour-30' }, hosts());
  assert.equal(viaServer.layoutId, 'contour-30');
  await assert.rejects(() => designToSave(world(), 'other', { ...input, jobId: receipt.job_id, layoutIds: ['hedge-5', 'contour-30'], layoutId: 'hedge-5' }, hosts()), denied(403));
  await assert.rejects(() => designToSave(world(), 'owner', { ...input, jobId: receipt.job_id, layoutIds: ['hedge-5', 'contour-30'], layoutId: 'missing' }, hosts()), denied(422));
});

await test('FD9 the workspace keeps a design only from the server, for the parcel owner or a steward', () => {
  const f = coop();
  const projectId = f.run('create_project', { name: 'Hedges', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Neighbour' }, { id: 'neighbour' }), status: 'active' });
  const parcelId = f.run('record_parcel', { projectId, name: 'North field', landReference: 'Synthetic lot', areaSquareMetres: 30000, consentReference: 'Owner consent on file' });
  const fieldDesign = savedDesign(imported, 'hedge-5');
  const payload = { parcelId, jobId: receipt.job_id, layoutId: 'hedge-5' };
  assert.throws(() => f.run('save_field_design', payload), /finished plan/);                         // no server context
  assert.throws(() => f.run('save_field_design', { ...payload, design: fieldDesign }), /finished plan/);   // a body cannot supply it
  assert.throws(() => f.run('save_field_design', { ...payload, layoutId: 'contour-30' }, { id: 'owner' }, { fieldDesign }), /finished plan/);
  assert.throws(() => f.run('save_field_design', payload, { id: 'neighbour' }, { fieldDesign }), /steward/);
  const id = f.run('save_field_design', payload, { id: 'owner' }, { fieldDesign });
  const kept = f.s.fieldDesigns[0];
  assert.deepEqual([kept.id, kept.parcelId, kept.shared, kept.createdBy, kept.verdict], [id, parcelId, false, 'owner', fieldDesign.verdict]);
  assert.throws(() => f.run('save_field_design', payload, { id: 'owner' }, { fieldDesign }), /already saved/);
  assert.equal(f.s.audit.at(-1).action, 'save_field_design');
});

await test('FD10 a design stays with its parcel until the owner shares it, and a shared one hides the parcel', () => {
  const f = coop();
  const projectId = f.run('create_project', { name: 'Hedges', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Neighbour' }, { id: 'neighbour' }), status: 'active' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Landowner' }, { id: 'landowner' }), status: 'active' });
  const parcelId = f.run('record_parcel', { projectId, name: 'North field', landReference: 'Synthetic lot', areaSquareMetres: 30000, consentReference: 'Owner consent on file' }, { id: 'landowner' });
  const id = f.run('save_field_design', { parcelId, jobId: receipt.job_id, layoutId: 'hedge-5' }, { id: 'landowner' }, { fieldDesign: savedDesign(imported, 'hedge-5') });
  assert.equal(memberView(f.s, 'landowner').state.fieldDesigns.length, 1);
  assert.deepEqual(memberView(f.s, 'owner').state.fieldDesigns, []);                                       // FD12: the steward too, until shared
  assert.deepEqual(memberView(f.s, 'neighbour').state.fieldDesigns, []);
  assert.throws(() => f.run('share_field_design', { id, shared: true }, { id: 'neighbour' }), /Only the member who recorded this land/);
  f.run('share_field_design', { id, shared: true }, { id: 'landowner' });
  const [seen] = memberView(f.s, 'neighbour').state.fieldDesigns;
  assert.deepEqual([seen.id, seen.shared, seen.claimClass], [id, true, 'simulated']);
  for (const hidden of ['parcelId', 'boundaryId', 'landPackage', 'createdBy', 'jobId', 'layout']) assert.equal(seen[hidden], undefined, hidden);
  assert.ok(seen.figures.length && seen.figures.every((figure) => figure.label));
  f.run('share_field_design', { id, shared: false }, { id: 'landowner' });
  assert.deepEqual(memberView(f.s, 'neighbour').state.fieldDesigns, []);
  f.run('remove_field_design', { id }, { id: 'landowner' });
  assert.deepEqual(f.s.fieldDesigns, []);
});

await test('FD11 a design a steward saves is a proposal until the landowner accepts it; only the landowner shares', () => {
  const f = coop();
  const projectId = f.run('create_project', { name: 'Hedges', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Neighbour' }, { id: 'neighbour' }), status: 'active' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Landowner' }, { id: 'landowner' }), status: 'active' });
  const parcelId = f.run('record_parcel', { projectId, name: 'North field', landReference: 'Synthetic lot', areaSquareMetres: 30000, consentReference: 'Owner consent on file' }, { id: 'landowner' });
  const save = (layoutId, actor) => f.run('save_field_design', { parcelId, jobId: receipt.job_id, layoutId }, actor, { fieldDesign: savedDesign(imported, layoutId) });
  const own = save('hedge-5', { id: 'landowner' });
  const proposed = save('contour-30', { id: 'owner' });                                              // the founding steward
  const byId = (id) => f.s.fieldDesigns.find((x) => x.id === id);
  assert.deepEqual([byId(own).accepted, byId(proposed).accepted, byId(proposed).acceptedAt], [true, false, null]);
  assert.throws(() => f.run('share_field_design', { id: proposed, shared: true }, { id: 'owner' }), /Only the member who recorded this land/);
  assert.throws(() => f.run('accept_field_design', { id: proposed }, { id: 'owner' }), /Only the member who recorded this land/);
  assert.throws(() => f.run('accept_field_design', { id: proposed }, { id: 'neighbour' }), /Only the member who recorded this land/);
  assert.throws(() => f.run('share_field_design', { id: proposed, shared: true }, { id: 'landowner' }), /Accept the design/);
  assert.throws(() => f.run('accept_field_design', { id: own }, { id: 'landowner' }), /already accepted/);
  const forced = structuredClone(f.s);                                                               // even a stored share flag shows nothing unaccepted
  forced.fieldDesigns.find((x) => x.id === proposed).shared = true;
  assert.deepEqual(memberView(forced, 'neighbour').state.fieldDesigns, []);
  f.run('accept_field_design', { id: proposed }, { id: 'landowner' });
  assert.equal(byId(proposed).accepted, true);
  f.run('share_field_design', { id: proposed, shared: true }, { id: 'landowner' });
  assert.deepEqual(memberView(f.s, 'neighbour').state.fieldDesigns.map((x) => x.id), [proposed]);
  f.run('remove_field_design', { id: proposed }, { id: 'owner' });                                   // a steward may withdraw a proposal
  assert.deepEqual(f.s.fieldDesigns.map((x) => x.id), [own]);
});

await test('FD12 a steward neither sees nor removes a landowner\'s plan until it is shared', () => {
  const f = coop();
  const projectId = f.run('create_project', { name: 'Hedges', summary: 'Synthetic', region: 'Synthetic region', kind: 'ecohedge' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Landowner' }, { id: 'landowner' }), status: 'active' });
  const parcelId = f.run('record_parcel', { projectId, name: 'North field', landReference: 'Synthetic lot', areaSquareMetres: 30000, consentReference: 'Owner consent on file' }, { id: 'landowner' });
  const save = (layoutId, actor) => f.run('save_field_design', { parcelId, jobId: receipt.job_id, layoutId }, actor, { fieldDesign: savedDesign(imported, layoutId) });
  const own = save('hedge-5', { id: 'landowner' });
  const proposal = save('contour-30', { id: 'owner' });
  // the steward still sees the land, to review it, and their own proposal, but not the landowner's own plan
  assert.ok(memberView(f.s, 'owner').state.parcels.some((p) => p.id === parcelId));
  assert.deepEqual(memberView(f.s, 'owner').state.fieldDesigns.map((x) => x.id), [proposal]);
  assert.deepEqual(memberView(f.s, 'landowner').state.fieldDesigns.map((x) => x.id).toSorted((a, b) => a.localeCompare(b)), [own, proposal].toSorted((a, b) => a.localeCompare(b)));
  assert.throws(() => f.run('remove_field_design', { id: own }, { id: 'owner' }), /belongs to the landowner until they share it/);
  // shared: the steward sees it whole, with its land, and may take it down
  f.run('share_field_design', { id: own, shared: true }, { id: 'landowner' });
  const seen = memberView(f.s, 'owner').state.fieldDesigns.find((x) => x.id === own);
  assert.equal(seen.parcelId, parcelId);
  f.run('remove_field_design', { id: own }, { id: 'owner' });
  assert.deepEqual(f.s.fieldDesigns.map((x) => x.id), [proposal]);
  // a steward withdraws their own proposal, shared or not; the landowner removes anything on their land
  f.run('remove_field_design', { id: proposal }, { id: 'owner' });
  assert.deepEqual(f.s.fieldDesigns, []);
});
