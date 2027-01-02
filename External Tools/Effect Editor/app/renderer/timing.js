// timing.js - 15 / 30 / 60 (S0_PLAN 3.5, READ FROM CODE: FFNx 1.24.3 battle_frame_multiplier, effect.cpp's saved draws).
// Pure: no DOM, no GL; the unit tests import it under node.
//   n = 1 at 15 (Original), 2 at 30, 4 at 60: FFNx calls every effect task n times per battle update.
//   Call 0 ADVANCES: the DLL plays frame u's sounds and hits and draws page u. Calls 1..n-1 draw page u + 1 with no
//   event. FFNx 1.24.3's InterpolationEffectDecorator (effect.cpp 136-157, effect.h 113-128, animations.cpp 770-792 and
//   965-982) keeps ONE draw index, textureCallIdx, for model draws (005d1ba4) and sprite draws (005d1ffb) together:
//   a model draw always takes the next index; a sprite draw takes one (and is saved or blended) only while
//   textureNumCalls, the count of the last advancing call, is 1. A saved draw and a later draw pair when they share
//   (call site, index): the DLL's sprites come from one call site and its models from another. So a model can take
//   an index where call 0 saved nothing (it jumps), and a line can blend into another line (FFNx's flaw, shown).
//   textureNumCalls is never initialised in FFNx: 0 is assumed before update 0 (GUESS).
//   The last update (u = length - 1) ends the effect on its advancing call: its in-between calls draw nothing.
export const RATES = { 15: 1, 30: 2, 60: 4 };
export const mult = rate => RATES[rate] || 1;

export function ticks(length, rate) { return length * mult(rate); }

// tick -> { u, k, n, ended }
export function at(tick, length, rate) {
  const n = mult(rate);
  const u = Math.floor(tick / n), k = tick - u * n;
  return { u, k, n, ended: u >= length || (k > 0 && u + 1 >= length) };
}

const live = d => !d[d[0] === 1 ? 28 : 39];              // the `cut` field (sxfx.js SPRITE_FIELDS / MODEL_FIELDS): cut by the budget (not drawn)

// textureNumCalls after the advancing call of each update u (FFNx's count of indexed draws in that call)
export function call0_counts(frames) {
  const out = []; let prev = 0;                         // uninitialised in FFNx: 0 assumed (GUESS)
  for (const f of frames) {
    const d = f.d.filter(live), s = d.filter(x => x[0] === 1).length;
    prev = (d.length - s) + (prev === 1 ? s : 0);
    out.push(prev);
  }
  return out;
}
const counts_cache = new WeakMap();
function counts(frames) { let c = counts_cache.get(frames); if (!c) { c = call0_counts(frames); counts_cache.set(frames, c); } return c; }

// what tick (u, k) shows: { sprites: [draw], models: [{now, prev, w}], sprite_blends: [{now, prev, w}], events, page }
export function view(frames, length, tick, rate, follow) {
  const s = at(tick, length, rate);
  const out = { u: s.u, k: s.k, n: s.n, ended: s.ended, sprites: [], models: [], events: null, page: -1, sprite_blends: [] };
  if (s.u >= length) return out;
  const f0 = frames[s.u];
  if (s.k === 0) {
    out.page = s.u;
    out.events = f0;
    for (const d of f0.d) if (live(d)) (d[0] === 1 ? out.sprites : out.models).push(d[0] === 1 ? d : { now: d, prev: null, w: 0 });
    return out;
  }
  if (s.u + 1 >= length) return out;                    // the effect ended on the last advancing call
  const f1 = frames[s.u + 1];
  out.page = s.u + 1;
  const w = s.k / s.n, tnc = counts(frames);
  // call 0 of update u: what FFNx saved, by (call site, index); sprites indexed only if update u-1 counted 1
  const before = s.u ? tnc[s.u - 1] : 0, saved = new Map();
  let i = 0;
  for (const d of f0.d) {
    if (!live(d)) continue;
    if (d[0] === 1) { if (before === 1) saved.set('S' + i++, d); } else saved.set('M' + i++, d);
  }
  // call k of update u draws page u + 1; sprites indexed only if call 0 of u counted 1
  i = 0;
  for (const d of f1.d) {
    if (!live(d)) continue;
    if (d[0] === 1) {
      out.sprites.push(d);
      if (tnc[s.u] === 1) { const p = saved.get('S' + i++); if (p) out.sprite_blends.push({ now: d, prev: p, w }); }
    } else {
      const p = saved.get('M' + i++) || null;
      // (0.6.0) effect_follow on (the DLL's default): the DLL mixes each model with the line it goes on from, not FFNx's draw of the same running number
      if (follow) out.models.push({ now: d, prev: null, w: 0, follow: { items: follow.items, loop: follow.loop, was: follow.map ? follow.map[s.u] : s.u, f: follow.map ? follow.map[s.u + 1] : s.u + 1, k: s.k, n: s.n, old_of: (j, t) => f0.d.find(x => x[0] === 4 && !x[39] && x[1] === j && x[3] === t) || null } });
      else out.models.push({ now: d, prev: p, w: p ? w : 0 });
    }
  }
  return out;
}

// the sound events from update u on, as {at (seconds from update u), frame, ev}
export function sounds_from(frames, u) {
  const out = [];
  for (let f = Math.max(0, u); f < frames.length; f++) for (const ev of frames[f].s || []) out.push({ at: (f - u) / 15, frame: f, ev });
  return out;
}
export function hits(frames) {
  const out = [];
  frames.forEach((fr, f) => { if (fr.h) out.push({ frame: f, mask: fr.h, end: false }); if (fr.e) out.push({ frame: f, mask: fr.e, end: true }); });
  return out;
}
