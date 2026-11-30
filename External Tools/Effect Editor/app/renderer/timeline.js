// timeline.js - the editor's timeline on a canvas (S1_PLAN 5): one row per timeline line in the script's order (never
// sorted: the order matters to the DLL), tracks (blocks of the text, collapsible), bars that move (drag the body) and
// stretch (drag an edge), hits and sounds as ticks, each= ghosts for targets 2..N, the reader's own hit dashed, the
// length handle on the ruler, the loop zones (cast, intro, loop) with draggable edges, a budget strip (sprites of 128,
// models of 256, fills of 16 a frame), refusals red and notes amber, the actors' first-hit wall, and the selected
// row's ramp lanes (the per-frame value the DLL computes: nfx_lerp, truncated toward zero) with FROM and TO handles.
// Virtual scrolling: only the rows in view are drawn. A drag shows the moving bar only; the host edits the text on the drop.
import { kvs } from './doc/tokens.js';
import * as V from './doc/values.js';
import { row as keyrow } from './doc/keys.js';
import { lerp } from './fxparts.js';

const COL = { sprite: '#d9a441', model: '#7fb2ff', hit: '#ef6b6b', sound: '#6fcf8a', stage: '#a58cd9', fill: '#d98cc4', flash: '#f0e080', shake: '#8cd9c8', actors: '#c8a080' };
const GUT = 170, RULER = 20, BUDGET = 10, ROW = 15, TRACK = 15, LANE = 36;
const RAMPKEYS = ['x', 'y', 'z', 'depth', 'scale', 'rot', 'rotation', 'colour', 'color', 'page', 'palette', 'fade', 'turn', 'uv', 'shape', 'alpha', 'dark', 'tint', 'amount'];

export class Timeline {
  constructor(canvas, host) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.h = host;
    this.d = { rows: [], items: new Map(), problems: new Map(), length: 1, end: 1, loop: null, budget: [], targets: 1, sel: new Set(), play: 0, editable: false, collapsed: new Set(), muted: new Set(), firstHit: -1, frameTicks: [] };
    this.scroll = 0; this.zoom = 1; this.pan = 0; this.drag = null; this.layout = [];
    canvas.addEventListener('mousedown', e => this.down(e));
    window.addEventListener('mousemove', e => this.move(e));
    window.addEventListener('mouseup', e => this.up(e));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('mousemove', e => this.hover(e));
  }
  set(d) { Object.assign(this.d, d); this.draw(); }
  span() { return Math.max(this.d.length, this.d.end, 10) + 4; }
  ppf() { return (this.c.width - GUT - 10) / this.span() * this.zoom; }
  x(f) { return GUT + (f - this.pan) * this.ppf(); }
  f(x) { return (x - GUT) / this.ppf() + this.pan; }
  wheel(e) {
    e.preventDefault();
    if (e.ctrlKey) { const f0 = this.f(e.offsetX); this.zoom = Math.max(1, Math.min(40, this.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); this.pan = Math.max(0, f0 - (e.offsetX - GUT) / this.ppf()); }
    else if (e.shiftKey) this.pan = Math.max(0, this.pan + Math.sign(e.deltaY) * 10 / this.zoom);
    else this.scroll = Math.max(0, this.scroll + Math.sign(e.deltaY) * ROW * 3);
    this.draw();
  }
  ramps(r) {
    const out = [];
    const seen = new Map();
    for (const k of kvs(r.t)) {
      if (!RAMPKEYS.includes(k.lkey)) continue;
      // the key read by its own row (S1 review 1 M2): sprite scale is W,H (list), model uv U,V, turn per component
      const row = keyrow(r.t.cmd, k.lkey);
      const v = V.read_row(row, k.value);
      if (!v || v.a.every((a, i) => a === v.b[i])) continue;
      seen.set(k.lkey, { key: k.key, lkey: k.lkey, v, row });
    }
    for (const x of seen.values()) x.v.a.forEach((a, j) => { if (a !== x.v.b[j]) out.push({ key: x.key, lkey: x.lkey, comp: j, n: x.v.a.length, a, b: x.v.b[j], v: x.v, row: x.row }); });
    return out;
  }
  // rows -> layout entries {kind: 'track'|'row'|'lane', y, h, ...} (all of them; drawing skips the ones out of view)
  build() {
    const L = []; let y = RULER + BUDGET + 2, lastTrack = null;
    for (const r of this.d.rows) {
      if (r.track !== lastTrack) { lastTrack = r.track; L.push({ kind: 'track', y, h: TRACK, track: r.track }); y += TRACK; }
      if (this.d.collapsed.has(r.track.first)) continue;
      L.push({ kind: 'row', y, h: ROW, r }); y += ROW;
      if (this.d.sel.has(r.index) && this.d.sel.size === 1) for (const rp of this.ramps(r)) { L.push({ kind: 'lane', y, h: LANE, r, rp }); y += LANE; }
    }
    this.total = y;
    return L;
  }
  draw() {
    const c = this.c, g = this.g;
    if (c.clientWidth && c.width !== c.clientWidth) c.width = c.clientWidth;
    if (c.clientHeight && c.height !== c.clientHeight) c.height = c.clientHeight;
    const W = c.width, H = c.height, d = this.d;
    g.fillStyle = '#15181d'; g.fillRect(0, 0, W, H);
    this.layout = this.build();
    this.scroll = Math.max(0, Math.min(this.scroll, Math.max(0, this.total - H + 10)));
    const sy = this.scroll;
    // the loop zones and the frames past the length
    const zone = (a, b, col) => { g.fillStyle = col; g.fillRect(this.x(a), 0, Math.max(1, this.x(b + 1) - this.x(a)), H); };
    if (d.loop && d.loop.given) {
      const off = !d.loop.on;
      if (d.loop.intro_a >= 0) zone(d.loop.intro_a, d.loop.intro_b, off ? 'rgba(120,120,120,0.10)' : 'rgba(90,160,255,0.10)');
      zone(d.loop.a, d.loop.b, off ? 'rgba(120,120,120,0.14)' : 'rgba(90,255,160,0.10)');
    }
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(this.x(d.length), RULER, W, H);
    // rows
    g.font = '11px monospace'; g.textBaseline = 'middle';
    for (const e of this.layout) {
      const y = e.y - sy;
      if (y + e.h < RULER + BUDGET || y > H) continue;
      if (e.kind === 'track') {
        g.fillStyle = '#232830'; g.fillRect(0, y, W, e.h);
        g.fillStyle = '#9aa6b5'; g.fillText((d.collapsed.has(e.track.first) ? '▸ ' : '▾ ') + (e.track.name || 'track at line ' + (e.track.first + 1)), 4, y + e.h / 2);
        continue;
      }
      if (e.kind === 'lane') { this.lane(e, y); continue; }
      const r = e.r, it = d.items.get(r.line), pr = d.problems.get(r.line), sel = d.sel.has(r.index);
      if (sel) { g.fillStyle = '#2c3a4e'; g.fillRect(0, y, W, e.h); }
      if (pr) { g.fillStyle = pr.ref ? 'rgba(220,60,60,0.30)' : 'rgba(230,170,40,0.22)'; g.fillRect(0, y, W, e.h); }
      g.fillStyle = d.muted.has(r.index) ? '#5a6270' : pr && pr.ref ? '#ff8a8a' : '#c8d0da';
      g.fillText((d.muted.has(r.index) ? 'm ' : '  ') + 'L' + r.line + ' ' + r.cmd + (r.arg !== null ? ' ' + r.arg : ''), 2, y + e.h / 2);
      if (!it) continue;
      let from = it.from, to = it.to;
      if (this.drag && this.drag.what !== 'seek' && this.drag.rows && this.drag.rows.includes(r.index)) [from, to] = this.dragged(it);
      const col = COL[it.cmd] || '#888';
      g.fillStyle = col;
      if (it.cmd === 'hit' || it.cmd === 'sound') {
        // (S3c) a sound: a bar as long as the clip (15 fps), the channel; a cut ends it early with a mark (the tooltip of the
        // Sounds tab names the line that cuts it); a looped game sound draws a loop glyph
        const sb = it.cmd === 'sound' && d.soundBars ? d.soundBars.get(r.line) : null;
        if (sb) {
          const end = sb.cut !== null && sb.cut !== undefined ? sb.cut : from + sb.frames;
          g.globalAlpha = 0.35; g.fillRect(this.x(from), y + 5, Math.max(2, this.x(end) - this.x(from)), e.h - 10); g.globalAlpha = 1;
          g.font = '9px monospace'; g.fillText('ch' + sb.channel + (sb.loop ? ' \u221e' : '') + (sb.skipped ? ' (not played)' : ''), this.x(from) + 4, y + e.h - 3);
          if (sb.cut !== null && sb.cut !== undefined) { g.fillStyle = '#f2c063'; g.fillRect(this.x(end) - 1, y + 1, 2, e.h - 2); g.fillText('cut', this.x(end) + 2, y + 8); g.fillStyle = col; }
        }
        g.fillRect(this.x(from) - 1, y + 2, 3, e.h - 4);
        if (r.line === 0) g.setLineDash([2, 2]);
      } else {
        g.globalAlpha = it.noframe ? 0.55 : 1;
        g.fillRect(this.x(from), y + 3, Math.max(2, this.x(to + 1) - this.x(from)), e.h - 6);
        g.globalAlpha = 1;
      }
      if (it.each) { g.globalAlpha = 0.3; for (let t = 1; t < d.targets; t++) { const a = from + t * it.each; if (a >= d.end) break; g.fillRect(this.x(a), y + 4, Math.max(2, this.x(to + 1 + t * it.each) - this.x(a)), e.h - 8); } g.globalAlpha = 1; }
      // actors hide/move/turn naming targets: the reader's wall at the first hit
      if (it.cmd === 'actors' && d.firstHit >= 0 && it.wall) { g.fillStyle = '#ff3030'; g.fillRect(this.x(d.firstHit) - 1, y, 2, e.h); }
    }
    // the reader's own hit (no hit line)
    if (d.defaultHit >= 0) { g.strokeStyle = '#ef6b6b'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(this.x(d.defaultHit), RULER); g.lineTo(this.x(d.defaultHit), H); g.stroke(); g.setLineDash([]); }
    // the gutter line, the ruler, the budgets, the length handle, the playhead
    g.fillStyle = '#15181d'; g.fillRect(0, 0, W, RULER + BUDGET);
    g.fillStyle = '#394250'; g.fillRect(GUT - 1, 0, 1, H);
    const step = [1, 2, 5, 10, 20, 30, 60, 120].find(s => s * this.ppf() >= 28) || 120;
    g.fillStyle = '#96a0ad'; g.font = '10px monospace';
    for (let f = Math.ceil(this.pan / step) * step; this.x(f) < W; f += step) { g.fillRect(this.x(f), RULER - 5, 1, 5); g.fillText(String(f), this.x(f) + 2, 7); }
    if (d.loop && d.loop.given) {
      g.fillStyle = d.loop.on ? '#5fdc9a' : '#888';
      if (d.loop.intro_a >= 0) g.fillText('intro', this.x(d.loop.intro_a) + 2, 16);
      g.fillText(d.loop.on ? 'loop' : 'loop (off)', this.x(d.loop.a) + 2, 16);
      for (const f of [d.loop.a, d.loop.b + 1]) { g.fillRect(this.x(f) - 1, 10, 2, RULER - 10); }
    }
    for (let f = 0; f < d.budget.length; f++) {
      const b = d.budget[f]; if (!b) continue;
      const over = b.s > 128 || b.m > 256 || b.f > 16, k = Math.min(1, Math.max(b.s / 128, b.m / 256, b.f / 16));
      g.fillStyle = over ? '#ff4040' : 'rgba(127,178,255,' + (0.15 + 0.6 * k) + ')';
      g.fillRect(this.x(f), RULER, Math.max(1, this.ppf()), BUDGET - 2);
    }
    let lenF = d.length;
    if (this.drag && this.drag.what === 'length') lenF = Math.max(1, Math.min(600, this.drag.len0 + this.drag.df));
    g.fillStyle = '#ffd24a'; g.beginPath(); g.moveTo(this.x(lenF), 0); g.lineTo(this.x(lenF) - 6, 10); g.lineTo(this.x(lenF) + 6, 10); g.fill();
    g.fillText('length ' + lenF, this.x(lenF) + 7, 7);
    g.fillStyle = '#ffffff'; g.fillRect(this.x(d.play), 0, 1, H);
    if (this.tip) { g.fillStyle = 'rgba(0,0,0,0.85)'; const w = Math.min(W - 20, g.measureText(this.tip.text).width + 10); g.fillRect(Math.min(this.tip.x, W - w - 4), this.tip.y + 12, w, 16); g.fillStyle = '#fff'; g.fillText(this.tip.text, Math.min(this.tip.x, W - w - 4) + 5, this.tip.y + 21); }
  }
  lane(e, y) {
    const g = this.g, it = this.d.items.get(e.r.line);
    g.fillStyle = '#1b2129'; g.fillRect(GUT, y, this.c.width - GUT, e.h);
    g.fillStyle = '#9aa6b5'; g.fillText('   ' + e.rp.key + (e.rp.n > 1 ? '[' + e.rp.comp + ']' : '') + ' ' + e.rp.a + '>' + e.rp.b, 2, y + e.h / 2);
    if (!it) return;
    const lo = Math.min(e.rp.a, e.rp.b), hi = Math.max(e.rp.a, e.rp.b), Y = v => y + e.h - 4 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (e.h - 8);
    g.strokeStyle = COL[it.cmd] || '#ccc'; g.beginPath();
    for (let f = it.from; f <= it.to; f++) { const v = lerp(e.rp.a, e.rp.b, it.from, it.to, f); const X = this.x(f); f === it.from ? g.moveTo(X, Y(v)) : g.lineTo(X, Y(v)); g.lineTo(this.x(f + 1), Y(v)); }
    g.stroke();
    g.fillStyle = '#fff';
    for (const [f, v] of [[it.from, e.rp.a], [it.to, e.rp.b]]) g.fillRect(this.x(f) - 3, Y(v) - 3, 6, 6);
  }
  at(ev) {
    const y = ev.offsetY + this.scroll, x = ev.offsetX;
    if (ev.offsetY < RULER) return { zone: 'ruler', x };
    for (const e of this.layout) if (y >= e.y && y < e.y + e.h) return Object.assign({ zone: e.kind, x }, e);
    return { zone: 'none', x };
  }
  hover(ev) {
    if (this.drag) return;
    const a = this.at(ev);
    let text = null;
    if (a.zone === 'row') { const p = this.d.problems.get(a.r.line); if (p) text = 'line ' + a.r.line + ': ' + p.text; }
    const old = this.tip ? this.tip.text : null;
    this.tip = text ? { text, x: ev.offsetX, y: ev.offsetY } : null;
    if (old !== text) this.draw();
  }
  down(ev) {
    const a = this.at(ev), d = this.d, h = this.h, f = this.f(a.x);
    this.tip = null;
    if (a.zone === 'ruler') {
      if (d.editable && Math.abs(a.x - this.x(d.length)) < 7) { this.drag = { what: 'length', x0: ev.clientX, len0: d.length, df: 0 }; return; }
      if (d.editable && d.loop && d.loop.given) for (const [w, fr] of [['loop_a', d.loop.a], ['loop_b', d.loop.b + 1], ['intro_a', d.loop.intro_a]]) if (fr >= 0 && Math.abs(a.x - this.x(fr)) < 5 && ev.offsetY > 9) { this.drag = { what: w, x0: ev.clientX, f0: fr, df: 0 }; return; }
      this.drag = { what: 'seek' }; h.onSeek(Math.max(0, Math.floor(f))); return;
    }
    if (a.zone === 'track') { if (ev.offsetX < GUT) h.onToggleTrack(a.track); return; }
    if (a.zone === 'lane') {
      const it = d.items.get(a.r.line);
      if (!it || !d.editable) return;
      const end = Math.abs(a.x - this.x(it.from)) < Math.abs(a.x - this.x(it.to)) ? 'a' : 'b';
      this.drag = { what: 'ramp', row: a.r.index, rp: a.rp, end, y0: ev.clientY, h: a.h };
      return;
    }
    if (a.zone !== 'row') return;
    if (ev.offsetX < GUT) { if (ev.offsetX < 14) h.onMute(a.r.index); else h.onSelect([a.r.index], ev.shiftKey || ev.ctrlKey); return; }
    const it = d.items.get(a.r.line);
    if (!d.sel.has(a.r.index) || ev.ctrlKey || ev.shiftKey) h.onSelect([a.r.index], ev.shiftKey || ev.ctrlKey);
    if (!it || !d.editable) return;
    const nearA = Math.abs(a.x - this.x(it.from)) < 5, nearB = Math.abs(a.x - this.x(it.to + 1)) < 5;
    const one = it.cmd === 'hit' || it.cmd === 'sound';
    if (!one && (nearA || nearB)) this.drag = { what: 'stretch', edge: nearB ? 'last' : 'first', rows: [a.r.index], x0: ev.clientX, df: 0 };
    else this.drag = { what: 'move', rows: [...this.d.sel], x0: ev.clientX, df: 0, dup: ev.altKey };
  }
  dragged(it) {
    const dr = this.drag;
    if (dr.what === 'move') return [it.from + dr.df, it.to + dr.df];
    if (dr.what === 'stretch') return dr.edge === 'first' ? [Math.min(it.to, it.from + dr.df), it.to] : [it.from, Math.max(it.from, it.to + dr.df)];
    return [it.from, it.to];
  }
  move(ev) {
    const dr = this.drag;
    if (!dr) return;
    if (dr.what === 'seek') { const r = this.c.getBoundingClientRect(); this.h.onSeek(Math.max(0, Math.floor(this.f(ev.clientX - r.left)))); return; }
    if (dr.what === 'ramp') { dr.dy = ev.clientY - dr.y0; this.draw(); return; }
    dr.df = Math.round((ev.clientX - dr.x0) / this.ppf());
    this.draw();
  }
  up() {
    const dr = this.drag;
    this.drag = null;
    if (!dr) return;
    const h = this.h;
    if (dr.what === 'move' && dr.df) h.onMove(dr.rows, dr.df, dr.dup);
    else if (dr.what === 'stretch' && dr.df) h.onStretch(dr.rows[0], dr.edge, dr.df);
    else if (dr.what === 'length' && dr.df) h.onLength(Math.max(1, Math.min(600, dr.len0 + dr.df)));
    else if ((dr.what === 'loop_a' || dr.what === 'loop_b' || dr.what === 'intro_a') && dr.df) h.onLoop(dr.what, dr.f0 + dr.df);
    else if (dr.what === 'ramp' && dr.dy) {
      const rp = dr.rp, lo = Math.min(rp.a, rp.b), hi = Math.max(rp.a, rp.b), range = Math.max(8, hi - lo);
      const dv = Math.round(-dr.dy / (dr.h - 8) * range);
      h.onRamp(dr.row, rp, dr.end, (dr.end === 'a' ? rp.a : rp.b) + dv);
    }
    this.draw();
  }
  // scroll so doc line index i is in view
  show(i) {
    const e = this.layout.find(x => x.kind === 'row' && x.r.index === i);
    if (!e) return;
    if (e.y < this.scroll + RULER + BUDGET) this.scroll = e.y - RULER - BUDGET - 4;
    else if (e.y + e.h > this.scroll + this.c.height) this.scroll = e.y + e.h - this.c.height + 4;
    this.draw();
  }
}
