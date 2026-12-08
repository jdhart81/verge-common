// What "Plans kept" shows of Pro's extras (lib/pro-extras.mjs):
//  PX1 nothing without the server's answer; PX2 one line for a member who is not Pro;
//  PX3 the guide only when the server says so, under its own label; PX4 encoded ids only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXTRAS_OFFER, documentHref, earlierTurns, proExtras, uncheckedLine } from '../lib/pro-extras.mjs';

const GUIDE = { label: 'AI guide', note: 'n', consentText: 'c', agreed: true, used: 4, perMonth: 300, questionMax: 800 };
const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
const box = readFileSync(new URL('../components/design-guide.tsx', import.meta.url), 'utf8');

await test('PX1 nothing is shown without the server’s answer', () => {
  for (const none of [null, undefined, 'x', {}, { error: 'Not found.' }, { pro: 'yes' }]) assert.deepEqual(proExtras(none), { shown: false, offer: '', documents: false, guide: null });
  assert.match(panel, /fetch\('\/pro\/status'\)\s+\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)/);
  assert.match(panel, /useState\(\(\) => proExtras\(null\)\)/);
});

await test('PX2 a member who is not Pro is shown one line, never a control that would be refused', () => {
  assert.deepEqual(proExtras({ pro: false, documents: true, guide: GUIDE }), { shown: true, offer: EXTRAS_OFFER, documents: false, guide: null });
  assert.doesNotMatch(EXTRAS_OFFER, /\$|\d/, 'no price');
  assert.match(panel, /\{extras\.offer && \(\s+<form method="post" action="\/billing\/checkout" data-pro-extras-offer>/);
  assert.match(panel, /\{extras\.documents && \(/);
});

await test('PX3 the guide is offered only when the server says it is on, under its own label', () => {
  assert.deepEqual(proExtras({ pro: true, documents: true, guide: GUIDE }).guide, GUIDE);
  assert.equal(proExtras({ pro: true, documents: true, guide: null }).guide, null);
  assert.equal(proExtras({ pro: true, documents: true, guide: { label: 'AI guide' } }).guide, null, 'a partial answer shows no guide');
  assert.match(panel, /\{extras\.guide && guideFor === design\.id && \(/);
  assert.match(panel, /'Ask the AI guide'/);
  assert.match(box, /<strong>\{status\.label\}<\/strong>/);
  assert.match(box, /\{status\.note\}/);
  assert.match(box, /\{status\.consentText\}/);
  assert.match(box, /I agree, open the AI guide/);
  assert.doesNotMatch(box, /dangerouslySetInnerHTML/);
  assert.deepEqual(earlierTurns([{ q: 'a', a: '1' }, { q: 'b', a: 'x', withheld: true }, { q: 'c', a: '' }, { q: 'd', a: '2' }, { q: 'e', a: '3' }, { q: 'f', a: '4', unchecked: ['9'] }]), [{ q: 'd', a: '2' }, { q: 'e', a: '3' }, { q: 'f', a: '4' }]);
  assert.equal(uncheckedLine([]), '');
  assert.equal(uncheckedLine(['45']), 'Not from your plan, and not checked: 45. Do not rely on that figure.');
  assert.match(uncheckedLine(['45', '9,999']), /45, 9,999\. Do not rely on those figures\.$/);
});

await test('PX4 a document address carries encoded ids only', () => {
  assert.equal(documentHref('c1', 'd1'), '/pro/plan-document?coop=c1&design=d1');
  assert.equal(documentHref('a b&c', 'x/y?z'), '/pro/plan-document?coop=a%20b%26c&design=x%2Fy%3Fz');
});
