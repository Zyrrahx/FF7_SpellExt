// writegate.js - the ONLY writer the editor has besides its settings (store.js) and the Self-test report (report.js)
// (S1_PLAN 10). It writes only under a folder that came from a save dialog (a project folder NAME.sxfx, or an export
// folder), known to the page as an opaque token, never a path. It refuses, with a message and nothing written, when
// the folder's realpath is inside, or an ancestor of, any protected root (the opened SpellExtConfig, its mod folder,
// the game folder, the 7th Heaven folder, the editor's own app folder), or when the folder or an ancestor holds
// ff7_en.exe, FF7_SpellExt.dll, 7th Heaven.exe (or 7thHeaven.exe) or any FF7_SpellExt_*.ini. Symlinks are resolved before the tests. A file
// is written with O_EXCL to a temporary name in its own folder, then renamed over the old one (no half-written file).
// A name is checked against the caller's own list: no '..', no absolute path, no drive, no device name, no NUL.
import fs from 'node:fs';
import nodePath from 'node:path';
import crypto from 'node:crypto';

export class WriteRefused extends Error { constructor(m) { super(m); this.name = 'WriteRefused'; } }

const PROTECTED_FILES = [/^ff7_en\.exe$/i, /^ff7_spellext\.dll$/i, /^7th ?heaven\.exe$/i, /^ff7_spellext_.*\.ini$/i];
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

function inside(root, cand) {
  const r = nodePath.relative(root, cand);
  return r === '' || (r !== '..' && !r.startsWith('..' + nodePath.sep) && !nodePath.isAbsolute(r));
}
// the realpath of p, or of its nearest existing ancestor joined with the rest (a folder about to be made)
export function real_or_parent(p) {
  let cur = nodePath.resolve(p);
  const rest = [];
  for (;;) {
    try { return nodePath.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch (e) { /* not there yet */ }
    const up = nodePath.dirname(cur);
    if (up === cur) return nodePath.resolve(p);
    rest.push(nodePath.basename(cur));
    cur = up;
  }
}
export function check_name(rel) {
  if (typeof rel !== 'string' || !rel || rel.length > 200 || rel.indexOf('\0') >= 0) throw new WriteRefused('not a file name: ' + JSON.stringify(rel));
  if (nodePath.isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.indexOf('\\') >= 0) throw new WriteRefused('not a relative name: ' + rel);
  const parts = rel.split('/');
  for (const x of parts) {
    if (!x || x === '.' || x === '..') throw new WriteRefused('a name with an empty, . or .. part: ' + rel);
    if (DEVICE.test(x) || /[<>:"|?*\x00-\x1f]/.test(x) || /[. ]$/.test(x)) throw new WriteRefused('a name Windows cannot hold: ' + rel);
  }
  return parts;
}

export class WriteGate {
  // roots: the protected folders (the config, its mod, the game, 7th Heaven, the app); refused anywhere in or above them
  constructor(o) {
    this.protected = (o.protected || []).filter(Boolean).map(p => { try { return fs.realpathSync.native(p); } catch (e) { return nodePath.resolve(p); } });
    this.folders = new Map();               // token -> {path, kind}
  }
  // why a folder may not be written (null: it may)
  why_not(folder) {
    const real = real_or_parent(folder);
    for (const r of this.protected) {
      if (inside(r, real)) return 'this folder is inside ' + r + ': the editor never writes into the game, the mod or the config (S2 installs)';
      if (inside(real, r)) return 'this folder holds ' + r + ': the editor never writes into a folder above the game, the mod or the config';
    }
    // the folder and every ancestor: no game, DLL, 7th Heaven or SpellExt config file
    let cur = real;
    for (;;) {
      let names = [];
      try { names = fs.readdirSync(cur); } catch (e) { names = []; }
      const hit = names.find(n => PROTECTED_FILES.some(re => re.test(n)));
      if (hit) return nodePath.join(cur, hit) + ' is there: the editor never writes beside the game\'s, the DLL\'s or the config\'s files';
      const up = nodePath.dirname(cur);
      if (up === cur) break;
      cur = up;
    }
    return null;
  }
  // a folder from a save dialog: refused, or a token for it
  allow(folder, kind) {
    const why = this.why_not(folder);
    if (why) throw new WriteRefused(why);
    const token = crypto.randomBytes(12).toString('hex');
    this.folders.set(token, { path: real_or_parent(folder), kind });
    return token;
  }
  path_of(token) { const f = this.folders.get(token); if (!f) throw new WriteRefused('no such folder (the token is not the editor\'s)'); return f.path; }
  // write files [{name (relative, '/'), bytes}] under the token's folder; the gate is checked again first (the folder may
  // have changed since the dialog); every name is checked before anything is written
  write(token, files) {
    const dir = this.path_of(token);
    const why = this.why_not(dir);
    if (why) throw new WriteRefused(why);
    for (const f of files) check_name(f.name);
    const out = [];
    fs.mkdirSync(dir, { recursive: true });
    for (const f of files) {
      const parts = check_name(f.name);
      const target = nodePath.join(dir, ...parts);
      const sub = nodePath.dirname(target);
      fs.mkdirSync(sub, { recursive: true });
      const realSub = fs.realpathSync.native(sub);
      if (!inside(fs.realpathSync.native(dir), realSub)) throw new WriteRefused(f.name + ': its folder leads out of ' + dir);
      try { if (fs.lstatSync(target).isSymbolicLink()) throw new WriteRefused(f.name + ' is a link: not written through'); } catch (e) { if (e instanceof WriteRefused) throw e; }
      const tmp = nodePath.join(realSub, '.' + parts[parts.length - 1] + '.' + crypto.randomBytes(6).toString('hex') + '.part');
      const fd = fs.openSync(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o644);
      try { fs.writeSync(fd, Buffer.from(f.bytes)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, target);
      out.push(target);
    }
    return out;
  }
  // the folder's listing (for "export into again only with our own manifest") - read only
  list(token) { const dir = this.path_of(token); try { return fs.readdirSync(dir); } catch (e) { return []; } }
  read(token, name) { const dir = this.path_of(token); check_name(name); try { return fs.readFileSync(nodePath.join(dir, ...name.split('/'))); } catch (e) { return null; } }
}
