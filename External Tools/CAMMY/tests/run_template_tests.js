// node tests/run_template_tests.js : the page's templates and blank cameras (cammy_ff8_ui.js, no DOM needed for this part) are read by the DLL's rules,
// written back byte for byte, read again after a canonical rewrite to the same camera, and play (frames written) in CAMMY's default battlefield.
'use strict';
const fs = require('fs'), path = require('path');
const F = require('../cammy_ff8.js');
const dir = path.join(__dirname, 'templates');
let checks = 0, failed = 0; const ok = (c, w) => { checks++; if (!c) { failed++; console.log('FAILED: ' + w); } };
const scene = () => { const sc = F.makeScene({ number: 0, present: 7, view: { eye: [2500, -2400, 5600], focus: [0, -500, -1000] } });
  [[-700, 1300], [0, 1300], [700, 1300]].forEach(([x, z], i) => { sc.actors[i].x = x; sc.actors[i].z = z; sc.actors[i].model = { bones: 64, point: 0, place: () => [x, -700, z] }; });
  sc.actors[4].x = 0; sc.actors[4].z = -3000; sc.actors[4].model = { bones: 64, point: 0, place: () => [0, -900, -3000] }; return sc; };
for (const n of fs.readdirSync(dir).filter(x => /\.txt$/.test(x)).sort()) {
  const text = fs.readFileSync(path.join(dir, n)).toString('latin1'), r = F.parseFF8(text);
  ok(!r.problem, n + ': reads (' + r.problem + ' line ' + r.line + ')'); if (r.problem) continue;
  ok(F.toTextFF8(r.doc) === text, n + ': written back byte for byte');
  ok(/\r\n/.test(text) && !/[^\r]\n/.test(text), n + ': CRLF line ends');
  F.markAllDirty(r.doc); const again = F.parseFF8(F.toTextFF8(r.doc));
  ok(!again.problem && JSON.stringify(again.decoded) === JSON.stringify(r.decoded), n + ': canonical rewrite reads to the same camera');
  const sc = scene(); sc.number = r.cam.number; const rt = F.createRuntime(r.pool, r.cam, sc, {}); rt.battleStart(); rt.seed(1); rt.begin(1, 2, 1 << 4, 0);
  const len = r.cam.sequence ? 60 : r.cam.ff8_frames + r.cam.blend + 1; let wrote = 0;
  for (let f = 0; f < len - 1; f++) if (rt.step(f, len).wrote) wrote++;
  ok(wrote > 0, n + ': writes ' + wrote + ' frames');
}
console.log(checks + ' checks, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
