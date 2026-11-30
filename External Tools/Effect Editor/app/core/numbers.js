// numbers.js - free numbers, names and the prefix, from the TARGET (S2_PLAN 3). One pure module: the exporter and the
// installer both call it, and it says why each number is free (shown in the consent list and the report). The rules
// are deliberately wide: a price or AP of 3200 only moves the choice to 3201, while a dangling reference (a materia
// naming an undefined 3201) must never be taken over.
//   view: a targetview.js DiskView or Overlay; fx: the wasm's effects() of its Effects file; snd: its sounds()
import { sfx_number_of } from './sound/clips.js';
import * as G from './shared/grammar.js';
import { sections } from './effectsini.js';

export const EFFECT_FROM = 0x600, EFFECT_TO = 0xffff, EFFECT_SECTIONS_MAX = 1024;      // CODE EFFECT_COPY_MAX 12731
export const SPELL_FROM = 3200, SPELL_TO = 65534;                                       // CODE 249-250
export const SOUND_FROM = 54845;                                                        // 54841-54844: Telluric Fury's
export const SOUND_RUNS = Object.freeze([[56780, 57181], [54841, 55228], [54376, 54484], [53900, 54005], [57742, 57841], [57256, 57349]]);   // the readme's usable runs
export const SOUND_RESERVED = Object.freeze([[56780, 56999], [54841, 54844]]);          // FF8 port; Telluric Fury
const TOKEN = /0x[0-9a-f]+|\d+/gi;

function key_lines(text) {
  const out = [];
  for (const l of G.lines(text || '')) {
    const b = text.slice(l.start, l.stop), stop = G.comment_stop(b, 0, b.length), [s, e] = G.trim(b, 0, stop);
    if (s === e || b[s] === '[') continue;
    const [ks, ke, vs, ve, eq] = G.split_key(b, s, e);
    if (!eq) continue;
    out.push({ line: l.number, key: b.slice(ks, ke).toLowerCase(), value: b.slice(vs, ve) });
  }
  return out;
}
const numbers_in = v => { const out = []; for (const m of String(v).matchAll(TOKEN)) { const n = /^0x/i.test(m[0]) ? parseInt(m[0], 16) : parseInt(m[0], 10); if (Number.isFinite(n)) out.push(n); } return out; };
const headers = text => { const out = []; for (const l of G.lines(text || '')) { const b = text.slice(l.start, l.stop); const m = /^\s*\[\s*(\d+|0x[0-9a-f]+)\s*\]/i.exec(b); if (m) out.push({ n: numbers_in(m[1])[0], line: l.number }); } return out; };
const latin = b => (b ? (Buffer.isBuffer(b) ? b.toString('latin1') : String(b)) : '');

// every manifest number of a kind ('effects' | 'spell' | 'sounds'): the editor's and the FF8 importer's
function manifest_numbers(view, kind) {
  const out = [];
  const add = (v, who) => { const n = typeof v === 'number' ? v : /^0x[0-9a-f]+$/i.test(String(v)) ? parseInt(v, 16) : /^\d+$/.test(String(v)) ? Number(v) : null; if (n !== null) out.push([n, who]); };
  for (const [m, who] of [[view.editor_manifest(), 'the editor\'s manifest'], [view.importer_manifest(), 'the FF8 importer\'s manifest']]) {
    if (!m || !m.installed || typeof m.installed !== 'object') continue;
    for (const [id, e] of Object.entries(m.installed)) {
      const nb = e && e.numbers;
      if (!nb) continue;
      const w = who + ' (' + id + ')';
      if (kind === 'effects' && nb.effects && typeof nb.effects === 'object') for (const [k, v] of Object.entries(nb.effects)) { add(k, w); add(v, w); }
      if (kind === 'spell') { if (Array.isArray(nb.spell)) nb.spell.forEach(v => add(v, w)); else if (nb.spell !== null && nb.spell !== undefined) add(nb.spell, w); }
      if (kind === 'sounds') { if (Array.isArray(nb.sounds)) nb.sounds.forEach(v => add(v, w)); else if (nb.sounds && typeof nb.sounds === 'object') for (const [k, v] of Object.entries(nb.sounds)) { add(k, w); add(v, w); } }
    }
  }
  return out;
}
// every file name either manifest lists (for the prefix rule)
function manifest_files(view) {
  const out = [];
  for (const m of [view.editor_manifest(), view.importer_manifest()]) {
    if (!m || !m.installed) continue;
    for (const e of Object.values(m.installed)) {
      for (const f of (e && e.files) || []) if (f && f.path) out.push(String(f.path).split(/[\\/]/).pop());
      for (const n of (e && e.script_names) || []) out.push(n + '.txt');
    }
  }
  return out;
}

// Map(number -> why) of the effects the target takes
export function effects_taken(view, fx) {
  const t = new Map();
  const put = (n, why) => { if (!t.has(n)) t.set(n, why); };
  for (const e of fx.effects) put(e.number, 'an [effect] section of FF7_SpellExt_Effects.ini (line ' + e.line + ')');
  const eff = latin(view.ini('FF7_SpellExt_Effects.ini'));
  for (const s of sections(eff)) if (s.what === 'effect' && s.number !== null) put(s.number, 'an [effect] header of FF7_SpellExt_Effects.ini (line ' + (s.index + 1) + ')');
  const scan = (name, text) => { for (const k of key_lines(text)) if (k.key.includes('animation') || k.key.includes('effect')) for (const n of numbers_in(k.value)) if (n >= 0x100) put(n, name + ' line ' + k.line + ' (' + k.key + ')'); };
  for (const [n, b] of view.inis()) scan(n, latin(b));
  for (const x of view.extra_inis()) scan(x.name, x.text);
  for (const [n, who] of manifest_numbers(view, 'effects')) put(n, who);
  return t;
}
export function spells_taken(view) {
  const t = new Map();
  const put = (n, why) => { if (!t.has(n)) t.set(n, why); };
  for (const f of ['FF7_SpellExt_Spells.ini', 'FF7_SpellExt_Spells_Test.ini', 'FF7_SpellExt_SpellNames.ini', 'FF7_SpellExt_SpellNames_NewThreat.ini']) {
    const name = view.ini_name(f);
    if (name) for (const h of headers(latin(view.ini(f)))) put(h.n, 'a section of ' + name + ' (line ' + h.line + ')');
  }
  const scan = (name, text) => { for (const k of key_lines(text)) if (k.key.includes('spell') || k.key.includes('mix')) for (const n of numbers_in(k.value)) if (n >= 3000 && n <= SPELL_TO) put(n, name + ' line ' + k.line + ' (' + k.key + ')'); };
  for (const [n, b] of view.inis()) scan(n, latin(b));
  for (const x of view.extra_inis()) scan(x.name, x.text);
  for (const [n, who] of manifest_numbers(view, 'spell')) put(n, who);
  return t;
}
export function sounds_taken(view, snd) {
  const t = new Map();
  const put = (n, why) => { if (!t.has(n)) t.set(n, why); };
  for (const s of (snd && snd.sounds) || []) put(s.id, 'a [sound] section of FF7_SpellExt_Effects.ini (line ' + s.line + ')');
  // (S3d) any name whose stem is N or ends _N, any case, any extension (FFNx's layered names battle_char_XX_N too)
  for (const n of view.sfx_names()) { const k = sfx_number_of(n); if (k !== null) put(k, 'base/sfx/' + n); }
  for (const [n, who] of manifest_numbers(view, 'sounds')) put(n, who);
  // (S3d) other active mods' sfx folders and their config.toml (route.js; read by the planner)
  if (view.other_sfx) for (const [n, who] of view.other_sfx()) put(n, who);
  return t;
}

// the first `count` free numbers from `from`, each with why it is free: [{n, why}]
function first_free(taken, from, to, count, also, ok) {
  const out = [];
  for (let n = from; n <= to && out.length < count; n++) {
    if (taken.has(n) || (also && also.has(n)) || (ok && !ok(n))) continue;
    out.push({ n, why: 'free: no section, reference or manifest of the target names it' });
  }
  return out;
}
export function free_effects(view, fx, count, also) {
  const taken = effects_taken(view, fx);
  const list = first_free(taken, EFFECT_FROM, EFFECT_TO, count || 1, also);
  return { list, taken, cap: fx.effects.length + (count || 1) > EFFECT_SECTIONS_MAX ? 'the effects file would hold more than ' + EFFECT_SECTIONS_MAX + ' sections (the DLL\'s limit)' : null };
}
export function free_spells(view, count, also) { const taken = spells_taken(view); return { list: first_free(taken, SPELL_FROM, SPELL_TO, count || 1, also), taken }; }
// usable: (S3d) the exe's own reading (sound/exe.js usable_sound_numbers) when the game folder is known, else SOUND_RUNS
export function sound_usable(n, usable) { return n >= SOUND_FROM && (usable ? usable.has(n) : SOUND_RUNS.some(([a, b]) => n >= a && n <= b)) && !SOUND_RESERVED.some(([a, b]) => n >= a && n <= b); }
export function free_sounds(view, snd, count, also, usable) { const taken = sounds_taken(view, snd); return { list: first_free(taken, SOUND_FROM, 58089, count || 1, also, n => sound_usable(n, usable)), taken }; }

// the names in use (lower case, no .txt): every effects\ file, every play =
export function names_in_use(view, fx) {
  const set = new Set(view.script_names().map(n => n.replace(/\.txt$/i, '').toLowerCase()));
  for (const e of fx.effects) if (e.play && e.name) set.add(e.name.toLowerCase());
  return set;
}
// why a prefix cannot be used (null: it can)
export function prefix_why(view, fx, prefix) {
  if (!/^[A-Za-z]{3}$/.test(prefix || '')) return 'the prefix is 3 letters';
  const l = prefix.toLowerCase();
  const starts = n => String(n).toLowerCase().startsWith(l);
  let hit = view.script_names().find(starts); if (hit) return 'a file in effects\\ begins with ' + prefix + ' (' + hit + ')';
  hit = fx.effects.find(e => e.play && starts(e.name)); if (hit) return 'a play = name begins with ' + prefix + ' (' + hit.name + ')';
  hit = view.magic_names().find(starts); if (hit) return 'a mod file begins with ' + prefix + ' (base/magic/' + hit + ')';
  // (S4) every magic folder of this mod, SpellExtConfig\files, the other active mods' magic folders (S4_PLAN 2.5, 8.2)
  if (view.mod_magic_names) { const m = view.mod_magic_names().find(x => starts(x.name)); if (m) return 'a mod file begins with ' + prefix + ' (' + m.folder + '\\' + m.name + ')'; }
  if (view.files_names) { hit = view.files_names().find(starts); if (hit) return 'a loose file in SpellExtConfig\\files begins with ' + prefix + ' (' + hit + ')'; }
  if (view.other_magic) { for (const [n, who] of view.other_magic()) if (starts(n)) return 'another active mod\'s magic file begins with ' + prefix + ' (' + who + ')'; }
  hit = view.lgp_names().find(starts); if (hit) return 'a file of the game\'s magic.lgp begins with ' + prefix + ' (' + hit + ')';
  hit = manifest_files(view).find(starts); if (hit) return 'a file a manifest lists begins with ' + prefix + ' (' + hit + ')';
  return null;
}
export function suggest_prefix(view, fx, source) {
  const letters = String(source || 'FX').toUpperCase().replace(/[^A-Z]/g, '') + 'FXQZ';
  const tries = ['X' + letters.slice(0, 2), 'X' + letters[0] + letters[2]];
  for (let a = 0; a < 26; a++) for (let b = 0; b < 26; b++) tries.push('X' + String.fromCharCode(65 + a) + String.fromCharCode(65 + b));
  for (const p of tries) if (!prefix_why(view, fx, p)) return p;
  return null;
}
// PREFIX_ + source cut to 31 (CODE play name 13158), unique in any case; suffix _2, _3 ...
export function script_name(view, fx, prefix, source, also) {
  const used = names_in_use(view, fx);
  for (const a of also || []) used.add(String(a).toLowerCase());
  const base = (prefix + '_' + source).slice(0, 31);
  let n = base, k = 2;
  while (used.has(n.toLowerCase())) { const tail = '_' + k++; n = base.slice(0, 31 - tail.length) + tail; }
  return n;
}

// (S4) why a new asset file name cannot be written (null: it can): equal in ANY case to a name in any place the game looks
// (S4_PLAN 2.5, 8.2): this mod's magic folders, SpellExtConfig\files\**, another active mod's magic folders and .iro
// entries, magic.lgp, SpellExtConfig\effects (every name), either manifest. A loose file of the same name would win
// for .S / .RSD and lose for .TEX / .P: a mixed, broken effect.
export function asset_name_why(view, name) {
  const l = String(name).toLowerCase(), eq = n => String(n).toLowerCase() === l;
  if (view.magic_names().some(eq)) return 'base\\magic holds ' + view.magic_names().find(eq) + ' (in some case)';
  if (view.mod_magic_names) { const m = view.mod_magic_names().find(x => eq(x.name)); if (m) return 'this mod\'s ' + m.folder + ' holds ' + m.name; }
  if (view.files_names) { const h = view.files_names().find(eq); if (h) return 'SpellExtConfig\\files holds ' + h + ' (the DLL serves it first for .S and .RSD)'; }
  if (view.other_magic) { const w = view.other_magic().get(String(name).toUpperCase()); if (w) return 'another active mod holds it (' + w + ')'; }
  if (view.lgp_names().some(eq)) return 'the game\'s magic.lgp holds ' + name;
  if (view.script_names().some(eq)) return 'SpellExtConfig\\effects holds ' + view.script_names().find(eq);
  const mf = manifest_files(view).find(eq); if (mf) return 'a manifest lists ' + mf;
  return null;
}
