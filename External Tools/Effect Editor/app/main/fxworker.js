// fxworker.js - the worker thread of the main process that holds the wasm readers (S0_PLAN 0, finding 3: the page's CSP
// blocks WebAssembly, so the module runs here). It answers the host's requests: open a config (read only), the
// sections, a section's frame table and files, a sound, the party model, the Self-test's checks.
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import nodePath from 'node:path';
import { Sxfx } from '../core/sxfx.js';
import { Session } from '../core/session.js';
import { run_worker_checks } from '../core/selftest.js';
import { Exporter } from '../core/exporter.js';
import { Planner, view_io } from '../core/installplan.js';
import { status as install_status } from '../core/installer.js';
import { witness_sample } from '../core/features.js';
import { Vorbis } from '../core/sound/vorbis.js';
import { SoundBank } from '../core/sound/bank.js';
import { new_clip } from '../core/sound/clips.js';
import { AssetBank, build_all, check_asset } from '../core/assets/assets.js';
import { bake_budget } from '../core/assets/budget.js';
import { decode_png } from '../core/assets/png.js';

const APP_DIR = workerData.app_dir;
const sx = Sxfx.loadSync(fs.readFileSync(nodePath.join(APP_DIR, 'wasm', 'sxfx.wasm')));
const session = new Session(sx);
// (S3) the Vorbis encoder (wasm/sxv.wasm) and the sound sources; a failed load leaves sounds unexportable (Self-test T11a says so)
let vorbis = null, vorbis_problem = null;
try { vorbis = Vorbis.loadSync(fs.readFileSync(nodePath.join(APP_DIR, 'wasm', 'sxv.wasm'))); } catch (e) { vorbis_problem = String(e && e.message || e); }
const bank = vorbis ? new SoundBank(vorbis) : null;
session.bank = bank;
const need_bank = () => { if (!bank) throw new Error('the Vorbis encoder did not load (' + vorbis_problem + '): sounds cannot be made'); return bank; };
const with_view = (info) => Object.assign(info, bank.view(info.sha256));
const exporter = new Exporter(session);
// (S4) the project's asset sources (sha256 -> bytes) and their builds
const abank = new AssetBank();
session.abank = abank;
const asset_view = (a) => { const r = abank.build(a); return Object.assign({}, r, { files: (r.files || []).map(f => ({ name: f.name, sha256: f.sha256, size: f.size, kind: f.kind })) }); };
const LITERALS = JSON.parse(fs.readFileSync(nodePath.join(APP_DIR, 'wasm', 'literals.json'), 'utf8')).literals;
const planner = () => new Planner(session, { literals: LITERALS });
// (S2) the Self-test's T10b: its own session on the temp copy of the bundled sample (never the opened config)
let st_session = null;
const st_planner = () => new Planner(st_session, { literals: LITERALS, dll: { path: '(the Self-test\'s witness sample: the readers\' sentences, not a DLL)', bytes_buf: witness_sample(LITERALS) } });
const need = () => { if (!session.cfg) throw new Error('no SpellExtConfig folder is open: open one first (read only)'); };

const ops = {
  open: (a) => session.open(a.dir, { game: a.game || null }),
  state: () => session.state(),
  sections: () => session.sections(),
  section: (a) => session.section(a.k, { targets: a.targets }),
  sound: (a) => session.sound(a.route, a.id, { original: a.original }),
  // (S3) sounds
  sound_import_wav: (a) => { const r = need_bank().import_wav(new Uint8Array(a.bytes)); return r.problem ? r : with_view(r); },
  sound_import_pcm: (a) => with_view(Object.assign(need_bank().store(a.planar, a.rate), { decoder: a.decoder })),
  sound_import_game: (a) => { need(); const g = session.game_pcm(a.id); if (g.problem) return g; return with_view(Object.assign(need_bank().store(g.planar, g.rate), { decoder: g.from, from: 'game sound ' + a.id })); },
  sound_render: (a) => { const r = need_bank().render(a.clip, a.serial); return r.ogg ? { ogg: r.ogg, sha256: r.sha256, bytes: r.bytes, frames: r.frames, rate: r.rate, channels: r.channels, peak: r.peak, problem: r.problem, peaks: r.peaks, attack: r.attack } : r; },
  sound_source: (a) => { const b = need_bank().bytes(a.sha256); if (!b) throw new Error('not loaded'); return b; },
  sound_put: (a) => need_bank().put_source(new Uint8Array(a.bytes), a.sha256),
  sound_view: (a) => need_bank().view(a.sha256),
  sound_pending: (a) => { need(); return session.set_pending(a.clips); },
  sound_route: () => { need(); return session.route_view(); },
  sound_games: () => { need(); return session.game_list(); },
  // (S4) assets: a source in, an asset built (what the Assets tab shows: the written bytes' names, sha256s, the quantized
  // pages), the pending overlay (the preview and the checks read the project's built files first), a source out (save)
  asset_put: (a) => { const r = abank.put(new Uint8Array(a.bytes), a.sha256 || null); if (r.problem) return r; if (/\.png$/i.test(a.file || '')) { const d = abank.png(r.sha256); if (d.problem) return { problem: a.file + ': ' + d.problem }; r.w = d.w; r.h = d.h; } return r; },
  asset_build: (a) => { const why = check_asset(a.asset); if (why) return { ok: false, problem: why }; return asset_view(a.asset); },
  asset_pending: (a) => { const all = build_all(abank, a.assets || []); session.set_assets(all.files); return { names: all.files.map(f => ({ name: f.name, sha256: f.sha256, size: f.bytes.length, asset: f.asset, kind: f.kind })), problems: all.problems }; },
  asset_source: (a) => { const b = abank.bytes(a.sha256); if (!b) throw new Error('not loaded'); return b; },
  bake_budget: (a) => bake_budget(sx, a.script),
  party: (a) => (a && a.model ? session.enemy_party(a.model) : session.party()),
  enemy_models: () => { need(); return session.enemy_models(); },
  caster_for: (a) => { need(); return session.caster_for(a.number, a.need); },
  opened: () => session.opened(),
  selftest: () => run_worker_checks(APP_DIR),
  limits: () => sx.limits(),
  // (S1) the editor
  read_texts: (a) => { need(); return session.read_texts(a); },
  preview: (a) => { need(); return session.preview(a); },
  handles: () => { need(); return session.handles(); },
  // (0.6.0) the cameras folder: the list, a spell's camera for an effect, a camera played
  camera_list: () => { need(); return session.camera_list(); },
  spell_cameras: (a) => { need(); return session.spell_cameras(a.number); },
  camera_views: (a) => { need(); return session.camera_views(a.number, a.frames, a.caster, a.mask, a.home, a.actors); },
  new_from: (a) => {
    need();
    const t = session.effect_texts(a.k);
    const prefix = exporter.suggest_prefix(t.name);
    const name = exporter.script_name(prefix, t.name);
    return Object.assign(t, { prefix, new_name: name, numbers: exporter.numbers({ count: 2 }) });
  },
  numbers: () => { need(); return exporter.numbers({ count: 4 }); },
  prefix_check: (a) => { need(); return { why: exporter.prefix_free(a.prefix), name: a.source ? exporter.script_name(a.prefix, a.source) : null }; },
  export_build: (a) => { need(); const r = exporter.build(a.project); return r; },
  // (S2) the install core's plans (read only here; main's install gate writes them after the consent)
  install_plan: (a) => { need(); return planner().plan_install(a.project, { spell: a.spell, spell_name: a.spell_name }); },
  reinstall_plan: (a) => { need(); return planner().plan_reinstall(a.project, { spell: a.spell, spell_name: a.spell_name }); },
  uninstall_plan: (a) => { need(); return planner().plan_uninstall(a.id); },
  install_verify: (a) => { need(); return planner().verify_on_disk(a.digest); },
  install_status: () => { need(); const p = planner(); return Object.assign(install_status(view_io(p.view())), { config_dir: session.cfg.config_dir }); },
  selftest_open: (a) => { st_session = new Session(sx); st_session.bank = bank; st_session.abank = abank; st_session.open(a.dir, { game: null }); return st_session.state(); },
  selftest_plan: (a) => {
    const k = st_session.cfg.effects.effects.findIndex(e => e.play && e.name === 'S_TEST');
    const t = st_session.effect_texts(k);
    const project = { id: 'selftest' + process.pid + (a.sound ? 's' : ''), name: 'Self-test sample', prefix: 'XST', spell: { make: true, number: 'auto', single: 'single', all: null }, sounds: [],
                      effects: [{ id: 'single', name: 'XST_S_TEST', number: 'auto', script: t.script, section: t.section, origin: t.origin }] };
    // (S3) T11c: one clip from the bundled tone, attached at frame 0 on channel 3
    if (a.sound) {
      const tb = fs.readFileSync(nodePath.join(APP_DIR, 'samples', 's3', 'tone.f32'));
      const info = need_bank().store([new Float32Array(tb.buffer.slice(tb.byteOffset, tb.byteOffset + tb.length))], 44100);
      project.sounds = [new_clip({ id: 'tone', handle: 'xst_tone', sha256: info.sha256, from: 'samples/s3/tone.f32', decoder: 'float32', frames: info.frames, channels: 1 })];
      project.sounds[0].channel = 3;
      const L = t.script.split('\n'), at = L.findIndex((l, i) => i > 0 && /^\s*\d/.test(l));
      L.splice(at < 0 ? L.length : at, 0, '0 sound xst_tone pan=targets' + (t.script.includes('\r\n') ? '\r' : ''));
      project.effects[0].script = L.join('\n');
    }
    // (S4) T12d: the bundled 16-frame sheet as an asset (base\\magic\\XSTS00.TEX + .S), named by a new file line and drawn
    if (a.asset) {
      const g = JSON.parse(fs.readFileSync(nodePath.join(APP_DIR, 'samples', 's4', 'golden_s4.json'), 'utf8'));
      const sh = JSON.parse(JSON.stringify(g.sheet.asset));
      for (const sc of sh.sources) abank.put(fs.readFileSync(nodePath.join(APP_DIR, 'samples', 's4', 'frames', sc.file)), sc.sha256);
      project.assets = [sh];
      project.id = 'selftest' + process.pid + 'a';
      const L = t.script.split('\n'), fl = L.findIndex(l => /^file 0 =/.test(l));
      L.splice(fl + 1, 0, 'file 1 = XSTS00.TIM XSTS00.SPT blend=add' + (t.script.includes('\r\n') ? '\r' : ''));
      L.push('0-15 sprite 1 at=target bone=1 page=0>15');
      project.effects[0].script = L.join('\n');
    }
    return st_planner().plan_install(project, { spell: true });
  },
  selftest_uninstall_plan: (a) => st_planner().plan_uninstall(a.id),
  selftest_verify: (a) => st_planner().verify_on_disk(a.digest),
  selftest_close: () => { st_session = null; session.set_assets(null); return true; },
};

parentPort.on('message', (m) => {
  let r;
  try {
    if (!Object.prototype.hasOwnProperty.call(ops, m.op)) throw new Error('no worker op ' + m.op);
    r = { id: m.id, ok: ops[m.op](m.args || {}) };
  } catch (e) {
    r = { id: m.id, refused: String(e && e.message || e) };
  }
  parentPort.postMessage(r);
});
