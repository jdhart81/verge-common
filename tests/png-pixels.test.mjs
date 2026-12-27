import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { pngPixels } from '../lib/png-pixels.mjs';

const chunk = (type, data) => { const head = Buffer.alloc(8), end = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]); head.writeUInt32BE(data.length); head.write(type, 4); end.writeUInt32BE(crc32(body)); return Buffer.concat([head, data, end]); };
const png = (size, raw, { color = 2, width = size } = {}) => { const h = Buffer.alloc(13); h.writeUInt32BE(width); h.writeUInt32BE(size, 4); h[8] = 8; h[9] = color; return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])); };
const paeth = (a, b, c) => { const p = a + b - c, d = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]; return d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? b : c; };
/** Filter known pixels each of the five ways, as an encoder would. */
const encode = (size, n, pixel) => { const raw = Buffer.alloc((size * n + 1) * size); for (let y = 0; y < size; y += 1) { const f = y % 5; raw[y * (size * n + 1)] = f; for (let x = 0; x < size * n; x += 1) { const at = (yy, xx) => (yy < 0 || xx < 0 ? 0 : pixel(yy, xx)), a = at(y, x - n), b = at(y - 1, x), c = at(y - 1, x - n); raw[y * (size * n + 1) + 1 + x] = pixel(y, x) - [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]; } } return raw; };
const pixel = (y, x) => (y * 37 + x * 91 + ((x * y) % 13) * 17) & 255;

void test('every PNG filter gives the pixels back, with and without alpha', async () => {
  for (const [color, n] of [[2, 3], [6, 4]]) {
    const { data } = await pngPixels(png(16, encode(16, n, pixel), { color }), 16);
    for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) for (let k = 0; k < 4; k += 1) assert.equal(data[(y * 16 + x) * 4 + k], k < n ? pixel(y, x * n + k) : 255);
  }
});
void test('PX1 a file that is not what was asked for is refused', async () => {
  const good = png(16, encode(16, 3, pixel));
  for (const bytes of [new Uint8Array(80), good.subarray(0, good.length - 30), png(16, encode(16, 3, pixel), { width: 17 }), png(16, encode(16, 3, pixel), { color: 0 }), png(16, Buffer.alloc(16 * 49 + 1)), png(16, Buffer.alloc(5_000_000)), png(16, Buffer.alloc(10))])
    await assert.rejects(pngPixels(bytes, 16), /did not arrive whole/);
});
