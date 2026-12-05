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
      siteBuild: async (id) => { log('site.get', id); return edit.build ?? { build_id: id, state: 'done', result: { bundle, private: { placement: { lon0: -95, lat0: 41 } }, summary: { limits: ['Soil figures are map-unit values.'] } } }; },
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
  for (const secret of ['-95', '41.00', 'lon0', 'placement']) assert.ok(!toDesign.includes(secret), `the design service was sent ${secret}`);
  const leaky = hosts({ build: { state: 'done', result: { bundle: { ...bundle, field: { origin_m: [0, 0], centroid: [-95, 41] } }, private: { placement: {} }, summary: {} } } });
  await assert.rejects(() => siteStatus(state, 'owner', { ...input, buildId: BUILD }, leaky), denied(502));
  assert.ok(!leaky.sent.some(([name]) => name === 'design.addSite'));
});

await test('FS4 FS5 a finished site gives the placement and ready options to the person allowed', async () => {
  const h = hosts();
  const done = await siteStatus(world(), 'steward', { ...input, buildId: BUILD }, h);
  assert.equal(done.state, 'done');
  assert.deepEqual(done.placement, { lon0: -95, lat0: 41 });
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
