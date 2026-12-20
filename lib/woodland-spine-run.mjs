// Runs one woodland engine job with dfm-core: a spine analysis or the corridor check. Used by
// the analysis worker thread (and, outside production, inline): each call can take seconds on a
// watershed, so a server never runs it on the thread that answers requests (WS7).
import { splitChanges } from './node-changes.mjs';
import {
  spineNetwork,
  projectSpine,
  climateRoutes,
  buildOutFrontier,
  parcelShares,
  placeLoops,
  landscapePlan,
  checkConnectivitySync,
} from '@viridis/dfm-core';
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
    // ND4: find which owners' changes still apply, on those woodlots alone, before the plan
    // is drawn with them. A stale change is set aside, never a reason to fail.
    let split = { applied: [], setAside: [] };
    if (input.nodeChanges?.length) {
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
    return landscapeResult(
      landscapePlan(plan, split.applied.length ? { changes: split.applied } : {}),
      input,
      split,
    );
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
