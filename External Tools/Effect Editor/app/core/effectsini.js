// effectsini.js - FF7_SpellExt_Effects.ini split into its sections the way effect_file_parse walks it (a header line
// `[...]` starts a section; grammar.js's comment rule), for the editor's project (one effect = its script + its
// section's lines, no header: S1_PLAN 7) and the export (the region appended in memory: 8.4). Pure, latin-1 strings.
//   a section's lines run from the line after its header to its last line that is neither blank nor a comment; the
//   comment and blank lines after that belong to what comes before the next header (the next section's preamble)
import * as G from './shared/grammar.js';

export function split_lines(text) {
  const out = []; let pos = 0;
  while (pos < text.length) { const e = text.indexOf('\n', pos); if (e < 0) { out.push(text.slice(pos)); break; } out.push(text.slice(pos, e + 1)); pos = e + 1; }
  return out;
}
const body = raw => raw.replace(/\r?\n$/, '');
function kind(raw) {
  const b = body(raw), stop0 = G.comment_stop(b, 0, b.length), [s, e] = G.trim(b, 0, stop0);
  if (s === e) return stop0 < b.length ? 'comment' : 'blank';
  return b[s] === '[' ? 'header' : 'key';
}
// [{header (its text), number (an [effect N] / [sound N] number or null), what ('effect' | 'sound' | other), index (the
// header's line, 0-based), first, last (the section's lines, inclusive; last < first when none), text (those lines)}]
export function sections(text) {
  const L = split_lines(text), out = [];
  let cur = null;
  L.forEach((raw, i) => {
    const k = kind(raw);
    if (k === 'header') {
      const b = body(raw), [s, e] = G.trim(b, 0, G.comment_stop(b, 0, b.length));
      const h = b.slice(s, e), m = /^\[\s*(effect|sound)\s+(\S+?)\s*\]$/i.exec(h);
      let n = null;
      if (m) { const [ok, q, v] = G.parse_number(m[2], 0, m[2].length); if (ok && q === m[2].length) n = v; }
      cur = { header: h, what: m ? m[1].toLowerCase() : 'other', number: n, index: i, first: i + 1, last: i };
      out.push(cur);
    } else if (cur && k === 'key') cur.last = i;
  });
  for (const s of out) s.text = L.slice(s.first, s.last + 1).join('');
  return out;
}
export function effect_section(text, number) { return sections(text).find(s => s.what === 'effect' && s.number === number) || null; }
