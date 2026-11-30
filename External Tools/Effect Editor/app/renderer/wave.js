// wave.js (S3c) - the clip's waveform (S3_PLAN 5.1): the source's min/max peak pyramid (64/256/1024/4096 frames a bin,
// made in the worker), the rendered clip drawn over it in a second colour, the in/out handles and the fade handles with
// their curves, the ruler in ms and in effect frames (15 fps), the attack marker. Wheel zooms (down to 64 frames a
// pixel, the finest bin), Shift+wheel pans; a handle is dragged. onchange(edit) after a drag.
const RATE = 44100, LEVELS = [64, 256, 1024, 4096];
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export class Wave {
  constructor(canvas, onchange) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.onchange = onchange;
    this.src = null; this.out = null; this.edit = null; this.frames = 0; this.attack = -1; this.x0 = 0; this.fpp = 1024; this.drag = null;
    canvas.addEventListener('wheel', ev => {
      if (!this.src) return; ev.preventDefault();
      if (ev.shiftKey) { this.x0 = Math.max(0, Math.min(this.frames, this.x0 + Math.sign(ev.deltaY) * this.fpp * 60)); }
      else { const at = this.x0 + ev.offsetX * this.fpp; this.fpp = Math.max(64, Math.min(4096, this.fpp * (ev.deltaY > 0 ? 2 : 0.5))); this.x0 = Math.max(0, at - ev.offsetX * this.fpp); }
      this.draw();
    }, { passive: false });
    canvas.addEventListener('mousedown', ev => { const h = this.hit(ev.offsetX); if (h) { this.drag = h; ev.preventDefault(); } });
    window.addEventListener('mousemove', ev => {
      if (!this.drag || !this.edit) return;
      const r = this.c.getBoundingClientRect(), f = Math.round(this.x0 + (ev.clientX - r.left) * this.fpp), e = this.edit;
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      if (this.drag === 'in') e.in = clamp(f, 0, e.out - 64 - e.fade_in.len - e.fade_out.len);
      if (this.drag === 'out') e.out = clamp(f, e.in + 64 + e.fade_in.len + e.fade_out.len, this.frames);
      if (this.drag === 'fin') e.fade_in.len = clamp(f - e.in, 0, e.out - e.in - e.fade_out.len);
      if (this.drag === 'fout') e.fade_out.len = clamp(e.out - f, 0, e.out - e.in - e.fade_in.len);
      this.draw();
    });
    window.addEventListener('mouseup', () => { if (this.drag) { this.drag = null; if (this.onchange) this.onchange(this.edit); } });
  }
  set(src, out, edit) {
    const fresh = !this.src || !src || this.src.frames !== src.frames;
    this.src = src; this.out = out; this.edit = edit; this.frames = src ? src.frames : 0; this.attack = out ? out.attack : -1;
    if (fresh && src) { this.fpp = Math.max(64, Math.min(4096, src.frames / (this.c.width - 8))); this.x0 = 0; }
    this.draw();
  }
  X(f) { return (f - this.x0) / this.fpp; }
  hit(x) {
    const e = this.edit; if (!e) return null;
    const near = f => Math.abs(this.X(f) - x) < 6;
    if (near(e.in + e.fade_in.len) && e.fade_in.len) return 'fin';
    if (near(e.out - e.fade_out.len) && e.fade_out.len) return 'fout';
    if (near(e.in)) return x > this.X(e.in) + 2 ? 'fin' : 'in';
    if (near(e.out)) return x < this.X(e.out) - 2 ? 'fout' : 'out';
    return null;
  }
  bins(peaks) { const lvl = LEVELS.filter(l => l <= this.fpp).pop() || 64; return { p: peaks[lvl], per: lvl }; }
  wave(peaks, offset, scale, colour, mid, amp) {
    const g = this.g, { p, per } = this.bins(peaks); if (!p) return;
    g.strokeStyle = colour; g.beginPath();
    for (let x = 0; x < this.c.width; x++) {
      const f0 = (this.x0 + x * this.fpp - offset) / scale, f1 = f0 + this.fpp / scale;
      if (f1 < 0) continue;
      const b0 = Math.max(0, Math.floor(f0 / per)), b1 = Math.min(p.length / 2 - 1, Math.floor(f1 / per));
      if (b0 > b1) continue;
      let lo = 1, hi = -1; for (let b = b0; b <= b1; b++) { if (p[2 * b] < lo) lo = p[2 * b]; if (p[2 * b + 1] > hi) hi = p[2 * b + 1]; }
      g.moveTo(x + 0.5, mid - hi * amp); g.lineTo(x + 0.5, mid - lo * amp + 1);
    }
    g.stroke();
  }
  draw() {
    const g = this.g, W = this.c.width, H = this.c.height;
    g.fillStyle = css('--wave-bg') || '#15181d'; g.fillRect(0, 0, W, H);
    if (!this.src) { g.fillStyle = css('--dim') || '#888'; g.font = '12px sans-serif'; g.fillText('no clip: Import... a sound, or Game sounds...', 10, H / 2); return; }
    const e = this.edit, top = 18, mid = top + (H - top) / 2, amp = (H - top) / 2 - 4;
    // ruler: ms and effect frames (15 fps)
    g.fillStyle = css('--dim') || '#888'; g.font = '10px sans-serif'; g.strokeStyle = css('--line') || '#333';
    const stepF = [441, 2205, 4410, 22050, 44100].find(s => s / this.fpp >= 40) || 88200;
    for (let f = Math.ceil(this.x0 / stepF) * stepF; this.X(f) < W; f += stepF) { const x = this.X(f); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 6); g.stroke(); g.fillText(Math.round(f / RATE * 1000) + ' ms', x + 2, 9); }
    for (let k = Math.ceil(this.x0 / 2940); this.X(k * 2940) < W; k++) { const x = this.X(k * 2940); g.fillRect(x, 12, 1, 4); if (k % 5 === 0) g.fillText('f' + k, x + 2, 17); }
    // the trimmed-out parts dimmed, the source, the rendered clip over it
    this.wave(this.src.peaks, 0, 1, css('--wave-src') || '#556', mid, amp);
    if (this.out && e) this.wave(this.out.peaks, e.in, RATE / this.out.rate, css('--acc') || '#7cf', mid, amp);
    if (e) {
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, top, Math.max(0, this.X(e.in)), H); g.fillRect(this.X(e.out), top, W, H);
      // fades: the curve drawn over the trimmed span
      g.strokeStyle = css('--warn') || '#fc6'; g.beginPath();
      const C = (c, t) => (t <= 0 ? 0 : t >= 1 ? 1 : c === 'lin' ? t : c === 'sin' ? Math.sin(t * Math.PI / 2) : Math.pow(10, -60 * (1 - t) / 20));
      for (let x = Math.max(0, Math.floor(this.X(e.in))); x <= Math.min(W, this.X(e.out)); x++) {
        const f = this.x0 + x * this.fpp; let gk = 1;
        if (e.fade_in.len && f < e.in + e.fade_in.len) gk = C(e.fade_in.curve, (f - e.in) / e.fade_in.len);
        if (e.fade_out.len && f > e.out - e.fade_out.len) gk = Math.min(gk, C(e.fade_out.curve, (e.out - f) / e.fade_out.len));
        const y = top + 2 + (1 - gk) * (H - top - 4); if (x === Math.max(0, Math.floor(this.X(e.in)))) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      const handle = (f, col, label) => { const x = Math.round(this.X(f)) + 0.5; g.strokeStyle = col; g.beginPath(); g.moveTo(x, top); g.lineTo(x, H); g.stroke(); g.fillStyle = col; g.fillRect(x - 3, top, 6, 8); g.fillText(label, x + 4, top + 8); };
      handle(e.in, css('--ok') || '#6c6', 'in'); handle(e.out, css('--ok') || '#6c6', 'out');
      handle(e.in + e.fade_in.len, css('--warn') || '#fc6', e.fade_in.len ? 'fade in' : ''); handle(e.out - e.fade_out.len, css('--warn') || '#fc6', e.fade_out.len ? 'fade out' : '');
      if (this.attack >= 0) { const x = this.X(e.in + this.attack * (RATE / (this.out ? this.out.rate : RATE))); g.fillStyle = css('--bad') || '#f66'; g.fillRect(x, top, 1, H); g.fillText('attack', x + 3, H - 4); }
    }
  }
}
