// vorbis.js (S3a) - the Vorbis encoder: app/wasm/sxv.wasm (libvorbis 1.3.7 + libogg 1.3.6 built by
// native/build_vorbis.sh from the pinned xiph tarballs; licences in app/wasm/LICENSES/). Loaded once in the worker with
// the seven transcendental functions from JS Math (V8's own fdlibm port). VBR quality mode; the Ogg serial is the handle
// number, so the same PCM and quality give the same bytes. Plus a tiny Ogg/Vorbis header reader for the install's checks.
const ENV = () => ({ exp: Math.exp, log: Math.log, pow: Math.pow, sin: Math.sin, cos: Math.cos, atan: Math.atan, acos: Math.acos });
export const VORBIS_LIMITS = { channels: 2, rate_min: 8000, rate_max: 192000, frames_max: 192000 * 60 };

export class Vorbis {
  constructor(instance) { this.X = instance.exports; }
  static loadSync(bytes) {
    const m = new WebAssembly.Module(bytes);
    return new Vorbis(new WebAssembly.Instance(m, { env: ENV() }));
  }
  static async load(bytes) { const { instance } = await WebAssembly.instantiate(bytes, { env: ENV() }); return new Vorbis(instance); }
  // planar: [Float32Array] (1 or 2, equal lengths), rate in Hz, quality -0.1..1.0, serial: an int (the handle number)
  encode(planar, rate, quality, serial) {
    const X = this.X;
    if (!Array.isArray(planar) || planar.length < 1 || planar.length > 2) throw new Error('vorbis: 1 or 2 channels');
    const ch = planar.length, n = planar[0].length;
    if (planar.some(p => p.length !== n)) throw new Error('vorbis: channels of different lengths');
    if (!(rate >= VORBIS_LIMITS.rate_min && rate <= VORBIS_LIMITS.rate_max)) throw new Error('vorbis: rate ' + rate);
    if (!(quality >= -0.1 && quality <= 1)) throw new Error('vorbis: quality ' + quality);
    const r = X.sxv_begin(ch, rate, Math.round(quality * 1000), serial | 0);
    if (r) throw new Error('vorbis: the encoder refused the settings (' + r + ')');
    for (let at = 0; at < n; at += 4096) {
      const k = Math.min(4096, n - at);
      for (let c = 0; c < ch; c++) new Float32Array(X.memory.buffer, X.sxv_pcm(c), 4096).set(planar[c].subarray(at, at + k));
      if (X.sxv_input(k)) throw new Error('vorbis: the encoder failed' + (X.sxv_heap_failed() ? ' (out of memory)' : ''));
    }
    if (X.sxv_finish()) throw new Error('vorbis: the encoder failed at the end' + (X.sxv_heap_failed() ? ' (out of memory)' : ''));
    if (X.sxv_heap_failed()) throw new Error('vorbis: out of memory');
    const ogg = new Uint8Array(X.memory.buffer, X.sxv_out(), X.sxv_out_len()).slice();
    return { ogg, heap: X.sxv_heap_used() };
  }
}

// the Ogg pages of a file: [{ at, flags, granule, serial, seq, body: [start, end] }]; null when it is not Ogg
export function ogg_pages(b) {
  const pages = [];
  let o = 0;
  while (o + 27 <= b.length) {
    if (b[o] !== 0x4f || b[o + 1] !== 0x67 || b[o + 2] !== 0x67 || b[o + 3] !== 0x53 || b[o + 4] !== 0) return null;
    const segs = b[o + 26];
    if (o + 27 + segs > b.length) return null;
    let len = 0; for (let i = 0; i < segs; i++) len += b[o + 27 + i];
    const lo = (b[o + 6] | b[o + 7] << 8 | b[o + 8] << 16 | b[o + 9] << 24) >>> 0, hi = (b[o + 10] | b[o + 11] << 8 | b[o + 12] << 16 | b[o + 13] << 24) >>> 0;
    const serial = (b[o + 14] | b[o + 15] << 8 | b[o + 16] << 16 | b[o + 17] << 24) >>> 0;
    const seq = (b[o + 18] | b[o + 19] << 8 | b[o + 20] << 16 | b[o + 21] << 24) >>> 0;
    const start = o + 27 + segs;
    if (start + len > b.length) return null;
    pages.push({ at: o, flags: b[o + 5], granule: hi === 0xffffffff && lo === 0xffffffff ? -1 : hi * 4294967296 + lo, serial, seq, body: [start, start + len] });
    o = start + len;
  }
  return o === b.length && pages.length ? pages : null;
}
// the Vorbis identification header and the length in frames (the last page's granule position)
export function vorbis_info(b) {
  const pages = ogg_pages(b);
  if (!pages) return { problem: 'not an Ogg file' };
  const p = pages[0], s = p.body[0];
  const magic = String.fromCharCode(...b.subarray(s + 1, s + 7));
  if (b[s] !== 1 || magic !== 'vorbis' || p.body[1] - s < 30) return { problem: 'not an Ogg Vorbis file' };
  const channels = b[s + 11], rate = (b[s + 12] | b[s + 13] << 8 | b[s + 14] << 16 | b[s + 15] << 24) >>> 0;
  const last = pages[pages.length - 1];
  if (!(last.flags & 4)) return { problem: 'the Ogg stream has no end page' };
  if (pages.some(q => q.serial !== p.serial)) return { problem: 'more than one Ogg stream' };
  return { channels, rate, serial: p.serial, frames: last.granule, pages: pages.length };
}
