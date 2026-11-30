// installplan.js - the install core's planning half (S2_PLAN 2-5, 8, 9), run in the worker (it holds the wasm). READ
// ONLY: everything is read fresh from the target through the session's read gate and computed in memory; main's
// install gate writes it later, behind the consent and the running-game check (core/installer.js).
//   plan_install(session, project, o)    the list: numbers (why each is free), the new files, the regions, the backup,
//                                        the whole-config check before/after (in memory), the DLL's features, the
//                                        cast-time file checks on the target's files, the running check (early)
//   plan_uninstall(session, id)          the exact uninstall: exactly-once regions, unchanged scripts, the check
//   plan_reinstall(session, project, o)  both in one, with the same numbers
//   verify_on_disk(session, digest)      the readers again on the files as written
import nodePath from 'node:path';
import crypto from 'node:crypto';
import { ReadGate, find_ci } from './readgate.js';
import { DiskView, Overlay, sha } from './targetview.js';
import { WholeCheck, compare } from './wholecheck.js';
import * as N from './numbers.js';
import * as F from './features.js';
import { EDITOR_VERSION, effects_region, spell_region, append_text, spell_clean_name } from './regions.js';
import { Exporter, set_play } from './exporter.js';
import { check_now } from './procs.js';
import { plan_uninstall_files, manifest_read, MANIFEST } from './installer.js';
import { spell_keys } from './testspell.js';
import { clips_problems, sfx_clash, sound_sections } from './sound/clips.js';
import * as R from './sound/route.js';
import { sfx_number_of } from './sound/clips.js';
import { build_all, MAGIC_NAME, MRF_NAME } from './assets/assets.js';
import { write_order, is_asset } from './installer.js';

const NAME_OK = /^[A-Za-z0-9_-]{1,31}$/;
const L1 = s => Buffer.from(s, 'latin1');
const hex = n => '0x' + n.toString(16);

// the read-only io over a view's folder (for the uninstall's exactly-once test at plan time)
export function view_io(view) {
  const g = view.gate || (view.base && view.base.gate);
  const root = view.config_dir;
  // (S3d) '@sfx/N.ogg' is <mod>/base/sfx/N.ogg (the install gate's sfx root); find gives its name as on disk
  const resolve = (rel) => {
    let d = root, parts = rel.split('/');
    if (parts[0] === '@sfx') { d = view.mod_dir; parts = ['base', 'sfx'].concat(parts.slice(1)); }
    if (parts[0] === '@magic') { d = view.mod_dir; parts = ['base', 'magic'].concat(parts.slice(1)); }
    for (const p of parts) { d = d ? find_ci(g, d, p) : null; }
    return d;
  };
  return { read: rel => { const p = resolve(rel); try { return p && !g.isDir(p) ? g.read(p, 32 << 20) : null; } catch (e) { return null; } },
           find: rel => { const p = resolve(rel); return p ? (rel.startsWith('@sfx/') ? '@sfx/' + nodePath.basename(p) : rel.startsWith('@magic/') ? '@magic/' + nodePath.basename(p) : /\.MRF$/i.test(rel) ? 'effects/' + nodePath.basename(p) : rel) : null; } };
}

export class Planner {
  constructor(session, o) {
    this.s = session; this.sx = session.sx; this.wc = new WholeCheck(session.sx);
    this.literals = (o && o.literals) || [];
    this.dll_given = (o && o.dll) || null;             // the Self-test's T10b only: {path, bytes_buf} of its witness sample
  }
  view() {
    const c = this.s.cfg;
    if (!c) throw new Error('no SpellExtConfig folder is open: the install target is the opened one');
    const gate = new ReadGate([c.config_dir, c.mod_dir, c.game].filter(Boolean));
    const v = new DiskView(gate, { config_dir: c.config_dir, mod_dir: c.mod_dir, game: c.game,
                                    lgp_names: () => { this.s.find_asset('__none__', ''); return c.lgp ? c.lgp.list().map(x => x[0]) : []; } });
    v.gate = gate;
    return v;
  }
  dll() {
    if (this.dll_given) { const b = this.dll_given.bytes_buf; return { path: this.dll_given.path, bytes_buf: b, bytes: b.length, sha256: sha(b) }; }
    const c = this.s.cfg;
    for (const [dir, name] of F.dll_candidates(c.mod_dir, c.game)) {
      const g = new ReadGate([dir]);
      const p = find_ci(g, dir, name);
      if (!p) continue;
      try { const b = g.read(p, 64 << 20); return { path: p, bytes_buf: b, bytes: b.length, sha256: sha(b) }; } catch (e) { /* next */ }
    }
    return null;
  }

  // ---------------------------------------------------------------- install
  // project: {id, name, prefix, spell: {make, name, number}, sounds, effects: [{id, name, number, script, section, origin}]}
  // o: {spell: bool (make a test spell), spell_name, fixed: {effects: {id: n}, spell: n} (reinstall), view (an overlay)}
  plan_install(project, o) {
    const opt = o || {};
    const sx = this.sx;
    const refused = [], notes = [];
    const running = opt.running || check_now();
    const view = opt.view || this.view();
    const effB = view.ini('FF7_SpellExt_Effects.ini');
    if (!effB) throw new Error('no FF7_SpellExt_Effects.ini in the target');
    const spB = view.ini('FF7_SpellExt_Spells.ini');
    const fxList = sx.effects(effB), snd = sx.sounds(effB);
    if (!project || !project.id || !/^[A-Za-z0-9_-]{1,40}$/.test(project.id)) throw new Error('a project without an id');
    if (!Array.isArray(project.effects) || !project.effects.length) throw new Error('a project without effects');
    // (S3d) the project's clips: numbers, names, the rendered .ogg files (plan_sounds below)
    const snds_why = [];
    const snds = this.plan_sounds(project, view, snd, opt, refused, notes, snds_why);
    // (S4c) the project's assets: built from their sources, named, checked against every place the game looks
    const ass = this.plan_assets(project, view, refused, notes, snds_why);
    const installed = (() => { try { return manifest_read(view_io(view)); } catch (e) { refused.push(e.message); return { installed: {} }; } })();
    if (installed.installed[project.id] && !opt.view) refused.push('this project is installed already (' + (installed.installed[project.id].state || '') + '): Uninstall or Reinstall it from the Installed tab');
    // numbers
    const nEff = project.effects.length;
    const fixedE = (opt.fixed && opt.fixed.effects) || {};
    const want = project.effects.filter(e => fixedE[e.id] === undefined && (e.number === 'auto' || e.number === undefined || e.number === null)).length;
    const fe = N.free_effects(view, fxList, Math.max(1, want));
    if (fe.cap) refused.push(fe.cap);
    const freeE = fe.list.slice();
    const why = snds_why.slice();
    const fxs = project.effects.map(e => {
      let number;
      if (fixedE[e.id] !== undefined) number = fixedE[e.id];
      else if (e.number === 'auto' || e.number === undefined || e.number === null) { const f = freeE.shift(); number = f ? f.n : null; }
      else number = typeof e.number === 'string' ? parseInt(e.number, 16) : e.number;
      if (number === null || !Number.isInteger(number)) { refused.push(e.name + ': no free effect number from 0x600'); number = -1; }
      else if (fe.taken.has(number)) refused.push(hex(number) + ' is taken: ' + fe.taken.get(number));
      else why.push(hex(number) + ' (' + e.name + '): free (no [effect] section, no animation/effect reference in any ini, enemy or scene file, no manifest names it)');
      const mode = (e.origin && e.origin.mode) || 'copy';
      return { id: e.id, name: e.name, number, script: e.script, section: set_play(e.section, e.name), mode, origin: e.origin || null,
               source: (e.origin && e.origin.script) || e.name };
    });
    const used = N.names_in_use(view, fxList);
    for (const fx of fxs) {
      if (fx.mode !== 'copy') refused.push(fx.name + ': install makes a copy; an installed effect is not changed (replace mode is not installed)');
      if (!NAME_OK.test(fx.name)) refused.push(fx.name + ': a script name is 1-31 letters, digits, _ and -');
      else if (used.has(fx.name.toLowerCase())) refused.push(fx.name + ': effects\\' + fx.name + '.txt or a play = of that name is there already (any case)');
    }
    if (new Set(fxs.map(f => f.name.toLowerCase())).size !== fxs.length) refused.push('two effects of the project have one name');
    const pw = project.prefix ? N.prefix_why(view, fxList, project.prefix) : null;
    if (project.prefix) notes.push('prefix ' + project.prefix + ': ' + (pw ? pw + ' (S2 writes no asset with it: a note only)' : 'free'));
    // each effect: the DLL's reading, the cast-time file checks on the target's files
    const ex = new Exporter(this.s);
    // (S3d) the scripts are read with the handles the install leaves (the project's [sound N] at their planned numbers)
    sx.sounds(snds.list.length ? Buffer.concat([effB, L1('\r\n' + sound_sections(snds.list).replace(/\n/g, '\r\n'))]) : effB);
    const checks = fxs.filter(f => f.number >= 0).map(fx => ex.check_effect(fx));
    checks.forEach(ch => { if (!ch.ok) refused.push(ch.name + ': ' + (ch.refusals.length ? 'line ' + ch.refusals[0][0] + ': ' + ch.refusals[0][2] : ch.missing ? ch.missing[0] : (ch.files.find(f => !f.ok) || ch.morphs.find(m => !m.ok) || {}).why || ch.verdict)); });
    // the test spell
    let spell = null;
    const makeSpell = opt.spell !== undefined ? !!opt.spell : !!(project.spell && project.spell.make);
    if (makeSpell && fxs.length && fxs[0].number >= 0) {
      const single = fxs.find(f => project.spell && f.id === project.spell.single) || fxs[0];
      const all = fxs.find(f => project.spell && f.id === project.spell.all && f !== single) || null;
      let number = opt.fixed && opt.fixed.spell ? opt.fixed.spell : project.spell && project.spell.number && project.spell.number !== 'auto' ? Number(project.spell.number) : null;
      const fsp = N.free_spells(view, 1);
      if (number === null) { number = fsp.list.length ? fsp.list[0].n : null; }
      if (number === null) refused.push('no free spell number from 3200');
      else if (fsp.taken.has(number)) refused.push('spell ' + number + ' is taken: ' + fsp.taken.get(number));
      else why.push('spell ' + number + ': free (no section of Spells, Spells_Test or SpellNames, no spell/mix reference in any ini, enemy or scene file, no manifest names it)');
      const origin = single.origin && single.origin.number ? parseInt(single.origin.number, 16) : null;
      spell = spell_keys(view, number, single, all, origin);
      if (opt.spell_name) spell.name = spell_clean_name(opt.spell_name, 31);
      if (!spb_ok(spB)) refused.push('no FF7_SpellExt_Spells.ini in the target for the test spell');
    }
    // the regions and the edits (each in its file's own line end)
    const script_names = fxs.map(f => f.name);
    const rname = fxs[0].name;
    const edits = [];
    const regionE = effects_region(project.id, rname, fxs.filter(f => f.number >= 0), snds.list);
    const effName = view.ini_name('FF7_SpellExt_Effects.ini');
    const addE = append_text(effB, regionE);
    edits.push({ file: effName, offset: effB.length, new: addE, before_sha256: sha(effB), after_sha256: sha(Buffer.concat([effB, L1(addE)])), region: regionE, after_line: count_lines(effB) });
    let regionS = null;
    if (spell && spell.number !== null && spB) {
      regionS = spell_region(project.id, rname, spell);
      const addS = append_text(spB, regionS);
      edits.push({ file: view.ini_name('FF7_SpellExt_Spells.ini'), offset: spB.length, new: addS, before_sha256: sha(spB), after_sha256: sha(Buffer.concat([spB, L1(addS)])), region: regionS, after_line: count_lines(spB) });
    }
    const files = write_order(ass.files.concat(snds.files, fxs.map(fx => { const b = L1(fx.script); return { path: 'effects/' + fx.name + '.txt', text: fx.script, sha256: sha(b), bytes: b.length }; })));
    // the whole-config check, in memory: the target as it is, and as the install leaves it
    const before = this.wc.read(view);
    const after_view = new Overlay(view, { inis: Object.fromEntries(edits.map(e => [e.file, Buffer.concat([view.ini(e.file), L1(e.new)])])),
                                           scripts: Object.fromEntries(fxs.map(f => [f.name, L1(f.script)])) });
    const after = this.wc.read(after_view);
    const expect = { effects: fxs.filter(f => f.number >= 0).map(f => ({ number: f.number, name: f.name })), spell: spell ? spell.number : null,
                     spell_animation: spell ? spell.animation : undefined, cameras: spell ? [spell.camera_single, spell.camera_multi].filter(x => x !== null && x !== undefined) : [],
                     sounds: snds.list.map(x => ({ id: x.number, name: x.handle, channel: x.channel })) };
    const check = compare(before, after, expect, false);
    if (!check.ok) refused.push('the whole-config check: ' + check.diffs.slice(0, 4).join('; '));
    // the DLL's features
    const dll = this.dll();
    let feat = null;
    if (!dll) refused.push('no FF7_SpellExt.dll found beside the config (or in the game folder): what it reads cannot be checked, so nothing is installed');
    else {
      feat = F.detect(dll.bytes_buf, this.literals, F.used(fxs, spell, snds.list));
      refused.push(...feat.refused);
      notes.push(...feat.notes);
    }
    if (!running.ok) refused.push(running.message);
    const needs = [].concat(...checks.map(c => c.needs));
    const stamp = 'YYYYMMDD_HHMMSS';
    const plan = {
      kind: 'install', id: project.id, name: project.name, version: EDITOR_VERSION, target: view.config_dir, script_names,
      numbers: { effects: Object.fromEntries(fxs.map(f => [f.id, hex(Math.max(0, f.number))])), spell: spell ? spell.number : null, sounds: Object.fromEntries(snds.list.map(x => [x.id, x.number])) },
      sounds: snds.list.map(x => ({ id: x.id, handle: x.handle, channel: x.channel, number: x.number, sha256: x.sha256, bytes: x.bytes, frames: x.frames, rate: x.rate, channels: x.channels })), route: snds.route,
      files, edits, needs, spell, why, notes, running, assets: ass.list,
      dll: dll ? { path: dll.path, bytes: dll.bytes, sha256: dll.sha256, readers: feat ? feat.readers : null, same: feat ? feat.same : false, checks: feat ? feat.checks : [] } : null,
      check: { ok: check.ok, diffs: check.diffs, summary: check.summary }, after_digest: after.digest, before_digest: before.digest,
      effects: checks.map(c => ({ name: c.name, number: c.number, verdict: c.verdict, notes: c.notes.length, files: c.files.map(f => ({ name: f.name, ok: f.ok, why: f.why })),
                                  budgets: c.budgets, loop: c.loop ? { on: c.loop.on } : null })),
      backup_pattern: 'EffectEditor/backup/<YYYYMMDD_HHMMSS>_' + project.id + '/', manifest: MANIFEST,
      refused, ok: refused.length === 0,
    };
    plan.text = install_list_text(plan, after, fxs);
    return plan;
  }

  // (S3d) the project's clips for an install: {list: [{id, handle, channel, number, sha256, ...}], files: [@sfx/N.ogg], route}
  plan_sounds(project, view, snd, opt, refused, notes, why) {
    const clips = project.sounds || [];
    const out = { list: [], files: [], route: null };
    if (!clips.length) return out;
    refused.push(...clips_problems(clips));
    const s = this.s;
    if (!s.bank) { refused.push('the sound encoder is not loaded: sounds cannot be installed'); return out; }
    // the route: FFNx must look where the files go (a refusal); external sounds off is a red line, not a refusal
    const r = s.route(), rs = R.route_settings(r);
    out.route = { external: rs.external, centred: rs.centred, from: rs.from, banners: r.banners.map(b => b.level + ': ' + b.text) };
    if (!rs.installable) refused.push('FFNx would not find the editor\'s files: external_sfx_path = ' + rs.path + ', external_sfx_ext = ' + rs.ext + ' (the editor writes base\\sfx\\N.ogg)');
    if (!rs.external) notes.push('SILENT IN GAME until external sounds are on: ' + rs.from.external + ' turns use_external_sfx off (the files are installed anyway)');
    if (rs.centred) notes.push('every external sound is centred in game (' + rs.from.centred + '): the pan is not heard');
    // the layout: the config must sit in <mod>\SpellExtConfig with <mod>\base (the install gate checks it again)
    const mod = view.mod_dir;
    const g = view.gate || (view.base && view.base.gate);
    try {
      const top = g.list(mod);
      const bad = top.find(n => /^ff7_en\.exe$|^7th ?heaven\.exe$|^7thworkshop$/i.test(n));
      if (bad) refused.push('sounds: the SpellExtConfig sits beside ' + bad + ' (a stock-driver or 7th Heaven root layout): the editor writes sounds only into a 7th Heaven mod\'s base\\sfx');
      if (!top.some(n => n.toLowerCase() === 'base')) refused.push('sounds: the mod folder has no base folder');
    } catch (e) { refused.push('sounds: the mod folder cannot be read: ' + e.message); }
    // the numbers: fixed (reinstall, or the clip's own), else the first free ones from 54845 among the exe's usable
    const usable = s.usable();
    if (!usable) notes.push('no ff7_en.exe read: the handle numbers follow the DLL readme\'s usable runs');
    if (!view.other_sfx_map && !(view.base && view.base.other_sfx_map)) { const v0 = view.base || view; v0.other_sfx_map = R.other_mods_numbers(r, sfx_number_of, 53848, 58089); }
    const fixedS = (opt.fixed && opt.fixed.sounds) || {};
    const want = clips.filter(c => fixedS[c.id] === undefined && c.number === 'auto').length;
    const fixedSet = new Set(clips.map(c => fixedS[c.id] !== undefined ? fixedS[c.id] : c.number).filter(Number.isInteger));
    const fr = N.free_sounds(view, snd, Math.max(1, want), fixedSet, usable);
    const free = fr.list.slice();
    const names = new Map(snd.sounds.map(h => [h.name.toLowerCase(), h]));
    for (const c of clips) {
      let number = fixedS[c.id] !== undefined ? fixedS[c.id] : Number.isInteger(c.number) ? c.number : (free.shift() || {}).n;
      if (!Number.isInteger(number)) { refused.push(c.id + ': no free sound handle number from 54845'); continue; }
      if (fr.taken.has(number)) { refused.push('sound ' + number + ' (' + c.id + ') is taken: ' + fr.taken.get(number)); continue; }
      if (!N.sound_usable(number, usable)) { refused.push('sound ' + number + ' (' + c.id + ') is not a number the DLL can use on this exe'); continue; }
      const h = names.get(String(c.handle).toLowerCase());
      if (h) { refused.push('the handle name ' + c.handle + ' is taken by [sound ' + h.id + '] ' + h.name + ' (any case): a name used twice silences BOTH handles in game; give the clip another name'); continue; }
      const rr = s.bank.render(c, number);
      if (!rr.ogg) { refused.push(rr.problem); continue; }
      if (rr.problem) { refused.push(rr.problem); continue; }
      if (rr.peak > 1) { refused.push(c.id + ': the clip peaks over 0 dBFS: lower the gain or normalize'); continue; }
      const path = '@sfx/' + number + '.ogg';
      if (sfx_clash(view.sfx_names(), number).length) { refused.push('base\\sfx already holds ' + sfx_clash(view.sfx_names(), number).join(', ')); continue; }
      out.list.push({ id: c.id, handle: c.handle, channel: c.channel, number, sha256: rr.sha256, bytes: rr.bytes, frames: rr.frames, rate: rr.rate, channels: rr.channels });
      out.files.push({ path, b64: Buffer.from(rr.ogg).toString('base64'), sha256: rr.sha256, bytes: rr.bytes, sound: { frames: rr.frames, rate: rr.rate, channels: rr.channels, handle: c.handle } });
      why.push('sound ' + number + ' (' + c.handle + ', channel ' + c.channel + '): free (no [sound] section, no name in base\\sfx or another active mod\'s sfx taking it, no manifest names it; usable on this exe)');
    }
    return out;
  }

  // (S4c) the project's assets for an install: [@magic/NAME.EXT | effects/NAME.MRF] files, each name refused when it is in
  // any place the game looks (any case: numbers.asset_name_why); the session's pending overlay set to them, so the
  // cast-time file checks read exactly these bytes
  plan_assets(project, view, refused, notes, why) {
    const out = { files: [], list: [] };
    const assets = (project.assets || []).filter(a => a.kind !== 'particles');
    if (!this.s.abank) { if (assets.length) refused.push('the asset builder is not loaded: assets cannot be installed'); return out; }
    const all = build_all(this.s.abank, project.assets || []);
    refused.push(...all.problems);
    this.s.set_assets(all.files);
    if (!all.files.length) return out;
    // the layout: <mod>\base\magic must be there (the install gate checks it again, and never makes it)
    const g = view.gate || (view.base && view.base.gate);
    try {
      const top = g.list(view.mod_dir);
      const bad = top.find(n => /^ff7_en\.exe$|^7th ?heaven\.exe$|^7thworkshop$/i.test(n));
      if (bad) refused.push('effect files: the SpellExtConfig sits beside ' + bad + ' (a stock-driver or 7th Heaven root layout): the editor writes effect files only into a 7th Heaven mod\'s base\\magic');
      const b = top.find(n => n.toLowerCase() === 'base');
      const mg = b ? g.list(nodePath.join(view.mod_dir, b)).find(n => n.toLowerCase() === 'magic') : null;
      if (!mg || !g.isDir(nodePath.join(view.mod_dir, b, mg))) refused.push('effect files: the mod has no base\\magic folder (the editor never makes it)');
    } catch (e) { refused.push('effect files: the mod folder cannot be read: ' + e.message); }
    // the other active mods' magic names (route.js), once per view
    const v0 = view.base || view;
    if (!v0.other_magic_map) { try { v0.other_magic_map = R.other_mods_magic(this.s.route()); } catch (e) { v0.other_magic_map = new Map(); notes.push('the other mods\' magic folders could not be read: ' + e.message); } }
    for (const f of all.files) {
      const mrf = f.kind === 'mrf';
      if (!(mrf ? MRF_NAME : MAGIC_NAME).test(f.name)) { refused.push(f.name + ': not an uppercase 8.3 name'); continue; }
      const w = N.asset_name_why(view, f.name);
      if (w) { refused.push(f.name + ' (asset ' + f.asset + '): ' + w + ': a new file is never written beside a name the game also finds; change the project\'s prefix'); continue; }
      const path = mrf ? 'effects/' + f.name : '@magic/' + f.name;
      out.files.push({ path, b64: Buffer.from(f.bytes).toString('base64'), sha256: f.sha256, bytes: f.bytes.length, asset: { id: f.asset, kind: f.kind } });
      out.list.push({ name: f.name, path, asset: f.asset, kind: f.kind, sha256: f.sha256, bytes: f.bytes.length });
      why.push(f.name + ' (asset ' + f.asset + '): a new name: in no magic folder of this mod, no SpellExtConfig\\files, no other active mod, not in magic.lgp, not in effects\\, no manifest (any case)');
    }
    notes.push('New files in base\\magic: start the game again from 7th Heaven (it lists a mod\'s files at launch). Until then the effect plays its base effect, and the log says which file was not found.');
    notes.push('A texture pack (FFNx mods\\Textures) naming the same effect texture was not looked for (S4_PLAN 13 risk 3)');
    return out;
  }

  // ---------------------------------------------------------------- uninstall
  plan_uninstall(id, o) {
    const opt = o || {};
    const view = opt.view || this.view();
    const running = opt.running || check_now();
    const p = plan_uninstall_files(view_io(view), id);
    if (!p.entry) return Object.assign(p, { running, text: p.refused.join('\n') });
    const refused = p.refused.slice();
    // the after-state through the whole-config check: exactly the project's items go, nothing else changes
    const before = this.wc.read(view);
    const removed = p.deletes.filter(d => /^effects\/.*\.txt$/i.test(d.path)).map(d => d.path.replace(/^effects\//, '').replace(/\.txt$/i, ''));
    const after_view = new Overlay(view, { inis: Object.fromEntries(p.edits.map(e => [e.file, p.after[e.file]])), removed, sfx_removed: p.deletes.filter(d => d.path.startsWith('@sfx/')).map(d => d.path.slice(5)),
                                           magic_removed: p.deletes.filter(d => d.path.startsWith('@magic/')).map(d => d.path.slice(7)), mrf_removed: p.deletes.filter(d => /\.MRF$/i.test(d.path)).map(d => d.path.slice(8)) });
    const after = this.wc.read(after_view);
    // the comparison reads the after-state with the region BLANKED (spaces, its line ends kept), so every later line keeps
    // its number (another project's region after it, the user's own lines): then the readings must be equal but for
    // exactly this project's items; the digest checked on disk is the real after-state's
    const cur = Object.fromEntries(p.edits.map(e => [e.file, view.ini(e.file)]));
    const blanked = new Overlay(view, { inis: Object.fromEntries(p.edits.map(e => { const b = Buffer.from(cur[e.file]); for (let i = e.at; i < e.at + Buffer.byteLength(e.remove, 'latin1'); i++) if (b[i] !== 0x0d && b[i] !== 0x0a) b[i] = 0x20; return [e.file, b]; })), removed });
    const after_cmp = this.wc.read(blanked);
    const e = p.entry;
    const nums = Object.values((e.numbers && e.numbers.effects) || {}).map(x => parseInt(x, 16));
    const names = e.script_names || [];
    const present = nums.filter(n => before.effects.some(j => JSON.parse(j).number === n));
    // (0.3.1) a part removed by hand (a region, a script) is not there before: only what is there is expected to go; an
    // effect whose script is gone is expected to go by its number only (it did not play before either)
    const partly = p.finish || p.by_hand.length > 0 || p.gone.length > 0;
    const gone_names = new Set(p.gone.map(g => g.path.replace(/^effects\//, '').replace(/\.txt$/i, '').toLowerCase()));
    const fx_of = n => { const nm = names[nums.indexOf(n)] || ''; return { number: n, name: nm, loose: gone_names.has(nm.toLowerCase()) }; };
    // a part removed by hand can leave a problem inside the part still there (the spell naming an effect no longer
    // there): such a problem, at a line of a region this uninstall removes, may vanish (only then; never otherwise)
    const ranges = partly ? p.edits.filter(x => !x.by_hand).map(x => { const c = Buffer.from(cur[x.file]); const first = line_at(c, x.at); return { file: x.file, first, last: line_at(c, x.at + Buffer.byteLength(x.remove, 'latin1') - 1) }; }) : [];
    const snd_files = (e.files || []).filter(f => String(f.path).startsWith('@sfx/'));
    const expect_sounds = Object.entries((e.numbers && e.numbers.sounds) || {}).map(([cid, n]) => { const f = snd_files.find(x => x.path === '@sfx/' + n + '.ogg'); return { id: n, name: f && f.handle, channel: null }; })
      .filter(x => before.sounds.some(j => JSON.parse(j).id === x.id));
    const expect = { effects: partly ? present.map(fx_of) : nums.map(fx_of), vanish_ok: ranges, sounds: expect_sounds,
                     spell: e.numbers && e.numbers.spell && (!partly || before.spells_loaded.includes(e.numbers.spell)) ? e.numbers.spell : null };
    const check = compare(before, after_cmp, expect, true);
    // an uninstall with the user's later edits: the scripts still read the same, so the check holds; a kept (changed) script
    // still plays its effect in the after-state only if its section stayed, which the check reports
    if (!check.ok) refused.push('the whole-config check of the uninstall: ' + check.diffs.slice(0, 4).join('; '));
    if (!running.ok) refused.push(running.message);
    const plan = { kind: 'uninstall', id, name: e.name, target: view.config_dir, entry: e, edits: p.edits, deletes: p.deletes, kept: p.kept, finish: p.finish, by_hand: p.by_hand, gone: p.gone,
                   check: { ok: check.ok, diffs: check.diffs, summary: check.summary }, expect_spell: expect.spell, after_digest: after.digest, running, refused, ok: refused.length === 0 };
    plan.text = uninstall_list_text(plan);
    return plan;
  }

  // reinstall: the uninstall, then the install with the same numbers, in one consent (the install is planned on the
  // after-uninstall state, in memory)
  plan_reinstall(project, o) {
    const running = check_now();
    const view = this.view();
    const u = this.plan_uninstall(project.id, { view, running });
    if (!u.ok) return { kind: 'reinstall', id: project.id, ok: false, refused: u.refused, uninstall: u, running, text: u.text };
    const p = plan_uninstall_files(view_io(view), project.id);
    const m = manifest_read(view_io(view));
    delete m.installed[project.id];
    const ov = new Overlay(view, { inis: Object.fromEntries(p.edits.map(e => [e.file, p.after[e.file]])), removed: p.deletes.filter(d => /^effects\/.*\.txt$/i.test(d.path)).map(d => d.path.replace(/^effects\//, '').replace(/\.txt$/i, '')), manifest: m,
                                   sfx_removed: p.deletes.filter(d => d.path.startsWith('@sfx/')).map(d => d.path.slice(5)), magic_removed: p.deletes.filter(d => d.path.startsWith('@magic/')).map(d => d.path.slice(7)),
                                   mrf_removed: p.deletes.filter(d => /\.MRF$/i.test(d.path)).map(d => d.path.slice(8)) });
    ov.other_magic_map = view.other_magic_map;
    ov.other_sfx_map = view.other_sfx_map;
    const e = u.entry;
    const fixed = { effects: Object.fromEntries(Object.entries((e.numbers && e.numbers.effects) || {}).map(([k, v]) => [k, parseInt(v, 16)])), spell: e.numbers ? e.numbers.spell : null,
                    sounds: Object.fromEntries(Object.entries((e.numbers && e.numbers.sounds && !Array.isArray(e.numbers.sounds) && e.numbers.sounds) || {})) };
    const i = this.plan_install(project, Object.assign({}, o || {}, { view: ov, running, fixed, spell: o && o.spell !== undefined ? o.spell : !!fixed.spell }));
    // the install's before-state is the uninstall's after-state
    const ok = u.ok && i.ok && i.before_digest === u.after_digest;
    const refused = u.refused.concat(i.refused);
    if (u.ok && i.ok && !ok) refused.push('the uninstall\'s after-state and the install\'s before-state differ');
    return { kind: 'reinstall', id: project.id, name: project.name, ok, refused, uninstall: u, install: i, running, text: 'REINSTALL: first the exact uninstall, then the install with the same numbers.\n\n' + u.text + '\n\n' + i.text };
  }

  verify_on_disk(digest) {
    const r = this.wc.read(this.view());
    return { ok: r.digest === digest, why: r.digest === digest ? 'the readers on disk read exactly what the list said' : 'the readers on disk read something else than the list said' };
  }
}
const spb_ok = b => !!b;
function line_at(b, at) { let n = 1; for (let i = 0; i < at && i < b.length; i++) if (b[i] === 0x0a) n++; return n; }
function count_lines(b) { let n = 0; for (let i = 0; i < b.length; i++) if (b[i] === 0x0a) n++; return n + (b.length && b[b.length - 1] !== 0x0a ? 1 : 0); }

function install_list_text(p, after, fxs) {
  const L = [];
  L.push('Install "' + p.name + '" (project ' + p.id + ') with SpellExt Effect Editor ' + p.version);
  L.push('Target: ' + p.target);
  L.push('DLL: ' + (p.dll ? p.dll.path + ' (' + p.dll.bytes + ' bytes, sha256 ' + p.dll.sha256.slice(0, 16) + '...): ' + (p.dll.same ? 'it holds every sentence of the editor\'s readers (' + p.dll.readers + '): it reads these files as the editor does' : 'readers ' + p.dll.readers + '; per key: ' + p.dll.checks.map(c => c.what + ' ' + c.state).join(', ')) : 'NOT FOUND'));
  L.push('Running: ' + p.running.message);
  L.push('');
  L.push('Numbers:');
  for (const w of p.why) L.push('  ' + w);
  L.push('');
  L.push('Will write:');
  for (const f of p.files) L.push('  new file  ' + (f.path.startsWith('@sfx/') ? 'base\\sfx\\' + f.path.slice(5) + ' (outside SpellExtConfig: the mod\'s base\\sfx, created only, never over a file)' :
                                                f.path.startsWith('@magic/') ? 'base\\magic\\' + f.path.slice(7) + ' (outside SpellExtConfig: the mod\'s base\\magic, created only, never over a file; asset ' + f.asset.id + ')' : f.path + (f.asset ? ' (the morph file of asset ' + f.asset.id + ')' : '')) + '  (' + f.bytes + ' bytes, sha256 ' + f.sha256.slice(0, 16) + '...)');
  for (const x of p.sounds || []) L.push('      [sound ' + x.number + '] name = ' + x.handle + ', channel = ' + x.channel + ': ' + x.frames + ' frames at ' + x.rate + ' Hz, ' + (x.channels === 1 ? 'mono' : 'stereo') + ', Ogg Vorbis');
  if (p.route) L.push('  the route: ' + (p.route.external ? 'FFNx external sounds ON (' + p.route.from.external + ')' : 'FFNx external sounds OFF (' + p.route.from.external + '): SILENT in game') + (p.route.centred ? '; centred in game (' + p.route.from.centred + ')' : ''));
  for (const e of p.edits) {
    L.push('  region appended to ' + e.file + ' after line ' + e.after_line + ' (' + e.new.length + ' bytes, in the file\'s own line end):');
    for (const l of e.region.split('\n').filter((x, i, a) => i < a.length - 1)) L.push('      ' + l);
  }
  L.push('  ' + p.manifest + ' (the entry, written first as "installing", then "installed")');
  L.push('  backup first: ' + p.backup_pattern + ' (' + p.edits.map(e => e.file).join(', ') + ')');
  if ((p.assets || []).length) L.push('  the manifest file becomes version 3 (holds base\\magic or .MRF files): editors before 0.5.0 refuse it rather than half-uninstall (0.4.0 cannot uninstall anything while this is installed)');
  else if ((p.sounds || []).length) L.push('  the manifest file becomes version 2 (holds sounds): editors before 0.4.0 refuse it rather than half-uninstall');
  L.push('');
  const s = p.check.summary;
  L.push('The check: ' + (p.check.ok ? 'after the install the DLL\'s readers read exactly:' : 'FAILED:'));
  for (const x of p.sounds || []) L.push('  + sound handle ' + x.number + ' ' + x.handle + ' (channel ' + x.channel + ')');
  for (const fx of p.effects) L.push('  + effect ' + hex(fx.number) + ' ' + fx.name + ' (' + fx.verdict + ')');
  if (p.spell && p.spell.number !== null) L.push('  + spell ' + p.spell.number + ' ' + p.spell.name + ' (every character; Magic, last of the attack spells)' + (p.spell.from_spell ? '; base and cameras from spell ' + p.spell.from_spell : ''));
  if (p.check.ok) L.push('  Nothing else changes: ' + s.effects + ' effects, ' + s.spells + ' spells, the ' + s.ports + ' problem(s) your files already have (SpellExt Config\'s readers):');
  else for (const d of p.check.diffs) L.push('  - ' + d);
  if (p.check.ok) for (const x of s.ports_list) L.push('      ' + x.slice(0, 200));
  L.push('');
  L.push('Needs (the files the effect uses, found where):');
  for (const n of p.needs) L.push('  ' + n.name + ': ' + (n.found ? n.found + (n.path ? ' ' + n.path : '') : 'NOT FOUND'));
  L.push('');
  L.push('Notes:');
  for (const fx of p.effects) { const over = fx.budgets.filter(b => b.over); if (over.length) L.push('  ' + fx.name + ': at ' + over.map(b => b.targets).join(', ') + ' target(s) it draws more than a frame holds (' + over.map(b => b.sprites + ' sprites').join(', ') + '); the DLL draws what fits'); }
  for (const n of p.notes) L.push('  ' + n);
  if (p.refused.length) { L.push(''); L.push('REFUSED (nothing will be written):'); for (const r of p.refused) L.push('  - ' + r); }
  return L.join('\n');
}
function uninstall_list_text(p) {
  const L = ['Uninstall "' + p.name + '" (project ' + p.id + ')' + (p.finish ? ': FINISH an interrupted install' : ''), 'Target: ' + p.target, 'Running: ' + p.running.message, '', 'Will change:'];
  for (const e of p.edits) L.push('  ' + e.file + (e.by_hand ? ': the region was already removed by you; the ' + e.remove.length + ' line-end byte(s) of it left over are removed (at byte ' + e.at + ')' : ': the region this install wrote is removed exactly (' + e.remove.length + ' bytes at byte ' + e.at + ')'));
  for (const h of p.by_hand || []) if (!h.strip) L.push('  ' + h.file + ': the region was already removed by you; not changed (it is ' + (h.current_sha256 === h.before_install_sha256 ? 'byte-identical to before the install' : 'the file before the install plus only another editor install\'s region (' + h.others.join(', ') + ')') + ')');
  for (const d of p.deletes) L.push('  ' + (d.path.startsWith('@sfx/') ? 'base\\sfx\\' + d.path.slice(5) : d.path.startsWith('@magic/') ? 'base\\magic\\' + d.path.slice(7) : d.path) + ': deleted (unchanged since the install)');
  for (const g of p.gone || []) L.push('  ' + g.path + ': ' + g.why + ' (nothing to delete)');
  for (const k of p.kept) L.push('  ' + k.path + ': ' + k.why);
  L.push('  backup first: EffectEditor/backup/<stamp>_' + p.id + '_uninstall/ (the files above as they are now)');
  L.push('');
  L.push('The check: ' + (p.check.ok ? 'after the uninstall the readers read exactly the target without this project\'s effects' + (p.expect_spell ? ' and spell ' + p.expect_spell : '') + '; nothing else changes' : 'FAILED:'));
  if (!p.check.ok) for (const d of p.check.diffs) L.push('  - ' + d);
  if (p.refused.length) { L.push(''); L.push('REFUSED (nothing will be changed):'); for (const r of p.refused) L.push('  - ' + r); }
  return L.join('\n');
}
