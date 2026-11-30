// s.js - (S4) the .S (sprite sheet) writer (S4_PLAN 2.2): exactly the loader's layout (FUN_006a2e56, s4_plan_runs/decomp):
// '#', 0x20, 0, 0, then the page count (dword +4); per page a word 0, the quad count (word), and the quads (0x14 bytes:
// dword flags, shorts x y u v tpage pal w h). The loader has no bound against the file's length, so the writer is
// exact and every row of the tests reads it back. = Tools/ff8_fire_to_ff7.py s_write byte for byte (RUN: the probe).
//   s_bytes(pages [[{flags, x, y, u, v, tpage, pal, w, h}]]) -> Buffer
export const QUAD_MAX = 255, TPAGE0 = 0x2c, PAGES_MAX = 256, TEX_PAGES_MAX = 4;
export function s_bytes(pages) {
  if (!pages.length || pages.length > PAGES_MAX) throw new Error('a sheet has 1-256 pages (' + pages.length + ')');
  const n = pages.reduce((a, q) => a + 4 + 20 * q.length, 8), b = Buffer.alloc(n);
  b[0] = 0x23; b[1] = 0x20; b.writeUInt32LE(pages.length, 4);
  let p = 8;
  for (const qs of pages) {
    if (qs.length > 0xffff) throw new Error('too many quads on a page');
    b.writeUInt16LE(0, p); b.writeUInt16LE(qs.length, p + 2); p += 4;
    for (const q of qs) {
      if (!(q.w >= 1 && q.w <= QUAD_MAX && q.h >= 1 && q.h <= QUAD_MAX)) throw new Error('a quad is 1-255 texels a side (the draw takes w and h & 0xff)');
      b.writeInt32LE(q.flags, p);
      [q.x, q.y, q.u, q.v, q.tpage, q.pal, q.w, q.h].forEach((v, i) => b.writeInt16LE(v << 16 >> 16, p + 4 + 2 * i));
      p += 20;
    }
  }
  return b;
}
// the distinct tpage words in order of first appearance (the loader's listing, at most 4 kept)
export function tpages_in_order(pages) { const out = []; for (const qs of pages) for (const q of qs) if (!out.includes(q.tpage)) out.push(q.tpage); return out; }
