/* Skeleton Master core: add animations to a FF7 battle model (its xxaa skeleton header and xxda animation file).
   No display code: runs in a browser and under node alike. Animations are copied as whole records, byte for byte;
   nothing is decoded or re-encoded.

   What the game does (read from ff7_en.exe; see the SpellExt developer notes):
   - xxda: a u32 count, then per animation a 12-byte head (u32 bones, u32 frames, u32 size) and `size` bytes.
   - xxaa: 13 dwords; dword 7 = body animations (52 for a party model), dword 10 = the rest. The game allocates
     dword 7 + dword 10 pointers (005e14ec) and fills them from the xxda's OWN count with no bound (005e8379):
     the two must agree.
   - A party model plays the weapon track of body animation n at table index n + 0x34 (004306df).
   - A party actor's script bytes 0x2c-0x33 play the limit pack; 0x34-0x67 would play weapon tracks as bodies.
   - Script bytes 0x00-0x8d play that animation; `a7 NN` (and a9 xx NN, b6 NN) play any NN up to 0xff.
   So new body animations of a party model go in 0x68-0x9b and 0xd0-0xff, each with its weapon track 0x34 on.
   - A model whose header gives N bodies + M weapon tracks (dword 7 = N, dword 10 = M, not a party model: every vanilla
     one is an enemy with a weapon, 16 + 16, e.g. the final-duel Sephiroth mu) keeps body i's weapon track at N + i.
     KimeraCS pairs them so (dword 7 + i); the game draws an enemy's weapon from body + 0x10 (0043076b, hard-coded),
     the same number for every such vanilla model.
   Add slots, by the model's kind (openModel):
   - 'party' (dword 7 = 52, dword 10 > 0): new bodies in 68-9b and d0-ff (or an empty slot below 2c), each with its
     weapon track at n + 34; dword 7 stays 52, dword 10 = the rest.
   - 'enemy' (dword 10 = 0: no weapon tracks): new bodies after the last, up to ff (or an empty slot); dword 7 = the
     count, dword 10 = 0. A character's skeleton (dword 0 = 2) is not offered 2c-33: played as a party member, those
     are its limit pack.
   - 'paired' (dword 7 = 16, dword 10 > 0: an enemy with a weapon, 16 + 16 in every vanilla one): body n's weapon
     track is n + 10 (the game's + 0x10 and KimeraCS's dword 7 + n agree only for 16 bodies). Its empty bodies below
     10 are filled first (the game and KimeraCS both show them); new bodies go in bands of 16, 20-2f, 40-4f, .. e0-ef,
     each band followed by its 16 weapon tracks (30-3f, .. f0-ff); dword 7 stays 16, dword 10 = the rest. KimeraCS
     reads every record after the first 16 as a weapon track, so it does not list the band bodies (and a model saved
     from KimeraCS loses them), as it does not list a party model's 68-ff.
   - 'other' (dword 10 > 0 and dword 7 neither 52 nor 16): refused (otherText). None among the 391 vanilla models.
   Overwriting (an addition with overwrite: true; usedNumbers lists the numbers): the record of a number in use is
   replaced, and its weapon track with it (or kept: keepWeapon). No record moves and none is added, so the count, the
   header and every other record stay as they are.
   Header dword 8 (dword 7 + 2 in vanilla models) is left as it is: the game does not read it (read from the code: the
   xxaa is read by read_battle_hrc_005e0fc0, used by model_battle_load_005e149a, which reads dwords 1, 2, 3, 6, 7, 9, 10,
   and freed), and KimeraCS copies it unchanged. */
(function (root) {
  'use strict';

  const PARTY_BODY = 52, WEAPON_OFFSET = 0x34;
  const PAIR_BODY = 16, PAIR_OFFSET = 0x10;          // an enemy with a weapon: the game's + 0x10 (0043076b)
  const PAIR_BANDS = [[0x20, 0x2f], [0x40, 0x4f], [0x60, 0x6f], [0x80, 0x8f], [0xa0, 0xaf], [0xc0, 0xcf], [0xe0, 0xef]];
  const LIMIT_PACK = [0x2c, 0x33];                   // a party member's limit pack numbers
  const PARTY_BANDS = [[0x68, 0x9b], [0xd0, 0xff]];
  const MAX_INDEX = 0xff;                          // the highest number a script can play (a7 NN)
  const DUMMY_DATA = [0x30, 0x1a, 0x00, 0x00];     // the game's own placeholder data

  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function put32(b, o, v) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; b[o + 2] = (v >>> 16) & 0xff; b[o + 3] = (v >>> 24) & 0xff; }
  function hex(n) { return n.toString(16).padStart(2, '0'); }

  /* one record: {bones, frames, size, bytes} */
  function headOf(rec) { return { bones: u32(rec, 0), frames: u32(rec, 4), size: u32(rec, 8) }; }
  function isDummy(rec) { const h = headOf(rec); return h.frames <= 1 && h.size <= 4; }
  function dummy(bones) { const r = new Uint8Array(16); put32(r, 0, bones); put32(r, 4, 1); put32(r, 8, 4); r.set(DUMMY_DATA, 12); return r; }

  /* xxda or a limit pack (.a00): -> { records: [Uint8Array], tail: Uint8Array } */
  function readAnimFile(bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (bytes.length < 4) throw new Error('too short for an animation file');
    const n = u32(bytes, 0);
    if (n > 4096) throw new Error('this does not look like an animation file (it says ' + n + ' animations)');
    const records = []; let o = 4;
    for (let i = 0; i < n; i++) {
      if (o + 12 > bytes.length) throw new Error('the file ends inside animation ' + hex(i));
      const size = u32(bytes, o + 8);
      if (o + 12 + size > bytes.length) throw new Error('animation ' + hex(i) + ' runs past the end of the file');
      records.push(bytes.slice(o, o + 12 + size)); o += 12 + size;
    }
    return { records, tail: bytes.slice(o) };
  }
  function writeAnimFile(records, tail) {
    let len = 4; records.forEach(r => { len += r.length; }); len += tail ? tail.length : 0;
    const out = new Uint8Array(len); put32(out, 0, records.length); let o = 4;
    records.forEach(r => { out.set(r, o); o += r.length; });
    if (tail && tail.length) out.set(tail, o);
    return out;
  }

  /* a single animation saved by anim_tool.py extract (NN.anim): one record */
  function readSingle(bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (bytes.length < 12 || bytes.length !== 12 + u32(bytes, 8)) throw new Error('not a single animation (.anim)');
    return bytes.slice();
  }

  /* xxaa header */
  function readHeader(bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (bytes.length < 52) throw new Error('too short for a battle skeleton (xxaa)');
    const h = []; for (let i = 0; i < 13; i++) h.push(u32(bytes, i * 4));
    return h;
  }

  /* The model: what kind it is, and which numbers are free (see the kinds above). */
  function openModel(aaBytes, daBytes) {
    const aa = new Uint8Array(aaBytes), h = readHeader(aa), da = readAnimFile(daBytes);
    const count = da.records.length, bones = h[3];
    if (h[7] + h[10] !== count) throw new Error('the skeleton says ' + h[7] + ' + ' + h[10] + ' = ' + (h[7] + h[10]) + ' animations, the animation file holds ' + count + ': are these two files of the same model?');
    if (!count) throw new Error('the animation file holds no animation');
    const bodyBones = headOf(da.records[0]).bones;
    let kind;
    if (h[7] === PARTY_BODY && h[10] > 0) kind = 'party';
    else if (h[10] === 0) kind = 'enemy';
    else if (h[7] === PAIR_BODY && bodyBones !== 1) kind = 'paired';
    else kind = 'other';
    const character = kind === 'enemy' && h[0] === 2;          // a character's skeleton type, no weapon tracks
    const offset = kind === 'party' ? WEAPON_OFFSET : kind === 'paired' ? PAIR_OFFSET : null;
    return { aa, header: h, records: da.records, tail: da.tail, kind, bones, bodyBones, count, character, offset };
  }

  /* why a model of N bodies + M weapon tracks, N neither 52 nor 16 (kind 'other'), is not extended */
  function otherText(model) {
    const h = model.header;
    return 'this model has ' + h[7] + ' bodies + ' + h[10] + ' weapon tracks: adding animations to it is not handled. The game takes an enemy\'s weapon track at body + 10 (hex, 16 further on) and KimeraCS at body + ' + h[7] + ': the two agree only for 16 bodies (every vanilla enemy with a weapon has 16 + 16). Its animations can be added to another model (load its xxda in step 2) or retargeted';
  }
  /* what the page says about the model's kind */
  function kindText(model) {
    const h = model.header;
    if (model.kind === 'party') return 'a party member (52 body animations, each with its weapon track at number + 34)';
    if (model.kind === 'paired') return 'an enemy with a weapon (' + h[7] + ' bodies + ' + h[10] + ' weapon tracks: body n\'s weapon track is n + 10, hex)';
    if (model.kind === 'other') return h[7] + ' bodies + ' + h[10] + ' weapon tracks: adding to it is not handled';
    return 'no weapon tracks (' + h[7] + ' bodies): new animations go after the last' + (model.character ? '; a character\'s skeleton (type 2): 2c-33 are not offered, as a party member plays its limit pack there' : '');
  }
  /* warnings about the model itself (shown when it is loaded, and with every build) */
  function modelWarnings(model) {
    const h = model.header, out = [];
    if (model.kind === 'enemy' && h[9] > 0) out.push('the skeleton names ' + h[9] + ' weapon model' + (h[9] > 1 ? 's' : '') + ' but has no weapon tracks: if the game draws that weapon it takes record n + 10 (hex) as body n\'s weapon track, which can be another body (no vanilla model is so)');
    return out;
  }
  function inBands(bands, i) { return bands.some(([lo, hi]) => i >= lo && i <= hi); }
  function isPairBody(i) { return Math.floor(i / 16) % 2 === 0; }          // 00-0f, 20-2f, .. e0-ef
  function isWeaponSlot(model, i) {
    if (model.kind === 'paired') return !isPairBody(i);
    if (model.kind !== 'party') return false;
    if (i < PARTY_BODY) return false;
    return !inBands(PARTY_BANDS, i);
  }
  function inLimitPack(i) { return i >= LIMIT_PACK[0] && i <= LIMIT_PACK[1]; }

  /* Numbers a new body animation may take, in order: placeholders below 0x2c first (the old stopgap) are offered
     separately; these are the NEW numbers. */
  function freeNumbers(model, taken) {
    const out = [];
    if (model.kind === 'party' || model.kind === 'paired') {
      for (const [lo, hi] of model.kind === 'party' ? PARTY_BANDS : PAIR_BANDS) for (let n = lo; n <= hi; n++) {
        if (taken.has(n)) continue;
        if (n < model.count && !isDummy(model.records[n])) continue;          // already used by an earlier addition saved in the file
        out.push(n);
      }
    } else if (model.kind === 'enemy') {
      for (let n = model.count; n <= MAX_INDEX; n++) if (!taken.has(n) && !(model.character && inLimitPack(n))) out.push(n);
    }
    return out;
  }
  /* placeholder slots of the model's own range a script can reach (the old stopgap: overwrite one) */
  function placeholderNumbers(model) {
    if (model.kind === 'other') return [];
    const out = [], limit = model.kind === 'party' ? 0x2c : model.kind === 'paired' ? PAIR_BODY : model.count;
    for (let n = 0; n < Math.min(limit, model.count); n++) if (isDummy(model.records[n]) && !(model.character && inLimitPack(n))) out.push(n);
    return out;
  }
  /* numbers that hold a body animation of the model now: the ones an overwrite can replace (never a weapon track's) */
  function usedNumbers(model) {
    const out = []; if (model.kind === 'other') return out;
    for (let n = 0; n < model.count && n <= MAX_INDEX; n++) if (holdsBody(model, n)) out.push(n);
    return out;
  }
  function holdsBody(model, n) { const r = model.records[n]; return !!r && !isWeaponSlot(model, n) && !isDummy(r) && headOf(r).bones === model.bodyBones; }
  /* [0x68, .., 0x9b, 0xd0, ..] -> '68-9b, d0-ff' */
  function rangeText(list) {
    const out = []; let i = 0;
    while (i < list.length) { let j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++; out.push(j > i ? hex(list[i]) + '-' + hex(list[j]) : hex(list[i])); i = j + 1; }
    return out.join(', ');
  }
  function scriptBytes(n) { return n <= 0x8d ? hex(n) : 'a7 ' + hex(n); }

  /* additions: [{ number, body: Uint8Array, weapon: Uint8Array|null, label }] (a party model's added animation without a
     weapon gets the game's placeholder: the page makes a track by its rule first, see index.html withWeapons)
     An addition with overwrite: true replaces the animation in use at its number (and nothing else); with keepWeapon:
     true the weapon track there now stays, else it is replaced by `weapon` as for an added one.
     -> { aa: Uint8Array, da: Uint8Array, count, notes: [..], problems: [..] } */
  function build(model, additions) {
    const problems = [], notes = [];
    if (model.kind === 'other') return { problems: [otherText(model)], notes };
    const table = model.records.map(r => r);
    const party = model.kind === 'party', paired = model.kind === 'paired', tracks = party || paired, offset = model.offset;
    const numbers = new Set();
    for (const a of additions) {
      if (numbers.has(a.number)) problems.push('number ' + hex(a.number) + ' is used twice');
      numbers.add(a.number);
      if (a.number > MAX_INDEX) problems.push(hex(a.number) + ': a script can play numbers up to ff only');
      const used = holdsBody(model, a.number);
      if (a.overwrite && !used && !(tracks && isWeaponSlot(model, a.number))) problems.push(hex(a.number) + ' holds no animation to overwrite: add it as a new one');
      if (party && a.number >= 0x2c && a.number <= 0x67 && !(a.overwrite && used)) problems.push(hex(a.number) + ': 2c-33 are the limit pack and 34-67 the weapon tracks of a party model');
      if (party && a.number >= PARTY_BODY && !inBands(PARTY_BANDS, a.number)) problems.push(hex(a.number) + ' is a weapon track number: use 68-9b or d0-ff');
      if (paired && a.number <= MAX_INDEX && !isPairBody(a.number)) problems.push(hex(a.number) + ' is a weapon track number of this model (body n\'s track is n + 10): use an empty body below 10, or 20-2f, 40-4f, 60-6f, 80-8f, a0-af, c0-cf, e0-ef');
      if (model.character && inLimitPack(a.number)) notes.push(hex(a.number) + ' (' + a.label + '): this is a character\'s skeleton: played as a party member, 2c-33 are its limit pack (the game plays the limit\'s animations there)');
      const hb = headOf(a.body);
      if (hb.bones === 1 && model.bodyBones !== 1) problems.push(a.label + ' is a weapon track (1 bone), not a body animation: choose it as the weapon track of an added animation');
      else if (hb.bones !== model.bodyBones) problems.push(a.label + ': ' + hb.bones + ' bones, this model\'s animations have ' + model.bodyBones + ' (it was made for another skeleton)');
      if (a.weapon && !(a.overwrite && a.keepWeapon) && headOf(a.weapon).bones !== 1) problems.push(a.label + ': its weapon track has ' + headOf(a.weapon).bones + ' bones, a weapon track has 1');
      if (!a.overwrite && a.number < model.count && !isDummy(model.records[a.number])) problems.push(hex(a.number) + ' already holds an animation of the model');
    }
    if (problems.length) return { problems, notes };
    let count = model.count;
    for (const a of additions) if (!a.overwrite) count = Math.max(count, a.number + 1, tracks ? a.number + offset + 1 : 0);
    // an overwrite never makes the file longer (every vanilla body's weapon track number is inside its file; some mods' are not)
    for (const a of additions) if (a.overwrite && tracks && !a.keepWeapon && a.number + offset >= count) problems.push(hex(a.number) + ': the file has no record ' + hex(a.number + offset) + ' for its weapon track, and an overwrite adds none: choose "kept"');
    if (problems.length) return { problems, notes };
    if (count > (party ? 0x134 : MAX_INDEX + 1)) { problems.push('the file would need ' + count + ' entries'); return { problems, notes }; }
    modelWarnings(model).forEach(w => notes.push(w));
    // every slot gets a placeholder of its kind first
    while (table.length < count) {
      const i = table.length;
      table.push(dummy(isWeaponSlot(model, i) ? 1 : model.bodyBones));
    }
    const hidden = [];
    for (const a of additions) {
      table[a.number] = a.body;
      if (tracks) {
        // KimeraCS lists a model's first dword-7 animations and draws each one's weapon from its track frame by frame
        // with no bound check: a body it lists (party: below 34; paired: below 10) with a shorter track (the placeholder
        // has no frames) fails there
        const kimera = a.number < offset;
        if (a.overwrite && a.keepWeapon) {
          const k = keptText(model, a); if (k) notes.push(hex(a.number) + ' (' + a.label + '): ' + k + (kimera && keptFrames(model, a.number) < headOf(a.body).frames ? '. KimeraCS fails showing this animation' + (keptFrames(model, a.number) ? ' past frame ' + (keptFrames(model, a.number) - 1) : '') : ''));
          continue;
        }
        const w = a.weapon || dummy(1);
        table[a.number + offset] = w;
        const fb = headOf(a.body).frames, fw = headOf(w).frames;
        if (paired && !kimera && !a.overwrite) hidden.push(hex(a.number));
        if (!a.weapon) notes.push(hex(a.number) + ' (' + a.label + '): no weapon track (the game\'s placeholder): the weapon is not drawn while it plays' + (kimera ? '. KimeraCS fails showing this animation (its weapon track has no frames there): give it a weapon track made at the feet or held as in the idle' : ''));
        else if (fw < fb) notes.push(hex(a.number) + ' (' + a.label + '): the weapon track has ' + fw + ' frames for ' + fb + ': the weapon disappears for the last frames' + (kimera ? '. KimeraCS fails showing this animation past frame ' + (fw - 1) : ''));
      }
    }
    if (hidden.length) notes.push(hidden.join(' ') + ': KimeraCS does not list ' + (hidden.length > 1 ? 'these' : 'this') + ' (it reads every record after the first 16 as a weapon track), and a model saved from KimeraCS loses ' + (hidden.length > 1 ? 'them' : 'it') + '; the game plays ' + (hidden.length > 1 ? 'them' : 'it') + ' with ' + (hidden.length > 1 ? 'their' : 'its') + ' weapon track 16 further on');
    // every record this build puts in is of the right kind. The model's own are not judged: a mod's file may hold
    // fillers of another bone count (one bone in body numbers), which stay as they are
    table.forEach((r, i) => {
      const want = isWeaponSlot(model, i) ? 1 : model.bodyBones, got = headOf(r).bones;
      if (got !== want && tracks && r !== model.records[i]) problems.push('slot ' + hex(i) + ' has ' + got + ' bones, it wants ' + want);
    });
    if (problems.length) return { problems, notes };
    const aa = model.aa.slice();
    const body = model.header[7];
    put32(aa, 7 * 4, tracks ? body : count);
    put32(aa, 10 * 4, tracks ? count - body : 0);
    return { aa, da: writeAnimFile(table, model.tail), count, notes, problems };
  }

  /* ---------- overwriting: what is replaced, and what to watch for ---------- */
  // the frames of the weapon track at a body's number now (0: none, or the game's placeholder)
  function keptFrames(model, n) { const w = model.offset === null ? null : model.records[n + model.offset]; return w && !isDummy(w) ? headOf(w).frames : 0; }
  // a kept weapon track beside a new body: what is wrong with it, or null
  function keptText(model, a) {
    const fw = keptFrames(model, a.number), fb = headOf(a.body).frames;
    if (!fw) return 'its weapon track is kept, and that is ' + (a.number + model.offset < model.count ? 'the game\'s placeholder' : 'none') + ': the weapon is not drawn while it plays';
    if (fw < fb) return 'the kept weapon track has ' + fw + ' frames for ' + fb + ': the weapon disappears for the last frames';
    if (fw > fb) return 'the kept weapon track has ' + fw + ' frames for ' + fb + ': it was made for another animation, and its last frames never play';
    return null;
  }
  /* Do these records' frame counts look like a model converted to 60 (4x)? The converters make n frames 4n (a loop) or
     4n - 3, so every count is 0 or 1 more than a multiple of 4, and long. -> 'converted' | 'original' | null (fewer
     than 5 animations of 2 frames or more: cannot tell). Measured: none of the vanilla models look converted (the
     nearest have a middle count of 17), all of the user's converted ones do (21 and up). A guess, for a warning. */
  function fpsLook(records) {
    if (!records.length) return null;
    const bones = headOf(records[0]).bones;
    const f = records.filter(r => !isDummy(r) && headOf(r).bones === bones && headOf(r).frames > 1).map(r => headOf(r).frames).sort((a, b) => a - b);
    if (f.length < 5) return null;
    return f.filter(x => x % 4 < 2).length >= f.length * 0.95 && f[f.length >> 1] >= 20 ? 'converted' : 'original';
  }
  /* what a script does with an animation, in words: plays: [{ slots, name, idle, timed: ['d8 00 1a 00', ..] }] (ab_core
     playsOf) */
  function playsText(plays, most) {
    const list = plays.map(p => 'slot' + (p.slots.length > 1 ? 's ' : ' ') + p.slots.join(', ') + ' (' + p.name + ')');
    return list.length > (most || 99) ? list.slice(0, most).join(', ') + ' and ' + (list.length - most) + ' more' : list.join(', ');
  }
  /* what to watch for when the animation at a number is replaced: [text].
     ctx: { plays: the scripts that play it (as above), null or left out when no xxab is loaded; sourceLook: fpsLook of the
            file the new one came from; pack: true for a limit pack } */
  function overwriteWarnings(model, n, body, ctx) {
    ctx = ctx || {};
    const out = [], was = headOf(model.records[n]).frames, now = headOf(body).frames, plays = ctx.plays || null;
    if (was !== now) {
      const timed = plays ? plays.filter(p => p.timed.length) : [];
      const head = 'it has ' + now + ' frames, the old one ' + was + ': a script goes on when the animation ends, but what it times in frames (sounds, damage, moves, trails) stays as it was';
      if (ctx.pack) out.push(head + '; so does the limit\'s own effect');
      else if (!plays) out.push(head + '. Load the model\'s xxab in the Scripts tab to see which scripts play it');
      else if (timed.length) out.push(head + '. Check ' + timed.map(p => playsText([p]) + ': ' + p.timed.slice(0, 6).join(' | ') + (p.timed.length > 6 ? ' | ..' : '')).join('; '));
    }
    const idle = plays ? plays.filter(p => p.idle) : [];
    if (!ctx.pack && (n === 0 || idle.length)) out.push((n === 0 ? '00 is the idle' + (idle.length ? ' (' + playsText(idle) + ')' : '') : 'it is played by ' + playsText(idle)) + ': an animation that repeats needs its last frame to lead into its first, and the other animations start and end near the idle\'s pose'
      + (n === 0 ? '. This page also measures from it: the Retarget tab\'s reference pose and "held as in the idle" take 00 of the file you load' : ''));
    if (!ctx.pack && inLimitPack(n) && (model.kind === 'party' || model.character)) out.push('2c-33 are a party member\'s limit pack numbers: in a limit the game plays the limit pack\'s animation there, not this one');
    const look = fpsLook(model.records);
    if (look === 'converted' && ctx.sourceLook !== 'converted' && (now % 4 > 1 || ctx.sourceLook === 'original' || now * 2 < was)) out.push('this file\'s frame counts look like a model converted to 60 pictures a second (4 frames for 1), and the new animation\'s ' + now + ' frames look like a 15 one: it would play four times too fast. Overwrite the 15 version of the file and convert it again, or convert the animation first');
    if (look === 'original' && ctx.sourceLook === 'converted') out.push('the new animation comes from a file that looks converted to 60 pictures a second (4 frames for 1), and this one looks like a 15 one: it would play four times too slowly');
    return out;
  }
  /* One overwrite in plain words, before the build: { line, warnings: [..] }. a: the addition as build() takes it (its
     weapon track may still be to make: weaponText then says how) */
  function replaceText(model, a, ctx) {
    const n = a.number, was = headOf(model.records[n]).frames, now = headOf(a.body).frames, warnings = overwriteWarnings(model, n, a.body, ctx);
    let line = hex(n) + ': the old animation (' + was + ' frames) is replaced by ' + a.label + ' (' + now + ' frames).';
    if (model.offset !== null) {
      const old = keptFrames(model, n), oldText = n + model.offset >= model.count ? 'none' : old ? old + ' frames' : 'the empty placeholder', at = ' Its weapon track ' + hex(n + model.offset) + ' (' + oldText + ')';
      if (a.keepWeapon) { line += at + ' is kept.'; const k = keptText(model, a); if (k) warnings.push(k); }
      else line += at + ' is replaced by ' + (a.weaponText || (a.weapon ? (a.weaponLabel || 'the new one\'s own') + ' (' + headOf(a.weapon).frames + ' frames)' : 'the empty placeholder: the weapon is hidden while it plays')) + '.';
    }
    return { line, warnings };
  }
  /* the animation at a number as a file, to put it back later: NAME_NN_old.anim, or with its weapon track (the
     placeholder too, so that it goes back byte for byte) NAME_NN_old.zip of that and NAME_NN_old_weapon.anim */
  function oldFile(model, n, fileName, when) {
    const stem = String(fileName).split(/[\\/]/).pop().replace(/\.[^.]*$/, '') + '_' + hex(n) + '_old', body = model.records[n];
    const w = model.offset === null ? null : model.records[n + model.offset];
    if (!w || headOf(w).bones !== 1) return { name: stem + '.anim', bytes: body.slice(), weapon: false };
    return { name: stem + '.zip', bytes: writeZip([{ name: stem + '.anim', bytes: body }, { name: stem + '_weapon.anim', bytes: w }], when), weapon: true };
  }

  /* ---------- a limit pack (.a00) as the thing changed ----------
     Every limit pack seen (vanilla and mods) has 16 records: bodies 0-7, and 8 on the weapon track of each (1 bone). A
     pack of a character without a weapon has full-size records there instead: those are left alone. */
  const PACK_BODIES = 8;
  function openPack(bytes) {
    const f = readAnimFile(bytes), r = f.records;
    if (r.length !== 16) throw new Error('this is not a limit pack: it holds ' + r.length + ' animations, a limit pack 16 (8 and their 8 weapon tracks)');
    const bodyBones = headOf(r[0]).bones;
    if (bodyBones === 1 || !r.slice(0, PACK_BODIES).every(x => headOf(x).bones === bodyBones)) throw new Error('this is not a limit pack: its first 8 animations do not all have the same number of bones');
    return { kind: 'pack', records: r, tail: f.tail, bodyBones, count: r.length, offset: PACK_BODIES, header: null, character: false };
  }
  function packUsed(pack) { const out = []; for (let n = 0; n < PACK_BODIES; n++) if (!isDummy(pack.records[n])) out.push(n); return out; }
  function packHasTrack(pack, n) { return headOf(pack.records[n + PACK_BODIES]).bones === 1; }
  /* replace one animation of a limit pack: a = { number, body, weapon: record | null (the placeholder), label }
     -> { bytes, notes, problems }: record `number` and, when it is one, its weapon track; nothing else */
  function overwritePack(pack, a) {
    const problems = [], notes = [], hb = headOf(a.body);
    if (!(a.number >= 0 && a.number < PACK_BODIES)) problems.push(hex(a.number) + ' is a weapon track number of the pack: its animations are 00-07');
    else if (isDummy(pack.records[a.number])) problems.push(hex(a.number) + ' holds no animation to overwrite');
    if (hb.bones !== pack.bodyBones) problems.push(a.label + ': ' + hb.bones + ' bones, this pack\'s animations have ' + pack.bodyBones + ' (it was made for another skeleton)');
    if (a.weapon && headOf(a.weapon).bones !== 1) problems.push(a.label + ': its weapon track has ' + headOf(a.weapon).bones + ' bones, a weapon track has 1');
    if (problems.length) return { problems, notes };
    const table = pack.records.slice(), old = table[a.number + PACK_BODIES];
    table[a.number] = a.body;
    if (!packHasTrack(pack, a.number)) notes.push('the pack has no weapon track for ' + hex(a.number) + ' (a character without a weapon): only the body is replaced');
    else if (a.weapon) table[a.number + PACK_BODIES] = a.weapon;
    else if (!isDummy(old)) table[a.number + PACK_BODIES] = dummy(1);
    if (a.weapon && packHasTrack(pack, a.number) && headOf(a.weapon).frames < hb.frames) notes.push(hex(a.number) + ' (' + a.label + '): the weapon track has ' + headOf(a.weapon).frames + ' frames for ' + hb.frames + ': the weapon disappears for the last frames');
    return { bytes: writeAnimFile(table, pack.tail), notes, problems };
  }

  /* ---------- a .zip of animations (what the Retarget tab's Download gives: NAME.anim + NAME_weapon.anim) ----------
     Stored (uncompressed) entries only, which is what this page writes; Python's zipfile and every unzip tool read it. */
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function put16(b, o, v) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function dosTime(d) {
    if (!d) return { time: 0, date: (1 << 5) | 1 };                         // 1980-01-01 00:00
    return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }
  // files: [{name, bytes}] -> the bytes of a .zip holding them as they are
  function writeZip(files, when) {
    const enc = new TextEncoder(), t = dosTime(when), parts = [], central = []; let o = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.bytes, crc = crc32(data);
      const lh = new Uint8Array(30 + name.length);
      put32(lh, 0, 0x04034b50); put16(lh, 4, 20); put16(lh, 6, 0x0800); put16(lh, 8, 0); put16(lh, 10, t.time); put16(lh, 12, t.date);
      put32(lh, 14, crc); put32(lh, 18, data.length); put32(lh, 22, data.length); put16(lh, 26, name.length); put16(lh, 28, 0); lh.set(name, 30);
      const ch = new Uint8Array(46 + name.length);
      put32(ch, 0, 0x02014b50); put16(ch, 4, 20); put16(ch, 6, 20); put16(ch, 8, 0x0800); put16(ch, 10, 0); put16(ch, 12, t.time); put16(ch, 14, t.date);
      put32(ch, 16, crc); put32(ch, 20, data.length); put32(ch, 24, data.length); put16(ch, 28, name.length); put32(ch, 42, o); ch.set(name, 46);
      parts.push(lh, data); central.push(ch); o += lh.length + data.length;
    }
    let clen = 0; central.forEach(c => { clen += c.length; });
    const end = new Uint8Array(22); put32(end, 0, 0x06054b50); put16(end, 8, files.length); put16(end, 10, files.length); put32(end, 12, clen); put32(end, 16, o);
    const out = new Uint8Array(o + clen + 22); let p = 0;
    for (const x of parts.concat(central, [end])) { out.set(x, p); p += x.length; }
    return out;
  }
  // a .zip -> [{name, bytes}] (folders left out); a compressed entry is refused in plain words
  function readZip(bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let e = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) if (u32(bytes, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not a .zip file');
    const n = u16(bytes, e + 10), dec = new TextDecoder(), out = []; let c = u32(bytes, e + 16);
    for (let k = 0; k < n; k++) {
      if (c + 46 > bytes.length || u32(bytes, c) !== 0x02014b50) throw new Error('the .zip is damaged');
      const method = u16(bytes, c + 10), size = u32(bytes, c + 20), nl = u16(bytes, c + 28), xl = u16(bytes, c + 30), cl = u16(bytes, c + 32), lo = u32(bytes, c + 42);
      const name = dec.decode(bytes.subarray(c + 46, c + 46 + nl)); c += 46 + nl + xl + cl;
      if (/\/$/.test(name)) continue;
      if (method !== 0) throw new Error(name + ' is compressed in the .zip: unzip it and choose the .anim files themselves (the page reads only the .zip it wrote)');
      if (u32(bytes, lo) !== 0x04034b50) throw new Error('the .zip is damaged');
      const d = lo + 30 + u16(bytes, lo + 26) + u16(bytes, lo + 28);
      if (d + size > bytes.length) throw new Error('the .zip is damaged');
      out.push({ name, bytes: bytes.slice(d, d + size) });
    }
    return out;
  }

  /* ---------- which single .anim is the weapon track of which ----------
     The Retarget tab saves a body as NAME.anim and its weapon track as NAME_weapon.anim. A browser that already has
     a file of that name adds a copy number (NAME(1).anim, NAME (1).anim), but it numbers each name on its own: once a
     body was saved without its weapon file, NAME(3).anim goes with NAME_weapon(2).anim. So the copy number is NOT
     used to pair; the stem is, and, when one stem has several files, the time each was saved (File.lastModified:
     the old page saved the weapon 0.4 s after the body; the two files out of one .zip carry the same time). */
  function animKey(fileName) {
    const b = String(fileName).split(/[\\/]/).pop().toLowerCase();
    const m = /^(.*?)(?:\s?\((\d+)\))?\.anim$/.exec(b);
    if (!m) return null;
    const w = /^(.*)_weapon$/.exec(m[1]);
    return { stem: w ? w[1] : m[1], copy: m[2] || '', weapon: !!w };
  }
  const PAIR_MS = 2000;           // with several files of a name: a body and a weapon saved within this belong together
  const PAIR_ONE_MS = 60000;      // one body and one weapon file of a name: they pair unless saved further apart than this
  const timeOf = x => (typeof x.time === 'number' && x.time > 0 ? x.time : null);
  function apart(a, b) {          // null: a time is not known; else the gap in ms
    const ta = timeOf(a), tb = timeOf(b);
    return ta === null || tb === null ? null : Math.abs(ta - tb);
  }
  /* items: sourceList items (bodies, and weapon-only .anim files marked weaponTrack), each with .time when known.
     Per stem: one body that has no weapon yet and one NAME_weapon file pair, unless both times are known and more
     than PAIR_ONE_MS apart (the Retarget tab's two "only" buttons are two clicks, seconds apart). With several of either, a weapon pairs with the one body saved within PAIR_MS of it (and that
     body with no other weapon in that time). Everything else is left unpaired and reported in `unsure`.
     -> { items: what is left to list, pairs: [{ body, weapon }], unsure: [{ stem, bodies, weapons, gap? }] }
     (the body items are changed in place) */
  function pairByName(items) {
    const pairs = [], unsure = [], groups = new Map();
    const group = stem => { if (!groups.has(stem)) groups.set(stem, { bodies: [], weapons: [] }); return groups.get(stem); };
    for (const x of items) {
      if (!x.single) continue;
      const k = animKey(x.name); if (!k) continue;
      if (x.weaponTrack) { if (k.weapon) group(k.stem).weapons.push(x); }
      else if (!k.weapon && !x.weapon) group(k.stem).bodies.push(x);
    }
    const pair = (b, w) => { b.weapon = w.body; b.weaponLabel = w.label; pairs.push({ body: b, weapon: w }); };
    groups.forEach((g, stem) => {
      if (!g.bodies.length || !g.weapons.length) return;
      if (g.bodies.length === 1 && g.weapons.length === 1) {
        const gap = apart(g.bodies[0], g.weapons[0]);
        if (gap === null || gap <= PAIR_ONE_MS) pair(g.bodies[0], g.weapons[0]);
        else unsure.push({ stem, bodies: g.bodies.slice(), weapons: g.weapons.slice(), gap });
        return;
      }
      const near = (b, w) => { const d = apart(b, w); return d !== null && d <= PAIR_MS; };
      const done = new Set();
      for (const w of g.weapons) {
        const bs = g.bodies.filter(b => !done.has(b) && near(b, w));
        if (bs.length !== 1 || g.weapons.filter(v => v !== w && !done.has(v) && near(bs[0], v)).length) continue;
        pair(bs[0], w); done.add(bs[0]); done.add(w);
      }
      const bodies = g.bodies.filter(b => !done.has(b)), weapons = g.weapons.filter(w => !done.has(w));
      if (bodies.length && weapons.length) unsure.push({ stem, bodies, weapons });
    });
    const used = new Set(pairs.map(p => p.weapon));
    return { items: items.filter(x => !used.has(x)), pairs, unsure };
  }

  /* Sources: what animations a loaded file offers, with the weapon track that goes with each.
     -> { kind, items: [{ index, body, weapon, label, file, name, single?, weaponTrack? }], weapons: [{ index, rec, label, file }] }
     items are the body animations (a single .anim of 1 bone is listed with weaponTrack: true: it is a weapon track);
     weapons are every weapon track (1 bone) the file holds, for choosing one by hand. */
  function singleItem(fileName, rec, label) {
    const one = headOf(rec).bones === 1;
    return { index: 0, body: rec, weapon: null, label: label || fileName, file: label || fileName, name: fileName, single: true, weaponTrack: one || undefined };
  }
  /* Which layout an animation file has, so each body can be given its weapon track (the same rule as ui_logic
     weaponRefIndex, retarget_core targetWeaponReference and anim_retarget.weapon_layout):
     - a limit pack (16 records, 8 on of 1 bone): body n (0-7) with n + 8;
     - a party xxda (records 52-55 of 1 bone): body n with n + 0x34 (0-33, and the bands 68-9b and d0-ff);
     - N bodies + M weapon tracks: body i with N + i (i < M). N and M are the skeleton header's dword 7 and dword 10
       when `counts` ({body, weapon}, from the model's xxaa) is given and fits the file (N + M records); otherwise they
       are read from the file itself: its bodies first (more than 1 bone each), then only 1-bone records (for every
       vanilla battle model these are the header's counts).
     - more than 32 records in bands of 16 (what Add slots makes of a 16 + 16 model: 00-0f bodies, 10-1f their tracks,
       20-2f bodies, 30-3f their tracks, ..): body i (in an even band) with i + 16. By the header (16 + M, M > 16) or,
       without it, by the file: every record of an even band has more than 1 bone, every one of an odd band 1 bone.
       Checked before the party rule; no vanilla file is so (isBands16).
     -> { kind: 'pack' | 'party model' | 'bodies + weapons' | 'animations', bodies, weapons, from: 'header' | 'file',
          bands?: true } */
  function isBands16(recs, counts) {
    if (recs.length <= 2 * PAIR_BODY || headOf(recs[0]).bones === 1) return false;
    if (counts && counts.body + counts.weapon === recs.length) return counts.body === PAIR_BODY;
    return recs.every((r, i) => (headOf(r).bones === 1) !== isPairBody(i));
  }
  function layoutOf(recs, counts) {
    const bodyBones = recs.length ? headOf(recs[0]).bones : 0;
    if (recs.length === 16 && recs.slice(8).every(r => headOf(r).bones === 1)) return { kind: 'pack', bodies: 8, weapons: 8, from: 'file' };
    if (isBands16(recs, counts)) return { kind: 'bodies + weapons', bodies: PAIR_BODY, weapons: recs.length - PAIR_BODY, from: counts && counts.body + counts.weapon === recs.length ? 'header' : 'file', bands: true };
    if (recs.length > PARTY_BODY && recs.slice(PARTY_BODY, PARTY_BODY + 4).every(r => headOf(r).bones === 1)) return { kind: 'party model', bodies: PARTY_BODY, weapons: recs.length - PARTY_BODY, from: 'file' };
    const plain = { kind: 'animations', bodies: recs.length, weapons: 0, from: 'file' };
    if (bodyBones === 1) return plain;
    let nb, from;
    if (counts && counts.body + counts.weapon === recs.length) { nb = counts.body; from = 'header'; }
    else { nb = 0; while (nb < recs.length && headOf(recs[nb]).bones !== 1) nb++; from = 'file'; if (!recs.slice(nb).every(r => headOf(r).bones === 1)) return plain; }
    const nw = recs.length - nb;
    return nb > 0 && nw > 0 ? { kind: 'bodies + weapons', bodies: nb, weapons: nw, from } : Object.assign(plain, { from });
  }
  /* counts ({body, weapon}: the source model's xxaa dword 7 and 10, or left out) decide the layout, see layoutOf */
  function sourceList(fileName, bytes, counts) {
    const lower = (fileName || '').toLowerCase();
    if (lower.endsWith('.anim')) {
      const it = singleItem(fileName, readSingle(bytes));
      return { kind: 'single', items: [it], weapons: it.weaponTrack ? [{ index: 0, rec: it.body, label: fileName, file: fileName }] : [] };
    }
    if (lower.endsWith('.zip')) {
      const entries = readZip(bytes), all = [], skipped = [];
      for (const e of entries) {
        if (!/\.anim$/i.test(e.name)) { skipped.push(e.name); continue; }
        all.push(singleItem(e.name.split('/').pop(), readSingle(e.bytes), fileName + ': ' + e.name.split('/').pop()));
      }
      if (!all.length) throw new Error('the .zip holds no .anim file');
      const weapons = all.filter(x => x.weaponTrack).map(x => ({ index: 0, rec: x.body, label: x.label, file: x.label }));
      return { kind: 'zip', items: pairByName(all).items, weapons, skipped };
    }
    const f = readAnimFile(bytes), recs = f.records, items = [], weapons = [], lay = layoutOf(recs, counts);
    const bodyBones = recs.length ? headOf(recs[0]).bones : 0;
    const bodyOfParty = i => i < PARTY_BODY || PARTY_BANDS.some(([lo, hi]) => i >= lo && i <= hi);
    const track = j => j < recs.length && !isDummy(recs[j]) && headOf(recs[j]).bones === 1;
    recs.forEach((r, i) => {
      if (isDummy(r)) return;
      if (headOf(r).bones === 1 && bodyBones !== 1) { weapons.push({ index: i, rec: r, label: fileName + ' ' + hex(i), file: fileName }); return; }   // a weapon track itself
      let wi = -1;
      if (lay.kind === 'pack') { if (i < 8) wi = i + 8; }
      else if (lay.kind === 'party model') { if (bodyOfParty(i) && track(i + WEAPON_OFFSET)) wi = i + WEAPON_OFFSET; }
      else if (lay.bands) { if (isPairBody(i) && track(i + PAIR_OFFSET)) wi = i + PAIR_OFFSET; }
      else if (lay.kind === 'bodies + weapons') { if (i < lay.bodies && i < lay.weapons && track(lay.bodies + i)) wi = lay.bodies + i; }
      const it = { index: i, body: r, weapon: wi < 0 ? null : recs[wi], label: fileName + ' ' + hex(i), file: fileName, name: fileName };
      if (wi >= 0) it.weaponIndex = wi;
      items.push(it);
    });
    return { kind: lay.kind, items, weapons, layout: lay };
  }

  const api = { PARTY_BODY, WEAPON_OFFSET, PARTY_BANDS, PAIR_BODY, PAIR_OFFSET, PAIR_BANDS, LIMIT_PACK, MAX_INDEX, hex, headOf, isDummy, dummy, readAnimFile, writeAnimFile, readSingle,
    readHeader, openModel, otherText, kindText, modelWarnings, isWeaponSlot, isPairBody, isBands16, freeNumbers, placeholderNumbers, usedNumbers, keptFrames, fpsLook, playsText, overwriteWarnings, replaceText, oldFile, openPack, packUsed, packHasTrack, overwritePack, rangeText, scriptBytes, build, layoutOf, sourceList, crc32, writeZip, readZip, animKey, pairByName, PAIR_MS, PAIR_ONE_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SKELETON_MASTER = api;
})(typeof self !== 'undefined' ? self : this);
