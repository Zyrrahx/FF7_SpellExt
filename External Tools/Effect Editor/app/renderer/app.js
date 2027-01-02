// app.js - the page (S0: the open panel, the player, the Self-test; S1: the script editor). It talks to the main process
// only through window.sxfx.invoke (the preload's allowlist); it never sees a path it could ask to read or write: a
// project or export folder is an opaque token from a dialog.
//   One source of truth: the texts the DLL reads (doc/text.js Docs: the script and the effect's section). Every edit is a
//   token edit (doc/ops.js) recorded in the history (doc/history.js); the worker re-reads the texts on every edit (the
//   refusals on the line at once) and the frame table is fetched when the edit settles (150 ms; at once on a drop).
import { Player } from './gl.js';
import * as P from './placement.js';
import * as T from './timing.js';
import * as FX from './fxparts.js';
import { Sounds } from './audio.js';
import { Doc } from './doc/text.js';
import * as O from './doc/ops.js';
import { History } from './doc/history.js';
import { rows as view_rows, items_by_line, fingerprints } from './doc/view.js';
import * as V from './doc/values.js';
import { Timeline } from './timeline.js';
import { line_form, head_form, section_form } from './forms.js';
import * as AL from './doc/addline.js';
import { make_sounds_ui } from './soundsui.js';
import { plan_cuts } from './soundmodel.js';
import * as FG from './fighters.js';
import { make_assets_ui } from './assetsui.js';

const $ = s => document.querySelector(s);
const inv = (r, b) => window.sxfx.invoke(r, b);
const st = { app: null, sections: [], sec: null, party: null, tick: 0, rate: 15, targets: 1, playing: false, view: {}, rnd: null,
             player: null, sounds: new Sounds(), soundInfo: [], playT0: 0, playTick0: 0, ready: false, lastStats: null,
             fx: null, project: null, hist: new History(1000), reading: null, items: new Map(), probs: new Map(), rows: [], sel: new Set(),
             handles: [], loopPasses: 2, muted: new Set(), collapsed: new Set(), seqFrame: [], frameTimer: null, readSerial: 0, lastPreview: null,
             iplan: null, installed: [], fighters: FG.clean(null), bones: [] };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let tl = null;
// (S3) the Sounds tab
const forget = (route, id) => { const k = route + ':' + id; soundCache.delete(k); st.sounds.buffers.delete(k); st.sounds.info.delete(k); };
async function hear_game(id, original) {
  const d = await inv('fx.sound', { route: 1, id, original: !!original });
  if (!d.ok || d.ok.problem) { status('not heard: ' + (d.refused || d.ok.problem), true); return { ok: false }; }
  const k = 'g' + (original ? 'o' : 'r') + id; forget(9, k);
  const inf = await st.sounds.add(9, k, d.ok);
  const buf = st.sounds.buffers.get('9:' + k); if (!buf) return { ok: false, refused: inf.problem };
  const ac = st.sounds.context(); try { await ac.resume(); } catch (e) { /* no device */ }
  const src = ac.createBufferSource(); src.buffer = buf; src.connect(st.sounds.muted && st.sounds._mute ? st.sounds._mute : ac.destination); src.start();
  status('game sound ' + id + ': ' + (d.ok.from || '') + ', ' + inf.seconds.toFixed(2) + ' s');
  return { ok: true, from: d.ok.from, seconds: inf.seconds };
}
const SU = make_sounds_ui({ st, $, inv, esc, status: (t, b) => status(t, b), after_edit: n => after_edit(n), forget, dirty: () => { st.soundsDirty = true; }, edit: (l, f, o) => edit(l, f, o),
                            add_line: (k, id) => add_line(k, id), sounds: () => st.sounds, hear_game });
// (S4) the Assets tab
const AU = make_assets_ui({ st, $, inv, esc, status: (t, b) => status(t, b), after_edit: n => after_edit(n), dirty: () => { st.soundsDirty = true; }, edit: (l, f, o) => edit(l, f, o), settle: () => settle() });
const dirty_any = () => st.hist.dirty() || !!st.soundsDirty;
// the timeline's sound bars and the cut plan, from the frame list (no playback): the 2.3 table
function sound_bars() {
  if (!st.sec || !st.sec.frames || !tl) return;
  const evs = T.sounds_from(st.sec.frames, 0).map(x => { const [, line, mask, route, id, kind] = x.ev; const m = (st.sec.sounds || []).find(q => q.route === route && q.id === id) || {}; const inf = st.sounds.info.get(route + ':' + id);
    return { at: x.at, frame: x.frame, route, id, kind, line, mask, channel: m.channel, big: m.big, looped: m.looped, dur: inf && inf.decoded ? inf.seconds : 0 }; });
  const plan = plan_cuts(evs, st.sec.frames.length / 15).map(p => Object.assign({ line: p.ev.line, frame: p.ev.frame, dur: p.ev.dur }, p));
  st.cutPlan = plan;
  tl.set({ soundBars: SU.bars(plan) });
}

async function refresh() {
  const r = await inv('app.state');
  if (!r.ok) return;
  st.app = r.ok;
  $('#ver').textContent = 'v' + r.ok.versions.app + ' (Electron ' + r.ok.versions.electron + ')';
  const s = r.ok.state;
  $('#folder').textContent = s.open ? s.config_dir : (r.ok.start_problem || 'no folder open');
  $('#folder').title = $('#folder').textContent;
  st.rate = r.ok.settings.rate || 15; st.targets = Math.max(1, Math.min(11, r.ok.settings.targets || 1));
  $('#rate').value = String(st.rate); $('#targets').value = String(st.targets);
  // (S4) the Fighters menu's choice: the settings' (a saved project's own wins when it is opened)
  if (!(st.project && st.project.meta.preview && st.project.meta.preview.fighters)) st.fighters = FG.clean(r.ok.settings.fighters);
  fighters_ui();
  if (s.open) await load_sections();
  SU.S.route = null; SU.S.games = null;
  if (s.open) SU.route();
}
// (0.6.0) the caster's own model (Fighters menu), when one is chosen: the bones of a script's at=caster bone= are its bones
const CLOUD_ALWAYS = '_cloud_';
async function load_caster() {
  const explicit = st.fighters && st.fighters.model && st.fighters.model !== CLOUD_ALWAYS ? st.fighters.model : '';
  const m = explicit || st.casterAuto || '';
  st.casterParty = null;
  const list = await inv('fx.enemy_models');
  st.enemyModels = list.ok || [];
  const sel = $('#fg-model');
  const want = st.fighters && st.fighters.model;
  if (sel) { sel.innerHTML = '<option value="">Automatic (Cloud; the enemy that casts the effect when the script needs its joints)</option><option value="' + CLOUD_ALWAYS + '">Cloud (always)</option>' + st.enemyModels.map(x => '<option value="' + esc(x.name) + '">' + esc(x.name) + '</option>').join(''); sel.value = want === CLOUD_ALWAYS || (want && st.enemyModels.some(x => x.name === want)) ? want : ''; }
  if (m && st.enemyModels.some(x => x.name === m)) { const p = await inv('fx.party', { model: m }); st.casterParty = p.ok && !p.ok.problem ? p.ok : null; if (!st.casterParty) status('the caster model ' + m + ': ' + ((p.ok && p.ok.problem) || p.refused || 'not read')); }
  st.casterName = st.casterParty ? m : '';
  if (st.player) st.player.set_caster_party(st.casterParty);
}
// (0.6.0) the caster the effect needs: Automatic keeps Cloud unless the script names a joint Cloud lacks; then the enemy of the opened mod whose attack plays this effect and whose model has the joint; else one plain line
async function auto_caster(pv) {
  st.casterNote = ''; st.casterLeftOut = '';
  if (!pv.ok || !pv.frames) return;
  const need = FG.bones_needed(pv.frames), cloud_n = st.party && st.party.bones ? st.party.bones.length : 23, mode = (st.fighters && st.fighters.model) || '';
  let auto = '';
  if (mode === '' && need.caster > cloud_n) {
    const num = st.fx && typeof st.fx.number === 'number' ? st.fx.number : null;
    const r = await inv('fx.caster_for', { number: num, need: need.caster }), c = r && r.ok;
    if (c && c.name) { auto = c.name; st.casterNote = 'Caster: ' + c.name + ' (the script names joint ' + need.caster + ' of its caster; Cloud has ' + cloud_n + '. ' + c.name + ' is an enemy of this mod whose attack plays this effect)'; }
    else st.casterNote = 'The script names joint ' + need.caster + ' of its caster and Cloud has ' + cloud_n + '; ' + ((c && c.why) || 'no caster model was found') + '. Pick a caster model in the Fighters panel (F).';
  }
  if (auto !== (st.casterAuto || '') || (mode === '' && !auto && st.casterName) || (mode && mode !== CLOUD_ALWAYS && st.casterName !== mode)) { st.casterAuto = auto; await load_caster(); }
  const have = st.casterParty ? st.casterParty.bones.length : cloud_n, who = st.casterParty ? (st.casterName || 'the caster model') : 'Cloud';
  if (need.caster > have) st.casterLeftOut = 'Left out: line' + (need.caster_lines.length > 1 ? 's ' : ' ') + need.caster_lines.join(', ') + ' name' + (need.caster_lines.length > 1 ? '' : 's') + ' joint ' + need.caster + ' of the caster; ' + who + ' has ' + have + '. A model line tied to a joint that is not there is not drawn; a sprite line is drawn at the last joint instead.';
  const nt = st.party && st.party.bones ? st.party.bones.length : 23;
  if (need.targets > nt) st.casterLeftOut += (st.casterLeftOut ? ' ' : '') + 'Left out: line' + (need.target_lines.length > 1 ? 's ' : ' ') + need.target_lines.join(', ') + ' name joint ' + need.targets + ' of the targets; the stand-in targets have ' + nt + '.';
}
const scene_of = () => FG.scene(st.party && !st.party.problem ? st.party : null, st.targets, st.fighters, st.casterParty);
async function load_sections() {
  st.cams = null;
  const r = await inv('fx.sections');
  st.sections = r.ok || [];
  if (r.refused) $('#sections').textContent = r.refused;
  const p = await inv('fx.party');
  st.party = p.ok || { problem: p.refused };
  if (st.player) st.player.set_party(st.party);
  await load_caster();
  const h = await inv('fx.handles');
  st.handles = h.ok || [];
  draw_list();
}
function draw_list() {
  const f = $('#filter').value.trim().toLowerCase();
  const box = $('#sections');
  box.innerHTML = '';
  for (const s of st.sections) {
    if (f && !(s.name || '').toLowerCase().includes(f) && !s.hex.includes(f)) continue;
    const d = document.createElement('div');
    d.className = 'sec' + (s.kind === 'native' && !s.ok ? ' bad' : '') + (st.fx && st.fx.mode === 'installed' && st.fx.k === s.k ? ' on' : '');
    d.innerHTML = '<span class="n">' + esc(s.hex) + '</span>' + esc(s.name || s.kind) + '<span class="v">' + esc(s.kind === 'native' ? s.verdict : s.kind + (s.copy >= 0 ? ' of magic effect 0x' + s.copy.toString(16) : '') + (s.limit >= 0 ? ' ' + s.limit : '')) + (s.loop ? ' | loop ' + s.loop.a + '-' + s.loop.b : '') + '</span>';
    d.onclick = () => open_installed(s.k);
    box.appendChild(d);
  }
  const pl = $('#projlist');
  pl.innerHTML = '';
  if (st.project) for (const e of st.project.effects) {
    const d = document.createElement('div');
    d.className = 'sec' + (st.fx === e ? ' on' : '');
    d.innerHTML = '<span class="n">' + esc(e.number === 'auto' ? 'auto' : e.number) + '</span>' + esc(e.name) + '<span class="v">' + esc(e.origin ? e.origin.mode + ' of ' + e.origin.script : 'new') + '</span>';
    d.onclick = () => { stop(); st.fx = e; st.sel.clear(); after_edit(true); draw_list(); };
    pl.appendChild(d);
  }
  $('#projname').textContent = st.project ? st.project.meta.name + (st.project.folder ? ' (' + st.project.folder + ')' : ' (not saved)') + (st.hist.dirty() ? ' *' : '') : 'no project';
}

// ---- opening ----
async function open_installed(k) {
  stop();
  const s = st.sections.find(x => x.k === k);
  if (!s) return { ok: false, refused: 'no section ' + k };
  if (s.kind !== 'native') return open_s0(k);
  const r = await inv('project.new_from', { k });
  if (!r.ok) { $('#secinfo').innerHTML = '<span class="bad">' + esc(r.refused) + '</span>'; return { ok: false, refused: r.refused }; }
  const t = r.ok;
  st.fx = { mode: 'installed', k, number: t.number, name: t.name, script: new Doc(t.script, t.name), section: new Doc(t.section), editable: false, origin: t.origin, from: t };
  st.sel.clear(); st.muted.clear(); st.tick = 0;
  $('#secinfo').innerHTML = '<b>' + esc('0x' + t.number.toString(16) + ' ' + t.name) + '</b><br>installed, read only. "New project from this" copies it as ' + esc(t.new_name) + ' (prefix ' + esc(t.prefix) + ').';
  draw_list();
  return after_edit(true);
}
// a copy or limit effect: S0's read-only note
async function open_s0(k) {
  const r = await inv('fx.section', { k, targets: st.targets });
  st.fx = null; st.sec = null;
  $('#secinfo').innerHTML = r.ok ? esc(r.ok.note || '') : '<span class="bad">' + esc(r.refused) + '</span>';
  if (st.player) st.player.set_section(null);
  render();
  return { ok: false, refused: r.ok ? r.ok.note : r.refused };
}
function new_project() {
  const f = st.fx;
  if (!f || f.mode !== 'installed') { alert('Open an installed native effect first, then "New project from this".'); return false; }
  if (st.project && dirty_any() && !window.__hidden && !confirm('The open project has unsaved changes. Leave it?')) return false;
  const t = f.from;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
  const name = t.new_name;
  st.project = { meta: { format: 'spellext-effect-project', version: 1, id, name: name.replace(/_/g, ' '), prefix: t.prefix, editor: (st.app && st.app.versions.app) || '0.4.0',
                         spell: { make: false, number: 'auto', name: name, single: 'single', all: null },
                         preview: { targets: st.targets, rate: st.rate, aspect: '4:3', loop_passes: st.loopPasses }, view: {}, assets: [], sounds: [] },
                 effects: [{ id: 'single', name, number: 'auto', assigned: null, origin: t.origin, script: new Doc(f.script.text(), name), section: new Doc(f.section.text()), mode: 'project', editable: true, origin_text: f.script.text() }],
                 token: null, folder: null };
  st.hist = new History(1000); st.soundsDirty = false;
  SU.S.sel = null; SU.S.pending = [];
  st.fx = st.project.effects[0];
  AU.S.built.clear(); AU.S.sel = null; AU.sync();
  st.sel.clear();
  $('#secinfo').innerHTML = '<b>project ' + esc(name) + '</b><br>a copy of ' + esc(t.name) + ' (' + esc(t.origin.number) + '); its number is given at the export or the install (from 0x600).';
  draw_list();
  after_edit(true);
  return true;
}
function project_state() {
  const p = st.project;
  const view = {};
  for (const e of p.effects) {
    const fp = fingerprints(e.script);
    view['scripts/' + e.name + '.txt'] = { muted: e === st.fx ? [...st.muted].map(i => fp[i]).filter(Boolean) : ((p.meta.view || {})['scripts/' + e.name + '.txt'] || {}).muted || [] };
  }
  p.meta.view = view;
  p.meta.preview = Object.assign({}, p.meta.preview || {}, { targets: st.targets, rate: st.rate, aspect: $('#aspect').checked ? '16:9' : '4:3', loop_passes: st.loopPasses, fighters: Object.assign({}, st.fighters) });
  AU.into_meta(p.meta);
  return { meta: p.meta, effects: p.effects.map(e => ({ id: e.id, name: e.name, number: e.number, assigned: e.assigned, origin: e.origin, script: e.script.text(), section: e.section.text() })) };
}
async function save(as) {
  if (!st.project) return { ok: false, refused: 'no project' };
  const r = await inv(as || !st.project.token ? 'project.save_as' : 'project.save', { state: project_state(), token: st.project.token });
  if (r.refused) { status('not saved: ' + r.refused, true); return { ok: false, refused: r.refused }; }
  if (!r.ok) return { ok: false, refused: 'cancelled' };
  st.project.token = r.ok.token; st.project.folder = r.ok.folder; st.project.meta.saved = r.ok.saved;
  st.hist.mark_saved(); st.soundsDirty = false;
  draw_list();
  status('saved: ' + r.ok.folder + ' (' + r.ok.files.join(', ') + ')');
  return { ok: true, files: r.ok.files, folder: r.ok.folder };
}
async function open_project() {
  if (st.project && dirty_any() && !window.__hidden && !confirm('The open project has unsaved changes. Leave it?')) return { ok: false };
  const r = await inv('project.open');
  if (r.refused) { if (!window.__hidden) alert(r.refused); return { ok: false, refused: r.refused }; }
  if (!r.ok) return { ok: false };
  const s = r.ok.state;
  st.project = { meta: s.meta, token: r.ok.token, folder: r.ok.folder,
                 effects: s.effects.map(e => ({ id: e.id, name: e.name, number: e.number, assigned: e.assigned, origin: e.origin, script: new Doc(e.script, e.name), section: new Doc(e.section), mode: 'project', editable: !!r.ok.token, origin_text: (st.project && st.project.effects.find(x => x.id === e.id) || {}).origin_text || '' })) };
  st.hist = new History(1000);
  st.fx = st.project.effects[0];
  const pv = s.meta.preview || {};
  if (pv.loop_passes) st.loopPasses = pv.loop_passes;
  if (pv.fighters) { st.fighters = FG.clean(pv.fighters); fighters_ui(); }
  if (Number.isInteger(pv.targets) && pv.targets >= 1 && pv.targets <= 11) { st.targets = pv.targets; $('#targets').value = String(st.targets); }
  const fp = fingerprints(st.fx.script), want = new Set(((s.meta.view || {})['scripts/' + st.fx.name + '.txt'] || {}).muted || []);
  st.muted = new Set(fp.map((f, i) => (want.has(f) ? i : -1)).filter(i => i >= 0));
  st.sel.clear();
  if (r.ok.note) status(r.ok.note, true);
  draw_list();
  st.soundsDirty = false; SU.S.sel = null;
  if (!s.meta.sounds) s.meta.sounds = [];
  await SU.sync();
  if (s.meta.sounds.length) await SU.select(s.meta.sounds[0].id);
  await AU.opened(s.meta, r.ok.assets || null);
  return { ok: true, sounds: s.meta.sounds.length, note: r.ok.note || null, folder: r.ok.folder, effects: st.project.effects.length, script: st.fx.script.text(), muted: [...st.muted] };
}
async function do_export() {
  if (!st.project) return { ok: false, refused: 'no project: "New project from this" first' };
  const c = await inv('export.choose');
  if (c.refused) { if (!window.__hidden) alert(c.refused); return { ok: false, refused: c.refused }; }
  if (!c.ok) return { ok: false, refused: 'cancelled' };
  const r = await inv('export.run', { token: c.ok.token, state: project_state() });
  if (r.refused) { if (!window.__hidden) alert(r.refused); return { ok: false, refused: r.refused }; }
  $('#exportrep').value = r.ok.report || '';
  show_tab('export');
  status(r.ok.written ? 'exported ' + r.ok.files + ' files (nothing installed: Install... installs)' : 'NOT exported: ' + (r.ok.refused || []).join('; '), !r.ok.written);
  return { ok: !!r.ok.written, refused: r.ok.refused, files: r.ok.files, manifest: r.ok.manifest, report: r.ok.report };
}

// ---- (S2) the install: the list (a plan main keeps), the dry run, the tick, main's own consent dialog ----
function ilist_show(v, extra) {
  st.iplan = v;
  $('#ilist').textContent = (v ? v.text : '') + (extra ? '\n\n' + extra : '');
  $('#iread').checked = false;
  $('#iread').disabled = !(v && v.ok);
  const kind = v ? v.kind : 'install';
  const what = kind === 'uninstall' ? 'Uninstall' : kind === 'reinstall' ? 'Reinstall' : 'Install';
  $('#igo').textContent = what + '...';
  $('#ihead').textContent = what + (v && v.name ? ' "' + v.name + '"' : '') + (v && v.target ? ' - ' + v.target : '');
  $('#ireadtext').textContent = 'I have read this list: back up and ' + (kind === 'uninstall' ? 'change' : 'write') + ' these in ' + (v && v.target ? v.target : 'the opened SpellExtConfig');
  $('#istate').innerHTML = v ? (v.ok ? '<span class="ok">every check passed</span>' : '<span class="bad">refused: ' + esc((v.refused || [])[0] || '') + '</span>') : '';
  $('#ispellrow').hidden = kind === 'uninstall';
  igo_state();
}
function igo_state() { $('#igo').disabled = !(st.iplan && st.iplan.ok && $('#iread').checked); }
function spell_count() { const n = $('#spellname').value.length; $('#spellcnt').textContent = n + '/31' + (n > 12 ? ' (about 12 fit the Magic column)' : ''); }
async function install_list(dry, kind) {
  if (!st.project) { ilist_show(null, 'No project: open an installed effect, "New project from this" (or Open project...), then Install.'); show_tab('install'); return { ok: false, refused: 'no project' }; }
  show_tab('install');
  $('#iafter').textContent = '';
  const route = kind === 'reinstall' ? 'install.reinstall_plan' : 'install.plan';
  const r = await inv(route, { state: project_state(), spell: $('#mkspell').checked, spell_name: $('#spellname').value || undefined });
  if (r.refused) { ilist_show(null, 'NOT LISTED: ' + r.refused); return { ok: false, refused: r.refused }; }
  ilist_show(r.ok, dry ? 'Dry run: the same list again. Nothing was written.' : '');
  return { ok: r.ok.ok, refused: r.ok.refused, kind: r.ok.kind, numbers: r.ok.numbers, text: r.ok.text, check: r.ok.check, running: r.ok.running, files: (r.ok.install || r.ok).files };
}
async function uninstall_list(id) {
  show_tab('install');
  $('#iafter').textContent = '';
  const r = await inv('install.uninstall_plan', { id });
  if (r.refused) { ilist_show(null, 'NOT LISTED: ' + r.refused); return { ok: false, refused: r.refused }; }
  ilist_show(r.ok);
  return { ok: r.ok.ok, refused: r.ok.refused, kind: 'uninstall', text: r.ok.text };
}
async function install_go() {
  const v = st.iplan;
  if (!v || !v.ok || !$('#iread').checked) return { ok: false, refused: 'tick the box first' };
  $('#igo').disabled = true;
  const r = await inv(v.kind === 'uninstall' ? 'install.uninstall_commit' : 'install.commit', { token: v.token });
  st.iplan = null; $('#iread').checked = false; $('#iread').disabled = true; igo_state();
  if (r.refused) { $('#iafter').textContent = 'NOT DONE: ' + r.refused; status('not done: ' + r.refused, true); return { ok: false, refused: r.refused }; }
  $('#iafter').textContent = r.ok.report || '';
  status(r.ok.written ? (v.kind === 'uninstall' ? 'uninstalled' : 'installed') + ': see the Install tab' : r.ok.cancelled ? 'cancelled: nothing was written' : 'not done: ' + (r.ok.refused || []).join('; '), !r.ok.written);
  if (r.ok.written) { await refresh_sections(); await installed_list(); }
  return { ok: !!r.ok.written, cancelled: !!r.ok.cancelled, refused: r.ok.refused, report: r.ok.report };
}
async function refresh_sections() { const r = await inv('app.state'); if (r.ok) st.app = r.ok; await load_sections(); }
async function installed_list() {
  const r = await inv('install.status');
  const el = $('#installed');
  if (r.refused) { el.textContent = r.refused; return { ok: false, refused: r.refused }; }
  st.installed = r.ok.entries || [];
  el.innerHTML = (r.ok.problem ? '<div class="bad">' + esc(r.ok.problem) + '</div>' : '') + (st.installed.length ? '' : '<div class="note">nothing installed by the editor in this SpellExtConfig</div>') +
    st.installed.map((e, i) => '<div class="inst"><b>' + esc(e.name) + '</b> <small>(' + esc(e.id) + ')</small><br>effects ' + esc(Object.values(e.numbers.effects || {}).join(', ')) +
      (e.numbers.spell ? ', test spell ' + e.numbers.spell : '') + '; ' + esc(e.installed) + '<br><span class="' + (e.state === 'ok' ? 'st-ok' : 'st-bad') + '">' + esc(e.state) + '</span><br>' +
      '<button data-u="' + i + '">' + (e.finish ? 'Finish uninstall...' : 'Uninstall...') + '</button> <button data-r="' + i + '"' + (e.finish ? ' disabled' : '') + '>Reinstall...</button> <button data-b="' + i + '">Show backup folder</button> <small>' + esc(e.backup || '') + '</small></div>').join('');
  for (const b of el.querySelectorAll('button[data-u]')) b.onclick = () => uninstall_list(st.installed[Number(b.dataset.u)].id);
  for (const b of el.querySelectorAll('button[data-r]')) b.onclick = () => {
    const e = st.installed[Number(b.dataset.r)];
    if (!st.project || st.project.meta.id !== e.id) { status('Reinstall: open this project first (Open project...): ' + e.name, true); return; }
    install_list(false, 'reinstall');
  };
  for (const b of el.querySelectorAll('button[data-b]')) b.onclick = () => inv('install.show_backup', { backup: st.installed[Number(b.dataset.b)].backup });
  return { ok: true, entries: st.installed };
}

// ---- (S2) Add line: a valid default line at the playhead (doc/addline.js), one undo step ----
function addline_ctx() {
  const r = st.reading, pv = r && r.preview;
  if (!pv) return null;
  const end = pv.loop && pv.loop.on ? pv.loop.b + 1 : pv.length;
  const files = (pv.file || []).map((f, i) => ({ i, model: !!f.model, second: f.second || '', morph: !!f.morph_name }));
  const sel = st.sel.size === 1 ? [...st.sel][0] : null;
  return { frame: cur_frame(), end, length: pv.length, files, selected: sel, last_sound: AL.last_sound(st.fx.script), walls: AL.walls(st.items) };
}
function draw_addline() {
  const el = $('#addline');
  const f = st.fx, c = f && f.editable ? addline_ctx() : null;
  const opts = c ? AL.options(f.script, c) : AL.KINDS.map(k => ({ kind: k, label: AL.LABELS[k], ok: false, why: f && f.editable ? 'the script is refused as a whole: fix it in the Text tab' : 'read only: "New project from this" to edit' }));
  el.innerHTML = '<option value="">Add line...</option>' + opts.map(o => '<option value="' + o.kind + '"' + (o.ok ? '' : ' disabled') + ' title="' + esc(o.ok ? (o.note || 'at frame ' + c.frame) : o.why) + '">' + esc(o.label) + (o.ok ? '' : ' (greyed)') + '</option>').join('');
}
function add_line(kind, sound_id) {
  const c = addline_ctx();
  if (!c) { status('not added: the script is refused as a whole', true); return { ok: false }; }
  if (kind === 'sound' && sound_id === undefined) { sound_picker(c); return { ok: false, picker: true }; }
  let got = null;
  const ok = edit('add ' + kind, x => { const r = AL.add(x.script, kind, Object.assign({}, c, { sound_id })); got = r; return r.splices; }, { now: true });
  if (ok && got) { st.sel = new Set([got.index]); show_tab('line'); status('added line ' + (got.index + 1) + ': ' + got.body); }
  return { ok, line: got ? got.index + 1 : null, body: got ? got.body : null };
}
function sound_picker(c) {
  show_tab('line');
  const hs = st.handles || [];
  $('#lineform').innerHTML = '<div class="fh">Add a sound line at frame ' + c.frame + '</div><div class="frow">a game sound (1-751) or a handle <input id="sp-id" size="7" value="' + (c.last_sound || 9) + '"> ' +
    (hs.length ? '<select id="sp-h"><option value="">handles...</option>' + hs.filter(h => h.usable).map(h => '<option value="' + h.id + '">' + h.id + ' ' + esc(h.name) + '</option>').join('') + '</select>' : '') +
    (SU.clips().length ? ' <select id="sp-c"><option value="">project clips...</option>' + SU.clips().map(c => '<option value="' + esc(c.handle) + '"' + (c.id === SU.S.sel ? ' selected' : '') + '>' + esc(c.handle) + ' (channel ' + c.channel + ')</option>').join('') + '</select>' : '') +
    '</div><div class="frow"><button id="sp-ok">Insert</button> <button id="sp-no">Cancel</button></div>';
  if ($('#sp-h')) $('#sp-h').onchange = () => { if ($('#sp-h').value) $('#sp-id').value = $('#sp-h').value; };
  if ($('#sp-c')) $('#sp-c').onchange = () => { if ($('#sp-c').value) $('#sp-id').value = $('#sp-c').value; };
  $('#sp-ok').onclick = () => { const v = $('#sp-id').value.trim(); if (/^[A-Za-z_][A-Za-z0-9_]{0,22}$/.test(v)) { add_line('sound', v); return; } const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 65535) { status('not a sound number or handle name', true); return; } add_line('sound', n); };
  $('#sp-no').onclick = () => draw_forms();
}

// ---- edits ----
function edit(label, fn, o) {
  const f = st.fx;
  if (!f || !f.editable) return false;
  let parts;
  try { parts = fn(f) || []; } catch (e) { status('not changed: ' + e.message, true); return false; }
  if (!Array.isArray(parts) || (parts.length && !parts[0].doc)) parts = [{ doc: f.script, splices: parts }];
  if (!parts.some(p => p.splices.length)) return false;
  st.hist.push(label, parts, Object.assign({ before: [...st.sel] }, o || {}));
  after_edit(o && o.now);
  return true;
}
function undo() { if (!st.hist.can_undo()) return; st.hist.undo(); after_edit(true); }
function redo() { if (!st.hist.can_redo()) return; st.hist.redo(); after_edit(true); }

// the worker reads the texts (at once) and, once the edit settles, makes the frame table
async function after_edit(now) {
  const f = st.fx;
  if (!f) return null;
  const serial = ++st.readSerial;
  const req = { script: f.script.text(), section: f.section.text(), number: typeof f.number === 'number' ? f.number : 0x600 };
  const r = await inv('fx.read_text', req);
  if (serial !== st.readSerial) return null;
  if (!r.ok) { status(r.refused, true); return null; }
  st.reading = r.ok;
  st.items = items_by_line(r.ok.preview ? r.ok.preview.items : []);
  st.probs = new Map();
  for (const p of r.ok.problems) {
    const o = st.probs.get(p[0]);
    if (!o) st.probs.set(p[0], { ref: !!p[1], text: p[2], all: [p] });
    else { o.all.push(p); if (p[1] && !o.ref) { o.ref = true; o.text = p[2]; } }
  }
  st.rows = view_rows(f.script);
  draw_editor();
  draw_list();
  clearTimeout(st.frameTimer);
  const go = () => fetch_frames(serial, req);
  if (now) return go();
  st.frameTimer = setTimeout(go, 150);
  return null;
}
async function fetch_frames(serial, req) {
  const r = await inv('fx.frames', Object.assign({}, req, { targets: st.targets, loop_passes: st.loopPasses, muted: [...st.muted].map(i => i + 1) }));
  if (serial !== st.readSerial) return null;
  if (!r.ok) { status(r.refused, true); return null; }
  const pv = r.ok;
  st.lastPreview = pv;
  if (pv.skin_poses && pv.frames) for (const [f, di, mm] of pv.skin_poses.list) { const d = pv.frames[f] && pv.frames[f].d[di]; if (d) d.skin = mm; }      // (0.6.0) each skinned model draw carries its pose
  await auto_caster(pv);
  if (pv.ok && pv.frames) P.recut(pv.frames, { actors: scene_of().actors, mask: pv.mask });
  if (!pv.ok) { st.sec = null; if (st.player) st.player.set_section(null); render(); draw_editor(); return { ok: false, refused: pv.refused || st.reading.verdict }; }
  // the frame sequence played: the cast's frames, then (the loop on) the loop task's walk, its sounds only when due
  const seq = pv.frames.slice(0, pv.length), map = seq.map((x, i) => i);
  if (pv.walk) for (const w of pv.walk) { const fr = pv.frames[w[0]]; seq.push(w[1] ? fr : Object.assign({}, fr, { s: [] })); map.push(w[0]); }
  st.seqFrame = map;
  st.sec = { ok: true, name: st.fx.name, frames: seq, table: pv.frames, assets: pv.assets, sounds: pv.sounds, script: pv.script, mask: pv.mask, caster: pv.caster, targets: pv.targets,
             loop: pv.script.loop, length: pv.length };
  if (st.player) st.player.set_section(st.sec);
  st.bones = FG.bones_named(st.sec.frames);
  st.rnd = st.rnd || new P.RandomBones();
  await cam_refresh();
  st.tick = Math.min(st.tick, Math.max(0, T.ticks(seq.length, st.rate) - 1));
  await load_sounds(pv.sounds);
  sound_bars();
  set_range();
  render();
  draw_editor();
  const lim = preview_limits(pv);
  $('#secinfo').querySelectorAll('.lim').forEach(x => x.remove());
  if (lim.length) $('#secinfo').insertAdjacentHTML('beforeend', '<div class="note lim"><b>Not shown exactly by this preview:</b><br>' + lim.map(esc).join('<br>') + '</div>');
  $('#secinfo').querySelectorAll('.cast').forEach(x => x.remove());
  if (st.casterNote || st.casterLeftOut) $('#secinfo').insertAdjacentHTML('beforeend', '<div class="note cast">' + esc(st.casterNote || '') + (st.casterNote && st.casterLeftOut ? '<br>' : '') + (st.casterLeftOut ? '<b>' + esc(st.casterLeftOut) + '</b>' : '') + '</div>');
  if ($('#fg-note')) $('#fg-note').textContent = st.casterNote || '';
  const miss = (pv.assets || []).filter(a => a.problems && a.problems.length).map(a => 'file ' + a.i + ': ' + a.problems.join('; '));
  $('#secinfo').querySelectorAll('.miss').forEach(x => x.remove());
  if (miss.length) $('#secinfo').insertAdjacentHTML('beforeend', '<div class="bad miss">' + esc(miss.join(' | ')) + '</div>');
  return { ok: true, frames: seq.length };
}
const soundCache = new Map();
async function load_sounds(list) {
  st.soundInfo = [];
  const routes = [];
  for (const snd of list || []) {
    const key = snd.route + ':' + snd.id;
    let inf = soundCache.get(key);
    if (!inf) {
      const d = await inv('fx.sound', { route: snd.route, id: snd.id });
      inf = d.ok && !d.ok.problem ? await st.sounds.add(snd.route, snd.id, d.ok) : { decoded: false, problem: d.ok ? d.ok.problem : d.refused };
      soundCache.set(key, inf);
    }
    st.soundInfo.push(Object.assign({ route: snd.route, id: snd.id }, inf));
    routes.push('<div>sound ' + snd.id + (snd.name ? ' (' + esc(snd.name) + ')' : '') + (snd.channel ? ', channel ' + snd.channel : '') + ': ' + esc(snd.line) +
      (inf.decoded ? ' Decoded: ' + inf.seconds.toFixed(2) + ' s.' : ' <span class="bad">' + esc(inf.problem || 'not decoded') + '</span>') + '</div>');
  }
  const rv = SU.S.route && SU.S.route.settings;
  routes.push('<div>Pan: the game\'s law (x*128/320 of the masked actors\' centre) on the preview\'s camera (approximate); ' + (rv && rv.centred ? 'centred in game (' + esc(rv.from.centred) + '): the preview centres too' : 'FFNx: v = p*2/127 - 1') + '. Channels: every channel cuts (kind 0x20 on channel 1, or 6 when over 0x20000 bytes). Hits: a ring at the target (red), "hit at end" (orange).</div>');
  $('#routes').innerHTML = routes.join('');
}

// ---- the editor's views of the texts ----
function status(text, bad) { $('#status').textContent = text || ''; $('#status').className = bad ? 'bad' : ''; }
function draw_editor() {
  const f = st.fx, r = st.reading;
  if (!f || !r) return;
  const s = r.script;
  const lines = f.script.count, bytes = f.script.text().length, tll = st.rows.length;
  $('#verdict').innerHTML = (r.ok ? '<span class="ok">' : '<span class="bad">') + esc(r.verdict) + '</span>' +
    (!r.ok && r.preview ? ' <span class="bad">| the DLL would play none of this: the preview shows the other lines</span>' : '') +
    (r.whole_refused ? ' <span class="bad">| refused as a whole: nothing to show</span>' : '') +
    ' <span class="cnt">' + tll + '/2048 timeline lines, ' + lines + '/12000 lines, ' + Math.ceil(bytes / 1024) + '/512 KB, ' + (s.files || 0) + '/32 files, ' + (s.length || 0) + '/600 frames</span>' +
    (f.editable ? '' : ' <span class="note">read only: "New project from this" to edit</span>');
  const pv = r.preview;
  const tlLen = pv ? pv.length : s.length || 1;
  const loop = pv ? pv.loop : null;
  const table = st.lastPreview && st.lastPreview.frames ? st.lastPreview.frames : null;
  const end = table ? table.length : tlLen;
  const budget = [];
  if (table) table.forEach((fr, i) => { budget[i] = { s: fr.d ? fr.d.filter(x => x[0] === 1).length : 0, m: fr.d ? fr.d.filter(x => x[0] === 4).length : 0, f: fr.fl ? fr.fl.length : 0 }; });
  const hits = pv ? pv.items.filter(it => it[0] === 2) : [];
  const firstHit = hits.length ? Math.min(...hits.map(it => it[8])) : -1;
  const defaultHit = pv && pv.items.some(it => it[0] === 2 && it[11] === 0) ? Math.floor(tlLen / 3) : -1;
  for (const [, it] of st.items) it.wall = it.cmd === 'actors' && (it.item[1] & 0x31) !== 0 && [0, 3, 4, 5].includes(it.item[13]);
  tl.set({ rows: st.rows, items: st.items, problems: st.probs, length: tlLen, end, loop, budget, targets: st.targets, sel: st.sel, play: cur_frame(), editable: f.editable,
           collapsed: st.collapsed, muted: st.muted, firstHit, defaultHit });
  // the text pane: rewritten only when it differs and is not being typed in (the caret kept)
  const ta = $('#text');
  const pane = f.script.pane();
  if (ta.value !== pane && document.activeElement !== ta) { const sc = ta.scrollTop; ta.value = pane; ta.scrollTop = sc; }
  ta.readOnly = !f.editable;
  draw_gutter();
  const pl = [];
  for (const p of r.section_problems) pl.push('<div class="' + (p[1] ? 'bad' : 'note') + '">section line ' + p[0] + ': ' + esc(p[2]) + '</div>');
  for (const p of r.problems.slice(0, 300)) pl.push('<div class="' + (p[1] ? 'bad' : 'note') + '" data-l="' + p[0] + '">line ' + p[0] + ': ' + esc(p[2]) + '</div>');
  $('#problems').innerHTML = pl.join('') || '<div class="ok">no refusal, no note</div>';
  for (const d of $('#problems').querySelectorAll('div[data-l]')) d.onclick = () => select_line(Number(d.dataset.l) - 1);
  draw_forms();
  draw_addline();
}
function draw_gutter() {
  const f = st.fx, n = f.script.count, out = [];
  for (let i = 1; i <= n + 1; i++) { const p = st.probs.get(i); out.push(p ? '<span class="' + (p.ref ? 'gr' : 'ga') + '" title="' + esc(p.text) + '">' + i + '</span>' : String(i)); }
  $('#gutter').innerHTML = out.join('\n');
  $('#gutter').scrollTop = $('#text').scrollTop;
}
function files_list() {
  const r = st.reading;
  if (!r) return [];
  const list = r.script.file && r.script.file.length ? r.script.file : r.preview ? r.preview.file : [];
  return list.map((x, i) => Object.assign({ i }, x));
}
function draw_forms() {
  const f = st.fx;
  if (!f) return;
  const sel = [...st.sel];
  if (sel.length === 1) {
    const i = sel[0], it = st.items.get(i + 1);
    line_form($('#lineform'), f.script, i, {
      editable: f.editable, item: it, problems: st.probs.get(i + 1) ? st.probs.get(i + 1).all : [], files: files_list(), handles: st.handles,
      set: (k, v) => edit('set ' + k, x => (v === null ? O.remove_key(x.script, i, k) : O.set_key(x.script, i, k, v)), { now: true }),
      word: (w, on) => edit(w, x => O.set_word(x.script, i, w, on), { now: true }),
      frame: (a, b) => edit('frames', x => (a === null ? O.clear_frame(x.script, i) : O.set_frame(x.script, i, a, b)), { now: true }),
      arg: v => edit('file', x => O.set_arg(x.script, i, v), { now: true }),
      ease: (n, c) => edit('ease', x => O.ease(x.script, i, it, n, c), { now: true }),
      act: a => line_act(a),
    });
  } else if (sel.length > 1) {
    $('#lineform').innerHTML = '<div class="fh">' + sel.length + ' lines selected</div><div class="frow tools">Retime by <input id="rk" size="4" value="1.5"> about <select id="ra"><option value="play">the playhead</option><option value="start">the selection\'s start</option></select> <button id="rtm">Retime</button> <label><input type="checkbox" id="rl" checked> length too</label></div>' +
      '<div class="frow tools"><button data-act="dup">Duplicate</button> <button data-act="del">Delete</button> <button data-act="mute">Mute</button></div>';
    $('#rtm').onclick = () => retime(Number($('#rk').value), $('#ra').value, $('#rl').checked);
    for (const b of $('#lineform').querySelectorAll('button[data-act]')) b.onclick = () => line_act(b.dataset.act);
  } else head_form($('#lineform'), f.script, {
    editable: f.editable,
    head: (k, v) => edit(k, x => (v === '' ? O.remove_lines(x.script, [O.head_line(x.script, k)].filter(j => j >= 0)) : O.set_head(x.script, k, v)), { now: true }),
    file_value: (i, v) => edit('file line', x => O.set_file_value(x.script, i, v), { now: true }),
    file_remove: (i) => edit('remove file', x => { const n = O.file_lines(x.script).find(q => q.index === i); return n ? O.file_remove(x.script, n.n) : []; }, { now: true }),
    file_add: (v) => edit('add file', x => O.file_insert(x.script, O.file_lines(x.script).length, v), { now: true }),
  });
  section_form($('#sectionform'), {
    editable: f.editable, number: typeof f.number === 'number' ? '0x' + f.number.toString(16) : f.number + ' (the export picks a free number from 0x600)',
    problems: st.reading ? st.reading.section_problems : [], loop: st.reading && st.reading.script.loop,
    get: k => O.section_get(f.section, k),
    set: (k, v) => edit('section ' + k, x => [{ doc: x.section, splices: v === null ? O.section_remove(x.section, k) : O.section_set(x.section, k, v) }], { now: true }),
  });
}
function line_act(a) {
  const sel = [...st.sel].sort((x, y) => x - y);
  if (!sel.length) return;
  if (a === 'dup') edit('duplicate', x => O.duplicate(x.script, sel), { now: true });
  else if (a === 'del') { st.sel = new Set(); edit('delete', x => O.remove_lines(x.script, sel), { now: true }); }
  else if (a === 'up' && sel[0] > 0) { const i = sel[0]; st.sel = new Set([i - 1]); edit('move up', x => O.reorder(x.script, i, i - 1), { now: true }); }
  else if (a === 'down') { const i = sel[0]; if (i + 1 < st.fx.script.count) { st.sel = new Set([i + 1]); edit('move down', x => O.reorder(x.script, i, i + 2), { now: true }); } }
  else if (a === 'mute') { for (const i of sel) { if (st.muted.has(i)) st.muted.delete(i); else st.muted.add(i); } after_edit(true); }
}
function retime(k, anchor, withLength) {
  if (!(k > 0 && k <= 8)) return;
  const sel = [...st.sel];
  const A = anchor === 'start' ? Math.min(...sel.map(i => (st.items.get(i + 1) || { from: 0 }).from)) : cur_frame();
  let kept = [];
  edit('retime', x => {
    const r = O.retime(x.script, sel, k, A, st.items);
    kept = r.kept;
    const sp = r.splices;
    const len = O.length_of(x.script) || (st.reading && st.reading.script.length);
    if (withLength && len) sp.push(...O.set_head(x.script, 'length', String(Math.max(1, Math.min(600, Math.round(len * k))))));
    return sp;
  }, { now: true });
  if (kept.length) status('these lines would have vanished and keep one frame: ' + kept.join(', '));
}
function select_line(i) {
  st.sel = new Set([i]);
  draw_editor(); tl.show(i);
  const ta = $('#text');
  if (document.activeElement !== ta) ta.scrollTop = Math.max(0, i * 15 - 60);
}

// ---- the player ----
function cur_frame() {
  const n = st.sec && st.sec.frames ? st.sec.frames.length : 1;
  const v = T.at(st.tick, n, st.rate);
  return st.seqFrame[v.u] !== undefined ? st.seqFrame[v.u] : v.u;
}
function ctx_now(parts) {
  const aspect = $('#aspect').checked ? 16 / 9 : 4 / 3;
  let cam = P.camera(st.view, aspect);
  const cv = st.camviews && st.camviews.views;
  if (cv && cv.length) { const fn = cur_frame(); cam = P.look_camera(cv[Math.max(0, Math.min(cv.length - 1, fn))], aspect); }   // (0.6.0) the spell's camera file, played
  else if (st.plain) cam = P.look_camera([10000, -5000, 6000, 0, 400, 300, 512, 0], aspect);
  if (parts && parts.shake) { const s = FX.shake_world(FX.cam_shorts(cam.R), parts.shake); cam = Object.assign({}, cam, { eye: [cam.eye[0] - s[0], cam.eye[1] - s[1], cam.eye[2] - s[2]] }); }
  // (S4) every actor at its place whatever the Fighters menu shows (fighters.js scene: the effect's numbers never change)
  const sc = scene_of();
  return { cam, actors: sc.actors, mask: st.sec ? st.sec.mask : 0x10, rnd: st.rnd, scene: sc };
}
// ---- (0.6.0) the camera of the effect: the spell's camera file played by the DLL's camera player (wasm), or the preview's own orbit
function cam_note(t, bad) { const n = $('#camnote'); if (n) { n.textContent = t; n.className = bad ? 'bad' : 'note'; } }
async function cam_refresh() {
  const sel = $('#camsel');
  if (!sel) return;
  if (!st.cams) {
    st.cams = ((await inv('fx.camera_list')).ok) || [];
    sel.innerHTML = '<option value="orbit">own camera (drag)</option><option value="auto">the spell\'s camera</option>' + st.cams.map(c => '<option value="' + c.number + '">0x' + c.number.toString(16) + ' ' + esc(c.file.replace(/\.txt$/i, '')) + '</option>').join('');
    sel.value = 'auto'; sel.onchange = () => { st.camviews = null; cam_refresh().then(() => render()); };
  }
  st.camviews = null; cam_note('');
  let want = sel.value, number = null, why = '';
  if (want === 'auto') {
    const num = st.fx && typeof st.fx.number === 'number' ? st.fx.number : null;
    const sp = num === null ? [] : ((await inv('fx.spell_cameras', { number: num })).ok || []);
    const pick = sp.map(x => (st.targets > 1 ? (x.multi !== null ? x.multi : x.single) : (x.single !== null ? x.single : x.multi))).find(x => x !== null && x !== undefined);
    if (pick === undefined) { cam_note(num === null ? '' : 'no spell of the opened config plays this effect with a camera of its own: the preview\'s own camera'); return; }
    if (pick === 0xffff) { cam_note('the spell plays this effect with no camera of its own (camera 0xffff = none): the preview\'s own camera is used'); return; }
    number = pick; why = ' (the camera of ' + sp[0].spell + ')';
  } else if (want !== 'orbit') number = Number(want);
  if (number === null) return;
  if (!st.sec || !st.sec.frames) return;
  const sc = scene_of();
  const actors = []; for (let t = 0; t < 15; t++) { const a = sc.actors[t]; actors.push(a ? { place: [a.pos[0], a.pos[2]], bones: a.bones.slice(0, 50), body: Math.min(1, a.bones.length - 1) } : null); }
  const r = await inv('fx.camera_views', { number, frames: Math.min(700, Math.max(1, st.sec.length || st.sec.frames.length)), caster: 0, mask: st.sec.mask, home: [[10000, -5000, 6000], [0, 400, 300]], actors });
  const v = r.ok;
  if (!v || v.problem || r.refused) { cam_note((v && v.problem) || r.refused || 'the camera could not be played', true); return; }
  st.camviews = v;
  cam_note('camera 0x' + number.toString(16) + ' (' + v.file + ')' + why + ' played by the DLL\'s camera player on the preview\'s stand-in fighters: approximate (places, the unit of one in a rare frame, roll not drawn)');
}
// (0.6.0) what the preview cannot show, or shows approximately, in THIS script, in plain words with the lines (sxfx.js ITEM_FIELDS indices)
function preview_limits(pv) {
  const it = (pv.script && pv.script.items) || [], out = [], by = {};
  const skinned = new Set((((pv.script && pv.script.file) || pv.file || [])).map((f, i) => f && f.morph_name && /\.skn$/i.test(f.morph_name) ? i : -1).filter(i => i >= 0));     // files with a skin= skeleton: their clips ARE played (0.6.0)
  const add = (k, ln) => { (by[k] = by[k] || []).push(ln); };
  for (const x of it) {
    const kind = x[0], line = x[11], face = x[40], given = x[7], at = x[2];
    if (kind === 4 && (face & 4)) add('face=bone: the model is drawn upright at the bone, not in the bone\'s own axes', line);
    if (kind === 4 && x[3] & 0x1f && !skinned.has(x[1])) add('clip=, keys=, speed=, play= or mix= on a file without a skin= skeleton: there is no clip to play; the model stands in its rest shape', line);
    if ((kind === 1 || kind === 4) && (given & 0x60) && at !== 2) add('result= or land=: the game\'s order of the cast\'s results is not known here; result N is taken as the Nth target in turn', line);
    if (kind === 2 && x[1]) add('hit next / hit round: shown as an ordinary hit ring; the game shows the results (damage numbers) itself', line);
    if (kind === 11) add('parts: the enemy\'s model look is changed by the game; the preview does not change any look', line);
    if (kind === 10) add('map: the battle\'s map change is done by the game; not played here', line);
    if (kind === 9) add('move: the cast waits for a move of the game\'s; not played here', line);
  }
  for (const [k, lines] of Object.entries(by)) if (k) out.push('line' + (lines.length > 1 ? 's ' : ' ') + [...new Set(lines)].slice(0, 12).join(', ') + (lines.length > 12 ? ' ...' : '') + ' - ' + k);
  const files = (pv.script && pv.script.file) || pv.file || [];
  if (pv.skin_poses && pv.skin_poses.why) for (const w of pv.skin_poses.why) out.push(w);       // a skeleton that cannot be played: why, and that the model stands in its rest shape
  return out;
}
function set_range() {
  const len = st.sec && st.sec.frames ? st.sec.frames.length : 0;
  $('#scrub').max = String(Math.max(0, T.ticks(len, st.rate) - 1));
  $('#scrub').value = String(st.tick);
}
function hits_now(u) {
  const out = [];
  if (!st.sec || !st.sec.frames) return out;
  for (let f = Math.max(0, u - 3); f <= u && f < st.sec.frames.length; f++) {
    const fr = st.sec.frames[f];
    for (let t = 0; t < 15; t++) { if (fr.h >> t & 1) out.push({ actor: t, age: u - f, end: false }); if (fr.e >> t & 1) out.push({ actor: t, age: u - f, end: true }); }
  }
  return out;
}
function render() {
  if (!st.player) return null;
  const fr = st.sec && st.sec.frames ? st.sec.frames : [];
  const v = T.view(fr, fr.length, st.tick, st.rate, st.sec && st.sec.script ? { items: st.sec.script.items, loop: st.sec.loop && st.sec.loop.on ? st.sec.loop : null, map: st.seqFrame } : null);
  const page = v.page >= 0 ? v.page : v.u;
  const lag = FX.lagged(fr, page), now = fr[page];
  const parts = { stage: FX.stage_of(lag), shake: FX.shake_of(lag), actors: FX.actors_of(lag), fills: v.page >= 0 ? FX.fills_of(now) : [], back: now ? FX.back_of(now) : null };
  if (st.plain) { parts.stage = { hide_floor: true }; parts.back = [31 / 255, 33 / 255, 38 / 255]; parts.shake = null; parts.actors = {}; parts.fills = []; }   // (0.6.0) plain = models and sprites only (the comparison's top row draws nothing else): no fills or flashes either
  const ctx = ctx_now(parts);
  st.rnd = st.rnd || new P.RandomBones();
  const stats = st.player.render(v, ctx, { hits: st.plain ? [] : hits_now(v.u), parts, fighters: st.plain ? Object.assign({}, ctx.scene, { drawn: [], look: 'none', hits: false, bones: st.bones, targets: st.targets }) : Object.assign({}, ctx.scene, { bones: st.bones, targets: st.targets }) });
  st.lastStats = Object.assign({ caster: st.casterName || 'Cloud', caster_note: st.casterNote || '', left_out: st.casterLeftOut || '', tick: st.tick, u: v.u, k: v.k, n: v.n, page: v.page, frame: st.seqFrame[v.u], table_sprites: v.sprites.length, table_models: v.models.length,
                                 fills_on: parts.fills.length, stage: parts.stage, shake: parts.shake, actors_set: Object.keys(parts.actors).length, back: parts.back }, stats);
  const secs = (v.u + v.k / v.n) / 15;
  const fnum = st.seqFrame[v.u];
  $('#pos').textContent = fr.length ? 'frame ' + fnum + (fnum !== v.u ? ' (step ' + v.u + ': the loop task)' : '') + (v.n > 1 ? ' + ' + v.k + '/' + v.n : '') + ' of ' + fr.length + '  ' + secs.toFixed(3) + ' s' : '-';
  const ev = v.events;
  const evs = ev ? (ev.s || []).map(x => 'sound ' + x[4] + ' pan ' + SU.pan_of(x[2])).concat(ev.h ? ['hit ' + ev.h.toString(16)] : []).concat(ev.e ? ['hit at end ' + ev.e.toString(16)] : []) : [];
  const fx = [parts.stage ? 'stage' + (parts.stage.hide ? ' hide ' + parts.stage.hide : '') + (parts.stage.dark ? ' dark ' + parts.stage.dark.toFixed(2) : '') : '', parts.fills.length ? parts.fills.length + ' fill(s)' : '',
              parts.back ? 'backdrop' : '', parts.shake ? 'shake ' + parts.shake.join(',') : '', Object.keys(parts.actors).length ? 'actors ' + Object.keys(parts.actors).join(',') : ''].filter(Boolean);
  $('#hud').textContent = (st.sec ? (st.sec.name || '') + '  ' : '') + 'rate ' + st.rate + (v.k ? '  (in-between call ' + v.k + ')' : '') +
    '\nsprites ' + stats.sprites + ' (' + stats.quads + ' quads)  models ' + stats.models + (fx.length ? '\n' + fx.join('  ') : '') + (evs.length ? '\n' + evs.join('  ') : '') + (v.ended && fr.length ? '\n(ended)' : '');
  if (tl) { tl.d.play = cur_frame(); tl.draw(); }
  return st.lastStats;
}
function set_tick(t) {
  const len = st.sec && st.sec.frames ? st.sec.frames.length : 0;
  st.tick = Math.max(0, Math.min(Math.max(0, T.ticks(len, st.rate) - 1), t | 0));
  $('#scrub').value = String(st.tick);
  return render();
}
function stop() { st.playing = false; st.sounds.stop(); $('#play').textContent = 'Play'; }
async function play() {
  if (!st.sec || !st.sec.frames) return;
  if (st.playing) { stop(); return; }
  const len = st.sec.frames.length;
  if (st.tick >= T.ticks(len, st.rate) - 1) set_tick(0);
  const ac = st.sounds.context();
  try { await ac.resume(); } catch (e) { /* no audio device: plays silent */ }
  const u0 = Math.ceil(st.tick / T.mult(st.rate));
  st.sounds.stop();
  const rv = SU.S.route ? SU.S.route.settings : null;
  st.playT0 = st.sounds.schedule(T.sounds_from(st.sec.frames, u0), st.sec.sounds || [], 0.05,
                                 { pan_of: m => SU.pan_of(m), centred: !!(rv && rv.centred && !st.hearPanned), external: !!(rv && rv.external), pan_table: SU.S.route ? SU.S.route.pan_table : null, end: (len - u0) / 15 }) - (u0 - st.tick / T.mult(st.rate)) / 15;
  st.playTick0 = st.tick;
  st.playing = true; $('#play').textContent = 'Pause';
  const step = () => {
    if (!st.playing) return;
    const n = T.mult(st.rate);
    const t = Math.floor((ac.currentTime - st.playT0) * 15 * n);
    const tick = st.playTick0 + Math.max(0, t);
    // the effect's end stops no sound in the game (spellext.c 19561-19582): the sources ring out
    if (tick >= T.ticks(len, st.rate)) { set_tick(T.ticks(len, st.rate) - 1); st.playing = false; $('#play').textContent = 'Play'; return; }
    if (tick !== st.tick) set_tick(tick);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function seek_frame(f) { const i = st.seqFrame.indexOf(f); stop(); const r = set_tick((i >= 0 ? i : f) * T.mult(st.rate)); draw_addline(); return r; }

function show_tab(t) {
  for (const x of ['line', 'section', 'text', 'info', 'sounds', 'assets', 'export', 'install', 'installed']) { $('#pane-' + x).hidden = x !== t; $('#rt-' + x).classList.toggle('on', x === t); }
  if (t === 'assets') AU.draw();
  if (t === 'installed') installed_list();
  if (t === 'sounds') { if (!SU.S.route && st.app && st.app.state && st.app.state.open) SU.route(); else SU.draw(); }
}

// ---- (S4) the Fighters menu: per-group switches, Hide all / Show all, the look, the target count; remembered in the
// settings, and in the project (meta.preview.fighters) once it is saved; a project's own value wins when it is opened
function fighters_ui() {
  const f = st.fighters;
  if (!$('#fpanel')) return;
  for (const k of ['caster', 'party', 'targets', 'bystander', 'hits']) $('#fg-' + k).checked = !!f[k];
  for (const r of document.querySelectorAll('input[name=fglook]')) r.checked = r.value === f.look;
  $('#fg-count').value = String(st.targets);
  if ($('#fg-model')) $('#fg-model').value = f.model || '';
  $('#fg-by').textContent = st.targets >= 6 ? ' (none with 6 targets)' : '';
  $('#fighters').textContent = 'Fighters' + (f.look === 'none' || FG.all_hidden(f) ? ' (hidden)' : f.look === 'markers' ? ' (markers)' : '');
}
function set_fighters(f) {
  st.fighters = FG.clean(f);
  fighters_ui();
  if (st.project) st.project.meta.preview = Object.assign({}, st.project.meta.preview || {}, { fighters: Object.assign({}, st.fighters) });
  inv('app.settings', { fighters: st.fighters });
  const stats = render();
  return { ok: true, fighters: Object.assign({}, st.fighters), stats };
}
function toggle_fpanel(on) { const p = $('#fpanel'); p.hidden = on === undefined ? !p.hidden : !on; }
function hook_fighters() {
  $('#fighters').onclick = () => toggle_fpanel();
  for (const k of ['caster', 'party', 'targets', 'bystander', 'hits']) $('#fg-' + k).onchange = () => set_fighters(Object.assign({}, st.fighters, { [k]: $('#fg-' + k).checked }));
  $('#fg-model').onchange = async () => { set_fighters(Object.assign({}, st.fighters, { model: $('#fg-model').value })); await load_caster(); const t = st.tick; await after_edit(true); set_tick(t); };
  for (const r of document.querySelectorAll('input[name=fglook]')) r.onchange = () => set_fighters(Object.assign({}, st.fighters, { look: r.value }));
  $('#fg-hide').onclick = () => set_fighters(FG.hide_all(st.fighters, true));
  $('#fg-show').onclick = () => set_fighters(Object.assign(FG.hide_all(st.fighters, false), { look: st.fighters.look === 'none' ? 'cloud' : st.fighters.look }));
  $('#fg-count').onchange = () => { $('#targets').value = $('#fg-count').value; $('#targets').onchange(); };
  $('#fg-default').onclick = async () => { await inv('app.settings', { fighters: st.fighters, targets: st.targets }); status('the Fighters choice is the default now (the editor\'s settings)'); };
  $('#fg-close').onclick = () => toggle_fpanel(false);
  $('#fg-note').textContent = FG.NOTE;
}

function hook_ui() {
  $('#pick').onclick = async () => { const r = await inv('app.pick_folder'); if (r.refused) alert(r.refused); await refresh(); };
  $('#filter').oninput = draw_list;
  $('#play').onclick = play;
  $('#back').onclick = () => { stop(); set_tick(st.tick - 1); };
  $('#fwd').onclick = () => { stop(); set_tick(st.tick + 1); };
  $('#scrub').oninput = () => { stop(); set_tick(Number($('#scrub').value)); };
  $('#rate').onchange = () => { const u = st.tick / T.mult(st.rate); st.rate = Number($('#rate').value); stop(); inv('app.settings', { rate: st.rate }); set_range(); set_tick(Math.round(u * T.mult(st.rate))); };
  $('#targets').onchange = async () => { st.targets = Number($('#targets').value); inv('app.settings', { targets: st.targets }); fighters_ui(); const t = st.tick; await after_edit(true); set_tick(t); };
  $('#passes').onchange = async () => { st.loopPasses = Number($('#passes').value) || 2; await after_edit(true); };
  $('#aspect').onchange = render;
  $('#camreset').onclick = () => { st.view = {}; st.camviews = null; if ($('#camsel')) $('#camsel').value = 'orbit'; cam_note(''); render(); };
  $('#newproj').onclick = () => new_project();
  $('#openproj').onclick = () => open_project();
  $('#saveproj').onclick = () => save(false);
  $('#saveas').onclick = () => save(true);
  $('#export').onclick = () => do_export();
  $('#undo').onclick = undo; $('#redo').onclick = redo;
  for (const x of ['line', 'section', 'text', 'info', 'sounds', 'assets', 'export', 'install', 'installed']) $('#rt-' + x).onclick = () => show_tab(x);
  hook_fighters();
  AU.hook();
  $('#simport').onclick = () => SU.import_file();
  $('#sgames').onclick = () => SU.games('');
  $('#sremove').onclick = () => SU.remove();
  $('#spanned').onchange = () => { st.hearPanned = $('#spanned').checked; };
  $('#install').onclick = () => install_list(false);
  $('#iplan').onclick = () => install_list(false, st.iplan && st.iplan.kind === 'reinstall' ? 'reinstall' : undefined);
  $('#idry').onclick = () => (st.iplan && st.iplan.kind === 'uninstall' ? uninstall_list(st.iplan.id) : install_list(true, st.iplan && st.iplan.kind === 'reinstall' ? 'reinstall' : undefined));
  $('#iread').onchange = igo_state;
  $('#igo').onclick = () => install_go();
  $('#spellname').oninput = spell_count;
  $('#addline').onfocus = draw_addline;
  $('#addline').onchange = () => { const k = $('#addline').value; $('#addline').value = ''; if (k) add_line(k); };
  // the text pane: typing is a text patch (one history entry per pause of 1 s or per line left)
  const ta = $('#text');
  let typing = null;
  ta.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const f = st.fx;
      if (!f || !f.editable) return;
      let sp;
      try { sp = f.script.from_pane(ta.value); } catch (e) { status('not changed: ' + e.message, true); ta.value = f.script.pane(); return; }
      if (!sp.length) return;
      for (const p of sp) f.script.apply(p);
      const lineNow = ta.value.slice(0, ta.selectionStart).split('\n').length;
      st.hist.push('typing', [{ doc: f.script, splices: sp }], { coalesce: 'text:' + lineNow });
      after_edit(false);
    }, 60);
  };
  ta.onscroll = () => { $('#gutter').scrollTop = ta.scrollTop; };
  ta.onclick = () => { const l = ta.value.slice(0, ta.selectionStart).split('\n').length - 1; st.sel = new Set([l]); tl.set({ sel: st.sel }); draw_forms(); };
  const cv = $('#view');
  let drag = null;
  cv.onmousedown = e => { if (st.camviews) { $('#camsel').value = 'orbit'; st.camviews = null; cam_note(''); } drag = [e.clientX, e.clientY, P.camera(st.view)]; };
  window.addEventListener('mouseup', () => { drag = null; });
  window.addEventListener('mousemove', e => { if (!drag) return; const c = drag[2]; st.view = { yaw: c.yaw - (e.clientX - drag[0]) * 0.008, pitch: Math.max(-0.2, Math.min(1.45, c.pitch + (e.clientY - drag[1]) * 0.006)), dist: c.dist, focus: c.focus }; render(); });
  cv.onwheel = e => { e.preventDefault(); const c = P.camera(st.view); st.view = { yaw: c.yaw, pitch: c.pitch, dist: Math.max(1500, Math.min(40000, c.dist * (e.deltaY > 0 ? 1.12 : 0.89))), focus: c.focus }; render(); };
  window.onkeydown = e => {
    const tag = e.target.tagName;
    const inField = (tag === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') || tag === 'TEXTAREA' || tag === 'SELECT';
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(false); return; }
    if (inField) return;
    if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); return; }
    if (mod && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); line_act('dup'); return; }
    if (e.key === 'Delete') { line_act('del'); return; }
    if (e.key === ' ') { e.preventDefault(); play(); return; }
    if ((e.key === 'f' || e.key === 'F') && !mod && !e.shiftKey) { e.preventDefault(); toggle_fpanel(); return; }
    if ((e.key === 'H') && e.shiftKey && !mod) { e.preventDefault(); set_fighters(FG.hide_all(st.fighters, !FG.all_hidden(st.fighters))); return; }
    if (e.key === 'ArrowLeft' && e.shiftKey) { edit('move', x => O.move(x.script, [...st.sel], -1, st.items), { now: true }); return; }
    if (e.key === 'ArrowRight' && e.shiftKey) { edit('move', x => O.move(x.script, [...st.sel], 1, st.items), { now: true }); return; }
    if (e.key === '[' && st.sel.size === 1) { edit('stretch', x => O.stretch(x.script, [...st.sel][0], 'last', -1, st.items), { now: true }); return; }
    if (e.key === ']' && st.sel.size === 1) { edit('stretch', x => O.stretch(x.script, [...st.sel][0], 'last', 1, st.items), { now: true }); return; }
    if (e.key === 'ArrowLeft') { stop(); set_tick(st.tick - 1); }
    if (e.key === 'ArrowRight') { stop(); set_tick(st.tick + 1); }
    if (e.key === 'Home') { stop(); set_tick(0); }
    if (e.key === 'End') { stop(); set_tick(1e9); }
  };
  $('#tabplayer').onclick = () => { $('#page-player').hidden = false; $('#page-self').hidden = true; $('#tabplayer').classList.add('on'); $('#tabself').classList.remove('on'); };
  $('#tabself').onclick = () => { $('#page-player').hidden = true; $('#page-self').hidden = false; $('#tabself').classList.add('on'); $('#tabplayer').classList.remove('on'); };
  $('#selfrun').onclick = async () => { const r = await runSelfTest(); show_self(r); };
  $('#selfsave').onclick = async () => { const t = $('#selftext').value; if (!t) return; const r = await inv('selftest.save', { text: t }); if (r.refused) alert(r.refused); };
  window.addEventListener('beforeunload', e => { if (st.project && st.hist.dirty() && !window.__hidden) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('resize', () => tl && tl.draw());
}

function timeline_host() {
  return {
    onSelect: (idxs, add) => { if (add) for (const i of idxs) { if (st.sel.has(i)) st.sel.delete(i); else st.sel.add(i); } else st.sel = new Set(idxs); tl.set({ sel: st.sel }); draw_forms(); show_tab('line'); },
    onMove: (idxs, d, dup) => edit(dup ? 'duplicate and move' : 'move', x => {
      if (!dup) return O.move(x.script, idxs, d, st.items);
      // Alt-drag: the copies (below each line) move; the originals stay
      const sorted = idxs.slice().sort((a, b) => a - b), sp = O.duplicate(x.script, sorted), moved = new Map();
      sorted.forEach((i, k) => { const it = st.items.get(i + 1); if (it) moved.set(i + 2 + k, it); });
      return sp.concat(O.move(x.script, [...moved.keys()].map(l => l - 1), d, moved));
    }, { now: true }),
    onStretch: (i, edge, d) => edit('stretch', x => O.stretch(x.script, i, edge, d, st.items), { now: true }),
    onLength: n => edit('length', x => O.set_head(x.script, 'length', String(n)), { now: true }),
    onLoop: (which, f) => edit('loop zone', x => {
      const lp = st.reading.preview && st.reading.preview.loop;
      if (!lp) return [];
      let a = lp.a, b = lp.b, ia = lp.intro_a, ib = lp.intro_b;
      if (which === 'loop_a') { a = f; if (ia >= 0) ib = a - 1; } else if (which === 'loop_b') b = f - 1; else ia = f;
      const sp = O.section_set(x.section, 'loop', a + '-' + b);
      if (lp.intro_a >= 0) sp.push(...O.section_set(x.section, 'loop_intro', ia + '-' + ib));
      return [{ doc: x.section, splices: sp }];
    }, { now: true }),
    onSeek: f => seek_frame(f),
    onRamp: (i, rp, end, value) => edit('ramp ' + rp.key, x => {
      const v = { a: rp.v.a.slice(), b: rp.v.b.slice() };
      (end === 'a' ? v.a : v.b)[rp.comp] = value;
      return O.set_key(x.script, i, rp.key, V.write_row(rp.row, v));   // the key's own component count (S1 review 1 M2)
    }, { now: true }),
    onMute: i => { if (st.muted.has(i)) st.muted.delete(i); else st.muted.add(i); after_edit(true); },
    onToggleTrack: tr => { if (st.collapsed.has(tr.first)) st.collapsed.delete(tr.first); else st.collapsed.add(tr.first); tl.draw(); },
  };
}

// ---- the Self-test (S0_PLAN 8.1; S1 adds T9): T0 versions, T1-T4 and T9 in the worker and main, T5 Ogg, T6 drawing, T7 the install, T8 security
async function decode_ogg(bytes) {
  const oc = new OfflineAudioContext(1, 44100, 44100);
  const b = await oc.decodeAudioData(bytes.slice().buffer);
  let peak = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  return { seconds: b.duration, peak, rate: b.sampleRate };
}
// a synthetic frame (no game data): an indexed sheet of 2 quads, a cube model, the grid, drawn and read back
export function sample_frame(canvas) {
  const pl = new Player(canvas);
  const W = 32, Hh = 32, pix = new Uint8Array(W * Hh), pal = new Uint8Array(1024);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const r = Math.hypot(x - 15.5, y - 15.5); pix[y * W + x] = r < 15 ? 1 + Math.min(14, Math.floor(r)) : 0; }
  for (let i = 1; i < 16; i++) { pal[4 * i] = 255; pal[4 * i + 1] = 255 - i * 15; pal[4 * i + 2] = 40; pal[4 * i + 3] = 255; }
  const cube = []; const vs = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) vs.push(x * 300, y * 300, z * 300);
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  for (const f of faces) cube.push(f[0], f[1], f[2], -1, -1, -1, -1, 0, 0, f[0], f[2], f[3], -1, -1, -1, -1, 0, 0);
  const vcol = new Uint8Array(32); for (let i = 0; i < 8; i++) { vcol[4 * i] = 60 + i * 20; vcol[4 * i + 1] = 120; vcol[4 * i + 2] = 255 - i * 20; vcol[4 * i + 3] = 255; }
  pl.set_party(null);
  pl.assets = [
    { i: 0, blend: 1, model: 0, textures: [{ w: W, h: Hh, rows: 1, base: 0, palettes: [pal], pixels: pix }], sheet: { count: 1, pages: [[{ flags: 0, x: -16, y: -16, u: 0, v: 0, tpage: 0, pal: 0, w: 32, h: 32 }]] }, tpages: [0] },
    { i: 1, blend: 0, model: 1, mesh: { verts: Float32Array.from(vs), uv: new Float32Array(0), vcol, tris: Int32Array.from(cube) }, textures: [] },
  ];
  const sprite = [1, 0, 1, 11, 0, 0, 0, 3, 0, 0, -500, -100, 4000, 100, 100, 0, -1, 0x2c808080, 0, 4096, 0, 0, 0, 4096, 0, 0, 0, 4096, 0];
  const model = [4, 1, 2, 11, 0, 1, 0, 3, 0, 600, 150, 4000, 0, 30, 0, 100, 100, 100, 255, 0, 0, 0, 0, 0, -1, 3547, 0, 2048, 0, 4096, 0, -2048, 0, 3547, 0, 0x80, 0, 0x20, 0, 0];
  const cam = P.camera({}, 4 / 3);
  pl.render({ sprites: [sprite], models: [{ now: model, prev: null, w: 0 }], u: 0, k: 0, n: 1 }, { cam, actors: {}, mask: 0x10, rnd: new P.RandomBones() }, {});
  const gl = pl.gl, n = canvas.width * canvas.height, px = new Uint8Array(4 * n);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const sky = [Math.round(0.36 * 255), Math.round(0.45 * 255), Math.round(0.58 * 255)];
  let cov = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < n; i++) { const o = 4 * i; if (px[o] + px[o + 1] + px[o + 2] === 0) continue; if (Math.abs(px[o] - sky[0]) > 6 || Math.abs(px[o + 1] - sky[1]) > 6 || Math.abs(px[o + 2] - sky[2]) > 6) cov++; r += px[o]; g += px[o + 1]; b += px[o + 2]; }
  return { renderer: pl.renderer, coverage: cov / n, mean: [r / n / 255, g / n / 255, b / n / 255] };
}
// (S4) T12e: the Fighters menu never changes the effect's numbers. A synthetic sprite and model drawn at a target (slot 4,
// bone 1) for 1-6 targets x every look x all 32 switch combinations: the actors' places and bones equal the default's,
// the effect's own draws (sprites, quads, models, triangles) equal; with None or everything hidden no actor is drawn
export function fighters_check(canvas, party) {
  const pl = new Player(canvas);
  pl.set_party(party || null);
  const W = 16, pix = new Uint8Array(W * W).fill(1), pal = new Uint8Array(1024); pal.set([255, 200, 40, 255], 4);
  const vs = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) vs.push(x * 120, y * 120, z * 120);
  const cube = []; for (const f of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) cube.push(f[0], f[1], f[2], -1, -1, -1, -1, 0, 0, f[0], f[2], f[3], -1, -1, -1, -1, 0, 0);
  pl.assets = [{ i: 0, blend: 1, textures: [{ w: W, h: W, rows: 1, base: 0, palettes: [pal], pixels: pix }], sheet: { count: 1, pages: [[{ flags: 0, x: -8, y: -8, u: 0, v: 0, tpage: 0, pal: 0, w: 16, h: 16 }]] }, tpages: [0] },
               { i: 1, blend: 0, mesh: { verts: Float32Array.from(vs), uv: new Float32Array(0), vcol: new Uint8Array(32).fill(200), tris: Int32Array.from(cube) }, textures: [] }];
  const cam = P.camera({}, 4 / 3);
  const looks = FG.LOOKS, keys = ['caster', 'party', 'targets', 'bystander', 'hits'];
  let combos = 0, bad = [];
  for (let n = 1; n <= 6; n++) {
    const sprites = [], models = [];
    for (let t = 0; t < n; t++) {
      sprites.push([1, 0, 1, 4 + t, 0, 0, 1, 3, 0, 0, 0, 0, 0, 100, 100, 0, -1, 0x2c808080, 0, 4096, 0, 0, 0, 4096, 0, 0, 0, 4096, 0]);
      models.push({ now: [4, 1, 2, 4 + t, 0, 1, 1, 3, 0, 0, -300, 0, 0, 30, 0, 100, 100, 100, 255, 0, 0, 0, 0, 0, -1, 4096, 0, 0, 0, 4096, 0, 0, 0, 4096, 0, 0x80, 0, 0x20, 0, 0], prev: null, w: 0 });
    }
    const v = { sprites, models, u: 0, k: 0, n: 1 };
    const base = FG.scene(party || null, n, FG.DEFAULT_FIGHTERS);
    const key = JSON.stringify(base.actors, (k, x) => (typeof x === 'function' ? undefined : x));
    const ref = pl.render(v, { cam, actors: base.actors, mask: ((1 << n) - 1) << 4, rnd: new P.RandomBones() }, { fighters: Object.assign({}, base, { bones: [1], targets: n }), hits: [{ actor: 4, age: 0, end: false }] });
    for (const look of looks) for (let m = 0; m < 32; m++) {
      const f = { look }; keys.forEach((k, i) => { f[k] = !!(m >> i & 1); });
      const sc = FG.scene(party || null, n, f);
      const k2 = JSON.stringify(sc.actors, (k, x) => (typeof x === 'function' ? undefined : x));
      const st2 = pl.render(v, { cam, actors: sc.actors, mask: ((1 << n) - 1) << 4, rnd: new P.RandomBones() }, { fighters: Object.assign({}, sc, { bones: [1], targets: n }), hits: [{ actor: 4, age: 0, end: false }] });
      combos++;
      if (k2 !== key) bad.push(n + ' ' + look + ' ' + m + ': the places differ');
      if (st2.sprites !== ref.sprites || st2.quads !== ref.quads || st2.models !== ref.models || st2.triangles !== ref.triangles) bad.push(n + ' ' + look + ' ' + m + ': the effect\'s draws differ');
      const none = look === 'none' || !sc.drawn.length;          // (a bystander alone at 6 targets: there is none to draw)
      if (none && (st2.actor_tris || st2.actor_lines)) bad.push(n + ' ' + look + ' ' + m + ': an actor drawn while hidden');
      if (!none && look === 'markers' && !st2.actor_lines) bad.push(n + ' markers ' + m + ': no marker drawn');
    }
  }
  return { combos, bad, party: !!party };
}
async function runSelfTest() {
  const checks = [];
  const add = (id, name, ok, detail) => checks.push({ id, name, ok, detail });
  const v = st.app ? st.app.versions : {};
  let glinfo = null;
  try { glinfo = sample_frame($('#selfgl')); } catch (e) { glinfo = { error: String(e && e.message || e) }; }
  add('T0', 'versions', null, 'app ' + v.app + ', Electron ' + v.electron + ', Chrome ' + v.chrome + ', Node ' + v.node + ', ' + v.os + '; WebGL2: ' + (glinfo.renderer || glinfo.error));
  const w = await inv('selftest.run');
  if (!w.ok) add('T1', 'the reader worker', false, w.refused);
  else for (const c of w.ok.checks.checks) checks.push(c);
  const golden = w.ok && w.ok.checks.golden ? w.ok.checks.golden : null;
  try {
    if (!w.ok || !w.ok.checks.ogg) throw new Error('no sample .ogg from the worker');
    const o = await decode_ogg(new Uint8Array(w.ok.checks.ogg));
    const g = golden.ogg;
    const ok = Math.abs(o.seconds - g.seconds) <= 2048 / 44100 + 1e-3 && Math.abs(o.peak - g.peak) <= 0.01 * g.peak + 0.002;
    add('T5', 'Ogg Vorbis decoder (a synthetic tone)', ok, o.seconds.toFixed(4) + ' s (expected ' + g.seconds.toFixed(4) + '), peak ' + o.peak.toFixed(4) + ' (expected ' + g.peak.toFixed(4) + ')');
  } catch (e) { add('T5', 'Ogg Vorbis decoder (a synthetic tone)', false, String(e && e.message || e)); }
  // (S3) T11a-dec: Chromium decodes the worker's Vorbis encode of the bundled tone; T11b: the bundled non-WAV files
  try {
    const s3 = w.ok && w.ok.checks.s3;
    if (!s3 || !s3.ogg) throw new Error('no encode from the worker (see T11a)');
    const oc = new OfflineAudioContext(1, 44100, 44100), b = await oc.decodeAudioData(s3.ogg.slice().buffer);
    let pk = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    const g = s3.golden.tone, fr = Math.round(b.duration * b.sampleRate);
    const ok = (Math.abs(fr - g.frames) <= 256 || Math.abs(fr - g.decoded_frames) <= 256) && Math.abs(pk - g.peak) <= 0.02 * g.peak + 0.002;
    add('T11a-dec', 'Chromium decodes the editor\'s Vorbis file (the bundled tone)', ok, fr + ' frames (expected ' + g.frames + '), peak ' + pk.toFixed(4) + ' (ffmpeg on Linux: ' + g.peak.toFixed(4) + ')');
  } catch (e) { add('T11a-dec', 'Chromium decodes the editor\'s Vorbis file', false, String(e && e.message || e)); }
  try {
    const s3 = w.ok && w.ok.checks.s3;
    if (!s3) throw new Error('no samples from the worker');
    const rows = []; let ok = true;
    for (const [name, f] of Object.entries(s3.golden.files)) {
      if (/\.wav$/.test(name)) continue;
      const bytes = s3.files[name];
      if (!bytes) { rows.push(name + ': MISSING'); ok = false; continue; }
      try {
        const oc = new OfflineAudioContext(2, 44100, 44100), b = await oc.decodeAudioData(bytes.slice().buffer);
        let pk = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); }
        const fr = Math.round(b.duration * 44100), good = Math.abs(fr - f.frames) <= 2048 && Math.abs(pk - f.peak) <= 0.06;
        if (!good) ok = false;
        rows.push(name + ' ' + (good ? 'ok' : 'WRONG') + ' (' + fr + ' frames, ' + b.numberOfChannels + ' ch, peak ' + pk.toFixed(3) + ')');
      } catch (e) { if (f.must) ok = false; rows.push(name + ': ' + (f.must ? 'FAILED (must decode): ' : 'not supported here (convert it to WAV): ') + String(e && e.message || e).slice(0, 60)); }
    }
    add('T11b', 'sound import: Chromium\'s decoders on the bundled files (Ogg must; FLAC, MP3, Opus, AAC where this build has them)', ok, rows.join('; '));
  } catch (e) { add('T11b', 'sound import: Chromium\'s decoders', false, String(e && e.message || e)); }
  if (glinfo.error) add('T6', 'WebGL2 drawing (a synthetic frame)', false, glinfo.error);
  else {
    const g = golden && golden.gl;
    const ok = g ? Math.abs(glinfo.coverage - g.coverage) <= 0.03 && glinfo.mean.every((x, i) => Math.abs(x - g.mean[i]) <= 0.03) : glinfo.coverage > 0.05;
    add('T6', 'WebGL2 drawing (a synthetic frame: a sheet quad, a model, the grid)', ok, 'coverage ' + glinfo.coverage.toFixed(4) + ', mean colour ' + glinfo.mean.map(x => x.toFixed(3)).join(' ') +
        (g ? ' (Linux build: ' + g.coverage.toFixed(4) + ', ' + g.mean.map(x => x.toFixed(3)).join(' ') + '; within 3%)' : ''));
  }
  st.selfgl = glinfo;
  try {
    const t0 = performance.now(), fc = fighters_check($('#selfgl'), st.party && !st.party.problem ? st.party : null), ms = Math.round(performance.now() - t0);
    add('T12e', 'the Fighters menu never changes the effect\'s numbers (1-6 targets x 3 looks x 32 switch combinations: the places, bones and the effect\'s own draws equal; nothing drawn when hidden)', fc.bad.length === 0,
        fc.combos + ' combinations in ' + ms + ' ms (' + (fc.party ? 'with the Cloud model' : 'no party model loaded: markers only') + ')' + (fc.bad.length ? '; ' + fc.bad.slice(0, 4).join('; ') : '; all equal'));
  } catch (e) { add('T12e', 'the Fighters menu never changes the effect\'s numbers', false, String(e && e.message || e)); }
  const noNode = typeof require === 'undefined' && typeof process === 'undefined';
  let evalBlocked = false; try { (0, eval)('1'); } catch (e) { evalBlocked = e.name === 'EvalError'; }
  const openRefused = String(window.open('https://example.com/')) === 'null';
  let fetchBlocked = false; try { await fetch('https://example.com/'); } catch (e) { fetchBlocked = true; }
  const perm = await Notification.requestPermission();
  const pre = await inv('fs.write', {});
  const preRefused = String(pre.refused || '').startsWith('refused by the preload');
  add('T8', 'security in the page', noNode && evalBlocked && openRefused && fetchBlocked && perm === 'denied' && preRefused,
      [noNode ? 'no Node in the page' : 'NODE IN THE PAGE', evalBlocked ? 'eval blocked' : 'EVAL NOT BLOCKED', openRefused ? 'window.open refused' : 'WINDOW.OPEN WORKED',
       fetchBlocked ? 'remote fetch blocked' : 'REMOTE FETCH WORKED', 'permission ' + perm, preRefused ? 'the preload refuses unknown routes' : 'THE PRELOAD LET A ROUTE THROUGH'].join('; '));
  const s0 = st.app && st.app.state;
  if (s0 && s0.open) {
    const ref = st.sections.filter(s => s.kind === 'native' && !s.ok);
    add('T7', 'your install (report)', null, s0.config_dir + ': ' + st.sections.length + ' sections, ' + st.sections.filter(s => s.ok).length + ' native usable, ' + ref.length + ' refused' +
        (ref.length ? ' (' + ref.slice(0, 10).map(s => s.hex + ' ' + s.name + ': ' + s.verdict).join('; ') + ')' : '') + '; ' + s0.handles + ' [sound N] handles; game folder ' + (s0.game_dir || 'not found') +
        '; FFNx.toml: ' + (s0.ffnx ? 'use_external_sfx = ' + s0.ffnx.use_external_sfx + ', external_sfx_always_centered = ' + s0.ffnx.external_sfx_always_centered : 'not read') +
        (st.party && st.party.problem ? '; party model: ' + st.party.problem : ''));
  } else add('T7', 'your install (report)', null, 'no SpellExtConfig folder open');
  const all_pass = checks.filter(c => c.ok !== null).every(c => c.ok);
  return { checks, all_pass, when: new Date().toISOString(), gl: glinfo };
}
function reportText(json) {
  const r = typeof json === 'string' ? JSON.parse(json) : json;
  const L = ['SpellExt Effect Editor Self-test, ' + r.when, (r.all_pass ? 'ALL PASS' : 'SOME CHECKS FAILED'), ''];
  for (const c of r.checks) L.push((c.ok === null ? 'INFO' : c.ok ? 'PASS' : 'FAIL') + ' ' + c.id + ' ' + c.name + ': ' + c.detail);
  return L.join('\n') + '\n';
}
function show_self(r) {
  $('#selftable').innerHTML = r.checks.map(c => '<tr><td class="r ' + (c.ok === null ? 'info' : c.ok ? 'pass' : 'fail') + '">' + (c.ok === null ? 'INFO' : c.ok ? 'PASS' : 'FAIL') + '</td><td>' + esc(c.id) + '</td><td>' + esc(c.name) + '<br><small>' + esc(c.detail) + '</small></td></tr>').join('');
  $('#selfsum').textContent = r.all_pass ? 'All checks passed.' : 'Some checks failed: send the report.';
  $('#selftext').value = reportText(r);
}

// ---- hooks for the hidden runs (main.js) ----
const fnv32 = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const settle = async () => { await new Promise(r => setTimeout(r, 30)); clearTimeout(st.frameTimer); if (st.fx) await after_edit(true); };
const line_of = (cmd, from) => { for (const [l, it] of st.items) if (it.cmd === cmd && it.from === from) return l - 1; return -1; };
window.SxPage = Object.freeze({
  ready: () => st.ready,
  runSelfTest: async () => { const r = await runSelfTest(); show_self(r); return r; },
  reportText: (j) => reportText(j),
  // (0.6.0) the acceptance sheets: no stand-ins, no floor, no stage or fill, no shake, a flat backdrop, and the fixed home camera where the spell has none: only the effect's own draws
  setPlain: (on) => { st.plain = !!on; return { ok: true, plain: st.plain }; },
  openByName: async (name, targets, rate) => {
    window.__hidden = true;
    const s = st.sections.find(x => (x.name || '').toLowerCase() === String(name).toLowerCase() || x.hex === String(name).toLowerCase());
    if (!s) return { ok: false, refused: 'no section ' + name };
    st.targets = targets || 1; st.rate = rate || 15; $('#targets').value = String(st.targets); $('#rate').value = String(st.rate);
    const r = await open_installed(s.k);
    return Object.assign({ hex: s.hex, name: s.name, frames: st.sec && st.sec.frames ? st.sec.frames.length : 0, draws: st.sec && st.sec.frames ? st.sec.frames.reduce((n, f) => n + f.d.length, 0) : 0,
                           verdict: st.reading ? st.reading.verdict : null, sounds: st.soundInfo }, r || {}, { ok: !!(st.sec && st.sec.ok) });
  },
  shot: async (tick) => { const stats = set_tick(tick); await new Promise(r => setTimeout(r, 30)); return Object.assign({ png: $('#view').toDataURL('image/png') }, stats); },
  soundCheck: async () => st.soundInfo.map(x => ({ route: x.route, id: x.id, decoded: x.decoded, seconds: x.seconds, problem: x.problem })),
  state: () => ({ fx: st.fx ? st.fx.name : null, tick: st.tick, rate: st.rate, editable: st.fx ? st.fx.editable : false, dirty: st.hist.dirty(), verdict: st.reading ? st.reading.verdict : null }),
  newProject: async () => { const ok = new_project(); await settle(); return { ok, name: st.fx ? st.fx.name : null }; },
  // move the line of `cmd` at frame `from` by d frames, through the same op the timeline's drop uses
  moveLine: async (cmd, from, d) => {
    const i = line_of(cmd, from);
    if (i < 0) return { ok: false, refused: 'no ' + cmd + ' line at frame ' + from };
    st.sel = new Set([i]);
    timeline_host().onMove([i], d, false);
    await settle();
    const it = st.items.get(i + 1);
    return { ok: !!it && it.from === from + d, line: i + 1, now: it ? [it.from, it.to] : null, verdict: st.reading.verdict, body: st.fx.script.body(i) };
  },
  setKey: async (line, key, value) => { st.sel = new Set([line - 1]); edit('set', x => O.set_key(x.script, line - 1, key, value)); await settle(); show_tab('line'); return { ok: st.reading.ok, problem: (st.probs.get(line) || {}).text || null, verdict: st.reading.verdict, refused: st.reading.refused }; },
  setKeyOn: async (cmd, key, value) => {
    const r = st.rows.find(x => x.cmd === cmd);
    if (!r) return { ok: false, refused: 'no ' + cmd + ' line' };
    st.sel = new Set([r.index]); show_tab('line');
    edit('set', x => O.set_key(x.script, r.index, key, value), { now: true });
    await settle();
    return { ok: st.reading.ok, line: r.line, problem: (st.probs.get(r.line) || {}).text || null, refused: st.reading.refused, verdict: st.reading.verdict, preview_shown: !!st.reading.preview };
  },
  // T-UNDO-UI: how many lines differ from the text the project was made from
  diffFromOrigin: () => {
    const a = st.fx.script.lines, b = new Doc(st.fx.origin_text || '').lines;
    let n = Math.abs(a.length - b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i].body !== b[i].body || a[i].nl !== b[i].nl) n++;
    return { differ: n, bytes_equal: st.fx.script.text() === st.fx.origin_text, dirty: st.hist.dirty() };
  },
  undo: async () => { undo(); await settle(); return { ok: true, length: st.fx.script.text().length }; },
  redo: async () => { redo(); await settle(); return { ok: true, length: st.fx.script.text().length }; },
  text: () => ({ script: st.fx ? st.fx.script.text() : null, section: st.fx ? st.fx.section.text() : null }),
  retimeAll: async (k) => { st.sel = new Set(st.rows.map(r => r.index)); retime(k, 'start', true); await settle(); return { ok: st.reading.ok, length: st.reading.script.length, verdict: st.reading.verdict }; },
  save: async () => save(true),
  saveAgain: async () => save(false),
  openProject: async () => open_project(),
  exportTo: async () => do_export(),
  seek: async (f) => { const s = seek_frame(f); await new Promise(r => setTimeout(r, 30)); return s; },
  select: async (line) => { select_line(line - 1); show_tab('line'); await new Promise(r => setTimeout(r, 30)); return { ok: true }; },
  tab: (t) => { show_tab(t); return { ok: true }; },
  // (S2) the install, the Installed tab, Add line
  installList: async (spell) => { if (spell !== undefined) $('#mkspell').checked = !!spell; return install_list(false); },
  installDry: async () => { const r = await install_list(true); return Object.assign(r, { says: /nothing was written/i.test($('#ilist').textContent) }); },
  installTick: () => { $('#iread').checked = true; igo_state(); return { ok: !$('#igo').disabled }; },
  installGo: async () => install_go(),
  installGoTwice: async () => { const t = st.iplan && st.iplan.token; const a = await install_go(); const b = t ? await inv(a && st.iplan && st.iplan.kind === 'uninstall' ? 'install.uninstall_commit' : 'install.commit', { token: t }) : null; return { first: a.ok, second_refused: !!(b && b.refused), second: b && b.refused }; },
  installedList: async () => { show_tab('installed'); return installed_list(); },
  uninstallList: async (i) => { const e = st.installed[i || 0]; if (!e) return { ok: false, refused: 'nothing installed' }; return uninstall_list(e.id); },
  reinstallList: async () => install_list(false, 'reinstall'),
  addLine: async (kind, frame, sound) => { if (Number.isInteger(frame)) seek_frame(frame); const r = add_line(kind, sound); await settle(); return Object.assign(r, { reading_ok: st.reading.ok, verdict: st.reading.verdict, at: r.line ? (st.items.get(r.line) || {}).from : null }); },
  addLineOptions: () => { const c = addline_ctx(); return c ? AL.options(st.fx.script, c).map(o => [o.kind, o.ok, o.why]) : null; },
  loopPasses: async (n) => { st.loopPasses = n; $('#passes').value = String(n); await after_edit(true); return { frames: st.sec ? st.sec.frames.length : 0 }; },
  // (S4) the Fighters menu and the Assets tab
  fighters: async (patch) => { const r = set_fighters(Object.assign({}, st.fighters, patch || {})); await new Promise(q => setTimeout(q, 30)); return r; },
  fightersHideAll: async (hide) => set_fighters(FG.hide_all(st.fighters, hide !== false)),
  fightersTargets: async (n) => { st.targets = n; $('#targets').value = String(n); inv('app.settings', { targets: n }); fighters_ui(); const t = st.tick; await after_edit(true); set_tick(t); return { ok: true, targets: st.targets, frames: st.sec && st.sec.frames ? st.sec.frames.length : 0 }; },
  fightersMenu: (on) => { toggle_fpanel(on !== false); return { ok: true, note: $('#fg-note').textContent }; },
  // the numbers the effect is made of, whatever is shown: the frame table's digest, every actor's place and bones, the pan
  effectNumbers: () => ({ table: st.sec && st.sec.table ? fnv32(JSON.stringify(st.sec.table)) : null, actors: fnv32(JSON.stringify(ctx_now({}).actors, (k, v) => (typeof v === 'function' ? undefined : v))), pan: [0x10, 0x30, 0x70, 0x1].map(m => SU.pan_of(m)), fighters: Object.assign({}, st.fighters), targets: st.targets }),
  assetImport: async (kind, settings) => { show_tab('assets'); return AU.import_kind(kind, settings); },
  assetChange: async (id, patch) => AU.change(id, patch),
  assetSelect: async (id) => { show_tab('assets'); return AU.select(id); },
  assetUse: async (id) => AU.use(id),
  assetBake: async (id, reset) => AU.bake_into(AU.S.built && st.project.meta.assets.find(a => a.id === id), { reset: !!reset }),
  assetThin: async (id) => AU.thin(id),
  assetRemove: async (id) => AU.remove(id),
  assetState: () => AU.state(),
  assetSync: async () => AU.sync(),
  // (S3) the Sounds tab
  soundImport: async () => { show_tab('sounds'); return SU.import_file(); },
  soundGame: async (id) => { show_tab('sounds'); return SU.import_game(id); },
  soundGames: async (f) => { show_tab('sounds'); return SU.games(f || ''); },
  soundHear: async (id, original) => hear_game(id, original),
  soundSelect: async (id) => { show_tab('sounds'); await SU.select(id); return { ok: !!SU.clip(id) }; },
  soundEdit: async (patch) => { const c = SU.clip(SU.S.sel); if (!c) return { ok: false }; for (const [k, v] of Object.entries(patch || {})) { if (k === 'channel') c.channel = v; else if (k === 'quality') c.vorbis.quality = v; else if (k === 'fade_out' || k === 'fade_in') Object.assign(c.edit[k], v); else c.edit[k] = v; }
    await SU.changed(patch && patch.channel !== undefined ? 'channel' : 'edit'); const r = SU.S.renders.get(c.id); return { ok: !!(r && r.ogg && !r.problem), problem: r && r.problem, bytes: r && r.bytes, frames: r && r.frames, peak: r && r.peak, edit: c.edit, channel: c.channel }; },
  soundTrimAttack: async () => SU.trim_attack(),
  soundRemove: async (id) => { await SU.select(id); SU.remove(); await new Promise(r => setTimeout(r, 50)); await settle(); return { ok: !SU.clip(id), clips: SU.clips().length }; },
  soundAttach: async (frame) => { if (Number.isInteger(frame)) seek_frame(frame); const r = await SU.attach(); await settle(); return Object.assign(r, { reading_ok: st.reading.ok, verdict: st.reading.verdict, at: r.line ? (st.items.get(r.line) || {}).from : null }); },
  soundRename: async (name) => { const r = SU.rename(name); await settle(); return Object.assign(r, { script_has: st.fx.script.text().includes('sound ' + name) }); },
  soundPlay: async () => { st.sounds.muted = true; const r = await SU.play(); SU.stop_play(); st.sounds.muted = false; return r; },
  soundState: () => ({ clips: SU.clips().map(c => ({ id: c.id, handle: c.handle, channel: c.channel, pending: SU.pnum(c.id), edit: c.edit, rendered: c.rendered })), problems: SU.S.problems,
                       route: SU.S.route ? { banners: SU.S.route.banners, settings: SU.S.route.settings } : null, sounds: st.soundInfo.map(x => ({ route: x.route, id: x.id, decoded: x.decoded, seconds: x.seconds, problem: x.problem })),
                       routes: $('#routes').textContent, cuts: (st.cutPlan || []).map(p => ({ line: p.line, frame: p.frame, channel: p.channel, end: p.end, cut_by: p.cut_by, skipped: p.skipped })) }),
  soundRoute: async () => SU.route(),
  // the scheduled sources of one Play (muted): what plays, when, on which channel, the cut marks
  soundPlayPlan: async () => {
    if (!st.sec || !st.sec.frames) return { ok: false };
    st.sounds.muted = true; set_tick(0); await play(); const plan = st.sounds.last_plan || []; stop(); st.sounds.muted = false;
    return { ok: true, plan: plan.map(p => ({ line: p.line, frame: p.frame, route: p.route, id: p.id, channel: p.channel, start: Number(p.start.toFixed(3)), end: p.end === null ? null : Number(p.end.toFixed(3)), cut_by: p.cut_by, skipped: p.skipped, pan: p.pan, v: p.v === null ? null : Number(p.v.toFixed(3)), decoded: p.decoded })) };
  },
  tailCheck: async () => {
    if (!st.sec || !st.sec.frames) return { ok: false, refused: 'no section open' };
    st.sounds.muted = true;
    set_tick(0); await play();
    const ac = st.sounds.context(), t0 = performance.now(), len = st.sec.frames.length / 15;
    if (ac.state !== 'running') { stop(); st.sounds.muted = false; return { ok: null, refused: 'the audio clock is ' + ac.state + ' here: not checked' }; }
    while (st.playing && performance.now() - t0 < (len + 5) * 1000) await new Promise(r => setTimeout(r, 20));
    // (S0 review 2 n3) the tail is measured from the effect's end on the audio clock (playT0 + frames / 15), not from when
    // the hidden window's throttled rAF loop noticed it
    const ended = !st.playing, at = st.playT0 + st.sec.frames.length / 15, ringing = st.sounds.ringing(at);
    const tail = Math.max(0, ...st.sounds.live.map(s => s._end - at));
    stop(); st.sounds.muted = false;
    return { ok: ended && ringing > 0, ended, ringing, tail_seconds: Number(tail.toFixed(3)), length_seconds: Number(len.toFixed(3)), button: $('#play').textContent };
  },
});

(async () => {
  try { st.player = new Player($('#view')); } catch (e) { $('#hud').textContent = 'WebGL2: ' + e.message; }
  tl = new Timeline($('#timeline'), timeline_host());
  hook_ui();
  show_tab('line');
  await refresh();
  if (st.player) st.player.set_party(st.party);
  render();
  st.ready = true;
})();
