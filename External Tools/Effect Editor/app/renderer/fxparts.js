// fxparts.js - the player's cast-wide parts (S1_PLAN 9): what the frame record's st, fl, bk, sh and ac say (the DLL's
// own functions, in the wasm), turned into what the picture does. Pure: no DOM, no GL (the unit tests and R16 run it).
//   - the one-frame lag: native_task_stage / native_task_actors write the stage, shake and actors values at the call for
//     frame f; the game draws the stage and builds the camera before the effect, so they show one frame later; the
//     fills are drawn by the call itself, on their own frame (spellext.c 70811-70835; the readme's "one frame after")
//   - the fills: the 16 the runtime draws (the record's `cut`), the added ones before the laid-over ones whatever the
//     order (the engine draws every set [1] quad before every set [5] quad: nfx_fill_at's comment)
//   - the shake: nfx_shake_world (spellext.c 16007-16021) ported, integer as the DLL
//   - morph sets: nfx_morph_fill ported (float32 steps, Math.fround)

// the frame whose st/sh/ac a picture of frame `page` shows (null: the game's own)
export function lagged(seq, page) { return page >= 1 && seq[page - 1] ? seq[page - 1] : null; }

export function stage_of(fr) {
  if (!fr || !fr.st) return null;
  const [hide_on, hide, dark_on, dark, r, g, b] = fr.st;
  if (!hide_on && !dark_on) return null;
  return { hide: hide_on ? hide : 0, hide_sky: hide_on && (hide & 4) !== 0, hide_floor: hide_on && (hide & 3) !== 0, dark: dark_on ? dark / 4096 : 0, tint: [r / 255, g / 255, b / 255] };
}
export function back_of(fr) { return fr && fr.bk && fr.bk[0] ? [fr.bk[1] / 255, fr.bk[2] / 255, fr.bk[3] / 255] : null; }
// the fills drawn at a frame: [{mode: 'add' | 'over', rgb: [0..1], a}] adds first, then overs; cut ones left out
export function fills_of(fr) {
  if (!fr || !fr.fl) return [];
  const add = [], over = [];
  for (const q of fr.fl) {
    if (q[9]) continue;
    const a = Math.min(255, q[2]);
    if (a > 0 && (q[3] > 0 || q[4] > 0 || q[5] > 0)) over.push({ mode: 'over', rgb: [q[3] / 255, q[4] / 255, q[5] / 255], a: a / 255, line: q[1] });
    else if (a > 0) over.push({ mode: 'over', rgb: [0, 0, 0], a: a / 255, line: q[1] });
    else add.push({ mode: 'add', rgb: [(q[6] & 255) / 255, (q[7] & 255) / 255, (q[8] & 255) / 255], a: 1, line: q[1] });
  }
  return add.concat(over);
}
export function shake_of(fr) { return fr && fr.sh && fr.sh[0] ? [fr.sh[1], fr.sh[2], fr.sh[3]] : null; }
export function actors_of(fr) {
  const out = {};
  if (!fr || !fr.ac) return out;
  for (const a of fr.ac) out[a[0]] = { hide: !!a[1], hide_target: !!a[2], look: !!a[3], amount: a[4] / 4096, tint: a[5] ? [a[6] / 255, a[7] / 255, a[8] / 255] : null,
                                       move: a[9] ? [a[12], a[13], a[14]] : null, turn: a[10] ? [a[15], a[16], a[17]] : null, move_target: !!a[11] };
  return out;
}

// nfx_shake_world: a jolt v in the screen's axes -> the world offset s = R^T v (R: 9 shorts, rows the screen's axes,
// 4096 = 1), each rounded to the nearest, v held to +-1024
export function shake_world(r, v) {
  const u = v.map(x => (x > 1024 ? 1024 : x < -1024 ? -1024 : x));
  const s = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const w = r[i] * u[0] + r[3 + i] * u[1] + r[6 + i] * u[2];
    const q = w >= 0 ? Math.trunc((w + 2048) / 4096) : -Math.trunc((-w + 2048) / 4096);
    s[i] = (q << 16) >> 16;                      // (short)
  }
  return s;
}
// the camera's rotation (rows X, Y, f of placement.camera) as the DLL's 9 shorts
export const cam_shorts = R => [R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]].map(x => Math.round(x * 4096));

// nfx_morph_fill: `count` positions from vertex `first` of the sets (Float32Array, S sets of V vertices x 3) at `value`
// (nfx_shape_value: 256 x set + 256ths): set value >> 8 blended (value & 255) / 256 toward the next (none past the last)
export function morph_fill(sets, verts, nsets, value, first, count) {
  let k = value >> 8, w = value & 255;
  if (k < 0) { k = 0; w = 0; }
  if (k >= nsets) { k = nsets - 1; w = 0; }
  if (k + 1 >= nsets) w = 0;
  const a = (k * verts + first) * 3, b = a + verts * 3, t = Math.fround(w * Math.fround(1 / 256));
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
    const x = sets[a + i];
    out[i] = w ? Math.fround(x + Math.fround(Math.fround(sets[b + i] - x) * t)) : x;
  }
  return out;
}

// nfx_lerp: a value at the item's frame f (from..to), straight from a to b, truncated toward zero (the ramp lanes)
export function lerp(a, b, from, to, f) {
  if (to <= from || a === b) return a;
  return a + Math.trunc((b - a) * (f - from) / (to - from));
}

// (0.6.0) skn_skin: the skeleton file's vertices (20 bytes each: x y z as floats, four bone numbers, four weights) posed by the bones' matrices (12 floats a bone,
// 3 rows of 4), float by float as the DLL's C does it. Returns Float32Array(3 * verts).
export function skin_fill(vert, verts, m) {
  const f = Math.fround, dv = new DataView(vert.buffer, vert.byteOffset, vert.byteLength), out = new Float32Array(3 * verts);
  for (let i = 0; i < verts; i++) {
    const o = 20 * i, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    const b0 = vert[o + 12], w0 = vert[o + 16];
    if (w0 === 255) {
      const a = 12 * b0;
      out[3 * i] = f(f(f(f(m[a] * x) + f(m[a + 1] * y)) + f(m[a + 2] * z)) + m[a + 3]);
      out[3 * i + 1] = f(f(f(f(m[a + 4] * x) + f(m[a + 5] * y)) + f(m[a + 6] * z)) + m[a + 7]);
      out[3 * i + 2] = f(f(f(f(m[a + 8] * x) + f(m[a + 9] * y)) + f(m[a + 10] * z)) + m[a + 11]);
      continue;
    }
    let s0 = 0, s1 = 0, s2 = 0;
    for (let k = 0; k < 4 && vert[o + 16 + k]; k++) {
      const w = f(vert[o + 16 + k] * f(1 / 255)), a = 12 * vert[o + 12 + k];
      s0 = f(s0 + f(w * f(f(f(f(m[a] * x) + f(m[a + 1] * y)) + f(m[a + 2] * z)) + m[a + 3])));
      s1 = f(s1 + f(w * f(f(f(f(m[a + 4] * x) + f(m[a + 5] * y)) + f(m[a + 6] * z)) + m[a + 7])));
      s2 = f(s2 + f(w * f(f(f(f(m[a + 8] * x) + f(m[a + 9] * y)) + f(m[a + 10] * z)) + m[a + 11])));
    }
    out[3 * i] = s0; out[3 * i + 1] = s1; out[3 * i + 2] = s2;
  }
  return out;
}
