// The app pages' Content-Security-Policy, on trial (self-hosted/page-policy.mjs):
//  SP1 report-only by default; enforce and off by setting;
//  SP2 HTML pages only, and never over a policy already there;
//  SP3 scripts, frames, forms, plugins and base held to this site; only the map hosts besides
//      (and, for forms, Stripe's checkout and portal: BP9);
//  SP4 the hosts named are exactly those the app's screens name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARCEL_SOURCES } from '../lib/public-parcels.mjs';
import { FOREST_SOURCES } from '../lib/forest-layers.mjs';
import { DATA_HOSTS, MAP_HOSTS, PAGE_POLICY, applyPagePolicy, policyHeader } from '../self-hosted/page-policy.mjs';
import { PHOTO_SOURCE } from '../lib/land-overlay.mjs';
import { STREAM_SOURCE } from '../lib/public-streams.mjs';
import { ELEVATION_SOURCE } from '../lib/public-elevation.mjs';

const response = (headers = {}) => { const h = new Map(Object.entries(headers)); return { getHeader: (k) => h.get(k), setHeader: (k, v) => h.set(k, v), h }; };

await test('SP1 on trial unless set otherwise', () => {
  assert.equal(policyHeader({}), 'content-security-policy-report-only');
  assert.equal(policyHeader({ VERGE_PAGE_POLICY: 'anything' }), 'content-security-policy-report-only');
  assert.equal(policyHeader({ VERGE_PAGE_POLICY: ' Enforce ' }), 'content-security-policy');
  for (const off of ['0', 'off', 'OFF']) assert.equal(policyHeader({ VERGE_PAGE_POLICY: off }), null);
  const res = response({ 'content-type': 'text/html; charset=utf-8' });
  assert.equal(applyPagePolicy(res, {}), true);
  assert.equal(res.h.get('content-security-policy-report-only'), PAGE_POLICY);
  assert.equal(res.h.has('content-security-policy'), false);
  assert.equal(applyPagePolicy(response({ 'content-type': 'text/html' }), { VERGE_PAGE_POLICY: '0' }), false);
});

await test('SP2 HTML only, and never over an existing policy', () => {
  for (const type of ['application/json', 'image/png', 'text/css', undefined]) assert.equal(applyPagePolicy(response(type ? { 'content-type': type } : {}), {}), false, String(type));
  const strict = response({ 'content-type': 'text/html', 'content-security-policy': "default-src 'none'" });
  assert.equal(applyPagePolicy(strict, {}), false);
  assert.equal(strict.h.get('content-security-policy'), "default-src 'none'");
  assert.equal(strict.h.has('content-security-policy-report-only'), false);
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.equal((server.match(/applyPagePolicy\(res\);/g) ?? []).length, 2, 'cached pages and passed-through pages');
});

await test('SP3 this site only, apart from the map hosts', () => {
  const rules = Object.fromEntries(PAGE_POLICY.split('; ').map((rule) => [rule.split(' ')[0], rule.split(' ').slice(1)]));
  assert.deepEqual(rules['default-src'], ["'self'"]);
  assert.deepEqual(rules['script-src'], ["'self'", "'unsafe-inline'"]);
  assert.ok(!PAGE_POLICY.includes("'unsafe-eval'"));
  for (const [rule, value] of [['object-src', "'none'"], ['base-uri', "'self'"], ['frame-ancestors', "'none'"]]) assert.deepEqual(rules[rule], [value]);
  // BP9: forms go to this site, plus Stripe's own checkout and portal that the Pro form is redirected to
  assert.deepEqual(rules['form-action'], ["'self'", 'https://checkout.stripe.com', 'https://billing.stripe.com']);
  const STRIPE = ['https://checkout.stripe.com', 'https://billing.stripe.com'];
  // An address may carry a folder (the parcel map's one organisation on a shared host), so whole addresses are compared
  const outside = PAGE_POLICY.match(/https:\/\/[A-Za-z0-9._/-]+/g);
  assert.deepEqual([...new Set(outside)].sort(), [...DATA_HOSTS, ...STRIPE].sort());
  assert.ok(!PAGE_POLICY.includes('*'));
  // outside hosts appear only for pictures and requests
  for (const [rule, values] of Object.entries(rules)) if (!['img-src', 'connect-src', 'form-action'].includes(rule)) assert.ok(values.every((v) => !v.startsWith('https://')), rule);
  assert.ok(rules['form-action'].filter((v) => v.startsWith('https://')).every((v) => STRIPE.includes(v)), 'forms reach only Stripe outside this site');
});

await test('SP4 the hosts are the ones the app’s screens name', () => {
  assert.ok(MAP_HOSTS.includes(`https://${PHOTO_SOURCE.host}`));
  assert.ok(DATA_HOSTS.includes(`https://${STREAM_SOURCE.host}`));
  assert.ok(readFileSync(new URL('../components/boundary-map.tsx', import.meta.url), 'utf8').includes('https://tiles.openfreemap.org/'));
  assert.ok(DATA_HOSTS.includes(ELEVATION_SOURCE.host));
  // One bucket's own host name, not all of Amazon S3.
  assert.equal(ELEVATION_SOURCE.host, 'https://elevation-tiles-prod.s3.amazonaws.com');
  // PP4: one organisation's folder on Esri's shared host, not the whole host.
  assert.ok(DATA_HOSTS.includes(PARCEL_SOURCES[0].host));
  assert.match(PARCEL_SOURCES[0].host, /^https:\/\/services1\.arcgis\.com\/[A-Za-z0-9]+\/$/);
  // FL2: the forest blocks come from one agency's open-data folder; the roads from the parcel map's organisation.
  assert.ok(DATA_HOSTS.includes(FOREST_SOURCES[0].blocks.host));
  assert.equal(FOREST_SOURCES[0].roads.host, PARCEL_SOURCES[0].host);
  assert.equal(FOREST_SOURCES[0].blocks.host, 'https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/');
  assert.equal(DATA_HOSTS.length, 6);
});
