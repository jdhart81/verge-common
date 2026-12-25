// The operator changes from Viridis LLC (Vermont) to Viridis North LLC (Montana).
//  OC1 the page's effective date and the recorded acceptance version are the same day;
//  OC2 both public footers carry the notice, and it names the same date and company;
//  OC3 the Terms name the new company in the contract and in the liability limit, and say who
//      operates the service until then; the governing law is unchanged.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { TERMS_VERSION } from '../self-hosted/terms.mjs';

const read = (f) =>
  readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const terms = read('app/terms/page.tsx');
const effective = terms.match(/const EFFECTIVE = '([^']+)'/)[1];

await test('OC1 the effective date matches the recorded version', () => {
  assert.equal(new Date(`${effective} UTC`).toISOString().slice(0, 10), TERMS_VERSION);
});

await test('OC2 both footers show the notice with the same date', () => {
  const notice = read('components/terms-notice.tsx');
  assert.ok(notice.includes(`Our Terms change on ${effective}: Viridis North LLC`));
  for (const f of ['components/home-content.tsx', 'components/site-chrome.tsx'])
    assert.ok(read(f).includes('<TermsNotice />'), f);
});

await test('OC3 the Terms name the new company and keep the governing law', () => {
  assert.match(terms, /operated by Viridis North LLC, a Montana company/);
  assert.match(terms, /Viridis North LLC is not liable/);
  assert.match(terms, /Until \{EFFECTIVE\}, VergeCommon is operated by Viridis LLC, a Vermont company/);
  assert.match(terms, /laws of the State of Vermont/);
});
