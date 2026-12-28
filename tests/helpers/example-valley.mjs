// A made-up valley for tests and for trying the page on a developer's own machine. No real place.
//   node tests/helpers/example-valley.mjs plan.json
// With `sample` after it, the valley lies around the sample co-op of scripts/mobile-demo.mjs.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cleanPlan, packRing, planFrame, planRings } from '../../lib/valley-plan.mjs';

const SAMPLE = process.argv[3] === 'sample';
const BOX = SAMPLE ? [-73.2125, 44.3605, -73.1625, 44.4205] : [-72.9, 44.1, -72.78, 44.22];
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, at) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(at(x / (w - 1), y / (h - 1)), y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
/** Metres above the sea: a river down the middle and two ridges. */
const height = (u, v) => 220 + 900 * Math.abs(u - 0.5 - 0.06 * Math.sin(v * 7)) + 60 * Math.sin(u * 23) * Math.cos(v * 19);
const at = (u, v) => [BOX[0] + u * (BOX[2] - BOX[0]), BOX[3] - v * (BOX[3] - BOX[1])];
/** A band `w` wide along a line of [u, v] places. */
function band(line, w) {
  const left = [], right = [];
  line.forEach(([u, v], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy);
    left.push(at(u - (dy / n) * w, v + (dx / n) * w)); right.unshift(at(u + (dy / n) * w, v - (dx / n) * w));
  });
  return [...left, ...right];
}
const river = Array.from({ length: 40 }, (_, i) => [0.5 + 0.06 * Math.sin((0.04 + i * 0.0236) * 7), 0.04 + i * 0.0236]);
export function exampleValley(extra = {}) {
  const corridor = [band(river, 0.02), band([[0.12, 0.3], [0.2, 0.33], [0.3, 0.32], [0.4, 0.37], [0.53, 0.39]], 0.014), band([[0.9, 0.66], [0.8, 0.62], [0.68, 0.64], [0.5, 0.6]], 0.014)];
  // even-odd: where two bands meet they would cancel, so each branch stops at the river's edge
  corridor[1] = band([[0.12, 0.3], [0.2, 0.33], [0.3, 0.32], [0.4, 0.37], [0.505, 0.385]], 0.014);
  corridor[2] = band([[0.9, 0.66], [0.8, 0.62], [0.68, 0.64], [0.482, 0.605]], 0.014);
  const shed = [Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * 2 * Math.PI; return at(0.5 + 0.46 * Math.cos(a), 0.5 + 0.47 * Math.sin(a)); })];
  const plan = {
    schema: 1, slug: 'example-valley', version: 'example-1', reviewed: '2026-01-01', title: 'Example valley corridor', place: SAMPLE ? 'the sample valley' : 'the example valley', credit: 'Made up for testing. No real place.', acres: 1200,
    box: BOX, corridor: corridor.map((r) => packRing(r, BOX)), shed: shed.map((r) => packRing(r, BOX)),
    heights: png(120, 160, (u, v) => { const n = Math.round(height(u, v) * 50); return [Math.floor(n / 256), n % 256, 0]; }),
    ground: png(300, 400, (u, v) => { const h = height(u, v), wood = Math.sin(u * 41) * Math.cos(v * 37) > -0.35; return wood ? [96 + h / 18, 124 + h / 20, 84] : [186, 190, 138]; }),
    ...extra,
  };
  return cleanPlan(plan);
}
/** Land across the west branch: the path comes in on one side and leaves on another. */
export const exampleLand = [at(0.22, 0.29), at(0.34, 0.285), at(0.335, 0.36), at(0.225, 0.365)];
export const exampleAway = [at(0.7, 0.2), at(0.76, 0.2), at(0.76, 0.26), at(0.7, 0.26)];
export const roundTrip = (plan) => { const frame = planFrame(plan.box); return planRings(plan.corridor, frame).map((r) => r.map(frame.toLonLat)); };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(process.argv[2], JSON.stringify(exampleValley()));
