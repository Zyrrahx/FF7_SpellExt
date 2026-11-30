// pmodel.js - (S4) the .P / .RSD / .MRF writers: JS ports of FF7FF8Fusion/Tools/ff7_pmodel.py p_build + rsd_text (laid out
// as the game's own BRIZAG_1.P: unwelded triangles, one group and one hundred per texture, no 0x10 bit, two-sided by
// default) and Tools/ff7_pmorph.py mrf_bytes + p_with_box + extent (SXMORPH1; one 28-byte box holding every set).
// Byte-equal to the Python (T-OBJ, T-MORPH): every float is packed as float32 from the same doubles (Math.fround is
// IEEE round-to-nearest as struct.pack('<f')), the normals in doubles in Python's order, the colours by Python's round
// (half to even).
//   p_build(groups, blend, nocull) groups: [{textured, texid, tris: [[[P0,P1,P2], [UV0,UV1,UV2]|null, [C0,C1,C2]]]}]
//   rsd_text(stem, texnames) -> string (CRLF)
//   mrf_bytes(sets [[[x,y,z] x V] x S]) ; extent(sets) -> [lo, hi] (float32 values) ; p_with_box(pbytes, lo, hi)
export const HUNDRED_TEXTURED = [1, 1, 0x3860e, 0x20402, 0, 0, 0, 0, 0, 1, 0xffffffff, 0, 0, 5, 6, 2, 0, 0, 0, 0, 0, 0, 0, 0x80, 0];
export const HUNDRED_PLAIN = [1, 1, 0x38200, 0x20002, 0, 0, 0, 0, 0, 2, 0xffffffff, 0, 0, 2, 1, 2, 0, 4, 0, 0, 0, 0, 0, 0xff, 0];
export const V_NOCULL = 0x4000, POLY_DWORD = 1852;
export const VERTEX_ALPHA = Object.freeze({ solid: 0xff, add: 0x80, average: 0x80, subtract: 0xff, quarter: 0x40 });
export const GROUP_VERTS_MAX = 0xffff, MODEL_VERTS_MAX = 0xffff, MRF_V_MAX = 32768, MRF_S_MAX = 600, MRF_BYTES_MAX = 16 * 1024 * 1024, MRF_VALUE_MAX = 2097152;

export function py_round(x) { const f = Math.floor(x), d = x - f; if (d > 0.5) return f + 1; if (d < 0.5) return f; return f % 2 === 0 ? f : f + 1; }
function normal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const ln = Math.sqrt(((0 + n[0] * n[0]) + n[1] * n[1]) + n[2] * n[2]);
  return ln < 1e-9 ? [0, -1, 0] : [n[0] / ln, n[1] / ln, n[2] / ln];
}
export function p_build(groups, blend, nocull) {
  const bl = blend || 'add', alpha = VERTEX_ALPHA[bl];
  if (alpha === undefined) throw new Error('blend ' + bl);
  const nc = nocull === undefined ? true : !!nocull;
  const verts = [], normals = [], tex = [], vcol = [], pcol = [], polys = [], hund = [], grp = [];
  const anyTex = groups.some(g => g.textured);
  for (const g of groups) {
    const offv = verts.length, offp = polys.length;
    for (const [pts, uvs, cols] of g.tris) {
      const n = normal(pts[0], pts[1], pts[2]);
      const base = verts.length - offv;
      for (let k = 0; k < 3; k++) {
        verts.push(pts[k]); normals.push(n);
        tex.push(g.textured && uvs ? uvs[k] : [0, 0]);
        const [r, gg, b] = cols[k].map(x => Math.max(0, Math.min(255, py_round(x))));
        vcol.push([b, gg, r, alpha]);
      }
      pcol.push(vcol[vcol.length - 3]);                 // the polygon colour: its first corner's (p_build: vcol[-3])
      polys.push([0, base, base + 1, base + 2, offv + base, offv + base + 1, offv + base + 2, 0, 0, 0]);
    }
    const nv = verts.length - offv, np = polys.length - offp;
    if (nv > GROUP_VERTS_MAX) throw new Error('a group has more than 65535 vertices');
    const h = (g.textured ? HUNDRED_TEXTURED : HUNDRED_PLAIN).slice();
    if (g.textured) h[4] = g.texid;
    if (nc) { h[2] |= V_NOCULL; h[3] |= V_NOCULL; }
    hund.push(h);
    grp.push([g.textured ? 2 : 1, offp, np, offv, nv, 0, 0, 0, 0, 0, 0, g.textured ? offv : 0, g.textured ? 1 : 0, g.textured ? g.texid : 0]);
  }
  const nV = verts.length, nP = polys.length, nG = groups.length, nT = anyTex ? nV : 0;
  if (nV > MODEL_VERTS_MAX) throw new Error('the model has ' + nV + ' vertices: at most 65535 (21,845 triangles; the polygons\' normal indices are 16-bit)');
  const size = 128 + nV * 12 * 2 + nT * 8 + nV * 4 + nP * 4 + nP * 24 + nG * 100 + nG * 56 + nV * 4;
  const b = Buffer.alloc(size);
  let o = 0;
  for (const v of [1, 1, 1, nV, nV, 0, nT, nV, 0, nP, 0, 0, nG, nG, 0, 1]) { b.writeUInt32LE(v >>> 0, o); o += 4; }
  o = 128;
  for (const v of verts) for (let k = 0; k < 3; k++) { b.writeFloatLE(Number(v[k]), o); o += 4; }
  for (const v of normals) for (let k = 0; k < 3; k++) { b.writeFloatLE(v[k], o); o += 4; }
  for (let i = 0; i < nT; i++) for (let k = 0; k < 2; k++) { b.writeFloatLE(Number(tex[i][k]), o); o += 4; }
  for (const c of vcol) { b[o++] = c[0]; b[o++] = c[1]; b[o++] = c[2]; b[o++] = c[3]; }
  for (const c of pcol) { b[o++] = c[0]; b[o++] = c[1]; b[o++] = c[2]; b[o++] = c[3]; }
  for (const p of polys) { for (const w of p) { if (w > 0xffff) throw new Error('a polygon index past 65535'); b.writeUInt16LE(w, o); o += 2; } b.writeUInt32LE(POLY_DWORD, o); o += 4; }
  for (const h of hund) for (const v of h) { b.writeUInt32LE(v >>> 0, o); o += 4; }
  for (const g of grp) for (const v of g) { b.writeUInt32LE(v >>> 0, o); o += 4; }
  for (let i = 0; i < nV; i++) { b.writeUInt32LE(i, o); o += 4; }
  if (o !== size) throw new Error('internal: the .P size');
  return b;
}
export function rsd_text(stem, texnames) {
  const rows = ['@RSD940102', 'PLY=' + stem + '.PLY', 'MAT=' + stem + '.MAT', 'GRP=' + stem + '.GRP', 'NTEX=' + texnames.length];
  texnames.forEach((t, i) => rows.push('TEX[' + i + ']=' + t + '.TIM'));
  return rows.join('\r\n') + '\r\n';
}

// ---- morph files (ff7_pmorph.py)
export function mrf_bytes(sets) {
  const S = sets.length, V = S ? sets[0].length : 0;
  if (!(S >= 1 && S <= MRF_S_MAX)) throw new Error(S + ' sets (1-600)');
  if (!(V >= 1 && V <= MRF_V_MAX)) throw new Error(V + ' vertices (1-32768)');
  if (sets.some(s => s.length !== V)) throw new Error('the sets do not all have ' + V + ' vertices');
  const size = 32 + S * V * 12;
  if (size > MRF_BYTES_MAX) throw new Error(size + ' bytes (16 MiB at most)');
  const b = Buffer.alloc(size);
  b.write('SXMORPH1', 0, 'latin1');
  [32, V, S, 0, 0, 0].forEach((v, i) => b.writeUInt32LE(v, 8 + 4 * i));
  let o = 32;
  for (const s of sets) for (const v of s) for (let k = 0; k < 3; k++) { const x = Math.fround(v[k]); if (!Number.isFinite(x) || Math.abs(x) >= MRF_VALUE_MAX) throw new Error('a morph value ' + v[k] + ' is not finite within 2^21'); b.writeFloatLE(v[k], o); o += 4; }
  return b;
}
export function extent(sets) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of sets) for (const v of s) for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; }
  return [lo.map(Math.fround), hi.map(Math.fround)];
}
const u32 = (b, o) => b.readUInt32LE(o);
// the offset just past the groups block of a .P (where the boxes block begins)
function boxes_at(b) {
  const h = k => u32(b, 4 * k);
  return 128 + h(3) * 12 + h(4) * 12 + h(5) * 12 + h(6) * 8 + h(7) * 4 + h(9) * 4 + h(8) * 4 + h(9) * 24 + h(10) * 24 + h(11) * 3 + h(12) * 100 + h(13) * 56;
}
export function p_with_box(p, lo, hi) {
  if (u32(p, 56)) throw new Error('the .P has a box already');
  const at = boxes_at(p);
  const box = Buffer.alloc(28);
  box.writeUInt32LE(0, 0);
  [hi[0], hi[1], hi[2], lo[0], lo[1], lo[2]].forEach((v, i) => box.writeFloatLE(v, 4 + 4 * i));
  const out = Buffer.concat([p.subarray(0, at), box, p.subarray(at)]);
  out.writeUInt32LE(1, 56);
  return out;
}
