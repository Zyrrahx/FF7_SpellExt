// session.js - what the editor's worker does for the page (pure Node, no Electron; the tests drive it as it is):
// open a SpellExtConfig folder READ ONLY, list its sections with the DLL's own verdicts, open one section (its script
// read the DLL's way, its frame table, its files, its sounds), the posed party model. Every read goes through the
// read gate (readgate.js): inside the config, its mod folder or the game folder, flag 'r' only.
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { ReadGate, find_ci } from './readgate.js';
import { asked_name, read_tex, read_s, rsd_textures, read_p, s_pages } from './effectfiles.js';
import { LgpPaths } from './lgppath.js';
import { read_fmt, record_of_id, decode_msadpcm } from './audiofmt.js';
import { read_ffnx, route_line } from './ffnxtoml.js';
import { Lgp } from './shared/archives.js';
import * as BM from './shared/battlemodel.js';
import { game_dir as discover_game_dir } from './shared/discover.js';
import { read_effect } from './reading.js';
import { effect_section } from './effectsini.js';
// (S3) sounds
import { Lgp as _Lgp, Iro } from './shared/archives.js';
import * as R from './sound/route.js';
import { sound_sections, clips_problems, sfx_number_of } from './sound/clips.js';
import { usable_sound_numbers, pan_table } from './sound/exe.js';
import * as N from './numbers.js';
import { DiskView } from './targetview.js';
import { ITEM_FIELDS as ITEM_ROW } from './sxfx.js';
const ROUTE_FIELD = ITEM_ROW.indexOf('route');   // (0.6.0) by name: the rows got fields after it, so the last one is no longer the route (every sound was refused)

const CONFIG_FILE = /^ff7_spellext_.*\.ini$/i;
export const PARTY_PREFIX = 'rt';           // Cloud's battle model in battle.lgp (the stand-in caster and targets)

// the SpellExtConfig folder a picked folder means (itself, or SpellExtConfig under it), or throws
export function config_dir_of(gate0, dir) {
  const fs = gate0;
  const has = d => { try { return fs.list(d).some(n => CONFIG_FILE.test(n)); } catch (e) { return false; } };
  if (has(dir)) return dir;
  let names = [];
  try { names = fs.list(dir); } catch (e) { names = []; }
  const sub = names.find(n => n.toLowerCase() === 'spellextconfig');
  if (sub && has(nodePath.join(dir, sub))) return nodePath.join(dir, sub);
  throw new Error('this folder holds no SpellExt config files (looked for FF7_SpellExt_*.ini in it and in SpellExtConfig under it): ' + dir);
}

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
function hexFloats(arr) { const out = new Float32Array(arr.length); const dv = new DataView(new ArrayBuffer(4)); arr.forEach((h, i) => { dv.setUint32(0, parseInt(h, 16) >>> 0, true); out[i] = dv.getFloat32(0, true); }); return out; }

const bits_f32 = a => { const u = Uint32Array.from(a); return new Float32Array(u.buffer); };      // float bit patterns (the wasm prints them as unsigned) to floats
export class Session {
  constructor(sx, opts) {
    this.sx = sx;                            // core/sxfx.js Sxfx (the wasm)
    this.opts = opts || {};
    this.cfg = null;
  }

  open(dir, given) {
    const g = given || {};
    const probe = new ReadGate([dir]);
    const config_dir = config_dir_of(probe, probe.real(dir));
    const mod_dir = nodePath.dirname(config_dir);
    let game = g.game || null;
    if (!game) { try { game = discover_game_dir(config_dir, null); } catch (e) { game = null; } }
    const gate = new ReadGate([config_dir, mod_dir, game].filter(Boolean));
    const ini_path = find_ci(gate, config_dir, 'FF7_SpellExt_Effects.ini');
    if (!ini_path) throw new Error('no FF7_SpellExt_Effects.ini in ' + config_dir);
    const ini = gate.read(ini_path);
    const sounds = this.sx.sounds(ini);
    const effects = this.sx.effects(ini);
    const eff_dir = find_ci(gate, config_dir, 'effects');
    const scripts = new Map();
    if (eff_dir) for (const n of gate.list(eff_dir)) if (/\.txt$/i.test(n)) scripts.set(n.toLowerCase(), nodePath.join(eff_dir, n));
    let ffnx = null, ffnx_path = null;
    if (game) { ffnx_path = find_ci(gate, game, 'FFNx.toml'); if (ffnx_path) { try { ffnx = read_ffnx(gate.read(ffnx_path).toString('latin1')); } catch (e) { ffnx = null; } } }
    this.pending = null; this.route_cache = null; this.exe_cache = undefined;
    this.cfg = { config_dir, mod_dir, game, gate, ini_path, ini, sounds, effects, scripts, ffnx, ffnx_path,
                 magic_dir: find_ci(gate, mod_dir, 'base') ? find_ci(gate, find_ci(gate, mod_dir, 'base'), 'magic') : null,
                 sfx_dir: find_ci(gate, mod_dir, 'base') ? find_ci(gate, find_ci(gate, mod_dir, 'base'), 'sfx') : null,
                 lgp: null, fmt: null, party: null };
    return this.state();
  }

  state() {
    const c = this.cfg;
    if (!c) return { open: false };
    return { open: true, config_dir: c.config_dir, mod_dir: c.mod_dir, game_dir: c.game, ffnx: c.ffnx, ffnx_path: c.ffnx_path,
             sections: c.effects.effects.length, handles: c.sounds.sounds.length, effects_problems: c.effects.problems,
             sounds_problems: c.sounds.problems, scripts: c.scripts.size };
  }

  script_path(name) { return this.cfg.scripts.get(name.toLowerCase() + '.txt') || null; }

  // every section with what the DLL makes of it (a native one read the DLL's way: its loop keys)
  sections() {
    const c = this.cfg;
    return c.effects.effects.map((e, k) => {
      const row = { k, number: e.number, hex: '0x' + e.number.toString(16), line: e.line, usable: e.usable, play: e.play, name: e.name,
                    base: e.base, copy: e.copy, limit: e.limit, loop: e.loop.given ? e.loop : null };
      if (!e.play) { row.kind = e.limit >= 0 ? 'game limit effect' : 'copy'; return row; }
      row.kind = 'native';
      const p = this.script_path(e.name);
      if (!p) { row.verdict = 'effects\\' + e.name + '.txt is not there: not used (its spells play effect ' + e.base + ')'; row.ok = false; return row; }
      const s = this.sx.scriptFor(c.gate.read(p), k);
      row.ok = !!(s.usable && !s.refusals);
      row.length = s.length; row.lines = s.lines; row.files = s.files;
      row.verdict = row.ok ? 'usable: ' + s.lines + ' lines, ' + s.length + ' frames' : 'refused: ' + ((s.problems.find(q => q.refusal) || {}).text || 'not usable') +
        ' (line ' + ((s.problems.find(q => q.refusal) || {}).line || 0) + ')';
      row.problems = s.problems;
      return row;
    });
  }

  // (S4) the project's built assets, as the installer would write them (S4_PLAN 5, risk 8): asked by name (any case)
  // BEFORE base\magic and magic.lgp, so the preview, the frame table's page counts and the file checks read exactly the
  // bytes an install writes (never a source PNG). files: [{name, bytes, sha256, asset, kind}] (assets.js build_all)
  set_assets(files) {
    const m = new Map(), mr = new Map();
    for (const f of files || []) (f.kind === 'mrf' ? mr : m).set(f.name.toUpperCase(), f);
    this.pending_assets = m.size ? m : null; this.pending_morphs = mr.size ? mr : null;
    this.assets_gen = (this.assets_gen || 0) + 1;
    if (this.cfg) this.cfg.asset_cache = new Map();
    return { names: [...m.keys(), ...mr.keys()] };
  }
  find_asset(asked, folder) {
    const c = this.cfg;
    if (this.pending_assets) { const p = this.pending_assets.get(String(asked).toUpperCase()); if (p) return { bytes: Buffer.from(p.bytes), from: 'project', path: 'the project\'s asset ' + p.asset + ' (' + p.name + ', pending: written on install)', pending: true }; }
    if (c.magic_dir) { const p = find_ci(c.gate, c.magic_dir, asked); if (p) return { bytes: c.gate.read(p), from: 'mod', path: p }; }
    if (c.game) {
      if (c.lgp === null) { const lp = find_ci(c.gate, nodePath.join(c.game, 'data', 'battle'), 'magic.lgp'); try { c.lgp = lp ? new LgpPaths(c.gate.real(lp)) : false; } catch (e) { c.lgp = false; } if (c.lgp) c.gate.opened.add(c.lgp.path); }
      if (c.lgp) { const e = c.lgp.find(asked, folder); if (e) return { bytes: c.lgp.read(e), from: 'lgp', path: 'magic.lgp:' + (e.folder ? e.folder + '/' : '') + e.name }; }
    }
    return null;
  }

  // (S1) the morph file a model's file line names: SpellExtConfig\effects\NAME.MRF (the DLL reads it, never the game),
  // its header checked by the DLL's own nfx_morph_header / nfx_morph_values_bad (the wasm)
  morph_file(name) {
    const c = this.cfg;
    const eff = find_ci(c.gate, c.config_dir, 'effects');
    const pm = this.pending_morphs ? this.pending_morphs.get(String(name).toUpperCase()) : null;
    const p = pm ? 'the project\'s asset ' + pm.asset + ' (' + pm.name + ', pending)' : eff ? find_ci(c.gate, eff, name) : null;
    if (!p) return { problem: 'effects\\' + name + ' is not there' };
    const bytes = pm ? Buffer.from(pm.bytes) : c.gate.read(p, 17 << 20);
    const h = this.sx.morphHeader(bytes);
    if (h.why) return { problem: name + ': ' + h.why };
    if (h.bad_value) return { problem: name + ': value ' + (h.bad_value - 1) + ' is not a finite number within 2^21' };
    const f32 = new Float32Array(bytes.buffer.slice(bytes.byteOffset + 32, bytes.byteOffset + bytes.length));
    return { name, verts: h.verts, sets: h.sets, data: f32, from: p };
  }
  // (0.6.0) a skeleton file (skin=) of SpellExtConfig\effects: checked by the DLL's own skn_head / skn_body (the wasm); its vertex block goes to the page, the file stays here for the poses
  skin_file(name) {
    const c = this.cfg;
    c.skin_files = c.skin_files || new Map();
    const key = String(name).toUpperCase();
    if (c.skin_files.has(key)) return c.skin_files.get(key);
    const eff = find_ci(c.gate, c.config_dir, 'effects'), p = eff ? find_ci(c.gate, eff, name) : null;
    let r;
    if (!p) r = { problem: 'effects\\' + name + ' is not there' };
    else {
      const bytes = c.gate.read(p, 17 << 20), h = this.sx.skinLoad(bytes);
      if (h.why) r = { problem: name + ': ' + h.why };
      else {
        const dw = o => bytes.readUInt32LE(o), at = 64 + 80 * dw(16) + 48 * dw(20);
        r = { verts: h.verts, bones: h.bones, clips: h.clips, bytes, vert: new Uint8Array(bytes.buffer.slice(bytes.byteOffset + at, bytes.byteOffset + at + 20 * h.verts)), from: p };
      }
    }
    if (c.skin_files.size > 60) c.skin_files.clear();
    c.skin_files.set(key, r);
    return r;
  }
  // one file entry's assets: a sprite's .TEX pages and .S sheet; a model's .RSD, .P and TEX[i] (S1: cached per file line
  // while the folder is open, so the editor's re-reads on every edit do not read the files again)
  file_assets(s, i) {
    const c = this.cfg, f = s.file[i];
    const key = JSON.stringify([s.folder, f.name, f.second, f.blend, f.model, f.tex.map(j => s.file[j] ? s.file[j].name : ''), f.morph_name || '', this.assets_gen || 0]);
    c.asset_cache = c.asset_cache || new Map();
    if (c.asset_cache.has(key)) return Object.assign({}, c.asset_cache.get(key), { i, blend: f.blend });
    const got = this.file_assets_read(s, i);
    if (f.model && f.morph_name && /\.skn$/i.test(f.morph_name)) {      // (0.6.0) a skeleton file (skin=): its clips are played (skin_pose of the wasm = the DLL's own pose code), the vertices skinned in the page
      const sk = this.skin_file(f.morph_name);
      if (sk.problem) { got.problems.push(sk.problem); got.skin_name = f.morph_name; }
      else if (got.mesh && sk.verts !== got.mesh.vertices) { got.problems.push(f.morph_name + ': ' + sk.verts + ' vertices, the .P has ' + got.mesh.vertices); got.skin_name = f.morph_name; }
      else got.skin = { name: f.morph_name, verts: sk.verts, bones: sk.bones, clips: sk.clips, vert: sk.vert };
    }
    else if (f.model && f.morph_name) {
      const m = this.morph_file(f.morph_name);
      if (m.problem) got.problems.push(m.problem);
      else if (got.mesh && m.verts !== got.mesh.vertices) got.problems.push(f.morph_name + ': ' + m.verts + ' vertices, the .P has ' + got.mesh.vertices);
      else got.morph = m;
    }
    got.key = crypto.createHash('sha1').update(key).digest('hex').slice(0, 16);
    if (c.asset_cache.size > 400) c.asset_cache.clear();
    c.asset_cache.set(key, got);
    return got;
  }
  file_assets_read(s, i) {
    const f = s.file[i];
    const out = { i, name: f.name, second: f.second, blend: f.blend, model: f.model, problems: [] };
    const tex = (asked) => {
      const got = this.find_asset(asked, s.folder);
      if (!got) { out.problems.push(asked + ' was not found (in base/magic or magic.lgp)'); return null; }
      try { const t = read_tex(got.bytes); t.from = got.path; return t; } catch (e) { out.problems.push(asked + ': ' + e.message); return null; }
    };
    if (!f.model) {
      out.textures = f.tex.map(j => (s.file[j] ? tex(asked_name(s.file[j].name)) : null));
      if (f.second) {
        const got = this.find_asset(asked_name(f.second), s.folder);
        if (!got) out.problems.push(asked_name(f.second) + ' was not found');
        else { try { out.sheet = read_s(got.bytes); out.sheet.from = got.path; } catch (e) { out.problems.push(f.second + ': ' + e.message); } }
      }
      out.pages = out.sheet ? out.sheet.count : 0;
      // the quads' texture pages in order (the sheet's tpage words: ascending, GUESS) -> which of tex[] each picks
      if (out.sheet) { const tp = new Set(); for (const pg of out.sheet.pages) for (const q of pg) tp.add(q.tpage); out.tpages = [...tp].sort((a, b) => a - b); }
    } else {
      const rsd = this.find_asset(asked_name(f.name), s.folder);
      if (!rsd) { out.problems.push(f.name + ' was not found'); return out; }
      const ply = this.sx.rsdPly(f.name, rsd.bytes).ply;
      const rt = rsd_textures(rsd.bytes.toString('latin1'));
      out.rsd = { from: rsd.path, ply, ntex: rt.ntex, tex: rt.tex };
      const p = this.find_asset(ply, s.folder);
      if (!p) out.problems.push(ply + ' (the .P the .RSD names) was not found');
      else {
        try {
          const m = read_p(p.bytes);
          out.mesh = { from: p.path, verts: Float32Array.from(m.verts.flat()), uv: Float32Array.from(m.uv.flat()), vcol: new Uint8Array(m.vcol),
                       pcol: new Uint8Array(m.pcol), tris: Int32Array.from(m.tris.flat()), vertices: m.vertices, polygons: m.polygons };
        } catch (e) { out.problems.push(ply + ': ' + e.message); }
      }
      out.textures = [];
      for (let k = 0; k < Math.max(0, rt.ntex) && k < 8; k++) out.textures.push(rt.tex[k] ? tex(rt.tex[k] + '.TEX') : null);
    }
    return out;
  }

  // a section opened: the script the DLL's way, its frame table for `targets` targets, its files and sounds
  section(k, opts) {
    const c = this.cfg;
    const o = opts || {};
    const e = c.effects.effects[k];
    if (!e) throw new Error('no section ' + k);
    if (!e.play) return { k, number: e.number, kind: e.limit >= 0 ? 'game limit effect' : 'copy', note: 'a ' + (e.limit >= 0 ? 'game limit effect' : 'copied game effect') + ': its motion is the game\'s code, not shown in S0' };
    const p = this.script_path(e.name);
    if (!p) throw new Error('effects\\' + e.name + '.txt is not there');
    const text = c.gate.read(p);
    const s = this.sx.scriptFor(text, k);
    const out = { k, number: e.number, hex: '0x' + e.number.toString(16), name: e.name, path: p, base: e.base, loop: s.loop,
                  source: text.toString('latin1'), script: s, ok: !!(s.usable && !s.refusals) };
    if (!out.ok) return out;
    out.assets = s.file.map((f, i) => this.file_assets(s, i));
    const targets = Math.max(1, Math.min(11, o.targets || 1));
    const mask = ((1 << targets) - 1) << 4, caster = 0;
    this.sx.scriptFor(text, k);                       // the wasm keeps the last script read: read again for its frames
    out.assets.forEach((a, i) => { if (!a.model && a.pages) this.sx.setPages(i, a.pages); });
    const len = this.sx.framesBegin(mask, caster);
    out.frames = [];
    for (let f = 0; f < len; f++) {
      const fr = this.sx.frame(f);
      // a record past the 2 MB output buffer comes back as {full}: refuse the section rather than draw half a frame
      if (!fr || fr.full !== undefined || !Array.isArray(fr.d)) { out.ok = false; out.frames = null; out.refused = 'frame ' + f + ' is larger than the reader\'s 2 MB output: not shown'; return out; }
      out.frames.push(fr);
    }
    out.mask = mask; out.caster = caster; out.targets = targets;
    // the sounds: one entry per distinct (route, id)
    const seen = new Map();
    s.items.forEach(it => {
      if (it[0] !== 3) return;
      const route = it[ROUTE_FIELD], id = it[12];
      const key = route + ':' + id;
      if (seen.has(key)) return;
      const h = route === 2 ? c.sounds.sounds.find(x => x.id === id) : null;
      seen.set(key, { route, id, kind: it[6], channel: h ? h.channel : (it[6] >= 0x28 && it[6] <= 0x2b ? it[6] - 0x27 : 0), name: h ? h.name : '',
                      line: route_line(route, id, c.ffnx, c.mod_dir) });
    });
    out.sounds = [...seen.values()];
    return out;
  }

  // a sound's data for the page: a game sound decoded to 16-bit PCM; a handle's base/sfx/N.ogg as it is (the page decodes it)
  sound(route, id, o) {
    const c = this.cfg;
    if (route === 2 && this.pending && this.bank) {
      const l = this.pending.list.find(x => x.number === id);
      if (l) { const r = this.bank.render(l.clip, id); if (!r.ogg) return { problem: r.problem }; return { route, id, ogg: r.ogg, from: 'the project clip ' + l.id + ' (rendered, Vorbis; pending)' }; }
    }
    if (route === 1 && !(o && o.original)) {
      const r = this.route(), s = R.route_settings(r);
      if (s.external) {
        const rep = R.game_sound_replacements(r, id).find(x => x.file);
        if (rep) { try { const b = rep.read(rep.file); if (b) return { route, id, ogg: new Uint8Array(b), from: rep.mod + ': ' + rep.folder + '\\' + rep.file + ' (' + rep.via + ')' }; } catch (e) { /* fall back to audio.dat */ } }
      }
    }
    if (route === 1) {
      if (!c.game) return { problem: 'no game folder: the game\'s sounds cannot be read' };
      const dir = nodePath.join(c.game, 'data', 'sound');
      if (!c.fmt) { const fp = find_ci(c.gate, dir, 'audio.fmt'); if (!fp) return { problem: 'no data/sound/audio.fmt' }; c.fmt = read_fmt(c.gate.read(fp)); c.dat = find_ci(c.gate, dir, 'audio.dat'); }
      const r = record_of_id(c.fmt, id);
      if (!r || !r.length) return { problem: 'game sound ' + id + ' has no data in audio.fmt' };
      if (r.tag !== 2) return { problem: 'game sound ' + id + ': format tag ' + r.tag + ', not MS ADPCM' };
      const data = c.gate.range(c.dat, r.offset, r.length);
      const pcm = decode_msadpcm(data, r.channels, r.block, r.coefs);
      return { route, id, rate: r.rate, channels: r.channels, pcm: new Int16Array(pcm), from: 'audio.dat record ' + r.index };
    }
    if (route === 2) {
      if (!c.sfx_dir) return { problem: 'no base/sfx folder in the mod' };
      const p = find_ci(c.gate, c.sfx_dir, id + '.ogg');
      if (!p) return { problem: 'base/sfx/' + id + '.ogg is not there' };
      return { route, id, ogg: new Uint8Array(c.gate.read(p)), from: p };
    }
    return { problem: 'sound ' + id + ' is not played by the DLL' };
  }

  // the posed party model (frame 0 of its first animation) from the game's battle.lgp, with its bone places
  party(prefix) {
    const c = this.cfg;
    const pre = prefix || PARTY_PREFIX;
    if (c.party && c.party.prefix === pre) return c.party;
    if (!c.game) return { problem: 'no game folder: no battle model' };
    const lp = find_ci(c.gate, nodePath.join(c.game, 'data', 'battle'), 'battle.lgp');
    if (!lp) return { problem: 'no data/battle/battle.lgp' };
    const lgp = new Lgp(c.gate.real(lp));
    c.gate.opened.add(c.gate.real(lp));
    const fetch = part => { try { return [lgp.read(pre + part), null]; } catch (e) { return [null, pre + part + ': ' + e.message]; } };
    c.party = this.party_from(pre, fetch);
    return c.party;
  }
  // (0.6.0) a fighter model of the opened config's enemies folder (enemies\NAME\model\aa ab ...): the stand-in caster for effects that name a bone of the caster's own model
  enemy_models() {
    const c = this.cfg, dir = find_ci(c.gate, c.config_dir, 'enemies');
    if (!dir) return [];
    const out = [];
    for (const n of c.gate.list(dir).sort()) {
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(n)) continue;
      const m = find_ci(c.gate, nodePath.join(dir, n), 'model');
      if (m && find_ci(c.gate, m, 'aa')) out.push({ name: n });
    }
    return out;
  }
  // (0.6.0) who casts this effect in the opened mod: the enemies whose attacks (effect = / effect_all = in enemies\NAME\enemy.ini) play the effect number, and the first of them
  // whose model has the `need` joints the script names. { name, bones, candidates } or { none: true, candidates: [{name, bones}], why }
  caster_for(number, need) {
    const c = this.cfg, dir = find_ci(c.gate, c.config_dir, 'enemies');
    const cands = [];
    if (dir && Number.isInteger(number)) {
      for (const n of c.gate.list(dir).sort()) {
        if (!/^[A-Za-z0-9_-]{1,60}$/.test(n)) continue;
        const f = find_ci(c.gate, nodePath.join(dir, n), 'enemy.ini'); if (!f) continue;
        let text; try { text = c.gate.read(f, 4 << 20).toString('latin1'); } catch (e) { continue; }
        const re = /^[ \t]*effect(?:_all)?[ \t]*=[ \t]*(0[xX][0-9a-fA-F]+|\d+)/gm; let m, hit = false;
        while ((m = re.exec(text))) if (Number(m[1]) === number) hit = true;
        if (hit) cands.push(n);
      }
    }
    const seen = [];
    for (const name of cands) {
      const p = this.enemy_party(name);
      if (!p || p.problem || !p.bones) { seen.push({ name, bones: 0, problem: p && p.problem }); continue; }
      seen.push({ name, bones: p.bones.length });
      if (p.bones.length >= need) return { name, bones: p.bones.length, candidates: cands };
    }
    return { none: true, candidates: seen, why: cands.length ? 'the enemies that cast it (' + seen.map(x => x.name + ': ' + x.bones + ' joints').join(', ') + ') have fewer than the ' + need + ' joints the script names' : 'no enemy of this mod plays effect 0x' + (number || 0).toString(16) };
  }
  enemy_party(name) {
    const c = this.cfg;
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(String(name))) return { problem: 'no such model' };
    c.enemy_parties = c.enemy_parties || new Map();
    if (c.enemy_parties.has(name)) return c.enemy_parties.get(name);
    const dir = find_ci(c.gate, c.config_dir, 'enemies'), m = dir && find_ci(c.gate, nodePath.join(dir, name), 'model');
    if (!m) return { problem: 'enemies\\' + name + '\\model is not there' };
    const fetch = part => { const f = find_ci(c.gate, m, part); if (!f) return [null, part + ': not there']; try { return [c.gate.read(f, 64 << 20), null]; } catch (e) { return [null, part + ': ' + e.message]; } };
    const r = this.party_from('enemy:' + name, fetch);
    c.enemy_parties.set(name, r);
    return r;
  }
  party_from(pre, fetch) {
    const d = BM.describe(pre, fetch, 64 << 20, [200000, 600000]);
    const parts = d.parts.map(p => ({ bone: p.bone, xyz: hexFloats(p.xyz), uv: hexFloats(p.uv), vcol: Uint8Array.from(Buffer.from(p.vcol, 'hex')),
                                      tris: Int32Array.from(p.tris.flat()) }));
    const textures = d.textures.map(t => ({ index: t.index, w: t.width, h: t.height, rgba: new Uint8Array(t._rgba) }));
    const bones = d.bones.map(b => ({ parent: b.parent, start: Array.from(hexFloats(b.start)), end: Array.from(hexFloats(b.end)), rot: b.rot ? Array.from(hexFloats(b.rot)) : null }));   // (0.6.0) rot: the bone's own axes (row-major, local -> world), for face=bone
    let top = 0;
    for (const p of parts) for (let i = 1; i < p.xyz.length; i += 3) if (p.xyz[i] < top) top = p.xyz[i];
    return { prefix: pre, parts, textures, bones, height: Math.round(-top), problems: d.problems, notes: d.notes };
  }

  opened() { return this.cfg ? [...this.cfg.gate.opened] : []; }

  // ======== (S1) the editor ========
  // the texts of one installed effect, for "New project from this" (copied unchanged: S1_PLAN 7)
  effect_texts(k) {
    const c = this.cfg;
    const e = c.effects.effects[k];
    if (!e) throw new Error('no section ' + k);
    if (!e.play) throw new Error('0x' + e.number.toString(16) + ' is not a native effect (play =): only a native effect\'s script can be edited');
    const p = this.script_path(e.name);
    if (!p) throw new Error('effects\\' + e.name + '.txt is not there');
    const bytes = c.gate.read(p);
    const sec = effect_section(c.ini.toString('latin1'), e.number);
    return { k, number: e.number, name: e.name, script: bytes.toString('latin1'), section: sec ? sec.text : 'play = ' + e.name + '\r\n',
             origin: { config: c.config_dir, number: '0x' + e.number.toString(16), script: e.name, sha256: sha256(bytes), mode: 'copy' } };
  }

  // the target's handles for the sound picker
  // ---- (0.6.0) the camera files of the opened config (cameras\NAME_NNN.txt): played by the DLL's own camera player (wasm camera_views)
  camera_list() {
    const c = this.cfg, dir = find_ci(c.gate, c.config_dir, 'cameras');
    if (!dir) return [];
    const out = [];
    for (const n of c.gate.list(dir).sort()) {
      if (!/\.txt$/i.test(n)) continue;
      let t = ''; try { t = c.gate.read(nodePath.join(dir, n)).toString('latin1').slice(0, 4000); } catch (e) { continue; }
      const m = /^\s*camera\s*=\s*(?:0x)?([0-9a-f]+)/im.exec(t.replace(/;[^\n]*/g, ''));
      if (m) out.push({ number: parseInt(m[1], 16), file: n });
    }
    return out;
  }
  // the cameras of the spells that play effect `number` (animation = / animation_all = N): [{spell, single, multi}] (numbers)
  spell_cameras(number) {
    const c = this.cfg; let text = '';
    try { const p = find_ci(c.gate, c.config_dir, 'FF7_SpellExt_Spells.ini'); if (p) text = c.gate.read(p).toString('latin1'); } catch (e) { return []; }
    const out = []; let cur = null;
    const num = v => { const m = /^\s*(0x[0-9a-f]+|\d+)/i.exec(v || ''); return m ? Number(m[1]) : null; };
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.replace(/;.*/, '').trim();
      const h = /^\[(\w+)\]$/.exec(l);
      if (h) { cur = { spell: h[1], anim: null, all: null, single: null, multi: null }; out.push(cur); continue; }
      const kv = /^(\w+)\s*=\s*(.*)$/.exec(l);
      if (!kv || !cur) continue;
      const k = kv[1].toLowerCase();
      if (k === 'animation') cur.anim = num(kv[2]); else if (k === 'animation_all') cur.all = num(kv[2]);
      else if (k === 'camera_single') cur.single = num(kv[2]); else if (k === 'camera_multi') cur.multi = num(kv[2]);
    }
    return out.filter(x => x.anim === number || x.all === number).map(x => ({ spell: x.spell, single: x.single, multi: x.multi }));
  }
  // the camera `number` played for `frames` frames against the actors' table (sxfx.js cameraViews); {views} or {problem, why}
  camera_views(number, frames, caster, mask, home, actors) {
    const c = this.cfg, f = this.camera_list().find(x => x.number === number);
    if (!f) return { problem: 'no camera file with the number 0x' + number.toString(16) + ' in the opened config\'s cameras folder' };
    const dir = find_ci(c.gate, c.config_dir, 'cameras');
    this.sx.camReset();
    const r = this.sx.camera(c.gate.read(nodePath.join(dir, f.file)));
    if (r.problem) return { problem: f.file + ' line ' + r.line + ': ' + r.problem };
    const v = this.sx.cameraViews(frames, caster, mask, home, actors);
    if (v.problem === 'engine') return { problem: 'camera 0x' + number.toString(16) + ' (' + f.file + ') is one of the game\'s own camera scripts, played by the game\'s camera code: the preview cannot play it and keeps its own camera', file: f.file };
    if (v.problem === 'sequence') return { problem: 'camera 0x' + number.toString(16) + ' (' + f.file + ') is a select = sequence camera (a program chooses the view each cast): the preview cannot play it and keeps its own camera', file: f.file };
    if (v.problem) return { problem: f.file + ': ' + v.problem };
    return Object.assign(v, { file: f.file });
  }
  handles() { return this.cfg.sounds.sounds.map(h => ({ id: h.id, name: h.name, channel: h.channel, usable: h.usable })); }

  // read edited texts (every edit): the verdict, every problem by line, the items (the two-pass reading of reading.js)
  read_texts(a) {
    this.use_handles();
    const r = read_effect(this.sx, a.script, a.section, a.number);
    return r;
  }

  // the preview of edited texts (when the edit settles): the reading, the files, the frame table for `targets` (the
  // cast's frames, and with the loop on the intro's and the loop's), the loop walk, the sounds
  preview(a) {
    const c = this.cfg;
    const hs = this.use_handles();
    const r = read_effect(this.sx, a.script, a.section, a.number);
    const out = { reading: r, ok: !!r.preview };
    if (!r.preview) return out;
    const s = r.preview;
    out.assets = s.file.map((f, i) => this.file_assets(s, i));
    // muted lines (the project's view: preview only) are blanked in the text the frames are made from
    let text = r.preview_text;
    if (a.muted && a.muted.length) {
      const parts = text.split('\n');
      for (const l of a.muted) if (l >= 1 && l <= parts.length) parts[l - 1] = parts[l - 1].replace(/[^\r]/g, ' ');
      text = parts.join('\n');
    }
    const targets = Math.max(1, Math.min(11, a.targets || 1));
    const mask = ((1 << targets) - 1) << 4, caster = 0;
    const s2 = this.sx.scriptEd(Buffer.from(text, 'latin1'));
    if (!(s2.usable && !s2.refusals)) { out.ok = false; out.refused = 'the muted lines leave a script the reader refuses'; return out; }
    out.script = s2;
    out.assets.forEach((x, i) => { if (!x.model && x.pages) this.sx.setPages(i, x.pages); });
    const len = this.sx.framesBegin(mask, caster), end = this.sx.framesEnd();
    out.frames = [];
    for (let f = 0; f < end; f++) {
      const fr = this.sx.frame(f);
      if (!fr || fr.full !== undefined || !Array.isArray(fr.d)) { out.ok = false; out.frames = null; out.refused = 'frame ' + f + ' is larger than the reader\'s 2 MB output: not shown'; return out; }
      out.frames.push(fr);
    }
    out.length = len; out.frames_end = end;
    out.skin_poses = this.skin_poses(out.assets, s2, out.frames, end);
    if (s2.loop && s2.loop.on) {
      const passes = Math.max(1, Math.min(20, a.loop_passes || 2));
      const n = (s2.loop.intro_a >= 0 ? s2.loop.intro_b - s2.loop.intro_a + 1 : 0) + passes * (s2.loop.b - s2.loop.a + 1);
      out.walk = this.sx.loopWalk(n).walk;
      // the wall fade per camera distance is the player's (loop_fade needs the eye): its table for 0..R2 + D + 1 in steps
      if (s2.loop.wall2) { out.fade_table = []; const top = s2.loop.wall2 + s2.loop.fade + 64; for (let d = 0; d <= top; d += 16) out.fade_table.push([d, this.sx.loopFade(d)]); }
    }
    out.mask = mask; out.caster = caster; out.targets = targets;
    const seen = new Map();
    s2.items.forEach(it => {
      if (it[0] !== 3) return;
      const route = it[ROUTE_FIELD], id = it[12], key = route + ':' + id;
      if (seen.has(key)) return;
      const h = route === 2 ? hs.sounds.find(x => x.id === id) : null;
      seen.set(key, this.sound_meta(route, id, it[6], h));
    });
    out.sounds = [...seen.values()];
    return out;
  }

  // (0.6.0) skin= clips: for every model draw of a file with a skeleton, the pose's bone matrices (12 floats a bone) at that draw's frame, by the DLL's own code in the wasm.
  // Returns { list: [[frame, drawIndex, Float32Array]], left_out: [why] }; the page attaches each to its draw.
  skin_poses(assets, s2, frames, end) {
    const out = { list: [], why: [] };
    const M_ENTRY = 5, M_ITEM = 1, M_FADE = 18, M_CUT = 39;
    for (const a of assets) {
      if (!a.model || !(a.skin || a.skin_name)) continue;
      if (!a.skin) { out.why.push('file ' + a.i + ' (' + a.skin_name + '): the skeleton file cannot be used, so the model stands in its rest shape'); continue; }
      const sk = this.skin_file(a.skin.name);
      if (sk.problem) continue;
      this.sx.skinLoad(sk.bytes);
      const bad = new Set();
      for (let f = 0; f < end; f++) {
        const ds = frames[f].d;
        for (let di = 0; di < ds.length; di++) {
          const d = ds[di];
          if (d[0] !== 4 || d[M_ENTRY] !== a.i || d[M_CUT]) continue;
          const it = s2.items[d[M_ITEM]]; if (!it) continue;
          const from = it[8];
          const r = this.sx.skinPose(d[M_ITEM], f - from, f === from && d[M_FADE] === 0);
          if (!r.ok) { bad.add(r.why); continue; }
          out.list.push([f, di, bits_f32(r.m)]);
        }
      }
      for (const w of bad) out.why.push('file ' + a.i + ' (' + a.skin.name + '): ' + w);
    }
    return out;
  }

  // ======== (S3) sounds ========
  // the project's clips as provisional [sound N] handles (the preview overlay, S3_PLAN 8): numbers from the allocator
  // (the real ones come at install); clips: [{id, handle, channel, number}]
  set_pending(clips) {
    const c = this.cfg;
    if (!clips || !clips.length) { this.pending = null; return { list: [], problems: [] }; }
    const problems = clips_problems(clips).filter(p => !/source|edit|in\/out|fades|gain|normalize|channels|rate|pad_end|quality/.test(p));
    const view = this.disk_view();
    const fixed = new Set(clips.filter(x => Number.isInteger(x.number)).map(x => x.number));
    const fr = N.free_sounds(view, c.sounds, clips.length, fixed, this.usable());
    const free = fr.list.map(x => x.n);
    const names = new Set(c.sounds.sounds.map(h => h.name.toLowerCase()));
    const list = clips.map(x => ({ id: x.id, handle: x.handle, channel: x.channel, number: Number.isInteger(x.number) ? x.number : free.shift(), clip: x }));
    for (const l of list) if (names.has(String(l.handle).toLowerCase())) problems.push('the handle name ' + l.handle + ' is a [sound] name of the target already (any case): a name used twice silences both handles; give the clip another name');
    this.pending = { list: list.filter(l => Number.isInteger(l.number)), text: sound_sections(list.filter(l => Number.isInteger(l.number))), problems };
    return { list: this.pending.list.map(l => ({ id: l.id, handle: l.handle, channel: l.channel, number: l.number })), problems };
  }
  // the Effects text the readers see: the file, plus the pending sections at its end
  handles_text() {
    const c = this.cfg;
    if (!this.pending || !this.pending.text) return c.ini;
    return Buffer.concat([c.ini, Buffer.from('\r\n' + this.pending.text.replace(/\n/g, '\r\n'), 'latin1')]);
  }
  use_handles() { const c = this.cfg; const hs = this.sx.sounds(this.handles_text()); c.sounds_now = hs; return hs; }
  disk_view() {
    const c = this.cfg;
    const v = new DiskView(new ReadGate([c.config_dir, c.mod_dir, c.game].filter(Boolean)), { config_dir: c.config_dir, mod_dir: c.mod_dir, game: c.game });
    const r = this.route();
    v.other_sfx_map = R.other_mods_numbers(r, sfx_number_of, 53848, 58089);
    return v;
  }
  // the exe's usable handle numbers (read once; null without the game's ff7_en.exe)
  usable() {
    if (this.exe_cache !== undefined) return this.exe_cache ? this.exe_cache.usable : null;
    const c = this.cfg; this.exe_cache = null;
    if (c && c.game) { const p = find_ci(c.gate, c.game, 'ff7_en.exe'); if (p) { try { const b = c.gate.read(p, 64 << 20); this.exe_cache = { usable: usable_sound_numbers(b), pan: pan_table(b), path: p }; } catch (e) { this.exe_cache = null; } } }
    return this.exe_cache ? this.exe_cache.usable : null;
  }
  // the route reading (FFNx.toml, 7th Heaven, the active mods): read once per open
  route() {
    if (this.route_cache) return this.route_cache;
    const c = this.cfg;
    const mods = nodePath.dirname(c.mod_dir), root = nodePath.dirname(mods);
    const g = new ReadGate([root, c.mod_dir, c.game].filter(Boolean), { max: 8 << 20 });
    const rd = { read: p => g.readOrNull(p), list: p => { try { return g.list(p); } catch (e) { return null; } }, iro: p => { try { return new Iro(g.real(p)); } catch (e) { return null; } },
                 join: nodePath.join, dirname: nodePath.dirname, basename: nodePath.basename };
    try { this.route_cache = R.read_route(rd, { game: c.game, mod_dir: c.mod_dir }); }
    catch (e) { this.route_cache = { toml: null, seventh: null, mods: [], effective: {}, banners: [{ level: 'red', key: 'unread', text: 'the sound route could not be read: ' + e.message }], problems: [e.message] }; }
    return this.route_cache;
  }
  route_view() {
    const r = this.route(), s = R.route_settings(r);
    this.usable();
    return { banners: r.banners, problems: r.problems, settings: s, effective: Object.fromEntries(Object.entries(r.effective || {}).map(([k, v]) => [k, { value: v.value, from: v.from }])),
             toml: r.toml ? r.toml.path : null, profile: r.seventh ? r.seventh.profile : null,
             mods: r.mods.map(m => ({ name: m.name, kind: m.kind, self: m.self, problem: m.problem, note: m.note || null, entries: m.entries.map(e => ({ key: e.key, value: e.value, when: e.when, applies: e.applies })), sfx: m.sfx.map(f => ({ folder: f.folder, active: f.active, files: f.names.length })) })),
             pan_table: this.exe_cache ? this.exe_cache.pan : null, usable: this.exe_cache ? this.exe_cache.usable.size : null };
  }
  // one sound line's meta and route text (S3_PLAN 7)
  sound_meta(route, id, kind, h) {
    const c = this.cfg;
    const pend = route === 2 && this.pending ? this.pending.list.find(l => l.number === id) : null;
    const rec = route === 1 ? this.fmt_record(id) : null;
    const channel = route === 2 ? (h ? h.channel : 4) : kind >= 0x28 && kind <= 0x2b ? kind - 0x27 : rec && rec.big ? 6 : 1;
    return { route, id, kind, channel, name: h ? h.name : '', pending: !!pend, clip: pend ? pend.id : null, big: !!(rec && rec.big), looped: !!(rec && rec.looped),
             line: this.route_line(route, id, kind, h, pend, rec) };
  }
  route_line(route, id, kind, h, pend, rec) {
    const c = this.cfg, r = this.route(), s = R.route_settings(r);
    const sep = c.mod_dir.includes('\\') ? '\\' : '/';
    const file = c.mod_dir + sep + 'base' + sep + 'sfx' + sep + id + '.ogg';
    const panw = s.centred ? 'pan: centred in game (' + s.from.centred + ')' : 'pan: as the preview';
    if (route === 2) {
      const ext = s.external ? 'FFNx external' : 'FFNx external, which is OFF (' + s.from.external + '): SILENT in game';
      if (pend) return '[sound ' + id + '] ' + pend.handle + ' (pending; written on install) -> ' + ext + ' -> ' + file + ', channel ' + pend.channel + '; ' + panw;
      if (!h) return 'not played: ' + id + ' is no [sound] handle';
      const on = c.sfx_dir ? find_ci(c.gate, c.sfx_dir, id + '.ogg') : null;
      if (!on) return '[sound ' + id + '] ' + h.name + ' -> ' + file + ' MISSING: silent in game';
      return '[sound ' + id + '] ' + h.name + ' -> ' + ext + ' -> ' + file + ', channel ' + h.channel + '; ' + panw;
    }
    if (route === 1) {
      const what = rec ? (rec.length ? 'audio.dat record ' + (id - 1) + ', MS ADPCM, ' + (rec.length / rec.block * ((rec.block - 7 * rec.channels) * 2 / rec.channels + 2) / rec.rate).toFixed(2) + ' s' : 'audio.fmt record ' + (id - 1) + ' is EMPTY') : 'audio.fmt not read';
      const ch = kind >= 0x28 && kind <= 0x2b ? 'channel ' + (kind - 0x27) : rec && rec.big ? 'channel 6 (kind 0x20, over 0x20000 bytes; each kind-0x20 sound stops channel 6 first)' : 'channel 1 (kind 0x20' + (rec && rec.looped ? ', looped' : '') + ')';
      if (!s.external) return 'the game\'s own sound ' + id + ' (' + what + '), ' + ch;
      const reps = R.game_sound_replacements(r, id);
      const lay = r.mods.flatMap(m => m.sfx.filter(f => f.active).flatMap(f => f.names.filter(n => new RegExp('^battle_(char_[0-9a-f]{2}|enemy_[0-9a-f]{4})_' + id + '\\.', 'i').test(n)).map(n => m.name + ': ' + n)));
      const base = 'game sound ' + id + ' -> FFNx external: ' + (reps.length ? reps[0].via + ' (' + reps[0].mod + ', ' + reps[0].folder + ')' + (reps.length > 1 ? '; also ' + reps.slice(1).map(x => x.mod).join(', ') + ' (which wins: GUESS, the last in profile order)' : '') + ' -> ' + (reps[0].file || reps[0].want || 'nothing') : 'no mod replaces it -> ' + id + '.ogg') + '; no file: ' + what;
      return base + ', ' + ch + (lay.length ? '; replaced for ' + lay.slice(0, 3).map(x => x.replace(/^.*battle_char_([0-9a-f]{2}).*$/i, 'character 0x$1')).join(', ') : '');
    }
    return 'not played: sound ' + id + ' is neither a game sound (1-751) nor a [sound N] handle.';
  }
  fmt() {
    const c = this.cfg;
    if (c.fmt !== null && c.fmt !== undefined) return c.fmt;
    if (!c.game) return null;
    const dir = nodePath.join(c.game, 'data', 'sound');
    const fp = find_ci(c.gate, dir, 'audio.fmt');
    if (!fp) return null;
    c.fmt = read_fmt(c.gate.read(fp)); c.dat = find_ci(c.gate, dir, 'audio.dat');
    return c.fmt;
  }
  fmt_record(id) { const f = this.fmt(); return f ? record_of_id(f, id) : null; }
  // the game sounds browser: the 750 records (no data)
  game_list() {
    const f = this.fmt();
    if (!f) return { problem: 'no game folder or no data/sound/audio.fmt: the game\'s sounds cannot be listed' };
    return { records: f.records.map(r => ({ id: r.id, empty: !r.length, seconds: r.length ? r.length / r.block * ((r.block - 7 * r.channels) * 2 / r.channels + 2) / r.rate : 0, channels: r.channels, looped: r.looped, big: r.big, bytes: r.length })), count: f.records.length };
  }
  game_pcm(id) {
    const c = this.cfg, r = this.fmt_record(id);
    if (!r || !r.length || r.tag !== 2 || !c.dat) return { problem: 'game sound ' + id + ' has no MS ADPCM data' };
    const pcm = decode_msadpcm(c.gate.range(c.dat, r.offset, r.length), r.channels, r.block, r.coefs);
    const n = pcm.length / r.channels, planar = Array.from({ length: r.channels }, () => new Float32Array(n));
    for (let i = 0; i < n; i++) for (let k = 0; k < r.channels; k++) planar[k][i] = pcm[i * r.channels + k] / 32768;
    return { planar, rate: r.rate, from: 'audio.dat record ' + (id - 1) };
  }
}
