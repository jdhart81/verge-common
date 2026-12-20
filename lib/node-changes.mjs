// An owner's changes to their own node of the landscape plan. The plan is drafted for the whole
// landscape first; an owner then decides about their own land, and every change shows what it
// costs the whole (docs/WOODLAND.md, "The landscape first"). Pure. The command is in
// lib/woodland.mjs, the engine work in lib/woodland-spine-run.mjs.
// Invariants (tests in tests/node-changes.test.mjs):
//  ND1 only the member who recorded a woodlot switches a branch off, or back on, on it. A
//      steward cannot do it for them;
//  ND2 a change names a woodlot of a woodland project with a reviewed boundary and a line of
//      the project's current reviewed layers. Switching back on removes the record. At most
//      NODE_LIMITS.perProject a project;
//  ND3 a change is the owner's stated position on the plan, and only that. It alters no
//      reviewed layer, no corridor check and no treatment plan: those stay as stewards
//      reviewed them, and the screen says so. Decided by the owner on 20 December 2026: a
//      change never lifts protection. What the owner gets for carrying the corridor is a
//      share of the co-op's programme income (lib/corridor-shares.mjs);
//  ND4 the landscape plan applies the changes that still apply (the branch is still a line and
//      its corridor still crosses that woodlot). The rest are set aside and named; a stale
//      change never fails the plan;
//  ND5 the cost is the engine's: corridor removed on the woodlot, corridor cut off upstream, and
//      the landscape's joined share after. Every member sees those totals; the rows stay as LA4
//      has them (a member's own, a steward's all);
//  ND6 the record holds the woodlot, the branch and the time. The owner is the woodlot's own
//      record, so no member's id is stored again.
export const NODE_LIMITS = Object.freeze({ perProject: 200 });

/** The changes a project holds, oldest first. */
export const nodeChanges = (s, projectId) => (s?.nodeChanges ?? []).filter((c) => c.projectId === projectId);

/** ND4: the changes as the engine takes them, for the woodlots this analysis has. */
export function changesForPlan(s, projectId, parcelIds) {
  const have = new Set(parcelIds);
  return nodeChanges(s, projectId).filter((c) => have.has(c.parcelId)).map((c) => ({ parcel: c.parcelId, branch: c.branch }));
}

/**
 * ND4: split changes into those that still apply and those to set aside. `crossing` maps a
 * woodlot's id to the ids of the branches whose corridor crosses it (from the engine).
 */
export function splitChanges(changes, crossing) {
  const applied = [], setAside = [];
  for (const c of changes ?? []) (crossing.get(c.parcel)?.has(c.branch) ? applied : setAside).push({ parcel: c.parcel, branch: c.branch });
  return { applied, setAside };
}
