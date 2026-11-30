// wholecheck.js - the whole-config before/after check (S2_PLAN 4; DESIGN 8.3). A reading of a target view with every
// reader the editor has:
//   FF7_SpellExt_Effects.ini: the DLL's own C (wasm effects(), sounds()): every entry as JSON, every handle, the problems
//   every script an [effect] plays: wasm script_for with its section: the whole reading's sha256, one script at a time
//   cameras\*.txt: the wasm camera reader (the numbers they define)
//   every other FF7_SpellExt_*.ini: SpellExt Config's ports (core/shared/rules, validate.js; copied byte for byte) through
//   check_folder, the Effects file left out of `texts` and shared.effect_copies / sound_handles set from the wasm (the
//   ports' own effects reader lags the DLL: S2_PLAN finding 3); every problem as file:line: text, and the shared lists
// The verdict compares two readings (never asks for "no problems": the ports' lag is on both sides).
import crypto from 'node:crypto';
import './shared/rules/index.js';
import { check_folder } from './shared/validate.js';

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const EFF = 'ff7_spellext_effects.ini';
export const GAME_CAMERAS = 0x18a;                    // the game's own cameras are 0 to 0x189 (Cameras readme)

// shared values to JSON (Maps, Sets, arrays; nested), sorted where unordered
function plain(v, depth) {
  if (depth > 4) return '...';
  if (v instanceof Map) return [...v.entries()].map(([k, x]) => [plain(k, depth + 1), plain(x, depth + 1)]).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  if (v instanceof Set) return [...v].map(x => plain(x, depth + 1)).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  if (Array.isArray(v)) return v.map(x => plain(x, depth + 1));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = plain(v[k], depth + 1); return o; }
  return v;
}

export class WholeCheck {
  constructor(sx) { this.sx = sx; this.script_cache = new Map(); this.port_cache = new Map(); }

  // a reading of `view`: {effects: [json], effect_problems: [text], sounds: [json], scripts: {number: digest},
  // cameras: [numbers], ports: [file:line: text], shared: {key: json}, spells_loaded: [n], digest}
  read(view) {
    const sx = this.sx;
    const effB = view.ini('FF7_SpellExt_Effects.ini') || Buffer.alloc(0);
    const snd = sx.sounds(effB);
    const fx = sx.effects(effB);
    const out = { effects: fx.effects.map(e => JSON.stringify(e)), effect_problems: fx.problems.map(p => JSON.stringify(p)), sounds: snd.sounds.map(s => JSON.stringify(s)),
                  sound_problems: snd.problems.map(p => JSON.stringify(p)), scripts: {}, cameras: [], ports: [], shared: {} };
    out.fx = fx; out.snd = snd;
    // every native effect's script, read the DLL's way with its own section (k: its index in this effects() list)
    fx.effects.forEach((e, k) => {
      if (!e.play) return;
      const b = view.script(e.name);
      if (!b) { out.scripts[e.number] = 'missing'; return; }
      const key = sha(b) + '|' + JSON.stringify(e);
      let d = this.script_cache.get(key);
      if (!d) {
        const s = sx.scriptFor(b, k);
        d = { usable: !!(s.usable && !s.refusals), lines: s.lines, length: s.length, files: s.files, items: (s.items || []).length, digest: sha(JSON.stringify(s)) };
        if (this.script_cache.size > 4000) this.script_cache.clear();
        this.script_cache.set(key, d);
      }
      out.scripts[e.number] = d;
    });
    sx.camReset();
    for (const c of view.cameras()) { try { const r = sx.camera(c.bytes); if (r && Number.isInteger(r.number)) out.cameras.push(r.number); } catch (e) { /* not a camera */ } }
    out.cameras.sort((a, b) => a - b);
    // the ports (Effects left out; the wasm's lists given)
    const texts = new Map();
    for (const [n, b] of view.inis()) if (n.toLowerCase() !== EFF) texts.set(n, b.toString('latin1'));
    const copies = new Map(fx.effects.map(e => [e.number, !!e.usable]));
    const pkey = sha([...texts].map(([n, t]) => n + '\0' + sha(t)).join('\n') + '|' + JSON.stringify([...copies]) + '|' + JSON.stringify(snd));
    let pr = this.port_cache.get(pkey);
    if (!pr) {
      const shared = new Map([['effect_copies', copies], ['sound_handles', snd]]);
      const probs = check_folder(texts, null, shared);
      const P = [];
      for (const [f, list] of probs) for (const p of list) P.push(f + ':' + p.line + ': ' + p.text);
      const sh = {};
      for (const [k, v] of shared) if (k !== 'texts' && k !== 'effect_copies' && k !== 'sound_handles') sh[k] = JSON.stringify(plain(v, 0));
      pr = { ports: P.sort(), shared: sh, spells_loaded: [...(shared.get('spells_loaded') || [])].map(Number).sort((a, b) => a - b) };
      if (this.port_cache.size > 64) this.port_cache.clear();
      this.port_cache.set(pkey, pr);
    }
    out.ports = pr.ports; out.shared = pr.shared; out.spells_loaded = pr.spells_loaded;
    out.digest = sha(JSON.stringify([out.effects, out.effect_problems, out.sounds, out.sound_problems, out.scripts, out.cameras, out.ports, out.shared]));
    return out;
  }
}

const multiset_diff = (a, b) => {           // the items of a not matched in b (with repeats)
  const m = new Map();
  for (const x of b) m.set(x, (m.get(x) || 0) + 1);
  const out = [];
  for (const x of a) { const n = m.get(x) || 0; if (n) m.set(x, n - 1); else out.push(x); }
  return out;
};
const num_of = j => JSON.parse(j).number;

// before -> after must differ by exactly `expect` = {effects: [{number, name}], spell: number|null, spell_animation, cameras: [n]}
// (an install), or by exactly its removal (an uninstall: pass removing = true and the same expect). {ok, diffs, summary}
function in_ranges(problem, ranges) {
  const m = /^([^:]+):(\d+):/.exec(String(problem));
  if (!m) return false;
  const ln = Number(m[2]);
  return ranges.some(r => r.file.toLowerCase() === m[1].toLowerCase() && ln >= r.first && ln <= r.last);
}
export function compare(before, after, expect, removing) {
  const [A, B] = removing ? [after, before] : [before, after];           // A: without the project, B: with it
  const diffs = [];
  const want = new Set((expect.effects || []).map(e => e.number));
  const gone = multiset_diff(A.effects, B.effects);
  if (gone.length) diffs.push('effect entries changed or lost: ' + gone.slice(0, 4).map(j => '0x' + num_of(j).toString(16)).join(', '));
  const added = multiset_diff(B.effects, A.effects);
  const addedN = added.map(num_of);
  for (const n of addedN) if (!want.has(n)) diffs.push('an effect entry not of this project: 0x' + n.toString(16));
  for (const e of expect.effects || []) {
    const j = added.find(x => num_of(x) === e.number);
    if (!j) { diffs.push('0x' + e.number.toString(16) + ' is not ' + (removing ? 'removed' : 'added') + ' by the readers'); continue; }
    if (e.loose && removing) continue;          // (0.3.1) its script was removed by hand: only the number must go
    const o = JSON.parse(j);
    if (!o.usable || !o.play || String(o.name).toLowerCase() !== String(e.name).toLowerCase()) diffs.push('0x' + e.number.toString(16) + ' is not a usable native effect playing ' + e.name);
    const sc = B.scripts[e.number];
    if (!sc || sc === 'missing' || !sc.usable) diffs.push('0x' + e.number.toString(16) + ': its script ' + e.name + ' is ' + (sc === 'missing' || !sc ? 'not found' : 'refused') + ' by the DLL\'s reader');
  }
  // (S3d) the sound handles: B must add exactly the project's (id, name, channel), each usable; nothing else changes
  const hAdded = multiset_diff(B.sounds, A.sounds).map(j => JSON.parse(j));
  const hKeep = [];
  for (const x of expect.sounds || []) {
    const k = hAdded.findIndex(h => h.id === x.id);
    if (k < 0) { diffs.push('sound handle ' + x.id + ' is not ' + (removing ? 'removed' : 'added') + ' by the readers'); continue; }
    const h = hAdded.splice(k, 1)[0];
    if (!h.usable || (x.name && String(h.name).toLowerCase() !== String(x.name).toLowerCase()) || (x.channel && h.channel !== x.channel)) diffs.push('sound handle ' + x.id + ' is not a usable handle ' + (x.name || '') + (x.channel ? ' on channel ' + x.channel : ''));
    hKeep.push(h);
  }
  const strip = (list) => { const ids = new Set(hKeep.map(h => h.id)); return list.filter(j => !ids.has(JSON.parse(j).id)); };
  for (const [what, a, b] of [['effects file problems', A.effect_problems, B.effect_problems], ['sound handles', strip(A.sounds), strip(B.sounds)], ['sound problems', A.sound_problems, B.sound_problems], ['other files\' problems (SpellExt Config\'s readers)', A.ports, B.ports]]) {
    let extra = multiset_diff(b, a);
    const lost = multiset_diff(a, b);
    // (0.3.1) an uninstall after a part was removed by hand: a problem at a line of a region it removes may vanish
    if (removing && (expect.vanish_ok || []).length) extra = extra.filter(x => !in_ranges(x, expect.vanish_ok));
    if (extra.length) diffs.push(what + ': ' + extra.length + ' ' + (removing ? 'would vanish' : 'new') + ': ' + extra.slice(0, 3).map(x => x.slice(0, 160)).join(' | '));
    if (lost.length) diffs.push(what + ': ' + lost.length + ' ' + (removing ? 'new' : 'would vanish') + ' (a reference changed meaning): ' + lost.slice(0, 3).map(x => x.slice(0, 160)).join(' | '));
  }
  for (const [n, d] of Object.entries(A.scripts)) if (JSON.stringify(B.scripts[n]) !== JSON.stringify(d)) diffs.push('the script of 0x' + Number(n).toString(16) + ' reads differently');
  if (JSON.stringify(A.cameras) !== JSON.stringify(B.cameras)) diffs.push('the cameras read differently');
  const wantSp = expect.spell ? [expect.spell] : [];
  const spAdd = B.spells_loaded.filter(n => !A.spells_loaded.includes(n)), spLost = A.spells_loaded.filter(n => !B.spells_loaded.includes(n));
  if (spLost.length) diffs.push('spells ' + (removing ? 'added' : 'lost') + ': ' + spLost.join(', '));
  if (JSON.stringify(spAdd) !== JSON.stringify(wantSp)) diffs.push('spells ' + (removing ? 'removed' : 'added') + ': ' + (spAdd.join(', ') || 'none') + ' (expected ' + (wantSp.join(', ') || 'none') + ')');
  for (const k of new Set([...Object.keys(A.shared), ...Object.keys(B.shared)])) {
    if (k === 'spells_loaded') continue;
    if (A.shared[k] !== B.shared[k] && !(expect.spell && SPELL_LISTS.has(k))) diffs.push('the readers\' shared list ' + k + ' differs');
  }
  if (expect.spell && !removing) {
    if (expect.spell_animation !== undefined && !B.effects.some(j => { const o = JSON.parse(j); return o.number === expect.spell_animation && o.usable; })) diffs.push('the test spell\'s animation 0x' + expect.spell_animation.toString(16) + ' does not resolve');
    for (const c of expect.cameras || []) if (!(c < GAME_CAMERAS || B.cameras.includes(c))) diffs.push('camera 0x' + c.toString(16) + ' is neither the game\'s nor in cameras\\');
  }
  return { ok: diffs.length === 0, diffs,
           summary: { effects: A.effects.length, effects_after: B.effects.length, spells: A.spells_loaded.length, spells_after: B.spells_loaded.length, ports: A.ports.length,
                      ports_list: A.ports.slice(0, 40), effect_problems: A.effect_problems.length } };
}
// the shared lists a test spell may change besides spells_loaded (filled in from the RUN: see tests/s2)
export const SPELL_LISTS = new Set();      // RUN (S2): a test spell changes only spells_loaded
