// installer.js - the install core's writing half (S2_PLAN 2.4-2.8): commit an install plan, commit an exact uninstall,
// the manifest, the backups, rollback, and the byte-identity report. It writes ONLY through the `io` it is given (main's
// install gate, main/installgate.js, which holds the path rules), and it runs the running-game check first, every time.
// The plans themselves are made in the worker (core/installplan.js: the readers, the numbers, the whole-config check).
//   io: { read(rel) -> Buffer|null, find(rel) -> rel as on disk | null, create(rel, bytes) (O_EXCL; refuses a name that is
//         there in any case), replace(rel, bytes) (part file, fsync, rename, read back), remove(rel), sleep(ms) }
//   rel: '/'-separated, relative to the target SpellExtConfig
import crypto from 'node:crypto';
import { assert_not_running } from './procs.js';
import { unified_diff } from './shared/difflib.js';

export class InstallRefused extends Error { constructor(m, o) { super(m); this.name = 'InstallRefused'; Object.assign(this, o || {}); } }
export const MANIFEST = 'EffectEditor/manifest.json';
export const MANIFEST_FORMAT = 'spellext-effect-editor install', MANIFEST_VERSION = 3;
// (S4c) version 3 while any entry holds a base\magic file (@magic/) or a morph file (effects/NAME.MRF): 0.4.x (which reads
// up to 2) then refuses the whole manifest ("written by a newer editor") instead of uninstalling half of an entry
// (S3d) the manifest FILE's version is 2 as soon as it holds an entry with sounds (base\sfx files), so 0.3.x (which reads
// version 1 only) refuses it whole ("written by a newer editor") instead of half-uninstalling; 1 otherwise
export const is_sfx = p => String(p).startsWith('@sfx/');
export const is_magic = p => String(p).startsWith('@magic/');
export const is_mrf = p => /^effects\/[^/]+\.MRF$/.test(String(p));
export const is_asset = p => is_magic(p) || is_mrf(p);
export const shown = p => (is_sfx(p) ? 'base\\sfx\\' + p.slice(5) : is_magic(p) ? 'base\\magic\\' + p.slice(7) : p);
const file_bytes = f => (f.b64 !== undefined ? Buffer.from(f.b64, 'base64') : L1(f.text));
const bk_rel = f => (is_sfx(f) ? 'sfx/' + f.slice(5) : is_magic(f) ? 'magic/' + f.slice(7) : f);
const has_sounds = m => Object.values(m.installed || {}).some(e => (e.files || []).some(f => is_sfx(f.path)));
const has_assets = m => Object.values(m.installed || {}).some(e => (e.files || []).some(f => is_asset(f.path)));
// the commit's order (S4_PLAN 8.5): the magic files (TEX, then S and P, then RSD), the .MRF files, the .ogg files, the scripts
const ORDER = f => (is_magic(f.path) ? { TEX: 0, S: 1, P: 1, RSD: 2 }[f.path.split('.').pop()] : is_mrf(f.path) ? 3 : is_sfx(f.path) ? 4 : 5);
export const write_order = files => files.map((f, i) => [f, i]).sort((a, b) => ORDER(a[0]) - ORDER(b[0]) || a[1] - b[1]).map(x => x[0]);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const L1 = s => Buffer.from(s, 'latin1');

// the manifest as it is ({format, version, installed: {}} when there is none); refuses a newer or a foreign one
export function manifest_read(io) {
  const b = io.read(MANIFEST);
  if (!b) return { format: MANIFEST_FORMAT, version: MANIFEST_VERSION, installed: {} };
  let m;
  try { m = JSON.parse(b.toString('utf8')); } catch (e) { throw new InstallRefused('EffectEditor/manifest.json does not read (' + e.message + '): nothing was changed; look at it first'); }
  if (!m || m.format !== MANIFEST_FORMAT) throw new InstallRefused('EffectEditor/manifest.json is not the editor\'s: nothing was changed');
  if (m.version > MANIFEST_VERSION) throw new InstallRefused('EffectEditor/manifest.json was written by a newer editor (version ' + m.version + '): nothing was changed');
  if (!m.installed || typeof m.installed !== 'object') m.installed = {};
  return m;
}
function manifest_write(io, m) { m.version = has_assets(m) ? 3 : has_sounds(m) ? 2 : 1; io.replace(MANIFEST, Buffer.from(JSON.stringify(m, null, 1) + '\n', 'utf8')); }

export function stamp_now(d) {
  const t = d || new Date(), p = (n, k) => String(n).padStart(k || 2, '0');
  return t.getFullYear() + p(t.getMonth() + 1) + p(t.getDate()) + '_' + p(t.getHours()) + p(t.getMinutes()) + p(t.getSeconds());
}
// a backup folder that is not there yet: EffectEditor/backup/<stamp>_<id>[_uninstall][_2..]
function backup_dir(io, stamp, id, tail) {
  const base = 'EffectEditor/backup/' + stamp + '_' + id + (tail || '');
  let d = base, k = 2;
  while (io.find(d)) d = base + '_' + k++;
  return d;
}
// copy each file into the backup folder and read it back (else nothing is written)
function backup(io, dir, files) {
  const out = [];
  for (const f of files) {
    const b = io.read(f);
    if (!b) continue;
    const to = dir + '/' + bk_rel(f);
    io.create(to, b);
    const back = io.read(to);
    if (!back || sha(back) !== sha(b)) throw new InstallRefused('the backup of ' + f + ' did not read back the same: nothing was changed');
    out.push({ file: f, sha256: sha(b), bytes: b.length });
  }
  return out;
}
const run_check = (o) => (o && typeof o.check === 'function' ? o.check : assert_not_running)();

// ---------------------------------------------------------------- install
// plan: core/installplan.js plan_install's result. o: {verify: async () -> {ok, why} (the readers on disk), check, now}
// -> {ok, entry, report}
export async function commit_install(plan, io, o) {
  const opt = o || {};
  if (!plan || plan.kind !== 'install' || !plan.ok) throw new InstallRefused('not an install plan that passed its checks');
  // 1 the running-game check (refused: nothing written)
  const running = run_check(opt);
  // 2 every target file still as the list saw it; no new name there meanwhile
  for (const e of plan.edits) {
    const b = io.read(e.file);
    if (!b || sha(b) !== e.before_sha256) throw new InstallRefused(e.file + ' changed on disk since the list was made: make the list again (nothing was changed)');
  }
  for (const f of plan.files) if (io.find(f.path)) throw new InstallRefused(shown(f.path) + ' is there now (in some case): make the list again (nothing was changed)');
  // (S3d) base\sfx: no name taking one of our numbers appeared since the list (any case, layered names)
  const sfx = plan.files.filter(f => is_sfx(f.path));
  if (sfx.length) {
    if (!io.sfx_names) throw new InstallRefused('this install gate cannot write sounds (nothing was changed)');
    const names = io.sfx_names();
    for (const f of sfx) { const c = clash_of(names, f.path); if (c.length) throw new InstallRefused('base\\sfx now holds ' + c.join(', ') + ', which takes the number of ' + shown(f.path) + ': make the list again (nothing was changed)'); }
  }
  for (const f of sfx) if (sha(file_bytes(f)) !== f.sha256) throw new InstallRefused(shown(f.path) + ': the bytes to write are not the planned ones (nothing was changed)');
  // (S4c) base\magic must be there, and hold no name equal to ours in any case (made since the list)
  const mg = plan.files.filter(f => is_asset(f.path));
  if (mg.some(f => is_magic(f.path))) {
    if (!io.magic_names) throw new InstallRefused('this install gate cannot write effect files (nothing was changed)');
    const names = io.magic_names().map(n => n.toLowerCase());
    for (const f of mg.filter(x => is_magic(x.path))) if (names.includes(f.path.slice(7).toLowerCase())) throw new InstallRefused(shown(f.path) + ' is there now (in some case): make the list again (nothing was changed)');
  }
  for (const f of mg) if (sha(file_bytes(f)) !== f.sha256) throw new InstallRefused(shown(f.path) + ': the bytes to write are not the planned ones (nothing was changed)');
  const m = manifest_read(io);
  if (m.installed[plan.id]) throw new InstallRefused('this project is installed already: uninstall it first, or Reinstall (nothing was changed)');
  // 3 backups
  const stamp = stamp_now(opt.now);
  const bdir = backup_dir(io, stamp, plan.id, '');
  const backed = backup(io, bdir, plan.edits.map(e => e.file));
  // 4 the journal: the entry, state installing, with the whole plan
  const entry = {
    name: plan.name, script_names: plan.script_names, editor: plan.version, state: 'installing', installed: (opt.now || new Date()).toISOString(),
    config: plan.target, dll: plan.dll ? { path: plan.dll.path, bytes: plan.dll.bytes, sha256: plan.dll.sha256, readers: plan.dll.readers } : null,
    numbers: plan.numbers, files: plan.files.map(f => Object.assign({ path: f.path, sha256: f.sha256, bytes: f.bytes }, f.sound ? { root: 'sfx', frames: f.sound.frames, rate: f.sound.rate, channels: f.sound.channels, handle: f.sound.handle } : {},
                                                    f.asset ? { root: is_magic(f.path) ? 'magic' : 'effects', kind: f.asset.kind, asset: f.asset.id } : {})),
    edits: plan.edits.map(e => ({ file: e.file, kind: 'append', offset: e.offset, old: '', new: e.new, before_sha256: e.before_sha256, after_sha256: e.after_sha256 })),
    needs: plan.needs || [], backup: bdir, backed_up: backed,
  };
  m.installed[plan.id] = entry;
  manifest_write(io, m);
  const made = [], written = [];
  try {
    // 5 the new files: the .ogg files first, then the scripts (no moment where an ini names a handle whose file is missing);
    // each read back
    for (const f of write_order(plan.files)) {
      made.push(f);                       // before the call: a write that fails after the file is there is rolled back too (by its sha)
      io.create(f.path, file_bytes(f));
      const back = io.read(f.path);
      if (!back || sha(back) !== f.sha256) throw new InstallRefused(shown(f.path) + ' did not read back as written');
    }
    // 6 each ini: part file, rename, read back (in io.replace)
    for (const e of plan.edits) {
      const cur = io.read(e.file);
      if (!cur || sha(cur) !== e.before_sha256) throw new InstallRefused(e.file + ' changed while installing');
      const next = Buffer.concat([cur, L1(e.new)]);
      if (sha(next) !== e.after_sha256) throw new InstallRefused(e.file + ': the bytes to write are not the planned ones');
      written.push(e);                    // before the call: a replace that fails once the file is swapped is put back too (by its sha)
      replace_retry(io, e.file, next);
    }
    // 7 installed
    entry.state = 'installed';
    manifest_write(io, m);
    // 8 the readers again, on the files as written
    if (opt.verify) {
      const v = await opt.verify();
      if (!v || !v.ok) throw new InstallRefused('the check on disk after writing failed: ' + (v && v.why || 'no answer'));
    }
  } catch (err) {
    const rb = rollback(io, plan, made, written, bdir, m, plan.id);
    err.rolled_back = rb;
    err.message = 'not installed: ' + err.message + '. Rolled back: ' + rb.join('; ');
    throw err;
  }
  return { ok: true, entry, running: running && running.message, backup: bdir,
           report: 'Installed "' + plan.name + '" into ' + plan.target + ': ' + plan.files.filter(f => !is_sfx(f.path) && !is_asset(f.path)).length + ' new script(s), ' + (mg.length ? mg.length + ' new effect file(s) (' + mg.map(f => shown(f.path)).join(', ') + '), ' : '') + (sfx.length ? sfx.length + ' new sound file(s) in base\\sfx (' + sfx.map(f => f.path.slice(5)).join(', ') + '), ' : '') + plan.edits.length + ' region(s); backup in ' + bdir + '.' };
}
function replace_retry(io, rel, bytes) {
  try { io.replace(rel, bytes); }
  catch (e) {
    if (!(e && (e.code === 'EPERM' || e.code === 'EBUSY'))) throw e;
    if (io.sleep) io.sleep(200);
    io.replace(rel, bytes);                 // one retry (Windows: an antivirus holding the file), then rollback
  }
}
// undo a failed commit: our files (sha still ours), each ini from the backup (only when its bytes are still the ones
// this commit wrote), the entry removed
function rollback(io, plan, made, written, bdir, m, id) {
  const said = [];
  for (const f of made.slice().reverse()) {
    try { const b = io.read(f.path); if (!b) said.push(shown(f.path) + ' was not made'); else if (sha(b) === f.sha256) { io.remove(f.path); said.push('removed ' + shown(f.path)); } else said.push('KEPT ' + shown(f.path) + ' (not the bytes this install writes)'); }
    catch (e) { said.push('could not remove ' + shown(f.path) + ': ' + e.message); }
  }
  for (const e of written.slice().reverse()) {
    try {
      const b = io.read(e.file), bk = io.read(bdir + '/' + e.file);
      if (b && sha(b) === e.before_sha256) said.push(e.file + ' was not changed');
      else if (b && sha(b) === e.after_sha256 && bk && sha(bk) === e.before_sha256) { io.replace(e.file, bk); said.push('put back ' + e.file); }
      else said.push('LEFT ' + e.file + ' (not the bytes this install wrote: see the backup ' + bdir + ')');
    } catch (x) { said.push('could not put back ' + e.file + ': ' + x.message + ' (the backup is in ' + bdir + ')'); }
  }
  try { delete m.installed[id]; manifest_write(io, m); said.push('the manifest entry removed'); } catch (e) { said.push('the manifest entry could not be removed: ' + e.message); }
  return said.length ? said : ['nothing had been written'];
}

// ---------------------------------------------------------------- uninstall
// the exact uninstall's plan from the manifest entry and the files as they are (pure, io read only): each edit's `new`
// bytes must occur EXACTLY once (an entry still "installing" after a crash: zero is "not written yet"); a script is
// deleted only when its sha256 is the recorded one. -> {kind, id, edits: [{file, at, remove, current_sha256,
// after_sha256}], deletes, kept, refused: [..], ok, finish}
export function plan_uninstall_files(io, id) {
  const m = manifest_read(io);
  const entry = m.installed[id];
  if (!entry) return { kind: 'uninstall', id, ok: false, refused: ['no installed project ' + id + ' in EffectEditor/manifest.json'] };
  const finish = entry.state !== 'installed';
  const refused = [], edits = [], deletes = [], kept = [], after = {}, by_hand = [], gone = [];
  for (const e of entry.edits || []) {
    const cur = io.read(e.file);
    if (!cur) { refused.push(e.file + ' is not there'); continue; }
    const needle = L1(e.new);
    let n = 0, at = -1, j = 0;
    while ((j = cur.indexOf(needle, j)) >= 0) { n++; at = j; j++; }
    if (n === 1) {
      const next = Buffer.concat([cur.subarray(0, at), cur.subarray(at + needle.length)]);
      edits.push({ file: e.file, at, remove: e.new, current_sha256: sha(cur), after_sha256: sha(next), before_install_sha256: e.before_sha256 });
      after[e.file] = next;
    } else if (n === 0 && finish) {
      /* an interrupted install that had not written this file yet */
    } else if (n === 0) {
      // (0.3.1) the region was taken out by hand: accepted only when the file is exactly the file before the install
      // (or that, plus line ends this install wrote, plus other editor installs' regions, each exactly once); else refused
      const h = removed_by_hand(io, m, id, entry, e, cur);
      if (h.ok) {
        if (h.strip) {
          const next = Buffer.concat([cur.subarray(0, h.strip.at), cur.subarray(h.strip.at + h.strip.bytes.length)]);
          edits.push({ file: e.file, at: h.strip.at, remove: h.strip.bytes.toString('latin1'), by_hand: true, current_sha256: sha(cur), after_sha256: sha(next), before_install_sha256: e.before_sha256 });
          after[e.file] = next;
        }
        by_hand.push({ file: e.file, current_sha256: sha(cur), before_install_sha256: e.before_sha256, strip: h.strip ? h.strip.bytes.length : 0, others: h.others });
      } else refused.push(e.file + ': the region this install wrote is there 0 times (it must be exactly once, or taken out by hand with nothing else changed), and ' + h.why + '. Nothing was changed. Put the region back as written, or put the file back as it was before the install (its backup: ' + (entry.backup || '?') + '/' + e.file + '). The region as written:\n' + e.new.replace(/^(\r?\n)+/, ''));
    } else {
      refused.push(e.file + ': the region this install wrote is there ' + n + ' times (it must be exactly once: ' + (n ? 'copied' : 'edited or removed by hand') + '). Nothing was changed. Put it back as written, or remove the block by hand. The region as written:\n' + e.new.replace(/^(\r?\n)+/, ''));
    }
  }
  for (const f of entry.files || []) {
    const b = io.read(f.path);
    if (!b) {
      // (0.3.1) a script already deleted: said so (an interrupted install that had not made it yet says nothing), unless
      // another name of it (another case) is there: then refused
      const other = io.find(f.path);
      if (other) refused.push(shown(f.path) + ' is not there by that name, but ' + shown(other) + ' is: nothing was changed; give it back its name, or delete it');
      else if (!finish) gone.push({ path: f.path, why: 'already removed by you' });
      continue;
    }
    // (S3d) an .ogg there only in another case: refused (as a script by another name)
    const on = io.find(f.path);
    if ((is_sfx(f.path) || is_asset(f.path)) && on && on !== f.path) { refused.push(shown(f.path) + ' is there only as ' + shown(on) + ' (another case): nothing was changed; give it back its name, or delete it'); continue; }
    if (sha(b) === f.sha256) deletes.push({ path: f.path, sha256: f.sha256 }); else kept.push({ path: f.path, why: 'changed since the install: kept' });
  }
  return { kind: 'uninstall', id, entry, edits, deletes, kept, refused, ok: refused.length === 0, finish, after, by_hand, gone };
}

// (0.3.1) an edit whose region bytes are not in the file: was it taken out by hand, and nothing else changed?
// cur must hold no marker line of this install, and be: the file before the install (its sha256, or the install's
// backup bytes with that sha256), followed by only line ends this install appended (its separator, the region's last
// line end), followed by other installed entries' regions of this file, each present exactly once, in any order.
// -> {ok, strip: {at, bytes}|null (our left-over line ends, removed by the uninstall), others: [names]} | {ok: false, why}
export function removed_by_hand(io, m, id, entry, e, cur) {
  const txt = cur.toString('latin1');
  if (txt.includes('; ==== sxfx ' + id + ' ')) return { ok: false, why: 'a marker line of this install is still in the file (the region is there in part or changed)' };
  if (sha(cur) === e.before_sha256) return { ok: true, strip: null, others: [] };
  const bk = entry.backup ? io.read(entry.backup + '/' + e.file) : null;
  if (!bk || sha(bk) !== e.before_sha256) return { ok: false, why: 'the file is not the file before the install (and the install\'s backup to compare with is ' + (bk ? 'not the recorded one' : 'not there') + ')' };
  if (cur.length < bk.length || !cur.subarray(0, bk.length).equals(bk)) return { ok: false, why: 'the file is not the file before the install with only the region taken out (other lines changed too)' };
  // the tail after the before-state: our left-over line ends, then other installs' regions (exactly once each)
  let tail = cur.subarray(bk.length);
  const others = [];
  for (const [oid, oe] of Object.entries(m.installed || {})) {
    if (oid === id) continue;
    for (const x of oe.edits || []) {
      if (x.file !== e.file) continue;
      const nd = L1(x.new);
      const k = tail.indexOf(nd);
      if (k < 0 || tail.indexOf(nd, k + 1) >= 0) continue;
      tail = Buffer.concat([tail.subarray(0, k), tail.subarray(k + nd.length)]);
      others.push(oe.name || oid);
    }
  }
  if (!tail.length) return { ok: true, strip: null, others };
  // our left-overs: new with a middle run of it removed, only CR/LF left, and contiguous right after the before-state
  const nw = L1(e.new);
  const eolOnly = b => b.every(c => c === 0x0d || c === 0x0a);
  let ok = false;
  if (eolOnly(tail)) for (let i = 0; i <= nw.length && !ok; i++) {
    if (!eolOnly(nw.subarray(0, i))) break;
    for (let j = nw.length; j >= i; j--) {
      if (!eolOnly(nw.subarray(j))) break;
      if (i + nw.length - j === tail.length && Buffer.concat([nw.subarray(0, i), nw.subarray(j)]).equals(tail)) { ok = true; break; }
    }
  }
  if (!ok) return { ok: false, why: 'the file is not the file before the install with only the region taken out (something else is there after it: ' + JSON.stringify(tail.toString('latin1').slice(0, 80)) + ')' };
  if (!cur.subarray(bk.length, bk.length + tail.length).equals(tail)) return { ok: false, why: 'the line ends left over from the region are not in one place' };
  return { ok: true, strip: { at: bk.length, bytes: Buffer.from(tail) }, others };
}

// commit an uninstall plan. o: {verify, check, now} -> {ok, report: [lines], identical: {file: bool}}
export async function commit_uninstall(plan, io, o) {
  const opt = o || {};
  if (!plan || plan.kind !== 'uninstall' || !plan.ok) throw new InstallRefused('not an uninstall plan that passed its checks');
  const running = run_check(opt);
  for (const e of plan.edits) {
    const b = io.read(e.file);
    if (!b || sha(b) !== e.current_sha256) throw new InstallRefused(e.file + ' changed on disk since the list was made: make the list again (nothing was changed)');
  }
  for (const d of plan.deletes) { const b = io.read(d.path); if (!b || sha(b) !== d.sha256) throw new InstallRefused(d.path + ' changed since the list was made: make the list again (nothing was changed)'); }
  for (const h of plan.by_hand || []) { const b = io.read(h.file); if (!b || sha(b) !== h.current_sha256) throw new InstallRefused(h.file + ' changed on disk since the list was made: make the list again (nothing was changed)'); }
  for (const g of plan.gone || []) if (io.find(g.path)) throw new InstallRefused(g.path + ' is there again since the list was made: make the list again (nothing was changed)');
  const m = manifest_read(io);
  if (!m.installed[plan.id]) throw new InstallRefused('the project is not in the manifest any more: nothing was changed');
  // backup: both inis and every script about to be deleted
  const bdir = backup_dir(io, stamp_now(opt.now), plan.id, '_uninstall');
  const backed = backup(io, bdir, plan.edits.map(e => e.file).concat(plan.deletes.map(d => d.path)));
  const done = [];
  try {
    for (const e of plan.edits) {
      const cur = io.read(e.file);
      const needle = L1(e.remove);
      const placed = e.by_hand ? cur && cur.subarray(e.at, e.at + needle.length).equals(needle)   // our left-over line ends at their place
                               : cur && cur.indexOf(needle) === e.at && cur.indexOf(needle, e.at + 1) < 0;
      if (!cur || sha(cur) !== e.current_sha256 || !placed) throw new InstallRefused(e.file + ' changed while uninstalling');
      const next = Buffer.concat([cur.subarray(0, e.at), cur.subarray(e.at + needle.length)]);
      if (sha(next) !== e.after_sha256) throw new InstallRefused(e.file + ': the bytes to write are not the planned ones');
      replace_retry(io, e.file, next);
      done.push(e);
    }
    for (const d of plan.deletes) { const b = io.read(d.path); if (!b || sha(b) !== d.sha256) throw new InstallRefused(shown(d.path) + ' changed while uninstalling'); io.remove(d.path); }
    if (opt.verify) {
      const v = await opt.verify();
      if (!v || !v.ok) throw new InstallRefused('the check on disk after the uninstall failed: ' + (v && v.why || 'no answer'));
    }
  } catch (err) {
    const said = [];
    for (const e of done.slice().reverse()) {
      try { const b = io.read(e.file), bk = io.read(bdir + '/' + e.file); if (b && sha(b) === e.after_sha256 && bk) { io.replace(e.file, bk); said.push('put back ' + e.file); } else said.push('LEFT ' + e.file + ' (see ' + bdir + ')'); }
      catch (x) { said.push('could not put back ' + e.file + ' (the backup is in ' + bdir + ')'); }
    }
    for (const d of plan.deletes) { if (!io.read(d.path)) { const bk = io.read(bdir + '/' + bk_rel(d.path)); if (bk) { try { io.create(d.path, bk); said.push('put back ' + shown(d.path)); } catch (x) { said.push('could not put back ' + shown(d.path)); } } } }
    err.message = 'not uninstalled: ' + err.message + '. Rolled back: ' + (said.join('; ') || 'nothing had been written');
    throw err;
  }
  const entry = m.installed[plan.id];
  delete m.installed[plan.id];
  manifest_write(io, m);
  // the proof, per ini: byte-identical to before the install, or the user's own changes listed (against the install's backup)
  const report = [], identical = {};
  const hand = new Map((plan.by_hand || []).map(h => [h.file, h]));
  for (const [f, hb] of hand) {
    if (plan.edits.some(e => e.file === f)) continue;            // with left-over line ends: reported with the edits below
    const now = io.read(f), h = sha(now);
    identical[f] = h === hb.before_install_sha256;
    report.push(f + ': the region was already removed by you; not changed by the uninstall' + (identical[f] ? '; byte-identical to before the install (sha256 ' + h + ')' : '; it differs from before the install only by another editor install\'s region (' + hb.others.join(', ') + ')'));
  }
  for (const e of plan.edits) {
    const now = io.read(e.file);
    const h = sha(now);
    identical[e.file] = h === e.before_install_sha256;
    if (e.by_hand) report.push(e.file + ': the region was already removed by you; the ' + e.remove.length + ' line-end byte(s) of it left over were removed; ' + (identical[e.file] ? 'byte-identical to before the install (sha256 ' + h + ')' : 'it differs from before the install only by another editor install\'s region (' + hand.get(e.file).others.join(', ') + ')'));
    else if (identical[e.file]) report.push(e.file + ': byte-identical to before the install (sha256 ' + h + ')');
    else {
      report.push(e.file + ': your other changes since the install are kept: our region was removed exactly, and the file differs from before the install only where you changed it:');
      const bk = entry.backup ? io.read(entry.backup + '/' + e.file) : null;
      if (bk) {
        const a = bk.toString('latin1').split(/\r?\n/), b = now.toString('latin1').split(/\r?\n/);
        const d = [...unified_diff(a, b, 'before the install', 'now', '', '', 1, '')];
        for (const l of d.slice(0, 60)) report.push('    ' + l);
      } else report.push('    (the install\'s backup is not there to compare with)');
    }
  }
  for (const d of plan.deletes) report.push(shown(d.path) + ': removed');
  for (const g of plan.gone || []) report.push(shown(g.path) + ': ' + g.why + ' (nothing to delete)');
  for (const k of plan.kept) report.push(shown(k.path) + ': ' + k.why);
  report.push(backed.length ? 'backup of the files as they were before this uninstall: ' + bdir : 'nothing was left to change in the files (only the manifest entry was removed), so no backup was made');
  return { ok: true, report, identical, backup: bdir, running: running && running.message };
}

// the state of every installed entry (the Installed tab): regions present exactly once, files unchanged
export function status(io) {
  let m;
  try { m = manifest_read(io); } catch (e) { return { problem: e.message, entries: [] }; }
  const entries = [];
  for (const [id, e] of Object.entries(m.installed)) {
    const p = plan_uninstall_files(io, id);
    let state = e.state === 'installed' ? 'ok' : 'installing (interrupted): Finish uninstall';
    if (p.refused.length) state = 'region edited by hand: ' + p.refused[0].split('\n')[0];
    else if (p.kept.length) state = 'file changed: ' + p.kept.map(k => k.path).join(', ');
    else if (p.by_hand.length || p.gone.length) state = 'partly removed by you (' + p.by_hand.map(h => h.file).concat(p.gone.map(g => g.path)).join(', ') + '): Uninstall removes the rest exactly';
    entries.push({ id, name: e.name, numbers: e.numbers, installed: e.installed, state, backup: e.backup, script_names: e.script_names, finish: e.state !== 'installed' });
  }
  return { entries };
}

// (S3d) the names in base\sfx that take the number of '@sfx/NNNNN.ogg' (any case; N, N.<x>, <x>_N.<x>), other than itself
function clash_of(names, path) {
  const n = Number(path.slice(5, 10));
  return names.filter(x => { const m = /^(?:.*_)?(\d+)(?:\..*)?$/.exec(x); return m && Number(m[1]) === n; });
}
