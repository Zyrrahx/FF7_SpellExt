// lgppath.js - an LGP archive's table of contents AND its path table (read only): a name held in several folders (the
// conflict table after the lookup table) is found by its folder, as the game's lookup does with a script's `folder =`.
// shared/archives.js's Lgp keeps the first of a repeated name only, so the editor reads the table itself here.
import fs from 'node:fs';

const HEAD = 16, ENTRY = 27, LOOKUP = 3600;
const lower = s => s.replace(/[A-Z]/g, c => String.fromCharCode(c.charCodeAt(0) + 32));

export class LgpPaths {
  constructor(path) {
    this.path = path;
    const fd = fs.openSync(path, 'r');
    try {
      this.size = fs.fstatSync(fd).size;
      const rd = (o, n) => { const b = Buffer.alloc(n); const got = fs.readSync(fd, b, 0, n, o); return b.subarray(0, got); };
      const head = rd(0, HEAD);
      if (head.length < HEAD || head.subarray(2, 12).toString('latin1') !== 'SQUARESOFT') throw new Error('not an LGP archive: ' + path);
      const n = head.readUInt32LE(12);
      if (HEAD + n * ENTRY + LOOKUP > this.size) throw new Error('not an LGP archive (its table does not fit): ' + path);
      const toc = rd(HEAD, n * ENTRY);
      this.entries = [];
      for (let i = 0; i < n; i++) {
        const e = toc.subarray(i * ENTRY, i * ENTRY + ENTRY);
        let z = e.indexOf(0); if (z < 0 || z > 20) z = 20;
        this.entries.push({ name: e.subarray(0, z).toString('latin1'), offset: e.readUInt32LE(20), conflict: e.readUInt16LE(25), folder: '' });
      }
      let o = HEAD + n * ENTRY + LOOKUP;
      const cc = rd(o, 2).length === 2 ? rd(o, 2).readUInt16LE(0) : 0; o += 2;
      for (let c = 0; c < cc && c < 65536; c++) {
        const k = rd(o, 2).readUInt16LE(0); o += 2;
        for (let j = 0; j < k; j++) {
          const e = rd(o, 130); o += 130;
          let z = e.indexOf(0); if (z < 0 || z > 128) z = 128;
          const ti = e.readUInt16LE(128);
          if (ti < n) this.entries[ti].folder = e.subarray(0, z).toString('latin1').replace(/\\/g, '/');
        }
      }
    } finally { fs.closeSync(fd); }
    this.byName = new Map();
    for (const e of this.entries) {
      const k = lower(e.name);
      if (!this.byName.has(k)) this.byName.set(k, []);
      this.byName.get(k).push(e);
    }
  }
  // the entry for `name` under `folder` (a script's folder =, any case); a name held once needs no folder
  find(name, folder) {
    const l = this.byName.get(lower(name));
    if (!l) return null;
    if (l.length === 1) return l[0];
    const f = lower(String(folder || '').replace(/\\/g, '/')).replace(/\/+$/, '');
    return l.find(e => lower(e.folder) === f) || l.find(e => lower(e.folder).endsWith(f)) || null;
  }
  read(entry, cap) {
    const fd = fs.openSync(this.path, 'r');
    try {
      const h = Buffer.alloc(24); fs.readSync(fd, h, 0, 24, entry.offset);
      const size = h.readUInt32LE(20);
      if (entry.offset + 24 + size > this.size || size > (cap || 64 << 20)) throw new Error(entry.name + ': its size ' + size + ' is past the archive or the cap');
      const b = Buffer.alloc(size); fs.readSync(fd, b, 0, size, entry.offset + 24);
      return b;
    } finally { fs.closeSync(fd); }
  }
  list() { return this.entries.map(e => [e.name, e.folder]); }
}
