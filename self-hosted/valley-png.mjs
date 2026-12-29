// Writes the two pictures of a valley plan as PNG files.
import { crc32, deflateSync } from 'node:zlib';
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body) >>> 0, body.length + 4); return out; };
/** `data` is RGB, or places in `palette` when one is given. */
export function pngData(width, height, data, palette) {
  const step = palette ? 1 : 3, raw = Buffer.alloc((width * step + 1) * height);
  // Heights change slowly, so each row is written as the difference from the one above.
  for (let y = 0; y < height; y++) { const row = y * (width * step + 1), from = y * width * step; raw[row] = palette ? 0 : 2; for (let x = 0; x < width * step; x++) raw[row + 1 + x] = palette ? data[from + x] : data[from + x] - (y ? data[from + x - width * step] : 0); }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = palette ? 3 : 2;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
