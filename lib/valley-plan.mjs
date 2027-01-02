// A valley plan: the reviewed corridor of a whole valley, with the ground it runs over, as one
// file the website and both phone apps draw (docs/PICK_YOUR_PART.md). Invariants (tests in
// tests/valley-plan.test.mjs):
//  VP1 plans live only on the server (<VERGE_DATA_DIR>/valley-plans/<slug>.json). None is in this
//      repository, and a site without one behaves as before;
//  VP2 a co-op shows a plan only when its own stewards set its corridor design to that published
//      design (lib/design-link.mjs), or started its living valley (lib/living-valley.mjs);
//  VP3 a plan is one of two things and always says which: reviewed, with the reviewer's date, or
//      living, drawn by the engine alone (lib/valley-maker.mjs) and checked by nobody. A file that
//      is neither, or claims both, is refused. A co-op's reviewed plan always goes before its living one;
//  VP4 a plan carries shapes, heights and a picture of the ground. It never carries an owner, a
//      property line or an address: any field not named here is dropped;
//  VP5 every place is worked out with + - * / and square roots only, so a phone, a browser and
//      the server cut the same land into the same pieces.
/**
 * @typedef {{ schema: 1, slug: string, version: string, reviewed?: string, living?: true, cover?: 'woods' | 'open', widths?: 'elsewhere', region?: string, of?: { hectares: number, lines: number }, title: string, place: string, credit: string, box: number[], corridor: string[], shed: string[], heights: string, ground: string, acres: number }} ValleyPlan
 */
export const PLAN_SCHEMA = 1;
export const PLAN_BYTES = 6_000_000;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const VERSION = /^[A-Za-z0-9._-]{1,40}$/;
const PICTURE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const PACKED = /^[A-Za-z0-9+/]+={0,2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** VP2: the slug of the published design a co-op's stewards chose, or null. */
export function planSlug(design) {
  if (design?.kind !== 'public') return null;
  const slug = /^https:\/\/[^/]+\/designs\/([a-z0-9-]{1,64})\/$/.exec(design.url ?? '')?.[1];
  return slug && SLUG.test(slug) && !slug.startsWith('living-') ? slug : null;
}

/** VP3, VP4: a clean copy of a plan file, or an error that names the first problem. */
export function cleanPlan(input) {
  const no = (what) => { throw new Error(`Valley plan: ${what}`); };
  if (!input || typeof input !== 'object' || input.schema !== PLAN_SCHEMA) no('"schema" must be 1.');
  if (!SLUG.test(input.slug ?? '')) no('"slug" is missing.');
  if (!VERSION.test(input.version ?? '')) no('"version" is missing.');
  const living = input.living === true;
  if (living ? input.reviewed !== undefined || !input.slug.startsWith('living-') : !DAY.test(input.reviewed ?? '') || input.slug.startsWith('living-')) no('"reviewed" must be the day the plan was reviewed.');
  if (living && !(Number.isFinite(input.of?.hectares) && Number.isInteger(input.of?.lines))) no('"of" is missing.');
  const text = (key, max) => (typeof input[key] === 'string' && input[key].trim() && input[key].length <= max ? input[key].trim() : no(`"${key}" is missing or too long.`));
  const box = input.box;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite) || !(box[0] < box[2] && box[1] < box[3]) || box[2] - box[0] > 2 || box[3] - box[1] > 2 || Math.max(Math.abs(box[1]), Math.abs(box[3])) > 75) no('"box" must be west, south, east, north, at most 2 degrees each way.');
  const rings = (key) => (Array.isArray(input[key]) && input[key].length && input[key].every((r) => typeof r === 'string' && r.length >= 16 && PACKED.test(r)) ? input[key].slice() : no(`"${key}" must be a list of packed rings.`));
  if (!PICTURE.test(input.heights ?? '')) no('"heights" must be a PNG picture.');
  if (!PICTURE.test(input.ground ?? '')) no('"ground" must be a picture.');
  if (!(Number.isFinite(input.acres) && input.acres > 0)) no('"acres" is missing.');
  return { schema: PLAN_SCHEMA, slug: input.slug, version: input.version, ...(living ? { living, of: { hectares: input.of.hectares, lines: input.of.lines }, cover: input.cover === 'open' ? 'open' : 'woods', ...(input.widths === 'elsewhere' ? { widths: 'elsewhere' } : {}), ...(typeof input.region === 'string' && input.region.trim() ? { region: input.region.trim().slice(0, 80) } : {}) } : { reviewed: input.reviewed }), title: text('title', 100), place: text('place', 60), credit: text('credit', 400), box: box.slice(), corridor: rings('corridor'), shed: rings('shed'), heights: input.heights, ground: input.ground, acres: input.acres };
}

/** VP5: the cosine of a latitude, from its series, so no device's own maths library is used. */
export function cosDegrees(degrees) {
  const x = (degrees * 3.141592653589793) / 180, q = x * x;
  let term = 1, sum = 1;
  for (let n = 1; n <= 12; n++) { term *= -q / ((2 * n - 1) * (2 * n)); sum += term; }
  return sum;
}

/** Metres east and south of the plan's north-west corner. */
export function planFrame(box) {
  const kx = 111320 * cosDegrees((box[1] + box[3]) / 2), ky = 110950;
  return {
    width: (box[2] - box[0]) * kx, height: (box[3] - box[1]) * ky,
    toMetres: ([lon, lat]) => [(lon - box[0]) * kx, (box[3] - lat) * ky],
    toLonLat: ([x, y]) => [box[0] + x / kx, box[3] - y / ky],
  };
}

/** The rings of a plan in metres. Each is packed as 16-bit steps across the box. */
export function planRings(packed, frame) {
  return packed.map((text) => {
    const bytes = atob(text), out = [];
    const at = (i) => bytes.charCodeAt(i) + 256 * bytes.charCodeAt(i + 1);
    for (let i = 0; i + 3 < bytes.length; i += 4) out.push([(at(i) / 65535) * frame.width, (at(i + 2) / 65535) * frame.height]);
    return out;
  });
}

/** Pack one ring of longitudes and latitudes (used when a plan file is made). */
export function packRing(ring, box) {
  let bytes = '';
  const put = (n) => { const v = Math.max(0, Math.min(65535, Math.round(n * 65535))); bytes += String.fromCharCode(v % 256, Math.floor(v / 256)); };
  for (const [lon, lat] of ring) { put((lon - box[0]) / (box[2] - box[0])); put((box[3] - lat) / (box[3] - box[1])); }
  return btoa(bytes);
}
/** Whether a place lies inside a plan's watershed (TW4 in lib/valley-towns.mjs). */
export function planHolds(plan, place) {
  const [w, s, e, n] = plan.box;
  if (!(place[0] > w && place[0] < e && place[1] > s && place[1] < n)) return false;
  const frame = planFrame(plan.box), [x, y] = frame.toMetres(place);
  let inside = false;
  for (const ring of planRings(plan.shed, frame))
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  return inside;
}
