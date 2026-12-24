// How a member's woodlot off the plan ties back into the backbone. All conservation is good
// conservation, and it is worth more joined: every woodlot the plan's corridors do not reach
// gets the link that would join it, and a second way out where there is one. Pure; the reading
// is the `tiein` analysis (lib/woodland-spine-run.mjs), the card is in
// components/woodland-spine-panel.tsx.
// Invariants (tests in tests/node-tie.test.mjs):
//  TI1 it is the engine's own reading: nodeTieIn of dfm-core, on the lines of the landscape plan
//      (the plan lines when stored, else the reviewed lines). The nodes are the co-op's mapped
//      woodlots, each as an outline and an id: its consent, owner and notes do not reach the
//      engine (LA3);
//  TI2 where the project has stored public roads (lib/forest-layers.mjs) a link that crosses
//      fewer roads is chosen first and every link says how many it crosses. Without them the
//      result says that roads were not read;
//  TI3 a steward sees every woodlot's row. A member who is not a steward sees the totals and
//      the rows of woodlots they recorded; where their tie lands on another member's woodlot it
//      says "another woodlot" and no more (WS8);
//  TI4 it proposes nothing into the project and changes no reviewed layer, check or share. A
//      link is a straight line on a map for a person to walk;
//  TI5 what is kept for a link is its two ends, its length and the roads on it;
//  TI6 where a member has marked the ground they will keep on a woodlot (lib/kept-ground.mjs),
//      that patch is the node in place of the whole woodlot, and the row says so.
export const TIE_LIMITS = Object.freeze({ maxLinkM: 1500 });
export const TIE_NO_ROADS = 'Roads were not read: no public roads are stored for this project, so a link may cross one.';

const r5 = (v) => Math.round(v * 1e5) / 1e5;

/** TI1: what the engine is given. */
export function tieInput(input) {
  return {
    streams: input.plan?.streams ?? input.streams ?? [],
    connectors: input.connectors ?? [],
    water: input.water ?? [],
    params: input.plan?.params ?? input.params,
    // KG4 (lib/kept-ground.mjs): where a member marked the ground they will keep, that is the node
    nodes: (input.parcels ?? [])
      .filter((f) => f?.geometry?.type === 'Polygon')
      .map((f) => ({ type: 'Feature', properties: { dfm_id: f.properties.dfm_id }, geometry: input.kept?.[f.properties.dfm_id] ? { type: 'Polygon', coordinates: [input.kept[f.properties.dfm_id]] } : f.geometry })),
    ...(input.roads?.barriers?.length ? { barriers: input.roads.barriers } : {}),
  };
}

/** TI5: the engine's result as kept and shown. */
export function tieResult(result, input = null) {
  if (result?.status !== 'ok') return { status: result?.status ?? 'incomplete', reasons: result?.reasons ?? ['The tie-in could not be read.'], warnings: [] };
  const roads = !!input?.roads?.barriers?.length;
  const highway = new Set(input?.roads?.highways ?? []);
  const lines = new Map(result.links.map((f) => [f.properties.dfm_id, f.geometry.coordinates.map((c) => [r5(c[0]), r5(c[1])])]));
  const nodeIds = new Set(result.nodes.map((n) => n.id));
  const link = (l) =>
    l
      ? {
          to: l.to,
          toKind: l.toKind,
          lengthM: l.lengthM,
          ...(l.adjoins ? { adjoins: true } : { line: lines.get(l.id) ?? null }),
          ...(roads ? { roads: (l.crossings ?? []).length, highway: (l.crossings ?? []).some((id) => highway.has(id)) } : {}),
          ...(l.bridgesClosed != null ? { linesGivenASecondWay: l.bridgesClosed } : {}),
        }
      : null;
  const s = result.summary;
  return {
    status: 'ok',
    engine: result.engine,
    reasons: [],
    warnings: [...result.warnings.filter((w) => /out of reach|farther than|hang on a single link|hangs on a single link/.test(w)), ...(roads ? [] : [TIE_NO_ROADS])],
    summary: {
      woodlots: s.nodes, woodlotsHa: s.nodesHa,
      reached: s.joined, reachedHa: s.joinedHa,
      tied: s.tied, tiedHa: s.tiedHa,
      outOfReach: s.outOfReach, outOfReachHa: s.outOfReachHa,
      withSecondWay: s.withSecondWay, linkKm: s.linkKm,
      linesGivenASecondWay: s.bridgesClosed,
      planShareBefore: s.planShareBefore, planShareWithLinks: s.planShareWithLinks,
      ...(roads ? { linksCrossingARoad: s.linksCrossing ?? 0 } : {}),
    },
    woodlots: result.nodes.map((n) => ({ id: n.id, node: input?.kept?.[n.id] ? 'kept ground' : 'woodlot', areaHa: n.areaHa, state: n.state, nearestM: n.nearestM, tie: link(n.tie), secondWay: link(n.secondWay) })),
    woodlotIds: [...nodeIds],
    roadsRead: roads,
    ...(input?.plan?.planLines ? { planLines: input.plan.planLines } : {}),
    limitations: result.limitations,
  };
}

/** TI3: what a member who is not a steward sees. */
export function tieForViewer(result, { steward, ownParcelIds }) {
  if (steward || !result || result.status !== 'ok') return result;
  const own = new Set(ownParcelIds ?? []);
  const all = new Set(result.woodlotIds ?? []);
  const hide = (l) => (l && l.toKind === 'node' && all.has(l.to) && !own.has(l.to) ? { ...l, to: 'another woodlot' } : l);
  const others = [...all].filter((id) => !own.has(id));
  const scrub = (m) => others.reduce((text, id) => text.split(id).join('another woodlot'), String(m));
  return {
    ...result,
    warnings: result.warnings.map(scrub),
    woodlots: result.woodlots.filter((w) => own.has(w.id)).map((w) => ({ ...w, tie: hide(w.tie), secondWay: hide(w.secondWay) })),
    woodlotIds: [...own].filter((id) => all.has(id)),
    woodlotsForStewards: true,
  };
}
