// The short start: a new landowner names their land, draws it and reaches Plan my land from one
// screen. Pure: it builds the same commands the long way sends (a private co-op, one place, one
// parcel, one outline), so every server check still applies. Invariants (tests in
// tests/quick-start.test.mjs):
//  QS1 one screen asks for three things and no more: a name for the land, its outline, and that
//      it is the member's land or they have the owner's permission;
//  QS2 nothing new on the server: the steps are the existing create, create_project,
//      record_parcel and save_boundary commands, in that order, each with its own request id;
//  QS3 no consent is assumed. Without the member's confirmation there are no steps. Leave to
//      send the land's location to outside services is a separate choice, off unless chosen, and
//      is stored exactly as chosen;
//  QS4 what is filled in for the member is said on the screen: a private co-op named after the
//      land, with the country and currency its place suggests (CV6), and one place of the same name;
//  QS5 a step that fails hides nothing: the member is told how far it got and is taken to
//      whatever was made, where the next-step card carries on;
//  QS6 it is offered only to a signed-in member who has no co-op, and the full form stays.
import { startPlace } from './coverage.mjs';
import { validateBoundary } from './monitoring.mjs';
import { MAX_DRAWN_HECTARES } from './draw-land.mjs';

export const QUICK_STEPS = Object.freeze(['create', 'create_project', 'record_parcel', 'save_boundary']);
export const QUICK_CONFIRM = 'This is my land, or I have the owner’s permission to plan it.';
export const QUICK_OUTSIDE = 'Let VergeCommon send this land’s location to outside services when I ask for something that needs it: its outline to the planning services for a field or yard plan, and its bounding box to Copernicus for a satellite search. Woods sketches need neither.';
export const QUICK_DEFAULTS = 'This starts a private co-op with only you in it, named after your land. Its country and currency follow where your land is; you can change them and invite neighbors later. Nobody else sees your land.';
// NL5: what a member who joined a neighbor's co-op is told in place of QUICK_DEFAULTS.
export const QUICK_JOINED = 'Your land is added to this co-op under a place of its own. Only you and the stewards see it.';
export const QUICK_CONSENT_REFERENCE = 'Confirmed by the member when the land was added';
export const QUICK_PROGRESS = Object.freeze({
  create: 'Nothing was made. Try again.',
  create_project: 'Your private co-op was made, but not the place for your land.',
  record_parcel: 'Your private co-op was made, but your land was not recorded.',
  save_boundary: 'Your land was recorded, but its outline was not saved.',
});

const clean = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

/**
 * QS1 to QS3: the commands for a quick start, or the reason there are none.
 * @param {{ landName?: string, geometry?: any, confirmed?: boolean, outside?: boolean, locale?: string, joined?: boolean, newId?: () => string }} [input]
 * @returns {{ ok: true, steps: { op: string, payload: Record<string, unknown>, requestId: string }[] } | { ok: false, error: string }}
 */
export function quickStart({ landName, geometry, confirmed, outside = false, locale = '', joined = false, newId = () => crypto.randomUUID() } = {}) {
  const name = clean(landName, 100);
  if (!name) return { ok: false, error: 'Give your land a name.' };
  if (confirmed !== true) return { ok: false, error: 'Confirm that this is your land, or that you have the owner’s permission.' };   // QS3
  let areaSquareMetres;
  try {
    ({ areaSquareMetres } = validateBoundary(geometry));
  } catch (error) {
    return { ok: false, error: `Draw the outline of your land first. ${error.message}` };
  }
  if (areaSquareMetres > MAX_DRAWN_HECTARES * 10000) return { ok: false, error: 'That outline is far larger than one piece of land. Zoom in to your land and draw it again.' };
  const place = startPlace({ ring: geometry?.coordinates?.[0], locale });           // CV6: not every land is in the United States
  const steps = [
    { op: 'create', payload: { name, region: 'Not set yet', summary: `A private start for ${name}.`, country: place.country, currency: place.currency } },                // the member's name is the account's, filled in by the server
    { op: 'create_project', payload: { name, summary: `Care for ${name}.`, region: 'Not set yet', kind: 'landscape' } },
    { op: 'record_parcel', payload: { name, landReference: 'Not recorded yet', areaSquareMetres: Math.max(1, Math.round(areaSquareMetres)), consentReference: QUICK_CONSENT_REFERENCE, notes: '' } },
    { op: 'save_boundary', payload: { geometry, consentReference: QUICK_CONSENT_REFERENCE, externalSearchAllowed: outside === true } },
  ]
    .filter((step) => !(joined && step.op === 'create'))                              // NL5: the co-op is already there
    .map((step) => ({ ...step, requestId: newId() }));
  return { ok: true, steps };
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
 * @param {{ id?: string, version?: number }} [coop] the co-op to add to, for a member who has joined one (NL5)
 * @returns {Promise<{ ok: true, id: string } | { ok: false, id: string, failed: string, message: string }>}
 */
export async function runQuickStart(steps, send, coop = {}) {
  let id = String(coop.id ?? '');
  let version = Number(coop.version ?? 0);
  let projectId = '';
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
      return { ok: false, id, failed: step.op, message: `${(coop.id ? JOINED_PROGRESS : QUICK_PROGRESS)[step.op]} ${error?.message ?? ''}`.trim() };   // QS5
    }
  }
  return { ok: true, id };
}
