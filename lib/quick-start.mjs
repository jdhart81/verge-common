// The short start: a new landowner names their land, draws it and reaches Plan my land from one
// screen. Pure: it builds the same commands the long way sends (a private co-op, one place, one
// parcel, one outline), so every server check still applies. Invariants (tests in
// tests/quick-start.test.mjs):
//  QS1 one screen asks for four things and no more: a name for the land, whether it is woods, its
//      outline, and that it is the member's land or they have the owner's permission;
//  QS2 nothing new on the server: the steps are the existing create, create_project,
//      record_parcel and save_boundary commands, in that order, each with its own request id;
//  QS3 no consent is assumed. Without the member's confirmation there are no steps. Leave to
//      send the land's location to outside services is a separate choice, off unless chosen, and
//      is stored exactly as chosen;
//  QS4 what is filled in for the member is said on the screen: a private co-op named after the
//      land, with the country and currency its place suggests (CV6), and the shared project the land goes under (QS7);
//  QS5 a step that fails hides nothing: the member is told how far it got and is taken to
//      whatever was made, where the next-step card carries on;
//  QS7 the land goes under a project the whole co-op shares, never one named after it (SL1, SL2 in
//      lib/shared-land.mjs): woods under the corridor project, so they count toward the corridor
//      from the first day, and a field or yard under the fields project. The project that is
//      there is used; one is made only when there is none;
//  QS6 it is offered only to a signed-in member who has no co-op, and the full form stays.
//
// The app grows itself when every landowner can be a founder (tests in tests/grow-itself.test.mjs):
//  GS1 a landowner starting alone chooses whether neighbors may find this co-op and join it, or
//      keep it private. Neither is chosen for them: nothing runs until they choose. A member
//      adding land to a co-op they joined is not asked;
//  GS2 a public start is for a place, not for the land: the co-op is named for the town or valley
//      the member gives ("<place> Woods"), its region is that place, it lets neighbors join
//      straight away (OJ1) and it takes a short link made from the place when that link is free.
//      All through the existing commands (update_coop, set_join_policy, set_link), after the land;
//  GS3 the land stays private either way: the public co-op shows its name, place, a fixed line
//      about what it is and how many members it has, never the land's name, outline or size, or
//      the member's name;
//  GS4 a short link that is taken or not allowed only leaves the co-op without one (the steward
//      can pick another under Settings); the start still succeeds. A public step that fails says
//      the land was saved and the co-op is still private.
//  GS5 a town whose valley can be drawn is written with its state (lib/valley-towns.mjs), so the
//      co-op's valley is drawn at once. The state is added only when the land lies near that town.
import { startPlace } from './coverage.mjs';
import { townWords } from './valley-towns.mjs';
import { validateBoundary } from './monitoring.mjs';
import { MAX_DRAWN_HECTARES } from './draw-land.mjs';
import { CORRIDOR_PROJECT, FIELDS_PROJECT, sharedProject, sharedRegion } from './shared-land.mjs';

export const QUICK_STEPS = Object.freeze(['create', 'create_project', 'record_parcel', 'save_boundary']);
// QS7: the one question about the land itself.
export const LAND_QUESTION = 'What is it today?';
export const LAND_KINDS = Object.freeze([
  Object.freeze({ id: 'woods', label: 'Mostly woods' }),
  Object.freeze({ id: 'open', label: 'Open ground, a field or a yard' }),
]);
export const QUICK_CONFIRM = 'This is my land, or I have the owner’s permission to plan it.';
export const QUICK_OUTSIDE = 'Let VergeCommon send this land’s location to outside services when I ask for something that needs it: its outline to the planning services for a field or yard plan, and its bounding box to Copernicus for a satellite search. Woods sketches need neither.';
export const QUICK_DEFAULTS = 'This starts a private co-op with only you in it, named after your land. Its country and currency follow where your land is; you can change them and invite neighbors later. Nobody else sees your land.';
// NL5: what a member who joined a neighbor's co-op is told in place of QUICK_DEFAULTS.
export const QUICK_JOINED = 'Your land is added to this co-op. Only you and the stewards see its name and outline, unless you later choose to show its outline on the co-op map.';
export const QUICK_CONSENT_REFERENCE = 'Confirmed by the member when the land was added';
export const QUICK_PROGRESS = Object.freeze({
  create: 'Nothing was made. Try again.',
  create_project: 'Your private co-op was made, but not the place for your land.',
  record_parcel: 'Your private co-op was made, but your land was not recorded.',
  save_boundary: 'Your land was recorded, but its outline was not saved.',
  update_coop: 'Your land was saved, but the co-op is still private. You can make it public under Settings.',
  set_join_policy: 'Your land was saved and the co-op is public. Choose who can join under Settings.',
});

const clean = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

// GS2, GS3: the public face of a co-op started for a place.
export const SHARE_QUESTION = 'Should neighbors be able to find this co-op and join it?';
export const SHARE_PUBLIC = 'Yes: start a public co-op for my town, so neighbors can find it and join straight away. The name and outline of my land stay private.';
export const SHARE_PRIVATE = 'Not now: keep it private. I can make it public later under Settings.';
export const SHARE_PLACE = 'Your town';
// In country that is not forest a co-op is not called woods (LM8 in lib/valley-maker.mjs).
export const shareName = (place, woods = true) => `${clean(place, 60)} ${woods ? 'Woods' : 'Landscape'}`;
export const shareSummary = (place, woods = true) => `Neighbors in ${clean(place, 60)} ${woods ? 'growing old woods back together' : 'joining wild ground back together'}, one piece of land at a time. Your land stays yours, and joining commits you to nothing.`;
/** GS2: a short link made from the place, or '' when the place makes no allowed link. */
export function shareLink(place) {
  const base = clean(place, 60)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 33)
    .replace(/-+$/, '');
  const link = base ? `${base}-woods` : '';
  return /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/.test(link) ? link : '';
}

/**
 * QS1 to QS3: the commands for a quick start, or the reason there are none.
 * @param {{ landName?: string, land?: string, projects?: unknown, woodland?: boolean, geometry?: any, confirmed?: boolean, outside?: boolean, locale?: string, joined?: boolean, share?: { place?: string } | null, newId?: () => string }} [input]
 * @returns {{ ok: true, steps: { op: string, payload: Record<string, unknown>, requestId: string }[], projectId: string } | { ok: false, error: string }}
 */
export function quickStart({ landName, land = '', projects = [], woodland = true, geometry, confirmed, outside = false, locale = '', joined = false, share = null, newId = () => crypto.randomUUID() } = {}) {
  const name = clean(landName, 100);
  if (!name) return { ok: false, error: 'Give your land a name.' };
  if (!LAND_KINDS.some((kind) => kind.id === land)) return { ok: false, error: 'Say whether it is mostly woods, or a field or yard.' };   // QS1
  const place = share && !joined ? clean(share.place, 60) : '';
  if (share && !joined && !place) return { ok: false, error: 'Name your town, so neighbors can find the co-op.' };   // GS2
  if (confirmed !== true) return { ok: false, error: 'Confirm that this is your land, or that you have the owner’s permission.' };   // QS3
  let areaSquareMetres;
  try {
    ({ areaSquareMetres } = validateBoundary(geometry));
  } catch (error) {
    return { ok: false, error: `Draw the outline of your land first. ${error.message}` };
  }
  if (areaSquareMetres > MAX_DRAWN_HECTARES * 10000) return { ok: false, error: 'That outline is far larger than one piece of land. Zoom in to your land and draw it again.' };
  const where = startPlace({ ring: geometry?.coordinates?.[0], locale });           // CV6: not every land is in the United States
  const town = townWords(place, geometry?.coordinates?.[0]?.[0]);                  // GS5
  const link = place ? shareLink(town.short) : '';
  // QS7: woods wait under the fields project only where woodland tools are off
  const kind = land === 'woods' && woodland ? 'woods' : 'open';
  const held = joined ? sharedProject(projects, kind) : undefined;
  const project = kind === 'woods' ? { ...CORRIDOR_PROJECT, kind: 'woodland' } : { ...FIELDS_PROJECT, kind: 'landscape' };
  const steps = [
    { op: 'create', payload: { name, region: 'Not set yet', summary: `A private start for ${name}.`, country: where.country, currency: where.currency } },                // the member's name is the account's, filled in by the server
    { op: 'create_project', payload: { ...project, region: sharedRegion(town.region) } },
    { op: 'record_parcel', payload: { name, landReference: 'Not recorded yet', areaSquareMetres: Math.max(1, Math.round(areaSquareMetres)), consentReference: QUICK_CONSENT_REFERENCE, notes: '' } },
    { op: 'save_boundary', payload: { geometry, consentReference: QUICK_CONSENT_REFERENCE, externalSearchAllowed: outside === true } },
    // GS2: a start for a place goes public, opens to neighbors and takes a short link (GS3: the land's name is never used here)
    ...(place
      ? [
          { op: 'update_coop', payload: { name: shareName(town.short), region: town.region, summary: shareSummary(town.short), visibility: 'public' } },
          { op: 'set_join_policy', payload: { policy: 'open' } },
          ...(link ? [{ op: 'set_link', payload: { link } }] : []),
        ]
      : []),
  ]
    .filter((step) => !(held && step.op === 'create_project'))
    .filter((step) => !(joined && step.op === 'create'))                              // NL5: the co-op is already there
    .map((step) => ({ ...step, requestId: newId() }));
  return { ok: true, steps, projectId: held?.id ?? '' };
}

// NL5: the same, for land added to a co-op the member has joined.
export const JOINED_PROGRESS = Object.freeze({
  create_project: 'Nothing was added. Try again.',
  record_parcel: 'A place was made in the co-op, but your land was not recorded.',
  save_boundary: 'Your land was recorded, but its outline was not saved.',
});

/**
 * QS2, QS5: run the steps through `send(body)`, which resolves to the server's answer or throws.
 * @param {{ op: string, payload: Record<string, unknown>, requestId: string }[]} steps
 * @param {(body: unknown) => Promise<any>} send
 * @param {{ id?: string, version?: number, projectId?: string }} [coop] the co-op to add to, for a member who has joined one (NL5), and the shared project already there (QS7)
 * @returns {Promise<{ ok: true, id: string } | { ok: false, id: string, failed: string, message: string }>}
 */
export async function runQuickStart(steps, send, coop = {}) {
  let id = String(coop.id ?? '');
  let version = Number(coop.version ?? 0);
  let projectId = String(coop.projectId ?? '');
  let parcelId = '';
  for (const step of steps) {
    try {
      const payload = { ...step.payload, ...(step.op === 'record_parcel' ? { projectId } : {}), ...(step.op === 'save_boundary' ? { parcelId } : {}) };
      const answer = await send(step.op === 'create' ? { op: step.op, requestId: step.requestId, payload } : { op: step.op, id, version, requestId: step.requestId, payload });
      if (step.op === 'create') id = String(answer.id ?? '');
      else version = answer.version;
      if (step.op === 'create' && !id) throw new Error('The co-op was not made.');
      if (step.op === 'create_project') projectId = answer.state?.projects?.at(-1)?.id ?? '';
      if (step.op === 'record_parcel') parcelId = answer.state?.parcels?.at(-1)?.id ?? '';
    } catch (error) {
      if (step.op === 'set_link') continue;                                          // GS4: the co-op simply has no short link yet
      return { ok: false, id, failed: step.op, message: `${(coop.id ? JOINED_PROGRESS : QUICK_PROGRESS)[step.op]} ${error?.message ?? ''}`.trim() };   // QS5
    }
  }
  return { ok: true, id };
}
