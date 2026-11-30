// make_s3_samples.mjs (S3) - the Self-test's bundled sound samples (app/samples/s3/), made from OUR OWN synthetic signals
// (no game data): tone.f32 (1 s, 440 Hz + 2nd harmonic, mono float32 at 44.1 kHz) for T11a, and tiny import files for
// T11b made by ffmpeg from a 0.5 s synthetic chirp: WAV s16/s24/f32/MS-ADPCM, FLAC, MP3, Ogg Vorbis, Opus, AAC (m4a).
// golden_s3.json: the wasm encode of tone.f32 (sha256, frames), and per file the frames and peak ffmpeg decodes at
// 44.1 kHz. The route fixtures (route/) are hand-written text. Run at build time on Linux:
//   node build/make_s3_samples.mjs
import fs from 'node:fs';
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Vorbis } from '../app/core/sound/vorbis.js';
const ROOT = nodePath.resolve(import.meta.dirname, '..'), S = nodePath.join(ROOT, 'app', 'samples', 's3');
fs.mkdirSync(S, { recursive: true });
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const R = 44100;
const tone = new Float32Array(R); for (let i = 0; i < R; i++) { const t = i / R; tone[i] = 0.4 * Math.sin(2 * Math.PI * 440 * t) + 0.1 * Math.sin(2 * Math.PI * 880 * t); }
for (let i = 0; i < 441; i++) { tone[i] *= i / 441; tone[R - 1 - i] *= i / 441; }
fs.writeFileSync(nodePath.join(S, 'tone.f32'), Buffer.from(tone.buffer));
const V = Vorbis.loadSync(fs.readFileSync(nodePath.join(ROOT, 'app', 'wasm', 'sxv.wasm')));
const e = V.encode([tone], R, 0.5, 54845);
const tmp = nodePath.join(ROOT, 'build', 'out', 's3_tmp'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
const ff = a => execFileSync('/usr/bin/ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { maxBuffer: 1 << 28 });
const dec = p => { const b = ff(['-i', p, '-ar', String(R), '-f', 'f32le', '-acodec', 'pcm_f32le', 'pipe:1']); const f = new Float32Array(b.buffer, b.byteOffset, b.length >> 2); let pk = 0; for (const v of f) pk = Math.max(pk, Math.abs(v)); return { samples: f.length, peak: pk }; };
fs.writeFileSync(nodePath.join(tmp, 'tone.ogg'), e.ogg);
const td = dec(nodePath.join(tmp, 'tone.ogg'));
const chirp = new Float32Array(R / 2); for (let i = 0; i < chirp.length; i++) { const t = i / R; chirp[i] = 0.5 * Math.sin(2 * Math.PI * (200 * t + 1600 * t * t)) * Math.min(1, i / 220, (chirp.length - i) / 220); }
const stereo = new Float32Array(chirp.length * 2); for (let i = 0; i < chirp.length; i++) { stereo[2 * i] = chirp[i]; stereo[2 * i + 1] = -0.5 * chirp[i]; }
fs.writeFileSync(nodePath.join(tmp, 'chirp.f32'), Buffer.from(stereo.buffer));
const IN = ['-f', 'f32le', '-ar', String(R), '-ac', '2', '-i', nodePath.join(tmp, 'chirp.f32')];
const files = [
  ['chirp_s16.wav', ['-c:a', 'pcm_s16le']], ['chirp_s24_48k.wav', ['-ar', '48000', '-c:a', 'pcm_s24le']], ['chirp_f32.wav', ['-ac', '1', '-c:a', 'pcm_f32le']],
  ['chirp_adpcm.wav', ['-ac', '1', '-c:a', 'adpcm_ms']], ['chirp.flac', ['-c:a', 'flac']], ['chirp.mp3', ['-c:a', 'libmp3lame', '-b:a', '96k']],
  ['chirp.ogg', ['-c:a', 'libvorbis', '-q:a', '4']], ['chirp.opus', ['-c:a', 'libopus', '-b:a', '64k']], ['chirp.m4a', ['-c:a', 'aac', '-b:a', '96k']],
];
const golden = { made: 'build/make_s3_samples.mjs (ffmpeg ' + String(execFileSync('/usr/bin/ffmpeg', ['-version'])).split('\n')[0].split(' ')[2] + ')',
                 tone: { sha256_f32: sha(fs.readFileSync(nodePath.join(S, 'tone.f32'))), ogg_sha256: sha(e.ogg), ogg_bytes: e.ogg.length, frames: R, decoded_frames: td.samples, peak: td.peak, quality: 0.5, serial: 54845 }, files: {} };
for (const [name, a] of files) {
  const p = nodePath.join(S, name);
  ff([...IN, ...a, p]);
  const d = dec(p);
  const ch = /f32|adpcm/.test(name) ? 1 : 2;
  golden.files[name] = { bytes: fs.statSync(p).size, sha256: sha(fs.readFileSync(p)), channels: ch, frames: d.samples / ch, peak: d.peak, must: /\.wav$|\.ogg$/.test(name) };
}
fs.writeFileSync(nodePath.join(S, 'golden_s3.json'), JSON.stringify(golden, null, 1) + '\n');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify(golden.tone), Object.keys(golden.files).length, 'files');
