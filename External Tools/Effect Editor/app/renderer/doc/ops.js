// ops.js - every edit the editor makes, as token replacements on the script's or the section's lines (S1_PLAN 2.3, 5.2,
// 5.4). Each op APPLIES its splices to the Doc and returns them (the history keeps the list and undoes it with
// text.js inverse). Rules:
//   - a changed value replaces only that key=value's value, the key's spelling kept (color= stays color=);
//   - a duplicate key is edited at its LAST occurrence (the reader takes the last: every key handler overwrites);
//   - a new key goes after the line's last key or word, one space before it, before the trail and the comment;
//   - a removed key takes its leading whitespace with it (every occurrence: an earlier one would count again);
//   - columns: when a token grows or shrinks and the spaces after it are more than one, they are adjusted so the
//     next token (or the comment) keeps its column (at least one space);
//   - a line with no frame gets a frame token only when it is moved or stretched;
//   - removing or inserting `file k` renumbers the later file lines and every sprite N, model N and tex= naming them.
import { tokenize, join, frame_of, kvs, num, file_parts, file_number } from './tokens.js';
import { spellings, drawing, one_frame, FRAME_MAX, row } from './keys.js';
import * as V from './values.js';

const isSpaces = s => /^ +$/.test(s);

// the line's tokens rebuilt after toks[idx] became `s`; the spaces after it keep the next column
function put(t, idx, s) {
  const old = t.toks[idx].s;
  t.toks[idx] = Object.assign({}, t.toks[idx], { s });
  keep_column(t, idx, s.length - old.length);
}
function keep_column(t, idx, delta) {
  if (!delta) return;
  const next = t.toks[idx + 1];
  if (next && next.t === 'ws' && next.s.length > 1 && isSpaces(next.s)) {
    next.s = ' '.repeat(Math.max(1, next.s.length - delta));
  } else if (!next && t.comment) {                   // the last token: the spaces before the comment
    const m = /^( +)/.exec(t.post);
    if (m && m[1].length > 1) t.post = ' '.repeat(Math.max(1, m[1].length - delta)) + t.post.slice(m[1].length);
  }
}
const lastWordIdx = t => { for (let i = t.toks.length - 1; i >= 0; i--) if (t.toks[i].t !== 'ws') return i; return -1; };

export function edit_line(doc, i, fn) {
  const t = tokenize(doc.body(i), i === 0);
  if (fn(t) === false) return [];
  const sp = doc.replace(i, join(t));
  for (const p of sp) doc.apply(p);
  return sp;
}

// ---- frames ----
export function frame_text(cmd, from, to, was_range) {
  if (one_frame(cmd) || (from === to && !was_range)) return String(from);
  return from + '-' + to;
}
// set line i's frames; `eff` the line's effective {from, to} when it has no frame token (from the reader's item)
export function set_frame(doc, i, from, to) {
  return edit_line(doc, i, t => {
    if (t.kind !== 'timeline') return false;
    from = Math.max(0, Math.min(FRAME_MAX, from)); to = Math.max(from, Math.min(FRAME_MAX, to));
    const fi = t.toks.findIndex(x => x.t === 'frame');
    if (fi >= 0) { const f = frame_of(t); put(t, fi, frame_text(t.cmd, from, to, f.range)); return; }
    t.toks.unshift({ t: 'frame', s: frame_text(t.cmd, from, to, !one_frame(t.cmd) && from !== to) }, { t: 'ws', s: ' ' });
  });
}

// the frame token removed (the line then plays the whole effect: a hit at a third of the length, a sound at 0)
export function clear_frame(doc, i) {
  return edit_line(doc, i, t => {
    const fi = t.toks.findIndex(x => x.t === 'frame');
    if (fi < 0) return false;
    t.toks.splice(fi, t.toks[fi + 1] && t.toks[fi + 1].t === 'ws' ? 2 : 1);
  });
}
// a file line's value replaced (its `file N =` and spacing kept)
export function set_file_value(doc, i, value) {
  return edit_line(doc, i, t => { const v = t.toks.findIndex(x => x.t === 'value'); if (t.kind !== 'head' || v < 0 || t.toks[v].s === value) return false; put(t, v, value); });
}

// ---- keys of a timeline line ----
export function key_at(t, cmd, key) {        // the LAST occurrence of any spelling of key, or null
  const names = spellings(cmd, key);
  const list = kvs(t).filter(k => names.includes(k.lkey));
  return list.length ? list[list.length - 1] : null;
}
export function set_key(doc, i, key, value) {
  return edit_line(doc, i, t => {
    if (t.kind !== 'timeline') return false;
    const k = key_at(t, t.cmd, key);
    if (k) { if (k.value === value) return false; put(t, k.index, k.key + '=' + value); return; }
    const at = lastWordIdx(t) + 1;
    t.toks.splice(at, 0, { t: 'ws', s: ' ' }, { t: 'kv', s: key + '=' + value });
  });
}
export function remove_key(doc, i, key) {
  return edit_line(doc, i, t => {
    if (t.kind !== 'timeline') return false;
    const names = spellings(t.cmd, key);
    let any = false;
    for (let j = t.toks.length - 1; j >= 0; j--) {
      const x = t.toks[j];
      if (x.t !== 'kv' || !names.includes(x.s.slice(0, x.s.indexOf('=')).toLowerCase())) continue;
      const lead = j > 0 && t.toks[j - 1].t === 'ws' ? 1 : 0;
      t.toks.splice(j - lead, 1 + lead);
      j -= lead;
      any = true;
    }
    return any ? undefined : false;
  });
}
// the bare words of an actors line (hide, move, turn)
export function set_word(doc, i, word, on) {
  return edit_line(doc, i, t => {
    if (t.kind !== 'timeline') return false;
    const j = t.toks.findIndex(x => x.t === 'word' && x.s.toLowerCase() === word);
    if (on && j >= 0) return false;
    if (!on && j < 0) return false;
    if (on) { const at = t.toks.findIndex(x => x.t === 'cmd') + 1; t.toks.splice(at, 0, { t: 'ws', s: ' ' }, { t: 'word', s: word }); return; }
    const lead = j > 0 && t.toks[j - 1].t === 'ws' ? 1 : 0;
    t.toks.splice(j - lead, 1 + lead);
  });
}
export function set_arg(doc, i, arg) {
  return edit_line(doc, i, t => {
    const j = t.toks.findIndex(x => x.t === 'arg');
    if (j >= 0) { if (t.toks[j].s === String(arg)) return false; put(t, j, String(arg)); return; }
    const c = t.toks.findIndex(x => x.t === 'cmd');
    if (c < 0) return false;
    t.toks.splice(c + 1, 0, { t: 'ws', s: ' ' }, { t: 'arg', s: String(arg) });
  });
}

// ---- the head ----
export function head_line(doc, key) {        // the doc index of the LAST head line of `key`, or -1
  let at = -1;
  doc.lines.forEach((l, i) => { const t = tokenize(l.body, i === 0); if (t.kind === 'head' && t.key === key) at = i; });
  return at;
}
export function first_body_line(doc) {        // where a new head line goes: before the first head or timeline line
  for (let i = 0; i < doc.count; i++) { const t = tokenize(doc.body(i), i === 0); if (t.kind === 'head' || t.kind === 'timeline') return i; }
  return doc.count;
}
export function set_head(doc, key, value) {
  const i = head_line(doc, key);
  if (i >= 0) return edit_line(doc, i, t => { const v = t.toks.findIndex(x => x.t === 'value'); if (v < 0 || t.toks[v].s === value) return false; put(t, v, value); });
  const at = key === 'folder' ? first_body_line(doc) : Math.max(head_line(doc, 'folder') + 1, first_body_line(doc));
  const sp = doc.insert(at, [key + ' = ' + value]);
  for (const p of sp) doc.apply(p);
  return sp;
}
export const length_of = doc => { const i = head_line(doc, 'length'); if (i < 0) return null; const t = tokenize(doc.body(i), i === 0); const v = t.toks.find(x => x.t === 'value'); return v ? num(v.s) : null; };

// ---- several lines at once (each its own token edit; one history entry) ----
// items: the reader's items by line (line number = doc index + 1): {from, to, each, kind, noframe}
export function move(doc, idxs, d, items) {
  const out = [];
  for (const i of idxs) {
    const it = items.get(i + 1);
    if (!it) continue;
    out.push(...set_frame(doc, i, it.from + d, it.to + d));
  }
  return out;
}
export function stretch(doc, i, edge, d, items) {
  const it = items.get(i + 1);
  if (!it || one_frame(it.cmd)) return [];
  let a = it.from, b = it.to;
  if (edge === 'first') a = Math.min(b, a + d); else b = Math.max(a, b + d);
  return set_frame(doc, i, a, b);
}
// retime by k about anchor A: [FIRST, LAST] -> [round(A + (FIRST - A)k), round(A + (LAST + 1 - A)k) - 1] (half-open: a chain
// stays contiguous); a one-frame line -> round(A + (F - A)k); each=K -> round(Kk) within 0-60; a vanishing span keeps one frame
export function retime_span(from, to, k, A, one) {
  if (one) { const f = Math.round(A + (from - A) * k); return [f, f, false]; }
  const a = Math.round(A + (from - A) * k);
  let b = Math.round(A + (to + 1 - A) * k) - 1, kept = false;
  if (b < a) { b = a; kept = true; }
  return [a, b, kept];
}
export function retime(doc, idxs, k, A, items) {
  const out = [], kept = [];
  for (const i of idxs) {
    const it = items.get(i + 1);
    if (!it) continue;
    const [a, b, vanished] = retime_span(it.from, it.to, k, A, one_frame(it.cmd));
    if (vanished) kept.push(i + 1);
    out.push(...set_frame(doc, i, a, b));
    if (it.each) out.push(...set_key(doc, i, 'each', String(Math.max(0, Math.min(60, Math.round(it.each * k))))));
  }
  return { splices: out, kept };
}
export function duplicate(doc, idxs) {
  const out = [];
  for (const i of idxs.slice().sort((a, b) => b - a)) { const sp = doc.insert(i + 1, [doc.body(i)]); for (const p of sp) doc.apply(p); out.push(...sp); }
  return out;
}
export function remove_lines(doc, idxs) {
  const out = [];
  for (const i of [...new Set(idxs)].sort((a, b) => b - a)) { const sp = doc.remove(i, 1); for (const p of sp) doc.apply(p); out.push(...sp); }
  return out;
}
export function insert_lines(doc, at, bodies) { const sp = doc.insert(at, bodies); for (const p of sp) doc.apply(p); return sp; }
// line i moved to before line j (j in the text as it is before the move)
export function reorder(doc, i, j) {
  if (j === i || j === i + 1) return [];
  const body = doc.body(i);
  const out = remove_lines(doc, [i]);
  out.push(...insert_lines(doc, j > i ? j - 1 : j, [body]));
  return out;
}

// ---- files and their renumbering ----
export function file_lines(doc) {             // [{index (doc line), n (its number)}] in order
  const out = [];
  doc.lines.forEach((l, i) => { const t = tokenize(l.body, i === 0); if (t.kind === 'head' && t.key === 'file') out.push({ index: i, n: file_number(t) }); });
  return out;
}
function renumber_file_key(t, map) {
  const k = t.toks[0].s, m = /^(file\s*)(\S+)(.*)$/i.exec(k);
  if (!m) return;
  const n = num(m[2]);
  if (n !== null && map(n) !== n) t.toks[0] = { t: 'key', s: m[1] + String(map(n)) + m[3] };
  const v = t.toks.findIndex(x => x.t === 'value');
  if (v < 0) return;
  const parts = file_parts(t.toks[v].s);
  let changed = false;
  for (const p of parts) if (p.t === 'kv' && /^tex=/i.test(p.s)) {
    const list = p.s.slice(4).split(',').map(s => { const x = num(s); return x === null ? s : String(map(x)); });
    const ns = p.s.slice(0, 4) + list.join(',');
    if (ns !== p.s) { p.s = ns; changed = true; }
  }
  if (changed) t.toks[v] = { t: 'value', s: parts.map(p => p.s).join('') };
}
export function renumber(doc, map) {
  const out = [];
  for (let i = 0; i < doc.count; i++) out.push(...edit_line(doc, i, t => {
    if (t.kind === 'head' && t.key === 'file') { const before = join(t); renumber_file_key(t, map); return join(t) === before ? false : undefined; }
    if (t.kind !== 'timeline' || !['sprite', 'model'].includes(t.cmd)) return false;
    const a = t.toks.findIndex(x => x.t === 'arg');
    if (a < 0) return false;
    const n = num(t.toks[a].s);
    if (n === null || map(n) === n) return false;
    put(t, a, String(map(n)));
  }));
  return out;
}
// the doc line numbers (1-based) that name file k: sprite k / model k lines and the OTHER file lines whose tex= list holds k
export function file_users(doc, k) {
  const out = [];
  for (let i = 0; i < doc.count; i++) {
    const t = tokenize(doc.body(i), i === 0);
    if (t.kind === 'head' && t.key === 'file') {
      if (file_number(t) === k) continue;            // (S2, S1 review 2 n4) a file line's own tex= naming itself is no use by another line
      const v = t.toks.find(x => x.t === 'value');
      if (v && file_parts(v.s).some(p => p.t === 'kv' && /^tex=/i.test(p.s) && p.s.slice(4).split(',').some(x => num(x) === k))) out.push(i + 1);
    } else if (t.kind === 'timeline' && ['sprite', 'model'].includes(t.cmd)) {
      const a = t.toks.find(x => x.t === 'arg');
      if (a && num(a.s) === k) out.push(i + 1);
    }
  }
  return out;
}
// file k removed (its line, then every later number - 1). Refused while any line still names file k (S1 review 1 M3):
// after the renumbering those lines would name the NEXT file, which the reader accepts whenever the kinds match
export function file_remove(doc, k) {
  const fl = file_lines(doc).find(f => f.n === k);
  if (!fl) return [];
  const users = file_users(doc, k);
  if (users.length) throw new Error('file ' + k + ' is used by line(s) ' + users.join(', ') + ': delete them or point them at another file first');
  const out = remove_lines(doc, [fl.index]);
  out.push(...renumber(doc, n => (n > k ? n - 1 : n)));
  return out;
}
// a new file line `file k = VALUE` (later ones + 1), placed after file k - 1's line (or where a head line goes)
export function file_insert(doc, k, value) {
  const out = renumber(doc, n => (n >= k ? n + 1 : n));
  const fls = file_lines(doc), prev = fls.filter(f => f.n < k).pop();
  const at = prev ? prev.index + 1 : (fls.length ? fls[0].index : Math.max(head_line(doc, 'length') + 1, first_body_line(doc)));
  out.push(...insert_lines(doc, at, ['file ' + k + ' = ' + value]));
  return out;
}

// ---- the effect's section (no header line; key = value lines as effect_file_parse reads them) ----
import * as G from './shared/grammar.js';
export function section_lines(sdoc) {         // [{index, key (lower), value, vs, ve}] of the key lines
  const out = [];
  sdoc.lines.forEach((l, i) => {
    const b = l.body, stop0 = G.comment_stop(b, 0, b.length), [s, e] = G.trim(b, 0, stop0);
    if (s === e || b[s] === '[') return;
    const [ks, ke, vs, ve, eq] = G.split_key(b, s, e);
    if (!eq) return;
    out.push({ index: i, key: b.slice(ks, ke).toLowerCase(), value: b.slice(vs, ve), vs, ve });
  });
  return out;
}
export function section_get(sdoc, key) { const l = section_lines(sdoc).filter(x => x.key === key).pop(); return l ? l.value : null; }
export function section_set(sdoc, key, value) {
  const l = section_lines(sdoc).filter(x => x.key === key).pop();
  if (l) {
    const b = sdoc.body(l.index);
    let nb = b.slice(0, l.vs) + value + b.slice(l.ve);
    // the comment's column kept, as on a script line
    const delta = value.length - (l.ve - l.vs), m = /^( +)(?=[;#])/.exec(b.slice(l.ve));
    if (delta && m && m[1].length > 1) nb = b.slice(0, l.vs) + value + ' '.repeat(Math.max(1, m[1].length - delta)) + b.slice(l.ve + m[1].length);
    const sp = sdoc.replace(l.index, nb); for (const p of sp) sdoc.apply(p); return sp;
  }
  // a new key line after the last key line, aligned on the others' '=' when they align
  const keys = section_lines(sdoc);
  const last = keys.length ? keys[keys.length - 1].index + 1 : sdoc.count;
  const eqcol = keys.length ? sdoc.body(keys[keys.length - 1].index).indexOf('=') : -1;
  const pad = eqcol > key.length ? ' '.repeat(eqcol - key.length) : ' ';
  return insert_lines(sdoc, last, [key + pad + '= ' + value]);
}
export function section_remove(sdoc, key) {
  return remove_lines(sdoc, section_lines(sdoc).filter(x => x.key === key).map(x => x.index));
}

// ---- the curve tool (S1_PLAN 5.4; the plan's one interpretive choice): one line into N eased segments ----
export const EASES = {
  'in': x => x * x, 'out': x => 1 - (1 - x) * (1 - x), 'in-out': x => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)), linear: x => x,
};
// the line's ramping keys (FROM != TO) as {key, v} and the segments' bodies; nothing is written here
export function ease_bodies(doc, i, it, n, curve) {
  const t = tokenize(doc.body(i), i === 0);
  const f = (typeof curve === 'function') ? curve : EASES[curve] || EASES.linear;
  const span = it.to - it.from + 1;
  n = Math.max(2, Math.min(16, n, span));
  // each key read by its own row (S1 review 1 M1): turn, model scale and uv per component, the rest as the row's list
  const ramps = kvs(t).map(k => { const r = row(t.cmd, k.lkey); return { k, r, v: V.read_row(r, k.value) }; })
    .filter(x => x.v && x.v.a.some((a, j) => a !== x.v.b[j]));
  // keep the last occurrence of each key only
  const seen = new Set(), keep = [];
  for (let j = ramps.length - 1; j >= 0; j--) { if (seen.has(ramps[j].k.lkey)) continue; seen.add(ramps[j].k.lkey); keep.unshift(ramps[j]); }
  // (0.6.0) at=path without an along= key ramps 0>100 over its own line (the reader's default): each segment must carry its own share, so it is written out
  const kvl = kvs(t), has_path = kvl.some(k => k.lkey === 'at' && k.value === 'path'), has_along = kvl.some(k => k.lkey === 'along');
  const add_along = has_path && !has_along && row(t.cmd, 'along') ? { r: row(t.cmd, 'along'), v: { a: [0], b: [100] } } : null;
  const out = [];
  for (let s = 0; s < n; s++) {
    const a = it.from + Math.round(span * s / n), b = it.from + Math.round(span * (s + 1) / n) - 1;
    const u0 = (a - it.from) / Math.max(1, span - 1), u1 = (b - it.from) / Math.max(1, span - 1);
    const seg = tokenize(doc.body(i), i === 0);
    const fi = seg.toks.findIndex(x => x.t === 'frame');
    const ftxt = a + '-' + b;
    if (fi >= 0) seg.toks[fi] = { t: 'frame', s: ftxt }; else seg.toks.unshift({ t: 'frame', s: ftxt }, { t: 'ws', s: ' ' });
    for (const r of keep) {
      const at = (u) => r.v.a.map((x, j) => Math.round(x + (r.v.b[j] - x) * f(u)));
      const v = { a: at(u0), b: at(u1) };
      const j = r.k.index + (fi >= 0 ? 0 : 2);         // the same body re-tokenized: the same index (+2 for an added frame)
      seg.toks[j] = { t: 'kv', s: r.k.key + '=' + V.write_row(r.r, v) };
    }
    if (add_along) {
      const at = (u) => add_along.v.a.map((x, j) => Math.round(x + (add_along.v.b[j] - x) * f(u)));
      seg.toks.push({ t: 'ws', s: ' ' }, { t: 'kv', s: 'along=' + V.write_row(add_along.r, { a: at(u0), b: at(u1) }) });
    }
    out.push(join(seg));
  }
  return out;
}
export function ease(doc, i, it, n, curve) {
  const bodies = ease_bodies(doc, i, it, n, curve);
  const out = doc.replace(i, bodies[0]);
  for (const p of out) doc.apply(p);
  out.push(...insert_lines(doc, i + 1, bodies.slice(1)));
  return out;
}
