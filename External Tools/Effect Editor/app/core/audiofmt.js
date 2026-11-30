// audiofmt.js - the game's own sounds: data/sound/audio.fmt (the records) and audio.dat (the MS-ADPCM data), read only;
// an integer MS-ADPCM decoder to 16-bit PCM (checked against ffmpeg's adpcm_ms in tests/regress/r13_adpcm.mjs).
// audio.fmt (S3a, READ FROM CODE: the game's loader FUN_00746139, CF 438340-438360, S3_PLAN 2.6): 750 (0x2ee) records in
// file order; each is 0x18 bytes (u32 length, u32 offset into audio.dat, 16 bytes of loop data: the loop dword, then two
// more dwords), then the 18-byte WAVEFORMATEX, then cbSize more bytes ONLY when wFormatTag == 2. The table has 751
// (0x2ef) slots and players index it by id - 1, so sound id N = record N - 1 and 751 is never filled.
export const FMT_RECORDS = 0x2ee;
export const BIG_SOUND = 0x20000;   // kind 0x20 sounds over this size play on channel 6 (00745606), unless looped
const u16 = (d, o) => d[o] | d[o + 1] << 8;
const i16 = (d, o) => u16(d, o) << 16 >> 16;
const u32 = (d, o) => (d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24) >>> 0;
export function read_fmt(d) {
  const recs = [];
  let o = 0, short = false;
  for (let i = 0; i < FMT_RECORDS; i++) {
    if (o + 42 > d.length) { short = true; break; }
    const length = u32(d, o), offset = u32(d, o + 4);
    const loop = [u32(d, o + 8), u32(d, o + 12), u32(d, o + 16), u32(d, o + 20)];
    const r = { index: i, id: i + 1, at: o, length, offset, loop, looped: loop[0] !== 0, tag: u16(d, o + 24), channels: u16(d, o + 26),
                rate: u32(d, o + 28), avg: u32(d, o + 32), block: u16(d, o + 36), bits: u16(d, o + 38), cb: u16(d, o + 40),
                per_block: 0, coefs: [] };
    const extra = r.tag === 2 ? r.cb : 0;
    if (o + 42 + extra > d.length) { short = true; break; }
    if (r.tag === 2 && extra >= 4) {
      r.per_block = u16(d, o + 42);
      const nc = u16(d, o + 44);
      for (let k = 0; k < nc && k < 7 && 46 + 4 * k + 4 <= 42 + extra; k++) r.coefs.push([i16(d, o + 46 + 4 * k), i16(d, o + 48 + 4 * k)]);
    }
    // the size class the kind-0x20 player uses (00745606): channel 6 when over 0x20000 and not looped
    r.big = r.length > BIG_SOUND && !r.looped;
    o += 42 + extra;
    recs.push(r);
  }
  return { records: recs, end: o, size: d.length, short };
}
export const record_of_id = (fmt, id) => (id >= 1 && id <= fmt.records.length ? fmt.records[id - 1] : null);

const ADAPT = [230, 230, 230, 230, 307, 409, 512, 614, 768, 614, 512, 409, 307, 230, 230, 230];
const COEF_STD = [[256, 0], [512, -256], [0, 0], [192, 64], [240, 0], [460, -208], [392, -232]];
const clamp16 = v => (v > 32767 ? 32767 : v < -32768 ? -32768 : v);

// MS-ADPCM blocks -> Int16Array, interleaved by channel. Every whole nibble of every block is decoded (a short last
// block gives what it holds).
export function decode_msadpcm(data, channels, block, coefs) {
  const C = coefs && coefs.length ? coefs : COEF_STD;
  const head = 7 * channels;
  const perFull = (block - head) * 2 / channels + 2;
  const blocks = Math.ceil(data.length / block);
  const out = new Int16Array(blocks * perFull * channels);
  let w = 0;
  const c1 = new Int32Array(2), c2 = new Int32Array(2), delta = new Int32Array(2), s1 = new Int32Array(2), s2 = new Int32Array(2);
  for (let b = 0; b < blocks; b++) {
    const o = b * block, end = Math.min(o + block, data.length);
    if (end - o < head) break;
    for (let ch = 0; ch < channels; ch++) {
      const p = data[o + ch]; const k = p < C.length ? p : 0;
      c1[ch] = C[k][0]; c2[ch] = C[k][1];
      const at = o + channels;
      delta[ch] = (data[at + 2 * ch] | data[at + 2 * ch + 1] << 8) << 16 >> 16;
      s1[ch] = (data[at + 2 * channels + 2 * ch] | data[at + 2 * channels + 2 * ch + 1] << 8) << 16 >> 16;
      s2[ch] = (data[at + 4 * channels + 2 * ch] | data[at + 4 * channels + 2 * ch + 1] << 8) << 16 >> 16;
    }
    for (let ch = 0; ch < channels; ch++) out[w++] = s2[ch];
    for (let ch = 0; ch < channels; ch++) out[w++] = s1[ch];
    let ch = 0;
    for (let i = o + head; i < end; i++) {
      for (const nib of [data[i] >> 4, data[i] & 15]) {
        const pred = ((s1[ch] * c1[ch] + s2[ch] * c2[ch]) / 256) | 0;   // C division: toward zero (the MS reference, ffmpeg)
        const sn = nib >= 8 ? nib - 16 : nib;
        const v = clamp16(pred + sn * delta[ch]);
        s2[ch] = s1[ch]; s1[ch] = v;
        delta[ch] = (ADAPT[nib] * delta[ch]) >> 8;
        if (delta[ch] < 16) delta[ch] = 16;
        out[w++] = v;
        ch = (ch + 1) % channels;
      }
    }
  }
  return out.subarray(0, w);
}

// a WAV file of one record's data as stored (for ffmpeg in the tests: its own MS-ADPCM decoder reads it)
export function wav_of(rec, data) {
  const fmt = Buffer.alloc(50);
  fmt.writeUInt16LE(2, 0); fmt.writeUInt16LE(rec.channels, 2); fmt.writeUInt32LE(rec.rate, 4);
  fmt.writeUInt32LE(Math.round(rec.rate * rec.block / rec.per_block), 8); fmt.writeUInt16LE(rec.block, 12); fmt.writeUInt16LE(4, 14);
  fmt.writeUInt16LE(32, 16); fmt.writeUInt16LE(rec.per_block, 18); fmt.writeUInt16LE(rec.coefs.length, 20);
  rec.coefs.forEach(([a, b], i) => { fmt.writeInt16LE(a, 22 + 4 * i); fmt.writeInt16LE(b, 24 + 4 * i); });
  const h = Buffer.alloc(12 + 8 + 50 + 8);
  h.write('RIFF', 0); h.writeUInt32LE(4 + 8 + 50 + 8 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(50, 16); fmt.copy(h, 20);
  h.write('data', 70); h.writeUInt32LE(data.length, 74);
  return Buffer.concat([h, data]);
}
