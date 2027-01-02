// ipc.js - the routes of the one IPC channel 'fx' (a frozen allowlist; preload.cjs holds the same list, a unit test
// compares them). No route writes into the game, the mod or the config, except the install routes (S2): they write into
// the OPENED SpellExtConfig only, through main/installgate.js and the install core (core/installer.js: the running-game
// check first, the backup, the journal, rollback), only after main's own consent dialog (default Cancel), and only a
// plan main itself holds (the page gets a single-use token, never bytes to write; a plan dies at the next config open).
// The page never names a path: a folder comes from the picker, the command line, the recent list or the default.
import nodePath from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { ORIGIN } from './paths.js';
import { WriteGate, WriteRefused } from './writegate.js';
import { ReadGate } from '../core/readgate.js';
import * as PJ from '../core/project.js';
import crypto from 'node:crypto';
import { InstallGate, selftest_sandbox, selftest_remove } from './installgate.js';
import { commit_install, commit_uninstall } from '../core/installer.js';
import { check_now, list_now } from '../core/procs.js';
import { check_asset, FILE_RE as ASSET_FILE_RE, ASSETS_MAX } from '../core/assets/assets.js';
import { clean as clean_fighters } from '../renderer/fighters.js';

const TEXT_MAX = 0x80000 + 4096, SECTION_MAX = 65536;
const isText = (x, max) => typeof x === 'string' && x.length <= max && !/[^\x00-\xff]/.test(x);
// the project state the page sends: its texts and numbers, checked before anything is made of it
function check_state(st) {
  if (!st || typeof st !== 'object' || !Array.isArray(st.effects) || st.effects.length < 1 || st.effects.length > 16) return 'no project';
  for (const e of st.effects) {
    if (!e || !isText(e.script, TEXT_MAX) || !isText(e.section, SECTION_MAX)) return 'a project effect without its texts (or a character above 255)';
    if (typeof e.id !== 'string' || typeof e.name !== 'string') return 'a project effect without its id and name';
  }
  if (!st.meta || typeof st.meta !== 'object') return 'no project.json';
  if (st.meta.sounds !== undefined && (!Array.isArray(st.meta.sounds) || st.meta.sounds.length > 64)) return 'project.json sounds is not a list of at most 64 clips';
  for (const c of st.meta.sounds || []) if (!c || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(c.id) || !c.source || !/^[0-9a-f]{64}$/.test(c.source.sha256 || '')) return 'a sound clip without its id or source';
  // (S4) the assets: each checked (its id, kind, stem, sources); at most 36
  if (st.meta.assets !== undefined && (!Array.isArray(st.meta.assets) || st.meta.assets.length > ASSETS_MAX)) return 'project.json assets is not a list of at most 36 assets';
  for (const a of st.meta.assets || []) { const why = check_asset(a); if (why) return why; }
  return null;
}
// (S3) a clip the page sends for a render or the pending overlay: only the fields the worker reads
function clip_of(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(c.id)) return null;
  const n = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const e = c.edit || {};
  return { id: c.id, handle: String(c.handle || '').slice(0, 40), channel: Number.isInteger(c.channel) ? c.channel : 4, number: Number.isInteger(c.number) ? c.number : 'auto',
           source: c.source && /^[0-9a-f]{64}$/.test(c.source.sha256 || '') ? { file: String(c.source.file || '').slice(0, 80), sha256: c.source.sha256, frames: n(c.source.frames), channels: n(c.source.channels) } : null,
           edit: { in: n(e.in), out: n(e.out), fade_in: { len: n(e.fade_in && e.fade_in.len), curve: String(e.fade_in && e.fade_in.curve || '') }, fade_out: { len: n(e.fade_out && e.fade_out.len), curve: String(e.fade_out && e.fade_out.curve || '') },
                   gain_db: n(e.gain_db), normalize_db: e.normalize_db === null ? null : n(e.normalize_db), channels: String(e.channels || ''), rate: n(e.rate), pad_end: n(e.pad_end) },
           vorbis: { quality: n(c.vorbis && c.vorbis.quality) } };
}

export const ROUTES = Object.freeze(['app.state', 'app.pick_folder', 'app.open_recent', 'app.open_default', 'app.settings',
  'fx.sections', 'fx.section', 'fx.sound', 'fx.party', 'fx.enemy_models', 'fx.caster_for', 'selftest.run', 'selftest.save',
  'fx.read_text', 'fx.frames', 'fx.handles', 'fx.camera_list', 'fx.spell_cameras', 'fx.camera_views', 'fx.numbers', 'fx.prefix', 'project.new_from', 'project.open', 'project.save',
  'project.save_as', 'export.choose', 'export.run',
  'install.plan', 'install.reinstall_plan', 'install.commit', 'install.status', 'install.uninstall_plan', 'install.uninstall_commit', 'install.show_backup',
  'sound.import', 'sound.import_pcm', 'sound.import_game', 'sound.render', 'sound.pending', 'sound.route', 'sound.games', 'sound.view',
  'asset.import', 'asset.build', 'asset.pending', 'asset.budget']);
// what the page sees of a plan (main keeps the bytes)
function plan_view(p, token) {
  const pick = x => x && { ok: x.ok, refused: x.refused, text: x.text, numbers: x.numbers, kind: x.kind, name: x.name, id: x.id, target: x.target, running: x.running && x.running.message,
                           check: x.check && { ok: x.check.ok, diffs: x.check.diffs, summary: x.check.summary }, files: (x.files || []).map(f => ({ path: f.path, bytes: f.bytes, sha256: f.sha256 })),
                           edits: (x.edits || []).map(e => ({ file: e.file, after_line: e.after_line, region: e.region, bytes: (e.new || e.remove || '').length })), spell: x.spell || null, finish: !!x.finish };
  return Object.assign(pick(p), { token, install: p.install ? pick(p.install) : undefined, uninstall: p.uninstall ? pick(p.uninstall) : undefined });
}

export class Host {
  constructor(o) {
    this.fx = o.fx; this.store = o.store; this.dialogs = o.dialogs; this.versions = o.versions; this.argv = o.argv;
    this.default_folder = o.default_folder || null; this.start_problem = null; this.opened = null;
    this.app_dir = o.app_dir || null;
    this.gate = null;                     // the write gate, made when a config is open (its roots are protected)
    this.plans = new Map();               // (S2) token -> {plan, config}: single use; cleared at every config open
    this.imports = new Map();             // (S3) token -> {from, from_sha256}: a sound file the page decodes (single use)
  }
  write_gate() {
    const st = this.opened_state || {};
    const roots = [st.config_dir, st.mod_dir, st.game_dir, this.app_dir];
    if (st.mod_dir) roots.push(nodePath.dirname(nodePath.dirname(st.mod_dir)));   // 7th Heaven: the parent of the mods folder
    if (!this.gate) this.gate = new WriteGate({ protected: roots });
    else this.gate.protected = new WriteGate({ protected: roots }).protected;
    return this.gate;
  }
  async open(dir) {
    const r = await this.fx.call('open', { dir, game: this.argv.game || null });
    if (r.refused) return r;
    this.plans.clear();                   // (S2) a plan dies at the next config open
    this.opened = r.ok.config_dir;
    this.opened_state = r.ok;
    this.write_gate();
    this.store.remember(r.ok.config_dir);
    return r;
  }
  keep(plan) {
    const token = crypto.randomBytes(16).toString('hex');
    this.plans.set(token, { plan, config: this.opened });
    if (this.plans.size > 16) this.plans.delete(this.plans.keys().next().value);
    return token;
  }
  // T10b: the bundled sample installed into a fresh temp folder and uninstalled again (nothing of the user's is touched)
  async selftest_install(kind) {
    const sound = kind === true || kind === 'sound', asset = kind === 'asset';
    const row = (ok, detail) => (asset ? { id: 'T12d', name: 'install, then uninstall, of the bundled sample with one sheet asset (base\\magic\\XSTS00.TEX and .S made and removed) in a temp folder', ok, detail }
                                 : sound ? { id: 'T11c', name: 'install, then uninstall, of the bundled sample with one sound clip (base\\sfx\\N.ogg made and removed) in a temp folder', ok, detail }
                                       : { id: 'T10b', name: 'install, then uninstall, of a bundled synthetic config in a temp folder (the real core, gate and running check)', ok, detail });
    let dir = null;
    try {
      dir = selftest_sandbox(nodePath.join(this.app_dir, 'samples', 's2cfg'));
      const cfg = nodePath.join(dir, 'mod', 'SpellExtConfig');
      const tree0 = selftest_tree(cfg) + '|' + selftest_tree(nodePath.join(dir, 'mod', 'base'));
      const magic0 = fs.readdirSync(nodePath.join(dir, 'mod', 'base', 'magic')).sort().join(',');
      const o = await this.fx.call('selftest_open', { dir: cfg });
      if (o.refused) return row(false, 'the sample did not open: ' + o.refused);
      const pl = await this.fx.call('selftest_plan', { sound: !!sound, asset });
      if (pl.refused) return row(false, 'the plan failed: ' + pl.refused);
      const p = pl.ok;
      const runningRefusal = p.running && !p.running.ok;
      if (!p.ok && runningRefusal && p.refused.length === 1) return row(true, 'refused: ' + p.running.message.slice(0, 300) + ' (as it must); the temp folder was made and removed, nothing written');
      if (!p.ok) return row(false, 'the plan refused: ' + p.refused.join('; '));
      const gate = new InstallGate(cfg);
      let r, made_magic = '', man_v = 0;
      try { r = await commit_install(p, gate, { verify: async () => (await this.fx.call('selftest_verify', { digest: p.after_digest })).ok }); made_magic = fs.readdirSync(nodePath.join(dir, 'mod', 'base', 'magic')).sort().join(','); man_v = JSON.parse(gate.read('EffectEditor/manifest.json').toString('utf8')).version; }
      catch (e) { if (e && e.name === 'RunningRefused') return row(true, 'refused: ' + e.message.slice(0, 300) + ' (as it must); the temp folder was made and removed'); throw e; }
      const u = (await this.fx.call('selftest_uninstall_plan', { id: p.id })).ok;
      if (!u || !u.ok) return row(false, 'installed, but the uninstall list refused: ' + (u ? u.refused.join('; ') : 'no answer'));
      const ur = await commit_uninstall(u, gate, { verify: async () => (await this.fx.call('selftest_verify', { digest: u.after_digest })).ok });
      const same = selftest_tree(cfg) + '|' + selftest_tree(nodePath.join(dir, 'mod', 'base')) === tree0;
      const made = sound ? Object.values(p.numbers.sounds || {}) : [];
      if (sound && !made.length) return row(false, 'the plan made no sound handle');
      if (asset) {
        const want = ['XSTS00.S', 'XSTS00.TEX'], added = made_magic.split(',').filter(n => !magic0.split(',').includes(n)).sort();
        const back = fs.readdirSync(nodePath.join(dir, 'mod', 'base', 'magic')).sort().join(',') === magic0;
        return row(same && back && JSON.stringify(added) === JSON.stringify(want) && man_v === 3 && Object.values(ur.identical).every(Boolean),
                   'installed (effect ' + p.numbers.effects.single + ', spell ' + p.numbers.spell + '; base\\magic gained ' + added.join(' + ') + '; the manifest version ' + man_v + '), uninstalled: the inis ' +
                   (Object.values(ur.identical).every(Boolean) ? 'byte-identical' : 'NOT IDENTICAL') + ', base\\magic ' + (back ? 'as before' : 'NOT AS BEFORE') + ', the whole tree ' + (same ? 'byte-identical to before' : 'NOT BYTE-IDENTICAL') + '; the temp folder was made and removed');
      }
      return row(same && Object.values(ur.identical).every(Boolean), 'installed (effect ' + p.numbers.effects.single + ', spell ' + p.numbers.spell + (sound ? ', [sound ' + made.join(', ') + '] + base\\sfx\\' + made[0] + '.ogg' : '') + ', ' + p.check.summary.effects + ' -> ' + p.check.summary.effects_after + ' effects) and uninstalled: ' +
                 (same ? 'byte-identical to before' : 'NOT BYTE-IDENTICAL') + '; the temp folder was made and removed');
    } catch (e) {
      return row(false, String(e && e.message || e));
    } finally {
      try { await this.fx.call('selftest_close'); } catch (e) { /* the worker */ }
      if (dir) selftest_remove(dir);
    }
  }
  async handle(route, body, url) {
    if (!String(url || '').startsWith(ORIGIN)) return { refused: 'not from the app\'s page' };
    if (ROUTES.indexOf(route) < 0) return { refused: 'no route ' + route };
    const b = body && typeof body === 'object' ? body : {};
    try {
      switch (route) {
        case 'app.state': {
          const st = await this.fx.call('state');
          return { ok: { versions: this.versions, state: st.ok || { open: false }, start_problem: this.start_problem, recent: this.store.get('recent'),
                         default_folder: this.default_folder, settings: { targets: this.store.get('targets'), rate: this.store.get('rate'), fighters: this.store.get('fighters') } } };
        }
        case 'app.pick_folder': {
          const p = this.dialogs.pick_folder('Open a SpellExtConfig folder (read only)');
          return p ? this.open(p) : { ok: null };
        }
        case 'app.open_recent': {
          const r = this.store.get('recent');
          const i = Number(b.i);
          if (!Number.isInteger(i) || i < 0 || i >= r.length) return { refused: 'no recent folder ' + b.i };
          return this.open(r[i]);
        }
        case 'app.open_default': return this.default_folder ? this.open(this.default_folder) : { refused: 'no default folder' };
        case 'app.settings': {
          const v = {};
          if ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(b.targets)) v.targets = b.targets;        // (S4) 1-6 (0.4.0 kept only 1-3); (stage 7) 1-11
          if (b.fighters && typeof b.fighters === 'object') v.fighters = clean_fighters(b.fighters);
          if ([15, 30, 60].includes(b.rate)) v.rate = b.rate;
          this.store.set(v);
          return { ok: v };
        }
        case 'fx.sections': return this.fx.call('sections');
        case 'fx.section': {
          if (!Number.isInteger(b.k) || b.k < 0 || b.k > 4096) return { refused: 'no section ' + b.k };
          const t = Number.isInteger(b.targets) && b.targets >= 1 && b.targets <= 11 ? b.targets : 1;
          return this.fx.call('section', { k: b.k, targets: t });
        }
        case 'fx.sound': {
          if (![1, 2].includes(b.route) || !Number.isInteger(b.id) || b.id < 1 || b.id > 65535) return { refused: 'not a sound: ' + b.route + ' ' + b.id };
          return this.fx.call('sound', { route: b.route, id: b.id, original: !!b.original });
        }
        // ---- (S3) sounds: import (WAV by our parser in the worker; other formats decoded by the page's Chromium), render,
        // the pending handles, the route, the game sounds; the page never names a path
        case 'sound.import': {
          const p = this.dialogs.open_sound ? this.dialogs.open_sound() : null;
          if (!p) return { ok: null };
          const rg = new ReadGate([nodePath.dirname(p)], { max: 200 << 20 });
          const bytes = rg.read(p);
          const from = nodePath.basename(p), from_sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
          if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WAVE') {
            const r = await this.fx.call('sound_import_wav', { bytes, from });
            return r.refused ? r : { ok: Object.assign(r.ok, { from, from_sha256 }) };
          }
          const token = crypto.randomBytes(12).toString('hex');
          this.imports.set(token, { from, from_sha256 });
          return { ok: { decode: true, token, from, from_sha256, bytes: new Uint8Array(bytes) } };
        }
        case 'sound.import_pcm': {
          const t = typeof b.token === 'string' ? this.imports.get(b.token) : null;
          if (t) this.imports.delete(b.token);
          if (!t) return { refused: 'no such import' };
          if (!Array.isArray(b.planar) || b.planar.length < 1 || b.planar.length > 2 || !b.planar.every(x => x instanceof Float32Array && x.length === b.planar[0].length && x.length <= 192000 * 60)) return { refused: 'not decoded audio' };
          if (![44100].includes(b.rate)) return { refused: 'the page decodes at 44,100 Hz' };
          const r = await this.fx.call('sound_import_pcm', { planar: b.planar, rate: b.rate, decoder: String(b.decoder || 'chromium').slice(0, 80) });
          return r.refused ? r : { ok: Object.assign(r.ok, { from: t.from, from_sha256: t.from_sha256 }) };
        }
        case 'sound.import_game': {
          if (!Number.isInteger(b.id) || b.id < 1 || b.id > 750) return { refused: 'no game sound ' + b.id };
          return this.fx.call('sound_import_game', { id: b.id });
        }
        case 'sound.render': {
          const c = clip_of(b.clip);
          if (!c || !c.source) return { refused: 'no clip' };
          return this.fx.call('sound_render', { clip: c, serial: Number.isInteger(b.serial) && b.serial >= 0 && b.serial < 65536 ? b.serial : 54845 });
        }
        case 'sound.pending': {
          if (!Array.isArray(b.clips) || b.clips.length > 64) return { refused: 'no clips' };
          const clips = b.clips.map(clip_of).filter(Boolean);
          return this.fx.call('sound_pending', { clips });
        }
        case 'sound.route': return this.fx.call('sound_route');
        case 'sound.games': return this.fx.call('sound_games');
        case 'sound.view': {
          if (typeof b.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha256)) return { refused: 'no source' };
          return this.fx.call('sound_view', { sha256: b.sha256 });
        }
        // ---- (S4) assets: the page names a kind, main's dialog picks the files (read only, at most 64 MB each), the worker
        // keeps them by sha256; the page never names a path
        case 'asset.import': {
          const kinds = ['frames', 'atlas', 'obj', 'objseq', 'texture'];
          if (!kinds.includes(b.kind)) return { refused: 'not an import kind: ' + b.kind };
          const ps = this.dialogs.open_assets ? this.dialogs.open_assets(b.kind) : null;
          if (!ps || !ps.length) return { ok: null };
          if (ps.length > 600) return { refused: ps.length + ' files: at most 600' };
          const out = [];
          for (const p of ps) {
            const name = nodePath.basename(p);
            if (!ASSET_FILE_RE.test(name)) return { refused: name + ': a source is a .png, .obj or .mtl file named with letters, digits, spaces and _ ( ) . , + - (at most 80): give it such a name' };
            const rg = new ReadGate([nodePath.dirname(p)], { max: 64 << 20 });
            const bytes = rg.read(p);
            const r = await this.fx.call('asset_put', { bytes, file: name });
            if (r.refused || r.ok.problem) return { refused: name + ': ' + (r.refused || r.ok.problem) };
            out.push(Object.assign({ file: name }, r.ok));
          }
          return { ok: out };
        }
        case 'asset.build': {
          const why = check_asset(b.asset);
          if (why) return { refused: why };
          return this.fx.call('asset_build', { asset: b.asset });
        }
        case 'asset.pending': {
          if (!Array.isArray(b.assets) || b.assets.length > ASSETS_MAX) return { refused: 'no assets' };
          for (const a of b.assets) { const why = check_asset(a); if (why) return { refused: why }; }
          return this.fx.call('asset_pending', { assets: b.assets });
        }
        case 'asset.budget': {
          if (!isText(b.script, TEXT_MAX)) return { refused: 'no script' };
          return this.fx.call('bake_budget', { script: b.script });
        }
        case 'fx.party': return this.fx.call('party', { model: typeof b.model === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(b.model) ? b.model : null });
        case 'fx.enemy_models': return this.fx.call('enemy_models');
        case 'fx.caster_for': return this.fx.call('caster_for', { number: Number.isInteger(b.number) ? b.number : null, need: Number.isInteger(b.need) && b.need > 0 && b.need < 255 ? b.need : 1 });
        case 'selftest.run': {
          const r = await this.fx.call('selftest');
          if (r.refused) return r;
          // T9b (S1): the write gate refuses a folder holding FF7_SpellExt_*.ini (our sample one) and the app's folder, and
          // allows a new folder elsewhere; nothing is written by the test
          if (this.app_dir) {
            const g = new WriteGate({ protected: [this.app_dir] });
            const sample = nodePath.join(this.app_dir, 'samples', 'gate');
            const a1 = g.why_not(nodePath.join(sample, 'sub')), a2 = g.why_not(this.app_dir);
            const free = nodePath.join(os.tmpdir(), 'sxfx-selftest-not-made-' + process.pid);
            const a3 = g.why_not(free);
            const ok = !!a1 && !!a2 && a3 === null && !fs.existsSync(free);
            r.ok.checks.push({ id: 'T9b', name: 'the write gate: refuses a folder beside FF7_SpellExt_*.ini and the app\'s own folder, allows a new folder elsewhere', ok,
                               detail: (a1 ? 'refused (ini)' : 'NOT REFUSED (ini)') + '; ' + (a2 ? 'refused (app)' : 'NOT REFUSED (app)') + '; ' + (a3 === null ? 'allowed' : 'REFUSED: ' + a3) + '; nothing written' });
          }
          // T10a (S2): the running-game check itself (Linux: /proc; Windows: tasklist): it works and sees the editor
          { const l = list_now(), v = check_now();
            r.ok.checks.push({ id: 'T10a', name: 'the running-game check (FF7, 7th Heaven, Wine): the process list is read and shows the editor itself', ok: !l.error && v.own_seen && l.procs.length > 1,
                               detail: (l.error ? 'ERROR: ' + l.error : l.platform + ': ' + l.procs.length + ' processes read, the editor (pid ' + process.pid + ') ' + (v.own_seen ? 'seen' : 'NOT SEEN')) + '; verdict now: ' + v.message.slice(0, 400) }); }
          // T10b (S2): install, then uninstall, the bundled synthetic sample in a fresh temp folder, through the real core,
          // the real install gate and the real running check; the temp folder removed after
          if (this.app_dir) r.ok.checks.push(await this.selftest_install());
          // T11c (S3): the same with one sound clip: [sound N] in the region and base\sfx\N.ogg, made and removed
          if (this.app_dir) r.ok.checks.push(await this.selftest_install(true));
          // T12d (S4): the same with one sheet asset: base\magic\XSTS00.TEX and .S made and removed, the manifest version 3
          if (this.app_dir) r.ok.checks.push(await this.selftest_install('asset'));
          return { ok: { checks: r.ok, versions: this.versions } };
        }
        // ---- (S1) the editor: reading edited texts, the preview, the project, the export
        case 'fx.read_text': case 'fx.frames': {
          if (!isText(b.script, TEXT_MAX) || !isText(b.section, SECTION_MAX)) return { refused: 'no texts (or a character above 255)' };
          const number = Number.isInteger(b.number) && b.number >= 0x100 && b.number <= 0xffff ? b.number : 0x600;
          if (route === 'fx.read_text') return this.fx.call('read_texts', { script: b.script, section: b.section, number });
          const t = Number.isInteger(b.targets) && b.targets >= 1 && b.targets <= 11 ? b.targets : 1;
          const passes = Number.isInteger(b.loop_passes) && b.loop_passes >= 1 && b.loop_passes <= 20 ? b.loop_passes : 2;
          const muted = Array.isArray(b.muted) ? b.muted.filter(x => Number.isInteger(x) && x > 0 && x <= 12000).slice(0, 4096) : [];
          return this.fx.call('preview', { script: b.script, section: b.section, number, targets: t, loop_passes: passes, muted });
        }
        case 'fx.handles': return this.fx.call('handles');
        case 'fx.camera_list': return this.fx.call('camera_list');
        case 'fx.spell_cameras': return Number.isInteger(b.number) ? this.fx.call('spell_cameras', { number: b.number }) : { refused: 'no effect number' };
        case 'fx.camera_views': {                      // (0.6.0) numbers only, bounded: the camera file is read by the worker from the opened config
          const num = x => Number.isFinite(x) && Math.abs(x) < 1e6;
          const v3 = v => Array.isArray(v) && v.length === 3 && v.every(num);
          if (!Number.isInteger(b.number) || !Number.isInteger(b.frames) || b.frames < 1 || b.frames > 700 || !Number.isInteger(b.caster) || b.caster < 0 || b.caster > 14 ||
              !Number.isInteger(b.mask) || !Array.isArray(b.home) || b.home.length !== 2 || !b.home.every(v3) || !Array.isArray(b.actors) || b.actors.length !== 15) return { refused: 'bad camera arguments' };
          const actors = b.actors.map(a => (a && Array.isArray(a.place) && a.place.length === 2 && a.place.every(num) && Array.isArray(a.bones) && a.bones.length <= 50 && a.bones.every(v3) && Number.isInteger(a.body)
                                              ? { place: a.place, bones: a.bones, body: a.body } : null));
          return this.fx.call('camera_views', { number: b.number, frames: b.frames, caster: b.caster, mask: b.mask, home: b.home, actors });
        }
        case 'fx.numbers': return this.fx.call('numbers');
        case 'fx.prefix': {
          if (typeof b.prefix !== 'string' || b.prefix.length > 8) return { refused: 'no prefix' };
          return this.fx.call('prefix_check', { prefix: b.prefix, source: typeof b.source === 'string' ? b.source.slice(0, 31) : null });
        }
        case 'project.new_from': {
          if (!Number.isInteger(b.k) || b.k < 0 || b.k > 4096) return { refused: 'no section ' + b.k };
          return this.fx.call('new_from', { k: b.k });
        }
        case 'project.save_as': case 'project.save': {
          const why = check_state(b.state);
          if (why) return { refused: why };
          const gate = this.write_gate();
          let token = route === 'project.save' && typeof b.token === 'string' ? b.token : null;
          if (token && !gate.folders.has(token)) return { refused: 'that project folder is not known to the editor: Save as...' };
          if (!token) {
            const p = this.dialogs.save_project(String(b.state.meta.name || 'effect').replace(/[^A-Za-z0-9_ -]/g, '_').slice(0, 40) + '.sxfx');
            if (!p) return { ok: null };
            token = gate.allow(p, 'project');
          }
          const st = b.state;
          st.meta.saved = new Date().toISOString();
          const files = PJ.to_files(st);
          // (S3) each clip's source sounds/<id>.src.wav, from the worker's bank (its sha256 checked)
          for (const c of st.meta.sounds || []) {
            const r = await this.fx.call('sound_source', { sha256: c.source.sha256 });
            if (r.refused || !r.ok) return { refused: 'not saved: the source of the clip ' + c.id + ' is not loaded (' + (r.refused || 'gone') + ')' };
            files.push({ name: 'sounds/' + c.id + '.src.wav', bytes: r.ok });
          }
          // (S4) each asset's sources assets/<id>/<file>, byte for byte from the worker's bank (sha256 checked)
          for (const a of st.meta.assets || []) for (const sc of a.sources || []) {
            const r = await this.fx.call('asset_source', { sha256: sc.sha256 });
            if (r.refused || !r.ok) return { refused: 'not saved: the source ' + sc.file + ' of the asset ' + a.id + ' is not loaded (' + (r.refused || 'gone') + ')' };
            if (crypto.createHash('sha256').update(r.ok).digest('hex') !== sc.sha256) return { refused: 'not saved: the source ' + sc.file + ' is not the recorded one' };
            files.push({ name: 'assets/' + a.id + '/' + sc.file, bytes: r.ok });
          }
          gate.write(token, files);
          return { ok: { token, folder: nodePath.basename(gate.path_of(token)), files: files.map(f => f.name), saved: st.meta.saved } };
        }
        case 'project.open': {
          const p = this.dialogs.open_project();
          if (!p) return { ok: null };
          const rg = new ReadGate([p]);
          const real = rg.real(p);
          const st = PJ.from_files(name => rg.readOrNull(nodePath.join(real, ...name.split('/')), 1 << 20));
          let token = null, note = null;
          // (S3) each clip's source into the worker's bank (sha256 as recorded)
          const lost = [];
          for (const c of (st.meta.sounds || [])) {
            const ok = c && /^[A-Za-z0-9_-]{1,40}$/.test(c.id || '') && c.source && /^[0-9a-f]{64}$/.test(c.source.sha256 || '');
            const bytes = ok ? rg.readOrNull(nodePath.join(real, 'sounds', c.id + '.src.wav'), 64 << 20) : null;
            const r = bytes ? await this.fx.call('sound_put', { bytes, sha256: c.source.sha256 }) : { refused: 'missing' };
            if (r.refused || (r.ok && r.ok.problem)) lost.push((c && c.id) + ': sounds/' + (c && c.id) + '.src.wav ' + (r.refused || r.ok.problem));
          }
          // (S4) each asset's sources into the worker's bank (sha256 as recorded)
          const alost = [];
          for (const a of (st.meta.assets || [])) {
            if (check_asset(a)) { alost.push((a && a.id) + ': ' + check_asset(a)); continue; }
            for (const sc of a.sources) {
              const bytes = rg.readOrNull(nodePath.join(real, 'assets', a.id, sc.file), 64 << 20);
              const r = bytes ? await this.fx.call('asset_put', { bytes, sha256: sc.sha256, file: sc.file }) : { refused: 'missing' };
              if (r.refused || (r.ok && r.ok.problem)) alost.push(a.id + ': assets/' + a.id + '/' + sc.file + ' ' + (r.refused || r.ok.problem));
            }
          }
          if (alost.length) lost.push('assets: ' + alost.join('; '));
          if (lost.length) note = 'sources not loaded: ' + lost.join('; ');
          try { token = this.write_gate().allow(real, 'project'); } catch (e) { note = 'opened read only: ' + e.message; }
          return { ok: { state: st, token, folder: nodePath.basename(real), note } };
        }
        case 'export.choose': {
          const p = this.dialogs.choose_export();
          if (!p) return { ok: null };
          const token = this.write_gate().allow(p, 'export');
          return { ok: { token, folder: p } };
        }
        case 'export.run': {
          const why = check_state(b.state);
          if (why) return { refused: why };
          const gate = this.write_gate();
          if (typeof b.token !== 'string' || !gate.folders.has(b.token)) return { refused: 'choose the export folder first' };
          const r = await this.fx.call('export_build', { project: { id: b.state.meta.id, name: b.state.meta.name, saved: b.state.meta.saved || '', spell: b.state.meta.spell,
                                                                   prefix: b.state.meta.prefix, sounds: b.state.meta.sounds || [], assets: b.state.meta.assets || [], effects: b.state.effects } });
          if (r.refused) return r;
          const out = r.ok;
          if (!out.ok) return { ok: { written: false, refused: out.refused, report: out.report } };
          // a folder is exported into again only if it holds a manifest of the same project; then only its listed files
          const names = gate.list(b.token).filter(n => !n.startsWith('.'));
          if (names.length) {
            const m = gate.read(b.token, 'manifest.json');
            let mj = null; try { mj = m ? JSON.parse(new TextDecoder().decode(m)) : null; } catch (e) { mj = null; }
            if (!mj || mj.project !== b.state.meta.id) return { ok: { written: false, refused: ['the folder is not empty and holds no export of this project: choose an empty folder'], report: out.report } };
            const listed = new Set((mj.files || []).map(f => f.name.split('/')[0]).concat(['manifest.json']));
            const foreign = names.filter(n => !listed.has(n));
            if (foreign.length) return { ok: { written: false, refused: ['the folder holds files the earlier export did not write (' + foreign.slice(0, 3).join(', ') + '): choose an empty folder'], report: out.report } };
          }
          const written = gate.write(b.token, out.files.map(f => ({ name: f.name, bytes: f.bytes })));
          return { ok: { written: true, files: written.length, report: out.report, manifest: out.manifest, folder: gate.path_of(b.token) } };
        }
        // ---- (S2) the install into the opened SpellExtConfig
        case 'install.plan': case 'install.reinstall_plan': {
          const why = check_state(b.state);
          if (why) return { refused: why };
          if (!this.opened) return { refused: 'no SpellExtConfig folder is open: the install target is the opened one' };
          const project = { id: b.state.meta.id, name: b.state.meta.name, prefix: b.state.meta.prefix, spell: b.state.meta.spell, sounds: b.state.meta.sounds || [], assets: b.state.meta.assets || [], effects: b.state.effects };
          const sp = { project, spell: b.spell === undefined ? true : !!b.spell, spell_name: typeof b.spell_name === 'string' ? b.spell_name.slice(0, 31) : undefined };
          const r = await this.fx.call(route === 'install.plan' ? 'install_plan' : 'reinstall_plan', sp);
          if (r.refused) return r;
          return { ok: plan_view(r.ok, this.keep(r.ok)) };
        }
        case 'install.uninstall_plan': {
          if (typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(b.id)) return { refused: 'no installed project ' + b.id };
          if (!this.opened) return { refused: 'no SpellExtConfig folder is open' };
          const r = await this.fx.call('uninstall_plan', { id: b.id });
          if (r.refused) return r;
          return { ok: plan_view(r.ok, this.keep(r.ok)) };
        }
        case 'install.status': {
          if (!this.opened) return { ok: { entries: [] } };
          return this.fx.call('install_status');
        }
        case 'install.commit': case 'install.uninstall_commit': {
          const t = typeof b.token === 'string' ? this.plans.get(b.token) : null;
          if (t) this.plans.delete(b.token);                           // single use, whatever happens next
          if (!t) return { refused: 'no such list (a list is used once, and dies when a folder is opened): make the list again' };
          if (t.config !== this.opened) return { refused: 'the list was made for another folder: make the list again' };
          const p = t.plan;
          const wantKind = route === 'install.commit' ? ['install', 'reinstall'] : ['uninstall'];
          if (!wantKind.includes(p.kind)) return { refused: 'not a list for this button' };
          if (!p.ok) return { refused: 'the list has refusals: nothing is written' };
          const what = p.kind === 'uninstall' ? 'Uninstall' : p.kind === 'reinstall' ? 'Reinstall' : 'Install';
          const ip = p.kind === 'reinstall' ? p.install : p;
          const detail = p.kind === 'uninstall'
            ? p.edits.filter(e => !e.by_hand).length + ' region(s) removed exactly, ' + p.deletes.length + ' script(s) deleted, ' + p.kept.length + ' kept' + ((p.by_hand || []).length + (p.gone || []).length ? ', ' + ((p.by_hand || []).length + (p.gone || []).length) + ' part(s) already removed by you' : '') + '; backup first in EffectEditor\\backup\\.'
            : ip.files.length + ' new script(s), ' + ip.edits.length + ' region(s), backup in EffectEditor\\backup\\.' + (p.kind === 'reinstall' ? ' The installed copy is uninstalled first (the same numbers).' : '');
          const yes = this.dialogs.confirm_install({ what, name: p.name, target: this.opened,
                                                     message: what + ' "' + p.name + '" into ' + this.opened + '?',
                                                     detail: detail + ' FF7, 7th Heaven and Wine were not running when the list was made; it is checked again now.' });
          if (!yes) return { ok: { written: false, cancelled: true, report: 'Cancelled: nothing was written.' } };
          const gate = new InstallGate(this.opened);
          const verify = async (digest) => { const v = await this.fx.call('install_verify', { digest }); return v.ok || { ok: false, why: v.refused }; };
          const report = [];
          try {
            if (p.kind === 'uninstall' || p.kind === 'reinstall') {
              const u = p.kind === 'uninstall' ? p : p.uninstall;
              const r = await commit_uninstall(u, gate, { verify: () => verify(u.after_digest) });
              report.push('Uninstalled "' + u.name + '":', ...r.report.map(x => '  ' + x));
            }
            if (p.kind !== 'uninstall') {
              const r = await commit_install(ip, gate, { verify: () => verify(ip.after_digest) });
              report.push(r.report, '', 'Start the game through 7th Heaven: the DLL reads the new script and sections at start-up.' +
                (ip.spell && ip.spell.number ? ' In battle: Magic -> ' + ip.spell.name + ' (every character, last of the attack spells).' : '') +
                ' The log (FF7_SpellExt.log) should say: native effect ' + ip.numbers.effects[Object.keys(ip.numbers.effects)[0]].slice(2).padStart(4, '0') + ': plays ... at start-up, and "started for actor ..." at the cast.');
            }
          } catch (e) {
            await this.open(this.opened);
            return { ok: { written: false, refused: [String(e && e.message || e)], report: report.concat(['NOT DONE: ' + String(e && e.message || e)]).join('\n') } };
          }
          await this.open(this.opened);                                   // the worker reads the target again
          return { ok: { written: true, report: report.join('\n') } };
        }
        case 'install.show_backup': {
          if (!this.opened || typeof b.backup !== 'string' || !/^EffectEditor\/backup\/[A-Za-z0-9_-]{1,80}$/.test(b.backup)) return { refused: 'no backup folder' };
          const p = nodePath.join(this.opened, ...b.backup.split('/'));
          if (this.dialogs.show_folder) this.dialogs.show_folder(p);
          return { ok: p };
        }
        case 'selftest.save': {
          if (typeof b.text !== 'string' || b.text.length > 1 << 20) return { refused: 'no report text' };
          const p = this.dialogs.save_report(b.text);
          return { ok: p };
        }
      }
    } catch (e) {
      return { refused: (e instanceof WriteRefused ? 'not written: ' : '') + String(e && e.message || e) };
    }
    return { refused: 'no route ' + route };
  }
}
// the sample's tree (minus EffectEditor\) as one sha256 (read only)
function selftest_tree(dir) {
  const h = crypto.createHash('sha256');
  const walk = (d, rel) => { for (const n of fs.readdirSync(d).sort()) { if (!rel && n === 'EffectEditor') continue; const p = nodePath.join(d, n); const st = fs.lstatSync(p); if (st.isDirectory()) walk(p, rel + n + '/'); else h.update(rel + n + '\0' + crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') + '\n'); } };
  walk(dir, '');
  return h.digest('hex');
}
