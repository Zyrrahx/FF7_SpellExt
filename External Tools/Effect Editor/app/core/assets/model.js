// model.js - (S4) a model (.P + .RSD + one .TEX a textured material) from an OBJ (S4_PLAN 4.2), and morph sets (.MRF,
// with the .P carrying one box) from an OBJ sequence or a ring / ribbon generator (4.3). Pure; the writers are
// pmodel.js's ports of the project's Python (byte-equal: T-OBJ, T-MORPH); the textures go through the DLL's own colour
// reduction (quant.js) with index 0 see-through.
//   model_from_obj(obj, mtls, textures {name: {rgba, w, h}}, o) -> {ok, groups, textures: [{rgba..}], tris, notes} | {ok: false, problem}
//   ring(g), ribbon(g) -> {ok, groups (set 0), sets} ; morph_from_objs(objs, o) -> {ok, groups, sets}
//   model_files(stem, groups, texture_images, o, sets) -> {files: [{name, bytes}], info}
import { p_build, rsd_text, mrf_bytes, extent, p_with_box, MRF_V_MAX, MRF_S_MAX, VERTEX_ALPHA } from './pmodel.js';
import { reduce } from './quant.js';
import { tex_bytes } from './tex.js';
import { scale_rgba } from './sheet.js';

export const MODEL_DEFAULTS = Object.freeze({ axes: 'y-up', units: 1, fit: 600, blend: 'add', cull: false, clamp: false, fit_textures: true });
export const TRIS_NOTE = 4000;
const AX = { 'y-up': p => [p[0], -p[1], -p[2]], 'as-is': p => p.slice() };

// the OBJ's triangles (fans from each face's first corner), in the file's order: [{mtl, P: [3 positions], T: [3 uv]|null, C: [3 colours 0-1]|null}]
export function triangles(obj) {
  const out = [];
  for (const f of obj.faces) for (let k = 1; k + 1 < f.v.length; k++) {
    const ix = [0, k, k + 1];
    out.push({ mtl: f.mtl, P: ix.map(j => obj.v[f.v[j]]), T: f.t ? ix.map(j => obj.vt[f.t[j]]) : null, C: obj.vc && ix.every(j => obj.vc[f.v[j]]) ? ix.map(j => obj.vc[f.v[j]]) : null, line: f.line });
  }
  return out;
}
function placer(allPts, o) {
  const ax = AX[o.axes] || AX['y-up'];
  const pts = allPts.map(ax);
  let k = o.units || 1;
  if (o.fit) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    k = ext > 0 ? o.fit / ext : 1;
  }
  return p => ax(p).map(x => x * k + 0);          // + 0: no -0 written (y-up turns 0 into -0)
}

export function model_from_obj(obj, mtls, textures, opts) {
  const o = Object.assign({}, MODEL_DEFAULTS, opts || {});
  const notes = [];
  if (obj.problem) return { ok: false, problem: obj.problem };
  const tris = triangles(obj);
  const place = placer(tris.flatMap(t => t.P), o);
  // materials in first-use order: textured ones become textured groups texid 0.., the rest plain groups
  const order = [];
  for (const t of tris) if (!order.includes(t.mtl)) order.push(t.mtl);
  const groups = [], texImages = [];
  let outside = 0;
  for (const m of order) {
    const def = (m && mtls && mtls[m]) || {};
    const texName = def.map_Kd ? def.map_Kd.split('/').pop() : null;
    let img = texName ? find_ci(textures, texName) : null;
    if (texName && !img) return { ok: false, problem: 'the material ' + m + ' names the texture ' + texName + ': import it with the OBJ (it is not among the files given)' };
    const textured = !!img;
    if (textured && (img.w > 256 || img.h > 256)) {
      if (!o.fit_textures) return { ok: false, problem: texName + ' is ' + img.w + ' x ' + img.h + ': a texture is at most 256 x 256' };
      const pct = Math.floor(100 * 256 / Math.max(img.w, img.h));
      img = scale_rgba(img, pct); notes.push(texName + ' scaled to ' + img.w + ' x ' + img.h + ' (at most 256 a side)');
    }
    const kd = def.Kd ? def.Kd.map(x => x * 255) : [255, 255, 255];
    const g = { textured, texid: textured ? texImages.length : 0, tris: [], mtl: m };
    if (textured) texImages.push(Object.assign({ name: texName }, img));
    for (const t of tris) {
      if (t.mtl !== m) continue;
      let uv = null;
      if (textured) {
        if (!t.T) return { ok: false, problem: 'OBJ line ' + t.line + ': a face of the textured material ' + m + ' has no texture coordinates' };
        uv = t.T.map(([u, v]) => [u, 1 - v]);
        if (uv.some(([u, v]) => u < 0 || u > 1 || v < 0 || v > 1)) { outside++; if (o.clamp) uv = uv.map(([u, v]) => [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))]); }
      }
      const cols = t.C ? t.C.map(c => c.map(x => x * 255)) : [kd, kd, kd].map(c => (textured && !def.Kd ? [255, 255, 255] : c));
      g.tris.push([t.P.map(place), uv, cols]);
    }
    groups.push(g);
  }
  if (outside && !o.clamp) return { ok: false, problem: outside + ' triangle(s) have texture coordinates outside 0..1 (a wrap cannot tile in FFNx\'s draw): tick "clamp" to clamp them', outside };
  if (outside) notes.push(outside + ' triangle(s) had texture coordinates outside 0..1: clamped');
  if (obj.concave) notes.push(obj.concave + ' n-gon(s) are not convex: fanned from their first corner anyway (triangulate them in Blender if they look wrong)');
  if (obj.normals) notes.push('normals (vn) are not used: flat normals as the game\'s own effect models');
  const unk = Object.entries(obj.unknown || {});
  if (unk.length) notes.push('not read: ' + unk.map(([k, n]) => k + ' x' + n).join(', '));
  if (tris.length > TRIS_NOTE) notes.push(tris.length + ' triangles: above 4,000 (the draw cost in game was not measured)');
  notes.push('Kimera is the tool for skinning, rigging or editing a model; the editor imports a static OBJ only');
  return { ok: true, groups, textures: texImages, tris: tris.length, notes };
}
const find_ci = (m, name) => { if (!m) return null; const l = name.toLowerCase(); for (const [k, v] of Object.entries(m)) if (k.toLowerCase() === l || k.toLowerCase().split('/').pop() === l) return v; return null; };

// ---- morph sets
const lerp = (a, b, t) => a + (b - a) * t;
export function ab(v, dflt) {                // "A>B" or a number -> [A, B]
  if (v === undefined || v === null || v === '') return [dflt, dflt];
  if (typeof v === 'number') return [v, v];
  const m = String(v).split('>').map(Number);
  return [m[0], m.length > 1 ? m[1] : m[0]];
}
// a flat band on the floor plane (y up is -y), 2 triangles a segment; u around, v across; set s at t = s / (S - 1)
export function ring(g) {
  const N = g.segments | 0, S = g.sets | 0;
  if (!(N >= 3 && N <= 256)) return { ok: false, problem: 'segments 3-256' };
  if (!(S >= 1 && S <= MRF_S_MAX)) return { ok: false, problem: 'sets 1-600' };
  const inner = ab(g.inner, 100), outer = ab(g.outer, 200), height = ab(g.height, 0);
  const sets = [];
  let tris0 = null;
  for (let s = 0; s < S; s++) {
    const t = S > 1 ? s / (S - 1) : 0, ri = lerp(inner[0], inner[1], t), ro = lerp(outer[0], outer[1], t), y = 0 - lerp(height[0], height[1], t);
    const pt = (i, r) => { const a = 2 * Math.PI * i / N; return [r * Math.cos(a) + 0, y + 0, r * Math.sin(a) + 0]; };
    const tris = [];
    for (let i = 0; i < N; i++) {
      const a = pt(i, ri), b = pt(i, ro), c = pt(i + 1, ro), d = pt(i + 1, ri);
      const u0 = i / N, u1 = (i + 1) / N;
      tris.push([[a, b, c], [[u0, 0], [u0, 1], [u1, 1]]], [[a, c, d], [[u0, 0], [u1, 1], [u1, 0]]]);
    }
    sets.push(tris.flatMap(t3 => t3[0]));
    if (s === 0) tris0 = tris;
  }
  return { ok: true, tris0, sets };
}
// a strip of quads along a path (line, arc, helix), cut to each set's length (the vertices past it pinned to the tip)
export function ribbon(g) {
  const N = g.segments | 0, S = g.sets | 0;
  if (!(N >= 1 && N <= 512)) return { ok: false, problem: 'segments 1-512' };
  if (!(S >= 1 && S <= MRF_S_MAX)) return { ok: false, problem: 'sets 1-600' };
  const len = ab(g.length, 1000), wid = ab(g.width, 100), R = g.radius || 600, pitch = g.pitch || 400, twist = g.twist || 0;
  const maxL = Math.max(Math.abs(len[0]), Math.abs(len[1]));
  const path = d => {
    if (g.path === 'arc') { const a = d / R; return [[R * Math.sin(a), 0, R - R * Math.cos(a)], [Math.cos(a), 0, Math.sin(a)]]; }
    if (g.path === 'helix') { const a = d / R, k = pitch / (2 * Math.PI * R); return [[R * Math.cos(a), -k * d, R * Math.sin(a)], norm3([-Math.sin(a), -k, Math.cos(a)])]; }
    return [[d, 0, 0], [1, 0, 0]];
  };
  const sets = [];
  let tris0 = null;
  for (let s = 0; s < S; s++) {
    const t = S > 1 ? s / (S - 1) : 0, L = lerp(len[0], len[1], t), W = lerp(wid[0], wid[1], t);
    const edge = j => {
      const d = Math.min(j / N * maxL, L);
      const [p, tg] = path(d);
      const tw = twist * d / 1000 * Math.PI / 180;
      // the width's direction: up (-y) turned about the tangent by the twist
      let up = [0, -1, 0];
      const dt = up[0] * tg[0] + up[1] * tg[1] + up[2] * tg[2];
      up = norm3([up[0] - dt * tg[0], up[1] - dt * tg[1], up[2] - dt * tg[2]]);
      const side = cross3(tg, up), dir = [up[0] * Math.cos(tw) + side[0] * Math.sin(tw), up[1] * Math.cos(tw) + side[1] * Math.sin(tw), up[2] * Math.cos(tw) + side[2] * Math.sin(tw)];
      return [[p[0] - dir[0] * W / 2 + 0, p[1] - dir[1] * W / 2 + 0, p[2] - dir[2] * W / 2 + 0], [p[0] + dir[0] * W / 2 + 0, p[1] + dir[1] * W / 2 + 0, p[2] + dir[2] * W / 2 + 0]];
    };
    const tris = [];
    for (let j = 0; j < N; j++) {
      const [a, b] = edge(j), [d, c] = edge(j + 1), u0 = j / N, u1 = (j + 1) / N;
      tris.push([[a, b, c], [[u0, 0], [u0, 1], [u1, 1]]], [[a, c, d], [[u0, 0], [u1, 1], [u1, 0]]]);
    }
    sets.push(tris.flatMap(t3 => t3[0]));
    if (s === 0) tris0 = tris;
  }
  return { ok: true, tris0, sets };
}
const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// an OBJ sequence of one topology: set k = file k's corners in the .P's order (set 0 the first file, which is the .P)
export function morph_from_objs(objs, mtls, textures, opts) {
  if (!objs.length || objs.length > MRF_S_MAX) return { ok: false, problem: objs.length + ' files: a morph set is 1-600 files' };
  const sig = o => JSON.stringify(o.faces.map(f => [f.v, f.mtl]));
  const s0 = sig(objs[0]);
  for (let k = 1; k < objs.length; k++) if (objs[k].problem || sig(objs[k]) !== s0) return { ok: false, problem: 'file ' + (k + 1) + ' does not have the first file\'s faces (the same f lines, in the same order)' };
  const m = model_from_obj(objs[0], mtls, textures, Object.assign({}, opts, { fit: 0 }));
  if (!m.ok) return m;
  // every set placed with set 0's scale (fit from the first file) so the motion is kept
  const o = Object.assign({}, MODEL_DEFAULTS, opts || {});
  const place = placer(triangles(objs[0]).flatMap(t => t.P), o);
  const m0 = model_from_obj(objs[0], mtls, textures, opts);
  const sets = objs.map(ob => { const order = []; for (const t of triangles(ob)) if (!order.includes(t.mtl)) order.push(t.mtl); const tr = triangles(ob); return order.flatMap(mm => tr.filter(t => t.mtl === mm).flatMap(t => t.P.map(place))); });
  return Object.assign(m0, { sets });
}

// the files of a model (and its morph): NAME.P (+ box when morphing), NAME.RSD, NAME T<k>.TEX, NAME.MRF
export function model_files(stem, groups, textures, opts, sets) {
  const o = Object.assign({}, MODEL_DEFAULTS, opts || {});
  if (VERTEX_ALPHA[o.blend] === undefined) return { ok: false, problem: 'blend ' + o.blend };
  const files = [], info = { textures: [] };
  const texnames = textures.map((t, k) => stem + 'T' + k);
  textures.forEach((t, k) => {
    const r = reduce([t], { alpha_cut: o.alpha_cut === undefined ? 128 : o.alpha_cut, premultiply: false, black_clear: false });
    files.push({ name: texnames[k] + '.TEX', bytes: tex_bytes(t.w, t.h, [r.palette], r.indices[0]), kind: 'tex' });
    info.textures.push({ name: texnames[k] + '.TEX', w: t.w, h: t.h, colours: r.colours, error: r.errors[0], from: t.name });
  });
  let p;
  try { p = p_build(groups, o.blend, !o.cull); } catch (e) { return { ok: false, problem: e.message }; }
  if (sets) {
    const V = p.readUInt32LE(12);
    if (V > MRF_V_MAX) return { ok: false, problem: V + ' vertices: a morph model has at most 32,768 (10,922 triangles)' };
    if (sets.some(s => s.length !== V)) return { ok: false, problem: 'internal: a set does not have the .P\'s ' + V + ' vertices' };
    const [lo, hi] = extent(sets);
    p = p_with_box(p, lo, hi);
    let mrf;
    try { mrf = mrf_bytes(sets); } catch (e) { return { ok: false, problem: e.message }; }
    files.push({ name: stem + '.MRF', bytes: mrf, kind: 'mrf' });
    info.sets = sets.length; info.box = [lo, hi];
  }
  files.unshift({ name: stem + '.P', bytes: p, kind: 'p' }, { name: stem + '.RSD', bytes: Buffer.from(rsd_text(stem, texnames), 'latin1'), kind: 'rsd' });
  info.vertices = p.readUInt32LE(12); info.polygons = p.readUInt32LE(36); info.groups = groups.length;
  return { ok: true, files, info, texnames };
}
// ring / ribbon groups: one group (textured when a texture is given), white
export function gen_groups(tris0, textured) { return [{ textured: !!textured, texid: 0, tris: tris0.map(([P, T]) => [P, textured ? T : null, [[255, 255, 255], [255, 255, 255], [255, 255, 255]]]) }]; }
