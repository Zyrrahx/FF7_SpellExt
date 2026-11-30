// clips.js (S3) - the project's sound clips (S3_PLAN 3.2, 8, 10.2): validation of a clip entry of project.json
// sounds[], the handle name, the [sound N] sections an install (or the preview's pending overlay) writes, and the rule
// for names in base\sfx that take a number. Pure.
import { default_edit, edit_problem } from './render.js';
export const CLIP_ID = /^[A-Za-z0-9_-]{1,40}$/;
export const HANDLE = /^[A-Za-z_][A-Za-z0-9_]{0,22}$/;          // CODE: sound_file_parse, 1-23 of [A-Za-z0-9_], no leading digit
export const SOUND_SECTION_MIN = 53848, SOUND_SECTION_MAX = 58089;
export const QUALITY_DEFAULT = 0.5;

// the handle name a clip gets: the project prefix in lower case, _, the clip id (only [a-z0-9_]), cut to 23
export function handle_name(prefix, id) {
  const p = String(prefix || 'xfx').toLowerCase().replace(/[^a-z0-9_]/g, '');
  let h = (p + '_' + String(id).toLowerCase().replace(/[^a-z0-9_]/g, '_')).slice(0, 23);
  if (!/^[a-z_]/.test(h)) h = ('x' + h).slice(0, 23);
  return h;
}
export function new_clip(o) {
  return { id: o.id, handle: o.handle, number: 'auto', channel: o.channel || 4,
           source: { file: 'sounds/' + o.id + '.src.wav', sha256: o.sha256, from: o.from, from_sha256: o.from_sha256 || null, decoder: o.decoder, frames: o.frames, channels: o.channels, rate: 44100 },
           edit: Object.assign(default_edit(o.frames), o.channels === 2 ? {} : { channels: 'mono' }), vorbis: { quality: QUALITY_DEFAULT }, rendered: null };
}
// why a clip entry is not usable (null: it is)
export function clip_problem(c) {
  if (!c || typeof c !== 'object') return 'not a clip';
  if (!CLIP_ID.test(c.id || '')) return 'a clip id is 1-40 letters, digits, _ and -';
  if (!HANDLE.test(c.handle || '')) return c.id + ': a handle name is 1-23 letters, digits and _, not starting with a digit';
  if (![1, 2, 3, 4].includes(c.channel)) return c.id + ': the channel is 1-4';
  if (!(c.number === 'auto' || (Number.isInteger(c.number) && c.number >= SOUND_SECTION_MIN && c.number <= SOUND_SECTION_MAX))) return c.id + ': the number is auto or 53848-58089';
  if (!c.source || !/^sounds\/[A-Za-z0-9_-]{1,40}\.src\.wav$/.test(c.source.file || '') || !/^[0-9a-f]{64}$/.test(c.source.sha256 || '')) return c.id + ': no source file';
  if (!c.vorbis || typeof c.vorbis.quality !== 'number' || c.vorbis.quality < 0 || c.vorbis.quality > 1) return c.id + ': the Vorbis quality is 0.0-1.0';
  const w = edit_problem(c.edit, c.source.frames || Infinity, c.source.channels || 2);
  return w ? c.id + ': ' + w : null;
}
// the project's clips checked together: ids and handle names unique in any case
export function clips_problems(clips) {
  const out = [];
  const ids = new Set(), names = new Set();
  for (const c of clips || []) {
    const w = clip_problem(c); if (w) out.push(w);
    if (c && c.id) { if (ids.has(c.id.toLowerCase())) out.push('two clips are named ' + c.id); ids.add(c.id.toLowerCase()); }
    if (c && c.handle) { if (names.has(c.handle.toLowerCase())) out.push('two clips have the handle name ' + c.handle + ' (a name used twice silences both handles in game)'); names.add(c.handle.toLowerCase()); }
  }
  return out;
}
// the [sound N] sections (lines joined by \n): [{number, handle, channel}]
export function sound_sections(list) {
  const L = [];
  for (const s of list) { L.push('[sound ' + s.number + ']'); L.push('name    = ' + s.handle); L.push('channel = ' + s.channel); }
  return L.length ? L.join('\n') + '\n' : '';
}
// a name in base\sfx (or another mod's sfx folder) takes number N when, in any case, its stem is N or ends with _N
// (FFNx's layered names battle_char_XX_N / battle_enemy_XXXX_N), whatever its extension
export function sfx_number_of(name) {
  const m = /^(?:.*_)?(\d+)(?:\..*)?$/.exec(String(name));
  return m ? Number(m[1]) : null;
}
export function sfx_clash(names, n) { return (names || []).filter(x => sfx_number_of(x) === n); }
