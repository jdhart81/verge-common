// What the "Plans kept" list shows of Design and Manage Pro's extras: plan documents and the AI
// design guide. Pure; the server decides everything (self-hosted/guide.mjs, plan-document.mjs).
// Invariants (tests in tests/pro-extras.test.mjs):
//  PX1 nothing is shown unless the server answered /pro/status, which it does only while Pro is
//      switched on. A failed or missing answer shows nothing and no word about Pro;
//  PX2 a member who is not Pro is shown one line saying what Pro adds, never a control that
//      would be refused;
//  PX3 the guide is offered only when the server says it is on, and always under its "AI guide"
//      label with the server's own note and consent text;
//  PX4 a document address carries the co-op and plan ids only, encoded.
export const EXTRAS_OFFER = 'Plan documents and the AI design guide are part of Design and Manage Pro.';

/** PX1 to PX3: `answer` is the parsed body of GET /pro/status, or null. */
export function proExtras(answer) {
  if (!answer || typeof answer !== 'object' || typeof answer.pro !== 'boolean') return { shown: false, offer: '', documents: false, guide: null };
  if (!answer.pro) return { shown: true, offer: EXTRAS_OFFER, documents: false, guide: null };
  const g = answer.guide;
  const guide = g && typeof g.label === 'string' && typeof g.note === 'string' && typeof g.consentText === 'string'
    ? { label: g.label, note: g.note, consentText: g.consentText, agreed: g.agreed === true, used: Number(g.used) || 0, perMonth: Number(g.perMonth) || 0, questionMax: Number(g.questionMax) || 800 }
    : null;
  return { shown: true, offer: '', documents: answer.documents === true, guide };
}

/** PX4 */
export function documentHref(coopId, designId) {
  return `/pro/plan-document?coop=${encodeURIComponent(String(coopId))}&design=${encodeURIComponent(String(designId))}`;
}

/** The earlier exchanges sent with a new question: answered ones only, the last three. */
export function earlierTurns(turns) {
  return (Array.isArray(turns) ? turns : []).filter((turn) => turn && turn.a && !turn.withheld).slice(-3).map(({ q, a }) => ({ q, a }));
}

/** The line shown under an answer whose figures were not all in the plan. */
export function uncheckedLine(unchecked) {
  const list = (Array.isArray(unchecked) ? unchecked : []).map(String).filter(Boolean);
  return list.length ? `Not from your plan, and not checked: ${list.join(', ')}. Do not rely on ${list.length === 1 ? 'that figure' : 'those figures'}.` : '';
}
