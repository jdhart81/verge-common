// Stream lines for the landscape plan. A project's reviewed layers hold the lines its corridor
// checks run on, and those must stay few enough for the checks to finish (61 lines on the Mad
// River at Moretown: stream order 3 and up). The plan for the whole landscape needs every
// stream, because the 20 to 30 percent is reached only with the small branches (246 lines there,
// 18.6% of the landscape). So a steward may store the Survey's stream lines of every order for
// the plan alone. Pure; the screen is components/woodland-plan-lines.tsx, the commands are in
// lib/woodland.mjs.
// Invariants (tests in tests/plan-lines.test.mjs):
//  PL1 only a steward stores, replaces or removes a woodland project's plan lines, and only
//      once its layers are reviewed;
//  PL2 the lines and their stream order are the Survey's own (lib/public-streams.mjs, PS1 to
//      PS7): fetched by the steward's browser on a press, with the box around the project's
//      lines. What is stored for a line is its order and its coordinates; the server rebuilds
//      each from numbers alone;
//  PL3 limits: PLAN_LIMITS.lines lines, PLAN_LIMITS.points points a line and PLAN_LIMITS.bytes
//      stored. A set that will not fit is refused whole. One record a project; it counts
//      against the corridor budget;
//  PL4 widths are never guessed. The plan uses the reviewed widths. For a stream order the
//      reviewed widths do not reach down to, the steward states a width and its source when
//      storing the lines; without one the lines are refused;
//  PL5 plan lines feed the landscape plan, the reading of forest-block joins
//      (lib/forest-layers.mjs) and the reading of how woodlots tie in (lib/node-tie.mjs), which
//      are read on the plan's lines and change nothing. Every
//      corridor check, treatment plan and other analysis runs on the reviewed layers exactly as before;
//  PL6 when a project has plan lines, the landscape plan is drawn on them, together with any
//      reviewed stream line that did not come from the Survey and every reviewed link. The
//      result says how many lines it was drawn on and when they were stored. A plan line's id
//      is its place in the stored list, and an owner's change may name it.
import { STREAM_SOURCE } from './public-streams.mjs';

export const PLAN_LIMITS = Object.freeze({ lines: 600, points: 400, bytes: 200_000, sourceText: 200 });
export const PLAN_PREFIX = 'plan-stream-';
export const PLAN_STREAM_BUDGET_BYTES = 400_000;
export const PLAN_LABEL = 'Fetch every stream line for the plan';
export const PLAN_BEFORE =
  'The corridor checks run on the reviewed layers, which hold only the larger streams so the checks can finish. The plan for the whole landscape needs the small branches too. This asks the US Geological Survey for the streams of every order in a box around this project’s lines; the Survey will see your internet address and that box. The lines are then stored with this project for the plan alone: no check, harvest plan or other analysis uses them. Fetching can take a minute or two.';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const wholeOrder = (o) => Number.isInteger(o) && o >= 1 && o <= 12;

/** The lowest stream order a set of widths reaches (the engine uses the nearest width at or below an order). */
export const lowestWidthOrder = (widths) => {
  const orders = Object.entries(widths ?? {}).filter(([, w]) => Number.isFinite(w) && w > 0).map(([o]) => Number(o)).filter(wholeOrder);
  return orders.length ? Math.min(...orders) : null;
};
/** PL4: the stream orders among `lines` that `reviewedWidths` does not reach down to. */
export function ordersNeedingWidth(lines, reviewedWidths) {
  const least = lowestWidthOrder(reviewedWidths);
  return [...new Set((lines ?? []).map((l) => l.order))].filter((o) => least === null || o < least).sort((a, b) => a - b);
}

/** The fetched Survey stream features as plan lines: order and coordinates only. */
export const linesFromStreams = (features) =>
  (features ?? []).filter((f) => f?.geometry?.type === 'LineString').map((f) => ({ order: f.properties?.stream_order, coordinates: f.geometry.coordinates }));

/**
 * PL2 to PL4: what the server stores from a save command, rebuilt from numbers alone.
 * `payload` is { box, lines: [{ order, coordinates }], widthByOrderM?, widthSource? }.
 */
export function cleanPlanLines(payload, reviewedWidths, now) {
  const box = Array.isArray(payload?.box) && payload.box.length === 4 && payload.box.every(Number.isFinite) ? payload.box.map((v) => Math.round(v * 100) / 100) : fail('The box that was asked about is required.');
  if (!Array.isArray(payload?.lines) || !payload.lines.length) fail('No stream lines were sent.');
  if (payload.lines.length > PLAN_LIMITS.lines) fail(`There are more than ${PLAN_LIMITS.lines} stream lines in this area. Fetch a smaller landscape.`, 413);
  const lines = payload.lines.map((line, i) => {
    if (!wholeOrder(line?.order)) fail(`Stream line ${i + 1} has no whole stream order from 1 to 12.`);
    const coordinates = [];
    for (const p of Array.isArray(line.coordinates) ? line.coordinates : []) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) fail(`Stream line ${i + 1} is not a usable line.`);
      const q = [r5(p[0]), r5(p[1])];
      if (!coordinates.length || coordinates.at(-1)[0] !== q[0] || coordinates.at(-1)[1] !== q[1]) coordinates.push(q);
    }
    if (coordinates.length < 2) fail(`Stream line ${i + 1} is not a usable line.`);
    if (coordinates.length > PLAN_LIMITS.points) fail(`Stream line ${i + 1} has more than ${PLAN_LIMITS.points} points.`, 413);
    return { order: line.order, coordinates };
  });
  // PL4: a stated width for every order the reviewed widths do not reach, and for no other.
  const needed = ordersNeedingWidth(lines, reviewedWidths);
  const widthByOrderM = {};
  for (const order of needed) {
    const w = payload?.widthByOrderM?.[order];
    if (!Number.isFinite(w) || w < 10 || w > 2000) fail(`The reviewed widths do not reach stream order ${order}. State a corridor width for order ${order} streams in the plan, from 10 to 2,000 m.`);
    widthByOrderM[order] = Math.round(w);
  }
  const record = { source: STREAM_SOURCE.credit, box, fetchedAt: now, lines };
  if (needed.length) {
    const source = typeof payload?.widthSource === 'string' ? payload.widthSource.trim() : '';
    if (!source) fail('Say where the stated widths come from.');
    if (source.length > PLAN_LIMITS.sourceText) fail(`Keep the source of the widths to ${PLAN_LIMITS.sourceText} characters.`);
    record.widthByOrderM = widthByOrderM;
    record.widthSource = source;
  }
  if (bytes(record) > PLAN_LIMITS.bytes) fail(`These stream lines are too large to store (over ${PLAN_LIMITS.bytes / 1000} KB). Fetch a smaller landscape.`, 413);
  return record;
}

/** The record a project holds, or null. */
export const planRecord = (s, projectId) => (s?.planLines ?? []).find((r) => r.projectId === projectId) ?? null;
export const planLineId = (index) => `${PLAN_PREFIX}${index + 1}`;
/** PL6: whether `id` names a line of this record. */
export function isPlanLine(record, id) {
  if (!record || typeof id !== 'string' || !id.startsWith(PLAN_PREFIX)) return false;
  const n = Number(id.slice(PLAN_PREFIX.length));
  return Number.isInteger(n) && n >= 1 && n <= record.lines.length && id === planLineId(n - 1);
}

/**
 * PL6: the landscape plan's lines and widths for a project with plan lines, from the analysis
 * input (reviewed layers) and the record. Returns { streams, params, planLines: { stored, fetchedAt } }.
 */
export function planInputFor(record, input) {
  const streams = [
    ...record.lines.map((line, i) => ({ type: 'Feature', properties: { dfm_id: planLineId(i), stream_order: line.order, source: record.source }, geometry: { type: 'LineString', coordinates: line.coordinates } })),
    // A reviewed stream line the Survey did not supply (drawn by hand, read from elevation) stays in the plan.
    ...(input.streams ?? []).filter((f) => f?.properties?.source !== STREAM_SOURCE.credit),
  ];
  const params = { ...input.params, spineWidthByOrderM: { ...record.widthByOrderM, ...input.params?.spineWidthByOrderM } };
  return { streams, params, planLines: { stored: record.lines.length, fetchedAt: record.fetchedAt } };
}

/** What the screen says about a project's stored plan lines. */
export function planWords(record) {
  if (!record) return 'No stream lines are stored for the plan. The landscape plan is drawn on the reviewed lines.';
  const day = new Date(record.fetchedAt).toISOString().slice(0, 10);
  const byOrder = new Map();
  for (const l of record.lines) byOrder.set(l.order, (byOrder.get(l.order) ?? 0) + 1);
  const orders = [...byOrder].sort((a, b) => a[0] - b[0]).map(([o, n]) => `${n} of order ${o}`).join(', ');
  const stated = record.widthByOrderM ? ` Stated plan widths: ${Object.entries(record.widthByOrderM).map(([o, w]) => `order ${o}, ${w} m`).join('; ')} (${record.widthSource}).` : '';
  return `${record.lines.length} stream lines are stored for the plan (${orders}; fetched ${day}). The landscape plan is drawn on these. The corridor checks still run on the reviewed layers.${stated} Source: ${record.source}.`;
}
