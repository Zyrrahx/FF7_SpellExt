// soundsui.js (S3c) - the Sounds tab (S3_PLAN 5, 6, 7): the project's clips (import, game sounds, remove, rename), the
// waveform and the edit controls, Play (the ENCODED .ogg: what FFNx will play), attach at the playhead, the game sounds
// browser, the route banners. The page never names a path: Import... is main's dialog; a non-WAV file comes back as bytes
// for Chromium's decoder (an OfflineAudioContext at 44,100 Hz), its PCM goes to the worker once.
import { Wave } from './wave.js';
import { pan_of_x } from './soundmodel.js';
import * as P from './placement.js';
export function make_sounds_ui(X) {
  const { st, $, inv, esc, status } = X;
  const S = { sel: null, views: new Map(), renders: new Map(), pending: [], problems: [], route: null, games: null, wave: null, playing: null, loop: false, timer: null };
  const clips = () => (st.project && st.project.meta.sounds) || [];
  const clip = id => clips().find(c => c.id === id) || null;
  const pnum = id => { const p = S.pending.find(x => x.id === id); return p ? p.number : null; };
  // ---- the pending overlay: the clips as provisional [sound N] handles; the scripts read with them
  async function sync() {
    const r = await inv('sound.pending', { clips: clips() });
    const old = new Set(S.pending.map(p => p.number));
    S.pending = r.ok ? r.ok.list : []; S.problems = r.ok ? r.ok.problems : [r.refused];
    for (const n of new Set([...old, ...S.pending.map(p => p.number)])) X.forget(2, n);
    await X.after_edit(true);
    draw();
  }
  async function view_of(c) {
    if (!c) return null;
    if (!S.views.has(c.source.sha256)) { const v = await inv('sound.view', { sha256: c.source.sha256 }); S.views.set(c.source.sha256, v.ok || null); }
    return S.views.get(c.source.sha256);
  }
  async function render(c) {
    const r = await inv('sound.render', { clip: c, serial: pnum(c.id) || 54845 });
    if (!r.ok) { status('the clip did not render: ' + r.refused, true); return null; }
    // the encoded file's own peak (Vorbis overshoots a little): Chromium decodes it once per render
    if (r.ok.ogg) { try { const oc = new OfflineAudioContext(r.ok.channels, Math.max(1, r.ok.frames), r.ok.rate), b = await oc.decodeAudioData(r.ok.ogg.slice().buffer); let pk = 0; for (let k = 0; k < b.numberOfChannels; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); } r.ok.decoded_peak = pk; } catch (e) { r.ok.decoded_peak = null; } }
    S.renders.set(c.id, r.ok);
    c.rendered = r.ok.ogg ? { sha256: r.ok.sha256, bytes: r.ok.bytes, frames: r.ok.frames } : null;
    return r.ok;
  }
  async function select(id) {
    S.sel = id; const c = clip(id);
    const v = await view_of(c), r = c ? await render(c) : null;
    if (!S.wave) S.wave = new Wave($('#wave'), e => changed('trim'));
    const cv = $('#wave'); cv.width = Math.max(300, cv.clientWidth || 560);
    S.wave.set(v, r && r.peaks ? r : null, c ? c.edit : null);
    draw();
  }
  async function changed(what) {
    const c = clip(S.sel); if (!c) return;
    X.dirty(); X.forget(2, pnum(c.id));
    const r = await render(c);
    S.wave.set(await view_of(c), r && r.peaks ? r : null, c.edit);
    if (what === 'channel' || what === 'handle') await sync(); else { await X.after_edit(true); draw(); }
  }
  function add_clip(info, from) {
    const p = st.project;
    if (!p) { status('New project from an installed effect first: clips belong to a project', true); return null; }
    const base = String(from || 'clip').replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '').slice(0, 14) || 'clip';
    let id = base, k = 2; while (clip(id)) id = base + '_' + k++;
    const pre = String(p.meta.prefix || 'xfx').toLowerCase();
    let h = (pre + '_' + id).slice(0, 23); if (!/^[a-z_]/.test(h)) h = 'x' + h.slice(0, 22);
    const c = { id, handle: h, number: 'auto', channel: 4,
                source: { file: 'sounds/' + id + '.src.wav', sha256: info.sha256, from: info.from || from, from_sha256: info.from_sha256 || null, decoder: info.decoder, frames: info.frames, channels: info.channels, rate: 44100 },
                edit: { in: 0, out: info.frames, fade_in: { len: 0, curve: 'lin' }, fade_out: { len: 0, curve: 'sin' }, gain_db: 0, normalize_db: null, channels: 'mono', rate: 44100, pad_end: 256 },
                vorbis: { quality: 0.5 }, rendered: null };
    p.meta.sounds = clips().concat([c]);
    S.views.set(info.sha256, { peaks: info.peaks, attack: info.attack, frames: info.frames, channels: info.channels });
    X.dirty();
    return c;
  }
  // Import...: main's dialog; WAV by our parser in the worker, anything else decoded here by Chromium at 44.1 kHz
  async function import_file() {
    const r = await inv('sound.import');
    if (r.refused) { status('not imported: ' + r.refused, true); return { ok: false, refused: r.refused }; }
    if (!r.ok) return { ok: false, refused: 'cancelled' };
    let info = r.ok;
    if (info.problem) { status('not imported: ' + info.problem, true); return { ok: false, refused: info.problem }; }
    if (info.decode) {
      let buf;
      try { const oc = new OfflineAudioContext(2, 44100, 44100); buf = await oc.decodeAudioData(info.bytes.slice().buffer); }
      catch (e) { status(info.from + ' cannot be read here (' + (e && e.message || e) + '): convert it to WAV', true); return { ok: false, refused: 'cannot be read here: convert it to WAV' }; }
      if (buf.duration > 60) { status(info.from + ': ' + buf.duration.toFixed(1) + ' s, at most 60 s', true); return { ok: false, refused: 'over 60 s' }; }
      const planar = []; for (let k = 0; k < Math.min(2, buf.numberOfChannels); k++) planar.push(buf.getChannelData(k).slice());
      const p = await inv('sound.import_pcm', { token: info.token, planar, rate: 44100, decoder: 'chromium ' + ((st.app && st.app.versions.chrome) || '') + ' (' + info.from.split('.').pop() + ')' });
      if (!p.ok) { status('not imported: ' + p.refused, true); return { ok: false, refused: p.refused }; }
      info = p.ok;
    }
    const c = add_clip(info, info.from);
    if (!c) return { ok: false, refused: 'no project' };
    await sync(); await select(c.id);
    status('imported ' + info.from + ' as the clip ' + c.id + ' (handle ' + c.handle + '; ' + info.decoder + '; ' + (info.frames / 44100).toFixed(3) + ' s)');
    return { ok: true, id: c.id, handle: c.handle, decoder: info.decoder, frames: info.frames };
  }
  async function import_game(id) {
    const r = await inv('sound.import_game', { id });
    if (!r.ok || r.ok.problem) { status('not copied: ' + (r.refused || r.ok.problem), true); return { ok: false }; }
    const c = add_clip(r.ok, 'game' + id);
    if (!c) return { ok: false };
    c.source.from = 'game sound ' + id;
    await sync(); await select(c.id);
    return { ok: true, id: c.id, handle: c.handle };
  }
  function remove() {
    const c = clip(S.sel); if (!c) return;
    const used = st.project.effects.some(e => new RegExp('\\bsound\\s+' + c.handle + '\\b', 'i').test(e.script.text()));
    if (used) { status('the clip ' + c.id + ' is used by a sound line (' + c.handle + '): take the line out first', true); return; }
    st.project.meta.sounds = clips().filter(x => x !== c); S.sel = null; X.dirty(); sync();
  }
  // a new handle name: the sound NAME tokens of every script of the project renamed (one undo step)
  function rename(name) {
    const c = clip(S.sel); if (!c) return { ok: false };
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,22}$/.test(name)) { status('a handle name is 1-23 letters, digits and _, not starting with a digit', true); return { ok: false }; }
    if (clips().some(x => x !== c && x.handle.toLowerCase() === name.toLowerCase())) { status('another clip has that name', true); return { ok: false }; }
    const old = c.handle, re = new RegExp('^(\\s*\\S+\\s+sound\\s+)' + old + '(?=\\s|$)', 'i');
    X.edit('rename ' + old + ' -> ' + name, x => { const sp = []; x.script.lines.forEach((l, i) => { if (re.test(l.body)) sp.push(...x.script.replace(i, l.body.replace(re, '$1' + name))); }); return sp; }, { now: true });
    c.handle = name; X.dirty(); changed('handle');
    return { ok: true };
  }
  // attach: a sound line naming the clip's handle at the playhead (Add line's sound, one undo step)
  async function attach(id) {
    const c = clip(id || S.sel); if (!c) return { ok: false, refused: 'no clip' };
    if (!pnum(c.id)) await sync();
    return X.add_line('sound', c.handle);
  }
  // Play: the encoded .ogg (what FFNx plays), the trimmed clip; Loop repeats it
  async function play() {
    stop_play();
    const c = clip(S.sel); if (!c) return { ok: false };
    const r = S.renders.get(c.id) || await render(c);
    if (!r || !r.ogg) return { ok: false };
    const ac = X.sounds().context();
    try { await ac.resume(); } catch (e) { /* no device */ }
    const buf = await ac.decodeAudioData(r.ogg.slice().buffer);
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = S.loop;
    src.connect(X.sounds().muted ? (X.sounds()._mute || ac.destination) : ac.destination); src.start();
    S.playing = src;
    return { ok: true, seconds: buf.duration, rate: buf.sampleRate, channels: buf.numberOfChannels };
  }
  function stop_play() { if (S.playing) { try { S.playing.stop(); } catch (e) { /* ended */ } S.playing = null; } }
  async function route() { const r = await inv('sound.route'); S.route = r.ok || null; draw(); return S.route; }
  // the preview's pan: the masked actors' centre (GUESS: the mean of their places, at half height) through the preview's
  // 4:3 camera onto a 320-wide screen; the formula is the game's, the camera the preview's (approximate)
  function pan_of(mask) {
    const acts = P.actors(st.party && !st.party.problem ? st.party : null, st.targets, true);
    let n = 0, x = 0, y = 0, z = 0;
    for (let t = 0; t < 10; t++) if ((mask >> t & 1) && acts[t]) { n++; x += acts[t].pos[0]; y -= acts[t].height / 2; z += acts[t].pos[2]; }
    if (!n) return 64;
    const cam = P.camera(st.view, 4 / 3), q = P.project(cam, P.to_cam(cam, [x / n, y / n, z / n]));
    return q ? pan_of_x((q[0] + 1) * 160) : 64;
  }
  // the timeline's bars: line -> {frames, cut, channel, loop, skipped} from the audio plan (or the clip lengths)
  function bars(plan, soundInfo) {
    const m = new Map();
    for (const p of plan || []) {
      const fr = Math.max(1, Math.round((p.dur || 0) * 15));
      const cut = p.end !== null && p.cut_by ? p.frame + Math.max(0, Math.round((p.end - p.start) * 15)) : null;
      if (!m.has(p.line)) m.set(p.line, { frames: fr, cut, channel: p.channel, loop: false, skipped: !!p.skipped, cut_by: p.cut_by });
    }
    return m;
  }
  function draw() {
    const el = $('#sclips'); if (!el) return;
    const rv = S.route;
    $('#sbanners').innerHTML = (rv ? rv.banners.map(b => '<div class="banner ' + b.level + '">' + esc(b.text) + '</div>').join('') + (rv.problems.length ? '<div class="banner note">' + esc(rv.problems.join('; ')) + '</div>' : '') +
                                (rv && rv.mods && rv.mods.length ? '<div class="banner note">read: ' + esc((rv.toml || 'no FFNx.toml') + '; 7th Heaven profile ' + (rv.profile || '-') + '; ' + rv.mods.length + ' active mods (' + rv.mods.filter(m => m.sfx.length).map(m => m.name).join(', ') + ' have sfx folders); the last in profile order wins (GUESS)') + '</div>' : '') : '<div class="banner note">open a SpellExtConfig to read the sound route</div>') +
                                S.problems.map(p => '<div class="banner red">' + esc(p) + '</div>').join('');
    const cs = clips();
    el.innerHTML = cs.length ? '<table class="clips"><tr><td>clip</td><td>handle</td><td>number</td><td>ch</td><td>length</td><td>route</td></tr>' + cs.map(c => {
      const n = pnum(c.id), len = c.edit ? (c.edit.out - c.edit.in) / 44100 : 0;
      return '<tr data-c="' + esc(c.id) + '"' + (c.id === S.sel ? ' class="on"' : '') + '><td>' + esc(c.id) + '</td><td>' + esc(c.handle) + '</td><td>' + (Number.isInteger(c.number) ? c.number : n ? 'pending ' + n : 'auto') + '</td><td>' + c.channel + '</td><td>' + len.toFixed(2) + ' s</td><td>' +
        (rv ? (rv.settings.external ? 'FFNx external' : '<span class="bad">SILENT (external off)</span>') + (rv.settings.centred ? ', centred' : '') : '-') + '</td></tr>';
    }).join('') + '</table>' : '<div class="banner note">No clips. Import... a sound (WAV, OGG, FLAC, MP3; Opus and AAC where this Chromium decodes them) or copy a game sound.</div>';
    el.querySelectorAll('tr[data-c]').forEach(tr => { tr.onclick = () => select(tr.dataset.c); });
    const c = clip(S.sel), r = c ? S.renders.get(c.id) : null;
    const e = c ? c.edit : null;
    $('#scontrols').innerHTML = !c ? '' :
      '<div class="frow sctl"><label>handle <input id="s-h" size="16" value="' + esc(c.handle) + '"></label><button id="s-hr">Rename</button>' +
      '<label>channel <select id="s-ch">' + [1, 2, 3, 4].map(k => '<option' + (k === c.channel ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label></div>' +
      '<div class="frow sctl"><label>in <input id="s-in" type="number" value="' + e.in + '"></label><label>out <input id="s-out" type="number" value="' + e.out + '"></label>' +
      '<label>fade in <input id="s-fi" type="number" value="' + e.fade_in.len + '"></label><select id="s-fic">' + ['lin', 'sin', 'exp'].map(k => '<option' + (k === e.fade_in.curve ? ' selected' : '') + '>' + k + '</option>').join('') + '</select>' +
      '<label>fade out <input id="s-fo" type="number" value="' + e.fade_out.len + '"></label><select id="s-foc">' + ['lin', 'sin', 'exp'].map(k => '<option' + (k === e.fade_out.curve ? ' selected' : '') + '>' + k + '</option>').join('') + '</select> (frames at 44.1 kHz)</div>' +
      '<div class="frow sctl"><label>gain dB <input id="s-g" type="number" step="0.5" value="' + e.gain_db + '"></label><label><input id="s-nz" type="checkbox"' + (e.normalize_db !== null ? ' checked' : '') + '> normalize to <input id="s-nzv" type="number" step="0.5" value="' + (e.normalize_db === null ? -1 : e.normalize_db) + '"> dB</label>' +
      '<label>channels <select id="s-cs">' + ['mono', 'left', 'right', 'stereo'].map(k => '<option' + (k === e.channels ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label>' +
      '<label>rate <select id="s-r"><option' + (e.rate === 44100 ? ' selected' : '') + '>44100</option><option' + (e.rate === 22050 ? ' selected' : '') + '>22050</option></select></label>' +
      '<label>quality <input id="s-q" type="number" step="0.1" min="0" max="1" value="' + c.vorbis.quality + '"></label></div>' +
      '<div class="frow"><button id="s-play">Play clip</button> <label><input id="s-loop" type="checkbox"' + (S.loop ? ' checked' : '') + '> loop</label> <button id="s-stop">Stop</button> <button id="s-att">Trim lead-in to the attack</button> <button id="s-attach">Attach at the playhead</button></div>' +
      '<div class="routes">' + (r ? (r.problem ? '<span class="bad">' + esc(r.problem) + '</span> ' : '') + 'Plays the encoded Ogg Vorbis file (what FFNx plays): ' + r.bytes + ' bytes, ' + r.frames + ' frames at ' + r.rate + ' Hz, ' + (r.channels === 1 ? 'mono' : 'stereo') + ', peak ' + (r.peak > 0 ? (20 * Math.log10(r.peak)).toFixed(2) : '-inf') + ' dBFS' + (r.decoded_peak ? ' (the decoded Vorbis file: ' + (20 * Math.log10(r.decoded_peak)).toFixed(2) + ' dBFS' + (r.decoded_peak > 1 ? ' <span class="bad">over 0: it clips in game; normalize lower, e.g. -2 dB</span>' : '') + ')' : '') +
        (r.attack >= 0 ? '; the attack (-30 dB of the peak) is ' + (r.attack / r.rate * 1000).toFixed(0) + ' ms in: a line at frame F is heard at F + ' + (r.attack / r.rate * 15).toFixed(2) + ' frames' : '') : '') +
        (pnum(c.id) ? '<br>[sound ' + pnum(c.id) + '] (pending; written on install) -> ' + (S.route && !S.route.settings.external ? 'FFNx external, OFF: SILENT in game' : 'FFNx external') + ' -> base\\sfx\\' + pnum(c.id) + '.ogg, channel ' + c.channel : '') + '</div>';
    if (!c) return;
    const num = (id, f) => { $(id).onchange = () => { const v = Number($(id).value); if (Number.isFinite(v)) { f(v); changed('edit'); } }; };
    num('#s-in', v => { e.in = Math.max(0, Math.round(v)); }); num('#s-out', v => { e.out = Math.round(v); });
    num('#s-fi', v => { e.fade_in.len = Math.max(0, Math.round(v)); }); num('#s-fo', v => { e.fade_out.len = Math.max(0, Math.round(v)); });
    num('#s-g', v => { e.gain_db = v; }); num('#s-nzv', v => { if (e.normalize_db !== null) e.normalize_db = v; }); num('#s-q', v => { c.vorbis.quality = Math.max(0, Math.min(1, v)); });
    $('#s-nz').onchange = () => { e.normalize_db = $('#s-nz').checked ? Number($('#s-nzv').value) || -1 : null; changed('edit'); };
    $('#s-fic').onchange = () => { e.fade_in.curve = $('#s-fic').value; changed('edit'); }; $('#s-foc').onchange = () => { e.fade_out.curve = $('#s-foc').value; changed('edit'); };
    $('#s-cs').onchange = () => { e.channels = $('#s-cs').value; changed('edit'); }; $('#s-r').onchange = () => { e.rate = Number($('#s-r').value); changed('edit'); };
    $('#s-ch').onchange = () => { c.channel = Number($('#s-ch').value); changed('channel'); };
    $('#s-hr').onclick = () => rename($('#s-h').value.trim());
    $('#s-play').onclick = play; $('#s-stop').onclick = stop_play; $('#s-loop').onchange = () => { S.loop = $('#s-loop').checked; };
    $('#s-att').onclick = () => trim_attack();
    $('#s-attach').onclick = () => attach();
  }
  // "Trim lead-in to the attack" (DESIGN 6.1): the in point moved to the first sample over -30 dB of the peak
  async function trim_attack() {
    const c = clip(S.sel); if (!c) return { ok: false };
    const r = S.renders.get(c.id) || await render(c);
    if (!r || r.attack < 0) return { ok: false };
    const shift = Math.round(r.attack * 44100 / r.rate);
    c.edit.in = Math.min(c.edit.out - 64 - c.edit.fade_in.len - c.edit.fade_out.len, c.edit.in + shift);
    await changed('trim');
    return { ok: true, in: c.edit.in };
  }
  // the game sounds browser: the 750 records; click to hear, use in a new line, copy into the project
  async function games(filter) {
    if (!S.games) { const r = await inv('sound.games'); S.games = r.ok && !r.ok.problem ? r.ok.records : []; if (!r.ok || r.ok.problem) status((r.ok && r.ok.problem) || r.refused, true); }
    const f = String(filter || '').trim();
    const list = S.games.filter(g => !f || String(g.id).startsWith(f) || (f.startsWith('>') && g.seconds > Number(f.slice(1))));
    $('#sgame').hidden = false;
    $('#sgame').innerHTML = '<div class="frow"><input id="sg-f" placeholder="number, or >seconds" size="12" value="' + esc(f) + '"> <label><input id="sg-o" type="checkbox"> original audio.dat sounds</label> <button id="sg-x">Close</button></div><div class="gsl">' +
      list.map(g => '<div data-g="' + g.id + '" class="' + (g.empty ? 'e' : '') + '">' + String(g.id).padStart(3) + '  ' + (g.empty ? 'empty' : g.seconds.toFixed(2) + ' s ' + (g.channels === 2 ? 'stereo' : 'mono') + (g.looped ? ' loops' : '') + (g.big ? ' > 0x20000 (channel 6 for kind 0x20)' : '')) +
        (g.empty ? '' : '  <button data-p="' + g.id + '">hear</button> <button data-u="' + g.id + '">add line</button> <button data-c="' + g.id + '">copy into project</button>') + '</div>').join('') + '</div>';
    $('#sg-f').onchange = () => games($('#sg-f').value); $('#sg-x').onclick = () => { $('#sgame').hidden = true; };
    $('#sgame').querySelectorAll('button[data-p]').forEach(b => { b.onclick = () => X.hear_game(Number(b.dataset.p), $('#sg-o').checked); });
    $('#sgame').querySelectorAll('button[data-u]').forEach(b => { b.onclick = () => X.add_line('sound', Number(b.dataset.u)); });
    $('#sgame').querySelectorAll('button[data-c]').forEach(b => { b.onclick = () => import_game(Number(b.dataset.c)); });
    return { count: list.length };
  }
  return { S, sync, select, import_file, import_game, remove, rename, attach, play, stop_play, route, pan_of, bars, draw, trim_attack, games, clips, clip, pnum, changed };
}
