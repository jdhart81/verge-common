// A first corridor network from public data: a steward fetches the streams of the project's area
// from the US Geological Survey, with their stream order, as the lines the DFM engine drafts
// corridors along.
// Invariants (tests in tests/public-streams.test.mjs; see docs/WOODLAND.md):
//  PS1 nothing is fetched until a steward asks, and the screen says who is contacted. The request
//      carries a box around the project's area, padded and rounded outward to a hundredth of a
//      degree, and nothing else: no outline, name or id;
//  PS2 the lines and their Strahler order are the Survey's own. A line without a whole order from
//      1 to 12 is left out and counted, never given a guessed order;
//  PS3 the result fits its share of the layers budget. When it does not, the smallest streams are
//      left out first and the screen says which;
//  PS4 fetched streams are a draft like any other: they enter the steward's draft, and the map
//      still needs its width source, the spine draft and a second steward's review;
//  PS5 streams a steward drew are kept. Fetching again replaces only streams fetched before;
//  PS6 public-domain data, credited on every line it produced;
//  PS7 lines are made lighter without changing what they say: pieces of one stream of the same
//      order are joined where exactly two meet, and each line is simplified to stay within 10 m
//      of the Survey's line. Ends and confluences never move.
export const STREAM_SOURCE = Object.freeze({
  url: 'https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer/3/query',
  host: 'hydro.nationalmap.gov',
  credit: 'USGS National Hydrography Dataset Plus High Resolution (public domain)',
  pageSize: 1000,
  maxPages: 4,
});
export const STREAMS_NOTICE = 'This asks the US Geological Survey for the streams in a box around this project’s area. The Survey will see your internet address and that box, rounded to about a kilometer. No outline, name or woodlot is sent.';
// Of the 200 KB layers budget. Corridors drafted along the lines weigh about six and a half
// times the lines themselves once stored with lighter outlines (measured at Moretown, Vermont,
// with corridors 115 to 220 m wide: 21.6 KB of streams, 61 lines of stream order 3 and up,
// drafted 141 KB of corridors), so the lines get 24 KB. It was 12 KB under the 150 KB limit,
// which kept only a valley's trunk.
export const STREAM_BUDGET_BYTES = 24_000;
export const MAX_BOX_DEGREES = 0.3;
const PAD = 0.01, MAX_ORDER = 12;
export const SIMPLIFY_M = 10;

const positions = (g) => (!g ? [] : g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' || g.type === 'MultiPoint' ? g.coordinates : g.type === 'Polygon' || g.type === 'MultiLineString' ? g.coordinates.flat() : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : []);

/** PS1: the box to ask about, [west, south, east, north], or null when the project has nothing on the map yet. */
export function streamBox(features) {
  const pts = (features ?? []).flatMap((f) => positions(f?.geometry)).filter((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]));
  if (!pts.length) return null;
  const out = (v, up) => (up ? Math.ceil((v + PAD) * 100) : Math.floor((v - PAD) * 100)) / 100;
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  return [out(Math.min(...lons), false), out(Math.min(...lats), false), out(Math.max(...lons), true), out(Math.max(...lats), true)];
}
export const boxTooLarge = (box) => !box || box[2] - box[0] > MAX_BOX_DEGREES || box[3] - box[1] > MAX_BOX_DEGREES;

/** PS1: the address of one page of the answer. It holds the box and nothing about the co-op. */
export function streamQuery(box, page = 0) {
  if (boxTooLarge(box)) throw new Error('That area is too large to fetch at once. Map a smaller area first.');
  const q = new URLSearchParams({
    f: 'geojson',
    where: 'streamorde >= 1',
    geometry: box.join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'streamorde',
    geometryPrecision: '5',
    orderByFields: 'streamorde DESC',
    resultRecordCount: String(STREAM_SOURCE.pageSize),
    resultOffset: String(page * STREAM_SOURCE.pageSize),
  });
  return `${STREAM_SOURCE.url}?${q}`;
}

const r5 = (v) => Math.round(v * 1e5) / 1e5;
const at = (p) => `${p[0]},${p[1]}`;

// PS7: join pieces of the same order wherever exactly two line ends meet.
function joinPieces(lines) {
  let work = lines;
  for (;;) {
    const ends = new Map();
    work.forEach((line, i) => {
      for (const p of [line.coordinates[0], line.coordinates.at(-1)]) ends.set(at(p), [...(ends.get(at(p)) ?? []), i]);
    });
    let joined = null;
    for (const [where, ids] of ends) {
      if (ids.length !== 2 || ids[0] === ids[1]) continue;
      const a = work[ids[0]], b = work[ids[1]];
      if (a.order !== b.order) continue;
      const first = at(a.coordinates.at(-1)) === where ? a.coordinates : a.coordinates.toReversed();
      const second = at(b.coordinates[0]) === where ? b.coordinates : b.coordinates.toReversed();
      joined = { drop: new Set(ids), line: { order: a.order, coordinates: [...first, ...second.slice(1)] } };
      break;
    }
    if (!joined) return work;
    work = [...work.filter((_, i) => !joined.drop.has(i)), joined.line];
  }
}

// PS7: keep the fewest points that stay within SIMPLIFY_M of the line; the ends always stay.
function simplify(line) {
  const k = Math.cos((line[0][1] * Math.PI) / 180) * 111320, m = 111320;
  const keep = new Set([0, line.length - 1]);
  const spans = [[0, line.length - 1]];
  while (spans.length) {
    const [a, b] = spans.pop();
    const ax = line[a][0] * k, ay = line[a][1] * m, dx = line[b][0] * k - ax, dy = line[b][1] * m - ay, length = Math.hypot(dx, dy);
    let far = -1, most = 0;
    for (let i = a + 1; i < b; i++) {
      const px = line[i][0] * k - ax, py = line[i][1] * m - ay;
      const d = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (d > most) { most = d; far = i; }
    }
    if (most > SIMPLIFY_M) { keep.add(far); spans.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep.has(i));
}

/**
 * PS2, PS3, PS6: the Survey's answer as stream lines for the layers. `pages` are GeoJSON
 * FeatureCollections as returned. Returns { streams, leftOut: { noOrder, small, smallestKept } }.
 */
export function streamsFromAnswer(pages, { budget = STREAM_BUDGET_BYTES } = {}) {
  let noOrder = 0;
  const lines = [];
  for (const page of pages ?? [])
    for (const f of page?.features ?? []) {
      const order = f?.properties?.streamorde;
      const parts = f?.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f?.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : [];
      for (const part of parts) {
        if (!Array.isArray(part) || part.length < 2) continue;
        if (!Number.isInteger(order) || order < 1 || order > MAX_ORDER) { noOrder += 1; continue; }
        lines.push({ order, coordinates: part.map(([x, y]) => [r5(x), r5(y)]) });
      }
    }
  const pieces = lines.length;
  const whole = joinPieces(lines).map((line) => ({ order: line.order, coordinates: simplify(line.coordinates) }));   // PS7
  lines.length = 0;
  lines.push(...whole);
  lines.sort((a, b) => b.order - a.order);
  const feature = (line, i) => ({ type: 'Feature', properties: { dfm_id: `usgs-stream-${i + 1}`, stream_order: line.order, source: STREAM_SOURCE.credit }, geometry: { type: 'LineString', coordinates: line.coordinates } });
  let kept = lines;
  for (let least = 1; least <= MAX_ORDER + 1; least++) {
    kept = lines.filter((line) => line.order >= least);
    if (JSON.stringify(kept.map(feature)).length <= budget) break;
  }
  return {
    streams: kept.map(feature),
    leftOut: { noOrder, small: lines.length - kept.length, smallestKept: kept.length ? Math.min(...kept.map((l) => l.order)) : null },
    pieces,
  };
}

/** PS5: the draft's streams with the fetched ones put in place of any fetched before. */
export function withFetchedStreams(existing, fetched) {
  return [...(existing ?? []).filter((f) => f?.properties?.source !== STREAM_SOURCE.credit), ...fetched];
}

/** What to tell the steward about the result. */
export function streamsNote({ streams, leftOut }) {
  if (!streams.length) return 'The Survey has no mapped streams in this area. Draw the lines yourself, or add links.';
  const parts = [`${streams.length} stream ${streams.length === 1 ? 'line' : 'lines'} added from the US Geological Survey, with their stream order.`];
  if (leftOut.small) parts.push(`${leftOut.small} smaller ${leftOut.small === 1 ? 'stream was' : 'streams were'} left out to fit: only order ${leftOut.smallestKept} and larger are in.`);
  if (leftOut.noOrder) parts.push(`${leftOut.noOrder} ${leftOut.noOrder === 1 ? 'line' : 'lines'} with no stream order ${leftOut.noOrder === 1 ? 'was' : 'were'} left out.`);
  parts.push('Lines are simplified to within 10 m of the Survey’s.');
  parts.push('They are a draft: set the corridor width and its source, draft the spine, and have another steward review the map.');
  return parts.join(' ');
}
