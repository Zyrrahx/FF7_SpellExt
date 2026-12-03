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

// the actors: 0 the caster, 4 + i the targets; each {pos, facing (radians about y), bones (world places), height}
export function actors(party, targets, extras) {
  const out = {};
  const place = (pos, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    const tr = p => [pos[0] + c * p[0] + s * p[2], pos[1] + p[1], pos[2] - s * p[0] + c * p[2]];
    const local = party && party.bones && party.bones.length ? party.bones.map(b => b.start) : [[0, -500, 0]];
    return { pos, turn, tr, bones: local.map(tr), local_bones: local, height: party && party.height ? party.height : 1000 };
  };
  out[0] = place([0, 0, CASTER_Z], 0);
  // (stage 7) targets 7-11 stand in a second line behind the first six (z - 900; a GUESS at a sensible look, as a DLL
  // scene lays them in depth); 1-6 targets are placed as before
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

export function bone_place(actor, bone, item, t, rnd) {
  if (bone === BONE_GROUND) return [actor.pos[0], 0, actor.pos[2]];
  let b = bone === BONE_RANDOM ? rnd.pick(item, t, actor.bones.length) : bone;
  if (b >= actor.bones.length) b = actor.bones.length - 1;
  if (b < 0) b = 0;
  return actor.bones[b];
}

// at=centre (FUN_005bfec9 GUESS): the targets' middle x, z; y their mean bone height (0 on the ground)
export function centre_place(acts, mask, bone, rnd, item) {
  let n = 0, x = 0, y = 0, z = 0, h = 0;
  for (let t = 0; t < 15; t++) if ((mask >> t & 1) && acts[t]) {
    const a = acts[t]; n++; x += a.pos[0]; z += a.pos[2]; h += a.height;
    if (bone !== BONE_GROUND) y += bone_place(a, bone < 0 ? 0 : bone, item, t, rnd)[1];
  }
  if (!n) return null;
  return { place: [x / n, bone === BONE_GROUND ? 0 : Math.trunc(y / n), z / n], height: Math.trunc(h / n) };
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
export const to_cam = (cam, p) => { const d = sub(p, cam.eye); return [cam.R[0][0] * d[0] + cam.R[0][1] * d[1] + cam.R[0][2] * d[2], cam.R[1][0] * d[0] + cam.R[1][1] * d[1] + cam.R[1][2] * d[2], cam.R[2][0] * d[0] + cam.R[2][1] * d[1] + cam.R[2][2] * d[2]]; };
const rot_cam = (cam, d) => [cam.R[0][0] * d[0] + cam.R[0][1] * d[1] + cam.R[0][2] * d[2], cam.R[1][0] * d[0] + cam.R[1][1] * d[1] + cam.R[1][2] * d[2], cam.R[2][0] * d[0] + cam.R[2][1] * d[1] + cam.R[2][2] * d[2]];

// the projection: camera space -> clip space (x right, y down on the screen; the PlayStation's H x / z)
export function projection(cam) {
  const half_w = 160 * (cam.aspect / (4 / 3)), half_h = 120;
  const sx = H / half_w, sy = -H / half_h, a = (FAR + NEAR) / (FAR - NEAR), b = -2 * FAR * NEAR / (FAR - NEAR);
  // column-major for GL: clip = (sx x, sy y, a z + b, z)
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, a, 1, 0, 0, b, 0]);
}
export function project(cam, pc) {
  if (pc[2] < NEAR) return null;
  const half_w = 160 * (cam.aspect / (4 / 3));
  return [(H * pc[0] / pc[2]) / half_w, (H * pc[1] / pc[2]) / 120];
}

// field indices of the frame table's draws (core/sxfx.js SPRITE_FIELDS / MODEL_FIELDS)
const S = { item: 1, pass: 3, bone: 6, flags: 8, page: 9, x: 10, y: 11, depth: 12, sx: 13, sy: 14, rot: 15, palette: 16, colour: 17, m: 19 };
const M = { item: 1, pass: 3, entry: 5, bone: 6, flags: 8, x: 9, y: 10, z: 11, fade: 18, r: 19, g: 20, b: 21, u: 22, v: 23, palette: 24, m: 25, shape: 34, face: 38 };
export const SPRITE = S, MODEL = M;

// a sprite draw -> { c (camera-space centre), A (2x2 camera-plane axes for the quad's local x, y), colour [r,g,b] 0..1, row }
export function sprite_place(d, ctx) {
  const t = d[S.pass], flags = d[S.flags];
  let c, depth = d[S.depth], A;
  const m = d.slice(S.m, S.m + 9);
  if (t === ctx_pass(ctx, 1)) {
    c = [d[S.x], d[S.y], d[S.depth]];
    A = [m[0] / 4096, m[1] / 4096, m[3] / 4096, m[4] / 4096];
  } else {
    let place;
    if (t === ctx_pass(ctx, 2)) { place = [d[S.x], d[S.y], d[S.depth]]; depth = 0; }
    else if (t === ctx_pass(ctx, 0)) { const cp = centre_place(ctx.actors, ctx.mask, d[S.bone], ctx.rnd, d[S.item]); if (!cp) return null; place = cp.place; if (flags & F_DEPTH_MODEL) depth = -cp.height; }
    else { const a = ctx.actors[t]; if (!a) return null; place = bone_place(a, d[S.bone], d[S.item], t, ctx.rnd); if (flags & F_DEPTH_MODEL) depth = -a.height; }
    c = to_cam(ctx.cam, place);
    c[2] += depth;
    if (flags & F_MATRIX) { A = [m[0] / 4096, m[1] / 4096, m[3] / 4096, m[4] / 4096]; if (t !== ctx_pass(ctx, 2)) { c[0] += d[S.x]; c[1] += d[S.y]; } }
    else { const k = d[S.sx] / 100; A = [k, 0, 0, k]; }
  }
  const w = d[S.colour] >>> 0;
  const ch = v => (v >= 0x80 ? 255 : v * 2) / 255;          // FUN_005d1ffb: a byte below 0x80 doubled, 0x80 and up 0xff
  return { c, A, colour: [ch(w & 0xff), ch(w >> 8 & 0xff), ch(w >> 16 & 0xff)], row: d[S.palette], page: d[S.page] };
}

// face=yaw's frame (nfx_yaw_frame, integer as the DLL): from the camera's rotation in shorts (4096 = 1)
function isqrt(v) { return Math.floor(Math.sqrt(v)); }
export function yaw_frame(R) {
  const cam = [R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]].map(x => Math.round(x * 4096));
  let e = cam[6], g = cam[8], n = isqrt(e * e + g * g), xa, xc, za, zc;
  if (n >= 1024) { za = Math.trunc(e * 4096 / n); zc = Math.trunc(g * 4096 / n); xa = zc; xc = -za; }
  else { e = cam[0]; g = cam[2]; n = isqrt(e * e + g * g); if (n >= 1024) { xa = Math.trunc(e * 4096 / n); xc = Math.trunc(g * 4096 / n); za = -xc; zc = xa; } else { xa = 4096; xc = 0; za = 0; zc = 4096; } }
  return [xa, 0, za, 0, 4096, 0, xc, 0, zc].map(x => x / 4096);
}
const mat3 = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c]); return o; };
const mat3v = (a, v) => [a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2]];

// a model draw -> { Mc (3x3 rows: model -> camera), tc (camera-space translation), alpha, coloured, colour, u, v, row }
export function model_place(d, ctx) {
  const t = d[M.pass], flags = d[M.flags];
  const m = d.slice(M.m, M.m + 9).map(x => x / 4096);
  const Rc = [].concat(ctx.cam.R[0], ctx.cam.R[1], ctx.cam.R[2]);
  let Mc, tc;
  const off = [d[M.x], d[M.y], d[M.z]];
  if (t === ctx_pass(ctx, 1)) { Mc = m; tc = off; }
  else {
    let place;
    if (t === ctx_pass(ctx, 2)) { place = off; off[0] = off[1] = off[2] = 0; }
    else if (t === ctx_pass(ctx, 0)) { const cp = centre_place(ctx.actors, ctx.mask, d[M.bone], ctx.rnd, d[M.item]); if (!cp) return null; place = cp.place; }
    else { const a = ctx.actors[t]; if (!a) return null; place = bone_place(a, d[M.bone], d[M.item], t, ctx.rnd); }
    if (flags & F_FACE) { Mc = m; tc = to_cam(ctx.cam, place); tc[2] += off[2]; tc[0] += off[0]; tc[1] += off[1]; }
    else if (d[M.face] & 1) { const W = yaw_frame(ctx.cam.R); Mc = mat3(Rc, mat3(W, m)); tc = to_cam(ctx.cam, add(place, mat3v(W, off))); }
    else { Mc = mat3(Rc, m); tc = to_cam(ctx.cam, add(place, off)); }
  }
  const fade = Math.max(0, Math.min(255, d[M.fade]));
  return { Mc, tc, alpha: fade / 255, coloured: !!(flags & F_COLOUR), colour: [d[M.r] / 255, d[M.g] / 255, d[M.b] / 255],
           u: Math.max(0, Math.min(255, d[M.u])) / 256, v: Math.max(0, Math.min(255, d[M.v])) / 256, row: d[M.palette] };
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
