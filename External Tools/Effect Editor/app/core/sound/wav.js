// wav.js (S3b) - WAV files read by our own parser (S3_PLAN 3.1): PCM u8/s16/s24/s32, IEEE float 32/64,
// WAVE_FORMAT_EXTENSIBLE (PCM or float subformat), MS ADPCM (the S0 decoder, exact against ffmpeg). Chunks in any order,
// odd sizes padded, LIST and other chunks skipped. A broken file is refused with a message (never a throw). And the
// project's source file: float32 WAV (WAVE_FORMAT_IEEE_FLOAT), the source's own channels. Pure.
import { decode_msadpcm } from '../audiofmt.js';
export const IMPORT_LIMITS = { seconds: 60, channels: 2, rate_min: 8000, rate_max: 192000, bytes: 200 << 20 };
const u16 = (d, o) => d[o] | d[o + 1] << 8;
const u32 = (d, o) => (d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24) >>> 0;
const tag4 = (d, o) => String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);

// -> {rate, planar: [Float32Array], format, frames} or {problem}
export function read_wav(d) {
  if (!d || d.length < 12) return { problem: 'not a WAV file (too short)' };
  if (d.length > IMPORT_LIMITS.bytes) return { problem: 'the file is over ' + (IMPORT_LIMITS.bytes >> 20) + ' MB' };
  if (tag4(d, 0) !== 'RIFF' || tag4(d, 8) !== 'WAVE') return { problem: 'not a WAV file (no RIFF/WAVE header)' };
  let o = 12, fmt = null, data = null;
  while (o + 8 <= d.length) {
    const id = tag4(d, o), size = u32(d, o + 4), body = o + 8;
    if (body + size > d.length) {
      if (id === 'data' && fmt) return { problem: 'the data chunk is cut short (' + (d.length - body) + ' of ' + size + ' bytes): the file is truncated' };
      return { problem: 'the ' + JSON.stringify(id) + ' chunk says ' + size + ' bytes, past the end of the file' };
    }
    if (id === 'fmt ') {
      if (size < 16) return { problem: 'the fmt chunk is too short' };
      fmt = { tag: u16(d, body), channels: u16(d, body + 2), rate: u32(d, body + 4), block: u16(d, body + 12), bits: u16(d, body + 14), cb: size >= 18 ? u16(d, body + 16) : 0, at: body, size };
      if (fmt.tag === 0xfffe) { if (size < 40) return { problem: 'a WAVE_FORMAT_EXTENSIBLE fmt chunk too short' }; fmt.sub = u16(d, body + 24); fmt.valid_bits = u16(d, body + 18); }
    } else if (id === 'data') data = d.subarray(body, body + size);
    o = body + size + (size & 1);
  }
  if (!fmt) return { problem: 'no fmt chunk' };
  if (!data) return { problem: 'no data chunk' };
  const ch = fmt.channels;
  if (ch < 1) return { problem: 'the file says 0 channels' };
  if (ch > IMPORT_LIMITS.channels) return { problem: ch + ' channels: at most 2 (mono or stereo)' };
  if (fmt.rate < IMPORT_LIMITS.rate_min || fmt.rate > IMPORT_LIMITS.rate_max) return { problem: 'sample rate ' + fmt.rate + ' Hz: 8,000 to 192,000 only' };
  const tag = fmt.tag === 0xfffe ? fmt.sub : fmt.tag;
  let planar, format;
  if (tag === 2) {
    if (fmt.block < 7 * ch || fmt.cb < 4) return { problem: 'an MS ADPCM fmt chunk without its block layout' };
    const nc = u16(d, fmt.at + 20), coefs = [];
    for (let k = 0; k < nc && k < 7 && 22 + 4 * k + 4 <= fmt.size; k++) coefs.push([u16(d, fmt.at + 22 + 4 * k) << 16 >> 16, u16(d, fmt.at + 24 + 4 * k) << 16 >> 16]);
    const pcm = decode_msadpcm(data, ch, fmt.block, coefs);
    const n = pcm.length / ch;
    planar = Array.from({ length: ch }, () => new Float32Array(n));
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) planar[c][i] = pcm[i * ch + c] / 32768;
    format = 'MS ADPCM';
  } else if (tag === 1 || tag === 3) {
    const bits = fmt.bits, bps = bits >> 3;
    if (tag === 1 && ![8, 16, 24, 32].includes(bits)) return { problem: bits + '-bit PCM: 8, 16, 24 or 32 only' };
    if (tag === 3 && ![32, 64].includes(bits)) return { problem: bits + '-bit float: 32 or 64 only' };
    const frame = bps * ch, n = Math.floor(data.length / frame);
    planar = Array.from({ length: ch }, () => new Float32Array(n));
    const dv = new DataView(data.buffer, data.byteOffset, data.length);
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const p = i * frame + c * bps;
      let v;
      if (tag === 3) v = bits === 32 ? dv.getFloat32(p, true) : dv.getFloat64(p, true);
      else if (bits === 8) v = (data[p] - 128) / 128;
      else if (bits === 16) v = dv.getInt16(p, true) / 32768;
      else if (bits === 24) v = ((data[p] | data[p + 1] << 8 | data[p + 2] << 16) << 8 >> 8) / 8388608;
      else v = dv.getInt32(p, true) / 2147483648;
      planar[c][i] = Number.isFinite(v) ? v : 0;
    }
    format = (tag === 3 ? 'float ' : 'PCM ') + bits + '-bit' + (fmt.tag === 0xfffe ? ' (extensible)' : '');
  } else return { problem: 'WAV format tag ' + tag + ': PCM, float and MS ADPCM only (convert it to 16-bit PCM)' };
  const frames = planar[0].length;
  if (!frames) return { problem: 'the file holds no samples' };
  if (frames / fmt.rate > IMPORT_LIMITS.seconds) return { problem: (frames / fmt.rate).toFixed(1) + ' s: at most ' + IMPORT_LIMITS.seconds + ' s' };
  return { rate: fmt.rate, planar, format, frames };
}

// the project's source file: float32 WAV, interleaved, little endian
export function wav_f32(planar, rate) {
  const ch = planar.length, n = planar[0].length, bytes = n * ch * 4;
  const b = new Uint8Array(44 + bytes), dv = new DataView(b.buffer);
  const w4 = (o, s) => { for (let i = 0; i < 4; i++) b[o + i] = s.charCodeAt(i); };
  w4(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); w4(8, 'WAVE'); w4(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 3, true); dv.setUint16(22, ch, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * ch * 4, true); dv.setUint16(32, ch * 4, true); dv.setUint16(34, 32, true);
  w4(36, 'data'); dv.setUint32(40, bytes, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) dv.setFloat32(44 + (i * ch + c) * 4, planar[c][i], true);
  return b;
}
