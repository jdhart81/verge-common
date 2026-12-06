// "From above": the engine's own layout drawn over an aerial photo of the member's land.
// Invariants (tests in tests/land-overlay.test.mjs; see docs/FIELD_DESIGN.md):
//  AB1 nothing is loaded until the member asks, and the screen says who is contacted;
//  AB2 what is drawn is the engine's own geometry, put on the ground with the private placement
//      the site builder returned. Rows are clipped to the field outline. Nothing is redrawn by hand;
//  AB3 the outline and the layout stay in the browser. The only requests are for photo tiles, and
//      a tile address carries a zoom, a column and a row and nothing else;
//  AB4 the photos are public-domain orthoimagery from the US Geological Survey, credited on the
//      map. No key, no account, no paid service;
//  AB5 without a placement there is no map: only the person the server gave the placement to
//      (FS4) can see their land from above.
export const PHOTO_SOURCE = Object.freeze({
  tiles: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Aerial photos: USGS The National Map, Orthoimagery (public domain)',
  maxZoom: 16,
  host: 'basemap.nationalmap.gov',
});
export const PHOTO_NOTICE = 'This loads aerial photos of this spot from the US Geological Survey, which will see your internet address and the area you look at. Your outline and your plan stay in your browser.';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** AB5: a placement the map can use, or null. */
export function usablePlacement(p) {
  return p && finite(p.lon0) && finite(p.lat0) && p.m_per_deg_lon > 0 && p.m_per_deg_lat > 0 && Math.abs(p.lat0) <= 90 && Math.abs(p.lon0) <= 180 ? p : null;
}

/** AB2: metres east and north of the grid's south-west corner, back on the map (the site builder's own rule). */
export const toLonLat = (p, [x, y]) => [p.lon0 + x / p.m_per_deg_lon, p.lat0 + y / p.m_per_deg_lat];

const inside = (rings, [x, y]) => {
  let odd = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
    }
  return odd;
};

/** AB2: the parts of a polyline that lie inside the outline (holes excluded), in the same units. */
export function clipLine(line, rings) {
  const out = [];
  let run = [];
  const edges = rings.flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]]));
  for (let k = 0; k + 1 < line.length; k++) {
    const [ax, ay] = line[k], [bx, by] = line[k + 1];
    const cuts = [0, 1];
    for (const [[cx, cy], [dx, dy]] of edges) {
      const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (Math.abs(den) < 1e-12) continue;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
      const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c++) {
      const t0 = cuts[c], t1 = cuts[c + 1];
      if (t1 - t0 < 1e-9) continue;
      const mm = (v) => Math.round(v * 1e6) / 1e6;                              // to the thousandth of a millimetre
      const at = (t) => [mm(ax + (bx - ax) * t), mm(ay + (by - ay) * t)];
      if (inside(rings, at((t0 + t1) / 2))) {
        if (!run.length) run.push(at(t0));
        run.push(at(t1));
      } else if (run.length) {
        out.push(run);
        run = [];
      }
    }
  }
  if (run.length) out.push(run);
  return out;
}

const signedArea = (ring) => ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0) / 2;
const closed = (ring) => (ring.length && (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ? [...ring, ring[0]] : ring);

/**
 * AB2: the layout as map features. `frame` is the preview's own geometry (metres), `placement`
 * the private placement. Returns null when either is missing (AB5).
 */
export function overlayFeatures(placement, frame) {
  const p = usablePlacement(placement);
  const outer = frame?.field_outline;
  if (!p || !Array.isArray(outer) || !outer.length) return null;
  const holes = Array.isArray(frame.field_holes) ? frame.field_holes : [];
  const rings = [...outer, ...holes];
  const place = (pts) => pts.map((pt) => toLonLat(p, pt));
  const features = [
    { type: 'Feature', properties: { kind: 'field' }, geometry: { type: 'Polygon', coordinates: [...outer, ...holes].map((ring) => closed(place(ring))) } },
  ];
  if (frame.hedge?.width_m > 0)
    for (const ring of outer) {
      // drawn as a band on the inner side of the outline: counter-clockwise rings have the field on their left
      const ccw = signedArea(ring) > 0;
      features.push({ type: 'Feature', properties: { kind: 'hedge', widthM: frame.hedge.width_m, side: ccw ? -1 : 1 }, geometry: { type: 'LineString', coordinates: closed(place(ring)) } });
    }
  for (const line of frame.rows?.centrelines ?? [])
    for (const part of clipLine(line, rings))
      features.push({ type: 'Feature', properties: { kind: 'row', widthM: frame.rows.row_m ?? 0 }, geometry: { type: 'LineString', coordinates: place(part) } });
  const lons = features[0].geometry.coordinates.flat().map((c) => c[0]), lats = features[0].geometry.coordinates.flat().map((c) => c[1]);
  return {
    collection: { type: 'FeatureCollection', features },
    bounds: [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]],
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
  };
}

/** Screen pixels for a width in metres at a zoom (web mercator, 256 px tiles as MapLibre counts 512). */
export const pixelsFor = (metres, zoom, latitude) => metres / ((78271.51696402048 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom);

/** AB3, AB4: the map style. One photo layer and nothing else that calls out. */
export function photoStyle() {
  return {
    version: 8,
    sources: { photo: { type: 'raster', tiles: [PHOTO_SOURCE.tiles], tileSize: 256, maxzoom: PHOTO_SOURCE.maxZoom, attribution: PHOTO_SOURCE.attribution } },
    layers: [{ id: 'photo', type: 'raster', source: 'photo' }],
  };
}
