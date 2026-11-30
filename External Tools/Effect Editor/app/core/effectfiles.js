// effectfiles.js - the files a native script draws, found and read the way the DLL asks for them (read only):
//   a script's file line names NAME.TIM / NAME.SPT / NAME.RSD; the game asks for NAME.TEX / NAME.S / NAME.RSD
//   (effect_asked_name), from <mod>/base/magic (FFNx and 7th Heaven: any case here, Linux is case-sensitive), else from
//   the game's data/battle/magic.lgp under the script's folder = (the path table: lgppath.js).
// Readers: .TEX (every palette row, base row at 0xe0), .S pages (quads in 8-pixel units), .RSD (PLY through the
// wasm's nfx_rsd_ply, TEX[i]), .P through shared/battlemodel.js parse_p.
import fs from 'node:fs';
import nodePath from 'node:path';
import { parse_p } from './shared/battlemodel.js';
import { LgpPaths } from './lgppath.js';

const lower = s => s.replace(/[A-Z]/g, c => String.fromCharCode(c.charCodeAt(0) + 32));
export function asked_name(name) {          // effect_asked_name: .TIM -> .TEX, .SPT -> .S
  const d = name.lastIndexOf('.');
  const stem = d < 0 ? name : name.slice(0, d), ext = d < 0 ? '' : name.slice(d);
  const e = lower(ext) === '.tim' ? '.TEX' : lower(ext) === '.spt' ? '.S' : ext;
  return stem + e;
}

export class AssetFinder {
  constructor(opts) {
    this.magic_dir = opts.magic_dir || null;   // <mod>/base/magic
    this.lgp_path = opts.lgp_path || null;     // <game>/data/battle/magic.lgp
    this.read_file = opts.read_file || (p => fs.readFileSync(p));
    this._dir = null; this._lgp = null; this.opened = [];
  }
  dir() {
    if (this._dir === null) {
      this._dir = new Map();
      try { for (const n of fs.readdirSync(this.magic_dir)) this._dir.set(lower(n), n); } catch (e) { /* no folder */ }
    }
    return this._dir;
  }
  lgp() {
    if (this._lgp === null) {
      try { this._lgp = this.lgp_path ? new LgpPaths(this.lgp_path) : false; } catch (e) { this._lgp = false; }
    }
    return this._lgp;
  }
  // {bytes, from: 'mod'|'lgp', path} or null; `name` is the asked name (NAME.TEX etc.)
  find(name, folder) {
    const real = this.dir().get(lower(name));
    if (real) {
      const p = nodePath.join(this.magic_dir, real);
      this.opened.push(p);
      return { bytes: this.read_file(p), from: 'mod', path: p };
    }
    const l = this.lgp();
    if (l) {
      const e = l.find(name, folder);
      if (e) { this.opened.push(this.lgp_path); return { bytes: l.read(e), from: 'lgp', path: this.lgp_path + ':' + (e.folder ? e.folder + '/' : '') + e.name }; }
    }
    return null;
  }
}

// .TEX: {w, h, bpp, rows, colours (per row), base, palettes: [Uint8Array RGBA x colours]..., pixels, key, rgba (direct colour)}
export function read_tex(d) {
  if (d.length < 0xec) throw new Error('a .TEX shorter than its header');
  const u = o => d.readUInt32LE(o);
  const key = u(0x08), depth = u(0x38), w = u(0x3c), h = u(0x40), has_pal = u(0x4c), pal_size = u(0x58), bpp = u(0x68);
  const rows = u(0x30) || 1, per = u(0x34) || (pal_size && rows ? Math.floor(pal_size / rows) : 256), base = u(0xe0);
  if (!(w >= 1 && w <= 4096 && h >= 1 && h <= 4096)) throw new Error('a .TEX of ' + w + ' x ' + h);
  const pix = 0xec + (has_pal ? 4 * pal_size : 0);
  const out = { w, h, bpp, depth, rows, colours: per, base, key, has_pal: !!has_pal, palettes: [], pixels: null, rgba: null };
  if (has_pal && bpp === 1) {
    if (pix + w * h > d.length) throw new Error('a .TEX shorter than its pixels');
    for (let r = 0; r < rows; r++) {
      const p = new Uint8Array(4 * 256);
      for (let i = 0; i < 256 && i < per; i++) {
        const e = 0xec + 4 * (r * per + i);
        if (e + 4 > pix) break;
        p[4 * i] = d[e + 2]; p[4 * i + 1] = d[e + 1]; p[4 * i + 2] = d[e];
        // a colour of 0,0,0 with the colour key is not drawn (FFNx: alpha 0 discarded); the alpha byte else as stored
        const black = d[e] === 0 && d[e + 1] === 0 && d[e + 2] === 0;
        p[4 * i + 3] = black && (key === 1 || d[e + 3] === 0) ? 0 : 255;
      }
      out.palettes.push(p);
    }
    out.pixels = new Uint8Array(d.buffer, d.byteOffset + pix, w * h).slice();
  } else {
    const rgba = new Uint8Array(4 * w * h);
    for (let k = 0; k < w * h; k++) {
      if (bpp === 4) { const o = pix + 4 * k; rgba[4 * k] = d[o + 2]; rgba[4 * k + 1] = d[o + 1]; rgba[4 * k + 2] = d[o]; rgba[4 * k + 3] = d[o + 3]; }
      else if (bpp === 3) { const o = pix + 3 * k; rgba[4 * k] = d[o + 2]; rgba[4 * k + 1] = d[o + 1]; rgba[4 * k + 2] = d[o]; rgba[4 * k + 3] = 255; }
      else if (bpp === 2) { const v = d[pix + 2 * k] | d[pix + 2 * k + 1] << 8; rgba[4 * k] = (v >> 10 & 31) * 255 / 31; rgba[4 * k + 1] = (v >> 5 & 31) * 255 / 31; rgba[4 * k + 2] = (v & 31) * 255 / 31; rgba[4 * k + 3] = v ? 255 : 0; }
    }
    out.rgba = rgba;
  }
  return out;
}
export const tex_palettes = d => { const v = d.readUInt32LE(0x30); return v ? v : 1; };   // sxr_check tex_palettes

// .S: {pages: [[{flags, x, y, u, v, tpage, pal, w, h}]]} (x, y, w, h in the file's units: the game draws x 8)
export function read_s(d) {
  const n = d.readUInt32LE(4);
  let p = 8;
  const pages = [];
  for (let i = 0; i < n; i++) {
    if (p + 4 > d.length) throw new Error('a .S shorter than its ' + n + ' pages');
    const cnt = d.readUInt16LE(p + 2); p += 4;
    const quads = [];
    for (let q = 0; q < cnt; q++) {
      if (p + 0x14 > d.length) throw new Error('a .S shorter than its quads');
      quads.push({ flags: d.readInt32LE(p), x: d.readInt16LE(p + 4), y: d.readInt16LE(p + 6), u: d.readInt16LE(p + 8), v: d.readInt16LE(p + 10),
                   tpage: d.readInt16LE(p + 12), pal: d.readInt16LE(p + 14), w: d.readInt16LE(p + 16) & 0xff, h: d.readInt16LE(p + 18) & 0xff });
      p += 0x14;
    }
    pages.push(quads);
  }
  return { count: n, pages };
}
export const s_pages = d => d.readUInt32LE(4);               // sxr_check s_pages

// .RSD: NTEX and the TEX[i] stems (sxr_check rsd_textures)
export function rsd_textures(text) {
  let ntex = -1; const tex = [];
  for (const raw of text.split(/[\r\n]+/)) {
    const ln = raw;
    if (ln.length > 5 && ln.startsWith('NTEX=')) ntex = parseInt(ln.slice(5), 10);
    if (ln.length > 7 && ln.startsWith('TEX[')) {
      const k = parseInt(ln.slice(4), 10); const q = ln.indexOf('=');
      if (q > 0 && k >= 0 && k < 8) { let s = ln.slice(q + 1); const dot = s.indexOf('.'); if (dot >= 0) s = s.slice(0, dot); tex[k] = s.slice(0, 31); }
    }
  }
  return { ntex, tex };
}

export function read_p(d) { return parse_p(Buffer.isBuffer(d) ? d : Buffer.from(d)); }
