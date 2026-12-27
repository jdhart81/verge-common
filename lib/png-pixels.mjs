// The pixels of a plain PNG: 8 bits a channel, color or color with alpha, not interlaced, which is
// what the public elevation tiles are. Anything else is refused. Runs in Node, workers and browsers.
//  PX1 the picture is refused before it is unpacked when it is not size by size, and the unpacked
//      data may be no longer than that size needs, so a bad file cannot fill the memory.
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const bad = () => { throw new Error('An elevation tile did not arrive whole. Try again later.'); };

/** @returns {Promise<{ width: number, height: number, data: Uint8Array }>} data is RGBA */
export async function pngPixels(bytes, size) {
  if (bytes.length < 57 || SIGNATURE.some((b, i) => bytes[i] !== b)) bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), parts = [];
  let channels = 0, at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8)), start = at + 8;
    if (start + length + 4 > bytes.length) bad();
    if (type === 'IHDR') {
      const [depth, color, , , interlace] = bytes.subarray(start + 8, start + 13);
      if (view.getUint32(start) !== size || view.getUint32(start + 4) !== size || depth !== 8 || ![2, 6].includes(color) || interlace !== 0) bad();
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') parts.push(bytes.subarray(start, start + length));
    else if (type === 'IEND') break;
    at = start + length + 4;
  }
  if (!channels || !parts.length) bad();
  const stride = size * channels, raw = new Uint8Array((stride + 1) * size);
  let filled = 0;
  try {
    const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (filled + value.length > raw.length) { await reader.cancel(); bad(); }
      raw.set(value, filled); filled += value.length;
    }
  } catch { bad(); }
  if (filled !== raw.length) bad();
  const rows = new Uint8Array(stride * size), data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, to = y * stride;
    if (filter > 4) bad();
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? rows[to + x - channels] : 0, b = y ? rows[to + x - stride] : 0, c = y && x >= channels ? rows[to + x - stride - channels] : 0;
      let add = 0;
      if (filter === 1) add = a; else if (filter === 2) add = b; else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      rows[to + x] = raw[from + x] + add;
    }
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4, j = to + x * channels;
      data[i] = rows[j]; data[i + 1] = rows[j + 1]; data[i + 2] = rows[j + 2]; data[i + 3] = channels === 4 ? rows[j + 3] : 255;
    }
  }
  return { width: size, height: size, data };
}
