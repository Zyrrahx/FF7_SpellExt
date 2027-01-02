// CAMMY FF8 core tests: node tests/run_ff8_tests.js [a folder of camera texts, e.g. SpellExtConfig/cameras]
// No game data is needed. Checks, for tests/ff8/ff8_sample_*.txt (hand-made; a sub-folder because run_tests.js reads every tests/*.txt as an FF7 camera):
//  1. each reads (the DLL's reader's rules) and writes back byte for byte; every item written in canonical form reads again to the same camera;
//  2. the decoded camera and a digest of the player's frames in a fixed scene equal the ones frozen in ff8_expected.json
//     (frozen from a run checked against the DLL's own code: the verify/ folder of the work that made them);
//  3. every refusal in ff8_refusals.json gives that line and that message (the DLL's own answer, frozen);
//  4. the sequence assembler's bytes of a few programs; the VM on a few programs.
// With a folder: every .txt in it is read, written back byte for byte, and (FF8 files) their sequence lines' `; 0000: c3 00` comments are compared with the assembler's.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const F = require('../cammy_ff8.js');
let checks = 0, failed = 0;
const ok = (c, what) => { checks++; if (!c) { failed++; if (failed <= 30) console.log('FAILED: ' + what); } };
const sha = s => crypto.createHash('sha1').update(s).digest('hex');
const read = p => fs.readFileSync(p).toString('latin1');
const here = __dirname;

// the scene the frozen frames are played in: CAMMY's default battlefield (party 0-2, enemy 4), party member 2 casting on enemy 4, one model with bones
function scene() {
  const sc = F.makeScene({ number: 0, present: 7, view: { eye: [2500, -2400, 5600], focus: [0, -500, -1000] } });
  [[-700, 1300], [0, 1300], [700, 1300]].forEach(([x, z], i) => { sc.actors[i].x = x; sc.actors[i].z = z; sc.actors[i].model = { bones: 8, point: 0, place: k => [x + 7 * k, -(80 + 55 * k), z - 3 * k] }; });
  sc.actors[4].x = 0; sc.actors[4].z = -3000; sc.actors[4].model = { bones: 10, point: 1, place: k => [0 + 7 * k, -(80 + 55 * k), -3000 - 3 * k] };
  sc.home[2] = [650, 1250];
  return sc;
}
function frames(parsed) {
  const sc = scene(); sc.number = parsed.cam.number;
  const rt = F.createRuntime(parsed.pool, parsed.cam, sc, {});
  rt.battleStart(); rt.seed(1); rt.begin(1, 2, 1 << 4, parsed.cam.clock ? 1 : 0);
  const len = parsed.cam.clock ? Math.min(2400, parsed.cam.ff8_frames + 24) : (parsed.cam.sequence ? 270 : parsed.cam.ff8_frames + parsed.cam.blend + 6), out = [];
  for (let f = 0; f < len - 1; f++) out.push(JSON.stringify(rt.step(f, len)));
  return out;
}
const expectedPath = path.join(here, 'ff8_expected.json');
const expected = fs.existsSync(expectedPath) ? JSON.parse(read(expectedPath)) : null;
const freezing = process.argv.includes('--freeze');
const frozen = {};
const sampleDir = path.join(here, 'ff8');
const samples = fs.readdirSync(sampleDir).filter(n => /^ff8_sample_.*\.txt$/.test(n)).sort();
for (const n of samples) {
  const text = read(path.join(sampleDir, n)), r = F.parseFF8(text);
  ok(!r.problem, n + ': reads (' + r.problem + ' line ' + r.line + ')'); if (r.problem) continue;
  ok(F.isFF8(text), n + ': goes to the FF8 reader');
  ok(F.toTextFF8(r.doc) === text, n + ': written back byte for byte');
  F.markAllDirty(r.doc); const canon = F.toTextFF8(r.doc), again = F.parseFF8(canon);
  ok(!again.problem && JSON.stringify(again.decoded) === JSON.stringify(r.decoded), n + ': the canonical text reads again to the same camera');
  if (!again.problem) { F.markAllDirty(again.doc); ok(F.toTextFF8(again.doc) === canon, n + ': the canonical form is stable'); }
  const fr = frames(r); ok(fr.length > 0 && !fr.some(l => /NaN|undefined/.test(l)), n + ': plays');
  const mine = { decoded: sha(JSON.stringify(r.decoded)), frames: sha(fr.join('\n')), nframes: fr.length, wrote: fr.filter(l => /"wrote":1/.test(l)).length, first: JSON.parse(fr[0]).eye };
  frozen[n] = mine;
  if (!freezing) {
    ok(expected && expected[n], n + ': has a frozen result');
    if (expected && expected[n]) { ok(expected[n].decoded === mine.decoded, n + ': the decoded camera is the frozen one'); ok(expected[n].frames === mine.frames, n + ': the frames are the frozen ones'); ok(expected[n].nframes === mine.nframes && expected[n].wrote === mine.wrote, n + ': the frame counts'); }
  }
}
if (freezing) { fs.writeFileSync(expectedPath, JSON.stringify(frozen, null, 1) + '\n'); console.log('froze ' + samples.length + ' samples into ff8_expected.json'); }
// the refusals
const refusals = JSON.parse(read(path.join(here, 'ff8_refusals.json')));
for (const c of refusals) { const r = F.parseCameraText(c.text, F.newPool()); ok(r.problem === c.problem && r.line === c.line, 'refusal "' + c.name + '": line ' + c.line + ' "' + c.problem + '" (got ' + r.line + ' "' + r.problem + '")'); }
// the assembler: a program, its bytes (hand-checked against FF8's encoding: c3 05 = acc = var05, e5 7e = var7e = acc, c1 03 = acc = 3, cb 7e = acc -= var7e, eb 05 = jle +5, 02 = end, e6 02 = jmp +2)
{
  const t = 'camera = 1fd\nengine = ff8\nselect = sequence\n[sequence]\n  acc = var05\n  var7e = acc\n  acc = 3\n  acc -= var7e\n  jle L1\n  end\n  jmp L1\nL1: acc = var19\n  start 0x00\n  end\n[anim 0 variant 0]\nkey 1 eye camera 0 0 0 target focus 0 0 0\n';
  const r = F.parseFF8(t); ok(!r.problem, 'assembler program reads: ' + r.problem);
  if (!r.problem) { let hex = ''; for (let i = 0; i < r.cam.seq_length; i++) hex += (r.pool.bytes[r.cam.seq_at + i] < 16 ? '0' : '') + r.pool.bytes[r.cam.seq_at + i].toString(16); ok(hex === 'c305e57ec103cb7eeb0502e602c319000002', 'assembler bytes ' + hex); }
}
// the VM on a few programs: 3 + 4 in the accumulator stored to var01, a loop with a wait, a division by zero
{
  const run = (hex, anims) => { const cam = new Array(8).fill(0); const env = { read: v => (v < 8 ? cam[v] : v - 0x10), write: (v, x) => { if (v < 8) cam[v] = (x << 16) >> 16; }, op() {} }; const p = Buffer.from(hex, 'hex'); let pc = 0, r;
    for (let i = 0; i < 20; i++) { r = F.seqRun(p, p.length, pc, env); pc = r.pc; if (r.result !== F.SEQ.YIELD) break; } return { cam, r }; };
  let x = run('c103c504e50102', 8); ok(x.cam[1] === 7 && x.r.result === F.SEQ.END, 'VM: 3 + 4 stored in var01');
  x = run('c105c901e50102', 8); ok(x.cam[1] === 4, 'VM: 5 - 1');
  x = run('c105d100e50102', 8); ok(x.r.result === F.SEQ.ERROR && /division by 0/.test(x.r.problem), 'VM: a division by zero stops the program');
  x = run('0102', 8); ok(x.r.result === F.SEQ.END, 'VM: a wait, then the end in the next frame');
}
// the true roll's up vector (spellext.c 71008-71021): whole turns are level; a line of sight along the turned up vector is skipped; the rest gets (-rsin r, -rsin(r + 1024), 0)
{
  ok(F.rollUp([0, 0, 0], [0, 0, 1000], 0) === null && F.rollUp([0, 0, 0], [0, 0, 1000], 4096) === null && F.rollUp([0, 0, 0], [0, 0, 1000], -8192) === null, 'roll: a whole turn is level');
  const q = F.rollUp([0, 0, 0], [0, 0, 1000], 1024); ok(q && q.up[0] === -4096 && q.up[1] === 0 && q.up[2] === 0, 'roll: a quarter turn turns the up vector to -x');
  ok(F.rollUp([0, 0, 0], [1000, 0, 0], 1024).skipped === true, 'roll: the line of sight along the turned up vector is left level');
  ok(F.rollUp([0, 0, 0], [1000, 10, 0], 1024).skipped === true && !F.rollUp([0, 0, 0], [1000, 20, 0], 1024).skipped, 'roll: about 0.9 degrees is the limit (sin 1/64)');
  ok(F.rollUp([5, 5, 5], [5, 5, 5], 256).skipped === true, 'roll: no line of sight at all is left level');
}
// editing: an item changed and marked dirty is written in canonical form, everything else as read, and the result reads again
{
  const t = read(path.join(sampleDir, 'ff8_sample_push_in_1f3.txt')), r = F.parseFF8(t);
  const ease = r.doc.sections[0].items.find(i => i.kind === 'ease'); ease.n = -4; ease.dirty = true;
  const key = r.doc.sections[0].items.find(i => i.kind === 'keyline'); key.frames = 25; key.eye.at = [1, 2, 3]; key.dirty = true;
  const hdr = r.doc.head.find(i => i.kind === 'key' && i.key === 'zoom'); hdr.value = 'dolly'; hdr.dirty = true;
  const out = F.toTextFF8(r.doc), again = F.parseFF8(out);
  ok(!again.problem && again.cam.zoom === F.ZOOM.DOLLY && again.decoded.chains[0].segments[0].ease === -4 && again.decoded.chains[0].segments[0].key[0].frames === 25 && again.decoded.chains[0].segments[0].key[0].eye.at.join() === '1,2,3', 'editing: the changed items read back (' + again.problem + ')');
  ok(out.split('\n').filter((l, i) => l !== t.split('\n')[i]).length === 3, 'editing: only the three changed lines differ');
  ok(/zoom = dolly {20}; FF8's H|zoom = dolly ; FF8's H/.test(out) || /zoom = dolly.*FF8's H as the game's field of view/.test(out), 'editing: the trailing comment of a changed line is kept');
}
// the preview's two extensions (not in the DLL, so not in its parity run): a pinned camera_mode pick still draws the random number, and `draws` serve the first random values
{
  const t = 'camera = 1fd\nengine = ff8\nselect = sequence\ncamera_mode = 5, 9\n[sequence]\n  acc = var11\n  var01 = acc\n  end\n[anim 0 variant 0]\nkey 3 eye camera 0 0 0 target focus 0 0 0\n', r = F.parseFF8(t);
  const play = o => { const sc = scene(); sc.number = 0x1fd; const rt = F.createRuntime(r.pool, r.cam, sc, o); rt.battleStart(); rt.seed(1); rt.begin(1, 2, 16, 0); const rec = rt.step(0, 20); return rec.seq.var; };
  const free = play({}), pin1 = play({ pinMode: 1 }), pin0 = play({ pinMode: 0 });
  ok(free[0] === 5 || free[0] === 9, 'mode: unpinned var00 is one of the two (' + free[0] + ')');
  ok(pin1[0] === 9 && pin0[0] === 5, 'mode: a pinned pick gives that byte');
  ok(pin1[1] === pin0[1] && pin1[1] === free[1], 'mode: a pinned pick still draws: the dice that follow are the same');
  const forced = play({ draws: [0, 1234] }); ok(forced[0] === 5 && forced[1] === 1234, 'draws: the first value picks the mode, the second is var11');
}
// a folder
if (process.argv[2] && process.argv[2] !== '--freeze') {
  const dir = process.argv[2]; let n = 0, ff8 = 0, cm = 0;
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort()) {
    const text = read(path.join(dir, name)); n++;
    const r = F.parseFF8(text);
    ok(!r.problem, name + ': reads (' + r.problem + ' line ' + r.line + ')'); if (r.problem) continue;
    ok(F.toTextFF8(r.doc) === text, name + ': written back byte for byte');
    if (F.isFF8(text)) {
      ff8++;
      if (r.cam.sequence) { const raw = text.split('\n'), byLine = new Map(r.cam.seq_rows.map(x => [x.line, x]));
        for (let i = 0; i < raw.length; i++) { const m = /;\s*([0-9a-f]{4}):\s*((?:[0-9a-f]{2} ?)+)/.exec(raw[i]); if (!m || !byLine.has(i + 1)) continue; const row = byLine.get(i + 1), got = [];
          for (let k = 0; k < row.size; k++) got.push(r.pool.bytes[r.cam.seq_at + row.at + k]); cm++;
          ok(row.at === parseInt(m[1], 16) && got.join() === m[2].trim().split(' ').map(h => parseInt(h, 16)).join(), name + ' line ' + (i + 1) + ': the comment and the assembler agree'); } }
    }
  }
  console.log('folder ' + dir + ': ' + n + ' files read, ' + ff8 + ' FF8, ' + cm + ' sequence comments compared');
}
else if (!freezing) console.log('(no folder given: the check of a folder of camera texts, e.g. SpellExtConfig/cameras, is skipped. Only the hand-made samples in tests/ff8/ were used.)');
console.log(checks + ' checks, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
