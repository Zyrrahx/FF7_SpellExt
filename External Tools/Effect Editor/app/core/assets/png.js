// png.js - (S4) the editor's own PNG decoder (S4_PLAN 3.2): pure, Node's zlib for the IDAT stream (the same zlib on Linux
// and Windows), no Chromium decoder, so both systems give the same RGBA bytes. Every colour type (0 grey, 2 RGB, 3
// palette, 4 grey+alpha, 6 RGBA), every depth (1, 2, 4, 8, 16), every filter, Adam7 interlace; tRNS (a palette's
// alphas, a grey or RGB colour key). 16-bit samples become 8 bits by their HIGH byte. gAMA, cHRM, sRGB and iCCP are
// IGNORED: the colours are the file's numbers, as the DLL's own px_decode_png (png_tex.c 260) takes them.
// Limits (the DLL's converter): 2048 a side (PX_MAX_SIDE), 64 MB a file. A broken file is refused with a sentence;
// nothing here throws.
//   decode_png(bytes) -> {w, h, rgba (Uint8Array w*h*4), type, depth, interlace, ignored: [chunk names]} | {problem}
import zlib from 'node:zlib';

export const PNG_SIDE_MAX = 2048, PNG_BYTES_MAX = 64 << 20;
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b, s, e) { let c = 0xffffffff; for (let i = s; i < e; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const be32 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

export function decode_png(input) {
  try { return decode(input); } catch (e) { return { problem: 'not decoded: ' + String(e && e.message || e) }; }
}
function decode(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  if (b.length > PNG_BYTES_MAX) return { problem: 'larger than 64 MB: not read' };
  if (b.length < 8 || SIG.some((x, i) => b[i] !== x)) return { problem: 'not a PNG file (its first 8 bytes are not the PNG signature)' };
  let pos = 8, ihdr = null, plte = null, trns = null, ended = false;
  const idat = [], ignored = new Set();
  while (pos + 12 <= b.length) {
    const len = be32(b, pos), type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
    if (len > b.length - pos - 12) return { problem: 'damaged PNG file: the ' + type.replace(/[^ -~]/g, '?') + ' chunk runs past the end of the file' };
    if (crc32(b, pos + 4, pos + 8 + len) !== be32(b, pos + 8 + len)) return { problem: 'damaged PNG file: the ' + type.replace(/[^ -~]/g, '?') + ' chunk\'s checksum (CRC) is wrong' };
    const body = b.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      if (len < 13) return { problem: 'damaged PNG file: IHDR is short' };
      ihdr = { w: be32(body, 0), h: be32(body, 4), depth: body[8], type: body[9], comp: body[10], filter: body[11], interlace: body[12] };
    } else if (type === 'PLTE') plte = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') { ended = true; break; }
    else if (!(b[pos + 4] & 0x20)) return { problem: 'a critical chunk this decoder does not know (' + type.replace(/[^ -~]/g, '?') + ')' };
    else ignored.add(type);
    pos += len + 12;
  }
  if (!ihdr) return { problem: 'damaged PNG file: no IHDR' };
  if (!ended) return { problem: 'damaged PNG file: it ends before IEND (truncated)' };
  const { w, h, depth, type, interlace } = ihdr;
  if (!w || !h) return { problem: 'the image is empty (0 x 0)' };
  if (w > PNG_SIDE_MAX || h > PNG_SIDE_MAX) return { problem: 'the image is ' + w + ' x ' + h + ': at most 2048 a side' };
  if (!(type in CHANNELS) || !DEPTHS[type].includes(depth)) return { problem: 'not a valid PNG colour type / depth (' + type + ' / ' + depth + ')' };
  if (ihdr.comp !== 0 || ihdr.filter !== 0 || interlace > 1) return { problem: 'damaged PNG file: an unknown compression, filter or interlace method' };
  if (type === 3 && (!plte || plte.length % 3 || plte.length === 0)) return { problem: 'damaged PNG file: a palette image without a PLTE chunk' };
  if (!idat.length) return { problem: 'damaged PNG file: no image data (IDAT)' };
  const ch = CHANNELS[type], bitsPx = ch * depth, bpp = Math.max(1, bitsPx >> 3);
  // the passes' sizes, and the inflated length they need
  const passes = interlace ? ADAM7.map(([xs, ys, dx, dy]) => [xs, ys, dx, dy, Math.ceil((w - xs) / dx), Math.ceil((h - ys) / dy)]).filter(p => p[4] > 0 && p[5] > 0) : [[0, 0, 1, 1, w, h]];
  let need = 0;
  for (const p of passes) need += p[5] * (1 + Math.ceil(p[4] * bitsPx / 8));
  let raw;
  try { raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: need + 1 }); } catch (e) { return { problem: 'damaged PNG file: the image data does not inflate (' + String(e && e.code || e.message) + ')' }; }
  if (raw.length < need) return { problem: 'damaged PNG file: the image data is short (' + raw.length + ' of ' + need + ' bytes)' };
  // the palette and the key
  const pal = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) pal[4 * i + 3] = 255;
  if (plte) for (let i = 0; i < Math.min(256, plte.length / 3); i++) { pal[4 * i] = plte[3 * i]; pal[4 * i + 1] = plte[3 * i + 1]; pal[4 * i + 2] = plte[3 * i + 2]; }
  let key = null;
  if (trns) {
    if (type === 3) for (let i = 0; i < Math.min(256, trns.length); i++) pal[4 * i + 3] = trns[i];
    else if (type === 0 && trns.length >= 2) key = [trns[0] << 8 | trns[1]];
    else if (type === 2 && trns.length >= 6) key = [trns[0] << 8 | trns[1], trns[2] << 8 | trns[3], trns[4] << 8 | trns[5]];
  }
  const rgba = new Uint8Array(w * h * 4);
  let off = 0;
  for (const [xs, ys, dx, dy, pw, ph] of passes) {
    const rb = Math.ceil(pw * bitsPx / 8);
    let prev = new Uint8Array(rb), cur = new Uint8Array(rb);
    for (let y = 0; y < ph; y++) {
      const f = raw[off];
      if (f > 4) return { problem: 'damaged PNG file: an unknown row filter ' + f };
      cur.set(raw.subarray(off + 1, off + 1 + rb));
      off += 1 + rb;
      for (let x = 0; x < rb; x++) {
        const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
        if (f === 1) cur[x] = cur[x] + a;
        else if (f === 2) cur[x] = cur[x] + up;
        else if (f === 3) cur[x] = cur[x] + ((a + up) >> 1);
        else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); cur[x] = cur[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
      }
      // the samples of the row: the full value (16 bits as is) for the key; 8 bits for the picture
      const sample = (i) => {           // i-th sample of the row
        if (depth === 8) return cur[i];
        if (depth === 16) return cur[2 * i] << 8 | cur[2 * i + 1];
        const bit = i * depth;
        return (cur[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
      };
      const to8 = v => (depth === 16 ? v >> 8 : depth === 8 ? v : type === 3 ? v : Math.floor(v * 255 / ((1 << depth) - 1)));
      const Y = ys + y * dy;
      for (let x = 0; x < pw; x++) {
        const o = 4 * (Y * w + xs + x * dx);
        if (type === 3) { const v = sample(x); rgba[o] = pal[4 * v]; rgba[o + 1] = pal[4 * v + 1]; rgba[o + 2] = pal[4 * v + 2]; rgba[o + 3] = pal[4 * v + 3]; }
        else if (type === 0) { const v = sample(x), g = to8(v); rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = key && v === key[0] ? 0 : 255; }
        else if (type === 4) { const g = to8(sample(2 * x)); rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = to8(sample(2 * x + 1)); }
        else if (type === 2) { const r = sample(3 * x), g = sample(3 * x + 1), bl = sample(3 * x + 2); rgba[o] = to8(r); rgba[o + 1] = to8(g); rgba[o + 2] = to8(bl); rgba[o + 3] = key && r === key[0] && g === key[1] && bl === key[2] ? 0 : 255; }
        else { rgba[o] = to8(sample(4 * x)); rgba[o + 1] = to8(sample(4 * x + 1)); rgba[o + 2] = to8(sample(4 * x + 2)); rgba[o + 3] = to8(sample(4 * x + 3)); }
      }
      [prev, cur] = [cur, prev];
    }
  }
  return { w, h, rgba, type, depth, interlace, ignored: [...ignored].filter(n => /^(gAMA|cHRM|sRGB|iCCP)$/.test(n)) };
}

// a PNG of RGBA (8-bit, colour type 6, filter 0 rows, zlib level 9): for the tests' fixtures and the editor's own
// pictures of a texture page (never for a game file)
export function encode_png(w, h, rgba, o) {
  const type = (o && o.type) || 6, ch = CHANNELS[type];
  const rows = Buffer.alloc(h * (1 + w * ch));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) rows[y * (1 + w * ch) + 1 + x * ch + c] = rgba[4 * (y * w + x) + c];
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td, 0, td.length)); return Buffer.concat([len, td, c]); };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = type;
  return Buffer.concat([Buffer.from(SIG), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
