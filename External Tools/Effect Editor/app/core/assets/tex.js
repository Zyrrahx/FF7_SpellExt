// tex.js - (S4) the .TEX writer (S4_PLAN 2.3, 4.1.7): the converter's header (Tools/ff8_fire_to_ff7.py TEX_HEADER, the
// game's expl_1.tex, as Tools/ff8fx_convert.py tex_write writes it; RUN s4_plan_runs/sheet_probe: byte-identical), 8-bit
// with the colour key set, N palette rows of 256 entries (B, G, R, A), the base row 0xff at 0xe0, so a quad's pal word
// is (0xff + row) << 6 (FUN_005d1ffb: row = (pal >> 6) - TEX[0xe0]). FFNx's load_tex_file reads exactly: the 0xec-byte
// header, palette_size x 4 bytes (0x58 = 256 x rows), then w x h index bytes.
//   tex_bytes(w, h, palettes [Uint8Array 1024 each], pixels Uint8Array w*h) -> Buffer
export const TEX_HEADER = 0xec, TEX_SIDE_MAX = 256, TEX_ROWS_MAX = 256;
const FIELDS = { 0x00: 1, 0x08: 1, 0x0c: 1, 0x10: 6, 0x14: 4, 0x18: 8, 0x1c: 4, 0x20: 8, 0x24: 8, 0x28: 0x20, 0x30: 1, 0x34: 0x100, 0x38: 8, 0x4c: 1,
                 0x50: 8, 0x58: 0x100, 0x5c: 0x100, 0x64: 8, 0x68: 1, 0xc4: 0xff, 0xc8: 4, 0xdc: 0x300, 0xe0: 0xff, 0xe4: 0x300 };
export const BASE_ROW = 0xff;
export function tex_bytes(w, h, palettes, pixels) {
  if (!(w >= 1 && h >= 1 && w <= TEX_SIDE_MAX && h <= TEX_SIDE_MAX)) throw new Error('a texture is 1-256 a side (' + w + ' x ' + h + ')');
  if (!palettes.length || palettes.length > TEX_ROWS_MAX) throw new Error('a texture has 1-256 palette rows (' + palettes.length + ')');
  if (pixels.length !== w * h) throw new Error('the texture\'s pixels are not w x h');
  const rows = palettes.length;
  const b = Buffer.alloc(TEX_HEADER + 1024 * rows + w * h);
  for (const [o, v] of Object.entries(FIELDS)) b.writeUInt32LE(v, Number(o));
  b.writeUInt32LE(w, 0x3c); b.writeUInt32LE(h, 0x40);
  b.writeUInt32LE(rows, 0x30); b.writeUInt32LE(256 * rows, 0x58); b.writeUInt32LE(BASE_ROW, 0xe0);
  palettes.forEach((p, r) => { if (p.length !== 1024) throw new Error('a palette row is 256 x 4 bytes'); Buffer.from(p.buffer, p.byteOffset, 1024).copy(b, TEX_HEADER + 1024 * r); });
  Buffer.from(pixels.buffer, pixels.byteOffset, pixels.length).copy(b, TEX_HEADER + 1024 * rows);
  return b;
}
// the pal word of a quad drawn with row r of a texture of this writer
export const pal_word = r => ((BASE_ROW + r) << 6) & 0xffff;
