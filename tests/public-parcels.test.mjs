// Public parcel lines as a starting outline. Invariants PP1 to PP7 in lib/public-parcels.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PARCEL_SOURCES, PARCEL_MAX_RESULTS, OUTLINE_TOLERANCES_M, PARCELS_BEFORE, PARCELS_OUTSIDE, PARCELS_DRAFT, PARCELS_LABEL,
  parcelSource, parcelBox, parcelQuery, parcelsFromAnswer, outlineAt, thinRing, outlineForDraft, parcelsNote, chosenNote, parcelsNotice, ringAreaM2,
} from '../lib/public-parcels.mjs';
import { MAX_CORNERS } from '../lib/boundary-editor.mjs';
import { validateBoundary } from '../lib/monitoring.mjs';
import { DATA_HOSTS, PAGE_POLICY } from '../self-hosted/page-policy.mjs';

const VT = PARCEL_SOURCES[0];
const MORETOWN = [-72.7234, 44.2501];
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
// A square of side `m` metres with its south-west corner at (lon, lat), closed as GeoJSON is.
const square = (lon, lat, m) => {
  const dx = m / (Math.cos((lat * Math.PI) / 180) * 111320), dy = m / 111320;
  return [[lon, lat], [lon + dx, lat], [lon + dx, lat + dy], [lon, lat + dy], [lon, lat]];
};
// A closed ring of n corners on a circle of radius `m` metres: nothing on it is nearly straight.
const circle = (lon, lat, m, n) => {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [lon + (m * Math.cos(a)) / (Math.cos((lat * Math.PI) / 180) * 111320), lat + (m * Math.sin(a)) / 111320];
  });
  return [...pts, pts[0]];
};

await test('PP1 the request holds a box about 2 km across around the middle of the map and nothing else', () => {
  const box = parcelBox(MORETOWN);
  assert.deepEqual(box, [-72.73, 44.24, -72.71, 44.26]);
  // Rounded outward to a hundredth of a degree: the middle is inside, the box is 0.02 to 0.03 degrees.
  for (const centre of [[-72.7, 44.2], [-73.0049, 43.9951], [-71.999, 44.5]]) {
    const [w, s, e, n] = parcelBox(centre);
    assert.ok(w <= centre[0] - 0.005 + 1e-9 && e >= centre[0] + 0.005 - 1e-9 && s <= centre[1] - 0.005 + 1e-9 && n >= centre[1] + 0.005 - 1e-9);
    assert.ok(e - w <= 0.03 + 1e-9 && n - s <= 0.03 + 1e-9);
    for (const v of [w, s, e, n]) assert.equal(v, Math.round(v * 100) / 100);
  }
  assert.throws(() => parcelBox(null), /no middle/);
  const url = new URL(parcelQuery(VT, box));
  assert.equal(url.origin + url.pathname, VT.url);
  assert.equal(url.searchParams.get('geometry'), '-72.73,44.24,-72.71,44.26');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['f', 'geometry', 'geometryPrecision', 'geometryType', 'inSR', 'outFields', 'outSR', 'resultRecordCount', 'returnGeometry', 'spatialRel', 'where']);
  assert.equal(url.searchParams.get('where'), '1=1');
  assert.equal(url.searchParams.get('resultRecordCount'), String(PARCEL_MAX_RESULTS));
  // The note beside the button names who is contacted and what they see, before anything is asked.
  assert.match(PARCELS_BEFORE, /Vermont Center for Geographic Information/);
  assert.match(PARCELS_BEFORE, /Esri/);
  assert.match(PARCELS_BEFORE, /internet address/);
  assert.match(PARCELS_BEFORE, /Nothing is saved until you choose/);
  // The screen fetches only from a press of the button.
  const screen = read('../components/boundary-map.tsx');
  assert.equal(screen.match(/parcelQuery\(/g).length, 1);
  assert.match(screen, /else void showParcels\(\)/);
  assert.equal(screen.match(/showParcels\(\)/g).length, 1);
});

await test('PP2 only outlines are asked for, and every property of the answer is dropped', () => {
  const url = new URL(parcelQuery(VT, parcelBox(MORETOWN)));
  assert.equal(url.searchParams.get('outFields'), 'OBJECTID');
  assert.ok(!/owner|name|addr|span|value|\*/i.test(url.search.replace('geometryType', '').replace('esriGeometryEnvelope', '')));
  const answer = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { OBJECTID: 7, OWNER1: 'A PERSON', E911ADDR: '1 ROAD', SPAN: '123-456' }, geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 100)] } }] };
  const { outlines } = parcelsFromAnswer(answer);
  assert.equal(outlines.length, 1);
  assert.deepEqual(Object.keys(outlines[0]).sort(), ['holes', 'pieces', 'ring']);
  assert.ok(!/A PERSON|1 ROAD|123-456|OBJECTID|"7"/.test(JSON.stringify(outlines)));
  // No source's description names a field about a person.
  for (const s of PARCEL_SOURCES) assert.equal(s.field, 'OBJECTID');
});

await test('PP3 lines are offered only where a source is named; elsewhere the member is told and nothing is asked', () => {
  assert.equal(parcelSource(MORETOWN), VT);
  assert.equal(parcelSource([-73.2, 44.48]), VT);
  for (const elsewhere of [[-114.18, 48.37], [2.35, 48.86], [-71.06, 42.36], [NaN, 1], null]) assert.equal(parcelSource(elsewhere), null);
  assert.match(PARCELS_OUTSIDE, /Vermont only so far/);
  const screen = read('../components/boundary-map.tsx');
  // The refusals come before the fetch in the one place that fetches.
  const body = screen.slice(screen.indexOf('const showParcels'), screen.indexOf('const hideParcels'));
  assert.ok(body.indexOf('PARCELS_OUTSIDE') < body.indexOf('fetch(') && body.indexOf('PARCELS_OUTSIDE') > 0);
  assert.ok(body.indexOf('PARCELS_DRAFT') < body.indexOf('fetch(') && body.indexOf('PARCELS_ZOOM') < body.indexOf('fetch('));
});

await test('PP4 nothing fetched is kept or sent to VergeCommon: only a chosen outline leaves the map', () => {
  const screen = read('../components/boundary-map.tsx');
  assert.equal(screen.match(/fetch\(/g).length, 1, 'the map makes one kind of request: the parcel lines');
  assert.ok(!/localStorage|sessionStorage|indexedDB|api\(|sendBeacon/.test(screen));
  assert.equal(screen.match(/onOutline\?\.\(/g).length, 1);
  assert.match(screen, /latest\.current\.onOutline\?\.\(draft\.text\)/);
  // The only host named for it is the source's own folder, and the page policy names exactly that.
  assert.ok(DATA_HOSTS.includes(VT.host));
  assert.ok(VT.url.startsWith(VT.host));
  assert.ok(PAGE_POLICY.includes(`${VT.host}`));
  assert.ok(!/services1\.arcgis\.com(?!\/BkFxaEFNwHqX3tAw\/)/.test(PAGE_POLICY), 'not the whole shared host');
});

await test('PP5 a chosen outline is changed only as far as the boundary rules need, and says how', () => {
  // A plain parcel is used as it is.
  const plain = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 200)] } }] }).outlines[0];
  const d0 = outlineForDraft(plain);
  assert.equal(d0.toleranceM, 0);
  assert.equal(d0.points.length, 4);
  validateBoundary(JSON.parse(d0.text));
  assert.ok(Math.abs(ringAreaM2(d0.points) - 40000) < 40);
  assert.match(chosenNote(d0), /follows the public parcel line \(4 corners\)/);
  assert.ok(!/thinned|hole|pieces/.test(chosenNote(d0)));
  // A hole is dropped and said; each piece of a parcel in pieces can be chosen, and says so.
  const holed = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 200), square(-72.7195, 44.2505, 20)] } }] }).outlines[0];
  assert.equal(holed.holes, 1);
  assert.match(chosenNote(outlineForDraft(holed)), /has a hole that was left out/);
  const multi = parcelsFromAnswer({ features: [{ geometry: { type: 'MultiPolygon', coordinates: [[square(-72.72, 44.25, 100)], [square(-72.715, 44.25, 50)]] } }] }).outlines;
  assert.equal(multi.length, 2);
  assert.ok(multi.every((o) => o.pieces === 2));
  assert.match(chosenNote(outlineForDraft(multi[1])), /mapped in 2 pieces; only the piece you tapped was used/);
  // Too many corners: the smallest listed tolerance that fits is used, and every kept corner is one of the outline's own.
  const round = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [circle(-72.72, 44.25, 500, 1200)] } }] }).outlines[0];
  assert.equal(round.ring.length, 1200);
  const d = outlineForDraft(round);
  assert.ok(d.points.length <= MAX_CORNERS && d.points.length >= 3);
  assert.ok(d.toleranceM > 0 && OUTLINE_TOLERANCES_M.includes(d.toleranceM));
  const smaller = OUTLINE_TOLERANCES_M.filter((t) => t < d.toleranceM);
  for (const t of smaller) assert.ok(thinRing(round.ring, t).length > MAX_CORNERS, `tolerance ${t} would not have fit`);
  const own = new Set(round.ring.map((p) => p.join(',')));
  assert.ok(d.points.every((p) => own.has(p.join(','))));
  // Thinned to within the stated distance: the area of a 500 m circle changes by less than its edge times the tolerance.
  assert.ok(Math.abs(ringAreaM2(d.points) - ringAreaM2(round.ring)) < 2 * Math.PI * 500 * d.toleranceM);
  assert.match(chosenNote(d), new RegExp(`thinned to stay within ${d.toleranceM} m`));
  // An outline no tolerance can fit is refused in words.
  const rough = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [circle(-72.72, 44.25, 20000, 3000).map((p, i) => (i % 2 ? [p[0] * 1 + 0.01, p[1]] : p))] } }] }).outlines[0];
  assert.throws(() => outlineForDraft(rough), /too detailed to use here\. Draw your outline/);
  // Slivers and broken shapes in an answer are left out, never guessed at.
  assert.equal(parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [[[-72.7, 44.2], [-72.7, 44.2], [-72.7, 44.2]]] } }, { geometry: null }, { geometry: { type: 'Point', coordinates: [0, 0] } }] }).outlines.length, 0);
  assert.equal(parcelsFromAnswer(null).outlines.length, 0);
});

await test('PP5 a tap chooses the outline it lies in, the smallest where they overlap', () => {
  const { outlines } = parcelsFromAnswer({ features: [
    { geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 400)] } },
    { geometry: { type: 'Polygon', coordinates: [square(-72.7195, 44.2505, 50)] } },
    { geometry: { type: 'Polygon', coordinates: [square(-72.71, 44.25, 100)] } },
  ] });
  assert.equal(outlineAt(outlines, [-72.7193, 44.2507]), 1);
  assert.equal(outlineAt(outlines, [-72.7199, 44.2501]), 0);
  assert.equal(outlineAt(outlines, [-72.7095, 44.2505]), 2);
  assert.equal(outlineAt(outlines, [-72.8, 44.3]), -1);
  assert.equal(outlineAt([], [0, 0]), -1);
});

await test('PP6 a public line never replaces corners the member placed, and is said to be a tax map', () => {
  assert.match(PARCELS_DRAFT, /never replaces corners you placed/);
  const screen = read('../components/boundary-map.tsx');
  assert.match(screen, /if \(latest\.current\.points\.length\) return setParcelWords\(PARCELS_DRAFT\)/);
  assert.match(screen, /if \(latest\.current\.disabled \|\| latest\.current\.points\.length\) return;/);
  const plain = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 200)] } }] });
  assert.match(chosenNote(outlineForDraft(plain.outlines[0])), /tax-map line, not a survey: check it against your land/);
  assert.match(parcelsNote(VT, plain), /tax-map lines, not a survey/);
  // Both places a member draws their own land offer it.
  assert.match(read('../components/draw-land.tsx'), /onOutline=\{onChange\}/);
  assert.match(read('../components/boundary-editor.tsx'), /onOutline=\{\(text\) => \{\s+change\(text\);/);
});

await test('PP7 the source is credited where its lines are shown', () => {
  const some = parcelsFromAnswer({ features: [{ geometry: { type: 'Polygon', coordinates: [square(-72.72, 44.25, 200)] } }] });
  assert.match(parcelsNote(VT, some), /1 parcel outline shown\. Tap inside yours/);
  assert.ok(parcelsNote(VT, some).includes(VT.credit));
  assert.ok(parcelsNote(VT, { outlines: [], more: false }).includes(VT.credit));
  assert.match(parcelsNote(VT, { ...some, more: true }), /more than the map can show at once/);
  assert.equal(parcelsFromAnswer({ features: [], exceededTransferLimit: true }).more, true);
  assert.match(read('../components/boundary-map.tsx'), /attribution: source\.credit/);
  assert.match(parcelsNotice(VT), /no owner names, addresses or values/);
  assert.equal(PARCELS_LABEL, 'Show public parcel lines');
});
