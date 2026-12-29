// The database side of "Pick your part" (docs/PICK_YOUR_PART.md).
import { env } from 'cloudflare:workers';
import { getD1 } from '@/db/d1';
import { stepId } from '@/lib/land-map.mjs';
import { drawnRing } from '@/lib/shared-land.mjs';
import { knownTogether } from '@/lib/living-valley.mjs';
import { isCurrent, partsTogether, shownParts } from '@/lib/open-part.mjs';
import { planSlug, type ValleyPlan } from '@/lib/valley-plan.mjs';
import { valleyPlaceOf } from '@/lib/valley-towns.mjs';
import { landM2, partM2, partShape, piecesMark, valleyPieces } from '@/lib/valley-part.mjs';
import { validateBoundary } from '@/lib/monitoring.mjs';
import { addLandFor } from '@/server/land';
import { command, DomainError, load, membership, memberView, publicWorkspace } from '@/server/workspaces';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Parcel = { id: string; name?: string; createdBy: string; status: string; boundaries?: { id: string }[] };
type Part = { parcelId: string; picks: number[]; areaM2: number; ofM2: number; at: number; plan: string; version: string; outline: string; id: string; shown?: number };
type Mark = { id: string; parcelId: string; kind: string; place: number[] };
export type ValleyLand = { landId: string; name: string; ring: number[][]; part: { picks: number[]; areaM2: number; ofM2: number; at: number; current: boolean; shown: boolean } | null; marks: { id: string; kind: string; place: number[] }[] };
export type Valley = {
  coop: { id: string; name: string; member: 'active' | 'pending' | null; steward: boolean; open: boolean; public: boolean; archived: boolean };
  plan: { slug: string; version: string; title: string; reviewed: string | null } | null;
  /** Where the co-op's own first drawing stands (docs/LIVING_VALLEY.md); null when it has a plan. */
  drawing: { state: 'none' | 'drawing' | 'failed'; why?: string; slow?: boolean; town?: string; can: boolean } | null;
  /** OP7: the parts neighbors agreed to show, as shapes with no name. */
  shown: { neighbors: number; rings: string[] };
  /** LV5: whether the page for the town is open to people outside. */
  town: boolean;
  mine: ValleyLand[];
  together: { neighbors: number; areaM2: number } | null;
  /** For stewards: what neighbors added (OP4). */
  added: { landId: string; name: string; areaM2: number; ofM2: number; current: boolean }[];
};

type Drawing = { look(place: number[], options?: { start?: boolean }): Promise<{ state: 'ready' | 'drawing' | 'failed' | 'waiting'; slug?: string; why?: string; again?: boolean }> };
const drawing = () => (globalThis as unknown as Record<symbol, Drawing | undefined>)[Symbol.for('vergecommon.valley-drawing')];
type Living = { place: number[]; town?: string };
type State = { region?: string; design?: { kind: string; url: string }; livingValley?: Living; openParts?: Part[]; parcels?: Parcel[] };
/** VP2, VP3: the co-op's plan: its reviewed one, else its own living one. */
async function planFor(state: State, { start = false } = {}): Promise<{ plan: ValleyPlan | null; living?: { state: 'drawing' | 'failed'; why?: string; slow?: boolean } }> {
  const reviewed = await planOf(planSlug(state.design));
  const at = reviewed ? null : valleyPlaceOf(state);
  if (!at || !drawing()) return { plan: reviewed };
  const found = await drawing()!.look(at.place, { start });
  if (found?.state === 'ready') { const plan = await planOf(found.slug!); if (plan) return { plan }; }
  return { plan: null, living: found?.state === 'failed' && !found.again ? { state: 'failed', why: found.why } : { state: 'drawing', slow: found?.state === 'failed' } };
}
const shapes = new Map<string, string[]>();
/** OP7: the shapes of the parts neighbors agreed to show, in no order that says whose is whose. */
function shownOf(state: State, plan: ValleyPlan) {
  const { neighbors, parts } = shownParts(state, plan) as { neighbors: number; parts: Part[] };
  const rings = parts.flatMap((part) => {
    const key = `${part.id}/${plan.version}`;
    let made = shapes.get(key);
    if (!made) {
      const ring = drawnRing(state.parcels!.find((p) => p.id === part.parcelId)), land = ring && valleyPieces(ring, plan);
      made = land ? partShape(land, part.picks, plan) : [];
      if (shapes.size >= 500) shapes.delete(shapes.keys().next().value!);
      shapes.set(key, made);
    }
    return made;
  });
  return { neighbors, rings: rings.sort() };
}

/** LV1: what of a co-op's valley a visitor may be shown: its published design, else its own valley. */
function outsideView(state: State & { operatorRestriction?: unknown }): State {
  const seen = publicWorkspace(state) as { design?: string; region?: string };
  return { design: seen.design ? { kind: 'public', url: seen.design } : undefined, ...(state.operatorRestriction ? {} : { livingValley: state.livingValley, region: seen.region }) };
}
export const planOf = async (slug: string | null): Promise<ValleyPlan | null> => (slug && env.VALLEY_PLANS ? await env.VALLEY_PLANS.get(slug) : null);

/** VP2, OP4: the valley of one co-op, as this person may see it. */
export async function valleyFor(userId: string | null, coopId: string): Promise<Valley> {
  if (!UUID.test(coopId)) throw new DomainError('Co-op not found.', 404);
  const { row, state } = await load(coopId);
  const member = userId ? (state.members as { userId: string; status: string }[]).find((m) => m.userId === userId && ['active', 'pending'].includes(m.status)) : undefined;
  if (!member && row.visibility !== 'public') throw new DomainError('Co-op not found.', 404);
  const seen = publicWorkspace(state) as { name: string; design?: string; joinPolicy?: string };
  const active = member?.status === 'active';
  // LV1: a visitor to a public co-op sees its living valley as they would its published design.
  const { plan, living } = await planFor(active ? state : outsideView(state), { start: true });
  const out: Valley = {
    coop: { id: coopId, name: member ? state.name : seen.name, member: active ? 'active' : member ? 'pending' : null, steward: false, open: seen.joinPolicy === 'open', public: row.visibility === 'public', archived: row.visibility === 'archived' },
    plan: plan && { slug: plan.slug, version: plan.version, title: plan.title, reviewed: plan.reviewed ?? null },
    drawing: plan ? null : { state: living?.state ?? 'none', why: living?.why, slow: living?.slow || undefined, town: active ? valleyPlaceOf(state)?.town : undefined, can: false },
    shown: plan ? shownOf(state, plan) : { neighbors: 0, rings: [] }, town: !!state.townPage,
    mine: [], together: plan ? partsTogether(state, plan) : null, added: [],
  };
  if (!active || !userId) return out;
  const view = memberView(state, userId).state as { parcels: (Parcel & { mine: boolean })[]; openParts?: Part[]; valleyMarks?: Mark[]; members: { isYou?: boolean; role: string }[] };
  out.coop.steward = view.members.find((m) => m.isYou)?.role === 'steward';
  if (out.drawing) out.drawing.can = out.coop.steward && !!drawing();
  const part = (id: string) => view.openParts?.find((x) => x.parcelId === id) ?? null;
  for (const parcel of view.parcels) {
    const ring = drawnRing(parcel), had = part(parcel.id);
    if (parcel.mine && ring) out.mine.push({ landId: parcel.id, name: parcel.name ?? 'Your land', ring, part: had && { picks: had.picks, areaM2: had.areaM2, ofM2: had.ofM2, at: had.at, current: isCurrent(state, had, plan), shown: !!had.shown }, marks: (view.valleyMarks ?? []).filter((m) => m.parcelId === parcel.id).map(({ id, kind, place }) => ({ id, kind, place })) });
    else if (!parcel.mine && had) out.added.push({ landId: parcel.id, name: parcel.name ?? 'Land', areaM2: had.areaM2, ofM2: had.ofM2, current: isCurrent(state, had, plan) });
  }
  return out;
}

type Choice = { do?: string; place?: number[]; town?: string; show?: boolean; open?: boolean; kind?: string; markId?: string; requestId?: string; coopId?: string; landId?: string; takeBack?: boolean; name?: string; ring?: number[][]; confirmed?: boolean; locale?: string; version?: string; mark?: string; picks?: number[]; memberName?: string };

/** OP2, OP3: add, change or take back a part. New land is recorded first, through the map's own steps. */
export async function savePart(user: { id: string }, input: Choice): Promise<Valley> {
  if (!UUID.test(input.requestId ?? '')) throw new DomainError('A request ID is required.');
  if (!UUID.test(input.coopId ?? '')) throw new DomainError('Co-op not found.', 404);
  const coopId = input.coopId!, requestId = await stepId(input.requestId!, 'set_open_part');
  let { state } = await load(coopId);
  if (!membership(state, user.id)) {
    if (state.members.some((m: { userId: string }) => m.userId === user.id) || !input.memberName) throw new DomainError('Join this co-op to add your part.', 403);
    // The same request to join as anywhere else: an open co-op takes the person in at once, any other asks its stewards.
    ({ state } = await command(coopId, user, { op: 'request_membership', payload: { name: input.memberName }, requestId: await stepId(input.requestId!, 'request_membership') }, (await load(coopId)).row.version));
    if (!membership(state, user.id)) return valleyFor(user.id, coopId);
  }
  if (input.takeBack === true) {
    await command(coopId, user, { op: 'set_open_part', payload: { parcelId: input.landId, takeBack: true }, requestId }, 0);
    return valleyFor(user.id, coopId);
  }
  const { plan } = await planFor(state);
  if (!plan) throw new DomainError('This co-op has no valley plan yet.', 409);
  if (input.version !== plan.version) throw new DomainError('The valley plan changed. Reload the page and pick again.', 409);
  let landId = input.landId, ring: number[][] | null | undefined;
  if (landId) {
    ring = drawnRing(state.parcels.find((p: Parcel) => p.id === landId && p.createdBy === user.id));
    if (!ring) throw new DomainError('That land is not yours on this co-op’s map.', 404);
  } else {
    try { ring = validateBoundary({ type: 'Polygon', coordinates: [input.ring] }).geometry.coordinates[0]; }
    catch (e) { throw new DomainError((e as Error).message); }
  }
  const land = valleyPieces(ring!, plan);
  if (!land?.pieces.length) throw new DomainError('The path does not cross this land.');
  const picks = [...new Set(Array.isArray(input.picks) ? input.picks : [])].sort((a, b) => a - b);
  if (input.mark !== piecesMark(land) || !picks.length || !picks.every((n) => Number.isInteger(n) && n >= 0 && n < land.pieces.length))
    throw new DomainError('Those pieces do not match this land. Reload the page and pick again.', 409);
  if (!landId) ({ landId } = await addLandFor(user, { requestId: input.requestId, coopId, name: input.name, land: 'woods', geometry: { type: 'Polygon', coordinates: [ring] }, confirmed: input.confirmed, outside: false, locale: input.locale }));
  const now = await load(coopId);
  const parcel = now.state.parcels.find((p: Parcel) => p.id === landId) as Parcel;
  const openPart = { outline: parcel.boundaries?.at(-1)?.id, plan: plan.slug, version: plan.version, picks, areaM2: partM2(land, picks), ofM2: landM2(land) };
  // The pieces are in the payload so that the same request ID can never carry two choices.
  await command(coopId, user, { op: 'set_open_part', payload: { parcelId: landId, picks }, requestId }, now.row.version, { openPart });
  return valleyFor(user.id, coopId);
}

/** LV1 to LV5, OP7: everything else a person does on the valley page. The same address as a part, which the phone apps already allow. */
export async function valleyAction(user: { id: string }, input: Choice): Promise<Valley> {
  if (!UUID.test(input.requestId ?? '')) throw new DomainError('A request ID is required.');
  if (!UUID.test(input.coopId ?? '')) throw new DomainError('Co-op not found.', 404);
  const coopId = input.coopId!, now = await load(coopId);
  if (!membership(now.state, user.id)) throw new DomainError('Join this co-op first.', 403);
  const [op, payload] = ({
    start: ['start_living_valley', { place: input.place, town: input.town }],
    show: ['show_open_part', { parcelId: input.landId, show: input.show }],
    mark: ['set_valley_mark', { parcelId: input.landId, kind: input.kind, place: input.place }],
    unmark: ['set_valley_mark', { remove: input.markId }],
    town: ['open_town_page', { open: input.open }],
  } as Record<string, [string, Record<string, unknown>]>)[input.do ?? ''] ?? [];
  if (!op) throw new DomainError('Not something this page does.');
  if (op === 'start_living_valley' && !drawing()) throw new DomainError('This site does not draw valleys.', 409);
  await command(coopId, user, { op, payload, requestId: await stepId(input.requestId!, op) }, now.row.version);
  return valleyFor(user.id, coopId);
}

export type TownPage = { coop: { id: string; name: string; public: boolean }; open: boolean; steward: boolean; plan: ValleyPlan; share: number | null; hectares: number | null; together: Valley['together']; shown: Valley['shown']; known: { kind: string; count: number }[] };
/** LV5: the page a co-op takes to its town, for members, and for anyone once a steward opened it. */
export async function townFor(userId: string | null, coopId: string): Promise<TownPage> {
  if (!UUID.test(coopId)) throw new DomainError('Page not found.', 404);
  const { row, state } = await load(coopId), member = userId ? membership(state, userId) : null;
  if (!member && (!state.townPage || state.operatorRestriction || row.visibility === 'archived')) throw new DomainError('Page not found.', 404);
  const { plan } = await planFor(state);
  if (!plan) throw new DomainError('Page not found.', 404);
  const hectares = plan.of?.hectares ?? null, seen = publicWorkspace(state) as { name: string };
  return {
    coop: { id: coopId, name: member ? state.name : seen.name, public: row.visibility === 'public' }, open: !!state.townPage, steward: member?.role === 'steward', plan,
    hectares, share: hectares ? (plan.acres * 0.40468564224) / hectares : null, together: partsTogether(state, plan), shown: shownOf(state, plan), known: knownTogether(state, plan),
  };
}

export type ValleyInvite = { place: string; mine: boolean } | null;
/** What a card about the valley needs: that there is a plan, and whether this person already added a part. */
export async function valleyCard(state: State, userId: string | null): Promise<ValleyInvite> {
  const { plan } = await planFor(state);
  return plan && { place: plan.place, mine: !!userId && (state.openParts ?? []).some((x) => state.parcels?.some((p) => p.id === x.parcelId && p.createdBy === userId)) };
}
/** The card on a public page or in the directory, from the whole record. Only the watershed's name leaves. */
export const publicValleyCard = (state: State & { operatorRestriction?: unknown }) => valleyCard(outsideView(state), null);
/** For a steward of a co-op with no plan: that a first drawing can be started, or that it is under way. */
export function valleyOffer(state: State & { members?: { userId: string; role: string; status: string }[] }, userId: string): 'start' | 'drawing' | null {
  if (!drawing() || !state.members?.some((m) => m.userId === userId && m.role === 'steward' && m.status === 'active')) return null;
  return valleyPlaceOf(state) ? 'drawing' : 'start';
}
/** The same for each co-op on Home. Reads only the parts of a record it needs. */
export async function valleyCards(userId: string, ids: string[]): Promise<Map<string, ValleyInvite>> {
  if (!env.VALLEY_PLANS || !ids.length) return new Map();
  const { results } = await getD1()
    .prepare("SELECT id, region, json_extract(state_json,'$.design') AS design, json_extract(state_json,'$.livingValley') AS living, json_extract(state_json,'$.openParts') AS parts, CASE WHEN json_extract(state_json,'$.openParts') IS NULL THEN NULL ELSE json_extract(state_json,'$.parcels') END AS parcels FROM workspaces WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .all<{ id: string; region: string; design: string | null; living: string | null; parts: string | null; parcels: string | null }>();
  return new Map(await Promise.all(results.map(async (r) => [r.id, await valleyCard({ region: r.region, design: JSON.parse(r.design ?? 'null') ?? undefined, livingValley: JSON.parse(r.living ?? 'null') ?? undefined, openParts: JSON.parse(r.parts ?? '[]'), parcels: JSON.parse(r.parcels ?? '[]') }, userId)] as const)));
}
