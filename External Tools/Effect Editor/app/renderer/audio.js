// audio.js - the sound player (S0_PLAN 6; S3c): Web Audio, each sound of a frame started at its frame's time on the
// AudioContext's clock (the master clock of playback). (S3c) The channels and cuts are the game's (soundmodel.js, READ
// FROM CODE: every channel cuts, kind 0x20 included; S0's "kind 0x20 is not cut" was wrong). The pan is the game's law
// on the preview's own camera: pan = x*128/320 of the masked actors' centre (the page gives pan_of(mask, frame)); FFNx's
// v = p*2/127 - 1 (0 when external_sfx_always_centered), equal power; the game's own route (no external sounds) by the
// exe's DirectSound table. The value is approximate (the preview's camera, not the game's), and labelled so.
import { plan_cuts, channel_of, ffnx_v, equal_power, dsound_gains } from './soundmodel.js';
export class Sounds {
  constructor() { this.ctx = null; this.buffers = new Map(); this.live = []; this.byChannel = new Map(); this.info = new Map(); }
  context() {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: 'interactive' });
    return this.ctx;
  }
  key(route, id) { return route + ':' + id; }
  // data from the worker: a game sound as 16-bit PCM, a handle's .ogg as bytes (Chromium decodes Vorbis)
  async add(route, id, data) {
    const k = this.key(route, id);
    if (this.buffers.has(k)) return this.info.get(k);
    const ctx = this.context();
    let buf;
    try {
      if (data.pcm) {
        const ch = data.channels, n = data.pcm.length / ch;
        buf = ctx.createBuffer(ch, Math.max(1, n), data.rate);
        for (let c = 0; c < ch; c++) { const o = buf.getChannelData(c); for (let i = 0; i < n; i++) o[i] = data.pcm[i * ch + c] / 32768; }
      } else if (data.ogg) {
        const bytes = data.ogg instanceof Uint8Array ? data.ogg : new Uint8Array(data.ogg);
        buf = await ctx.decodeAudioData(bytes.slice().buffer);
      } else throw new Error(data.problem || 'no sound data');
    } catch (e) {
      const inf = { decoded: false, problem: String(e && e.message || e) };
      this.info.set(k, inf);
      return inf;
    }
    this.buffers.set(k, buf);
    let peak = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; } }
    const inf = { decoded: true, seconds: buf.duration, rate: buf.sampleRate, channels: buf.numberOfChannels, peak };
    this.info.set(k, inf);
    return inf;
  }
  stop() {
    for (const s of this.live) { try { s.stop(); } catch (e) { /* already stopped */ } }
    this.live = []; this.byChannel.clear();
  }
  // how many scheduled sources are still sounding at audio time t (the hidden tail check)
  ringing(t) { return this.live.filter(s => s._end > t).length; }
  // pan value 0-127 for a sound's mask (bit t = actor t; the caster is actor 0, the targets 4..): GUESS
  static pan(mask) {
    const caster = mask & 0xf, targets = mask & ~0xf;
    return caster && !targets ? 32 : targets && !caster ? 96 : 64;
  }
  // schedule the events `list` (timing.sounds_from: {at, frame, ev}) from now + lead seconds. o: {pan_of(mask, frame) -> 0..127,
  // centred (FFNx always-centred), external (game sounds through FFNx), pan_table (the exe's DirectSound table), end (s)}
  schedule(list, sounds, lead, o) {
    const opt = o || {};
    const ctx = this.context();
    const t0 = ctx.currentTime + (lead || 0.03);
    if (this.muted && !this._mute) { this._mute = ctx.createGain(); this._mute.gain.value = 0; this._mute.connect(ctx.destination); }
    const out = this.muted ? this._mute : ctx.destination;
    const evs = [];
    for (const x of list) {
      const [item, line, mask, route, id, kind] = x.ev;
      const buf = this.buffers.get(this.key(route, id));
      const meta = sounds.find(s => s.route === route && s.id === id) || {};
      evs.push({ at: x.at, frame: x.frame, route, id, kind, line, mask, channel: meta.channel, big: meta.big, looped: meta.looped, dur: buf ? buf.duration : 0, buf });
    }
    const plan = plan_cuts(evs, opt.end);
    this.last_plan = [];
    for (const p of plan) {
      const e = p.ev;
      const pan = opt.pan_of ? opt.pan_of(e.mask, e.frame) : Sounds.pan(e.mask);
      const ffnx = e.route === 2 || opt.external;
      const v = ffnx ? ffnx_v(pan, opt.centred) : null;
      const gains = ffnx ? equal_power(v) : dsound_gains(opt.pan_table, pan);
      this.last_plan.push({ line: e.line, frame: e.frame, route: e.route, id: e.id, channel: p.channel, start: p.start, end: p.end, cut_by: p.cut_by, skipped: p.skipped, capped: !!p.capped, pan, v, gains, dur: e.dur, decoded: !!e.buf });
      if (!e.buf || p.skipped) continue;
      const when = t0 + p.start;
      const src = ctx.createBufferSource(); src.buffer = e.buf;
      if (p.loops) src.loop = true;
      // a mono source: one gain per side (the law's L/R); a stereo source: each side its own gain (a splitter, not the
      // StereoPanner, whose stereo law differs)
      const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2), gl = ctx.createGain(), gr = ctx.createGain();
      gl.gain.value = gains[0]; gr.gain.value = gains[1];
      if (e.buf.numberOfChannels === 1) { src.connect(gl); src.connect(gr); }
      else { src.connect(split); split.connect(gl, 0); split.connect(gr, 1); }
      gl.connect(merge, 0, 0); gr.connect(merge, 0, 1); merge.connect(out);
      src.start(when);
      src._end = when + (p.end !== null ? p.end - p.start : e.buf.duration);
      if (p.end !== null) { try { src.stop(t0 + p.end); } catch (x) { /* ended */ } }
      this.byChannel.set(p.channel, src);
      this.live.push(src);
    }
    return t0;
  }
}
