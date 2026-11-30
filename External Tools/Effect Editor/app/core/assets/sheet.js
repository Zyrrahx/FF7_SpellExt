// sheet.js - (S4) a sprite sheet (a flipbook) from PNG frames or one atlas (S4_PLAN 4.1): transparency (alpha cut,
// premultiply, black clear), optional scale (a box filter, before the reduction), trim and pivot, deterministic shelf
// packing into at most 4 texture pages of at most 256 x 256 (or an atlas that already fits kept as it is), frames wider
// or higher than 255 split into quads that tile them, palette rows (shared + recoloured rows, or one row a frame), the
// DLL's own colour reduction (quant.js), then the .TEX pages (tex.js) and the .S (s.js).
//   build_sheet(frames [{rgba, w, h}], o) -> {ok, problem?, tex: [Buffer], s: Buffer, pages, quads, rows, colours, errors,
//                                            texpages: [{w, h, indices}], palettes, notes, frame_sizes}
//   frames_from_atlas({rgba, w, h}, grid) -> {frames, cells} | {problem}
//   natural_sort(names)
// Every frame is one page of the sheet (page=N draws frame N). The pivot is a fraction of the frame (as it was before
// the trim), so the frames stay registered: a quad's x, y = its corner minus the pivot, in texels (8 world units each).
import { reduce } from './quant.js';
import { tex_bytes, pal_word, TEX_SIDE_MAX, TEX_ROWS_MAX } from './tex.js';
import { s_bytes, tpages_in_order, QUAD_MAX, TPAGE0, TEX_PAGES_MAX, PAGES_MAX } from './s.js';

export const FRAMES_MAX = PAGES_MAX, ROWS_WARN = 32;
export const SHEET_DEFAULTS = Object.freeze({ from: 'frames', pivot: [0.5, 0.5], trim: true, scale: 100, alpha_cut: 128, premultiply: true, black_clear: false,
                                              rows: { mode: 'shared', recolour: [] } });

export function natural_sort(names) {
  const key = s => String(s).toLowerCase().split(/(\d+)/).map((x, i) => (i % 2 ? Number(x) : x));
  return names.slice().sort((a, b) => { const A = key(a), B = key(b); for (let i = 0; i < Math.max(A.length, B.length); i++) { if (A[i] === undefined) return -1; if (B[i] === undefined) return 1; if (A[i] < B[i]) return -1; if (A[i] > B[i]) return 1; } return 0; });
}

// a box filter (area-weighted mean of RGBA), deterministic
export function scale_rgba(im, pct) {
  const tw = Math.max(1, Math.round(im.w * pct / 100)), th = Math.max(1, Math.round(im.h * pct / 100));
  if (tw === im.w && th === im.h) return im;
  const out = new Uint8Array(tw * th * 4), sx = im.w / tw, sy = im.h / th;
  for (let y = 0; y < th; y++) {
    const y0 = y * sy, y1 = y0 + sy;
    for (let x = 0; x < tw; x++) {
      const x0 = x * sx, x1 = x0 + sx;
      const acc = [0, 0, 0, 0]; let wsum = 0;
      for (let yy = Math.floor(y0); yy < Math.min(im.h, Math.ceil(y1)); yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy);
        for (let xx = Math.floor(x0); xx < Math.min(im.w, Math.ceil(x1)); xx++) {
          const w = wy * (Math.min(x1, xx + 1) - Math.max(x0, xx));
          if (w <= 0) continue;
          const o = 4 * (yy * im.w + xx);
          for (let c = 0; c < 4; c++) acc[c] += im.rgba[o + c] * w;
          wsum += w;
        }
      }
      for (let c = 0; c < 4; c++) out[4 * (y * tw + x) + c] = Math.max(0, Math.min(255, Math.round(acc[c] / wsum)));
    }
  }
  return { rgba: out, w: tw, h: th };
}

export function frames_from_atlas(atlas, g) {
  const cw = g.cell_w | 0, ch = g.cell_h | 0, margin = g.margin | 0, sp = g.spacing | 0;
  if (!(cw >= 1 && ch >= 1)) return { problem: 'the cell is at least 1 x 1' };
  const cols = g.cols || Math.floor((atlas.w - 2 * margin + sp) / (cw + sp)), rows = g.rows || Math.floor((atlas.h - 2 * margin + sp) / (ch + sp));
  if (cols < 1 || rows < 1) return { problem: 'no cell of ' + cw + ' x ' + ch + ' fits the ' + atlas.w + ' x ' + atlas.h + ' atlas' };
  const count = g.count ? Math.min(g.count, cols * rows) : cols * rows;
  const cells = [], frames = [];
  for (let k = 0; k < count; k++) {
    const c = g.order === 'columns' ? Math.floor(k / rows) : k % cols, r = g.order === 'columns' ? k % rows : Math.floor(k / cols);
    const x = margin + c * (cw + sp), y = margin + r * (ch + sp);
    if (x + cw > atlas.w || y + ch > atlas.h) return { problem: 'cell ' + k + ' (' + x + ', ' + y + ') runs past the atlas' };
    const px = new Uint8Array(cw * ch * 4);
    for (let yy = 0; yy < ch; yy++) px.set(atlas.rgba.subarray(4 * ((y + yy) * atlas.w + x), 4 * ((y + yy) * atlas.w + x + cw)), 4 * yy * cw);
    cells.push({ x, y }); frames.push({ rgba: px, w: cw, h: ch });
  }
  return { frames, cells };
}

const visible = (im, o, i) => { const a = im.rgba[4 * i + 3]; if (a < o.alpha_cut) return false; if (o.black_clear && !im.rgba[4 * i] && !im.rgba[4 * i + 1] && !im.rgba[4 * i + 2]) return false; return true; };
function trim_box(im, o) {
  if (!o.trim) return { x: 0, y: 0, w: im.w, h: im.h };
  let x0 = im.w, y0 = im.h, x1 = -1, y1 = -1;
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) if (visible(im, o, y * im.w + x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const split = (n) => { const k = Math.ceil(n / QUAD_MAX), base = Math.floor(n / k), extra = n % k, out = []; let at = 0; for (let i = 0; i < k; i++) { const s = base + (i < extra ? 1 : 0); out.push([at, s]); at += s; } return out; };
const crop = (im, b) => { const out = new Uint8Array(b.w * b.h * 4); for (let y = 0; y < b.h; y++) out.set(im.rgba.subarray(4 * ((b.y + y) * im.w + b.x), 4 * ((b.y + y) * im.w + b.x + b.w)), 4 * y * b.w); return { rgba: out, w: b.w, h: b.h }; };

// recoloured rows: row 0's colours turned by hue (degrees), saturation and brightness factors, or tinted toward a
// colour by an amount (0-1); index 0 stays 0
export function recolour_row(row0, spec) {
  const out = new Uint8Array(row0);
  for (let i = 1; i < 256; i++) {
    let b = row0[4 * i], g = row0[4 * i + 1], r = row0[4 * i + 2];
    if (spec.tint) { const t = spec.amount === undefined ? 0.5 : spec.amount; r = r + (spec.tint[0] - r) * t; g = g + (spec.tint[1] - g) * t; b = b + (spec.tint[2] - b) * t; }
    if (spec.hue || spec.sat !== undefined || spec.bright !== undefined) {
      let [h, s, v] = rgb2hsv(r, g, b);
      h = (h + (spec.hue || 0) / 360 + 10) % 1; if (spec.sat !== undefined) s = Math.min(1, s * spec.sat); if (spec.bright !== undefined) v = Math.min(255, v * spec.bright);
      [r, g, b] = hsv2rgb(h, s, v);
    }
    out[4 * i] = clamp8(b); out[4 * i + 1] = clamp8(g); out[4 * i + 2] = clamp8(r);
  }
  return out;
}
const clamp8 = x => Math.max(0, Math.min(255, Math.round(x)));
function rgb2hsv(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h /= 6; if (h < 0) h += 1; } return [h, mx ? d / mx : 0, mx]; }
function hsv2rgb(h, s, v) { const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6]; }

function tiles_of(frames, o) {
  const tiles = [];
  frames.forEach((f, k) => { const b = trim_box(f, o); if (!b) return; for (const [ty, th] of split(b.h)) for (const [tx, tw] of split(b.w)) tiles.push({ f: k, fx: b.x + tx, fy: b.y + ty, w: tw, h: th }); });
  return tiles;
}
// deterministic shelf packing in frame order: [{w, h}] pages (each tile gets page, u, v)
function pack(tiles) {
  const pages = [];
  let page = 0, x = 0, y = 0, shelf = 0, pw = 0, ph = 0;
  for (const t of tiles) {
    if (x + t.w > TEX_SIDE_MAX) { y += shelf; x = 0; shelf = 0; }
    if (y + t.h > TEX_SIDE_MAX) { pages[page] = { w: pw, h: ph }; page++; x = 0; y = 0; shelf = 0; pw = 0; ph = 0; }
    t.page = page; t.u = x; t.v = y;
    x += t.w; shelf = Math.max(shelf, t.h); pw = Math.max(pw, x); ph = Math.max(ph, y + t.h);
  }
  pages[page] = { w: pw, h: ph };
  return pages;
}
function pages_at(frames0, o, pct) { return pack(tiles_of(frames0.map(f => scale_rgba(f, pct)), o)).length; }

export function build_sheet(frames0, opts) {
  const o = Object.assign({}, SHEET_DEFAULTS, opts || {});
  o.rows = Object.assign({ mode: 'shared', recolour: [] }, (opts && opts.rows) || {});
  const notes = [];
  if (!frames0 || !frames0.length) return { ok: false, problem: 'no frames' };
  if (frames0.length > FRAMES_MAX) return { ok: false, problem: frames0.length + ' frames: at most 256 (a line names pages 0-255)' };
  if (!(o.scale > 0 && o.scale <= 400)) return { ok: false, problem: 'scale is 1-400%' };
  const frames = frames0.map(f => (o.scale !== 100 ? scale_rgba(f, o.scale) : f));
  // the regions drawn: each frame's trim box, split into tiles of at most 255
  const boxes = frames.map(f => trim_box(f, o));
  if (boxes.every(b => !b)) return { ok: false, problem: 'every frame is see-through (alpha below ' + o.alpha_cut + (o.black_clear ? ', or black' : '') + ')' };
  const tiles = tiles_of(frames, o);                   // {f, fx, fy (in the frame), w, h, page, u, v}
  // the texture pages: an atlas that fits is kept; else shelf packing in frame order
  let texpages = [];
  const keep = o.from === 'atlas' && o.atlas && o.atlas.w <= TEX_SIDE_MAX && o.atlas.h <= TEX_SIDE_MAX && o.cells && frames.every(f => f.w <= QUAD_MAX && f.h <= QUAD_MAX) && o.scale === 100;
  if (keep) {
    texpages = [{ w: o.atlas.w, h: o.atlas.h }];
    for (const t of tiles) { t.page = 0; t.u = o.cells[t.f].x + t.fx; t.v = o.cells[t.f].y + t.fy; }
    notes.push('the atlas fits one texture page (' + o.atlas.w + ' x ' + o.atlas.h + '): kept as it is, its texels not moved');
  } else {
    texpages = pack(tiles);
    if (texpages.length > TEX_PAGES_MAX) {
      // the largest scale (in steps of 5%, then 1%) at which the frames fit 4 pages: offered as "Scale frames to N%"
      let fit = null;
      for (let pct = Math.floor(o.scale * 0.95 / 5) * 5; pct >= 5 && fit === null; pct -= 5) if (pages_at(frames0, o, pct) <= TEX_PAGES_MAX) fit = pct;
      if (fit !== null) for (let pct = Math.min(Math.floor(o.scale) - 1, fit + 4); pct > fit; pct--) if (pages_at(frames0, o, pct) <= TEX_PAGES_MAX) { fit = pct; break; }
      return { ok: false, problem: 'the frames need ' + texpages.length + ' texture pages of 256 x 256 (a sheet has at most 4)' + (fit ? ': scale the frames to ' + fit + '%' : ''), suggest_scale: fit };
    }
  }
  // the reduction: one palette for all (shared), or one a frame (row f)
  const per = o.rows.mode === 'per_frame';
  const regions = tiles.map(t => crop(frames[t.f], { x: t.fx, y: t.fy, w: t.w, h: t.h }));
  const palettes = [], errors = new Array(frames.length).fill(null);
  const idx_of_tile = new Array(tiles.length);
  let colours = 0;
  if (!per) {
    const r = reduce(regions, o);
    palettes.push(r.palette);
    r.indices.forEach((x, i) => { idx_of_tile[i] = x; });
    colours = r.colours;
    for (const spec of o.rows.recolour || []) palettes.push(recolour_row(r.palette, spec));
    frames.forEach((f, k) => { const ts = tiles.map((t, i) => [t, i]).filter(([t]) => t.f === k); if (ts.length) errors[k] = merge_err(ts.map(([, i]) => r.errors[i])); });
    if ((o.rows.recolour || []).length) notes.push((o.rows.recolour.length) + ' recoloured row(s) after row 0: for palette=A>B colour cycling and recolours');
  } else {
    for (let k = 0; k < frames.length; k++) {
      const ts = tiles.map((t, i) => [t, i]).filter(([t]) => t.f === k);
      const r = reduce(ts.map(([, i]) => regions[i]), o);
      palettes.push(r.palette);
      ts.forEach(([, i], j) => { idx_of_tile[i] = r.indices[j]; });
      colours = Math.max(colours, r.colours);
      errors[k] = ts.length ? merge_err(r.errors) : null;
    }
    if ((o.rows.recolour || []).length) notes.push('recoloured rows are not made with one row a frame');
  }
  if (palettes.length > TEX_ROWS_MAX) return { ok: false, problem: palettes.length + ' palette rows: at most 256' };
  if (palettes.length > ROWS_WARN) notes.push(palettes.length + ' palette rows: FFNx makes one texture per row used (up to 256 KB each; the cost was not measured)');
  // the index pages
  for (const tp of texpages) tp.indices = new Uint8Array(tp.w * tp.h);
  tiles.forEach((t, i) => { const tp = texpages[t.page], idx = idx_of_tile[i]; for (let y = 0; y < t.h; y++) tp.indices.set(idx.subarray(y * t.w, (y + 1) * t.w), (t.v + y) * tp.w + t.u); });
  // the quads: one sheet page a frame; the pivot in the frame before the trim
  const pages = frames.map((f, k) => {
    const px = Math.round(o.pivot[0] * f.w), py = Math.round(o.pivot[1] * f.h);
    return tiles.filter(t => t.f === k).map(t => ({ flags: 0x100, x: t.fx - px, y: t.fy - py, u: t.u, v: t.v, tpage: TPAGE0 + t.page, pal: pal_word(per ? k : 0), w: t.w, h: t.h }));
  });
  // frame 0 lies on page 0 and pages fill in order: the loader's first-appearance order is the page order
  const order = tpages_in_order(pages);
  if (order.some((tp, i) => tp !== TPAGE0 + i)) return { ok: false, problem: 'internal: the texture pages are not listed in their order (' + order.join(',') + ')' };
  const tex = texpages.map(tp => tex_bytes(tp.w, tp.h, palettes, tp.indices));
  const s = s_bytes(pages);
  return { ok: true, tex, s, pages, rows: palettes.length, colours, errors, texpages: texpages.map(t => ({ w: t.w, h: t.h, indices: t.indices })), palettes, notes,
           frame_sizes: frames.map(f => [f.w, f.h]), frames: frames.length, quads: pages.reduce((a, q) => a + q.length, 0), kept_atlas: !!keep };
}
function merge_err(list) {
  const l = list.filter(Boolean);
  let px = 0, se = 0, worst = 0;
  for (const e of l) { px += e.pixels; worst = Math.max(worst, e.worst); if (e.psnr !== null) se += e.pixels * 255 * 255 / Math.pow(10, e.psnr / 10); }
  return { pixels: px, worst, psnr: se ? Number((10 * Math.log10(255 * 255 * px / se)).toFixed(2)) : null };
}
