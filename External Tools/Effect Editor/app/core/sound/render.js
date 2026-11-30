// render.js (S3b) - a clip's edit list rendered from its float32 source (S3_PLAN 3.3). Pure and deterministic: the same
// source and edit give the same PCM on any machine (plain float32 arithmetic; the only transcendental functions, the
// fade curves and the Kaiser window, are V8's own Math). Order: in/out -> fades -> channels -> gain -> normalize ->
// resample -> pad -> clip check. Also the resampler (windowed sinc, Kaiser beta 8.6, 64 taps a side), the waveform
// peaks, the attack marker.
export const RATE = 44100;
export const CURVES = ['lin', 'sin', 'exp'];
export const CHANNELS = ['mono', 'left', 'right', 'stereo'];
export function default_edit(frames) {
  return { in: 0, out: frames, fade_in: { len: 0, curve: 'lin' }, fade_out: { len: 0, curve: 'sin' }, gain_db: 0, normalize_db: null, channels: 'mono', rate: RATE, pad_end: 256 };
}
// why an edit cannot be rendered from a source of `frames` frames and `channels` channels (null: it can)
export function edit_problem(e, frames, channels) {
  if (!e || typeof e !== 'object') return 'no edit';
  if (!Number.isInteger(e.in) || !Number.isInteger(e.out) || e.in < 0 || e.out > frames || e.out - e.in < 64) return 'the in/out points must keep at least 64 frames inside the source (0-' + frames + ')';
  for (const k of ['fade_in', 'fade_out']) { const f = e[k]; if (!f || !Number.isInteger(f.len) || f.len < 0 || !CURVES.includes(f.curve)) return k + ': a length in frames and a curve (lin, sin, exp)'; }
  if (e.fade_in.len + e.fade_out.len > e.out - e.in) return 'the fades are longer than the trimmed clip';
  if (typeof e.gain_db !== 'number' || !Number.isFinite(e.gain_db) || e.gain_db < -60 || e.gain_db > 24) return 'gain: -60 to +24 dB';
  if (e.normalize_db !== null && (typeof e.normalize_db !== 'number' || e.normalize_db < -30 || e.normalize_db > 0)) return 'normalize: -30 to 0 dB, or off';
  if (!CHANNELS.includes(e.channels)) return 'channels: mono, left, right or stereo';
  if ((e.channels === 'stereo' || e.channels === 'right') && channels < 2) return 'the source is mono';
  if (![44100, 22050].includes(e.rate)) return 'rate: 44100 or 22050';
  if (!Number.isInteger(e.pad_end) || e.pad_end < 0 || e.pad_end > 44100) return 'pad_end: 0 to 44100 frames';
  return null;
}
const curve = (c, t) => (t <= 0 ? 0 : t >= 1 ? 1 : c === 'lin' ? t : c === 'sin' ? Math.sin(t * Math.PI / 2) : Math.pow(10, -60 * (1 - t) / 20));
const peak_of = planar => { let p = 0; for (const c of planar) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > p) p = a; } return p; };
export const db = g => (g > 0 ? 20 * Math.log10(g) : -Infinity);

// src: {rate: 44100, planar}; -> {planar, rate, frames, peak, problem}
export function render(src, e) {
  const why = edit_problem(e, src.planar[0].length, src.planar.length);
  if (why) return { problem: why };
  let p = src.planar.map(c => c.slice(e.in, e.out));
  const n = p[0].length;
  for (const c of p) {
    for (let j = 0; j < e.fade_in.len; j++) c[j] *= curve(e.fade_in.curve, j / e.fade_in.len);
    for (let j = 0; j < e.fade_out.len; j++) c[n - 1 - j] *= curve(e.fade_out.curve, j / e.fade_out.len);
  }
  // (S3b, RUN) the channels before gain and normalize, so "normalize to -1 dB, mono" peaks at -1 dB (S3_PLAN 3.3 put
  // them after normalize: a stereo source's mono mix then peaked lower than asked)
  if (e.channels === 'mono') { if (p.length === 2) { const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = (p[0][i] + p[1][i]) / 2; p = [m]; } }
  else if (e.channels === 'left') p = [p[0]];
  else if (e.channels === 'right') p = [p[1]];
  const g = Math.pow(10, e.gain_db / 20);
  if (g !== 1) for (const c of p) for (let i = 0; i < n; i++) c[i] *= g;
  if (e.normalize_db !== null) {
    const pk = peak_of(p);
    if (pk > 0) { const k = Math.pow(10, e.normalize_db / 20) / pk; for (const c of p) for (let i = 0; i < n; i++) c[i] *= k; }
  }
  if (e.rate !== src.rate) p = resample(p, src.rate, e.rate);
  if (e.pad_end) p = p.map(c => { const o = new Float32Array(c.length + e.pad_end); o.set(c); return o; });
  const peak = peak_of(p);
  return { planar: p, rate: e.rate, frames: p[0].length, peak, problem: peak > 1 ? 'the rendered clip peaks at ' + db(peak).toFixed(2) + ' dBFS (over 0): lower the gain or normalize' : null };
}

// ---- the resampler: windowed sinc, Kaiser beta 8.6, 64 taps a side, one table per output phase (fixed coefficients)
const TAPS = 64, BETA = 8.6;
function i0(x) { let s = 1, t = 1; for (let k = 1; k < 64; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-20 * s) break; } return s; }
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export function resample(planar, from, to) {
  if (from === to) return planar.map(c => c.slice());
  const g = gcd(from, to), up = to / g, down = from / g;
  if (up > 20000) throw new Error('resample: ' + from + ' -> ' + to + ' Hz needs ' + up + ' phases');
  const fc = Math.min(1, to / from), i0b = i0(BETA);
  // phase k: output sample i = q*up + k sits at input position i*down/up = base + k*down/up
  const tables = [];
  for (let k = 0; k < up; k++) {
    const frac = (k * down % up) / up, h = new Float64Array(2 * TAPS);
    let sum = 0;
    for (let j = 0; j < 2 * TAPS; j++) {
      const d = j - (TAPS - 1) - frac;                // the tap's distance from the output position
      const x = fc * d, sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const r = d / TAPS, w = Math.abs(r) >= 1 ? 0 : i0(BETA * Math.sqrt(1 - r * r)) / i0b;
      h[j] = fc * sinc * w; sum += h[j];
    }
    for (let j = 0; j < 2 * TAPS; j++) h[j] /= sum;
    tables.push(h);
  }
  const n = planar[0].length, m = Math.floor(n * up / down);
  return planar.map(c => {
    const o = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const k = i % up, base = Math.floor(i * down / up), h = tables[k];
      let s = 0;
      for (let j = 0; j < 2 * TAPS; j++) { const x = base - (TAPS - 1) + j; if (x >= 0 && x < n) s += c[x] * h[j]; }
      o[i] = s;
    }
    return o;
  });
}

// the waveform's min/max peaks at `per` frames a bin (channels mixed: the min of mins, the max of maxes)
export function peaks(planar, per) {
  const n = planar[0].length, bins = Math.ceil(n / per), out = new Float32Array(bins * 2);
  for (let b = 0; b < bins; b++) {
    let lo = 1e9, hi = -1e9;
    for (const c of planar) for (let i = b * per, e = Math.min(n, i + per); i < e; i++) { const v = c[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[2 * b] = lo; out[2 * b + 1] = hi;
  }
  return out;
}
export const PEAK_LEVELS = [64, 256, 1024, 4096];
export function pyramid(planar) { return Object.fromEntries(PEAK_LEVELS.map(k => [k, peaks(planar, k)])); }
// the attack: the first frame over rel_db (default -30) of the clip's peak; -1 for silence
export function attack(planar, rel_db) {
  const pk = peak_of(planar); if (!pk) return -1;
  const th = pk * Math.pow(10, (rel_db === undefined ? -30 : rel_db) / 20);
  for (let i = 0; i < planar[0].length; i++) for (const c of planar) if (Math.abs(c[i]) >= th) return i;
  return -1;
}
export { peak_of };
