// soundmodel.js (S3c) - the game's channel and pan rules for the preview (S3_PLAN 2.3, 2.4; READ FROM CODE). Pure: the
// page's audio.js and the tests use it. This replaces S0's "kind 0x20 is not cut" (wrong: CODE 00745606).
//   channel_of: a handle plays on its own channel 1-4; a game sound of kind 0x28-0x2b on channel 1-4; kind 0x20 (the
//   default) goes to 00745606, which first stops channel 6, then plays on channel 1 when the record is at most 0x20000
//   bytes or looped, else on channel 6.
//   plan_cuts: each event's start and end (null: plays out) and what cut it: the next sound on its channel; a kind-0x20
//   sound stops channel 6; FFNx's quirk: the same id playing LOOPED on another channel 1-5 stops that channel and the new
//   one does not play; the same id looped on the same channel neither stops nor restarts. The effect's end stops nothing.
export const LOOP_CAP = 2;        // looped game sounds: the preview stops them at the effect's end + 2 s (said so)
export function channel_of(ev) {
  if (ev.route === 2) return ev.channel >= 1 && ev.channel <= 4 ? ev.channel : 4;
  if (ev.kind >= 0x28 && ev.kind <= 0x2b) return ev.kind - 0x27;
  return ev.big && !ev.looped ? 6 : 1;
}
// events: [{at (s), route, id, kind, channel (handles), big, looped, dur (s), line}] in time order
// -> [{ev, channel, start, end (s or null: to its own end), cut_by (line or null), skipped (why or null), loops}]
export function plan_cuts(events, effect_end) {
  const out = [], live = new Map();               // channel -> its last plan entry
  const sorted = events.map((ev, i) => ({ ev, i })).sort((a, b) => a.ev.at - b.ev.at || a.i - b.i);
  const stop = (ch, t, by) => { const p = live.get(ch); if (p && (p.end === null || p.end > t) && p.start + (p.loops ? Infinity : p.ev.dur) > t) { p.end = t; p.cut_by = by; } live.delete(ch); };
  for (const { ev } of sorted) {
    const ch = channel_of(ev), loops = ev.route === 1 && !!ev.looped;
    const e = { ev, channel: ch, start: ev.at, end: null, cut_by: null, skipped: null, loops };
    out.push(e);
    if (ev.route === 1 && !(ev.kind >= 0x28 && ev.kind <= 0x2b)) stop(6, ev.at, ev.line);      // 00745606 stops channel 6 first
    // FFNx: the same id looped on another channel 1-5 that is still sounding: that channel stops, this one does not play
    let quirk = false;
    for (const [c, p] of live) if (c !== ch && c <= 5 && p.loops && p.ev.route === ev.route && p.ev.id === ev.id && (p.end === null || p.end > ev.at)) { stop(c, ev.at, ev.line); quirk = true; }
    if (quirk) { e.skipped = 'the same sound loops on another channel: FFNx stops that channel and plays nothing'; e.end = ev.at; continue; }
    const p = live.get(ch);
    if (p && p.loops && p.ev.route === ev.route && p.ev.id === ev.id && (p.end === null || p.end > ev.at)) { e.skipped = 'the same looped sound plays on this channel: FFNx neither stops nor restarts it'; e.end = ev.at; continue; }
    stop(ch, ev.at, ev.line);
    live.set(ch, e);
  }
  for (const e of out) if (e.loops && e.end === null) { e.end = (effect_end || e.start) + LOOP_CAP; e.capped = true; }
  return out;
}
// pan (CODE FUN_005c00c5): the actors' centre projected onto a 320-wide screen, x held to 0..319, then x*128/320
export function pan_of_x(x) { const h = Math.max(0, Math.min(319, Math.floor(x))); return Math.floor(h * 128 / 320); }
// FFNx (sfx.cpp): v = p == 64 ? 0 : p*2/127 - 1 (64 = centre); always-centred: 0
export function ffnx_v(p, centred) { if (centred || p === 64) return 0; return p * 2 / 127 - 1; }
// SoLoud's equal-power law (GUESS from memory): [L, R]
export function equal_power(v) { const a = (v + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; }
// the game's own route: DirectSound pan from the exe's table (hundredths of a dB; < 0 attenuates the right, > 0 the left)
export function dsound_gains(table, p) {
  const v = table && table.length === 128 ? table[Math.max(0, Math.min(127, p | 0))] : 0;
  const att = Math.pow(10, -Math.abs(v) / 2000);
  return v < 0 ? [1, att] : [att, 1];
}
