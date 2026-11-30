// assets.js - (S4) the project's assets in the worker (S4_PLAN 3.1): the source files by sha256 (the bank), the built
// bytes made again from the sources (deterministic; cached by the asset's own JSON), the names, the file lines
// "Use in script" writes, and what the Assets tab shows (the bytes the installer would write, never the source PNGs).
//   project meta.assets[]: {id, kind: sheet|model|morph|particles, stem, sources: [{file, sha256}], sheet|model|gen|bake: {...}}
import crypto from 'node:crypto';
import { decode_png } from './png.js';
import { build_sheet, frames_from_atlas, natural_sort, SHEET_DEFAULTS } from './sheet.js';
import { parse_obj, parse_mtl } from './obj.js';
import { model_from_obj, model_files, ring, ribbon, gen_groups, morph_from_objs, MODEL_DEFAULTS } from './model.js';
import { bake, block_lines, BAKE_DEFAULTS } from './bake.js';
import { fnv } from '../../renderer/bakeblock.js';

export const sha = b => crypto.createHash('sha256').update(b).digest('hex');
export const ASSETS_MAX = 36, SOURCE_MAX = 64 << 20, SOURCES_MAX = 600;
export const KIND_LETTER = { sheet: 'S', model: 'M', morph: 'M' };
export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/, FILE_RE = /^[A-Za-z0-9 _().,+-]{1,80}\.(png|obj|mtl)$/i;
// the files' names (S4_PLAN 3.1): <P>S<n><page>.TEX, <P>S<n>0.S; <P>M<n>.RSD/.P/.MRF, <P>M<n>T<k>.TEX; uppercase 8.3
export const MAGIC_NAME = /^[A-Z][A-Z0-9_-]{0,7}\.(TEX|S|RSD|P)$/, MRF_NAME = /^[A-Z][A-Z0-9_-]{0,7}\.MRF$/;
const INDEX = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function stem_for(prefix, kind, taken) {
  const L = KIND_LETTER[kind];
  if (!L) return null;
  for (const c of INDEX) { const s = String(prefix).toUpperCase() + L + c; if (!taken.some(t => String(t).toUpperCase() === s)) return s; }
  return null;
}

export class AssetBank {
  constructor() { this.src = new Map(); this.built = new Map(); this.decoded = new Map(); }
  put(bytes, sha256) {
    const b = Buffer.from(bytes);
    if (b.length > SOURCE_MAX) return { problem: 'larger than 64 MB: not imported' };
    const h = sha(b);
    if (sha256 && sha256 !== h) return { problem: 'its sha256 is not the recorded one (the file changed)' };
    this.src.set(h, b);
    if (this.src.size > 4000) this.src.delete(this.src.keys().next().value);
    return { sha256: h, bytes: b.length };
  }
  bytes(h) { return this.src.get(h) || null; }
  png(h) {
    if (this.decoded.has(h)) return this.decoded.get(h);
    const b = this.bytes(h);
    const r = b ? decode_png(b) : { problem: 'the source is not loaded' };
    if (this.decoded.size > 800) this.decoded.clear();
    this.decoded.set(h, r);
    return r;
  }
  text(h) { const b = this.bytes(h); return b ? b.toString('latin1') : null; }
  // one asset built: {ok, problem, files: [{name, bytes, sha256, kind}], info, notes, preview, use}
  build(a) {
    const key = JSON.stringify(a);
    if (this.built.has(key)) return this.built.get(key);
    let r;
    try { r = build_asset(this, a); } catch (e) { r = { ok: false, problem: 'not built: ' + String(e && e.message || e) }; }
    if (r.files) for (const f of r.files) { f.sha256 = sha(f.bytes); f.size = f.bytes.length; }
    if (this.built.size > 64) this.built.clear();
    this.built.set(key, r);
    return r;
  }
}

export function check_asset(a) {
  if (!a || typeof a !== 'object' || !ID_RE.test(a.id || '')) return 'an asset without its id';
  if (!['sheet', 'model', 'morph', 'particles'].includes(a.kind)) return a.id + ': not an asset kind (' + a.kind + ')';
  if (a.kind !== 'particles' && !/^[A-Z]{3}[SM][0-9A-Z]$/.test(a.stem || '')) return a.id + ': its stem is the prefix, S or M, and one character (' + a.stem + ')';
  if (!Array.isArray(a.sources) || a.sources.length > SOURCES_MAX) return a.id + ': its sources are not a list';
  for (const s of a.sources) if (!s || !FILE_RE.test(s.file || '') || !/^[0-9a-f]{64}$/.test(s.sha256 || '')) return a.id + ': a source without its name or sha256';
  return null;
}

function build_asset(bank, a) {
  const why = check_asset(a);
  if (why) return { ok: false, problem: why };
  const src = a.sources.map(s => ({ file: s.file, sha256: s.sha256, ext: s.file.split('.').pop().toLowerCase() }));
  const missing = src.filter(s => !bank.bytes(s.sha256));
  if (missing.length) return { ok: false, problem: 'not loaded: ' + missing.map(s => s.file).join(', ') + ' (open the project folder again)' };
  if (a.kind === 'sheet') return build_sheet_asset(bank, a, src);
  if (a.kind === 'model') return build_model_asset(bank, a, src);
  if (a.kind === 'morph') return build_morph_asset(bank, a, src);
  if (a.kind === 'particles') { const o = Object.assign({}, BAKE_DEFAULTS, a.bake || {}); const r = bake(o); if (!r.ok) return r; const bl = block_lines(a.id, o.seed, r.lines); return { ok: true, files: [], lines: bl, fnv: fnv(bl), particles: r.particles, info: { lines: r.lines.length, particles: r.particles }, notes: [] }; }
  return { ok: false, problem: 'kind ' + a.kind };
}
function pngs(bank, src) {
  const out = [];
  for (const s of src) { const d = bank.png(s.sha256); if (d.problem) return { problem: s.file + ': ' + d.problem }; out.push(Object.assign({ name: s.file }, d)); }
  return out;
}
function build_sheet_asset(bank, a, src) {
  const o = Object.assign({}, SHEET_DEFAULTS, a.sheet || {});
  const imgs = pngs(bank, natural_sort(src.filter(s => s.ext === 'png').map(s => s.file)).map(f => src.find(s => s.file === f)));
  if (imgs.problem) return { ok: false, problem: imgs.problem };
  if (!imgs.length) return { ok: false, problem: 'no PNG frames' };
  let frames = imgs, opt = Object.assign({}, o);
  if (o.from === 'atlas') {
    const fa = frames_from_atlas(imgs[0], o.grid || {});
    if (fa.problem) return { ok: false, problem: fa.problem };
    frames = fa.frames; opt.atlas = imgs[0]; opt.cells = fa.cells;
  }
  const r = build_sheet(frames, opt);
  if (!r.ok) return { ok: false, problem: r.problem, suggest_scale: r.suggest_scale };
  const files = [{ name: a.stem + '0.S', bytes: r.s, kind: 's' }].concat(r.tex.map((t, p) => ({ name: a.stem + p + '.TEX', bytes: t, kind: 'tex' })));
  const blend = o.blend || 'add', N = r.frames;
  const use = { files: r.tex.map((t, p) => a.stem + p + '.TIM' + (p === 0 ? ' ' + a.stem + '0.SPT' : '') + ' blend=' + blend),
                line: (N > 1 ? '0-' + (N - 1) : '0-14') + ' sprite {K} at=target bone=1 page=' + (N > 1 ? '0>' + (N - 1) : '0') };
  const ignored = [...new Set(imgs.flatMap(i => i.ignored || []))];
  const notes = r.notes.slice();
  if (ignored.length) notes.push('the PNGs\' ' + ignored.join(', ') + ' chunks are ignored: the colours are the files\' numbers, as the DLL takes them');
  notes.push('at scale=100 a texel is 8 battle units: frame 0 is ' + r.frame_sizes[0][0] * 8 + ' x ' + r.frame_sizes[0][1] * 8 + ' units (a stand-in fighter is about 1000 high)');
  return { ok: true, files, notes, use,
           info: { frames: N, pages: r.tex.length, rows: r.rows, colours: r.colours, quads: r.quads, errors: r.errors, frame_sizes: r.frame_sizes, kept_atlas: r.kept_atlas, sources: imgs.map(i => [i.name, i.w, i.h]) },
           preview: { texpages: r.texpages, palettes: r.palettes, pages: r.pages } };
}
function obj_inputs(bank, src) {
  const mtls = {}, textures = {};
  for (const s of src.filter(x => x.ext === 'mtl')) Object.assign(mtls, parse_mtl(bank.text(s.sha256)));
  for (const s of src.filter(x => x.ext === 'png')) { const d = bank.png(s.sha256); if (d.problem) return { problem: s.file + ': ' + d.problem }; textures[s.file] = d; }
  return { mtls, textures };
}
function model_result(a, mf, built, o, extra) {
  if (!mf.ok) return mf;
  const blend = o.blend || 'add';
  const use = extra && extra.sets ? { files: [a.stem + '.RSD blend=' + blend + ' morph=' + a.stem + '.MRF'], line: '0-' + (extra.sets - 1) + ' model {K} at=target bone=ground shape=0>' + (extra.sets - 1) }
                                   : { files: [a.stem + '.RSD blend=' + blend], line: '0-14 model {K} at=target bone=ground' };
  if (blend === 'solid' && use.files[0].includes('blend=solid')) { /* solid: drawn as an opaque model */ }
  return { ok: true, files: mf.files, notes: (built.notes || []).concat(extra && extra.notes || []), use, info: Object.assign({ triangles: built.tris || null }, mf.info), preview: { textures: mf.files.filter(f => f.kind === 'tex').map(f => f.name) } };
}
function build_model_asset(bank, a, src) {
  const o = Object.assign({}, MODEL_DEFAULTS, a.model || {});
  const objs = src.filter(s => s.ext === 'obj');
  if (objs.length !== 1) return { ok: false, problem: 'a model is one OBJ (with its MTL and texture PNGs): ' + objs.length + ' given' };
  const inp = obj_inputs(bank, src);
  if (inp.problem) return { ok: false, problem: inp.problem };
  const obj = parse_obj(bank.text(objs[0].sha256));
  if (obj.problem) return { ok: false, problem: objs[0].file + ': ' + obj.problem };
  const m = model_from_obj(obj, inp.mtls, inp.textures, o);
  if (!m.ok) return m;
  return model_result(a, model_files(a.stem, m.groups, m.textures, o), m, o);
}
function build_morph_asset(bank, a, src) {
  const g = a.gen || {};
  const o = Object.assign({}, MODEL_DEFAULTS, a.model || {});
  if (g.type === 'ring' || g.type === 'ribbon') {
    const r = g.type === 'ring' ? ring(g) : ribbon(g);
    if (!r.ok) return r;
    const tex = src.filter(s => s.ext === 'png');
    const textures = [];
    if (tex.length) { const d = bank.png(tex[0].sha256); if (d.problem) return { ok: false, problem: tex[0].file + ': ' + d.problem }; if (d.w > 256 || d.h > 256) return { ok: false, problem: tex[0].file + ' is ' + d.w + ' x ' + d.h + ': at most 256 a side' }; textures.push(Object.assign({ name: tex[0].file }, d)); }
    return model_result(a, model_files(a.stem, gen_groups(r.tris0, textures.length), textures, o, r.sets), { tris: r.tris0.length, notes: [] }, o, { sets: r.sets.length });
  }
  const objs = natural_sort(src.filter(s => s.ext === 'obj').map(s => s.file)).map(f => src.find(s => s.file === f));
  if (!objs.length) return { ok: false, problem: 'a morph is an OBJ sequence, a ring or a ribbon' };
  const inp = obj_inputs(bank, src);
  if (inp.problem) return { ok: false, problem: inp.problem };
  const parsed = objs.map(s => parse_obj(bank.text(s.sha256)));
  const bad = parsed.findIndex(p => p.problem);
  if (bad >= 0) return { ok: false, problem: objs[bad].file + ': ' + parsed[bad].problem };
  const m = morph_from_objs(parsed, inp.mtls, inp.textures, o);
  if (!m.ok) return m;
  return model_result(a, model_files(a.stem, m.groups, m.textures, o, m.sets), m, o, { sets: m.sets.length });
}

// every built file of the project's assets: {files: [{name, bytes, sha256, asset, kind}], problems, by_asset}
export function build_all(bank, assets) {
  const files = [], problems = [], by_asset = {};
  const seen = new Map();
  for (const a of assets || []) {
    if (a.kind === 'particles') continue;
    const r = bank.build(a);
    by_asset[a.id] = r;
    if (!r.ok) { problems.push(a.id + ': ' + r.problem); continue; }
    for (const f of r.files) {
      const k = f.name.toUpperCase();
      if (seen.has(k)) { problems.push(f.name + ' is made by two assets (' + seen.get(k) + ', ' + a.id + ')'); continue; }
      if (!(f.kind === 'mrf' ? MRF_NAME : MAGIC_NAME).test(f.name)) { problems.push(f.name + ': not an uppercase 8.3 name the editor writes'); continue; }
      seen.set(k, a.id);
      files.push({ name: f.name, bytes: f.bytes, sha256: f.sha256, asset: a.id, kind: f.kind });
    }
  }
  return { files, problems, by_asset };
}
