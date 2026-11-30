// make_s4_samples.mjs (S4) - the Self-test's own S4 samples (no game data: everything here is drawn or written by this
// file) and their golden outputs, made on Linux where tests/s4 proves the writers equal to the project's Python:
//   app/samples/s4/png/*.png         tiny PNGs of several types (copied from tests/s4's fixtures, our encoder's)
//   app/samples/s4/frames/fNN.png    16 frames of 64 x 64 with soft alpha (a flipbook)
//   app/samples/s4/cube.obj/.mtl/.png  a textured cube with a second, plain material
//   app/samples/s4/golden_s4.json    the sha256s of the decodes, the sheet's TEX/S, the model's P/RSD/TEX, the ring's P/MRF, the bake
//   node build/make_s4_samples.mjs [FIXTURE_DIR]
import fs from 'node:fs';
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { encode_png, decode_png } from '../app/core/assets/png.js';
import { AssetBank } from '../app/core/assets/assets.js';
const ROOT = nodePath.resolve(import.meta.dirname, '..');
const S = nodePath.join(ROOT, 'app', 'samples', 's4');
const FX = process.argv[2] || nodePath.join(ROOT, 'tests', '_work', 's4', 'png');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(nodePath.join(S, 'png'), { recursive: true }); fs.mkdirSync(nodePath.join(S, 'frames'), { recursive: true });
const g = { png: {}, frames: [], sheet: {}, model: {}, ring: {}, bake: {} };
for (const n of ['t0_d1_i0.png', 't0_d16_i1.png', 't2_d8_i1_trns.png', 't3_d4_i0_trns.png', 't4_d16_i0.png', 't6_d8_i1.png', 't6_gama.png']) {
  const b = fs.readFileSync(nodePath.join(FX, n)); fs.writeFileSync(nodePath.join(S, 'png', n), b);
  const d = decode_png(b); if (d.problem) throw new Error(n + ': ' + d.problem);
  g.png[n] = { w: d.w, h: d.h, rgba_sha256: sha(d.rgba) };
}
// 16 frames: a burst that grows and fades (premultiplied-friendly soft alpha)
for (let f = 0; f < 16; f++) {
  const w = 64, h = 64, p = new Uint8Array(w * h * 4), r0 = 6 + f * 1.6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 31.5, y - 31.5) / r0, o = 4 * (y * w + x);
    if (d >= 1) continue;
    const a = Math.round(255 * Math.min(1, 1.6 * (1 - d)) * (1 - f / 18));
    p.set([255, Math.round(230 - 150 * d), Math.round(120 * (1 - d) * (1 - f / 16)), a], o);
  }
  const b = encode_png(w, h, p), n = 'f' + String(f).padStart(2, '0') + '.png';
  fs.writeFileSync(nodePath.join(S, 'frames', n), b); g.frames.push(n);
}
// a cube: material "skin" textured (cube.png), material "edge" plain (Kd)
const obj = ['# a test cube (S4 samples)', 'mtllib cube.mtl', 'o cube'];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) obj.push('v ' + x + ' ' + y + ' ' + z);
obj.push('vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1', 'usemtl skin');
const faces = [[1, 2, 4, 3], [5, 7, 8, 6], [1, 5, 6, 2], [3, 4, 8, 7]];
for (const f of faces) obj.push('f ' + f.map((v, i) => v + '/' + (i + 1)).join(' '));
obj.push('usemtl edge', 'f 1 3 7 5', 'f -7 -3 -4 -8');
fs.writeFileSync(nodePath.join(S, 'cube.obj'), obj.join('\n') + '\n');
fs.writeFileSync(nodePath.join(S, 'cube.mtl'), 'newmtl skin\nKd 1 1 1\nmap_Kd cube.png\nnewmtl edge\nKd 0.2 0.6 1.0\n');
const tp = new Uint8Array(16 * 16 * 4); for (let i = 0; i < 256; i++) tp.set([(i & 15) * 16, (i >> 4) * 16, 200, (i % 5) ? 255 : 0], 4 * i);
fs.writeFileSync(nodePath.join(S, 'cube.png'), encode_png(16, 16, tp));
// the golden builds, through the app's own asset bank (the same code the editor runs)
const bank = new AssetBank();
const src = (dir, names) => names.map(n => { const b = fs.readFileSync(nodePath.join(dir, n)); return { file: n, sha256: bank.put(b).sha256 }; });
const sheet = { id: 'burst', kind: 'sheet', stem: 'XSTS0', sources: src(nodePath.join(S, 'frames'), g.frames), sheet: { from: 'frames', blend: 'add', pivot: [0.5, 0.5], trim: true, scale: 100, alpha_cut: 32, premultiply: true, black_clear: false, rows: { mode: 'shared', recolour: [{ hue: 180 }] } } };
const model = { id: 'cube', kind: 'model', stem: 'XSTM0', sources: src(S, ['cube.obj', 'cube.mtl', 'cube.png']), model: { blend: 'add', axes: 'y-up', fit: 600, units: 1, cull: false, clamp: false } };
const ringa = { id: 'ring', kind: 'morph', stem: 'XSTM1', sources: [], gen: { type: 'ring', segments: 24, inner: '100>900', outer: '180>1100', height: '0>40', sets: 12 }, model: { blend: 'add' } };
const parts = { id: 'sparks', kind: 'particles', sources: [], bake: { file: 0, count: 20, seed: 7, length: 20, birth: [0, 4], life: [6, 10], at: 'target', bone: 1, shape: 'disc', radius: 60, dir: [0, -1, 0], speed: [20, 40], spread: 40, gravity: 3, drag: 0.05, scale: [80, 20], scale_rand: 10, rot: [0, 90], colour: [[255, 220, 120], [0, 0, 0]], page: { mode: 'life', a: 0, b: 15 }, segments: 2 } };
for (const [k, a] of [['sheet', sheet], ['model', model], ['ring', ringa]]) {
  const r = bank.build(a); if (!r.ok) throw new Error(k + ': ' + r.problem);
  g[k] = { asset: a, files: Object.fromEntries(r.files.map(f => [f.name, f.sha256])) };
}
const b = bank.build(parts); if (!b.ok) throw new Error('bake: ' + b.problem);
g.bake = { asset: parts, sha256: sha(b.lines.join('\n')), lines: b.lines.length, fnv: b.fnv };
fs.writeFileSync(nodePath.join(S, 'golden_s4.json'), JSON.stringify(g, null, 1) + '\n');
console.log('samples/s4: ' + Object.keys(g.png).length + ' PNGs, ' + g.frames.length + ' frames, sheet ' + Object.keys(g.sheet.files).join(' ') + ', model ' + Object.keys(g.model.files).join(' ') + ', ring ' + Object.keys(g.ring.files).join(' ') + ', bake ' + g.bake.lines + ' lines');
