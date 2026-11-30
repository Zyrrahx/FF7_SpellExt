// quant.js - (S4) the DLL's own colour reduction, px_quantize_limit (src/png_tex.c 427-538, md5 41d86cd1), ported line
// for line: up to `limit` different colours are kept exactly (its first pass); else a median cut on the 15-bit colour
// cube, integer only (u32 as the C), so the output is exactly reproducible and equal to a native build of the same C
// (tests/s4/quant_native.c, T-QUANT). Alpha is ignored there; the wrapper below reserves index 0 for see-through
// (the colour key, FFNx: index 0 is transparent when the TEX header's colour key is set), as the DLL's own icon
// converter px_png_to_icon_tex (png_tex.c 735) does with limit 255.
//   quantize_limit(rgba, pixels, limit) -> {palette (limit x B,G,R,A=255), indices}
//   reduce(list, opts) -> {palette (256 x BGRA: 0 = 0,0,0,0; 1.. colours with alpha 0xFE), indices per image, colours}
//        list: [{rgba, w, h}] (quantized together: one palette); opts {alpha_cut 0-256, premultiply, black_clear}

export function quantize_limit(rgba, pixels, limit) {
  const palette = new Uint8Array(limit * 4), indices = new Uint8Array(pixels);
  let count = 0, n, i;
  for (i = 0; i < pixels; i++) {
    const o = i * 4;
    for (n = 0; n < count; n++) if (palette[n * 4] === rgba[o + 2] && palette[n * 4 + 1] === rgba[o + 1] && palette[n * 4 + 2] === rgba[o]) break;
    if (n === count) {
      if (count === limit) break;
      palette[n * 4] = rgba[o + 2]; palette[n * 4 + 1] = rgba[o + 1]; palette[n * 4 + 2] = rgba[o]; palette[n * 4 + 3] = 255;
      count++;
    }
    indices[i] = n;
  }
  if (i === pixels) {
    for (n = count; n < limit; n++) { palette[n * 4] = palette[n * 4 + 1] = palette[n * 4 + 2] = 0; palette[n * 4 + 3] = 255; }
    return { palette, indices, colours: count, exact: true };
  }
  const hist = new Uint32Array(32768), map = new Uint8Array(32768);
  const boxes = [];
  for (let k = 0; k < 256; k++) boxes.push({ lo: [0, 0, 0], hi: [0, 0, 0], count: 0 });
  for (i = 0; i < pixels; i++) hist[(rgba[i * 4] >> 3) << 10 | (rgba[i * 4 + 1] >> 3) << 5 | rgba[i * 4 + 2] >> 3]++;
  boxes[0].lo = [0, 0, 0]; boxes[0].hi = [31, 31, 31];
  shrink(boxes[0], hist);
  for (count = 1; count < limit; count++) {
    let best = -1, best_score = 0, running = 0;
    for (n = 0; n < count; n++) {
      let span = 0;
      for (let ax = 0; ax < 3; ax++) if (boxes[n].hi[ax] - boxes[n].lo[ax] > span) span = boxes[n].hi[ax] - boxes[n].lo[ax];
      const score = Math.imul(boxes[n].count, span + 1) >>> 0;
      if (span && score > best_score) { best = n; best_score = score; }
    }
    if (best < 0) break;
    const box = boxes[best], other = boxes[count];
    let axis = 0;
    for (n = 1; n < 3; n++) if (box.hi[n] - box.lo[n] > box.hi[axis] - box.lo[axis]) axis = n;
    const half = Math.floor(box.count / 2);
    other.lo = box.lo.slice(); other.hi = box.hi.slice(); other.count = box.count;
    for (n = box.lo[axis]; n < box.hi[axis]; n++) {
      const lo = box.lo.slice(), hi = box.hi.slice();
      lo[axis] = hi[axis] = n;
      for (let r = lo[0]; r <= hi[0]; r++) for (let g = lo[1]; g <= hi[1]; g++) for (let b = lo[2]; b <= hi[2]; b++) running = (running + hist[r << 10 | g << 5 | b]) >>> 0;
      if (running >= half) break;
    }
    if (n >= box.hi[axis]) n = box.hi[axis] - 1;
    box.hi[axis] = n & 0xff;
    other.lo[axis] = (n + 1) & 0xff;
    shrink(box, hist);
    shrink(other, hist);
  }
  for (n = 0; n < limit; n++) {
    let s0 = 0, s1 = 0, s2 = 0, total = 0;
    palette[n * 4] = palette[n * 4 + 1] = palette[n * 4 + 2] = 0; palette[n * 4 + 3] = 255;
    if (n >= count) continue;
    const bx = boxes[n];
    for (let r = bx.lo[0]; r <= bx.hi[0]; r++) for (let g = bx.lo[1]; g <= bx.hi[1]; g++) for (let b = bx.lo[2]; b <= bx.hi[2]; b++) {
      const c = hist[r << 10 | g << 5 | b];
      map[r << 10 | g << 5 | b] = n;
      s0 = (s0 + c * (r * 8 + 4)) >>> 0; s1 = (s1 + c * (g * 8 + 4)) >>> 0; s2 = (s2 + c * (b * 8 + 4)) >>> 0;
      total = (total + c) >>> 0;
    }
    if (total) { palette[n * 4] = Math.floor(s2 / total) & 0xff; palette[n * 4 + 1] = Math.floor(s1 / total) & 0xff; palette[n * 4 + 2] = Math.floor(s0 / total) & 0xff; }
  }
  for (i = 0; i < pixels; i++) indices[i] = map[(rgba[i * 4] >> 3) << 10 | (rgba[i * 4 + 1] >> 3) << 5 | rgba[i * 4 + 2] >> 3];
  return { palette, indices, colours: count, exact: false };
}
function shrink(box, hist) {
  const lo = [31, 31, 31], hi = [0, 0, 0];
  let count = 0;
  for (let r = box.lo[0]; r <= box.hi[0]; r++) for (let g = box.lo[1]; g <= box.hi[1]; g++) for (let b = box.lo[2]; b <= box.hi[2]; b++) {
    const n = hist[r << 10 | g << 5 | b];
    if (!n) continue;
    count = (count + n) >>> 0;
    if (r < lo[0]) lo[0] = r; if (r > hi[0]) hi[0] = r;
    if (g < lo[1]) lo[1] = g; if (g > hi[1]) hi[1] = g;
    if (b < lo[2]) lo[2] = b; if (b > hi[2]) hi[2] = b;
  }
  box.count = count;
  if (count) for (let k = 0; k < 3; k++) { box.lo[k] = lo[k]; box.hi[k] = hi[k]; }
}

// a pixel's fate before the reduction: see-through (index 0) or a colour (premultiplied by its alpha when asked)
export function prepare(rgba, opts) {
  const o = opts || {}, cut = o.alpha_cut === undefined ? 128 : o.alpha_cut, n = rgba.length >> 2;
  const keep = new Uint8Array(n), col = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2], a = rgba[4 * i + 3];
    if (a < cut || (o.black_clear && r === 0 && g === 0 && b === 0)) continue;
    keep[i] = 1;
    if (o.premultiply) { col[4 * i] = Math.floor((r * a + 127) / 255); col[4 * i + 1] = Math.floor((g * a + 127) / 255); col[4 * i + 2] = Math.floor((b * a + 127) / 255); }
    else { col[4 * i] = r; col[4 * i + 1] = g; col[4 * i + 2] = b; }
    col[4 * i + 3] = 255;
  }
  return { keep, col };
}

// images [{rgba, w, h}] -> one palette of 256 (index 0 see-through, BGRA 0; colours alpha 0xFE: the converter's bgra()
// and FFNx's reference alpha), indices per image; the error of each image over its kept pixels
export function reduce(list, opts) {
  const prep = list.map(im => prepare(im.rgba, opts));
  let count = 0;
  for (const p of prep) for (let i = 0; i < p.keep.length; i++) count += p.keep[i];
  const opaque = new Uint8Array(count * 4);
  let k = 0;
  for (const p of prep) for (let i = 0; i < p.keep.length; i++) if (p.keep[i]) { opaque.set(p.col.subarray(4 * i, 4 * i + 4), 4 * k); k++; }
  const q = quantize_limit(opaque, count, 255);
  const palette = new Uint8Array(1024);
  for (let n = 0; n < 255; n++) { palette[4 * (n + 1)] = q.palette[4 * n]; palette[4 * (n + 1) + 1] = q.palette[4 * n + 1]; palette[4 * (n + 1) + 2] = q.palette[4 * n + 2]; palette[4 * (n + 1) + 3] = 0xfe; }
  k = 0;
  const indices = prep.map(p => { const out = new Uint8Array(p.keep.length); for (let i = 0; i < p.keep.length; i++) if (p.keep[i]) out[i] = q.indices[k++] + 1; return out; });
  const errors = prep.map((p, j) => error_of(p, indices[j], palette));
  return { palette, indices, colours: Math.min(255, q.colours), exact: q.exact, errors };
}
// PSNR over the kept pixels' RGB (premultiplied as written), and the worst channel difference
export function error_of(p, idx, palette) {
  let se = 0, n = 0, worst = 0;
  for (let i = 0; i < p.keep.length; i++) {
    if (!p.keep[i]) continue;
    const j = idx[i] * 4;
    const d = [p.col[4 * i] - palette[j + 2], p.col[4 * i + 1] - palette[j + 1], p.col[4 * i + 2] - palette[j]];
    for (const x of d) { se += x * x; worst = Math.max(worst, Math.abs(x)); }
    n += 3;
  }
  const mse = n ? se / n : 0;
  return { pixels: n / 3, psnr: mse ? Number((10 * Math.log10(255 * 255 / mse)).toFixed(2)) : null, worst };
}
