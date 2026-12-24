// The living picture: one drawing of what a co-op is building, at the top of its page. Woodlots,
// the hedges between them, a stream, alley rows, homes, with the plants and animals a hedge and
// an old wood are for. It is drawn from the co-op's records and from nothing else. Invariants
// (tests in tests/living-land.test.mjs):
//  LL1 every element stands for a record the viewer may already see: a home per active member, a
//      wood per woodlot its owner has drawn (full once its owner has joined), a hedge per shared plan with a
//      hedge, alley rows when a shared plan has them, a stream once the corridor map is reviewed;
//  LL2 plants and animals are illustration. They belong to the kind of element (a hedge is drawn
//      in flower, a joined wood with a bird) and never appear because of a link or a count, and
//      the picture always says it is not a count or sighting of wildlife. Structural records only;
//  LL3 the picture places nothing. Elements sit in fixed slots; no boundary, name or location of
//      any member's land is used;
//  LL4 the same records give the same picture, for every member;
//  LL5 the picture stays readable: at most 4 woods, 3 hedges and 6 homes are drawn, and the
//      numbers beside it always give the true totals;
//  LL6 the picture has a text equivalent that states the same totals.
import { helpersScreen } from './local-helpers-view.mjs';

export const SCENE_LIMITS = Object.freeze({ woods: 4, hedges: 3, homes: 6 });
export const SCENE_CAPTION = 'A picture of what your co-op is building. It grows with your records. It is not a count or sighting of wildlife.';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The scene for one member's view of a co-op. `view` is memberView(...).state. */
export function landScene(view) {
  const members = (view?.members ?? []).filter((member) => member.status === 'active').length;
  const progress = Object.values(view?.corridorProgress ?? {});
  const woodlots = progress.reduce((n, p) => n + Math.max(p.woodlots ?? 0, p.recorded ?? 0), 0);
  // land drawn in the co-op but not on the corridor still counts as mapped (SL6: a count only)
  const drawn = Math.max(woodlots, view?.sharedLand?.total ?? 0);
  const joined = progress.reduce((n, p) => n + (p.joined ?? 0), 0);
  const stream = progress.some((p) => p.reached?.map === true);
  // Only plans their owners have shared: every member sees the same ones (LL4).
  const shared = (view?.fieldDesigns ?? []).filter((design) => design.shared === true);
  const hedges = shared.filter((design) => (design.links ?? []).some((link) => link?.type === 'hedgerow')).length;
  const alleys = shared.some((design) => design.mode && design.mode !== 'perimeter_hedge');
  const crew = helpersScreen(view);
  const drawnWoods = Math.min(woodlots, SCENE_LIMITS.woods);
  const drawnJoined = Math.min(joined, drawnWoods);
  const chips = [
    plural(members, 'neighbor', 'neighbors'),
    woodlots ? `${plural(woodlots, 'woodlot', 'woodlots')} mapped, ${joined} joined` : drawn ? `${plural(drawn, 'piece', 'pieces')} of land mapped` : 'No land mapped yet',
    hedges ? plural(hedges, 'hedge planned', 'hedges planned') : 'No hedge planned yet',
    `${crew.seatsFilled} of ${crew.seatsTotal} crew seats`,
  ];
  return {
    homes: Math.min(members, SCENE_LIMITS.homes),
    woods: Array.from({ length: drawnWoods }, (_, i) => (i < drawnJoined ? 'joined' : 'mapped')),
    hedges: Math.min(hedges, SCENE_LIMITS.hedges),
    alleys,
    stream,
    bare: !woodlots && !hedges && !alleys,
    totals: { members, woodlots, joined, hedges, crewFilled: crew.seatsFilled, crewSeats: crew.seatsTotal },
    chips,
    caption: SCENE_CAPTION,                                                          // LL2
    label: `Illustration of your co-op: ${chips.join(', ')}${alleys ? ', alley rows planned' : ''}${stream ? ', corridor map reviewed' : ''}.`, // LL6
  };
}
