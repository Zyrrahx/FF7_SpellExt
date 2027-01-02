/* Skeleton Master, the Add bones tab's core: put new bones into a battle model's skeleton (xxaa) and into every
   animation file made for it (xxda, limit packs .a00, 60 frames/s copies). No display code: runs in a browser (global
   SKELETON_MASTER_BONES) and under node (module.exports). Uint8Array in, Uint8Array out. tests/bones_twin.py is the same
   work in Python, written apart, and gives the same bytes.

   New bones go at the END of the bone list, whatever their parent: no old number changes, so part names, scripts, effects,
   cameras and skins stay right.

   The animations are not decoded and written again. A record is: tracks, frames, size (dwords); frame count, stream size
   (words); a precision byte; the packed stream. Frame 0 is raw, later frames are differences; in each frame the tracks
   follow one another (track 0 the whole model, track n + 1 bone n). A bone added last is therefore some bits at the end of
   each frame: the old bits are copied as they are and the new ones put between.
   The game does not use the frame count: a frame is the last one when the bytes used reach the stream size word. So that
   word must be exact, and the frames are found here by the same rule.

   A new bone's resting turn is snapped to 16 units (1.4 degrees), the coarsest precision a record can have in use, so it is the
   same number in every record and nothing jumps from one animation to the next.

   Movement ("sway"): each bone of a chain leans toward where its tip was a moment ago, more toward the tip, within a limit
   in degrees, plus a small slow beat. Nothing is carried from frame to frame, so a loop closes, and 15 and 60 frames/s
   files move alike. A bone never turns more than CAP degrees in 1/15 of a second against the bone it hangs from (a cap worked forward
   and then backward, so both ends stay at rest). Every animation starts in the resting pose and ends in it (a loop comes back to it on its first frame).

   "Works in Kimera 0.96/0.97" (a tick per chain): those programs walk the bones with a stack and forget a limb once it is done, so a bone
   hung from it later is drawn from the root. planOf() works out what such a chain needs: nothing, when its parent is still on that stack;
   else copies of the parent's line, bit for bit, hung from the root; or, on a root bone when the chain's first bone has no part, one straight
   first bone. The recipe keeps the chain as it was asked for; the plan's extra bones are only in the files.

   Lengths of old bones: only the skeleton changes. Three things may go with it: the bone's part stretched, the model's height moved so
   that the feet stay on the floor (liftOf), the weapon moved with the hand that holds it (carryOf). */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const A = node ? require('./anim_core.js') : root.SKELETON_MASTER;
  const RT = node ? require('./retarget_core.js') : root.SKELETON_MASTER_RETARGET;
  const R = Object.assign({}, RT, RT._internal), M = R.PYMATH;

  const SNAP = 16, PLAIN_MAX = 48, MOST = 127, WEAPON_BONE = 50, DA_BONE = 66, STREAM_MAX = 0xffff, FEW_DEGREES = 25, CAP = 25;
  const GENTLE = 100, STRONG = 200, STRENGTH_MAX = 300;
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const i32 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
  function put16(b, o, v) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; }
  function put32(b, o, v) { put16(b, o, v & 0xffff); put16(b, o + 2, (v >>> 16) & 0xffff); }
  const asBytes = b => (b instanceof Uint8Array ? b : new Uint8Array(b));
  const hex = n => n.toString(16).padStart(2, '0');
  const imod = (a, n) => ((a % n) + n) % n;
  const shortest = (d, m) => imod(d + m / 2, m) - m / 2;
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /* ------------------------------------------------------------------ bits */
  function getBits(d, at, n) {                              // n <= 16; past the end reads as 0
    let v = 0; const i = at >> 3;
    for (let k = 0; k < 3; k++) v = (v << 8) | (i + k < d.length ? d[i + k] : 0);
    return (v >> (24 - (at & 7) - n)) & ((1 << n) - 1);
  }
  function BitOut(guess) { this.b = new Uint8Array(guess || 1024); this.at = 0; }
  BitOut.prototype.put = function (v, n) {                  // n <= 16
    const i = this.at >> 3;
    if (i + 4 > this.b.length) { const nb = new Uint8Array(this.b.length * 2 + 4); nb.set(this.b); this.b = nb; }
    const w = (v & ((1 << n) - 1)) << (24 - (this.at & 7) - n);
    this.b[i] |= (w >> 16) & 0xff; this.b[i + 1] |= (w >> 8) & 0xff; this.b[i + 2] |= w & 0xff; this.at += n;
  };
  BitOut.prototype.copy = function (d, from, to) { while (from < to) { const n = Math.min(16, to - from); this.put(getBits(d, from, n), n); from += n; } };
  const bytesOf = bits => (bits + 7) >> 3;

  /* ------------------------------------------------------------------ one record */
  /* A record's frames by the game's own rule. -> null for a placeholder, else { tracks, decl, size, nf, ss, key, data,
     ends: each frame's last bit + 1, game: how many frames the game plays, frames: [{pos, ang}], over: the last frame needs
     more data than the record holds }. A record whose frame-count word promises more frames than the game plays, with the
     data for them there, has those frames too (ends.length > game): other tools show them. */
  function readFrames(rec) {
    rec = asBytes(rec);
    const tracks = u32(rec, 0), decl = u32(rec, 4), size = u32(rec, 8);
    if (size < 11) return null;
    const nf = u16(rec, 12), ss = u16(rec, 14), key = rec[16], width = 12 - key, data = rec.subarray(17, 12 + size), total = data.length * 8;
    if (key > 11) throw new Error('its precision byte is ' + key + ': not a battle animation');
    let at = 0; const ends = [], frames = [], signed = n => { const v = getBits(data, at, n); at += n; return v >> (n - 1) ? v - (1 << n) : v; };
    let pos = [signed(16), signed(16), signed(16)], ang = [];
    for (let i = 0; i < tracks * 3; i++) { ang.push(getBits(data, at, width) << key); at += width; }
    ends.push(at); frames.push({ pos, ang });
    const next = () => {
      pos = pos.slice(); ang = ang.slice();
      for (let i = 0; i < 3; i++) { const big = getBits(data, at, 1); at++; pos[i] += signed(big ? 16 : 7); }
      for (let i = 0; i < tracks * 3; i++) {
        const c = getBits(data, at, 4);
        if (c < 8) { at++; continue; }
        at += 4; const n = c & 7; let d;
        if (n === 0) d = -1; else if (n === 7) d = signed(width); else { d = signed(n); d += d < 0 ? -(1 << (n - 1)) : 1 << (n - 1); }
        ang[i] += d * (1 << key);
      }
      ends.push(at); frames.push({ pos, ang });
    };
    while ((bytesOf(at) & 0xffff) < ss && at <= total) next();
    const game = ends.length, over = at > total;
    while (!over && ends.length < nf) { next(); if (at > total) { ends.length = frames.length = game; break; } }
    return { tracks, decl, size, nf, ss, key, data, ends, game, frames, over };
  }
  function putDelta(out, d, key) {                           // one angle's difference, in whole steps
    if (d === 0) { out.put(0, 1); return; }
    if (d === -1) { out.put(8, 4); return; }
    for (let n = 1; n < 7; n++) {
      const h = 1 << (n - 1);
      if (d >= h && d <= 2 * h - 1) { out.put(8 | n, 4); out.put(d - h, n); return; }
      if (d >= -2 * h && d <= -h - 1) { out.put(8 | n, 4); out.put(d + h, n); return; }
    }
    out.put(15, 4); out.put(d, 12 - key);
  }
  /* the record round a finished stream. The size word keeps the game's last frame. fill: how many unused bits the old stream had in
     its last byte; from: where they are in fr.data. They are carried along (they are not always 0), as are bytes after the stream
     that nothing reads (one vanilla record has some), so that taking the tracks out again gives the old bytes. */
  function wrap(fr, tracks, out, ends, from, fill, trim) {
    const short = bytesOf(fr.ends[fr.game - 1]) - fr.ss, ss = bytesOf(ends[fr.game - 1]) - short;
    if (ss > STREAM_MAX) { const e = new Error('too long: ' + ss + ' bytes with the new bones, and an animation can hold ' + STREAM_MAX + '. Shorten it, use fewer new bones, or set the movement to still'); e.tooLong = true; throw e; }
    out.copy(fr.data, from, from + fill);
    const used = bytesOf(out.at), at = bytesOf(from + fill); let extra = fr.data.length - at;
    if (extra < 4) extra = 0; else if (trim) while ((5 + used + extra) % 4) extra--;
    // a block is filled up to a multiple of 4, unless the old one was not (some tools' records): then it is left uneven too
    const over4 = (5 + used + extra) % 4, pad = fr.size % 4 === 0 ? (4 - over4) % 4 : trim || over4 ? 0 : 1, rec = new Uint8Array(17 + used + extra + pad);
    put32(rec, 0, tracks); put32(rec, 4, fr.decl); put32(rec, 8, 5 + used + extra + pad); put16(rec, 12, fr.nf); put16(rec, 14, ss); rec[16] = fr.key;
    rec.set(out.b.subarray(0, used), 17); if (extra) rec.set(fr.data.subarray(at, at + extra), 17 + used); return rec;
  }
  /* where each track's bits begin in frame f, and where the last one ends */
  function trackBits(fr, f) {
    const width = 12 - fr.key, out = []; let p = f ? fr.ends[f - 1] : 0;
    if (f === 0) { p += 48; for (let t = 0; t <= fr.tracks; t++) out.push(p + 3 * t * width); return out; }
    for (let i = 0; i < 3; i++) p += getBits(fr.data, p, 1) ? 17 : 8;
    for (let t = 0; t < fr.tracks; t++) { out.push(p); for (let i = 0; i < 3; i++) { const c = getBits(fr.data, p, 4); p += c < 8 ? 1 : 4 + ((c & 7) === 7 ? width : c & 7); } }
    out.push(p); return out;
  }
  /* the record with new tracks last in every frame. angles: per frame a flat list of 3 numbers (units of 1/4096 turn) for each new bone.
     copies: new bone -> the old track whose bits it takes as they are */
  function appendTracks(fr, angles, copies) {
    const step = 1 << fr.key, w = 1 << (12 - fr.key), out = new BitOut(fr.data.length + 1024), ends = []; let at = 0, prev = null;
    fr.ends.forEach((e, f) => {
      const bits = copies && copies.size ? trackBits(fr, f) : null;
      out.copy(fr.data, at, e); at = e;
      const q = angles[f].map(a => imod(M.pyRound(a / step), w));
      q.forEach((v, i) => {
        const c = bits ? copies.get(Math.floor(i / 3)) : undefined; if (c !== undefined) { if (i % 3 === 0) out.copy(fr.data, bits[c], bits[c + 1]); return; }
        if (f === 0) out.put(v, 12 - fr.key); else putDelta(out, shortest(v - prev[i], w), fr.key);
      });
      prev = q; ends.push(out.at);
    });
    return wrap(fr, fr.tracks + angles[0].length / 3, out, ends, at, 8 * bytesOf(at) - at, false);
  }
  /* the record with its place moved in every frame: by = whole numbers [x, y, z] for each frame of fr.ends. All other bits are copied.
     Nothing to move -> null */
  function movePlace(fr, by) {
    if (by.every(d => !d[0] && !d[1] && !d[2])) return null; const out = new BitOut(fr.data.length + 256), ends = []; let at = 0;
    fr.ends.forEach((e, f) => {
      const p = fr.frames[f].pos.map((v, i) => v + by[f][i]); if (f === 0 && p.some(v => v < -32768 || v > 32767)) throw new Error('the model or the weapon would be too far away');
      if (f === 0) { p.forEach(v => out.put(v, 16)); at = 48; }
      else p.forEach((v, i) => {
        const n = getBits(fr.data, at, 1) ? 17 : 8, d = v - fr.frames[f - 1].pos[i] - by[f - 1][i];
        if (by[f][i] === by[f - 1][i]) out.copy(fr.data, at, at + n); else if (d >= -64 && d < 64) { out.put(0, 1); out.put(d, 7); } else { if (d < -32768 || d > 32767) throw new Error('a step is too large'); out.put(1, 1); out.put(d, 16); }
        at += n;
      });
      out.copy(fr.data, at, e); at = e; ends.push(out.at);
    });
    return wrap(fr, fr.tracks, out, ends, at, 8 * bytesOf(at) - at, false);
  }
  /* the last `count` tracks taken out again (for the tests: the old record must come back byte for byte) */
  function stripTracks(rec, count) {
    rec = asBytes(rec); const fr = readFrames(rec);
    if (!fr) { const r = rec.slice(); put32(r, 0, u32(r, 0) - count); return r; }
    const width = 12 - fr.key, keep = fr.tracks - count, out = new BitOut(fr.data.length), ends = []; let at = 0;
    fr.ends.forEach((e, f) => {
      let p = at;
      if (f === 0) p += 48 + 3 * keep * width;
      else {
        for (let i = 0; i < 3; i++) p += getBits(fr.data, p, 1) ? 17 : 8;
        for (let i = 0; i < 3 * keep; i++) { const c = getBits(fr.data, p, 4); p += c < 8 ? 1 : 4 + ((c & 7) === 7 ? width : c & 7); }
      }
      out.copy(fr.data, at, p); at = e; ends.push(out.at);
    });
    return wrap(fr, keep, out, ends, at, 8 * bytesOf(out.at) - out.at, true);
  }

  /* ------------------------------------------------------------------ the skeleton */
  function readSkeleton(bytes) {
    bytes = asBytes(bytes);
    if (bytes.length === 0) throw new Error('the file is empty');
    const s = R.readSkeleton(bytes);
    if (s.count > 1000) throw new Error('it says ' + s.count + ' bones: this is not a battle skeleton (xxaa)');
    s.bones.forEach((b, i) => {
      b.part = u32(bytes, 60 + i * 12) !== 0;
      if (b.parent < -1 || b.parent >= s.count || b.parent === i || !isFinite(b.length)) throw new Error('bone ' + i + ' makes no sense (parent ' + b.parent + ', length ' + b.length + '): this is not a battle skeleton (xxaa)');
      if (b.parent > i) throw new Error('bone ' + i + ' hangs from bone ' + b.parent + ', which comes after it: the page cannot show such a skeleton');
    });
    s.weapons = s.header[9]; return s;
  }
  // a checksum of the first n bones' parents and lengths (their stored bytes): which skeleton a recipe was made for
  function checkOf(bytes, n) {
    bytes = asBytes(bytes); const d = new Uint8Array(8 * n);
    for (let i = 0; i < n; i++) d.set(bytes.subarray(52 + 12 * i, 60 + 12 * i), 8 * i);
    return A.crc32(d).toString(16).toUpperCase().padStart(8, '0');
  }
  /* bones: the new ones ({parent, length, part}; raw: the stored length with its own sign, for a copy of an old bone); lengths: [{bone, to}] */
  function writeSkeleton(bytes, bones, lengths) {
    bytes = asBytes(bytes); const n = u32(bytes, 12), at = 52 + 12 * n, out = new Uint8Array(bytes.length + 12 * bones.length);
    bones.forEach((b, i) => { if (!Number.isFinite(b.raw === undefined ? b.length : b.raw)) throw new Error('bone ' + (n + i) + ' has a length that is not a number: nothing was saved'); });
    (lengths || []).forEach(l => { if (!Number.isFinite(l.to)) throw new Error('bone ' + l.bone + ' has a new length that is not a number: nothing was saved'); });
    out.set(bytes.subarray(0, at)); put32(out, 12, n + bones.length); const dv = new DataView(out.buffer);
    (lengths || []).forEach(l => { const o = 56 + 12 * l.bone; dv.setFloat32(o, dv.getFloat32(o, true) > 0 ? l.to : -l.to, true); });
    bones.forEach((b, i) => { const o = at + 12 * i; dv.setInt32(o, b.parent, true); dv.setFloat32(o + 4, b.raw === undefined ? -b.length : b.raw, true); dv.setUint32(o + 8, b.part ? 1 : 0, true); });
    out.set(bytes.subarray(at), at + 12 * bones.length); return out;
  }
  const plainNumber = v => { const f = Math.fround(v); for (let p = 1; p < 10; p++) { const x = Number(f.toPrecision(p)); if (Math.fround(x) === f) return x; } return f; };   // a stored length, as few digits as say it
  // the old bones as [[parent, stored length]] with the recipe's new lengths in place
  function pairsOf(sk, r) { const p = sk.bones.slice(0, r ? r.base : undefined).map(b => [b.parent, b.length]); if (r) (r.lengths || []).forEach(l => { if (p[l.bone]) p[l.bone][1] = Math.fround(p[l.bone][1] > 0 ? l.to : -l.to); }); return p; }
  // the part file of bone n: two letters counted from AM; a prefix such as "ZC" in front
  function partName(prefix, n) {                             // prefix "": a model whose files are named aa, ab, .. (small letters)
    const v = 12 + n, s = String.fromCharCode(65 + Math.floor(v / 26), 65 + v % 26);
    return prefix + (prefix === prefix.toLowerCase() ? s.toLowerCase() : s);
  }
  // may bone n carry a part file? -> null, or why not
  function partClash(prefix, n, weapons) {
    if (n >= WEAPON_BONE && n < WEAPON_BONE + Math.min(weapons, 16)) return 'bone ' + n + '\'s part file would be ' + partName(prefix, n) + ', which is this model\'s weapon ' + (n - WEAPON_BONE);
    if (n > 99) return 'the game reads two digits of a part\'s number only: bone ' + n + ' would get bone ' + n % 100 + '\'s part';
    if (n === DA_BONE) return 'bone ' + n + '\'s part file would be ' + partName(prefix, n) + ', which is the animation file';
    return null;
  }

  /* ------------------------------------------------------------------ the recipe
     { base: how many bones the model had, check, bones: [{parent, length, turn: [x, y, z], part, name}],
       chains: [{first, last, strength}] (indexes into bones; together they cover every bone, in order), loops: [numbers] | null,
       lengths: [{bone, from, to}] of old bones, stretch: their parts too, feet: [bones] kept at their height | null, stand: how high the model's middle is over them in the stance, weapon: {bone, at} the bone that
       holds the weapon and how far from its end the weapon is in the stance | null }. A chain with kimera: true has the tick. The numbers
       in a recipe (base + index) are not always the numbers in the files: a ticked chain may need bones before its own (planOf().number) */
  function newRecipe(aaBytes) { const n = u32(asBytes(aaBytes), 12); return { base: n, check: checkOf(aaBytes, n), bones: [], chains: [], loops: null, lengths: [], stretch: false, feet: null, stand: 0, weapon: null }; }
  const hasWork = r => !!r && (r.bones.length > 0 || (r.lengths || []).length > 0);
  const clone = r => JSON.parse(JSON.stringify(r));
  const strengthWord = s => (s === 0 ? 'still' : s === GENTLE ? 'gentle' : s === STRONG ? 'strong' : s + '%');
  function writeRecipe(r) {
    const L = ['bones 1', 'skeleton = ' + r.base + ' bones, check ' + r.check];
    r.bones.forEach(b => L.push('bone = parent ' + b.parent + '  length ' + b.length + '  turn ' + b.turn.join(' ') + '  part ' + (b.part ? 'yes' : 'no') + '  name ' + b.name));
    r.chains.forEach(c => L.push('move = ' + r.bones[c.first].name + '-' + r.bones[c.last].name + ' ' + strengthWord(c.strength)));
    r.chains.forEach(c => { if (c.kimera) L.push('kimera = ' + r.bones[c.first].name + '-' + r.bones[c.last].name); });
    (r.lengths || []).forEach(l => L.push('length = bone ' + l.bone + '  from ' + l.from + '  to ' + l.to));
    if ((r.lengths || []).length) { if (r.stretch) L.push('stretch = yes'); if (r.feet && r.feet.length) L.push('feet = ' + r.feet.join(' ') + ' at ' + r.stand); if (r.weapon) L.push('weapon = bone ' + r.weapon.bone + ' at ' + r.weapon.at); }
    if (r.loops) L.push('loops = ' + r.loops.map(hex).join(' '));
    return L.join('\n') + '\n';
  }
  function readRecipe(text) {
    const r = { base: 0, check: '', bones: [], chains: [], loops: null, lengths: [], stretch: false, feet: null, stand: 0, weapon: null }, moves = [], ticks = [], names = new Map(), notes = []; let first = true;
    String(text).replace(/^﻿/, '').split(/\r\n|\r|\n/).forEach((raw, k) => {
      const line = raw.replace(/#.*$/, '').trim(), no = 'line ' + (k + 1) + ': '; if (!line) return;
      const bad = t => { throw new Error(no + t); };
      if (first) {
        first = false; const v = /^bones\s+(\d+)$/.exec(line);
        if (!v) throw new Error('not a recipe of this page: its first line must be "bones 1"');
        if (v[1] !== '1') throw new Error('this recipe is of a newer kind (bones ' + v[1] + '): this page reads "bones 1"');
        return;
      }
      const m = /^(\w+)\s*=\s*(.*)$/.exec(line); if (!m) bad('"' + line + '" is not understood');
      const v = m[2]; let q;
      if (m[1] === 'skeleton') {
        if (r.check) bad('a second "skeleton" line');
        if (!(q = /^(\d+)\s+bones,\s*check\s+([0-9A-Fa-f]{8})$/.exec(v))) bad('should read "skeleton = 47 bones, check 1234ABCD"');
        r.base = +q[1]; r.check = q[2].toUpperCase();
      } else if (m[1] === 'bone') {
        if (!r.check) bad('the "skeleton" line must come before the bones');
        if (!(q = /^parent\s+(\d+)\s+length\s+(\d+(?:\.\d+)?)\s+turn\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+part\s+(yes|no)\s+name\s+(\S+)$/.exec(v))) bad('should read "bone = parent 0  length 185  turn 3632 832 0  part yes  name wing1"');
        const me = r.base + r.bones.length, given = [+q[3], +q[4], +q[5]], turn = given.map(snapTurn);
        if (+q[1] >= me) bad('bone ' + me + ' cannot hang from bone ' + q[1] + ': a parent must come before it');
        if (!(+q[2] > 0 && +q[2] <= 20000)) bad('the length must be more than 0 and at most 20000');
        if (!/^\w+$/.test(q[7])) bad('the name "' + q[7] + '" may hold letters, digits and _ only');
        if (names.has(q[7])) bad('two bones are named "' + q[7] + '"');
        if (given.some((t, i) => imod(t, 4096) !== turn[i])) notes.push(no + 'the turn was moved to the nearest step of ' + SNAP + ' (' + turn.join(' ') + ')');
        names.set(q[7], r.bones.length); r.bones.push({ parent: +q[1], length: +q[2], turn, part: q[6] === 'yes', name: q[7] });
      } else if (m[1] === 'move') {
        if (!(q = /^(\w+)(?:\s*-\s*(\w+))?\s+(still|gentle|strong|(\d+)%?)$/.exec(v))) bad('should read "move = wing1-wing3 gentle" (or still, strong, or a number such as 150%)');
        moves.push({ from: q[1], to: q[2] || q[1], strength: q[3] === 'still' ? 0 : q[3] === 'gentle' ? GENTLE : q[3] === 'strong' ? STRONG : +q[4], bad });
      } else if (m[1] === 'kimera') {
        if (!(q = /^(\w+)(?:\s*-\s*(\w+))?$/.exec(v))) bad('should read "kimera = wing1-wing3"'); ticks.push({ from: q[1], to: q[2] || q[1], bad });
      } else if (m[1] === 'length') {
        if (!r.check) bad('the "skeleton" line must come before the lengths');
        if (!(q = /^bone\s+(\d+)\s+from\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)$/.exec(v))) bad('should read "length = bone 12  from 130.5  to 150"');
        const l = { bone: +q[1], from: +q[2], to: +q[3] }, why = l.bone >= r.base ? 'the model has no bone ' + l.bone : lengthProblem(l.from, l.to); if (why) bad(why);
        if (r.lengths.some(x => x.bone === l.bone)) bad('a second length for bone ' + l.bone); r.lengths.push(l);
      } else if (m[1] === 'stretch') { if (!/^(yes|no)$/.test(v)) bad('"stretch" takes yes or no'); r.stretch = v === 'yes';
      } else if (m[1] === 'feet') {
        if (!v) { notes.push(no + '"feet" was empty, so no feet were kept. Tick "keep the feet on the floor" again, or write the bones of the feet in the feet field.'); return; }
        const y = /^([\d\s]+?)\s+at\s+(\d+)$/.exec(v), w = y ? y[1].split(/\s+/) : []; if (!w.length || !w.every(x => +x < r.base)) bad('should read "feet = 17 22 at 470": bones of the model, and how high its middle is over them'); r.stand = +y[2]; r.feet = Array.from(new Set(w.map(Number))).sort((a, b) => a - b);
      } else if (m[1] === 'weapon') {
        if (!(q = /^bone\s+(\d+)\s+at\s+(\d+(?:\.\d+)?)$/.exec(v)) || +q[1] >= r.base) bad('should read "weapon = bone 12 at 0.9", with a bone of the model'); r.weapon = { bone: +q[1], at: +q[2] };
      } else if (m[1] === 'loops') {
        const w = v.split(/\s+/).filter(Boolean); if (!w.every(x => /^[0-9A-Fa-f]{1,2}$/.test(x))) bad('"loops" takes animation numbers in hex, such as 00 01 0c');
        r.loops = Array.from(new Set(w.map(x => parseInt(x, 16)))).sort((a, b) => a - b);
      } else bad('this page does not know "' + m[1] + ' = ..". The recipe may come from a newer Skeleton Master: open it there');
    });
    if (first) throw new Error('the recipe is empty');
    if (!r.check) throw new Error('the recipe has no "skeleton" line');
    r.lengths.sort((a, b) => a.bone - b.bone); if (!r.bones.length && !r.lengths.length) throw new Error('the recipe holds no bones and no lengths');
    const owner = r.bones.map(() => null);
    moves.forEach(v => {
      const a = names.get(v.from), b = names.get(v.to);
      if (a === undefined || b === undefined) v.bad('there is no bone named "' + (a === undefined ? v.from : v.to) + '"');
      if (b < a) v.bad(v.from + ' comes after ' + v.to);
      if (v.strength > STRENGTH_MAX) v.bad('the movement can be ' + STRENGTH_MAX + '% at most');
      for (let i = a; i <= b; i++) {
        if (i > a && r.bones[i].parent !== r.base + i - 1) v.bad(r.bones[i].name + ' does not hang from ' + r.bones[i - 1].name + ': a movement goes along one chain');
        if (owner[i]) v.bad(r.bones[i].name + ' already has a movement'); owner[i] = v;
      }
      r.chains.push({ first: a, last: b, strength: v.strength });
    });
    for (let i = 0; i < r.bones.length; i++) if (!owner[i]) {   // bones without a line: still
      let j = i; while (j + 1 < r.bones.length && !owner[j + 1] && r.bones[j + 1].parent === r.base + j) j++;
      r.chains.push({ first: i, last: j, strength: 0 }); i = j;
    }
    r.chains.sort((a, b) => a.first - b.first);
    ticks.forEach(t => { const a = names.get(t.from), b = names.get(t.to), c = r.chains.find(x => x.first === a && x.last === b); if (!c) t.bad('there is no chain from ' + t.from + ' to ' + t.to); c.kimera = true; });
    r.notes = notes; return r;
  }
  // a new length for an old bone -> null, or why not
  function lengthProblem(from, to) {
    if (!(from >= 1)) return 'that bone has no length of its own: it is only a joint';
    if (!isFinite(to) || to < 1 || to > 5000) return 'a length must be from 1 to 5000 (a person is about 950 tall)';
    if (to > 4 * from || to < from / 4) return 'the new length must be from a quarter to 4 times the old one (' + from + ')';
    return null;
  }
  // new lengths on the old bones: list = [[bone, to | null: as it was]]
  function setLengths(r, sk, list) {
    r = clone(r); const now = new Map((r.lengths || []).map(l => [l.bone, l]));
    list.forEach(([bone, to]) => {
      const from = plainNumber(Math.abs(sk.bones[bone].length)), t = to === null ? from : plainNumber(to), why = lengthProblem(from, t); if (why && to !== null) throw new Error('Bone ' + bone + ': ' + why + '.');
      if (t === from) now.delete(bone); else now.set(bone, { bone, from, to: t });
    });
    r.lengths = Array.from(now.values()).sort((a, b) => a.bone - b.bone); return r;
  }
  /* what stands in the way (problems: nothing is saved) and what to know (warnings; red: the important ones) */
  function checkRecipe(r, aaBytes, prefix) {
    const problems = [], warnings = [], red = [], lengths = r.lengths || []; let n = r.base + r.bones.length, plan = null;
    if (aaBytes) {
      const sk = readSkeleton(aaBytes); if (sk.count >= r.base) { plan = planOf(r, pairsOf(sk, r)); n = r.base + plan.bones.length; }
      const back = sk.count === n && hasWork(r) ? writeSkeleton(aaBytes, [], lengths.map(l => ({ bone: l.bone, to: l.from }))) : null;
      if (sk.count < 2) problems.push('This model has ' + (sk.count === 1 ? 'one bone' : 'no bones') + ': bones cannot be added to it (its records are of another kind).');
      else if (back && checkOf(back, r.base) === r.check && (sk.count !== r.base || checkOf(aaBytes, r.base) !== r.check)) problems.push('This skeleton already has these ' + (r.bones.length ? 'bones (' + n + ')' : 'lengths') + '. Start again from the old files to change them.');
      else if (sk.count !== r.base || checkOf(aaBytes, sk.count) !== r.check) problems.push('The recipe is for another skeleton: it was made on one of ' + r.base + ' bones, check ' + r.check + '; this one has ' + sk.count + ', check ' + checkOf(aaBytes, sk.count) + '.');
      if (plan) r.bones.forEach((b, i) => { const c = b.part && partClash(prefix || 'xx', plan.number[i], sk.weapons); if (c) problems.push(b.name + ' cannot have a part of its own: ' + c + '. Take its tick off "Part": a bone without a part is fine there.'); });
      if (sk.count === r.base) lengths.forEach(l => { const why = lengthProblem(plainNumber(Math.abs(sk.bones[l.bone].length)), l.to); if (why) problems.push('Bone ' + l.bone + ': ' + why + '.'); });
    }
    if (n > MOST) problems.push(n + ' bones: ' + MOST + ' is the most a model can have.');
    if (r.bones.length && n > PLAIN_MAX) red.push(n + ' bones: more than the plain game can hold (' + PLAIN_MAX + '). This model needs SpellExt with "breaking_limits = on" and "wide_skeletons = on". Without them the game overwrites its own memory and can crash.');
    if (r.bones.length) {
      const ticked = r.chains.some(c => c.kimera), wrong = plan ? r.bones.filter((b, i) => !plan.right[plan.number[i]]).map(b => b.name) : ticked ? [] : r.bones.map(b => b.name);
      if (wrong.length) warnings.push('Kimera 0.96/0.97 (and KimeraCS without our patch) draws ' + (wrong.length === r.bones.length ? 'bones added at the end' : listed(wrong)) + ' in the wrong place; KimeraCS -Patched- draws them right, and so does the game. Do not "correct" the model there.' + (ticked ? '' : ' The tick "Works in Kimera 0.96/0.97" on a chain cures it.'));
      if (!wrong.length) warnings.push('Every new bone is in its right place in Kimera 0.96/0.97 too.');
      if (plan && plan.chains.some(c => c.extra || c.straight)) warnings.push('If you change the movement of an animation in Kimera later, the chains with the tick do not go along: they hold a copy of the movement of the bone they hang from. Change the old files instead and make the new ones here again.');
    }
    return { problems, warnings, red, plan };
  }

  /* ------------------------------------------------------------------ the bones as the files get them
     pairs: the old bones [[parent, stored length]], new lengths in place. -> { bones: [{ parent, length, raw, part, name, kind, of }], in file order
     (their numbers: base + index), number: recipe bone -> its number in the files, chains: [{ extra: bones it costs, open, straight }], right: number ->
     does Kimera 0.96/0.97 find its parent }. kind: 'own' (its turns are the recipe's) | 'copy' (of bone `of`: the same bits) | 'straight' (the first
     bone of a chain, from the root's place straight to where it ends) | 'aimed' (hangs from one that is straight: worked out so that its end is right) */
  function planOf(r, pairs) {
    const base = r.base, bones = [], number = [], chains = [], right = [], rep = [], own = [], stack = [], at = i => (i < base ? { parent: pairs[i][0], raw: pairs[i][1] } : Object.assign({ raw: -bones[i - base].length }, bones[i - base]));
    const walk = i => { const p = at(i).parent; while (stack.length && stack[stack.length - 1] !== p) stack.pop(); right[i] = p < 0 || (stack.length > 0 && right[p] === true); stack.push(i); };   // KimeraCS's walk (FF7BattleSkeleton.cs, joint_stack); its first entry, -1, is the empty stack here
    const put = b => { bones.push(b); walk(base + bones.length - 1); return base + bones.length - 1; };
    for (let i = 0; i < base; i++) { walk(i); rep[i] = i; own[i] = true; }
    r.chains.forEach((c, ci) => {
      const b0 = r.bones[c.first], p = b0.parent < base ? b0.parent : number[b0.parent - base], info = { extra: 0, open: false, straight: false }; let from = p, first = null;
      if (c.kimera) {
        const line = []; for (let q = p; q >= 0; q = at(q).parent) line.unshift(q);
        let k = line.length - 1, top = -1; for (; k >= 0; k--) { const e = stack.find(x => rep[x] === rep[line[k]] && right[x]); if (e !== undefined) { top = e; break; } }
        const v = add([0, 0, at(p).raw], R.app(R.fromAngles(b0.turn[0], b0.turn[1], b0.turn[2]), [0, 0, -b0.length])), L = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
        if (k === line.length - 1) { info.open = true; from = top; }
        else if (k < 0 && line.length === 1 && own[p] && !b0.part && L >= 1) { info.straight = true; from = -1; first = { length: M.pyRound(L * 100) / 100, way: scale(v, 1 / L) }; }
        else { from = top; for (k++; k < line.length; k++) { const q = line[k], a = at(q); from = put({ parent: from, raw: a.raw, length: Math.abs(a.raw), part: false, name: b0.name + '_copy' + (++info.extra), kind: 'copy', of: q }); rep[from] = rep[q]; own[from] = own[q]; } }
      }
      for (let i = c.first; i <= c.last; i++) {
        const b = r.bones[i], s = i === c.first && first, up = i === c.first ? from : number[i - 1], n = put({ parent: up, length: s ? s.length : b.length, part: b.part, name: b.name, kind: s ? 'straight' : up < 0 || own[up] ? 'own' : 'aimed', way: s ? s.way : undefined, bone: i });
        number.push(n); rep[n] = n; own[n] = bones[n - base].kind === 'own';
      }
      chains[ci] = info;
    });
    return { bones, number, chains, right };
  }
  // the new skeleton file of a recipe
  function buildSkeleton(aaBytes, r) { return writeSkeleton(aaBytes, planOf(r, pairsOf(readSkeleton(aaBytes), r)).bones, r.lengths); }
  // the recipe with the first bone of a straight chain marked: it is held still, for a straight bone cannot change its length
  function heldRecipe(r, plan) { return plan.chains.some(c => c.straight) ? Object.assign({}, r, { chains: r.chains.map((c, i) => (plan.chains[i].straight ? Object.assign({}, c, { held: true }) : c)) }) : r; }

  /* ------------------------------------------------------------------ making and changing chains */
  const snapTurn = a => imod(M.pyRound(a / SNAP) * SNAP, 4096);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.sqrt(dot(a, a));
  /* joints: points in the parent bone's own directions, measured from its end -> [{length, turn}]; each bone's own -Z points
     at its joint, from where the snapped bones before it really end */
  function bonesFromJoints(joints) {
    let Rp = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at = [0, 0, 0];
    return joints.map(j => {
      const v = sub(j, at), L = len(v); let turn = [0, 0, 0];
      if (L > 1e-6) { const z = scale(R.app(R.tr(Rp), v), -1 / L); turn = [M.asin(Math.max(-1, Math.min(1, -z[1]))), M.atan2(z[0], z[2]), 0].map(t => snapTurn(t / R.U)); }
      const length = Math.max(1, M.pyRound(L)); Rp = R.mul(Rp, R.fromAngles(turn[0], turn[1], turn[2])); at = add(at, R.app(Rp, [0, 0, -length]));
      return { length, turn };
    });
  }
  function jointsFromBones(bones) {                          // the other way: where each bone of a chain ends, in the parent's directions
    let Rp = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at = [0, 0, 0];
    return bones.map(b => { Rp = R.mul(Rp, R.fromAngles(b.turn[0], b.turn[1], b.turn[2])); at = add(at, R.app(Rp, [0, 0, -b.length])); return at; });
  }
  /* which way the model faces in a pose, from its toes: low, flat bones, all pointing one way. -> a unit direction on the floor, sure: true | false */
  function frontOf(sk, frame) {
    const p = poseBones(sk, frame, null), ys = p.map(b => b[1][1]), low = Math.max.apply(null, ys), tall = Math.max(1, low - Math.min.apply(null, ys)); let s = [0, 0, 0], n = 0;
    p.forEach((b, i) => { const L = Math.abs(sk[i][1]), d = scale([b[0][0][2], 0, b[0][2][2]], sk[i][1] < 0 ? -1 : 1), flat = len(d); if (L > tall * 0.02 && L < tall * 0.2 && b[1][1] > low - tall * 0.1 && flat > 0.7) { s = add(s, scale(d, 1 / flat)); n++; } });
    return n && len(s) > 0.5 * n ? { dir: scale(s, 1 / len(s)), sure: true } : { dir: [0, 0, -1], sure: false };
  }
  /* the model's right / back / up as three directions in the parent bone's own axes. how: 'bone' = the parent's own axes, each named by the
     direction it lies nearest; 'model' = the standing model's own directions. turnFront: degrees added to where the front is */
  function directions(sk, frame, parent, how, turnFront) {
    const f = frontOf(sk, frame), t = (turnFront || 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const front = [f.dir[0] * c - f.dir[2] * s, 0, f.dir[0] * s + f.dir[2] * c], up = [0, -1, 0], right = R.cross(front, up), P = poseBones(sk, frame, null)[parent][0], In = R.tr(P);
    const want = { up: R.app(In, up), right: R.app(In, right), back: R.app(In, scale(front, -1)) };
    if (how === 'model') return Object.assign(want, { sure: f.sure });
    const out = { sure: f.sure }, free = [0, 1, 2], left = ['up', 'right', 'back'];
    while (left.length) {                                    // the clearest match first
      let best = null; left.forEach(w => free.forEach(a => { const v = want[w][a]; if (!best || Math.abs(v) > Math.abs(best.v)) best = { w, a, v }; }));
      const d = [0, 0, 0]; d[best.a] = best.v < 0 ? -1 : 1; out[best.w] = d; left.splice(left.indexOf(best.w), 1); free.splice(free.indexOf(best.a), 1);
    }
    return out;
  }
  /* o: { parent, count, offset: [right, back, up], reach: 'bone' (the first bone runs from the parent's end through the offset) |
     'link' (an extra bone without a part goes there), lengths: [one or count numbers], dir: [right, back, up], bendUp, bendBack: degrees a joint,
     parts, name, strength }, D: directions() -> { bones (without their real parents), count } */
  function chainBones(o, D) {
    const nums = [].concat(o.offset, o.lengths, o.dir, [o.bendUp, o.bendBack]);
    if (!nums.every(isFinite)) throw new Error('One of the chain\'s numbers is missing or not a number.');
    if (!(Number.isInteger(o.count) && o.count >= 1 && o.count <= MOST)) throw new Error('The number of bones must be a whole number from 1 up.');
    if (o.lengths.length !== 1 && o.lengths.length !== o.count) throw new Error('Give one length for all, or ' + o.count + ' lengths, one for each bone (there are ' + o.lengths.length + ').');
    if (!o.lengths.every(l => l >= 1 && l <= 5000)) throw new Error('A bone\'s length must be from 1 to 5000 (a person is about 950 tall).');
    if (Math.abs(o.bendUp) > 120 || Math.abs(o.bendBack) > 120) throw new Error('The bend must be from -120 to 120 degrees a joint.');
    if (o.offset.some(v => Math.abs(v) > 5000)) throw new Error('The start can be 5000 away at most.');
    if (len(o.dir) < 1e-6) throw new Error('The direction is 0 0 0: give at least one number.');
    const mix = v => add(add(scale(D.right, v[0]), scale(D.back, v[1])), scale(D.up, v[2]));
    const bend = (d, to, deg) => (deg ? R.app(R.swing(d, deg < 0 ? scale(to, -1) : to, Math.abs(deg) * Math.PI / 180), d) : d);
    const start = mix(o.offset), joints = []; let at = start, d = R.norm(mix(o.dir));
    const link = o.reach === 'link' && len(start) >= 1; if (link) joints.push(start);
    for (let i = 0; i < o.count; i++) { if (i) { d = bend(d, D.up, o.bendUp); d = bend(d, D.back, o.bendBack); } at = add(at, scale(d, o.lengths[o.lengths.length === 1 ? 0 : i])); joints.push(at); }
    return bonesFromJoints(joints).map((b, i) => Object.assign(b, { part: !!o.parts && !(link && i === 0) }));
  }
  function freeName(r, stem, count) {                        // a stem whose names stem1 .. stemN are all free
    stem = String(stem || '').replace(/\W+/g, '_') || 'bone'; const have = new Set(r.bones.map(b => b.name)); let s = stem, k = 2;
    const taken = () => { for (let i = 1; i <= count; i++) if (have.has(s + i)) return true; return false; };
    while (taken()) s = stem + '_' + k++ + '_'; return s;
  }
  // parts that the names forbid are taken off, by the bones' numbers in the files (info.pairs: the old bones; without them, no chain has the tick)
  function fixParts(r, info, refused) { const num = info.pairs && r.chains.some(c => c.kimera) ? planOf(r, info.pairs).number : null; r.bones.forEach((b, i) => { const c = b.part && partClash(info.prefix, num ? num[i] : r.base + i, info.weapons); if (c) { b.part = false; refused.push(c); } }); return r; }
  /* adds a chain at the end; parts that the names forbid are left off. -> { recipe, chain: its number, refused: [why] } */
  function addChain(r, parent, bones, o, info) {
    r = clone(r); const first = r.bones.length, n = r.base + first;
    if (!(Number.isInteger(parent) && parent >= 0 && parent < n)) throw new Error('There is no bone ' + parent + ' to hang the chain from.');
    const stem = freeName(r, o.name, bones.length), refused = [];
    bones.forEach((b, i) => r.bones.push({ parent: i ? n + i - 1 : parent, length: b.length, turn: b.turn.slice(), part: b.part, name: stem + (i + 1) }));
    r.chains.push(Object.assign({ first, last: first + bones.length - 1, strength: o.strength }, o.kimera ? { kimera: true } : {}));
    const all = r.base + (info.pairs ? planOf(r, info.pairs).bones.length : r.bones.length); if (all > MOST) throw new Error(all + ' bones: ' + MOST + ' is the most a model can have.');
    fixParts(r, info, refused); return { recipe: r, chain: r.chains.length - 1, refused };
  }
  // the tick "Works in Kimera 0.96/0.97"
  function setKimera(r, chain, on, info) { r = clone(r); const refused = []; if (on) r.chains[chain].kimera = true; else delete r.chains[chain].kimera; return { recipe: fixParts(r, info, refused), refused }; }
  /* takes a bone out, with everything that hangs from it; the bones after it get new numbers. info as in addChain: a bone whose new
     number is a weapon's name loses its part. -> { recipe, gone: names, renumbered, refused } */
  function removeBone(r, index, info) {
    r = clone(r); const out = new Set([r.base + index]); r.bones.forEach((b, i) => { if (out.has(b.parent)) out.add(r.base + i); });
    const now = new Map(); let k = r.base; r.bones.forEach((b, i) => { if (!out.has(r.base + i)) now.set(r.base + i, k++); });
    const gone = r.bones.filter((b, i) => out.has(r.base + i)).map(b => b.name), refused = [], renumbered = Array.from(now).some(([a, b]) => a !== b);
    r.chains = r.chains.map(c => { const keep = []; for (let i = c.first; i <= c.last; i++) if (now.has(r.base + i)) keep.push(now.get(r.base + i) - r.base); return keep.length ? Object.assign({}, c, { first: keep[0], last: keep[keep.length - 1] }) : null; }).filter(Boolean);
    r.bones = r.bones.filter((b, i) => !out.has(r.base + i)); r.bones.forEach(b => { if (b.parent >= r.base) b.parent = now.get(b.parent); }); fixParts(r, info, refused);
    return { recipe: r, gone, renumbered, refused };
  }
  /* new shapes for a chain's bones, their number, names and parts kept as far as they go. Bones hanging from a dropped end go with it. */
  function replaceChain(r, chain, bones, info) {
    const c = r.chains[chain], old = c.last - c.first + 1; let out = clone(r), refused = [];
    for (let i = 0; i < Math.min(old, bones.length); i++) Object.assign(out.bones[c.first + i], { length: bones[i].length, turn: bones[i].turn.slice() });
    if (bones.length < old) { const x = removeBone(out, c.first + bones.length, info); return { recipe: x.recipe, refused: x.refused, gone: x.gone }; }
    if (bones.length > old) {
      const at = c.last + 1, more = bones.length - old, stem = out.bones[c.first].name.replace(/\d+$/, '') || 'bone', have = new Set(out.bones.map(b => b.name)); let k = old + 1;
      if (r.base + r.bones.length + more > MOST) throw new Error((r.base + r.bones.length + more) + ' bones: ' + MOST + ' is the most a model can have.');
      out.bones.forEach(b => { if (b.parent >= r.base + at) b.parent += more; }); out.chains.forEach((x, i) => { if (i > chain) { x.first += more; x.last += more; } }); out.chains[chain].last += more;
      const fresh = bones.slice(old).map((b, i) => { while (have.has(stem + k)) k++; have.add(stem + k); return { parent: r.base + at + i - 1, length: b.length, turn: b.turn.slice(), part: b.part, name: stem + k }; });
      out.bones.splice(at, 0, ...fresh);
    }
    fixParts(out, info, refused); return { recipe: out, refused, gone: [] };
  }
  // a chain's bones turned over to the other side: `side` is the parent's own axis (a unit direction) that points to it
  function mirrorBones(bones, side) { return bonesFromJoints(jointsFromBones(bones).map(j => sub(j, scale(side, 2 * dot(j, side))))).map((b, i) => Object.assign(b, { part: bones[i].part })); }

  /* ------------------------------------------------------------------ posing and movement */
  // world turning and end of the bones in `need` (null: all), as retarget_core's poseRaw works them out
  function poseBones(sk, frame, need) {
    const a = frame.ang, R0 = R.fromAngles(a[0], a[1], a[2]), w = [];
    for (let i = 0; i < sk.length; i++) {
      if (need && !need.has(i)) { w.push(null); continue; }
      const p = sk[i][0], Rp = p < 0 ? R0 : w[p][0], Pp = p < 0 ? frame.pos : w[p][1], T = R.mul(Rp, R.fromAngles(a[3 * i + 3], a[3 * i + 4], a[3 * i + 5])), e = R.app(T, [0, 0, sk[i][1]]);
      w.push([T, [Pp[0] + e[0], Pp[1] + e[1], Pp[2] + e[2]]]);
    }
    return w;
  }
  const along = (list, u) => { const x = u * 3; if (x <= 1) return list[0]; const i = Math.min(1, Math.floor(x - 1)), t = x - 1 - i; return list[i] + (list[i + 1] - list[i]) * t; };
  const LAG = [1, 2, 3], LEAN = [0.25, 0.5, 0.7], LIMIT = [6, 16, 24], BEAT = [1, 2.5, 4], LEAN_MOST = 0.95, LIMIT_MOST = 60;
  /* the new bones' angles in every frame. sk: the OLD skeleton as [[parent, length]]; mult: 1 for a 15 frames/s file, 4 for 60. In a 60
     file every fourth frame is worked out as in the 15 one, and the ones between lie evenly between them: so the two move alike, and what
     the cap does in one it does in the other. Frames after the last fourth (some converters hold the last one) are at rest, as it is */
  function sway(frames, sk, r, mult, loop) {
    const n = frames.length; if (mult === 1 || n < 2) return sway15(frames, sk, r, loop, 1);
    const keys = []; for (let f = 0; f < n; f += mult) keys.push(f);
    const m = keys.length, a = sway15(keys.map(f => frames[f]), sk, r, loop, loop ? (n - keys[m - 1]) / mult : 1), rest = [].concat.apply([], r.bones.map(b => b.turn)), out = frames.map(() => rest.slice());
    r.bones.forEach((b, k) => {
      const H = R.fromAngles(b.turn[0], b.turn[1], b.turn[2]), v = a.map(x => away(H, b.turn, x, 3 * k)); v.push([0, 0, 0]);
      let near = b.turn;
      for (let j = 0; j < m; j++) {
        const to = j + 1 < m ? keys[j + 1] : loop ? n : keys[j] + 1; near = a[j].slice(3 * k, 3 * k + 3);
        for (let f = keys[j]; f < to; f++) { if (f > keys[j]) { const t = (f - keys[j]) / (to - keys[j]); near = turned(H, b.turn, [0, 1, 2].map(x => v[j][x] + (v[j + 1][x] - v[j][x]) * t), near); } out[f][3 * k] = near[0]; out[f][3 * k + 1] = near[1]; out[f][3 * k + 2] = near[2]; }
      }
    });
    return out;
  }
  // short: how long the last step is, as a part of a whole one (a repeating 60 frames/s animation may end between two fourths)
  function sway15(frames, sk, r, loop, short) {
    const n = frames.length, N = r.bones.length, out = frames.map(() => new Array(3 * N)), rest = r.bones.map(b => b.turn);
    if (r.chains.every(c => !c.strength) || n < 2) return frames.map(() => [].concat.apply([], rest));
    const need = new Set(); r.chains.forEach(c => { for (let p = r.bones[c.first].parent; p >= 0 && p < r.base; p = sk[p][0]) need.add(p); });
    const world = frames.map(f => { const w = poseBones(sk, f, need); for (let i = 0; i < N; i++) w.push(null); return w; });
    const end = loop ? n : n - 1, fade = 4, beats = Math.max(1, M.pyRound(n / 30)), beating = n >= 8;
    for (const c of r.chains) {
      const k0 = c.first, K = c.last - c.first + 1, s = c.strength / 100, base = r.bones[k0].parent, tips = [];
      if (s) for (let f = 0; f < n; f++) {                   // where the tips are when the chain is stiff
        let W = world[f][base][0], P = world[f][base][1]; const t = [];
        for (let k = 0; k < K; k++) { const b = r.bones[k0 + k]; W = R.mul(W, R.fromAngles(b.turn[0], b.turn[1], b.turn[2])); const e = R.app(W, [0, 0, -b.length]); P = [P[0] + e[0], P[1] + e[1], P[2] + e[2]]; t.push(P); }
        tips.push(t);
      }
      for (let f = 0; f < n; f++) {
        let W = world[f][base][0], P = world[f][base][1]; const ease = Math.min(1, f / fade, (end - f) / fade);
        for (let k = 0; k < K; k++) {
          const b = r.bones[k0 + k], i = 3 * (k0 + k); let q = b.turn, H = R.mul(W, R.fromAngles(b.turn[0], b.turn[1], b.turn[2]));
          if (s && ease > 0 && !(c.held && k === 0)) {
            const u = (k + 1) / K, t = Math.max(0, f - along(LAG, u)), j = Math.floor(t), v = t - j, a = tips[j][k], z = tips[Math.min(j + 1, n - 1)][k], lean = Math.min(LEAN_MOST, along(LEAN, u) * s);
            const held = R.app(H, [0, 0, -b.length]), want = [0, 1, 2].map(x => held[x] * (1 - lean) + (a[x] + (z[x] - a[x]) * v - P[x]) * lean);
            H = R.mul(R.swing(held, R.norm(want), Math.min(LIMIT_MOST, along(LIMIT, u) * s) * Math.PI / 180 * ease), H);
            if (beating) H = R.mul(H, R.fromAngles(along(BEAT, u) * s / 360 * 4096 * M.sin(2 * Math.PI * beats * f / end), 0, 0));
            const near = f ? out[f - 1].slice(i, i + 3) : b.turn; q = R.toAngles(R.mul(R.tr(W), H), near);
          }
          out[f][i] = q[0]; out[f][i + 1] = q[1]; out[f][i + 2] = q[2];
          const e = R.app(H, [0, 0, -b.length]); W = H; P = [P[0] + e[0], P[1] + e[1], P[2] + e[2]]; world[f][r.base + k0 + k] = [W, P];
        }
      }
      // the cap; what hangs from this chain is then worked from where its bones really are
      if (s) { let some = false; for (let k = k0; k <= c.last; k++) some = calm(out, 3 * k, r.bones[k].turn, CAP, loop, short) || some;
        if (some) for (let f = 0; f < n; f++) { let W = world[f][base][0], P = world[f][base][1]; for (let k = k0; k <= c.last; k++) { const q = out[f].slice(3 * k, 3 * k + 3), e = R.app(W = R.mul(W, R.fromAngles(q[0], q[1], q[2])), [0, 0, -r.bones[k].length]); P = [P[0] + e[0], P[1] + e[1], P[2] + e[2]]; world[f][r.base + k] = [W, P]; } } }
    }
    return out;
  }
  // a turning away from the resting one, as an axis times degrees; and back again to angles, the set closest to `near`
  function away(H, rest, o, i) {
    if (o[i] === rest[0] && o[i + 1] === rest[1] && o[i + 2] === rest[2]) return [0, 0, 0];
    const m = R.mul(R.tr(H), R.fromAngles(o[i], o[i + 1], o[i + 2])), a = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]], l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (l < 1e-9) return [0, 0, 0]; const k = M.atan2(l, m[0][0] + m[1][1] + m[2][2] - 1) * 180 / Math.PI / l; return [a[0] * k, a[1] * k, a[2] * k];
  }
  function turned(H, rest, v, near) {
    const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); if (!(l > 0)) return rest;
    const t = l * Math.PI / 180, c = M.cos(t), s = M.sin(t), u = 1 - c, x = v[0] / l, y = v[1] / l, z = v[2] / l;
    return R.toAngles(R.mul(H, [[u * x * x + c, u * x * y - s * z, u * x * z + s * y], [u * x * y + s * z, u * y * y + c, u * y * z - s * x], [u * x * z - s * y, u * y * z + s * x, u * z * z + c]]), near);
  }
  /* one bone held to `cap` degrees a frame: a pass forward from the resting start, then one backward from the resting end (a loop's end is
     its first frame, played again). Left alone, to the bit, when it is calm already. -> was anything held? */
  function calm(out, i, rest, cap, loop, short) {
    const n = out.length, H = R.fromAngles(rest[0], rest[1], rest[2]), v = out.map(o => away(H, rest, o, i)); if (loop) v.push([0, 0, 0]); const e = v.length - 1; v[e] = [0, 0, 0];
    const gap = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; return Math.sqrt(x * x + y * y + z * z); }, may = f => (f === e ? cap * short : cap);
    let wild = false; for (let f = 1; f <= e; f++) if (gap(v[f - 1], v[f]) > may(f)) wild = true; if (!wild) return false;
    const hold = (from, to, most) => { const g = gap(from, to); if (g <= most) return to; const k = most / g; return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]; };
    for (let f = 1; f < e; f++) v[f] = hold(v[f - 1], v[f], cap);
    for (let f = e - 1; f > 0; f--) v[f] = hold(v[f + 1], v[f], may(f + 1));
    let near = rest; for (let f = 0; f < n; f++) { near = turned(H, rest, v[f], near); out[f][i] = near[0]; out[f][i + 1] = near[1]; out[f][i + 2] = near[2]; }
    return true;
  }
  function turnBetween(a, b) {                               // degrees between two sets of angles
    const p = R.fromAngles(a[0], a[1], a[2]), q = R.fromAngles(b[0], b[1], b[2]); let t = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) t += p[i][j] * q[i][j];
    return Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180 / Math.PI;
  }
  function largestTurn(angles, r) { let w = { deg: 0, frame: 0, bone: 0 }; for (let f = 1; f < angles.length; f++) for (let k = 0; k < r.bones.length; k++) { const a = angles[f - 1].slice(3 * k, 3 * k + 3), b = angles[f].slice(3 * k, 3 * k + 3); if (same(a, b)) continue; const d = turnBetween(a, b); if (d > w.deg) w = { deg: d, frame: f, bone: r.base + k }; } return w; }
  /* a body record's frames with the new bones' turns against the bones they hang from (for the view and the converter). sk: the old bones, new
     lengths in place; fr.frames may be moved ones (liftOf) */
  function moved(fr, sk, r, mult, loop) { if (r.chains.some(c => c.kimera)) r = heldRecipe(r, planOf(r, sk)); const a = sway(fr.frames.slice(0, fr.game), sk, r, mult, loop), rest = [].concat.apply([], r.bones.map(b => b.turn)); while (a.length < fr.ends.length) a.push(rest); return a; }

  /* the turns of the plan's bones in every frame, from the recipe's (moved) -> { angles: [flat], copies: Map for appendTracks, worst: how far a bone's end is from
     where it would be without the tick, { off, frame, bone } }. `worst` counts rounding only: turns are stored in steps of 1 << key */
  function planTurns(plan, r, frames, sk, a, key) {
    const base = r.base, N = plan.bones.length, step = 1 << key, copies = new Map(), worst = { off: 0, frame: 0, bone: 0 }, q = v => imod(M.pyRound(v / step) * step, 4096);
    plan.bones.forEach((b, i) => { if (b.kind === 'copy') { let o = b.of; while (o >= base && plan.bones[o - base].kind === 'copy') o = plan.bones[o - base].of; if (o < base) copies.set(i, o + 1); } });
    const work = plan.bones.some(b => b.kind === 'straight' || b.kind === 'aimed'); let prev = null;
    const angles = frames.map((fr, f) => {
      const out = new Array(3 * N), set = (i, t) => { out[3 * i] = t[0]; out[3 * i + 1] = t[1]; out[3 * i + 2] = t[2]; }, src = b => (b.of < base ? fr.ang.slice(3 * b.of + 3, 3 * b.of + 6) : out.slice(3 * (b.of - base), 3 * (b.of - base) + 3));
      if (!work) { plan.bones.forEach((b, i) => set(i, b.kind === 'copy' ? src(b) : a[f].slice(3 * b.bone, 3 * b.bone + 3))); return out; }
      const w = poseBones(sk, fr, null), R0 = R.fromAngles(fr.ang[0], fr.ang[1], fr.ang[2]), aim = [];   // w: as the files hold it; aim: where the recipe's bones should be
      const from = i => (i < 0 ? [R0, fr.pos] : w[i]), go = (F, t, z) => { const T = R.mul(F[0], R.fromAngles(t[0], t[1], t[2])), e = R.app(T, [0, 0, z]); return [T, [F[1][0] + e[0], F[1][1] + e[1], F[1][2] + e[2]]]; };
      plan.bones.forEach((b, i) => {
        if (b.kind === 'copy') { const t = src(b); set(i, t); w.push(go(from(b.parent), t, b.raw)); return; }
        const k = b.bone, o = r.bones[k], t0 = a[f].slice(3 * k, 3 * k + 3), F = o.parent < base ? w[o.parent] : aim[o.parent - base], A = go(F, t0.map(q), -o.length); aim[k] = A; let t = t0;
        if (b.kind !== 'own') {
          const S = from(b.parent), near = prev ? prev.slice(3 * i, 3 * i + 3) : [0, 0, 0]; let T;
          if (b.kind === 'straight') T = R.mul(F[0], R.align([0, 0, -1], b.way));
          else { const d = sub(A[1], S[1]); T = R.mul(R.swing(R.app(A[0], [0, 0, -1]), R.norm(d), Math.PI), A[0]); }
          t = R.toAngles(R.mul(R.tr(S[0]), T), near).map(q);
        }
        set(i, t); w.push(go(from(b.parent), t.map(q), -b.length)); const off = len(sub(w[base + i][1], A[1])); if (off > worst.off) Object.assign(worst, { off, frame: f, bone: base + i });
      });
      prev = out; return out;
    });
    return { angles, copies, worst };
  }

  /* ------------------------------------------------------------------ what goes with a new length */
  const LYING = 0.1, STANDING = 0.3, HELD = 40, LOOSE = 140;
  /* how far the whole model must go up or down in each frame (whole numbers, y; up is negative) so that the feet stay where they were. The
     lowest of the feet counts (their bones' starts and ends), and the model's own middle (its root) where that is lower still: turned over in
     the air, nothing is moved. When the feet are nearly as high as the middle (lying, KO) the body rests on its trunk: the shift fades out from
     0.3 to 0.1 of its height over the feet in the stance (stand). It depends on the pose alone, so animations that joined still join, and 15 and 60 frames/s are alike. */
  function liftOf(frames, was, now, feet, stand) {
    const need = new Set(); feet.forEach(b => { for (let p = b; p >= 0; p = was[p][0]) need.add(p); });
    if (Array.from(need).every(b => was[b][1] === now[b][1])) return frames.map(() => 0);
    const low = (sk, fr) => lowest(sk, fr, feet, need);
    return frames.map(fr => { const a = low(was, fr), k = Math.max(0, Math.min(1, ((a - fr.pos[1]) / Math.max(1, stand) - LYING) / (STANDING - LYING))); return -M.pyRound((low(now, fr) - a) * k) || 0; });
  }
  function lowest(sk, fr, feet, need) { const w = poseBones(sk, fr, need); let y = fr.pos[1]; feet.forEach(b => { y = Math.max(y, w[b][1][1], sk[b][0] < 0 ? fr.pos[1] : w[sk[b][0]][1][1]); }); return y; }
  const standOf = (sk, frame, feet) => Math.max(1, Math.round(lowest(sk, frame, feet, null) - frame.pos[1]));
  const lifted = (frames, up) => (up.some(v => v) ? frames.map((fr, f) => ({ pos: [fr.pos[0], fr.pos[1] + up[f], fr.pos[2]], ang: fr.ang })) : frames);
  /* how far the weapon must go in each of its frames. body: the old frames, up: liftOf. In the hand (at most HELD further from the end of the
     bone that holds it than in the stance): with that end. Away from it (LOOSE further, or more): not. Between: a part of the way. A weapon
     carried elsewhere on the body (on the back) goes up and down with the body, one on the floor or far off does not. */
  function carryOf(weapon, body, up, was, now, hold, feet, mult) {
    /* whether it is in the hand is asked in every mult-th frame, and goes evenly between: a 60 frames/s copy can let the weapon drift from the hand between two
       poses of the 15 frames/s file (each was smoothed by itself), and that is not letting go */
    const all = (sk, fr) => poseBones(sk, fr, null), out = [], step = mult || 1, how = []; let held = 0; const at = f => body[Math.min(f, body.length - 1)], lift = f => up[Math.min(f, body.length - 1)];
    weapon.forEach((wf, f) => {                               // [in the hand, on the body], 0 to 1
      if (f % step) { how.push(null); return; } const fr = at(f), a = all(was, fr), d = len(sub(wf.pos, a[hold.bone][1])), k = Math.max(0, Math.min(1, (hold.at + LOOSE - d) / (LOOSE - HELD))); let rest = 0;
      if (k < 1) {
        let near = Infinity; a.forEach(b => { near = Math.min(near, len(sub(wf.pos, b[1]))); }); let low = fr.pos[1]; (feet || []).forEach(b => { low = Math.max(low, a[b][1][1]); });
        rest = Math.max(0, Math.min(1, (300 - near) / 150)) * Math.max(0, Math.min(1, (low - wf.pos[1] - 60) / 80));
      }
      how.push([k, rest]);
    });
    weapon.forEach((wf, f) => {
      const f0 = f - f % step, p = how[f0], q = how[f0 + step] || p, t = (f - f0) / step, k = p[0] + (q[0] - p[0]) * t, rest = p[1] + (q[1] - p[1]) * t, fr = at(f), y = lift(f); if (k === 1) held++;
      const e = all(was, fr)[hold.bone][1], n = all(now, { pos: [fr.pos[0], fr.pos[1] + y, fr.pos[2]], ang: fr.ang })[hold.bone][1];
      out.push([0, 1, 2].map(i => M.pyRound((n[i] - e[i]) * k + (i === 1 ? y * rest * (1 - k) : 0)) || 0));
    });
    return { by: out, held };
  }
  // the bone whose end is nearest the weapon in the stance (animation 00 and its weapon track), or null. -> { bone, at }
  function holderOf(sk, records) {
    const off = weaponOffset(sk), b = off && records[0] && records[off] && readFrames(records[0]), w = b && u32(records[off], 0) === 1 && readFrames(records[off]); if (!w || b.tracks !== sk.count + 1) return null;
    let best = null; poseBones(sk.bones.map(x => [x.parent, x.length]), b.frames[0], null).forEach((q, i) => { const d = len(sub(q[1], w.frames[0].pos)); if (!best || d < best.at) best = { bone: i, at: d }; }); best.at = Math.round(best.at * 10) / 10; return best;
  }
  // how many records further on a body's weapon track is, in an xxda: 34 (hex) on a party model, 10 on an enemy with a weapon; 0: no weapons
  const weaponOffset = sk => (!sk.weapons ? 0 : sk.header[7] === 16 ? 16 : sk.header[7] === 52 ? 52 : 0);
  // the feet: low, flat bones in the stance (as frontOf finds them), else the lowest ends of the limbs
  function feetOf(sk, frame) {
    const p = poseBones(sk, frame, null), ys = p.map(b => b[1][1]), low = Math.max.apply(null, ys), tall = Math.max(1, low - Math.min.apply(null, ys)), kids = new Set(sk.map(b => b[0])), toes = [], ends = [];
    p.forEach((b, i) => { const L = Math.abs(sk[i][1]); if (L > tall * 0.02 && L < tall * 0.2 && b[1][1] > low - tall * 0.1 && Math.hypot(b[0][0][2], b[0][2][2]) > 0.7) toes.push(i); if (!kids.has(i) && b[1][1] > low - tall * 0.1) ends.push(i); });
    return { feet: toes.length ? toes : ends, sure: toes.length > 0 };
  }
  /* the bone on the other side: the same lengths all the way to the root, and the same bones after it. -> its number, or null: none, or more than one */
  function otherSide(sk, bone) {
    const near = (a, b) => Math.abs(Math.abs(a) - Math.abs(b)) <= 1 + 0.02 * Math.abs(a), line = i => { const o = []; for (let q = i; q >= 0; q = sk[q][0]) o.push(sk[q][1]); return o; };
    const kids = i => sk.map((b, j) => j).filter(j => sk[j][0] === i), alike = (a, b) => { const x = kids(a), y = kids(b); if (x.length !== y.length) return false; const left = y.slice(); return x.every(m => { const k = left.findIndex(n => near(sk[m][1], sk[n][1]) && alike(m, n)); if (k < 0) return false; left.splice(k, 1); return true; }); };
    const mine = line(bone), l = sk.map((b, i) => i).filter(i => { if (i === bone) return false; const o = line(i); return o.length === mine.length && o.every((v, k) => near(v, mine[k])); }); if (l.length === 1) return l[0];
    const m = l.filter(i => alike(bone, i)); return m.length === 1 ? m[0] : null;
  }
  /* a part file stretched along its bone (z), its joint end left where it is: points, boxes and normals. k: new length / old length */
  function stretchPart(bytes, k) {
    readPart(bytes); const out = asBytes(bytes).slice(), dv = new DataView(out.buffer), h = []; for (let i = 0; i < 16; i++) h.push(u32(out, 4 * i));
    const [nV, nN, nX, nT, nC, nE, nP, u2, u3, nH, nG, nB] = h.slice(3), box = 128 + nV * 12 + nN * 12 + nX * 12 + nT * 8 + nC * 4 + nP * 4 + nE * 4 + nP * 24 + u2 * 24 + u3 * 3 + nH * 100 + nG * 56;
    if (box + 28 * nB > out.length) throw new Error('a damaged part file (.p)');
    const by = o => dv.setFloat32(o, dv.getFloat32(o, true) * k, true); for (let i = 0; i < nV; i++) by(128 + 12 * i + 8); for (let i = 0; i < nB; i++) { by(box + 28 * i + 12); by(box + 28 * i + 24); }
    for (let i = 0; i < nN; i++) { const o = 128 + 12 * (nV + i), x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true) / k, l = Math.sqrt(x * x + y * y + z * z); if (l > 0) [x, y, z].forEach((v, j) => dv.setFloat32(o + 4 * j, v / l, true)); }
    return out;
  }

  /* ------------------------------------------------------------------ whole files */
  /* is this an animation file for a skeleton of `base` bones? -> { ok, already, text, kind, records, bodies, tail, oneTrack, other } */
  function inspect(name, bytes, base, more) {
    let f; try { f = A.readAnimFile(asBytes(bytes)); } catch (e) { return { ok: false, text: 'not an animation file: ' + e.message }; }
    const c = new Map(); f.records.forEach(r => { const t = u32(r, 0); c.set(t, (c.get(t) || 0) + 1); });
    const kind = /\.a\d\d$/i.test(name) ? 'limit pack' : 'animations', out = { ok: false, kind, records: f.records, tail: f.tail, bodies: c.get(base + 1) || 0, oneTrack: c.get(1) || 0, look: A.fpsLook(f.records) };
    const has = more ? c.get(base + 1 + more) || 0 : 0; out.other = f.records.length - out.bodies - out.oneTrack - has;
    if (!f.records.length) out.text = 'holds no animation';
    else if (base < 2) out.text = 'the model has fewer than two bones: not handled';
    else if (has && !out.bodies) { out.already = true; out.text = 'already has these bones: start from the old file'; }
    else if (has) out.text = 'some animations have ' + base + ' bones and some ' + (base + more) + ': half converted? Start from the old file';
    else if (!out.bodies) { const t = Array.from(c.keys()).filter(x => x > 1); out.text = t.length ? 'not this skeleton: made for ' + t.map(x => x - 1).join(' or ') + ' bones, this model has ' + base : 'holds weapon tracks only'; }
    else { out.ok = true; out.text = 'ready'; }
    return out;
  }
  /* o: { recipe, skeleton: readSkeleton of the old xxaa, mult: 1 | 4, loops: [numbers], name } -> { bytes, report } */
  function convertFile(bytes, o) {
    const r = o.recipe, info = inspect(o.name, bytes, r.base, r.bones.length ? planOf(r, pairsOf(o.skeleton, r)).bones.length : 0); if (!info.ok) throw new Error(o.name + ': ' + info.text + '.');
    const was = pairsOf(o.skeleton), sk = pairsOf(o.skeleton, r), plan = planOf(r, sk), held = heldRecipe(r, plan), more = plan.bones.length, loops = new Set(info.kind === 'limit pack' ? [] : o.loops || []);
    const longer = (r.lengths || []).length > 0, feet = longer && r.feet, hold = longer && r.weapon, off = !hold ? 0 : info.kind === 'limit pack' ? (o.skeleton.weapons ? 8 : 0) : weaponOffset(o.skeleton), carried = new Map();
    const rep = { bodies: 0, frames: 0, placeholders: 0, copied: 0, other: [], odd: [], cut: [], loops: [], biggest: 0, turns: [], still: 0, moved: [], weapons: [], loose: [], rounding: null };
    const out = info.records.map((rec, i) => {
      const t = u32(rec, 0);
      if (t !== r.base + 1) { if (t === 1) rep.copied++; else rep.other.push({ index: i, bones: t - 1 }); return rec; }
      let fr; try { fr = readFrames(rec); } catch (e) { throw new Error(o.name + ', animation ' + hex(i) + ': ' + e.message + '.'); }
      if (!fr) { rep.placeholders++; if (!more) return rec; const c = rec.slice(); put32(c, 0, t + more); return c; }
      if (fr.over) rep.cut.push(i); else if (fr.nf !== fr.game) rep.odd.push({ index: i, says: fr.nf, plays: fr.game });
      const loop = loops.has(i), up = feet ? liftOf(fr.frames, was, sk, feet, r.stand) : fr.frames.map(() => 0), old = fr; let made = rec; rep.bodies++; rep.frames += fr.game;
      try {
        if (off) carried.set(i + off, { body: old.frames, up });
        const lift = movePlace(fr, up.map(y => [0, y, 0])); if (lift) { made = lift; fr = readFrames(lift); rep.moved.push({ index: i, by: up.slice(0, fr.game).reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0) }); }
        if (more) {
          const a = moved(fr, sk, held, o.mult, loop), x = planTurns(plan, r, fr.frames, sk, a, fr.key); made = appendTracks(fr, x.angles, x.copies);
          if (plan.chains.some(c => c.straight) && (!rep.rounding || x.worst.off > rep.rounding.off)) rep.rounding = Object.assign({ index: i }, x.worst);
          const w = largestTurn(a, r); w.bone = plan.number[w.bone - r.base] || w.bone; if (w.deg > 1) rep.turns.push(Object.assign({ index: i }, w)); else rep.still++;
        }
      } catch (e) { throw new Error(o.name + ', animation ' + hex(i) + (e.tooLong ? ' would be ' : ': ') + e.message + '.'); }
      if (loop) rep.loops.push(i); rep.biggest = Math.max(rep.biggest, u16(made, 14)); return made;
    });
    carried.forEach((c, i) => {                               // the weapon tracks, after all bodies
      const rec = out[i], w = rec && u32(rec, 0) === 1 ? readFrames(rec) : null; if (!w) return; const x = carryOf(w.frames, c.body, c.up, was, sk, hold, feet, o.mult), made = movePlace(w, x.by);
      if (made) { out[i] = made; rep.weapons.push(i); } if (x.held < w.game) rep.loose.push(i);
    });
    rep.changed = more > 0 || rep.moved.length > 0 || rep.weapons.length > 0;
    rep.turns.sort((a, b) => b.deg - a.deg);
    return { bytes: rep.changed ? A.writeAnimFile(out, info.tail) : asBytes(bytes), report: rep };
  }
  const listed = a => (a.length > 12 ? a.slice(0, 12).join(', ') + ' and ' + (a.length - 12) + ' more' : a.join(', '));
  function reportLines(rep) {                                // what a converted file's owner should know
    const L = [];
    if (rep.rounding) L.push('with the tick for Kimera 0.96/0.97 a new bone\'s end is ' + rep.rounding.off.toFixed(1) + ' units off at most (bone ' + rep.rounding.bone + ', animation ' + hex(rep.rounding.index) + ', frame ' + (rep.rounding.frame + 1) + '): rounding, as turns are stored in steps');
    if (rep.moved.length) { const m = rep.moved.reduce((a, b) => (Math.abs(b.by) > Math.abs(a.by) ? b : a)); L.push('the body goes ' + (m.by < 0 ? 'up' : 'down') + ' by ' + Math.abs(m.by) + ' at most (animation ' + hex(m.index) + '), so that the feet stay on the floor; ' + rep.moved.length + ' animations changed for it'); }
    if (rep.weapons.length) L.push('the weapon goes with the hand in ' + rep.weapons.length + ' weapon tracks');
    if (rep.weapons.length && rep.loose.length) L.push('the weapon is not in the hand all the time in ' + listed(rep.loose.map(hex)) + ' (weapon tracks): it was moved only while it is; look at the moment it is drawn or put away');
    if (rep.odd.length) L.push('the frame count written in ' + listed(rep.odd.map(x => hex(x.index) + ' (says ' + x.says + ', the game plays ' + x.plays + ')')) + ' is odd: converted by the game\'s own rule, the count left as it was');
    if (rep.cut.length) L.push('the last frame of ' + listed(rep.cut.map(hex)) + ' is cut short in the old file: look at ' + (rep.cut.length > 1 ? 'them' : 'it') + ' in the game');
    if (rep.other.length) L.push('animation' + (rep.other.length > 1 ? 's ' : ' ') + listed(rep.other.map(x => hex(x.index) + ' (' + x.bones + ' bones)')) + ' ' + (rep.other.length > 1 ? 'are' : 'is') + ' not for this skeleton: copied unchanged');
    return L;
  }
  /* a file's speed and what tells it: its folder; a loaded file of the same name with a quarter, or four times, the frames; the way
     its frame counts look; or nothing (guess: 15). -> { mult: 4 | 1, how: 'folder' | 'twin' | 'look' | 'guess' } */
  function speedOf(path, info, twins) {
    if (/(^|[\/\\_ -])(anim_x4|x4|60 ?fps)([\/\\_ .-]|$)/i.test(path)) return { mult: 4, how: 'folder' };
    if (/(^|[\/\\_ -])15 ?fps([\/\\_ .-]|$)/i.test(path)) return { mult: 1, how: 'folder' };
    const f = x => x.records.reduce((s, r) => s + (u32(r, 0) > 1 && u32(r, 8) > 10 ? u16(r, 12) : 0), 0), l = (twins || []).filter(t => t.records && t.records.length === info.records.length);
    if (l.some(t => f(info) > 3 * f(t))) return { mult: 4, how: 'twin' };
    if (l.some(t => f(t) > 3 * f(info))) return { mult: 1, how: 'twin' };
    return info.look ? { mult: info.look === 'converted' ? 4 : 1, how: 'look' } : { mult: 1, how: 'guess' };
  }
  /* the animations a model's scripts repeat, from its xxab (ab_core): an idle slot's, and any inside a c9 .. c1 loop */
  function loopsOf(AB, abBytes) {
    const doc = AB.readAb(abBytes), out = new Set(); AB.playsOf(doc).forEach((plays, n) => { if (plays.some(p => p.idle)) out.add(n); });
    for (let i = 0; i < doc.realSlots; i++) { const s = AB.stateOf(doc, i) === 'ok' && !AB.slotUse(doc.kind, i).exe && AB.scriptOf(doc, i); if (!s) continue; const p = AB.simulate(s, { kind: doc.kind }); if (p.end.kind === 'loop') p.steps.slice(p.end.loopTo).forEach(x => { if (x.anim !== undefined) out.add(x.anim); }); }
    return Array.from(out).filter(n => n < 256).sort((a, b) => a - b);
  }
  const DEFAULT_LOOPS = [0, 1];

  /* ------------------------------------------------------------------ the .zip */
  // a folder name safe on every system, forward slashes, no way out of the .zip
  const cleanFolder = p => String(p || '').split(/[\/\\]+/).map(s => s.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '')).filter(s => s && s !== '.' && s !== '..').join('/');
  /* files: [{folder, name, bytes}] -> the same with `path`, two files of one name never in one place (case ignored) */
  function placeFiles(files) {
    const used = new Set();
    return files.map(f => {
      const folder = cleanFolder(f.folder), name = f.name; let d = folder, k = 2;
      while (used.has((d + '/' + name).toLowerCase())) d = (folder || 'other') + '_' + k++;
      used.add((d + '/' + name).toLowerCase()); return Object.assign({}, f, { path: d ? d + '/' + name : name });
    });
  }
  function readMe(o) {
    /* o: { prefix, skeleton: path, copies: [paths of the same file elsewhere], files: [{path, kind, mult, lines}], same: [files that do not change], recipe, plan, recipeName, testParts,
         missing, stretched: [{path, bone}], unstretched: [part names not loaded], skins: [lines] } */
    const r = o.recipe, plan = o.plan, n = r.base + plan.bones.length, fresh = plan.bones.length > 0, parts = r.bones.map((b, i) => ({ b, n: plan.number[i] })).filter(x => x.b.part), lengths = r.lengths || [], L = [];
    L.push((fresh ? 'NEW BONES' : 'NEW LENGTHS') + ' FOR ' + o.skeleton.split('/').pop(), '', 'Made with Skeleton Master, "Add bones".' + (fresh ? ' The model had ' + r.base + ' bones and now has ' + n + '.' : ''), '');
    if (fresh && n > PLAIN_MAX) L.push('IMPORTANT: more than ' + PLAIN_MAX + ' bones need SpellExt, with "breaking_limits = on" and "wide_skeletons = on".', 'Without it the game overwrites its own memory and can crash.', '');
    L.push('WHAT TO COPY, IN THIS ORDER (keep a copy of the old files first)', '', 'Each file goes over the old file of the same name, in the place that one came from.', 'Two files of one name (15 and 60 frames a second, or two looks) are in different folders here: do not mix them up.', '', '1. The animations:');
    if (o.files.length) o.files.forEach(f => L.push('     ' + f.path + '   (' + f.kind + ', ' + (f.mult === 4 ? '60' : '15') + ' frames a second)'));
    else L.push(r.feet || r.weapon ? '     none: nothing in the loaded ones had to change' : '     none: NO ANIMATION FILE CHANGES. New lengths are in the skeleton alone.');
    if ((o.same || []).length && o.files.length) L.push('     Not in here, for nothing in them changes: ' + o.same.join(', '));
    L.push('2. The part files, beside the skeleton:');
    parts.forEach(x => L.push('     ' + partName(o.prefix, x.n) + '   new bone ' + x.n + ', ' + x.b.name + ', ' + x.b.length + ' long' + (o.testParts ? '   (a plain test block is in the folder "test parts")' : '   (you make this one)')));
    (o.stretched || []).forEach(x => L.push('     ' + x.path + '   bone ' + x.bone + ', stretched to its new length'));
    if (!parts.length && !(o.stretched || []).length) L.push(fresh ? '     none: no new bone has a part of its own' : '     none');
    L.push('3. The skeleton, LAST:', '     ' + o.skeleton, ...(o.copies || []).map(p => '     ' + p + '   (the same file)'), '');
    if (fresh) L.push('All of them belong together. The new skeleton with an old animation file: the new bones fly about in it.', 'A bone marked as having a part whose file is missing: do not start the game like that.');
    L.push('New files in a 7th Heaven mod folder are seen only after the game is started again.', '');
    if (fresh) {
      L.push('THE NEW BONES', ''); plan.bones.forEach((b, i) => L.push('     ' + (r.base + i) + '  ' + b.name + '  from ' + (b.parent < 0 ? 'the root' : 'bone ' + b.parent) + ', ' + plainNumber(b.length) + ' long, ' + (b.part ? 'part ' + partName(o.prefix, r.base + i) : 'no part') + (b.kind === 'copy' ? ', a copy of bone ' + b.of + ' for Kimera 0.96/0.97' : b.kind === 'straight' ? ', moves with bone ' + (r.bones[b.bone].parent) : '')));
      L.push('', 'A part\'s own zero point is where its bone starts; the bone runs along the part\'s -Z.', '');
    }
    if (lengths.length) {
      L.push('THE NEW LENGTHS', ''); lengths.forEach(l => L.push('     bone ' + l.bone + '  from ' + l.from + ' to ' + l.to)); L.push('');
      L.push(r.stretch ? 'The parts of these bones are stretched to fit.' : 'The parts of these bones are NOT stretched: there is a gap, or an overlap, at the joint until they are made to fit.');
      if (r.stretch && (o.unstretched || []).length) L.push('NOT LOADED, so not stretched: ' + o.unstretched.join(', ') + '. Load them too, or make them fit by hand.');
      if (r.feet) L.push('The body is moved up or down so that the feet (bones ' + r.feet.join(', ') + ') stay on the floor.'); if (r.weapon) L.push('The weapon goes with the end of bone ' + r.weapon.bone + ', which holds it.');
      if (r.feet && !r.weapon && o.weapons) L.push('The weapon is NOT moved with the hand: the body moves to keep the feet down, so the weapon may leave the hand. Tick "keep the weapon in the hand" to move it too.');
      if (r.feet || r.weapon) L.push('START FROM THE OLD FILES if you change anything: a file with lengths only does not show that it was done, and would be moved twice.');
      L.push('', 'WHAT ELSE HANGS ON A LENGTH', '', '     - Effects, hits and cameras that follow a bone go with it by themselves.', '     - Fixed numbers in the xxab do not: how far off others stop and effects aim (04), the shadow\'s size (06, 08), the height of', '       the status marks (10). They matter when the whole model gets taller.', '     - A .skin file (SpellExt) holds places along the bones. It is refused whole when a stretched part no longer is where it says,', '       and its seams open when only the length changes. Make it again.', ...(o.skins || []).map(t => '         ' + t), '     - Every outfit or form that uses the same animations or limit packs needs the same lengths if the feet or the weapon were moved.', '');
    }
    L.push('NOT CHANGED, and nothing to do: the scripts (xxab), the ' + (r.stretch && lengths.length ? 'other ' : 'old ') + 'parts, the weapons' + (lengths.length ? '' : ', a skin file') + ', the cameras.', '');
    const notes = [].concat.apply([], o.files.map(f => f.lines.map(t => '     ' + f.path + ': ' + t))).concat(o.missing.map(t => '     ' + t)); if (notes.length) L.push('TO KNOW', '', ...notes, '');
    if (fresh) {
      const all = r.bones.every((b, i) => plan.right[plan.number[i]]); if (all) L.push('KIMERA: every new bone is in its right place in Kimera 0.96/0.97, in KimeraCS and in the game.', '');
      else L.push('KIMERA: Kimera 0.96/0.97 (and KimeraCS without our patch) draws bones added at the end in the wrong place;', 'KimeraCS -Patched- draws them right, and so does the game.', 'Do not "correct" the model there.', '');
      if (plan.chains.some(c => c.extra || c.straight)) L.push('Chains with the tick "Works in Kimera 0.96/0.97" hold a copy of the movement of the bone they hang from. Change that movement in', 'Kimera later and the chain does not go along: change the OLD files, and make the new ones here again.', '');
    }
    L.push('MORE FILES LATER? Open the page\'s Add bones tab, choose the OLD skeleton and the old animation files, open', o.recipeName + ' and save again: every file gets the same ' + (fresh ? 'bones' : 'treatment') + '.', '');
    return L.join('\r\n');
  }

  /* ------------------------------------------------------------------ part files (.p) */
  /* for looking only -> { points: [[x, y, z]], tris: [[a, b, c]], colours: [[r, g, b]] } */
  function readPart(bytes) {
    bytes = asBytes(bytes); if (bytes.length < 128 || u32(bytes, 0) !== 1) throw new Error('not a part file (.p)');
    const h = []; for (let i = 0; i < 16; i++) h.push(u32(bytes, 4 * i));
    const [nV, nN, nX, nT, nC, nE, nP, u2, u3, nH, nG] = h.slice(3), sizes = [nV * 12, nN * 12, nX * 12, nT * 8, nC * 4, nP * 4, nE * 4, nP * 24, u2 * 24, u3 * 3, nH * 100, nG * 56]; let o = 128; const at = sizes.map(s => { const x = o; o += s; return x; });
    if (o > bytes.length) throw new Error('a damaged part file (.p)');
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), points = [], tris = [], colours = [];
    for (let i = 0; i < nV; i++) points.push([0, 4, 8].map(k => dv.getFloat32(at[0] + 12 * i + k, true)));
    for (let g = 0; g < nG; g++) {
      const q = at[11] + 56 * g, p0 = u32(bytes, q + 4), pn = u32(bytes, q + 8), v0 = u32(bytes, q + 12);
      for (let p = p0; p < p0 + pn && p < nP; p++) { const t = [2, 4, 6].map(k => v0 + u16(bytes, at[7] + 24 * p + k)); if (t.every(v => v < nV)) { tris.push(t); colours.push([bytes[at[5] + 4 * p + 2], bytes[at[5] + 4 * p + 1], bytes[at[5] + 4 * p]]); } }
    }
    return { points, tris, colours };
  }
  /* a plain closed block along a bone of this length, thick at its start and thinner at its end, so a new bone is seen in the game */
  function testPart(length, thick, thin, colour) {
    const ring = (z, r) => [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]], P = ring(0, thick).concat(ring(-length, thin)), faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    const verts = [], vcol = [], tris = [], pcol = [], light = [0.8, 0.6, 1.15, 0.95, 0.7, 0.95];
    faces.forEach((f, i) => { const o = verts.length, c = colour.map(v => Math.min(255, Math.round(v * light[i]))); f.forEach(k => { verts.push(P[k]); vcol.push(c); }); [[0, 1, 2], [0, 2, 3]].forEach(t => { tris.push(t.map(k => o + k)); pcol.push(c); }); });
    // the game lists a triangle clockwise seen from outside: its edges' cross product points inward
    const mid = [0, 0, -length / 2]; tris.forEach(t => { const [a, b, c] = t.map(k => verts[k]); if (dot(R.cross(sub(b, a), sub(c, a)), sub(scale(add(add(a, b), c), 1 / 3), mid)) > 0) { const x = t[1]; t[1] = t[2]; t[2] = x; } });
    const edges = [], seen = new Map(), polyEdges = tris.map(t => [0, 1, 2].map(k => { const a = t[k], b = t[(k + 1) % 3], id = Math.min(a, b) + ',' + Math.max(a, b); if (!seen.has(id)) { seen.set(id, edges.length); edges.push([a, b]); } return seen.get(id); }));
    const nV = verts.length, nP = tris.length, nE = edges.length, out = new Uint8Array(128 + nV * 16 + nP * 28 + nE * 4 + 100 + 56 + 28 + nV * 4), dv = new DataView(out.buffer); let o = 0;
    const d = v => { dv.setUint32(o, v, true); o += 4; }, fl = v => { dv.setFloat32(o, v, true); o += 4; }, w = v => { dv.setUint16(o, v, true); o += 2; }, bgra = c => { out.set([c[2], c[1], c[0], 255], o); o += 4; };
    [1, 1, 1, nV, 0, 0, 0, nV, nE, nP, 0, 0, 1, 1, 1, 1].forEach(d); o = 128;
    verts.forEach(v => v.forEach(fl)); vcol.forEach(bgra); pcol.forEach(bgra); edges.forEach(e => e.forEach(w));
    tris.forEach((t, i) => { w(0); t.forEach(w); w(0); w(0); w(0); polyEdges[i].forEach(w); d(0x00eafc0c); });
    // the drawing state of an untextured part: no texture, seen from outside only
    const st = new Array(25).fill(0); st[0] = 1; st[1] = 1; st[2] = 0x00038200; st[3] = 0x00020002; st[9] = 2; st[10] = 0xffffffff; st[13] = 2; st[14] = 1; st[15] = 2; st[17] = 4; st[23] = 0xff; st.forEach(d);
    [1, 0, nP, 0, nV, 0, 0, 0, 0, 0, 0, 0, 0, 0].forEach(d);
    d(0); [thick, thick, 0, -thick, -thick, -length].forEach(fl); for (let i = 0; i < nV; i++) d(i);
    return out;
  }

  const api = { SNAP, PLAIN_MAX, MOST, GENTLE, STRONG, STRENGTH_MAX, FEW_DEGREES, CAP, DEFAULT_LOOPS, readFrames, appendTracks, stripTracks, readSkeleton, writeSkeleton, checkOf, partName, partClash,
    newRecipe, readRecipe, writeRecipe, checkRecipe, strengthWord, clone, bonesFromJoints, jointsFromBones, directions, frontOf, chainBones, addChain, removeBone, replaceChain, mirrorBones, snapTurn,
    poseBones, sway, moved, planOf, planTurns, buildSkeleton, fixParts, setKimera, pairsOf, hasWork, setLengths, lengthProblem, plainNumber, movePlace, trackBits, liftOf, lifted, carryOf, holderOf, weaponOffset, feetOf, standOf, otherSide, stretchPart, largestTurn, inspect, convertFile, reportLines, speedOf, loopsOf, cleanFolder, placeFiles, readMe, readPart, testPart };
  if (node) module.exports = api; else root.SKELETON_MASTER_BONES = api;
})(typeof self !== 'undefined' ? self : this);
