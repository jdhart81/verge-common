// Remembering a plan in progress (lib/field-design-resume.mjs):
//  RS1 only a plan in progress is remembered; a note holds ids and place lines, never an outline, figure, drawing or credential;
//  RS2 it resumes only in the same co-op and for land that is still the viewer's and still allowed;
//  RS3 forgotten after 24 hours; a note that cannot be read resumes nothing;
//  RS4 the screen drops the note when the plan is kept or the member starts over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RESUME_MAX_AGE_MS, readResume, resumeKey, resumeNote } from '../lib/field-design-resume.mjs';

const NOW = 1_800_000_000_000;
const lands = [{ id: 'parcel-1', ready: true }, { id: 'parcel-2', ready: false }];
const job = { jobId: 'job-abc123', layoutIds: ['hedge'], done: 0, total: 1 };
const building = { coopId: 'coop-1', parcelId: 'parcel-1', stage: 'building', buildId: 'build-0123456789abcdef01234567' };
const scoring = { coopId: 'coop-1', parcelId: 'parcel-1', stage: 'scoring', siteId: 'site-30547d7ac65e', job, place: ['This plan is for land in Testtown, Example County, Testland.'] };

await test('RS1 only a plan in progress is remembered, and a note holds ids and place lines alone', () => {
  assert.deepEqual(resumeNote(building, NOW), { v: 1, coopId: 'coop-1', parcelId: 'parcel-1', at: NOW, stage: 'building', buildId: building.buildId });
  assert.deepEqual(resumeNote(scoring, NOW), { v: 1, coopId: 'coop-1', parcelId: 'parcel-1', at: NOW, stage: 'scoring', siteId: scoring.siteId, job: { jobId: 'job-abc123', layoutIds: ['hedge'] }, place: scoring.place });
  assert.equal(resumeNote({ ...scoring, stage: 'result' }, NOW).stage, 'scoring', 'a finished plan not yet kept is fetched again, not stored');
  for (const stage of ['land', 'cover', 'region', 'options']) assert.equal(resumeNote({ ...scoring, ...building, stage }, NOW), null, stage);
  const stuffed = resumeNote({ ...scoring, outline: [[1, 2]], geometry: { type: 'Polygon' }, result: { figures: [1] }, token: 'secret', options: [{ mapSvg: '<svg/>' }], landCover: 'cropland' }, NOW);
  assert.deepEqual(Object.keys(stuffed).sort(), ['at', 'coopId', 'job', 'parcelId', 'place', 'siteId', 'stage', 'v']);
  assert.doesNotMatch(JSON.stringify(stuffed), /secret|svg|Polygon|figures|cropland/);
  for (const bad of [{ ...building, buildId: '' }, { ...building, buildId: 'a b' }, { ...building, parcelId: null }, { ...scoring, job: null }, { ...scoring, job: { jobId: 'j', layoutIds: [] } }, { ...scoring, siteId: '../x' }])
    assert.equal(resumeNote(bad, NOW), null);
  assert.equal(resumeNote({ ...scoring, place: ['x'.repeat(900), 5, ...Array(10).fill('line')] }, NOW).place.length, 6);
  assert.equal(resumeKey('coop-1'), 'vergecommon.plan.coop-1');
});

await test('RS2 a note resumes only in its co-op and for land that is still mine and allowed', () => {
  const raw = JSON.stringify(resumeNote(scoring, NOW));
  assert.deepEqual(readResume(raw, { coopId: 'coop-1', lands, now: NOW + 1000 }), resumeNote(scoring, NOW));
  assert.equal(readResume(raw, { coopId: 'coop-2', lands, now: NOW }), null);
  assert.equal(readResume(raw, { coopId: 'coop-1', lands: [{ id: 'parcel-1', ready: false }], now: NOW }), null, 'permission withdrawn since');
  assert.equal(readResume(raw, { coopId: 'coop-1', lands: [], now: NOW }), null, 'the land is no longer mine');
  assert.equal(readResume(JSON.stringify({ ...resumeNote(scoring, NOW), parcelId: 'parcel-2' }), { coopId: 'coop-1', lands, now: NOW }), null);
});

await test('RS3 a note is forgotten after 24 hours, and an unreadable one resumes nothing', () => {
  const raw = JSON.stringify(resumeNote(building, NOW));
  assert.ok(readResume(raw, { coopId: 'coop-1', lands, now: NOW + RESUME_MAX_AGE_MS }));
  assert.equal(readResume(raw, { coopId: 'coop-1', lands, now: NOW + RESUME_MAX_AGE_MS + 1 }), null);
  assert.equal(readResume(raw, { coopId: 'coop-1', lands, now: NOW - 120_000 }), null, 'a note from the future is not trusted');
  for (const bad of [null, undefined, '', 'not json', '[]', '{}', '{"v":2}', JSON.stringify({ ...resumeNote(building, NOW), stage: 'result', job: 'x' }), JSON.stringify({ ...resumeNote(building, NOW), at: 'yesterday' })])
    assert.equal(readResume(bad, { coopId: 'coop-1', lands, now: NOW }), null, String(bad));
});

await test('RS4 the screen drops the note on keep and on start over, and survives storage that refuses', () => {
  const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /forget\(\);[\s\S]{0,200}onWorkspace\(/, 'kept: the note is dropped');
  assert.match(panel, /const restart = \(\) => \{[\s\S]{0,80}forget\(\);/, 'start over: the note is dropped');
  assert.match(panel, /try \{[\s\S]{0,160}localStorage[\s\S]{0,200}\} catch/, 'storage that throws is ignored');
});
