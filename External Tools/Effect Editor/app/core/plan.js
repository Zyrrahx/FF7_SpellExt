// plan.js - the JS side of a regression plan (native/sxfx_native.c is the other): the same plan lines, the same calls on
// the wasm module, the same records. `read(path)` returns a file's bytes (or null); paths are absolute.
//   run_plan(sx, lines, read) -> [Uint8Array, ...]   one record per output, in order
export function run_plan(sx, lines, read) {
  const recs = [];
  const missing = (p) => recs.push(new TextEncoder().encode(JSON.stringify({ missing: p }).replace(/[\u0080-ÿ]/g, c => '\\u00' + c.charCodeAt(0).toString(16).padStart(2, '0')) + '\n'));
  for (let line of lines) {
    line = line.replace(/\r?\n$/, '');
    if (!line || line[0] === '#') continue;
    const sp = line.indexOf(' ');
    const cmd = sp < 0 ? line : line.slice(0, sp);
    const a = sp < 0 ? '' : line.slice(sp + 1);
    const withFile = (p, f) => { const b = read(p); if (!b) missing(p); else { f(sx.put(b)); recs.push(sx.raw()); } };
    if (cmd === 'limits') { sx.x.limits(); recs.push(sx.raw()); }
    else if (cmd === 'effects') withFile(a, n => sx.x.effects(n));
    else if (cmd === 'sounds') withFile(a, n => sx.x.sounds(n));
    else if (cmd === 'plain') withFile(a, n => sx.x.script_plain(n));
    else if (cmd === 'for') { const q = a.indexOf(' '); const k = parseInt(a.slice(0, q), 10); withFile(a.slice(q + 1), n => sx.x.script_for(n, k)); }
    else if (cmd === 'pages') { const [k, p] = a.split(' ').map(Number); sx.x.set_pages(k, p); }
    else if (cmd === 'frames') {
      const [m, c] = a.split(' ').map(Number);
      const len = sx.x.frames_begin(m, c);
      for (let f = 0; f < len; f++) { sx.x.frame(f); recs.push(sx.raw()); }
    } else if (cmd === 'camreset') sx.x.cam_reset();
    else if (cmd === 'camera') withFile(a, n => sx.x.camera(n));
    else if (cmd === 'rsd') { const q = a.indexOf(' '); sx.name(a.slice(0, q)); withFile(a.slice(q + 1), n => sx.x.rsd_ply(n)); }
    // (ABI 2) the editor's exports
    else if (cmd === 'all') { sx.x.problems_all(); recs.push(sx.raw()); }
    else if (cmd === 'section') withFile(a, n => sx.x.section(n));
    else if (cmd === 'ed') withFile(a, n => sx.x.script_ed(n));
    else if (cmd === 'framesx') {
      const [m, c] = a.split(' ').map(Number);
      sx.x.frames_begin(m, c);
      const len = sx.x.frames_end();
      for (let f = 0; f < len; f++) { sx.x.frame(f); recs.push(sx.raw()); }
    } else if (cmd === 'walk') { sx.x.loop_walk(Number(a)); recs.push(sx.raw()); }
    else if (cmd === 'fade') { const v = sx.x.loop_fade(Number(a)); recs.push(new TextEncoder().encode(v + '\n')); }
    else throw new Error('unknown plan line: ' + cmd);
  }
  return recs;
}

// sxfx_native's stdout -> records
export function parse_native(buf) {
  const recs = [];
  let i = 0;
  while (i < buf.length) {
    let e = buf.indexOf(10, i);
    const head = Buffer.from(buf.subarray(i, e)).toString('latin1');
    const m = /^== (\d+) (\d+)$/.exec(head);
    if (!m) throw new Error('bad native record header at ' + i + ': ' + head.slice(0, 60));
    const n = Number(m[2]);
    recs.push(buf.subarray(e + 1, e + 1 + n));
    i = e + 1 + n;
  }
  return recs;
}
