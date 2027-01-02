// The bytes of a spell's `script_bytes` line: spell_bytes_add_line, spell_bytes_codes and spell_bytes_problem (spellext.c,
// "A spell's caster script bytes"). Walked command by command with form_operands, as the DLL does before it lends them.
import { is_space } from '../grammar.js';
import { FORM_OPERANDS, state_bytes, SPELL_BYTES_MAX } from './limits.js';

export const SPELL_LINES = 32;       // script_bytes lines of one spell
export const LINE_MODELS = 32;       // model codes on one line
export const KEPT_WITHOUT = '; the spell is kept without this line';
const two = (n) => n.toString(16).padStart(2, '0');

const ANIMATION_BYTES = [0xbb, 0xc0, 0xcd, 0xd2, 0xd3, 0xd9, 0xef];     // not commands: they play as animations
const MOVERS = [0x99, 0x9a, 0xfb, 0xbd, 0xb0, 0xb1, 0xc4, 0xc8, 0xcc, 0xcf, 0xd0, 0xd1, 0xd4, 0xd5, 0xe4, 0xe9, 0xed, 0xfd, 0xa8, 0xab];
const TEN_LIST = [0x94, 0x99, 0xcc, 0xcf, 0xd0, 0xd1, 0xd5, 0xe9, 0xc4, 0xc8, 0xd4, 0xa8];
const NO_SKIP = [0xe8, 0xec, 0xd6, 0xee, 0xff, 0xc9, 0xca, 0xb3, 0xfa, 0xa8, 0xe1, 0xa6, 0xae, 0xaa, 0xe7, 0x8f, 0xc6];
const REFUSED = new Map([
  [0x90, '90 recolours a model part chosen only for actors 6-9: for a party actor the part is whatever the last command left'],
  [0x92, "92 stops the battle clock (00bfb2ec): only the battle's set-up and the summon and limit effects clear it"],
  [0x93, '93 starts a white-out that never ends (60-list task 005bcd42): a white screen for the rest of the battle'],
  [0x97, "97 runs the enemies' deaths"],
  [0x98, '98 is a second name banner with an argument: not traced'],
  [0x9d, "9d starts one of a limit's effects beside the spell's"],
  [0x9e, '9e waits on the target and the effects, then marks the caster finished: the record can end before the rest (a 9e end once locked a battle)'],
  [0xa2, 'a2 reloads the model (a2 / ac)'],
  [0xa3, 'a3 is a sound operation (0xa4): not traced'],
  [0xac, 'ac reloads the model (a2 / ac)'],
  [0xb7, "b7 starts the caster's own death"],
  [0xbc, "bc changes the battle's resting camera for the rest of the battle"],
  [0xbf, 'bf writes the byte 00bfcdf0 + NN for any NN (past its table)'],
  [0xc1, 'c1 always jumps back to just after the first c9: the script never ends'],
  [0xc3, "c3 marks the caster finished and starts its disintegration (an enemy's death)"],
  [0xc7, "c7 starts another actor's script"],
  [0xce, "ce is an enemy's skip to the next cd: for a party actor it does nothing and the cd plays as an animation"],
  [0xda, "da changes the effect the effect step plays, after e8 preloaded the spell's"],
  [0xdc, "dc writes a word of the caster's state for any NN (its script position, its finished flag)"],
  [0xe3, "e3 moves the caster's home for the rest of the battle"],
  [0xeb, 'eb is the Item / Throw step: it frees the effect files e8 preloaded'],
  [0xf1, 'f1 holds the script on its own byte after the action: the slot is put back under it'],
  [0xf5, "f5 is an enemy's: for a party actor it writes before its table"],
  [0xf6, "f6 is a reaction's: the caster's death when it is due"],
  [0xf8, "f8 starts a model effect program from the script file's header: party files have none"],
  [0xfe, 'fe never finishes (fe c0 goes back to the idle): the battle would wait on it'],
]);
// which operand (0: the first after the command) the game divides by
const DIVISOR = new Map([[0x94, 4], [0xd1, 4], [0x99, 5], [0xcc, 0], [0xcf, 7], [0xd5, 7], [0xd4, 2], [0xe9, 2], [0xa1, 1], [0xa8, 1]]);
// what lasts needs its undo after it
const UNDO = new Map([
  [0xab, [0xa6, 'ab moves the target: an a6 after it puts it home']],
  [0xa0, [0xae, 'a0 holds the target at a bone: an ae after it lets it go']],
  [0xaf, [0xae, 'af holds the target at a bone: an ae after it lets it go']],
  [0x8e, [0x8f, "8e stops the battle's sprites being drawn: an 8f after it draws them again"]],
  [0xb6, [0xaa, "b6 holds the camera: an aa after it lets it run (else it stays held until the next record's camera)"]],
  [0xe2, [0xe1, 'e2 fades the caster out: an e1 after it fades it in']],
]);

// the animation the command at b[i] plays, or -1
const animation_at = (b, i) => (b[i] < 0x8e ? b[i] : b[i] === 0xa7 || b[i] === 0xb6 ? b[i + 1] : b[i] === 0xa9 ? b[i + 2] : -1);

// null if the bytes `b` (an array) may be a line's, else why not
export function spell_bytes_problem(b) {
  const length = b.length;
  if (length < 3) return 'a cast is at least 3 bytes (e8, ec, ee)';
  if (length > SPELL_BYTES_MAX) return "a spell's script_bytes may be up to 255 bytes";
  const at = [];
  let c9 = false, first_ca = -1, last_ca = -1;
  for (let i = 0; i < length;) {
    const op = b[i];
    const xx = two(op);
    let n = 1;
    if (op >= 0x8e) {
      if (ANIMATION_BYTES.includes(op)) return xx + ' is not a command: the game plays it as animation ' + xx + ' (write a7 ' + xx + ')';
      if (REFUSED.has(op)) return REFUSED.get(op);
      n += FORM_OPERANDS[op - 0x8e];
      if (i + n > length) return 'the operands of ' + xx + ' run past the end';
      if (DIVISOR.has(op) && !b[i + 1 + DIVISOR.get(op)]) return xx + ': its frame count (or interval) is 00: the game divides by it';
      if (op === 0xd0 && b[i + 3] > 7) return 'd0: its NN is 00-07 (5 or 8 frames): above, the frame count is whatever the last move left';
      if (op === 0xb9 && b[i + 1] > 0x66) return "b9: the game's built-in cameras are 00-66";
      if (op === 0xad && b[i + 1] > 0x0f) return "ad: its first byte is 00-0f (the model's 16 aim bones)";
      if (op === 0xd7 && b[i + 2] > 0x47) return "d7: its second byte is 00-47 (the game's 72 hit marks, 007c3098): above, a pointer past that table is read";
      if (op === 0xc6 && (!b[i + 1] || b[i + 1] > 0x7f)) return "c6: its NN is 01-7f: every fade (e1, e2, the game's own later in the battle) divides by it as a signed byte";
      if ((op === 0xee || op === 0xff) && i !== length - 1) return xx + ' before the last byte: a cast ends with ee (or ff), once';
      c9 = c9 || op === 0xc9;
      if (op === 0xca) {
        if (!c9) return 'ca jumps to just after a c9: there is none before it';
        if (first_ca < 0) first_ca = i;
        last_ca = i;
      }
    }
    const a = animation_at(b, i);
    if (a >= 0x2c && a <= 0x33) return 'animation ' + two(a) + " is a limit pack's (2c-33): a spell loads no pack";
    at.push(i);
    i += n;
  }
  const ops = at.map(i => b[i]);
  const end = ops[ops.length - 1];
  if (end !== 0xee && end !== 0xff) return 'the last command is not ee (or ff): a cast ends with ee, once';
  const count = (...set) => ops.filter(op => set.includes(op)).length;
  const step = ops.findIndex(op => op === 0xec || op === 0xd6);
  if (count(0xe8) !== 1) return count(0xe8) ? 'e8 more than once: a cast has one preload' : "no e8: a cast preloads the spell's effect files (e8) before its effect step";
  if (count(0xec, 0xd6) !== 1) return step >= 0 ? 'more than one effect step (ec, d6): a cast has one' : 'no effect step: a cast has one, ec (or d6 NN, the effect step NN frames later)';
  if (ops.indexOf(0xe8) > step) return 'e8 after the effect step: the preload comes before it';
  const last_move = ops.findLastIndex(op => MOVERS.includes(op));
  if (last_move > ops.lastIndexOf(0xfa)) {
    return ops[last_move] === 0xa8 ? 'a8 walks the caster home, but not on a cast at itself: an fa after it puts it home'
      : two(ops[last_move]) + ' moves the caster: an fa after it puts it home (an a8 walk back goes before that fa)';
  }
  const last_c6 = ops.lastIndexOf(0xc6);
  if (last_c6 >= 0 && b[at[last_c6] + 1] !== 0x0e) return "c6: the last c6 is c6 0e (the battle's own stored wait): every later fade of the battle, the game's own too, takes the value left";
  for (let j = 0; j < ops.length; j++) {
    const op = ops[j];
    const later = ops.slice(j + 1);
    if (UNDO.has(op) && !later.includes(UNDO.get(op)[0])) return UNDO.get(op)[1];
    if ((op === 0xb8 || (op === 0xe7 && !b[at[j] + 1])) && !later.some((x, k) => x === 0xe1 || (x === 0xe7 && b[at[j + 1 + k] + 1]))) {
      return two(op) + ' hides the caster: an e7 NN (not 00) or e1 after it shows it';
    }
    if ((op === 0xe1 || op === 0xe2) && !ops.slice(0, j).includes(0xc6)) return two(op) + ' fades over the stored wait (it divides by it): a c6 NN (01-7f) before it';
  }
  let starts = 0, armed = false;
  for (let j = 0; j < ops.length; j++) {
    if (animation_at(b, at[j]) >= 0 || (ops[j] === 0xf3 && armed)) { starts = 0; armed = false; continue; }
    if (ops[j] === 0xf4) armed = b[at[j] + 1] >= 1;
    if (TEN_LIST.includes(ops[j]) && ++starts > 3) return 'more than three moves or turns start in one frame: the list of 10 is shared by every actor, and a full one is written at -1';
  }
  const first_c9 = b.indexOf(0xc9);
  if (first_ca >= 0) {
    if (!at.includes(first_c9)) return "a byte c9 inside a command's operand (f4 c9) comes before the hold's c9: ca would jump there";
    let waits = false;
    armed = false;
    for (let j = 0; j < ops.length; j++) {
      if (at[j] <= first_c9 || at[j] >= first_ca) continue;
      if (animation_at(b, at[j]) >= 0) waits = true;
      else if (ops[j] === 0xf4) armed = b[at[j] + 1] >= 1;
      else if (ops[j] === 0xf3 && armed) waits = true;
    }
    if (!waits) return "nothing between c9 and ca waits a frame: while the effect loads the hold would repeat for ever within one frame (the game's own: c9 f4 01 f3 ca, or c9 07 ca)";
    if (at[step] > first_c9 && at[step] < last_ca) return two(ops[step]) + ' inside the hold: the effect step could run again';
  }
  for (let j = 0; j < ops.length; j++) {
    if (ops[j] !== 0xb3) continue;
    const t = b.indexOf(0xb2, at[j] + 1);
    if (t < 0) return 'b3 skips to the next b2: there is none after it';
    if (!at.includes(t)) return 'b3: a byte b2 inside an operand comes before its b2: the skip would land there';
    const over = ops.slice(j + 1, at.indexOf(t)).find(op => NO_SKIP.includes(op));
    if (over !== undefined) return 'b3 .. b2 may skip ' + two(over) + ' (the preload, the effect step, the end, a hold, a way home, an undo or the stored wait)';
    if (first_ca >= 0 && !(t < first_c9 || at[j] > last_ca)) return 'b3 .. b2 and a hold c9 .. ca overlap';
  }
  return null;
}

// spell_bytes_codes: [why or null, the codes in upper case]
function codes(v) {
  const out = [];
  for (const w of v.split(/[ \t\r,]+/).filter(x => x)) {
    if (!/^[A-Za-z]{2}([aA][bB])?$/.test(w)) return ["a model code is a script file's two letters or its name (xy or XYAB), apart by spaces or commas", out];
    const c = w.slice(0, 2).toUpperCase();
    if (out.includes(c)) continue;
    if (out.length === LINE_MODELS) return ['a line may name up to 32 models', out];
    out.push(c);
  }
  return [out.length ? null : 'a colon needs a model code before it (a line without a colon is for every model)', out];
}

// spell_bytes_add_line: puts the line into `list` ({line, models, bytes}); null, or what the log says
export function spell_bytes_add_line(list, line, s, value, end) {
  let why = null;
  let models = [];
  let bytes = null;
  const colon = s.slice(value, end).indexOf(':');
  if (colon >= 0) {
    [why, models] = codes(s.slice(value, value + colon));
    value += colon + 1;
    while (value < end && is_space(s[value])) value += 1;
    if (why === null && s.slice(value, end).toLowerCase() === 'none') why = "none takes no model code (script_bytes = none drops the spell's lines)";
  }
  if (why === null) [why, bytes] = state_bytes(s, SPELL_BYTES_MAX, value, end);
  if (why === null) why = spell_bytes_problem(bytes);
  if (why !== null) return 'script_bytes: ' + why + KEPT_WITHOUT;
  const old = models.length ? -1 : list.findIndex(e => !e.models.length);
  const replaced = old < 0 ? 0 : list.splice(old, 1)[0].line;
  if (list.length >= SPELL_LINES) return 'script_bytes: a spell may carry 32 script_bytes lines: this one is not used';
  list.push({ line, models, bytes });
  return replaced ? 'script_bytes: replaces the line for every model of spell file line ' + replaced : null;
}
