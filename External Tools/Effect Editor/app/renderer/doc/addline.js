// addline.js - the Add line menu (S2_PLAN 10; the wish from S1 testing): one valid default line per kind, inserted at
// the playhead frame F as plain `F-G kind keys` (F for hit and sound) in the document's own line end, as ONE undo step
// (ops.insert_lines). Drawing kinds take F-G with G = min(F + 14, end - 1), end being the reader's last frame + 1 (the
// loop part included when the loop is on). An item that cannot make a valid line is greyed with its reason, never
// inserted broken. T-ADDLINE (tests/s2/run_addline.mjs) reads every inserted line back with the DLL's reader.
// Placement: after the last timeline line whose FIRST frame <= F (inside the selected line's track when one is
// selected), else before the first timeline line (of that track), else at the end.
import { tokenize } from './tokens.js';
import { rows } from './view.js';
import { insert_lines } from './ops.js';
import { LINES_MAX, PHYS_MAX, FRAME_MAX } from './keys.js';

export const KINDS = Object.freeze(['sprite', 'model', 'hit', 'sound', 'stage', 'fill', 'flash', 'shake', 'actors']);
export const LABELS = Object.freeze({ sprite: 'Sprite', model: 'Model', hit: 'Hit', sound: 'Sound...', stage: 'Stage', fill: 'Fill', flash: 'Flash', shake: 'Shake', actors: 'Actors' });
const LOOP_KINDS = ['sprite', 'model', 'sound'];
// the last frame + 1 a kind may use at F: a line starting in the cast stays in it; the loop part takes only LOOP_KINDS
function kind_end(kind, ctx) {
  const L = Number.isInteger(ctx.length) ? ctx.length : ctx.end;
  if (L >= ctx.end) return ctx.end;
  if (!LOOP_KINDS.includes(kind)) return L;
  return ctx.frame < L ? L : ctx.end;
}
export const HIT_NOTE = 'the reader\'s default hit at length/3 goes once a hit line exists';

// ctx: {frame (F), end (the reader's last frame + 1), length (the cast's length; with the loop on the frames from it on are
// the loop part, which draws only sprite, model and sound lines: the other kinds end at length - 1), files: [{i, model, second, morph}] (the reader's file list), selected (a doc
// line index or null), sound_id (the picked sound, for sound), last_sound (the script's last sound id), walls (walls(items):
// the actors hide/move/turn lines on the targets, which must end before the first hit)}
// the actors lines the first-hit rule holds (S1_PLAN 3.9; the app's `wall`): hide, move or turn with who= targets,
// opponents, others or all -> [{line, to}]
export function walls(items) {
  const out = [];
  for (const [line, it] of items || []) if (it.cmd === 'actors' && (it.item[1] & 0x31) !== 0 && [0, 3, 4, 5].includes(it.item[13])) out.push({ line, to: it.to });
  return out;
}
export function options(doc, ctx) {
  const c = ctx || {};
  const files = c.files || [];
  const tl = rows(doc).length;
  const out = [];
  for (const kind of KINDS) {
    let why = null;
    if (tl >= LINES_MAX) why = 'the script has ' + LINES_MAX + ' timeline lines (the reader\'s limit)';
    else if (doc.count >= PHYS_MAX) why = 'the script has ' + PHYS_MAX + ' lines (the reader\'s limit)';
    else if (!Number.isInteger(c.frame) || c.frame < 0) why = 'no playhead frame';
    else if (!Number.isInteger(c.end) || c.frame > c.end - 1 || c.frame > FRAME_MAX) why = 'the playhead is past the reader\'s last frame (' + (Number.isInteger(c.end) ? c.end - 1 : '?') + ')';
    else if (c.frame > kind_end(kind, c) - 1) why = 'the loop part (from frame ' + c.length + ') draws only sprite, model and sound lines';
    else if (kind === 'sprite' && !files.some(f => !f.model && f.second)) why = 'no sheet file line (file k = NAME.TIM SHEET.SPT): add a file line first: head form';
    else if (kind === 'model' && !files.some(f => f.model)) why = 'no .RSD file line (file k = NAME.RSD): add a file line first: head form';
    else if (kind === 'model' && !files.some(f => f.model && !f.morph)) why = 'every .RSD file line is a morph file (one vertex set a frame for all its lines): add such a line in the Text tab with its shape=, or add a plain .RSD file line first';
    else if (kind === 'hit') { const w = (c.walls || []).filter(x => x.to >= c.frame); if (w.length) why = 'a hit at frame ' + c.frame + ' would come before the end of line ' + w.slice(0, 3).map(x => x.line).join(', ') + (w.length > 3 ? ' (and ' + (w.length - 3) + ' more)' : '') + ' (actors hide/move/turn on the targets must end before the first hit): move the playhead past frame ' + Math.max(...w.map(x => x.to)); }
    out.push({ kind, label: LABELS[kind], ok: !why, why, note: kind === 'hit' ? HIT_NOTE : null });
  }
  return out;
}

// the line's body (no frame clash: G clipped to the end)
export function body(kind, ctx) {
  const F = ctx.frame, G = Math.max(F, Math.min(F + 14, kind_end(kind, ctx) - 1));
  const range = G > F ? F + '-' + G : String(F);
  const files = ctx.files || [];
  switch (kind) {
    case 'sprite': { const f = files.find(x => !x.model && x.second); return range + ' sprite ' + f.i + ' at=target bone=1 page=loop'; }
    case 'model': { const f = files.find(x => x.model && !x.morph); return range + ' model ' + f.i + ' at=target bone=1'; }
    case 'hit': return String(F) + ' hit';
    case 'sound': { const id = (typeof ctx.sound_id === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,22}$/.test(ctx.sound_id)) ? ctx.sound_id /* (S3) a handle name: a project clip */ : Number.isInteger(ctx.sound_id) ? ctx.sound_id : Number.isInteger(ctx.last_sound) ? ctx.last_sound : 9; return String(F) + ' sound ' + id + ' pan=targets'; }
    case 'stage': return range + ' stage dark=2048';
    case 'fill': return range + ' fill colour=64,64,64 blend=add';
    case 'flash': {
      const n = G - F + 1;
      let fin = 2, fout = 8;
      if (fin + fout > n) { fin = Math.min(2, Math.floor(n / 5)); fout = Math.max(0, Math.min(8, n - fin)); }
      return range + ' flash colour=255,255,255 in=' + fin + ' out=' + fout;
    }
    case 'shake': return range + ' shake x=8 period=2';
    case 'actors': return range + ' actors tint=255,64,64 amount=2048 who=targets';
  }
  throw new Error('no line kind ' + kind);
}

// where the line goes (a doc index to insert before)
export function place(doc, frame, selected) {
  const rs = rows(doc);
  let pool = rs;
  if (Number.isInteger(selected)) { const sr = rs.find(r => r.index === selected); if (sr) pool = rs.filter(r => r.track === sr.track); }
  if (!pool.length) return doc.count;
  let after = null;
  for (const r of pool) { const f = r.frame; if (f && f.from !== null && f.from <= frame) after = r; }
  if (after) return after.index + 1;
  return pool[0].index;
}

// insert the default line: {splices, index (the new line's doc index), body}; throws with the reason when greyed
export function add(doc, kind, ctx) {
  const o = options(doc, ctx).find(x => x.kind === kind);
  if (!o) throw new Error('no line kind ' + kind);
  if (!o.ok) throw new Error(o.why);
  const b = body(kind, ctx);
  const at = place(doc, ctx.frame, ctx.selected);
  const sp = insert_lines(doc, at, [b]);
  return { splices: sp, index: at, body: b };
}
// the script's last sound id (the picker's preselection)
export function last_sound(doc) {
  let id = null;
  doc.lines.forEach((l, i) => { const t = tokenize(l.body, i === 0); if (t.kind === 'timeline' && String(t.cmd).toLowerCase() === 'sound') { const a = t.toks.find(x => x.t === 'arg'); if (a && /^\d+$/.test(a.s)) id = Number(a.s); } });
  return id;
}
