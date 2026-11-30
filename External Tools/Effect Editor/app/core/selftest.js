// selftest.js - the Self-test's checks that run in the worker (S0_PLAN 8.1): T1 the module, T2 the readers on OUR
// synthetic samples, T3 their frame tables, T4 the MS-ADPCM decoder. Each output is compared with the golden sha256s
// made at build time on Linux by the NATIVE build (gcc -m32) of the same C file (samples/golden.json). No game data.
import fs from 'node:fs';
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { Sxfx } from './sxfx.js';
import { run_plan } from './plan.js';
import { decode_msadpcm } from './audiofmt.js';
import { Doc, inverse } from '../renderer/doc/text.js';
import { tokenize, join } from '../renderer/doc/tokens.js';
import * as O from '../renderer/doc/ops.js';
import { items_by_line } from '../renderer/doc/view.js';
import { read_effect } from './reading.js';
import { sections } from './effectsini.js';
import { Vorbis, vorbis_info } from './sound/vorbis.js';
import { read_wav } from './sound/wav.js';
import * as RT from './sound/route.js';
import { decode_png } from './assets/png.js';
import { AssetBank } from './assets/assets.js';
import { read_tex, read_s } from './effectfiles.js';
import { p_check, rsd_textures as fc_rsd } from './filechecks.js';
import { bake_budget } from './assets/budget.js';

const sha = b => crypto.createHash('sha256').update(b).digest('hex');

export function plan_lines(samples_dir) {
  return fs.readFileSync(nodePath.join(samples_dir, 'plan.txt'), 'latin1').split('\n')
    .map(l => l.replace(/\$S\//g, samples_dir.replace(/\\/g, '/') + '/'));
}

// a WAV of MS ADPCM (as ffmpeg writes it): its format and data chunks
export function read_adpcm_wav(b) {
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(o + 8), channels: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), block: b.readUInt16LE(o + 20),
                              per_block: b.readUInt16LE(o + 26), coefs: Array.from({ length: b.readUInt16LE(o + 28) }, (_, i) => [b.readInt16LE(o + 30 + 4 * i), b.readInt16LE(o + 32 + 4 * i)]) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + n);
    o += 8 + n + (n & 1);
  }
  return { fmt, data };
}

export function run_worker_checks(app_dir) {
  const res = [];
  const add = (id, name, ok, detail) => res.push({ id, name, ok, detail });
  const wasm_path = nodePath.join(app_dir, 'wasm', 'sxfx.wasm');
  const samples = nodePath.join(app_dir, 'samples');
  let golden = null, sx = null;
  const out = { checks: res, golden: null, ogg: null };
  try { golden = JSON.parse(fs.readFileSync(nodePath.join(samples, 'golden.json'), 'utf8')); out.golden = { ogg: golden.ogg, gl: golden.gl }; } catch (e) { add('T1', 'golden outputs', false, 'samples/golden.json: ' + e.message); return out; }
  try { out.ogg = new Uint8Array(fs.readFileSync(nodePath.join(samples, 'tone.ogg'))); } catch (e) { out.ogg = null; }
  try {
    const bytes = fs.readFileSync(wasm_path);
    const src = fs.readFileSync(nodePath.join(app_dir, 'wasm', 'SOURCE'), 'utf8');
    const h = sha(bytes);
    const ok = src.includes('sxfx.wasm sha256 ' + h) && golden.wasm_sha256 === h;
    sx = Sxfx.loadSync(bytes);
    add('T1', 'the reader module (sxfx.wasm)', ok, 'sha256 ' + h.slice(0, 16) + '..., ' + bytes.length + ' bytes; ' + (src.split('\n')[0] || '') +
        (ok ? '' : '; expected ' + String(golden.wasm_sha256).slice(0, 16)));
  } catch (e) { add('T1', 'the reader module (sxfx.wasm)', false, String(e && e.message || e)); return out; }
  let recs;
  try { recs = run_plan(sx, plan_lines(samples), p => { try { return fs.readFileSync(p); } catch (e) { return null; } }); }
  catch (e) { add('T2', 'readers on the samples', false, String(e && e.message || e)); return out; }
  const got = recs.map(r => sha(r));
  const kinds = golden.kinds || [];
  const cmp = (pred) => { let n = 0, bad = []; got.forEach((h, i) => { if (!pred(kinds[i])) return; n++; if (h !== golden.records[i]) bad.push(i); }); return [n, bad]; };
  const [n2, bad2] = cmp(k => k !== 'frame');
  add('T2', 'readers on the samples: effects, sounds, scripts with and without loop keys, refusals, cameras, limits', got.length === golden.records.length && bad2.length === 0,
      n2 + ' outputs equal the native build\'s' + (bad2.length ? '; DIFFER at ' + bad2.slice(0, 8).join(', ') : '') + (got.length !== golden.records.length ? '; ' + got.length + ' outputs, golden ' + golden.records.length : ''));
  const [n3, bad3] = cmp(k => k === 'frame');
  add('T3', 'frame tables of the samples (1, 3 and 6 targets)', bad3.length === 0 && n3 > 0, n3 + ' frames equal the native build\'s' + (bad3.length ? '; DIFFER at ' + bad3.slice(0, 8).join(', ') : ''));
  try {
    const w = read_adpcm_wav(fs.readFileSync(nodePath.join(samples, 'tone_adpcm.wav')));
    const pcm = decode_msadpcm(w.data, w.fmt.channels, w.fmt.block, w.fmt.coefs);
    const h = sha(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
    add('T4', 'MS-ADPCM decoder (a synthetic tone)', h === golden.adpcm_pcm_sha256, pcm.length + ' samples, sha256 ' + h.slice(0, 16) + '... (ffmpeg\'s decode: ' + String(golden.adpcm_pcm_sha256).slice(0, 16) + '...)');
  } catch (e) { add('T4', 'MS-ADPCM decoder (a synthetic tone)', false, String(e && e.message || e)); }
  // T9 (S1): the Document model's round trip and one edit on our samples, read back by the wasm the DLL's way
  try {
    const ini = fs.readFileSync(nodePath.join(samples, 'effects.ini'));
    sx.sounds(ini);
    const secs = sections(ini.toString('latin1')).filter(x => x.what === 'effect');
    const bad = [];
    let n = 0;
    for (const [file, num] of [['S_ALL.txt', null], ['S_LOOP.txt', null]]) {
      const text = fs.readFileSync(nodePath.join(samples, file)).toString('latin1');
      const name = file.replace(/\.txt$/, '');
      const sec = secs.find(x => /play\s*=\s*(\S+)/i.test(x.text) && /play\s*=\s*(\S+)/i.exec(x.text)[1].toLowerCase() === name.toLowerCase());
      if (!sec) { bad.push(file + ': no section'); continue; }
      const d = new Doc(text);
      if (d.text() !== text || !d.lines.every((l, i) => join(tokenize(l.body, i === 0)) === l.body)) bad.push(file + ': round trip');
      const r0 = read_effect(sx, text, sec.text, sec.number);
      if (!r0.ok) { bad.push(file + ': not usable'); continue; }
      const items = items_by_line(r0.script.items);
      const [line, it] = [...items].find(([, x]) => !x.noframe && x.to + 1 < r0.script.length && !x.each) || [];
      if (!line) { bad.push(file + ': no line to move'); continue; }
      const sp = O.move(d, [line - 1], 1, items);
      const r1 = read_effect(sx, d.text(), sec.text, sec.number);
      const got = items_by_line(r1.script.items).get(line);
      if (!r1.ok || !got || got.from !== it.from + 1 || got.to !== it.to + 1) bad.push(file + ': the moved line reads ' + (got ? got.from + '-' + got.to : 'nothing'));
      for (const p of inverse(sp)) d.apply(p);
      if (d.text() !== text) bad.push(file + ': undo');
      n++;
    }
    add('T9', 'the editor\'s text model on the samples: round trip, one edit read back the DLL\'s way, undo', bad.length === 0, n + ' sample scripts' + (bad.length ? '; ' + bad.join('; ') : ': bytes, tokens, the move read back +1, undo to the bytes'));
  } catch (e) { add('T9', 'the editor\'s text model on the samples', false, String(e && e.message || e)); }
  run_s3_checks(app_dir, add, out);
  run_s4_checks(app_dir, add, out, sx);
  return out;
}

// (S3) T11a the Vorbis encoder on our bundled tone (the page decodes the result), T11b our WAV parser on the bundled WAV
// files (the page decodes the other formats with Chromium), T11d the route reader on the bundled fixtures
export function run_s3_checks(app_dir, add, out) {
  const S = nodePath.join(app_dir, 'samples', 's3');
  let g;
  try { g = JSON.parse(fs.readFileSync(nodePath.join(S, 'golden_s3.json'), 'utf8')); } catch (e) { add('T11a', 'the Vorbis encoder (sxv.wasm)', false, 'samples/s3/golden_s3.json: ' + e.message); return; }
  out.s3 = { golden: g, ogg: null, files: {} };
  try {
    const wb = fs.readFileSync(nodePath.join(app_dir, 'wasm', 'sxv.wasm'));
    const src = fs.readFileSync(nodePath.join(app_dir, 'wasm', 'SXV_SOURCE'), 'utf8');
    const lic = ['libvorbis-COPYING.txt', 'libogg-COPYING.txt'].every(n => fs.existsSync(nodePath.join(app_dir, 'wasm', 'LICENSES', n)));
    const V = Vorbis.loadSync(wb);
    const tb = fs.readFileSync(nodePath.join(S, 'tone.f32'));
    const tone = new Float32Array(tb.buffer.slice(tb.byteOffset, tb.byteOffset + tb.length));
    const t0 = Date.now();
    const e = V.encode([tone], 44100, g.tone.quality, g.tone.serial), e2 = V.encode([tone], 44100, g.tone.quality, g.tone.serial);
    const ms = Date.now() - t0;
    const h = sha(e.ogg), info = vorbis_info(e.ogg), same = sha(e2.ogg) === h;
    out.s3.ogg = e.ogg;
    const okHdr = src.includes('sxv.wasm sha256 ' + sha(wb)) && lic && same && info.channels === 1 && info.rate === 44100 && Math.abs(info.frames - g.tone.frames) <= 256;
    add('T11a', 'the Vorbis encoder (sxv.wasm, libvorbis 1.3.7 + libogg 1.3.6; licences in wasm/LICENSES)', okHdr,
        'sha256 ' + sha(wb).slice(0, 16) + '...; the bundled 1 s tone -> ' + e.ogg.length + ' bytes in ' + ms + ' ms (twice), ' + (same ? 'byte-identical twice' : 'TWO ENCODES DIFFER') + '; ' +
        (h === g.tone.ogg_sha256 ? 'the same bytes as the Linux build' : 'differs from the Linux build\'s bytes (' + g.tone.ogg_sha256.slice(0, 16) + '...): still valid (the math library of this platform; harmless, the manifest records the bytes written)') +
        '; header ' + (info.problem || info.channels + ' ch, ' + info.rate + ' Hz, ' + info.frames + ' frames') + (lic ? '' : '; LICENCE FILES MISSING') + '; the page decodes it (T11a-dec)');
  } catch (e) { add('T11a', 'the Vorbis encoder (sxv.wasm)', false, 'the encoder did not load or run: ' + String(e && e.message || e) + ' (sounds cannot be exported or installed)'); }
  // T11b (WAV part): our parser; the bytes of the other formats go to the page
  const rows = [];
  let ok = true;
  for (const [name, f] of Object.entries(g.files)) {
    let b;
    try { b = fs.readFileSync(nodePath.join(S, name)); } catch (e) { rows.push(name + ': MISSING'); ok = false; continue; }
    if (sha(b) !== f.sha256) { rows.push(name + ': NOT THE BUNDLED FILE'); ok = false; continue; }
    if (!/\.wav$/.test(name)) { out.s3.files[name] = new Uint8Array(b); continue; }
    const w = read_wav(new Uint8Array(b));
    if (w.problem) { rows.push(name + ': ' + w.problem); ok = false; continue; }
    const n = w.frames * 44100 / w.rate;
    let pk = 0; for (const c of w.planar) for (const v of c) pk = Math.max(pk, Math.abs(v));
    const good = w.planar.length === f.channels && Math.abs(n - f.frames) <= 256 && Math.abs(pk - f.peak) <= 0.02;
    if (!good) ok = false;
    rows.push(name + ' ' + (good ? 'ok' : 'WRONG') + ' (' + w.format + ', ' + w.rate + ' Hz, ' + w.planar.length + ' ch, peak ' + pk.toFixed(3) + ')');
  }
  add('T11b-wav', 'sound import: our WAV parser on the bundled WAV files (s16, s24 at 48 kHz, float32, MS ADPCM)', ok, rows.join('; '));
  // T11d: the route reader on the bundled fixtures (a toml, a 7th Heaven profile, three mod.xml)
  try {
    const F = nodePath.join(S, 'route');
    const rd = { read: p => { try { return fs.readFileSync(p); } catch (e) { return null; } }, list: p => { try { return fs.readdirSync(p); } catch (e) { return null; } }, iro: () => null,
                 join: nodePath.join, dirname: nodePath.dirname, basename: nodePath.basename };
    const r = RT.read_route(rd, { game: nodePath.join(F, 'game'), mod_dir: nodePath.join(F, '7H', 'mods', 'FF7 SpellExt') });
    const keys = r.banners.map(b => b.key);
    const good = r.mods.length === 3 && r.effective.use_external_sfx.value === false && /New Threat/.test(r.effective.use_external_sfx.from) && r.effective.external_sfx_always_centered.value === true && keys.includes('silent') && keys.includes('centred') && !keys.includes('path');
    add('T11d', 'the sound route reader on bundled fixtures (FFNx.toml, a 7th Heaven profile, three mod.xml; the last mod wins)', good,
        r.mods.length + ' active mods; use_external_sfx = ' + r.effective.use_external_sfx.value + ' (' + r.effective.use_external_sfx.from + '), always centred = ' + r.effective.external_sfx_always_centered.value + '; banners: ' + keys.join(', '));
  } catch (e) { add('T11d', 'the sound route reader on bundled fixtures', false, String(e && e.message || e)); }
}

// (S4) T12a PNG decodes, T12b the sheet, T12c the model and the ring, T12f the bake: the bundled samples (ours, no game data)
// through the app's own asset code; each output's sha256 against the golden made on Linux (where tests/s4 proves the
// writers byte-equal to the project's Python ones). T12d (install) is main's (ipc.js), T12e (Fighters) the page's.
export function run_s4_checks(app_dir, add, out, sx) {
  const S = nodePath.join(app_dir, 'samples', 's4');
  let g;
  try { g = JSON.parse(fs.readFileSync(nodePath.join(S, 'golden_s4.json'), 'utf8')); } catch (e) { add('T12', 'the S4 samples', false, 'samples/s4/golden_s4.json: ' + e.message); return; }
  out.s4 = { golden: { bake: g.bake } };
  try {
    const rows = []; let ok = true;
    for (const [n, x] of Object.entries(g.png)) { const d = decode_png(fs.readFileSync(nodePath.join(S, 'png', n))); const good = !d.problem && d.w === x.w && d.h === x.h && sha(d.rgba) === x.rgba_sha256; if (!good) ok = false; rows.push(n + (good ? ' ok' : ' DIFFERS' + (d.problem ? ' (' + d.problem + ')' : ''))); }
    const bad = decode_png(Buffer.from('not a png at all')); if (!bad.problem) ok = false;
    add('T12a', 'PNG import: our decoder (Node zlib) on the bundled PNGs (grey 1/16-bit, RGB with a key, palette with tRNS, grey+alpha 16, RGBA Adam7, gAMA ignored)', ok, rows.join('; ') + '; a broken file refused: ' + (bad.problem || 'NOT REFUSED'));
  } catch (e) { add('T12a', 'PNG import', false, String(e && e.message || e)); }
  const bank = new AssetBank();
  const load = (a, dir) => { for (const s of a.sources) bank.put(fs.readFileSync(nodePath.join(dir, s.file)), s.sha256); };
  const check = (id, name, key, dir, extra) => {
    try {
      const x = g[key]; load(x.asset, dir);
      const r = bank.build(x.asset);
      if (!r.ok) { add(id, name, false, 'not built: ' + r.problem); return null; }
      const rows = r.files.map(f => f.name + (x.files[f.name] === f.sha256 ? ' = golden' : ' DIFFERS (' + f.sha256.slice(0, 12) + ' / ' + String(x.files[f.name]).slice(0, 12) + ')'));
      const eq = r.files.length === Object.keys(x.files).length && r.files.every(f => x.files[f.name] === f.sha256);
      const more = extra ? extra(r) : { ok: true, text: '' };
      add(id, name, eq && more.ok, rows.join(', ') + (more.text ? '; ' + more.text : ''));
      return r;
    } catch (e) { add(id, name, false, String(e && e.message || e)); return null; }
  };
  check('T12b', 'a sheet from 16 bundled PNG frames (the DLL\'s colour reduction, 1 + 1 palette rows, the .TEX and .S writers)', 'sheet', nodePath.join(S, 'frames'), r => {
    const t = read_tex(Buffer.from(r.files.find(f => f.kind === 'tex').bytes)), s = read_s(Buffer.from(r.files.find(f => f.kind === 's').bytes));
    return { ok: t.rows === 2 && t.base === 0xff && s.count === 16, text: 'read back: ' + t.w + ' x ' + t.h + ', ' + t.rows + ' rows, base row 0x' + t.base.toString(16) + '; ' + s.count + ' pages' };
  });
  check('T12c', 'a model from the bundled OBJ + MTL + PNG (.P, .RSD, .TEX writers) and a ring morph (.P with its box, .MRF)', 'model', S, r => {
    const p = Buffer.from(r.files.find(f => f.kind === 'p').bytes), rt = fc_rsd(Buffer.from(r.files.find(f => f.kind === 'rsd').bytes), 8), pc = p_check(p, rt.ntex);
    const ring = (() => { const x = g.ring; const rr = bank.build(x.asset); if (!rr.ok) return { ok: false, text: 'ring: ' + rr.problem }; const eq = rr.files.every(f => x.files[f.name] === f.sha256); const m = sx ? sx.morphHeader(Buffer.from(rr.files.find(f => f.kind === 'mrf').bytes)) : {}; return { ok: eq && !m.why && !m.bad_value && m.sets === 12, text: 'ring ' + rr.files.map(f => f.name + (x.files[f.name] === f.sha256 ? ' = golden' : ' DIFFERS')).join(', ') + ' (the DLL\'s morph header check: ' + (m.why || m.sets + ' sets of ' + m.verts + ' vertices') + ')' }; })();
    return { ok: !pc.bad && rt.ntex === 1 && ring.ok, text: 'p_check ' + (pc.bad ? pc.why : '0') + ', NTEX ' + rt.ntex + '; ' + ring.text };
  });
  try {
    const x = g.bake;
    const r = bank.build(x.asset);
    const text = r.ok ? r.lines.join('\n') : '';
    let bud = null;
    if (r.ok && sx) bud = bake_budget(sx, 'file 0 = XSTS00.TIM XSTS00.SPT blend=add\nlength = 20\n' + r.lines.join('\n') + '\n');
    add('T12f', 'the particle baker (seeded, integer random): the bundled emitter\'s block, text-equal to the golden; the DLL\'s reader takes every line', r.ok && sha(text) === x.sha256 && bud && bud.ok,
        r.ok ? r.lines.length + ' lines, sha256 ' + sha(text).slice(0, 16) + (sha(text) === x.sha256 ? ' = golden' : ' DIFFERS from ' + x.sha256.slice(0, 16)) + '; the reader: ' + (bud ? (bud.ok ? bud.lines + ' timeline lines, at most ' + Math.max(...bud.per.map(q => q.draws)) + ' sprite draws a frame at 1-6 targets' : (bud.problem || bud.over.join('; '))) : 'not run') : 'not built: ' + r.problem);
  } catch (e) { add('T12f', 'the particle baker', false, String(e && e.message || e)); }
}
