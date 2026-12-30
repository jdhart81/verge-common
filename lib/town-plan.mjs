// A draft plan for a town, made by the engine for Viridis Conservation when a co-op's valley is drawn
// (docs/TOWN_PLAN.md). Pure: self-hosted/town-plan.mjs does the asking and the storing. Invariants
// (tests in tests/town-plan.test.mjs):
//  TP1 it is made from public maps only. Nothing of a co-op, a member or a parcel is read, so nothing
//      of theirs can be in it;
//  TP2 it is a draft until a person at Viridis has reviewed it, and says so on every page. It never
//      calls itself reviewed or certified;
//  TP3 every figure is dfm-core's own or a count on a grid whose spacing is stated;
//  TP4 road breaks are ranked by one plain rule: the path above the break that it would part from the
//      rest, largest first. The list shows only the first within APART_M, so one busy stretch does not
//      fill it; road-breaks.csv has them all. Second ways round are in the engine's own order;
//  TP5 what falls short is said: a share of the valley below the method's band, groups of streams
//      that do not meet, layers that did not answer;
//  TP6 a map shows structure only. Nothing here says an animal uses a path or a road stops one.
import { planFrame, planRings } from './valley-plan.mjs';
import { WIDTHS, WIDTH_SOURCE, streamLines } from './valley-maker.mjs';

export const ACRES = 2.4710538147;
export const GRID_M = 40, APART_M = 2000, LISTED = 12;
const ROADS = 'https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer';
const LAND = 'https://services.arcgis.com/v01gqwM5QqNysAAi/ArcGIS/rest/services/Manager_Name_PADUS/FeatureServer/0';
/** The Survey's road layers, busiest first. */
export const ROAD_LAYERS = Object.freeze([[29, 'Interstate or freeway'], [30, 'Highway'], [31, 'Connecting road'], [32, 'Local road'], [33, 'Ramp']]);
/** Census road classes kept: public roads. Private drives, tracks and paths are left out. */
export const PUBLIC_ROADS = Object.freeze(['S1100', 'S1200', 'S1400', 'S1630', 'S1640']);
const page = (base, box, n, size, fields, where) => `${base}/query?${new URLSearchParams({ f: 'geojson', where, geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: fields, geometryPrecision: '5', orderByFields: 'OBJECTID', resultRecordCount: String(size), resultOffset: String(n * size) })}`;
export const roadsQuery = (layer, box, n) => page(`${ROADS}/${layer}`, box, n, 1000, '*', '1=1');
export const landQuery = (box, n) => page(LAND, box, n, 200, 'OBJECTID,FeatClass,Mang_Type,Unit_Nm,GAP_Sts', "FeatClass <> 'Proclamation'");

const lineParts = (g) => (g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []);
const polygons = (g) => (g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []);
const word = (v) => (typeof v === 'string' ? v.trim() : '');

/** Roads as lines with a class and a name, each once. */
export function roadsFrom(layers) {
  const out = [], seen = new Set();
  for (const { layer, features } of layers) for (const f of features ?? []) {
    const p = f.properties ?? {}, key = word(p.permanent_identifier) || `${layer}/${p.objectid ?? out.length}`;
    if (seen.has(key) || !lineParts(f.geometry).some((l) => l.length > 1) || (word(p.mtfcc_code) && !PUBLIC_ROADS.includes(word(p.mtfcc_code)))) continue;
    seen.add(key);
    const name = [word(p.interstate) && `I-${word(p.interstate)}`, word(p.us_route) && `US ${word(p.us_route)}`, word(p.state_route) && `Route ${word(p.state_route)}`].filter(Boolean).join(', ') || word(p.name) || word(p.full_street_name);
    out.push({ type: 'Feature', properties: { dfm_id: `road-${out.length + 1}`, layer, kind: ROAD_LAYERS.find(([l]) => l === layer)?.[1] ?? 'Road', name }, geometry: f.geometry });
  }
  return out;
}
const MANAGERS = { FED: 'Federal', STAT: 'State', LOC: 'Town or county', DIST: 'Town or county', TRIB: 'Tribal', NGO: 'Land trust or other private conservation', PVT: 'Private', JNT: 'Joint' };
/** What one unit of the public inventory counts as, and which goes on top where units overlap. */
function unitOf(f) {
  const kind = word(f.properties?.FeatClass).toLowerCase();
  if (kind === 'easement') return { rank: 0, name: 'Private land under a conservation easement' };
  if (kind !== 'fee' && kind !== 'designation') return null;
  return { rank: kind === 'fee' ? 2 : 1, name: MANAGERS[word(f.properties?.Mang_Type).toUpperCase()] ?? 'Manager not recorded' };
}
/** The cells of a grid of `cell` metres whose middle lies inside rings of metres. */
function cells(rings, cell, nx, ny, put) {
  let low = Infinity, high = -Infinity;
  for (const r of rings) for (const p of r) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); }
  for (let row = Math.max(0, Math.floor(low / cell)); row <= Math.min(ny - 1, Math.ceil(high / cell)); row++) {
    const y = (row + 0.5) * cell, xs = [];
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y) xs.push(a + ((y - b) / (d - b)) * (c - a)); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.max(0, Math.ceil(xs[k] / cell - 0.5)); c < nx && (c + 0.5) * cell < xs[k + 1]; c++) put(row * nx + c);
  }
}
/** TP3: whose ground the valley and the path are on, by a grid. */
export function landAccount({ box, shed, corridor, units }) {
  const frame = planFrame(box), nx = Math.ceil(frame.width / GRID_M), ny = Math.ceil(frame.height / GRID_M), n = nx * ny;
  const valley = new Uint8Array(n), path = new Uint8Array(n), who = new Uint8Array(n), names = ['Not listed as public or protected'];
  cells(planRings(shed, frame), GRID_M, nx, ny, (i) => { valley[i] = 1; });
  cells(planRings(corridor, frame), GRID_M, nx, ny, (i) => { path[i] = 1; });
  for (const { u, f } of units.map((f) => ({ u: unitOf(f), f })).filter((x) => x.u).sort((a, b) => a.u.rank - b.u.rank)) {
    let at = names.indexOf(u.name); if (at < 0) at = names.push(u.name) - 1;
    for (const polygon of polygons(f.geometry)) cells(polygon.map((r) => r.map(frame.toMetres)), GRID_M, nx, ny, (i) => { who[i] = at; });
  }
  const rows = names.map((name) => ({ name, valleyHa: 0, pathHa: 0 })), ha = (GRID_M * GRID_M) / 1e4;
  for (let i = 0; i < n; i++) if (valley[i]) { rows[who[i]].valleyHa += ha; if (path[i]) rows[who[i]].pathHa += ha; }
  return rows.filter((r) => r.valleyHa >= 0.5).sort((a, b) => (a.name === names[0] ? 1 : b.name === names[0] ? -1 : b.pathHa - a.pathHa)).map((r) => ({ name: r.name, valleyHa: Math.round(r.valleyHa), pathHa: Math.round(r.pathHa) }));
}
/** Where two lines cross, or null. */
function meet(a, b) {
  for (const p of lineParts(a)) for (let i = 1; i < p.length; i++) for (const q of lineParts(b)) for (let j = 1; j < q.length; j++) {
    const [[x1, y1], [x2, y2], [x3, y3], [x4, y4]] = [p[i - 1], p[i], q[j - 1], q[j]], d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
    if (!d) continue;
    const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)].map((v) => Math.round(v * 1e5) / 1e5);
  }
  return null;
}
/** TP4: the breaks, one row for each road at each stream line, largest path above first. */
export function roadBreaks({ lines, roads, branches, crossed }) {
  const byId = new Map(branches.map((b) => [b.id, b])), above = new Map();
  const upstream = (id) => {
    const stack = [[id, false]];
    while (stack.length) {
      const [at, done] = stack.pop(), b = byId.get(at);
      if (!b || above.has(at)) continue;
      if (done) above.set(at, (b.lengthM * b.widthM) / 1e4 + b.children.reduce((t, c) => t + (above.get(c) ?? 0), 0));
      else { stack.push([at, true]); for (const c of b.children) stack.push([c, false]); }
    }
    return above.get(id) ?? 0;
  };
  const line = new Map(lines.map((l) => [l.properties.dfm_id, l])), road = new Map(roads.map((r) => [r.properties.dfm_id, r]));
  return crossed.flatMap(({ id, barriers }) => barriers.map((b) => ({ line: id, order: byId.get(id)?.order ?? null, road: road.get(b).properties.name || 'Unnamed road', kind: road.get(b).properties.kind, place: meet(line.get(id).geometry, road.get(b).geometry), aboveHa: Math.round(upstream(id)) })))
    .filter((r) => r.place).sort((a, b) => b.aboveHa - a.aboveHa || (a.line < b.line ? -1 : a.line > b.line ? 1 : a.place[0] - b.place[0]));
}

/** TP4: the breaks a person looks at first. */
export function firstBreaks(breaks, box, top = LISTED) {
  const frame = planFrame(box), out = [];
  for (const b of breaks) {
    const [x, y] = frame.toMetres(b.place);
    if (out.every((o) => Math.hypot(o.x - x, o.y - y) >= APART_M)) out.push({ b, x, y });
    if (out.length === top) break;
  }
  return out.map((o) => o.b);
}
/** The whole draft. `engine` is dfm-core; `plan` is the valley as drawn (LM1 to LM7). */
export function townPlan({ maps, plan, roads, units, engine, made }) {
  const lines = streamLines(maps.pages, maps.shed), reasons = [];
  const input = { streams: lines, params: { minWidthM: WIDTHS[1], minWidthSource: WIDTH_SOURCE, spineWidthByOrderM: WIDTHS, spineWidthSource: WIDTH_SOURCE }, landscape: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: maps.shed.rings } } };
  const ok = (r, what) => { if (r.status !== 'ok') throw Object.assign(new Error(`${what}: ${r.reasons?.[0] ?? 'no reason given'}`), { status: 409 }); return r; };
  const base = ok(engine.landscapePlan({ ...input, parcels: [] }), 'The path could not be worked out');
  const links = ok(engine.loopDesign({ ...input, ...(roads?.length ? { barriers: roads } : {}) }), 'The second ways round could not be worked out');
  const crossings = roads?.length ? ok(engine.barrierCrossings({ streams: lines, barriers: roads }), 'The road breaks could not be counted') : null;
  if (!crossings) reasons.push('No public road was read for this landscape, so road breaks are not listed.');
  const breaks = crossings ? roadBreaks({ lines, roads, branches: base.branches, crossed: crossings.lines }) : [];
  const [low, high] = links.band, share = links.after.share;
  if (share < low) reasons.push(`Even with the second ways round, the path covers ${(share * 100).toFixed(1)}% of the landscape, below the ${low * 100} to ${high * 100}% the method aims for. A fuller plan here needs more than streams: ridges, wetlands or forest already standing.`);
  if (base.summary.outlets.length > 1) reasons.push(`The mapped streams form ${base.summary.outlets.length} groups that do not meet inside this landscape. Some leave it, some end in open ground or a lake, and some may have a missing piece on the map.`);
  if (!units) reasons.push('The public land inventory did not answer, so whose ground the path is on is not listed.');
  return {
    schema: 1, made, draft: true, slug: plan.slug, version: plan.version, title: plan.title, place: plan.place, box: plan.box,
    valleyHa: Math.round(maps.shed.hectares), lines: lines.length, share: { path: base.summary.planShare, withLinks: share, band: links.band }, pathHa: Math.round(base.summary.planHa), withLinksHa: Math.round(links.after.planHa),
    weak: { before: links.before.bridges, after: links.after.bridges }, exposureHa: { before: links.before.exposureHa, after: links.after.exposureHa },
    links: links.chosen.map((c, i) => ({ ...c, no: i + 1, at: links.links[i].geometry.coordinates })), linkKm: links.counted.linkKm,
    roads: roads?.length ?? 0, linesCrossed: crossings?.summary.linesCrossed ?? null, crossings: crossings?.summary.crossings ?? null, breaks,
    land: units ? landAccount({ box: plan.box, shed: plan.shed, corridor: plan.corridor, units }) : null, reasons,
    engine: { landscape: base.engine, links: links.engine, crossings: crossings?.engine ?? null, checksum: links.inputChecksum },
  };
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const acres = (ha) => { const v = ha * ACRES; return Math.round(v >= 1000 ? Math.round(v / 10) * 10 : v).toLocaleString('en-US'); };
const pct = (v) => `${(v * 100).toFixed(1)}%`, near = ([x, y]) => `${y.toFixed(4)}, ${x.toFixed(4)}`;
export const DRAFT = 'Draft for internal review. Viridis Conservation has not yet reviewed it.';
const STYLE = '@page{size:letter;margin:16mm 15mm}*{box-sizing:border-box}body{font:11.5pt/1.5 "Liberation Sans",Arial,sans-serif;color:#17342b;margin:0 auto;max-width:186mm}h1{font-size:25pt;line-height:1.15;margin:4px 0 8px}h2{font-size:15pt;margin:0 0 8px;break-after:avoid}h3{font-size:12pt;margin:16px 0 4px}p{margin:0 0 9px}section{break-before:page}.draft{font-size:10pt;font-weight:700;color:#8a4b12;border:1px solid #d9b48a;border-radius:6px;padding:5px 10px;margin:0 0 14px}svg{display:block;width:100%;max-height:var(--h,150mm);margin:8px 0}table{border-collapse:collapse;width:100%;font-size:10.5pt;margin:6px 0 12px}th{text-align:left;font-weight:700}th,td{border-bottom:1px solid #d8dfd9;padding:5px 8px 5px 0;vertical-align:top}td.n,th.n{text-align:right}.key{font-size:10.5pt;color:#3f5548}.facts{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0}.facts div{background:#eef4ea;border-radius:8px;padding:9px 12px}.facts b{display:block;font-size:16pt}tr{break-inside:avoid}ul{margin:0 0 10px;padding-left:18px}';
const d = (rings) => rings.map((r) => `M${r.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join('L')}Z`).join('');
/** The map of the plan as one picture. */
export function planPicture(plan, t, { links = true, breaks = true } = {}) {
  const frame = planFrame(plan.box), u = frame.width / 400, at = (p) => frame.toMetres(p).map(Math.round);
  return `<svg viewBox="0 0 ${Math.round(frame.width)} ${Math.round(frame.height)}" role="img" aria-label="Map of ${esc(plan.place)}"><defs><clipPath id="s"><path d="${d(planRings(plan.shed, frame))}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#s)"><image href="${plan.ground}" width="${frame.width}" height="${frame.height}" preserveAspectRatio="none"/><path d="${d(planRings(plan.corridor, frame))}" fill="#2f7d4e" fill-opacity=".82" fill-rule="evenodd"/></g><path d="${d(planRings(plan.shed, frame))}" fill="none" stroke="#17342b" stroke-width="${u}"/>${links ? `<g fill="none" stroke="#e0a526" stroke-width="${u * 1.9}" stroke-linecap="round">${t.links.map((l) => `<path d="M${l.at.map((p) => at(p).join(' ')).join('L')}"/>`).join('')}</g>` : ''}${breaks ? firstBreaks(t.breaks, plan.box).map((b, i) => { const [x, y] = at(b.place); return `<g><circle cx="${x}" cy="${y}" r="${u * 5}" fill="#b3402e" stroke="#fff" stroke-width="${u}"/><text x="${x}" y="${y + u * 2.3}" font-size="${u * 6.4}" font-weight="700" fill="#fff" text-anchor="middle" font-family="Arial">${i + 1}</text></g>`; }).join('') : ''}</svg>`;
}
/** TP2, TP5: the draft as a document to print or save as a PDF. */
export function planPage(plan, t, { town = '', contact = 'justin@viridisconservation.com' } = {}) {
  const draft = `<p class="draft">${DRAFT}</p>`, kept = t.links.filter((l) => l.purpose === 'loop'), clear = kept.filter((l) => !l.crossings?.length), first = firstBreaks(t.breaks, plan.box);
  const held = t.land?.filter((r) => !r.name.startsWith('Not listed')) ?? [], heldPath = held.reduce((s, r) => s + r.pathHa, 0), allPath = t.land?.reduce((s, r) => s + r.pathHa, 0) ?? 0;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(t.title)}: old woods corridor plan (draft)</title><style>${STYLE}</style></head><body>
${draft}<p class="key">Viridis Conservation${town ? ` · Prepared for ${esc(town)}` : ''} · ${esc(t.made)}</p><h1>A connected path of old woods through ${esc(t.place)}</h1>
<p>This plan draws one branching path of forest that could be left to grow old, from the headwaters to the river. It follows every mapped stream, because that is where a path can stay joined across many people’s land. It shows the town where the path is broken today and where to begin.</p>
<div class="facts"><div><b>${acres(t.valleyHa)}</b>acres in the landscape</div><div><b>${acres(t.pathHa)}</b>acres of path, ${pct(t.share.path)} of it</div><div><b>${t.lines.toLocaleString('en-US')}</b>mapped stream lines</div>${t.crossings == null ? '' : `<div><b>${t.crossings.toLocaleString('en-US')}</b>places a public road crosses it</div>`}<div><b>${kept.length}</b>second ways round proposed</div>${allPath ? `<div><b>${Math.round((heldPath / allPath) * 100)}%</b>of the path is on public or protected land</div>` : ''}</div>
<div style="--h:104mm">${planPicture(plan, t, { links: false, breaks: false })}</div><p class="key">Green: the path. ${esc(plan.credit)}</p>
<section>${draft}<h2>Where the path is broken, and where it needs a second way round</h2><div style="--h:200mm">${planPicture(plan, t)}</div><p class="key">Green: the path. Gold: second ways round. Red numbers: the ${first.length} road breaks in the table that follows.</p></section>
<section>${draft}<h2>Road breaks to look at first</h2><p>${t.linesCrossed == null ? 'Road breaks are not listed.' : `Public roads cross ${t.linesCrossed.toLocaleString('en-US')} of the ${t.lines.toLocaleString('en-US')} stream lines, at ${t.crossings.toLocaleString('en-US')} places. They are ranked by how much of the path lies above them, and the list shows one for each stretch of about a mile. All of them are in the file road-breaks.csv.`} Each is a place to visit: the map does not show whether the bridge or culvert there already works.</p>
<table><tr><th class="n">No.</th><th>Road</th><th>Kind</th><th class="n">Path above it, acres</th><th>Latitude, longitude</th></tr>${first.map((b, i) => `<tr><td class="n">${i + 1}</td><td>${esc(b.road)}</td><td>${esc(b.kind)}</td><td class="n">${acres(b.aboveHa)}</td><td>${near(b.place)}</td></tr>`).join('')}</table><p class="key">Where a river splits into side channels, the path above a break is read along one of them, so it can be too high for a small channel.</p></section>
<section>${draft}<h2>Second ways round to begin with</h2><p>A path that branches like a tree has only one way to each branch, so one break cuts off everything above it. ${t.weak.before.toLocaleString('en-US')} stretches are like that today on the drawing. The ${t.links.length} proposed links, ${Math.round(t.linkKm * 0.621371)} miles together, bring that down to ${t.weak.after.toLocaleString('en-US')}.${t.links.length > kept.length ? ` Of these, ${t.links.length - kept.length} only add width to the network and end no weak stretch.` : ''}</p>
<table><tr><th class="n">No.</th><th class="n">Length, feet</th><th class="n">Weak stretches it ends</th><th>Middle: latitude, longitude</th></tr>${clear.slice(0, 10).map((l) => `<tr><td class="n">${l.no}</td><td class="n">${Math.round((l.lengthM * 3.28084) / 10) * 10}</td><td class="n">${l.bridgesClosed}</td><td>${near([(l.at[0][0] + l.at.at(-1)[0]) / 2, (l.at[0][1] + l.at.at(-1)[1]) / 2])}</td></tr>`).join('')}</table><p class="key">These cross no public road. A link is a straight line on the map, to be walked and moved to where the ground allows.</p>
<h2>Whose ground the path is on</h2>${t.land ? `<table><tr><th>Listed as</th><th class="n">Landscape, acres</th><th class="n">Path, acres</th></tr>${t.land.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${acres(r.valleyHa)}</td><td class="n">${acres(r.pathHa)}</td></tr>`).join('')}</table><p class="key">Counted on a grid of ${GRID_M} m. Land under an easement stays private. The national inventory misses some town and private conservation land.</p>` : '<p>The public inventory did not answer. This part is still to do.</p>'}
</section><section>${draft}<h2>How a town can use it</h2><ul><li>Set the path beside the town plan and the conservation commission’s own maps.</li><li>Visit the road breaks when a culvert or bridge is due for work.</li><li>Tell landowners along the first links about it. Each decides about their own land, and nothing here binds anyone.</li></ul>
${t.reasons.length ? `<h2>Where this draft falls short</h2><ul>${t.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
<h2>What a review adds</h2><ul><li>A person checks every stream, width and link against photos and local knowledge.</li><li>Known bridges and culverts are added, with what is recorded about each.</li><li>The path is tied into forest and wetland already kept, and moved round land whose owner says no.</li></ul>
<h2>What this is not</h2><p>It shows how woods lie and whether they join: structural connectivity only. It makes no claim about species movement, genetics, rules or old-growth condition. It is not a survey, and it uses no names or property lines. The widths, ${WIDTHS[1]} to ${WIDTHS[5]} m by size of stream, are starting widths for temperate forest. No width has been tested on this ground, and open farmland was not what they were set for.</p>
<p class="key">Sources: US Geological Survey (watershed, streams, roads), Terrain Tiles on the AWS Open Data registry (heights), PAD-US 4.1 (public and protected land). Read ${esc(t.made)}. Engine: ${esc([t.engine.landscape, t.engine.links, t.engine.crossings].filter(Boolean).join(', '))}. Input ${esc(String(t.engine.checksum).slice(0, 16))}. Contact: ${esc(contact)}</p></section></body></html>`;
}
const row = (cells) => cells.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }).join(',');
/** The files that go with it, by name. */
export function planFiles(plan, t, options) {
  const frame = planFrame(plan.box), ring = (r) => [...r, r[0]].map(([x, y]) => frame.toLonLat([x, y]).map((v) => Math.round(v * 1e5) / 1e5));
  const lines = (packed) => ({ type: 'FeatureCollection', features: planRings(packed, frame).map((r) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring(r) } })) });
  return {
    'town-plan.html': planPage(plan, t, options),
    'path-outline.geojson': JSON.stringify(lines(plan.corridor)), 'valley-outline.geojson': JSON.stringify(lines(plan.shed)),
    'second-ways-round.geojson': JSON.stringify({ type: 'FeatureCollection', features: t.links.map(({ at, ...p }) => ({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: at } })) }),
    'road-breaks.csv': [row(['no', 'road', 'kind', 'stream_order', 'path_above_ha', 'latitude', 'longitude']), ...t.breaks.map((b, i) => row([i + 1, b.road, b.kind, b.order, b.aboveHa, b.place[1], b.place[0]]))].join('\n') + '\n',
    'figures.json': JSON.stringify({ ...t, breaks: undefined, links: undefined }, null, 1),
    'valley-3d.json': JSON.stringify(plan),
  };
}
