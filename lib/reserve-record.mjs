// The reserve record: a co-op's kept ground, read once a year and kept. One reading says how much
// kept ground works as one piece today (lib/connected-area.mjs). A record of readings says what
// has held. It is what a co-op can show a funder or a reviewer: the same measure, by the same
// engine, on the reviewed layers, year after year. Pure; the commands are in lib/woodland.mjs,
// the screen is components/woodland-reserve-record.tsx.
// Invariants (tests in tests/reserve-record.test.mjs):
//  RR1 only a steward records a reading, and only once the project's layers are reviewed;
//  RR2 the server reads the reviewed layers itself with the engine's connectedArea. No number in
//      a reading comes from the person who records it;
//  RR3 one reading a calendar year (UTC) a project. Once recorded it stands: it cannot be
//      changed, replaced or removed, so a good year cannot be picked after the fact;
//  RR4 the record runs from the first year of the latest unbroken run of years. A missed year
//      starts the run again;
//  RR5 what has held is the lower of this year's reading and last year's. So a loss counts at
//      once, and a gain counts only when it is still there at the next year's reading. A first
//      reading has not yet held a year, and the record says so;
//  RR6 every member sees the record. It is drawn from the reviewed layers and holds no woodlot,
//      owner, member or note;
//  RR7 it is a record, not a certificate. It certifies nothing, promises no payment, and shows
//      the shape of kept ground only: not that anything moves between pieces, that kept ground
//      is old, or that a corridor is protected in law. The screen says so.
//  RR8 a steward can download the record as one file. It holds the readings, where the record
//      stands and the rule, and nothing else: no woodlot, member, map line or note. It carries a
//      SHA-256 of its own contents, so a reader can tell if it was altered after download. The
//      checksum does not show who made the file.
import { connectedReading } from './connected-area.mjs';

export const RESERVE_LIMITS = Object.freeze({ perProject: 80 });
export const RESERVE_NOTE = 'This is a record, not a certificate. It shows how much of the reviewed kept ground works as one piece, read once a year by the same measure. It does not show that anything moves between pieces, that kept ground is old, or that a corridor is protected in law, and it promises no payment.';

export const RESERVE_FORMAT = 'vergecommon-reserve-record/1';
export const RESERVE_RULE = 'One reading a calendar year (UTC), taken by the server from the reviewed layers with the engine named, and never changed. What has held is the lower of this year\u2019s reading and last year\u2019s. A missed year starts the run again.';

/** JSON with every object\u2019s keys in order, so the same contents always give the same text. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

/** RR8: what the downloaded file holds, before its checksum is added. */
export function reserveExportBody({ coop, project, readings, exportedAt }) {
  const rows = [...readings].sort((a, b) => a.year - b.year).map((r) => ({
    year: r.year, recordedAt: new Date(r.at).toISOString(), engine: r.engine, layersVersionId: r.layersVersionId,
    areaHa: r.areaHa, connectedHa: r.connectedHa, pieces: r.pieces, groups: r.groups,
    ...(r.coresAloneHa == null ? {} : { coresAloneHa: r.coresAloneHa, coresAloneConnectedHa: r.coresAloneConnectedHa }),
  }));
  return {
    format: RESERVE_FORMAT,
    coop: String(coop ?? ''), project: String(project ?? ''),
    exportedAt: new Date(exportedAt).toISOString(),
    measure: 'Equivalent connected area of the reviewed core areas and retained corridors, in hectares (Saura and Pascual-Hortal 2007; Saura and others 2011).',
    rule: RESERVE_RULE,
    readings: rows,
    standing: reserveStanding(rows),
    note: RESERVE_NOTE,
  };
}

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const r1 = (v) => Math.round(v * 10) / 10;
export const yearOf = (ms) => new Date(ms).getUTCFullYear();

/** The readings stored for a project, oldest year first. */
export function reserveReadings(s, projectId) {
  return (s.reserveReadings ?? []).filter((r) => r.projectId === projectId).sort((a, b) => a.year - b.year);
}

/** RR2, RR3: the reading the server stores for this year, from the reviewed layers. `connectedArea` is the engine's. */
export function readReserve(connectedArea, layers, existing, now) {
  const year = yearOf(now);
  if (existing.some((r) => r.year === year)) fail(`This project already has its ${year} reading. One reading is kept a year, and it stands.`, 409);
  if (existing.length >= RESERVE_LIMITS.perProject) fail(`This project has reached ${RESERVE_LIMITS.perProject} readings.`, 429);
  const r = connectedReading(connectedArea, layers.layers);
  if (r.status !== 'ok') fail(r.reasons?.join(' ') || 'The kept ground could not be read.', 409);
  const w = r.summary.withCorridors, a = r.summary.coresAlone;
  return {
    year, at: now, layersVersionId: layers.id, engine: r.engine,
    areaHa: r1(w.areaHa), connectedHa: r1(w.connectedHa), pieces: w.pieces, groups: w.groups,
    ...(a ? { coresAloneHa: r1(a.areaHa), coresAloneConnectedHa: r1(a.connectedHa) } : {}),
  };
}

/** RR4, RR5: where the record stands. */
export function reserveStanding(readings) {
  const all = [...readings].sort((a, b) => a.year - b.year);
  if (!all.length) return { readings: 0 };
  let start = all.length - 1;
  while (start > 0 && all[start - 1].year === all[start].year - 1) start -= 1;   // RR4
  const run = all.slice(start), last = run.at(-1), before = run.length > 1 ? run.at(-2) : null;
  return {
    readings: all.length,
    since: run[0].year,
    latestYear: last.year,
    yearsInARow: run.length,
    onRecordHa: last.connectedHa,
    // RR5
    heldHa: before ? Math.min(last.connectedHa, before.connectedHa) : null,
    ...(before ? { changeHa: r1(last.connectedHa - before.connectedHa) } : {}),
    ...(start > 0 ? { brokenAfter: all[start - 1].year } : {}),
  };
}

/** One sentence for the screen and for an agent. */
export function reserveWords(standing) {
  if (!standing.readings) return 'No reading has been recorded yet.';
  const ha = (v) => `${v.toFixed(1)} ha`;
  const base = `On record since ${standing.since}: ${standing.yearsInARow} ${standing.yearsInARow === 1 ? 'reading' : 'readings in a row'}. In ${standing.latestYear} the kept ground works like one unbroken patch of ${ha(standing.onRecordHa)}.`;
  const held = standing.heldHa == null
    ? ' It has not yet held a year: the next year’s reading shows what holds.'
    : ` Held for at least a year: ${ha(standing.heldHa)}.${standing.changeHa > 0 ? ` This year’s gain of ${ha(standing.changeHa)} counts when it is still there at the next reading.` : standing.changeHa < 0 ? ` That is ${ha(-standing.changeHa)} less than the year before; a loss counts at once.` : ''}`;
  return base + held + (standing.brokenAfter ? ` A year was missed after ${standing.brokenAfter}, so the run starts again from ${standing.since}.` : '');
}
