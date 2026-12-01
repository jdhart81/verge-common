// The corridor's crown trees are never cut: the rule that lets a woodland corridor grow back
// into old growth. The mission is connected old-growth nodes across any landscape; the canopy
// is what becomes old growth, so it stays, and light work beneath it is allowed.
//
// Invariants (tests in tests/woodland-no-cut.test.mjs):
//   NC1 A treatment plan whose corridor check fails stays blocked. No vote, steward or agent
//       can let it proceed: redraw the units and submit it again.
//   NC2 Override votes recorded before this rule stay as history. None can be opened or voted
//       on; an open one can only be closed, as 'ended', and that changes no plan.
//   NC3 A plan can be reviewed only when its own check passed, so a plan returned to
//       'submitted' by an old override cannot be approved either.
//   NC4 Crown trees are never cut inside the corridor. A treatment that takes them
//       (CROWN_CUT_INTENSITIES) cannot carry a corridor permission here. Light thinning
//       beneath the canopy, which covers light removal of blowdown, can, with a reason, and so
//       can care that fells nothing (invasive removal, native planting, grassland upkeep).
//   NC5 One sentence states the rule wherever the public reads about woodland projects, and
//       it never claims more than the software does: this is the co-op's own rule, recorded
//       with each owner's consent and enforced by the plan check, not a legal restriction.
//
// The engine (dfm-core) is unchanged; these rules are stricter than it, never looser. What a
// light thinning takes is recorded as the member states it: the software sees no trees.

/** Light treatments in dfm-core's LIGHT_INTENSITIES that take crown (canopy) trees. */
export const CROWN_CUT_INTENSITIES = Object.freeze(['single-tree-selection']);

/** The engine's light treatments that may carry a corridor permission here (NC4). */
export const corridorCareIntensities = (lightIntensities) =>
  lightIntensities.filter((v) => !CROWN_CUT_INTENSITIES.includes(v));

export const NO_CUT_RULE =
  'Inside the corridor the crown trees, the tall trees that make the canopy, are never cut. Light thinning beneath them and light removal of blowdown are allowed. The corridor is left to grow back into old growth, and every harvest in the woods around it is checked so the corridor stays whole.';
export const NO_CUT_BASIS =
  'This is the co-op’s own rule: each owner agrees to it for their stretch, and the plan check enforces it. It is not a legal restriction on the land. A conservation easement or a land trust is what makes it permanent.';
export const NO_CUT_BLOCKED =
  'This plan did not pass the corridor check. Crown trees in the corridor are never cut and there is no override: redraw the units outside the corridor, or record light work beneath the canopy as a permitted light thinning, and submit the plan again.';
export const NO_CUT_NO_OVERRIDE =
  'Crown trees in the corridor are never cut, so a blocked plan can no longer be put to an override vote. Redraw the units outside the corridor, or record light work beneath the canopy as a permitted light thinning, and submit the plan again.';
export const NO_CUT_VOTING_ENDED =
  'Override votes have ended: crown trees in the corridor are never cut. A steward can close this vote; the plan stays blocked.';
export const NO_CUT_EDITOR =
  'Crown trees in the corridor are never cut: single-tree selection cannot be corridor permitted. Use light-thinning for work beneath the canopy.';

/**
 * NC4: one message per treatment unit that asks for a corridor permission to take crown trees.
 * @param {Array<{properties?: Record<string, unknown>}>} treatments
 */
export function noCutProblems(treatments) {
  return (treatments ?? [])
    .filter(
      (f) =>
        f?.properties?.corridor_permitted === true &&
        CROWN_CUT_INTENSITIES.includes(String(f.properties.intensity)),
    )
    .map((f) => {
      const id =
        typeof f.properties.dfm_id === 'string' && f.properties.dfm_id
          ? f.properties.dfm_id.slice(0, 80)
          : '(unnamed)';
      const intensity = String(f.properties.intensity);
      return `Unit ${id} asks to cut crown trees inside the corridor (${intensity}). Crown trees in the corridor are never cut: draw the unit outside the corridor, or record light work beneath the canopy as light-thinning.`;
    });
}
