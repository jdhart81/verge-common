// Field designs from Contour Alley Designer (https://github.com/viridisconservation/contour-alley-designer).
// The designer is Python and runs as a separate design service; this file is everything the app needs
// around it and is pure: it makes no request and stores nothing. Invariants:
//  FD1 position stays here: what goes to the design service is a field grid in a local frame, and a
//      bundle or job request that still names a position is refused before it is sent;
//  FD2 a receipt is accepted only for the job that was asked for, from the engine version that was pinned;
//  FD3 a layout is imported only when its Land Package validates, hash included, holds no map layer
//      and declares no personal data; a layout that fails this is listed as refused, with the reason;
//  FD4 a failed layout stays in the result as failed, with its reason; the others still import;
//  FD5 every figure keeps its label (derived, modelled, estimated) beside the number;
//  FD6 a preview is geometry: carbon, money and the verdict are read only from a scored receipt;
//  FD7 results say "simulated"; "confirmed (model)" is never shortened to "confirmed";
//  FD8 a hedge arrives as a hedgerow link with no geometry; the app places it on the parcel it holds;
//  FD9 a saved design is built on the server from an imported receipt and holds no position;
//  FD10 a shared design shows other members its figures and labels, never the parcel it belongs to;
//  FD11 the land is the landowner's: a design someone else saves for a parcel is a proposal until
//       the member who recorded the parcel accepts it, and only that member can share it.
import { CLAIM_KINDS, validate } from './land-package.mjs';

export const ENGINE = 'contour-alley-designer';
export const GENERATOR = 'Contour Alley Designer';
export const BUNDLE_SCHEMA = 'ContourSiteBundle-1';
export const RECEIPT_SCHEMA = 'ContourReceipt-1';
export const STATUS_SCHEMA = 'ContourJobStatus-1';
export const PREVIEW_SCHEMA = 'ContourPreview-1';
export const MAX_LAYOUTS = 8;
export const MAX_FIELD_CELLS = 40000;
export const POSITION_KEYS = Object.freeze(['lat', 'lon', 'lng', 'latitude', 'longitude', 'origin_m', 'bbox', 'geometry', 'coordinates', 'centroid', 'address', 'parcel_id']);
export const MODES = Object.freeze(['parallel_contour', 'true_contour', 'straight', 'perimeter_hedge']);
const JOB_ID = /^job-[0-9a-f]{24}$/;
const SITE_ID = /^site-[0-9a-f]{24}$/;
const LAYOUT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const SITE_FIELDS = ['name', 'land_cover', 'region', 'soil', 'machinery_m', 'row_m'];
const MODEL_FIGURES = ['verdict', 'worst_case_net_tCO2e', 'worst_case_score_usd', 'plants_total'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export class FieldDesignError extends Error {
  constructor(message, invariant) { super(message); this.name = 'FieldDesignError'; this.invariant = invariant; }
}

// Every place in a value that names a position (FD1).
export function positionKeys(value, path = '') {
  if (Array.isArray(value)) return value.flatMap((item, i) => (item !== null && typeof item === 'object' ? positionKeys(item, `${path}${i}.`) : []));
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, inner]) => [
    ...(POSITION_KEYS.includes(key.toLowerCase()) ? [`${path}${key}`] : []),
    ...positionKeys(inner, `${path}${key}.`),
  ]);
}

// FD1: split a field grid into what the design service may see and what the app keeps.
// `grid` is a ViridisFieldDEM-1 object as the site builder made it, with its real origin and CRS.
export function toLocalFrame(grid) {
  if (!isObject(grid) || grid.schema !== 'ViridisFieldDEM-1') throw new FieldDesignError('the field grid must be a ViridisFieldDEM-1 object', 'FD1');
  const { rows, cols, cell_m: cell } = grid;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || rows * cols > MAX_FIELD_CELLS) throw new FieldDesignError(`the field grid must have 1 to ${MAX_FIELD_CELLS} cells`, 'FD1');
  if (!isNumber(cell) || cell <= 0) throw new FieldDesignError('the field grid needs a positive cell size', 'FD1');
  if (!Array.isArray(grid.z) || grid.z.length !== rows * cols) throw new FieldDesignError('the field grid needs one elevation per cell', 'FD1');
  const placement = { origin_m: grid.origin_m ?? null, crs: grid.crs ?? null, rows, cols, cell_m: cell };
  const field = { ...grid, origin_m: [0, 0], crs: 'LOCAL', source: 'field grid in a local frame', vertical_datum: 'relative' };
  return { field, placement };
}

// FD1: the bundle the design service takes. Throws if anything in it still names a position.
export function siteBundle({ site, grid, climateNormals, wind }) {
  if (!isObject(site)) throw new FieldDesignError('site details are required', 'FD1');
  const { field, placement } = toLocalFrame(grid);
  const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));
  const bundle = {
    schema: BUNDLE_SCHEMA,
    site: pick(site, SITE_FIELDS),
    field,
    climate_normals: pick(climateNormals, ['precip_mm_month', 'pet_hargreaves_mm_month', 'tmean_c', 'snowfall_mm_month']),
    wind: pick(wind, ['annual', 'summer', 'winter']),
  };
  for (const key of ['name', 'land_cover', 'region', 'soil', 'machinery_m']) if (bundle.site[key] === undefined) throw new FieldDesignError(`site needs ${key}`, 'FD1');
  for (const key of ['precip_mm_month', 'pet_hargreaves_mm_month', 'tmean_c']) if (!Array.isArray(bundle.climate_normals[key]) || bundle.climate_normals[key].length !== 12) throw new FieldDesignError(`climate normals need twelve monthly values of ${key}`, 'FD1');
  for (const key of ['summer', 'winter']) if (!isObject(bundle.wind[key])) throw new FieldDesignError(`wind needs a ${key} rose`, 'FD1');
  const named = positionKeys(bundle).filter((where) => where !== 'field.origin_m');
  if (named.length) throw new FieldDesignError(`the bundle still names a position at ${named.join(', ')}`, 'FD1');
  return { bundle, placement };
}

// One layout in the engine's layout_override shape, checked for shape only; the engine checks the rest.
export function checkLayout(layout) {
  if (!isObject(layout) || !MODES.includes(layout.mode)) throw new FieldDesignError(`a layout needs a mode from ${MODES.join(', ')}`, 'FD1');
  if (positionKeys(layout).length) throw new FieldDesignError('a layout must not name a position', 'FD1');
  for (const key of ['alley_m', 'row_m', 'hedge_width_m', 'bearing_deg']) if (layout[key] !== undefined && layout[key] !== null && !isNumber(layout[key])) throw new FieldDesignError(`${key} must be a number`, 'FD1');
  return layout;
}

// The body of a scored-job request. `layouts` is [{ id, label?, layout? }]; no layout means the designer searches.
export function jobRequest({ siteId, name, date, engineVersion, layouts }) {
  if (!SITE_ID.test(siteId ?? '')) throw new FieldDesignError('a job needs the site id the design service gave', 'FD2');
  if (typeof name !== 'string' || !name.trim() || name.length > 120) throw new FieldDesignError('a job needs a name of 1 to 120 characters', 'FD2');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new FieldDesignError('a job needs a date as YYYY-MM-DD', 'FD2');
  if (typeof engineVersion !== 'string' || !engineVersion) throw new FieldDesignError('a job pins the engine version', 'FD2');
  if (!Array.isArray(layouts) || !layouts.length || layouts.length > MAX_LAYOUTS) throw new FieldDesignError(`a job takes 1 to ${MAX_LAYOUTS} layouts`, 'FD2');
  const seen = new Set();
  const out = layouts.map(({ id, label, layout }) => {
    if (!LAYOUT_ID.test(id ?? '') || seen.has(id)) throw new FieldDesignError(`layout id ${JSON.stringify(id)} must be unique, lower case and file safe`, 'FD2');
    seen.add(id);
    return { id, ...(label ? { label: String(label).slice(0, 120) } : {}), ...(layout ? { layout_override: checkLayout(layout) } : {}) };
  });
  return { site_id: siteId, name: name.trim(), date, engine_version: engineVersion, layouts: out };
}

// FD6: what a preview may show. Geometry and its figures only.
export function previewView(preview) {
  if (!isObject(preview) || preview.schema !== PREVIEW_SCHEMA || preview.engine?.name !== ENGINE || preview.claim_class !== 'derived') throw new FieldDesignError('not a layout preview from the designer', 'FD6');
  const { geometry: frame, ...rest } = preview;
  if (positionKeys(rest).length) throw new FieldDesignError('the preview names a position', 'FD1');
  const f = preview.figures ?? {};
  return {
    engineVersion: preview.engine.version,
    label: 'derived',
    note: 'Geometry only. Carbon, money and the verdict come from a scored run of this layout.',
    figures: { fieldAreaHa: f.field_area_ha, treeAreaHa: f.tree_area_ha, treeShare: f.tree_share, hedgeAreaHa: f.hedge_area_ha, hedgeShare: f.hedge_share, machineryPassesPerAlley: f.machinery_passes_per_alley ?? null },
    exceptions: Array.isArray(preview.exceptions) ? preview.exceptions.map(String) : [],
    hedgeWidthRange: preview.hedge_width_range ?? null,
    frame: frame ?? null,
    mapSvg: typeof preview.map_svg === 'string' ? preview.map_svg : null,
  };
}

// The status of a job, checked against the job that was asked for (FD2).
export function statusView(status, jobId) {
  if (!isObject(status) || status.schema !== STATUS_SCHEMA || status.job_id !== jobId || !JOB_ID.test(jobId ?? '')) throw new FieldDesignError('the status is not for the job that was asked for', 'FD2');
  if (!['queued', 'running', 'done', 'failed'].includes(status.state) || !Array.isArray(status.layouts)) throw new FieldDesignError('the status is malformed', 'FD2');
  // PW1: a place in line is passed on only for a waiting job, and only as the service's own counts.
  const place = (value) => (status.state === 'queued' && Number.isInteger(value) && value >= 0 && value <= 1000 ? value : null);
  const ahead = place(status.ahead);
  const layoutsAhead = ahead === null ? null : place(status.layouts_ahead);
  return { jobId, state: status.state, done: status.done, total: status.total, finished: ['done', 'failed'].includes(status.state), ...(ahead === null ? {} : { ahead, ...(layoutsAhead === null ? {} : { layoutsAhead }) }), layouts: status.layouts.map(({ id, state, error }) => ({ id, state, error: error ?? null })) };
}

const verdictText = (verdict) => (verdict === 'confirmed' ? 'confirmed (model)' : String(verdict ?? 'not scored'));        // FD7

// FD8: the hedge a layout plants, as the corridor side reads it.
export function hedgerowLinks(pkg) {
  const links = pkg?.extensions?.contour?.links;
  return Array.isArray(links) ? links.filter((link) => link?.type === 'hedgerow').map(({ placement, width_m: widthM, planting, area_m2: areaM2, permanent }) => ({ type: 'hedgerow', placement, widthM, planting, areaM2, permanent: permanent === true, geometry: null })) : [];
}

// FD2 to FD8: check a receipt and return what the app may store and show.
// `expected` is { jobId, engineVersion, layoutIds } from the request the app made.
export async function importReceipt(receipt, expected) {
  if (!isObject(receipt) || receipt.schema !== RECEIPT_SCHEMA) throw new FieldDesignError('not a field-design receipt', 'FD2');
  if (!JOB_ID.test(expected?.jobId ?? '') || receipt.job_id !== expected.jobId) throw new FieldDesignError('the receipt is not for the job that was asked for', 'FD2');
  if (receipt.engine?.name !== ENGINE || receipt.engine?.version !== expected.engineVersion) throw new FieldDesignError(`the receipt is from ${receipt.engine?.name} ${receipt.engine?.version}, not the pinned ${ENGINE} ${expected.engineVersion}`, 'FD2');
  if (receipt.claim_class !== 'simulated' || !['done', 'failed'].includes(receipt.state) || !Array.isArray(receipt.layouts)) throw new FieldDesignError('the receipt is malformed', 'FD2');
  const ids = receipt.layouts.map((layout) => layout?.id);
  if (ids.length !== expected.layoutIds?.length || ids.some((id, i) => id !== expected.layoutIds[i])) throw new FieldDesignError('the receipt does not hold the layouts that were asked for, in order', 'FD2');
  const layouts = [];
  for (const row of receipt.layouts) {
    const base = { id: row.id, label: String(row.label ?? row.id).slice(0, 120) };
    if (row.error) { layouts.push({ ...base, state: 'failed', reason: String(row.error).slice(0, 500) }); continue; }       // FD4
    const pkg = row.land_package;
    const problems = [];
    const { errors } = isObject(pkg) ? await validate(pkg) : { errors: ['no Land Package'] };
    problems.push(...errors.slice(0, 5));
    if (!problems.length) {
      if (Object.keys(pkg.layers).length) problems.push('the Land Package holds a map layer');
      if (pkg.privacy.personal_data !== false) problems.push('the Land Package declares personal data');
      if (pkg.subject.kind !== 'field') problems.push('the Land Package is not about a field');
      if (pkg.generator?.tool !== GENERATOR || pkg.generator?.version !== receipt.engine.version) problems.push('the Land Package was not written by the pinned designer');
      if (pkg.claims.some((claim) => !CLAIM_KINDS.includes(claim.kind))) problems.push('a figure has no label');
    }
    if (problems.length) { layouts.push({ ...base, state: 'refused', reason: problems.join('; ') }); continue; }             // FD3
    layouts.push({
      ...base,
      state: 'imported',
      verdict: verdictText(row.verdict),
      layoutSource: row.layout_source ?? null,
      mode: row.mode ?? null,
      exceptions: Array.isArray(row.exceptions) ? row.exceptions.map(String) : [],
      failing: Array.isArray(row.failing) ? row.failing.map(String) : [],
      figures: [                                                                                                          // FD5
        ...pkg.claims.map(({ id, statement, kind, value, unit }) => ({ id, statement, label: kind, value: value ?? null, unit: unit ?? null })),
        ...MODEL_FIGURES.filter((key) => key !== 'verdict' && isNumber(row[key])).map((key) => ({ id: key, statement: key.replaceAll('_', ' '), label: 'modelled', value: row[key], unit: key.endsWith('_usd') ? 'USD' : key.endsWith('_tCO2e') ? 'tCO2e' : null })),
      ],
      links: hedgerowLinks(pkg),
      landPackage: pkg,
      landPackageSha256: pkg.integrity.content_sha256,
      reportSha256: row.files?.['report.html'] ?? null,
    });
  }
  return {
    jobId: receipt.job_id,
    name: String(receipt.name ?? '').slice(0, 120),
    date: receipt.date,
    engine: { name: ENGINE, version: receipt.engine.version },
    claimClass: 'simulated',
    note: 'Every figure is a model result. "Confirmed (model)" means every success criterion held in every simulated draw; it is not a field guarantee.',
    imported: layouts.filter((layout) => layout.state === 'imported').length,
    layouts,
  };
}

// What is kept with a parcel when its owner saves one layout of a finished plan (FD9): the
// checked summary and the layout's Land Package, never a position. Built on the server from an
// imported receipt; a request body can never supply it.
export const SAVED_DESIGNS_PER_PARCEL = 5;
export const SAVED_DESIGNS_PER_WORKSPACE = 200;
export function savedDesign(result, layoutId, layoutOverride = null) {
  const layout = result?.layouts?.find((item) => item.id === layoutId);
  if (!layout || layout.state !== 'imported') throw new FieldDesignError('Only a layout that imported from a finished plan can be saved.', 'FD9');
  const pkg = JSON.stringify(layout.landPackage).length <= 12000 ? layout.landPackage : null;
  const record = {
    jobId: result.jobId,
    engine: result.engine,
    date: result.date,
    claimClass: 'simulated',
    layoutId: layout.id,
    label: layout.label,
    verdict: layout.verdict,
    mode: layout.mode,
    layoutSource: layout.layoutSource,
    layout: layoutOverride ? checkLayout(layoutOverride) : null,
    exceptions: layout.exceptions.slice(0, 10),
    failing: layout.failing.slice(0, 10),
    figures: layout.figures.slice(0, 40),
    links: layout.links.slice(0, 5),
    landPackage: pkg,
    landPackageSha256: layout.landPackageSha256,
    reportSha256: layout.reportSha256,
  };
  if (positionKeys(record).some((where) => !/links\.\d+\.geometry$/.test(where))) throw new FieldDesignError('A saved design must not name a position.', 'FD9');
  return record;
}

// FD10: what a member who cannot see the parcel is shown of a design its owner shared.
export function sharedDesignView({ id, label, verdict, mode, engine, date, figures, links, createdAt, sketch }) {
  // SK3: a sketch is shown as a sketch, never as a model result.
  return { id, shared: true, label, verdict, mode, engine, date, claimClass: sketch ? 'derived' : 'simulated', ...(sketch ? { sketch: true } : {}), figures, links, createdAt };
}
