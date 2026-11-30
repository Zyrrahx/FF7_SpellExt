// text.js - the editor's one source of truth (S1_PLAN 2.1): a text the DLL reads, held as raw physical lines, each with
// its own end ('\r\n', '\n', or '' on the last). Bytes are latin-1 (one char per byte). An untouched Doc serializes to
// the same bytes; every edit is a list of line splices (at, removed lines, added lines) whose inverse is the splice
// with the two lists swapped, so undo gives back the exact bytes. Pure: no DOM, no Node (the page, the worker and the
// tests use it as it is).
//
// Line numbers: Doc line i (0-based) is the reader's line i + 1 (spellext.c nfx_parse_loop counts '\n'-ended lines; a
// text that ends with '\n' has no extra line after it).

export class EncodeRefused extends Error { constructor(m) { super(m); this.name = 'EncodeRefused'; } }

// a character above 255 cannot be a byte of the file (document.js encodeLatin1's rule, its wording shortened)
export function check_latin1(s) {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 0xff)
    throw new EncodeRefused("the character '" + s[i] + "' at position " + i + " is not latin-1: the DLL reads one byte a character");
  return s;
}
export function to_bytes(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; }
export function from_bytes(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return s;
}

export function split_raw(text) {
  const out = [];
  let pos = 0;
  while (pos < text.length) {
    const e = text.indexOf('\n', pos);
    if (e < 0) { out.push(text.slice(pos)); break; }
    out.push(text.slice(pos, e + 1));
    pos = e + 1;
  }
  return out.map(raw => raw.endsWith('\r\n') ? { body: raw.slice(0, -2), nl: '\r\n' } : raw.endsWith('\n') ? { body: raw.slice(0, -1), nl: '\n' } : { body: raw, nl: '' });
}

let doc_serial = 0;
export class Doc {
  constructor(text, name) {
    this.id = ++doc_serial;
    this.name = name || '';
    this.lines = split_raw(check_latin1(text || ''));
    this.version = 0;                   // bumped by every applied splice (the worker's cache key)
  }
  text() { let s = ''; for (const l of this.lines) s += l.body + l.nl; return s; }
  bytes() { return to_bytes(this.text()); }
  get count() { return this.lines.length; }
  body(i) { return this.lines[i] ? this.lines[i].body : ''; }
  // the end new lines take: the Doc's dominant one ('\r\n' when there is none yet: the effects file's)
  newline() {
    let crlf = 0, lf = 0;
    for (const l of this.lines) { if (l.nl === '\r\n') crlf++; else if (l.nl === '\n') lf++; }
    return lf > crlf ? '\n' : '\r\n';
  }
  // apply one splice {at, removed:[{body,nl}], added:[{body,nl}]}; it must match what is there
  apply(p) {
    const cur = this.lines.slice(p.at, p.at + p.removed.length);
    if (cur.length !== p.removed.length || cur.some((l, i) => l.body !== p.removed[i].body || l.nl !== p.removed[i].nl))
      throw new Error('a stale edit: line ' + (p.at + 1) + ' is not what the edit was made against');
    for (const l of p.added) check_latin1(l.body);
    this.lines.splice(p.at, p.removed.length, ...p.added.map(l => ({ body: l.body, nl: l.nl })));
    this.version++;
  }
  // ---- splice builders (each returns the splice list; nothing is applied) ----
  // line i's body replaced (its end kept)
  replace(i, body) {
    const l = this.lines[i];
    if (!l) throw new Error('no line ' + (i + 1));
    if (l.body === body) return [];
    return [{ at: i, removed: [copy(l)], added: [{ body, nl: l.nl }] }];
  }
  // whole lines inserted before line i (i = count: at the end); each takes the dominant end; at the end of a text whose
  // last line has no end, that line gets one and the last new line has none (the file keeps "no end at the end")
  insert(i, bodies) {
    if (!bodies.length) return [];
    const nl = this.newline();
    if (i < this.lines.length || !this.lines.length) return [{ at: i, removed: [], added: bodies.map(b => ({ body: b, nl })) }];
    const last = this.lines[this.lines.length - 1];
    if (last.nl) return [{ at: i, removed: [], added: bodies.map(b => ({ body: b, nl })) }];
    const added = [{ body: last.body, nl }].concat(bodies.map((b, k) => ({ body: b, nl: k === bodies.length - 1 ? '' : nl })));
    return [{ at: i - 1, removed: [copy(last)], added }];
  }
  // lines [i, i + n) removed; removing the last line(s) moves "no end" onto the new last line when the removed last had none
  remove(i, n) {
    if (n <= 0) return [];
    const removed = this.lines.slice(i, i + n).map(copy);
    if (i + n < this.lines.length || i === 0 || removed[removed.length - 1].nl) return [{ at: i, removed, added: [] }];
    const prev = this.lines[i - 1];
    return [{ at: i - 1, removed: [copy(prev)].concat(removed), added: [{ body: prev.body, nl: '' }] }];
  }
  // the whole text as the text pane shows it (bodies joined by '\n', one more '\n' when the last line has an end) back
  // into the Doc: unchanged lines keep their raw ends, changed and new ones take the dominant end (S1_PLAN 2.3)
  from_pane(shown) {
    check_latin1(shown);
    const parts = shown.split('\n');
    let lastNl = false;
    if (parts.length > 1 && parts[parts.length - 1] === '') { parts.pop(); lastNl = true; }
    if (shown === '') parts.length = 0;
    const old = this.lines;
    // the new line j has an end unless it is the last and the shown text does not end with '\n'
    const ends = j => j < parts.length - 1 || lastNl;
    const same = (i, j) => old[i].body === parts[j] && !!old[i].nl === ends(j);
    let a = 0;
    while (a < old.length && a < parts.length && same(a, a)) a++;
    let b = 0;
    while (b < old.length - a && b < parts.length - a && same(old.length - 1 - b, parts.length - 1 - b)) b++;
    const removed = old.slice(a, old.length - b).map(copy);
    const nl = this.newline();
    const added = parts.slice(a, parts.length - b).map((body, k) => ({ body, nl: ends(a + k) ? nl : '' }));
    if (!removed.length && !added.length) return [];
    return [{ at: a, removed, added }];
  }
  pane() { return this.lines.map(l => l.body).join('\n') + (this.lines.length && this.lines[this.lines.length - 1].nl ? '\n' : ''); }
}
const copy = l => ({ body: l.body, nl: l.nl });

// the inverse of a splice list (applied in reverse order)
export function inverse(list) { return list.slice().reverse().map(p => ({ at: p.at, removed: p.added.map(copy), added: p.removed.map(copy) })); }
// apply a splice list made against the Doc as it is: each later splice's `at` is in the text as the earlier ones left it
export function apply_all(doc, list) { for (const p of list) doc.apply(p); }
// build splices for several line replacements at once (indices in the Doc as it is now), in one list
export function replace_many(doc, map) {
  const out = [];
  for (const i of [...map.keys()].sort((x, y) => x - y)) out.push(...doc.replace(i, map.get(i)));
  return out;
}
