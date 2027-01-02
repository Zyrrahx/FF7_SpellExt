/* CAMMY FF8 core: the DLL's `engine = ff8` camera texts (reader, writer, assembler) and FF8's player and sequence machine,
   as pure JS (no DOM): it runs in a browser and under node alike, and never touches cammy_core.js.

   EVERY function that copies one of the DLL's carries the C name and the line of src/spellext.c (md5 68787467fc8054ad1d9c02235621bc89,
   79,169 lines) in its comment. The reader is checked against the DLL's own code, cut verbatim and run natively
   (the native/ and verify/ folders of the work that made it): same accept/refuse, same line, same message, same decoded camera.
   A text here is a JS string with one character a byte (read a file's bytes with readAsArrayBuffer and turn each byte into a character, node 'latin1'; never readAsText 'ISO-8859-1', which browsers decode as windows-1252). */
(function (root) {
  'use strict';

  /* ---- the DLL's constants (spellext.c 67878-67930) ---- */
  const LIM = { NUMBER: 0x2000, POOL_BYTES: 65536, SEGMENTS: 8192, CHAIN: 16, KEYS: 32, FRAMES: 600, SEG_FRAMES: 2047, SCALE_MAX: 16000,
    BONES: 64, SEQ_BYTES: 2048, SEQ_LABELS: 256, SEQ_STEPS: 4096, ROLL_LINES: 32, ROLL_MAX: 8192, OWN_CAMERAS: 256, NAME: 60 };
  const REF = { WORLD: 0, CAMERA: 1, FOCUS: 2, FRAME: 3, TARGET: 4, CASTER: 5, GROUP: 6, EFFECT: 7, HOME: 9, FRAME_HOME: 10 };
  const PLACE = 0xff;
  const FLAG = { SNAP: 1, HAS_H: 2, HAS_ROLL: 4, EMPTY: 8 };
  const ZOOM = { FOV: 0, DOLLY: 1, NONE: 2 };
  const H_HOME = 512;
  const SEQ = { YIELD: 1, END: 2, HALT: 3, ERROR: 4 };

  /* ---- text helpers (12612-12680) on a byte array ---- */
  const isSpace = c => c === 32 || c === 9 || c === 13;                          // is_space 12612
  function hexDigit(c) { if (c >= 48 && c <= 57) return c - 48; c |= 0x20; return c >= 97 && c <= 102 ? c - 97 + 10 : -1; }   // hex_digit 12628
  const low = c => (c >= 65 && c <= 90 ? c + 32 : c);
  function toBytes(text) { const b = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) b[i] = text.charCodeAt(i) & 0xff; return b; }
  /* word_is 12656: [s, e) is exactly `word`, ignoring case */
  function wordIs(b, s, e, word) { let i = 0; for (; s < e && i < word.length; s++, i++) if (low(b[s]) !== word.charCodeAt(i)) return false; return s === e && i === word.length; }
  /* next_word 12666 on a cursor S = {b, p, stop}: moves S.p to the next word (blanks and commas separate) and returns its end, or -1 */
  function nextWord(S) {
    const b = S.b; let c = S.p;
    while (c < S.stop && (isSpace(b[c]) || b[c] === 44)) c++;
    if (c === S.stop) return -1;
    let e = c; while (e < S.stop && !isSpace(b[e]) && b[e] !== 44) e++;
    S.p = c; return e;
  }
  /* parse_number 12636 + parse_signed 67981: a decimal or 0x number with an optional '-', taking all of [p, end); up to 0xffff. null if not */
  function parseSigned(b, p, end) {
    const neg = p < end && b[p] === 45; if (neg) p++;
    let c = p, value = 0, digits = 0;
    if (end - c > 2 && b[c] === 48 && (b[c + 1] | 0x20) === 120) { for (c += 2; c < end && hexDigit(b[c]) >= 0; c++, digits++) value = (value * 16 + hexDigit(b[c])) >>> 0; }
    else for (; c < end && b[c] >= 48 && b[c] <= 57; c++, digits++) value = (value * 10 + (b[c] - 48)) >>> 0;
    if (!digits || c !== end || value > 0xffff) return null;
    return neg ? 0 - value : value;
  }
  /* trim 12619: [p, e) without blanks at both ends -> [p, e] */
  function trimRange(b, p, e) { while (p < e && isSpace(b[p])) p++; while (e > p && isSpace(b[e - 1])) e--; return [p, e]; }
  const str = (b, s, e) => { let r = ''; for (let i = s; i < e; i++) r += String.fromCharCode(b[i]); return r; };

  /* camera_roll_div 68010-ish ((a + b/2) / b rounded half away from 0, b > 0; C int division truncates) */
  function rollDiv(a, b) { return a >= 0 ? Math.trunc((a + Math.trunc(b / 2)) / b) : -Math.trunc((-a + Math.trunc(b / 2)) / b); }

  /* ---- FF7 command layouts (camera_operands, 67941): only the reader needs them, to give the DLL's verdict on an FF7 text ---- */
  function cameraOperands(kind, op) {
    if (kind === 0) switch (op) {
      case 0xd5: return 'w';
      case 0xd6: case 0xd9: case 0xda: case 0xdb: case 0xdc: case 0xdf: case 0xe1: case 0xf1: case 0xf4: case 0xfe: case 0xff: return '';
      case 0xd7: case 0xe0: return 'bb';
      case 0xd8: case 0xe3: case 0xeb: return 'bbwwwb';
      case 0xdd: case 0xde: case 0xe2: case 0xf5: return 'b';
      case 0xe4: case 0xe5: case 0xe7: case 0xe9: return 'bwwwb';
      case 0xe6: return 'wwwb';
      case 0xef: return 'bbwww';
      case 0xf0: case 0xf7: return 'bwww';
      case 0xf2: case 0xf3: return 'bww';
      case 0xf8: return 'wwwwww';
      case 0xf9: return 'www';
      default: return null;
    }
    switch (op) {
      case 0xd8: case 0xe3: case 0xec: return 'bbwwwb';
      case 0xd9: case 0xdb: case 0xdc: case 0xdf: case 0xe1: case 0xf4: case 0xfe: case 0xff: return '';
      case 0xdd: case 0xde: case 0xe2: case 0xf5: return 'b';
      case 0xe0: return 'bb';
      case 0xe4: case 0xe5: case 0xe8: case 0xea: return 'bwwwb';
      case 0xe6: return 'wwwb';
      case 0xf0: return 'bbwww';
      case 0xf8: case 0xf9: return 'bwww';
      case 0xfa: return 'www';
      default: return null;
    }
  }

  /* ---- [roll] lines (camera_roll_line 68093; the glide helpers 68013-68070) ---- */
  function rollGlide(from, to, t, over, flags) {              // camera_roll_glide
    if (over <= 0 || t >= over) return to;
    if (t <= 0) return from;
    if (!(flags & 1)) return from + rollDiv((to - from) * t, over);
    let p = rollDiv(t * 1024, over) >>> 0;
    p = Math.floor((p * p * (3 * 1024 - 2 * p) + (1 << 19)) / 1048576);   // (p * p * (3 * 1024 - 2 * p) + 2^19) >> 20, at most 2^30: no wrap
    return from + rollDiv((to - from) * (p | 0), 1024);
  }
  function rollAt(r, count, frame) {                          // camera_roll_at
    let k = -1; for (let i = 0; i < count && r[i].at <= frame; i++) k = i;
    return k < 0 ? 0 : rollGlide(r[k].start, r[k].to, frame - r[k].at, r[k].over, r[k].flags);
  }
  const ROLL_SHAPE = 'a roll line looks like: at FRAME roll ANGLE [over FRAMES] [ease]';
  function rollLine(cam, S, item) {                            // camera_roll_line
    const b = S.b; let we, at, to, over = 0, ease = 0, overGiven = 0, v;
    if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, 'at')) return ROLL_SHAPE;
    S.p = we;
    if ((we = nextWord(S)) < 0 || (at = parseSigned(b, S.p, we)) === null) return ROLL_SHAPE;
    if (at < 0 || at >= LIM.FRAMES) return "at: the frame is 0 to 599 (a native effect's frames, 0 = its first)";
    S.p = we;
    if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, 'roll')) return ROLL_SHAPE;
    S.p = we;
    if ((we = nextWord(S)) < 0 || (to = parseSigned(b, S.p, we)) === null) return ROLL_SHAPE;
    if (to < -LIM.ROLL_MAX || to > LIM.ROLL_MAX) return 'roll: the angle is -8192 to 8192 (4096ths of a turn: 1024 a quarter, 2048 a half)';
    for (S.p = we; (we = nextWord(S)) >= 0; S.p = we) {
      if (wordIs(b, S.p, we, 'over') && !overGiven) {
        overGiven = 1; S.p = we;
        if ((we = nextWord(S)) < 0 || (v = parseSigned(b, S.p, we)) === null) return "over is followed by the glide's frames";
        over = v;
        if (over < 0 || over > LIM.FRAMES) return 'over: the glide is 0 to 600 frames';
      } else if (wordIs(b, S.p, we, 'ease') && !ease) ease = 1;
      else return ROLL_SHAPE;
    }
    if (ease && !over) return 'ease needs over FRAMES (a glide to ease)';
    if (cam.roll.length === LIM.ROLL_LINES) return 'more than 32 roll lines';
    if (cam.roll.length && at < cam.roll[cam.roll.length - 1].at) return 'roll lines go in the order of their frames (at)';
    const line = { at: at, over: over, to: to, start: 0, flags: ease ? 1 : 0 };
    line.start = rollAt(cam.roll, cam.roll.length, at);
    cam.roll.push(line);
    if (item) { item.kind = 'rollline'; item.at = at; item.to = to; item.over = over; item.ease = !!ease; }
    return null;
  }

  /* ---- ff8 numbers, scale, references and segment lines (68159-68380) ---- */
  function ff8Number(b, p, end) {                              // camera_ff8_number: decimal or 0x, an optional sign (+ too), a short
    if (p < end && b[p] === 43) p++;
    const v = parseSigned(b, p, end);
    return v !== null && v >= -32768 && v <= 32767 ? v : null;
  }
  function ff8Scale(b, p, end) {                               // camera_ff8_scale: thousandths 1..16000, or -1
    let whole = 0, part = 0, digits = 0, places = 0;
    for (; p < end && b[p] >= 48 && b[p] <= 57; p++, digits++) if ((whole = whole * 10 + (b[p] - 48)) > Math.trunc(LIM.SCALE_MAX / 1000)) return -1;
    if (p < end && b[p] === 46) for (p++; p < end && b[p] >= 48 && b[p] <= 57; p++, places++) { if (places < 3) part = part * 10 + (b[p] - 48); else if (b[p] !== 48) return -1; }
    if (p !== end || (!digits && !places)) return -1;
    for (; places < 3; places++) part *= 10;
    whole = whole * 1000 + part;
    return whole >= 1 && whole <= LIM.SCALE_MAX ? whole : -1;
  }
  const KEY_SHAPE = 'a key looks like: key FRAMES eye REF X Y Z target REF X Y Z';
  function newPoint() { return { ref: 0, bone: 0, at: [0, 0, 0] }; }
  /* camera_ff8_ref 68192: the reference words at S.p; moves S.p past them. null or the DLL's message. `point.refText`: the words as written. */
  function ff8Ref(S, point) {
    const b = S.b; let we = nextWord(S), n; const first = S.p;
    if (we < 0) return KEY_SHAPE;
    point.bone = PLACE;
    if (b[S.p] === 35) {                                       // #hhhh
      let q, code = 0, digits = 0;
      for (q = S.p + 1; q < we && hexDigit(b[q]) >= 0 && digits < 4; q++, digits++) code = code * 16 + hexDigit(b[q]);
      if (!digits || q !== we) return '#hhhh is a reference word of one to four hex digits (FF8 reads its low byte)';
      code &= 0xff;
      if (code === 0xf1 || code === 0xfb) point.ref = REF.WORLD;
      else if (code === 0xf2 || (code >= 0xf5 && code <= 0xf8)) { point.ref = REF.FRAME; point.bone = code === 0xf2 ? 0 : code - 0xf4; }
      else if (code === 0xf3 || code === 0xf4) point.ref = code === 0xf3 ? REF.CAMERA : REF.FOCUS;
      else if (code === 0xf9) point.ref = REF.EFFECT;
      else if (code >= 0x90 && code <= 0xaf) { point.ref = code >= 0xa0 ? REF.TARGET : REF.CASTER; point.bone = (code & 15) === 15 ? PLACE : code & 15; }
      else if (code < 0x90) return "#hhhh: FF8's entity slots (low byte 00-8f) are not played; caster, target, group and the frames are";
      else point.ref = REF.GROUP;
      point.refText = str(b, first, we); S.p = we; return null;
    }
    if (wordIs(b, S.p, we, 'group')) point.ref = REF.GROUP;
    else if (wordIs(b, S.p, we, 'effect')) point.ref = REF.EFFECT;
    else if (wordIs(b, S.p, we, 'camera')) point.ref = REF.CAMERA;
    else if (wordIs(b, S.p, we, 'focus')) point.ref = REF.FOCUS;
    else if (wordIs(b, S.p, we, 'world')) point.ref = REF.WORLD;
    else if (wordIs(b, S.p, we, 'home')) point.ref = REF.HOME;
    else if (wordIs(b, S.p, we, 'frame0.home')) { point.ref = REF.FRAME_HOME; point.bone = 0; }
    else if (wordIs(b, S.p, we, 'home.bone')) return 'home is a spot on the floor and has no bones (home, or caster.bone N)';
    else if (we - S.p === 6 && wordIs(b, S.p, S.p + 5, 'frame') && b[S.p + 5] >= 48 && b[S.p + 5] <= 52) { point.ref = REF.FRAME; point.bone = b[S.p + 5] - 48; }
    else if (wordIs(b, S.p, we, 'target') || wordIs(b, S.p, we, 'caster')) point.ref = (b[S.p] | 0x20) === 116 ? REF.TARGET : REF.CASTER;
    else if (wordIs(b, S.p, we, 'target.bone') || wordIs(b, S.p, we, 'caster.bone')) {
      point.ref = (b[S.p] | 0x20) === 116 ? REF.TARGET : REF.CASTER;
      S.p = we;
      if ((we = nextWord(S)) < 0 || (n = parseSigned(b, S.p, we)) === null || n < 0 || n >= LIM.BONES) return 'target.bone and caster.bone are followed by the bone, 0 to 63';
      point.bone = n;
    } else return 'a reference is camera, focus, world, frame0 to frame4, frame0.home, target, caster, home, target.bone N, caster.bone N, group, effect or #hhhh';
    point.refText = str(b, first, we); S.p = we; return null;
  }
  function newSeg() { return { keys: 0, flags: 0, ease: 0, h: [0, 0], roll: [0, 0], frames: 0, key: [] }; }
  /* camera_ff8_line 68266: one line of an [anim] segment. null or the DLL's message. `item` (optional) gets the line's meaning. */
  function ff8Line(s, S, item) {
    const b = S.b; let we = nextWord(S); const first = S.p; let a, bb;
    if (we < 0) return null;
    S.p = we;
    if (s.flags & FLAG.EMPTY) return 'an empty chain has no other lines';
    if (wordIs(b, first, we, 'empty')) {
      if (s.keys || s.flags || s.ease) return 'empty stands alone in its [anim A variant V] section';
      if (nextWord(S) >= 0) return 'empty stands alone on its line';
      s.flags = FLAG.EMPTY; if (item) item.kind = 'empty'; return null;
    }
    if (wordIs(b, first, we, 'snap')) {
      if (s.flags & FLAG.SNAP) return 'snap is given twice in this segment';
      if (nextWord(S) >= 0) return 'snap stands alone on its line';
      s.flags |= FLAG.SNAP; if (item) item.kind = 'snap'; return null;
    }
    if (wordIs(b, first, we, 'ease')) {
      if ((we = nextWord(S)) < 0 || (a = ff8Number(b, S.p, we)) === null || a < -16 || a > 15) return "ease is followed by FF8's ease count, -16 to 15 (0 straight, below 0 easing in, above easing out)";
      S.p = we;
      if (nextWord(S) >= 0) return 'ease has one number';
      s.ease = a; if (item) { item.kind = 'ease'; item.n = a; } return null;
    }
    if (wordIs(b, first, we, 'h') || wordIs(b, first, we, 'roll')) {
      const zoom = (b[first] | 0x20) === 104, lo = zoom ? 1 : -32768, hi = zoom ? 4096 : 32767;
      if (s.flags & (zoom ? FLAG.HAS_H : FLAG.HAS_ROLL)) return zoom ? 'H is given twice in this segment' : 'roll is given twice in this segment';
      if ((we = nextWord(S)) < 0 || (a = ff8Number(b, S.p, we)) === null || a < lo || a > hi)
        return zoom ? "H is followed by FF8's zoom, 1 to 4096, then > and its end if it changes (H 512 > 352)"
                    : "roll is followed by FF8's roll, -32768 to 32767 (4096 a turn), then > and its end if it changes (roll 0 > 1024)";
      bb = a; S.p = we; let two = false;
      if ((we = nextWord(S)) >= 0) {
        if (!wordIs(b, S.p, we, '>')) return zoom ? 'H looks like: H 512 or H 512 > 352' : 'roll looks like: roll 0 or roll 0 > 1024';
        S.p = we;
        if ((we = nextWord(S)) < 0 || (bb = ff8Number(b, S.p, we)) === null || bb < lo || bb > hi) return zoom ? 'H: the zoom is 1 to 4096' : 'roll: the roll is -32768 to 32767';
        S.p = we; two = true;
        if (nextWord(S) >= 0) return zoom ? 'H looks like: H 512 or H 512 > 352' : 'roll looks like: roll 0 or roll 0 > 1024';
      }
      if (zoom) { s.flags |= FLAG.HAS_H; s.h = [a, bb]; } else { s.flags |= FLAG.HAS_ROLL; s.roll = [a, bb]; }
      if (item) { item.kind = zoom ? 'H' : 'roll'; item.a = a; item.b = two ? bb : null; }
      return null;
    }
    if (!wordIs(b, first, we, 'key')) return "a segment's lines are snap, H, roll, ease and key lines";
    if (s.keys === LIM.KEYS) return "a segment has 32 keys at most (FF8's)";
    const k = s.keys;
    if ((we = nextWord(S)) < 0 || (a = ff8Number(b, S.p, we)) === null) return KEY_SHAPE;
    if (a < 0 || a > LIM.FRAMES) return 'key: the frames are 0 to 600';
    const key = { frames: a, eye: newPoint(), look: newPoint() };
    s.key[k] = key;
    S.p = we;
    for (let i = 0; i < 2; i++) {
      const point = i ? key.look : key.eye;
      if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, i ? 'target' : 'eye')) return KEY_SHAPE;
      S.p = we;
      const problem = ff8Ref(S, point);
      if (problem) return problem;
      for (let c = 0; c < 3; c++) {
        if ((we = nextWord(S)) < 0 || (a = ff8Number(b, S.p, we)) === null) return "a key's offsets are three numbers each (FF8 units, -32768 to 32767)";
        point.at[c] = a; S.p = we;
      }
    }
    if (nextWord(S) >= 0) return KEY_SHAPE;
    if (s.frames + key.frames > LIM.SEG_FRAMES) return "a segment's keys last 2047 frames at most together (FF8 counts its time in a short)";
    s.keys++; s.frames += key.frames;
    if (item) { item.kind = 'keyline'; item.frames = key.frames; item.eye = key.eye; item.target = key.look; }
    return null;
  }


  /* ---- FF8's rsin (camera_ff8_rsin 68330): round(4096 sin(a 2 pi / 4096)), the DLL's own table ---- */
  const QUARTER = new Int16Array([
    0, 6, 13, 19, 25, 31, 38, 44, 50, 57, 63, 69, 75, 82, 88, 94,
    101, 107, 113, 119, 126, 132, 138, 144, 151, 157, 163, 170, 176, 182, 188, 195,
    201, 207, 214, 220, 226, 232, 239, 245, 251, 257, 264, 270, 276, 283, 289, 295,
    301, 308, 314, 320, 326, 333, 339, 345, 351, 358, 364, 370, 376, 383, 389, 395,
    401, 408, 414, 420, 426, 433, 439, 445, 451, 458, 464, 470, 476, 483, 489, 495,
    501, 508, 514, 520, 526, 533, 539, 545, 551, 557, 564, 570, 576, 582, 589, 595,
    601, 607, 613, 620, 626, 632, 638, 644, 651, 657, 663, 669, 675, 682, 688, 694,
    700, 706, 713, 719, 725, 731, 737, 744, 750, 756, 762, 768, 774, 781, 787, 793,
    799, 805, 811, 818, 824, 830, 836, 842, 848, 854, 861, 867, 873, 879, 885, 891,
    897, 904, 910, 916, 922, 928, 934, 940, 946, 953, 959, 965, 971, 977, 983, 989,
    995, 1001, 1007, 1014, 1020, 1026, 1032, 1038, 1044, 1050, 1056, 1062, 1068, 1074, 1080, 1086,
    1092, 1099, 1105, 1111, 1117, 1123, 1129, 1135, 1141, 1147, 1153, 1159, 1165, 1171, 1177, 1183,
    1189, 1195, 1201, 1207, 1213, 1219, 1225, 1231, 1237, 1243, 1249, 1255, 1261, 1267, 1273, 1279,
    1285, 1291, 1297, 1303, 1309, 1315, 1321, 1327, 1332, 1338, 1344, 1350, 1356, 1362, 1368, 1374,
    1380, 1386, 1392, 1398, 1404, 1409, 1415, 1421, 1427, 1433, 1439, 1445, 1451, 1457, 1462, 1468,
    1474, 1480, 1486, 1492, 1498, 1503, 1509, 1515, 1521, 1527, 1533, 1538, 1544, 1550, 1556, 1562,
    1567, 1573, 1579, 1585, 1591, 1596, 1602, 1608, 1614, 1620, 1625, 1631, 1637, 1643, 1648, 1654,
    1660, 1666, 1671, 1677, 1683, 1689, 1694, 1700, 1706, 1711, 1717, 1723, 1729, 1734, 1740, 1746,
    1751, 1757, 1763, 1768, 1774, 1780, 1785, 1791, 1797, 1802, 1808, 1813, 1819, 1825, 1830, 1836,
    1842, 1847, 1853, 1858, 1864, 1870, 1875, 1881, 1886, 1892, 1898, 1903, 1909, 1914, 1920, 1925,
    1931, 1936, 1942, 1947, 1953, 1958, 1964, 1970, 1975, 1981, 1986, 1992, 1997, 2002, 2008, 2013,
    2019, 2024, 2030, 2035, 2041, 2046, 2052, 2057, 2062, 2068, 2073, 2079, 2084, 2090, 2095, 2100,
    2106, 2111, 2117, 2122, 2127, 2133, 2138, 2143, 2149, 2154, 2159, 2165, 2170, 2175, 2181, 2186,
    2191, 2197, 2202, 2207, 2213, 2218, 2223, 2228, 2234, 2239, 2244, 2249, 2255, 2260, 2265, 2270,
    2276, 2281, 2286, 2291, 2296, 2302, 2307, 2312, 2317, 2322, 2328, 2333, 2338, 2343, 2348, 2353,
    2359, 2364, 2369, 2374, 2379, 2384, 2389, 2394, 2399, 2405, 2410, 2415, 2420, 2425, 2430, 2435,
    2440, 2445, 2450, 2455, 2460, 2465, 2470, 2475, 2480, 2485, 2490, 2495, 2500, 2505, 2510, 2515,
    2520, 2525, 2530, 2535, 2540, 2545, 2550, 2555, 2559, 2564, 2569, 2574, 2579, 2584, 2589, 2594,
    2598, 2603, 2608, 2613, 2618, 2623, 2628, 2632, 2637, 2642, 2647, 2652, 2656, 2661, 2666, 2671,
    2675, 2680, 2685, 2690, 2694, 2699, 2704, 2709, 2713, 2718, 2723, 2727, 2732, 2737, 2741, 2746,
    2751, 2755, 2760, 2765, 2769, 2774, 2779, 2783, 2788, 2792, 2797, 2802, 2806, 2811, 2815, 2820,
    2824, 2829, 2833, 2838, 2843, 2847, 2852, 2856, 2861, 2865, 2870, 2874, 2878, 2883, 2887, 2892,
    2896, 2901, 2905, 2910, 2914, 2918, 2923, 2927, 2932, 2936, 2940, 2945, 2949, 2953, 2958, 2962,
    2967, 2971, 2975, 2979, 2984, 2988, 2992, 2997, 3001, 3005, 3009, 3014, 3018, 3022, 3026, 3031,
    3035, 3039, 3043, 3048, 3052, 3056, 3060, 3064, 3068, 3073, 3077, 3081, 3085, 3089, 3093, 3097,
    3102, 3106, 3110, 3114, 3118, 3122, 3126, 3130, 3134, 3138, 3142, 3146, 3150, 3154, 3158, 3162,
    3166, 3170, 3174, 3178, 3182, 3186, 3190, 3194, 3198, 3202, 3206, 3210, 3214, 3217, 3221, 3225,
    3229, 3233, 3237, 3241, 3244, 3248, 3252, 3256, 3260, 3264, 3267, 3271, 3275, 3279, 3282, 3286,
    3290, 3294, 3297, 3301, 3305, 3309, 3312, 3316, 3320, 3323, 3327, 3331, 3334, 3338, 3342, 3345,
    3349, 3352, 3356, 3360, 3363, 3367, 3370, 3374, 3378, 3381, 3385, 3388, 3392, 3395, 3399, 3402,
    3406, 3409, 3413, 3416, 3420, 3423, 3426, 3430, 3433, 3437, 3440, 3444, 3447, 3450, 3454, 3457,
    3461, 3464, 3467, 3471, 3474, 3477, 3481, 3484, 3487, 3490, 3494, 3497, 3500, 3504, 3507, 3510,
    3513, 3516, 3520, 3523, 3526, 3529, 3532, 3536, 3539, 3542, 3545, 3548, 3551, 3555, 3558, 3561,
    3564, 3567, 3570, 3573, 3576, 3579, 3582, 3585, 3588, 3591, 3594, 3597, 3600, 3603, 3606, 3609,
    3612, 3615, 3618, 3621, 3624, 3627, 3630, 3633, 3636, 3639, 3642, 3644, 3647, 3650, 3653, 3656,
    3659, 3661, 3664, 3667, 3670, 3673, 3675, 3678, 3681, 3684, 3686, 3689, 3692, 3695, 3697, 3700,
    3703, 3705, 3708, 3711, 3713, 3716, 3719, 3721, 3724, 3727, 3729, 3732, 3734, 3737, 3739, 3742,
    3745, 3747, 3750, 3752, 3755, 3757, 3760, 3762, 3765, 3767, 3770, 3772, 3775, 3777, 3779, 3782,
    3784, 3787, 3789, 3791, 3794, 3796, 3798, 3801, 3803, 3805, 3808, 3810, 3812, 3815, 3817, 3819,
    3822, 3824, 3826, 3828, 3831, 3833, 3835, 3837, 3839, 3842, 3844, 3846, 3848, 3850, 3852, 3854,
    3857, 3859, 3861, 3863, 3865, 3867, 3869, 3871, 3873, 3875, 3877, 3879, 3881, 3883, 3885, 3887,
    3889, 3891, 3893, 3895, 3897, 3899, 3901, 3903, 3905, 3907, 3909, 3910, 3912, 3914, 3916, 3918,
    3920, 3921, 3923, 3925, 3927, 3929, 3930, 3932, 3934, 3936, 3937, 3939, 3941, 3943, 3944, 3946,
    3948, 3949, 3951, 3953, 3954, 3956, 3958, 3959, 3961, 3962, 3964, 3965, 3967, 3969, 3970, 3972,
    3973, 3975, 3976, 3978, 3979, 3981, 3982, 3984, 3985, 3987, 3988, 3989, 3991, 3992, 3994, 3995,
    3996, 3998, 3999, 4001, 4002, 4003, 4005, 4006, 4007, 4008, 4010, 4011, 4012, 4014, 4015, 4016,
    4017, 4019, 4020, 4021, 4022, 4023, 4024, 4026, 4027, 4028, 4029, 4030, 4031, 4032, 4034, 4035,
    4036, 4037, 4038, 4039, 4040, 4041, 4042, 4043, 4044, 4045, 4046, 4047, 4048, 4049, 4050, 4051,
    4052, 4053, 4053, 4054, 4055, 4056, 4057, 4058, 4059, 4060, 4060, 4061, 4062, 4063, 4064, 4064,
    4065, 4066, 4067, 4067, 4068, 4069, 4070, 4070, 4071, 4072, 4072, 4073, 4074, 4074, 4075, 4076,
    4076, 4077, 4077, 4078, 4079, 4079, 4080, 4080, 4081, 4081, 4082, 4082, 4083, 4083, 4084, 4084,
    4085, 4085, 4086, 4086, 4087, 4087, 4088, 4088, 4088, 4089, 4089, 4089, 4090, 4090, 4090, 4091,
    4091, 4091, 4092, 4092, 4092, 4092, 4093, 4093, 4093, 4093, 4094, 4094, 4094, 4094, 4094, 4095,
    4095, 4095, 4095, 4095, 4095, 4095, 4096, 4096, 4096, 4096, 4096, 4096, 4096, 4096, 4096, 4096,
    4096,
  ]);
  function rsin(a) { a &= 4095; return a <= 1024 ? QUARTER[a] : a <= 2048 ? QUARTER[2048 - a] : a <= 3072 ? -QUARTER[a - 2048] : -QUARTER[4096 - a]; }

  /* ---- the [sequence] assembler (camera_ff8_seq_var 68905, _seq_var_ok 68921, _seq_line 68931, _assemble 69079) ---- */
  function seqVar(b, p, end) {
    let v = 0;
    if (end - p < 4 || end - p > 5 || (b[p] | 0x20) !== 118 || (b[p + 1] | 0x20) !== 97 || (b[p + 2] | 0x20) !== 114) return -1;
    for (p += 3; p < end; p++) { if (hexDigit(b[p]) < 0) return -1; v = v * 16 + hexDigit(b[p]); }
    return v;
  }
  const seqVarOk = v => (v >= 0x80 && v < 0xf0 ? 'variables 80-ef are refused: FF8 keeps them outside its own frame (only 00-7f and f0-ff are safe)' : null);
  const JUMPS = ['jmp', 'jgt', 'jge', 'jeq', 'jne', 'jle', 'jlt'];
  const ACC_OPS = ['=', '+=', '-=', '*=', '/=', '&=', '|=', '^=', '%='];
  const SEQ_NAMES = [['start', 0x00, 1], ['wait', 0x01, 0], ['end', 0x02, 0], ['save', 0x03, 0], ['blend', 0x04, 1],
    ['hold', 0x06, 0], ['release', 0x07, 0], ['stop', 0x08, 0], ['skip', 0x09, 1], ['halt', 0x0a, 1]];
  /* One sequence line (comment gone, trimmed, label taken off) at S: {problem} or {size, jump, code[3], target:[s,e]|null, rel} */
  function seqLine(S) {
    const b = S.b; const r = { problem: null, size: 0, jump: 0, code: [0, 0, 0], target: null, rel: 0 };
    let we = nextWord(S); const first = S.p; let n, v, i;
    if (we < 0) return r;
    S.p = we;
    for (i = 0; i < 7; i++)
      if (wordIs(b, first, we, JUMPS[i]) || (we - first === 5 && wordIs(b, first, first + 3, JUMPS[i]) && b[first + 3] === 46 && (b[first + 4] | 0x20) === 119)) {
        const wide = we - first === 5;
        if ((we = nextWord(S)) < 0) { r.problem = 'a jump needs its label (jmp L0010) or @N'; return r; }
        r.target = [S.p, we];
        if (b[S.p] === 64) {
          n = parseSigned(b, S.p + 1, we);
          if (n === null || n < -32768 || n > 32767) { r.problem = "@N is the jump's offset from its own first byte"; return r; }
          r.rel = n; r.target = null;
        }
        S.p = we;
        if (nextWord(S) >= 0) { r.problem = 'a jump has one label'; return r; }
        r.code[0] = (wide ? 0xed : 0xe6) + i; r.size = wide ? 3 : 2; r.jump = wide ? 2 : 1;
        return r;
      }
    if (wordIs(b, first, we, 'acc')) {
      let value, kind;
      if ((we = nextWord(S)) < 0) { r.problem = 'acc is followed by an operation (=, +=, -=, *=, /=, &=, |=, ^=, %=) and a value'; return r; }
      if (wordIs(b, S.p, we, 'clear')) { r.problem = "acc clear (e4) is refused: FF8's VM never moves past it (0050dc92 does not step the program on): a hang"; return r; }
      for (i = 0; i < 9 && !wordIs(b, S.p, we, ACC_OPS[i]); i++);
      if (i === 9) { r.problem = 'acc is followed by =, +=, -=, *=, /=, &=, |=, ^= or %='; return r; }
      r.code[0] = 0xc0 + 4 * i;
      S.p = we;
      if ((we = nextWord(S)) < 0) { r.problem = 'the value is missing: varHH, N (-128 to 127), u8 N or s16 N'; return r; }
      if ((v = seqVar(b, S.p, we)) >= 0) {
        const bad = seqVarOk(v); if (bad) { r.problem = bad; return r; }
        kind = 3; value = v;
      } else if (wordIs(b, S.p, we, 'u8') || wordIs(b, S.p, we, 's16')) {
        kind = (b[S.p] | 0x20) === 117 ? 2 : 0;
        S.p = we;
        if ((we = nextWord(S)) < 0 || (value = parseSigned(b, S.p, we)) === null || (kind === 2 ? value < 0 || value > 255 : value < -32768 || value > 32767)) {
          r.problem = kind === 2 ? 'u8 is followed by 0 to 255' : 's16 is followed by -32768 to 32767'; return r;
        }
      } else {
        if ((value = parseSigned(b, S.p, we)) === null || value < -128 || value > 127) { r.problem = 'a plain value is -128 to 127 (write u8 N or s16 N for others), or varHH'; return r; }
        kind = 1;
      }
      S.p = we;
      if (nextWord(S) >= 0) { r.problem = 'acc OP VALUE has one value'; return r; }
      r.code[0] |= kind; r.code[1] = value & 0xff; r.code[2] = (value >> 8) & 0xff;
      r.size = kind ? 2 : 3;
      return r;
    }
    if ((v = seqVar(b, first, we)) >= 0) {
      const bad = seqVarOk(v);
      if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, '=')) { r.problem = 'a store looks like varHH = acc'; return r; }
      S.p = we;
      if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, 'acc')) { r.problem = 'a store looks like varHH = acc'; return r; }
      S.p = we;
      if (nextWord(S) >= 0) { r.problem = 'a store looks like varHH = acc'; return r; }
      if (bad) { r.problem = bad; return r; }
      r.code[0] = 0xe5; r.code[1] = v; r.size = 2;
      return r;
    }
    for (i = 0; i < SEQ_NAMES.length && !wordIs(b, first, we, SEQ_NAMES[i][0]); i++);
    if (i === SEQ_NAMES.length) {
      r.problem = wordIs(b, first, we, 'bytes') ? "bytes lines are refused: FF8's programs are whole instructions"
        : 'not a sequence line (start, wait, end, save, blend, hold, release, stop, skip, halt, acc, varHH = acc, jmp ...)';
      return r;
    }
    r.code[0] = SEQ_NAMES[i][1]; r.size = 1;
    if (SEQ_NAMES[i][2]) {
      if ((we = nextWord(S)) < 0) { r.problem = 'start, blend, skip and halt are followed by a number (start: or varHH)'; return r; }
      if (SEQ_NAMES[i][1] === 0x00 && (v = seqVar(b, S.p, we)) >= 0) {
        if (v >= 0x80) { r.problem = "start varHH takes a variable 00-7f (FF8's opcode 05 reads through FUN_00509640, which has no f0-ff)"; return r; }
        r.code[0] = 0x05; r.code[1] = v;
      } else {
        if ((n = parseSigned(b, S.p, we)) === null || n < 0 || n > 255) { r.problem = 'start, blend, skip and halt take a byte, 0 to 255'; return r; }
        if (SEQ_NAMES[i][1] === 0x04 && !n) { r.problem = "blend 0 is refused: FF8's blend task divides by it (00509930)"; return r; }
        if (SEQ_NAMES[i][1] === 0x0a) {
          if (n < 0x0a || n > 0xbf) { r.problem = "halt N: N is 0x0a to 0xbf (FF8's opcodes that stop the sequence)"; return r; }
          r.code[0] = n; r.size = 0;
        } else r.code[1] = n;
      }
      r.size += 1;
      S.p = we;
    }
    if (nextWord(S) >= 0) { r.problem = 'too many words on this sequence line'; return r; }
    return r;
  }
  /* The size in bytes of the instruction at op (the end-of-assembly walk 69160 and the VM 69226 use the same table) */
  function seqSize(op) {
    return op < 0xc0 ? (op === 0x00 || op === 0x04 || op === 0x05 || op === 0x09 ? 2 : 1) : op < 0xe4 ? ((op & 3) ? 2 : 3) : op === 0xe5 ? 2 : op <= 0xec ? 2 : 3;
  }
  /* camera_ff8_assemble 69079: [from, to) of b -> {problem, line, bytes (Uint8Array), length}. firstLine = the file line of `from`. */
  function assemble(b, from, to, firstLine) {
    const out = new Uint8Array(LIM.SEQ_BYTES + 4);
    const label = [], labelLen = [], labelAt = []; let labels = 0, last = -1, length = 0, problemLine = firstLine;
    const rows = [];
    const res = (problem) => ({ problem, line: problemLine, bytes: out, length, rows });
    const same = (a, c, n) => { for (; n > 0; n--) if (b[a++] !== b[c++]) return false; return true; };
    for (let pass = 0; pass < 2; pass++) {
      let line, end, at = 0, number = firstLine;
      for (line = from; line < to; line = end + 1, number++) {
        for (end = line; end < to && b[end] !== 10; end++);
        let stop; for (stop = line; stop < end && b[stop] !== 59; stop++);
        problemLine = number;
        let [p, st] = trimRange(b, line, stop);
        if (p === st) continue;
        const S = { b, p, stop: st };
        const we = nextWord(S);
        if (we >= 0) {
          let colon; for (colon = S.p; colon < we && b[colon] !== 58; colon++);
          if (colon < we) {
            if (colon === S.p) return res('a label has a name before its colon (L0010:)');
            if (!pass) {
              for (let i = 0; i < labels; i++) if (labelLen[i] === colon - S.p && same(label[i], S.p, colon - S.p)) return res('this label is given twice');
              if (labels === LIM.SEQ_LABELS) return res('more than 256 labels in the sequence');
              label[labels] = S.p; labelLen[labels] = colon - S.p; labelAt[labels++] = at;
            }
            S.p = colon + 1;
          }
        }
        const r = seqLine(S);
        if (r.problem) return res(r.problem);
        if (!r.size) continue;
        if (at + r.size > LIM.SEQ_BYTES) return res('the sequence is longer than 2048 bytes');
        if (pass) {
          if (r.jump) {
            let rel = r.rel;
            if (r.target) {
              const [ts, te] = r.target; let i;
              for (i = 0; i < labels && (labelLen[i] !== te - ts || !same(label[i], ts, te - ts)); i++);
              if (i === labels) return res('a jump to a label the sequence does not have');
              rel = labelAt[i] - at;
            }
            if (r.jump === 1 && (rel < -128 || rel > 127)) return res('the jump is too far for its byte: write jmp.w (and so on) for a 16-bit jump');
            r.code[1] = rel & 0xff; r.code[2] = (rel >> 8) & 0xff;
          }
          for (let i = 0; i < r.size; i++) out[at + i] = r.code[i];
          rows.push({ line: number, at, size: r.size });
        }
        last = r.code[0];
        at += r.size;
      }
      length = at; problemLine = number - 1;
    }
    if (!length) return res('the [sequence] section has no instruction');
    if (last !== 0x02 && last !== 0xe6 && last !== 0xed && !(last >= 0x0a && last < 0xc0)) return res('the sequence must end with end, halt or jmp (FF8 would run on past it)');
    for (let at = 0; at < length;) {
      const op = out[at], size = seqSize(op);
      if (op >= 0xe6 && op <= 0xf3) {
        const to_at = at + (op <= 0xec ? (out[at + 1] << 24 >> 24) : ((out[at + 1] | out[at + 2] << 8) << 16 >> 16));
        if (to_at < 0 || to_at >= length) return res('a jump goes outside the sequence');
      }
      at += size;
    }
    return res(null);
  }

  /* ---- the camera pool (the DLL keeps one for all cameras: camera_ff8_pool, camera_pool; load_own_cameras 69752) ---- */
  function newPool() { return { ff8Used: 0, poolUsed: 0, segs: [], bytes: new Uint8Array(LIM.POOL_BYTES + 64), cams: 0, numbers: [] }; }
  function newCam() {
    const chain = () => Array.from({ length: 16 }, () => new Array(8).fill(0));
    return { number: -1, script: [null, null, null, null, null, null], length: [0, 0, 0, 0, 0, 0], roll: [], engine: 0, anim: 0, variant: 0,
      unit_scale: 1000, ff8_first: 0, ff8_count: 0, ff8_frames: 0, zoom: ZOOM.FOV, blend: 0, ff8_rolls: 0, sequence: 0, anims: 0, mode: [0, 1],
      seq_at: 0, seq_length: 0, chain_first: chain(), chain_count: chain(), clock: 0 };
  }

  /* parse_camera_text 69317-69747. Reads one camera's text `text` into `pool` (the DLL's global pool; a fresh newPool() reads one file alone).
     Returns { problem: null | message, line, cam, items }. `items`: one entry a line, {raw, line, kind, ...meaning}. It stops at the
     first problem, as the DLL does; the lines after it stay kind 'raw'. The pool is NOT rolled back here (load() does that, as load_own_cameras). */
  function parseCameraText(text, pool) {
    const b = toBytes(text), fileEnd = b.length, cam = newCam();
    const items = [];
    { let s = 0; for (let i = 0; i <= fileEnd; i++) if (i === fileEnd || b[i] === 10) { if (i === fileEnd && s === fileEnd) break; items.push({ raw: text.substring(s, i), line: items.length + 1, kind: 'raw' }); s = i + 1; } }
    let variants = [0, 0, 0], variantCount = 0, kind = -1, lineNumber = 0, rollSection = 0, problemLine = 0;
    let engineGiven = 0, scaleGiven = 0, selectGiven = 0, zoomGiven = 0, blendGiven = 0, modeGiven = 0, seqLine = 0, curA = 0, curV = 0, lastA = -1, lastV = -1, clockGiven = 0;
    let seqFrom = -1, start = -1, sectionItem = null;
    const chainSeen = new Array(16).fill(0);
    const scratch = newSeg(); let seg = scratch;
    cam.number = -1; cam.ff8_first = pool.ff8Used;
    const done = (problem) => ({ problem, line: problemLine, cam, items });

    /* FINISH_SCRIPT 69349-69407, at a heading and at the end of the file; `lineStart` = where the heading line starts (the end of a [sequence]'s text) */
    function finish(lineStart) {
      if (kind === 3 && (seg.flags & FLAG.EMPTY)) {
        if (seg !== scratch) {
          const count = cam.sequence ? cam.chain_count[curA][curV] : cam.ff8_count;
          if (count !== 1) return 'empty: a chain is empty or has segments, not both';
          pool.ff8Used--; cam.ff8_count--;
          if (cam.sequence) cam.chain_count[curA][curV] = 0;
        }
        return null;
      }
      if (kind === 3 && !seg.keys) return 'the segment that ends here has no key line';
      if (kind === 4) {
        if (pool.poolUsed + LIM.SEQ_BYTES > LIM.POOL_BYTES) return 'too much camera script in all (65536 bytes)';
        const r = assemble(b, seqFrom, lineStart < fileEnd ? lineStart : fileEnd, seqLine); if (!r.problem) cam.seq_rows = r.rows;
        if (r.problem) { problemLine = r.line; return r.problem; }
        cam.seq_at = pool.poolUsed; cam.seq_length = r.length;
        for (let i = 0; i < r.length; i++) pool.bytes[pool.poolUsed + i] = r.bytes[i];
        pool.poolUsed += r.length;
      }
      if (kind === 3 && seg.keys >= 3)
        for (let i = 0; i < seg.keys - 1; i++) if (!seg.key[i].frames) return 'in a segment of three keys or more every key but the last lasts one frame at least (FF8\'s spline divides by it)';
      if (kind === 0 || kind === 1) {
        const now = pool.poolUsed;
        if (now === start || (pool.bytes[now - 1] !== 0xff && pool.bytes[now - 1] !== 0xc0)) return 'a script must end with ff (or fe then c0)';
        for (let i = 0; i < variantCount; i++) { cam.script[variants[i] * 2 + kind] = [start, now]; cam.length[variants[i] * 2 + kind] = now - start; }
      }
      return null;
    }

    let line, end;
    for (line = 0; line < fileEnd; line = end + 1) {
      for (end = line; end < fileEnd && b[end] !== 10; end++);
      problemLine = ++lineNumber;
      const item = items[lineNumber - 1];
      let stop; for (stop = line; stop < end && b[stop] !== 59; stop++);
      const hasComment = stop < end;
      let [p, st] = trimRange(b, line, stop); stop = st;
      if (p === stop) { item.kind = hasComment ? 'comment' : 'blank'; continue; }
      if (kind === 4 && b[p] !== 91) { item.kind = 'seq'; continue; }
      if (b[p] === 91) {                                       // a heading
        let pr = finish(line); if (pr) return done(pr);
        kind = -1; variantCount = 0; sectionItem = item;
        if (b[stop - 1] !== 93) return done('a heading looks like [variant 0 1 2 position]');
        const S = { b, p: p + 1, stop: stop - 1 };
        let we = nextWord(S);
        if (we >= 0 && wordIs(b, S.p, we, 'roll')) {
          S.p = we;
          if (nextWord(S) >= 0) return done("the roll section's heading is [roll], with nothing else in it");
          if (rollSection) return done('only one [roll] section in a camera');
          rollSection = 1; kind = 2; item.kind = 'heading'; item.sect = 'roll';
          continue;
        }
        if (we >= 0 && wordIs(b, S.p, we, 'sequence')) {
          S.p = we;
          if (nextWord(S) >= 0) return done("the sequence's heading is [sequence], with nothing else in it");
          if (cam.engine !== 1 || !cam.sequence) return done('a [sequence] section needs engine = ff8 and select = sequence before the first heading');
          if (seqFrom >= 0) return done('only one [sequence] section in a camera');
          seqFrom = end + 1; seqLine = lineNumber + 1; kind = 4; item.kind = 'heading'; item.sect = 'sequence';
          continue;
        }
        if (we >= 0 && wordIs(b, S.p, we, 'anim')) {
          const heading = 'an ff8 segment\'s heading looks like [anim 0 variant 0] (animation 0-15, variant 0-7)';
          let a, v;
          if (cam.engine !== 1) return done('an [anim A variant V] section needs engine = ff8 before the first heading');
          if (!selectGiven) return done('select = ANIM.VARIANT comes before the first [anim ...] section (the chain played)');
          S.p = we;
          if ((we = nextWord(S)) < 0 || (a = parseSigned(b, S.p, we)) === null || a < 0 || a > 15) return done(heading);
          S.p = we;
          if ((we = nextWord(S)) < 0 || !wordIs(b, S.p, we, 'variant')) return done(heading);
          S.p = we;
          if ((we = nextWord(S)) < 0 || (v = parseSigned(b, S.p, we)) === null || v < 0 || v > 7) return done(heading);
          S.p = we;
          if (nextWord(S) >= 0) return done(heading);
          if (cam.sequence) {
            if ((chainSeen[a] >> v & 1) && (a !== lastA || v !== lastV)) return done('the segments of a chain go one after another (this chain had segments before another chain\'s)');
            if (cam.chain_count[a][v] === LIM.CHAIN) return done('more than 16 segments in this chain');
            if (pool.ff8Used === LIM.SEGMENTS) return done('too many ff8 segments in all (8192)');
            if (!cam.chain_count[a][v]) cam.chain_first[a][v] = pool.ff8Used;
            cam.chain_count[a][v]++;
            chainSeen[a] |= 1 << v; lastA = a; lastV = v;
            if (a >= cam.anims) cam.anims = a + 1;
            seg = pool.segs[pool.ff8Used++] = newSeg(); cam.ff8_count++;
          } else if (a === cam.anim && v === cam.variant) {
            if (cam.ff8_count === LIM.CHAIN) return done('more than 16 segments in the chain played');
            if (pool.ff8Used === LIM.SEGMENTS) return done('too many ff8 segments in all (8192)');
            seg = pool.segs[pool.ff8Used++] = newSeg(); cam.ff8_count++;
          } else seg = scratch;
          if (seg === scratch) { seg.keys = seg.flags = seg.ease = seg.frames = 0; seg.h = [0, 0]; seg.roll = [0, 0]; seg.key = []; }
          curA = a; curV = v; kind = 3; item.kind = 'heading'; item.sect = 'anim'; item.a = a; item.v = v;
          continue;
        }
        if (we < 0 || !wordIs(b, S.p, we, 'variant')) return done('a heading looks like [variant 0 1 2 position]');
        if (cam.engine === 1) return done('an engine = ff8 camera has no [variant] scripts (they are made for it)');
        for (S.p = we; (we = nextWord(S)) >= 0; S.p = we) {
          if (wordIs(b, S.p, we, 'position')) kind = 0;
          else if (wordIs(b, S.p, we, 'focus')) kind = 1;
          else if (we - S.p === 1 && b[S.p] >= 48 && b[S.p] <= 50 && variantCount < 3 && kind < 0) variants[variantCount++] = b[S.p] - 48;
          else return done('a heading looks like [variant 0 1 2 position]');
        }
        if (kind < 0 || !variantCount) return done('a heading needs its variants (0, 1, 2) and position or focus');
        start = pool.poolUsed; item.kind = 'heading'; item.sect = 'variant';
        continue;
      }
      if (kind < 0) {                                          // the header: key = value
        let equals; for (equals = p; equals < stop && b[equals] !== 61; equals++);
        let keyEnd = equals, value = equals + 1;
        [p, keyEnd] = trimRange(b, p, keyEnd);
        const hdr = (k, v) => { item.kind = 'key'; item.key = k; item.value = v; };
        const valueText = () => { const [vs, ve] = trimRange(b, value, stop); return str(b, vs, ve); };
        if (equals < stop && wordIs(b, p, keyEnd, 'camera_mode')) {
          const S = { b, p: value, stop }; let m = [0, 0], k, qe;
          if (modeGiven++) return done('camera_mode is given twice');
          for (k = 0; k < 2 && (qe = nextWord(S)) >= 0; k++, S.p = qe)
            if ((m[k] = parseSigned(b, S.p, qe)) === null || m[k] < 0 || m[k] > 255) return done("camera_mode is one or two numbers 0 to 255 (FF8's two bytes var00 is drawn from: camera_mode = 0, 1)");
          if (!k || nextWord(S) >= 0) return done("camera_mode is one or two numbers 0 to 255 (FF8's two bytes var00 is drawn from: camera_mode = 0, 1)");
          cam.mode = [m[0], k === 2 ? m[1] : m[0]]; hdr('camera_mode', valueText());
          continue;
        }
        if (equals < stop && wordIs(b, p, keyEnd, 'clock')) {
          [value, stop] = trimRange(b, value, stop);
          if (clockGiven++) return done('clock is given twice');
          if (wordIs(b, value, stop, 'action')) cam.clock = 1;
          else if (!wordIs(b, value, stop, 'effect')) return done("clock is effect (a native effect's frames, the default) or action (the action's own clock from its effect step)");
          hdr('clock', str(b, value, stop));
          continue;
        }
        if (equals < stop && (wordIs(b, p, keyEnd, 'zoom') || wordIs(b, p, keyEnd, 'blend'))) {
          [value, stop] = trimRange(b, value, stop);
          if ((b[p] | 0x20) === 122) {
            if (zoomGiven++) return done('zoom is given twice');
            if (wordIs(b, value, stop, 'fov')) cam.zoom = ZOOM.FOV;
            else if (wordIs(b, value, stop, 'dolly')) cam.zoom = ZOOM.DOLLY;
            else if (wordIs(b, value, stop, 'none')) cam.zoom = ZOOM.NONE;
            else return done("zoom is fov (FF8's H as the field of view, the default), dolly (the eye moved instead) or none");
            hdr('zoom', str(b, value, stop));
          } else {
            let n;
            if (blendGiven++) return done('blend is given twice');
            if ((n = parseSigned(b, value, stop)) === null || n < 1 || n > 255) return done("blend is FF8's blend back to the battle view, 1 to 255 frames (the effect's last ones)");
            cam.blend = n; hdr('blend', str(b, value, stop));
          }
          continue;
        }
        if (equals < stop && (wordIs(b, p, keyEnd, 'engine') || wordIs(b, p, keyEnd, 'unit_scale') || wordIs(b, p, keyEnd, 'select'))) {
          [value, stop] = trimRange(b, value, stop);
          const c0 = b[p] | 0x20;
          if (c0 === 101) {
            if (engineGiven++) return done('engine is given twice');
            if (wordIs(b, value, stop, 'ff8')) cam.engine = 1;
            else if (!wordIs(b, value, stop, 'ff7')) return done('engine is ff7 (the game\'s scripts, the default) or ff8 (FF8\'s camera, played by SpellExt)');
            hdr('engine', str(b, value, stop));
          } else if (c0 === 117) {
            const scale = ff8Scale(b, value, stop);
            if (scaleGiven++) return done('unit_scale is given twice');
            if (scale < 0) return done('unit_scale is a number from 0.001 to 16 (FF8 units to FF7 units: 1.0, 2.0, 0.5)');
            cam.unit_scale = scale; hdr('unit_scale', str(b, value, stop));
          } else {
            if (selectGiven++) return done('select is given twice');
            if (wordIs(b, value, stop, 'sequence')) { cam.sequence = 1; hdr('select', 'sequence'); continue; }
            const n = stop - value;
            if (n < 3 || n > 4 || b[stop - 2] !== 46 || b[stop - 1] < 48 || b[stop - 1] > 55 || b[value] < 48 || b[value] > 57 || (n === 4 && (b[value] !== 49 || b[value + 1] < 48 || b[value + 1] > 53)))
              return done('select is ANIM.VARIANT: the animation 0-15, a dot, the variant 0-7 (select = 0.0), or sequence');
            cam.anim = n === 4 ? 10 + b[value + 1] - 48 : b[value] - 48;
            cam.variant = b[stop - 1] - 48; hdr('select', str(b, value, stop));
          }
          continue;
        }
        if (equals === stop || !wordIs(b, p, keyEnd, 'camera')) return done('expected camera = NUMBER (in hex) before the first [variant ...] heading');
        [value, stop] = trimRange(b, value, stop);
        if (value === stop) return done('camera = NUMBER: the number is missing');
        let n = 0; const numText = str(b, value, stop);
        for (; value < stop; value++) {
          const digit = hexDigit(b[value]);
          if (digit < 0 || n >= LIM.NUMBER) return done('the camera number must be hex, below 2000');
          n = n * 16 + digit;
        }
        if (n === 0 || n >= LIM.NUMBER) return done('the camera number must be hex, from 1 to 1fff');
        cam.number = n; hdr('camera', numText);
        continue;
      }
      if (kind === 2) {                                        // a [roll] line
        const pr = rollLine(cam, { b, p, stop }, item); if (pr) return done(pr);
        continue;
      }
      if (kind === 3) {                                        // a segment's line
        const pr = ff8Line(seg, { b, p, stop }, item); if (pr) return done(pr);
        continue;
      }
      {                                                        // an FF7 command: its number in hex, then its operands
        const S = { b, p, stop };
        let we = nextWord(S), op = 0, digits = 0;
        for (; S.p < we; S.p++, digits++) {
          const digit = hexDigit(b[S.p]);
          if (digit < 0 || digits === 2) return done("a command line starts with the command's number, two hex digits");
          op = op * 16 + digit;
        }
        if (pool.poolUsed + 16 > LIM.POOL_BYTES) return done('too much camera script in all (65536 bytes)');
        item.kind = 'cmd'; item.op = op;
        if (op === 0xc0) { pool.bytes[pool.poolUsed++] = 0xc0; continue; }
        let layout = cameraOperands(kind, op);
        if (layout === null) return done(kind === 0 ? 'not a position command' : 'not a focus command');
        pool.bytes[pool.poolUsed++] = op;
        for (const ch of layout) {
          let v;
          S.p = we; we = nextWord(S);
          if (we < 0 || (v = parseSigned(b, S.p, we)) === null) return done('a number is missing or is not a number (decimal, or 0x hex)');
          if (ch === 'b') {
            if (v < -128 || v > 255) return done('a number does not fit in a byte');
            pool.bytes[pool.poolUsed++] = v & 0xff;
          } else {
            if (v < -32768) return done('a number does not fit in 16 bits');
            pool.bytes[pool.poolUsed++] = v & 0xff; pool.bytes[pool.poolUsed++] = (v >> 8) & 0xff;
          }
        }
        S.p = we;
        if (nextWord(S) >= 0) return done('too many numbers for this command');
      }
    }
    problemLine = lineNumber;
    { const pr = finish(fileEnd); if (pr) return done(pr); }
    if (cam.number < 0) return done('no camera = NUMBER line');
    if (cam.engine === 1) {
      if (!selectGiven) return done('an engine = ff8 camera needs select = ANIM.VARIANT (the chain played)');
      if (cam.sequence && seqFrom < 0) return done('a select = sequence camera needs its [sequence] section (FF8\'s program)');
      if (!cam.sequence && modeGiven) return done('camera_mode belongs to a select = sequence camera (it is FF8\'s var00)');
      if (!cam.ff8_count) return done(cam.sequence ? 'a select = sequence camera needs one segment at least ([anim A variant V] sections)' : 'no [anim A variant V] section for the chain select names');
      if (cam.clock === 1 && cam.blend) return done("blend = counts the effect's last frames, which the action's clock does not have (clock = action): use a [sequence]'s blend N");
      if (pool.poolUsed + 4 > LIM.POOL_BYTES) return done('too much camera script in all (65536 bytes)');
      const s0 = pool.poolUsed;
      pool.bytes[s0] = 0xe1; pool.bytes[s0 + 1] = 0xff; pool.bytes[s0 + 2] = 0xe1; pool.bytes[s0 + 3] = 0xff;
      pool.poolUsed += 4;
      for (let i = 0; i < 3; i++) { cam.script[i * 2] = [s0, s0 + 2]; cam.script[i * 2 + 1] = [s0 + 2, s0 + 4]; cam.length[i * 2] = cam.length[i * 2 + 1] = 2; }
      for (let i = 0; i < cam.ff8_count; i++) {
        const s = pool.segs[cam.ff8_first + i];
        cam.ff8_frames += s.frames;
        if ((s.flags & FLAG.HAS_ROLL) && (s.roll[0] || s.roll[1])) cam.ff8_rolls = 1;
      }
    } else if (scaleGiven || selectGiven) return done('unit_scale and select belong to an engine = ff8 camera');
    else if (zoomGiven || blendGiven) return done('zoom and blend belong to an engine = ff8 camera');
    else if (modeGiven) return done('camera_mode belongs to an engine = ff8 camera with select = sequence');
    else if (clockGiven) return done('clock belongs to an engine = ff8 camera');
    for (let i = 0; i < 6; i++) if (!cam.script[i]) return done('all three variants need a position and a focus script');
    if (rollSection && !cam.roll.length) return done('the [roll] section has no lines (at FRAME roll ANGLE [over FRAMES] [ease])');
    return done(null);
  }

  /* load_own_cameras's handling of one file (69769-69795): the pool is rolled back on a problem; a repeated number is refused. */
  function loadCamera(text, pool) {
    const usedPool = pool.poolUsed, usedFf8 = pool.ff8Used;
    const r = parseCameraText(text, pool);
    if (!r.problem && pool.numbers.indexOf(r.cam.number) >= 0) { r.problem = 'another file already defines this camera number'; }
    if (r.problem) { pool.poolUsed = usedPool; pool.ff8Used = usedFf8; return r; }
    pool.numbers.push(r.cam.number); pool.cams++;
    return r;
  }

  /* The decoded camera: what parse_camera_text leaves (native/cam_dump.c prints the same shape). Chains' first is relative to the camera's own. */
  function decode(cam, pool) {
    const segment = s => ({ keys: s.keys, flags: s.flags, ease: s.ease, h: [s.h[0], s.h[1]], roll: [s.roll[0], s.roll[1]], frames: s.frames,
      key: s.key.slice(0, s.keys).map(k => ({ frames: k.frames, eye: pt(k.eye), look: pt(k.look) })) });
    const pt = p => ({ ref: p.ref, bone: p.bone, at: [p.at[0], p.at[1], p.at[2]] });
    const hex = r => { let s = ''; for (let i = r[0]; i < r[1]; i++) s += (pool.bytes[i] < 16 ? '0' : '') + pool.bytes[i].toString(16); return s; };
    const chains = [];
    if (cam.engine === 1) {
      if (!cam.sequence) chains.push({ a: cam.anim, v: cam.variant, segments: Array.from({ length: cam.ff8_count }, (_, i) => segment(pool.segs[cam.ff8_first + i])) });
      else for (let a = 0; a < 16; a++) for (let v = 0; v < 8; v++) if (cam.chain_count[a][v])
        chains.push({ a, v, first: cam.chain_first[a][v] - cam.ff8_first, segments: Array.from({ length: cam.chain_count[a][v] }, (_, i) => segment(pool.segs[cam.chain_first[a][v] + i])) });
    }
    let seq = ''; if (cam.sequence) for (let i = 0; i < cam.seq_length; i++) seq += (pool.bytes[cam.seq_at + i] < 16 ? '0' : '') + pool.bytes[cam.seq_at + i].toString(16);
    return { number: cam.number, engine: cam.engine, anim: cam.anim, variant: cam.variant, unit_scale: cam.unit_scale, zoom: cam.zoom, blend: cam.blend,
      ff8_rolls: cam.ff8_rolls, sequence: cam.sequence, anims: cam.anims, mode: cam.mode.slice(), clock: cam.clock, ff8_count: cam.ff8_count, ff8_frames: cam.ff8_frames,
      seq_length: cam.seq_length, roll_lines: cam.roll.map(r => [r.at, r.over, r.to, r.start, r.flags]),
      scripts: cam.script.map((s, i) => (s ? hex(s) : 'len' + cam.length[i])), chains, seq };
  }

  /* ---- the document model and the writer (design 4.2, 5.1, 5.3) ---- */
  /* Does this text go to the FF8 reader? A header line (before the first `[`, comment stripped) reads `engine = ff8`. */
  function isFF8(text) {
    const b = toBytes(text), n = b.length;
    for (let line = 0, end; line < n; line = end + 1) {
      for (end = line; end < n && b[end] !== 10; end++);
      let stop; for (stop = line; stop < end && b[stop] !== 59; stop++);
      const [p, st] = trimRange(b, line, stop);
      if (p === st) continue;
      if (b[p] === 91) return false;
      let eq; for (eq = p; eq < st && b[eq] !== 61; eq++);
      if (eq === st) continue;
      const [ks, ke] = trimRange(b, p, eq), [vs, ve] = trimRange(b, eq + 1, st);
      if (wordIs(b, ks, ke, 'engine')) return wordIs(b, vs, ve, 'ff8');
    }
    return false;
  }
  /* refToText: the reference words of a point as the DLL reads them (camera_ff8_ref); `refText` as written wins while the point is unchanged */
  function refToText(p) {
    switch (p.ref) {
      case REF.WORLD: return 'world'; case REF.CAMERA: return 'camera'; case REF.FOCUS: return 'focus'; case REF.GROUP: return 'group'; case REF.EFFECT: return 'effect';
      case REF.HOME: return 'home'; case REF.FRAME_HOME: return 'frame0.home'; case REF.FRAME: return 'frame' + p.bone;
      case REF.TARGET: case REF.CASTER: { const w = p.ref === REF.TARGET ? 'target' : 'caster'; return p.bone === PLACE || p.bone === undefined || p.bone === null ? w : w + '.bone ' + p.bone; }
      default: return 'world';
    }
  }
  const pointText = p => (p.refText || refToText(p)) + ' ' + p.at[0] + ' ' + p.at[1] + ' ' + p.at[2];
  /* An item in canonical form (an item that was edited: `dirty`); its trailing comment (`tail`) is kept. */
  function itemText(it) {
    let t;
    switch (it.kind) {
      case 'key': t = it.key + ' = ' + it.value; break;
      case 'heading': if (it.sect === 'variant') return it.raw; t = it.sect === 'anim' ? '[anim ' + it.a + ' variant ' + it.v + ']' : '[' + it.sect + ']'; break;
      case 'snap': t = 'snap'; break;
      case 'empty': t = 'empty'; break;
      case 'ease': t = 'ease ' + it.n; break;
      case 'H': t = 'H ' + it.a + (it.b === null || it.b === undefined ? '' : ' > ' + it.b); break;
      case 'roll': t = 'roll ' + it.a + (it.b === null || it.b === undefined ? '' : ' > ' + it.b); break;
      case 'keyline': t = 'key ' + it.frames + '  eye ' + pointText(it.eye) + '   target ' + pointText(it.target); break;
      case 'rollline': t = 'at ' + it.at + ' roll ' + it.to + (it.over ? ' over ' + it.over : '') + (it.ease ? ' ease' : ''); break;
      default: if (it.text === undefined) return it.raw; t = it.text;
    }
    return t + (it.tail || '') + (it.cr ? '\r' : '');
  }
  const writeItem = it => (it.dirty ? itemText(it) : it.raw);
  /* parseFF8: the DLL's reader over a fresh pool, and the document the pane edits. `decoded` is the DLL's own view of the camera (null when refused). */
  function parseFF8(text) {
    const pool = newPool(), r = parseCameraText(text, pool);
    const doc = { engine: 'ff8', finalNewline: text.length > 0 && text.charCodeAt(text.length - 1) === 10, eol: /\r\n/.test(text) ? '\r\n' : '\n', head: [], sections: [] };
    let cur = null;
    for (const it of r.items) {
      it.dirty = false;
      const semi = it.raw.indexOf(';');
      it.tail = semi >= 0 && it.kind !== 'comment' && it.kind !== 'raw' && it.kind !== 'seq' ? (it.raw.charAt(semi - 1) === ' ' || it.raw.charAt(semi - 1) === '\t' ? ' ' : '') + it.raw.slice(semi).replace(/\r$/, '') : '';
      it.cr = /\r$/.test(it.raw);
      if (it.kind === 'heading') { cur = { kind: it.sect, a: it.a, v: it.v, heading: it, items: [] }; doc.sections.push(cur); } else if (cur) cur.items.push(it); else doc.head.push(it);
    }
    return { doc, problem: r.problem, line: r.line, decoded: r.problem ? null : decode(r.cam, pool), cam: r.cam, pool };
  }
  /* toTextFF8: the lines in order; an unedited item as it was read, so an opened file written unchanged is byte for byte the same. */
  function toTextFF8(doc) {
    const lines = [];
    for (const it of doc.head) lines.push(writeItem(it));
    for (const s of doc.sections) { lines.push(writeItem(s.heading)); for (const it of s.items) lines.push(writeItem(it)); }
    return lines.join('\n') + (doc.finalNewline ? '\n' : '');
  }
  function markAllDirty(doc) {
    const f = it => { it.dirty = true; if (it.kind === 'raw' || it.kind === 'comment' || it.kind === 'blank' || it.kind === 'seq') it.dirty = false; };
    doc.head.forEach(f); doc.sections.forEach(s => { f(s.heading); s.items.forEach(f); });
  }

  /* ====================================================================================================================
     THE PLAYER (design 6): FF8's arithmetic and the chain player, line for line. Integers are 32-bit (`| 0`), a (short) is
     `<< 16 >> 16`, C division truncates; sums that can pass 2^31 use doubles (exact below 2^53) or BigInt.
     ==================================================================================================================== */
  const s16 = v => (v << 16) >> 16;
  const clamp16 = v => (v < -32768 ? -32768 : v > 32767 ? 32767 : v);                    // camera_ff8_short 68460
  const f32 = Math.fround;

  /* camera_ff8_ease 68450: t (0-4096) through rsin(t / 4) n times (n > 0), or 4096 - rsin(t / 4 + 1024) |n| times (n < 0) */
  function ease(t, n) { for (; n > 0; n--) t = rsin(Math.trunc(t / 4)); for (; n < 0; n++) t = 4096 - rsin(Math.trunc(t / 4) + 1024); return t; }
  /* camera_ff8_lerp 68456 */
  const lerp = (a, b, t) => s16((((b - a) * t) >> 12) + a);
  /* camera_ff8_rne12 68472: x / 4096 rounded to nearest, a half to the even (x up to ~2^35: a double, exact) */
  function rne12(x) { const q = Math.floor(x / 4096), r = x - q * 4096; return q + (r > 2048 || (r === 2048 && (q & 1)) ? 1 : 0); }
  /* camera_ff8_blend 68483 */
  const blend = (a, b, t) => clamp16(rne12(a * (4096 - t)) + rne12(b * t));
  /* camera_ff8_isqrt 68489 */
  function isqrt(v) { v >>>= 0; let r = 0, bit = 1 << 30; while (bit > v) bit >>>= 2; for (; bit; bit >>>= 2) { if (v >= r + bit) { v -= r + bit; r = (r >>> 1) + bit; } else r >>>= 1; } return r >>> 0; }
  /* camera_ff8_normal 68513: out = v x 4096 / |v| rounded (a half to the even), in integers; returns |v|^2 */
  function normal(v, out) {
    let s = 0;
    for (let i = 0; i < 3; i++) s = (s + Math.imul(v[i], v[i])) >>> 0;
    for (let i = 0; i < 3; i++) {
      if (!s) { out[i] = v[i]; continue; }
      let want = 8192n * BigInt(v[i] < 0 ? -v[i] : v[i]); want *= want;
      let lo = 0n, hi = 4096n; const S = BigInt(s);
      while (lo < hi) { const m = (lo + hi + 1n) >> 1n; if ((2n * m - 1n) * (2n * m - 1n) * S <= want) lo = m; else hi = m - 1n; }
      if (lo && (2n * lo - 1n) * (2n * lo - 1n) * S === want && (lo & 1n)) lo--;
      out[i] = v[i] < 0 ? -Number(lo) : Number(lo);
    }
    return s | 0;
  }
  /* camera_ff8_frame 68544: FF8's effect frame from `from` to `to`; origin and the 3x3 matrix (m[3 i + j]) are filled; returns 1 when the offsets are FF8 units (frame 0, or from == to), 0 when scaled by the distance */
  function frameOf(from, to, frame, origin, m) {
    const d = [0, 0, 0], z = [0, 0, 0], x = [0, 0, 0], y = [0, 0, 0]; let twice = 1;
    for (let i = 0; i < 3; i++) {
      d[i] = to[i] - from[i]; origin[i] = Math.trunc((from[i] + to[i]) / 2);
      m[i * 3] = m[i * 3 + 1] = m[i * 3 + 2] = 0; m[i * 4] = 4096;
    }
    if (!d[0] && !d[1] && !d[2]) return 1;
    while (d[0] > 10000 || d[0] < -10000 || d[1] > 10000 || d[1] < -10000 || d[2] > 10000 || d[2] < -10000) {
      for (let i = 0; i < 3; i++) d[i] = (d[i] & 1) + Math.trunc(d[i] / 2);
      twice *= 2;
    }
    const len = (isqrt(normal(d, z)) * twice) | 0;
    d[0] = z[2]; d[1] = 0; d[2] = -z[0];
    normal(d, x);
    d[0] = (x[2] * z[1] - x[1] * z[2]) >> 12; d[1] = (x[0] * z[2] - z[0] * x[2]) >> 12; d[2] = (z[0] * x[1] - x[0] * z[1]) >> 12;
    normal(d, y);
    for (let i = 0; i < 3; i++) { m[i * 3] = x[i]; m[i * 3 + 1] = y[i]; m[i * 3 + 2] = z[i]; }
    if (frame === 0) return 1;
    const s = s16(Math.trunc((len * 4096) / 5000));
    for (let i = 0; i < 9; i++) m[i] = s16((m[i] * s) >> 12);
    return 0;
  }
  /* camera_ff8_resolve 68589: one key's eye or point: the reference's place + the offset (turned and scaled by a frame's matrix), as shorts. base(ref, bone, out, m) -> how */
  function resolve(point, at, scale, base, out) {
    const b = [0, 0, 0], m = new Array(9).fill(0), v = [0, 0, 0]; let how = 0;
    if (point.ref !== REF.WORLD) how = base(point.ref, point.bone, b, m);
    for (let c = 0; c < 3; c++) v[c] = point.ref === REF.CAMERA || point.ref === REF.FOCUS ? 0 : how === 2 ? at[c] : rollDiv(at[c] * scale, 1000);
    for (let c = 0; c < 3; c++) out[c] = clamp16(b[c] + (how ? rne12(m[c * 3] * v[0] + m[c * 3 + 1] * v[1] + m[c * 3 + 2] * v[2]) : v[c]));
  }
  /* camera_ff8_spline_solve 68609: FF8's natural cubic spline; the steps, slopes, diagonal and m kept as floats where FF8 stores them */
  function splineSolve(t, y, n, m) {
    const h = [], slope = [], diag = [];
    m[0] = m[n - 1] = 0;
    for (let i = 0; i < n - 1; i++) { h[i] = f32(t[i + 1] - t[i]); slope[i + 1] = f32(f32(y[i + 1] - y[i]) / h[i]); }
    m[1] = f32((slope[2] - slope[1]) - h[0] * m[0]);
    diag[1] = f32((t[2] - t[0]) * 2);
    for (let i = 1; i < n - 2; i++) {
      const f = f32(h[i] / diag[i]);
      m[i + 1] = f32((slope[i + 2] - slope[i + 1]) - f * m[i]);
      diag[i + 1] = f32((t[i + 2] - t[i]) * 2 - f * h[i]);
    }
    for (let i = n - 2; i > 0; i--) m[i] = f32((m[i] - h[i] * m[i + 1]) / diag[i]);
  }
  /* x87 extended precision (64-bit mantissa, round to nearest even) in BigInt: the DLL's spline_at keeps `long double` in the FPU's registers.
     A value is {s: signed BigInt mantissa, e: exponent}: s x 2^e. Only + - x / and the truncation spline_at needs; no denormals or overflow. */
  const X = (() => {
    const bits = n => { n = n < 0n ? -n : n; let b = 0; while (n >> BigInt(b)) b++; return b; };
    function rnd(s, e) {
      if (s === 0n) return { s: 0n, e: 0 };
      const neg = s < 0n; let a = neg ? -s : s; const b = bits(a);
      if (b > 64) {
        const sh = BigInt(b - 64), mask = (1n << sh) - 1n, rem = a & mask, half = 1n << (sh - 1n); a >>= sh; e += b - 64;
        if (rem > half || (rem === half && (a & 1n))) a += 1n;
      }
      return { s: neg ? -a : a, e };
    }
    const fromNum = v => { if (v === 0) return { s: 0n, e: 0 }; const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, v); const hi = dv.getUint32(0), lo = dv.getUint32(4);
      const ex = (hi >>> 20) & 0x7ff, mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo); const m = ex ? mant | (1n << 52n) : mant; return rnd((hi >>> 31 ? -m : m), (ex ? ex - 1075 : -1074)); };
    function add(a, b) { if (a.s === 0n) return b; if (b.s === 0n) return a; const e = Math.min(a.e, b.e); return rnd((a.s << BigInt(a.e - e)) + (b.s << BigInt(b.e - e)), e); }
    const neg = a => ({ s: -a.s, e: a.e });
    const sub = (a, b) => add(a, neg(b));
    const mul = (a, b) => rnd(a.s * b.s, a.e + b.e);
    function div(a, b) { if (a.s === 0n) return a; const k = 140n, an = a.s < 0n ? -a.s : a.s, bn = b.s < 0n ? -b.s : b.s, n = an << k; let q = n / bn; const r = n % bn; q = (q << 1n) | (r !== 0n ? 1n : 0n); return rnd((a.s < 0n) !== (b.s < 0n) ? -q : q, a.e - b.e - Number(k) - 1); }
    const trunc = a => { if (a.s === 0n) return 0; const v = a.e >= 0 ? a.s << BigInt(a.e) : a.s / (1n << BigInt(-a.e)); return Number(v); };    // BigInt division truncates toward zero
    return { fromNum, add, sub, mul, div, trunc };
  })();
  /* camera_ff8_spline_at 68634: FF8's binary search and evaluation. The DLL evaluates in the x87's 80-bit registers: so does this, in X above
     (v = (float)(dy) / h - (m0 + m0 + m1) h;  v = (v + ((m1 - m0) dx / h + m0 3) dx) dx + y0, truncated toward 0 and kept as a short) */
  function splineAt(x, t, y, m, n) {
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (t[mid] < x) lo = mid + 1; else hi = mid; }
    if (lo > 0) lo--;
    const h = X.fromNum(f32(t[lo + 1] - t[lo])), dx = X.fromNum(f32(x - t[lo])), m0 = X.fromNum(m[lo]), m1 = X.fromNum(m[lo + 1]);
    let v = X.sub(X.div(X.fromNum(f32(y[lo + 1] - y[lo])), h), X.mul(X.add(X.add(m0, m0), m1), h));
    v = X.add(X.mul(X.add(v, X.mul(X.add(X.div(X.mul(X.sub(m1, m0), dx), h), X.mul(m0, X.fromNum(3))), dx)), dx), X.fromNum(y[lo]));
    const q = X.trunc(v);
    return s16(q > 2147483000 || q < -2147483000 ? 0 : q);
  }
  /* camera_ff8_battle_h 68664 and camera_ff8_dolly 68676 */
  function battleH(base, h) { if (h === H_HOME) return base; const v = Math.trunc((base * h + H_HOME / 2) / H_HOME); return v < 16 ? 16 : v > 32767 ? 32767 : v; }
  const dolly = (eye, look, h) => clamp16(look + rollDiv((eye - look) * H_HOME, h));


  /* offsetFor (design 9.5): the offset that makes `ref`/`bone` resolve to the world point p (FF7 units) in the scene the base callback serves; the inverse of resolve().
     how 0: the place plus the offset (x unit_scale / 1000); how 1: the offset turned by the frame's matrix first; how 2: a frame scaled by the distance (unit_scale not applied).
     camera / focus carry no offset (FF8's 0xf3 / 0xf4): { ok: false }. The offset is clamped to a short (clamped: true). */
  function offsetFor(base, p, ref, bone, scale) {
    if (ref === REF.CAMERA || ref === REF.FOCUS) return { ok: false, why: 'camera and focus carry no offset: the key follows the live eye or point' };
    const b = [0, 0, 0], m = new Array(9).fill(0); const how = ref === REF.WORLD ? 0 : base(ref, bone, b, m);
    const d = [p[0] - b[0], p[1] - b[1], p[2] - b[2]]; let v = d;
    if (how) {
      v = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        const c = [m[j], m[3 + j], m[6 + j]], n2 = c[0] * c[0] + c[1] * c[1] + c[2] * c[2];
        if (!n2) return { ok: false, why: "the frame has no size here (the caster and the target are too close): use another reference" };
        v[j] = 4096 * (c[0] * d[0] + c[1] * d[1] + c[2] * d[2]) / n2;
      }
    }
    const at = v.map(x => Math.round(how === 2 ? x : x * 1000 / scale)); let clamped = false;
    for (let i = 0; i < 3; i++) { if (at[i] > 32767) { at[i] = 32767; clamped = true; } else if (at[i] < -32768) { at[i] = -32768; clamped = true; } }
    return { ok: true, at, how, clamped };
  }


  /* The up vector the DLL builds the rolled camera with (camera_true_build_rolled 70974, lines 71008-71021): roll r (4096 = a turn) turns the picture about the screen
     centre. Returns null when the roll is a whole turn (level: the game's own build), { skipped: true } when the line of sight is within about 0.9 degrees of the turned
     up vector (the DLL leaves that build level), else { up: [x, y, z] } (4096 = 1.0, in the DLL's y-down world) for a look-at. eye and look are the shorts the DLL wrote. */
  function rollUp(eye, look, roll) {
    if (!(roll & 4095)) return null;
    const sn = rsin(roll), cs = rsin(roll + 1024), up = [-sn, -cs, 0];
    const d = [BigInt(look[0] - eye[0]), BigInt(look[1] - eye[1]), BigInt(look[2] - eye[2])], u = [BigInt(up[0]), BigInt(up[1]), 0n];
    const cross = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const d2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], u2 = u[0] * u[0] + u[1] * u[1], x2 = cross[0] * cross[0] + cross[1] * cross[1] + cross[2] * cross[2];
    if (d2 === 0n || x2 < ((d2 * u2) >> 12n)) return { skipped: true };
    return { up };
  }

  /* A chain's play (struct camera_ff8_play 68689): plain data */
  function newPlay() {
    return { segment: -1, start: 0, last_frame: -1, snap: Array.from({ length: LIM.KEYS }, () => [[0, 0, 0], [0, 0, 0]]), out: [[0, 0, 0], [0, 0, 0]], h: H_HOME, roll: 0,
      h_range: [H_HOME, H_HOME], roll_range: [0, 0], times: new Array(LIM.KEYS).fill(0),
      knots: [0, 1].map(() => [0, 1, 2].map(() => new Array(LIM.KEYS).fill(0))), bend: [0, 1].map(() => [0, 1, 2].map(() => new Array(LIM.KEYS).fill(0))), first: -1, count: 0 };
  }
  function playReset(play) { play.segment = -1; play.first = -1; play.count = 0; play.last_frame = -1; play.h = play.h_range[0] = play.h_range[1] = H_HOME; play.roll = play.roll_range[0] = play.roll_range[1] = 0; }
  /* camera_ff8_segment_at 68715: the segment at `frame` and its first frame, or index -1 past the end */
  function segmentAt(pool, first, count, frame) {
    let at = 0;
    for (let i = 0; i < count; i++) { const f = pool.segs[first + i].frames; if (frame < at + f) return { i, start: at }; at += f; }
    return { i: -1, start: at };
  }
  const chainFrames = (pool, first, count) => { let n = 0; for (let i = 0; i < count; i++) n += pool.segs[first + i].frames; return n; };
  /* camera_ff8_play_frame 68747 */
  function playFrame(c, pool, play, frame, base) {
    let started = 0; const next = [[0, 0, 0], [0, 0, 0]];
    const first = play.first < 0 ? c.ff8_first : play.first, count = play.first < 0 ? c.ff8_count : play.count;
    if (frame === play.last_frame) return 0;
    play.last_frame = frame;
    const sa = segmentAt(pool, first, count, frame), i = sa.i;
    if (i < 0) { play.segment = -1; return 0; }
    const s = pool.segs[first + i];
    if (i !== play.segment) {
      for (let k = play.segment >= 0 && play.segment < i ? play.segment + 1 : 0; k < i; k++)
        if (pool.segs[first + k].flags & FLAG.HAS_H) { play.h_range[0] = pool.segs[first + k].h[0]; play.h_range[1] = pool.segs[first + k].h[1]; }
      play.segment = i; play.start = sa.start; started = 1;
      if (s.flags & FLAG.SNAP)
        for (let k = 0; k < s.keys; k++) for (let w = 0; w < 2; w++) { const point = w ? s.key[k].look : s.key[k].eye; resolve(point, point.at, c.unit_scale, base, play.snap[k][w]); }
      if (s.flags & FLAG.HAS_H) { play.h_range[0] = s.h[0]; play.h_range[1] = s.h[1]; }
      if (s.flags & FLAG.HAS_ROLL) { play.roll_range[0] = s.roll[0]; play.roll_range[1] = s.roll[1]; } else play.roll_range[0] = play.roll_range[1] = play.roll;
      if (s.keys >= 3) {
        for (let k = 0, t = 0; k < s.keys; t += s.key[k].frames * 16, k++) {
          play.times[k] = t;
          for (let w = 0; w < 2; w++) { const point = w ? s.key[k].look : s.key[k].eye; for (let m = 0; m < 3; m++) play.knots[w][m][k] = (s.flags & FLAG.SNAP) ? play.snap[k][w][m] : point.at[m]; }
        }
        for (let w = 0; w < 2; w++) for (let k = 0; k < 3; k++) splineSolve(play.times, play.knots[w][k], s.keys, play.bend[w][k]);
      }
    }
    const n = frame - play.start;
    for (let w = 0; w < 2; w++) {
      let p0 = w ? s.key[0].look : s.key[0].eye, p1 = s.keys > 1 ? (w ? s.key[1].look : s.key[1].eye) : p0;
      const at = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], out = [0, 0, 0];
      if (s.keys >= 3) {
        const x = (((s.frames * 16 * ease(((n << 12) / s.frames) | 0, s.ease)) | 0) >> 12), last = s.keys - 1;
        if (x < play.times[last]) {
          for (let m = 0; m < 3; m++) at[m] = splineAt(x, play.times, play.knots[w][m], play.bend[w][m], s.keys);
          let k = 1; while (play.times[k] <= x) k++;
          const u = (((x - play.times[k - 1]) << 12) / (play.times[k] - play.times[k - 1])) | 0;
          p0 = w ? s.key[k - 1].look : s.key[k - 1].eye; p1 = w ? s.key[k].look : s.key[k].eye;
          if (s.flags & FLAG.SNAP) for (let m = 0; m < 3; m++) out[m] = at[m];
          else if (p0.ref === p1.ref && p0.bone === p1.bone) resolve(p1, at, c.unit_scale, base, out);
          else { resolve(p0, at, c.unit_scale, base, a); resolve(p1, at, c.unit_scale, base, b); for (let m = 0; m < 3; m++) out[m] = blend(a[m], b[m], u); }
        } else if (s.flags & FLAG.SNAP) for (let m = 0; m < 3; m++) out[m] = play.snap[last][w][m];
        else { const p = w ? s.key[last].look : s.key[last].eye; resolve(p, p.at, c.unit_scale, base, out); }
      } else if (s.keys === 1 || n >= s.key[0].frames) {
        const k = s.keys === 1 ? 0 : 1;
        if (s.flags & FLAG.SNAP) for (let m = 0; m < 3; m++) out[m] = play.snap[k][w][m];
        else { const p = k ? p1 : p0; resolve(p, p.at, c.unit_scale, base, out); }
      } else {
        const t = ease(((n << 12) / s.key[0].frames) | 0, s.ease);
        if (s.flags & FLAG.SNAP) for (let m = 0; m < 3; m++) out[m] = lerp(play.snap[0][w][m], play.snap[1][w][m], t);
        else {
          for (let m = 0; m < 3; m++) at[m] = lerp(p0.at[m], p1.at[m], t);
          resolve(p0, at, c.unit_scale, base, a);
          if (p0.ref === p1.ref && p0.bone === p1.bone) for (let m = 0; m < 3; m++) out[m] = a[m];
          else { resolve(p1, at, c.unit_scale, base, b); for (let m = 0; m < 3; m++) out[m] = blend(a[m], b[m], t); }
        }
      }
      for (let m = 0; m < 3; m++) next[w][m] = out[m];
    }
    for (let w = 0; w < 2; w++) for (let k = 0; k < 3; k++) play.out[w][k] = next[w][k];
    const t = (((n + 1) << 12) / s.frames) | 0;
    play.h = s16((((play.h_range[1] - play.h_range[0]) * t) >> 12) + play.h_range[0]);
    play.roll = s16((((play.roll_range[1] - play.roll_range[0]) * t) >> 12) + play.roll_range[0]);
    return started;
  }

  /* camera_ff8_seq_run 69193: one frame's run of FF8's VM from pcIn. env = {read(v), write(v, value), op(op, arg)}. Returns { result, pc, problem } */
  function seqRun(seq, length, pcIn, env) {
    const stack = new Array(16).fill(0); let p = pcIn, acc = 0, value = 0, problem = null, steps;
    for (steps = 0; steps < LIM.SEQ_STEPS && !problem; steps++) {
      if (p < 0 || p >= length) { problem = 'the program ran past its end'; break; }
      const op = seq[p];
      const need = op < 0xc0 ? (op === 0x00 || op === 0x04 || op === 0x05 || op === 0x09 ? 2 : 1) : op < 0xe4 ? ((op & 3) ? 2 : 3) : op === 0xe5 ? 2 : op <= 0xec ? 2 : op <= 0xf3 ? 3 : 1;
      if (p + need > length) { problem = "the program's last instruction is cut short"; break; }
      if (op < 0xc0) {
        switch (op) {
          case 0x00: env.op(0x00, seq[p + 1]); break;
          case 0x05: if (seq[p + 1] >= 0x80) { problem = 'start varHH of a variable 80-ff'; continue; } env.op(0x00, env.read(seq[p + 1])); break;
          case 0x01: return { result: SEQ.YIELD, pc: p + 1, problem: null };
          case 0x02: return { result: SEQ.END, pc: -1, problem: null };
          case 0x04: if (!seq[p + 1]) { problem = "blend 0 (FF8's blend task divides by it)"; continue; } env.op(0x04, seq[p + 1]); break;
          case 0x03: case 0x06: case 0x07: case 0x08: env.op(op, 0); break;
          case 0x09: break;
          default: env.op(op, 0); return { result: SEQ.HALT, pc: -1, problem: null };
        }
        p += need; continue;
      }
      if (op < 0xe4) {
        switch (op & 3) {
          case 0: value = s16(seq[p + 1] | seq[p + 2] << 8) >>> 0; break;
          case 1: value = ((seq[p + 1] << 24) >> 24) >>> 0; break;
          case 2: value = seq[p + 1]; break;
          default:
            if (seq[p + 1] < 0x80) value = env.read(seq[p + 1]) >>> 0;
            else if (seq[p + 1] >= 0xf0) value = stack[seq[p + 1] - 0xf0] >>> 0;
            else { problem = 'a variable 80-ef (outside FF8\'s frame)'; continue; }
        }
        p += need;
        switch (op & 0xfc) {
          case 0xc0: acc = value; break;
          case 0xc4: acc = (acc + value) >>> 0; break;
          case 0xc8: acc = (acc - value) >>> 0; break;
          case 0xcc: acc = Math.imul(acc, value) >>> 0; break;
          case 0xd0: case 0xe0:
            if (!value || (acc === 0x80000000 && value === 0xffffffff)) { problem = "a division by 0 (FF8's idiv faults)"; continue; }
            acc = ((op & 0xfc) === 0xd0 ? Math.trunc((acc | 0) / (value | 0)) : (acc | 0) % (value | 0)) >>> 0; break;
          case 0xd4: acc = (acc & value) >>> 0; break;
          case 0xd8: acc = (acc | value) >>> 0; break;
          default: acc = (acc ^ value) >>> 0; break;
        }
        continue;
      }
      if (op === 0xe5) {
        if (seq[p + 1] < 0x80) env.write(seq[p + 1], acc | 0);
        else if (seq[p + 1] >= 0xf0) stack[seq[p + 1] - 0xf0] = acc | 0;
        else { problem = "a variable 80-ef (outside FF8's frame)"; continue; }
        p += 2; continue;
      }
      if (op >= 0xe6 && op <= 0xf3) {
        const j = op <= 0xec ? op - 0xe6 : op - 0xed, a = acc | 0;
        const taken = j === 0 ? 1 : j === 1 ? a > 0 : j === 2 ? a >= 0 : j === 3 ? a === 0 : j === 4 ? a !== 0 : j === 5 ? a <= 0 : a < 0;
        p = taken ? p + (op <= 0xec ? (seq[p + 1] << 24) >> 24 : s16(seq[p + 1] | seq[p + 2] << 8)) : p + need;
        continue;
      }
      problem = op === 0xe4 ? "e4 (FF8's VM never moves past it: a hang)" : "a byte FF8's VM loops on (f4-ff: a hang)";
    }
    if (!problem) problem = 'more than 4096 instructions in one frame without wait (FF8 would hang)';
    return { result: SEQ.ERROR, pc: -1, problem };
  }

  /* ====================================================================================================================
     THE RUNTIME (design 6.3, 7): the DLL's camera_ff8_step with the sequence machine, over a SCENE instead of game memory.
     A scene is plain data (see makeScene). `rt.step(frame, length)` = one call of native_task's camera step (frames 0..length-2);
     it returns the record the native harness prints for the same call.
     ==================================================================================================================== */
  /* a scene: the battle the camera is played in. Every field is what the DLL reads at the address named (spellext.c 70067-70700). */
  function makeScene(o) {
    const sc = Object.assign({ number: 0x199, option: 0, menu: 0, resultX4: 100, summon: 0, finished: 0, present: 7, status: new Array(10).fill(0), idle: new Array(10).fill(0),
      actors: Array.from({ length: 10 }, () => ({ x: 0, z: 0, model: null })), home: {}, view: { eye: [0, 0, 0], focus: [0, 0, 0] }, caster: 0, mask: 0, seed: 1 }, o || {});
    return sc;
  }
  function createRuntime(pool, cam, scene, opts) {
    opts = opts || {};
    const cams = [cam];
    const ff8 = { serial: 0, active: 0, done: 1, wrote: 0, ended_said: 0, camera: -1, origin: 0, written: [[0, 0, 0], [0, 0, 0]], play: newPlay(), blend_said: 0, fov_refused: 0, view_frame: -1,
      view: [[0, 0, 0], [0, 0, 0]], clock: 0, over_said: 0, actor: 0, mask: 0 };
    const seq = { running: 0, hold: 0, stopped: 0, shown: 0, fixed_said: 0, refused_said: 0, pc: 0, frame: 0, mask: 0, w: 0, display_frame: 0, display_w: 0, chain: 0, start: 0, frames: 0,
      task_variant: [-1, -1], task_end: [0, 0], blends: 0, blend_n: new Array(16).fill(0), blend_k: new Array(16).fill(0), var: new Array(8).fill(0), local: new Array(8).fill(0), seed: 0, camera: null };
    const tr = { armed: 0, check: 0, failed: 0, roll: 0, camera: 0, skipped: 0 };
    const rt = { ff8, seq, tr, scene, h: -1, events: [] };
    const actor = (a) => scene.actors[a];
    /* camera_ff8_actor 70200 */
    function actorPlace(a, bone, out) {
      const A = actor(a);
      const bones = A.model ? A.model.bones : 0;
      if (bone !== PLACE && A.model && bones >= 1) { const p = A.model.place(bone < bones ? bone : bones - 1); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return; }
      out[0] = s16(A.x); out[1] = 0; out[2] = s16(A.z);
    }
    /* camera_ff8_body 70222 */
    function body(a, out) { const A = actor(a); const point = A.model ? A.model.point : 0; actorPlace(a, point >= 0 && point < (A.model ? A.model.bones : 0) ? point : PLACE, out); }
    /* camera_ff8_home 70232 */
    function home(a, out) { const h = scene.home[a]; if (a >= 0 && a < 10 && h) { out[0] = s16(h[0]); out[1] = 0; out[2] = s16(h[1]); return; } actorPlace(a, PLACE, out); }
    /* camera_ff8_base 70272 */
    function base(ref, bone, out, m) {
      out[0] = out[1] = out[2] = 0;
      if (ref === REF.CAMERA || ref === REF.FOCUS) { for (let t = 0; t < 3; t++) out[t] = ff8.play.out[ref === REF.FOCUS ? 1 : 0][t]; return 0; }
      let n = 0, last = -1; const box = [0, 0, 0, 0], from = [0, 0, 0], to = [0, 0, 0];
      for (let t = 0; t < 10; t++) if (ff8.mask >> t & 1) {
        const x = s16(actor(t).x), z = s16(actor(t).z);
        if (last < 0) { box[0] = box[1] = x; box[2] = box[3] = z; }
        last = t; box[0] = x < box[0] ? x : box[0]; box[1] = x > box[1] ? x : box[1]; box[2] = z < box[2] ? z : box[2]; box[3] = z > box[3] ? z : box[3]; n++;
      }
      if (ref === REF.CASTER || (ref === REF.TARGET && last < 0)) { actorPlace(ff8.actor, bone, out); return 0; }
      if (ref === REF.TARGET) { actorPlace(last, bone, out); return 0; }
      if (ref === REF.EFFECT) { actorPlace(last >= 0 ? last : ff8.actor, PLACE, out); return 0; }
      if (ref === REF.GROUP) {
        if (n === 1) actorPlace(last, PLACE, out);
        else if (n > 1) { out[0] = Math.trunc((box[0] + box[1]) / 2); out[1] = 0; out[2] = Math.trunc((box[2] + box[3]) / 2); }
        else actorPlace(ff8.actor, PLACE, out);
        for (let k = 0; k < 9; k++) m[k] = 0;
        m[0] = m[8] = ff8.mask & 7 ? 4096 : -4096; m[4] = 4096;
        return 1;
      }
      if (ref === REF.HOME || ref === REF.FRAME_HOME) {
        home(ff8.actor, ref === REF.HOME ? out : from);
        if (ref === REF.HOME) return 0;
        bone = 0;
      } else if (bone === 0) actorPlace(ff8.actor, PLACE, from);
      else body(ff8.actor, from);
      if (n === 1) { if (bone === 0) actorPlace(last, PLACE, to); else body(last, to); }
      else if (n > 1) { to[0] = Math.trunc((box[0] + box[1]) / 2); to[1] = bone === 0 ? 0 : from[1]; to[2] = Math.trunc((box[2] + box[3]) / 2); }
      else { to[0] = from[0]; to[1] = from[1]; to[2] = from[2]; }
      return frameOf(from, to, bone, out, m) ? 1 : 2;
    }
    /* FF8's random 70400 (a LCG, seed x 69069 + 1, the top 15 bits); `draws` (optional): raw values served first, for forcing a branch */
    const draws = opts.draws ? opts.draws.slice() : [];
    function random() { if (draws.length) return draws.shift() & 0x7fff; seq.seed = (Math.imul(seq.seed, 69069) + 1) >>> 0; return seq.seed >>> 17; }
    const entity = a => (a >= 4 ? a - 1 : a);
    /* camera_ff8_seq_read 70414 */
    function seqRead(v) {
      let value = 0, last = -1, n = 0;
      for (let t = 0; t < 10; t++) if (ff8.mask >> t & 1) { last = t; n++; }
      if (v < 8) value = seq.var[v];
      else if (v >= 0x78) value = seq.local[v - 0x78];
      else switch (v) {
        case 0x10: value = seq.mask & 0xff; break;
        case 0x11: value = random(); break;
        case 0x13: case 0x1b:
          for (let t = 0; t < 3; t++) if ((scene.present >> t & 1) && (v === 0x13 ? !(scene.status[t] & 1) : !scene.status[t])) value++;
          break;
        case 0x15: value = 0; break;
        case 0x16: { const t = last >= 0 ? last : ff8.actor; value = (scene.status[t] & 1 ? 2 : 0) | (t < 3 && ((scene.idle[t] << 24) >> 24) === 1 ? 1 : 0); break; }
        case 0x17: value = 0; break;
        case 0x18: value = entity(ff8.actor); break;
        case 0x19: value = entity(last >= 0 ? last : ff8.actor); break;
        case 0x1a: value = n; break;
        case 0x1c: case 0x1d: case 0x1e: case 0x1f: case 0x20: case 0x21: case 0x22: value = (random() >>> 0) % (v - 0x1a); break;
        case 0x23: value = 0; break;
        default: value = v - 0x10;
      }
      return value;
    }
    /* camera_ff8_seq_write 70484 */
    function seqWrite(v, value) { if (v < 8) seq.var[v] = s16(value); else if (v >= 0x78) seq.local[v - 0x78] = s16(value); else if (v === 0x10) seq.mask = value & 0xffff; }
    /* camera_ff8_seq_tasks_clear 70496 */
    function tasksClear() { seq.task_variant[0] = seq.task_variant[1] = -1; seq.blends = 0; }
    /* camera_ff8_seq_op 70506 */
    function seqOp(op, arg) {
      const c = seq.camera;
      switch (op) {
        case 0x00: {
          const a = arg >> 4 & 15, v = arg & 7;
          if (!c || a >= c.anims) break;
          if (!(seq.mask & 0xff00)) seq.hold = 1;
          let t; for (t = 0; t < 2 && seq.task_variant[t] >= 0; t++);
          if (t === 2) { seq.refused_said = 1; rt.events.push({ frame: seq.frame, what: 'start refused: two chain tasks run' }); break; }
          seq.stopped = 0; seq.chain = a << 3 | v; seq.start = seq.frame;
          seq.frames = chainFrames(pool, c.chain_first[a][v], c.chain_count[a][v]);
          seq.mask |= 1 << v;
          seq.task_variant[t] = v; seq.task_end[t] = seq.frame + seq.frames;
          seq.w = 0; ff8.origin = seq.frame; ff8.ended_said = 0; ff8.play.segment = -1; ff8.play.last_frame = -1;
          ff8.play.first = c.chain_first[a][v]; ff8.play.count = c.chain_count[a][v];
          break;
        }
        case 0x03: seq.hold = 0; break;
        case 0x04:
          if (seq.blends < 16) { seq.blend_n[seq.blends] = arg; seq.blend_k[seq.blends++] = 0; }
          break;
        case 0x06: case 0x07: seq.hold = op === 0x06 ? 1 : 0; break;
        default: seq.mask = 0; seq.w = 0x1000; seq.stopped = 1; break;
      }
    }
    /* camera_ff8_seq_frame 70604 */
    function seqFrame(c, frame) {
      if (frame === seq.frame) return;
      seq.frame = frame; seq.camera = c;
      let at = 0;
      for (let i = 0; i < seq.blends; i++) {
        const k = ++seq.blend_k[i], n = seq.blend_n[i];
        seq.w = rsin((k << 10) / n | 0);
        if (k < n) { seq.blend_n[at] = n; seq.blend_k[at++] = k; }
      }
      seq.blends = at; seq.stopped = 0;
      let result = -1;
      if (seq.running) {
        const r = seqRun(pool.bytes.subarray(c.seq_at, c.seq_at + c.seq_length), c.seq_length, seq.pc, { read: seqRead, write: seqWrite, op: seqOp });
        seq.pc = r.pc; result = r.result; seq.running = result === SEQ.YIELD ? 1 : 0;
        if (result === SEQ.ERROR) rt.events.push({ frame, what: 'STOPPED: ' + r.problem });
        else if (result === SEQ.HALT) rt.events.push({ frame, what: 'halted' });
        else if (result === SEQ.END) rt.events.push({ frame, what: 'ended' });
      }
      for (let i = 0; i < 2; i++) if (seq.task_variant[i] >= 0 && frame >= seq.task_end[i]) { seq.mask &= ~(1 << seq.task_variant[i]) & 0xffff; seq.task_variant[i] = -1; }
      if (seq.chain >= 0 && seq.start === frame && !seq.stopped && result >= 0) rt.events.push({ frame, what: 'start', chain: seq.chain });
    }
    /* camera_ff8_restart 70664 */
    function restart(c, frame) {
      ff8.camera = c.number; ff8.origin = frame; playReset(ff8.play);
      seq.mask = 0; seq.hold = 0; seq.w = 0; seq.shown = 0; seq.display_frame = -1; tasksClear();
      if (c.sequence) {
        ff8.play.first = c.ff8_first; ff8.play.count = 0;
        seq.running = 1; seq.pc = 0; seq.frame = -1; seq.chain = -1; seq.stopped = seq.fixed_said = seq.refused_said = 0;
        const pick = random() & 1;
        seq.var[0] = c.mode[opts.pinMode === undefined || opts.pinMode === null ? pick : opts.pinMode];
        seq.camera = c;
      } else seq.running = 0;
      for (let i = 0; i < 3; i++) { ff8.play.out[0][i] = scene.view.eye[i]; ff8.play.out[1][i] = scene.view.focus[i]; }
      ff8.wrote = ff8.ended_said = ff8.blend_said = 0; ff8.view_frame = -1; tr.check = 1;
    }
    const zoomWrite = (h) => { rt.h = h; };
    /* camera_ff8_begin 71083 / camera_ff8_stop 71065 */
    rt.begin = function (serial, actorN, mask, clock) {
      rt.stop(ff8.serial);
      ff8.serial = serial; ff8.active = ff8.done = ff8.wrote = 0; ff8.actor = actorN; ff8.mask = mask & 0x3ff; ff8.clock = clock | 0; ff8.over_said = 0;
    };
    rt.stop = function (serial) { if (ff8.serial !== serial) return; ff8.done = 1; tr.armed = 0; seq.running = 0; if (!ff8.active) return; ff8.active = ff8.wrote = 0; };
    /* camera_ff8_battle_start 71358: variables and the mask zero, tasks gone, the random seeded (here: given) */
    rt.battleStart = function () {
      ff8.active = ff8.wrote = 0; ff8.done = 1; tr.armed = 0;
      for (let i = 0; i < 8; i++) seq.var[i] = seq.local[i] = 0;
      seq.mask = 0; seq.hold = 0; seq.w = 0; seq.shown = 0; tasksClear(); seq.running = 0;
      for (const k of Object.keys(scene.home)) delete scene.home[k];
    };
    rt.seed = function (s) { seq.seed = s >>> 0; };
    rt.base = base;                                           // the place callback (camera_ff8_base) over the scene, for offsetFor and the pane's views
    rt.cams = cams;
    /* camera_ff8_step 71124 */
    rt.step = function (frame, length) {
      rt.h = -1;
      const view = scene.view;
      const c = (cams.find(x => x.number === scene.number && x.engine === 1 && x.ff8_count) || null);
      let b = 0, h_end = 0, seq_blend = 0, cc = c;
      if (ff8.done) return rt.snapshot(frame);
      tr.armed = 0;
      const fixed = (scene.option & 0x300) === 0x100;
      if (cc && cc.clock === 1 && !ff8.clock) { if (!ff8.active) { ff8.done = 1; return rt.snapshot(frame); } cc = null; }
      if (!ff8.active) {
        if (!cc) return rt.snapshot(frame);
        if (fixed && (!cc.sequence || !0)) { ff8.done = 1; return rt.snapshot(frame); }
        ff8.active = 1;
        restart(cc, frame);
        ff8.fov_refused = 0;
        tr.camera = scene.number; tr.skipped = 0;
      } else if (cc && scene.number !== ff8.camera) { restart(cc, frame); tr.camera = scene.number; }
      ff8.wrote = 0;
      if (!cc) { zoomWrite(H_HOME); return rt.snapshot(frame); }
      if (cc.sequence) seqFrame(cc, frame);
      const first = ff8.play.first < 0 ? cc.ff8_first : ff8.play.first, segments = ff8.play.first < 0 ? cc.ff8_count : ff8.play.count;
      void first;
      const frames = cc.sequence ? seq.frames : cc.ff8_frames;
      if (cc.sequence) {
        let show;
        if (frame === seq.display_frame) { show = seq.shown; seq_blend = seq.display_w; }
        else if (seq.mask && !seq.hold && fixed) { seq.fixed_said = 1; show = 0; seq.w = 0; }
        else if (!seq.w) show = seq.mask & 0xdfff ? 1 : 2;
        else if (seq.w < 0x1000) { show = 1; seq_blend = seq.w; }
        else { show = 0; seq.w = 0; }
        if (show === 2) show = seq.shown;
        if (show && (seq.chain < 0 || !segments)) show = 0;
        seq.shown = show; seq.display_frame = frame; seq.display_w = seq_blend;
        if (!show) { zoomWrite(H_HOME); return rt.snapshot(frame); }
      }
      playFrame(cc, pool, ff8.play, frame - ff8.origin, base);
      if (frame - ff8.origin >= frames && !ff8.ended_said) ff8.ended_said = 1;
      if (ff8.clock && scene.finished === 1) { ff8.over_said = 1; zoomWrite(H_HOME); return rt.snapshot(frame); }
      if (!(scene.resultX4 === 100 || scene.menu !== 0 || scene.summon !== 0)) { zoomWrite(H_HOME); return rt.snapshot(frame); }
      if (frame !== ff8.view_frame) { ff8.view_frame = frame; for (let i = 0; i < 3; i++) { ff8.view[0][i] = view.eye[i]; ff8.view[1][i] = view.focus[i]; } }
      const count = cc.blend ? frame - (length - 1 - cc.blend) : 0;
      if (count > 0 && count < cc.blend) { b = rsin(((count << 10) / cc.blend) | 0); ff8.blend_said = 1; }
      if (seq_blend) { b = seq_blend; h_end = ff8.play.h_range[1]; h_end = s16((((H_HOME - h_end) * b) >> 12) + h_end); }
      let h = ff8.play.h; const eye = [0, 0, 0], look = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        eye[i] = ff8.play.out[0][i]; look[i] = ff8.play.out[1][i];
        if (b) { eye[i] = blend(eye[i], ff8.view[0][i], b); look[i] = blend(look[i], ff8.view[1][i], b); }
      }
      if (seq_blend) h = h_end; else if (b) h = s16((((H_HOME - h) * b) >> 12) + h);
      if (cc.zoom === ZOOM.DOLLY || (cc.zoom === ZOOM.FOV && ff8.fov_refused)) for (let i = 0; i < 3; i++) eye[i] = dolly(eye[i], look[i], h);
      zoomWrite(cc.zoom === ZOOM.FOV ? h : H_HOME);
      for (let i = 0; i < 3; i++) { ff8.written[0][i] = s16(eye[i]); ff8.written[1][i] = s16(look[i]); }
      ff8.wrote = 1;
      if (cc.ff8_rolls && !tr.failed) { tr.roll = s16(ff8.play.roll); tr.armed = 1; }
      return rt.snapshot(frame);
    };
    /* what the native harness prints for a call (same fields, same order): compared as JSON text */
    rt.snapshot = function (f) {
      const p = ff8.play;
      return { f, wrote: ff8.wrote, eye: ff8.wrote ? ff8.written[0].slice() : null, look: ff8.wrote ? ff8.written[1].slice() : null, h: rt.h, armed: tr.armed, roll: tr.roll, active: ff8.active, done: ff8.done,
        seg: p.segment, first: p.first, count: p.count, origin: ff8.origin, phase: [p.h, p.roll], out: [p.out[0][0], p.out[0][1], p.out[0][2], p.out[1][0], p.out[1][1], p.out[1][2]],
        seq: { pc: seq.pc, running: seq.running, mask: seq.mask, w: seq.w, chain: seq.chain, hold: seq.hold, shown: seq.shown, frames: seq.frames, var: seq.var.slice(), local: seq.local.slice(), blends: seq.blends } };
    };
    return rt;
  }

  const api = { LIM, REF, PLACE, FLAG, ZOOM, SEQ, makeScene, createRuntime, offsetFor, rollUp, newPoint, seqRun, playFrame, newPlay, frameOf, resolve, ease, rne12, blend, isqrt, normal, splineSolve, splineAt, battleH, dolly, isFF8, parseCameraText, loadCamera, newPool, decode, assemble, parseFF8, toTextFF8, markAllDirty, itemText, refToText, rsin, toBytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CAMMY_FF8 = api;
})(typeof self !== 'undefined' ? self : this);
