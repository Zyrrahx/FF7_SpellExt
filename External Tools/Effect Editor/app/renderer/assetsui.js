// assetsui.js - (S4) the Assets tab (S4_PLAN 5, 6): the project's assets (sheets from PNG frames or an atlas, models from
// an OBJ, morph sets from an OBJ sequence, a ring or a ribbon, baked particles), their settings, and what the game will
// get: the texture pages as QUANTIZED (the indices through a palette row), the page strip, the names, sizes and sha256s of
// the bytes the installer writes. The source PNGs are only named ("source (not what the game shows)"); their pixels never
// reach this page. "Use in script" writes the file lines (one undo step); the preview then reads the built bytes through
// the worker's pending overlay (session.set_assets), as the checks and the install do.
import { block_lines, find_block, fnv } from './bakeblock.js';
import * as O from './doc/ops.js';

const SHEET_FIELDS = [['sheet.blend', 'blend', 'sel', ['add', 'average', 'subtract', 'quarter']], ['sheet.pivot.0', 'pivot x (0-1 of the frame)', 'num'], ['sheet.pivot.1', 'pivot y', 'num'],
  ['sheet.trim', 'trim to the visible pixels', 'bool'], ['sheet.scale', 'scale % (a box filter before the reduction)', 'num'], ['sheet.alpha_cut', 'see-through below alpha', 'num'],
  ['sheet.premultiply', 'premultiply (soft edges fade under add)', 'bool'], ['sheet.black_clear', 'pure black is see-through too', 'bool'],
  ['sheet.rows.mode', 'palette rows', 'sel', ['shared', 'per_frame']], ['sheet.rows.recolour', 'recoloured rows (hue:120; sat:0.5; bright:1.3; tint:80,160,255@0.5)', 'recolour']];
const ATLAS_FIELDS = [['sheet.grid.cell_w', 'cell width', 'num'], ['sheet.grid.cell_h', 'cell height', 'num'], ['sheet.grid.cols', 'columns (0: as many as fit)', 'num'], ['sheet.grid.rows', 'rows (0: as many as fit)', 'num'],
  ['sheet.grid.count', 'frames (0: every cell)', 'num'], ['sheet.grid.margin', 'margin', 'num'], ['sheet.grid.spacing', 'spacing', 'num'], ['sheet.grid.order', 'order', 'sel', ['rows', 'columns']]];
const MODEL_FIELDS = [['model.blend', 'blend', 'sel', ['add', 'average', 'subtract', 'quarter', 'solid']], ['model.axes', 'axes', 'sel', ['y-up', 'as-is']], ['model.fit', 'fit: largest extent in battle units (0: use units)', 'num'],
  ['model.units', 'units (x OBJ units, when fit is 0)', 'num'], ['model.cull', 'cull back faces (default two-sided)', 'bool'], ['model.clamp', 'clamp texture coordinates outside 0..1', 'bool']];
const RING_FIELDS = [['gen.segments', 'segments (3-256)', 'num'], ['gen.inner', 'inner radius A>B', 'text'], ['gen.outer', 'outer radius A>B', 'text'], ['gen.height', 'height A>B (up)', 'text'], ['gen.sets', 'sets (1-600)', 'num']];
const RIBBON_FIELDS = [['gen.path', 'path', 'sel', ['line', 'arc', 'helix']], ['gen.length', 'length A>B', 'text'], ['gen.width', 'width A>B', 'text'], ['gen.segments', 'segments', 'num'], ['gen.twist', 'twist (degrees a 1000 units)', 'num'],
  ['gen.radius', 'radius (arc, helix)', 'num'], ['gen.pitch', 'pitch (helix, a turn)', 'num'], ['gen.sets', 'sets (1-600)', 'num']];
const BAKE_FIELDS = [['bake.file', 'sprite file K', 'num'], ['bake.count', 'particles', 'num'], ['bake.seed', 'seed', 'num'], ['bake.length', 'up to frame', 'num'], ['bake.birth', 'born in frames A-B', 'pair'], ['bake.life', 'life A-B frames', 'pair'],
  ['bake.at', 'at', 'sel', ['target', 'caster', 'centre', 'arena']], ['bake.bone', 'bone', 'num'], ['bake.shape', 'emitter', 'sel', ['point', 'disc', 'sphere', 'ring']], ['bake.radius', 'radius', 'num'],
  ['bake.dir', 'direction x,y,z (y down)', 'vec'], ['bake.speed', 'speed A-B a frame', 'pair'], ['bake.spread', 'spread (degrees)', 'num'], ['bake.gravity', 'gravity (a frame, + down)', 'num'], ['bake.drag', 'drag (0-1)', 'num'],
  ['bake.scale', 'scale A-B %', 'pair'], ['bake.scale_rand', 'scale random +-%', 'num'], ['bake.rot', 'rot A-B', 'pair'], ['bake.colour.0', 'colour at birth R,G,B', 'vec'], ['bake.colour.1', 'colour at death R,G,B', 'vec'],
  ['bake.page.mode', 'page', 'sel', ['life', 'fixed', 'random']], ['bake.page.a', 'page A', 'num'], ['bake.page.b', 'page B', 'num'], ['bake.segments', 'pieces a path (1-4)', 'num']];

export function make_assets_ui(X) {
  const { st, $, inv, esc, status } = X;
  const S = { sel: null, built: new Map(), pending: [], problems: [], row: 0, page: 0 };
  const list = () => (st.project && st.project.meta.assets) || [];
  const asset = id => list().find(a => a.id === id) || null;
  const get = (o, path) => path.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), o);
  const set = (o, path, v) => { const ks = path.split('.'); let x = o; for (let i = 0; i < ks.length - 1; i++) { if (x[ks[i]] === undefined || x[ks[i]] === null) x[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; x = x[ks[i]]; } x[ks[ks.length - 1]] = v; };

  // ---- the pending overlay: every built file, read by the preview and the checks before base\magic and magic.lgp
  async function sync() {
    const r = await inv('asset.pending', { assets: list() });
    S.pending = r.ok ? r.ok.names : []; S.problems = r.ok ? r.ok.problems : [r.refused];
    await X.after_edit(true);
    draw();
    return { ok: !!r.ok, names: S.pending.map(p => p.name), problems: S.problems };
  }
  async function build(a) {
    const r = await inv('asset.build', { asset: a });
    const b = r.ok || { ok: false, problem: r.refused };
    S.built.set(a.id, b);
    return b;
  }
  function into_meta(meta) { if (!meta.assets) meta.assets = []; }
  async function opened(meta) { if (!meta.assets) meta.assets = []; S.sel = meta.assets.length ? meta.assets[0].id : null; S.built.clear(); await sync(); if (S.sel) await select(S.sel); }

  // ---- import: main's dialog picks the files; the worker keeps them; the asset is made with its defaults
  function new_id(base) { const b = String(base || 'asset').toLowerCase().replace(/\.[^.]*$/, '').replace(/[^a-z0-9_]/g, '_').replace(/_+$/, '').slice(0, 16) || 'asset'; let id = b, k = 2; while (asset(id)) id = b + '_' + k++; return id; }
  function new_stem(kind) {
    const p = String(st.project.meta.prefix || 'XFX').toUpperCase(), L = kind === 'sheet' ? 'S' : 'M';
    for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') { const s = p + L + c; if (!list().some(a => a.stem === s)) return s; }
    return null;
  }
  async function import_kind(kind, settings) {
    if (!st.project) { status('New project from an installed effect first: assets belong to a project', true); return { ok: false, refused: 'no project' }; }
    if (list().length >= 36) { status('at most 36 assets a project', true); return { ok: false, refused: 'at most 36 assets' }; }
    const gen = kind === 'ring' || kind === 'ribbon';
    let files = [];
    if (kind !== 'particles' && !gen) {
      const r = await inv('asset.import', { kind });
      if (r.refused) { status('not imported: ' + r.refused, true); return { ok: false, refused: r.refused }; }
      if (!r.ok) return { ok: false, refused: 'cancelled' };
      files = r.ok;
    }
    const k = kind === 'frames' || kind === 'atlas' ? 'sheet' : kind === 'obj' ? 'model' : kind === 'particles' ? 'particles' : 'morph';
    const first = files.length ? files[0].file : kind;
    const a = { id: new_id(kind === 'particles' ? 'sparks' : gen ? kind : first), kind: k, stem: k === 'particles' ? null : new_stem(k), sources: files.map(f => ({ file: f.file, sha256: f.sha256 })) };
    if (k === 'sheet') a.sheet = { from: kind === 'atlas' ? 'atlas' : 'frames', blend: 'add', pivot: [0.5, 0.5], trim: true, scale: 100, alpha_cut: 128, premultiply: true, black_clear: false, rows: { mode: 'shared', recolour: [] },
                                   grid: kind === 'atlas' ? { cell_w: 64, cell_h: 64, cols: 0, rows: 0, count: 0, margin: 0, spacing: 0, order: 'rows' } : undefined };
    if (k === 'model' || k === 'morph') a.model = { blend: 'add', axes: 'y-up', fit: 600, units: 1, cull: false, clamp: false };
    if (kind === 'ring') a.gen = { type: 'ring', segments: 48, inner: '100>900', outer: '180>1100', height: '0>0', sets: 30 };
    if (kind === 'ribbon') a.gen = { type: 'ribbon', path: 'arc', length: '0>2400', width: '160>160', segments: 32, twist: 0, radius: 600, pitch: 400, sets: 20 };
    if (kind === 'objseq') a.gen = { type: 'objseq' };
    if (k === 'particles') { const fl = O.file_lines(st.fx.script); a.stem = undefined; a.bake = { file: fl.length ? fl[0].n : 0, count: 24, seed: 7, length: 30, birth: [0, 6], life: [6, 12], at: 'target', bone: 1, shape: 'point', radius: 0, dir: [0, -1, 0], speed: [20, 40], spread: 45, gravity: 0, drag: 0, scale: [100, 40], scale_rand: 0, rot: [0, 0], colour: [[255, 255, 255], [0, 0, 0]], page: { mode: 'life', a: 0, b: 0 }, segments: 1 }; }
    if (settings) deep_assign(a, settings);
    if (k !== 'particles' && !a.stem) return { ok: false, refused: 'no free name for another ' + k };
    st.project.meta.assets.push(a);
    X.dirty();
    S.sel = a.id;
    const b = await build(a);
    await sync();
    await select(a.id);
    status(b.ok ? 'asset ' + a.id + ' made: ' + (b.files || []).map(f => f.name).join(', ') : 'asset ' + a.id + ': ' + b.problem, !b.ok);
    return { ok: !!b.ok, id: a.id, stem: a.stem, problem: b.problem || null, files: (b.files || []).map(f => [f.name, f.size, f.sha256]), info: b.info || null, notes: b.notes || [], sources: files.length, suggest_scale: b.suggest_scale || null };
  }
  async function select(id) { S.sel = id; const a = asset(id); if (a && !S.built.has(id)) await build(a); S.row = 0; S.page = 0; draw(); return { ok: !!a }; }
  async function change(id, patch) {
    const a = asset(id || S.sel); if (!a) return { ok: false, refused: 'no asset' };
    deep_assign(a, patch || {});
    X.dirty();
    const b = await build(a);
    await sync();
    return { ok: !!b.ok, problem: b.problem || null, files: (b.files || []).map(f => [f.name, f.size, f.sha256]), info: b.info || null, suggest_scale: b.suggest_scale || null };
  }
  async function remove(id) {
    const a = asset(id || S.sel); if (!a) return { ok: false };
    const names = (S.built.get(a.id) && S.built.get(a.id).files || []).map(f => f.name.replace(/\.[^.]+$/, '').toUpperCase());
    const text = st.fx ? st.fx.script.text().toUpperCase() : '';
    const users = names.filter(n => new RegExp('\\b' + n + '\\.(TIM|SPT|RSD|MRF)\\b').test(text));
    if (users.length) { status('not removed: a file line names ' + users.join(', ') + ' (remove the file line first)', true); return { ok: false, refused: 'named by a file line' }; }
    if (a.kind === 'particles' && st.fx && find_block(st.fx.script.lines.map(l => l.body), a.id)) { status('not removed: the script holds its particles block (delete the block first)', true); return { ok: false, refused: 'its block is in the script' }; }
    st.project.meta.assets = list().filter(x => x !== a);
    S.built.delete(a.id); if (S.sel === a.id) S.sel = list().length ? list()[0].id : null;
    X.dirty();
    await sync();
    return { ok: true };
  }
  // "Use in script": the file lines after the last file, and a starter line, in one undo step
  async function use(id) {
    const a = asset(id || S.sel); if (!a || !st.fx) return { ok: false, refused: 'no asset or no effect' };
    if (a.kind === 'particles') return bake_into(a);
    const b = S.built.get(a.id) || await build(a);
    if (!b.ok) { status('not used: ' + b.problem, true); return { ok: false, refused: b.problem }; }
    const len = st.reading && st.reading.script && st.reading.script.length ? st.reading.script.length : 15;
    let K = 0, line = '';
    const ok = X.edit('use asset ' + a.id, x => {
      const fl = O.file_lines(x.script);
      K = fl.length ? Math.max(...fl.map(f => f.n)) + 1 : 0;
      if (K + b.use.files.length > 32) throw new Error('a script has at most 32 files');
      const sp = [];
      b.use.files.forEach((v, i) => sp.push(...O.file_insert(x.script, K + i, v)));
      line = b.use.line.replace(/\{K\}/g, String(K)).replace(/^0-(\d+)/, (m, n) => '0-' + Math.min(Number(n), len - 1));
      sp.push(...O.insert_lines(x.script, x.script.count, [line]));
      return sp;
    }, { now: true });
    await X.settle();
    status(ok ? 'file ' + K + ' = ' + b.use.files[0] + '; line: ' + line : 'not used', !ok);
    return { ok, file: K, line, files: b.use.files, reading_ok: st.reading && st.reading.ok, verdict: st.reading && st.reading.verdict };
  }
  // the particle baker: the block replaced exactly (refused when edited by hand), within the budgets
  async function bake_into(a, o) {
    const opt = o || {};
    const b = await build(a);
    if (!b.ok) { status('not baked: ' + b.problem, true); return { ok: false, refused: b.problem }; }
    const bodies = st.fx.script.lines.map(l => l.body);
    const blk = find_block(bodies, a.id);
    if (blk && blk.broken) { status('not baked: ' + blk.broken, true); return { ok: false, refused: blk.broken }; }
    if (blk && a.baked && fnv(blk.body) !== a.baked && !opt.reset) { status('not baked: the block was edited by hand: bake into a new block, or reset it', true); return { ok: false, refused: 'edited by hand', hand: true }; }
    // the budgets on the script as the bake would leave it (the wasm's frame table, 1-6 targets)
    const next = bodies.slice();
    if (blk) next.splice(blk.start, blk.end - blk.start + 1, ...b.lines); else next.push(...b.lines);
    const eol = st.fx.script.text().includes('\r\n') ? '\r\n' : '\n';
    const bud = await inv('asset.budget', { script: next.join(eol) + eol });
    // refused when the bake passes a budget the script kept without it; at a target count where the script was over
    // already (F8FIRE is at 3 and more) the bake is not refused, and the note says the DLL draws the first 128
    const was = blk ? bodies.slice(0, blk.start).concat(bodies.slice(blk.end + 1)) : bodies;
    const bud0 = await inv('asset.budget', { script: was.join(eol) + eol });
    const per0 = bud0.ok && bud0.ok.per ? bud0.ok.per : [];
    const over = bud.ok && bud.ok.per ? bud.ok.per.filter((p, i) => p.draws > 128 && !(per0[i] && per0[i].draws > 128)) : [];
    const lines_over = bud.ok && bud.ok.lines > 2048;
    if (!bud.ok || bud.ok.problem || over.length || lines_over) {
      const why = !bud.ok ? bud.refused : bud.ok.problem || (lines_over ? bud.ok.lines + ' timeline lines (at most 2,048)' : over.map(p => 'at ' + p.targets + ' target(s) frame ' + p.frame + ' draws ' + p.draws + ' sprites (at most 128' + (per0[p.targets - 1] ? '; ' + per0[p.targets - 1].draws + ' without the bake' : '') + ')').join('; '));
      status('not baked: ' + why + ' (Thin to fit, fewer pieces, or each=)', true); return { ok: false, refused: why, over, per: bud.ok && bud.ok.per };
    }
    if (bud.ok.over.length) status('note: ' + bud.ok.over.join('; ') + ' (the script was over there before the bake too: the DLL draws the first 128)');
    const ok = X.edit((blk ? 're-bake ' : 'bake ') + a.id, x => (blk ? O.remove_lines(x.script, Array.from({ length: blk.end - blk.start + 1 }, (_, i) => blk.start + i)).concat(O.insert_lines(x.script, blk.start, b.lines)) : O.insert_lines(x.script, x.script.count, b.lines)), { now: true });
    a.baked = fnv(b.lines);
    X.dirty();
    await X.settle();
    status(ok ? 'baked ' + b.particles + ' particles: ' + (b.lines.length - 2) + ' lines (max ' + Math.max(...bud.ok.per.map(p => p.draws)) + ' sprite draws a frame at 1-6 targets)' : 'not baked', !ok);
    return { ok, lines: b.lines.length - 2, per: bud.ok.per, fnv: a.baked, text: b.lines.join('\n') };
  }
  async function thin(id) {
    const a = asset(id || S.sel); if (!a || a.kind !== 'particles') return { ok: false };
    for (let n = a.bake.count - 1; n >= 1; n--) { a.bake.count = n; const r = await bake_into(a, { reset: false }); if (r.ok) return Object.assign(r, { count: n }); if (r.hand) return r; }
    return { ok: false, refused: 'not even one particle fits' };
  }

  // ---- drawing
  function hook() {
    for (const [b, k] of [['#as-frames', 'frames'], ['#as-atlas', 'atlas'], ['#as-obj', 'obj'], ['#as-objseq', 'objseq'], ['#as-ring', 'ring'], ['#as-ribbon', 'ribbon'], ['#as-particles', 'particles']]) $(b).onclick = () => import_kind(k);
    $('#as-use').onclick = () => use();
    $('#as-rebuild').onclick = async () => { const a = asset(S.sel); if (a) { S.built.delete(a.id); await build(a); await sync(); } };
    $('#as-remove').onclick = () => remove();
    $('#as-thin').onclick = () => thin();
  }
  function draw() {
    const box = $('#aslist'); if (!box) return;
    box.innerHTML = list().map(a => { const b = S.built.get(a.id); return '<div class="sec' + (a.id === S.sel ? ' on' : '') + '" data-id="' + esc(a.id) + '"><span class="n">' + esc(a.stem || '-') + '</span>' + esc(a.id) + ' <span class="v">' + esc(a.kind) + (b ? (b.ok ? ': ' + (b.files || []).map(f => f.name).join(' ') : ': NOT BUILT: ' + b.problem) : '') + '</span></div>'; }).join('') || '<div class="note">no assets: import PNG frames, an atlas, an OBJ, or make a ring, a ribbon or particles</div>';
    for (const d of box.querySelectorAll('div[data-id]')) d.onclick = () => select(d.dataset.id);
    $('#asprob').innerHTML = S.problems.map(p => '<div class="bad">' + esc(p) + '</div>').join('');
    const a = asset(S.sel), b = a && S.built.get(a.id);
    $('#as-thin').hidden = !(a && a.kind === 'particles');
    $('#as-use').textContent = a && a.kind === 'particles' ? (a.baked ? 'Re-bake' : 'Bake into the script') : 'Use in script';
    if (!a) { $('#asform').innerHTML = ''; $('#asout').innerHTML = ''; clear_canvas(); return; }
    const fields = a.kind === 'sheet' ? SHEET_FIELDS.concat(a.sheet && a.sheet.from === 'atlas' ? ATLAS_FIELDS : []) : a.kind === 'model' ? MODEL_FIELDS : a.kind === 'particles' ? BAKE_FIELDS :
                   MODEL_FIELDS.concat(a.gen && a.gen.type === 'ring' ? RING_FIELDS : a.gen && a.gen.type === 'ribbon' ? RIBBON_FIELDS : []);
    $('#asform').innerHTML = '<div class="fh">' + esc(a.id) + ' (' + esc(a.kind) + (a.stem ? ', names ' + esc(a.stem) + '*' : '') + ')</div>' +
      (a.sources.length ? '<div class="note">source (not what the game shows): ' + esc(a.sources.map(s => s.file).join(', ')) + '</div>' : '') +
      fields.map(([k, label, t, opts]) => {
        const v = get(a, k), id = 'af-' + k.replace(/\./g, '-');
        let inp;
        if (t === 'bool') inp = '<input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '>';
        else if (t === 'sel') inp = '<select id="' + id + '">' + opts.map(o => '<option' + (o === v ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>';
        else inp = '<input id="' + id + '" size="14" value="' + esc(t === 'pair' ? (v || []).join('-') : t === 'vec' ? (v || []).join(',') : t === 'recolour' ? recolour_text(v) : v === undefined ? '' : String(v)) + '">';
        return '<div class="frow"><label>' + esc(label) + ' ' + inp + '</label></div>';
      }).join('');
    for (const [k, , t] of fields) {
      const el = $('#af-' + k.replace(/\./g, '-'));
      el.onchange = () => {
        let v = t === 'bool' ? el.checked : el.value;
        if (t === 'num') v = Number(v);
        if (t === 'pair') v = String(v).split('-').map(Number);
        if (t === 'vec') v = String(v).split(',').map(Number);
        if (t === 'recolour') v = recolour_parse(v);
        const patch = {}; set(patch, k, v);
        change(a.id, patch).then(draw);
      };
    }
    const L = [];
    if (b && b.ok) {
      for (const f of b.files || []) L.push('<div>' + esc(f.name) + ': ' + f.size + ' bytes, sha256 ' + esc(f.sha256.slice(0, 16)) + '... (what the install writes)</div>');
      const i = b.info || {};
      if (a.kind === 'sheet') L.push('<div>' + i.frames + ' frame(s), ' + i.pages + ' texture page(s), ' + i.rows + ' palette row(s), ' + i.colours + ' colours, ' + i.quads + ' quads</div>',
        '<div>error per frame (PSNR dB / worst channel): ' + esc((i.errors || []).map((e, k) => k + ': ' + (e ? (e.psnr === null ? 'exact' : e.psnr) + '/' + e.worst : 'empty')).join(', ')) + '</div>');
      if (a.kind === 'model' || a.kind === 'morph') L.push('<div>' + (i.triangles || '?') + ' triangles, ' + i.vertices + ' vertices, ' + i.groups + ' group(s)' + (i.sets ? ', ' + i.sets + ' morph sets' : '') + (i.textures && i.textures.length ? ', textures ' + i.textures.map(t => t.name + ' ' + t.w + 'x' + t.h + ' (' + t.colours + ' colours)').join(', ') : '') + '</div>');
      if (a.kind === 'particles') L.push('<div>' + i.particles + ' particles: ' + i.lines + ' sprite lines in the block</div><pre class="ilist">' + esc((b.lines || []).slice(0, 12).join('\n')) + (b.lines && b.lines.length > 12 ? '\n...' : '') + '</pre>');
      for (const n of b.notes || []) L.push('<div class="note">' + esc(n) + '</div>');
      if (b.use) L.push('<div class="note">Use in script writes: ' + esc(b.use.files.map((v, k) => 'file K' + (k ? '+' + k : '') + ' = ' + v).join('; ')) + '; ' + esc(b.use.line) + '</div>');
    } else if (b) L.push('<div class="bad">' + esc(b.problem) + (b.suggest_scale ? ' <button id="as-fit">Scale frames to ' + b.suggest_scale + '%</button>' : '') + '</div>');
    L.push('<div class="note">A sketch from the same files the game will read; colours as quantized; blends approximate.</div>');
    $('#asout').innerHTML = L.join('');
    if ($('#as-fit')) $('#as-fit').onclick = () => change(a.id, { sheet: { scale: b.suggest_scale } }).then(draw);
    draw_pages(b);
  }
  function clear_canvas() { const c = $('#ascv'); if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  // the texture pages as the game gets them: each index through the chosen palette row (index 0 see-through: a checker)
  function draw_pages(b) {
    const cv = $('#ascv'); if (!cv) return;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    $('#asrow').innerHTML = '';
    if (!b || !b.ok || !b.preview || !b.preview.texpages) return;
    const pv = b.preview, rows = pv.palettes.length;
    $('#asrow').innerHTML = 'row <select id="as-rowsel">' + Array.from({ length: rows }, (_, i) => '<option' + (i === S.row ? ' selected' : '') + '>' + i + '</option>').join('') + '</select> frame <input id="as-frame" type="number" min="0" max="' + (pv.pages.length - 1) + '" value="' + S.page + '" style="width:4em">';
    $('#as-rowsel').onchange = () => { S.row = Number($('#as-rowsel').value); draw_pages(b); };
    $('#as-frame').onchange = () => { S.page = Math.max(0, Math.min(pv.pages.length - 1, Number($('#as-frame').value) || 0)); draw_pages(b); };
    const pal = pv.palettes[Math.min(S.row, rows - 1)];
    let x0 = 0;
    for (const tp of pv.texpages) {
      const im = g.createImageData(tp.w, tp.h);
      for (let i = 0; i < tp.w * tp.h; i++) {
        const k = tp.indices[i], o = 4 * i;
        if (!k) { const ch = ((i % tp.w) >> 3 ^ (Math.floor(i / tp.w) >> 3)) & 1 ? 60 : 90; im.data[o] = im.data[o + 1] = im.data[o + 2] = ch; im.data[o + 3] = 255; continue; }
        im.data[o] = pal[4 * k + 2]; im.data[o + 1] = pal[4 * k + 1]; im.data[o + 2] = pal[4 * k]; im.data[o + 3] = 255;
      }
      g.putImageData(im, x0, 0);
      x0 += tp.w + 4;
    }
    // the page strip: the chosen frame's quads drawn as the game draws them (corner = x, y from the pivot; 1 texel 1 pixel), pivot marked
    const q = pv.pages[S.page] || [], ox = Math.max(130, x0 + 130), oy = 130;
    for (const t of q) {
      const tp = pv.texpages[t.tpage - 0x2c]; if (!tp) continue;
      const im = g.createImageData(t.w, t.h);
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const k = tp.indices[(t.v + y) * tp.w + t.u + x], o = 4 * (y * t.w + x); if (!k) continue; im.data[o] = pal[4 * k + 2]; im.data[o + 1] = pal[4 * k + 1]; im.data[o + 2] = pal[4 * k]; im.data[o + 3] = 255; }
      g.putImageData(im, ox + t.x, oy + t.y);
    }
    g.strokeStyle = '#4f4'; g.beginPath(); g.moveTo(ox - 8, oy); g.lineTo(ox + 8, oy); g.moveTo(ox, oy - 8); g.lineTo(ox, oy + 8); g.stroke();
  }
  const state = () => ({ assets: list().map(a => ({ id: a.id, kind: a.kind, stem: a.stem, sources: a.sources.length, built: S.built.has(a.id) ? !!S.built.get(a.id).ok : null, files: (S.built.get(a.id) && S.built.get(a.id).files || []).map(f => [f.name, f.size, f.sha256]) })),
                         pending: S.pending, problems: S.problems, sel: S.sel });
  return { S, hook, draw, sync, into_meta, opened, import_kind, select, change, remove, use, bake_into, thin, state, build };
}
function deep_assign(t, s) { for (const [k, v] of Object.entries(s)) { if (v && typeof v === 'object' && !Array.isArray(v)) { if (!t[k] || typeof t[k] !== 'object') t[k] = {}; deep_assign(t[k], v); } else t[k] = v; } return t; }
function recolour_text(v) { return (v || []).map(r => (r.tint ? 'tint:' + r.tint.join(',') + '@' + (r.amount === undefined ? 0.5 : r.amount) : r.hue !== undefined ? 'hue:' + r.hue : r.sat !== undefined ? 'sat:' + r.sat : 'bright:' + r.bright)).join('; '); }
function recolour_parse(s) {
  return String(s || '').split(';').map(x => x.trim()).filter(Boolean).map(x => {
    const [k, v] = x.split(':').map(y => y.trim());
    if (k === 'tint') { const [c, a] = v.split('@'); return { tint: c.split(',').map(Number), amount: a === undefined ? 0.5 : Number(a) }; }
    return { [k]: Number(v) };
  }).filter(r => Object.values(r).every(v => (Array.isArray(v) ? v.every(Number.isFinite) : Number.isFinite(v))));
}
