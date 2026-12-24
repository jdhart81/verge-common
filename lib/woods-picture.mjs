// An outline and its corridor as one small drawing, to scale and north up. Pure; it reads only the
// shape it is given. Tests in tests/shared-land.test.mjs.
const SIZE = Object.freeze({ width: 360, height: 240, padding: 18 });
const finite = (ring) => Array.isArray(ring) && ring.length >= 3 && ring.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));

/** Path data for an outline (a ring of [lon, lat]) and an optional corridor geometry, or null.
 * @param {any} ring @param {any} [corridor] */
export function shapePicture(ring, corridor = null) {
  if (!finite(ring)) return null;
  const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
  const [west, east] = [Math.min(...lons), Math.max(...lons)], [south, north] = [Math.min(...lats), Math.max(...lats)];
  const squeeze = Math.max(1e-6, Math.cos((((south + north) / 2) * Math.PI) / 180));
  const spanX = (east - west) * squeeze, spanY = north - south;
  if (!(spanX > 0 && spanY > 0)) return null;
  const { width, height, padding } = SIZE;
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  const x = (lon) => (width / 2 + (lon - (west + east) / 2) * squeeze * scale).toFixed(1);
  const y = (lat) => (height / 2 + ((south + north) / 2 - lat) * scale).toFixed(1);
  const path = (points) => `M${points.map(([lon, lat]) => `${x(lon)} ${y(lat)}`).join('L')}Z`;
  const rings = corridor?.type === 'Polygon' ? corridor.coordinates : corridor?.type === 'MultiPolygon' ? corridor.coordinates.flat() : [];
  return { width, height, land: path(ring), band: rings.filter(finite).map(path).join('') };
}
