// filechecks.js - the cast-time file checks of a script (S1_PLAN 8.4 item 2; the regression's R8): the validator's own
// `file_checks` (FF7FF8Fusion/Tools/ff8_importer/ff8imp/native/sxr_check.c script_check 168-266 and its helpers
// tex_palettes 84, s_pages 93, rsd_textures 103, p_check 129), ported to read from buffers, with the DLL's own pure
// tests run by the wasm on the reading's items (nfx_palette_bad, nfx_model_palette_bad; and, beyond the validator,
// nfx_morph_header / nfx_morph_values_bad / nfx_morph_shape_bad). The same entries, in the same order, with the same
// `why` texts as sxr_check's, so R8 compares them field by field.
//   find(name) -> bytes or null: the file as the DLL asks for it (NAME.TEX, NAME.S, the RSD, its .P, TEX[k].TEX)
//   the reading must be the wasm's LAST reading (palette_bad works on its items)

const u32 = (b, o) => (o + 4 <= b.length ? (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0 : 0);

export function tex_palettes(b) { if (!b || b.length < 64) return -1; const v = u32(b, 48); return v ? v | 0 : 1; }
export function s_pages(b) { if (!b || b.length < 8) return -1; return u32(b, 4) | 0; }
export function rsd_textures(b, max) {
  const text = typeof b === 'string' ? b : String.fromCharCode.apply(null, Array.from(b.subarray(0, Math.min(b.length, 65536))));
  let ntex = -1; const tex = [];
  let p = 0;
  while (p < text.length) {
    let e = p;
    while (e < text.length && text[e] !== '\n' && text[e] !== '\r') e++;
    const ln = text.slice(p, e);
    if (ln.length > 5 && ln.startsWith('NTEX=')) ntex = atoi(ln.slice(5));
    if (ln.length > 7 && ln.startsWith('TEX[')) {
      const k = atoi(ln.slice(4)), q = ln.indexOf('=');
      if (q >= 0 && k >= 0 && k < max) { let n = 0; const v = ln.slice(q + 1); while (n < v.length && v[n] !== '.' && n < 31) n++; tex[k] = v.slice(0, n); }
    }
    p = e;
    while (p < text.length && (text[p] === '\n' || text[p] === '\r')) p++;
  }
  for (let i = 0; i < ntex && i < max; i++) if (!tex[i]) return { ntex: -1, tex };
  return { ntex, tex };
}
function atoi(s) { const m = /^\s*([+-]?\d+)/.exec(s); return m ? parseInt(m[1], 10) : 0; }

// p_check: 0 if sound, else the number of problems; the first in why (sxr_check.c 129-166)
export function p_check(d, ntex) {
  if (!d) return { bad: 1, why: 'missing' };
  const size = d.length;
  if (size < 128) return { bad: 1, why: 'shorter than its header' };
  const h = k => u32(d, 4 * k);
  let bad = 0, why = '';
  const expect = 128 + h(3) * 12 + h(4) * 12 + h(5) * 12 + h(6) * 8 + h(7) * 4 + h(9) * 4 + h(8) * 4 + h(9) * 24 + h(10) * 24 + h(11) * 3 + h(12) * 100 + h(13) * 56 + h(14) * 28 + (h(15) ? h(3) * 4 : 0);
  if (h(0) !== 1) { if (!bad++) why = 'version ' + h(0); }
  if (h(11)) { if (!bad++) why = 'unused3 count ' + h(11); }
  if (expect !== size) { if (!bad) why = 'size ' + size + ', the counts make ' + expect; return { bad: bad + 1, why }; }
  if (h(12) !== h(13)) { if (!bad++) why = h(12) + ' hundreds for ' + h(13) + ' groups'; }
  const polys = 128 + h(3) * 12 + h(4) * 12 + h(5) * 12 + h(6) * 8 + h(7) * 4 + h(9) * 4 + h(8) * 4;
  const hund = polys + h(9) * 24 + h(10) * 24 + h(11) * 3;
  const groups = hund + h(12) * 100;
  for (let i = 0; i < h(13); i++) {
    const g = k => u32(d, groups + i * 56 + 4 * k);
    if (g(1) + g(2) > h(9) || g(3) + g(4) > h(3) || g(3) + g(4) > h(7)) { if (!bad++) why = 'group ' + i + ': polygons or vertices past the blocks'; continue; }
    if (g(12) && (g(11) + g(4) > h(6) || (g(13) | 0) >= ntex)) { if (!bad++) why = 'group ' + i + ': texcoords past the block or texid ' + g(13) + ' >= NTEX ' + ntex; }
    for (let k = g(1); k < g(1) + g(2); k++) {
      const q = j => d[polys + k * 24 + 2 * j] | d[polys + k * 24 + 2 * j + 1] << 8;
      if (q(1) >= g(4) || q(2) >= g(4) || q(3) >= g(4)) { if (!bad++) why = 'group ' + i + ': polygon ' + k + ' names a vertex past the group'; break; }
    }
    if (i < h(12)) {
      const s = k => u32(d, hund + i * 100 + 4 * k);
      if ((s(2) | s(3)) & 0x10) { if (!bad++) why = 'state ' + i + ': options/features set 0x10 (FFNx defers it)'; }
      if (s(1) & 0x400) { if (!bad++) why = 'state ' + i + ': field_4 has 0x400'; }
    }
  }
  return { bad, why };
}

// the file_checks list of the wasm's last reading `s` (its file entries and items), as sxr_check prints it
export function file_checks(sx, s, find, rsd_ply) {
  const out = [];
  const stem = n => n.slice(0, n.length - 4);
  s.file.forEach((f, i) => {
    let ok = 1, why = '';
    if (f.model) {
      const rsd = find(f.name);
      let rows = -1;
      if (!rsd) { why = 'the .RSD is missing'; ok = 0; }
      else {
        const ply = rsd_ply(f.name, rsd);
        const rt = rsd_textures(rsd, 8);
        const pc = p_check(find(ply), rt.ntex);
        if (pc.bad) { ok = 0; why = pc.why || 'the .P is not sound'; }
        if (rt.ntex < 0) { ok = 0; if (!why) why = 'the .RSD\'s NTEX / TEX lines do not agree'; }
        for (let k = 0; k < rt.ntex && k < 8; k++) {
          const r = tex_palettes(find(rt.tex[k] + '.TEX'));
          if (r < 1) { ok = 0; if (!why) why = 'TEX[' + k + '] ' + rt.tex[k] + '.TEX is missing'; }
          if (k === 0) rows = r;
        }
        if (rows > 0 && sx.modelPaletteBad(i, rows)) { ok = 0; if (!why) why = 'a palette row past TEX[0]\'s'; }
      }
      out.push({ i, name: f.name, model: 1, ok, why });
    } else {
      const np = tex_palettes(find(stem(f.name) + '.TEX'));
      let pages = 0;
      if (np < 1) { ok = 0; why = 'the .TEX is missing'; }
      if (f.second) { pages = s_pages(find(stem(f.second) + '.S')); if (pages < 1) { ok = 0; if (!why) why = 'the .S is missing'; } }
      if (np > 0 && sx.paletteBad(i, np)) { ok = 0; if (!why) why = 'a palette row past the .TEX\'s'; }
      for (const it of s.items) {
        if (pages <= 0) break;
        if (it[0] === 1 && it[1] === i && it[3] === 0 && (it[13] >= pages || it[14] >= pages)) { ok = 0; if (!why) why = 'line ' + it[11] + ': a page past the sheet'; break; }
      }
      out.push({ i, name: f.name, model: 0, palettes: np, pages, ok, why });
    }
  });
  return out;
}

// beyond the validator: each model file's morph file (header and values by the DLL's own tests; sets asked of it)
export function morph_checks(sx, s, find_morph) {
  const out = [];
  s.file.forEach((f, i) => {
    if (!f.model || f.morph < 0 || !f.morph_name) return;
    const b = find_morph(f.morph_name);
    if (!b) { out.push({ i, morph: f.morph_name, ok: 0, why: 'effects\\' + f.morph_name + ' is not there' }); return; }
    const h = sx.morphHeader(b);
    let why = h.why || (h.bad_value ? 'value ' + (h.bad_value - 1) + ' is not finite within 2^21' : '');
    out.push({ i, morph: f.morph_name, verts: h.verts, sets: h.sets, ok: why ? 0 : 1, why });
  });
  return out;
}
// the shape check must run on the reading's items, after morph_checks gave the set counts
export function morph_shape_checks(sx, list) {
  for (const m of list) if (m.ok && sx.morphShapeBad(m.i, m.sets)) { m.ok = 0; m.why = 'a shape= past the morph file\'s ' + m.sets + ' sets'; }
  return list;
}
