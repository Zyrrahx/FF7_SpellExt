// FF7_SpellExt_Statuses.ini: load_statuses_file (custom_status.inc), with cs_key, cs_label, cs_list and cs_masks. Read
// before the spells, gear and limits files: shared 'custom_statuses' is the Set of the names they may use (lower case).
import { lines, trim } from '../grammar.js';
import { register } from '../validate.js';
import { STATUS_FLAGS, parse_flags } from './gearcommon.js';
import { STATUSES_FILE, is, one_of_words, words, num, within } from './added.js';

export const FILE = STATUSES_FILE;
const CHOICES = { tint_mode: ['steady', 'pulse'], healing: ['normal', 'damage'], revive: ['normal', 'ko'], drain: ['normal', 'reverse'],
  enemies: ['all', 'not_immune_to_death'] };
const LISTS = ['inflicted_by_spells', 'inflicted_by_attacks', 'inflicted_by_items', 'cured_by_spells', 'cured_by_attacks', 'cured_by_items'];

function key_problem(all, st, key, v) {
  key = key.toLowerCase();
  if (LISTS.includes(key)) {
    if (is(v, 'none')) return null;
    for (const w of words(v)) {
      const at = w.indexOf(':');
      if (!within(at < 0 ? w : w.slice(0, at), 0, 0xffff) || (at >= 0 && !within(w.slice(at + 1), 1, 100))) {
        return 'a number, or NUMBER:CHANCE with a chance from 1 to 100, separated by spaces: the rest of the line is not used';
      }
      if (all.sources === 256) return 'too many: the rest of the line is not used';
      all.sources += 1;
    }
    return null;
  }
  if (Object.hasOwn(CHOICES, key)) return one_of_words(v, CHOICES[key]) ? null : 'must be ' + CHOICES[key].join(' or ');
  switch (key) {
    case 'bit': {
      if (!within(v, 16, 31)) return 'bit must be a number from 16 to 31';
      if (all.list.some(x => x !== st && x.bit === num(v))) return 'another section has this bit';
      st.bit = num(v);
      return null;
    }
    case 'name':
      return is(v, 'none') || /^[\x20-\x7e]{1,9}$/.test(v) ? null
        : "name must be 1 to 9 letters, digits or signs without accents, or none: the section's name is shown";
    case 'tint': {
      const w = words(v);
      return is(v, 'none') || (w.length === 3 && w.every(x => /^[0-9a-fA-F]{2}$/.test(x))) ? null
        : 'tint must be none or three bytes: red green blue, 00 to ff each, like 90 30 c0';
    }
    case 'tint_strength': return within(v, 1, 100) ? null : 'tint_strength must be a percentage from 1 to 100';
    case 'regen_rate': return within(v, 0, 1000) ? null : 'regen_rate must be a percentage from 0 to 1000';
    case 'immune': case 'blocked_by':
      return parse_flags(v, 0, v.length, STATUS_FLAGS, 0xffffffff) !== null ? null : 'an unknown status name: the line is not used';
    default: return 'unknown key';
  }
}

const inner = (head) => { const [a, b] = trim(head, 1, head.length - (head.endsWith(']') ? 1 : 0)); return head.slice(a, b); };

export function check(r) {
  const s = r.text;
  const all = { list: [], sources: 0 };
  let st = null;
  let said = false;
  for (const ln of lines(s)) {
    const start = ln.number === 1 && s.startsWith('ï»¿') ? trim(s, 3, ln.stop)[0] : ln.start;
    if (start >= ln.stop) continue;
    const text = s.slice(start, ln.stop);
    if (text[0] === '[') {
      const name = inner(text);
      st = null;
      let fault = null;
      if (name.length < 1 || name.length > 23) fault = "a status's name is 1 to 23 characters";
      else if (all.list.length === 8) fault = 'more than 8 statuses';
      else if (!/^[A-Za-z0-9_]+$/.test(name)) fault = "a status's name is letters, digits and _";
      else if (STATUS_FLAGS.some(([w]) => is(name, w))) fault = 'the game has a status of this name';
      else if (all.list.some(x => x.name === name.toLowerCase())) fault = 'this status has a section already';
      if (fault) r.log(ln.number, 'statuses file line %d: %s: its lines are not used', ln.number, fault);
      else all.list.push(st = { name: name.toLowerCase(), bit: null, line: ln.number });
      continue;
    }
    if (st === null) {
      if (!all.list.length && !said) {
        said = true;
        r.log(ln.number, 'statuses file line %d: before the first [name]: not used', ln.number);
      }
      continue;
    }
    const eq = text.indexOf('=') < 0 ? text.length : text.indexOf('=');
    const [a, b] = trim(text, 0, eq);
    const [c, d] = trim(text, Math.min(eq + 1, text.length), text.length);
    const fault = key_problem(all, st, text.slice(a, b), text.slice(c, d));
    if (fault) r.log(ln.number, 'statuses file line %d: %s', ln.number, fault);
  }
  for (const x of all.list) if (x.bit === null) r.log(x.line, 'statuses file: [%s] has no bit: the section is not used', x.name);
  r.shared.set('statuses_there', true);
  r.shared.set('custom_statuses', new Set(all.list.filter(x => x.bit !== null).map(x => x.name)));
}

export const section_kind = (header) => (/^[A-Za-z0-9_]{1,23}$/.test(inner(header)) ? 'status' : null);

register(FILE, check, 2, section_kind);
