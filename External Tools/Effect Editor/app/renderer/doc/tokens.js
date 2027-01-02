// tokens.js - the token model of one script line (S1_PLAN 2.2; RUN proto_doc.mjs on all 257 installed scripts): the
// line split the way the DLL's reader splits it (nfx_parse_loop, nfx_timeline_line; grammar.js is SpellExt Config's port
// of the DLL's is_space, trim, word_is, parse_number and the comment rule, copied byte for byte into doc/shared/).
// Tokens keep every byte: lead and trail whitespace, the comment and its column, case, aliases, hex, '+', key order and
// duplicate keys. join(tokenize(body)) === body for every line (the unit test and T-RT check it on every installed line).
//
//   kind  blank | comment | head | timeline
//   head:     toks  key, ws?, '=', ws?, value (a `file` value also as `parts`: names and key=value words)
//   timeline: toks  frame? ws cmd (ws arg)? (ws kv | ws word)*   ws tokens between them, exactly as written
import * as G from './shared/grammar.js';

export const HEAD_KEYS = ['folder', 'length', 'file'];
export const COMMANDS = ['sprite', 'model', 'hit', 'sound', 'stage', 'fill', 'flash', 'shake', 'actors', 'parts', 'map', 'move'];
export const RESERVED = ['fade', 'camera'];
const BOM = '\xef\xbb\xbf';

export function tokenize(body, first) {
  let lead = '';
  if (first && body.startsWith(BOM)) { lead = BOM; body = body.slice(3); }
  const stop0 = G.comment_stop(body, 0, body.length);
  const [start, stop] = G.trim(body, 0, stop0);
  const t = { kind: 'blank', bom: lead, pre: body.slice(0, start), toks: [], post: body.slice(stop), comment: stop0 < body.length ? body.slice(stop0) : '' };
  if (start === stop) { t.kind = stop0 < body.length ? 'comment' : 'blank'; return t; }
  let we = start;
  while (we < stop && !G.is_space(body[we]) && body[we] !== '=') we++;
  const head = HEAD_KEYS.find(h => G.word_is(body, start, we, h));
  if (head) {
    t.kind = 'head'; t.key = head;
    const eq = body.indexOf('=', start);
    if (eq < 0 || eq >= stop) { t.toks.push({ t: 'text', s: body.slice(start, stop) }); t.bad = true; return t; }
    const [ks, ke] = G.trim(body, start, eq), [vs, ve] = G.trim(body, eq + 1, stop);
    t.toks.push({ t: 'key', s: body.slice(ks, ke) });
    if (eq > ke) t.toks.push({ t: 'ws', s: body.slice(ke, eq) });
    t.toks.push({ t: 'eq', s: '=' });
    if (vs > eq + 1) t.toks.push({ t: 'ws', s: body.slice(eq + 1, vs) });
    t.toks.push({ t: 'value', s: body.slice(vs, ve) });
    return t;
  }
  t.kind = 'timeline';
  let p = start, first_word = true, cmd = null, arg_next = false;
  while (p < stop) {
    let q = p;
    while (q < stop && G.is_space(body[q])) q++;
    if (q > p) t.toks.push({ t: 'ws', s: body.slice(p, q) });
    if (q >= stop) break;
    let e = q;
    while (e < stop && !G.is_space(body[e])) e++;
    const w = body.slice(q, e);
    let kind;
    if (first_word && w[0] >= '0' && w[0] <= '9') kind = 'frame';
    else if (cmd === null) { kind = 'cmd'; cmd = w.toLowerCase(); arg_next = cmd === 'sprite' || cmd === 'model' || cmd === 'sound'; }
    else if (arg_next && w.indexOf('=') < 0) { kind = 'arg'; arg_next = false; }
    else { arg_next = false; kind = w.indexOf('=') > 0 ? 'kv' : 'word'; }
    t.toks.push({ t: kind, s: w });
    first_word = false;
    p = e;
  }
  t.cmd = cmd;
  return t;
}

export function join(t) { return t.bom + t.pre + t.toks.map(x => x.s).join('') + t.post; }

// the reader's classification of a whole text's lines: { lines: [tok], timeline: Set(doc line index) } (fade/camera
// lines are timeline lines the reader passes over: `ignored`)
export function classify(doc) {
  return doc.lines.map((l, i) => tokenize(l.body, i === 0));
}

// ---- a timeline line's parts ----
export function frame_of(t) {
  const f = t.toks.find(x => x.t === 'frame');
  if (!f) return null;
  const d = f.s.indexOf('-');
  const a = num(d < 0 ? f.s : f.s.slice(0, d)), b = d < 0 ? a : num(f.s.slice(d + 1));
  return { from: a, to: b, range: d >= 0, text: f.s };
}
export function arg_of(t) { const a = t.toks.find(x => x.t === 'arg'); return a ? a.s : null; }
// every key=value of the line in order: [{key (as written), lkey (lower), value, index (in toks)}]
export function kvs(t) {
  const out = [];
  t.toks.forEach((x, i) => { if (x.t === 'kv') { const eq = x.s.indexOf('='); out.push({ key: x.s.slice(0, eq), lkey: x.s.slice(0, eq).toLowerCase(), value: x.s.slice(eq + 1), index: i }); } });
  return out;
}
export function words(t) { return t.toks.filter(x => x.t === 'word').map(x => x.s.toLowerCase()); }

// the DLL's nfx_int: decimal or 0x hex (parse_number: 0x only with 3 chars or more), a leading + or -, the whole text
export function num(s) {
  if (s === undefined || s === null || s === '') return null;
  let i = 0, neg = false;
  if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; i = 1; }
  const [ok, q, v] = G.parse_number(s, i, s.length);
  if (!ok || q !== s.length) return null;
  return neg ? -v : v;
}

// the `file N = ...` value: names and key=value words with their whitespace (nfx_file_line reads space-separated words)
export function file_parts(value) {
  const out = [];
  let p = 0;
  while (p < value.length) {
    let q = p;
    while (q < value.length && G.is_space(value[q])) q++;
    if (q > p) out.push({ t: 'ws', s: value.slice(p, q) });
    if (q >= value.length) break;
    let e = q;
    while (e < value.length && !G.is_space(value[e])) e++;
    const w = value.slice(q, e);
    out.push({ t: w.indexOf('=') > 0 ? 'kv' : 'name', s: w });
    p = e;
  }
  return out;
}
// the file number written between `file` and '=' (the key token: "file 3", "FILE  12")
export function file_number(t) {
  if (t.kind !== 'head' || t.key !== 'file') return null;
  const k = t.toks[0].s;
  return num(k.slice(4).trim());
}
