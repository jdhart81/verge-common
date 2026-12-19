// Stream lines read off public elevation, for ground no stream layer covers. The Survey's
// streams (lib/public-streams.mjs) end at the United States border; a terrain model does not.
// dfm-core's linesFromElevation finds where water gathers on a grid of elevations; this module
// decides which map tiles to ask for, turns them into that grid, and fits the lines into the
// layers. Pure and browser-safe: the caller fetches and decodes the tiles.
//
// Invariants (tests in tests/public-elevation.test.mjs):
//   EL1 What is sent. Requests name map tiles and nothing else: a zoom level and two tile
//       numbers. A tile is several kilometres across, so the request says roughly where the
//       project is and nothing about its woodlots, members or co-op. Only tiles that overlap
//       the project's padded box are asked for, and never more than MAX_TILES.
//   EL2 The grid is the engine's: degrees, north row first, at most MAX_CELLS cells, each value
//       the terrarium elevation in meters, sampled between the four nearest tile pixels.
//   EL3 The lines are the engine's. This module computes none; it picks the smallest stream
//       threshold from THRESHOLDS_HA whose lines fit the stream budget, and says which it
//       picked and that it was picked to fit, not calibrated against mapped streams.
//   EL4 A draft, and it says so: each line carries its source, and the note tells the steward
//       it was read off a terrain model, how coarse the grid was, and to check it on the ground.
//   EL5 Lines read before are replaced by the new ones; drawn lines and the Survey's stay.
//   EL7 Stream order is said to be low. Order counts only the lines read, and a coarse reading
//       leaves out the small streams a stream map counts, so the note tells the steward to
//       check each line's order before drafting the spine, since corridor width follows order.
//   EL6 Nothing is stored or changed here. The steward still saves, and a second steward
//       still reviews, exactly as for any other layer.
import { STREAM_BUDGET_BYTES, streamBox, boxTooLarge } from './public-streams.mjs';

export const ELEVATION_SOURCE = Object.freeze({
  host: 'https://elevation-tiles-prod.s3.amazonaws.com',
  tiles: 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png',
  credit: 'Terrain Tiles on the AWS Open Data registry (Mapzen): USGS 3DEP, SRTM and other public elevation sources',
  attribution: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
});
export const ELEVATION_NOTICE =
  'This asks Amazon’s public Terrain Tiles for the elevation map tiles that cover this project’s area. Amazon will see your internet address and which tiles, each several kilometres across. Nothing about your co-op, its woodlots or its members is sent.';
export const MAX_TILES = 12;
export const MAX_CELLS = 160_000;
export const MAX_ZOOM = 12;
export const MIN_ZOOM = 6;
export const TILE_SIZE = 256;
/** Stream thresholds tried, smallest first: the land that must drain to a point for a stream to start there. */
export const THRESHOLDS_HA = Object.freeze([10, 20, 40, 80, 160, 320, 640, 1280, 2560]);
/** A threshold below this many cells reads noise in the grid, not valleys. */
export const MIN_THRESHOLD_CELLS = 30;

const D2R = Math.PI / 180;
const lonToX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const latToY = (lat, z) => ((1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2) * 2 ** z;

/** Terrarium encoding: elevation in meters from a pixel's red, green and blue. */
export const terrariumMeters = (r, g, b) => r * 256 + g + b / 256 - 32768;

/**
 * EL1, EL2: what to ask for, for a project's features. Null when nothing is mapped yet.
 * @returns {{box, zoom, tiles: {z,x,y,url}[], grid: {west, south, cellDeg, cols, rows}, cellM} | null}
 */
export function elevationPlan(features) {
  const box = streamBox(features);
  if (!box) return null;
  if (boxTooLarge(box)) throw new Error('That area is too large to read at once. Map a smaller area first.');
  const [west, south, east, north] = box;
  if (south < -80 || north > 80) throw new Error('Elevation tiles are not read this close to the poles.');
  const width = east - west, height = north - south;
  // The finest cell that keeps the grid within MAX_CELLS, and no finer than a zoom-12 pixel.
  const native = 360 / (TILE_SIZE * 2 ** MAX_ZOOM);
  const cellDeg = Math.max(native, Math.sqrt((width * height) / MAX_CELLS));
  const cols = Math.max(2, Math.floor(width / cellDeg)), rows = Math.max(2, Math.floor(height / cellDeg));
  let zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(Math.log2(360 / (TILE_SIZE * cellDeg)))));
  let tiles;
  for (;;) {
    const x0 = Math.floor(lonToX(west, zoom)), x1 = Math.floor(lonToX(east, zoom));
    const y0 = Math.floor(latToY(north, zoom)), y1 = Math.floor(latToY(south, zoom));
    tiles = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        tiles.push({ z: zoom, x, y, url: ELEVATION_SOURCE.tiles.replace('{z}', zoom).replace('{x}', x).replace('{y}', y) });
    if (tiles.length <= MAX_TILES || zoom === MIN_ZOOM) break;
    zoom -= 1;
  }
  if (tiles.length > MAX_TILES) throw new Error('That area is too large to read at once. Map a smaller area first.');
  const midLat = (south + north) / 2;
  return {
    box,
    zoom,
    tiles,
    grid: { west, south, cellDeg, cols, rows },
    cellM: Math.round(cellDeg * 111_320 * Math.cos(midLat * D2R)),
  };
}

/**
 * EL2: the engine's grid from decoded tiles. `decoded` maps "z/x/y" to {width, height, data}
 * with data as RGBA bytes (a canvas ImageData). Throws when a tile the plan asked for is missing.
 */
export function gridFromTiles(plan, decoded) {
  const { west, south, cellDeg, cols, rows } = plan.grid, z = plan.zoom;
  const tile = (x, y) => {
    const t = decoded.get(`${z}/${x}/${y}`);
    if (!t || t.width !== TILE_SIZE || t.height !== TILE_SIZE || t.data?.length !== TILE_SIZE * TILE_SIZE * 4)
      throw new Error('An elevation tile did not arrive whole. Try again later.');
    return t;
  };
  const xs = plan.tiles.map((t) => t.x), ys = plan.tiles.map((t) => t.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const maxPx = (x1 - x0 + 1) * TILE_SIZE - 1, maxPy = (y1 - y0 + 1) * TILE_SIZE - 1;
  const at = (px, py) => {
    const cx = Math.min(Math.max(px, 0), maxPx), cy = Math.min(Math.max(py, 0), maxPy);
    const t = tile(x0 + Math.floor(cx / TILE_SIZE), y0 + Math.floor(cy / TILE_SIZE));
    const i = ((cy % TILE_SIZE) * TILE_SIZE + (cx % TILE_SIZE)) * 4;
    return terrariumMeters(t.data[i], t.data[i + 1], t.data[i + 2]);
  };
  const values = Array.from({ length: cols * rows });
  for (let r = 0; r < rows; r++) {
    const lat = south + (rows - r - 0.5) * cellDeg;
    const fy = (latToY(lat, z) - y0) * TILE_SIZE - 0.5, iy = Math.floor(fy), ty = fy - iy;
    for (let c = 0; c < cols; c++) {
      const fx = (lonToX(west + (c + 0.5) * cellDeg, z) - x0) * TILE_SIZE - 0.5, ix = Math.floor(fx), tx = fx - ix;
      const v = at(ix, iy) * (1 - tx) * (1 - ty) + at(ix + 1, iy) * tx * (1 - ty) + at(ix, iy + 1) * (1 - tx) * ty + at(ix + 1, iy + 1) * tx * ty;
      values[r * cols + c] = Math.round(v * 10) / 10;
    }
  }
  return { west, south, cellDeg, cols, rows, values };
}

const r5 = (v) => Math.round(v * 1e5) / 1e5;

/**
 * EL3, EL4: stream lines for the layers, from the engine's reading of the grid.
 * @param {object} grid - from gridFromTiles
 * @param {Function} linesFromElevation - dfm-core's
 * @param {{budget?: number, cellM: number}} options
 * @returns {{status, reasons?, streams, thresholdHa, cellM, highestOrder, tried, warnings}}
 */
export function streamsFromElevation(grid, linesFromElevation, { budget = STREAM_BUDGET_BYTES, cellM } = {}) {
  const cellHa = (cellM * cellM) / 10_000;
  const candidates = THRESHOLDS_HA.filter((ha) => ha / cellHa >= MIN_THRESHOLD_CELLS);
  if (!candidates.length) return { status: 'incomplete', reasons: ['The elevation grid for this area is too coarse to read streams from. Map a smaller area.'], streams: [] };
  let tried = 0;
  for (const ha of candidates) {
    tried += 1;
    const source = `Smallest of VergeCommon’s thresholds whose lines fit the layers (${ha} ha), on a ${cellM} m grid; not calibrated against mapped streams`;
    const r = linesFromElevation(grid, { streamAreaM2: ha * 10_000, streamAreaSource: source, ridges: false, saddles: 0 });
    if (r.status !== 'ok') return { status: 'incomplete', reasons: r.reasons ?? ['The engine could not read this grid.'], streams: [] };
    const streams = r.streams
      .slice()
      .sort((a, b) => b.properties.stream_order - a.properties.stream_order || b.properties.drainage_m2 - a.properties.drainage_m2)
      .map((f, i) => ({
        type: 'Feature',
        properties: { dfm_id: `elev-stream-${i + 1}`, stream_order: f.properties.stream_order, source: ELEVATION_SOURCE.credit },
        geometry: { type: 'LineString', coordinates: f.geometry.coordinates.map(([x, y]) => [r5(x), r5(y)]) },
      }));
    if (JSON.stringify(streams).length <= budget || ha === candidates.at(-1)) {
      const fits = JSON.stringify(streams).length <= budget;
      return {
        status: fits ? 'ok' : 'incomplete',
        ...(fits ? {} : { reasons: ['Even the coarsest reading has more stream lines than the layers hold. Map a smaller area.'] }),
        streams: fits ? streams : [],
        thresholdHa: ha,
        thresholdSource: source,
        cellM,
        highestOrder: r.summary.highestOrder,
        filledShare: r.summary.filledShare,
        tried,
        warnings: r.warnings ?? [],
      };
    }
  }
  return { status: 'incomplete', reasons: ['No reading fit.'], streams: [] };
}

/** EL5: the draft's streams with the ones read from elevation put in place of any read before. */
export function withElevationStreams(existing, read) {
  return [...(existing ?? []).filter((f) => f?.properties?.source !== ELEVATION_SOURCE.credit), ...read];
}

/** EL4: what to tell the steward. */
export function elevationNote(made) {
  if (made.status !== 'ok') return made.reasons?.[0] ?? 'Streams could not be read from elevation here.';
  if (!made.streams.length) return 'The terrain model shows no stream this large here. Draw the lines yourself, or add links.';
  const parts = [
    `${made.streams.length} stream ${made.streams.length === 1 ? 'line' : 'lines'} read from public elevation, up to stream order ${made.highestOrder}.`,
    `A stream starts where ${made.thresholdHa} hectares drain to a point: the smallest setting whose lines fit, not one checked against mapped streams.`,
    `The grid has ${made.cellM} m cells, so it cannot see a small brook, a ditch or a culvert, and on flat ground the lines are less sure.`,
    'Stream order here counts only the lines read, so it runs lower than a stream map’s: check each line’s order before you draft the spine, because corridor width follows order.',
    'These are read off a terrain model, not surveyed: check them on the ground, delete what is not there and draw what is missing.',
    'Then set the corridor width and its source, draft the spine, and have another steward review the map.',
  ];
  if (made.warnings?.length) parts.splice(3, 0, made.warnings[0]);
  return parts.join(' ');
}
