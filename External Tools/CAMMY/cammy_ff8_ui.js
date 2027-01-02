/* CAMMY FF8 pane: opens, previews, edits, creates and saves the DLL's `engine = ff8` camera texts.
   It sits on cammy_ff8.js (reader, writer, player: checked against the DLL's own code) and is driven by index.html through FF8UI.attach(host).
   An FF8 camera here is  cam = { engine: 'ff8', doc, stem, ui: { mode, effLen, actLen } }  : plain JSON (the page's undo copies it),
   `doc` is the document of cammy_ff8.js (a list of lines that know what they mean; an unedited line is written back as it was read).
   The DLL's verdict (the first problem and its line) is taken again from the written text on every edit. */
(function (root) {
  'use strict';
  const F = root.CAMMY_FF8;
  const REF = F.REF, PLACE = F.PLACE;
  const $ = id => document.getElementById(id);
  const clone = o => JSON.parse(JSON.stringify(o));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = n => n.toString(16);
  const hex4 = n => ('0000' + n.toString(16)).slice(-4);
  let host = null;
  const UI = { cur: null, sel: null, chain: null, simInfo: null, folder: null };

  /* ------------------------------------------------------------------------------------------------ the document */
  const isCR = doc => doc.eol === '\r\n';
  function mk(doc, kind, props) { return Object.assign({ raw: '', line: 0, kind, dirty: true, tail: '', cr: isCR(doc) }, props); }
  const mkBlank = doc => ({ raw: isCR(doc) ? '\r' : '', line: 0, kind: 'blank', dirty: false, tail: '', cr: isCR(doc) });
  const mkLine = (doc, kind, text) => ({ raw: text + (isCR(doc) ? '\r' : ''), line: 0, kind, dirty: false, tail: '', cr: isCR(doc) });
  const rawKey = it => { const m = it.kind === 'raw' ? /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)[ \t]*=/.exec(it.raw) : null; return m ? m[1].toLowerCase() : null; };   // a head line after a problem stays 'raw': found by its key
  const isHeadKey = (it, key) => (it.kind === 'key' && it.key.toLowerCase() === key) || rawKey(it) === key;
  const headItem = (doc, key) => { let f; for (const it of doc.head) if (isHeadKey(it, key)) f = it; return f; };   // the LAST, as the DLL reads a key given twice (camera)
  const rawVal = it => { const m = /=([^;\r]*)/.exec(it.raw); return m ? m[1].trim() : ''; };   // the value of a head line that stayed 'raw' (after a problem)
  const rawTail = it => { const semi = it.raw.indexOf(';'); return semi < 0 ? '' : (/[ \t]/.test(it.raw.charAt(semi - 1)) ? ' ' : '') + it.raw.slice(semi).replace(/\r$/, ''); };   // its comment, as parseFF8 keeps it
  const hget = (doc, key) => { const it = headItem(doc, key); if (!it) return null; return it.kind === 'raw' ? rawVal(it) : String(it.value); };
  function hset(doc, key, value) {
    let it = headItem(doc, key);
    if (it) { if (it.kind === 'raw') { it.tail = rawTail(it); it.kind = 'key'; it.key = key; it.cr = isCR(doc); } it.value = String(value); it.dirty = true; return; }
    it = mk(doc, 'key', { key, value: String(value) });
    let at = -1; doc.head.forEach((x, i) => { if (x.kind === 'key') at = i; });
    doc.head.splice(at + 1, 0, it);
  }
  function hdel(doc, key) { for (let i = doc.head.length - 1; i >= 0; i--) if (isHeadKey(doc.head[i], key)) doc.head.splice(i, 1); }
  const animSecs = doc => doc.sections.map((s, i) => ({ s, i })).filter(x => x.s.kind === 'anim');
  const chainKey = (a, v) => a + '.' + v;
  function chainsOf(doc) {                                       // 'A.V' -> [section indices], in file order of first appearance
    const out = new Map();
    for (const { s, i } of animSecs(doc)) { const k = chainKey(s.a, s.v); if (!out.has(k)) out.set(k, { a: s.a, v: s.v, idx: [] }); out.get(k).idx.push(i); }
    return out;
  }
  const seqSection = doc => doc.sections.find(s => s.kind === 'sequence') || null;
  const keyItems = sec => sec.items.map((it, j) => ({ it, j })).filter(x => x.it.kind === 'keyline');
  const itemOf = (sec, kind) => { let f = null; for (const it of sec.items) if (it.kind === kind) f = it; return f; };   // the LAST, as the DLL reads ease given twice
  const selectValue = doc => (hget(doc, 'select') || '').trim();
  const isSequence = doc => /^sequence$/i.test(selectValue(doc));
  function lineMap(doc) {                                        // item -> 1-based line of the written text
    const m = new Map(); let n = 1;
    for (const it of doc.head) m.set(it, n++);
    for (const s of doc.sections) { m.set(s.heading, n++); for (const it of s.items) m.set(it, n++); }
    return m;
  }
  function itemAtLine(doc, line) { for (const [it, n] of lineMap(doc)) if (n === line) return it; return null; }
  const numberOf = doc => { const v = hget(doc, 'camera'); if (v === null) return null; const m = /^\s*([0-9a-f]+)/i.exec(v); return m ? parseInt(m[1], 16) : null; };

  /* the kinds of segment items are put before the first key line (any order is accepted; this is the order the installed files use) */
  function putBeforeKeys(sec, item) {
    let at = sec.items.findIndex(it => it.kind === 'keyline'); if (at < 0) at = sec.items.findIndex(it => it.kind === 'blank'); if (at < 0) at = sec.items.length;
    sec.items.splice(at, 0, item);
  }
  function setSegItem(doc, sec, kind, props) {                  // props null = remove the line
    let it = itemOf(sec, kind);
    if (!props) { if (it) sec.items.splice(sec.items.indexOf(it), 1); return; }
    if (it) { Object.assign(it, props); it.dirty = true; return; }
    putBeforeKeys(sec, mk(doc, kind, props));
  }
  const newPoint = (ref, bone, at) => ({ ref, bone: bone === undefined ? PLACE : bone, at: at || [0, 0, 0] });
  const newKey = (doc, frames, eye, target) => mk(doc, 'keyline', { frames, eye, target });
  function newSection(doc, a, v, keys) {
    const heading = mk(doc, 'heading', { sect: 'anim', a, v });
    return { kind: 'anim', a, v, heading, items: keys.concat([mkBlank(doc)]) };
  }
  const holdKey = doc => newKey(doc, 30, newPoint(REF.CAMERA), newPoint(REF.FOCUS));
  function freeChain(doc) {
    const used = chainsOf(doc);
    for (let a = 0; a < 16; a++) for (let v = 0; v < 8; v++) if (!used.has(chainKey(a, v))) return { a, v };
    return null;
  }
  /* where a new section of chain a.v goes: after the chain's last section, else after the last anim section, else before [roll], else at the end */
  function insertIndexFor(doc, a, v) {
    let at = -1; doc.sections.forEach((s, i) => { if (s.kind === 'anim' && s.a === a && s.v === v) at = i; });
    if (at >= 0) return at + 1;
    doc.sections.forEach((s, i) => { if (s.kind === 'anim') at = i; });
    if (at >= 0) return at + 1;
    const r = doc.sections.findIndex(s => s.kind === 'roll');
    return r >= 0 ? r : doc.sections.length;
  }
  function newSeqSection(doc, lines) {
    return { kind: 'sequence', heading: mk(doc, 'heading', { sect: 'sequence' }), items: lines.map(t => mkLine(doc, 'seq', t)).concat([mkBlank(doc)]) };
  }
  const DEFAULT_SEQ = ['        start 0x00', '        end'];

  /* ------------------------------------------------------------------------------------------------ texts: blank cameras and templates */
  const FRAME1 = 'frame1';
  const TEMPLATES = [
    { name: 'Push in on the target (framed from the caster-target line)', text: n => [
      '; CAMMY template: a push-in on the target, framed from frame1 (frame1 = the line from the caster to the target; offsets in 5000ths of its length: z -2500 is the caster, +2500 the target; up is -y).',
      'camera = ' + n, 'engine = ff8', 'select = 0.0', '', '[anim 0 variant 0]', 'snap', 'H 512 > 640', 'ease 2',
      'key 20  eye frame1 600 -900 -3500   target frame1 0 0 2500', 'key 1   eye frame1 300 -500 1200    target frame1 0 0 2500'] },
    { name: 'Orbit the target (a spline round it)', text: n => [
      '; CAMMY template: an orbit round the target: five keys are FF8\'s natural cubic spline (every key but the last needs one frame at least).',
      'camera = ' + n, 'engine = ff8', 'select = 0.0', '', '[anim 0 variant 0]', 'snap', 'ease 0',
      'key 12  eye target 3000 -1500 0     target target 0 -600 0', 'key 12  eye target 0 -1500 3000     target target 0 -600 0',
      'key 12  eye target -3000 -1500 0    target target 0 -600 0', 'key 12  eye target 0 -1500 -3000    target target 0 -600 0',
      'key 1   eye target 3000 -1500 0     target target 0 -600 0'] },
    { name: 'Sweep from the caster to the target, with zoom and roll', text: n => [
      '; CAMMY template: a sweep along the caster-target line: from behind the caster, looking at the middle, to beside the target, with a zoom (H) and a roll.',
      'camera = ' + n, 'engine = ff8', 'select = 0.0', '', '[anim 0 variant 0]', 'snap', 'H 512 > 768', 'roll 0 > 256', 'ease -2',
      'key 24  eye frame1 -1400 -1100 -3600   target frame1 0 -300 0', 'key 1   eye frame1 1400 -900 1800    target frame1 0 0 2500'] },
    { name: 'Hold the battle view, glide to a wide shot, blend back', text: n => [
      '; CAMMY template: keeps the battle\'s own view for 10 frames, glides to a wide shot of the target side, holds it, and blends back over the last 12 frames of the effect.',
      '; `group` turns half a turn when no party member is a target.',
      'camera = ' + n, 'engine = ff8', 'select = 0.0', 'blend = 12', '', '[anim 0 variant 0]',
      'key 10  eye camera 0 0 0   target focus 0 0 0', 'key 30  eye group 0 -2500 -6000   target group 0 -500 0'] },
    { name: 'Sequence skeleton (a program picks one of two chains)', text: n => [
      '; CAMMY template: a sequence camera. FF8\'s program rolls a dice (var1c: 0 or 1) and starts chain 0.0 or chain 0.1.',
      'camera = ' + n, 'engine = ff8', 'select = sequence', 'camera_mode = 0, 1', '', '[sequence]',
      '        acc = var1c            ; the dice, 0 or 1', '        jeq L_short            ; zero: the short shot', '        start 0x01', '        end',
      'L_short: start 0x00', '        end', '',
      '[anim 0 variant 0]', 'snap', 'ease 1', 'key 16  eye frame1 0 -800 -3000   target frame1 0 0 2500', 'key 1   eye frame1 0 -600 1000    target frame1 0 0 2500', '',
      '[anim 0 variant 1]', 'H 512 > 700', 'key 24  eye target 2000 -1200 0   target target 0 -300 0', 'key 1   eye target -2000 -1200 0  target target 0 -300 0'] }
  ];
  const BLANKS = {
    ff8: n => ['; CAMMY: a new FF8 camera. It holds the battle\'s own view (camera / focus) for 30 frames: change the key, or add more.',
      'camera = ' + n, 'engine = ff8', 'select = 0.0', '', '[anim 0 variant 0]', 'key 30  eye camera 0 0 0   target focus 0 0 0'],
    seq: n => ['; CAMMY: a new FF8 sequence camera. The program starts chain 0.0 and ends.',
      'camera = ' + n, 'engine = ff8', 'select = sequence', '', '[sequence]', '        start 0x00', '        end', '',
      '[anim 0 variant 0]', 'key 30  eye camera 0 0 0   target focus 0 0 0']
  };
  const toCRLF = lines => lines.join('\r\n') + '\r\n';
  function stemOf(fileName, number) {
    let s = String(fileName || '').toLowerCase();
    if (/\.txt$/.test(s)) { s = s.replace(/\.txt$/, ''); const m = /^(.*)_([0-9a-f]{1,4})$/.exec(s); if (m) s = m[1]; }   // a file name: the _<number> goes
    s = s.replace(/[^a-z0-9_]/g, '_');
    return s || 'camera_ff8';
  }
  function camFromText(text, fileName) {
    const p = F.parseFF8(text);
    return { engine: 'ff8', doc: p.doc, stem: stemOf(fileName), ui: { mode: 'run', effLen: 0, actLen: 0 } };
  }
  function newCamera(kind, number) {                              // kind: 'ff8' | 'seq' | template index
    const n = hex(number);
    const lines = typeof kind === 'number' ? TEMPLATES[kind].text(n) : BLANKS[kind](n);
    const cam = camFromText(toCRLF(lines), 'camera_ff8');
    return cam;
  }

  /* ------------------------------------------------------------------------------------------------ the analysis and the scene */
  function textOf(cam) { return F.toTextFF8(cam.doc); }
  function analyze(cam) {
    const text = textOf(cam), p = F.parseFF8(text);
    return { text, p, problem: p.problem, line: p.line, decoded: p.decoded, number: p.problem ? numberOf(cam.doc) : p.cam.number };
  }
  const unitScale = () => (UI.cur && !UI.cur.problem ? UI.cur.p.cam.unit_scale : 1000);
  function inputs() {
    const f = host.field(); f.ff8 = Object.assign({ bodyParty: 700, bodyEnemy: 900, pick: 'random', seed: 1, draws: '', ko: [0, 0, 0], status: [0, 0, 0], weak: [0, 0, 0], absent: [0, 0, 0] }, f.ff8 || {});
    return f.ff8;
  }
  function maskOf(w) {
    if (w.target === 'group') { let m = 0; w.actors.forEach((a, i) => { if (!a.hidden && a.side === w.groupSide && i < 10) m |= 1 << i; }); return m || (1 << w.attacker); }
    return 1 << Number(w.target);
  }
  function buildScene(number) {
    const w = host.world(), f = host.field(), inp = inputs();
    let present = 0; w.actors.forEach((a, i) => { if (!a.hidden && a.side === 'party' && i < 3 && !inp.absent[i]) present |= 1 << i; });
    const sc = F.makeScene({ number, present, caster: w.attacker, view: { eye: [f.presetPos.x, f.presetPos.y, f.presetPos.z], focus: [f.presetFocus.x, f.presetFocus.y, f.presetFocus.z] } });
    w.actors.forEach((a, i) => {
      if (a.hidden || i >= 10) return;
      const body = a.side === 'party' ? inp.bodyParty : inp.bodyEnemy, x = a.x, z = a.z;
      sc.actors[i].x = x; sc.actors[i].z = z; sc.actors[i].model = { bones: 64, point: 0, place: k => [x, -(((f.bones || {})[k]) || body), z] };
    });
    for (let i = 0; i < 3; i++) { sc.status[i] = (inp.ko[i] ? 1 : 0) | (inp.status[i] ? 2 : 0); sc.idle[i] = inp.weak[i] ? 1 : 0; }
    return { sc, mask: maskOf(w), caster: w.attacker };
  }
  const blankParsed = () => F.parseFF8(toCRLF(BLANKS.ff8('1')));
  let baseCache = null;
  function baseRt() {                                            // the place callback over the current scene (for Use view, drag and the handle)
    const b = buildScene(1), p = blankParsed();
    const rt = F.createRuntime(p.pool, p.cam, b.sc, {}); rt.begin(1, b.caster, b.mask, 0);
    baseCache = rt; return rt;
  }
  function draws(inp) { return String(inp.draws || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(n => !isNaN(n)); }
  function chainAloneDoc(doc, key) {
    const d = clone(doc); d.sections = d.sections.filter(s => s.kind !== 'sequence'); hset(d, 'select', key); hdel(d, 'camera_mode'); return d;
  }
  function longestChain(decoded) { let m = 0; if (decoded) for (const c of decoded.chains) m = Math.max(m, c.segments.reduce((s, x) => s + x.frames, 0)); return m; }
  function defaultLength(a, p) {
    const dec = a.decoded, c = p.cam;
    if (c.clock === 1) return Math.min(2400, longestChain(dec) + 20);
    return c.sequence ? Math.max(60, longestChain(dec) + 12) : Math.max(2, c.ff8_frames + c.blend + 1);
  }
  const gameFov = (base, H) => { const g = F.battleH(512, H); return Math.max(2, Math.min(150, 2 * Math.atan(Math.tan(base * Math.PI / 360) * 512 / g) * 180 / Math.PI)); };

  /* the frames of one cast: the sim the page shows (same shape as the FF7 sim: frames {pos, focus}, events, length) plus fov, up, where */
  function simulate(cam, a) {
    const f0 = host.field(), empty = { ff8: true, frames: [{ pos: { x: f0.presetPos.x, y: f0.presetPos.y, z: f0.presetPos.z }, focus: { x: f0.presetFocus.x, y: f0.presetFocus.y, z: f0.presetFocus.z }, fov: Number(f0.fov) || 32, up: null, shown: 0, chain: null, seg: -1, key: -1 }], events: [], starts: {}, length: 0, chains: {}, empty: true };
    if (!a || a.problem) return empty;
    let use = a, key = null;
    if (a.p.cam.sequence && cam.ui.mode === 'chain') {
      key = UI.chain || [...chainsOf(cam.doc).keys()][0];
      const d = chainAloneDoc(cam.doc, key), t = F.toTextFF8(d), p = F.parseFF8(t);
      if (p.problem) return Object.assign(empty, { note: 'This chain alone does not read: ' + p.problem + ' (line ' + p.line + ')' });
      use = { text: t, p, decoded: p.decoded };
    }
    const p = use.p, c = p.cam, inp = inputs(), f = host.field();
    const b = buildScene(c.number), action = c.clock === 1;
    const L0 = action ? (cam.ui.actLen || defaultLength(use, p)) : (cam.ui.effLen || defaultLength(use, p));
    const len = action ? L0 + 1 : L0;
    const rt = F.createRuntime(p.pool, c, b.sc, { pinMode: inp.pick === 'first' ? 0 : inp.pick === 'second' ? 1 : undefined, draws: draws(inp) });
    rt.battleStart(); rt.seed(Number(inp.seed) || 1); rt.begin(1, b.caster, b.mask, action ? 1 : 0);
    const frames = [], events = [], chainsStarted = {}, game = { pos: { x: f.presetPos.x, y: f.presetPos.y, z: f.presetPos.z }, focus: { x: f.presetFocus.x, y: f.presetFocus.y, z: f.presetFocus.z } };
    const segs = new Map(); (use.decoded.chains || []).forEach(ch => segs.set(chainKey(ch.a, ch.v), ch));
    let lastSeg = null;
    for (let fr = 0; fr < len; fr++) {
      const rec = fr < len - 1 ? rt.step(fr, len) : null;
      const out = { pos: game.pos, focus: game.focus, fov: Number(f.fov) || 32, up: null, shown: 0, chain: null, seg: -1, key: -1, roll: 0, h: 512 };
      if (rec && rec.wrote) {
        out.shown = 1; out.pos = { x: rec.eye[0], y: rec.eye[1], z: rec.eye[2] }; out.focus = { x: rec.look[0], y: rec.look[1], z: rec.look[2] };
        out.h = rec.h > 0 ? rec.h : 512; out.fov = gameFov(Number(f.fov) || 32, out.h);
        if (rec.armed) { out.roll = rec.roll; const r = F.rollUp(rec.eye, rec.look, rec.roll); if (r && r.up) out.up = [r.up[0], -r.up[1], r.up[2]]; }
        let ck = null;
        if (c.sequence) { if (rec.seq.chain >= 0) ck = chainKey(rec.seq.chain >> 3, rec.seq.chain & 7); } else ck = chainKey(c.anim, c.variant);
        out.chain = ck; out.seg = rec.seg;
        const ch = ck && segs.get(ck);
        if (ch && rec.seg >= 0 && rec.seg < ch.segments.length) {
          let at = 0; for (let i = 0; i < rec.seg; i++) at += ch.segments[i].frames;
          const n = fr - rec.origin - at, ks = ch.segments[rec.seg].key; let k = 0, acc = 0;
          for (; k < ks.length - 1; k++) { acc += ks[k].frames; if (n < acc) break; }
          out.key = k;
        }
        const here = ck + '/' + rec.seg; if (rec.seg >= 0 && here !== lastSeg) { lastSeg = here; if (ck) events.push({ frame: fr, text: (c.sequence ? ck + ' ' : '') + 'seg ' + (rec.seg + 1) }); }
      }
      frames.push(out);
    }
    for (const e of rt.events) {
      if (e.what === 'start' && e.chain !== undefined) { const ck = chainKey(e.chain >> 3, e.chain & 7); chainsStarted[ck] = true; events.push({ frame: e.frame, text: 'start ' + ck }); }
      else if (/^STOPPED/.test(e.what)) events.push({ frame: e.frame, text: e.what });
      else if (e.what === 'halted' || e.what === 'ended') events.push({ frame: e.frame, text: e.what });
      else events.push({ frame: e.frame, text: e.what });
    }
    if (!action && c.blend) events.push({ frame: Math.max(0, len - 1 - c.blend), text: 'blend back' });
    events.push({ frame: len - 1, text: action ? 'action over: battle view' : 'effect over: battle view' });
    events.sort((x, y) => x.frame - y.frame);
    return { ff8: true, frames, events, starts: {}, length: len - 1, chains: chainsStarted, note: key ? 'Preview: chain ' + key + ' alone.' : '', timeline: len, sequence: !!c.sequence };
  }

  /* "Chances": the camera over 4096 seeds, which chain the program starts first and how often (the current Battle inputs, a fresh battle each) */
  function chances(cam, a) {
    if (!a || a.problem || !a.p.cam.sequence) return null;
    const p = a.p, c = p.cam, inp = inputs(), b = buildScene(c.number), counts = new Map(), N = 4096;
    for (let seed = 1; seed <= N; seed++) {
      const rt = F.createRuntime(p.pool, c, b.sc, { pinMode: inp.pick === 'first' ? 0 : inp.pick === 'second' ? 1 : undefined });
      rt.battleStart(); rt.seed(seed); rt.begin(1, b.caster, b.mask, c.clock === 1 ? 1 : 0);
      let got = 'no chain';
      for (let fr = 0; fr < 40; fr++) {
        rt.step(fr, 400);
        const st = rt.events.find(e => e.what === 'start' && e.chain !== undefined);
        if (st) { got = chainKey(st.chain >> 3, st.chain & 7); break; }
        if (rt.events.some(e => /^(STOPPED|halted|ended)/.test(e.what))) break;
      }
      counts.set(got, (counts.get(got) || 0) + 1);
    }
    return { N, rows: [...counts.entries()].sort((x, y) => y[1] - x[1]) };
  }

  /* ------------------------------------------------------------------------------------------------ small DOM helpers */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e[k] = v; else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    return e;
  }
  function numInput(value, key, set, o) {
    o = o || {};
    const i = h('input', { type: 'number', value: String(value), 'data-key': key, title: o.title || '' });
    if (o.min !== undefined) i.min = o.min; if (o.max !== undefined) i.max = o.max; if (o.width) i.style.width = o.width;
    i.onchange = () => { const v = Math.round(Number(i.value)); if (i.value === '' || isNaN(v)) return; setTimeout(() => set(v), 0); };
    return i;
  }
  const labelled = (text, input, title) => h('label', { title: title || '' }, text, input);
  function button(text, title, fn, cls) { const b = h('button', { title: title || '', class: cls || '' }, text); b.onclick = e => { e.stopPropagation(); fn(); }; return b; }

  /* ------------------------------------------------------------------------------------------------ edits */
  function edit(fn, o) {                                         // o.keep: keep the sequence box as it is; o.structure: indices change (drops the selection)
    o = o || {};
    host.remember(); fn(host.cam().doc);
    if (o.structure) { UI.sel = null; host.setSelected(null); }
    host.change({ keepSeq: !!o.keep });
  }
  const cam = () => host.cam();
  const doc = () => host.cam().doc;
  const REF_CHOICES = [
    ['world', 'world: the battle\'s own axes, from the origin'], ['camera', 'camera: the game view\'s eye (no offset)'], ['focus', 'focus: the game view\'s point (no offset)'],
    ['frame0', 'frame0: caster-target line, from the caster\'s floor place'], ['frame1', 'frame1: caster-target line from the caster\'s body, 5000ths of its length'],
    ['frame2', 'frame2: like frame1'], ['frame3', 'frame3: like frame1'], ['frame4', 'frame4: like frame1'], ['frame0.home', 'frame0.home: frame0 from the home spot'],
    ['home', 'home: the caster\'s home spot'], ['target', 'target: the target\'s floor place'], ['target.bone', 'target.bone N: a point of the target\'s model'],
    ['caster', 'caster: the caster\'s floor place'], ['caster.bone', 'caster.bone N: a point of the caster\'s model'], ['group', 'group: the middle of the targets'], ['effect', 'effect: where the effect plays']];
  function refKey(p) {
    if (p.refText && p.refText[0] === '#') return '#';
    switch (p.ref) {
      case REF.WORLD: return 'world'; case REF.CAMERA: return 'camera'; case REF.FOCUS: return 'focus'; case REF.GROUP: return 'group'; case REF.EFFECT: return 'effect';
      case REF.HOME: return 'home'; case REF.FRAME_HOME: return 'frame0.home'; case REF.FRAME: return 'frame' + p.bone;
      case REF.TARGET: return p.bone === PLACE ? 'target' : 'target.bone'; case REF.CASTER: return p.bone === PLACE ? 'caster' : 'caster.bone';
    }
    return 'world';
  }
  function setRefKey(p, k) {
    delete p.refText;
    const map = { world: [REF.WORLD, PLACE], camera: [REF.CAMERA, PLACE], focus: [REF.FOCUS, PLACE], group: [REF.GROUP, PLACE], effect: [REF.EFFECT, PLACE], home: [REF.HOME, PLACE], 'frame0.home': [REF.FRAME_HOME, 0],
      target: [REF.TARGET, PLACE], caster: [REF.CASTER, PLACE], 'target.bone': [REF.TARGET, 0], 'caster.bone': [REF.CASTER, 0] };
    if (/^frame[0-4]$/.test(k)) { p.ref = REF.FRAME; p.bone = Number(k[5]); } else { p.ref = map[k][0]; p.bone = map[k][1]; }
  }
  const noOffset = p => p.ref === REF.CAMERA || p.ref === REF.FOCUS;
  const secLabel = (s) => (s.kind === 'anim' ? 'chain ' + chainKey(s.a, s.v) : '[' + s.kind + ']');

  /* ------------------------------------------------------------------------------------------------ rendering: the pane */
  function renderHead(box) {
    const d = doc(), c = cam(), A = UI.cur, seqMode = isSequence(d), action = (hget(d, 'clock') || '').trim().toLowerCase() === 'action';
    box.innerHTML = '';
    const g = h('div', { class: 'grid2' });
    const row = (name, input, title) => { g.appendChild(h('span', { text: name, title: title || '' })); g.appendChild(input); };
    const num = hget(d, 'camera');
    const nIn = h('input', { type: 'text', size: '5', value: num === null ? '' : num.trim(), 'data-key': 'h:camera', title: 'Hex, 1 to 1fff (190 and up is SpellExt\'s range)' });
    nIn.onchange = () => { const v = nIn.value.trim(); edit(dd => hset(dd, 'camera', v), { keep: true }); };
    row('Camera number', nIn, 'The camera = line (hex)');
    const stem = h('input', { type: 'text', size: '18', value: c.stem, 'data-key': 'h:stem', title: 'The file is named <name>_<number>.txt (a-z 0-9 _; the whole name 60 characters at most: SpellExt skips a longer one without a message)' });
    stem.onchange = () => { c.stem = stemOf(stem.value); host.change({ keep: true }); };
    row('File name', h('span', {}, stem, h('span', { class: 'help', id: 'ff8-fname', text: '' })));
    const sel = h('select', { 'data-key': 'h:select' });
    const chains = chainsOf(d);
    const cur = selectValue(d);
    sel.add(new Option('sequence (FF8\'s program picks the chains)', 'sequence', false, seqMode));
    const keys = [...chains.keys()]; if (!keys.length) keys.push('0.0');
    keys.forEach(k => sel.add(new Option('play chain ' + k, k, false, k === cur.replace(/\s+/g, ''))));
    if (!seqMode && !keys.includes(cur.replace(/\s+/g, ''))) sel.add(new Option(cur || '(not set)', cur, true, true));
    sel.onchange = () => {
      const v = sel.value;
      edit(dd => {
        if (v === 'sequence') { hset(dd, 'select', 'sequence'); if (!seqSection(dd)) dd.sections.unshift(newSeqSection(dd, DEFAULT_SEQ)); if (!hget(dd, 'camera_mode')) hset(dd, 'camera_mode', '0, 1'); }
        else { hset(dd, 'select', v); hdel(dd, 'camera_mode'); const s = seqSection(dd); if (s) dd.sections.splice(dd.sections.indexOf(s), 1); }
      }, { structure: true });
    };
    row('select', sel, 'Which chain plays, or: a program chooses');
    const us = h('input', { type: 'text', size: '6', value: hget(d, 'unit_scale') === null ? '1.0' : hget(d, 'unit_scale').trim(), 'data-key': 'h:unit_scale', title: 'FF8 units to FF7 units, 0.001 to 16 with up to 3 decimals. Not applied to frame1-4 offsets.' });
    us.onchange = () => edit(dd => hset(dd, 'unit_scale', us.value.trim()), { keep: true });
    row('unit_scale', us, 'The size of FF8\'s units in FF7\'s arena (unconfirmed in the game)');
    const zoom = h('select', { 'data-key': 'h:zoom' }); const zv = (hget(d, 'zoom') || 'fov').trim().toLowerCase();
    [['fov', 'fov: H sets the field of view'], ['dolly', 'dolly: H moves the camera'], ['none', 'none: H is ignored']].forEach(([v, t]) => zoom.add(new Option(t, v, false, v === zv)));
    zoom.onchange = () => edit(dd => { if (zoom.value === 'fov' && hget(dd, 'zoom') === null) return; hset(dd, 'zoom', zoom.value); }, { keep: true });
    row('zoom', zoom);
    const bl = numInput(hget(d, 'blend') === null ? 0 : Number(hget(d, 'blend')), 'h:blend', v => edit(dd => { if (v > 0) hset(dd, 'blend', v); else hdel(dd, 'blend'); }, { keep: true }), { min: 0, max: 255, title: '0 = a cut; 1-255: the camera blends back to the battle view over the effect\'s last N frames' });
    if (action) bl.disabled = true;
    row('blend', bl, 'Blend back over the effect\'s last N frames (not with clock = action)');
    const ck = h('select', { 'data-key': 'h:clock' });
    [['effect', 'effect: frame 0 is the effect\'s first'], ['action', 'action: frame 0 is the action\'s first (up to 2400 frames)']].forEach(([v, t]) => ck.add(new Option(t, v, false, v === (action ? 'action' : 'effect'))));
    ck.onchange = () => edit(dd => { if (ck.value === 'effect') hdel(dd, 'clock'); else { hset(dd, 'clock', 'action'); hdel(dd, 'blend'); } }, { structure: false, keep: true });
    row('clock', ck);
    if (seqMode) {
      const cm = h('input', { type: 'text', size: '8', value: (hget(d, 'camera_mode') || '0, 1').trim(), 'data-key': 'h:camera_mode', title: 'The two bytes var00 starts with; the cast picks one by a dice (FF8\'s camera_mode)' });
      cm.onchange = () => edit(dd => hset(dd, 'camera_mode', cm.value.trim()), { keep: true });
      row('camera_mode', cm);
    }
    const el = numInput(action ? (c.ui.actLen || 0) : (c.ui.effLen || 0), 'h:len', v => { if (action) c.ui.actLen = Math.min(2400, Math.max(0, v)); else c.ui.effLen = Math.min(2400, Math.max(0, v)); host.change({ keep: true }); }, { min: 0, max: 2400, title: 'Preview only, not written. 0 = automatic' });
    row(action ? 'action frames' : 'effect length', h('span', {}, el, h('span', { class: 'help', text: ' preview only; 0 = automatic (' + (A && !A.problem ? defaultLength(A, A.p) : '?') + ')' })));
    if (seqMode) {
      const mode = h('select', { 'data-key': 'h:mode' }); [['run', 'run the sequence (as in a cast)'], ['chain', 'this chain alone (as select = A.V would play it)']].forEach(([v, t]) => mode.add(new Option(t, v, false, c.ui.mode === v)));
      mode.onchange = () => { c.ui.mode = mode.value; host.change({ keep: true }); };
      row('preview', mode);
    }
    box.appendChild(g);
    const fn = $('ff8-fname'); if (fn) fn.textContent = ' _' + (A && A.number !== null && A.number !== undefined ? hex(A.number) : '????') + '.txt';
  }

  function segTotals(sec) {
    let frames = 0, keys = 0; for (const { it } of keyItems(sec)) { frames += Number(it.frames) || 0; keys++; }
    return { frames, keys };
  }
  function renderPointRow(secI, itemI, it, which) {
    const p = it[which], sec = doc().sections[secI], name = which === 'eye' ? 'eye' : 'target';
    const row = h('div', { class: 'pt' });
    const sel = h('select', { class: 'ref', title: 'What the offset is measured from' });
    const rk = refKey(p);
    REF_CHOICES.forEach(([v, t]) => sel.add(new Option(v === 'target.bone' ? 'target.bone N' : v === 'caster.bone' ? 'caster.bone N' : v, v, false, v === rk)));
    if (rk === '#') sel.add(new Option(p.refText + ' (as written)', '#', true, true));
    sel.title = (REF_CHOICES.find(c => c[0] === rk) || ['', 'a #hhhh reference word, kept as written'])[1];
    sel.onchange = () => { if (sel.value === '#') return; edit(dd => { const q = dd.sections[secI].items[itemI][which]; setRefKey(q, sel.value); dd.sections[secI].items[itemI].dirty = true; }, { keep: true }); };
    row.append(h('span', { class: 'ptname', text: name }), sel);
    if (rk === 'target.bone' || rk === 'caster.bone') row.appendChild(numInput(p.bone, 'k:' + secI + ':' + itemI + ':' + which + ':b', v => edit(dd => { const it2 = dd.sections[secI].items[itemI]; it2[which].bone = Math.max(0, Math.min(63, v)); delete it2[which].refText; it2.dirty = true; }, { keep: true }), { min: 0, max: 63, width: '52px', title: 'bone 0-63 of the model (CAMMY places every bone at the body height)' }));
    ['x', 'y', 'z'].forEach((a, ai) => row.appendChild(labelled(a, numInput(p.at[ai], 'k:' + secI + ':' + itemI + ':' + which + ':' + a, v => edit(dd => { const it2 = dd.sections[secI].items[itemI]; it2[which].at[ai] = Math.max(-32768, Math.min(32767, v)); it2.dirty = true; }, { keep: true }), { min: -32768, max: 32767 }))));
    if (noOffset(p)) row.appendChild(h('span', { class: 'note', text: 'camera / focus: the offset is ignored (FF8 0xf3 / 0xf4)' }));
    else if (p.ref === REF.FRAME && p.bone >= 1) row.appendChild(h('span', { class: 'note', text: 'offsets in 5000ths of the caster-target distance; unit_scale not applied' }));
    const isSel = UI.sel && UI.sel.sec === secI && UI.sel.item === itemI && UI.sel.which === which;
    const b = button('Use view', which === 'eye' ? 'Put this key\'s eye where the 3D view\'s camera stands' : 'Put this key\'s target on the point the 3D view orbits', () => UI.useView(secI, itemI, which));
    row.appendChild(b);
    if (!noOffset(p)) row.appendChild(h('span', { class: 'drag', text: isSel ? '✥ drag the white ball' : '✥ draggable', title: 'Click this key, then drag the white ball in the 3D view' }));
    return row;
  }
  function renderCards(box, addBox) {
    const d = doc(), c = cam(), A = UI.cur, chains = chainsOf(d);
    box.innerHTML = ''; addBox.innerHTML = '';
    const seqMode = isSequence(d), play = selectValue(d).replace(/\s+/g, '');
    if (!UI.chain || !chains.has(UI.chain)) UI.chain = chains.size ? [...chains.keys()][0] : null;
    // chips
    const chips = h('div', { class: 'bar chips' });
    for (const [k, ch] of chains) {
      let frames = 0; ch.idx.forEach(i => { frames += segTotals(d.sections[i]).frames; });
      const empty = ch.idx.length === 1 && d.sections[ch.idx[0]].items.some(it => it.kind === 'empty');
      const started = UI.simInfo && UI.simInfo.chains && UI.simInfo.chains[k];
      const b = h('button', { class: 'chip' + (k === UI.chain ? ' on' : '') + (empty ? ' dim' : ''), title: (!seqMode ? (k === play ? 'the chain that plays (select)' : 'not played: select = ' + play + ' (the DLL reads it for mistakes only)') : (started ? 'started in the preview' : 'a program may start it')) },
        k + (empty ? ' empty' : ' · ' + ch.idx.length + ' seg · ' + frames + 'f') + (!seqMode && k === play ? ' ▶' : '') + (seqMode && started ? ' ●' : ''));
      b.onclick = () => { UI.chain = k; host.change({ keep: true }); };
      chips.appendChild(b);
    }
    chips.appendChild(button('+ chain', 'Add a chain with the next free A.V', () => { const f = freeChain(d); if (!f) return host.say('All 16 x 8 chains exist.', true); edit(dd => { dd.sections.splice(insertIndexFor(dd, f.a, f.v), 0, newSection(dd, f.a, f.v, [holdKey(dd)])); UI.chain = chainKey(f.a, f.v); }, { structure: true }); }));
    if (UI.chain) chips.appendChild(button('remove chain', 'Delete this chain\'s segments', () => { if (!confirm('Remove chain ' + UI.chain + ' and its segments? (Ctrl+Z undoes it.)')) return; const [a, v] = UI.chain.split('.').map(Number); edit(dd => { dd.sections = dd.sections.filter(s => !(s.kind === 'anim' && s.a === a && s.v === v)); UI.chain = null; }, { structure: true }); }));
    box.appendChild(chips);
    if (!seqMode && chains.size > 1) box.appendChild(h('div', { class: 'help', text: 'select = ' + play + ': only that chain plays; the DLL reads the others for mistakes only.' }));
    if (!UI.chain) { box.appendChild(h('div', { class: 'help', text: 'No chain yet.' })); return; }
    const ch = chains.get(UI.chain);
    ch.idx.forEach((si, n) => {
      const s = d.sections[si], tot = segTotals(s), empty = s.items.some(it => it.kind === 'empty');
      const card = h('div', { class: 'seg', 'data-seg': si, 'data-n': n });
      const head = h('div', { class: 'seghead' });
      head.appendChild(h('b', { text: 'Segment ' + (n + 1) + ' of ' + UI.chain }));
      head.appendChild(h('span', { class: 'help', text: empty ? 'empty chain (no camera: the battle\'s view)' : tot.frames + ' frames (limit 2047), ' + tot.keys + ' keys (limit 32)' }));
      const tools = h('span', { class: 'tools' });
      const mv = dir => edit(dd => { const j = ch.idx[n + dir]; if (j === undefined) return; const t = dd.sections[si]; dd.sections[si] = dd.sections[j]; dd.sections[j] = t; }, { structure: true });
      tools.append(button('↑', 'Move up', () => mv(-1)), button('↓', 'Move down', () => mv(1)),
        button('+', 'Insert a copy below', () => edit(dd => { const cp = clone(dd.sections[si]); dd.sections.splice(si + 1, 0, cp); }, { structure: true })),
        button('✕', 'Delete this segment', () => edit(dd => { dd.sections.splice(si, 1); }, { structure: true })));
      head.appendChild(tools); card.appendChild(head);
      if (empty) {
        card.appendChild(button('Give it a key', 'Replace `empty` by a segment that holds the battle view', () => edit(dd => { const q = dd.sections[si]; q.items = q.items.filter(it => it.kind !== 'empty'); q.items.unshift(holdKey(dd)); }, { structure: true })));
      } else {
        const opts = h('div', { class: 'segopts' });
        const snap = h('input', { type: 'checkbox', checked: !!itemOf(s, 'snap'), title: 'snap: every key is resolved once, at the segment\'s start' });
        snap.onchange = () => edit(dd => setSegItem(dd, dd.sections[si], 'snap', snap.checked ? {} : null), { keep: true });
        opts.appendChild(h('label', {}, snap, 'snap'));
        const ez = itemOf(s, 'ease');
        opts.appendChild(labelled('ease', numInput(ez ? ez.n : 0, 'e:' + si, v => edit(dd => setSegItem(dd, dd.sections[si], 'ease', v ? { n: Math.max(-16, Math.min(15, v)) } : null), { keep: true }), { min: -16, max: 15, width: '56px', title: '0 straight; below 0 easing in; above 0 easing out; 15 = FF8\'s "save the base"' })));
        const pair = (kind, label, lo, hi, title, hold) => {
          const it = itemOf(s, kind), on = h('input', { type: 'checkbox', checked: !!it, title });
          const set = (a, b) => edit(dd => setSegItem(dd, dd.sections[si], kind, { a, b }), { keep: true });
          on.onchange = () => edit(dd => setSegItem(dd, dd.sections[si], kind, on.checked ? { a: kind === 'H' ? 512 : 0, b: null } : null), { keep: true });
          const w = h('span', { class: 'pair' }, h('label', {}, on, label));
          if (it) { w.appendChild(numInput(it.a, kind + ':a:' + si, v => set(Math.max(lo, Math.min(hi, v)), it.b === undefined ? null : it.b), { min: lo, max: hi, width: '66px' })); w.appendChild(h('span', { text: '>' }));
            const bI = numInput(it.b === null || it.b === undefined ? '' : it.b, kind + ':b:' + si, v => set(it.a, Math.max(lo, Math.min(hi, v))), { min: lo, max: hi, width: '66px', title: 'empty = one value for the whole segment' }); if (it.b === null || it.b === undefined) bI.value = '';
            bI.onchange = () => { const v = bI.value === '' ? null : Math.round(Number(bI.value)); setTimeout(() => set(it.a, v === null ? null : Math.max(lo, Math.min(hi, v))), 0); }; w.appendChild(bI); }
          else w.appendChild(h('span', { class: 'help', text: hold }));
          return w;
        };
        opts.appendChild(pair('H', 'H', 1, 4096, 'H: the zoom (512 = the battle\'s own); a > b over the segment', 'inherit'));
        opts.appendChild(pair('roll', 'roll', -32768, 32767, 'roll: 4096 = a full turn; a > b over the segment', 'hold'));
        const mvc = h('input', { type: 'text', size: '4', value: UI.chain, title: 'Move this segment to another chain A.V', 'data-key': 'mv:' + si });
        mvc.onchange = () => { const m = /^\s*(\d+)\s*\.\s*(\d+)\s*$/.exec(mvc.value); if (!m || +m[1] > 15 || +m[2] > 7) { host.say('A chain is A.V: A 0-15, V 0-7.', true); mvc.value = UI.chain; return; }
          edit(dd => { const q = dd.sections.splice(si, 1)[0]; q.a = +m[1]; q.v = +m[2]; q.heading.a = q.a; q.heading.v = q.v; q.heading.dirty = true; dd.sections.splice(insertIndexFor(dd, q.a, q.v), 0, q); UI.chain = chainKey(q.a, q.v); }, { structure: true }); };
        opts.appendChild(labelled('chain', mvc));
        card.appendChild(opts);
        keyItems(s).forEach(({ it, j }, ki) => {
          const row = h('div', { class: 'row keyrow' + (UI.sel && UI.sel.sec === si && UI.sel.item === j ? ' sel' : ''), 'data-seg': si, 'data-key': ki, 'data-item': j });
          row.appendChild(h('span', { class: 'at', text: 'key ' + (ki + 1) }));
          row.appendChild(labelled('frames', numInput(it.frames, 'k:' + si + ':' + j + ':f', v => edit(dd => { const q = dd.sections[si].items[j]; q.frames = Math.max(0, Math.min(600, v)); q.dirty = true; }, { keep: true }), { min: 0, max: 600, width: '60px', title: 'Frames to the next key (0-600). 3+ keys: every key but the last needs 1 at least' })));
          const kt = h('div', { class: 'tools' });
          const swap = dir => edit(dd => { const ks = keyItems(dd.sections[si]); const a = ks[ki], b = ks[ki + dir]; if (!b) return; const arr = dd.sections[si].items; const t = arr[a.j]; arr[a.j] = arr[b.j]; arr[b.j] = t; }, { structure: true });
          kt.append(button('↑', 'Move up', () => swap(-1)), button('↓', 'Move down', () => swap(1)),
            button('+', 'Insert a copy below', () => edit(dd => { const q = clone(dd.sections[si].items[j]); q.dirty = true; dd.sections[si].items.splice(j + 1, 0, q); }, { structure: true })),
            button('✕', 'Delete', () => edit(dd => { dd.sections[si].items.splice(j, 1); }, { structure: true })));
          row.appendChild(kt);
          row.appendChild(renderPointRow(si, j, it, 'eye')); row.appendChild(renderPointRow(si, j, it, 'target'));
          if (A && !A.problem && ki < tot.keys - 1 && tot.keys >= 3 && !Number(it.frames)) row.appendChild(h('div', { class: 'note bad', text: '3+ keys: every key but the last needs 1 frame at least' }));
          row.onclick = e => { if (e.target.closest('input, select, button, textarea')) return; UI.select(si, j, UI.sel && UI.sel.sec === si && UI.sel.item === j && UI.sel.which === 'eye' ? 'target' : 'eye', true); };
          card.appendChild(row);
        });
        card.appendChild(button('+ key', 'Add a key at the end of this segment', () => edit(dd => { const q = dd.sections[si], ks = keyItems(q), last = ks.length ? ks[ks.length - 1].it : null, add = last ? newKey(dd, 1, clone(last.eye), clone(last.target)) : holdKey(dd);
          if (last) { last.dirty = true; if (!Number(last.frames)) last.frames = 12; add.frames = 1; }
          const at = ks.length ? ks[ks.length - 1].j + 1 : 0; q.items.splice(at, 0, add); }, { structure: true })));
      }
      s.items.filter(it => it.kind === 'raw').slice(0, 3).forEach(it => card.appendChild(h('div', { class: 'note bad', text: 'unread line: ' + it.raw })));
      box.appendChild(card);
    });
    addBox.appendChild(button('+ Segment', 'Add a segment to this chain', () => edit(dd => { const [a, v] = UI.chain.split('.').map(Number); dd.sections.splice(insertIndexFor(dd, a, v), 0, newSection(dd, a, v, [holdKey(dd)])); }, { structure: true })));
    const rollSec = d.sections.find(s => s.kind === 'roll');
    if (rollSec) addBox.appendChild(h('span', { class: 'help', text: 'A [roll] section (the arena roll, ' + rollSec.items.filter(i => i.kind === 'rollline').length + ' lines) is read and kept; it turns the arena, not the camera, and is not previewed.' }));
  }

  function renderSeq(box) {
    if (UI.seqDead) UI.seqDead();                            // the box being replaced never writes again (a browser may fire blur on it while removing it)
    const d = doc(), A = UI.cur, sec = seqSection(d);
    box.innerHTML = '';
    if (!sec) { box.appendChild(h('div', { class: 'help', text: 'select = ' + (selectValue(d) || '?') + ': one chain plays, no program. Choose "sequence" in select to add one.' })); return; }
    const curText = () => { const s2 = seqSection(doc()); return s2 ? s2.items.map(it => it.raw.replace(/\r$/, '')).join('\n') : ''; };
    UI.seqShown = sec;                                       // the section this box shows: render() keeps the box only while it is still the document's own
    const wrap = h('div', { class: 'seqwrap' });
    const gutter = h('pre', { class: 'seqgutter', id: 'ff8-gutter' });
    const ta = h('textarea', { id: 'ff8-seq-text', class: 'seqtext', spellcheck: 'false', wrap: 'off' }); ta.value = curText();
    const gutterText = () => {
      const A2 = UI.cur, d2 = doc(), s2 = seqSection(d2); if (!s2) return '';
      const first = lineMap(d2).get(s2.items[0] || s2.heading) || 1;
      const rows = A2 && !A2.problem && A2.p.cam.seq_rows ? A2.p.cam.seq_rows : [], byLine = new Map(rows.map(r => [r.line, r]));
      const lines = ta.value.split('\n'), out = [];
      lines.forEach((l, i) => { const ln = first + i; const r = byLine.get(ln); let g = '';
        if (r && ta.value === curText()) { g = hex4(r.at) + ' '; for (let k = 0; k < r.size; k++) g += ('0' + A2.p.pool.bytes[A2.p.cam.seq_at + r.at + k].toString(16)).slice(-2) + ' '; }
        if (A2 && A2.problem && A2.line === ln) g = '! ' + g; out.push(g); });
      return out.join('\n');
    };
    UI.gutterUpdate = () => { gutter.textContent = gutterText(); };
    gutter.textContent = gutterText();
    ta.onscroll = () => { gutter.scrollTop = ta.scrollTop; };
    let timer = null, dead = false;
    UI.seqDead = () => { dead = true; clearTimeout(timer); timer = null; };
    const commit = () => { clearTimeout(timer); timer = null;
      if (dead || !ta.isConnected || ta.value === curText()) return;   // a box that was replaced never writes
      const t = ta.value;
      edit(dd => { const s2 = seqSection(dd); if (!s2) return; s2.items = t.split('\n').map(l => { const tl = l.replace(/\r$/, ''); return mkLine(dd, !tl.trim() ? 'blank' : /^\s*;/.test(tl) ? 'comment' : 'seq', tl); }); }, { keep: true });
    };
    ta.oninput = () => { gutter.textContent = gutterText(); clearTimeout(timer); timer = setTimeout(commit, 900); };
    ta.onblur = commit; UI.flushSeq = commit;
    wrap.append(gutter, ta); box.appendChild(wrap);
    const info = h('div', { class: 'help', id: 'ff8-seq-info' });
    box.appendChild(info);
    const ins = h('div', { class: 'bar' });
    const add = (label, snippet, title) => ins.appendChild(button(label, title || '', () => { const c0 = ta.value.replace(/\s+$/, ''); ta.value = c0 + '\n' + snippet + '\n'; gutter.textContent = gutterText(); commit(); }));
    const cur = UI.chain || '0.0', [ca, cv] = cur.split('.').map(Number), arg = '0x' + ('0' + (ca * 16 + cv).toString(16)).slice(-2);
    add('start A.V', '        start ' + arg, 'Start the chain shown (start 0xAV: the chain A.V)');
    add('wait', '        wait', 'Yield until the next frame'); add('blend N', '        blend 12', 'Blend back to the battle view over N frames');
    add('stop', '        stop', 'Stop all chains'); add('end', '        end', 'End the program (the started chains go on)');
    add('if var jump', '        acc = var1c            ; the dice\n        jeq L_zero\n        start 0x01\n        end\nL_zero: start 0x00\n        end', 'A dice and two chains (the template\'s program)');
    box.appendChild(ins);
    box.appendChild(h('div', { class: 'help', text: 'FF8\'s camera program as text (the grey column is the assembled bytes). Variables are hex: var1c is the dice 0-1, var13 the party members alive, var18 the caster, var19 the target, var1a how many targets. Edits apply after a pause or when you leave the box.' }));
  }
  function renderSeqProblem() {
    const A = UI.cur, info = $('ff8-seq-info'); if (!info) return;
    const g = $('ff8-gutter'); const d = doc(), sec = seqSection(d);
    if (!A || !A.problem || !sec) { info.className = 'help'; info.textContent = sec ? (A && A.p.cam.seq_length ? A.p.cam.seq_length + ' bytes assembled.' : '') : ''; return; }
    const it = itemAtLine(d, A.line);
    if (it && sec.items.includes(it)) { info.className = 'problems'; info.textContent = '⚠ line ' + A.line + ': ' + A.problem; } else { info.className = 'help'; info.textContent = ''; }
  }

  const NOTES = [
    ['Read from the code, not seen in the game', ['unit_scale: the size of FF8\'s units in FF7\'s arena.', 'Which way a positive roll turns the picture, and whether the zoom (H) looks like FF8\'s.', 'Where FF7\'s point 0 sits against FF8\'s points (target.bone, caster.bone).', 'clock = action, home and frame0.home.', 'The 53 converted spell cameras, and the sequence except Fire\'s far wide shot.']],
    ['Seen in the game (the user\'s tests)', ['Stage 1 (camera 199) and stage 2 (19a and 19b: "it looks good", 2026-10-19; which of zoom, roll direction or blend was judged is not recorded).', 'Stage 3: only Fire\'s far wide shot (19c).']],
    ['CAMMY\'s estimates', ['Bone and body-point heights (Battlefield tab: body heights), where the home spot is (the actor\'s place), the battle view (the Battlefield preset), and the effect\'s length.']],
    ['When a camera plays', ['Only under a SpellExt native effect (frame 0 = the effect\'s first) or with clock = action. Never under the Config menu\'s fixed camera. Target selection shows the battle view while the camera runs underneath.']]
  ];
  function renderNotes(box) {
    box.innerHTML = '';
    const det = h('details', { class: 'notes' }, h('summary', { text: 'What is confirmed in the game, and what is only estimated' }));
    for (const [t, items] of NOTES) det.appendChild(h('div', {}, h('b', { text: t }), h('ul', {}, items.map(x => h('li', { text: x })))));
    box.appendChild(det);
  }

  function render(o) {
    o = o || {};
    const root0 = $('ff8-pane'); if (!root0) return;
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    if (!root0.firstChild) {
      root0.append(h('div', { class: 'help', id: 'ff8-help', html: 'An FF8-engine camera (<code>engine = ff8</code>): keys that stand and look at places measured from the caster, the target or the battle view; the DLL plays them. Click a key and drag the white ball, or fly the 3D view and press <b>Use view</b>. Ctrl+Z / Ctrl+Y undo and redo.' }),
        h('div', { class: 'bar', id: 'ff8-bar' }), h('div', { class: 'problems', id: 'ff8-problems' }), h('h3', { text: 'Header' }), h('div', { id: 'ff8-head' }), h('h3', { text: 'Chains and segments' }), h('div', { id: 'ff8-cards' }), h('div', { class: 'bar', id: 'ff8-add' }),
        h('h3', { id: 'ff8-seq-h', text: 'Sequence program' }), h('div', { id: 'ff8-seq' }), h('div', { id: 'ff8-notes' }), h('h3', { text: 'Folder check' }), h('div', { id: 'ff8-folder' }));
      renderNotes($('ff8-notes')); renderFolder($('ff8-folder')); renderBar($('ff8-bar'));
    }
    renderHead($('ff8-head'));
    renderCards($('ff8-cards'), $('ff8-add'));
    const boxOK = o.keepSeq && !!seqSection(doc()) === !!$('ff8-seq-text') && seqSection(doc()) === UI.seqShown;   // a box bound to a section the document no longer has (resync, undo) is rebuilt: text and document cannot drift
    if (!boxOK) { const t0 = $('ff8-seq-text'), was = t0 && document.activeElement === t0 ? [t0.selectionStart, t0.selectionEnd] : null; renderSeq($('ff8-seq')); const t1 = $('ff8-seq-text'); if (was && t1) { t1.focus(); try { t1.setSelectionRange(Math.min(was[0], t1.value.length), Math.min(was[1], t1.value.length)); } catch (e) {} } } else if (UI.gutterUpdate) UI.gutterUpdate();
    const A = UI.cur, pb = $('ff8-problems');
    pb.innerHTML = ''; pb.className = A && A.problem ? 'problems' : 'help';
    if (A && A.problem) { pb.innerHTML = '&#9888; The DLL would refuse this camera at line ' + A.line + ': ' + esc(A.problem); const it = itemAtLine(doc(), A.line); if (it) pb.innerHTML += '<br><code>' + esc(it.raw.replace(/\r$/, '').slice(0, 120)) + '</code>'; }
    else if (A) pb.innerHTML = '<span style="color:var(--foc)">&#10003; The DLL\'s reader accepts this camera</span> (' + A.decoded.ff8_count + ' segment' + (A.decoded.ff8_count === 1 ? '' : 's') + (A.p.cam.sequence ? ', program ' + A.p.cam.seq_length + ' bytes' : '') + ').';
    renderSeqProblem();
    if (focused) { const el = document.querySelector('#ff8-pane [data-key="' + focused + '"]'); if (el && el.focus) { el.focus(); if (el.select && el.type !== 'checkbox') el.select(); } }
  }
  function renderBar(box) {
    box.innerHTML = '';
    const t = h('select', { id: 'ff8-template' }); t.add(new Option('Start from an FF8 template...', ''));
    TEMPLATES.forEach((x, i) => t.add(new Option(x.name, String(i))));
    t.onchange = () => { const i = t.value; t.value = ''; if (i === '') return; if (!confirm('Replace this camera with the template "' + TEMPLATES[+i].name + '"? It keeps the number and the name. (Ctrl+Z undoes it.)')) return; UI.applyTemplate(+i); };
    box.appendChild(t);
  }

  /* ------------------------------------------------------------------------------------------------ folder check */
  function readFolderNumbers() { try { const v = localStorage.getItem('cammy.ff8folder'); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function nextFreeNumber() { const f = readFolderNumbers(); if (f && f.numbers && f.numbers.length) { const top = Math.max(0x18f, ...f.numbers) + 1; if (top <= 0x1fff) return top; for (let n = 0x190; n <= 0x1fff; n++) if (!f.numbers.includes(n)) return n; return top; } return 0x190; }
  /* the folder, read as load_own_cameras does (69752-69795): files in name order, a name over 60 characters or the 257th camera skipped, a problem rolls the pool back */
  function checkFolder(files) {
    const pool = F.newPool(), out = { lines: [], numbers: [], read: 0 };
    const list = files.filter(f => /\.txt$/i.test(f.name)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    let count = 0;
    for (const f of list) {
      if (count === F.LIM.OWN_CAMERAS) { out.lines.push(['bad', f.name + ': skipped, more than 256 cameras']); continue; }
      if (f.name.length > F.LIM.NAME) { out.lines.push(['bad', f.name + ': skipped without a message in the log: the name is over 60 characters']); continue; }
      const r = F.loadCamera(f.text, pool);
      if (r.problem) out.lines.push(['bad', f.name + ' line ' + r.line + ': ' + r.problem]); else { count++; out.numbers.push(r.cam.number); out.read++; }
    }
    out.pool = pool.poolUsed; out.segs = pool.ff8Used;
    return out;
  }
  function bytesToLatin1(buf) { const u = new Uint8Array(buf); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return t; }   // one character a byte, as index.html's (readAsText 'ISO-8859-1' decodes as windows-1252 and changes 0x80-0x9f)
  function renderFolder(box) {
    box.innerHTML = '';
    const inp = h('input', { type: 'file', id: 'ff8-folder-in', webkitdirectory: true, multiple: true, hidden: true });
    const res = h('div', { id: 'ff8-folder-out', class: 'help' });
    const known = readFolderNumbers();
    res.textContent = known ? 'Last check: ' + known.numbers.length + ' cameras (' + known.date + '); the next free number is ' + hex(nextFreeNumber()) + '.' : 'Choose the SpellExtConfig/cameras folder to find a free number and to check the whole set as the DLL reads it.';
    inp.onchange = async () => {
      const files = [...inp.files].filter(f => /\.txt$/i.test(f.name));
      const read = await Promise.all(files.map(f => new Promise(ok => { const r = new FileReader(); r.onload = () => ok({ name: f.name, text: bytesToLatin1(r.result) }); r.readAsArrayBuffer(f); })));
      const o = checkFolder(read);
      try { localStorage.setItem('cammy.ff8folder', JSON.stringify({ numbers: o.numbers, date: new Date().toISOString().slice(0, 10) })); } catch (e) {}
      res.innerHTML = '';
      res.appendChild(h('div', { text: o.read + ' cameras read, ' + o.segs + ' FF8 segments of 8192, ' + o.pool + ' bytes of 65536. Next free number: ' + hex(nextFreeNumber()) + '. (Files are taken in name order, as the DLL most likely reads them: unconfirmed under Wine.)' }));
      o.lines.forEach(([c, t]) => res.appendChild(h('div', { class: 'problems', text: '⚠ ' + t })));
      const n = UI.cur ? UI.cur.number : null; if (n !== null && n !== undefined && o.numbers.includes(n)) res.appendChild(h('div', { class: 'problems', text: '⚠ the open camera\'s number ' + hex(n) + ' is already taken in this folder' }));
      inp.value = '';
    };
    box.append(button('Check folder...', 'Pick SpellExtConfig/cameras: reads every .txt as the DLL does', () => inp.click()), inp, res);
  }

  /* ------------------------------------------------------------------------------------------------ battle inputs (the Battlefield tab) */
  function renderInputs() {
    const box = $('ff8-inputs'); if (!box) return;
    const inp = inputs();
    box.innerHTML = '';
    const save = () => { host.saveField(); host.change({ keep: true }); };
    box.appendChild(h('h3', { text: 'FF8 camera: battle inputs' }));
    box.appendChild(h('div', { class: 'help', text: 'What an FF8 camera sees of the battle. Body heights are CAMMY\'s estimate (the game uses each model\'s skeleton). The sequence program reads the rest.' }));
    const g = h('div', { class: 'grid' });
    const add = (name, el) => { g.appendChild(h('span', { text: name })); g.appendChild(el); };
    add('Party body height', numInput(inp.bodyParty, 'bi:bp', v => { inp.bodyParty = v; save(); }, { min: 0, max: 5000 }));
    add('Enemy body height', numInput(inp.bodyEnemy, 'bi:be', v => { inp.bodyEnemy = v; save(); }, { min: 0, max: 5000 }));
    const pick = h('select'); [['random', 'random (the DLL\'s dice)'], ['first', 'first camera_mode byte'], ['second', 'second camera_mode byte']].forEach(([v, t]) => pick.add(new Option(t, v, false, v === inp.pick)));
    pick.onchange = () => { inp.pick = pick.value; save(); }; add('camera_mode pick', pick);
    add('Seed', numInput(inp.seed, 'bi:seed', v => { inp.seed = Math.max(1, v); save(); }, { min: 1, title: 'The random generator\'s start (the DLL: the clock, once a session). Same seed, same dice.' }));
    const dr = h('input', { type: 'text', value: inp.draws, size: '14', title: 'Optional: raw values the dice returns first, in order (0-32767), to force a branch', 'data-key': 'bi:draws' }); dr.onchange = () => { inp.draws = dr.value; save(); }; add('Dice forced', dr);
    box.appendChild(g);
    const w = host.world(), party = w.actors.map((a, i) => ({ a, i })).filter(x => x.a.side === 'party');
    if (party.length) {
      const t = h('table', { class: 'ref' }, h('tr', {}, h('td', { text: 'party' }), h('td', { text: 'present' }), h('td', { text: 'KO' }), h('td', { text: 'status' }), h('td', { text: 'weak idle' })));
      party.forEach(({ a, i }) => {
        const cb = (arr, inv) => { const c = h('input', { type: 'checkbox', checked: inv ? !arr[i] : !!arr[i] }); c.onchange = () => { arr[i] = inv ? (c.checked ? 0 : 1) : (c.checked ? 1 : 0); save(); }; return h('td', {}, c); };
        t.appendChild(h('tr', {}, h('td', { text: a.name }), cb(inp.absent, true), cb(inp.ko), cb(inp.status), cb(inp.weak)));
      });
      box.appendChild(t);
    }
    box.appendChild(h('div', { class: 'help', text: 'These give var13 (alive), var1b (alive without a status), var16 (the target\'s KO / weak idle).' }));
    const cb = h('div', { class: 'bar' }); const out = h('div', { id: 'ff8-chances' });
    cb.appendChild(button('Chances (4096 casts)', 'Which chain the program starts first over seeds 1 to 4096 (sampled)', () => {
      const A = UI.cur; if (!A || A.problem || !A.p.cam.sequence) { out.textContent = 'Open a sequence camera (select = sequence) that the DLL accepts.'; return; }
      const r = chances(cam(), A); out.innerHTML = '';
      out.appendChild(h('div', { class: 'help', text: 'Sampled over seeds 1-' + r.N + ' with the inputs above (click a row: its first seed becomes the Seed).' }));
      const t = h('table', { class: 'ref' }); r.rows.forEach(([k, n]) => { const tr = h('tr', { style: 'cursor:pointer' }, h('td', { text: k }), h('td', { text: (100 * n / r.N).toFixed(1) + '%  (' + n + ')' })); tr.onclick = () => { const s = firstSeed(A, k); if (s) { inp.seed = s; save(); renderInputs(); } }; t.appendChild(tr); });
      out.appendChild(t);
    }));
    box.append(cb, out);
  }
  function firstSeed(A, key) {
    const p = A.p, c = p.cam, b = buildScene(c.number), inp = inputs();
    for (let seed = 1; seed <= 4096; seed++) {
      const rt = F.createRuntime(p.pool, c, b.sc, { pinMode: inp.pick === 'first' ? 0 : inp.pick === 'second' ? 1 : undefined });
      rt.battleStart(); rt.seed(seed); rt.begin(1, b.caster, b.mask, c.clock === 1 ? 1 : 0); let got = 'no chain';
      for (let fr = 0; fr < 40; fr++) { rt.step(fr, 400); const st = rt.events.find(e => e.what === 'start' && e.chain !== undefined); if (st) { got = chainKey(st.chain >> 3, st.chain & 7); break; } if (rt.events.some(e => /^(STOPPED|halted|ended)/.test(e.what))) break; }
      if (got === key) return seed;
    }
    return 0;
  }

  /* ------------------------------------------------------------------------------------------------ selection, Use view, drag */
  UI.select = function (sec, item, which, say) {
    UI.sel = { kind: 'ff8', sec, item, which }; host.setSelected(UI.sel);
    render({ keepSeq: true }); host.updateGizmo();
    if (say) host.say(noOffset(doc().sections[sec].items[item][which]) ? 'This point follows the battle view: it has no offset to drag. Use view turns it into a world point.' : 'Drag the white ball in the 3D view (Shift: up and down).');
  };
  function selPoint() {
    if (!UI.sel) return null; const s = doc().sections[UI.sel.sec], it = s && s.items[UI.sel.item];
    return it && it.kind === 'keyline' ? { it, p: it[UI.sel.which] } : null;
  }
  UI.handlePos = function () {
    const sp = selPoint(); if (!sp || noOffset(sp.p)) return null;
    const out = [0, 0, 0]; F.resolve(sp.p, sp.p.at, unitScale(), baseRt().base, out); return out;
  };
  function setWorld(sp, w) {
    const p = sp.p;
    if (noOffset(p)) { p.ref = REF.WORLD; p.bone = PLACE; delete p.refText; }
    const r = F.offsetFor(baseRt().base, w, p.ref, p.bone, unitScale());
    if (!r.ok) { host.say(r.why, true); return null; }
    p.at = r.at; sp.it.dirty = true;
    const back = [0, 0, 0]; F.resolve(p, p.at, unitScale(), baseRt().base, back);
    return { clamped: r.clamped, miss: Math.max(Math.abs(back[0] - w[0]), Math.abs(back[1] - w[1]), Math.abs(back[2] - w[2])) };
  }
  UI.useView = function (secI, itemI, which) {
    const s = doc().sections[secI], it = s && s.items[itemI]; if (!it) return;
    const v = host.view(), P = which === 'eye' ? v.eye : v.focus;
    host.remember();
    const sp = { it, p: it[which] }, was = noOffset(sp.p), r = setWorld(sp, [P.x, P.y, P.z]);
    if (!r) { host.undoLast(); return; }
    UI.sel = { kind: 'ff8', sec: secI, item: itemI, which }; host.setSelected(UI.sel);
    host.change({ keep: true });
    host.say((which === 'eye' ? 'Eye' : 'Target') + ' set to the 3D view' + (was ? ' (it was camera / focus: now a world point)' : '') + (r.clamped ? '; the offset was clamped to 16 bits: use another reference' : '') + '; rounding residual ' + r.miss.toFixed(1) + ' units.');
  };
  UI.dragTo = function (pt) {
    const sp = selPoint(); if (!sp) return false;
    const r = setWorld(sp, [pt.x, pt.y, pt.z]); if (!r) return false;
    return true;
  };
  UI.selectFor = function (kind, frame) {                         // the orange camera marker selects the eye of the key playing, the green one the target
    const sim = UI.simInfo; if (!sim || !sim.frames.length) return false;
    const fr = sim.frames[Math.max(0, Math.min(frame, sim.frames.length - 1))]; if (!fr || !fr.chain) return false;
    const [a, v] = fr.chain.split('.').map(Number), idx = chainsOf(doc()).get(fr.chain); if (!idx) return false;
    const si = idx.idx[Math.max(0, Math.min(fr.seg, idx.idx.length - 1))], ks = keyItems(doc().sections[si]); if (!ks.length) return false;
    const k = ks[Math.max(0, Math.min(fr.key, ks.length - 1))];
    UI.chain = fr.chain; UI.sel = { kind: 'ff8', sec: si, item: k.j, which: kind === 'focus' ? 'target' : 'eye' }; host.setSelected(UI.sel); return true;
  };
  UI.highlight = function (fr) {
    document.querySelectorAll('#ff8-pane .seg.active, #ff8-pane .row.active').forEach(r => r.classList.remove('active'));
    if (!fr || !fr.chain) return;
    const idx = chainsOf(doc()).get(fr.chain); if (!idx || fr.seg < 0) return;
    const si = idx.idx[fr.seg]; const card = document.querySelector('#ff8-pane .seg[data-seg="' + si + '"]'); if (card) card.classList.add('active');
    const row = document.querySelector('#ff8-pane .keyrow[data-seg="' + si + '"][data-key="' + fr.key + '"]'); if (row) row.classList.add('active');
  };
  UI.applyTemplate = function (i) {
    const c = cam(), n = numberOf(c.doc) !== null ? hex(numberOf(c.doc)) : hex(nextFreeNumber());
    host.remember();
    const fresh = camFromText(toCRLF(TEMPLATES[i].text(n)), null);
    c.doc = fresh.doc; UI.sel = null; UI.chain = null; host.setSelected(null); c.ui.mode = 'run';
    host.change({}); host.say('Template "' + TEMPLATES[i].name + '": adjust the keys, or drag their handles.');
  };

  /* ------------------------------------------------------------------------------------------------ the page's entry points */
  UI.attach = h2 => { host = h2; };
  UI.render = o => render(o);
  UI.setNumber = v => edit(dd => hset(dd, 'camera', v), { keep: true });
  UI.isFF8 = F.isFF8;
  UI.camFromText = camFromText;
  UI.newCamera = newCamera;
  UI.nextFreeNumber = nextFreeNumber;
  UI.textOf = textOf;
  UI.numberOf = c => { const A = UI.cur; return numberOf(c.doc); };
  UI.templates = TEMPLATES;
  UI.stemOf = stemOf;
  /* the document is rebuilt from the written text when the cards would differ from what the DLL reads (a refused file that was repaired, a '[' line typed into the sequence box) */
  const shape = d => d.head.map(it => it.kind).join(',') + '|' + d.sections.map(x => x.kind + ':' + (x.a === undefined ? '' : x.a + '.' + x.v) + ':' + x.items.map(it => it.kind).join(',')).join(';');
  function resync(c, A) {
    if (A.problem && c.doc.sections.length) return;
    const fresh = F.parseFF8(A.text).doc;
    if (A.problem) { if (fresh.sections.length === 0) return; }
    if (shape(fresh) === shape(c.doc)) return;
    c.doc = fresh;
    UI.sel = null; host.setSelected(null);                   // indices of the old document mean nothing in the new one
    if (UI.chain && !chainsOf(fresh).has(UI.chain)) UI.chain = null;
  }
  UI.flushSeq = () => {};
  UI.refresh = function (o) {                                    // the analysis, the preview and the pane; returns what the page needs
    const c = cam(); UI.cur = analyze(c);
    if (!UI.cur.problem || c.doc.sections.length === 0) resync(c, UI.cur);
    UI.simInfo = simulate(c, UI.cur);
    render(o); renderInputs();
    return { sim: UI.simInfo, text: UI.cur.text, problem: UI.cur.problem, line: UI.cur.line };
  };
  UI.light = function () {                                       // during a drag: the analysis and the preview only, and the numbers of the selected key
    const c = cam(); UI.cur = analyze(c); UI.simInfo = simulate(c, UI.cur);
    const sp = selPoint();
    if (sp) { const base = 'k:' + UI.sel.sec + ':' + UI.sel.item + ':' + UI.sel.which + ':'; ['x', 'y', 'z'].forEach((a, i) => { const e = document.querySelector('#ff8-pane [data-key="' + base + a + '"]'); if (e) e.value = sp.p.at[i]; }); }
    return UI.simInfo;
  };
  /* Save: the bytes (one per character), or the reason it is refused */
  UI.saveBytes = function (c) {
    const A = analyze(c); UI.cur = UI.cur || A;
    if (A.problem) return { ok: false, why: 'The DLL would refuse this camera at line ' + A.line + ': ' + A.problem };
    for (let i = 0; i < A.text.length; i++) if (A.text.charCodeAt(i) > 255) { const line = A.text.slice(0, i).split('\n').length; return { ok: false, why: 'Line ' + line + ' has a character above 0xff (' + A.text[i] + '): SpellExt reads one byte a character.' }; }
    const bytes = new Uint8Array(A.text.length); for (let i = 0; i < bytes.length; i++) bytes[i] = A.text.charCodeAt(i);
    const stem = stemOf(c.stem), name = stem + '_' + hex(A.number) + '.txt';
    const warns = [];
    if (name.length > F.LIM.NAME) warns.push('The file name is ' + name.length + ' characters: SpellExt skips a name over 60 without a message.');
    if (A.number < 0x190) warns.push('Camera number ' + hex(A.number) + ' is below 190, the range SpellExt keeps for its own cameras.');
    const known = readFolderNumbers(); if (known && known.numbers.includes(A.number)) warns.push('The number ' + hex(A.number) + ' was taken in the folder you checked (' + known.date + '); the first file read wins.');
    if (!known) warns.push('No folder check has been made, so a number clash or the pool limits are not known (the DLL logs a refusal). Numbers 190 to 1f2 are used by installed cameras: if this number is one of them, the DLL reads files in name order and the first one wins, so this camera could replace an installed one. Use Check folder before Save.');
    if (!A.p.cam.sequence && chainsOf(c.doc).size > 1 && selectValue(c.doc)) warns.push('select = ' + selectValue(c.doc) + ': the other chains are read for mistakes only and do not play.');
    warns.push('An FF8 camera plays only under a SpellExt native effect or with clock = action, not under the game\'s own effects.');
    return { ok: true, name, bytes, warns, number: A.number };
  };

  /* ------------------------------------------------------------------------------------------------ the self-check (index.html's button, or ?selfcheck=1) */
  const projects = (fr, pt, aspect) => {                          // is the point inside the corner view (4:3) of this frame? (roll ignored)
    const e = [fr.pos.x, -fr.pos.y, fr.pos.z], l = [fr.focus.x, -fr.focus.y, fr.focus.z], p = [pt[0], -pt[1], pt[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const nrm = a => { const n = Math.sqrt(dot(a, a)) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = nrm(sub(l, e)), r = nrm(cross(f, [0, 1, 0])), u = cross(r, f), d = sub(p, e), z = dot(d, f);
    if (z <= 1) return false;
    const t = Math.tan(fr.fov * Math.PI / 360);
    return Math.abs(dot(d, r) / z / (t * aspect)) <= 1 && Math.abs(dot(d, u) / z / t) <= 1;
  };
  UI.selfcheck = function (page, samples) {
    const lines = []; let passed = 0, failed = 0;
    const ok = (c, what) => { if (c) passed++; else { failed++; lines.push('FAIL  ' + what); } };
    const say = t => lines.push(t);
    const t0 = Date.now(), C = page.C, T = UI._test;
    const produced = [];                                          // the texts this run made (new cameras, edited ones): the node side hands them to the DLL's reader
    const names = Object.keys(samples).sort();
    const playAll = (what) => {
      const sim = page.getSim(); ok(sim && sim.frames.length > 0, what + ': the preview has frames');
      let finite = true, wrote = 0;
      for (let f = 0; f < sim.frames.length; f++) { page.showFrame(f); const fr = sim.frames[f]; if (![fr.pos.x, fr.pos.y, fr.pos.z, fr.focus.x, fr.focus.y, fr.focus.z].concat(fr.fov === undefined ? [] : [fr.fov]).every(Number.isFinite)) finite = false; if (fr.shown) wrote++; }
      ok(finite, what + ': every frame is a finite number (' + sim.frames.length + ' frames shown)');
      return { sim, wrote };
    };
    let ff8n = 0, ff7n = 0;
    for (const name of names) {
      const text = samples[name];
      try {
        if (F.isFF8(text)) {
          ff8n++;
          page.loadText(text, name);
          const c = page.getCam(), A = UI.cur;
          ok(c.engine === 'ff8', name + ': opens as an FF8 camera');
          ok(!A.problem, name + ': the DLL\'s reader accepts it' + (A.problem ? ' (line ' + A.line + ': ' + A.problem + ')' : ''));
          if (A.problem) continue;
          ok(textOf(c) === text, name + ': written back byte for byte');
          ok(page.textareaText() === text.replace(/\r\n/g, '\n'), name + ': the Text tab shows it');
          const sv = UI.saveBytes(c); ok(sv.ok, name + ': Save accepts it');
          if (sv.ok) { let back = ''; for (let i = 0; i < sv.bytes.length; i++) back += String.fromCharCode(sv.bytes[i]); ok(back === text, name + ': the saved bytes are the file\'s'); ok(/^[a-z0-9_]+_[0-9a-f]+\.txt$/.test(sv.name), name + ': a file name ' + sv.name); }
          // every chain: its cards are drawn
          const chains = T.chainsOf(c.doc); let cardsOk = true;
          for (const [k, ch] of chains) { UI.chain = k; page.rerun(); if (document.querySelectorAll('#ff8-cards .seg').length !== ch.idx.length) cardsOk = false; }
          ok(cardsOk, name + ': one card for every segment of every chain (' + chains.size + ' chains)');
          UI.chain = [...chains.keys()][0]; page.rerun();
          const r = playAll(name);
          ok(r.wrote > 0, name + ': the camera writes ' + r.wrote + ' frames');
          // the pane's rows: every key of the chain has a row
          const nkeys = T.chainsOf(c.doc).get(UI.chain).idx.reduce((n, i) => n + T.keyItems(c.doc.sections[i]).length, 0);
          ok(document.querySelectorAll('#ff8-cards .keyrow').length === nkeys, name + ': one row for every key of the shown chain (' + nkeys + ')');
          // one scripted edit, then undo
          const before = textOf(c), firstSec = c.doc.sections.findIndex(s => s.kind === 'anim' && T.keyItems(s).length);
          if (firstSec >= 0) {
            const j = T.keyItems(c.doc.sections[firstSec])[0].j;
            T.edit(dd => { const it = dd.sections[firstSec].items[j]; it.frames = Math.min(600, it.frames + 1); it.dirty = true; }, { keep: true });
            ok(textOf(page.getCam()) !== before && !UI.cur.problem, name + ': an edit changes the text and it still reads');
            page.undo(); ok(textOf(page.getCam()) === before, name + ': undo returns the original text');
            page.redo(); page.undo();
          }
        } else {
          ff7n++;
          page.loadText(text, name);
          const c = page.getCam(), ref = C.parseText(text);
          ok(c.engine !== 'ff8' && !document.getElementById('ff7-pane').hidden && document.getElementById('ff8-pane').hidden, name + ': opens in the FF7 pane');
          ok(page.textareaText() === C.toText(ref).replace(/\r\n/g, '\n'), name + ': the Text tab is the FF7 writer\'s text');
          ok(document.querySelectorAll('#list-position .row').length === (ref.variants[0].position || []).length && document.querySelectorAll('#list-focus .row').length === (ref.variants[0].focus || []).length, name + ': one row per command');
          playAll(name);
          const same = JSON.stringify(page.getSim().frames) === JSON.stringify(C.simulate(ref, 0, page.world(), 900).frames);
          ok(same, name + ': the preview frames are the unchanged FF7 simulation\'s');
        }
      } catch (e) { ok(false, name + ': threw ' + e.message + ' ' + String(e.stack).split('\n')[0]); }
    }
    // FF8 editing through the page's own controls: Use view, the number box, twenty edits and as many undos
    try {
      const q = (sel) => document.querySelector(sel), btn = (scope, text) => [...document.querySelectorAll(scope + ' button')].find(b => b.textContent === text);
      page.newFF8(0);
      const v = page.view(); let c = page.getCam();
      btn('#ff8-cards .keyrow', 'Use view').click();               // the eye of the first key
      const hp = UI.handlePos(), e = v.eye;
      ok(hp && Math.abs(hp[0] - e.x) <= 8 && Math.abs(hp[1] - e.y) <= 8 && Math.abs(hp[2] - e.z) <= 8, 'Use view: the key\'s eye resolves back to the 3D view\'s camera within rounding (' + (hp ? hp.map(Math.round).join(',') : 'none') + ' against ' + e.x + ',' + e.y + ',' + e.z + ')');
      ok(!UI.cur.problem, 'Use view: the camera still reads'); produced.push(textOf(page.getCam()));
      page.undo(); page.redo(); page.undo();
      const n0 = textOf(page.getCam());
      q('#cam-number').value = '1f0'; q('#cam-number').dispatchEvent(new Event('change'));
      ok(T.numberOf(page.getCam().doc) === 0x1f0 && /camera = 1f0/.test(textOf(page.getCam())), 'the number box sets the camera = line');
      page.undo(); ok(textOf(page.getCam()) === n0, 'the number box: undo');
      page.loadText(samples[names.find(n => /seq_1f8/.test(n))], 'seq');
      const orig = textOf(page.getCam()), h0 = page.historyLength();
      const ops = [
        () => q('#ff8-cards .segopts input[type=checkbox]').click(), () => btn('#ff8-cards .seg', '+ key').click(), () => btn('#ff8-add', '+ Segment').click(), () => btn('#ff8-cards .keyrow .tools', '+').click(),
        () => { const s = q('#ff8-cards .keyrow select.ref'); s.value = 'world'; s.dispatchEvent(new Event('change')); }, () => btn('#ff8-cards .keyrow .tools', '\u2193').click(), () => btn('#ff8-cards .seghead .tools', '+').click(),
        () => btn('#ff8-cards .chips', '+ chain').click(), () => btn('#ff8-cards .seg', '+ key').click(), () => btn('#ff8-cards .keyrow .tools', '\u2715').click(),
        () => { const s = q('#ff8-cards .keyrow select.ref'); s.value = 'caster.bone'; s.dispatchEvent(new Event('change')); }, () => btn('#ff8-cards .seghead .tools', '\u2193').click(), () => q('#ff8-cards .segopts input[type=checkbox]').click(),
        () => btn('#ff8-add', '+ Segment').click(), () => btn('#ff8-cards .seg', '+ key').click(), () => btn('#ff8-cards .keyrow', 'Use view').click(), () => btn('#ff8-cards .seghead .tools', '\u2715').click(),
        () => { const s = q('#ff8-head select[data-key="h:zoom"]'); s.value = 'dolly'; s.dispatchEvent(new Event('change')); }, () => { const s = q('#ff8-head select[data-key="h:clock"]'); s.value = 'action'; s.dispatchEvent(new Event('change')); }, () => btn('#ff8-cards .keyrow .tools', '+').click()];
      let did = 0; ops.forEach((f, i) => { try { f(); did++; } catch (err) { ok(false, 'scripted edit ' + (i + 1) + ' threw ' + err.message); } });
      const after = textOf(page.getCam()), made = page.historyLength() - h0; produced.push(after);
      ok(did === ops.length && ops.length >= 20 && made >= 19 && after !== orig, 'twenty-one scripted edits through the pane (' + made + ' undo steps, the text changed)');
      const verdict = UI.cur.problem ? 'the DLL\'s reader says: ' + UI.cur.problem + ' (line ' + UI.cur.line + ')' : 'the DLL\'s reader accepts the result';
      say('after the scripted edits: ' + verdict);
      for (let i = 0; i < made; i++) page.undo();
      ok(textOf(page.getCam()) === orig, 'undoing every edit returns the original text');
      for (let i = 0; i < made; i++) page.redo();
      ok(textOf(page.getCam()) === after, 'redoing every edit returns the edited text');
      for (let i = 0; i < made; i++) page.undo();
    } catch (err) { ok(false, 'the editing checks threw ' + err.message + ' ' + String(err.stack).split('\n')[0]); }
    // new cameras: blank, sequence, every template
    const kinds = ['ff8', 'seq'].concat(TEMPLATES.map((_, i) => i));
    for (const k of kinds) {
      const label = typeof k === 'number' ? 'template ' + (k + 1) : 'blank ' + k;
      try {
        page.newFF8(k); const c = page.getCam(), A = UI.cur;
        ok(c.engine === 'ff8' && !A.problem, label + ': the DLL\'s reader accepts a new camera' + (A.problem ? ' (line ' + A.line + ': ' + A.problem + ')' : ''));
        if (A.problem) continue;
        produced.push(textOf(c));
        const sv = UI.saveBytes(c); ok(sv.ok, label + ': Save accepts it');
        if (sv.ok) { let back = ''; for (let i = 0; i < sv.bytes.length; i++) back += String.fromCharCode(sv.bytes[i]); const again = F.parseFF8(back); ok(!again.problem && F.toTextFF8(again.doc) === back, label + ': the saved file reads again, byte for byte'); ok(/\r\n/.test(back) && !/[^\r]\n/.test(back), label + ': saved with CRLF line ends'); }
        const r = playAll(label); ok(r.wrote > 0, label + ': writes ' + r.wrote + ' frames');
        if (typeof k === 'number') {                              // the user's rule: keep the target in frame (its body point, in the default battlefield)
          const f = page.field(), body = inputs().bodyEnemy, tgt = f.enemies[0], pt = [tgt[0], -body, tgt[1]]; let out = 0;
          r.sim.frames.forEach(fr => { if (fr.shown && !projects(fr, pt, 4 / 3)) out++; });
          ok(out === 0, label + ': the target\'s body point is inside the game view on every written frame' + (out ? ' (outside on ' + out + ' of ' + r.wrote + ')' : ''));
        }
      } catch (e) { ok(false, label + ': threw ' + e.message + ' ' + String(e.stack).split('\n')[0]); }
    }
    // the stored camera comes back (the localStorage restore reads the stored text)
    try { page.newFF8(0); const stored = JSON.parse(localStorage.getItem('cammy.camera')); ok(stored === UI.textOf(page.getCam()), 'localStorage holds the camera text'); const back = UI.camFromText(stored, null); ok(UI.textOf(back) === stored, 'the stored text comes back byte for byte'); } catch (e) { ok(false, 'localStorage: ' + e.message); }
    // the folder check over the samples
    try { const files = names.map(n => ({ name: n, text: samples[n] })); const o = T.checkFolder(files); const bad = o.lines.map(x => x[1]); ok(o.read >= ff8n, 'folder check: ' + o.read + ' of ' + names.length + ' sample files read (' + o.segs + ' FF8 segments)' + (bad.length ? ' [' + bad.slice(0, 3).join(' | ') + ']' : '')); } catch (e) { ok(false, 'folder check threw ' + e.message); }
    // the chances of a sequence camera
    try { const n19c = names.find(n => /ff8_sample_seq_/.test(n)); if (n19c) { page.loadText(samples[n19c], n19c); const r = T.chances(page.getCam(), UI.cur); say('chances of ' + n19c + ' (seeds 1-4096): ' + r.rows.map(([k, n]) => k + ' ' + (100 * n / r.N).toFixed(1) + '%').join(', ')); ok(r.rows.length >= 2 && r.rows[0][1] > r.N * 0.3, 'the chances table lists several chains'); } } catch (e) { ok(false, 'chances threw ' + e.stack); }
    // a sequence camera previewed as one chain alone (the pane's "preview" choice)
    try { const n19c = names.find(n => /ff8_sample_seq_/.test(n)); if (n19c) {
      page.loadText(samples[n19c], n19c); const first = [...T.chainsOf(page.getCam().doc).keys()][0];
      let sel = document.querySelector('#ff8-head select[data-key="h:mode"]'); sel.value = 'chain'; sel.dispatchEvent(new Event('change'));
      const sim = page.getSim(); ok(sim.frames.length > 0 && !sim.empty && /alone/.test(sim.note || ''), 'sequence camera, "this chain alone": chain ' + first + ' plays (' + sim.frames.filter(f => f.shown).length + ' frames written, ' + (sim.note || '') + ')');
      sel = document.querySelector('#ff8-head select[data-key="h:mode"]'); sel.value = 'run'; sel.dispatchEvent(new Event('change')); ok(!/alone/.test(page.getSim().note || ''), 'back to "run the sequence"');
    } } catch (e) { ok(false, 'chain-alone threw ' + e.message); }
    say('');
    say('FF8 samples ' + ff8n + ', FF7 samples ' + ff7n + ', templates ' + TEMPLATES.length + '; ' + (Date.now() - t0) + ' ms');
    const text = (failed ? 'SELF-CHECK FAILED: ' : 'SELF-CHECK OK: ') + passed + ' passed, ' + failed + ' failed\n' + lines.join('\n');
    return { text, passed, failed, lines, produced };
  };

  root.FF8UI = UI;
  UI._test = { hget, hset, chainsOf, seqSection, mk, newKey, newPoint, TEMPLATES, BLANKS, checkFolder, chances, analyze, simulate, buildScene, toCRLF, numberOf, keyItems, itemAtLine, edit };
})(typeof self !== 'undefined' ? self : this);
