// The reserve is finite: no record or audit entry is discarded to make room.
//
// Two budgets (tests in tests/workspace-capacity.test.mjs):
//   SC1 Everything except corridor records counts against the general budget, as before:
//       650 KB before growth pauses, 750 KB hard.
//   SC2 Corridor records (woodland layers, treatment plans and corridor uses, facts and bands)
//       are mostly map geometry and count against their own budget: 2 MB before growth
//       pauses, 2.5 MB hard. They no longer consume the general budget, and the general
//       records no longer consume theirs.
//   SC3 Either budget pausing pauses growth; either reaching its hard limit makes the co-op
//       full. Safety commands keep working in the reserve exactly as before.
//   SC4 A co-op without corridor records is measured as one with an empty set of them.
//   SC5 The change receipts (audit) count by number, not by bytes. One is about 520 bytes, so
//       while they shared the general budget a co-op paused after about 1,200 changes with no
//       records at all. The general budget is for what people write.
export const WORKSPACE_CAPACITY = Object.freeze({
  growthAuditEntries: 9000,
  hardAuditEntries: 10000,
  growthBytes: 650000,
  hardBytes: 750000,
  corridorGrowthBytes: 2_000_000,
  corridorHardBytes: 2_500_000,
  warningFraction: 0.9,
});
// contextParcels: public parcel outlines kept with a landscape (CX4, lib/context-parcels.mjs).
const CORRIDOR_KEYS = ['woodlandLayers', 'treatmentPlans', 'corridorUses', 'contextParcels', 'nodeChanges', 'planLines', 'forestLayers', 'keptGround', 'reserveReadings', 'openParts', 'valleyMarks'];

const encoder = new TextEncoder();
// UTF-8 length without building the byte array where the runtime can count directly.
const utf8Length =
  typeof Buffer === 'undefined'
    ? (text) => encoder.encode(text).length
    : (text) => Buffer.byteLength(text);
const bytes = (value) => utf8Length(JSON.stringify(value));
/** Bytes of the corridor records alone (SC2); 0 when the co-op has none (SC4). */
export function corridorBytes(state) {
  let size = 0;
  for (const key of CORRIDOR_KEYS)
    if (state[key]?.length) size += bytes(state[key]);
  return size;
}

/** Both measures in one pass over the record: each part is serialized once. */
function measure(state) {
  const left = { ...state, audit: [] };                                    // SC5
  for (const key of CORRIDOR_KEYS) if (state[key]?.length) left[key] = []; // SC2
  return { corridor: corridorBytes(state), size: bytes(left) };
}

/** General bytes: the whole record minus its corridor records and change receipts (SC1, SC5). */
export function workspaceBytes(state) {
  return measure(state).size;
}

/** This projection intentionally exposes no counts from another member's data. */
export function workspaceCapacity(state) {
  const count = state.audit?.length ?? 0;
  const { size, corridor } = measure(state);
  const limits = WORKSPACE_CAPACITY;
  const full =
    count >= limits.hardAuditEntries ||
    size >= limits.hardBytes ||
    corridor >= limits.corridorHardBytes;
  const growthPaused =
    full ||
    count >= limits.growthAuditEntries ||
    size >= limits.growthBytes ||
    corridor >= limits.corridorGrowthBytes;
  const near =
    count >= limits.growthAuditEntries * limits.warningFraction ||
    size >= limits.growthBytes * limits.warningFraction ||
    corridor >= limits.corridorGrowthBytes * limits.warningFraction;
  return {
    level: full
      ? 'full'
      : growthPaused
        ? 'safety_only'
        : near
          ? 'near_limit'
          : 'normal',
    growthPaused,
    safetyReserveAvailable: !full,
  };
}

const safetyOperations = new Set([
  'block_member',
  'unblock_member',
  'report_content',
  'resolve_report',
  'remove_comment',
  'hide_update',
  'remove_own_update',
  'revoke_invitation',
  'revoke_partnership',
  'revoke_satellite_consent',
  'revoke_parcel_consent',
  'decline_parcel_consent',
  'withdraw_parcel',
  'revoke_agreement',
  'leave',
  'archive',
  'cancel_event',
  'transfer_stewardship',
  'end_partner_participation',
  'revoke_event_result',
  'withdraw_care_action',
]);

/** Classification never grants permission: normal domain authorization still runs. */
export function isWorkspaceSafetyCommand(state, user, input) {
  const op = input.op;
  const p = input.payload ?? {};
  if (safetyOperations.has(op)) return true;
  // SL5 (lib/shared-land.mjs): an owner can always stop showing their outline.
  if (op === 'share_land_outline') return p.shared === false;
  // OP2 (lib/open-part.mjs): and always take back their part.
  if (op === 'set_open_part') return p.takeBack === true;
  // OP7, LV2, LV5 (lib/living-valley.mjs): and stop showing it, take a mark away, or close the town page.
  if (op === 'show_open_part') return p.show === false;
  if (op === 'set_valley_mark') return !!p.remove;
  if (op === 'open_town_page') return p.open === false;
  if (op === 'member_status') return ['removed', 'rejected'].includes(p.status);
  if (op === 'member_role') return p.role === 'member';
  if (op === 'respond_partner_invitation') return p.decision === 'decline';
  if (op === 'project_status')
    return p.status === 'cancelled' && p.visibility === 'members';
  if (op === 'update_coop') {
    // Withdrawal cannot smuggle new profile text into the reserve or unarchive.
    return (
      state.visibility !== 'archived' &&
      p.visibility === 'private' &&
      p.name === state.name &&
      p.region === state.region &&
      p.summary === state.summary
    );
  }
  if (op === 'event_rsvp' && p.response === 'not_going') {
    return !!state.events
      ?.find((event) => event.id === p.id)
      ?.rsvps?.some((response) => response.userId === user.id);
  }
  return false;
}

/** Return an actionable error without exposing the size of private records. */
export function workspaceCapacityIssue(
  previous,
  next,
  user,
  input,
) {
  const limits = WORKSPACE_CAPACITY;
  const count = next.audit?.length ?? 0;
  const { size, corridor } = measure(next);
  if (
    count > limits.hardAuditEntries ||
    size > limits.hardBytes ||
    corridor > limits.corridorHardBytes
  ) {
    return 'This co-op has reached its safety storage limit. Existing records are preserved. Send a private operator report at /report/ for help; account deletion remains available in Your account.';
  }
  if (
    !isWorkspaceSafetyCommand(previous, user, input) &&
    (workspaceCapacity(previous).growthPaused ||
      count > limits.growthAuditEntries ||
      size > limits.growthBytes ||
      corridor > limits.corridorGrowthBytes)
  ) {
    return 'New co-op activity is paused to preserve room for safety changes. You can still use the remaining reserve to report, block, remove, revoke or archive. Contact the operator at /report/ to plan an archival migration.';
  }
  return null;
}
