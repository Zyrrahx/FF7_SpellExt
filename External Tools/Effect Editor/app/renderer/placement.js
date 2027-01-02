// placement.js - the WHERE of every draw (S0_PLAN 3.4, 5): APPROXIMATE, a reconstruction of the battle around the
// DLL's own numbers (which are exact: the frame table). Pure: no DOM, no GL; the tests import it under node.
//   axes are the game's: y is DOWN (models stand on y 0 and reach into -y); a party member at facing 0 looks toward -z
//   the caster (actor 0) stands at z +1700, the targets (actors 4..) at z -1700 facing it (GUESS from the readme's
//   at=arena note); bone place N = the posed joint of bone N (frame 0 of the first animation; GUESS for FUN_005d2e00)
//   the camera: a look-at (forward f, X = f x up with up = -y, Y = f x X: rows X, Y, f), a vertical field of view of
//   2 atan(120 / H) with H 512 on a 320 x 240 screen (4:3) or its 16:9 widening, the near plane 250
export const H = 512, NEAR = 250, FAR = 200000;
export const CASTER_Z = 1700, TARGET_Z = -1700, TARGET_GAP = 1100;
export const PASS_CENTRE = 10, PASS_SCREEN = 11, PASS_ARENA = 12;     // with 10 actors; (stage 7) they follow the actors' end: see ctx_pass
// (more enemies, stage 7) the actors' passes end at 10, or the highest target bit + 1 when a target is actor 10-14 (the DLL's
// nfx_actor_end_now, and sxfx_core.c's frames_begin); the centre, screen and arena passes come right after
export const actor_end = mask => { let top = 10; while (top < 15 && (mask >> top) !== 0) top++; return top; };
const ctx_pass = (ctx, k) => actor_end(ctx.mask || 0) + k;
export const F_DEPTH_MODEL = 1, F_MATRIX = 2, F_FACE = 0x40, F_COLOUR = 0x20;
export const BONE_RANDOM = -1, BONE_GROUND = -2;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const mat3w = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c]); return o; };
// the actors: 0 the caster, 4 + i the targets; each {pos, facing (radians about y), bones (world places), height}
export function actors(party0, targets, extras, caster_party) {
  const out = {};
  let party = party0;
  const place = (pos, turn, who) => {
    party = who ? who : party0;
    const c = Math.cos(turn), s = Math.sin(turn);
    const tr = p => [pos[0] + c * p[0] + s * p[2], pos[1] + p[1], pos[2] - s * p[0] + c * p[2]];
    const local = party && party.bones && party.bones.length ? party.bones.map(b => b.start) : [[0, -500, 0]];
    // (0.6.0) each bone's own axes in the world (face=bone): the bone's rotation (local -> model) under the actor's turn
    const T = [c, 0, s, 0, 1, 0, -s, 0, c];
    const rots = party && party.bones && party.bones.length ? party.bones.map(b => (b.rot && b.rot.length === 9 ? mat3w(T, b.rot) : T)) : [T];
    return { pos, turn, tr, bones: local.map(tr), local_bones: local, rots, height: party && party.height ? party.height : 1000 };
  };
  out[0] = place([0, 0, CASTER_Z], 0, caster_party && !caster_party.problem ? caster_party : null);   // (0.6.0) the caster may be another model (Fighters menu): its bones are the ones a script's at=caster bone= names
  // (stage 7) targets 7-11 stand in a second line behind the first six (z - 900; a GUESS at a sensible look); 1-6 targets as before
  const line1 = Math.min(targets, 6), line2 = targets - line1;
  for (let i = 0; i < targets; i++) {
    out[4 + i] = i < 6 ? place([(i - (line1 - 1) / 2) * TARGET_GAP, 0, TARGET_Z], Math.PI)
                       : place([(i - 6 - (line2 - 1) / 2) * TARGET_GAP, 0, TARGET_Z - 900], Math.PI);
  }
  // (S1, APPROXIMATE formation) two more of the party (slots 1, 2) beside the caster, and one enemy that is not a
  // target, so who=allies, others and bystanders show
  if (extras) {
    out[1] = place([-TARGET_GAP * 1.2, 0, CASTER_Z + 300], 0);
    out[2] = place([TARGET_GAP * 1.2, 0, CASTER_Z + 300], 0);
    if (4 + targets <= 9) out[4 + targets] = place([((targets + 1) / 2) * TARGET_GAP + 600, 0, TARGET_Z - 900], Math.PI);
  }
  return out;
}

// the DLL's bone=random: an LCG (1103515245, 12345, >> 16 % bones), each (line, actor) chosen once (seed 0: GUESS)
export class RandomBones {
  constructor() { this.state = 0; this.chosen = new Map(); }
  pick(item, t, bones) {
    const k = item + ':' + t;
    if (!this.chosen.has(k)) { this.state = (Math.imul(this.state, 1103515245) + 12345) >>> 0; this.chosen.set(k, (this.state >>> 16) % Math.min(bones, 50)); }
    return this.chosen.get(k);
  }
}

// (0.6.0) the game keeps a joint's place in floats and the DLL reads it as shorts (FN_NATIVE_BONE_PLACE): truncated
const short16 = v => { v = Math.trunc(v); return v > 32767 ? 32767 : v < -32768 ? -32768 : v; };
export function bone_place(actor, bone, item, t, rnd) {
  if (bone === BONE_GROUND) return [short16(actor.pos[0]), 0, short16(actor.pos[2])];
  let b = bone === BONE_RANDOM ? rnd.pick(item, t, actor.bones.length) : bone;
  if (b >= actor.bones.length) b = actor.bones.length - 1;
  if (b < 0) b = 0;
  return actor.bones[b].map(short16);
}

// at=centre (FUN_005bfec9 GUESS): the targets' middle x, z; y their mean bone height (0 on the ground)
export function centre_place(acts, mask, bone, rnd, item) {
  let n = 0, y = 0, h = 0, x0 = 32767, x1 = -32768, z0 = 32767, z1 = -32768;
  for (let t = 0; t < 15; t++) if ((mask >> t & 1) && acts[t]) {
    const a = acts[t]; n++; h += Math.trunc(a.height);
    const px = short16(a.pos[0]), pz = short16(a.pos[2]);
    if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
    if (bone !== BONE_GROUND) y += bone_place(a, bone < 0 ? 0 : bone, item, t, rnd)[1];
  }
  if (!n) return null;
  return { place: [Math.trunc((x0 + x1) / 2), bone === BONE_GROUND ? 0 : Math.trunc(y / n), Math.trunc((z0 + z1) / 2)], height: Math.trunc(h / n) };
}

// the camera: an orbit about a focus; { eye, focus, R (rows X, Y, f), aspect }
export function camera(view, aspect) {
  const v = view || {};
  const focus = v.focus || [0, -600, -500];
  const yaw = v.yaw !== undefined ? v.yaw : 0.62, pitch = v.pitch !== undefined ? v.pitch : 0.26, dist = v.dist || 6600;
  const eye = [focus[0] + dist * Math.cos(pitch) * Math.sin(yaw), focus[1] - dist * Math.sin(pitch), focus[2] + dist * Math.cos(pitch) * Math.cos(yaw)];
  const f = norm(sub(focus, eye));
  const X = norm(cross(f, [0, -1, 0]));
  const Y = cross(f, X);
  return { eye, focus, R: [X, Y, f], aspect: aspect || 4 / 3, yaw, pitch, dist };
}
// (0.6.0) a camera file's view (the DLL's camera player: eye, point looked at, H, roll): look-at, and H as the lens
export function look_camera(view, aspect) {
  const eye = view.slice(0, 3), focus = view.slice(3, 6);
  const f = norm(sub(focus, eye)), X = norm(cross(f, [0, -1, 0])), Y = cross(f, X);
  return { eye, focus, R: [X, Y, f], aspect: aspect || 4 / 3, yaw: 0, pitch: 0, dist: Math.hypot(...sub(focus, eye)), h: view[6] > 0 ? view[6] : H, roll: view[7] || 0, fixed: true };
}
export const to_cam = (cam, p) => { const d = sub(p, cam.eye); return [cam.R[0][0] * d[0] + cam.R[0][1] * d[1] + cam.R[0][2] * d[2], cam.R[1][0] * d[0] + cam.R[1][1] * d[1] + cam.R[1][2] * d[2], cam.R[2][0] * d[0] + cam.R[2][1] * d[1] + cam.R[2][2] * d[2]]; };
const rot_cam = (cam, d) => [cam.R[0][0] * d[0] + cam.R[0][1] * d[1] + cam.R[0][2] * d[2], cam.R[1][0] * d[0] + cam.R[1][1] * d[1] + cam.R[1][2] * d[2], cam.R[2][0] * d[0] + cam.R[2][1] * d[1] + cam.R[2][2] * d[2]];

// the projection: camera space -> clip space (x right, y down on the screen; the PlayStation's H x / z)
export function projection(cam) {
  const half_w = 160 * (cam.aspect / (4 / 3)), half_h = 120;
  const Hh = cam.h || H, sx = Hh / half_w, sy = -Hh / half_h, a = (FAR + NEAR) / (FAR - NEAR), b = -2 * FAR * NEAR / (FAR - NEAR);
  // column-major for GL: clip = (sx x, sy y, a z + b, z)
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, a, 1, 0, 0, b, 0]);
}
export function project(cam, pc) {
  if (pc[2] < NEAR) return null;
  const half_w = 160 * (cam.aspect / (4 / 3));
  return [((cam.h || H) * pc[0] / pc[2]) / half_w, ((cam.h || H) * pc[1] / pc[2]) / 120];
}

// field indices of the frame table's draws (core/sxfx.js SPRITE_FIELDS / MODEL_FIELDS)
const S = { item: 1, pass: 3, bone: 6, at: 7, flags: 8, page: 9, x: 10, y: 11, depth: 12, sx: 13, sy: 14, rot: 15, palette: 16, colour: 17, m: 19, cut: 28, along: 29, leave: 30, start: 31, centre: 32, given: 33, lx: 34, lz: 35 };
const M = { item: 1, pass: 3, entry: 5, bone: 6, at: 7, flags: 8, cut: 39, along: 40, leave: 41, start: 42, centre: 43, given: 44, lx: 45, lz: 46, x: 9, y: 10, z: 11, fade: 18, r: 19, g: 20, b: 21, u: 22, v: 23, palette: 24, m: 25, shape: 34, face: 38 };
export const SPRITE = S, MODEL = M;

// ---- (0.6.0) at=path, at=arena land=, result=: ported from the DLL (nfx_path_point, nfx_path_frame, native_arena_place, native_next_land)
export const AT_PATH = 5, G_LAND = 0x20, G_RESULT = 0x40, FACE_PATH = 2, FACE_BONE = 4;
const round4096 = v => Math.trunc((v + (v >= 0 ? 2048 : -2048)) / 4096);
const clamp16 = v => (v > 32767 ? 32767 : v < -32767 ? -32767 : v);
export function isqrt_u(v) { v = v >>> 0; let r = 0, bit = 1 << 30; while (bit > v) bit >>= 2; while (bit) { if (v >= r + bit) { v -= r + bit; r = (r >> 1) + bit; } else r >>= 1; bit >>= 2; } return r; }
// nfx_path_point: the point `along` 4096ths of the way (the product shifted: floor), each axis a short
export function path_point(from, to, along) { return [0, 1, 2].map(k => clamp16(from[k] + Math.floor(((to[k] - from[k]) * along + 2048) / 4096))); }
// nfx_path_frame: the 9 ints (4096 = 1) of face=path; cam: the camera's 9 shorts (world to view)
export function path_frame(cam, from, to) {
  const f = [4096, 0, 0, 0, 4096, 0, 0, 0, 4096], d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  let most = Math.max(...d.map(Math.abs));
  if (!most) return f;
  while (most > 16383) { most >>= 1; for (let k = 0; k < 3; k++) d[k] = Math.trunc(d[k] / 2); }
  while (most < 8192) { most <<= 1; for (let k = 0; k < 3; k++) d[k] *= 2; }
  const v = [0, 1, 2].map(k => round4096(cam[3 * k] * d[0] + cam[3 * k + 1] * d[1] + cam[3 * k + 2] * d[2]));
  let n = isqrt_u(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (n < 1) return f;
  const y = v.map(x => -Math.trunc(x * 4096 / n)), z = [0, 0, 0];
  for (let i = 2; i >= 1; i--) {
    for (let k = 0; k < 3; k++) z[k] = (k === i ? 4096 : 0) - round4096(y[i] * y[k]);
    n = isqrt_u(z[0] * z[0] + z[1] * z[1] + z[2] * z[2]);
    if (n >= 128) break;
  }
  if (n < 1) return f;
  for (let k = 0; k < 3; k++) z[k] = Math.trunc(z[k] * 4096 / n);
  for (let k = 0; k < 3; k++) { const p = (k + 1) % 3, q = (k + 2) % 3; f[3 * k] = round4096(y[p] * z[q] - y[q] * z[p]); f[3 * k + 1] = y[k]; f[3 * k + 2] = z[k]; }
  return f;
}
export const cam_shorts9 = R => [R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]].map(x => Math.round(x * 4096));
// nfx_mat3 (a x b, each rounded /4096) of 9 ints
export function mat3_int(a, b) { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(round4096(a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c])); return o; }

// the cast's result N goes to which target: the DLL's native_next (the order the results are given in) is not in the frame
// table; here result N is the (N-1)th target in turn (APPROXIMATE, the preview says so)
export function result_target(ctx, n) {
  const ts = []; for (let t = 0; t < 15; t++) if ((ctx.mask >> t & 1) && ctx.actors[t] && t >= 4) ts.push(t);
  return ts.length ? ts[(n - 1) % ts.length] : -1;
}
// (0.6.0) the DLL counts a frame's draws against its budget AFTER it has left out the lines that are not for this target (result=N), and the reader does not know the results:
// its `cut` marks are redone here, in the frame table, from the cast's result rule (result N goes to the Nth target in turn). Sprites: NFX_DRAWS_MAX (128) draws; models: NFX_MODEL_DRAWS_MAX (256).
export const SPRITE_BUDGET = 128, MODEL_BUDGET = 256;
export function recut(frames, ctx) {
  for (const fr of frames) {
    let sp = 0, md = 0, full = false;
    for (const d of fr.d) {
      const sprite = d[0] === 1, F = sprite ? S : M;
      const not_here = (d[F.given] & G_RESULT) && d[F.at] === 0 && result_target(ctx, d[F.leave]) !== d[F.pass];
      if (not_here) { d[F.cut] = 1; continue; }
      if (sprite) { d[F.cut] = sp >= SPRITE_BUDGET ? 1 : 0; if (!d[F.cut]) sp++; }
      else { if (md >= MODEL_BUDGET) full = true; d[F.cut] = full ? 1 : 0; if (!d[F.cut]) md++; }
    }
  }
}
// a draw's own place: { place (world), height, path: {from, to} | null } or null (not drawn)
function where(d, F, ctx) {
  const t = d[F.pass], flags = d[F.flags], at = d[F.at];
  if ((d[F.given] & G_RESULT) && at === 0 && result_target(ctx, d[F.leave]) !== t) return null;          // result=N: only at result N's target
  if (t === ctx_pass(ctx, 2)) {
    let x = d[F.x], y = d[F.y], z = F === S ? d[F.depth] : d[F.z];
    if (d[F.given] & G_LAND) { const a = ctx.actors[result_target(ctx, d[F.leave])]; if (a) { x = clamp16(x + Math.trunc(a.pos[0]) - d[F.lx]); z = clamp16(z + Math.trunc(a.pos[2]) - d[F.lz]); } }
    return { place: [x, y, z], height: 0, path: null, arena: true };
  }
  if (at === AT_PATH) {
    const c = ctx.actors[ctx.caster || 0]; if (!c) return null;
    const from = bone_place(c, d[F.start], d[F.item], 100, ctx.rnd).map(Math.trunc);
    let to, h;
    if (t === ctx_pass(ctx, 0)) { const cp = centre_place(ctx.actors, ctx.mask, d[F.bone], ctx.rnd, d[F.item]); if (!cp) return null; to = cp.place.map(Math.trunc); h = cp.height; }
    else { const a = ctx.actors[t]; if (!a) return null; to = bone_place(a, d[F.bone], d[F.item], t, ctx.rnd).map(Math.trunc); h = a.height; }
    const along = d[F.along], k = Math.max(0, Math.min(4096, along));
    return { place: path_point(from, to, along), height: Math.trunc(c.height + Math.floor(((h - c.height) * k + 2048) / 4096)), path: { from, to } };
  }
  if (t === ctx_pass(ctx, 0)) { const cp = centre_place(ctx.actors, ctx.mask, d[F.bone], ctx.rnd, d[F.item]); if (!cp) return null; return { place: cp.place, height: cp.height, path: null }; }
  const a = ctx.actors[t]; if (!a) return null;
  return { place: bone_place(a, d[F.bone], d[F.item], t, ctx.rnd), height: a.height, path: null };
}

// ---- (0.6.0) the game's own integer arithmetic for the camera: the matrix as shorts (4096 = 1), the translation as ints, and every product shifted right by 12
// (FUN_00661e85 / the DLL's FN_NATIVE_CAMERA_TIMES and FN_NATIVE_BILLBOARD). The preview used floats before: a thing 30,000 units away was a few units off.
const lrint = x => { const r = Math.round(x); return (Math.abs(x % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; };
const sar12 = v => Math.floor(v / 4096);
const clamp_s = v => (v > 32767 ? 32767 : v < -32768 ? -32768 : v);
export function cam_int(cam) {
  if (cam._i) return cam._i;
  const R = cam.R.flat().map(x => lrint(x * 4096));
  const t = [0, 1, 2].map(k => -sar12(Math.trunc(R[3 * k] * cam.eye[0] + R[3 * k + 1] * cam.eye[1] + R[3 * k + 2] * cam.eye[2])));
  cam._i = { R, t, eye_world: cam.eye };
  return cam._i;
}
// a place (ints) in the view: the camera's translation + (matrix x place) >> 12
export const cam_point = (ci, p) => [0, 1, 2].map(k => ci.t[k] + sar12(ci.R[3 * k] * p[0] + ci.R[3 * k + 1] * p[1] + ci.R[3 * k + 2] * p[2]));
// the camera's matrix times a matrix of ints (4096 = 1), each entry shifted and kept as a short (f_times / 0x00661e85)
export function cam_times(ci, m) { const o = []; for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) o.push(clamp_s(sar12(ci.R[3 * i] * m[k] + ci.R[3 * i + 1] * m[3 + k] + ci.R[3 * i + 2] * m[6 + k]))); return o; }
// FN_NATIVE_BILLBOARD's `toward`: a billboard's z= moves it along the line from the eye through its place (not along the camera's z axis)
export function toward(t, z) {
  if (!z) return t;
  const q = Math.sqrt(t[0] * t[0] + t[1] * t[1] + t[2] * t[2]);
  if (!(q > 0)) return t;
  return t.map(v => v + sar12(Math.trunc(v * 4096 / q) * z));
}
// face=yaw in ints: nfx_yaw_frame's 9 ints (4096 = 1) from the camera's shorts
export function yaw_frame_int(R) {
  let e = R[6], g = R[8], n = Math.floor(Math.sqrt(e * e + g * g)), xa, xc, za, zc;
  if (n >= 1024) { za = Math.trunc(e * 4096 / n); zc = Math.trunc(g * 4096 / n); xa = zc; xc = -za; }
  else { e = R[0]; g = R[2]; n = Math.floor(Math.sqrt(e * e + g * g)); if (n >= 1024) { xa = Math.trunc(e * 4096 / n); xc = Math.trunc(g * 4096 / n); za = -xc; zc = xa; } else { xa = 4096; xc = 0; za = 0; zc = 4096; } }
  return [xa, 0, za, 0, 4096, 0, xc, 0, zc];
}

// a sprite draw -> { c (camera-space centre), A (2x2 camera-plane axes for the quad's local x, y), colour [r,g,b] 0..1, row }
export function sprite_place(d, ctx) {
  const t = d[S.pass], flags = d[S.flags];
  let c, depth = d[S.depth], A;
  const m = d.slice(S.m, S.m + 9);
  if (t === ctx_pass(ctx, 1)) {
    c = [d[S.x], d[S.y], d[S.depth]];
    A = [m[0] / 4096, m[1] / 4096, m[3] / 4096, m[4] / 4096];
  } else {
    const w = where(d, S, ctx); if (!w) return null;
    const place = w.place;
    if (w.arena) depth = 0; else if (flags & F_DEPTH_MODEL) depth = -w.height;
    const ci = cam_int(ctx.cam);
    c = toward(cam_point(ci, place), depth);
    if (flags & F_MATRIX) { A = [m[0] / 4096, m[1] / 4096, m[3] / 4096, m[4] / 4096]; if (t !== ctx_pass(ctx, 2)) { c[0] += d[S.x]; c[1] += d[S.y]; } }
    else { const k = Math.floor(d[S.sx] * 4096 / 100) / 4096; A = [k, 0, 0, k]; }
  }
  const w = d[S.colour] >>> 0;
  const ch = v => (v >= 0x80 ? 255 : v * 2) / 255;          // FUN_005d1ffb: a byte below 0x80 doubled, 0x80 and up 0xff
  return { c, A, colour: [ch(w & 0xff), ch(w >> 8 & 0xff), ch(w >> 16 & 0xff)], row: d[S.palette], page: d[S.page] };
}

// face=yaw's frame (nfx_yaw_frame, integer as the DLL): from the camera's rotation in shorts (4096 = 1)
export function yaw_frame(R) {
  const cam = [R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]].map(x => lrint(x * 4096));
  return yaw_frame_int(cam).map(x => x / 4096);
}

// (0.6.0) face=bone: the model held in the axes of joint `bone` (a bone's number + 1) of actor t: the game's matrix of that joint is to the view already (00be1fbc), rows of the
// joint's axes x the camera; here built from the actor's axes (fighters: each bone's rotation, local to world) and the camera. The DLL's native_bone_pose: S x turns x offsets x the
// joint's matrix; the offsets are in the joint's axes. null: no such joint on that actor (a line of the script names a bone the model does not have: not drawn).
export const NFX_BONE_MAX = 49;
export function bone_matrix(a, bone, ci) {
  if (!a || !a.rots || bone < 1 || bone > NFX_BONE_MAX || bone > a.bones.length) return null;
  const Rw = a.rots[bone - 1], st = a.bones[bone - 1], R = ci.R.map(x => x / 4096), eye = ci.eye_world;
  const m = new Float64Array(16);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[4 * r + c] = Math.fround(R[3 * c] * Rw[r] + R[3 * c + 1] * Rw[3 + r] + R[3 * c + 2] * Rw[6 + r]);
  for (let c = 0; c < 3; c++) m[12 + c] = Math.fround(R[3 * c] * (st[0] - eye[0]) + R[3 * c + 1] * (st[1] - eye[1]) + R[3 * c + 2] * (st[2] - eye[2]));
  return m;
}
export function bone_pose(a, bone, own, off, ci) {
  const b = bone_matrix(a, bone, ci); if (!b) return null;
  const out = [], tc = [];
  const rnd = v => (v < 0 ? Math.ceil(v - 0.5) : Math.floor(v + 0.5));
  for (let c = 0; c < 3; c++) {
    let place = b[12 + c];
    for (let r = 0; r < 3; r++) {
      let v = 0; for (let k = 0; k < 3; k++) v += own[3 * k + r] * b[4 * k + c];
      out[3 * c + r] = clamp_s(rnd(Math.fround(v)));
      place += off[r] * b[4 * r + c];
    }
    tc.push(rnd(place));
  }
  return { M: out, t: tc };
}

// a model draw -> { Mc (3x3 rows: model -> camera), tc (camera-space translation), alpha, coloured, colour, u, v, row }
export function model_place(d, ctx) {
  const t = d[M.pass], flags = d[M.flags];
  const m = d.slice(M.m, M.m + 9);
  const ci = cam_int(ctx.cam);
  let Mi, tc;
  let off = [d[M.x], d[M.y], d[M.z]];
  if (t === ctx_pass(ctx, 1)) { Mi = m; tc = off; }
  else if (d[M.face] & FACE_BONE) {
    // face=bone (at=target or at=caster, bone= the joint + 1): no place of its own, the joint's matrix carries it
    const a = ctx.actors[t]; const r = a && bone_pose(a, d[M.bone], m, off, ci); if (!r) return null;
    Mi = r.M; tc = r.t;
  } else {
    const w = where(d, M, ctx); if (!w) return null;
    const place = w.place;
    if (w.arena) { off = [0, 0, 0]; }           // (0.6.0) x, y, z ARE the place: the offsets are 0 (the old code zeroed the place too)
    if ((flags & F_FACE) || ((d[M.face] & FACE_PATH) && w.path)) {
      // the billboard's place (camera x place, moved z along the line of sight), then x and y on the screen's plane
      tc = toward(cam_point(ci, place), off[2]); tc[0] += off[0]; tc[1] += off[1];
      Mi = m;
      if ((d[M.face] & FACE_PATH) && w.path) {      // face=path: F x the line's own turn and scale, F the path's frame under the camera
        const Fp = path_frame(ci.R, w.path.from, w.path.to);
        Mi = mat3_int(Fp, m).map(x => Math.max(-32768, Math.min(32767, x)));
      }
    } else if (d[M.face] & 1) {
      // face=yaw (nfx_yaw_local): the model's turn in the yaw frame, its offsets in that frame, then the camera x that
      const W = yaw_frame_int(ci.R), Mo = mat3_int(W, m).map(clamp_s);
      const moved = [0, 1, 2].map(i => round4096(W[3 * i] * off[0] + W[3 * i + 1] * off[1] + W[3 * i + 2] * off[2]));
      Mi = cam_times(ci, Mo); tc = cam_point(ci, [place[0] + moved[0], place[1] + moved[1], place[2] + moved[2]]);
    } else {
      // the model to the world (its turn | place + offsets), then the camera x that
      Mi = cam_times(ci, m); tc = cam_point(ci, [place[0] + off[0], place[1] + off[1], place[2] + off[2]]);
    }
  }
  const Mc = Mi.map(x => x / 4096);
  const fade = Math.max(0, Math.min(255, d[M.fade]));
  return { Mc, tc, alpha: fade / 255, coloured: !!(flags & F_COLOUR), colour: [d[M.r] / 255, d[M.g] / 255, d[M.b] / 255],
           u: Math.max(0, Math.min(255, d[M.u])) / 256, v: Math.max(0, Math.min(255, d[M.v])) / 256, row: d[M.palette] };
}

// ---- (0.6.0) the pictures between two steps, 30 and 60 fps, with effect_follow on (the DLL's default): native_follow_from / native_follow_blend / native_follow_context / native_follow_colour.
// Each model line of the next step's page is mixed k/n of the way from the pose of the line it goes on from (nfx_follow_pairs: the item's `before` / `wrap`) at the page of the last real
// call, worked out with THIS picture's camera, to its own pose; whole numbers toward zero (FFNx's interpolateValue). The item rows end with ..., before, wrap.
export const follow_mix = (a, b, k, n) => a + Math.trunc((b - a) * k / n);
const lerp_i = (a, b, from, to, f) => (to <= from || a === b ? a : a + Math.trunc((b - a) * (f - from) / (to - from)));
export const item_seen = (it, own) => !!((it[5] & F_COLOUR) || lerp_i(it[47], it[48], it[8], it[9], own) > 0);      // nfx_follow_seen (it[5] flags, it[47..48] fade, it[8..9] from, to)
export function follow_from(items, loop, it, i, was, f, own) {
  if (was < 0) return -1;
  const before = it[it.length - 2], wrap = it[it.length - 1];
  if (was === f) return i;
  if (loop && was === loop.b && f === loop.a) return wrap - 1;
  return was !== f - 1 ? -1 : own > it[8] ? i : Math.abs(before) - 1;
}
// the model draw `now` (row of the next page) mixed with the old line's draw `old` (its row on the last real call's page, or null): { mp (model_place result), how }
export function follow_place(items, loop, now, old_of, was, f, ctx, k, n) {
  const mp = model_place(now, ctx); if (!mp) return null;
  const i = now[M.item], it = items[i]; if (!it) return { mp, how: 0 };
  const j = follow_from(items, loop, it, i, was, f, now[4]);
  if (j < 0) return { mp, how: 0 };
  const old = old_of(j, now[M.pass]); if (!old) return { mp, how: 0 };
  const from = items[j], op = model_place(old, ctx); if (!op) return { mp, how: 0 };
  let how = 1; if (j !== i) how = !item_seen(from, old[4]) ? 2 : !item_seen(it, now[4]) ? 3 : 1;
  const Mi = mp.Mc.map(x => Math.round(x * 4096)), Mo = op.Mc.map(x => Math.round(x * 4096));
  const mixv = (a, b) => a.map((x, q) => follow_mix(x, b[q], k, n));
  let M4 = Mi, T = mp.tc;
  if (how === 1) { const turned = j !== i && it[it.length - 2] < 0; M4 = turned ? Mi : mixv(Mo, Mi); T = mixv(op.tc, mp.tc); }
  else if (how === 3) { M4 = Mo; T = op.tc; }
  const tw = v => (255 - Math.max(0, Math.min(255, v))) << 4, fo = tw(old[M.fade]), fn = tw(now[M.fade]);
  const fade = how === 0 ? now[M.fade] : 255 - Math.trunc(follow_mix(fo, fn, k, n) / 16);
  let u = mp.u * 256, v = mp.v * 256; const uo = op.u * 256, vo = op.v * 256;
  if (how === 1) { let u0 = uo, v0 = vo; if (j !== i) { if (Math.abs(u - u0) > 64) u0 = u; if (Math.abs(v - v0) > 64) v0 = v; } u = follow_mix(u0, u, k, n); v = follow_mix(v0, v, k, n); }
  else if (how === 3) { u = uo; v = vo; }
  const rgb_of = (d, it2) => (it2[5] & F_COLOUR) ? [d[M.r], d[M.g], d[M.b]] : [0, 0, 0];
  const rn = rgb_of(now, it), ro = rgb_of(old, from);
  const rgb = how === 3 ? ro : how === 1 ? rn.map((x, q) => follow_mix(ro[q], x, k, n)) : rn;
  const mixed = Object.assign({}, mp, { Mc: M4.map(x => x / 4096), tc: T, alpha: Math.max(0, Math.min(255, fade)) / 255, u: u / 256, v: v / 256,
                                        coloured: how ? (rgb[0] | rgb[1] | rgb[2]) !== 0 : mp.coloured, colour: how ? rgb.map(x => x / 255) : mp.colour });
  return { mp: mixed, how };
}

// FFNx's blend of a saved model draw toward this call's: prev + (now - prev) x w, on every number it saves
export function blend_model(prev, now, w) {
  if (!prev || !w) return now;
  const L = (a, b) => a + (b - a) * w;
  return Object.assign({}, now, { Mc: now.Mc.map((x, i) => L(prev.Mc[i], x)), tc: now.tc.map((x, i) => L(prev.tc[i], x)), alpha: L(prev.alpha, now.alpha),
                                  u: L(prev.u, now.u), v: L(prev.v, now.v), colour: now.colour.map((x, i) => L(prev.colour[i], x)) });
}
// (S1, S0 review 2 n2) FFNx blends a counted sprite's colour too (battle_animate_texture_spt, animations.cpp 980)
export function blend_sprite(prev, now, w) {
  if (!prev || !w) return now;
  const L = (a, b) => a + (b - a) * w;
  return Object.assign({}, now, { c: now.c.map((x, i) => L(prev.c[i], x)), A: now.A.map((x, i) => L(prev.A[i], x)), colour: now.colour.map((x, i) => L(prev.colour[i], x)) });
}

// (S1) an actor moved by an actors line: its place + d (battle units, the battle's axes), its turn + u (the game's
// 4096ths about X, Y (its facing) and Z; facing first, then X and Z about the world's axes: the readme's order)
export function moved_actor(a, d, u) {
  const pos = d ? [a.pos[0] + d[0], a.pos[1] + d[1], a.pos[2] + d[2]] : a.pos;
  const yaw = a.turn + (u ? u[1] * Math.PI * 2 / 4096 : 0), rx = u ? u[0] * Math.PI * 2 / 4096 : 0, rz = u ? u[2] * Math.PI * 2 / 4096 : 0;
  const c = Math.cos(yaw), s = Math.sin(yaw), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
  const tr = p => {
    let x = c * p[0] + s * p[2], y = p[1], z = -s * p[0] + c * p[2];
    [y, z] = [cx * y - sx * z, sx * y + cx * z];
    [x, y] = [cz * x - sz * y, sz * x + cz * y];
    return [pos[0] + x, pos[1] + y, pos[2] + z];
  };
  return Object.assign({}, a, { pos, tr, bones: a.local_bones ? a.local_bones.map(tr) : a.bones });
}
