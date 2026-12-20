// Member-pool shares drafted from the corridor each member's land carries. A member whose
// woodlot holds the old-growth corridor carries an ecological asset for the whole co-op, and
// the corridor on it stays protected whatever position they take on the plan (the owner's
// decision of 20 December 2026: a change never lifts protection, and the owner should be paid
// for the asset from the co-op's programme income). This drafts the shares of an allocation
// charter on that basis. Pure; the screen is components/corridor-share-draft.tsx.
// Invariants (tests in tests/corridor-shares.test.mjs):
//  EA1 the basis is the engine's shares analysis and nothing else: ground kept (reviewed
//      retained corridor and core areas) on each woodlot, in hectares. Not timber, not value,
//      not what the landscape plan asks, and not a branch an owner has left off: protection
//      does not depend on that position, so the share does not either;
//  EA2 only a woodlot with a current reviewed consent counts. A woodlot without one is listed
//      with its hectares and counted as nothing;
//  EA3 a member's hectares are those of the woodlots they recorded (the server names the
//      recording member on each row it gives a steward; a browser never sees account ids). A
//      woodlot recorded by someone who is not an active member is listed apart and is in no
//      one's share;
//  EA4 every active member has a row. Shares are whole basis points that total exactly 10,000,
//      by largest remainder with ties to the lower member id. With no counted hectares there
//      is no draft, and the reason is said;
//  EA5 it is a draft. It fills the charter form, a steward may change any figure, and nothing
//      is adopted until the members vote as for any charter. The software moves no money and
//      certifies no credit;
//  EA6 the basis travels with the proposal: the project, the reviewed layers and each member's
//      hectares are written into the proposal's text, so members see what they vote on.
const HA = 10_000;
const ha = (m2) => Math.round((m2 / HA) * 100) / 100;

/**
 * @param {{parcel: string, consent: string, keptM2: number, member: string|null}[]} rows - the
 *   shares analysis's parcel rows, as a steward receives them (member: the recording member's id)
 * @param {{id: string, name?: string}[]} parcels - the co-op's parcels, for their names
 * @param {{id: string, name: string, status: string}[]} members
 * @returns {{status: 'ok'|'none', reason?: string, totalHa: number,
 *   members: {id, name, keptHa, woodlots, shareBps}[],
 *   uncommitted: {parcel, name, keptHa}[], unowned: {parcel, name, keptHa}[]}}
 */
export function corridorShareDraft(rows, parcels, members) {
  const active = (members ?? []).filter((m) => m.status === 'active');
  const byId = new Map(active.map((m) => [m.id, m]));
  const parcelOf = new Map((parcels ?? []).map((p) => [p.id, p]));
  const m2 = new Map(active.map((m) => [m.id, 0])), count = new Map(active.map((m) => [m.id, 0]));
  const uncommitted = [], unowned = [];
  for (const row of rows ?? []) {
    const kept = Number.isFinite(row?.keptM2) && row.keptM2 > 0 ? row.keptM2 : 0;
    const parcel = parcelOf.get(row?.parcel);
    const listed = { parcel: row?.parcel, name: parcel?.name ?? row?.parcel, keptHa: ha(kept) };
    if (row?.consent !== 'covered') { uncommitted.push(listed); continue; }
    const member = byId.get(row.member);
    if (!member) { unowned.push(listed); continue; }
    m2.set(member.id, m2.get(member.id) + kept);
    count.set(member.id, count.get(member.id) + 1);
  }
  const total = [...m2.values()].reduce((a, b) => a + b, 0);
  const base = active.map((m) => ({ id: m.id, name: m.name, keptHa: ha(m2.get(m.id)), woodlots: count.get(m.id), shareBps: 0 }));
  if (!active.length) return { status: 'none', reason: 'This co-op has no active members.', totalHa: 0, members: base, uncommitted, unowned };
  if (!(total > 0))
    return { status: 'none', reason: 'No active member’s woodlot has both a current reviewed consent and reviewed corridor or core area on it, so there is nothing to draft shares from.', totalHa: 0, members: base, uncommitted, unowned };
  // EA4: largest remainder, in integers (square metres are rounded to whole numbers first).
  const whole = active.map((m) => BigInt(Math.round(m2.get(m.id))));
  const sum = whole.reduce((a, b) => a + b, 0n);
  const rowsOut = base.map((r, i) => ({ ...r, shareBps: Number((whole[i] * 10000n) / sum), rest: (whole[i] * 10000n) % sum }));
  let left = 10000 - rowsOut.reduce((a, r) => a + r.shareBps, 0);
  for (const r of [...rowsOut].sort((a, b) => (a.rest === b.rest ? (a.id < b.id ? -1 : 1) : a.rest > b.rest ? -1 : 1))) {
    if (left <= 0) break;
    r.shareBps += 1; left -= 1;
  }
  return { status: 'ok', totalHa: ha(total), members: rowsOut.map(({ rest: _rest, ...r }) => r), uncommitted, unowned };
}

/** EA6: the basis as the proposal's text carries it. */
export function corridorShareBasis(draft, { projectName, layersVersionId, day }) {
  const lines = [
    `Member-pool shares follow the corridor each member's land carries in "${projectName}": hectares of reviewed retained corridor and core area on woodlots with a current reviewed consent (reviewed layers ${String(layersVersionId).slice(0, 8)}, worked out ${day}).`,
    ...draft.members.map((m) => `${m.name}: ${m.keptHa.toFixed(2)} ha on ${m.woodlots} ${m.woodlots === 1 ? 'woodlot' : 'woodlots'}, ${(m.shareBps / 100).toFixed(2)}%.`),
    `Total counted: ${draft.totalHa.toFixed(2)} ha.`,
  ];
  if (draft.uncommitted.length) lines.push(`Not counted, no current reviewed consent: ${draft.uncommitted.length} ${draft.uncommitted.length === 1 ? 'woodlot' : 'woodlots'}.`);
  if (draft.unowned.length) lines.push(`Not counted, recorded by someone who is not an active member: ${draft.unowned.length} ${draft.unowned.length === 1 ? 'woodlot' : 'woodlots'}.`);
  lines.push('The corridor on a member’s land stays protected whatever position that member takes on the landscape plan, and the share does not change with that position. The shares are redrafted when the reviewed layers or the consents change, by a new vote.');
  return lines.join('\n');
}
export const CORRIDOR_SHARE_NOTE =
  'This drafts each member’s share of the member pool from the hectares of protected corridor and core area on their consented woodlots. It is a starting point: change any figure before you open the vote. Nothing is adopted until the members vote, and this software moves no money and certifies no credit.';

/**
 * EA3: the shares analysis's rows with the recording member's id on each, for a steward. The
 * id is the co-op's member id, never an account id; null when no active member recorded it.
 */
export function rowsWithMembers(rows, parcels, members) {
  const byUser = new Map((members ?? []).filter((m) => m.status === 'active').map((m) => [m.userId, m.id]));
  const recorder = new Map((parcels ?? []).map((p) => [p.id, p.createdBy]));
  return (rows ?? []).map((row) => ({ ...row, member: byUser.get(recorder.get(row.parcel)) ?? null }));
}
