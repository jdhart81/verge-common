// The flat map of a landscape (docs/FRONT_DOOR.md, AN2, AN4): streets, names and an aerial photo, with
// the same plan, land and pieces on it as the 3D view, and the same calls, so the page can change
// from one to the other at any step. Invariants (tests in tests/landscape-map.test.mjs):
//  MV1 it answers to every call the 3D view answers to (lib/valley-scene.mjs), and reports taps the same way;
//  MV2 it needs no plan. Without one it is the whole page: find the place, draw the land, join;
//  MV3 map pictures come from OpenFreeMap and the US Geological Survey (MAP_NOTICE), only after the
//      page has shown those words. A person's outline is drawn here and is never sent to them;
//  MV4 a tap from so far out that nobody could mean a piece of land moves closer and reports nothing;
//  MV5 holes in the path stay holes: rings are sorted into polygons before they are drawn.
import content from '../content/land-map.json' with { type: 'json' };
import { browserTimeZone, mapStart } from './map-start.mjs';
import { openPlan, partShape } from './valley-part.mjs';
import { planRings } from './valley-plan.mjs';

export const MAP_NOTICE = 'Maps come from OpenFreeMap, and aerial photos from the US Geological Survey. They see your internet address and the area you view.';
/** MV4 */
export const TOO_FAR_OUT = 9;
/** The same place in Google Maps. Opened only when a person presses the link, and nothing else goes along. */
export const googleMaps = ([lon, lat]) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)}%2C${lon.toFixed(5)}`;

const area = (ring) => ring.reduce((t, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return t + x * v - u * y; }, 0) / 2;
const holds = (ring, [x, y]) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is; } return is; };
/** MV5: rings drawn by the even-odd rule, as polygons with their own holes. */
export function polygonsOf(rings) {
  const all = rings.filter((r) => r.length > 2).map((ring) => {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    // a point just inside the first corner's edge, so rings that share a corner are told apart
    const [a, b] = ring, side = area(ring) > 0 ? 1 : -1, w = 1e-6;
    return { ring, size: Math.abs(area(ring)), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], probe: [(a[0] + b[0]) / 2 - (b[1] - a[1]) * side * w, (a[1] + b[1]) / 2 + (b[0] - a[0]) * side * w], depth: 0, own: null };
  }).sort((p, q) => q.size - p.size);
  const out = [];
  all.forEach((r, i) => {
    for (let k = 0; k < i; k++) { const o = all[k], [x, y] = r.probe; if (x >= o.box[0] && x <= o.box[2] && y >= o.box[1] && y <= o.box[3] && holds(o.ring, r.probe)) { r.depth++; r.own = o; } }
    if (r.depth % 2 === 0) out.push((r.polygon = [r.ring])); else r.own.polygon?.push(r.ring);
  });
  return out;
}
const closed = (ring) => (ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring : [...ring, ring[0]]);
const feature = (geometry, properties = {}) => ({ type: 'Feature', properties, geometry });
const polygon = (rings, properties) => feature({ type: 'Polygon', coordinates: rings.map(closed) }, properties);
const collection = (features) => ({ type: 'FeatureCollection', features });

/** MV1: what lies on the map, as features the layers below paint. Pure. */
export function mapFeatures({ ring = null, land = null, picks = new Set(), done = false, outlines = [], draft = [], spot = null, spotMetres = 0, marks = [], link = null, sea = null }, plan) {
  const out = [];
  if (sea?.length > 1) out.push(feature({ type: 'LineString', coordinates: sea }, { kind: 'sea' }), feature({ type: 'Point', coordinates: sea[0] }, { kind: 'corner' }), feature({ type: 'Point', coordinates: sea.at(-1) }, { kind: 'corner' }));
  if (link) out.push(feature({ type: 'LineString', coordinates: link }, { kind: 'draft' }), ...link.map((p) => feature({ type: 'Point', coordinates: p }, { kind: 'corner' })));
  for (const o of outlines) out.push(polygon([o], { kind: 'outline' }));
  if (land && plan) {
    const { frame } = openPlan(plan);
    for (const p of land.pieces) for (const rings of polygonsOf(planRings(partShape(land, [p.id], plan), frame).map((r) => r.map(frame.toLonLat)))) out.push(polygon(rings, { kind: 'piece', on: picks.has(p.id), done }));
  }
  if (ring) out.push(polygon([ring], { kind: 'mine', done }));
  if (draft.length) {
    if (draft.length > 1) out.push(feature({ type: 'LineString', coordinates: draft.length > 2 ? closed(draft) : draft }, { kind: 'draft' }));
    for (const p of draft) out.push(feature({ type: 'Point', coordinates: p }, { kind: 'corner' }));
  }
  if (spot) {
    const k = 111_320 * Math.cos((spot[1] * Math.PI) / 180);
    if (spotMetres) out.push(polygon([Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI; return [spot[0] + (Math.cos(a) * spotMetres) / k, spot[1] + (Math.sin(a) * spotMetres) / 110_950]; })], { kind: 'away' }));
    out.push(feature({ type: 'Point', coordinates: spot }, { kind: 'spot' }));
  }
  for (const m of marks) out.push(feature({ type: 'Point', coordinates: m.place }, { kind: 'mark', of: m.kind }));
  return collection(out);
}

const is = (...kinds) => ['in', ['get', 'kind'], ['literal', kinds]];
const LAYERS = [
  { id: 'verge-path', type: 'fill', source: 'verge-plan', filter: is('path'), paint: { 'fill-color': '#2f7d4e', 'fill-opacity': 0.45 } },
  { id: 'verge-path-edge', type: 'line', source: 'verge-plan', filter: is('path'), paint: { 'line-color': '#17513b', 'line-width': 1 } },
  { id: 'verge-shed', type: 'line', source: 'verge-plan', filter: is('shed'), paint: { 'line-color': '#17342b', 'line-width': 3 } },
  { id: 'verge-shown', type: 'fill', source: 'verge-shown', paint: { 'fill-color': '#0f4a2f' } },
  { id: 'verge-shown-edge', type: 'line', source: 'verge-shown', paint: { 'line-color': '#f2c14e', 'line-width': 4 } },
  { id: 'verge-outline-under', type: 'line', source: 'verge-land', filter: is('outline'), paint: { 'line-color': '#17342b', 'line-width': 5 } },
  { id: 'verge-outline', type: 'line', source: 'verge-land', filter: is('outline'), paint: { 'line-color': '#fffdf4', 'line-width': 2.5 } },
  { id: 'verge-piece', type: 'fill', source: 'verge-land', filter: is('piece'), paint: { 'fill-color': ['case', ['get', 'on'], ['case', ['get', 'done'], '#1f6b43', '#2b8f58'], ['case', ['get', 'done'], '#cfe0c4', '#f2c14e']], 'fill-opacity': 0.8 } },
  { id: 'verge-piece-edge', type: 'line', source: 'verge-land', filter: is('piece'), paint: { 'line-color': '#fffdf4', 'line-width': 2 } },
  { id: 'verge-away', type: 'fill', source: 'verge-land', filter: is('away'), paint: { 'fill-color': '#fffdf4', 'fill-opacity': 0.45, 'fill-outline-color': '#17342b' } },
  { id: 'verge-mine-under', type: 'line', source: 'verge-land', filter: is('mine'), paint: { 'line-color': '#fffdf4', 'line-width': 7 } },
  { id: 'verge-mine', type: 'line', source: 'verge-land', filter: is('mine'), paint: { 'line-color': '#17342b', 'line-width': 3 } },
  { id: 'verge-sea-under', type: 'line', source: 'verge-land', filter: is('sea'), layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fffdf4', 'line-width': 9 } },
  { id: 'verge-sea', type: 'line', source: 'verge-land', filter: is('sea'), layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1f6fa5', 'line-width': 5 } },
  { id: 'verge-draft-under', type: 'line', source: 'verge-land', filter: is('draft'), paint: { 'line-color': '#17342b', 'line-width': 6 } },
  { id: 'verge-draft', type: 'line', source: 'verge-land', filter: is('draft'), paint: { 'line-color': '#ffc62e', 'line-width': 3 } },
  { id: 'verge-dots', type: 'circle', source: 'verge-land', filter: is('corner', 'spot', 'mark'), paint: { 'circle-radius': ['match', ['get', 'kind'], 'mark', 8, 6], 'circle-color': ['match', ['get', 'kind'], 'corner', '#fffdf4', 'spot', '#17342b', ['match', ['get', 'of'], ['wet', 'crossing'], '#3f7fa8', 'leave', '#b0452f', 'trail', '#8a5a2b', '#17513b']], 'circle-stroke-color': ['match', ['get', 'kind'], 'corner', '#17342b', '#fffdf4'], 'circle-stroke-width': 2.5 } },
];

/**
 * @param {HTMLElement} host @param {import('./valley-plan.mjs').ValleyPlan | null} plan
 * @param {{ onTap: (tap: { place: [number, number], x: number, y: number, close: boolean }) => void, onTurn?: (radians: number) => void, onTrouble?: () => void, at?: readonly number[] | null, calm?: boolean, label?: string, photo?: boolean }} options
 */
export async function createLandscapeMap(host, plan, { onTap, onTurn, onTrouble, at = null, calm = false, label = '', photo = false }) {
  const [lib, { default: worker }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
  lib.setWorkerUrl(worker);
  const frame = plan && openPlan(plan).frame, sides = () => (matchMedia('(max-width: 760px), (max-width: 900px) and (orientation: portrait)').matches ? { top: 70, left: 30, right: 30, bottom: Math.round(host.clientHeight * 0.5) } : { top: 60, left: 70, right: 430, bottom: 40 });
  const begin = at ? { center: at, zoom: 11.5 } : mapStart({ points: [], timeZone: browserTimeZone() });
  const map = new lib.Map({ container: host, style: content.streetStyle, center: [begin.center[0], begin.center[1]], zoom: begin.zoom, renderWorldCopies: false, attributionControl: { compact: true }, pitchWithRotate: false, ...(plan ? { bounds: plan.box, fitBoundsOptions: { padding: sides() } } : {}) });
  map.getCanvas().setAttribute('aria-label', label);
  if (!plan) map.setPadding(sides());
  const shown = { ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, spotMetres: 0, marks: [], link: null, sea: null };
  let layer = 3, own = [], parts = [], signs = [], aerial = photo, ready = false;
  const go = (move) => map.easeTo({ duration: calm ? 0 : 900, ...move });
  const paint = () => { if (ready) map.getSource('verge-land').setData(mapFeatures(shown, plan)); };
  const paintParts = () => { if (ready) map.getSource('verge-shown').setData(collection(plan ? polygonsOf(planRings([...parts, ...own], frame).map((r) => r.map(frame.toLonLat))).map((r) => polygon(r)) : [])); };
  const paintLayer = () => {
    if (ready) for (const { id } of LAYERS) if (/^verge-(path|shown)/.test(id)) map.setLayoutProperty(id, 'visibility', layer >= (id.startsWith('verge-shown') ? 3 : 2) ? 'visible' : 'none');
    if (ready) { map.setPaintProperty('verge-path', 'fill-opacity', layer === 3 ? 0.2 : 0.45); map.setPaintProperty('verge-path-edge', 'line-opacity', layer === 3 ? 0.35 : 1); }   // still only a plan where nobody has added a part
  };
  const paintPhoto = () => { if (ready) map.setLayoutProperty('verge-photo', 'visibility', aerial ? 'visible' : 'none'); };
  const looked = new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('map')), 45_000);
    map.once('style.load', () => {
      clearTimeout(late);
      const names = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      map.addSource('verge-photo', { type: 'raster', tiles: [content.photoTiles], tileSize: 256, maxzoom: content.photoZoom, attribution: content.photoCredit });
      map.addLayer({ id: 'verge-photo', type: 'raster', source: 'verge-photo', layout: { visibility: 'none' } }, names);
      const { corridor = [], shed = [] } = plan ? { corridor: planRings(plan.corridor, frame), shed: planRings(plan.shed, frame) } : {}, there = (r) => r.map(frame.toLonLat);
      map.addSource('verge-plan', { type: 'geojson', data: collection([...polygonsOf(corridor).map((p) => polygon(p.map(there), { kind: 'path' })), ...shed.map((r) => polygon([there(r)], { kind: 'shed' }))]) });
      map.addSource('verge-shown', { type: 'geojson', data: collection([]) });
      map.addSource('verge-land', { type: 'geojson', data: collection([]) });
      for (const layer of LAYERS) map.addLayer(layer, layer.id.startsWith('verge-path') ? names : undefined);
      ready = true; paint(); paintParts(); paintPhoto(); paintLayer(); ok();
    });
  });
  let told = false;
  map.on('error', () => { if (!told) { told = true; onTrouble?.(); } });
  map.on('rotate', () => onTurn?.((-map.getBearing() * Math.PI) / 180));
  map.on('click', (e) => {
    const { lng, lat } = e.lngLat.wrap();
    if (map.getZoom() < TOO_FAR_OUT) { go({ center: [lng, lat], zoom: Math.min(TOO_FAR_OUT + 1.5, map.getZoom() + 4) }); return; }         // MV4
    const [x, y] = frame ? frame.toMetres([lng, lat]) : [NaN, NaN];
    onTap({ place: [lng, lat], x, y, close: false });
  });
  try { await looked; } catch (e) { map.remove(); throw e; }
  // The credits stand open for some seconds, then fold into their button so that the map can be seen
  const fold = setTimeout(() => { const c = host.querySelector('.maplibregl-ctrl-attrib'); c?.classList.remove('maplibregl-compact-show'); c?.removeAttribute('open'); }, 6000);
  const clear = () => Object.assign(shown, { sea: null, link: null, ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, marks: [] });
  return {
    openPlace(place, metres = 0) { clear(); paint(); go({ center: place, zoom: metres > 400 ? 15 - Math.log2(metres / 400) : Math.max(15, map.getZoom()), padding: sides() }); },
    /** TS2: the way down to the sea, whole. */
    openSea(line) {
      clear(); shown.sea = line; paint();
      const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
      map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: { ...sides(), ...(sides().right === 30 ? { top: 130, bottom: Math.round(host.clientHeight * 0.62) } : {}) }, maxZoom: 12, duration: calm ? 0 : 2600 });
    },
    openLand(ring, land) {
      clear(); Object.assign(shown, { ring, land }); paint();
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
      map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: sides(), maxZoom: 17, duration: calm ? 0 : 900 });
    },
    show(next) { Object.assign(shown, next, next.picks ? { picks: new Set(next.picks) } : {}); paint(); },
    setYears() { /* only the 3D view grows trees */ },
    setShown(packed) { parts = packed; paintParts(); },
    setPlaces(list) { for (const s of signs) s.remove(); signs = list.map((place) => new lib.Marker({ element: Object.assign(document.createElement('span'), { className: 'valley-name mine flat', textContent: 'Your land' }), anchor: 'bottom' }).setLngLat(place).addTo(map)); },
    home() { clear(); paint(); if (plan) map.fitBounds(plan.box, { padding: sides(), duration: calm ? 0 : 900 }); else if (at) go({ center: at, zoom: 11.5, padding: sides() }); },
    over(place, zoom = 12.5) { clear(); paint(); go({ center: place, zoom, padding: sides() }); },
    settle() { /* stays where it is */ },
    /** The streets are always there; the plan and the parts come over them. */
    setLayer(next) { layer = next; paintLayer(); },
    setOwn(list) { own = list.flat(); paintParts(); },
    setAround() { /* this map has its own roads, water and names */ },
    zoom(f) { go({ zoom: map.getZoom() - Math.log2(f) * 1.6, duration: 250 }); },
    setPhoto(on) { aerial = on; paintPhoto(); },
    /** For tests: where a place is on the screen. */
    at(place) { const p = map.project(place), r = host.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; },
    destroy() { clearTimeout(fold); for (const s of signs) s.remove(); map.remove(); },
  };
}
