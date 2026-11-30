// bank.js (S3b) - the worker's sound sources and renders (S3_PLAN 3.2, 3.3, 4.2). A source is the project's
// sounds/<clip>.src.wav: float32, 44.1 kHz, the source's own channels, decoded ONCE at import (our WAV parser, Chromium's
// decoder in the page for other formats, or a game sound from audio.dat); every later step is our own JS on that file.
// Renders (the edit list, then the Vorbis encoder) are cached by (source, edit, quality, serial).
import crypto from 'node:crypto';
import { read_wav, wav_f32, IMPORT_LIMITS } from './wav.js';
import { render, resample, pyramid, attack, RATE } from './render.js';
import { vorbis_info } from './vorbis.js';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

export class SoundBank {
  constructor(vorbis) { this.v = vorbis; this.src = new Map(); this.cache = new Map(); }
  // a planar float source at any rate -> stored at 44.1 kHz: {sha256, frames, channels, bytes}
  store(planar, rate) {
    if (!planar.length || planar.length > 2) throw new Error('a sound is mono or stereo');
    if (planar[0].length / rate > IMPORT_LIMITS.seconds) throw new Error((planar[0].length / rate).toFixed(1) + ' s: at most ' + IMPORT_LIMITS.seconds + ' s');
    const p = rate === RATE ? planar : resample(planar, rate, RATE);
    const bytes = wav_f32(p, RATE), h = sha(bytes);
    if (!this.src.has(h)) this.src.set(h, { bytes, planar: p, peaks: pyramid(p), attack: attack(p) });
    return { sha256: h, frames: p[0].length, channels: p.length, bytes: bytes.length, resampled: rate !== RATE ? rate : null };
  }
  // a WAV file (our parser): its info, or {problem}
  import_wav(bytes) {
    const w = read_wav(bytes);
    if (w.problem) return { problem: w.problem };
    return Object.assign(this.store(w.planar, w.rate), { decoder: 'wav (' + w.format + ', ' + w.rate + ' Hz)' });
  }
  // a project's own source file back (project open): must be our float32 44.1 kHz WAV with the recorded sha256
  put_source(bytes, want_sha) {
    const h = sha(bytes);
    if (want_sha && h !== want_sha) return { problem: 'the source file\'s sha256 is not the one project.json records' };
    const w = read_wav(bytes);
    if (w.problem) return { problem: w.problem };
    if (w.rate !== RATE || !/^float 32/.test(w.format)) return { problem: 'not the editor\'s source format (float32, 44.1 kHz)' };
    if (!this.src.has(h)) this.src.set(h, { bytes: Buffer.from(bytes), planar: w.planar, peaks: pyramid(w.planar), attack: attack(w.planar) });
    return { sha256: h, frames: w.frames, channels: w.planar.length };
  }
  has(h) { return this.src.has(h); }
  bytes(h) { const s = this.src.get(h); return s ? s.bytes : null; }
  view(h) { const s = this.src.get(h); return s ? { peaks: s.peaks, attack: s.attack, frames: s.planar[0].length, channels: s.planar.length } : null; }
  // a clip rendered and encoded: {ogg, sha256, bytes, frames, rate, channels, peak, problem, peaks, attack, info}
  render(clip, serial) {
    const s = this.src.get(clip.source && clip.source.sha256);
    if (!s) return { problem: clip.id + ': its source sounds/' + clip.id + '.src.wav is not loaded' };
    const key = JSON.stringify([clip.source.sha256, clip.edit, clip.vorbis && clip.vorbis.quality, serial | 0]);
    if (this.cache.has(key)) return this.cache.get(key);
    const r = render({ rate: RATE, planar: s.planar }, clip.edit);
    let out;
    if (r.problem && !r.planar) out = { problem: clip.id + ': ' + r.problem };
    else {
      const e = this.v.encode(r.planar, r.rate, clip.vorbis.quality, serial | 0);
      const info = vorbis_info(e.ogg);
      out = { ogg: e.ogg, sha256: sha(e.ogg), bytes: e.ogg.length, frames: r.frames, rate: r.rate, channels: r.planar.length, peak: r.peak, problem: r.problem ? clip.id + ': ' + r.problem : null,
              peaks: pyramid(r.planar), attack: attack(r.planar), info, pcm_sha256: sha(Buffer.concat(r.planar.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength)))) };
      if (info.problem || info.channels !== r.planar.length || info.rate !== r.rate || Math.abs(info.frames - r.frames) > 256) out.problem = clip.id + ': the encoded file does not read back as planned (' + (info.problem || info.channels + ' ch, ' + info.rate + ' Hz, ' + info.frames + ' frames') + ')';
    }
    if (this.cache.size > 64) this.cache.clear();
    this.cache.set(key, out);
    return out;
  }
}
