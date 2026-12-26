// The old-growth spine in woodland projects: dfm-core drafts the spine from stream and
// ridge/valley/saddle lines, tests it as a network, projects it forward in time, finds climate
// routes and the next woodlots to join (since 0.2.0), and keeps plantations and introduced
// species out of the old-growth projection and out of corridor plantings (0.3.0). This module holds the pure, engine-free parts shared by
// the server, the analysis worker and the browser: parameter cleaning and validation, the
// analysis input built from co-op records, and what each viewer may see of a result.
//
// Invariants (tests in tests/woodland-spine.test.mjs):
//   WS4 Spine and outlook parameters are optional and kept only when set, so a layers version
//       without them stores its parameters exactly as before. Values are validated on save with
//       the engine's ranges, and every width, age and temperature that changes a result needs a
//       recorded source.
//   WS8 Analyses read only the current reviewed layers. Network and climate results hold only
//       reviewed-layer data, which every member already sees. Stewards see every woodlot in
//       outlook and build-out results. Any other member's projection uses planned join years
//       only for woodlots that member recorded; their outlook names only those woodlots, plus
//       counts; and their build-out result is the co-op total only, without per-woodlot rows,
//       because a row's place reveals where neighbours have consented. Messages naming
//       another member's woodlot are reworded. No parcel geometry is ever part of a result.
//   WS9 Time. A woodlot counts as committed from the UTC year its current consent was reviewed.
//       Stand ages recorded as of params.ageAsOfYear (default: the year the layers were saved)
//       are rolled forward to the analysis year, so consent years are never after the engine's
//       ageAsOfYear and milestones never run backwards. A planned join year counts only for a
//       woodlot without current consent and only when it is after the analysis year.
//   Native old growth (dfm-core 0.3.0; engine invariants O1-O6 and N1-N4):
//   NO1 Retained corridors and core areas may record remnant status, stand origin (natural,
//       planted or plantation) and native share, each with its source. A plantation never
//       counts at old-growth age whatever its recorded age, and cannot also be a remnant. A
//       remnant with its source counts at old-growth age in every projection year.
//   NO2 With a minimum native share (and its source) habitat counts at old-growth age only
//       where it records a share at or above the minimum; habitat without one never counts.
//   NO3 Native-only planting. A corridor-permitted restoration planting that lists its species
//       stays permitted only when every species is recorded native and a native-status source
//       is recorded. Once the layers record a native-status source, every such planting must
//       list its species. Otherwise the unit removes habitat like any other and the check names
//       it. Enforced by the engine in the corridor check, never here.
//   NO4 Structure is unchanged: origin and composition are read only by the projection. Age
//       and origin are reported as recorded; old-growth condition is never claimed.
//   NO5 Additive: layers, settings and units without these records are stored exactly as
//       before and give the results dfm-core 0.2.0 gave, apart from the engine version names.
//   WS11 Every analysis records the layers version, the analysis year and the age shift, beside
//       the engine version and input checksum the engine records itself.
import { tieForViewer } from './node-tie.mjs';
import { CONTEXT_LIMITS, isContextId } from './context-parcels.mjs';
import {
  consentParcels,
  checkLayers,
  withClearedGround,
} from './woodland-input.mjs';
import {
  adoptedUseUnits,
  blowdownWarnings,
} from './woodland-recreation.mjs';

export const SPINE_ANALYSES = Object.freeze([
  'network',
  'outlook',
  'climate',
  'frontier',
  'shares',
  'loops',
  'landscape',
  // forest blocks and where they join (lib/forest-layers.mjs)
  'joins',
  // how a woodlot off the plan ties back in (lib/node-tie.mjs)
  'tiein',
  // second ways round the stream network (lib/loop-links.mjs)
  'backups',
  // how much of the kept ground works as one piece (lib/connected-area.mjs)
  'connected',
]);
/**
 * The loops analysis (dfm-core 0.4.0 placeLoops): one link at a time for the worst weak point.
 *   LO1 one proposal per run, with at most LOOP_TRIALS network re-tests, so a run stays inside
 *       the analysis worker's deadline. A steward adds the link, has it reviewed, and asks again;
 *   LO2 a proposal is the engine's: re-tested by the network analysis and kept only if it helps.
 *       It is a straight line to walk, not a route, and nothing is committed by it;
 *   LO3 stewards only. A proposal names the woodlots it crosses and whether each has consent,
 *       which is what WS8 keeps from other members; no treatment plan applies.
 */
export const LOOP_LINKS = 1;
export const LOOP_TRIALS = 2;
export const loopsOptions = () => ({
  maxLinks: LOOP_LINKS,
  maxTrials: LOOP_TRIALS,
  coveredOnly: false,
});
/** Where a proposed link starts and ends, for a steward to draw it: [lon, lat] to 6 places. */
export function loopEnds(feature) {
  const c = feature?.geometry?.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const fix = (p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))];
  return { from: fix(c[0]), to: fix(c.at(-1)) };
}
/**
 * The landscape analysis (dfm-core landscapePlan, since 0.4.4): the plan for the whole landscape first.
 * A corridor on every reviewed line, its share of the landscape against the method's 20 to 30
 * percent, and what that plan asks of each mapped woodlot.
 *   LA1 the plan is the engine's, drafted at the reviewed widths from the project's plan lines
 *       when a steward has stored them (lib/plan-lines.mjs) and otherwise from the reviewed lines. It is
 *       what the lines could carry, not what is kept today (that is the shares analysis), and
 *       no treatment plan applies;
 *   LA2 the share is a landscape number. Until a project records its landscape's outline, the
 *       engine measures inside the rectangle around the lines and says so in the result;
 *   LA3 a woodlot reaches the engine as an outline and an id. Its consent, owner and notes do
 *       not, and nothing about an owner comes back;
 *   LA4 a member who is not a steward sees the landscape's numbers and the rows of woodlots they
 *       recorded; another member's woodlot is not shown (WS8);
 *   LA5 the corridor outlines are not stored with the result: the numbers are, and the outlines
 *       can be drafted again from the same lines.
 */
export function landscapeInput(input) {
  return {
    // PL6 (lib/plan-lines.mjs): the project's plan lines and widths, when it has them
    streams: input.plan?.streams ?? input.streams ?? [],
    connectors: input.connectors ?? [],
    water: input.water ?? [],
    params: input.plan?.params ?? input.params,
    // CX5, CX6: public outlines follow the woodlots, each with an id that marks it public
    parcels: [...(input.parcels ?? []), ...(input.publicParcels ?? [])].map((f) => ({
      type: 'Feature',
      properties: { dfm_id: f.properties.dfm_id },
      geometry: f.geometry,
    })),
  };
}
/** LA5: the result as kept and shown: everything but the corridor outlines. */
export function landscapeResult(result, input = null, split = null) {
  if (!result || typeof result !== 'object') return result;
  const { features, ...rest } = result;
  const out = { ...rest, corridorPieces: Array.isArray(features) ? features.length : 0 };
  // PL6: what the plan was drawn on
  if (input?.plan?.planLines) out.planLines = input.plan.planLines;
  // ND4, ND5: how many owners' changes the plan was drawn with, and which were set aside
  if (split && (split.applied.length || split.setAside.length))
    out.changes = { applied: split.applied.length, setAside: split.setAside };
  // CX5: public outlines are reported apart from the co-op's woodlots: totals, and the
  // CONTEXT_LIMITS.rows outlines the plan asks most of.
  if (input?.publicStored && Array.isArray(rest.parcels)) {
    const mine = rest.parcels.filter((p) => !isContextId(p.id));
    const others = rest.parcels.filter((p) => isContextId(p.id));
    const crossed = others
      .filter((p) => p.planHa > 0)
      .sort((a, b) => b.planHa - a.planHa || (a.id < b.id ? -1 : 1));
    const sum = (list) => Math.round(list.reduce((t, p) => t + p.planHa, 0) * 1000) / 1000;
    out.parcels = mine;
    out.public = {
      stored: input.publicStored,
      joined: input.publicJoined ?? 0,
      notJoined: others.length,
      crossed: crossed.length,
      planHa: sum(crossed),
      woodlotPlanHa: sum(mine),
      rows: crossed.slice(0, CONTEXT_LIMITS.rows).map((p) => ({
        id: p.id,
        areaHa: p.areaHa,
        planHa: p.planHa,
        shareOfParcel: p.shareOfParcel,
        shareOfPlan: p.shareOfPlan,
      })),
    };
  }
  return out;
}
/**
 * The design band for the share of the land kept standing, as the method defines it (SH1).
 * A target a co-op designs toward, not a rule: a woodlot outside it is reported, never refused.
 */
export const RETAINED_SHARE_BAND = Object.freeze([0.2, 0.3]);
export const RETAINED_SHARE_BAND_SOURCE =
  'Dendritic Forest Management definition: 20 to 30 percent of the forest in no-cut backbone (hdfm-framework docs/DFM_DEFINITION.md)';
/**
 * The input of the shares analysis (dfm-core 0.4.0 parcelShares): the analysis input with the
 * design band and its source. No treatment plan applies: shares are of the corridor as mapped.
 *   SH1 the band is the method's, named with its source in every result;
 *   SH2 a share is ground kept (retained habitat and core areas) over the woodlot's mapped
 *       area. It is not timber, value, or a share of "forest": parcels may hold fields;
 *   SH3 a member who is not a steward sees the co-op total and the rows of woodlots they
 *       recorded; another member's woodlot, its share and its consent are not shown (WS8).
 */
export function sharesInput(input) {
  return {
    ...input,
    treatments: [],
    params: {
      ...input.params,
      retainedShareBand: [...RETAINED_SHARE_BAND],
      retainedShareBandSource: RETAINED_SHARE_BAND_SOURCE,
    },
  };
}
/**
 * Link kinds offered here: every kind dfm-core takes (SPINE_LINK_KINDS; a test checks they are
 * equal). The engine reads no rule from a kind, so a link along a shoreline, a levee, a
 * hedgerow or an escarpment is tested exactly as one over a saddle; the kind records what the
 * line follows. Before dfm-core 0.4.0 only the forest kinds (ridge, valley, saddle, planned)
 * were offered, and a package from flat, coastal or lake country could not be saved (AT1).
 */
export const LINK_KINDS = Object.freeze([
  'ridge',
  'valley',
  'saddle',
  'slope',
  'contour',
  'swale',
  'escarpment',
  'moraine',
  'terrace',
  'shoreline',
  'levee',
  'dune',
  'right-of-way',
  'field-margin',
  'hedgerow',
  'planned',
]);
/** Words for a link kind on a screen. */
export const linkKindLabel = (kind) => String(kind).replace(/-/g, ' ');
export const SPINE_ORIGINS = Object.freeze(['stream', ...LINK_KINDS]);
export const MAX_STREAM_ORDER = 12;
/** How a stand was established, as dfm-core STAND_ORIGINS (a test checks). */
export const STAND_ORIGINS = Object.freeze([
  'natural',
  'planted',
  'plantation',
]);
/** The one treatment that plants: it may list its species (NO3). */
export const PLANTING_INTENSITY = 'restoration-planting';
export const DEFAULT_MILESTONE_OFFSETS = Object.freeze([0, 10, 25, 50, 100]);

const NUMBER_PARAMS = [
  'pinchFraction',
  'connectorWidthM',
  'junctionSnapM',
  'disturbanceWidthM',
  'ageAsOfYear',
  'oldGrowthAgeYears',
  'climateWarmingC',
  'nativeShareMin',
  // AT2: the gap the species planned for will cross (dfm-core stepping stones, B2). With it set,
  // habitat patches up to that far apart count as joined, and every result says so with the
  // source. Without it nothing changes. It arrives by importing a package; there is no field
  // for it on a screen yet.
  'gapCrossingM',
];
const TEXT_PARAMS = [
  'spineWidthSource',
  'connectorWidthSource',
  'oldGrowthAgeSource',
  'coreTempSource',
  'climateSource',
  'nativeShareSource',
  'nativeStatusSource',
  'gapCrossingSource',
];
const blank = (v) =>
  v === undefined || v === null || (typeof v === 'string' && !v.trim());

/** Every layer parameter VergeCommon keeps: the corridor check's and the optional spine ones. */
export const SUPPORTED_PARAMS = Object.freeze([
  'minWidthM',
  'minWidthSource',
  'roadWidthM',
  ...NUMBER_PARAMS,
  ...TEXT_PARAMS,
  'spineWidthByOrderM',
  'milestoneYears',
]);

/** Optional spine and outlook parameters, kept only when set (WS4). */
export function spineParams(p) {
  const out = {};
  if (!p || typeof p !== 'object') return out;
  for (const k of NUMBER_PARAMS) if (!blank(p[k])) out[k] = Number(p[k]);
  for (const k of TEXT_PARAMS)
    if (typeof p[k] === 'string' && p[k].trim())
      out[k] = p[k].trim().slice(0, 300);
  const table = p.spineWidthByOrderM;
  if (table && typeof table === 'object' && !Array.isArray(table)) {
    const widths = {};
    for (const [order, width] of Object.entries(table).slice(0, 24))
      if (!blank(width)) widths[String(order).slice(0, 8)] = Number(width);
    if (Object.keys(widths).length) out.spineWidthByOrderM = widths;
  }
  if (Array.isArray(p.milestoneYears) && p.milestoneYears.length)
    out.milestoneYears = p.milestoneYears.slice(0, 24).map(Number);
  return out;
}

const label = (f, fallback) =>
  String(f?.properties?.name || f?.properties?.dfm_id || fallback);
const inRange = (v, lo, hi, { integer = false, above = false } = {}) =>
  Number.isFinite(v) &&
  (!integer || Number.isInteger(v)) &&
  (above ? v > lo : v >= lo) &&
  v <= hi;

/**
 * Problems with spine lines, spine properties and the spine/outlook parameters (WS4), in
 * plain words. `year` is the current UTC year: stand ages cannot be recorded in the future.
 * The engine checks the same rules again when it runs.
 */
export function spineProblems(layers, params, year) {
  const problems = [];
  const p = params ?? {};
  const min = p.minWidthM;
  const set = (k) => p[k] !== undefined;
  const check = (k, ok, message) => {
    if (set(k) && !ok(p[k])) problems.push(message);
  };
  check(
    'pinchFraction',
    (v) => inRange(v, 0, 1),
    'The pinch margin must be a share between 0 and 1.',
  );
  check(
    'junctionSnapM',
    (v) => inRange(v, 0.1, 10),
    'The junction distance must be between 0.1 and 10 m.',
  );
  check(
    'disturbanceWidthM',
    (v) => inRange(v, 1, 2000),
    'The disturbance width must be between 1 and 2,000 m.',
  );
  check(
    'connectorWidthM',
    (v) => inRange(v, 0, 2000, { above: true }) && !(v < min),
    'The link width must be at least the minimum width and at most 2,000 m.',
  );
  if (set('connectorWidthM') && !p.connectorWidthSource)
    problems.push('Record where the link width comes from.');
  check(
    'gapCrossingM',
    (v) => inRange(v, 0, 1000),
    'The gap-crossing distance must be between 0 and 1,000 m.',
  );
  if (set('gapCrossingM') && p.gapCrossingM > 0 && !p.gapCrossingSource)
    problems.push(
      'Record where the gap-crossing distance comes from, such as a dispersal study for the species the corridor serves.',
    );
  if (set('spineWidthByOrderM')) {
    const entries = Object.entries(p.spineWidthByOrderM);
    const rows = [];
    for (const [order, width] of entries) {
      if (!/^(?:[1-9]|1[0-2])$/.test(order)) {
        problems.push(
          `Spine widths are by stream order 1 to ${MAX_STREAM_ORDER}; “${order}” is not one.`,
        );
        continue;
      }
      if (!inRange(width, 0, 2000, { above: true }) || width < min)
        problems.push(
          `The spine width for order ${order} must be at least the minimum width and at most 2,000 m.`,
        );
      else rows.push([Number(order), width]);
    }
    rows.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < rows.length; i++)
      if (rows[i][1] < rows[i - 1][1])
        problems.push(
          `A larger stream never gets a narrower corridor: order ${rows[i][0]} (${rows[i][1]} m) is narrower than order ${rows[i - 1][0]} (${rows[i - 1][1]} m).`,
        );
    if (!p.spineWidthSource)
      problems.push('Record where the spine widths come from.');
  }
  check(
    'ageAsOfYear',
    (v) => inRange(v, 1800, year, { integer: true }),
    `The stand-age year must be a year from 1800 to ${year}.`,
  );
  check(
    'oldGrowthAgeYears',
    (v) => inRange(v, 0, 2000, { above: true }),
    'The old-growth age must be between 0 and 2,000 years.',
  );
  if (set('oldGrowthAgeYears') && !p.oldGrowthAgeSource)
    problems.push('Record where the old-growth age comes from.');
  if (set('milestoneYears')) {
    const ys = p.milestoneYears;
    if (ys.length > 12) problems.push('Use at most 12 milestone years.');
    if (!ys.every((y) => inRange(y, 1800, 3000, { integer: true })))
      problems.push('Milestone years must be years between 1800 and 3000.');
    else if (ys.some((y, i) => i > 0 && y <= ys[i - 1]))
      problems.push('Milestone years must increase.');
  }
  check(
    'climateWarmingC',
    (v) => inRange(v, 0, 10, { above: true }),
    'The warming target must be more than 0 and at most 10 °C.',
  );
  if (set('climateWarmingC') && !p.climateSource)
    problems.push('Record where the warming target comes from.');
  check(
    'nativeShareMin',
    (v) => inRange(v, 0, 1, { above: true }),
    'The minimum native share must be more than 0 and at most 1, such as 0.9 for nine-tenths native.',
  );
  if (set('nativeShareMin') && !p.nativeShareSource)
    problems.push('Record where the minimum native share comes from.');

  const age = (f, i, layer) => {
    const a = f?.properties?.stand_age;
    if (a !== undefined && !inRange(a, 0, 3000))
      problems.push(
        `${layer} ${label(f, i + 1)}: stand age must be in years from 0 to 3,000.`,
      );
  };
  // NO1, NO2: what was recorded about a stand, each with its source.
  const hasText = (v) => typeof v === 'string' && v.trim() !== '';
  const native = (f, i, layer) => {
    const pr = f?.properties ?? {};
    const name = `${layer} ${label(f, i + 1)}`;
    if (pr.remnant !== undefined && typeof pr.remnant !== 'boolean')
      problems.push(`${name}: remnant must be true or false.`);
    else if (pr.remnant === true && !hasText(pr.remnant_source))
      problems.push(
        `${name}: record where its never plowed or clear-cut status comes from, such as a survey or land record.`,
      );
    if (pr.stand_origin !== undefined) {
      if (!STAND_ORIGINS.includes(pr.stand_origin))
        problems.push(
          `${name}: stand origin must be ${STAND_ORIGINS.join(', ')}.`,
        );
      else if (!hasText(pr.origin_source))
        problems.push(
          `${name}: record where the stand origin comes from, such as a stand inventory or planting record.`,
        );
      else if (pr.stand_origin === 'plantation' && pr.remnant === true)
        problems.push(
          `${name}: a stand cannot be both a plantation and never plowed or clear-cut.`,
        );
    }
    if (pr.native_share !== undefined) {
      if (!inRange(pr.native_share, 0, 1))
        problems.push(`${name}: native share must be a share from 0 to 1.`);
      else if (!hasText(pr.composition_source))
        problems.push(
          `${name}: record where the native share comes from, such as a vegetation survey or stand inventory.`,
        );
    }
  };
  let temps = 0;
  for (const [i, f] of (layers?.coreAreas ?? []).entries()) {
    age(f, i, 'Core area');
    native(f, i, 'Core area');
    const t = f?.properties?.temp_c;
    if (t !== undefined) {
      temps += 1;
      if (!inRange(t, -60, 60))
        problems.push(
          `Core area ${label(f, i + 1)}: temperature must be between −60 and 60 °C.`,
        );
    }
  }
  if (temps && !p.coreTempSource)
    problems.push('Record where the core temperatures come from.');
  for (const [i, f] of (layers?.retained ?? []).entries()) {
    age(f, i, 'Retained corridor');
    native(f, i, 'Retained corridor');
    const pr = f?.properties ?? {};
    if (pr.spine !== undefined && typeof pr.spine !== 'boolean')
      problems.push(
        `Retained corridor ${label(f, i + 1)}: spine must be true or false.`,
      );
    if (pr.origin !== undefined && !SPINE_ORIGINS.includes(pr.origin))
      problems.push(
        `Retained corridor ${label(f, i + 1)}: origin must be ${SPINE_ORIGINS.join(', ')}.`,
      );
  }
  for (const [i, f] of (layers?.streams ?? []).entries())
    if (
      !inRange(f?.properties?.stream_order, 1, MAX_STREAM_ORDER, {
        integer: true,
      })
    )
      problems.push(
        `Stream ${label(f, i + 1)}: stream order must be a whole number from 1 to ${MAX_STREAM_ORDER} (Strahler order).`,
      );
  for (const [i, f] of (layers?.connectors ?? []).entries())
    if (!LINK_KINDS.includes(f?.properties?.kind))
      problems.push(
        `Link ${label(f, i + 1)}: choose what the link follows (${LINK_KINDS.map(linkKindLabel).join(', ')}).`,
      );
  return problems;
}

/** True when the layers hold spine lines (streams or connectors). */
export const hasSpineLines = (layers) =>
  !!(layers?.streams?.length || layers?.connectors?.length);

const utcYear = (ms) => new Date(ms).getUTCFullYear();
const shiftAge = (shift) => (f) =>
  Number.isFinite(f?.properties?.stand_age)
    ? {
        ...f,
        properties: {
          ...f.properties,
          stand_age: f.properties.stand_age + shift,
        },
      }
    : f;

/**
 * Build the engine input for a spine analysis from the co-op's records (WS8, WS9).
 * Throws an Error with a status for a missing project or unreviewed layers.
 * @returns {{input: object, context: {layersVersionId, analysisYear, ageAsOfYear, ageShiftYears, planId, warnings}}}
 */
export function spineAnalysisInput(
  s,
  projectId,
  { now, planId = null, viewer = null } = {},
) {
  const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status });
  };
  const project = (s.projects ?? []).find((x) => x.id === projectId);
  if (!project) fail('Project not found.', 404);
  if (project.kind !== 'woodland')
    fail('Spine analyses belong to woodland projects.');
  // The same version the corridor check uses for plans (currentLayers in woodland.mjs).
  const version = (s.woodlandLayers ?? [])
    .filter((v) => v.projectId === projectId && v.status === 'reviewed')
    .at(-1);
  if (!version?.layers)
    fail(
      'A steward must save and another steward review the woodland layers first.',
      409,
    );
  let treatments = [];
  if (planId != null) {
    const plan = (s.treatmentPlans ?? []).find(
      (x) => x.id === planId && x.projectId === projectId,
    );
    if (!plan) fail('Treatment plan not found.', 404);
    // E1 (lib/woodland.mjs): a plan redacted by account erasure has no units left to apply.
    if (plan.erasureRedacted)
      fail(
        'This plan was removed when its author deleted their account.',
        409,
      );
    treatments = structuredClone(plan.treatments);
  }
  const year = utcYear(now);
  const warnings = [];
  const params = version.params ?? {};
  const asOf = Number.isInteger(params.ageAsOfYear)
    ? params.ageAsOfYear
    : utcYear(version.createdAt);
  const shift = year - asOf;
  if (shift < 0)
    fail(
      `Stand ages are recorded for ${asOf}, after this year. Correct the stand-age year.`,
    );
  // CF4 (lib/woodland-recreation.mjs): ages recorded before a stand-replacing blowdown.
  warnings.push(...blowdownWarnings(s, projectId, asOf));
  let milestones = (params.milestoneYears ?? []).filter((y) => y >= year);
  if (params.milestoneYears?.length && !milestones.length)
    warnings.push(
      `Every recorded milestone year is before ${year}; default milestones are used.`,
    );
  if (!milestones.length)
    milestones = DEFAULT_MILESTONE_OFFSETS.map((d) => year + d);
  const byId = new Map((s.parcels ?? []).map((x) => [x.id, x]));
  const parcels = consentParcels(s, projectId).map((f) => {
    const parcel = byId.get(f.properties.dfm_id);
    if (f.properties.consent === 'covered') {
      const reviewedAt = parcel?.consents?.at(-1)?.reviewedAt;
      return {
        ...f,
        properties: {
          ...f.properties,
          consent_year: Math.min(
            Number.isFinite(reviewedAt) ? utcYear(reviewedAt) : year,
            year,
          ),
        },
      };
    }
    const planned = parcel?.plannedJoinYear;
    // WS8: a non-steward's projection uses only the planned years of woodlots they recorded.
    const visible =
      !viewer || viewer.steward || parcel?.createdBy === viewer.userId;
    return visible && Number.isInteger(planned) && planned > year
      ? { ...f, properties: { ...f.properties, planned_year: planned } }
      : f;
  });
  // RC6 (lib/woodland-recreation.mjs): ground cleared by adopted recreation uses is not habitat.
  const layers = withClearedGround(
    checkLayers(version.layers),
    adoptedUseUnits(s, projectId),
  );
  const age = shiftAge(shift);
  const input = {
    ...layers,
    retained: (layers.retained ?? []).map(age),
    coreAreas: (layers.coreAreas ?? []).map(age),
    treatments,
    parcels,
    params: { ...params, ageAsOfYear: year, milestoneYears: milestones },
  };
  return {
    input,
    context: {
      layersVersionId: version.id,
      analysisYear: year,
      ageAsOfYear: asOf,
      ageShiftYears: shift,
      planId,
      warnings,
    },
  };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What one viewer may see of a spine result (WS8). Stewards see everything; any other member
 * sees parcels they recorded and counts, and the build-out total without per-woodlot rows.
 * Messages that name another member's woodlot are reworded so its identifier does not leak;
 * core, line and unit names are left alone.
 */
export function spineResultForViewer(
  kind,
  result,
  { steward, ownParcelIds, parcelIds = [] },
) {
  // TI3 (lib/node-tie.mjs)
  if (kind === 'tiein') return tieForViewer(result, { steward, ownParcelIds });
  // LL4 (lib/loop-links.mjs): no woodlot is in it, so every member sees the same
  if (kind === 'backups') return result;
  // CN5 (lib/connected-area.mjs): drawn from the reviewed layers; names no woodlot
  if (kind === 'connected') return result;
  if (steward || !result) return result;
  const own = new Set(ownParcelIds ?? []);
  const mine = (id) => own.has(id);
  const others = [...new Set(parcelIds)].filter((id) => id && !mine(id));
  const pattern = others.length
    ? new RegExp(others.map((id) => escape(String(id))).join('|'), 'g')
    : null;
  const scrub = (list) =>
    (list ?? []).map((m) =>
      pattern ? String(m).replace(pattern, 'another woodlot') : String(m),
    );
  const out = {
    ...result,
    reasons: scrub(result.reasons),
    warnings: scrub(result.warnings),
  };
  if (kind === 'outlook' && Array.isArray(result.milestones))
    out.milestones = result.milestones.map((m) => ({
      ...m,
      committedParcels: m.committedParcels.filter(mine),
      committedParcelCount: m.committedParcels.length,
    }));
  if (kind === 'loops') {
    // LO3: the server refuses a non-steward before the engine runs; this is the second lock.
    out.proposals = [];
    out.unresolved = [];
    out.loopsForStewards = true;
  }
  if (kind === 'landscape' && Array.isArray(result.parcels)) {
    // LA4: the landscape's numbers are everyone's; each row is one woodlot's.
    out.parcels = result.parcels.filter((p) => mine(p.id));
    out.parcelsForStewards = true;
    // ND5: a member sees which of their own changes were set aside, not another member's
    if (result.changes)
      out.changes = { ...result.changes, setAside: result.changes.setAside.filter((c) => mine(c.parcel)) };
    // CX5: any member sees the totals for public outlines; the rows are for stewards
    if (result.public) out.public = { ...result.public, rows: [] };
  }
  if (kind === 'shares' && Array.isArray(result.parcels)) {
    // SH3: the total is the co-op's; each row is one woodlot's and carries its consent.
    out.parcels = result.parcels.filter((p) => mine(p.parcel));
    out.parcelsForStewards = true;
  }
  if (kind === 'frontier' && result.status === 'ok') {
    out.committed = {
      ...result.committed,
      parcels: result.committed.parcels.filter(mine),
      parcelCount: result.committed.parcels.length,
    };
    out.frontier = [];
    out.laterParcels = [];
    out.frontierForStewards = true;
  }
  return out;
}
