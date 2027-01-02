// FF7_SpellExt_UI.ini: load_ui_file (ui_file.inc) with the [battle_image NAME] sections (battle_image.inc).
// Not forecast: whether the picture is there and can be drawn (the DLL says so when it is first shown).
import { lines, trim } from '../grammar.js';
import { register } from '../validate.js';
import { is, one_of_words, within } from './added.js';

export const FILE = 'FF7_SpellExt_UI.ini';
const LEFT = ': the line is not used';
const IMAGE_KEYS = Object.freeze({
  frames: [1, 256, 'battle_image: frames is a number from 1 to 256' + LEFT],
  columns: [1, 256, 'battle_image: columns is a number from 1 to 256' + LEFT],
  frame_ms: [10, 10000, 'battle_image: frame_ms is a number from 10 to 10000 (thousandths of a second)' + LEFT],
  height: [8, 480, 'battle_image: height is a number from 8 to 480 (the screen is 480 high)' + LEFT],
  cross: [1, 3600, 'battle_image: cross is a number of seconds from 1 to 3600' + LEFT],
  wait: [0, 3600, 'battle_image: wait is a number of seconds from 0 to 3600' + LEFT],
  first: [0, 3600, 'battle_image: first is a number of seconds from 0 to 3600' + LEFT],
  y: [8, 480, 'battle_image: y is window (it stands on the command window) or the line of its lower edge, 8 to 480' + LEFT],
  from: [['left', 'right'], 'battle_image: from is left or right' + LEFT],
  layer: [['behind', 'over'], 'battle_image: layer is behind or over (the windows)' + LEFT],
  enabled: [['off', 'on', 'no', 'yes'], 'battle_image: enabled is on or off' + LEFT],
  summons: [['hide', 'stay'], 'battle_image: summons is hide or stay' + LEFT],
});

// undefined: not a key of a [battle_image] section
function image_key(pic, key, v) {
  if (key === 'file') {
    if (v.length < 5 || v.length > 53 || !/\.png$/i.test(v)) return 'battle_image: file is the name of a .png in SpellExtConfig\\files\\images (at most 53 characters)' + LEFT;
    if (!/^[\x20-\x7e]+$/.test(v) || /[\\/:*?"<>|]/.test(v)) return 'battle_image: file is a plain file name, without a folder' + LEFT;
    pic.file = v;
    return null;
  }
  if (!Object.hasOwn(IMAGE_KEYS, key)) return undefined;
  const k = IMAGE_KEYS[key];
  if (k.length === 2) {
    if (key === 'enabled' && one_of_words(v, ['off', 'no'])) pic.on = false;
    else if (key === 'enabled' && one_of_words(v, ['on', 'yes'])) pic.on = true;
    return one_of_words(v, k[0]) ? null : k[1];
  }
  return (key === 'y' && is(v, 'window')) || within(v, k[0], k[1]) ? null : k[2];
}

const image_name = (head) => {
  const m = /^\[battle_image(?:\]?$|[ \t\r])(.*)$/i.exec(head);
  return m ? m[1].replace(/\]$/, '').trim() : null;
};

export function check(r) {
  const s = r.text;
  const pics = [];
  let pic = null;
  let unknown = false;
  for (const ln of lines(s)) {
    const start = ln.number === 1 && s.startsWith('ï»¿') ? trim(s, 3, ln.stop)[0] : ln.start;
    if (start >= ln.stop) continue;
    const text = s.slice(start, ln.stop);
    if (text[0] === '[') {
      const name = image_name(text);
      unknown = name === null;
      pic = null;
      if (unknown) r.log(ln.number, 'UI file line %d: unknown section (this file has [battle_image NAME]): its lines are not used', ln.number);
      else {
        pic = { name, file: '', on: true, line: ln.number };
        if (pics.length === 4) r.log(ln.number, 'UI file line %d: more than %d [battle_image] sections: this one is not used', ln.number, 4);
        else pics.push(pic);
      }
      continue;
    }
    const eq = text.indexOf('=') < 0 ? text.length : text.indexOf('=');
    const [a, b] = trim(text, 0, eq);
    const [c, d] = trim(text, Math.min(eq + 1, text.length), text.length);
    const key = text.slice(a, b).toLowerCase();
    const v = text.slice(c, d);
    let fault = pic === null ? undefined : image_key(pic, key, v);
    if (fault === undefined && key === 'enemy_hp_bars') {
      fault = one_of_words(v, ['on', 'yes', 'off', 'no']) ? null : 'enemy_hp_bars must be on or off: off is used';
    }
    if (fault) r.log(ln.number, 'UI file line %d: %s', ln.number, fault);
    else if (fault === undefined && !unknown) r.log(ln.number, 'UI file line %d: unknown key', ln.number);
  }
  for (const p of pics) if (!p.file && p.on) r.log(p.line, 'battle_image %s: no file = NAME.png: it is not shown', p.name);
}

export const section_kind = (header) => (image_name(header) !== null ? 'battle_image' : null);

register(FILE, check, 19, section_kind);
