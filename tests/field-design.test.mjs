// Field designs from the Contour Alley Designer design service. Invariants FD1 to FD8
// (lib/field-design.mjs) and DH1 to DH4 (server/design-host.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  FieldDesignError, hedgerowLinks, importReceipt, jobRequest, positionKeys, previewView, siteBundle, statusView, toLocalFrame,
} from '../lib/field-design.mjs';
import { seal } from '../lib/land-package.mjs';
import { DesignHostError, checkAddress, designHost } from '../server/design-host.mjs';

// A receipt the design service produced for a synthetic 12 x 14 hillside (two layouts).
const fixture = JSON.parse(await readFile(new URL('./field-design-receipt-fixture.json', import.meta.url), 'utf8'));
const copy = (value) => JSON.parse(JSON.stringify(value));
const expected = { jobId: fixture.job_id, engineVersion: fixture.engine.version, layoutIds: ['hedge-5', 'contour-30'] };
const months = Array.from({ length: 12 }, (_, i) => 10 + i);
const grid = { schema: 'ViridisFieldDEM-1', rows: 2, cols: 3, cell_m: 5, z: [1, 2, 3, 4, 5, 6], origin_m: [512300, 4912000], crs: 'EPSG:32618', vertical_datum: 'NAVD88', source: 'survey of a named farm', data_kind: 'measured' };
const inputs = () => ({
  site: { name: 'North field', land_cover: 'cropland', region: 'northeast', soil: { soc_tC_ha: 80, capacity_mm: 150 }, machinery_m: 5, owner: 'someone', parcel_id: 'P-1' },
  grid: copy(grid),
  climateNormals: { precip_mm_month: months, pet_hargreaves_mm_month: months, tmean_c: months, lat: 44.2, lon: -72.8, station: 'X' },
  wind: { summer: { W: 1 }, winter: { NW: 1 }, station: 'X' },
});
const refused = async (fn, invariant) => { await assert.rejects(async () => fn(), (error) => error instanceof FieldDesignError && error.invariant === invariant); };

await test('FD1 the bundle is in a local frame and the app keeps the placement', () => {
  const { bundle, placement } = siteBundle(inputs());
  assert.deepEqual(placement, { origin_m: [512300, 4912000], crs: 'EPSG:32618', rows: 2, cols: 3, cell_m: 5 });
  assert.deepEqual([bundle.field.origin_m, bundle.field.crs], [[0, 0], 'LOCAL']);
  assert.deepEqual(positionKeys(bundle), ['field.origin_m']);
  const text = JSON.stringify(bundle);
  for (const leak of ['512300', '4912000', 'EPSG', '44.2', '-72.8', 'named farm', 'someone', 'P-1', 'NAVD88']) assert.ok(!text.includes(leak), `bundle leaks ${leak}`);
  assert.deepEqual(Object.keys(bundle.site).sort(), ['land_cover', 'machinery_m', 'name', 'region', 'soil']);
  assert.deepEqual(toLocalFrame(grid).field.z, grid.z);
});

await test('FD1 a bundle or layout that still names a position is refused', async () => {
  const withSoilPosition = inputs();
  withSoilPosition.site.soil = { soc_tC_ha: 80, capacity_mm: 150, centroid: [1, 2] };
  await refused(() => siteBundle(withSoilPosition), 'FD1');
  const short = inputs();
  short.climateNormals.tmean_c = [1, 2];
  await refused(() => siteBundle(short), 'FD1');
  await refused(() => siteBundle({ ...inputs(), grid: { ...grid, rows: 1000, cols: 1000 } }), 'FD1');
  await refused(() => jobRequest({ siteId: 'site-' + 'a'.repeat(24), name: 'n', date: '2026-12-04', engineVersion: '0.8.0', layouts: [{ id: 'a', layout: { mode: 'straight', alley_m: 20, coordinates: [[1, 2]] } }] }), 'FD1');
});

await test('FD2 a job request is checked before it is sent', async () => {
  const ok = { siteId: 'site-' + 'a'.repeat(24), name: ' North field ', date: '2026-12-04', engineVersion: '0.8.0', layouts: [{ id: 'search' }, { id: 'hedge', label: 'Hedge', layout: { mode: 'perimeter_hedge', hedge_width_m: 10, planting: 'native' } }] };
  assert.deepEqual(jobRequest(ok), { site_id: ok.siteId, name: 'North field', date: '2026-12-04', engine_version: '0.8.0', layouts: [{ id: 'search' }, { id: 'hedge', label: 'Hedge', layout_override: ok.layouts[1].layout }] });
  for (const edit of [{ siteId: 'x' }, { name: '' }, { date: 'today' }, { engineVersion: undefined }, { layouts: [] }, { layouts: Array.from({ length: 9 }, (_, i) => ({ id: `l${i}` })) }, { layouts: [{ id: 'a' }, { id: 'a' }] }, { layouts: [{ id: '../a' }] }]) await refused(() => jobRequest({ ...ok, ...edit }), 'FD2');
});

await test('FD2 a receipt for another job, engine or layout list is refused', async () => {
  await refused(() => importReceipt(fixture, { ...expected, jobId: 'job-' + '0'.repeat(24) }), 'FD2');
  await refused(() => importReceipt(fixture, { ...expected, engineVersion: '0.0.1' }), 'FD2');
  await refused(() => importReceipt(fixture, { ...expected, layoutIds: ['contour-30', 'hedge-5'] }), 'FD2');
  await refused(() => importReceipt({ ...fixture, schema: 'Other-1' }, expected), 'FD2');
  await refused(() => importReceipt({ ...fixture, claim_class: 'measured' }, expected), 'FD2');
});

await test('FD3 FD5 FD7 FD8 a valid receipt imports with labels, a simulated note and a hedgerow link', async () => {
  const result = await importReceipt(fixture, expected);
  assert.equal(result.imported, 2);
  assert.equal(result.claimClass, 'simulated');
  assert.match(result.note, /model result/);
  const [hedge, alleys] = result.layouts;
  assert.equal(hedge.state, 'imported');
  for (const figure of [...hedge.figures, ...alleys.figures]) assert.ok(['measured', 'modelled', 'estimated', 'derived', 'stated'].includes(figure.label), `${figure.id} has no label`);
  assert.equal(hedge.figures.find((figure) => figure.id === 'field-area').label, 'derived');
  assert.equal(hedge.figures.find((figure) => figure.id === 'worst_case_net_tCO2e').label, 'modelled');
  assert.deepEqual(hedge.links.map(({ type, geometry, permanent }) => [type, geometry, permanent]), [['hedgerow', null, true]]);
  assert.equal(hedge.links[0].planting, 'native');
  assert.deepEqual(alleys.links, []);
  assert.equal(hedge.landPackageSha256, fixture.layouts[0].land_package.integrity.content_sha256);
  assert.ok(positionKeys(result).every((where) => where.endsWith('links.0.geometry')));          // the only one is the link's null geometry
  const confirmed = copy(fixture);
  confirmed.layouts[0].verdict = 'confirmed';
  assert.equal((await importReceipt(confirmed, expected)).layouts[0].verdict, 'confirmed (model)');
});

await test('FD3 a layout whose Land Package fails is refused with the reason; the other still imports', async () => {
  const edited = copy(fixture);
  edited.layouts[0].land_package.claims[0].value = 999999;                        // hash no longer matches
  const withLayer = copy(fixture);
  const pkg = withLayer.layouts[1].land_package;
  pkg.sources = { ...pkg.sources, survey: { title: 'A survey' } };
  pkg.layers = { rows: { sources: ['survey'], features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-72.8, 44.2] } }] } };
  withLayer.layouts[1].land_package = await seal(pkg);
  const first = await importReceipt(edited, expected);
  assert.deepEqual(first.layouts.map((layout) => layout.state), ['refused', 'imported']);
  assert.match(first.layouts[0].reason, /LP5/);
  assert.equal(first.layouts[0].landPackage, undefined);
  const second = await importReceipt(withLayer, expected);
  assert.deepEqual(second.layouts.map((layout) => layout.state), ['imported', 'refused']);
  assert.match(second.layouts[1].reason, /map layer/);
});

await test('FD4 a failed layout stays in the result with its reason', async () => {
  const failed = copy(fixture);
  failed.state = 'failed';
  failed.layouts[1] = { id: 'contour-30', label: 'Contour rows, 30 m alleys', error: 'ValueError: CA1: alley width must be a whole number of machinery passes', land_package: null, files: {} };
  const result = await importReceipt(failed, expected);
  assert.deepEqual(result.layouts.map((layout) => layout.state), ['imported', 'failed']);
  assert.match(result.layouts[1].reason, /CA1/);
  assert.equal(result.imported, 1);
});

await test('FD6 a preview shows geometry only', async () => {
  const preview = { schema: 'ContourPreview-1', engine: { name: 'contour-alley-designer', version: '0.8.0' }, claim_class: 'derived', exceptions: ['wider than the default range'], hedge_width_range: { min_m: 5, default_m: 5, max_m: 10 }, figures: { field_area_ha: 0.42, tree_area_ha: 0.1, tree_share: 0.24, hedge_area_ha: 0.1, hedge_share: 0.24, worst_case_net_tCO2e: 12, verdict: 'confirmed' }, geometry: { frame: 'local metres', field_outline: [[[0, 0], [1, 0], [1, 1]]] }, map_svg: '<svg/>' };
  const view = previewView(preview);
  assert.equal(view.label, 'derived');
  assert.deepEqual(Object.keys(view.figures).sort(), ['fieldAreaHa', 'hedgeAreaHa', 'hedgeShare', 'machineryPassesPerAlley', 'treeAreaHa', 'treeShare']);
  assert.ok(!JSON.stringify(view.figures).includes('12') && !JSON.stringify(view).includes('confirmed'));
  await refused(() => previewView({ ...preview, claim_class: 'simulated' }), 'FD6');
  await refused(() => previewView({ ...preview, figures: { ...preview.figures, centroid: [1, 2] } }), 'FD1');
  assert.deepEqual(hedgerowLinks({}), []);
});

await test('FD2 a status is read only for the job that was asked for', async () => {
  const status = { schema: 'ContourJobStatus-1', job_id: fixture.job_id, state: 'running', done: 1, total: 2, layouts: [{ id: 'hedge-5', state: 'done', error: null }, { id: 'contour-30', state: 'running' }] };
  assert.deepEqual(statusView(status, fixture.job_id), { jobId: fixture.job_id, state: 'running', done: 1, total: 2, finished: false, layouts: [{ id: 'hedge-5', state: 'done', error: null }, { id: 'contour-30', state: 'running', error: null }] });
  await refused(() => statusView(status, 'job-' + '1'.repeat(24)), 'FD2');
  await refused(() => statusView({ ...status, state: 'paused' }, fixture.job_id), 'FD2');
});

const token = 'k'.repeat(32);
const answer = (status, body, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });

await test('DH1 DH2 the address must be HTTPS and the token goes only there', async () => {
  for (const bad of ['http://design.example.org', 'https://user:pw@design.example.org', 'https://design.example.org/?a=1', 'ftp://x', 'nonsense']) assert.throws(() => checkAddress(bad), DesignHostError);
  assert.equal(checkAddress('https://design.example.org/'), 'https://design.example.org');
  assert.equal(checkAddress('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.throws(() => designHost({ address: 'https://design.example.org', token: 'short' }), DesignHostError);
  const seen = [];
  const host = designHost({ address: 'https://design.example.org', token, fetch: async (url, init) => { seen.push([url, init]); return answer(200, { ok: true }); } });
  await host.preview('site-' + 'a'.repeat(24), { mode: 'straight', alley_m: 20 });
  const [url, init] = seen[0];
  assert.equal(url, 'https://design.example.org/v1/preview');
  assert.equal(init.headers.authorization, `Bearer ${token}`);
  assert.equal(init.redirect, 'error');
  assert.ok(!url.includes(token) && !init.body.includes(token));
  await assert.rejects(() => host.status('job-../../etc'), DesignHostError);
  assert.equal(seen.length, 1);                                                     // a malformed id is never sent
});

await test('DH3 DH4 errors carry the service message and invariant, never the token', async () => {
  const replies = [
    answer(422, { error: `CA1: alley width must be a whole number of machinery passes ${token}`, invariant: null }),
    answer(429, { error: 'the job queue is full; try again later', retry_after_s: 300 }),
    answer(409, { error: 'the job has not finished', invariant: 'SV9' }),
    answer(200, '<html>report</html>', 'text/html; charset=utf-8'),
    answer(502, 'bad gateway', 'text/plain'),
  ];
  const host = designHost({ address: 'https://design.example.org', token, fetch: async () => replies.shift() });
  const jobId = 'job-' + 'b'.repeat(24);
  await assert.rejects(() => host.preview('site-' + 'a'.repeat(24), {}), (error) => error.status === 422 && /CA1/.test(error.message) && !error.message.includes(token));
  await assert.rejects(() => host.submit({}), (error) => error.status === 429 && error.retryAfterS === 300);
  await assert.rejects(() => host.receipt(jobId), (error) => error.status === 409 && error.invariant === 'SV9');
  assert.equal(await host.report(jobId, 'hedge-5'), '<html>report</html>');
  await assert.rejects(() => host.health(), (error) => error instanceof DesignHostError && error.status === 502);
  const down = designHost({ address: 'https://design.example.org', token, fetch: async () => { throw Object.assign(new Error(`connect failed ${token}`), { name: 'TypeError' }); } });
  await assert.rejects(() => down.health(), (error) => error instanceof DesignHostError && !error.message.includes(token));
  const slow = designHost({ address: 'https://design.example.org', token, fetch: async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); } });
  await assert.rejects(() => slow.health(), /DH3/);
});
