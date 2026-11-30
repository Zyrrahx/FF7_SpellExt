// readgate.js - the READ-ONLY gate (S0_PLAN 1, 8.4): every file the editor reads goes through here. A path is
// realpath'd and must lie inside one of the roots (the chosen SpellExtConfig, its mod folder, the game folder); files
// are opened with flag 'r' only. Nothing in this module writes. Pure Node (no Electron): the tests use it as it is.
import fs from 'node:fs';
import nodePath from 'node:path';

export class ReadRefused extends Error { constructor(m) { super(m); this.name = 'ReadRefused'; } }

function inside(root, cand) {
  const r = nodePath.relative(root, cand);
  return r === '' || (r !== '..' && !r.startsWith('..' + nodePath.sep) && !nodePath.isAbsolute(r));
}

export class ReadGate {
  constructor(roots, opts) {
    this.roots = [];
    for (const r of roots) { if (!r) continue; try { this.roots.push(fs.realpathSync.native(r)); } catch (e) { /* not there */ } }
    this.opened = new Set();
    this.max = (opts && opts.max) || (96 << 20);
  }
  real(p) {
    if (typeof p !== 'string' || !p || p.indexOf('\0') >= 0) throw new ReadRefused('not a path: ' + JSON.stringify(p));
    let real;
    try { real = fs.realpathSync.native(p); } catch (e) { throw new ReadRefused('no such file: ' + p); }
    if (!this.roots.some(r => inside(r, real))) throw new ReadRefused('outside the folders the editor reads: ' + p);
    return real;
  }
  read(p, cap) {
    const real = this.real(p);
    const fd = fs.openSync(real, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      if (size > (cap || this.max)) throw new ReadRefused(p + ': ' + size + ' bytes, more than the editor reads');
      const b = Buffer.alloc(size);
      let got = 0;
      while (got < size) { const n = fs.readSync(fd, b, got, size - got, got); if (!n) break; got += n; }
      this.opened.add(real);
      return got === size ? b : b.subarray(0, got);
    } finally { fs.closeSync(fd); }
  }
  readOrNull(p, cap) { try { return this.read(p, cap); } catch (e) { return null; } }
  range(p, pos, n) {
    const real = this.real(p);
    const fd = fs.openSync(real, 'r');
    try { const b = Buffer.alloc(n); const got = fs.readSync(fd, b, 0, n, pos); this.opened.add(real); return b.subarray(0, got); }
    finally { fs.closeSync(fd); }
  }
  list(dir) { const real = this.real(dir); return fs.readdirSync(real); }
  exists(p) { try { this.real(p); return true; } catch (e) { return false; } }
  isDir(p) { try { return fs.statSync(this.real(p)).isDirectory(); } catch (e) { return false; } }
}

// the name in `dir` that matches `name` without case (the game's lookup is not case-sensitive; Linux is), or null
export function find_ci(gate, dir, name) {
  let names;
  try { names = gate.list(dir); } catch (e) { return null; }
  if (names.includes(name)) return nodePath.join(dir, name);
  const l = name.toLowerCase();
  const hit = names.filter(n => n.toLowerCase() === l);
  return hit.length ? nodePath.join(dir, hit[0]) : null;
}
