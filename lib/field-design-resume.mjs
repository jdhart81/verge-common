// Remembering a plan that is still being worked out, on the member's own device, so that leaving
// the page or locking the phone does not lose it. Invariants (tests in
// tests/field-design-resume.test.mjs):
//  RS1 only a plan in progress is remembered: reading the land, or working out the plan. A note
//      holds ids and the lines naming whose rules apply. It never holds an outline, a figure, a
//      drawing or a credential;
//  RS2 a remembered plan resumes only in the same co-op, and only for land that is still the
//      viewer's and still allowed (FX1);
//  RS3 a note is forgotten after 24 hours, and a note that cannot be read resumes nothing;
//  RS4 the note is dropped when the plan is kept or the member starts over.
export const RESUME_VERSION = 1;
export const RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const id = (value) => (typeof value === 'string' && ID.test(value) ? value : null);
const lines = (value) => (Array.isArray(value) ? value.filter((line) => typeof line === 'string').slice(0, 6).map((line) => line.slice(0, 400)) : []);

export const resumeKey = (coopId) => `vergecommon.plan.${coopId}`;

/** RS1: the note for a plan in progress, or null when there is nothing to remember. */
export function resumeNote({ coopId, parcelId, stage, buildId, siteId, job, place }, now) {
  if (!id(coopId) || !id(parcelId)) return null;
  const base = { v: RESUME_VERSION, coopId, parcelId, at: now };
  if (stage === 'building' && id(buildId)) return { ...base, stage, buildId };
  if ((stage === 'scoring' || stage === 'result') && id(siteId) && id(job?.jobId) && Array.isArray(job.layoutIds) && job.layoutIds.length && job.layoutIds.every(id))
    return { ...base, stage: 'scoring', siteId, job: { jobId: job.jobId, layoutIds: job.layoutIds.slice(0, 8) }, place: lines(place) };
  return null;
}

/** RS2, RS3: what to resume from stored text, or null. `lands` is landChoices(view). */
export function readResume(raw, { coopId, lands, now }) {
  let note;
  try {
    note = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!note || typeof note !== 'object' || note.v !== RESUME_VERSION) return null;
  if (note.coopId !== coopId || !id(note.parcelId)) return null;
  if (!Number.isFinite(note.at) || now - note.at > RESUME_MAX_AGE_MS || note.at > now + 60_000) return null;
  if (!(lands ?? []).some((land) => land.id === note.parcelId && land.ready)) return null;
  return resumeNote({ ...note, stage: note.stage }, note.at);
}
