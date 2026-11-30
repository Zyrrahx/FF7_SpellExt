// bakeblock.js - (S4) the particle baker's marked block (S4_PLAN 4.4), shared by the page and the worker (pure, no imports):
// comments are `;` (readme line 32), kept byte for byte by the text model. A block whose text is not the last bake's
// (its FNV-1a hash, kept in the asset) was edited by hand: Re-bake refuses it.
export const begin_line = (id, seed) => '; ==== sxfx particles ' + id + ' seed=' + seed + ': BEGIN (the baker writes this block; Re-bake replaces it exactly) ====';
export const end_line = id => '; ==== sxfx particles ' + id + ': END ====';
export function block_lines(id, seed, lines) { return [begin_line(id, seed)].concat(lines, [end_line(id)]); }
// the block of `id` in a list of line bodies: {start, end (inclusive), body} | {broken} | null
export function find_block(bodies, id) {
  const b = [], e = [];
  bodies.forEach((l, i) => { if (l.startsWith('; ==== sxfx particles ' + id + ' seed=')) b.push(i); if (l === end_line(id)) e.push(i); });
  if (!b.length && !e.length) return null;
  if (b.length !== 1 || e.length !== 1 || e[0] < b[0]) return { broken: 'the block of ' + id + ' is not there exactly once with its BEGIN and END lines' };
  return { start: b[0], end: e[0], body: bodies.slice(b[0], e[0] + 1) };
}
export function fnv(lines) { let h = 0x811c9dc5; for (const l of lines) { for (let i = 0; i < l.length; i++) { h ^= l.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } h ^= 10; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }
