// FF7_SpellExt_Commands.ini: command_file_read (spellext.c) with its keys, and what command_resolve refuses afterwards.
// Not forecast (the loaded game decides): a physical command's handler list, its formula byte's routine, whether its
// script comes home after its turns, and a list entry's materia level or item that nothing gives.
import { lines, trim } from '../grammar.js';
import { register } from '../validate.js';
import { ELEMENT_FLAGS, STATUS_FLAGS, TARGET_FLAGS, parse_flags } from './gearcommon.js';
import { SPECIAL_FLAGS } from './spells.js';
import { is, one_of_words, num, words, within, yes_no } from './added.js';

export const FILE = 'FF7_SpellExt_Commands.ini';
const NOT = ': the command is not used';
const LEFT = ': that word is left out, the rest is kept';
const ENTRY = ': that entry is left out, the rest is kept';
const LINE = ': that line is left out, the rest is kept';
const PHYSICAL = ['turns', 'power', 'damage_formula', 'accuracy', 'impact_effect', 'impact_sound', 'camera_single', 'camera_multi', 'script',
  'script_all', 'like', 'element', 'status', 'status_mode', 'status_chance', 'special', 'flags'];
const KINDS = ['spell', 'physical', 'mix', 'item', 'list'];
const NUMBERS = Object.freeze({
  turns: [1, 4, "turns is 1 to 4 (the hit loop's turns: 2x-Cut has 2, 4x-Cut 4)"],
  power: [0, 255, "power is 0 to 255 (16 = Attack's; 0 = a hit with no damage)"],
  damage_formula: [0, 255, 'damage_formula is one byte, as in the spell file (0x11 = the physical formula)'],
  accuracy: [0, 255, 'accuracy is 0 to 255'],
  impact_effect: [0, 255, 'impact_effect is 0 to 255'],
  impact_sound: [0, 0x1ff, 'impact_sound is 0 to 0x1ff (the hit sound)'],
  camera_single: [0, 0xffff, "camera_single is 0 to 0xffff (0xffff = the weapon's camera)"],
  camera_multi: [0, 0xffff, "camera_multi is 0 to 0xffff (0xffff = the weapon's camera)"],
});
export const TEXT = Object.freeze({
  script: 'script is a weapon or Steal-family model script, 0x14-0x1c or 0x22-0x2d (cast, summon and item scripts key on other commands)',
  script_all: 'script_all is a model script 0x14-0x1c or 0x22-0x2d, but not 0x14, 0x22, 0x24, 0x26, 0x28, 0x2a or 0x2c (the game turns those into their several-target script itself)',
  kind: "kind is spell (the row casts a spell, the default), physical (a weapon attack made like one of the game's weapon commands), mix (two items from the Item list make one result), item (the battle's Item list under the command's own name) or list (its own list of spells, in the Magic list's window)",
  like: 'like is attack, mug, deathblow, morph, slash_all, 2x_cut, flash or 4x_cut (a physical command is made like a command whose handler list has the weapon set-up 0x0e)',
  element: "element is the spell file's element names (fire ice lightning earth poison gravity water wind holy restorative cut hit punch shoot shout hidden), a number or none",
  status: "status is the spell file's status names, a number or none",
  imprisoned: "status: imprisoned (bit 31) takes another path in the game's status set-up (FUN_005ca766): not for a command",
  special: "special is the spell file's special names, a number or none",
  flags: 'flags is steal, no_number, morph, no_reach, keep_camera or none (the whole set)',
  menu: "menu is target (OK opens the target cursor) or target_uncovered (Attack's cursor); an item command (kind = item) takes no menu line: its OK opens the Item list",
  spell: "spell and spell_all are a spell's ID: an extended spell of the spell file (3000 and up) or a kernel magic ID 0x00-0x35",
  target: "target is the spell file's target names (selectable enemy multiple toggle one_row short_range all_rows random) or a number 0 to 0xfe (0xff would aim at every living actor); a physical command also takes weapon (0xff: the weapon's own, as Attack)",
  w_form: 'w_form is yes (the command twice in one turn, two picks, as W-Magic and W-Item) or no' + NOT,
  master: 'master is yes (Master Command gives it too, when a command materia gives it: the default) or no: the line is not used',
  potency: "potency is 1 to 1000 (per cent of what each of the command's items does: 200 = twice as much)" + NOT,
  learned: 'learned_text is at most 60 characters: the default (Learned {command} "{spell}".) is used',
  hp_cost: "hp_cost is a per cent of the user's HP, 1% to 99%, written with its % (hp_cost = 10%)" + NOT,
  hp_cost_from: "hp_cost_from is max (the user's max HP, the default) or current (its HP when the action is set up)" + NOT,
  unknown: 'unknown key (a command takes name, description, menu, spell, spell_all, target and support; any kind also w_form; with kind = physical: like, script, script_all, turns, power, damage_formula, accuracy, element, status, status_mode, status_chance, special, flags, impact_effect, impact_sound, camera_single, camera_multi; with kind = mix: mix, mix_other, group, items, potency; with kind = item: items, potency; with kind = list: spells)',
  items_word: 'items: a word that is not an item number or a range of them (0x00-0x02: no space inside; at most six characters a number)' + LEFT,
  items_range: 'items: a weapon, armour or accessory number (128-447), a number that is no item (512-1023, 10000 and up), a range reaching one, or a range backwards: only items 0-127, 448-511 and 1024-9999 are listed' + LEFT,
  support_empty: 'support: an empty line (give the words: counter sneak_attack final_attack all quadra mega_all mp_turbo, or none): the line is ignored',
  support_word: 'support: a word that is not counter, sneak_attack, final_attack, all, quadra, mega_all, mp_turbo or none' + LEFT,
  spells_word: 'spells: a word that is not a spell ID (a kernel magic ID 0x00-0x35 or a spell of the spell file, 3000 and up; decimal or 0x hex)' + LEFT,
  spells_twice: 'spells: a spell listed twice: the second is left out, the rest is kept',
  spells_54: 'spells: more than 54 spells (one Magic window: 18 rows of 3): the rest is left out',
  mix_form: 'mix is SIDE + SIDE -> RESULT (each SIDE an item number, a group of this section or any; RESULT item N or spell N)' + LINE,
  mix_side: 'mix: a side is an item number (0-127, 448-511 or 1024-9999, decimal or 0x hex), a group name of this section or any; a range goes in a group' + LINE,
  mix_result: 'mix: the result is item N (an item 0-127, 448-511 or 1024-9999) or spell N (kernel magic 0x00-0x35 or a spell of the spell file, 3000 and up); a bare number is refused, as items and spells share numbers' + LINE,
  mix_same: 'mix: the same two items as an earlier mix line (either order): it could never match' + LINE,
  mix_group: 'mix: a group this section does not define (group = NAME: items), or one left out above' + LINE,
  other_twice: 'mix_other: a second line: it is left out, the first is kept',
  other_form: 'mix_other is item N or spell N (what any pair with no mix line gives: an item 0-127, 448-511 or 1024-9999, or kernel magic 0x00-0x35 or a spell of the spell file, 3000 and up; a bare number is refused, as items and spells share numbers)' + NOT,
  group_form: 'group is NAME: items (NAME a letter, then letters, digits or _, at most 15, not any; the items as the items key takes them): that line is left out, and the mix lines naming it',
  group_twice: 'group: this name is already a group of this section: this line is left out (the first is kept)',
  group_empty: 'group: no item number is left (the line is empty, or every word was left out): the group is left out, and the mix lines naming it',
});
const CONDITIONS = Object.freeze({
  materia: [1, 20, 'spells: a materia level is 1 to 20 (ID:N or ID:materia:N)' + ENTRY],
  level: [1, 99, 'spells: a character level is 1 to 99 (ID:level:N)' + ENTRY],
  enemy: [0, 0xffff, 'spells: enemy:ID names an attack ID, 0 to 0xffff' + ENTRY],
  item: [0, 0xffff, 'spells: item:ID names a new item of the items file (105-127, 448-511 or 1024-9999)' + ENTRY],
  event: [1, 255, 'spells: event:N names a lesson, 1 to 255' + ENTRY],
});
export const CONDITION_WORD = 'spells: a condition that is not N, materia:N, level:N, enemy:ID, item:ID or event:N (as 0x22:2 or 0x22:level:20): that entry is left out, the rest is kept';

const item_run = (n) => (n < 128 ? 1 : n >= 448 && n < 512 ? 2 : n >= 1024 && n < 10000 ? 3 : 0);
const new_item = (n) => (n >= 105 && n < 128) || (n >= 448 && n < 512) || (n >= 1024 && n < 10000);
const group_name = (v) => /^[A-Za-z][A-Za-z0-9_]{0,14}$/.test(v) && !is(v, 'any');
const flags = (v, table, limit) => parse_flags(v, 0, v.length, table, limit);
const physical_script = (n, all) => n !== null && ((n >= 0x14 && n <= 0x1c) || (n >= 0x22 && n <= 0x2d)) &&
  !(all && (n === 0x14 || (n >= 0x22 && n <= 0x2c && !(n & 1))));

// command_items_key / command_mix_numbers: how many item numbers the words of `v` name
function items(v, say) {
  let count = 0;
  for (const w of words(v)) {
    const m = /^([^-]{1,6})(?:-([^-]{1,6}))?$/.exec(w);
    const a = m ? num(m[1]) : null;
    const b = m && m[2] !== undefined ? num(m[2]) : a;
    if (a === null || b === null) say(TEXT.items_word);
    else if (a > b || !item_run(a) || item_run(a) !== item_run(b)) say(TEXT.items_range);
    else count += b - a + 1;
  }
  return count;
}

function condition(v) {
  const at = v.indexOf(':');
  const word = at < 0 ? 'materia' : v.slice(0, at).toLowerCase();
  const n = num(at < 0 ? v : v.slice(at + 1));
  if (!Object.hasOwn(CONDITIONS, word) || (at < 0 && n === null)) return CONDITION_WORD;
  const [low, high, fault] = CONDITIONS[word];
  return n !== null && n >= low && n <= high && (word !== 'item' || new_item(n)) ? null : fault;
}

// command_mix_result: {spell: bool, n}, or null
function result(v) {
  const m = /^(\S+)[ \t\r]+(\S.{0,5})$/.exec(v);
  const n = m ? num(m[2]) : null;
  if (n === null || !one_of_words(m[1], ['item', 'spell'])) return null;
  const spell = is(m[1], 'spell');
  return (spell ? n <= 0xfffe : item_run(n)) ? { spell, n } : null;
}

const fresh = (number, line) => ({ number, line, usable: true, name: false, kind: 'spell', at: {}, list: [], groups: new Map(), mix: [], other: null });

function mix_key(c, key, v, n, say) {
  c.at.mix = c.at.mix || n;
  if (key === 'group') {
    const at = v.indexOf(':');
    const name = at < 0 ? '' : v.slice(0, at).trim();
    if (!group_name(name)) return say(TEXT.group_form);
    if (c.groups.has(name.toLowerCase())) return say(TEXT.group_twice);
    c.groups.set(name.toLowerCase(), { line: n, count: items(v.slice(at + 1), say) });
    return undefined;
  }
  if (key === 'mix_other') {
    if (c.at.mix_other) return say(TEXT.other_twice);
    c.at.mix_other = n;
    c.other = result(v);
    if (c.other === null) { say(TEXT.other_form); c.usable = false; } else c.other.line = n;
    return undefined;
  }
  const arrow = v.indexOf('->');
  const plus = v.indexOf('+');
  if (arrow < 0 || plus < 0 || plus > arrow) return say(TEXT.mix_form);
  const sides = [v.slice(0, plus).trim(), v.slice(plus + 1, arrow).trim()].map((x) => {
    if (is(x, 'any')) return 'any';
    if (/^[0-9]/.test(x)) { const i = num(x); return i !== null && x.length <= 6 && item_run(i) ? i : null; }
    return group_name(x) ? x.toLowerCase() : null;
  });
  if (sides.includes(null)) return say(TEXT.mix_side);
  const made = result(v.slice(arrow + 2).trim());
  if (made === null) return say(TEXT.mix_result);
  if (sides.every(x => typeof x === 'number') && c.mix.some(o => (o.sides[0] === sides[0] && o.sides[1] === sides[1]) ||
      (o.sides[0] === sides[1] && o.sides[1] === sides[0]))) return say(TEXT.mix_same);
  c.mix.push({ line: n, sides, made });
  return undefined;
}

function key_line(c, key, v, n, say) {
  key = key.toLowerCase();
  const bad = (text) => { say(text); c.usable = false; };
  if (PHYSICAL.includes(key)) {
    let fault = null;
    if (Object.hasOwn(NUMBERS, key)) fault = within(v, NUMBERS[key][0], NUMBERS[key][1]) ? null : NUMBERS[key][2];
    else if (key === 'script' || key === 'script_all') fault = physical_script(num(v), key === 'script_all') ? null : TEXT[key];
    else if (key === 'like') {
      const w = v.toLowerCase().replace(/-/g, '_');
      if (!['attack', 'mug', 'deathblow', 'morph', 'slash_all', '2x_cut', 'flash', '4x_cut'].includes(w)) fault = TEXT.like;
      else c.like = w;
    } else if (key === 'element') fault = flags(v, ELEMENT_FLAGS, 0xffff) !== null ? null : TEXT.element;
    else if (key === 'status') { const m = flags(v, STATUS_FLAGS, 0xffffffff); fault = m === null ? TEXT.status : m & 0x80000000 ? TEXT.imprisoned : null; }
    else if (key === 'status_mode') fault = one_of_words(v, ['inflict', 'cure', 'toggle']) ? null : 'status_mode must be inflict, cure or toggle';
    else if (key === 'status_chance') fault = is(v, 'always') || within(v, 0, 100) ? null : 'status_chance must be always or a percentage from 0 to 100';
    else if (key === 'special') fault = flags(v, SPECIAL_FLAGS, 0xffff) !== null ? null : TEXT.special;
    else fault = words(v).every(w => one_of_words(w, ['steal', 'no_number', 'morph', 'no_reach', 'keep_camera', 'none'])) ? null : TEXT.flags;
    if (fault) bad(fault); else c.at[key] = n;
    return;
  }
  switch (key) {
    case 'name': c.name = v.length > 0; break;
    case 'description': break;
    case 'kind': if (one_of_words(v, KINDS)) c.kind = v.toLowerCase(); else bad(TEXT.kind); break;
    case 'menu': c.at.menu = n; if (!one_of_words(v, ['target', 'target_uncovered'])) bad(TEXT.menu); break;
    case 'spell': case 'spell_all':
      c.at.spells = c.at.spells || n;
      if (within(v, 0, 0xffff)) c[key] = num(v); else bad(TEXT.spell);
      break;
    case 'target': {
      const m = is(v, 'weapon') ? 0xff : flags(v, TARGET_FLAGS, 0xff);
      if (m === null) bad(TEXT.target); else { c.target = m; c.at.target = n; }
      break;
    }
    case 'items': c.at.items = c.at.items || n; c.items = (c.items || 0) + items(v, say); break;
    case 'support':
      if (!v) { say(TEXT.support_empty); break; }
      for (const w of words(v)) if (!one_of_words(w, ['counter', 'sneak_attack', 'final_attack', 'all', 'quadra', 'mega_all', 'mp_turbo', 'none'])) say(TEXT.support_word);
      break;
    case 'w_form': c.at.w_form = n; if (!yes_no(v)) bad(TEXT.w_form); break;
    case 'master': if (!yes_no(v)) say(TEXT.master); break;
    case 'potency': if (v.length <= 9 && within(v, 1, 1000)) c.at.potency = n; else bad(TEXT.potency); break;
    case 'spells':
      c.at.list = c.at.list || n;
      for (const w of words(v)) {
        const at = w.indexOf(':');
        const id = num(at < 0 ? w : w.slice(0, at));
        if (id === null || id > 0xffff) { say(TEXT.spells_word); continue; }
        const fault = at < 0 ? null : condition(w.slice(at + 1));
        if (fault) say(fault);
        else if (c.list.some(x => x.id === id)) say(TEXT.spells_twice);
        else if (c.list.length === 54) { if (!c.over) say(TEXT.spells_54); c.over = true; } else c.list.push({ id, line: n });
      }
      break;
    case 'learned_text': if (v.length > 60) say(TEXT.learned); break;
    case 'hp_cost': if (/%$/.test(v) && within(v.slice(0, -1).trim(), 1, 99)) c.at.hp_cost = n; else bad(TEXT.hp_cost); break;
    case 'hp_cost_from': c.at.hp_cost_from = n; if (!one_of_words(v, ['max', 'current'])) bad(TEXT.hp_cost_from); break;
    case 'mix': case 'mix_other': case 'group': mix_key(c, key, v, n, say); break;
    default: bad(TEXT.unknown);
  }
}

function learning_key(key, v, n, say) {
  if (is(key, 'test_lesson')) {
    const m = /^([0-9]{1,3}):([0-9]{1,3})$/.exec(v);
    if (!is(v, 'none') && !(m && +m[1] >= 1 && +m[1] <= 255 && (+m[2] < 16 || +m[2] === 255))) {
      say("[learning] test_lesson is LESSON:CHARACTER (a lesson 1 to 255; the game's character ID 0 to 15, or 255 for the three in the party) or none: not used");
    }
    return;
  }
  if (!is(key, 'request')) { say('unknown key in [learning] (it takes request and test_lesson)'); return; }
  if (is(v, 'none')) return;
  const m = /^(?:([0-9]{1,3})|([b-fB-F])):([0-9]{1,4})$/.exec(v) || /^(?:([0-9]{1,3})|([b-fB-F])):/.exec(v);
  const bank = !m ? null : m[2] ? 11 + m[2].toLowerCase().charCodeAt(0) - 98 : +m[1];
  if (bank !== null && ![1, 3, 11, 13, 15].includes(bank)) { say("[learning] request: the bank is 1, 3, 11 (B), 13 (D) or 15 (F), the save's banks as a field script names them"); return; }
  if (bank === null || m[3] === undefined) { say("[learning] request is BANK:BYTE (the lesson's save byte; the character's is BYTE + 1) or none"); return; }
  const byte = +m[3];
  if (byte > 254) say('[learning] request: the byte is 0 to 254 (the request takes it and the next one)');
  else if (bank === 11 && byte + 1 >= 192) say("[learning] request: bytes 192-255 of bank 11 hold a character's record (the DLL's own place)");
  else if (bank === 3 && byte + 1 >= 9 && byte <= 11) say("[learning] request: bytes 9-11 of bank 3 are the field's copy of the party");
}

// command_resolve, as far as the files decide it. `known(id)`: whether a command could cast this spell
function resolve(c, known, log) {
  const first = (keys) => keys.map(k => c.at[k]).filter(Boolean).sort((a, b) => a - b)[0];
  const physical = first(PHYSICAL);
  const item_like = c.kind === 'item' || c.kind === 'mix';
  if (!c.name) return log(c.line, "a command needs a name (the battle menu's row)" + NOT);
  if (!item_like && (c.at.items || c.at.potency)) return log(c.at.items || c.at.potency, "items and potency are an item command's keys (kind = item)" + NOT);
  if (c.kind !== 'list' && c.at.list) return log(c.at.list, "spells is a list command's key (kind = list)" + NOT);
  if (c.kind !== 'mix' && c.at.mix) return log(c.at.mix, "mix, mix_other and group are a mix command's keys (kind = mix)" + NOT);
  if (c.at.hp_cost_from && !c.at.hp_cost) return log(c.at.hp_cost_from, 'hp_cost_from goes with an hp_cost line (hp_cost = 10%)' + NOT);
  if (c.kind === 'physical') {
    if (c.at.spells) return log(c.at.spells, "a physical command casts no spell (spell and spell_all are a spell command's)" + NOT);
    if (c.like === 'morph' && c.at.power) return log(c.at.power, "power: a command made like morph has Morph's own power (its step after the weapon set-up writes it)" + NOT);
    if (c.like === 'flash' && first(['damage_formula', 'status', 'status_chance'])) return log(c.at.damage_formula || c.at.status || c.at.status_chance, "damage_formula, status, status_chance: a command made like flash has Flash's own (its step after the weapon set-up writes formula 0xb0, Death and its chance)" + NOT);
    if (!c.at.status && (c.at.status_mode || c.at.status_chance)) return log(c.at.status_mode || c.at.status_chance, 'status_mode and status_chance go with a status line' + NOT);
    return undefined;
  }
  if (c.kind === 'mix') {
    if (c.at.w_form) return log(c.at.w_form, "w_form: a mix command already takes two picks (OK on two items makes one action): w_form is not a mix command's key" + NOT);
    for (const [name, g] of c.groups) if (!g.count) { log(g.line, TEXT.group_empty); c.groups.delete(name); }
    for (const m of c.mix) {
      if (m.sides.some(x => typeof x === 'string' && x !== 'any' && !c.groups.has(x))) log(m.line, TEXT.mix_group);
      else if (m.made.spell && !known(m.made.n)) log(m.line, 'mix: the result spell is not one a command can cast (an extended summon, no kernel magic 0x00-0x35 or spell of the spell file, or the target byte 0xff)' + LINE);
    }
    if (c.other && c.other.spell && !known(c.other.n)) return log(c.other.line, 'mix_other: its spell is not one a command can cast (an extended summon, no such spell, or the target byte 0xff)' + NOT);
    if (!c.other) return log(c.line, 'kind = mix needs mix_other = item N or spell N (what any pair with no mix line gives)' + NOT);
  }
  if (item_like) {
    if (c.at.spells) return log(c.at.spells, "an item command uses the item chosen in the Item list: spell and spell_all are a spell command's" + NOT);
    if (c.at.target) return log(c.at.target, "an item command aims as the chosen item does (as Item): target is not an item command's key" + NOT);
    if (c.at.menu) return log(c.line, "an item command's OK opens the Item list: menu is not an item command's key" + NOT);
  } else if (c.kind === 'list') {
    if (c.at.spells) return log(c.at.spells, "a list command casts the spell chosen in its list (spells = ...): spell and spell_all are a spell command's" + NOT);
    if (c.at.target) return log(c.at.target, "a list command aims as the chosen spell does (as Magic): target is not a list command's key" + NOT);
    if (c.at.menu) return log(c.line, "a list command's OK opens its list in the Magic list's window: menu is not a list command's key" + NOT);
  }
  if (physical) return log(physical, "this key is a physical command's (kind = physical)" + NOT);
  if (item_like) return c.at.items && !c.items ? log(c.at.items, 'items: no item number is left (the line is empty, or every word was left out)' + NOT) : undefined;
  if (c.kind === 'list') {
    const good = c.list.filter((x) => {
      if (known(x.id)) return true;
      log(x.line, 'spells: a spell that is neither a kernel magic ID 0x00-0x35 nor a spell of the spell file (3000 and up; an enemy skill is listed as a spell of the spell file with its base and animation): that spell is left out, the rest is kept');
      return false;
    });
    return good.length ? undefined : log(c.at.list || c.line, 'a list command needs spells (a spells line with at least one spell a list can hold)' + NOT);
  }
  if (c.target === 0xff) return log(c.at.target, "target is the spell file's target names (selectable enemy multiple toggle one_row short_range all_rows random) or a number 0 to 0xfe (0xff would aim at every living actor)" + NOT);
  if (c.spell === undefined) return log(c.line, 'a command needs a spell (the spell it casts)' + NOT);
  for (const k of ['spell', 'spell_all']) if (c[k] !== undefined && !known(c[k])) return log(c.line, k + ' is not defined: an extended spell of the spell file (3000 and up) or a kernel magic ID 0x00-0x35' + NOT);
  return undefined;
}

const number_of = (head) => (head.endsWith(']') ? num(head.slice(1, -1)) : null);
const is_new = (n) => (n >= 0x1c && n <= 0x1f) || (n >= 0x26 && n <= 0x3f);

export function check(r) {
  const s = r.text;
  const all = new Map();
  const log = (line, what) => r.log(line, 'commands file line %d: %s', line, what);
  let c = null, learning = false, learned = false, skipping = false;
  for (const ln of lines(s)) {
    if (ln.start >= ln.stop) continue;
    const text = s.slice(ln.start, ln.stop);
    const say = (what) => log(ln.number, what);
    if (text[0] === '[') {
      c = null;
      learning = false;
      skipping = true;
      if (is(text, '[learning]')) {
        if (learned) say('a second [learning] section: it is skipped');
        else { learned = learning = true; skipping = false; }
        continue;
      }
      const n = number_of(text);
      if (n === null) say('a section is [NUMBER], a free command number from 0x1c to 0x1f or 0x26 to 0x3f: the section is skipped');
      else if (!is_new(n)) say("only the free command numbers 0x1c to 0x1f and 0x26 to 0x3f can be defined (0x00-0x1b are the game's commands, 0x20-0x25 its own internal ones, 0x40 and up past what an action holds): the section is skipped");
      else if (all.has(n)) { say('this command number is already defined above: neither section is used'); all.get(n).usable = false; }
      else { all.set(n, c = fresh(n, ln.number)); skipping = false; }
      continue;
    }
    if (c === null && !learning) {
      if (!skipping) say('this line is not inside a [0x1c] .. [0x1f] or [0x26] .. [0x3f] section');
      continue;
    }
    const eq = text.indexOf('=');
    if (eq < 0) { say('expected key = value'); if (c) c.usable = false; continue; }
    const [a, b] = trim(text, 0, eq);
    const [d, e] = trim(text, eq + 1, text.length);
    if (learning) learning_key(text.slice(a, b), text.slice(d, e), ln.number, say);
    else key_line(c, text.slice(a, b), text.slice(d, e), ln.number, say);
  }
  const loaded = r.shared.get('spells_loaded');
  const set = loaded ? new Set(loaded) : null;
  const known = (id) => id <= 0x35 || (id >= 3000 && (set === null || set.has(id)));
  for (const x of all.values()) if (x.usable) resolve(x, known, log);
}

export const section_kind = (header) => (is(header, '[learning]') ? 'learning' : number_of(header) !== null && is_new(number_of(header)) ? 'command' : null);

register(FILE, check, 45, section_kind);
