// view.js - what the timeline shows of the text, never kept apart from it (S1_PLAN 5.1): rows (one per timeline line,
// in the script's order: the order matters to the DLL), tracks (runs of timeline lines between blank or comment
// lines, named by the comment right above), chains (consecutive lines of one object, each starting the frame after
// the last ended: the FF8 converter's segments), and fingerprints for the project's view state (mute, collapse).
import { tokenize, frame_of, arg_of, kvs } from './tokens.js';

// the reader's items by line: Map(line number -> {from, to, each, kind, cmd, noframe, item, index})
const KIND = { 1: 'sprite', 2: 'hit', 3: 'sound', 4: 'model', 5: 'stage', 6: 'fill', 7: 'shake', 8: 'actors', 9: 'move', 10: 'map', 11: 'parts' };
export function items_by_line(items) {
  const m = new Map();
  (items || []).forEach((it, index) => {
    if (!it[11]) return;                        // the reader's own default hit (line 0)
    let cmd = KIND[it[0]];
    if (it[0] === 6 && (it[1] & 4)) cmd = 'flash';
    m.set(it[11], { from: it[8], to: it[9], each: it[10], kind: it[0], cmd, noframe: (it[5] & 4) !== 0, item: it, index });
  });
  return m;
}

export function rows(doc) {
  const out = [];
  let track = null, pendingName = null, gap = true;
  doc.lines.forEach((l, i) => {
    const t = tokenize(l.body, i === 0);
    if (t.kind === 'comment') { pendingName = { index: i, text: t.comment.replace(/^[;#]+\s*/, '').trim() }; gap = true; return; }
    if (t.kind === 'blank') { pendingName = null; gap = true; return; }
    if (t.kind !== 'timeline') { gap = true; pendingName = null; return; }
    if (gap || !track) {
      track = { id: out.length ? out[out.length - 1].track.id + 1 : 0, name: pendingName ? pendingName.text : '', name_line: pendingName ? pendingName.index : -1, first: i };
      gap = false; pendingName = null;
    }
    out.push({ index: i, line: i + 1, t, track, cmd: t.cmd, frame: frame_of(t), arg: arg_of(t) });
  });
  return out;
}

// chains: consecutive rows of the same command, file, at, bone and constant keys, each starting the frame after the
// previous one ended (a view only)
export function chains(rowList, items) {
  const key = r => {
    const k = kvs(r.t).filter(x => !/[>]/.test(x.value) && x.lkey !== 'each').map(x => x.lkey + '=' + x.value).sort().join(' ');
    return r.cmd + ' ' + (r.arg || '') + ' ' + k;
  };
  const out = [];
  let cur = null;
  for (const r of rowList) {
    const it = items.get(r.line);
    if (!it) { cur = null; continue; }
    if (cur && cur.key === key(r) && cur.to + 1 === it.from && cur.track === r.track) { cur.rows.push(r); cur.to = it.to; continue; }
    cur = { key: key(r), rows: [r], from: it.from, to: it.to, track: r.track };
    out.push(cur);
  }
  return out;
}

// sha1-free fingerprint (FNV-1a of the text) plus its occurrence among equal lines
export function fingerprints(doc) {
  const seen = new Map();
  return doc.lines.map(l => {
    let h = 2166136261;
    for (let i = 0; i < l.body.length; i++) h = Math.imul(h ^ l.body.charCodeAt(i), 16777619) >>> 0;
    const k = h.toString(16);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return k + ':' + n;
  });
}
