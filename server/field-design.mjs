// Field designs for a member's parcel: the steps between the workspace and the two engine
// services (docs/FIELD_DESIGN.md). Read-only: nothing here changes workspace state. Invariants:
//  FS1 only an active member who drew the parcel, or a steward, may design it; a withdrawn parcel
//      or one with no usable boundary is refused;
//  FS2 the outline leaves the server only with the owner's recorded consent to external services
//      for that boundary (externalSearchAllowed, not revoked), and only to the site service;
//  FS3 the design service receives the position-free bundle and never the outline or placement;
//      neither service receives the parcel's name, land reference, notes or who drew it;
//  FS4 the placement goes back only to the person FS1 allowed, who can already see the boundary;
//  FS5 every answer to the client passes through lib/field-design.mjs: a preview is geometry, a
//      result is an imported receipt with labels, and a service error keeps its reason;
//  FS6 a job is pinned to the configured engine version, and a receipt for another job, version
//      or layout list is refused.
import { PLANS_OUTSIDE, plansCover } from '../lib/coverage.mjs';
import { DomainError } from '../lib/domain-error.mjs';
import { isSteward, membership } from '../lib/network.mjs';
import { fullLineWords } from '../lib/plan-wait.mjs';
import { FieldDesignError, checkLayout, importReceipt, jobRequest, positionKeys, previewView, savedDesign, statusView } from '../lib/field-design.mjs';
import { jurisdictionNotice } from '../lib/local-helpers.mjs';
import { DesignHostError } from './design-host.mjs';

export const LAND_COVERS = Object.freeze(['cropland', 'hay_pasture', 'native_grassland', 'yard']);
export const REGIONS = Object.freeze(['northeast', 'central_plains', 'northern_rockies_valleys']);
const SITE_ID = /^site-[0-9a-f]{24}$/;
// The engine services get a neutral name, never the name the member gave the parcel (FS3).
const engineName = (parcel) => `Field ${String(parcel.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'one'}`;

// Engine and service failures become answers a screen can show (FS5).
async function relay(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FieldDesignError) throw new DomainError(error.message, 422);
    if (error instanceof DesignHostError) {
      const status = [404, 409, 413, 422, 429].includes(error.status) ? error.status : 502;
      if (status === 429) throw new DomainError(fullLineWords(error.retryAfterS), 429);                                   // PW3
      throw new DomainError(status === 502 ? 'The design service is not answering. Try again in a few minutes.' : error.message, status);
    }
    throw error;
  }
}

// FS1: the parcel and its newest usable boundary, for someone allowed to design it.
export function designableParcel(state, userId, parcelId) {
  if (!membership(state, userId)) throw new DomainError('Active co-op membership is required.', 403);
  const parcel = (state.parcels ?? []).find((item) => item.id === parcelId);
  if (!parcel) throw new DomainError('Parcel not found.', 404);
  if (parcel.createdBy !== userId && !isSteward(state, userId)) throw new DomainError('Only the member who drew this parcel, or a steward, can design it.', 403);
  if (parcel.status === 'withdrawn') throw new DomainError('This parcel was withdrawn.', 409);
  const boundary = (parcel.boundaries ?? []).filter((item) => item.status !== 'rejected').at(-1);
  if (!boundary?.geometry?.coordinates?.[0]) throw new DomainError('Draw the parcel boundary first.', 409);
  return { parcel, boundary };
}

// FS1, FS2: start building the site for a parcel. Returns { buildId, state }.
export async function startSite(state, userId, input, { siteHost }) {
  const { parcel, boundary } = designableParcel(state, userId, input.parcelId);
  if (!plansCover(boundary.geometry.coordinates[0])) throw new DomainError(PLANS_OUTSIDE, 422);   // CV3: before anything is asked of the services
  if (boundary.externalSearchAllowed !== true || boundary.consentRevokedAt)
    throw new DomainError('Elevation, climate and soil come from public services. Allow external services for this boundary first.', 403);
  if (!LAND_COVERS.includes(input.landCover)) throw new DomainError(`Choose what the land is today: ${LAND_COVERS.join(', ')}.`, 422);
  if (!REGIONS.includes(input.region)) throw new DomainError(`Choose a species region: ${REGIONS.join(', ')}.`, 422);
  const machinery = input.machineryM ?? 5;
  if (!Number.isFinite(machinery) || machinery < 1 || machinery > 40) throw new DomainError('Machinery width must be 1 to 40 m.', 422);
  const build = await relay(() => siteHost.startSiteBuild({
    outline: boundary.geometry.coordinates[0],
    name: engineName(parcel),
    land_cover: input.landCover,
    region: input.region,
    machinery_m: machinery,
  }));
  return { buildId: build.build_id, state: build.state, boundaryId: boundary.id };
}

// FS3, FS4: poll a site build; when it is done, register the bundle with the design service and
// return the ready options. `parcelId` is checked again so a build id alone opens nothing.
export async function siteStatus(state, userId, input, { siteHost, designHost }) {
  designableParcel(state, userId, input.parcelId);
  const build = await relay(() => siteHost.siteBuild(input.buildId));
  if (build.state === 'running') return { state: 'running' };
  if (build.state === 'failed') return { state: 'failed', reason: String(build.error?.message ?? 'The site could not be built.').slice(0, 300), source: build.error?.source ?? null };
  const { bundle, private: kept, summary } = build.result ?? {};
  if (!bundle || !kept?.placement) throw new DomainError('The site service sent an incomplete result.', 502);
  if (positionKeys(bundle).some((where) => where !== 'field.origin_m')) throw new DomainError('The site bundle names a position; it was not sent on.', 502);   // FS3
  const site = await relay(() => designHost.addSite(bundle));
  const options = await relay(() => designHost.options(site.site_id));
  return {
    state: 'done',
    siteId: site.site_id,
    fieldAreaHa: site.field_area_ha,
    landscape: site.landscape ?? null,
    hedgeWidthRange: site.hedge_width_range ?? null,
    treeCoverLimit: Number.isFinite(options.tree_cover_limit) ? options.tree_cover_limit : null,   // PE3
    placement: kept.placement,                                             // FS4
    jurisdiction: jurisdictionNotice(kept.jurisdiction),                   // LH6; a coarse position, so only to the person FS4 allows
    limits: Array.isArray(summary?.limits) ? summary.limits.map(String) : [],
    options: (options.options ?? []).map((option) => ({ id: option.id, title: option.title, summary: option.summary, layout: option.layout, preview: previewView(option.preview) })),
    notOffered: (options.skipped ?? []).map(({ id, reason }) => ({ id, reason: String(reason).slice(0, 300) })),
    sketchOnly: options.sketch_only === true,                                       // YS2: a yard is a sketch, never scored
    jobLayouts: (options.job_layouts ?? []).map(({ id, label, layout_override: layout }) => ({ id, label, ...(layout ? { layout } : {}) })),
  };
}

const siteId = (value) => { if (!SITE_ID.test(value ?? '')) throw new DomainError('Build the site first.', 409); return value; };

// FS5: one layout's geometry.
export async function preview(state, userId, input, { designHost }) {
  designableParcel(state, userId, input.parcelId);
  return relay(async () => previewView(await designHost.preview(siteId(input.siteId), checkLayout(input.layout))));
}

// FS6: queue the scored plan. Returns the job to poll and what to expect back.
export async function startPlan(state, userId, input, { designHost, engineVersion, today }) {
  const { parcel } = designableParcel(state, userId, input.parcelId);
  return relay(async () => {
    const request = jobRequest({ siteId: siteId(input.siteId), name: engineName(parcel), date: today, engineVersion, layouts: input.layouts });
    const status = await designHost.submit(request);
    return { ...statusView(status, status.job_id), layoutIds: request.layouts.map((layout) => layout.id) };
  });
}

export async function planStatus(state, userId, input, { designHost }) {
  designableParcel(state, userId, input.parcelId);
  return relay(async () => statusView(await designHost.status(input.jobId), input.jobId));
}

// FS5, FS6: the finished plan, checked and imported.
export async function planResult(state, userId, input, { designHost, engineVersion }) {
  designableParcel(state, userId, input.parcelId);
  if (!Array.isArray(input.layoutIds)) throw new DomainError('Name the layouts that were asked for.', 422);
  return relay(async () => importReceipt(await designHost.receipt(input.jobId), { jobId: input.jobId, engineVersion, layoutIds: input.layoutIds }));
}

// FD9: the record to keep for one layout of a finished plan, rebuilt here from the receipt the
// design service holds. The route saves it through the workspace command; nothing the client
// sent is stored except which layout it chose.
export async function designToSave(state, userId, input, hostsAndPins) {
  const result = await planResult(state, userId, input, hostsAndPins);
  try {
    return savedDesign(result, input.layoutId, input.layout ?? null);
  } catch (error) {
    if (error instanceof FieldDesignError) throw new DomainError(error.message, 422);
    throw error;
  }
}

export const ACTIONS = Object.freeze({ start: startSite, site: siteStatus, preview, plan: startPlan, status: planStatus, result: planResult });
