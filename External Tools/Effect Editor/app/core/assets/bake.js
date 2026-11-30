// bake.js - (S4) the particle baker (S4_PLAN 4.4): emitter settings become ORDINARY sprite lines (no DLL emitter), in a
// marked block of the script; the text stays the source of truth. Integer seeded random (mulberry32: the same on both
// systems). Each particle is born in the birth window, lives life A-B frames, moves with its velocity, gravity and drag;
// its path is cut into `segments` straight pieces, each one line whose values are straight ramps FROM>TO (the readme:
// "Any value except bone, at and each may be FROM>TO").
//   bake(o) -> {ok, lines: [text], particles, problem?}
//   block_text(id, seed, lines, eol) ; find_block(text, id) -> {start, end (line indexes), body, sha} | null
//   budget(frames_of_lines, n) is the caller's (the wasm frame table): at most 128 sprite draws an update, 2,048 lines
export const BAKE_DEFAULTS = Object.freeze({ file: 0, count: 24, seed: 7, birth: [0, 6], life: [6, 12], at: 'target', bone: 1, shape: 'point', radius: 0,
  dir: [0, -1, 0], speed: [20, 40], spread: 45, gravity: 0, drag: 0, scale: [100, 40], scale_rand: 0, rot: [0, 0], colour: [[255, 255, 255], [0, 0, 0]],
  page: { mode: 'life', a: 0, b: 0 }, segments: 1, length: 30 });
export const DRAWS_MAX = 128, ITEMS_MAX = 2048;

export function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const I = x => Math.round(x);
export function bake(opts) {
  const o = Object.assign({}, BAKE_DEFAULTS, opts || {});
  const rnd = mulberry32(o.seed | 0);
  const r = (a, b) => a + (b - a) * rnd();
  if (!(o.count >= 1 && o.count <= 1000)) return { ok: false, problem: 'count 1-1000' };
  if (!(o.segments >= 1 && o.segments <= 4)) return { ok: false, problem: 'segments 1-4' };
  const arena = o.at === 'arena', lines = [], parts = [];
  const len = Math.max(1, Math.min(600, o.length | 0));
  for (let k = 0; k < o.count; k++) {
    const born = Math.floor(r(o.birth[0], o.birth[1] + 1)), life = Math.max(1, Math.floor(r(o.life[0], o.life[1] + 1)));
    // where it starts: the emitter's shape about the anchor (screen x/y + depth at an actor; world x/y/z in the arena)
    let p = [0, 0, 0];
    const ang = r(0, 2 * Math.PI);
    if (o.shape === 'disc') { const rr = o.radius * Math.sqrt(rnd()); p = [rr * Math.cos(ang), 0, rr * Math.sin(ang)]; }
    else if (o.shape === 'ring') p = [o.radius * Math.cos(ang), 0, o.radius * Math.sin(ang)];
    else if (o.shape === 'sphere') { const u = r(-1, 1), q = Math.sqrt(1 - u * u), rr = o.radius * Math.cbrt(rnd()); p = [rr * q * Math.cos(ang), rr * u, rr * q * Math.sin(ang)]; }
    // the velocity: the direction turned within the spread cone, a speed in the range
    const d = cone(o.dir, o.spread * Math.PI / 180, rnd), sp = r(o.speed[0], o.speed[1]);
    let v = [d[0] * sp, d[1] * sp, d[2] * sp];
    const path = [p.slice()];
    for (let f = 0; f < life; f++) { v = [v[0] * (1 - o.drag), v[1] * (1 - o.drag) + o.gravity, v[2] * (1 - o.drag)]; p = [p[0] + v[0], p[1] + v[1], p[2] + v[2]]; path.push(p.slice()); }
    const sk = 1 + (o.scale_rand ? r(-o.scale_rand, o.scale_rand) / 100 : 0);
    const page0 = o.page.mode === 'random' ? Math.floor(r(o.page.a, o.page.b + 1)) : o.page.a;
    parts.push({ born, life });
    for (let s = 0; s < o.segments; s++) {
      const a = Math.floor(s * life / o.segments), b = Math.floor((s + 1) * life / o.segments);
      const F0 = born + a, F1 = Math.min(len - 1, born + b - (s + 1 < o.segments ? 1 : 0));
      if (F0 > len - 1 || F1 < F0) continue;
      const ta = a / life, tb = Math.min(1, (F1 - born) / life);
      const P0 = path[a], P1 = path[Math.min(path.length - 1, F1 - born)];
      const sc0 = I(lerp(o.scale[0], o.scale[1], ta) * sk), sc1 = I(lerp(o.scale[0], o.scale[1], tb) * sk);
      const c0 = o.colour[0].map((x, i) => I(lerp(x, o.colour[1][i], ta))), c1 = o.colour[0].map((x, i) => I(lerp(x, o.colour[1][i], tb)));
      const rot0 = I(lerp(o.rot[0], o.rot[1], ta)), rot1 = I(lerp(o.rot[0], o.rot[1], tb));
      const w = [(F0 === F1 ? F0 : F0 + '-' + F1), 'sprite', o.file, 'at=' + o.at];
      if (!arena && o.at !== 'screen') w.push('bone=' + o.bone);
      const ramp = (k, A, B) => w.push(k + '=' + (A === B ? A : A + '>' + B));
      ramp('x', I(P0[0]), I(P1[0])); ramp('y', I(P0[1]), I(P1[1]));
      if (arena) ramp('z', I(P0[2]), I(P1[2])); else ramp('depth', I(P0[2]), I(P1[2]));
      ramp('scale', clampv(sc0, 0, 700), clampv(sc1, 0, 700));
      if (rot0 || rot1) ramp('rot', rot0, rot1);
      w.push('colour=' + (c0.join(',') === c1.join(',') ? c0.join(',') : c0.join(',') + '>' + c1.join(',')));
      if (o.page.mode === 'life') { const pa = I(lerp(o.page.a, o.page.b, ta)), pb = I(lerp(o.page.a, o.page.b, tb)); w.push('page=' + (pa === pb ? pa : pa + '>' + pb)); }
      else w.push('page=' + page0);
      lines.push(w.join(' '));
    }
  }
  return { ok: true, lines, particles: parts.length };
}
const lerp = (a, b, t) => a + (b - a) * t;
const clampv = (x, a, b) => Math.max(a, Math.min(b, x));
function cone(dir, spread, rnd) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1, d = [dir[0] / l, dir[1] / l, dir[2] / l];
  if (!spread) return d;
  const a = [Math.abs(d[0]) < 0.9 ? 1 : 0, Math.abs(d[0]) < 0.9 ? 0 : 1, 0];
  const u = norm(cross(d, a)), w = cross(d, u);
  const ct = 1 - rnd() * (1 - Math.cos(spread)), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = rnd() * 2 * Math.PI;
  return [d[0] * ct + (u[0] * Math.cos(ph) + w[0] * Math.sin(ph)) * st, d[1] * ct + (u[1] * Math.cos(ph) + w[1] * Math.sin(ph)) * st, d[2] * ct + (u[2] * Math.cos(ph) + w[2] * Math.sin(ph)) * st];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export { begin_line, end_line, block_lines, find_block, fnv } from '../../renderer/bakeblock.js';
