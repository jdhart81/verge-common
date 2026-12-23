// Proposed links a steward can put into a layers draft. The readings propose (a join between
// two forest blocks, a tie for a woodlot off the plan); a co-op decides. Pure; the buttons are
// in components/woodland-map-editor.tsx.
// Invariants (tests in tests/offered-links.test.mjs):
//  OF1 an offered link is two ends and a label, taken from a reading run in this visit. Nothing
//      is offered that a reading did not return;
//  OF2 adding one puts a link of kind "planned" in the draft of the corridor layers and nowhere
//      else. It is not saved, not reviewed and commits nothing: the steward walks it, redraws
//      it, saves, and another steward reviews it, as for any link (WS rules unchanged);
//  OF3 only a steward is offered links, and a member's reading offers a steward nothing about a
//      woodlot the member could not see;
//  OF4 a link already in the draft (the same two ends) is not offered again.
import { newFeature } from './woodland-editor.mjs';

const r5 = (v) => Math.round(v * 1e5) / 1e5;
const key = (line) => line.map((p) => `${r5(p[0])},${r5(p[1])}`).join(' ');
const usable = (line) => Array.isArray(line) && line.length === 2 && line.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) && key([line[0]]) !== key([line[1]]);

/**
 * OF1: the links the last readings offer: [{ id, label, line }].
 * @param {{ joins?: any[], ties?: any[] }} [given]
 */
export function offeredLinks(given = {}) {
  const joins = given.joins ?? [], ties = given.ties ?? [];
  const out = [];
  const seen = new Set();
  const push = (line, label) => {
    if (!usable(line)) return;
    const k = key(line);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ id: k, label, line: line.map((p) => [r5(p[0]), r5(p[1])]) });
  };
  for (const j of joins) push(j.ends, `Join between two forest blocks, ${Math.round(j.gapM)} m${j.roads ? `, across ${j.roads} ${j.roads === 1 ? 'road' : 'roads'}` : ''}`);
  for (const t of ties) push(t.line, t.label ?? (t.second ? 'Second way out for a woodlot' : 'Tie for a woodlot'));
  return out;
}

/** OF4: whether the draft already holds a link with these two ends, either way round. */
export function linkInDraft(connectors, line) {
  const a = key(line), b = key([...line].reverse());
  return (connectors ?? []).some((f) => {
    const c = f?.geometry?.type === 'LineString' ? f.geometry.coordinates : null;
    if (!c || c.length !== 2) return false;
    const k = key(c);
    return k === a || k === b;
  });
}

/** OF2: the planned link as a draft feature. */
export function offeredFeature(link, id) {
  const base = id ? newFeature('connectors', id) : newFeature('connectors');
  return {
    ...base,
    geometry: { type: 'LineString', coordinates: link.line.map((p) => [p[0], p[1]]) },
    properties: { ...base.properties, kind: 'planned', name: String(link.label).slice(0, 120) },
  };
}
