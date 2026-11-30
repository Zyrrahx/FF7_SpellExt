// targetview.js - what an install plan reads of its TARGET SpellExtConfig (S2_PLAN 3, 4), fresh from disk at plan
// time (never the session's cached bytes: SpellExt Config may have saved since), read only through a read gate; and an
// overlay of it (the files as an install or uninstall would leave them, in memory). Lazily read, kept per view.
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { find_ci } from './readgate.js';

export const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const INI = /^ff7_spellext_.*\.ini$/i;

export class DiskView {
  // gate: a ReadGate over the config, its mod and the game; o: {config_dir, mod_dir, game, lgp_names (fn -> [names])}
  constructor(gate, o) {
    this.gate = gate; this.config_dir = o.config_dir; this.mod_dir = o.mod_dir; this.game = o.game || null;
    this.lgp_names_fn = o.lgp_names || null;
    this._inis = null; this._effects_dir = undefined; this._scripts = null; this._cache = new Map();
  }
  path(rel) { return nodePath.join(this.config_dir, ...rel.split('/')); }
  // the top-level FF7_SpellExt_*.ini files: Map(name as on disk -> Buffer)
  inis() {
    if (this._inis) return this._inis;
    const m = new Map();
    for (const n of this.gate.list(this.config_dir).sort()) if (INI.test(n)) { const p = nodePath.join(this.config_dir, n); if (!this.gate.isDir(p)) m.set(n, this.gate.read(p)); }
    return (this._inis = m);
  }
  ini_name(name) { const l = name.toLowerCase(); for (const n of this.inis().keys()) if (n.toLowerCase() === l) return n; return null; }
  ini(name) { const n = this.ini_name(name); return n ? this.inis().get(n) : null; }
  effects_dir() { if (this._effects_dir === undefined) this._effects_dir = find_ci(this.gate, this.config_dir, 'effects'); return this._effects_dir; }
  // the names in effects\ (as on disk)
  script_names() {
    if (this._scripts) return this._scripts;
    const d = this.effects_dir();
    return (this._scripts = d ? this.gate.list(d) : []);
  }
  script(name) {                                     // effects\NAME.txt, any case, or null
    const want = (name + '.txt').toLowerCase();
    const n = this.script_names().find(x => x.toLowerCase() === want);
    return n ? this.gate.read(nodePath.join(this.effects_dir(), n)) : null;
  }
  effects_file_names() { return this.script_names(); }
  cameras() {
    return this.memo('cameras', () => {
      const d = find_ci(this.gate, this.config_dir, 'cameras');
      if (!d) return [];
      return this.gate.list(d).filter(n => /\.txt$/i.test(n)).sort().map(n => ({ name: n, bytes: this.gate.read(nodePath.join(d, n)) }));
    });
  }
  // enemies\**\*.ini and scenes\**\*.ini (for the numbers only): [{name, text}]
  extra_inis() {
    return this.memo('extra', () => {
      const out = [];
      const walk = (dir, rel, depth) => {
        if (depth > 6) return;
        let names = [];
        try { names = this.gate.list(dir); } catch (e) { return; }
        for (const n of names.sort()) {
          const p = nodePath.join(dir, n);
          if (this.gate.isDir(p)) walk(p, rel + n + '/', depth + 1);
          else if (/\.ini$/i.test(n)) { try { out.push({ name: rel + n, text: this.gate.read(p, 16 << 20).toString('latin1') }); } catch (e) { /* too large: not a config file */ } }
        }
      };
      for (const top of ['enemies', 'scenes']) { const d = find_ci(this.gate, this.config_dir, top); if (d) walk(d, top + '/', 0); }
      return out;
    });
  }
  list_names(rel_dir_parts, root) {
    let d = root;
    for (const part of rel_dir_parts) { d = d ? find_ci(this.gate, d, part) : null; }
    if (!d) return [];
    try { return this.gate.list(d); } catch (e) { return []; }
  }
  magic_names() { return this.memo('magic', () => this.list_names(['base', 'magic'], this.mod_dir)); }
  // (S4) every magic folder of THIS mod (base, anim_x4, model_standard, ...: <mod>\<folder>\magic, whatever its
  // condition): [{folder, name}]
  mod_magic_names() {
    return this.memo('modmagic', () => {
      const out = [];
      let tops = [];
      try { tops = this.gate.list(this.mod_dir); } catch (e) { tops = []; }
      for (const t of tops.sort()) {
        const d = nodePath.join(this.mod_dir, t);
        if (!this.gate.isDir(d) || /^spellextconfig$/i.test(t)) continue;
        for (const n of this.list_names([t, 'magic'], this.mod_dir)) out.push({ folder: t + '\\magic', name: n });
      }
      return out;
    });
  }
  // (S4) SpellExtConfig\files\** (the loose files the DLL's open hook serves first for .S and .RSD; depth 12): [names]
  files_names() {
    return this.memo('files', () => {
      const out = [];
      const walk = (d, depth) => { if (depth > 12) return; let ns = []; try { ns = this.gate.list(d); } catch (e) { return; } for (const n of ns) { const p = nodePath.join(d, n); if (this.gate.isDir(p)) walk(p, depth + 1); else out.push(n); } };
      const f = find_ci(this.gate, this.config_dir, 'files');
      if (f) walk(f, 0);
      return out;
    });
  }
  // (S4) the magic names other active mods hold (route.js other_mods_magic; set by the planner): Map NAME -> why
  other_magic() { return this.other_magic_map || new Map(); }
  sfx_names() { return this.memo('sfx', () => this.list_names(['base', 'sfx'], this.mod_dir)); }
  // (S3d) numbers other active mods' sfx folders name (route.js other_mods_numbers; set by the planner): Map n -> why
  other_sfx() { return this.other_sfx_map || new Map(); }
  lgp_names() { return this.memo('lgp', () => { try { return this.lgp_names_fn ? this.lgp_names_fn() : []; } catch (e) { return []; } }); }
  json(rel) {
    return this.memo('json:' + rel, () => {
      const parts = rel.split('/');
      let d = this.config_dir;
      for (const p of parts.slice(0, -1)) { d = d ? find_ci(this.gate, d, p) : null; }
      const f = d ? find_ci(this.gate, d, parts[parts.length - 1]) : null;
      if (!f) return null;
      const b = this.gate.read(f, 32 << 20);
      try { return JSON.parse(b.toString('utf8')); } catch (e) { return { unreadable: e.message }; }
    });
  }
  editor_manifest() { return this.json('EffectEditor/manifest.json'); }
  importer_manifest() { return this.json('FF8Importer/manifest.json'); }
  memo(k, fn) { if (!this._cache.has(k)) this._cache.set(k, fn()); return this._cache.get(k); }
}

// the view as an install or uninstall would leave it: some inis replaced, scripts added or removed (in memory)
export class Overlay {
  constructor(base, o) {
    this.base = base;
    this.ini_over = new Map(Object.entries(o.inis || {}).map(([k, v]) => [k.toLowerCase(), v]));
    this.add = new Map(Object.entries(o.scripts || {}).map(([k, v]) => [k.toLowerCase(), { name: k, bytes: v }]));
    this.del = new Set((o.removed || []).map(n => n.toLowerCase()));
    this.manifest_over = o.manifest === undefined ? undefined : o.manifest;
    this.sfx_del = new Set((o.sfx_removed || []).map(n => n.toLowerCase())); this.sfx_add = o.sfx_added || [];
    this.magic_del = new Set((o.magic_removed || []).map(n => n.toLowerCase())); this.magic_add = o.magic_added || [];
    this.mrf_del = new Set((o.mrf_removed || []).map(n => n.toLowerCase()));   // (S4 review 1, M1) the morph files the uninstall removes
    this.config_dir = base.config_dir; this.mod_dir = base.mod_dir; this.game = base.game;
  }
  inis() {
    const m = new Map();
    for (const [n, b] of this.base.inis()) m.set(n, this.ini_over.has(n.toLowerCase()) ? this.ini_over.get(n.toLowerCase()) : b);
    return m;
  }
  ini_name(name) { return this.base.ini_name(name); }
  ini(name) { const n = this.ini_name(name); return n ? this.inis().get(n) : null; }
  script_names() {
    const names = this.base.script_names().filter(n => !this.del.has(n.replace(/\.txt$/i, '').toLowerCase()) && !this.mrf_del.has(n.toLowerCase()));
    for (const [k, v] of this.add) if (!names.some(n => n.toLowerCase() === k + '.txt')) names.push(v.name + '.txt');
    return names;
  }
  script(name) {
    const l = name.toLowerCase();
    if (this.add.has(l)) return this.add.get(l).bytes;
    if (this.del.has(l)) return null;
    return this.base.script(name);
  }
  effects_file_names() { return this.script_names(); }
  cameras() { return this.base.cameras(); }
  extra_inis() { return this.base.extra_inis(); }
  magic_names() { return this.base.magic_names().filter(n => !this.magic_del.has(n.toLowerCase())).concat(this.magic_add.filter(n => !this.base.magic_names().some(x => x.toLowerCase() === n.toLowerCase()))); }
  // (S4 review 1, M1) base\magic as this overlay leaves it: the names the uninstall removes are gone
  mod_magic_names() { return this.base.mod_magic_names().filter(x => !(/^base\\magic$/i.test(x.folder) && this.magic_del.has(x.name.toLowerCase()))); }
  files_names() { return this.base.files_names(); }
  other_magic() { return this.base.other_magic(); }
  sfx_names() { return this.base.sfx_names().filter(n => !this.sfx_del.has(n.toLowerCase())).concat(this.sfx_add.filter(n => !this.base.sfx_names().some(x => x.toLowerCase() === n.toLowerCase()))); }
  other_sfx() { return this.base.other_sfx(); }
  lgp_names() { return this.base.lgp_names(); }
  editor_manifest() { return this.manifest_over === undefined ? this.base.editor_manifest() : this.manifest_over; }
  importer_manifest() { return this.base.importer_manifest(); }
}
