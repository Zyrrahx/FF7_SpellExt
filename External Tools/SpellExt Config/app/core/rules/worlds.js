// FF7_SpellExt_Worlds.ini: world_own_parse (world_map_own.inc) with the keys of world_ship.inc and world_under.inc.
// Not forecast: whether the map's files are there (the DLL looks when the map is entered).
import { trim } from '../grammar.js';
import { register } from '../validate.js';
import { is, one_of_words, num, within } from './added.js';

export const FILE = 'FF7_SpellExt_Worlds.ini';
const word = (v, room) => v.length < room && /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(v);
const name8 = (v) => /^[A-Za-z0-9_]{1,8}$/.test(v);
const k_good = (n) => n !== null && n >= 1 && n <= 59 && n !== 30 && n !== 31 && !(n >= 36 && n <= 39) && n !== 42 && n !== 56;
const signed = (w) => { const n = num(w[0] === '-' ? w.slice(1) : w); return n === null ? null : w[0] === '-' ? -n : n; };
const PLAIN = 'a plain file name is wanted (letters, digits, _ - .)';
const K_NOT = ' is 1 to 59, but not 30, 31, 36 to 39, 42 or 56 (the game gives those another map or stage)';

function ship(v) {
  const wrong = "ship is none, cid (the game's Highwind), or NAME MOVEMENT: the names, without endings, of a skeleton and a movement (1 to 8 letters and digits)";
  const w = v.split(/[ \t\r]+/);
  if (w.length > 2 || !w.every(name8) || (is(w[0], 'none') && w.length > 1)) return wrong;
  return w.length === 2 || one_of_words(w[0], ['none', 'cid', 'cgd']) ? null : "ship: a skeleton of one's own needs its movement too: NAME MOVEMENT";
}
function model_16(v) {
  const w = v.split(/[ \t\r]+/);
  if (w.length === 1 && is(w[0], 'none')) return null;
  return w.length >= 3 && w.length <= 10 && !is(w[0], 'none') && name8(w[0]) && within(w[1], 512, 4096) && w.slice(2).every(name8) ? null
    : 'model_16 is none, or NAME SIZE MOVEMENT [MOVEMENT ...]: NAME and the movements (up to 8) are names without endings (1 to 8 letters and digits), SIZE is 512 to 4096';
}
function ship_under(c, v) {
  if (c.under >= 4) return 'ship_under: at most 4 lines; this one is not used';
  const n = v.split(/[ \t]+/).map(signed);
  if (n.length !== 11 || n.some(x => x === null || Math.abs(x) > 400000) || n[0] >= n[1] || n[1] > n[2] || n[0] < -20000 || n[2] > 30000) {
    return 'ship_under is: floor, highest flight under it, highest way in, then four corners (x z) round the passage: eleven whole numbers; the line is not used';
  }
  if ((n[5] - n[3]) * (n[8] - n[6]) - (n[6] - n[4]) * (n[7] - n[5]) <= 0) return 'ship_under: the four corners must go round clockwise (x east, z south); the line is not used';
  c.under += 1;
  return null;
}
function enter_from(c, v) {
  for (const pair of v.replace(/,$/, '').split(',')) {
    const at = pair.indexOf(':');
    if (at < 0) return 'enter_from: a pair is FIELD:K';
    const k = num(pair.slice(at + 1).trim());
    if (k === null || k > 255) return 'enter_from: a pair is FIELD:K, K a number';
    if (!k_good(k)) return 'enter_from: K must be 1 to 59, but not 30, 31, 36 to 39, 42 or 56 (the game gives those another map or stage)';
    if (c.pairs === 32) return 'enter_from: more than 32 pairs';
    const field = pair.slice(0, at).trim();
    if (num(field) === null && !word(field, 32)) return "enter_from: that is not a field's name";
    c.pairs += 1;
  }
  return null;
}

function map_key(c, key, v) {
  key = key.toLowerCase();
  switch (key) {
    case 'script': case 'exits': case 'names': case 'encounters': case 'music': case 'ship_script': case 'models_script': return word(v, 64) ? null : PLAIN;
    case 'ship': return ship(v);
    case 'ship_size': return within(v, 512, 4096) ? null : 'ship_size is 512 to 4096 (the Highwind: 768); the game loads nothing smaller than 512';
    case 'ship_low': { const n = signed(v); return n !== null && n >= -7500 && n <= 500 ? null : "ship_low is a world height from -7500 to 500 (500: the game's own limit); the setting is not used"; }
    case 'ship_under': return ship_under(c, v);
    case 'model_16': return model_16(v);
    case 'model_16_far': return one_of_words(v, ['yes', 'no']) ? null : 'model_16_far is yes or no';
    case 'enter_from': return enter_from(c, v);
    case 'music_number': return within(v, 1, 98) && num(v) !== 13 ? null : 'music_number is 1 to 98, not 13';
    case 'sky': if (!one_of_words(v, ['none', 'overworld'])) return 'sky is none or overworld'; c.sky = is(v, 'overworld'); return null;
    case 'darkness': if (!one_of_words(v, ['none', 'shade', 'fog'])) return 'darkness is shade, fog or none'; c.dark = !is(v, 'none'); return null;
    case 'darkness_strength': return within(v, 0, 100) ? null : 'darkness_strength is 0 to 100';
    case 'minimap': return one_of_words(v, ['hidden', 'game']) ? null : 'minimap is hidden or game';
    case 'surface_k': case 'surface_foot_k': return k_good(num(v)) ? null : key + K_NOT;
    default: break;
  }
  const m = /^battle[ \t\r]+(.*)$/.exec(key);
  if (!m) return 'unknown key';
  if (!within(m[1], 1, 1023) || !within(v, 1024, 16383)) return 'battle N = M: N is 1 to 1023, M 1024 to 16383';
  if (c.battles === 32) return 'more than 32 battle lines';
  c.battles += 1;
  return null;
}

// This file's comments begin at any ; (not at #), and the maps' names are read first: the sections may stand in any order.
function* own_lines(s) {
  let n = 0;
  for (const raw of (s.startsWith('ï»¿') ? s.slice(3) : s).split('\n')) {
    n += 1;
    const cut = raw.indexOf(';');
    const text = raw.slice(0, cut < 0 ? raw.length : cut);
    const [a, b] = trim(text, 0, text.length);
    if (a < b) yield [n, text.slice(a, b)];
  }
}
const head_of = (text) => {
  const name = text.slice(1, -1).trim();
  const m = /^world_map[ \t\r]+(.*)$/i.exec(name);
  return is(name, 'world_maps') ? ['world_maps', null] : m ? ['world_map', m[1].trim()] : [null, null];
};

export function check(r) {
  const c = { name: null, under: 0, pairs: 0, battles: 0, sky: false, dark: true };
  let said = 0;
  const say = (n, fault) => {
    if (fault && said++ < 20) r.log(n, 'world map: %s line %d: %s: the line is not used', FILE, n, fault);
  };
  for (const pass of [0, 1]) {
    let at = null;
    for (const [n, text] of own_lines(r.text)) {
      if (text[0] === '[') {
        at = null;
        if (!text.endsWith(']')) { if (pass) say(n, "a section's line ends with ]"); continue; }
        const [kind, name] = head_of(text);
        if (kind === 'world_maps') at = kind;
        else if (kind === null) { if (pass) say(n, 'unknown section'); }
        else if (!word(name, 64)) { if (pass) say(n, "a map's name has letters, digits, _ and - only"); }
        else if (c.name !== null && name.toLowerCase() === c.name) at = kind;
        continue;
      }
      if (at === null) continue;
      const eq = text.indexOf('=');
      const key = eq < 0 ? text : text.slice(0, eq).trim();
      const v = eq < 0 ? '' : text.slice(eq + 1).trim();
      if (!v) { if (pass || at === 'world_maps') { if (pass) say(n, 'KEY = VALUE is wanted'); } continue; }
      if (at === 'world_maps' && !pass) {
        if (num(key) !== 1) say(n, "only map number 1 can be given a map of one's own");
        else if (!word(v, 64)) say(n, "a map's name has letters, digits, _ and - only");
        else c.name = v.toLowerCase();
      } else if (at === 'world_map' && pass) say(n, map_key(c, key, v));
    }
  }
  if (c.sky && c.dark) r.log_with({ kind: 'note' }, 0, "world map: sky = overworld goes with darkness = none only (the surface's drawing shows neither the shade nor the fog): no darkness");
}

export const section_kind = (header) => (header.endsWith(']') ? head_of(header)[0] : null);

register(FILE, check, 23, section_kind);
