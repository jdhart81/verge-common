// The reserve record. Invariants RR1 to RR7 in lib/reserve-record.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectedArea } from '@viridis/dfm-core';
import { createHash } from 'node:crypto';
import { RESERVE_FORMAT, RESERVE_RULE, canonicalJson, reserveExportBody, RESERVE_LIMITS, RESERVE_NOTE, readReserve, reserveReadings, reserveStanding, reserveWords, yearOf } from '../lib/reserve-record.mjs';
import { connectedReading } from '../lib/connected-area.mjs';
import { WOODLAND_OPS, currentLayers } from '../lib/woodland.mjs';
import { memberView, publicWorkspace } from '../lib/network.mjs';
import { corridorBytes } from '../lib/workspace-capacity.mjs';
import { NOW, spineCoop, reviewWatershedLayers, member, owner } from './woodland-spine-fixture.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const inYear = (y) => Date.UTC(y, 5, 1, 12);
const R = (year, connectedHa) => ({ year, connectedHa });

await test('RR1, RR2 only a steward records a reading, once the layers are reviewed, and the server reads it', () => {
  assert.ok(WOODLAND_OPS.includes('record_reserve_reading'));
  const bare = spineCoop();
  assert.throws(() => bare.run('record_reserve_reading', { projectId: bare.project }), /review the woodland layers first/);
  const f = spineCoop(); reviewWatershedLayers(f);
  assert.throws(() => f.run('record_reserve_reading', { projectId: f.project }, member), /steward/i);
  const before = corridorBytes(f.s);
  // numbers sent by the person are not used: the reading is the engine's on the reviewed layers
  f.run('record_reserve_reading', { projectId: f.project, connectedHa: 99999, areaHa: 99999, year: 1999 });
  const [r] = reserveReadings(f.s, f.project);
  const layers = currentLayers(f.s, f.project), want = connectedReading(connectedArea, layers.layers).summary.withCorridors;
  assert.equal(r.year, yearOf(NOW));
  assert.equal(r.connectedHa, Math.round(want.connectedHa * 10) / 10);
  assert.equal(r.areaHa, Math.round(want.areaHa * 10) / 10);
  assert.equal(r.pieces, want.pieces); assert.equal(r.layersVersionId, layers.id); assert.equal(r.engine, 'dfm-connected-0.1.0');
  assert.ok(r.connectedHa > 0 && r.connectedHa <= r.areaHa);
  assert.ok(corridorBytes(f.s) > before, 'readings count toward the co-op’s corridor budget');
});

await test('RR3 one reading a calendar year, and it stands', () => {
  const f = spineCoop(); reviewWatershedLayers(f);
  f.run('record_reserve_reading', { projectId: f.project });
  assert.throws(() => f.run('record_reserve_reading', { projectId: f.project }), /already has its 2026 reading\. One reading is kept a year, and it stands\./);
  f.run('record_reserve_reading', { projectId: f.project }, owner, inYear(2027));
  assert.deepEqual(reserveReadings(f.s, f.project).map((r) => r.year), [2026, 2027]);
  // there is no command that changes or removes one
  assert.deepEqual(WOODLAND_OPS.filter((op) => /reserve/.test(op)), ['record_reserve_reading']);
  // the limit, and a reading that cannot be made
  const full = Array.from({ length: RESERVE_LIMITS.perProject }, (_, i) => R(1900 + i, 1));
  assert.throws(() => readReserve(connectedArea, currentLayers(f.s, f.project), full, inYear(2030)), /has reached 80 readings/);
  assert.throws(() => readReserve(connectedArea, { id: 'x', layers: { coreAreas: [], retained: [] } }, [], NOW), /No core area or retained corridor/);
});

await test('RR4, RR5 what has held is the lower of this year and last; a missed year starts the run again', () => {
  assert.deepEqual(reserveStanding([]), { readings: 0 });
  // a first reading has not yet held a year
  const one = reserveStanding([R(2026, 40)]);
  assert.deepEqual(one, { readings: 1, since: 2026, latestYear: 2026, yearsInARow: 1, onRecordHa: 40, heldHa: null });
  assert.match(reserveWords(one), /It has not yet held a year/);
  // a gain counts only at the next reading: 40 then 55 holds 40; 55 then 55 holds 55
  const gain = reserveStanding([R(2026, 40), R(2027, 55)]);
  assert.equal(gain.heldHa, 40); assert.equal(gain.onRecordHa, 55); assert.equal(gain.changeHa, 15); assert.equal(gain.yearsInARow, 2);
  assert.match(reserveWords(gain), /Held for at least a year: 40\.0 ha\. This year’s gain of 15\.0 ha counts when it is still there at the next reading\./);
  assert.equal(reserveStanding([R(2026, 40), R(2027, 55), R(2028, 55)]).heldHa, 55);
  // a loss counts at once: 55 then 30 holds 30
  const loss = reserveStanding([R(2027, 55), R(2028, 30)]);
  assert.equal(loss.heldHa, 30); assert.match(reserveWords(loss), /25\.0 ha less than the year before; a loss counts at once/);
  // cutting and regrowing earns nothing: 55, 30, 55 holds 30, never 55
  assert.equal(reserveStanding([R(2026, 55), R(2027, 30), R(2028, 55)]).heldHa, 30);
  // a missed year: 2026, 2027, then 2029 starts again and has not yet held a year
  const gap = reserveStanding([R(2029, 60), R(2026, 40), R(2027, 55)]);
  assert.equal(gap.since, 2029); assert.equal(gap.yearsInARow, 1); assert.equal(gap.heldHa, null); assert.equal(gap.brokenAfter, 2027); assert.equal(gap.readings, 3);
  assert.match(reserveWords(gap), /A year was missed after 2027, so the run starts again from 2029\./);
  assert.equal(reserveWords({ readings: 0 }), 'No reading has been recorded yet.');
});

await test('RR6 every member sees the record; it holds no woodlot, owner or member; a visitor sees none of it', () => {
  const f = spineCoop(); reviewWatershedLayers(f);
  f.run('record_reserve_reading', { projectId: f.project });
  const r = reserveReadings(f.s, f.project)[0];
  assert.deepEqual(Object.keys(r).sort(), ['areaHa', 'at', 'connectedHa', 'coresAloneConnectedHa', 'coresAloneHa', 'engine', 'groups', 'id', 'layersVersionId', 'pieces', 'projectId', 'year'].sort());
  const text = JSON.stringify(r);
  for (const p of f.s.parcels ?? []) assert.ok(!text.includes(p.id));
  for (const m of f.s.members ?? []) assert.ok(!text.includes(m.userId ?? m.id), 'no member is named in a reading');
  assert.deepEqual(memberView(f.s, member.id).state.reserveReadings, f.s.reserveReadings);
  assert.ok(!JSON.stringify(publicWorkspace(f.s)).includes('reserveReadings'));
  assert.ok(!JSON.stringify(publicWorkspace(f.s)).includes(r.id));
});

await test('RR7 the screen calls it a record, says what it does not show, and promises nothing', () => {
  assert.match(RESERVE_NOTE, /This is a record, not a certificate\./);
  assert.match(RESERVE_NOTE, /does not show that anything moves between pieces, that kept ground is old, or that a corridor is protected in law, and it promises no payment/);
  const screen = read('../components/woodland-reserve-record.tsx');
  assert.match(screen, /RESERVE_NOTE/); assert.match(screen, /reserveWords/); assert.match(screen, /record_reserve_reading/);
  assert.doesNotMatch(screen + read('../lib/reserve-record.mjs').replace(/^\/\/.*$/gm, ''), /certified|guarantee|credit|\$\d/i);
  assert.match(read('../components/woodland-panel.tsx'), /<WoodlandReserveRecord/);
});

await test('RR8 the downloaded record holds the readings, the standing and the rule, and nothing else', () => {
  const f = spineCoop(); reviewWatershedLayers(f);
  f.run('record_reserve_reading', { projectId: f.project });
  f.run('record_reserve_reading', { projectId: f.project }, owner, inYear(2027));
  const body = reserveExportBody({ coop: 'Watershed co-op', project: 'Upper valley', readings: reserveReadings(f.s, f.project).reverse(), exportedAt: inYear(2027) });
  assert.equal(body.format, RESERVE_FORMAT); assert.equal(body.rule, RESERVE_RULE); assert.equal(body.note, RESERVE_NOTE);
  assert.deepEqual(Object.keys(body).sort(), ['coop', 'exportedAt', 'format', 'measure', 'note', 'project', 'readings', 'rule', 'standing']);
  assert.deepEqual(body.readings.map((r) => r.year), [2026, 2027], 'oldest year first, whatever order they were given in');
  assert.deepEqual(Object.keys(body.readings[0]).sort(), ['areaHa', 'connectedHa', 'coresAloneConnectedHa', 'coresAloneHa', 'engine', 'groups', 'layersVersionId', 'pieces', 'recordedAt', 'year']);
  assert.equal(body.standing.heldHa, Math.min(body.readings[0].connectedHa, body.readings[1].connectedHa));
  // no record id, project id, woodlot or member is in the file
  const text = JSON.stringify(body);
  for (const r of f.s.reserveReadings) assert.ok(!text.includes(`"${r.id}"`));
  assert.ok(!text.includes(f.project));
  for (const p of f.s.parcels ?? []) assert.ok(!text.includes(p.id));
  for (const m of f.s.members ?? []) assert.ok(!text.includes(m.userId));
  // the same contents give the same text whatever the key order, so the checksum is stable
  assert.equal(canonicalJson({ b: 1, a: [{ d: 2, c: null }], e: undefined }), '{"a":[{"c":null,"d":2}],"b":1}');
  const sum = (v) => createHash('sha256').update(canonicalJson(v)).digest('hex');
  assert.equal(sum(body), sum(JSON.parse(JSON.stringify(body))));
  assert.notEqual(sum(body), sum({ ...body, readings: [{ ...body.readings[0], connectedHa: body.readings[0].connectedHa + 1 }, body.readings[1]] }), 'a changed reading changes the checksum');
  // the screen offers it to a steward only, once there is a reading
  const screen = read('../components/woodland-reserve-record.tsx');
  assert.match(screen, /steward && rows\.length > 0 && \([\s\S]{0,200}data-reserve-download/);
  assert.match(screen, /crypto\.subtle\.digest\(\s*'SHA-256'/);
});
