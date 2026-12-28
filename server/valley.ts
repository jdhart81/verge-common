// The database side of "Pick your part" (docs/PICK_YOUR_PART.md).
import { env } from 'cloudflare:workers';
import { getD1 } from '@/db/d1';
import { stepId } from '@/lib/land-map.mjs';
import { drawnRing } from '@/lib/shared-land.mjs';
import { isCurrent, partsTogether } from '@/lib/open-part.mjs';
import { planSlug, type ValleyPlan } from '@/lib/valley-plan.mjs';
import { landM2, partM2, piecesMark, valleyPieces } from '@/lib/valley-part.mjs';
import { validateBoundary } from '@/lib/monitoring.mjs';
import { addLandFor } from '@/server/land';
import { command, DomainError, load, membership, memberView, publicWorkspace } from '@/server/workspaces';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Parcel = { id: string; name?: string; createdBy: string; status: string; boundaries?: { id: string }[] };
type Part = { parcelId: string; picks: number[]; areaM2: number; ofM2: number; at: number; plan: string; version: string; outline: string };
export type ValleyLand = { landId: string; name: string; ring: number[][]; part: { picks: number[]; areaM2: number; ofM2: number; at: number; current: boolean } | null };
export type Valley = {
  coop: { id: string; name: string; member: 'active' | 'pending' | null; steward: boolean; open: boolean; public: boolean; archived: boolean };
  plan: { slug: string; version: string; title: string; reviewed: string } | null;
  mine: ValleyLand[];
  together: { neighbors: number; areaM2: number } | null;
  /** For stewards: what neighbors added (OP4). */
  added: { landId: string; name: string; areaM2: number; ofM2: number; current: boolean }[];
};

export const planOf = async (slug: string | null): Promise<ValleyPlan | null> => (slug && env.VALLEY_PLANS ? await env.VALLEY_PLANS.get(slug) : null);

/** VP2, OP4: the valley of one co-op, as this person may see it. */
export async function valleyFor(userId: string | null, coopId: string): Promise<Valley> {
  if (!UUID.test(coopId)) throw new DomainError('Co-op not found.', 404);
  const { row, state } = await load(coopId);
  const member = userId ? (state.members as { userId: string; status: string }[]).find((m) => m.userId === userId && ['active', 'pending'].includes(m.status)) : undefined;
  if (!member && row.visibility !== 'public') throw new DomainError('Co-op not found.', 404);
  const seen = publicWorkspace(state) as { name: string; design?: string; joinPolicy?: string };
  const active = member?.status === 'active';
  const plan = await planOf(planSlug(active ? state.design : seen.design ? { kind: 'public', url: seen.design } : null));
  const out: Valley = {
    coop: { id: coopId, name: member ? state.name : seen.name, member: active ? 'active' : member ? 'pending' : null, steward: false, open: seen.joinPolicy === 'open', public: row.visibility === 'public', archived: row.visibility === 'archived' },
    plan: plan && { slug: plan.slug, version: plan.version, title: plan.title, reviewed: plan.reviewed },
    mine: [], together: plan ? partsTogether(state, plan) : null, added: [],
  };
  if (!active || !userId) return out;
  const view = memberView(state, userId).state as { parcels: (Parcel & { mine: boolean })[]; openParts?: Part[]; members: { isYou?: boolean; role: string }[] };
  out.coop.steward = view.members.find((m) => m.isYou)?.role === 'steward';
  const part = (id: string) => view.openParts?.find((x) => x.parcelId === id) ?? null;
  for (const parcel of view.parcels) {
    const ring = drawnRing(parcel), had = part(parcel.id);
    if (parcel.mine && ring) out.mine.push({ landId: parcel.id, name: parcel.name ?? 'Your land', ring, part: had && { picks: had.picks, areaM2: had.areaM2, ofM2: had.ofM2, at: had.at, current: isCurrent(state, had, plan) } });
    else if (!parcel.mine && had) out.added.push({ landId: parcel.id, name: parcel.name ?? 'Land', areaM2: had.areaM2, ofM2: had.ofM2, current: isCurrent(state, had, plan) });
  }
  return out;
}

type Choice = { requestId?: string; coopId?: string; landId?: string; takeBack?: boolean; name?: string; ring?: number[][]; confirmed?: boolean; locale?: string; version?: string; mark?: string; picks?: number[]; memberName?: string };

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
  const plan = await planOf(planSlug(state.design));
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

export type ValleyInvite = { place: string; mine: boolean } | null;
/** What a card about the valley needs: that there is a plan, and whether this person already added a part. */
export async function valleyCard(state: { design?: { kind: string; url: string }; openParts?: Part[]; parcels?: Parcel[] }, userId: string | null): Promise<ValleyInvite> {
  const plan = await planOf(planSlug(state.design));
  return plan && { place: plan.place, mine: !!userId && (state.openParts ?? []).some((x) => state.parcels?.some((p) => p.id === x.parcelId && p.createdBy === userId)) };
}
/** The same for each co-op on Home. Reads only the parts of a record it needs. */
export async function valleyCards(userId: string, ids: string[]): Promise<Map<string, ValleyInvite>> {
  if (!env.VALLEY_PLANS || !ids.length) return new Map();
  const { results } = await getD1()
    .prepare("SELECT id, json_extract(state_json,'$.design') AS design, json_extract(state_json,'$.openParts') AS parts, CASE WHEN json_extract(state_json,'$.openParts') IS NULL THEN NULL ELSE json_extract(state_json,'$.parcels') END AS parcels FROM workspaces WHERE id IN (SELECT value FROM json_each(?)) AND json_extract(state_json,'$.design') IS NOT NULL")
    .bind(JSON.stringify(ids))
    .all<{ id: string; design: string; parts: string | null; parcels: string | null }>();
  return new Map(await Promise.all(results.map(async (r) => [r.id, await valleyCard({ design: JSON.parse(r.design), openParts: JSON.parse(r.parts ?? '[]'), parcels: JSON.parse(r.parcels ?? '[]') }, userId)] as const)));
}
