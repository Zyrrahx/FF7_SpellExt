// sxfx.js - the wasm ABI of native/sxfx_core.c (S0_PLAN section 2). Pure JS, no Electron: the main process's worker
// (main/fxworker.js), the tests and the Self-test all use it with the same sxfx.wasm. Each call copies its input text
// into the module's input buffer (the readers write into it) and returns the output buffer: a JSON text, byte for byte
// what the native build (gcc -m32) of the same C file writes.
export class Sxfx {
  constructor(instance) {
    this.x = instance.exports;
    this.mem = this.x.memory;
    this.in_max = this.x.in_max();
  }
  static async load(bytes) {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new Sxfx(instance);
  }
  static loadSync(bytes) {
    return new Sxfx(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
  }
  put(bytes) {                                   // a Uint8Array/Buffer: into in_buf; its length
    if (bytes.length > this.in_max) throw new Error('input of ' + bytes.length + ' bytes: more than ' + this.in_max);
    new Uint8Array(this.mem.buffer, this.x.in_buf(), bytes.length + 1).set(bytes);
    new Uint8Array(this.mem.buffer, this.x.in_buf() + bytes.length, 1)[0] = 0;
    return bytes.length;
  }
  name(s) {                                      // a short latin-1 name into name_buf
    const b = new Uint8Array(this.mem.buffer, this.x.name_buf(), 256);
    b.fill(0);
    for (let i = 0; i < s.length && i < 255; i++) b[i] = s.charCodeAt(i) & 0xff;
  }
  raw() { return new Uint8Array(this.mem.buffer, this.x.out_buf(), this.x.out_len()).slice(); }
  text() { return latin1(this.raw()); }
  json() { return JSON.parse(this.text()); }
  call(fn, ...args) { this.x[fn](...args); return this.raw(); }
  limits() { this.x.limits(); return this.json(); }
  effects(bytes) { this.x.effects(this.put(bytes)); return this.json(); }
  sounds(bytes) { this.x.sounds(this.put(bytes)); return this.json(); }
  scriptPlain(bytes) { this.x.script_plain(this.put(bytes)); return this.json(); }
  scriptFor(bytes, k) { this.x.script_for(this.put(bytes), k); return this.json(); }
  setPages(k, p) { return this.x.set_pages(k, p); }
  framesBegin(mask, caster) { return this.x.frames_begin(mask, caster); }
  frame(f) { this.x.frame(f); return this.json(); }
  camReset() { this.x.cam_reset(); }
  camera(bytes) { this.x.camera(this.put(bytes)); return this.json(); }
  rsdPly(name, bytes) { this.name(name); this.x.rsd_ply(this.put(bytes)); return this.json(); }
  // ---- ABI 2 (S1): the editor's exports (native/sxfx_core.c, its end) ----
  abi() { return this.x.abi(); }
  problemsAll() { this.x.problems_all(); return this.json(); }
  section(bytes) { this.x.section(this.put(bytes)); return this.json(); }
  scriptEd(bytes) { this.x.script_ed(this.put(bytes)); return this.json(); }
  framesEnd() { return this.x.frames_end(); }
  loopWalk(n) { this.x.loop_walk(n); return this.json(); }
  shakeWorld(r, v) { this.x.shake_world(...r, ...v); return this.json(); }
  loopFade(d) { return this.x.loop_fade(d); }
  loopGlide(from, to, g, frames) { return this.x.loop_glide(from, to, g, frames); }
  turnUnits(a, b, from, to, f) { return this.x.turn_units(a, b, from, to, f); }
  morphFill(sets, verts, nsets, value, first, count) { this.put(sets); this.x.morph_fill(verts, nsets, value, first, count); return this.json(); }
  paletteBad(entry, palettes) { return this.x.palette_bad(entry, palettes); }
  modelPaletteBad(entry, rows) { return this.x.model_palette_bad(entry, rows); }
  morphShapeBad(entry, sets) { return this.x.morph_shape_bad(entry, sets); }
  // ---- ABI 3 (0.6.0): at=path's own arithmetic (the DLL's nfx_path_point / nfx_path_frame)
  // (0.6.0) skin= clips: the skeleton file into its own buffer (checked the DLL's way), then the DLL's pose of a model line
  skinLoad(bytes) { const n = bytes.length; if (n > this.x.skn_max()) return { verts: 0, bones: 0, clips: 0, why: 'the skeleton file is larger than the editor takes (4 MB)' }; new Uint8Array(this.mem.buffer, this.x.skn_buf(), n).set(bytes); this.x.skn_load(n); return this.json(); }
  skinPose(item, t, gone) { this.x.skin_pose(item, t, gone ? 1 : 0); return this.json(); }
  pathPoint(from, to, along) { this.x.path_point(...from, ...to, along); return this.json(); }
  pathFrame(cam9, from, to, along) {            // cam9: the camera's rotation as the DLL's shorts; -> [9 ints of face=path's frame (4096 = 1), x, y, z of the point]
    const b = new Int32Array(15); b.set(cam9, 0); b.set(from, 9); b.set(to, 12);
    this.put(new Uint8Array(b.buffer)); this.x.path_frame(along); return this.json();
  }
  // a camera read by camera() played: actors = 15 x { place: [x, z], bones: [[x, y, z]...], body } (sxfx_core.c camera_views)
  cameraViews(frames, caster, mask, home, actors) {
    const N = 15, I = 4 + 150, b = new Int32Array(9 + N * I);
    b[0] = frames; b[1] = caster; b[2] = mask; b.set(home[0], 3); b.set(home[1], 6);
    for (let t = 0; t < N; t++) {
      const a = actors[t]; if (!a) continue; const o = 9 + t * I, n = Math.min(50, a.bones.length);
      b[o] = Math.round(a.place[0]); b[o + 1] = Math.round(a.place[1]); b[o + 2] = n; b[o + 3] = a.body;
      for (let k = 0; k < n; k++) { b[o + 4 + 3 * k] = Math.round(a.bones[k][0]); b[o + 5 + 3 * k] = Math.round(a.bones[k][1]); b[o + 6 + 3 * k] = Math.round(a.bones[k][2]); }
    }
    this.put(new Uint8Array(b.buffer)); this.x.camera_views(); return this.json();
  }
  morphHeader(bytes) { this.x.morph_header(this.put(bytes)); return this.json(); }
}

export function latin1(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return s;
}

// The draw records of a frame (sxfx_core.c frame()): field names for the arrays
export const SPRITE_FIELDS = ['kind', 'item', 'line', 'pass', 'own', 'entry', 'bone', 'at', 'flags', 'page', 'x', 'y', 'depth',
  'sx', 'sy', 'rot', 'palette', 'colour', 'pageword', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'cut', 'along', 'leave', 'start', 'centre', 'given', 'lx', 'lz'];
export const MODEL_FIELDS = ['kind', 'item', 'line', 'pass', 'own', 'entry', 'bone', 'at', 'flags', 'x', 'y', 'z', 't0', 't1', 't2',
  's0', 's1', 's2', 'fade', 'r', 'g', 'b', 'u', 'v', 'palette', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'shape',
  'ctx1', 'ctx2', 'ctx3', 'face', 'cut', 'along', 'leave', 'start', 'centre', 'given', 'lx', 'lz'];
// (ABI 2) the frame record's cast-wide parts (sxfx_core.c fx_json)
export const FILL_FIELDS = ['item', 'line', 'alpha', 'over_r', 'over_g', 'over_b', 'add_r', 'add_g', 'add_b', 'cut'];
export const ACTOR_FIELDS = ['t', 'hide', 'hide_target', 'look_on', 'amount', 'tint_on', 'r', 'g', 'b', 'move', 'turn', 'move_target', 'd0', 'd1', 'd2', 'u0', 'u1', 'u2'];
export const ITEM_FIELDS = ['kind', 'entry', 'at', 'page_mode', 'bone', 'flags', 'sound_kind', 'given', 'from', 'to', 'each', 'line',
  'sound', 'page_a', 'page_b', 'x_a', 'x_b', 'y_a', 'y_b', 'depth_a', 'depth_b', 'sx_a', 'sx_b', 'sy_a', 'sy_b', 'rot_a', 'rot_b',
  'r_a', 'r_b', 'g_a', 'g_b', 'b_a', 'b_b', 'pal_a', 'pal_b', 'z_a', 'z_b', 'sz_a', 'sz_b', 'shape', 'face', 'turn0_a', 'turn0_b',
  'turn1_a', 'turn1_b', 'turn2_a', 'turn2_b', 'fade_a', 'fade_b', 'u_a', 'u_b', 'v_a', 'v_b', 'route',
  'along_a', 'along_b', 'leave', 'start', 'centre', 'before', 'wrap'];
export const KIND = { 1: 'sprite', 2: 'hit', 3: 'sound', 4: 'model', 5: 'stage', 6: 'fill', 7: 'shake', 8: 'actors', 9: 'move', 10: 'map', 11: 'parts' };
export const PASS = { CENTRE: 10, SCREEN: 11, ARENA: 12 };
export const AT = { 0: 'target', 1: 'caster', 2: 'centre', 3: 'screen', 4: 'arena', 5: 'path' };
export const F = { DEPTH_MODEL: 1, MATRIX: 2, NOFRAME: 4, PALETTE: 8, HANDLE: 0x10, COLOUR: 0x20, FACE: 0x40, ZOOM_FIXED: 0x80 };
export const BLEND = { 0: 'average', 1: 'add', 2: 'subtract', 3: 'quarter', 4: 'solid' };
export const BONE = { RANDOM: -1, GROUND: -2 };
export function asObject(fields, arr) { const o = {}; for (let i = 0; i < fields.length; i++) o[fields[i]] = arr[i]; return o; }
