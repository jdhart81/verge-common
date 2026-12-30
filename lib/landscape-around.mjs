// What is already in a landscape: its roads, trails, water, woods, conserved land, high places, and
// the plants and animals people have recorded there (docs/THREE_LAYERS.md). It is kept beside the
// plan and never inside it, so a plan and everybody's picks stay as they are. Pure:
// self-hosted/landscape-around.mjs asks and keeps. Invariants (tests/landscape-around.test.mjs):
//  AR1 the public maps are told only the box of a whole watershed. No co-op, person or piece of land;
//  AR2 any source may be silent. What came is shown, what did not is left out and named in `missing`,
//      and nothing is guessed in its place;
//  AR3 plants and animals are a list for the whole landscape, from people's own sightings. No place is
//      kept or shown for any of them, and every view says that a list like this is not a survey;
//  AR4 conserved land is counted only where the national list says it is managed for nature (GAP status
//      1 or 2) and it is not merely proposed, nor a river designation laid over private land. Other
//      easements and public land are drawn as what they are. An easement's name is never kept: the
//      public list holds families' names;
//  AR5 it says what the maps show. It never says old growth, habitat or that an animal uses the path;
//  AR6 a figure for the path is a share of the plan's own path, on a grid, and is said as "about".
import vegetation from '../content/vegetation.json' with { type: 'json' };
import { painted } from './path-pieces.mjs';
import { packRing, planFrame, planRings } from './valley-plan.mjs';

export const AROUND_SCHEMA = 1;
const ROADS = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer';
const MAPS = 'https://carto.nationalmap.gov/arcgis/rest/services';
const KEPT = 'https://services.arcgis.com/v01gqwM5QqNysAAi/ArcGIS/rest/services/PADUS_Protection_Status_by_GAP_Status_Code/FeatureServer/0/query';
const WATER = 'https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer';
const LANDFIRE = 'https://lfps.usgs.gov/arcgis/rest/services';
const LIFE = 'https://api.inaturalist.org/v1/observations/species_counts';
export const PAGE = 1000, PAGES = 12;
export const COVER = Object.freeze(['', 'trees', 'shrubs', 'grass', 'farmed', 'built', 'water', 'bare']);
/** AR3. The numbers are iNaturalist's own for these groups. */
export const GROUPS = Object.freeze([
  ['trees', 'Trees and shrubs', '136329,47853,47567,58321,53548,47733,50898,47195,49663'], ['plants', 'Plants', '47126'], ['birds', 'Birds', '3'], ['mammals', 'Mammals', '40151'],
  ['fish', 'Fish', '47178'], ['frogs', 'Reptiles and amphibians', '20978,26036'], ['insects', 'Butterflies and moths', '47157'], ['fungi', 'Mushrooms and lichens', '47170'],
].map(([id, title, taxa]) => Object.freeze({ id, title, taxa })));
export const CREDITS = Object.freeze({
  roads: 'Roads and railways: US Census Bureau', trails: 'Trails and place names: US Geological Survey', water: 'Water: US Geological Survey', kept: 'Conserved and public land: Protected Areas Database, US Geological Survey',
  cover: 'Vegetation: LANDFIRE, US Departments of Agriculture and the Interior', life: 'Plants and animals: people’s sightings on iNaturalist',
});

const shape = (box, more) => new URLSearchParams({ f: 'geojson', where: '1=1', geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', geometryPrecision: '5', ...more });
const paged = (page) => ({ resultRecordCount: String(PAGE), resultOffset: String(page * PAGE) });
/** AR1: every address that is asked for shapes. Each takes a page number. */
export const shapeQueries = (box) => ({
  main: (p) => `${ROADS}/2/query?${shape(box, { outFields: 'NAME', maxAllowableOffset: '0.00012', ...paged(p) })}`,
  second: (p) => `${ROADS}/6/query?${shape(box, { outFields: 'NAME', maxAllowableOffset: '0.00012', ...paged(p) })}`,
  minor: (p) => `${ROADS}/8/query?${shape(box, { where: "MTFCC='S1400'", outFields: 'MTFCC', maxAllowableOffset: '0.00015', ...paged(p) })}`,
  rail: (p) => `${ROADS}/9/query?${shape(box, { outFields: 'NAME', maxAllowableOffset: '0.0002', ...paged(p) })}`,
  trails: (p) => `${MAPS}/transportation/MapServer/37/query?${shape(box, { outFields: 'name', maxAllowableOffset: '0.0002', ...paged(p) })}`,
  peaks: (p) => `${MAPS}/geonames/MapServer/5/query?${shape(box, { outFields: 'gaz_name,gaz_featureclass', ...paged(p) })}`,
  kept: (p) => `${KEPT}?${shape(box, { outFields: 'Unit_Nm,GAP_Sts,Category', maxAllowableOffset: '0.0003', ...paged(p) })}`,
});
export const streamsAround = (box, page) => `${WATER}/3/query?${shape(box, { outFields: 'streamorde,gnis_name', orderByFields: 'OBJECTID', ...paged(page) })}`;
export const lakesAround = (box, page) => `${WATER}/9/query?${shape(box, { where: 'areasqkm >= 0.05 AND ftype IN (390, 436)', outFields: 'gnis_name', maxAllowableOffset: '0.0002', ...paged(page) })}`;
/** AR3 */
export const lifeQuery = ([w, s, e, n], taxa) => `${LIFE}?${new URLSearchParams({ swlng: String(w), swlat: String(s), nelng: String(e), nelat: String(n), quality_grade: 'research', native: 'true', taxon_id: taxa, per_page: '12' })}`;
/** The grid the vegetation is asked for on: cells of about 30 m, at most 1200 across. */
export function coverGrid(box) {
  const f = planFrame(box), nx = Math.min(1200, Math.round(f.width / 30)), ny = Math.min(2000, Math.round((nx * f.height) / f.width));
  return { nx, ny, bytes: nx * ny * 2 };
}
export function coverQuery(box, what) {
  const { nx, ny } = coverGrid(box), layer = what === 'natural' ? 'Landfire_LF2016/LF2016_BPS_CONUS' : 'Landfire_LF2024/LF2024_EVT_CONUS';
  return `${LANDFIRE}/${layer}/ImageServer/exportImage?${new URLSearchParams({ bbox: box.join(','), bboxSR: '4326', imageSR: '4326', size: `${nx},${ny}`, adjustAspectRatio: 'false', format: 'bsq', pixelType: 'S16', interpolation: 'RSP_NearestNeighbor', f: 'image' })}`;
}

const lines = (f) => (f?.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f?.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : []);
const rings = (f) => (f?.geometry?.type === 'Polygon' ? f.geometry.coordinates : f?.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates.flat() : []);
const all = (pages) => (pages ?? []).flatMap((p) => p?.features ?? []);
const words = (v, most = 60) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, most) : '');
/** A line with the points that change it by less than `off` metres left out. */
export function thin(at, off) {
  if (at.length < 3) return at;
  const keep = new Uint8Array(at.length), todo = [[0, at.length - 1]]; keep[0] = keep[at.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), [x, y] = at[a], [u, v] = at[b], long = Math.hypot(u - x, v - y); let far = off, k = -1;
    for (let i = a + 1; i < b; i++) { const d = long < 1 ? Math.hypot(at[i][0] - x, at[i][1] - y) : Math.abs((v - y) * at[i][0] - (u - x) * at[i][1] + u * y - v * x) / long; if (d > far) { far = d; k = i; } }
    if (k > 0) { keep[k] = 1; todo.push([a, k], [k, b]); }
  }
  return at.filter((_, i) => keep[i]);
}
/** What a highway is called on its sign: "US 2", "I-89", "Hwy 206", "Route 100". Any other name is left off the map. */
export function roadSign(name) {
  const t = words(name), m = /^(?:(I)-|(US) (?:Hwy|Rte|Route) |(?:State|County|[A-Z][A-Za-z]?) (Hwy|Highway|Rte|Rt|Route) |(Hwy|Rte|Route) )(\d{1,4}[A-Z]?)\b/i.exec(t);
  if (!m) return '';
  return m[1] ? `I-${m[5]}` : m[2] ? `US ${m[5]}` : `${/^h/i.test(m[3] ?? m[4]) ? 'Hwy' : 'Route'} ${m[5]}`;
}
const within = (all, x, y) => { let is = false; for (const r of all) for (let i = 0, j = r.length - 1; i < r.length; j = i, i++) { const [a, b] = r[i], [c, d] = r[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is; } return is; };

/** The maps' names for vegetation without the words for region and moisture, which few people use. */
export const plainKind = (name) => { const t = name.replace(/Northern Hardwoods?/g, 'Maple-beech-birch').replace(/\b(Northern|Southern|Central|Eastern|Western|North|South|Interior|Inter-Mountain|Rocky Mountains?|Pacific|Atlantic|American|Appalachian(?:-Acadian)?|Laurentian(?:-Acadian)?|Acadian|Great Plains|Basins|California|Mediterranean|Temperate|Lower|Upper|Montane|Subalpine|Foothill|Valley|Dry-Mesic|Mesic-Wet|Mesic|Xeric|Systems?)\b/g, ' ').replace(/Riparian/g, 'Streamside').replace(/Ruderal|Introduced/g, 'Disturbed').replace(/\s*-\s*(?=-|\s|$)/g, ' ').replace(/(Forest|Woodland)-(?=\S)/, '$1: ').replace(/^[\s-]+|[\s-]+$/g, '').replace(/\s+/g, ' '); return t === 'Streamside' ? 'Streamside woods and thickets' : t.length > 3 ? t : name; };
let tables;
const book = () => (tables ??= {
  now: new Map(vegetation.now.split(';').map((s) => { const [v, k, n] = s.split('|').map(Number); return [v, [k, plainKind(vegetation.names[n])]]; })),
  natural: new Map(vegetation.natural.split(';').map((s) => { const [v, n] = s.split('|').map(Number); return [v, plainKind(vegetation.names[n])]; })),
});
const most = (counts, total, few = 6) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, few).map(([name, n]) => ({ name, share: Math.round((n / total) * 1000) / 10 })).filter((x) => x.share >= 1);

/**
 * Everything together. `found` holds the answers that came; one that did not is undefined (AR2).
 * @param {import('./valley-plan.mjs').ValleyPlan} plan
 * @returns the file, with `cover.cells` as numbers of COVER on a grid; the server packs them as a picture
 */
export function aroundFrom(plan, found, now) {
  const box = plan.box, frame = planFrame(box), shed = planRings(plan.shed, frame), path = planRings(plan.corridor, frame), M = frame.toMetres;
  const inBox = (at) => at.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]);
  const pack = (list, off, closed = false) => list.filter((l) => l.length > (closed ? 3 : 1) && inBox(l)).map((l) => thin(l.map(M), off)).filter((l) => l.length > (closed ? 3 : 1)).map((l) => packRing(l.map(frame.toLonLat), box));
  const here = (at) => { const [x, y] = M(at); return within(shed, x, y); }, r5 = (at) => at.map((v) => Math.round(v * 1e5) / 1e5);
  const out = { schema: AROUND_SCHEMA, slug: plan.slug, box: box.slice(), at: new Date(now).toISOString().slice(0, 10), missing: [], credits: [] };
  const part = (id, ready, make) => { if (!ready) { out.missing.push(id); return; } Object.assign(out, make()); out.credits.push(CREDITS[id]); };

  /** One sign for each name: at the middle of its longest run inside the watershed. */
  const signs = (features, nameOf, few, weight = () => 1) => {
    const best = new Map(), sum = new Map();
    for (const f of features) { const text = nameOf(f); if (text) for (const l of lines(f)) { const inside = l.filter(here); sum.set(text, (sum.get(text) ?? 0) + inside.length * weight(f)); if (inside.length > (best.get(text)?.n ?? 1)) best.set(text, { n: inside.length, place: r5(inside[inside.length >> 1]) }); } }
    return [...best].sort((a, b) => sum.get(b[0]) - sum.get(a[0])).slice(0, few).map(([text, { place }]) => ({ text, place }));
  };
  part('roads', found.second && found.minor, () => {
    const big = [...all(found.main), ...all(found.second)], cross = new Set();
    // Where a highway comes onto the path, counted once within about 300 metres
    for (const f of big) for (const l of lines(f)) { let was = null; for (let i = 1; i < l.length; i++) { const [a, b] = [M(l[i - 1]), M(l[i])], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40)); for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n, on = within(path, x, y); if (on && was === false) cross.add(`${Math.round(x / 300)},${Math.round(y / 300)}`); was = on; } } }
    return { roads: { main: pack(big.flatMap(lines), 12), minor: pack(all(found.minor).flatMap(lines), 18), rail: pack(all(found.rail).flatMap(lines), 20), signs: signs(big, (f) => roadSign(f.properties?.NAME), 8), crossings: cross.size } };
  });
  part('trails', found.trails && found.peaks, () => ({
    trails: pack(all(found.trails).flatMap(lines), 20),
    peaks: [...new Map(all(found.peaks).filter((f) => ['Summit', 'Ridge', 'Range'].includes(f.properties?.gaz_featureclass) && Array.isArray(f.geometry?.coordinates)).map((f) => ({ text: words(f.properties.gaz_name), place: r5((f.geometry.type === 'MultiPoint' ? f.geometry.coordinates[0] : f.geometry.coordinates).slice(0, 2)) })).filter((p) => p.text && here(p.place)).map((p) => [p.text, p])).values()].slice(0, 14),
  }));
  if (found.streams && !found.lakes) out.missing.push('lakes');
  part('water', found.streams, () => ({ water: {
    streams: [1, 2, 3, 4, 5].map((o) => pack(all(found.streams).filter((f) => (o === 5 ? f.properties?.streamorde >= 5 : f.properties?.streamorde === o)).flatMap(lines), o < 3 ? 20 : 14)),
    lakes: pack(all(found.lakes).flatMap(rings), 20, true), signs: signs(all(found.streams).filter((f) => f.properties?.streamorde >= 3), (f) => words(f.properties?.gnis_name), 6, (f) => f.properties.streamorde ** 2),
  } }));
  const list = all(found.kept).map((f) => ({ f, gap: String(f.properties?.GAP_Sts), easement: f.properties?.Category === 'Easement', name: words(f.properties?.Unit_Nm) }));
  const wild = list.filter(({ gap, name }) => (gap === '1' || gap === '2') && !/proposed|recommended|scenic river/i.test(name)), rest = list.filter((x) => !wild.includes(x));     // AR4
  part('kept', found.kept, () => ({ kept: {
    wild: pack(wild.flatMap(({ f }) => rings(f)), 25, true), held: pack(rest.filter((x) => x.easement).flatMap(({ f }) => rings(f)), 25, true), open: pack(rest.filter((x) => !x.easement && x.gap === '3').flatMap(({ f }) => rings(f)), 40, true),
    signs: [...new Map(wild.filter((x) => !x.easement && x.name).map(({ f, name }) => { const inside = rings(f).flat().filter(here); return [name, inside.length > 3 && !/^(state|local|county|town of|city of|village of|u\.?s\.?) |unknown|other/i.test(name) ? { text: name, place: r5([0, 1].map((k) => inside.reduce((t, p) => t + p[k], 0) / inside.length)) } : null]; })).values()].filter((s) => s && here(s.place)).slice(0, 5),
  } }));
  part('cover', found.now && found.natural, () => {
    const { nx, ny } = coverGrid(box), t = book(), a = found.now, b = found.natural, cells = new Uint8Array(nx * ny), cx = frame.width / nx, cy = frame.height / ny, S = painted(shed, nx, ny, cx, cy), P = painted(path, nx, ny, cx, cy), W = found.kept ? painted(wild.flatMap(({ f }) => rings(f).map((r) => r.map(M))), nx, ny, cx, cy) : null;
    const kinds = new Map(), before = new Map(), land = Array.from({ length: 8 }, () => 0); let sum = 0, on = 0, woods = 0, farmed = 0, built = 0, saved = 0, past = 0;
    for (let i = 0; i < nx * ny; i++) {
      const [k, name] = t.now.get(a[i]) ?? [0, '']; cells[i] = k;
      if (S[i] && k) { land[k]++; sum++; if (k < 4) kinds.set(name, (kinds.get(name) ?? 0) + 1); const was = t.natural.get(b[i]); if (was) { before.set(was, (before.get(was) ?? 0) + 1); past++; } }
      if (P[i] && k && k !== 6) { on++; if (k === 1) woods++; if (k === 4) farmed++; if (k === 5) built++; if (W?.[i]) saved++; }
    }
    const pc = (n, of) => Math.round((n / Math.max(1, of)) * 100);
    return { cover: { nx, ny, cells, land: Object.fromEntries(COVER.slice(1).map((name, i) => [name, pc(land[i + 1], sum)])), now: most(kinds, sum), natural: most(before, Math.max(1, past)) },
      path: { woods: pc(woods, on), farmed: pc(farmed, on), built: pc(built, on), ...(W ? { conserved: Math.round((saved / Math.max(1, on)) * 1000) / 10 } : {}) } };   // AR6
  });
  const life = GROUPS.map((g) => ({ g, a: found.life?.[g.id] })).filter(({ a }) => a);
  part('life', life.length === GROUPS.length, () => ({ life: life.filter(({ a }) => a.total_results > 0).map(({ g, a }) => ({ id: g.id, title: g.title, kinds: a.total_results, most: a.results.map((r) => ({ name: words(r.taxon?.preferred_common_name) || words(r.taxon?.name), latin: words(r.taxon?.name), seen: r.count })).filter((x) => x.name && Number.isInteger(x.seen)).slice(0, 12) })) }));
  return out;
}
/** Whether a kept file belongs to this plan. */
export const aroundFits = (file, plan) => file?.schema === AROUND_SCHEMA && file.slug === plan?.slug && JSON.stringify(file.box) === JSON.stringify(plan?.box);
