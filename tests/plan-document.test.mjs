// Plan documents (self-hosted/plan-document.mjs):
//  PD1 only a plan the member's own view holds; PD2 only for Pro; PD3 labels, whole verdict and
//  the right note; PD4 the structural-connectivity limit; PD5 no position and no person's name;
//  PD6 escaped, no script, strict policy; PD7 engine, date and checksums.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONNECTIVITY_LIMIT, DOCUMENT_POLICY, MODEL_NOTE, NEEDS_PRO_DOCUMENT, RULES_NOTE, SKETCH_NOTE, escapeHtml, findPlan, planDocument, proNeededPage } from '../self-hosted/plan-document.mjs';
import { MODEL_NOTE as SCREEN_NOTE } from '../lib/field-design-flow.mjs';

const SUM = 'a'.repeat(64);
const DESIGN = {
  id: 'd1', parcelId: 'p1', label: 'Contour rows', verdict: 'confirmed (model)', mode: 'parallel_contour', date: '2026-12-08', layoutId: 'contour-a', engine: { name: 'contour-alley-designer', version: '0.7.0' },
  figures: [{ id: 'field-area', statement: 'Field area', label: 'derived', value: 40468.564224, unit: 'm2' }, { id: 'plants-total', statement: 'Plants', label: 'modelled', value: 1240, unit: 'plants' }],
  links: [{ type: 'hedgerow' }], exceptions: ['Row 3 is shortened'], failing: ['Year 25 payback'],
  landPackageSha256: SUM, reportSha256: 'not a checksum', createdBy: 'user-77', landPackage: { subject: { kind: 'field' } },
};
const VIEW = { parcels: [{ id: 'p1', mine: true, name: 'Back forty' }, { id: 'p2', mine: false, name: 'Neighbor’s lot' }], fieldDesigns: [DESIGN, { ...DESIGN, id: 'd2', parcelId: 'p2' }, { id: 'd3', shared: true, label: 'Shared hedge', verdict: 'confirmed (model)', figures: [] }] };

await test('PD1 only a plan the member’s own view holds, with their own land’s name', () => {
  assert.deepEqual(findPlan(VIEW, 'd1'), { design: DESIGN, landName: 'Back forty', shared: false });
  assert.equal(findPlan(VIEW, 'nope'), null);
  assert.equal(findPlan({}, 'd1'), null);
  assert.equal(findPlan(null, 'd1'), null);
  assert.equal(findPlan(VIEW, 'd2').landName, '', 'land that is not the member’s own is not named');
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /if \(!member\) return redirect\('\/account'\);\s+\/\/ PD1/);
  assert.match(server, /found = findPlan\(await memberView\(member, coopId\), designId\);/);
  assert.match(server, /const memberView = async \(p, coopId\) => \(await internal\(p, `\/api\/workspaces\?id=\$\{encodeURIComponent\(coopId\)\}`\)\)\.state;/, 'the plan is looked for in the member’s own view');
});

await test('PD2 only a Pro member gets the document', () => {
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /if \(!billing\.isPro\(member\.id\)\) return html\(402, proNeededPage\(\)\);/);
  assert.ok(server.indexOf('return html(402, proNeededPage())') < server.indexOf('found = findPlan('), 'Pro is checked before the plan is read');
  const page = proNeededPage();
  assert.ok(page.includes(NEEDS_PRO_DOCUMENT));
  assert.match(page, /<form method="post" action="\/billing\/checkout">/);
  assert.doesNotMatch(page, /\$\s?\d/, 'no price is shown');
});

await test('PD3 every figure has its label, the verdict is whole, and the right note is carried', () => {
  const page = planDocument({ design: DESIGN, landName: 'Back forty', printed: '2026-12-08' });
  assert.match(page, /Your land: 10 acres \(4\.05 hectares\) <span class="label">\(derived\)<\/span>/);
  assert.match(page, /Trees and shrubs to plant: 1,240 <span class="label">\(modelled\)<\/span>/);
  assert.match(page, /<p class="verdict">confirmed \(model\)<\/p>/);
  assert.ok(page.includes(escapeHtml(MODEL_NOTE)));
  assert.equal(MODEL_NOTE, SCREEN_NOTE, 'the document carries the same note as the screen');
  assert.match(page, /Scored plan · Back forty · made 2026-12-08/);
  assert.match(page, /Success tests that did not hold<\/h2><ul><li>Year 25 payback/);
  assert.ok(page.includes(escapeHtml(RULES_NOTE)));
  const sketch = planDocument({ design: { sketch: true, label: 'Hedge', verdict: 'sketch', figures: [{ id: 'share', statement: 'Trees and shrubs', value: 12.5, unit: '% of the lot', label: 'derived' }], links: [] } });
  assert.ok(sketch.includes(escapeHtml(SKETCH_NOTE)));
  assert.match(sketch, /Planting sketch/);
  assert.doesNotMatch(sketch, /Verdict|class="verdict"|model result/);
  for (const text of [page, sketch, proNeededPage()]) assert.doesNotMatch(text, /certif|proven|lawful|\bAI\b|artificial/i);
  assert.doesNotMatch(page.replace(escapeHtml(RULES_NOTE), ''), /eligible/i);
});

await test('PD4 a plan with a hedge or a corridor carries the standing limit', () => {
  assert.ok(planDocument({ design: DESIGN }).includes(escapeHtml(CONNECTIVITY_LIMIT)));
  assert.ok(planDocument({ design: { sketch: true, kind: 'corridor', label: 'Woods', figures: [], links: [] } }).includes(escapeHtml(CONNECTIVITY_LIMIT)));
  assert.ok(!planDocument({ design: { label: 'Tree rows', verdict: 'confirmed (model)', mode: 'straight', figures: [], links: [] } }).includes('structural connectivity'));
  for (const part of ['structural connectivity only', 'species movement', 'genetics', 'regulatory compliance', 'old-growth condition', 'crown trees are never cut']) assert.ok(CONNECTIVITY_LIMIT.includes(part), part);
});

await test('PD5 no position and no person’s name; a shared plan does not name its land', () => {
  const page = planDocument({ design: DESIGN, landName: 'Back forty' });
  for (const never of ['user-77', 'p1', 'landPackage', 'subject']) assert.ok(!page.includes(never), never);
  const shared = findPlan(VIEW, 'd3');
  assert.deepEqual([shared.landName, shared.shared], ['', true]);
  const doc = planDocument(shared);
  assert.match(doc, /shared by a neighbor/);
  assert.ok(!doc.includes('Back forty') && !doc.includes('Neighbor'));
});

await test('PD6 every word from a plan is escaped, and the page holds no script', () => {
  const nasty = '<script>alert(1)</script><img src=x onerror=alert(1)>"\'&';
  const page = planDocument({ design: { ...DESIGN, label: nasty, verdict: nasty, date: nasty, layoutId: nasty, engine: { name: nasty, version: nasty }, exceptions: [nasty], failing: [nasty], figures: [{ id: 'odd', statement: nasty, value: nasty, unit: nasty, label: nasty }] }, landName: nasty, printed: '2026-12-08' });
  assert.doesNotMatch(page, /<script|<img|onerror=alert\(1\)>/i);
  assert.ok(page.includes('&lt;script&gt;'));
  assert.equal(escapeHtml(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
  assert.doesNotMatch(planDocument({ design: DESIGN }), /<script|javascript:|onclick|<a /i);
  assert.match(DOCUMENT_POLICY, /^default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'$/);
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /'cache-control': 'private, no-store', 'content-security-policy': DOCUMENT_POLICY, 'x-robots-tag': 'noindex' \}\);\s+\/\/ PD6/);
});

await test('PD7 the engine, its version, the date and the checksums are named', () => {
  const page = planDocument({ design: DESIGN, printed: '2026-12-09' });
  assert.match(page, /Engine: contour-alley-designer 0\.7\.0 · layout contour-a · document made 2026-12-09/);
  assert.ok(page.includes(`Land Package SHA-256: ${SUM}`));
  assert.doesNotMatch(page, /Engine report SHA-256/, 'a value that is not a checksum is left out');
  assert.match(planDocument({ design: { sketch: true, label: 'Hedge', figures: [] } }), /Drawn in VergeCommon/);
});
