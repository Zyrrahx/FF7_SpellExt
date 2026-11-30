// exporter.js - export a project to a folder (S1_PLAN 8; DESIGN 4.1): everything is built and checked IN MEMORY here
// (the worker, read only on the target config); main's write gate writes the files only when every check passed.
//   numbers: effects from 0x600 (no [effect N] of the target defines it, no spell's animation/animation_all and no limit's
//            spell_effects `effect 0xNNN` names it), spells from 3200 (no section of Spells or SpellNames holds it); no
//            new sound handles in S1 (S3: from 54845, 54841-54844 being Telluric Fury's)
//   names:   copy mode: PREFIX_ + the source's name, cut to 31 (the play name's rule), unique against the target's
//            effects\ folder (any case) and every play = of its effects file
//   checks:  1 each script read the DLL's way with its section: no refusal (notes listed); 2 the cast-time file checks
//            (filechecks.js) on the files the DLL's order finds, each file found (else the DLL's own sentence);
//            3 the target's effects file with the export's region appended, read by the wasm: a problem in "after"
//            not in "before" refuses; 4 the budgets at 1-6 targets (a list, not a refusal)
//   files:   manifest.json, ini/effects.ini (the region, CRLF), ini/spells.ini (a test spell, only when asked),
//            effects/NAME.txt (byte for byte the project's), report.txt
// (S2) the numbers, names and prefix come from core/numbers.js (the installer's allocator), and the regions from
// core/regions.js: the export's ini/*.ini hold exactly the text an install appends (in the file's line end).
import { clips_problems } from './sound/clips.js';
import crypto from 'node:crypto';
import nodePath from 'node:path';
import * as G from './shared/grammar.js';
import { sections } from './effectsini.js';
import { read_effect, latin1_bytes } from './reading.js';
import { find_ci } from './readgate.js';
import { asked_name } from './effectfiles.js';
import { file_checks, morph_checks, morph_shape_checks } from './filechecks.js';

import { EDITOR_VERSION, effects_region, spell_region, to_eol } from './regions.js';
import * as N from './numbers.js';
import { DiskView } from './targetview.js';
import { ReadGate } from './readgate.js';
import { spell_keys } from './testspell.js';
import { build_all } from './assets/assets.js';
export { EDITOR_VERSION };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const NAME_OK = /^[A-Za-z0-9_-]{1,31}$/;

function ini_lines(text) {
  const out = [];
  for (const l of G.lines(text)) out.push({ n: l.number, body: text.slice(l.start, l.stop) });
  return out;
}
// the numbers a Spells file's animation / animation_all name, and a Limits file's `effect 0xNNN`
export function referenced_effects(spells_text, limits_text) {
  const used = new Set();
  for (const l of ini_lines(spells_text || '')) {
    const m = /^(animation|animation_all)\s*=\s*(\S+)/i.exec(l.body);
    if (m) { const [ok, q, v] = G.parse_number(m[2], 0, m[2].length); if (ok && q === m[2].length) used.add(v); }
  }
  for (const l of ini_lines(limits_text || '')) {
    if (!/^spell_effects\s*=/i.test(l.body)) continue;
    for (const m of l.body.matchAll(/\beffect\s+(0x[0-9a-fA-F]+|\d+)/gi)) { const [ok, q, v] = G.parse_number(m[1], 0, m[1].length); if (ok && q === m[1].length) used.add(v); }
  }
  return used;
}
export function spell_sections(text) {
  const used = new Set();
  for (const l of ini_lines(text || '')) { const m = /^\[\s*(\d+)\s*\]/.exec(l.body); if (m) used.add(Number(m[1])); }
  return used;
}

export class Exporter {
  constructor(session) { this.s = session; }
  cfg() { if (!this.s.cfg) throw new Error('no SpellExtConfig folder is open: the export is checked against one'); return this.s.cfg; }
  read_cfg_file(name) { const c = this.cfg(); const p = find_ci(c.gate, c.config_dir, name); return p ? { path: p, bytes: c.gate.read(p) } : null; }

  // the target as numbers.js reads it (fresh from disk, read only)
  view() {
    const c = this.cfg();
    const gate = new ReadGate([c.config_dir, c.mod_dir, c.game].filter(Boolean));
    const v = new DiskView(gate, { config_dir: c.config_dir, mod_dir: c.mod_dir, game: c.game,
                                    lgp_names: () => { this.s.find_asset('__none__', ''); return c.lgp ? c.lgp.list().map(x => x[0]) : []; } });
    return v;
  }
  // the free numbers in the target, and why (numbers.js: the installer's rules)
  numbers(o) {
    const c = this.cfg(), opt = o || {};
    const v = this.view();
    const fx = this.s.sx.effects(v.ini('FF7_SpellExt_Effects.ini') || c.ini);
    this.s.sx.effects(c.ini);                         // the session's own list back
    const fe = N.free_effects(v, fx, opt.count || 4, new Set(opt.also || []));
    const fs = N.free_spells(v, opt.count || 2);
    const checked = [...v.inis()].map(([n, b]) => ({ file: n, sha256: sha(b) }));
    const out = { effects: fe.list.map(x => x.n), spells: fs.list.map(x => x.n), defined: fx.effects.length, referenced: [...fe.taken.keys()].filter(n => n >= 0x100).length, spells_used: fs.taken.size, checked,
             sound_handles_from: N.SOUND_FROM, cap: fe.cap,
             why: 'effects from 0x600: no [effect] section, no animation/effect reference in any ini, enemy or scene file, no manifest names it; spells from 3200: no section of Spells, Spells_Test or SpellNames, no spell/mix reference, no manifest' };
    Object.defineProperty(out, 'view', { value: v, enumerable: false });     // for build(); not sent to the page
    return out;
  }
  // the names already in use (the effects\ folder, any case; every play =)
  names_in_use() { const c = this.cfg(); return N.names_in_use(this.view(), c.effects); }
  prefix_free(prefix) { const c = this.cfg(); return N.prefix_why(this.view(), c.effects, prefix); }
  suggest_prefix(name) { const c = this.cfg(); return N.suggest_prefix(this.view(), c.effects, name); }
  script_name(prefix, source) { const c = this.cfg(); return N.script_name(this.view(), c.effects, prefix, source); }

  // the files a script's file lines name, found the DLL's way (the mod's base/magic, any case; else magic.lgp under the
  // script's folder =; a model's .P and textures likewise; a morph file in SpellExtConfig\effects)
  finder(folder) {
    const s = this.s;
    const cache = new Map();
    return (name) => {
      if (cache.has(name)) return cache.get(name);
      const got = s.find_asset(asked_name(name), folder);
      const v = got ? { bytes: got.bytes, from: got.from, path: got.path } : null;
      cache.set(name, v);
      return v;
    };
  }
  find_morph(name) { const pm = this.s.pending_morphs ? this.s.pending_morphs.get(String(name).toUpperCase()) : null; if (pm) return Buffer.from(pm.bytes); const c = this.cfg(); const eff = find_ci(c.gate, c.config_dir, 'effects'); const p = eff ? find_ci(c.gate, eff, name) : null; return p ? c.gate.read(p, 17 << 20) : null; }

  // one effect's checks 1, 2 and 4: {ok, refusals, notes, files, morphs, needs, budgets}
  check_effect(fx) {
    const sx = this.s.sx;
    const r = read_effect(sx, fx.script, fx.section, fx.number);
    const out = { name: fx.name, number: fx.number, ok: r.ok && r.section_ok, verdict: r.verdict, refusals: r.problems.filter(p => p[1]), notes: r.problems.filter(p => !p[1]),
                  section_problems: r.section_problems, files: [], morphs: [], needs: [], budgets: [], loop: r.script.loop };
    if (!out.ok) return out;
    const s = sx.scriptEd(latin1_bytes(fx.script));
    const find = this.finder(s.folder);
    const seen = new Map();
    const want = (name) => { const f = find(name); if (!seen.has(name)) seen.set(name, f); return f ? f.bytes : null; };
    const rsd_ply = (name, bytes) => sx.rsdPly(name, bytes).ply;
    // the reading again (rsdPly does not change it, but each check must see the script's own items)
    sx.scriptEd(latin1_bytes(fx.script));
    out.files = file_checks(sx, s, want, (n, b) => { const p = rsd_ply(n, b); sx.scriptEd(latin1_bytes(fx.script)); return p; });
    sx.scriptEd(latin1_bytes(fx.script));
    out.morphs = morph_shape_checks(sx, morph_checks(sx, s, (n) => this.find_morph(n)));
    for (const [name, f] of seen) out.needs.push({ name, found: f ? f.from : null, path: f ? f.path : null, sha256: f ? sha(f.bytes) : null });
    for (const m of out.morphs) out.needs.push({ name: m.morph, found: m.ok ? 'effects' : null, path: null, sha256: null });
    const missing = out.needs.filter(n => !n.found);
    if (missing.length) { out.ok = false; out.missing = missing.map(n => 'the file ' + n.name + ' is not found (in the mod\'s base/magic, the game\'s magic.lgp under folder ' + s.folder + ', or SpellExtConfig\\effects)'); }
    if (out.files.some(f => !f.ok) || out.morphs.some(m => !m.ok)) out.ok = false;
    // budgets with 1-6 targets (the draws past 128 sprites / 256 models / 16 fills a frame are not drawn: listed)
    for (let t = 1; t <= 6; t++) {
      sx.scriptEd(latin1_bytes(fx.script));
      out.files.forEach((f, i) => { if (!f.model && f.pages > 0) sx.setPages(i, f.pages); });
      sx.framesBegin(((1 << t) - 1) << 4, 0);
      const end = sx.framesEnd();
      let sp = 0, md = 0, fl = 0, at = [0, 0, 0];
      for (let f = 0; f < end; f++) {
        const fr = sx.frame(f);
        if (!fr.d) continue;
        const a = fr.d.filter(d => d[0] === 1).length, b = fr.d.filter(d => d[0] === 4).length, c = fr.fl ? fr.fl.length : 0;
        if (a > sp) { sp = a; at[0] = f; } if (b > md) { md = b; at[1] = f; } if (c > fl) { fl = c; at[2] = f; }
      }
      out.budgets.push({ targets: t, sprites: sp, sprite_frame: at[0], models: md, model_frame: at[1], fills: fl, fill_frame: at[2], over: sp > 128 || md > 256 || fl > 16 });
    }
    return out;
  }

  // the region an install appends (regions.js), CRLF as the effects file
  region(fxs, project, sounds) { return to_eol(effects_region(project.id, fxs[0].name, fxs, sounds), '\r\n'); }
  // check 3: the whole effects file before and after, in memory
  merged_check(region) {
    const c = this.cfg(), sx = this.s.sx;
    const before = c.ini.toString('latin1');
    const join = before + (before.endsWith('\n') || !before.length ? '' : '\r\n') + '\r\n' + region;
    const b = sx.effects(latin1_bytes(before)), bp = b.problems.map(p => p.text);
    const a = sx.effects(latin1_bytes(join)), ap = a.problems.map(p => p.text);
    sx.effects(c.ini);                               // the session's own list back (its sections' k indices)
    const added = ap.filter(t => { const i = bp.indexOf(t); if (i < 0) return true; bp.splice(i, 1); return false; });
    return { ok: added.length === 0, added, before: b.effects.length, after: a.effects.length, after_effects: a.effects };
  }

  // the whole export, in memory: {ok, refused, files: [{name, bytes}], report, manifest}
  build(project, o) {
    const c = this.cfg(), opt = o || {};
    const refused = [];
    const nums = this.numbers({ count: project.effects.length + 2 });
    let free = nums.effects.slice();
    const fxs = project.effects.map(e => {
      let number = e.number;
      if (number === 'auto' || number === undefined || number === null) number = free.shift();
      else { number = typeof number === 'string' ? parseInt(number, 16) : number; free = free.filter(n => n !== number); }
      return { id: e.id, name: e.name, number, script: e.script, section: e.section, mode: (e.origin && e.origin.mode) || 'copy', origin: e.origin || null };
    });
    for (const fx of fxs) {
      if (!NAME_OK.test(fx.name)) refused.push(fx.name + ': a script name is 1-31 letters, digits, _ and -');
      if (fx.mode === 'copy' && this.names_in_use().has(fx.name.toLowerCase())) refused.push(fx.name + ': an installed script or play = already has this name (copy mode needs a new one)');
      if (fx.mode === 'copy' && c.effects.effects.some(e => e.number === fx.number)) refused.push('0x' + fx.number.toString(16) + ': the target already defines this effect');
      // the section's play = is the project's script name (the section text keeps the rest as written)
      fx.section = set_play(fx.section, fx.name);
    }
    // (S3) the clips: provisional numbers (the install sets the real ones), rendered and encoded; the scripts read with them
    const clips = project.sounds || [], sounds = [], sfx_files = [];
    if (clips.length) {
      refused.push(...clips_problems(clips));
      const pend = this.s.set_pending(clips);
      refused.push(...pend.problems);
      for (const l of pend.list) {
        const clip = clips.find(x => x.id === l.id);
        const r = this.s.bank ? this.s.bank.render(clip, l.number) : { problem: 'the sound encoder is not loaded' };
        if (!r.ogg || r.problem) { refused.push(r.problem); continue; }
        sounds.push(Object.assign({}, l, { sha256: r.sha256, bytes: r.bytes, frames: r.frames, rate: r.rate, channels: r.channels }));
        sfx_files.push({ name: 'sfx/' + l.number + '.ogg', bytes: r.ogg });
      }
      this.s.use_handles();
    }
    // (S4) the project's assets, built from their sources; the checks find them first (the session's pending overlay)
    const built = this.s.abank ? build_all(this.s.abank, project.assets || []) : { files: [], problems: (project.assets || []).length ? ['the asset builder is not loaded'] : [] };
    refused.push(...built.problems);
    this.s.set_assets(built.files);
    const checks = fxs.map(fx => this.check_effect(fx));
    checks.forEach(ch => { if (!ch.ok) refused.push(ch.name + ': ' + (ch.refusals.length ? 'line ' + ch.refusals[0][0] + ': ' + ch.refusals[0][2] : ch.missing ? ch.missing[0] : (ch.files.find(f => !f.ok) || ch.morphs.find(m => !m.ok) || {}).why || ch.verdict)); });
    const region = this.region(fxs, project, sounds);
    const merged = this.merged_check(region);
    if (!merged.ok) refused.push('the effects file with this pack appended has new problems: ' + merged.added.slice(0, 3).join('; '));
    for (const fx of fxs) { const e = merged.after_effects.find(x => x.number === fx.number && x.name === fx.name); if (!e || !e.usable || !e.play) refused.push('0x' + fx.number.toString(16) + ': not usable in the effects file with this pack appended'); }
    let spellText = null, spellNumber = null;
    if (project.spell && project.spell.make && fxs.length) {
      spellNumber = project.spell.number && project.spell.number !== 'auto' ? Number(project.spell.number) : nums.spells[0];
      const single = fxs.find(f => f.id === project.spell.single) || fxs[0], all = fxs.find(f => f.id === project.spell.all && f !== single) || null;
      const origin = single.origin && single.origin.number ? parseInt(single.origin.number, 16) : null;
      const sp = spell_keys(nums.view, spellNumber, Object.assign({ source: (single.origin && single.origin.script) || single.name }, single), all, origin);
      if (project.spell.name && project.spell.name !== project.name && project.spell.name !== single.name) sp.name = project.spell.name;
      spellText = to_eol(spell_region(project.id, fxs[0].name, sp), '\r\n');
    }
    const files = [];
    const date = project.saved || '';
    for (const fx of fxs) files.push({ name: 'effects/' + fx.name + '.txt', bytes: latin1_bytes(fx.script) });
    files.push({ name: 'ini/effects.ini', bytes: latin1_bytes(region) });
    files.push(...sfx_files);
    // (S4) magic/NAME (the mod's base\magic) and effects/NAME.MRF (SpellExtConfig\effects): DESIGN 4.1's layout
    for (const f of built.files) files.push({ name: (f.kind === 'mrf' ? 'effects/' : 'magic/') + f.name, bytes: f.bytes });
    if (spellText) files.push({ name: 'ini/spells.ini', bytes: latin1_bytes(spellText) });
    const manifest = {
      format: 'spellext-effect-export', version: 1, project: project.id, project_name: project.name, editor: EDITOR_VERSION, saved: date,
      target: { config: c.config_dir, checked: nums.checked },
      effects: fxs.map((fx, i) => ({ name: fx.name, number: '0x' + fx.number.toString(16), mode: fx.mode, origin: fx.origin,
                                     script: 'effects/' + fx.name + '.txt', script_sha256: sha(latin1_bytes(fx.script)), needs: checks[i].needs })),
      spell: spellText ? { number: spellNumber, file: 'ini/spells.ini' } : null,
      sounds: sounds.map(x => ({ clip: x.id, handle: x.handle, number: x.number, channel: x.channel, file: 'sfx/' + x.number + '.ogg', sha256: x.sha256, frames: x.frames, rate: x.rate, channels: x.channels, number_note: 'provisional: the install takes the first free number' })),
      assets: built.files.map(f => ({ asset: f.asset, file: (f.kind === 'mrf' ? 'effects/' : 'magic/') + f.name, kind: f.kind, sha256: f.sha256, bytes: f.bytes.length })),
      files: [],
    };
    const report = report_text(project, fxs, checks, merged, nums, refused, spellNumber, sounds, this.s.route ? this.s.route_view() : null, built.files);
    files.push({ name: 'report.txt', bytes: latin1_bytes(report) });
    manifest.files = files.map(f => ({ name: f.name, sha256: sha(Buffer.from(f.bytes)), bytes: f.bytes.length }));
    files.unshift({ name: 'manifest.json', bytes: latin1_bytes(JSON.stringify(manifest, null, 1) + '\n') });
    return { ok: refused.length === 0, refused, files, report, manifest, numbers: nums, checks, merged: { ok: merged.ok, added: merged.added, before: merged.before, after: merged.after } };
  }
}

// the section's play = line set to `name` (the first play = line's value replaced; one added when none)
export function set_play(text, name) {
  const L = text.split('\n');
  for (let i = 0; i < L.length; i++) {
    const b = L[i].replace(/\r$/, ''), stop = G.comment_stop(b, 0, b.length), [s, e] = G.trim(b, 0, stop);
    if (s === e) continue;
    const [ks, ke, vs, ve, eq] = G.split_key(b, s, e);
    if (eq && G.word_is(b, ks, ke, 'play')) { L[i] = b.slice(0, vs) + name + b.slice(ve) + (L[i].endsWith('\r') ? '\r' : ''); return L.join('\n'); }
  }
  return 'play = ' + name + '\r\n' + text;
}

function report_text(project, fxs, checks, merged, nums, refused, spellNumber, sounds, route, assets) {
  const L = [];
  L.push('SpellExt Effect Editor ' + EDITOR_VERSION + ': export of "' + project.name + '" (project ' + project.id + ')');
  L.push('Nothing was installed (Install... in the editor installs a project into the opened SpellExtConfig).');
  L.push('');
  L.push(refused.length ? 'REFUSED: nothing was written (' + refused.length + ' problem(s))' : 'All checks passed.');
  for (const r of refused) L.push('  - ' + r);
  L.push('');
  L.push('Numbers: ' + nums.why + '.');
  L.push('  checked against: ' + nums.checked.map(c => c.file + ' (sha256 ' + c.sha256.slice(0, 16) + '...)').join(', '));
  fxs.forEach((fx, i) => {
    const ch = checks[i];
    L.push('');
    L.push('[effect 0x' + fx.number.toString(16) + '] play = ' + fx.name + ' (' + fx.mode + (fx.origin ? ' of ' + fx.origin.script + ' ' + fx.origin.number : '') + ')');
    L.push('  1. the DLL\'s reading: ' + ch.verdict + (ch.notes.length ? '; ' + ch.notes.length + ' note(s)' : ''));
    for (const n of ch.notes.slice(0, 20)) L.push('     note line ' + n[0] + ': ' + n[2]);
    for (const r of ch.refusals.slice(0, 20)) L.push('     REFUSED line ' + r[0] + ': ' + r[2]);
    if (ch.loop) L.push('     loop keys: ' + (ch.loop.on ? 'the loop plays (' + (ch.loop.intro_a >= 0 ? 'intro ' + ch.loop.intro_a + '-' + ch.loop.intro_b + ', ' : '') + 'loop ' + ch.loop.a + '-' + ch.loop.b + ')' : 'the loop is off (a cast only)'));
    L.push('  2. the cast-time file checks (the DLL\'s own tests on the files found):');
    for (const f of ch.files) L.push('     file ' + f.i + ' ' + f.name + ': ' + (f.ok ? 'ok' : 'BAD: ' + f.why) + (f.model ? '' : ' (palettes ' + f.palettes + ', pages ' + f.pages + ')'));
    for (const m of ch.morphs) L.push('     morph ' + m.morph + ': ' + (m.ok ? 'ok (' + m.verts + ' vertices, ' + m.sets + ' sets)' : 'BAD: ' + m.why));
    L.push('     needs (not carried by this pack; an install checks they are still there):');
    for (const n of ch.needs) L.push('       ' + n.name + ': ' + (n.found ? n.found + (n.path ? ' ' + n.path : '') : 'NOT FOUND'));
    L.push('  4. budgets (the draws past them are not drawn; the DLL logs it):');
    for (const b of ch.budgets) L.push('     ' + b.targets + ' target(s): ' + b.sprites + ' sprites at frame ' + b.sprite_frame + ' (of 128), ' + b.models + ' models (of 256), ' + b.fills + ' fills (of 16)' + (b.over ? '  OVER' : ''));
  });
  L.push('');
  L.push('3. The target\'s effects file with this pack appended (in memory): ' + (merged.ok ? 'no new problem' : 'NEW PROBLEMS: ' + merged.added.join('; ')) + ' (' + merged.before + ' sections before, ' + merged.after + ' after).');
  if (spellNumber) L.push('Test spell: [' + spellNumber + '] in ini/spells.ini (an install appends it).');
  for (const x of sounds || []) L.push('Sound: [sound ' + x.number + '] ' + x.handle + ', channel ' + x.channel + ': sfx/' + x.number + '.ogg, ' + x.frames + ' frames at ' + x.rate + ' Hz, ' + (x.channels === 1 ? 'mono' : 'stereo') + ', Ogg Vorbis, sha256 ' + x.sha256 +
    ' (route: FFNx external -> <mod>\\base\\sfx\\' + x.number + '.ogg' + (route ? (route.settings.external ? '; external sounds ON here (' + route.settings.from.external + ')' : '; external sounds OFF here: SILENT in game') + (route.settings.centred ? '; centred in game' : '') : '') + '; the number is provisional: an install takes the first free one)');
  for (const f of assets || []) L.push('Asset ' + f.asset + ': ' + (f.kind === 'mrf' ? 'effects/' : 'magic/') + f.name + ', ' + f.bytes.length + ' bytes, sha256 ' + f.sha256 + asset_detail(f) +
    (f.kind === 'mrf' ? ' (an install writes it into SpellExtConfig\\effects)' : ' (an install writes it into the mod\'s base\\magic, created only; start the game again from 7th Heaven to see a new file)'));
  L.push('');
  L.push('What an install does: append ini/effects.ini\'s region to FF7_SpellExt_Effects.ini' + (spellNumber ? ' and ini/spells.ini\'s to FF7_SpellExt_Spells.ini' : '') + ' (each in the file\'s own line end), copy effects/*.txt into SpellExtConfig\\effects, check the needed files again; then start the game.');
  L.push('A sketch of what the game draws was shown in the editor; this pack was not seen in the game.');
  return L.join('\r\n') + '\r\n';
}

// (S4) a built file's own numbers for the report (read back from its bytes)
function asset_detail(f) {
  const b = Buffer.from(f.bytes);
  try {
    if (f.kind === 'tex') return '; ' + b.readUInt32LE(0x3c) + ' x ' + b.readUInt32LE(0x40) + ', ' + b.readUInt32LE(0x30) + ' palette row(s)';
    if (f.kind === 's') return '; ' + b.readUInt32LE(4) + ' page(s)';
    if (f.kind === 'p') return '; ' + b.readUInt32LE(12) + ' vertices, ' + b.readUInt32LE(36) + ' polygons, ' + b.readUInt32LE(52) + ' group(s)' + (b.readUInt32LE(56) ? ', a box' : '');
    if (f.kind === 'mrf') return '; ' + b.readUInt32LE(12) + ' vertices x ' + b.readUInt32LE(16) + ' sets';
  } catch (e) { return ''; }
  return '';
}
