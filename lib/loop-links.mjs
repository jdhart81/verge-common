// Second ways round the stream network. A stream backbone is a tree: every line is the only way
// out for what lies upstream of it, so one break cuts a whole headwater off. This reading
// proposes the links between branch tips that give lines a second way round. Pure; the reading
// is the `backups` analysis (lib/woodland-spine-run.mjs).
// Invariants (tests in tests/loop-links.test.mjs):
//  LL1 it is the engine's own reading: loopDesign of dfm-core on the lines of the landscape plan
//      (the plan lines when stored, else the reviewed lines), asked to stop at the middle of
//      the 20 to 30 percent band (BACKUP_LIMITS.targetShare). Where the plan is already at or
//      over the middle, so that nothing could be added, it is asked once more to stop at the
//      top of the band (BACKUP_LIMITS.topShare): a plan in the band still needs second ways;
//  LL2 where the project has stored public roads, a link that crosses none is chosen before one
//      that does and each link says how many it crosses; without them the result says roads
//      were not read;
//  LL3 what is kept for a link is its two ends, its length, what it is for, how many lines it
//      gives a second way and the roads on it. At most BACKUP_LIMITS.links are kept, in the
//      order the engine chose them, and the result says how many there were;
//  LL4 every member sees the same result: it is drawn from the co-op's lines and public roads
//      and names no woodlot. It proposes nothing into the project.
export const BACKUP_LIMITS = Object.freeze({ targetShare: 0.25, topShare: 0.3, links: 120, offered: 12 });
export const BACKUP_NO_ROADS = 'Roads were not read: no public roads are stored for this project, so a link may cross one.';

const r5 = (v) => Math.round(v * 1e5) / 1e5;

/** LL1: what the engine is given. */
export function backupInput(input) {
  return {
    streams: input.plan?.streams ?? input.streams ?? [],
    connectors: input.connectors ?? [],
    water: input.water ?? [],
    params: input.plan?.params ?? input.params,
    ...(input.roads?.barriers?.length ? { barriers: input.roads.barriers } : {}),
  };
}

/** LL1: the reading, with the one further ask where the plan is already at the middle of the band. */
export function backupDesign(loopDesign, input) {
  const given = backupInput(input);
  const first = loopDesign(given, { targetShare: BACKUP_LIMITS.targetShare });
  if (first?.status !== 'ok' || first.chosen.length || first.before.share < BACKUP_LIMITS.targetShare) return first;
  return loopDesign(given, { targetShare: BACKUP_LIMITS.topShare });
}

/** LL3: the engine's result as kept and shown. */
export function backupResult(result, input = null) {
  if (result?.status !== 'ok') return { status: result?.status ?? 'incomplete', reasons: result?.reasons ?? ['The second ways could not be read.'], warnings: [] };
  const roads = !!input?.roads?.barriers?.length;
  const highway = new Set(input?.roads?.highways ?? []);
  const links = result.chosen.map((c, i) => ({
    line: result.links[i].geometry.coordinates.map((p) => [r5(p[0]), r5(p[1])]),
    lengthM: c.lengthM,
    purpose: c.purpose,
    linesGivenASecondWay: c.bridgesClosed,
    ...(roads ? { roads: (c.crossings ?? []).length, highway: (c.crossings ?? []).some((id) => highway.has(id)) } : {}),
  }));
  return {
    status: 'ok',
    engine: result.engine,
    reasons: [],
    warnings: [...result.warnings.filter((w) => /short of|left out|separate outlets/.test(w)), ...(roads ? [] : [BACKUP_NO_ROADS])],
    summary: {
      lines: result.before.bridges,
      singleWayBefore: result.before.bridges, singleWayAfter: result.after.bridges,
      exposureHaBefore: result.before.exposureHa, exposureHaAfter: result.after.exposureHa,
      shareBefore: result.before.share, shareAfter: result.after.share,
      links: links.length, loopLinks: result.counted.loopLinks, coverLinks: result.counted.coverLinks, linkKm: result.counted.linkKm,
      ...(roads ? { linksCrossingARoad: result.barriers?.linksCrossing ?? 0 } : {}),
    },
    links: links.slice(0, BACKUP_LIMITS.links),
    roadsRead: roads,
    ...(input?.plan?.planLines ? { planLines: input.plan.planLines } : {}),
    limitations: result.limitations,
  };
}
