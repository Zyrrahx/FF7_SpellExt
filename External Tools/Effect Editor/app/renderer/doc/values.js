// values.js - a key's value text read and written the reader's way, for the forms (S1_PLAN 2.4). Ports of the DLL's
// nfx_int (spellext.c 13673), nfx_numbers, nfx_values (13708) and nfx_components (13732); the cut's lines 1017-1100.
// The JS grammar never decides validity: the verdict is always the wasm reader's. T-AGREE checks the two agree on
// what a value means; proto_doc.mjs (RUN) rewrote all 820,568 installed key values through these and the wasm read
// byte-identical items.
import * as G from './shared/grammar.js';

export function int(s) {                            // nfx_int: null, or the number
  let i = 0, neg = false;
  if (s.length && (s[0] === '-' || s[0] === '+')) { neg = s[0] === '-'; i = 1; }
  const [ok, q, v] = G.parse_number(s, i, s.length);
  if (!ok || q !== s.length || v > 0x7fffff) return null;
  return neg ? -v : v;
}
export function numbers(s, max) {                   // nfx_numbers: the list, or null
  const parts = s.split(',');
  if (parts.length > max) return null;
  const out = parts.map(int);
  return out.some(x => x === null) ? null : out;
}
export function values(s, max) {                    // nfx_values: {a, b}, or null
  const gt = s.indexOf('>');
  const a = numbers(gt < 0 ? s : s.slice(0, gt), max);
  if (!a) return null;
  if (gt < 0) return { a, b: a.slice() };
  const b = numbers(s.slice(gt + 1), max);
  return b && b.length === a.length ? { a, b } : null;
}
export function components(s, max) {                // nfx_components: {a, b}, or null
  const listed = values(s, max);
  if ((listed && listed.a.length === max) || max > 3) return listed;
  const parts = s.split(',');
  if (parts.length > max) return listed;
  const a = [], b = [];
  for (const p of parts) { const v = values(p, 1); if (!v) return listed; a.push(v.a[0]); b.push(v.b[0]); }
  return { a, b };
}

// the text a form writes: `a` when FROM = TO, `a>b` when not; per-component keys written in the list form when every
// component is given (turn=0,0,0>0,-3,0: the converter's form, and the reader tries the list form first)
export function write(v) {
  const same = v.a.every((x, i) => x === v.b[i]);
  return v.a.join(',') + (same ? '' : '>' + v.b.join(','));
}
// one component of a per-component key written alone ("0,0>360,0" style) when only that component ramps
export function write_components(v) {
  return v.a.map((x, i) => x === v.b[i] ? String(x) : x + '>' + v.b[i]).join(',');
}

// a key's value read and written by its own row (keys.js): a per-component key (turn, model scale, uv, model colour,
// actors turn: nfx_components, spellext.c 14465 / 14470 / 14491) by components, every other key by the list form
// (nfx_values) with the row's count (sprite scale 1-2 numbers: 14599). S1 review 1 M1/M2: reading every key as a
// 3-number list misread `turn=0,271>334,0`, `uv=70>126,0` and `scale=160,304>160,304`.
export function read_row(r, s) {
  return r && r.comp ? components(s, r.n) : values(s, r ? r.n : 1);
}
// the list form when a per-component key has all its components (the reader tries the list first and takes it at that
// count), else the per-component form (`70>126,0`), which the list form would misread
export function write_row(r, v) {
  return r && r.comp && v.a.length < r.n ? write_components(v) : write(v);
}
