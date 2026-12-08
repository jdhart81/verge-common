// A kept plan as a page a member can print or save as a PDF. Part of Design and Manage Pro, so
// it exists only while billing is on. Pure: it makes no request and stores nothing. Invariants
// (tests in tests/plan-document.test.mjs):
//  PD1 a document is made only for a signed-in member, and only for a plan that member's own
//      view of their co-op holds: their own land's, or one a neighbor shared;
//  PD2 only a Pro member gets the document. Anyone else gets a page that says it is part of Pro;
//  PD3 every figure is shown with its label, and the verdict whole. A scored plan carries the
//      note that it is a model result; a sketch is titled a sketch and given no carbon, money or
//      verdict. The page never calls a plan lawful, eligible, certified or proven;
//  PD4 a plan with hedges or a corridor carries the standing limit: structural connectivity
//      only; not a claim about species movement, genetics, regulatory compliance or old-growth
//      condition;
//  PD5 the page holds no position and no person's name. A neighbor's shared plan does not name
//      the land it belongs to;
//  PD6 every word from a plan is escaped, the page holds no script, and it is sent under a
//      policy that allows none;
//  PD7 the page names the engine, its version, the date and the checksums kept with the plan, so
//      it can be checked against the engine's own record.
import { plainFigures } from '../lib/plan-words.mjs';

export const MODEL_NOTE = 'Every figure is a model result, not a measurement of your land. "Confirmed (model)" means each success test held in every simulated run. It is not a guarantee.';
export const SKETCH_NOTE = 'This is a planting sketch: where trees and shrubs would go and how much of the land they take. A sketch has no carbon, money or verdict.';
export const CONNECTIVITY_LIMIT = 'Hedges and corridors are structural connectivity only. This is not a claim about species movement, genetics, regulatory compliance or old-growth condition. Inside a corridor the crown trees are never cut.';
export const RULES_NOTE = 'This document does not say a planting is allowed or eligible for any programme. Ask the office that sets those rules.';
export const DOCUMENT_POLICY = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
export const NEEDS_PRO_DOCUMENT = 'Plan documents are part of Design and Manage Pro.';

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const oneLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const SHA = /^[0-9a-f]{64}$/;
const STYLE = 'body{font:16px/1.55 Georgia,serif;margin:0;color:#14261c;background:#fff}main{max-width:720px;margin:auto;padding:32px 24px}h1{font-size:1.9rem;margin:0 0 4px}h2{font-size:1.15rem;margin:28px 0 8px;border-bottom:1px solid #9fb3a4;padding-bottom:4px}p,li{margin:6px 0}.meta{color:#3f5548}.verdict{font-weight:700;font-size:1.1rem}.label{color:#3f5548;font-size:.85rem}.note{border-left:4px solid #17513b;padding:8px 12px;background:#eef4ea}.check{font:12px/1.4 ui-monospace,monospace;overflow-wrap:anywhere;color:#3f5548}.screen{color:#3f5548;font:14px system-ui}button{font:inherit;padding:10px 16px;border:0;border-radius:7px;background:#17513b;color:#fff}@media print{.screen{display:none}main{padding:0}}';
const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)} · VergeCommon</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

/** PD1: the plan and, for the member's own land, its name. Null when the view does not hold it. */
export function findPlan(view, designId) {
  const design = (view?.fieldDesigns ?? []).find((item) => item?.id === designId);
  if (!design) return null;
  const parcel = design.parcelId ? (view?.parcels ?? []).find((item) => item?.id === design.parcelId) : null;
  return { design, landName: parcel?.mine === true ? oneLine(parcel.name || 'Unnamed land', 120) : '', shared: !parcel };   // PD5
}

/** PD2: what someone who is not a Pro member is shown. */
export function proNeededPage() {
  return shell('Plan documents', `<h1>Plan documents</h1><p>${escapeHtml(NEEDS_PRO_DOCUMENT)}</p><form method="post" action="/billing/checkout"><button type="submit">See Design and Manage Pro</button></form><p class="screen">Payment is taken by Stripe on Stripe’s own pages. VergeCommon never sees your card.</p>`);
}

/** PD3 to PD7: the document. `printed` is a YYYY-MM-DD date. */
export function planDocument({ design, landName = '', shared = false, printed = '' }) {
  const sketch = design.sketch === true;
  const label = oneLine(design.label, 120) || 'Plan';
  const figures = plainFigures(design.figures).slice(0, 40);
  const list = (items) => `<ul>${items.map((text) => `<li>${escapeHtml(oneLine(text, 500))}</li>`).join('')}</ul>`;
  const hedges = (design.links ?? []).length;
  const corridor = hedges > 0 || /corridor|hedge/i.test(`${design.kind ?? ''} ${design.mode ?? ''} ${label}`);
  const checks = [['Land Package', design.landPackageSha256], ['Engine report', design.reportSha256]].filter(([, sum]) => SHA.test(String(sum ?? '')));
  const body = [
    `<p class="screen">To keep a copy, use your browser’s Print and choose “Save as PDF”.</p>`,
    `<h1>${escapeHtml(label)}</h1>`,
    `<p class="meta">${escapeHtml([sketch ? 'Planting sketch' : 'Scored plan', shared ? 'shared by a neighbor' : landName, design.date ? `made ${oneLine(design.date, 10)}` : ''].filter(Boolean).join(' · '))}</p>`,
    sketch ? `<p class="note">${escapeHtml(SKETCH_NOTE)}</p>` : `<h2>Verdict</h2><p class="verdict">${escapeHtml(oneLine(design.verdict, 60))}</p><p class="note">${escapeHtml(MODEL_NOTE)}</p>`,   // PD3
    `<h2>Figures</h2>${figures.length ? `<ul>${figures.map((f) => `<li>${escapeHtml(oneLine(f.text, 400))} <span class="label">(${escapeHtml(oneLine(f.label, 20))})</span></li>`).join('')}</ul>` : '<p>This plan kept no figures.</p>'}`,
    hedges ? `<p>Hedges to plant: ${hedges}.</p>` : '',
    (design.exceptions ?? []).length ? `<h2>Exceptions the engine noted</h2>${list(design.exceptions.slice(0, 10))}` : '',
    (design.failing ?? []).length ? `<h2>Success tests that did not hold</h2>${list(design.failing.slice(0, 10))}` : '',
    `<h2>What this document is</h2>`,
    corridor ? `<p>${escapeHtml(CONNECTIVITY_LIMIT)}</p>` : '',                                              // PD4
    `<p>${escapeHtml(RULES_NOTE)}</p>`,
    `<h2>Where it came from</h2>`,                                                                           // PD7
    `<p>${escapeHtml([design.engine?.name ? `Engine: ${oneLine(design.engine.name, 40)} ${oneLine(design.engine.version, 20)}` : 'Drawn in VergeCommon', design.layoutId ? `layout ${oneLine(design.layoutId, 64)}` : '', printed ? `document made ${printed}` : ''].filter(Boolean).join(' · '))}</p>`,
    ...checks.map(([name, sum]) => `<p class="check">${escapeHtml(name)} SHA-256: ${sum}</p>`),
    `<p class="meta">VergeCommon · vergecommon.com</p>`,
  ].join('');
  return shell(label, body);
}
