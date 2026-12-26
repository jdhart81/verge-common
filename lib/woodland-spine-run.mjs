// Runs one woodland engine job with dfm-core: a spine analysis or the corridor check. Used by
// the analysis worker thread (and, outside production, inline): each call can take seconds on a
// watershed, so a server never runs it on the thread that answers requests (WS7).
import { area } from '@turf/area';
import { intersect } from '@turf/intersect';
import { splitChanges } from './node-changes.mjs';
import {
  spineNetwork,
  projectSpine,
  climateRoutes,
  buildOutFrontier,
  parcelShares,
  placeLoops,
  landscapePlan,
  coreJoins,
  crossingPlaces,
  nodeTieIn,
  loopDesign,
  connectedArea,
  checkConnectivitySync,
  deriveSpine,
} from '@viridis/dfm-core';
import { JOIN_LIMITS, joinsResult } from './forest-layers.mjs';
import { TIE_LIMITS, tieInput, tieResult } from './node-tie.mjs';
import { backupDesign, backupResult } from './loop-links.mjs';
import { connectedReading } from './connected-area.mjs';
import {
  SPINE_ANALYSES,
  sharesInput,
  loopsOptions,
  landscapeInput,
  landscapeResult,
} from './woodland-spine.mjs';

/** Job kinds the worker runs: the spine analyses and the corridor check. */
export const WOODLAND_JOBS = Object.freeze([...SPINE_ANALYSES, 'check']);

/** Network cut search budget: the engine default; past it robustness is reported as null. */
export const CUT_BUDGET = 20000;

export function runWoodlandJob(kind, input) {
  if (!WOODLAND_JOBS.includes(kind))
    throw Object.assign(new Error('Choose a spine analysis.'), { status: 400 });
  if (kind === 'check') return checkConnectivitySync(input);
  if (kind === 'network')
    return spineNetwork(input, { cuts: true, cutBudget: CUT_BUDGET });
  if (kind === 'outlook') return projectSpine(input);
  if (kind === 'climate') return climateRoutes(input);
  if (kind === 'shares') return parcelShares(sharesInput(input));
  if (kind === 'landscape') {
    const plan = landscapeInput(input);
    // LS11: public outlines by the thousand need areas only
    const areaOnly = (input.publicParcels ?? []).map((f) => f.properties.dfm_id);
    const options = (changes) => ({
      ...(changes.length ? { changes } : {}),
      ...(areaOnly.length ? { areaOnly } : {}),
    });
    // ND4: find which owners' changes still apply before the plan is drawn with them. A stale
    // change is set aside, never a reason to fail. The test is the engine's own (a corridor
    // covers at least 1 m2 of the woodlot), asked of each changed woodlot and branch alone.
    let split = { applied: [], setAside: [] };
    if (input.nodeChanges?.length) {
      const drafted = deriveSpine({
        streams: plan.streams,
        connectors: plan.connectors,
        water: plan.water,
        params: plan.params,
      });
      if (drafted.status !== 'ok')
        return landscapeResult(landscapePlan(plan, options([])), input);
      const corridorOf = new Map(
        drafted.features.map((f) => [String(f.properties.source_id), f]),
      );
      const parcelOf = new Map(plan.parcels.map((p) => [p.properties.dfm_id, p]));
      const crossing = new Map();
      for (const c of input.nodeChanges) {
        const corridor = corridorOf.get(c.branch),
          parcel = parcelOf.get(c.parcel);
        const part =
          corridor && parcel
            ? intersect({ type: 'FeatureCollection', features: [corridor, parcel] })
            : null;
        if (part && area(part) >= 1) {
          if (!crossing.has(c.parcel)) crossing.set(c.parcel, new Set());
          crossing.get(c.parcel).add(c.branch);
        }
      }
      split = splitChanges(input.nodeChanges, crossing);
      const drawn = landscapePlan(plan, options(split.applied));
      if (drawn.status === 'ok') return landscapeResult(drawn, input, split);
      // The engine disagreed about a change at the 1 m2 line: ask it which apply, the long way.
      const changed = new Set(input.nodeChanges.map((c) => c.parcel));
      const first = landscapePlan({
        ...plan,
        parcels: plan.parcels.filter((p) => changed.has(p.properties.dfm_id)),
      });
      if (first.status !== 'ok') return landscapeResult(first, input);
      split = splitChanges(
        input.nodeChanges,
        new Map(first.parcels.map((p) => [p.id, new Set(p.branches)])),
      );
    }
    return landscapeResult(landscapePlan(plan, options(split.applied)), input, split);
  }
  if (kind === 'connected')
    // CN1 (lib/connected-area.mjs): the engine's own measure of how much kept ground works as one piece
    return connectedReading(connectedArea, input);
  if (kind === 'backups')
    // LL1 (lib/loop-links.mjs): the engine's own reading of second ways round the stream network
    return backupResult(backupDesign(loopDesign, input), input);
  if (kind === 'tiein')
    // TI1 (lib/node-tie.mjs): the engine's own reading of how each woodlot ties in
    return tieResult(nodeTieIn(tieInput(input), { maxLinkM: TIE_LIMITS.maxLinkM }), input);
  if (kind === 'joins') {
    // JN1 (lib/forest-layers.mjs): the engine's own reading, on the plan's lines, inside the stored box.
    const forest = input.forest;
    if (!forest) throw Object.assign(new Error('Fetch the forest blocks and roads first.'), { status: 409 });
    const plan = landscapeInput(input);
    const lines = { streams: plan.streams, connectors: plan.connectors, water: plan.water, params: plan.params };
    const widths = Object.values(plan.params?.spineWidthByOrderM ?? {}).filter((w) => Number.isFinite(w) && w > 0);
    const link = plan.params?.connectorWidthM != null || !widths.length ? {} : { linkWidthM: Math.min(...widths), linkWidthSource: 'The narrowest reviewed corridor width' };
    const joins = coreJoins({ ...lines, landscape: forest.landscape, cores: forest.cores, barriers: forest.barriers }, { maxLinkM: JOIN_LIMITS.maxLinkM, ...link });
    if (joins.status !== 'ok') return joinsResult(joins, null, forest, input.plan);
    // Streams only: a stream place is where water already passes, which a reviewed link is not.
    const places = crossingPlaces({ streams: plan.streams, landscape: forest.landscape, cores: forest.cores, barriers: forest.barriers }, { maxGapM: JOIN_LIMITS.maxGapM, spacingM: JOIN_LIMITS.spacingM, perPair: JOIN_LIMITS.perPair });
    return joinsResult(joins, places, forest, input.plan);
  }
  if (kind === 'loops')
    return placeLoops({ ...input, treatments: [] }, loopsOptions());
  return buildOutFrontier(input);
}

/** The spine analyses only (the check has its own paths). */
export function runSpineAnalysis(kind, input) {
  if (!SPINE_ANALYSES.includes(kind))
    throw Object.assign(new Error('Choose a spine analysis.'), { status: 400 });
  return runWoodlandJob(kind, input);
}
