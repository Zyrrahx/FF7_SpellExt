// features.js - does the installed DLL know each thing an install uses? (S2_PLAN 5). The DLL has no version resource
// (DATA), so its bytes are searched (read only, never loaded) for:
//   the fast path: every string literal of 16+ characters of the wasm cut (wasm/literals.json, made at build time by
//     build/literals.py from native/out/extracted.inc, C comments left out): all present = "the same readers";
//   per thing used: a witness sentence (a literal of the cut, or of spellext.c for the spell reader's), and the key's own
//     name as the fallback (a newer DLL may reword a sentence: then the install is allowed with an amber note).
// A missing witness of a thing USED refuses the install ("update the DLL"); no DLL found refuses (it cannot be checked).
import { row, KEYS, CMD_CTX } from '../renderer/doc/keys.js';
import { tokenize, kvs } from '../renderer/doc/tokens.js';

export const WITNESSES = Object.freeze({
  native: { what: 'native effects (play =, base =)', sentence: 'base is the effect the record holds while a native effect plays', word: 'play' },
  loop: { what: 'the loop keys', sentence: 'loop keys are for a native effect (play =)', word: 'loop_intro' },
  spell_effect: { what: 'a spell naming an effect 0x100 and up', sentence: 'no usable effect copy of that number in FF7_SpellExt_Effects.ini', word: 'animation_all', src: true },
  materia_any: { what: 'materia = any', sentence: 'materia must be any, none, or materia IDs from 0 to 254', word: 'materia', src: true },
  sound_handle: { what: '[sound N] sections (sound handles)', sentence: "a sound handle's number is 53848 to 58089 (where FFNx's one unchecked read of the game's sound table lands in read-only data); the log names the usable runs", word: 'channel' },
  sound_name: { what: 'sound lines naming a handle (sound NAME)', sentence: "sound NAME names a [sound N] handle of the effects file: none usable has this name (see the effects file's lines in the log)", word: 'sound' },
  log_start: { what: 'the try\'s log line', sentence: 'native effect %04lx: started for actor %d (', word: 'native effect', src: true },
});

// the DLL to read: <mod>\FF7_SpellExt.dll, else <game>\FF7_SpellExt.dll, else <game>\AF3DN.P (the stand-alone build)
export function dll_candidates(mod_dir, game) {
  const out = [];
  if (mod_dir) out.push([mod_dir, 'FF7_SpellExt.dll']);
  if (game) out.push([game, 'FF7_SpellExt.dll'], [game, 'AF3DN.P']);
  return out;
}

const has = (bytes, s) => bytes.indexOf(Buffer.from(s, 'latin1')) >= 0;

// the witnesses an install uses: [{id, what, sentence, word}] (scripts' line kinds and keys from keys.js, the loop keys,
// native effects, a test spell's)
export function used(fxs, spell, sounds) {
  const out = new Map();
  const add = (id, w) => { if (!out.has(id)) out.set(id, Object.assign({ id }, w)); };
  add('native', WITNESSES.native);
  for (const fx of fxs) {
    if (/^\s*loop/im.test(fx.section || '')) {
      add('loop', WITNESSES.loop);
      for (const m of String(fx.section).matchAll(/^\s*(loop[a-z_]*)\s*=/gim)) add('key:' + m[1].toLowerCase(), { what: 'the section key ' + m[1].toLowerCase(), sentence: null, word: m[1].toLowerCase() });
    }
    const lines = String(fx.script || '').split('\n');
    lines.forEach((raw, i) => {
      const t = tokenize(raw.replace(/\r$/, ''), i === 0);
      if (t.kind !== 'timeline' || !t.cmd) return;
      const cmd = t.cmd.toLowerCase();
      add('cmd:' + cmd, { what: 'the line kind ' + cmd, sentence: null, word: cmd });
      for (const kv of kvs(t)) {
        const r = row(cmd, kv.key);
        if (r && r.why) add('key:' + cmd + '.' + r.key, { what: cmd + ' ' + r.key + '=', sentence: r.why, word: r.key });
      }
    });
  }
  if (sounds && sounds.length) { add('sound_handle', WITNESSES.sound_handle); add('sound_name', WITNESSES.sound_name); }
  if (spell) { add('spell_effect', WITNESSES.spell_effect); add('materia_any', WITNESSES.materia_any); add('log_start', WITNESSES.log_start); }
  return [...out.values()];
}

// the verdict on a DLL's bytes: {readers: 'N of M', same, checks: [{id, what, state: ok|amber|missing, why}], refused: [..], notes: [..]}
export function detect(dll, literals, uses) {
  const lits = literals || [];
  const found = lits.filter(s => has(dll, s)).length;
  const same = lits.length > 0 && found === lits.length;
  const checks = [], refused = [], notes = [];
  for (const u of uses) {
    const sOk = u.sentence ? has(dll, u.sentence) : null;
    const wOk = u.word ? has(dll, u.word) : null;
    let state;
    if (sOk === true || (sOk === null && wOk !== false)) state = 'ok';
    else if (wOk) state = 'amber';
    else state = 'missing';
    checks.push({ id: u.id, what: u.what, state });
    if (state === 'missing') refused.push('this DLL does not know ' + u.what + ': it would refuse that section and its spells would play their base; update the DLL');
    if (state === 'amber') notes.push('the DLL has the name ' + u.word + ' but not the editor\'s sentence for ' + u.what + ' (a newer DLL may reword it): allowed');
  }
  return { readers: found + ' of ' + lits.length, same, checks, refused, notes };
}

// the Self-test's T10b witness (no DLL in the bundled sample): every literal of the cut, every witness sentence and
// name, every key's row sentence and name - what a DLL of these readers holds. Used ONLY by the Self-test.

export function witness_sample(literals) {
  const parts = (literals || []).slice();
  for (const w of Object.values(WITNESSES)) parts.push(w.sentence, w.word);
  for (const [cmd, rows] of Object.entries(KEYS)) { parts.push(cmd); for (const r of rows) { parts.push(r.key); if (r.why) parts.push(r.why); } }
  for (const c of Object.keys(CMD_CTX)) parts.push(c);
  parts.push('loop', 'loop_intro', 'loop_ends', 'loop_for', 'loop_hide', 'loop_sound', 'loop_at', 'loop_x', 'loop_z', 'loop_glide', 'loop_wall', 'loop_wall_fade', 'loop_outside');
  return Buffer.from('SXFX SELF-TEST WITNESS (not a DLL)\n' + parts.join('\n') + '\n', 'latin1');
}
