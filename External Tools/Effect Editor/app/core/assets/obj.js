// obj.js - (S4) a Wavefront OBJ + MTL reader (S4_PLAN 3.2): `v x y z [r g b]` (Blender's vertex colours, 0-1), `vt`,
// `vn` (read and not used: flat normals as p_build), `f` with a, a/b, a//c, a/b/c and negative indices, n-gons fanned
// from their first corner (a concave one noted), `o`, `g`, `usemtl`, `mtllib`; MTL `newmtl`, `Kd`, `map_Kd` (a relative
// path: the file must be among the imported ones). Anything else is counted and named in the report. Pure; never throws.
//   parse_obj(text) -> {v, vc, vt, faces: [{v: [i], t: [i]|null, mtl, line}], mtllibs, objects, unknown: {kw: n}} | {problem}
//   parse_mtl(text) -> {name: {Kd, map_Kd}}
export const OBJ_LINES_MAX = 2000000, OBJ_BYTES_MAX = 64 << 20;

export function parse_obj(text) {
  if (typeof text !== 'string') return { problem: 'not a text file' };
  if (text.length > OBJ_BYTES_MAX) return { problem: 'larger than 64 MB' };
  const v = [], vc = [], vt = [], faces = [], mtllibs = [], objects = [], unknown = {};
  let mtl = null, n = 0, normals = 0, concave = 0;
  const lines = text.split(/\r?\n/);
  if (lines.length > OBJ_LINES_MAX) return { problem: 'more than 2,000,000 lines' };
  for (const raw of lines) {
    n++;
    const l = raw.replace(/#.*$/, '').trim();
    if (!l) continue;
    const w = l.split(/\s+/), kw = w[0];
    const num = s => { const x = Number(s); return Number.isFinite(x) ? x : NaN; };
    if (kw === 'v') {
      const p = w.slice(1, 4).map(num);
      if (p.length < 3 || p.some(Number.isNaN)) return { problem: 'line ' + n + ': a vertex is not three numbers' };
      v.push(p);
      if (w.length >= 7) { const c = w.slice(4, 7).map(num); vc.push(c.some(Number.isNaN) ? null : c); } else vc.push(null);
    } else if (kw === 'vt') {
      const t = w.slice(1, 3).map(num);
      if (!t.length || Number.isNaN(t[0])) return { problem: 'line ' + n + ': a texture coordinate is not a number' };
      vt.push([t[0], Number.isNaN(t[1]) || t[1] === undefined ? 0 : t[1]]);
    } else if (kw === 'vn') normals++;
    else if (kw === 'f') {
      const vi = [], ti = [];
      let hasT = true;
      for (const c of w.slice(1)) {
        const [a, b] = c.split('/');
        let i = parseInt(a, 10);
        if (!Number.isInteger(i) || i === 0) return { problem: 'line ' + n + ': a face corner "' + c + '" is not a vertex number' };
        i = i < 0 ? v.length + i : i - 1;
        if (i < 0 || i >= v.length) return { problem: 'line ' + n + ': a face names vertex ' + a + ' (there are ' + v.length + ' so far)' };
        vi.push(i);
        if (b === undefined || b === '') { hasT = false; ti.push(-1); }
        else { let t = parseInt(b, 10); if (!Number.isInteger(t) || t === 0) return { problem: 'line ' + n + ': a face corner "' + c + '" has no texture number' }; t = t < 0 ? vt.length + t : t - 1; if (t < 0 || t >= vt.length) return { problem: 'line ' + n + ': a face names texture coordinate ' + b }; ti.push(t); }
      }
      if (vi.length < 3) return { problem: 'line ' + n + ': a face of fewer than 3 corners' };
      if (vi.length > 3 && !convex(vi.map(i => v[i]))) concave++;
      faces.push({ v: vi, t: hasT ? ti : null, mtl, line: n });
    } else if (kw === 'usemtl') mtl = w.slice(1).join(' ') || null;
    else if (kw === 'mtllib') mtllibs.push(w.slice(1).join(' '));
    else if (kw === 'o' || kw === 'g') objects.push(w.slice(1).join(' '));
    else if (kw === 's') { /* smoothing groups: flat normals anyway */ }
    else unknown[kw] = (unknown[kw] || 0) + 1;
  }
  if (!faces.length) return { problem: 'no faces (f lines)' };
  return { v, vc, vt, faces, mtllibs, objects, unknown, normals, concave, lines: n };
}
function convex(pts) {
  // the n-gon's turns all one way about its (Newell) normal
  const nrm = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nrm[0] += (a[1] - b[1]) * (a[2] + b[2]); nrm[1] += (a[2] - b[2]) * (a[0] + b[0]); nrm[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const d = x[0] * nrm[0] + x[1] * nrm[1] + x[2] * nrm[2];
    if (Math.abs(d) < 1e-12) continue;
    const s = d > 0 ? 1 : -1;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}
export function parse_mtl(text) {
  const out = {};
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.replace(/#.*$/, '').trim();
    if (!l) continue;
    const w = l.split(/\s+/);
    if (w[0] === 'newmtl') { cur = w.slice(1).join(' '); out[cur] = { Kd: null, map_Kd: null }; }
    else if (cur && w[0] === 'Kd') { const c = w.slice(1, 4).map(Number); if (c.every(Number.isFinite)) out[cur].Kd = c; }
    else if (cur && w[0] === 'map_Kd') { const f = w.filter((x, i) => i > 0 && !x.startsWith('-')).pop(); if (f) out[cur].map_Kd = f.replace(/\\/g, '/'); }
  }
  return out;
}
