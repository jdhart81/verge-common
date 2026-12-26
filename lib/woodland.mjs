// Woodland (DFM) projects: retained-corridor layers and treatment plans checked
// for corridor connectivity with @viridis/dfm-core before review.
//
// Invariants (DFM Build Spec; tests in tests/woodland.test.mjs):
//   W1 Layers (core areas, retained habitat, roads, water, crossings) and their
//      parameters are versioned per woodland project; a version takes effect only
//      after a second steward reviews it.
//   W2 Every treatment plan is checked against the current reviewed layers and the
//      co-op's current parcel consents. A plan whose check does not pass is stored
//      as 'blocked' with its result and cannot be reviewed.
//   W3 The corridor's crown trees are never cut (NC1-NC4 in lib/woodland-no-cut.mjs). A blocked plan stays
//      blocked: there is no override vote. Votes recorded before that rule stay as history
//      and can only be closed, as 'ended'. A plan is reviewable only when its own check
//      passed, and no unit may carry a corridor permission to take crown trees.
//   W4 A plan can be reviewed only while the layers it was checked against are still
//      the current reviewed layers.
//   W5 Corridor sections are 'committed' only on parcels whose current consent is
//      reviewed and matches the parcel's reviewed boundary (parcelConsentIsCurrent).
//   W6 Agents and members never approve their own records; stewards review.
//   W7 Stored records stay within size limits so woodland data cannot exhaust a
//      co-op's storage.
//   WS1 The engine is dfm-core 0.4.0. Its connectivity check (dfm-connectivity-0.4.0) refuses a
//      crown-tree cut inside a corridor itself (as NC4 here already did) and otherwise gives the
//      same results as 0.3.0 and 0.2.0 for every input without a species list on a unit and without the
//      native-status setting (NO5 in lib/woodland-spine.mjs), and the same as 0.1.0 without
//      the stepping-stone setting (kept since AT2 only when a package brings it with its
//      source), so stored plans keep their meaning. One exception since 0.2.0: four upkeep treatments in LIGHT_INTENSITIES
//      (prescribed-burn, prescribed-grazing, late-season-mowing, brush-management), so a
//      corridor-permitted unit with one of them and a reason keeps its habitat where 0.1.0
//      removed it.
//   WS2 streams and connectors are optional layers, stored only when they hold features: a
//      version without them stores exactly as before, and its check sees no spine layers.
//      Checks from v0.10.0 on use the Landscape Package's canonical input (WS12); their
//      stored result says so (inputForm), and only those are offered for exact reproduction.
//   WS7 On the server the corridor check on a submitted plan runs in the analysis worker, never
//      on the request thread. The server first applies the command with CHECK_DEFERRED: every
//      refusal before the check happens then, at no engine cost, and otherwise the command stops
//      with the exact check input. The server checks that input in the worker and applies the
//      command again with the result, which is used only for exactly the input the command
//      builds; a mismatch (the co-op changed in between) is refused, not checked here. Without
//      server context (tests, scripts) the command checks the plan itself.
//   WS5 Spine lines are saved only when the engine can draft corridors from them; the
//      drafted corridors are retained habitat that goes through the same review (W1).
//   WS9 A planned join year is a projection assumption recorded on a woodlot, never consent:
//      it is set by the woodlot's recorder or a steward, and only for a future year.
//   RC  Recreation along the corridor (lib/woodland-recreation.mjs, RC1-RC9): natural is the
//      default; a mapped use needs a corridor that still holds, every crossed holder's
//      agreement and a co-op vote, and an adopted use's cleared ground is excluded from habitat
//      in every later plan check and spine analysis.
//   OG Old-growth care on a woodlot (lib/woodland-care.mjs, OG1-OG6): the agreed care, a
//      forester's confirmation, field checks and what protects the land. Stored on the woodlot,
//      so it follows the woodlot's privacy, and it changes no check or analysis.
//   E1 A plan redacted by account erasure is a structural record only: it cannot be reviewed,
//      voted on, put to an override or have an override closed.
import {checkConnectivitySync, validateInput, deriveSpine, canonicalHashSync, connectedArea, ENGINE_VERSION} from '@viridis/dfm-core';
import {consentParcels, cleanFeatures, cleanLayers, woodlandCheckInput, withClearedGround, CHECK_INPUT_FORM} from './woodland-input.mjs';
import {RECREATION_OPS, RECREATION_KINDS, EDGE_BAND_KINDS, cleanBandSpecies, FACT_KINDS, BLOWDOWN_SEVERITIES, RECREATION_AUDIENCES, RECREATION_LIMITS, RECREATION_LIVE, cleanUseFeatures, corridorHolds, adoptedUseUnits, closeUseVote} from './woodland-recreation.mjs';
export {endUsesCrossing} from './woodland-recreation.mjs';
import {CARE_OPS, applyCare} from './woodland-care.mjs';
import {NO_CUT_BLOCKED, NO_CUT_NO_OVERRIDE, NO_CUT_VOTING_ENDED, noCutProblems} from './woodland-no-cut.mjs';
import {clearedUnits, crossedWoodlots, bandUnits, featuresAreaM2} from './woodland-recreation-geo.mjs';
import {spineParams, spineProblems, hasSpineLines} from './woodland-spine.mjs';
import {cleanContext} from './context-parcels.mjs';
import {NODE_LIMITS} from './node-changes.mjs';
import {cleanPlanLines, isPlanLine, planRecord} from './plan-lines.mjs';
import {cleanForestLayers, forestRecord} from './forest-layers.mjs';
import {cleanKeptGround, keptRecord, KEPT_LIMITS} from './kept-ground.mjs';
import {readReserve, reserveReadings} from './reserve-record.mjs';
export {consentParcels, woodlandCheckInput, CHECK_INPUT_FORM} from './woodland-input.mjs';

export const WOODLAND_OPS = Object.freeze([
  'save_woodland_layers',
  'review_woodland_layers',
  'submit_treatment_plan',
  'review_treatment_plan',
  'propose_plan_override',
  'vote_plan_override',
  'close_plan_override',
  'plan_parcel_join',
  'save_context_parcels',
  'remove_context_parcels',
  'set_node_change',
  'save_plan_lines',
  'remove_plan_lines',
  'save_forest_layers',
  'remove_forest_layers',
  'set_kept_ground',
  'record_reserve_reading',
  ...RECREATION_OPS,
  ...CARE_OPS,
]);
export const WOODLAND_LIMITS = Object.freeze({
  // 200 KB stored (after rounding). Set by time on the production server, where every analysis
  // must finish inside the worker's 25 s deadline: with engine 0.4.3 the slowest job on 166 KB of
  // real valley took 13.4 s, and on 238 KB the corridor check is estimated at the deadline
  // (measured and reasoned in docs/WOODLAND.md, Limits). It was 150 KB with engine 0.4.0.
  layerBytes: 200_000,
  // Geometry kept across a project's layer versions; older superseded versions drop theirs.
  layerHistoryBytes: 600_000,
  planBytes: 40_000,
  layerVersionsPerProject: 5,
  plansPerProject: 40,
  treatmentsPerPlan: 50,
});
class WoodlandError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const fail = (message, status) => {
  throw new WoodlandError(message, status);
};
const text = (value, max, label) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} is required.`);
  return value.trim().slice(0, max);
};
const decision = (value) => (['approve', 'reject'].includes(value) ? value : fail('Choose approve or reject.'));
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const round = (value) =>
  JSON.parse(JSON.stringify(value, (k, v) => (typeof v === 'number' && k !== 'version' ? Math.round(v * 1e7) / 1e7 : v)));

function woodlandProject(s, projectId) {
  const project = (s.projects ?? []).find((x) => x.id === projectId);
  if (!project) fail('Project not found.', 404);
  if (project.kind !== 'woodland') fail('Woodland layers and treatment plans belong to woodland projects.');
  return project;
}

/** The latest reviewed layers version for a project, or null. */
export function currentLayers(s, projectId) {
  return (
    (s.woodlandLayers ?? [])
      .filter((v) => v.projectId === projectId && v.status === 'reviewed')
      .at(-1) ?? null
  );
}

function cleanParams(p) {
  return {
    minWidthM: Number(p?.minWidthM),
    minWidthSource: typeof p?.minWidthSource === 'string' ? p.minWidthSource.trim().slice(0, 300) : '',
    ...(p?.roadWidthM != null ? {roadWidthM: Number(p.roadWidthM)} : {}),
    ...spineParams(p), // WS4: only the optional settings that are set
  };
}

/**
 * WS7. Pass as the precomputed check (applyCommand context `woodlandCheck`) to validate a
 * submit_treatment_plan command up to its corridor check without running the engine: the
 * command then throws, and deferredCheckInput(error) is the exact input it would check.
 */
export const CHECK_DEFERRED = Symbol.for('vergecommon.woodland-check-deferred');
const DEFERRED_INPUT = Symbol.for('vergecommon.woodland-check-input');
/** The check input carried by a deferred submit (see CHECK_DEFERRED), or null for any other error. */
export const deferredCheckInput = (error) => error?.[DEFERRED_INPUT] ?? null;

/** The corridor check for a submitted plan (WS7). */
function submitCheck(input, precomputed) {
  if (precomputed === CHECK_DEFERRED)
    throw Object.assign(new Error('The corridor check runs in the analysis worker.'), {[DEFERRED_INPUT]: input});
  if (precomputed == null) return checkConnectivitySync(input);
  if (precomputed.inputChecksum && precomputed.inputChecksum === canonicalHashSync(input)) return precomputed;
  return fail('The co-op changed while this plan was being checked. Submit it again.', 409);
}

/** Result kept with a plan: everything except large consent geometry (W7). */
function storedResult(result) {
  const loss = result.geometry?.features?.filter((f) => f.properties?.dfm_layer === 'connectivity-loss') ?? [];
  const {geometry: _geometry, ...rest} = result;
  const kept = {...rest, geometry: {type: 'FeatureCollection', features: loss}};
  return bytes(kept) <= WOODLAND_LIMITS.planBytes ? round(kept) : {...round(rest), geometryOmitted: 'Too large to store; rerun the check to map it.'};
}

/** A plan that can still be acted on (E1): erasure leaves only a structural record. */
function livePlan(s, id) {
  const plan = (s.treatmentPlans ?? []).find((x) => x.id === id) ?? fail('Treatment plan not found.', 404);
  if (plan.erasureRedacted) fail('This plan was removed when its author deleted their account.', 409);
  return plan;
}

/**
 * Apply one woodland command to a cloned state. Host helpers keep membership,
 * steward and review rules identical to the rest of the co-op.
 * @param {object} h {requireSteward(s, userId), member (the actor's membership record), review(record, userId, decision, now)}
 */
export function applyWoodland(s, user, op, p, now, id, h) {
  s.woodlandLayers ??= [];
  s.treatmentPlans ??= [];
  switch (op) {
    case 'save_woodland_layers': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      // Stored layers are rounded to 1e-7 degrees (about 1 cm); validate and size what is stored.
      const layers = round(cleanLayers(p.layers));
      const params = cleanParams(p.params);
      const check = validateInput({...layers, params, treatments: []});
      if (check.errors.length) fail(`These layers cannot be checked: ${check.errors.join(' ')}`);
      const spine = spineProblems(layers, params, new Date(now).getUTCFullYear());
      if (spine.length) fail(`These spine settings cannot be used: ${spine.join(' ')}`);
      if (hasSpineLines(layers)) {
        const draft = deriveSpine({...layers, params});
        if (draft.status !== 'ok') fail(`The spine lines cannot be drafted: ${draft.reasons.join(' ')}`);
      }
      if (bytes(layers) > WOODLAND_LIMITS.layerBytes)
        fail(`Simplify the layers to under ${WOODLAND_LIMITS.layerBytes / 1000} KB (fewer corners or features).`, 413);
      const versions = s.woodlandLayers.filter((v) => v.projectId === project.id);
      // Keep history bounded by count and by bytes: drop the geometry of the oldest superseded
      // versions, keep their records. The current reviewed version always keeps its geometry.
      const current = currentLayers(s, project.id);
      const kept = () => versions.filter((v) => v.layers);
      const dropOldest = () => {
        const oldest = versions.find((v) => v.layers && v !== current);
        if (oldest) { oldest.layers = null; oldest.geometryRemovedAt = now; }
        return !!oldest;
      };
      if (versions.length >= WOODLAND_LIMITS.layerVersionsPerProject) dropOldest();
      while (bytes(kept().map((v) => v.layers)) + bytes(layers) > WOODLAND_LIMITS.layerHistoryBytes && dropOldest());
      s.woodlandLayers.push({
        id, projectId: project.id, layers, params,
        notes: typeof p.notes === 'string' ? p.notes.slice(0, 1500) : '',
        engine: ENGINE_VERSION, createdBy: user.id, createdAt: now, status: 'submitted',
      });
      return true;
    }
    // CX1 to CX4 (lib/context-parcels.mjs): public parcel outlines kept with a landscape.
    case 'save_context_parcels': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      if (!currentLayers(s, project.id)) fail('Save and review the project’s lines first: public parcel lines are fetched around them.', 409);
      const record = cleanContext(p, now);
      s.contextParcels = (s.contextParcels ?? []).filter((r) => r.projectId !== project.id);
      s.contextParcels.push({id, projectId: project.id, ...record});
      return true;
    }
    case 'remove_context_parcels': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      if (!(s.contextParcels ?? []).some((r) => r.projectId === project.id)) fail('No public parcel lines are stored for this project.', 404);
      s.contextParcels = s.contextParcels.filter((r) => r.projectId !== project.id);
      if (!s.contextParcels.length) delete s.contextParcels;
      return true;
    }
    case 'review_woodland_layers': {
      h.requireSteward(s, user.id);
      const version = s.woodlandLayers.find((v) => v.id === p.id) ?? fail('Layers version not found.', 404);
      h.review(version, user.id, decision(p.decision), now);
      version.reviewNote = text(p.note, 1500, 'A review note');
      return true;
    }
    case 'submit_treatment_plan': {
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      if (s.treatmentPlans.filter((x) => x.projectId === project.id).length >= WOODLAND_LIMITS.plansPerProject)
        fail(`This project has reached ${WOODLAND_LIMITS.plansPerProject} treatment plans.`, 429);
      // Every refusal comes before the check, so a refused plan costs no engine time (WS7).
      const name = text(p.name, 160, 'A plan name');
      const period = text(p.period, 60, 'A period');
      const treatments = cleanFeatures(p.treatments, 'treatments', WOODLAND_LIMITS.treatmentsPerPlan);
      if (!treatments.length) fail('Add at least one treatment unit.');
      if (bytes(treatments) > WOODLAND_LIMITS.planBytes) fail('Simplify the treatment units.', 413);
      // NC4: no unit may carry a corridor permission to take crown trees.
      const felling = noCutProblems(treatments);
      if (felling.length) fail(felling.join(' '));
      // RC6: ground cleared by adopted recreation uses is no longer habitat.
      const cleared = adoptedUseUnits(s, project.id);
      const input = woodlandCheckInput(withClearedGround(layers.layers, cleared), treatments, consentParcels(s, project.id), layers.params);
      const result = submitCheck(input, h.precomputedCheck);
      s.treatmentPlans.push({
        id, projectId: project.id,
        name,
        period,
        treatments: round(treatments),
        layersVersionId: layers.id,
        ...(cleared.length ? {clearedGround: cleared} : {}),
        check: {...storedResult(result), inputForm: CHECK_INPUT_FORM},
        status: result.status === 'pass' ? 'submitted' : 'blocked',
        createdBy: user.id, createdAt: now,
      });
      return true;
    }
    case 'review_treatment_plan': {
      h.requireSteward(s, user.id);
      const plan = livePlan(s, p.id);
      // NC1, NC3: only a plan whose own check passed is reviewable, whatever an old override did.
      if (plan.status === 'blocked' || plan.check?.status !== 'pass') fail(NO_CUT_BLOCKED, 409);
      if (currentLayers(s, plan.projectId)?.id !== plan.layersVersionId)
        fail('The woodland layers changed after this plan was checked. Submit the plan again.', 409);
      h.review(plan, user.id, decision(p.decision), now);
      plan.reviewNote = text(p.note, 1500, 'A review note');
      return true;
    }
    case 'propose_plan_override': {
      // NC1: kept as a command so an older page gets a plain answer, never a new vote.
      h.requireSteward(s, user.id);
      livePlan(s, p.id);
      return fail(NO_CUT_NO_OVERRIDE, 409);
    }
    case 'vote_plan_override': {
      livePlan(s, p.id);
      return fail(NO_CUT_VOTING_ENDED, 409);
    }
    case 'close_plan_override': {
      // NC2: an open vote from before the rule is closed as 'ended'; the plan does not move.
      h.requireSteward(s, user.id);
      const plan = livePlan(s, p.id);
      const o = plan.override;
      if (!o || o.status !== 'open') fail('No open override vote.', 409);
      o.status = 'ended';
      o.closedAt = now;
      return true;
    }
    case 'plan_parcel_join': {
      // WS9: a projection assumption for a woodlot without consent; it commits nothing.
      const parcel = (s.parcels ?? []).find((x) => x.id === p.parcelId) ?? fail('Woodlot not found.', 404);
      if (parcel.createdBy !== user.id) h.requireSteward(s, user.id);
      woodlandProject(s, parcel.projectId);
      if (parcel.status === 'withdrawn') fail('This woodlot was withdrawn.', 409);
      if (p.year === null) {
        delete parcel.plannedJoinYear;
        return true;
      }
      const year = new Date(now).getUTCFullYear();
      if (!Number.isInteger(p.year) || p.year <= year || p.year > year + 200)
        fail(`Choose a planned join year after ${year} and within 200 years.`);
      parcel.plannedJoinYear = p.year;
      return true;
    }
    // PL1 to PL4 (lib/plan-lines.mjs): stream lines of every order, kept for the landscape plan alone.
    case 'save_plan_lines': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('Save and review the project’s lines first: the plan’s stream lines are fetched around them.', 409);
      const record = cleanPlanLines(p, layers.params?.spineWidthByOrderM, now);
      s.planLines = (s.planLines ?? []).filter((r) => r.projectId !== project.id);
      s.planLines.push({id, projectId: project.id, ...record});
      return true;
    }
    case 'remove_plan_lines': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      if (!planRecord(s, project.id)) fail('No stream lines are stored for this project’s plan.', 404);
      s.planLines = s.planLines.filter((r) => r.projectId !== project.id);
      if (!s.planLines.length) delete s.planLines;
      return true;
    }
    // FL1 to FL4 (lib/forest-layers.mjs): public forest blocks and roads, kept for the joins analysis alone.
    case 'save_forest_layers': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      if (!currentLayers(s, project.id)) fail('Save and review the project’s lines first: the forest blocks and roads are fetched around them.', 409);
      const record = cleanForestLayers(p, now);
      s.forestLayers = (s.forestLayers ?? []).filter((r) => r.projectId !== project.id);
      s.forestLayers.push({id, projectId: project.id, ...record});
      return true;
    }
    case 'remove_forest_layers': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      if (!forestRecord(s, project.id)) fail('No forest blocks or roads are stored for this project.', 404);
      s.forestLayers = s.forestLayers.filter((r) => r.projectId !== project.id);
      if (!s.forestLayers.length) delete s.forestLayers;
      return true;
    }
    // RR1 to RR3 (lib/reserve-record.mjs): a steward records this year's reading of the kept ground. The server reads it.
    case 'record_reserve_reading': {
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      const reading = readReserve(connectedArea, layers, reserveReadings(s, project.id), now);
      (s.reserveReadings ??= []).push({id, projectId: project.id, ...reading});
      return true;
    }
    // KG1 to KG3 (lib/kept-ground.mjs): a member marks, redraws or removes the ground they will keep on their own woodlot.
    case 'set_kept_ground': {
      const parcel = (s.parcels ?? []).find((x) => x.id === p.parcelId) ?? fail('Woodlot not found.', 404);
      if (parcel.createdBy !== user.id) fail('Only the member who recorded a woodlot can mark the ground kept on it.', 403);
      woodlandProject(s, parcel.projectId);
      if (parcel.status === 'withdrawn') fail('This woodlot was withdrawn.', 409);
      if (p.geometry == null) {
        if (!keptRecord(s, parcel.id)) fail('No ground is marked as kept on this woodlot.', 404);
        s.keptGround = s.keptGround.filter((k) => k.parcelId !== parcel.id);
        if (!s.keptGround.length) delete s.keptGround;
        return true;
      }
      const boundary = (parcel.boundaries ?? []).at(-1);
      if (!boundary || boundary.status !== 'reviewed') fail('This woodlot needs a reviewed boundary first.', 409);
      const kept = cleanKeptGround(p.geometry, boundary.geometry);
      s.keptGround = (s.keptGround ?? []).filter((k) => k.parcelId !== parcel.id);
      if (s.keptGround.length >= KEPT_LIMITS.perWorkspace) fail(`This co-op has reached ${KEPT_LIMITS.perWorkspace} marked patches.`, 429);
      s.keptGround.push({id, parcelId: parcel.id, ...kept, at: now});
      return true;
    }
    // ND1, ND2, ND6 (lib/node-changes.mjs): an owner switches a branch off, or back on, on their own woodlot.
    case 'set_node_change': {
      const parcel = (s.parcels ?? []).find((x) => x.id === p.parcelId) ?? fail('Woodlot not found.', 404);
      if (parcel.createdBy !== user.id) fail('Only the member who recorded a woodlot can change the plan on it.', 403);
      const project = woodlandProject(s, parcel.projectId);
      if (parcel.status === 'withdrawn') fail('This woodlot was withdrawn.', 409);
      if (!(parcel.boundaries ?? []).some((b) => b.status === 'reviewed')) fail('This woodlot needs a reviewed boundary first.', 409);
      if (typeof p.off !== 'boolean') fail('Say whether the branch is off or on.');
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      const branch = typeof p.branch === 'string' ? p.branch : '';
      const held = (s.nodeChanges ?? []).findIndex((c) => c.parcelId === parcel.id && c.branch === branch);
      if (!p.off) {
        if (held < 0) fail('That branch is not switched off on this woodlot.', 404);
        s.nodeChanges.splice(held, 1);
        if (!s.nodeChanges.length) delete s.nodeChanges;
        return true;
      }
      // PL6: a line of the reviewed layers, or of the project's plan lines
      if (![...(layers.layers.streams ?? []), ...(layers.layers.connectors ?? [])].some((f) => f.properties?.dfm_id === branch) && !isPlanLine(planRecord(s, project.id), branch))
        fail('That is not a line of this project’s reviewed layers or of its plan.');
      if (held >= 0) fail('That branch is already switched off on this woodlot.', 409);
      s.nodeChanges ??= [];
      if (s.nodeChanges.filter((c) => c.projectId === project.id).length >= NODE_LIMITS.perProject)
        fail(`This project has reached ${NODE_LIMITS.perProject} owners’ changes.`, 429);
      s.nodeChanges.push({id, projectId: project.id, parcelId: parcel.id, branch, at: now});
      return true;
    }
    case 'propose_corridor_use': {
      // RC2-RC4. Any member may propose; every refusal comes before the check (WS7).
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      s.corridorUses ??= [];
      if (s.corridorUses.filter((u) => u.projectId === project.id && RECREATION_LIVE.includes(u.status)).length >= RECREATION_LIMITS.usesPerProject)
        fail(`This project has reached ${RECREATION_LIMITS.usesPerProject} recreation uses in progress or adopted.`, 429);
      const name = text(p.name, 120, 'A name for the use');
      const kind = RECREATION_KINDS.includes(p.kind) ? p.kind : fail(`Choose a kind of use: ${RECREATION_KINDS.join(', ')}.`);
      const audience = RECREATION_AUDIENCES.includes(p.audience) ? p.audience : fail('Say who the use is for: members or public.');
      const features = cleanUseFeatures(p.features);
      const parcels = consentParcels(s, project.id);
      const crossed = crossedWoodlots(features, parcels);
      if (!crossed.length) fail('This route crosses no recorded woodlot with a reviewed boundary. Record the woodlots first, so their holders can agree.');
      const units = clearedUnits(id, features);
      const input = woodlandCheckInput(withClearedGround(layers.layers, adoptedUseUnits(s, project.id)), units, parcels, layers.params);
      const result = submitCheck(input, h.precomputedCheck);
      const holds = corridorHolds(result);
      s.corridorUses.push({
        id, projectId: project.id, name, kind, audience,
        description: typeof p.description === 'string' ? p.description.trim().slice(0, 1500) : '',
        features, units,
        layersVersionId: layers.id,
        check: storedResult(result), holds,
        clearedM2: Math.round((result.overlaps ?? []).reduce((sum, o) => sum + (o.overlapM2 ?? 0), 0)),
        woodlots: crossed.map((parcelId) => ({parcelId})),
        status: holds ? 'awaiting_agreement' : 'blocked',
        createdBy: user.id, createdAt: now,
      });
      return true;
    }
    case 'agree_corridor_use': {
      // RC4: only whoever recorded a crossed woodlot answers for it.
      const use = liveUse(s, p.id);
      if (use.basis === 'fact' || use.basis === 'band') fail('A recorded fact or an edge band is reviewed by a steward, not agreed to.', 409);
      if (use.status !== 'awaiting_agreement') fail('This use is not waiting for holders’ agreement.', 409);
      const parcel = (s.parcels ?? []).find((x) => x.id === p.parcelId);
      const entry = use.woodlots.find((w) => w.parcelId === p.parcelId);
      if (!parcel || !entry) fail('This use does not cross that woodlot.', 404);
      if (parcel.createdBy !== user.id) fail('Only the member who recorded a woodlot can agree to a use that crosses it.', 403);
      if (!['agree', 'refuse'].includes(p.decision)) fail('Choose agree or refuse.');
      if (p.decision === 'refuse') {
        use.status = 'declined';
        use.endedAt = now;
        return true;
      }
      if (p.attested !== true) fail('Confirm that you may agree to this use on the woodlot.');
      entry.agreedAt = now;
      if (use.woodlots.every((w) => w.agreedAt)) use.status = 'agreed';
      return true;
    }
    case 'open_corridor_use_vote': {
      // RC5.
      h.requireSteward(s, user.id);
      const use = liveUse(s, p.id);
      if (use.status !== 'agreed') fail('Every holder of a crossed woodlot must agree before the co-op votes.', 409);
      if (currentLayers(s, use.projectId)?.id !== use.layersVersionId)
        fail('The woodland layers changed after this use was checked. Propose it again.', 409);
      const electorate = s.members.filter((m) => m.status === 'active').map((m) => m.id);
      const days = Number.isInteger(p.days) && p.days >= 1 && p.days <= 60 ? p.days : 14;
      use.vote = {
        id, electorate, quorum: Math.ceil((electorate.length * 2) / 3),
        closesAt: now + days * 86_400_000, votes: [], status: 'open', createdBy: user.id, createdAt: now,
      };
      use.status = 'voting';
      return true;
    }
    case 'vote_corridor_use': {
      const use = liveUse(s, p.id);
      const v = use.vote;
      if (use.status !== 'voting' || !v || now >= v.closesAt) fail('Voting is closed.', 409);
      if (!v.electorate.includes(h.member.id)) fail('You are not in this vote’s frozen electorate.', 403);
      if (!['approve', 'oppose', 'abstain'].includes(p.choice)) fail('Choose approve, oppose or abstain.');
      v.votes = v.votes.filter((x) => x.memberId !== h.member.id);
      v.votes.push({memberId: h.member.id, choice: p.choice, at: now});
      return true;
    }
    case 'close_corridor_use_vote': {
      h.requireSteward(s, user.id);
      const use = liveUse(s, p.id);
      const v = use.vote;
      if (use.status !== 'voting' || !v) fail('No open vote on this use.', 409);
      if (now < v.closesAt && v.votes.length < v.electorate.length) fail('Wait for the deadline or all eligible members to vote.', 409);
      closeUseVote(use, now);
      return true;
    }
    case 'record_corridor_fact': {
      // CF1-CF4: a right-of-way that exists or a blowdown that happened. Recorded, never blocked.
      h.requireSteward(s, user.id);
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      s.corridorUses ??= [];
      if (s.corridorUses.filter((u) => u.projectId === project.id && RECREATION_LIVE.includes(u.status)).length >= RECREATION_LIMITS.usesPerProject)
        fail(`This project has reached ${RECREATION_LIMITS.usesPerProject} corridor records in progress or in effect.`, 429);
      const kind = FACT_KINDS.includes(p.kind) ? p.kind : fail(`Choose a kind of fact: ${FACT_KINDS.join(', ')}.`);
      const name = text(p.name, 120, 'A name');
      const source = text(p.source, 300, 'A source, such as a deed, a utility map or a field visit');
      const description = typeof p.description === 'string' ? p.description.trim().slice(0, 1500) : '';
      const parcels = consentParcels(s, project.id);
      const base = {id, projectId: project.id, basis: 'fact', kind, name, source, description, layersVersionId: layers.id, status: 'submitted', createdBy: user.id, createdAt: now};
      if (kind === 'blowdown') {
        const year = new Date(now).getUTCFullYear();
        if (!Number.isInteger(p.eventYear) || p.eventYear < 1900 || p.eventYear > year) fail(`Record the year of the blowdown, from 1900 to ${year}.`);
        if (!BLOWDOWN_SEVERITIES.includes(p.severity)) fail('Say whether the blowdown left gaps under a standing canopy (gaps) or took the stand down (stand-replacing).');
        const features = cleanUseFeatures(p.features, {polygonsOnly: true});
        // CF4: fallen trees stay habitat, so there is nothing to check and nothing to exclude.
        s.corridorUses.push({...base, features, units: [], eventYear: p.eventYear, severity: p.severity, holds: true, clearedM2: 0, check: null,
          woodlots: crossedWoodlots(features, parcels).map((parcelId) => ({parcelId}))});
        return true;
      }
      const features = cleanUseFeatures(p.features);
      const units = clearedUnits(id, features);
      // CF2: checked so the co-op sees what it does to the corridor; recorded either way.
      const result = submitCheck(woodlandCheckInput(withClearedGround(layers.layers, adoptedUseUnits(s, project.id)), units, parcels, layers.params), h.precomputedCheck);
      s.corridorUses.push({...base, features, units, holds: corridorHolds(result), check: storedResult(result),
        clearedM2: Math.round((result.overlaps ?? []).reduce((sum, o) => sum + (o.overlapM2 ?? 0), 0)),
        woodlots: crossedWoodlots(features, parcels).map((parcelId) => ({parcelId}))});
      return true;
    }
    case 'propose_edge_band': {
      // AG1-AG4: agroforestry beside the corridor, on the proposer's own woodlots.
      const project = woodlandProject(s, p.projectId);
      const layers = currentLayers(s, project.id) ?? fail('A steward must save and another steward review the woodland layers first.', 409);
      s.corridorUses ??= [];
      if (s.corridorUses.filter((u) => u.projectId === project.id && RECREATION_LIVE.includes(u.status)).length >= RECREATION_LIMITS.usesPerProject)
        fail(`This project has reached ${RECREATION_LIMITS.usesPerProject} corridor records in progress or in effect.`, 429);
      const kind = EDGE_BAND_KINDS.includes(p.kind) ? p.kind : fail(`Choose a kind of edge band: ${EDGE_BAND_KINDS.join(', ')}.`);
      const name = text(p.name, 120, 'A name');
      const species = cleanBandSpecies(p.species);
      const nativeStatusSource = text(p.nativeStatusSource, 300, 'Where the species’ native status comes from, such as a state flora');
      const year = new Date(now).getUTCFullYear();
      if (p.plantedYear != null && (!Number.isInteger(p.plantedYear) || p.plantedYear < 1800 || p.plantedYear > year + 5)) fail(`Record the planting year from 1800 to ${year + 5}, or leave it out.`);
      const features = cleanUseFeatures(p.features, {polygonsOnly: true});
      const parcels = consentParcels(s, project.id);
      const crossed = crossedWoodlots(features, parcels);
      if (!crossed.length) fail('Draw the band on a woodlot you recorded, with a reviewed boundary.');
      // AG4: the holder decides, so the band lies only on the proposer's own woodlots.
      if (crossed.some((parcelId) => (s.parcels ?? []).find((x) => x.id === parcelId)?.createdBy !== user.id))
        fail('An edge band lies only on woodlots you recorded. Draw it within your own woodlots.', 403);
      // AG1: no overlap with retained habitat or a core, as the corridor check measures it.
      const result = submitCheck(woodlandCheckInput(withClearedGround(layers.layers, adoptedUseUnits(s, project.id)), bandUnits(id, features), parcels, layers.params), h.precomputedCheck);
      if (result.status === 'incomplete') fail(`The band could not be checked against the corridor: ${(result.reasons ?? []).join(' ')}`);
      const overlapM2 = (result.overlaps ?? []).reduce((sum, o) => sum + (o.overlapM2 ?? 0), 0);
      if (overlapM2 >= 1) fail(`This band overlaps ${Math.round(overlapM2)} m² of retained forest or a core area. A band lies beside the corridor, on ground that is field today; the corridor itself is not farmed.`, 409);
      s.corridorUses.push({
        id, projectId: project.id, basis: 'band', kind, name,
        description: typeof p.description === 'string' ? p.description.trim().slice(0, 1500) : '',
        species, nativeStatusSource, ...(p.plantedYear != null ? {plantedYear: p.plantedYear} : {}),
        features, units: [], areaM2: featuresAreaM2(features), holds: true, clearedM2: 0, check: null,
        layersVersionId: layers.id, woodlots: crossed.map((parcelId) => ({parcelId})),
        status: 'submitted', createdBy: user.id, createdAt: now,
      });
      return true;
    }
    case 'review_corridor_fact': {
      h.requireSteward(s, user.id);
      const fact = liveUse(s, p.id);
      if (!['fact', 'band'].includes(fact.basis)) fail('Only a recorded fact or an edge band is reviewed; a use is agreed and voted on.', 409);
      h.review(fact, user.id, decision(p.decision), now);
      fact.reviewNote = text(p.note, 1500, 'A review note');
      return true;
    }
    case 'end_corridor_use': {
      // RC7: a steward, or the holder of any woodlot it crosses. Before adoption, also its proposer.
      const use = liveUse(s, p.id);
      if (use.basis === 'fact' || use.basis === 'band') {
        // CF5: a steward ends a fact that no longer holds, or withdraws one not yet reviewed.
        // AG6: a band's holder ends it too.
        if (!(use.basis === 'band' && use.createdBy === user.id)) h.requireSteward(s, user.id);
        if (!['submitted', 'reviewed'].includes(use.status)) fail('This record has already ended.', 409);
        use.status = use.status === 'reviewed' ? 'ended' : 'withdrawn';
        use.endedAt = now;
        return true;
      }
      const holder = use.woodlots.some((w) => (s.parcels ?? []).find((x) => x.id === w.parcelId)?.createdBy === user.id);
      const proposer = use.createdBy === user.id && use.status !== 'adopted';
      if (!holder && !proposer) h.requireSteward(s, user.id);
      if (!RECREATION_LIVE.includes(use.status)) fail('This use has already ended.', 409);
      if (use.vote?.status === 'open') { use.vote.status = 'withdrawn'; use.vote.closedAt = now; }
      use.status = use.status === 'adopted' ? 'ended' : 'withdrawn';
      use.endedAt = now;
      return true;
    }
    default: {
      // Old-growth care on a woodlot (OG1-OG6 in lib/woodland-care.mjs).
      if (!CARE_OPS.includes(op)) return false;
      const parcel = (s.parcels ?? []).find((x) => x.id === p.parcelId) ?? fail('Woodlot not found.', 404);
      woodlandProject(s, parcel.projectId);
      return applyCare(s, user, op, p, now, parcel, h);
    }
  }
}

function liveUse(s, id) {
  return (s.corridorUses ?? []).find((u) => u.id === id) ?? fail('Recreation use not found.', 404);
}

/**
 * The input and layers version for a preview of proposed treatments, or `incomplete` when the
 * project has no reviewed layers. Pure: the engine runs in the analysis worker (WS7).
 */
export function previewCheckInput(s, projectId, treatments = []) {
  const project = woodlandProject(s, projectId);
  const layers = currentLayers(s, project.id);
  if (!layers) return {incomplete: {status: 'incomplete', reasons: ['No reviewed woodland layers for this project.'], warnings: []}};
  // NC4: a preview refuses what a submission would refuse.
  const felling = noCutProblems(treatments);
  if (felling.length) fail(felling.join(' '));
  return {input: woodlandCheckInput(withClearedGround(layers.layers, adoptedUseUnits(s, project.id)), treatments, consentParcels(s, project.id), layers.params), layersVersionId: layers.id};
}
/** A check result as previews return it: stored form, with the layers version. */
export const previewResult = (result, layersVersionId) => ({...storedResult(result), layersVersionId});

/** Run the check for a proposed set of treatments without saving, on this thread (tests, dev). */
export function previewTreatmentCheck(s, projectId, treatments = []) {
  const prepared = previewCheckInput(s, projectId, treatments);
  if (prepared.incomplete) return prepared.incomplete;
  return previewResult(checkConnectivitySync(prepared.input), prepared.layersVersionId);
}

