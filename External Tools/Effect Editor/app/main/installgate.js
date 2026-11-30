// installgate.js - the ONLY module that writes into a SpellExtConfig (S2_PLAN 7). writegate.js (S1's export and project
// gate) is unchanged and still refuses the config, the mod, the game and 7th Heaven. This gate is a separate path, used
// only by the install routes and the Self-test's T10b (a bundled sample in a temp folder), always behind the install
// core (core/installer.js), which runs the running-game check before anything is written.
// Its target is ONE folder: the opened SpellExtConfig (realpath, holding FF7_SpellExt_Effects.ini). Allowed in it, and
// nothing else (names matched without case against what is on disk; every existing path component lstat'ed: a link
// anywhere refuses):
//   FF7_SpellExt_Effects.ini, FF7_SpellExt_Spells.ini       read, replace (part file, fsync, rename, read back)
//   effects/NAME.txt (NAME ^[A-Za-z0-9_-]{1,31}$)            read, create (O_EXCL; refused when the name is there in any case), remove
//   EffectEditor/manifest.json                               read, replace
//   EffectEditor/backup/<stamp>_<id>[_uninstall][_N]/...     create (new files only), read
// (S3d) and ONE folder outside it, named @sfx/: realpath(<SpellExtConfig>/..)/base/sfx (each component found without case
// and lstat'ed; the parent must hold no ff7_en.exe, 7th Heaven.exe / 7thHeaven.exe or 7thWorkshop; base must exist; sfx
// may be made, the only folder this gate ever makes outside the SpellExtConfig):
//   @sfx/NNNNN.ogg (N in 53848-58089)                        read, find, create (O_EXCL; refused when ANY name there, in
//                                                            any case, is N, N.<x> or <x>_N.<x>), remove (that exact name)
//   EffectEditor/backup/<stamp>_<id>.../sfx/NNNNN.ogg         read, find, create
// (S4c) and a SECOND folder outside it, named @magic/: realpath(<SpellExtConfig>/..)/base/magic (found without case, each
// component lstat'ed, the same parent rules; it must EXIST: a SpellExt mod always has it, and it is never made):
//   @magic/NAME.EXT (NAME ^[A-Z][A-Z0-9_-]{0,7}$, EXT TEX|S|RSD|P)   read, find, create (O_EXCL; refused when any name there
//                                                            equals it in any case), remove (that exact name only)
//   effects/NAME.MRF (the same NAME rule)                    read, find, create, remove (as effects/NAME.txt)
//   EffectEditor/backup/<stamp>_<id>.../magic/NAME.EXT, .../effects/NAME.MRF   read, find, create
// Never: mod.xml, FFNx.toml, settings.xml, any .dll or .exe, 7thWorkshop, '..', an absolute path, a device name.
import fs from 'node:fs';
import nodePath from 'node:path';
import { sfx_clash, SOUND_SECTION_MIN, SOUND_SECTION_MAX } from '../core/sound/clips.js';

export class InstallGateRefused extends Error { constructor(m) { super(m); this.name = 'InstallGateRefused'; this.code = 'EGATE'; } }
const R = m => new InstallGateRefused('the install gate refuses ' + m);
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const NEVER = [/^mod\.xml$/i, /^ffnx\.toml$/i, /^settings\.xml$/i, /\.dll$/i, /\.exe$/i, /^7thworkshop$/i];
const RULES = [
  { re: /^ff7_spellext_(effects|spells)\.ini$/i, ops: ['read', 'find', 'replace'] },
  { re: /^effects\/[A-Za-z0-9_-]{1,31}\.txt$/, ops: ['read', 'find', 'create', 'remove'] },
  { re: /^effects\/[A-Z][A-Z0-9_-]{0,7}\.MRF$/, ops: ['read', 'find', 'create', 'remove'] },
  { re: /^effecteditor\/manifest\.json$/i, ops: ['read', 'find', 'replace'] },
  { re: /^effecteditor\/backup\/[0-9]{8}_[0-9]{6}_[A-Za-z0-9_-]{1,40}(_uninstall)?(_[0-9]{1,3})?$/i, ops: ['find'] },
  { re: /^effecteditor\/backup\/[0-9]{8}_[0-9]{6}_[A-Za-z0-9_-]{1,40}(_uninstall)?(_[0-9]{1,3})?\/(effects\/)?[A-Za-z0-9_-]{1,40}\.(ini|txt)$/i, ops: ['read', 'find', 'create'] },
  { re: /^effecteditor\/backup\/[0-9]{8}_[0-9]{6}_[A-Za-z0-9_-]{1,40}(_uninstall)?(_[0-9]{1,3})?\/sfx\/[0-9]{5}\.ogg$/i, ops: ['read', 'find', 'create'] },
  { re: /^@sfx\/[0-9]{5}\.ogg$/, ops: ['read', 'find', 'create', 'remove'], sfx: true },
  { re: /^EffectEditor\/backup\/[0-9]{8}_[0-9]{6}_[A-Za-z0-9_-]{1,40}(_uninstall)?(_[0-9]{1,3})?\/(magic\/[A-Z][A-Z0-9_-]{0,7}\.(TEX|S|RSD|P)|effects\/[A-Z][A-Z0-9_-]{0,7}\.MRF)$/, ops: ['read', 'find', 'create'] },
  { re: /^@magic\/[A-Z][A-Z0-9_-]{0,7}\.(TEX|S|RSD|P)$/, ops: ['read', 'find', 'create', 'remove'], magic: true },
];
const SFX_PARENT_NEVER = [/^ff7_en\.exe$/i, /^7th ?heaven\.exe$/i, /^7thworkshop$/i];

export function check_rel(rel, op) {
  if (typeof rel !== 'string' || !rel || rel.length > 300 || rel.indexOf('\0') >= 0) throw R('a name that is no name: ' + JSON.stringify(rel));
  if (nodePath.isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.indexOf('\\') >= 0) throw R('a name that is not relative to the SpellExtConfig: ' + rel);
  const parts = rel.split('/');
  for (const x of parts) {
    if (!x || x === '.' || x === '..') throw R('a name with an empty, . or .. part: ' + rel);
    if (DEVICE.test(x) || /[<>:"|?*\x00-\x1f]/.test(x) || /[. ]$/.test(x)) throw R('a name Windows cannot hold: ' + rel);
    if (NEVER.some(re => re.test(x))) throw R(x + ': the editor never writes mod.xml, FFNx.toml, settings.xml, a DLL, an exe or 7th Heaven\'s files');
  }
  const rule = RULES.find(r => r.re.test(rel));
  if (!rule) throw R(rel + ': not a file an install writes (only the Effects and Spells files, effects\\NAME.txt and EffectEditor\\)');
  if (!rule.ops.includes(op)) throw R(op + ' of ' + rel);
  if (rule.sfx) { const n = Number(parts[1].slice(0, 5)); if (n < SOUND_SECTION_MIN || n > SOUND_SECTION_MAX) throw R(rel + ': a sound number is 53848-58089'); }
  return parts;
}

export class InstallGate {
  // target: the opened SpellExtConfig folder; o.sleep(ms) for the one Windows retry (tests: a no-op)
  constructor(target, o) {
    let real;
    try { real = fs.realpathSync.native(target); } catch (e) { throw R('a target that is not there: ' + target); }
    if (!fs.statSync(real).isDirectory()) throw R('a target that is not a folder: ' + target);
    if (!fs.readdirSync(real).some(n => /^ff7_spellext_effects\.ini$/i.test(n))) throw R('a target without FF7_SpellExt_Effects.ini: ' + real);
    this.root = real;
    this.sleep_fn = (o && o.sleep) || (ms => { const t = Date.now() + ms; while (Date.now() < t) { /* the one retry's wait */ } });
  }
  // the path of rel on disk: each existing component taken as it is on disk (without case), each lstat'ed (no link);
  // {path, exists, parts_missing}
  resolve(rel, op) {
    const parts = check_rel(rel, op);
    if (parts[0] === '@sfx') return this.resolve_sfx(parts);
    if (parts[0] === '@magic') return this.resolve_magic(parts);
    let cur = this.root;
    const st0 = fs.lstatSync(cur);
    if (st0.isSymbolicLink()) throw R('a target that is a link');
    for (let i = 0; i < parts.length; i++) {
      let names;
      try { names = fs.readdirSync(cur); } catch (e) { return { path: nodePath.join(cur, ...parts.slice(i)), exists: false, missing_from: i, parts }; }
      const want = parts[i];
      const hit = names.includes(want) ? want : names.find(n => n.toLowerCase() === want.toLowerCase());
      if (!hit) return { path: nodePath.join(cur, ...parts.slice(i)), exists: false, missing_from: i, parts };
      const p = nodePath.join(cur, hit);
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) throw R(nodePath.relative(this.root, p) + ' is a link: not written or read through');
      if (i < parts.length - 1 && !st.isDirectory()) throw R(nodePath.relative(this.root, p) + ' is not a folder');
      cur = p;
    }
    return { path: cur, exists: true, parts };
  }
  rel_of(path) {
    const s = this.sfx_path && nodePath.dirname(path) === this.sfx_path ? '@sfx/' + nodePath.basename(path) : this.magic_path && nodePath.dirname(path) === this.magic_path ? '@magic/' + nodePath.basename(path) : null;
    return s || nodePath.relative(this.root, path).split(nodePath.sep).join('/');
  }
  // (S3d) the sfx root: <mod>/base/sfx, found without case, each component lstat'ed; {base, sfx (path), exists}
  sfx_root() {
    const mod = nodePath.dirname(this.root);
    const st = fs.lstatSync(mod);
    if (st.isSymbolicLink() || !st.isDirectory()) throw R('a mod folder that is a link or not a folder');
    const names = fs.readdirSync(mod);
    const bad = names.find(n => SFX_PARENT_NEVER.some(re => re.test(n)));
    if (bad) throw R('writing sounds beside ' + bad + ': the SpellExtConfig must sit in a 7th Heaven mod folder (mods\\<mod>\\SpellExtConfig), not in the game or 7th Heaven folder');
    const b = names.includes('base') ? 'base' : names.find(n => n.toLowerCase() === 'base');
    if (!b) throw R('sounds: the mod folder has no base folder (' + mod + ')');
    const base = nodePath.join(mod, b);
    const bs = fs.lstatSync(base);
    if (bs.isSymbolicLink() || !bs.isDirectory()) throw R('sounds: base is a link or not a folder');
    const bn = fs.readdirSync(base);
    const f = bn.includes('sfx') ? 'sfx' : bn.find(n => n.toLowerCase() === 'sfx');
    if (!f) { this.sfx_path = nodePath.join(base, 'sfx'); return { base, sfx: this.sfx_path, exists: false }; }
    const p = nodePath.join(base, f);
    const ss = fs.lstatSync(p);
    if (ss.isSymbolicLink()) throw R('base\\sfx is a link: not written or read through');
    if (!ss.isDirectory()) throw R('base\\sfx is not a folder');
    this.sfx_path = p;
    return { base, sfx: p, exists: true };
  }
  // (S4c) the magic root: <mod>/base/magic, found without case, each component lstat'ed; it must exist (never made)
  magic_root() {
    const mod = nodePath.dirname(this.root);
    const st = fs.lstatSync(mod);
    if (st.isSymbolicLink() || !st.isDirectory()) throw R('a mod folder that is a link or not a folder');
    const names = fs.readdirSync(mod);
    const bad = names.find(n => SFX_PARENT_NEVER.some(re => re.test(n)));
    if (bad) throw R('writing effect files beside ' + bad + ': the SpellExtConfig must sit in a 7th Heaven mod folder (mods\\<mod>\\SpellExtConfig), not in the game or 7th Heaven folder');
    const b = names.includes('base') ? 'base' : names.find(n => n.toLowerCase() === 'base');
    if (!b) throw R('effect files: the mod folder has no base folder (' + mod + ')');
    const base = nodePath.join(mod, b), bs = fs.lstatSync(base);
    if (bs.isSymbolicLink() || !bs.isDirectory()) throw R('effect files: base is a link or not a folder');
    const bn = fs.readdirSync(base);
    const f = bn.includes('magic') ? 'magic' : bn.find(n => n.toLowerCase() === 'magic');
    if (!f) throw R('effect files: the mod has no base\\magic folder (a SpellExt mod always has one; the editor never makes it)');
    const p = nodePath.join(base, f), ms = fs.lstatSync(p);
    if (ms.isSymbolicLink()) throw R('base\\magic is a link: not written or read through');
    if (!ms.isDirectory()) throw R('base\\magic is not a folder');
    this.magic_path = p;
    return p;
  }
  magic_names() { return fs.readdirSync(this.magic_root()); }
  resolve_magic(parts) {
    const d = this.magic_root(), names = fs.readdirSync(d);
    const hit = names.includes(parts[1]) ? parts[1] : names.find(n => n.toLowerCase() === parts[1].toLowerCase());
    if (!hit) return { path: nodePath.join(d, parts[1]), exists: false, parts, magic: d };
    const p = nodePath.join(d, hit);
    if (fs.lstatSync(p).isSymbolicLink()) throw R('base\\magic\\' + hit + ' is a link: not written or read through');
    return { path: p, exists: true, parts, magic: d, exact: hit === parts[1] };
  }
  // the names in base\sfx (none when it is not there yet)
  sfx_names() { const r = this.sfx_root(); return r.exists ? fs.readdirSync(r.sfx) : []; }
  resolve_sfx(parts) {
    const r = this.sfx_root();
    if (!r.exists) return { path: nodePath.join(r.sfx, parts[1]), exists: false, missing_from: 0, parts, sfx: r };
    const names = fs.readdirSync(r.sfx);
    const hit = names.includes(parts[1]) ? parts[1] : names.find(n => n.toLowerCase() === parts[1].toLowerCase());
    if (!hit) return { path: nodePath.join(r.sfx, parts[1]), exists: false, parts, sfx: r };
    const p = nodePath.join(r.sfx, hit);
    if (fs.lstatSync(p).isSymbolicLink()) throw R('base\\sfx\\' + hit + ' is a link: not written or read through');
    return { path: p, exists: true, parts, sfx: r, exact: hit === parts[1] };
  }
  read(rel) {
    const r = this.resolve(rel, 'read');
    if (!r.exists) return null;
    if (!fs.statSync(r.path).isFile()) throw R(rel + ' is not a file');
    return fs.readFileSync(r.path);
  }
  find(rel) { const r = this.resolve(rel, 'find'); return r.exists ? this.rel_of(r.path) : null; }
  // the folders on the way (only under EffectEditor\, or effects\ itself), made when missing
  mkdirs(r, rel) {
    const parts = r.parts;
    let cur = this.root;
    for (let i = 0; i < parts.length - 1; i++) {
      let names = fs.readdirSync(cur);
      const hit = names.includes(parts[i]) ? parts[i] : names.find(n => n.toLowerCase() === parts[i].toLowerCase());
      if (hit) { const p = nodePath.join(cur, hit); const st = fs.lstatSync(p); if (st.isSymbolicLink() || !st.isDirectory()) throw R(this.rel_of(p) + ' is a link or not a folder'); cur = p; continue; }
      if (!(parts[0].toLowerCase() === 'effecteditor' || (i === 0 && parts[0] === 'effects'))) throw R('making the folder ' + parts.slice(0, i + 1).join('/'));
      const p = nodePath.join(cur, parts[i]);
      fs.mkdirSync(p);
      cur = p;
    }
    return nodePath.join(cur, parts[parts.length - 1]);
  }
  // a NEW file (O_EXCL): refused when the name is there in any case
  create(rel, bytes) {
    const r = this.resolve(rel, 'create');
    if (r.exists) throw R(rel + ' is there already (in some case): a new file is never written over one');
    let p;
    if (r.sfx) {
      const n = Number(r.parts[1].slice(0, 5));
      const clash = r.sfx.exists ? sfx_clash(fs.readdirSync(r.sfx.sfx), n) : [];
      if (clash.length) throw R('base\\sfx\\' + r.parts[1] + ': ' + clash.slice(0, 3).join(', ') + ' takes number ' + n + ' there already (any case, layered names too): never written beside it');
      if (!r.sfx.exists) fs.mkdirSync(r.sfx.sfx);          // the one folder made outside the SpellExtConfig
      p = nodePath.join(r.sfx.sfx, r.parts[1]);
    } else if (r.magic) {
      // (S4c) no name there equal in any case (resolve_magic found none); read again right before the create
      if (fs.readdirSync(r.magic).some(n => n.toLowerCase() === r.parts[1].toLowerCase())) throw R('base\\magic\\' + r.parts[1] + ' is there already (in some case): never written over');
      p = nodePath.join(r.magic, r.parts[1]);
    } else p = this.mkdirs(r, rel);
    const fd = fs.openSync(p, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o644);
    try { write_all(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    return this.rel_of(p);
  }
  // a file's bytes replaced (made when missing, for the manifest): NAME.sxfx.part beside it, fsync, rename over, read back
  replace(rel, bytes) {
    const r = this.resolve(rel, 'replace');
    const p = r.exists ? r.path : this.mkdirs(r, rel);
    const part = p + '.sxfx.part';
    try { if (fs.lstatSync(part)) fs.unlinkSync(part); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const fd = fs.openSync(part, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o644);
    try { write_all(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.renameSync(part, p); } catch (e) { try { fs.unlinkSync(part); } catch (x) { /* best effort */ } throw e; }
    const back = fs.readFileSync(p);
    if (!Buffer.from(bytes).equals(back)) throw R(rel + ' did not read back as written');
    return this.rel_of(p);
  }
  remove(rel) {
    const r = this.resolve(rel, 'remove');
    if (!r.exists) return false;
    if ((r.sfx || r.magic) && !r.exact) throw R(rel + ' is there only in another case (' + nodePath.basename(r.path) + '): not removed');
    if (!r.sfx && !r.magic && nodePath.basename(r.path) !== r.parts[r.parts.length - 1] && /\.MRF$/.test(rel)) throw R(rel + ' is there only in another case (' + nodePath.basename(r.path) + '): not removed');
    if (!fs.lstatSync(r.path).isFile()) throw R(rel + ' is not a file');
    fs.unlinkSync(r.path);
    return true;
  }
  sleep(ms) { this.sleep_fn(ms); }
}
function write_all(fd, bytes) {
  const b = Buffer.from(bytes);
  let off = 0;
  while (off < b.length) off += fs.writeSync(fd, b, off, b.length - off);
}

// ---- the Self-test's T10b: a fresh temp folder with the bundled sample (os.tmpdir()/sxfx-selftest-<pid>/mod/...),
// made and removed here; nothing else is ever made or removed by these two
import os from 'node:os';
const sandbox_path = () => nodePath.join(os.tmpdir(), 'sxfx-selftest-' + process.pid);
export function selftest_sandbox(sample_dir) {
  const dir = sandbox_path();
  selftest_remove(dir);
  const cfg = nodePath.join(dir, 'mod', 'SpellExtConfig');
  fs.mkdirSync(nodePath.join(cfg, 'effects'), { recursive: true });
  fs.mkdirSync(nodePath.join(dir, 'mod', 'base', 'magic'), { recursive: true });
  fs.mkdirSync(nodePath.join(dir, 'mod', 'base', 'sfx'), { recursive: true });            // (S3) T11c: a mod's base\sfx, empty
  for (const n of fs.readdirSync(sample_dir)) if (/^FF7_SpellExt_.*\.ini$/i.test(n)) fs.copyFileSync(nodePath.join(sample_dir, n), nodePath.join(cfg, n));
  for (const n of fs.readdirSync(nodePath.join(sample_dir, 'effects'))) fs.copyFileSync(nodePath.join(sample_dir, 'effects', n), nodePath.join(cfg, 'effects', n));
  for (const n of fs.readdirSync(nodePath.join(sample_dir, 'base_magic'))) fs.copyFileSync(nodePath.join(sample_dir, 'base_magic', n), nodePath.join(dir, 'mod', 'base', 'magic', n));
  return dir;
}
export function selftest_remove(dir) {
  if (dir !== sandbox_path()) throw R('removing anything but the Self-test\'s own temp folder');
  fs.rmSync(dir, { recursive: true, force: true });
}
