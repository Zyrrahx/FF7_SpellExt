// history.js - undo and redo across all of a project's Documents (S1_PLAN 6). An entry is a list of {doc, splices} with
// the selection before and after; undo applies the inverses in reverse order, redo the splices again, so both give the
// exact bytes back (text.js). Typing coalesces into one entry per pause of 1 s or per line left; a drag is one entry
// from press to release (the caller commits once); 1,000 entries kept; `saved` is a position in the history.
import { inverse } from './text.js';

export class History {
  constructor(max) { this.max = max || 1000; this.done = []; this.undone = []; this.saved = 0; this.base = 0; }
  // record an entry already applied: parts [{doc, splices}]; `coalesce` a key (typing on one line) merges with the last
  push(label, parts, o) {
    const opt = o || {};
    parts = parts.filter(p => p.splices && p.splices.length);
    if (!parts.length) return null;
    const now = opt.now !== undefined ? opt.now : Date.now();
    const last = this.done[this.done.length - 1];
    if (opt.coalesce && last && last.coalesce === opt.coalesce && now - last.time < 1000 && this.position() !== this.saved) {
      for (const p of parts) { const q = last.parts.find(x => x.doc === p.doc); if (q) q.splices.push(...p.splices); else last.parts.push(p); }
      last.time = now; last.after = opt.after; return last;
    }
    const e = { label, parts, before: opt.before, after: opt.after, time: now, coalesce: opt.coalesce || null };
    this.done.push(e);
    this.undone.length = 0;
    if (this.done.length > this.max) { this.done.shift(); this.base++; if (this.saved < this.base) this.saved = -1; }
    return e;
  }
  position() { return this.base + this.done.length; }
  can_undo() { return this.done.length > 0; }
  can_redo() { return this.undone.length > 0; }
  undo() {
    const e = this.done.pop();
    if (!e) return null;
    for (const p of e.parts.slice().reverse()) for (const s of inverse(p.splices)) p.doc.apply(s);
    this.undone.push(e);
    return e;
  }
  redo() {
    const e = this.undone.pop();
    if (!e) return null;
    for (const p of e.parts) for (const s of p.splices) p.doc.apply(s);
    this.done.push(e);
    return e;
  }
  mark_saved() { this.saved = this.position(); }
  dirty() { return this.saved !== this.position(); }
  break_coalesce() { const last = this.done[this.done.length - 1]; if (last) last.coalesce = null; }
}
