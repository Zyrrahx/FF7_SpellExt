// What the DLL takes since the ports of this folder were first written (its readers of December 2026 and January 2027):
// the keys several files share, each as value -> null or the DLL's own words, and the custom statuses, whose names come
// from FF7_SpellExt_Statuses.ini. Names follow the C (custom_status_gear.inc, limit_breakers.inc, hp_percent.inc,
// one_of.inc, hit_by_hit.inc, limit_follow.inc, world_map_own.inc, ui_file.inc ...).
import { parse_number, word_is, next_word, hex_digit, parse_yes_no, trim } from '../grammar.js';
import * as gc from './gearcommon.js';

// ---- small readers on a whole value (already trimmed) ----
export const is = (v, word) => word_is(v, 0, v.length, word);
export const one_of_words = (v, list) => list.some(w => is(v, w));
// a number and nothing else, or null
export function num(v) {
  const [ok, p, n] = parse_number(v, 0, v.length);
  return ok && p === v.length ? n : null;
}
export const within = (v, low, high) => { const n = num(v); return n !== null && n >= low && n <= high; };
export function words(v) {
  const out = [];
  let p = 0;
  for (let w = next_word(v, p, v.length); w !== null; w = next_word(v, p, v.length)) {
    out.push(v.slice(w[0], w[1]));
    p = w[1];
  }
  return out;
}
export const strip = (v) => { const [a, b] = trim(v, 0, v.length); return v.slice(a, b); };

// ---- custom statuses ----
export const STATUSES_FILE = 'FF7_SpellExt_Statuses.ini';
let customs = new Set();
let statuses_there = false;
// at the start of each file's check: the statuses the check of this folder found
export function use_custom(shared) {
  customs = shared.get('custom_statuses') || new Set();
  statuses_there = shared.get('statuses_there') === true;
}
export const is_custom = (word) => customs.has(word.toLowerCase());
export function cs_unknown(word) {
  return 'unknown name in the list: ' + word.slice(0, 23) + ' is no status of the game, and it is not defined: ' +
    (statuses_there ? STATUSES_FILE + ' has no section of that name with a bit' : 'there is no ' + STATUSES_FILE);
}
// cs_names_out: the text with the custom names blanked (the game's list is then read as ever), and what was wrong
export function cs_names_out(s, value, end) {
  let text = s;
  let found = 0;
  let p = value;
  for (let w = next_word(s, p, end); w !== null; w = next_word(s, p, end)) {
    const word = s.slice(w[0], w[1]);
    if (is_custom(word)) {
      text = text.slice(0, w[0]) + ' '.repeat(word.length) + text.slice(w[1]);
      found += 1;
    } else if (gc.parse_flags(s, w[0], w[1], gc.STATUS_FLAGS, 0xffffffff) === null) {
      return { text, found, fault: cs_unknown(word) };
    }
    p = w[1];
  }
  return { text, found, fault: null };
}

// csg_key: `status` of a weapon (0), `status_defense` of an armour (1) or an accessory (2), `status` of a materia (3).
// undefined: no custom name and nothing wrong, the file's own rule reads it; else null or the fault.
export const CSG_MATERIA_GAME = "[0] to [95], the game's own materia, keep the game's statuses they have: a custom one (FF7_SpellExt_Statuses.ini) can be given besides, no other. Of this line only custom ones count";
export const CSG_WEAPON_ONE = "a weapon has one status of the game's at most: its name, its number from 0 to 255, or none; custom ones can stand beside it. The line is not read";
export const CSG_ARMOUR_ONE = "armour protects against one status of the game's: its name, or none; custom ones can stand beside it. The line is not read";
export const CSG_MATERIA_24 = 'status must be status names from the first 24 (death to berserk), custom ones, or none. The line is not read';
export function csg_key(kind, ident, v) {
  let custom = 0, game = 0, number = 0, names = 0, numbers = 0, none = 0;
  let why = null;
  for (const w of words(v)) {
    if (is_custom(w)) { custom += 1; continue; }
    const n = num(w);
    if (is(w, 'none')) none += 1;
    else if (n !== null) { numbers += 1; number = (number | n) >>> 0; }
    else {
      const m = gc.parse_flags(w, 0, w.length, gc.STATUS_FLAGS, 0xffffffff);
      if (m !== null) { names += 1; game = (game | m) >>> 0; }
      else if (why === null) why = cs_unknown(w) + '. The rest of the line counts';
    }
  }
  if (kind === 3 && ident < 96) return names || numbers ? CSG_MATERIA_GAME : why;
  if (!custom && why === null && (kind !== 0 || (!names && !none))) return undefined;
  if (kind === 0) return numbers + names > 1 || (game & (game - 1)) || number > 0xff ? CSG_WEAPON_ONE : why;
  game = (game | number) >>> 0;
  if (kind === 1 && (game & (game - 1))) return CSG_ARMOUR_ONE;
  if (kind === 3 && game > 0xffffff) return CSG_MATERIA_24;
  return why;
}

// ---- keys of the gear and materia files ----
export const BREAK_WRONG = 'break_limit takes hp, mp, stats, damage, attack, magic (separated by commas), or none. The line is not read';
export const BREAK_ALONE = 'break_limit = none stands alone. The line is not read';
export function break_limit(v) {
  const w = words(v);
  if (!w.length || !w.every(x => one_of_words(x, ['hp', 'mp', 'stats', 'damage', 'attack', 'magic', 'none']))) return BREAK_WRONG;
  return w.length > 1 && w.some(x => is(x, 'none')) ? BREAK_ALONE : null;
}

const PERCENT = [
  ['hp_percent', "50: the wearer's maximum HP rises by half of the base HP"],
  ['mp_percent', "50: the wearer's maximum MP rises by half of the base MP"],
  ['attack_percent', "20: the wearer's attack rises by a fifth"],
  ['magic_attack_percent', "20: the wearer's magic attack rises by a fifth"]];
function percent_number(w) {
  const minus = w[0] === '-';
  const n = num(minus ? w.slice(1) : w);
  return w.length <= 6 && n !== null && n <= (minus ? 90 : 1000);
}
export function percent(key, v, materia) {
  const [, what] = PERCENT.find(([k]) => k === key);
  if (is(v, 'none')) return null;
  const w = materia ? words(v) : [v];
  if (w.length && w.length <= (materia ? 20 : 1) && w.every(percent_number)) return null;
  return key + ' takes a whole number from -90 to 1000, without a % sign (' + what + '), or none' +
    (materia ? '; on a materia also up to 20 of them, one for each level' : '') + '. The line is not read';
}

const SORT_GROUPS = ['restore', 'cure', 'battle', 'greens', 'source', 'nut', 'manual', 'other', 'weapon', 'armour', 'accessory'];
export const SORT_BOTH = 'sort_type and sort_after both given: sort_after is used';
// `d.sort`: 0 none given yet, 1 sort_type, 2 sort_after
function sort_key(key, v, d, game_own) {
  if (game_own) return '[' + d.id + "] is one of the game's own things, which keep the game's order: sort_type / sort_after not read";
  const after = key === 'sort_after';
  const n = num(v);
  const good = after ? n !== null && (n <= 104 || (n >= 128 && n <= 319)) : one_of_words(v, SORT_GROUPS);
  const was = d.sort || 0;
  if (!good) {
    const tail = was ? 'the line is not read ([' + d.id + '] keeps what the line before gave)' : '[' + d.id + '] keeps its place by number';
    return after ? 'sort_after = ' + v.slice(0, 27) + ": give one of the game's numbers, 0 to 104 or 128 to 319 (items 0-104, weapons 128-255, armour 256-287, accessories 288-319): " + tail
      : 'sort_type = ' + v.slice(0, 27) + ' is not a group (restore cure battle greens source nut manual other weapon armour accessory): ' + tail;
  }
  if (!after && was === 2) return SORT_BOTH;
  d.sort = after ? 2 : 1;
  return after && was === 1 ? SORT_BOTH : null;
}

export const MODEL_FILE_WRONG = "model_file is the name of a file in a mod's battle folder: 1 to 8 letters, digits or _, without an extension; or none. The line is not read";
export const STANCE_WRONG = "stance is a name of 1 to 15 letters, digits or _ (a character's stance_scripts line names it), or none";
export const STANCE_FULL = 'the weapon file may name 12 stances: this is a 13th. The line is not read';

// The shared keys of the weapon (kind 0), armour (1), accessory (2), item (-1) and materia (3) files.
// undefined: not one of them.
export function gear_key(kind, d, key, v, game_own, shared) {
  key = key.toLowerCase();
  if ((kind === 0 || kind === 3) && key === 'status') return csg_key(kind, d.id, v);
  if ((kind === 1 || kind === 2) && key === 'status_defense') return csg_key(kind, d.id, v);
  if (kind !== 3 && (key === 'sort_type' || key === 'sort_after')) return sort_key(key, v, d, game_own);
  if (kind === -1) return key !== 'battle_mp' ? undefined : v.length <= 9 && within(v, 0, 9999) ? null : 'battle_mp: expected an amount from 0 to 9999';
  if (key === 'break_limit') return break_limit(v);
  if (PERCENT.some(([k]) => k === key)) return percent(key, v, kind === 3);
  if (kind !== 0) return undefined;
  if (key === 'model_file') return /^[A-Za-z0-9_]{1,8}$/.test(v) ? null : MODEL_FILE_WRONG;
  if (key === 'stance') {
    if (is(v, 'none')) return null;
    if (!/^[A-Za-z0-9_]{1,15}$/.test(v)) return STANCE_WRONG;
    if (!shared.has('stances')) shared.set('stances', new Set());
    const have = shared.get('stances');
    if (!have.has(v.toLowerCase()) && have.size >= 12) return STANCE_FULL;
    have.add(v.toLowerCase());
    return null;
  }
  return undefined;
}

// ---- keys of the spells file ----
export const HBH_NOT_USED = ': hit_elements, hit_strengths, status_hits and status_from of this spell are not used';
export const LIMIT_HAS_NONE = Object.freeze({
  banner: 'banner is a spell file key: a limit has none',
  battle_mp: 'battle_mp is a spell file key (the items file has its own): a limit has none',
  master: 'master is a key of the spells file and of the commands file',
  family: 'family is a spell file key: a limit has none',
  hits_on_every_target: 'hits_on_every_target is a key of the spells file and of the limits file',
  one_of: 'one_of is a key of the spells file only',
  special_effect: 'special_effect is a spell file key: a limit has none',
  hit_elements: 'hit_strengths, status_hits and status_from are keys of the spells file: a limit has none',
});
export const ONE_OF = Object.freeze({
  most: 'one_of takes 8 spells at most', form: 'one_of takes spells of this file, 3000 to 65534, each as ID or ID:WEIGHT',
  weight: 'a weight in one_of is a number from 1 to 100', none: 'one_of needs the numbers of one or more spells of this file',
  total: 'the weights in one_of are more than 256 together',
});
export const SPECIAL_FORM = 'special_effect must be two numbers, the command type and the number (0x20 0x90: Heartless Angel), or none';
export const SPECIAL_PAIR = 'special_effect: that pair is not one the DLL has checked (only 0x20 0x90, Heartless Angel, for now)';
function one_of(v) {
  let total = 0, count = 0;
  for (const w of words(v)) {
    if (count === 8) return ONE_OF.most;
    const [ok, p, id] = parse_number(w, 0, w.length);
    if (!ok || id < 3000 || id > 65534) return ONE_OF.form;
    let weight = 1;
    let at = p;
    if (w[at] === ':') {
      const [ok2, q, n] = parse_number(w, at + 1, w.length);
      if (!ok2 || n < 1 || n > 100) return ONE_OF.weight;
      weight = n;
      at = q;
    }
    if (at !== w.length) return ONE_OF.form;
    total += weight;
    count += 1;
  }
  return !count ? ONE_OF.none : total > 256 ? ONE_OF.total : null;
}
export const HIT_BY_HIT = Object.freeze({
  hit_elements: 'hit_elements is one element for each hit, separated by commas, at most 32 (none, holy)',
  hit_strengths: 'hit_strengths is one number from 0 to 255 for each hit, separated by commas, at most 32 (70, 230)',
  status_hits: 'status_hits is the numbers of the hits that carry the statuses, from 1 to 32 (1 3)',
  status_from: 'status_from must be one attack of the kernel, 0 to 0x7f (0x17 DeSpell)',
});
function hit_by_hit(key, v) {
  const bad = HIT_BY_HIT[key] + HBH_NOT_USED;
  if (key === 'status_from') return within(v, 0, 0x7f) ? null : bad;
  const pieces = v.split(',');
  if (pieces.some(x => !words(x).length)) return bad;
  if (key === 'status_hits') return pieces.every(x => words(x).every(w => within(w, 1, 32))) ? null : bad;
  if (pieces.length > 32) return bad;
  if (key === 'hit_elements') return pieces.every(x => gc.parse_flags(x, 0, x.length, gc.ELEMENT_FLAGS, 0xffff) !== null) ? null : bad;
  return pieces.every(x => words(x).length === 1 && within(words(x)[0], 0, 255)) ? null : bad;
}
// undefined: not one of them
export function spell_key(key, v, spell_file) {
  key = key.toLowerCase();
  const by_hit = Object.hasOwn(HIT_BY_HIT, key);
  if (!by_hit && !Object.hasOwn(LIMIT_HAS_NONE, key)) return undefined;
  if (!spell_file) return LIMIT_HAS_NONE[by_hit ? 'hit_elements' : key];
  if (by_hit) return hit_by_hit(key, v);
  switch (key) {
    case 'banner': return null;
    case 'battle_mp': return v.length <= 9 && within(v, 0, 9999) ? null : 'battle_mp must be a number from 0 to 9999';
    case 'master': return yes_no(v) ? null : 'master must be yes or no';
    case 'hits_on_every_target': return yes_no(v) ? null : 'hits_on_every_target must be yes or no';
    case 'family': return v.length >= 1 && v.length <= 23 ? null : 'family must be a name of 1 to 23 characters, or none';
    case 'one_of': return one_of(v);
    default: {
      if (is(v, 'none')) return null;
      const w = v.split(/[ \t]+/);
      if (w.length !== 2 || !w.every(x => x.length <= 4 && within(x, 0, 0xff))) return SPECIAL_FORM;
      return num(w[0]) === 0x20 && num(w[1]) === 0x90 ? null : SPECIAL_PAIR;
    }
  }
}
export const yes_no = (v) => parse_yes_no(v, 0, v.length) !== null;

// ---- effects file: the loop keys of a native effect ----
const LOOP_OFF = ': the loop is off (the effect plays as a cast only)';
export const LOOP_TWICE = 'this loop key is given twice in the section' + LOOP_OFF;
export const LOOP_TEXT = Object.freeze({
  loop: "loop is FIRST-LAST, the script's frames played again and again after the cast (0 <= FIRST < LAST <= 599)" + LOOP_OFF,
  loop_intro: "loop_intro is FIRST-LAST, the frames played once before the loop (from the length on, LAST the loop's FIRST - 1)" + LOOP_OFF,
  loop_outro: "loop_outro is FIRST-LAST, the frames played once when the loop is ended (FIRST the loop's LAST + 1)" + LOOP_OFF,
  loop_ends: "loop_ends is words: battle (always), ko, frog (the caster's shown KO or frog), stance (the caster left the idle it was cast in)" + LOOP_OFF,
  loop_hide: 'loop_hide is words: summon, limit, or none' + LOOP_OFF,
  loop_hide_alone: 'loop_hide is words: summon, limit, or none alone' + LOOP_OFF,
  loop_sound: "loop_sound is no (the loop's sounds on its first pass only) or yes (on every pass)" + LOOP_OFF,
  loop_at: "loop_at is held (the cast's targets' centre), arena (the world's origin) or actors (the middle of every actor)" + LOOP_OFF,
  loop_outside: 'loop_outside is show or hide (not drawn while the camera is outside the wall)' + LOOP_OFF,
  loop_map: 'loop_map is stay (over a map change) or fade (out with the old map)' + LOOP_OFF,
  loop_wall: "loop_wall is R1-R2, the wall's floor distance from the loop's anchor, least to most (1 <= R1 <= R2 <= 32767)" + LOOP_OFF,
  loop_for: 'loop_for is the frames the loop plays at most, 0 (no limit) to 32767' + LOOP_OFF,
  loop_glide: 'loop_glide is frames, 0 to 600' + LOOP_OFF,
  loop_wall_fade: 'loop_wall_fade is battle units, 0 (off) to 32767' + LOOP_OFF,
  loop_x: 'loop_x and loop_z are battle units, -32767 to 32767' + LOOP_OFF,
  loop_z: 'loop_x and loop_z are battle units, -32767 to 32767' + LOOP_OFF,
});
export const LOOP_SETTLE = Object.freeze({
  native: 'loop keys are for a native effect (play =): they are not used here',
  none: 'loop keys without loop = FIRST-LAST (the frames played again and again)' + LOOP_OFF,
  intro: "loop_intro must end on the frame before the loop's first (loop_intro = I-J with J = FIRST - 1)" + LOOP_OFF,
  outro: "loop_outro must begin on the frame after the loop's last (loop_outro = I-J with I = LAST + 1)" + LOOP_OFF,
  wall: "loop_wall_fade and loop_outside = hide need loop_wall = R1-R2 (the wall's band)" + LOOP_OFF,
  held: "(note) loop_glide, loop_x and loop_z move at=centre to loop_at's place: with loop_at = held they are not used",
});
function range(v) {
  const dash = v.indexOf('-');
  const a = dash < 0 ? null : num(v.slice(0, dash));
  const b = dash < 0 ? null : num(v.slice(dash + 1));
  return a === null || b === null || a > 0x7fff || b > 0x7fff || b < a ? null : [a, b];
}
// undefined: no loop key. `k`: the section's {line, bad, got: Map}
export function loop_key(k, key, v, line) {
  key = key.toLowerCase();
  if (key === 'loop_hide_alone' || !Object.hasOwn(LOOP_TEXT, key)) return undefined;
  if (!k.got.size) k.line = line;
  let why = null;
  let got = v;
  if (k.got.has(key)) why = LOOP_TWICE;
  else if (['loop', 'loop_intro', 'loop_outro', 'loop_wall'].includes(key)) {
    got = range(v);
    if (got === null || (key === 'loop_wall' ? got[0] < 1 : got[1] > 599) || (key === 'loop' && got[0] === got[1])) why = LOOP_TEXT[key];
  } else if (key === 'loop_ends' || key === 'loop_hide') {
    const w = words(v);
    const list = key === 'loop_ends' ? ['battle', 'ko', 'frog', 'stance'] : ['summon', 'limit', 'none'];
    if (!w.every(x => one_of_words(x, list))) why = LOOP_TEXT[key];
    else if (!w.length || (w.length > 1 && w.some(x => is(x, 'none')))) why = LOOP_TEXT[key === 'loop_ends' ? key : 'loop_hide_alone'];
  } else if (['loop_sound', 'loop_at', 'loop_outside', 'loop_map'].includes(key)) {
    const list = { loop_sound: ['no', 'yes'], loop_at: ['held', 'arena', 'actors'], loop_outside: ['show', 'hide'], loop_map: ['stay', 'fade'] }[key];
    if (!one_of_words(v, list)) why = LOOP_TEXT[key];
    got = v.toLowerCase();
  } else {
    const minus = v[0] === '-';
    const n = num(minus || v[0] === '+' ? v.slice(1) : v);
    got = n === null ? null : minus ? -n : n;
    const signed = key === 'loop_x' || key === 'loop_z';
    if (got === null || got < (signed ? -32767 : 0) || got > (key === 'loop_glide' ? 600 : 32767)) why = LOOP_TEXT[key];
  }
  k.got.set(key, got);
  if (why !== null) k.bad = true;
  return why;
}
export function loop_settle(k, native) {
  const g = k.got;
  if (!g.size || k.bad) return null;
  if (!native) return LOOP_SETTLE.native;
  if (!g.has('loop')) return LOOP_SETTLE.none;
  if (g.has('loop_intro') && g.get('loop_intro')[1] !== g.get('loop')[0] - 1) return LOOP_SETTLE.intro;
  if (g.has('loop_outro') && g.get('loop_outro')[0] !== g.get('loop')[1] + 1) return LOOP_SETTLE.outro;
  if ((g.get('loop_wall_fade') || g.get('loop_outside') === 'hide') && !g.has('loop_wall')) return LOOP_SETTLE.wall;
  if ((g.get('loop_at') || 'held') === 'held' && ['loop_glide', 'loop_x', 'loop_z'].some(x => g.has(x))) return LOOP_SETTLE.held;
  return null;
}

// ---- characters file ----
const STANCE_PAIR = "each pair is SS:II, a slot and an entry of the script file in hex (one or two digits each), like 14:4f";
const from_exe = (n) => (n >= 0x2e && n <= 0x32) || (n >= 0x34 && n <= 0x3b);
// `maps`: the names this character has lines for already (a Set)
export function stance_scripts(maps, v) {
  if (maps.size >= 4) return 'a character has 4 stance_scripts lines at most: this one is not read';
  const w = words(v);
  if (!w.length || !/^[A-Za-z0-9_]{1,15}$/.test(w[0])) return "stance_scripts is a stance's name (a weapon's stance = NAME), then SS:II pairs in hex: slot SS of the model plays entry II of its script file (00:4a 14:4f ...)";
  if (maps.has(w[0].toLowerCase())) return 'this character has a stance_scripts line for that stance already: this one is not read';
  const slots = new Set();
  for (const pair of w.slice(1)) {
    const m = /^([0-9a-fA-F]{1,2}):([0-9a-fA-F]{1,2})$/.exec(pair);
    if (!m) return STANCE_PAIR;
    const slot = parseInt(m[1], 16);
    const entry = parseInt(m[2], 16);
    if (slot >= 0x2e) {
      if (from_exe(slot)) return "slots 2e-32 and 34-3b are taken from the exe for every model (FUN_0041fba4): the file's are never played";
      if (slot === 0x33) return 'slot 33 is the game\'s "no reaction": it is never played';
      if (slot < 74) return "slots 3c-49 are the limits (3c-42), the game's follow-ups (43, 44) and this DLL's follow-up chain (45-49): a limit's script is given in the limits file";
      return 'the game plays slots 00-49 only, and a stance gives 00-2d';
    }
    if (from_exe(entry)) return "entries 2e-32 and 34-3b are the places of the exe's scripts: the game never plays the file's";
    if (slots.has(slot)) return 'the line gives one slot twice';
    slots.add(slot);
  }
  if (!slots.size) return "stance_scripts needs at least one SS:II pair after the stance's name";
  maps.add(w[0].toLowerCase());
  return null;
}
export function seat(v) {
  return is(v, 'none') || within(v, 12, 15) ? null : "seat must be 12, 13, 14 or 15 (the seat's character ID), or none";
}
// `flag`: characters.js's forget_flag_parse(text, start, end)
export function seat_when(v, flag) {
  if (is(v, 'none')) return null;
  const w = v.split(/[ \t]+/);
  if (w.length < 2) return 'seat_when: expected BANK:BYTE.BIT (such as 3:40.1) and then a seat, 13 to 15, or none';
  const why = flag(w[0], 0, w[0].length);
  if (why) return 'seat_when: the bit: ' + why;
  if (is(w[0], 'none')) return 'seat_when: a bit is needed before the seat (to clear the key write none alone)';
  if (w.length > 2 || !/^[0-9]{1,3}$/.test(w[1]) || +w[1] < 12 || +w[1] > 15) return "seat_when: the seat must be 13, 14 or 15 (a seat's character ID)";
  return +w[1] === 12 ? 'seat_when: seat 12 cannot be named: its record is the one the save file itself holds (name 13, 14 or 15)' : null;
}
export function world_model(v, when, flag) {
  if (is(v, 'none')) return null;
  const w = v.split(/[ \t]+/).filter(x => x);
  if (when) {
    if (!w.length) return "a skeleton's name is wanted (ABCD for ABCD.HRC), or none";
    const why = flag(w[0], 0, w[0].length);
    if (why) return why;
    if (is(w[0], 'none')) return 'world_model_when needs a save bit (BANK:BYTE.BIT, such as 3:62.0) before the name';
    w.shift();
  }
  for (let i = 0; i < w.length; i++) {
    if (i > 1 || w[i].length < 3 || w[i].length > 4) return "expected the three or four characters of a skeleton's name (ABCD for ABCD.HRC), then, if it has its own, those of its first movement";
    if (!/^[A-Za-z0-9]+$/.test(w[i])) return 'a name may only use letters and digits';
    if (i && !/[A-Qa-q]$/.test(w[i])) return "the first movement's name must end in a letter from A to Q (ten follow each other: ABEA to ABEJ)";
  }
  return w.length ? null : "a skeleton's name is wanted (ABCD for ABCD.HRC), or none";
}

// ---- limits file ----
export const FOLLOWED_BY = 'followed_by is who follows with what: character, level - position, as 27 1-1, 28 1-1 (at most four, each character once, not its own)';
export function followed_by(v, own, known) {
  const w = words(v);
  const seen = new Set();
  if (!w.length || w.length % 2 || w.length > 8) return FOLLOWED_BY;
  for (let i = 0; i < w.length; i += 2) {
    const id = num(w[i]);
    if (id === null || id === own || seen.has(id) || (known && !known(id)) || !/^[1-4]-[1-3]$/.test(w[i + 1])) return FOLLOWED_BY;
    seen.add(id);
  }
  return null;
}

// ---- game file: [list of values, or a number's range], the DLL's words ----
const ON_OFF = ['on', 'yes', 'off', 'no'];
export const GAME_KEYS = Object.freeze({
  log: { words: ON_OFF, fault: 'log must be on or off: on is used' },
  effect_follow: { words: ['on', 'off'], fault: 'effect_follow must be on or off: on is used' },
  effect_pose_memory: { low: 16, high: 512, mb: true, fault: 'effect_pose_memory is a whole number of megabytes, 16 to 512: 64 is used' },
  effect_warm: { words: ON_OFF, fault: 'effect_warm must be on or off: on is used' },
  battle_menu_vanilla: { words: ON_OFF, fault: 'battle_menu_vanilla must be on or off: on is used' },
  battle_menu_music: { words: ['auto', 'field'], low: 1, high: 98, fault: 'battle_menu_music must be auto, field or a music number 1 to 98: auto is used' },
  party_limits_for: { words: ['equipped', 'everyone'], fault: 'party_limits_for must be equipped or everyone: equipped is used' },
  equipment_break_max_damage: { words: ['off', 'no'], low: 10000, high: 9999999, fault: 'equipment_break_max_damage must be off or a number from 10000 to 9999999: off is used' },
  party_hit_limit: { words: ['off', 'no'], low: 10000, high: 99999, fault: 'party_hit_limit must be off or a number from 10000 to 99999: off is used' },
  equipment_break_max_hp: { words: ['off', 'no'], low: 10000, high: 99999, fault: 'equipment_break_max_hp must be off or a number from 10000 to 99999: off is used' },
  equipment_break_max_mp: { words: ['off', 'no'], low: 1000, high: 9999, fault: 'equipment_break_max_mp must be off or a number from 1000 to 9999: off is used' },
  equipment_break_max_stats: { words: ['off', 'no'], low: 256, high: 999, fault: 'equipment_break_max_stats must be off or a number from 256 to 999: off is used' },
  gameplay_tweaks_compat: { words: ON_OFF, fault: 'gameplay_tweaks_compat must be yes or no: yes is used' },
  field_limits: { words: ON_OFF, fault: 'field_limits must be on or off: off is used' },
  sfx_pan_fix: { words: ON_OFF, fault: 'sfx_pan_fix must be on or off: on is used' },
  warp_menu: { words: ON_OFF, fault: 'warp_menu must be on or off: on is used' },
});
// undefined: not one of them
export function game_key(key, v) {
  key = key.toLowerCase();
  const old = /^party_max_(hp|mp|stats|damage)$/.exec(key);
  if (old) return key + ' is called equipment_break_max_' + old[1] + ' now: write that name; the line is not read';
  if (!Object.hasOwn(GAME_KEYS, key)) return undefined;
  const k = GAME_KEYS[key];
  if (k.words && one_of_words(v, k.words)) return null;
  const text = k.mb ? v.replace(/[ \t]*mb$/i, '') : v;
  return k.low !== undefined && text.length <= 9 && within(text, k.low, k.high) ? null : k.fault;
}
