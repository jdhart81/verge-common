// The no-cut corridor: the rule that makes a woodland corridor a place old growth can return.
//
// Invariants (tests in tests/woodland-no-cut.test.mjs):
//   NC1 A treatment plan whose corridor check fails stays blocked. No vote, steward or agent
//       can let it proceed: redraw the units outside the corridor and submit it again.
//   NC2 Override votes recorded before this rule stay as history. None can be opened or voted
//       on; an open one can only be closed, as 'ended', and that changes no plan.
//   NC3 A plan can be reviewed only when its own check passed, so a plan returned to
//       'submitted' by an old override cannot be approved either.
//   NC4 Cutting trees is never a permitted treatment inside the corridor. The engine's light
//       treatments that fell trees (NO_CUT_INTENSITIES) cannot carry a corridor permission
//       here; care that fells none (invasive removal, native planting, grassland upkeep) can.
//   NC5 One sentence states the rule wherever the public reads about woodland projects, and
//       it never claims more than the software does: this is the co-op's own rule, recorded
//       with each owner's consent and enforced by the plan check, not a legal restriction.
//
// The engine (dfm-core) is unchanged; these rules are stricter than it, never looser.

/** Light treatments in dfm-core's LIGHT_INTENSITIES that fell trees. */
export const NO_CUT_INTENSITIES = Object.freeze([
  'single-tree-selection',
  'light-thinning',
]);

/** The engine's light treatments that may still carry a corridor permission (NC4). */
export const corridorCareIntensities = (lightIntensities) =>
  lightIntensities.filter((v) => !NO_CUT_INTENSITIES.includes(v));

export const NO_CUT_RULE =
  'Inside the corridor no trees are cut. It is left to grow back into old growth, and every harvest in the woods around it is checked so the corridor stays whole.';
export const NO_CUT_BASIS =
  'No-cut is the co-op’s own rule: each owner agrees to it for their stretch, and the plan check enforces it. It is not a legal restriction on the land. A conservation easement or a land trust is what makes it permanent.';
export const NO_CUT_BLOCKED =
  'This plan did not pass the corridor check. Trees in the corridor are not cut and there is no override: redraw the units outside the corridor and submit the plan again.';
export const NO_CUT_NO_OVERRIDE =
  'Trees in the corridor are not cut, so a blocked plan can no longer be put to an override vote. Redraw the units outside the corridor and submit the plan again.';
export const NO_CUT_VOTING_ENDED =
  'Override votes have ended: trees in the corridor are not cut. A steward can close this vote; the plan stays blocked.';

/**
 * NC4: one message per treatment unit that asks for a corridor permission to fell trees.
 * @param {Array<{properties?: Record<string, unknown>}>} treatments
 */
export function noCutProblems(treatments) {
  return (treatments ?? [])
    .filter(
      (f) =>
        f?.properties?.corridor_permitted === true &&
        NO_CUT_INTENSITIES.includes(String(f.properties.intensity)),
    )
    .map((f) => {
      const id =
        typeof f.properties.dfm_id === 'string' && f.properties.dfm_id
          ? f.properties.dfm_id.slice(0, 80)
          : '(unnamed)';
      const intensity = String(f.properties.intensity);
      return `Unit ${id} asks to cut trees inside the corridor (${intensity}). Inside the corridor no trees are cut: remove the corridor permission and draw the unit outside the corridor.`;
    });
}
