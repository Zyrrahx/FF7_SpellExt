// gl.js - the WebGL2 player (S0_PLAN 3.4, 5): the floor grid and the sky, the posed party models, the effect's sprite
// and model draws in the DLL's order (every sprite line, then every model line), hit marks. APPROXIMATE drawing (FFNx's
// look, no lighting): nearest texels, alpha 0 not drawn, texel x colour; blends add (ONE, ONE), average (0.5, 0.5),
// subtract (dst - src), quarter (dst + src / 4), solid (depth written, drawn first).
import * as P from './placement.js';
import { morph_fill, skin_fill } from './fxparts.js';
import { marker_lines, label_of } from './fighters.js';

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos; layout(location=1) in vec2 uv; layout(location=2) in vec4 col;
uniform mat4 proj; uniform mat3 R; uniform vec3 T; uniform int space;   // space 0: world (R,T the camera), 1: camera space as given
out vec2 vuv; out vec4 vcol;
void main() { vec3 p = space == 0 ? R * pos + T : pos; gl_Position = proj * vec4(p, 1.0); vuv = uv; vcol = col; }`;
const FS = `#version 300 es
precision highp float; precision highp usampler2D;
in vec2 vuv; in vec4 vcol; out vec4 o;
uniform int mode;             // 0 vertex colour only, 1 RGBA texture, 2 indexed texture + palette row
uniform sampler2D rgba; uniform usampler2D idx; uniform sampler2D pal; uniform int row; uniform vec2 size;
uniform vec4 tint; uniform vec2 scroll; uniform float alpha; uniform int coloured; uniform vec3 toward; uniform float look;
void main() {
  vec4 t = vec4(1.0);
  vec2 uv = vuv + scroll;
  if (mode == 1) t = texture(rgba, uv);
  else if (mode == 2) { ivec2 q = ivec2(floor(fract(uv) * size)); uint i = texelFetch(idx, q, 0).r; t = texelFetch(pal, ivec2(int(i), row), 0); }
  if (mode != 0 && t.a < 0.004) discard;
  vec4 c = t * vcol * tint;
  if (look >= 0.0) { o = vec4(mix(toward, c.rgb, look), c.a); return; }   // (S1) an actor's fade / tint
  // (0.6.0) the game fades a coloured model as own x alpha + its colour= tint x (1 - alpha) (mc_fade_colour) and that is the colour the blend adds or takes away: no second x alpha
  if (coloured == 1) { o = vec4(mix(toward, c.rgb, alpha), c.a); return; }
  o = vec4(c.rgb * alpha, c.a * alpha);
}`;

export class Player {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available here');
    this.gl = gl;
    this.prog = this.program(VS, FS);
    this.u = {};
    for (const n of ['proj', 'R', 'T', 'space', 'mode', 'rgba', 'idx', 'pal', 'row', 'size', 'tint', 'scroll', 'alpha', 'coloured', 'toward', 'look']) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer();
    this.tex = new Map();
    this.party = null; this.assets = null;
    this.renderer = (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })();
  }
  program(vs, fs) {
    const gl = this.gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  // a texture of the file asset `t` (read_tex's): indexed -> {idx, pal}; direct -> {rgba}
  texture(key, t) {
    if (this.tex.has(key)) return this.tex.get(key);
    const gl = this.gl;
    const mk = () => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    let r;
    if (t.pixels && t.palettes && t.palettes.length) {
      const idx = mk(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, t.w, t.h, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, t.pixels);
      const rows = t.palettes.length, all = new Uint8Array(rows * 1024);
      t.palettes.forEach((p, i) => all.set(p, i * 1024));
      const pal = mk(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, all);
      r = { mode: 2, idx, pal, rows, w: t.w, h: t.h, base: t.base };
    } else if (t.rgba) {
      const x = mk(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.rgba);
      r = { mode: 1, rgba: x, rows: 1, w: t.w, h: t.h, base: 0 };
    } else r = null;
    this.tex.set(key, r);
    return r;
  }
  // (0.6.0) the caster (slot 0) may be a model of its own (the Fighters menu's Caster model)
  set_caster_party(party) {
    this.caster_party = party && !party.problem ? party : null;
    this.caster_tex = new Map();
    if (this.caster_party) for (const t of this.caster_party.textures) this.caster_tex.set(t.index, this.texture('caster:' + this.caster_party.prefix + ':' + t.index, { w: t.w, h: t.h, rgba: t.rgba }));
  }
  set_party(party) {
    this.party = party && !party.problem ? party : null;
    this.party_tex = new Map();
    if (this.party) for (const t of this.party.textures) this.party_tex.set(t.index, this.texture('party:' + t.index, { w: t.w, h: t.h, rgba: t.rgba }));
  }
  // (S1) the editor re-reads on every edit: a file's textures are kept by the file line's key (session.js file_assets)
  set_section(sec) {
    this.assets = sec && sec.assets ? sec.assets : null;
    const keep = new Set((this.assets || []).map(a => a.key).filter(Boolean));
    for (const k of [...this.tex.keys()]) if (k.startsWith('fx:') && !keep.has(k.split('|')[1])) this.tex.delete(k);
  }
  tkey(asset, j) { return 'fx:' + (asset.key ? '|' + asset.key + '|' : asset.i + ':') + j; }

  // ---- drawing helpers
  draw_tris(data, n, prim) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    const st = 9 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 20);
    gl.drawArrays(prim === undefined ? gl.TRIANGLES : prim, 0, n);
  }
  dummies() {
    const gl = this.gl;
    if (this._dummy) return this._dummy;
    const mk = (fmt, f2, type, data) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, 1, 1, 0, f2, type, data); return x; };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this._dummy = { rgba: mk(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])), idx: mk(gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, new Uint8Array([0])) };
    return this._dummy;
  }
  // the three sampler units stay fixed (0 RGBA, 1 index, 2 palette), each always holding a texture of its own type
  use_tex(t, row) {
    const gl = this.gl, u = this.u, dm = this.dummies();
    gl.uniform1i(u.rgba, 0); gl.uniform1i(u.idx, 1); gl.uniform1i(u.pal, 2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t && t.mode === 1 ? t.rgba : dm.rgba);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t && t.mode === 2 ? t.idx : dm.idx);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t && t.mode === 2 ? t.pal : dm.rgba);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.mode, t ? t.mode : 0);
    if (t && t.mode === 2) { gl.uniform1i(u.row, Math.max(0, Math.min(t.rows - 1, row | 0))); gl.uniform2f(u.size, t.w, t.h); }
  }
  blend(b) {
    const gl = this.gl;
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (b === 1) { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); }
    else if (b === 2) { gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); }
    else if (b === 3) { gl.blendEquation(gl.FUNC_ADD); gl.blendColor(0.25, 0.25, 0.25, 0.25); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE); }
    else if (b === 4) { gl.disable(gl.BLEND); gl.depthMask(true); }
    else { gl.blendEquation(gl.FUNC_ADD); gl.blendColor(0.5, 0.5, 0.5, 0.5); gl.blendFunc(gl.CONSTANT_COLOR, gl.CONSTANT_COLOR); }
  }
  common(cam, space) {
    const gl = this.gl, u = this.u;
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(u.proj, false, P.projection(cam));
    const R = cam.R, t = [-(R[0][0] * cam.eye[0] + R[0][1] * cam.eye[1] + R[0][2] * cam.eye[2]), -(R[1][0] * cam.eye[0] + R[1][1] * cam.eye[1] + R[1][2] * cam.eye[2]), -(R[2][0] * cam.eye[0] + R[2][1] * cam.eye[1] + R[2][2] * cam.eye[2])];
    gl.uniformMatrix3fv(u.R, false, new Float32Array([R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]));
    gl.uniform3fv(u.T, t);
    gl.uniform1i(u.space, space);
    gl.uniform4f(u.tint, 1, 1, 1, 1); gl.uniform2f(u.scroll, 0, 0); gl.uniform1f(u.alpha, 1); gl.uniform1i(u.coloured, 0); gl.uniform3f(u.toward, 0, 0, 0); gl.uniform1f(u.look, -1);
  }

  // ---- one picture: the backdrop, the actors, the draws of `v` (timing.view), hit marks
  render(v, ctx, opts) {
    const gl = this.gl, cam = ctx.cam, o = opts || {};
    const W = this.canvas.width, Hh = this.canvas.height;
    // the picture has the camera's aspect (4:3, or FFNx's 16:9 widening), centred in the canvas with black bars
    let vw = Math.round(Hh * cam.aspect), vh = Hh;
    if (vw > W) { vw = W; vh = Math.round(W / cam.aspect); }
    const vx = (W - vw) >> 1, vy = (Hh - vh) >> 1;
    gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(vx, vy, vw, vh); gl.viewport(vx, vy, vw, vh);
    this.box = [vx, vy, vw, vh];
    const parts = o.parts || {};
    // (S1) the stage: layer=back's colour where the sky was; hide=far hides the sky, hide=all the floor too; dark= takes
    // both toward its tint (APPROXIMATE: no real stage; the game darkens through FFNx's lighting)
    let sky = [0.36, 0.45, 0.58];
    if (parts.stage && parts.stage.dark) sky = sky.map((x, i) => x + (parts.stage.tint[i] - x) * parts.stage.dark);
    if (parts.stage && parts.stage.hide_sky) sky = [0, 0, 0];
    if (parts.back) sky = parts.back;
    gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clearDepth(1);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const stats = { sprites: 0, quads: 0, models: 0, triangles: 0, missing: [], actor_tris: 0, actor_lines: 0, actors_drawn: 0 };
    this.common(cam, 0);
    if (!(parts.stage && parts.stage.hide_floor)) this.draw_sky_floor(cam, parts);
    // (S4) the Fighters menu: which stand-ins are drawn, and how (o.fighters: fighters.js scene(); none given: all, Cloud)
    this.draw_actors(ctx, parts.actors || {}, o.fighters || null, stats);
    // effect draws: solid models first (depth written), then the rest in the DLL's order
    const solid = [], rest = [];
    for (const d of v.sprites) rest.push(['s', d]);
    for (const m of v.models) { const a = this.assets && this.assets[m.now[P.MODEL.entry]]; (a && a.blend === 4 ? solid : rest).push(['m', m]); }
    for (const [k, x] of solid.concat(rest)) {
      if (k === 's') this.draw_sprite(x, v, ctx, stats); else this.draw_model(x, ctx, stats);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (parts.fills && parts.fills.length) { this.draw_fills(parts.fills); stats.fills = parts.fills.length; }
    if (o.hits && !(o.fighters && o.fighters.hits === false)) this.draw_hits(o.hits, ctx);
    gl.disable(gl.SCISSOR_TEST);
    return stats;
  }

  draw_sky_floor(cam, parts) {
    const gl = this.gl;
    const st = parts && parts.stage, dk = st && st.dark ? st.dark : 0, tint = st ? st.tint : [0, 0, 0];
    const tone = c => (dk ? [c[0] + (tint[0] - c[0]) * dk, c[1] + (tint[1] - c[1]) * dk, c[2] + (tint[2] - c[2]) * dk, c[3]] : c);
    // a floor grid at y 0, lines every 500 units, out to 6000
    const L = [];
    const line = (a, b, c) => { L.push(a[0], a[1], a[2], 0, 0, c[0], c[1], c[2], c[3], b[0], b[1], b[2], 0, 0, c[0], c[1], c[2], c[3]); };
    for (let i = -12; i <= 12; i++) {
      const c = tone(i === 0 ? [0.85, 0.85, 0.9, 1] : i % 4 === 0 ? [0.55, 0.6, 0.66, 1] : [0.42, 0.47, 0.53, 1]);
      line([i * 500, 0, -6000], [i * 500, 0, 6000], c); line([-6000, 0, i * 500], [6000, 0, i * 500], c);
    }
    // the floor itself, a dark plate just below the grid
    const F = [];
    const q = [[-6000, 2, -6000], [6000, 2, -6000], [6000, 2, 6000], [-6000, 2, -6000], [6000, 2, 6000], [-6000, 2, 6000]];
    const fc = tone([0.2, 0.23, 0.27, 1]);
    for (const p of q) F.push(p[0], p[1], p[2], 0, 0, fc[0], fc[1], fc[2], 1);
    this.use_tex(null);
    if (!(parts && parts.back)) this.draw_tris(new Float32Array(F), 6);   // layer=back: seen where the grid and the actors are not
    this.draw_tris(new Float32Array(L), L.length / 9, gl.LINES);
  }

  // (S1) the actors lines: hide, move (the place offset), turn (facing first, then X and Z about the world's axes: the
  // readme's order, "to be confirmed"), fade (toward black) and tint (toward the colour by amount): APPROXIMATE on the
  // stand-in models (FFNx's colour mixing)
  draw_actors(ctx, states, fx, stats) {
    const gl = this.gl, u = this.u;
    const slots = fx ? fx.drawn : Object.keys(ctx.actors).map(Number);
    const look = fx ? fx.look : 'cloud';
    if (look === 'none') return;
    const n = fx && fx.targets ? fx.targets : 1;
    const lines = [];
    for (const t of slots) {
      if (!ctx.actors[t]) continue;
      const st = states[t];
      if (st && st.hide) continue;
      const a = st && (st.move || st.turn) ? P.moved_actor(ctx.actors[t], st.move, st.turn) : ctx.actors[t];
      if (stats) stats.actors_drawn++;
      if (look === 'markers' || !this.party) {
        // (S4) the Markers look: a box as high as the stand-in, a floor disc, a facing tick, a label, the named bones' dots;
        // an actors line's fade / tint tints it as it would the model
        let col = [1, 0.85, 0.3, 1];
        if (st && st.look) { const k = Math.max(0, 1 - st.amount), tn = st.tint || [0, 0, 0]; col = [tn[0] + (col[0] - tn[0]) * k, tn[1] + (col[1] - tn[1]) * k, tn[2] + (col[2] - tn[2]) * k, 1]; }
        if (look === 'markers') for (const [p0, p1, c] of marker_lines(a, label_of(t, n), ctx.cam, fx ? fx.bones : [], col)) lines.push(...p0, 0, 0, ...c, ...p1, 0, 0, ...c);
        continue;
      }
      if (st && st.look) { gl.uniform3fv(u.toward, st.tint || [0, 0, 0]); gl.uniform1f(u.look, Math.max(0, 1 - st.amount)); }
      const mine = t === 0 && this.caster_party ? this.caster_party : this.party, mine_tex = t === 0 && this.caster_party ? this.caster_tex : this.party_tex;
      for (const part of mine.parts) {
        const byTex = new Map();
        for (let i = 0; i < part.tris.length; i += 9) { const tx = part.tris[i + 6]; if (!byTex.has(tx)) byTex.set(tx, []); byTex.get(tx).push(i); }
        for (const [tx, list] of byTex) {
          const out = new Float32Array(list.length * 27);
          let w = 0;
          for (const i of list) for (let j = 0; j < 3; j++) {
            const vi = part.tris[i + j], ui = part.tris[i + 3 + j];
            const p = a.tr([part.xyz[3 * vi], part.xyz[3 * vi + 1], part.xyz[3 * vi + 2]]);
            out[w++] = p[0]; out[w++] = p[1]; out[w++] = p[2];
            out[w++] = ui >= 0 ? part.uv[2 * ui] : 0; out[w++] = ui >= 0 ? part.uv[2 * ui + 1] : 0;
            out[w++] = part.vcol[4 * vi] / 255; out[w++] = part.vcol[4 * vi + 1] / 255; out[w++] = part.vcol[4 * vi + 2] / 255; out[w++] = 1;
          }
          this.use_tex(tx >= 0 ? mine_tex.get(tx) || null : null);
          this.draw_tris(out, list.length * 3);
          if (stats) stats.actor_tris += list.length;
        }
      }
      gl.uniform1f(u.look, -1); gl.uniform3f(u.toward, 0, 0, 0);
    }
    if (lines.length) { this.use_tex(null); this.draw_tris(new Float32Array(lines), lines.length / 9, gl.LINES); if (stats) stats.actor_lines += lines.length / 18; }
  }

  // (S1) the fill and flash quads over the whole picture: added (ONE, ONE), laid over (SRC_ALPHA, ONE_MINUS_SRC_ALPHA),
  // the adds first (fxparts.fills_of orders them)
  draw_fills(fills) {
    const gl = this.gl, u = this.u;
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(u.proj, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
    gl.uniform1i(u.space, 1); gl.uniform4f(u.tint, 1, 1, 1, 1); gl.uniform2f(u.scroll, 0, 0); gl.uniform1f(u.alpha, 1); gl.uniform1i(u.coloured, 0);
    gl.disable(gl.DEPTH_TEST);
    this.use_tex(null);
    for (const f of fills) {
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
      if (f.mode === 'add') gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const c = f.rgb, A = f.a, q = [];
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) q.push(x, y, 0.5, 0, 0, c[0], c[1], c[2], A);
      this.draw_tris(new Float32Array(q), 6);
    }
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }

  sprite_texture(asset, quad) {
    if (!asset || !asset.textures || !asset.textures.length) return null;
    let j = 0;
    if (asset.textures.length > 1 && asset.tpages) { j = asset.tpages.indexOf(quad.tpage); if (j < 0) j = 0; }
    const t = asset.textures[j];
    return t ? this.texture(this.tkey(asset, j), t) : null;
  }

  draw_sprite(d, v, ctx, stats) {
    const asset = this.assets && this.assets[d[5]];
    if (!asset || !asset.sheet) { stats.missing.push('sprite file ' + d[5]); return; }
    let sp = P.sprite_place(d, ctx);
    if (!sp) return;
    const sb = v.sprite_blends && v.sprite_blends.find(b => b.now === d);
    if (sb) { const prev = P.sprite_place(sb.prev, ctx); if (prev) sp = P.blend_sprite(prev, sp, sb.w); }
    const pages = asset.sheet.pages;
    const page = pages[Math.max(0, Math.min(pages.length - 1, sp.page))];
    if (!page) return;
    const gl = this.gl;
    this.common(ctx.cam, 1);
    this.blend(asset.blend);
    stats.sprites++;
    for (const q of page) {
      const t = this.sprite_texture(asset, q);
      const W = t ? t.w : 256, Hh = t ? t.h : 256;
      const x0 = q.x * 8, y0 = q.y * 8, x1 = x0 + q.w * 8, y1 = y0 + q.h * 8;
      let u0 = (q.u + 0.5) / W, u1 = (q.u + q.w - 0.5) / W, v0 = (q.v + 0.5) / Hh, v1 = (q.v + q.h - 0.5) / Hh;
      if (q.flags & 1) [u0, u1] = [u1, u0];
      if (q.flags & 2) [v0, v1] = [v1, v0];
      const corner = (lx, ly) => [sp.c[0] + sp.A[0] * lx + sp.A[1] * ly, sp.c[1] + sp.A[2] * lx + sp.A[3] * ly, sp.c[2]];
      const pts = [[x0, y0, u0, v0], [x1, y0, u1, v0], [x1, y1, u1, v1], [x0, y0, u0, v0], [x1, y1, u1, v1], [x0, y1, u0, v1]];
      const out = new Float32Array(54);
      let w = 0;
      for (const [lx, ly, uu, vv] of pts) { const p = corner(lx, ly); out[w++] = p[0]; out[w++] = p[1]; out[w++] = p[2]; out[w++] = uu; out[w++] = vv; out[w++] = sp.colour[0]; out[w++] = sp.colour[1]; out[w++] = sp.colour[2]; out[w++] = 1; }
      let row = 0;
      if (t) row = sp.row >= 0 ? sp.row : (q.pal >> 6) - t.base;
      this.use_tex(t, row);
      this.draw_tris(out, 6);
      stats.quads++;
    }
  }

  draw_model(m, ctx, stats) {
    const asset = this.assets && this.assets[m.now[P.MODEL.entry]];
    if (!asset || !asset.mesh) { stats.missing.push('model file ' + m.now[P.MODEL.entry]); return; }
    let mp;
    if (m.follow) { const r = P.follow_place(m.follow.items, m.follow.loop, m.now, m.follow.old_of, m.follow.was, m.follow.f, ctx, m.follow.k, m.follow.n); mp = r && r.mp; }
    else mp = P.model_place(m.now, ctx);
    if (!mp) return;
    if (m.prev && m.w) { const pp = P.model_place(m.prev, ctx); if (pp) mp = P.blend_model(pp, mp, m.w); }
    const gl = this.gl, u = this.u, mesh = asset.mesh;
    this.common(ctx.cam, 1);
    this.blend(asset.blend);
    gl.uniform1f(u.alpha, asset.blend === 4 ? 1 : mp.alpha);
    gl.uniform2f(u.scroll, mp.u, mp.v);
    gl.uniform1i(u.coloured, mp.coloured ? 1 : 0); gl.uniform3fv(u.toward, mp.colour);
    // (0.6.0) a solid model's fade (as the live player: transparency -> the model's colours taken toward its colour= tint, black without one); it was drawn at full strength before
    if (asset.blend === 4) { gl.uniform1i(u.coloured, 0); gl.uniform1f(u.look, mp.alpha); gl.uniform3fv(u.toward, mp.coloured ? mp.colour : [0, 0, 0]); }
    stats.models++;
    const byTex = new Map();
    for (let i = 0; i < mesh.tris.length; i += 9) { const tx = mesh.tris[i + 6]; if (!byTex.has(tx)) byTex.set(tx, []); byTex.get(tx).push(i); }
    const M = mp.Mc, T = mp.tc;
    // (S1) a morph file's vertex set at this draw's value (nfx_shape_value, from the frame table) over the .P's positions
    let verts = mesh.verts;
    if (asset.morph && asset.morph.verts === mesh.vertices) verts = morph_fill(asset.morph.data, asset.morph.verts, asset.morph.sets, m.now[P.MODEL.shape], 0, asset.morph.verts);
    if (asset.skin && m.now.skin && asset.skin.verts === mesh.vertices) verts = skin_fill(asset.skin.vert, asset.skin.verts, m.now.skin);      // (0.6.0) skin= clips: the pose of this draw's frame
    for (const [tx, list] of byTex) {
      const out = new Float32Array(list.length * 27);
      let w = 0;
      for (const i of list) for (let j = 0; j < 3; j++) {
        const vi = mesh.tris[i + j], ui = mesh.tris[i + 3 + j];
        const x = verts[3 * vi], y = verts[3 * vi + 1], z = verts[3 * vi + 2];
        out[w++] = M[0] * x + M[1] * y + M[2] * z + T[0]; out[w++] = M[3] * x + M[4] * y + M[5] * z + T[1]; out[w++] = M[6] * x + M[7] * y + M[8] * z + T[2];
        out[w++] = ui >= 0 ? mesh.uv[2 * ui] : 0; out[w++] = ui >= 0 ? mesh.uv[2 * ui + 1] : 0;
        const c = 4 * vi;
        out[w++] = mesh.vcol[c] / 255; out[w++] = mesh.vcol[c + 1] / 255; out[w++] = mesh.vcol[c + 2] / 255; out[w++] = 1;
      }
      const t = tx >= 0 && asset.textures && asset.textures[tx] ? this.texture(this.tkey(asset, 'm' + tx), asset.textures[tx]) : null;
      this.use_tex(t, mp.row >= 0 ? mp.row : 0);
      this.draw_tris(out, list.length * 3);
      stats.triangles += list.length;
    }
    gl.uniform1f(u.alpha, 1); gl.uniform2f(u.scroll, 0, 0); gl.uniform1i(u.coloured, 0); gl.uniform1f(u.look, -1); gl.uniform3f(u.toward, 0, 0, 0);
  }

  // a ring on the floor at each target hit in the last four frames (`hits`: [{actor, age, end}])
  draw_hits(hits, ctx) {
    const gl = this.gl;
    this.common(ctx.cam, 0);
    gl.disable(gl.DEPTH_TEST);
    const L = [];
    for (const h of hits) {
      const a = ctx.actors[h.actor]; if (!a) continue;
      const r = 380 + 90 * h.age, c = h.end ? [1, 0.75, 0.2, 1] : [1, 0.25, 0.2, 1];
      for (let i = 0; i < 32; i++) {
        const t0 = i / 32 * Math.PI * 2, t1 = (i + 1) / 32 * Math.PI * 2;
        L.push(a.pos[0] + r * Math.cos(t0), -4, a.pos[2] + r * Math.sin(t0), 0, 0, ...c, a.pos[0] + r * Math.cos(t1), -4, a.pos[2] + r * Math.sin(t1), 0, 0, ...c);
      }
    }
    if (L.length) { this.use_tex(null); this.draw_tris(new Float32Array(L), L.length / 9, gl.LINES); }
    gl.enable(gl.DEPTH_TEST);
  }
}
