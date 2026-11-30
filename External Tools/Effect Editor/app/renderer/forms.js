// forms.js - the forms (S1_PLAN 3, 4.3, 4.4): one per line kind, made from keys.js; the head (length, folder, the file
// lines with renumbering); the effect's section (play, base, the loop keys). A field shows the text written (an alias
// and hex kept); a committed field is one token edit (ops.js) and one history entry; an empty field removes the key.
// The refusal shown is always the reader's: a field whose key the reader's sentence is about is marked red.
// "What the DLL read" puts the reader's item into words.
import { KEYS, SECTION_KEYS, row as keyrow } from './doc/keys.js';
import { tokenize, kvs, words, frame_of, arg_of, file_parts } from './doc/tokens.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const range = r => (r.form === 'word' ? r.words.join(' | ') : r.set ? r.set.map(v => '0x' + v.toString(16)).join(', ') :
  (r.min !== undefined ? r.min + '..' + r.max : '') + (r.n > 1 ? ' (' + (r.nmin ? r.nmin + ' or ' : '') + r.n + ' numbers' + (r.comp ? ', each may ramp alone' : '') + ')' : '') +
  (r.ramp ? ', FROM>TO' : ', one value') + (r.wordsAlso ? ', or ' + r.wordsAlso.join(' | ') : '') + (r.screen ? '; with at=screen/arena ' + r.screen.join('..') : ''));

// the line form; `ui` = {editable, item (reader's item info), problems (for this line), files, sounds, handles,
// set(key, text|null), word(w, on), frame(from, to | null), arg(v), ease(n, curve), act(name)}
export function line_form(el, doc, i, ui) {
  const t = tokenize(doc.body(i), i === 0);
  el.innerHTML = '';
  if (t.kind !== 'timeline') { el.textContent = 'line ' + (i + 1) + ' is a ' + t.kind + ' line'; return; }
  const cmd = t.cmd, rows = KEYS[cmd] || [], have = kvs(t), ws = words(t), f = frame_of(t), dis = ui.editable ? '' : ' disabled';
  const probs = ui.problems || [];
  const bad = r => probs.some(p => r.why && p[2].startsWith(r.why));
  const h = [];
  h.push('<div class="fh">line ' + (i + 1) + ': <b>' + esc(cmd) + '</b>' + (KEYS[cmd] ? '' : ' <span class="bad">(not a command the reader knows)</span>') + '</div>');
  for (const p of probs) h.push('<div class="' + (p[1] ? 'bad' : 'note') + '">' + esc(p[2]) + '</div>');
  // the frame
  const it = ui.item;
  h.push('<div class="frow"><label>frames</label><input id="ff" size="5" value="' + (f ? f.from : it ? it.from : '') + '"' + dis + '>' +
    (['hit', 'sound'].includes(cmd) ? '' : ' - <input id="fl" size="5" value="' + (f ? f.to : it ? it.to : '') + '"' + dis + '>') +
    ' <label><input type="checkbox" id="fw"' + (f ? '' : ' checked') + dis + '> ' + (cmd === 'hit' ? 'a third of the length' : cmd === 'sound' ? 'frame 0' : 'the whole effect') + '</label></div>');
  // the argument
  if (cmd === 'sprite' || cmd === 'model') {
    const fl = (ui.files || []).filter(x => (cmd === 'model') === !!x.model);
    const a = arg_of(t);
    h.push('<div class="frow"><label>file</label><select id="farg"' + dis + '>' + fl.map(x => '<option value="' + x.i + '"' + (String(x.i) === a ? ' selected' : '') + '>' + x.i + ': ' + esc(x.name + (x.second ? ' ' + x.second : '')) + '</option>').join('') +
      (fl.some(x => String(x.i) === a) ? '' : '<option selected>' + esc(a || '-') + '</option>') + '</select></div>');
  } else if (cmd === 'sound') {
    const a = arg_of(t) || '';
    h.push('<div class="frow"><label>sound</label><input id="farg" list="sndlist" size="14" value="' + esc(a) + '"' + dis + '> <small>1-751 the game\'s; above, a [sound N] handle of the target (by number or name)</small></div>');
    h.push('<datalist id="sndlist">' + (ui.handles || []).filter(x => x.usable).map(x => '<option value="' + x.id + '">' + esc(x.name + ' (channel ' + x.channel + ')') + '</option>').join('') + '</datalist>');
  }
  // the keys
  for (const r of rows) {
    if (r.form === 'note') continue;
    if (r.form === 'flag' || r.form === 'flag+comp') {
      h.push('<div class="frow"><label>' + r.key + '</label><input type="checkbox" data-word="' + r.key + '"' + (ws.includes(r.key) ? ' checked' : '') + dis + '> <small>' + esc(r.note || 'the word ' + r.key) + '</small></div>');
      if (r.form === 'flag') continue;
    }
    const names = [r.key].concat(r.alias);
    const k = have.filter(x => names.includes(x.lkey)).pop();
    const twice = have.filter(x => names.includes(x.lkey)).length > 1;
    h.push('<div class="frow' + (bad(r) ? ' badkey' : '') + '"><label>' + (k ? esc(k.key) : r.key) + '</label><input data-key="' + r.key + '" data-spell="' + (k ? esc(k.key) : r.key) + '" size="16" value="' + esc(k ? k.value : '') + '" placeholder="' + esc(r.def || '') + '"' + dis + '>' +
      ' <small>' + esc(range(r)) + (twice ? '; this line names ' + r.key + ' twice: the last counts' : '') + '</small></div>');
  }
  const unknown = have.filter(x => !keyrow(cmd, x.lkey));
  if (unknown.length) h.push('<div class="bad">keys the reader does not take on a ' + esc(cmd) + ' line: ' + unknown.map(x => esc(x.key)).join(', ') + '</div>');
  if (it && it.item) h.push('<div class="read"><b>What the DLL read:</b> ' + esc(dll_read(it)) + '</div>');
  if (ui.editable) {
    h.push('<div class="frow tools"><button data-act="dup">Duplicate</button> <button data-act="del">Delete</button> <button data-act="up">Up</button> <button data-act="down">Down</button> <button data-act="mute">Mute</button></div>');
    if (it && it.to > it.from && !['hit', 'sound'].includes(cmd))
      h.push('<div class="frow tools">Ease into <input id="en" size="2" value="4"> segments <select id="ec"><option>in-out</option><option>in</option><option>out</option></select> <button data-act="ease">Ease</button> <small>(the DLL ramps in straight lines: a curve is several lines)</small></div>');
  }
  el.innerHTML = h.join('');
  if (!ui.editable) return;
  const $ = s => el.querySelector(s);
  const commitFrame = () => {
    if ($('#fw').checked) { ui.frame(null); return; }
    const a = parseInt($('#ff').value, 10), b = $('#fl') ? parseInt($('#fl').value, 10) : a;
    if (Number.isFinite(a) && Number.isFinite(b)) ui.frame(a, b);
  };
  $('#ff').onchange = commitFrame; if ($('#fl')) $('#fl').onchange = commitFrame; $('#fw').onchange = commitFrame;
  if ($('#farg')) $('#farg').onchange = () => ui.arg($('#farg').value);
  for (const inp of el.querySelectorAll('input[data-key]')) inp.onchange = () => ui.set(inp.dataset.spell, inp.value.trim() === '' ? null : inp.value.trim());
  for (const cb of el.querySelectorAll('input[data-word]')) cb.onchange = () => ui.word(cb.dataset.word, cb.checked);
  for (const b of el.querySelectorAll('button[data-act]')) b.onclick = () => (b.dataset.act === 'ease' ? ui.ease(parseInt($('#en').value, 10) || 4, $('#ec').value) : ui.act(b.dataset.act));
}

// the reader's item in words
const AT = ['target', 'caster', 'centre', 'screen', 'arena'];
export function dll_read(info) {
  const it = info.item, w = [];
  const rng = (a, b, u) => (a === b ? a + (u || '') : a + ' to ' + b + (u || ''));
  w.push('frames ' + it[8] + '-' + it[9] + (info.noframe ? ' (no frame given: the whole effect)' : ''));
  if (it[10]) w.push('each target ' + it[10] + ' frames after the last');
  if (it[0] === 1 || it[0] === 4) {
    w.push('file ' + it[1], 'at ' + AT[it[2]], 'bone ' + (it[4] === -1 ? 'random' : it[4] === -2 ? 'ground' : it[4]));
    w.push('x ' + rng(it[15], it[16]), 'y ' + rng(it[17], it[18]));
    if (it[0] === 1) {
      w.push(it[3] === 1 ? 'page: one a frame round the sheet' : 'page ' + rng(it[13], it[14]));
      w.push('scale ' + (it[21] === it[23] && it[22] === it[24] ? rng(it[21], it[22], ' %') + ' both ways' : rng(it[21], it[22], ' %') + ' wide, ' + rng(it[23], it[24], ' %') + ' high'));
      w.push(it[5] & 1 ? 'depth: the target\'s height (Fire\'s)' : 'depth ' + rng(it[19], it[20]));
      if (it[25] || it[26]) w.push('rot ' + rng(it[25], it[26], ' degrees'));
      w.push('colour ' + rng(it[27] + ',' + it[29] + ',' + it[31], it[28] + ',' + it[30] + ',' + it[32]));
      if (it[5] & 8) w.push('palette row ' + rng(it[33], it[34]));
    } else {
      w.push('z ' + rng(it[35], it[36]), 'turn ' + [0, 1, 2].map(k => rng(it[41 + 2 * k], it[42 + 2 * k])).join(' / '), 'scale ' + rng(it[21], it[22]) + ' / ' + rng(it[23], it[24]) + ' / ' + rng(it[37], it[38]) + ' %');
      w.push('fade ' + rng(it[47], it[48]));
      if (it[39] & 1) w.push('vertex set ' + rng(it[13], it[14]) + (it[39] & 2 ? ' (smooth)' : ''));
    }
  } else if (it[0] === 3) w.push(it[5] & 0x10 ? '[sound ' + it[12] + '] handle' : 'game sound ' + it[12], 'kind 0x' + it[6].toString(16), 'pan ' + (it[2] ? 'caster' : 'targets'));
  else if (it[0] === 5) { if (it[1] & 1) w.push('hide ' + ({ 7: 'all', 4: 'far', 0: 'none' }[it[13]] || it[13])); if (it[1] & 2) w.push('dark ' + rng(it[47], it[48]) + ' toward ' + it[27] + ',' + it[29] + ',' + it[31]); }
  else if (it[0] === 6) w.push((it[1] & 4 ? 'flash in ' + it[13] + ' out ' + it[14] : (it[1] & 8 ? 'backdrop' : ['?', 'add', 'alpha ' + rng(it[47], it[48]), 'subtract'][it[1] & 3])), 'colour ' + rng(it[27] + ',' + it[29] + ',' + it[31], it[28] + ',' + it[30] + ',' + it[32]));
  else if (it[0] === 7) w.push('x ' + rng(it[15], it[16]), 'y ' + rng(it[17], it[18]), 'z ' + rng(it[35], it[36]), 'period ' + it[13]);
  else if (it[0] === 8) w.push('who ' + ['targets', 'caster', 'allies', 'opponents', 'others', 'all', 'bystanders'][it[13]], (it[1] & 1 ? 'hide ' : '') + (it[1] & 2 ? 'fade ' + rng(it[47], it[48]) : '') + (it[1] & 4 ? 'tint ' + it[27] + ',' + it[29] + ',' + it[31] + ' by ' + rng(it[47], it[48]) : '') + (it[1] & 16 ? ' move' : '') + (it[1] & 32 ? ' turn' : ''));
  return w.join('; ');
}

// the head: length, folder, the file lines (each value editable; add and remove renumber)
export function head_form(el, doc, ui) {
  const h = [], dis = ui.editable ? '' : ' disabled';
  const heads = doc.lines.map((l, i) => [tokenize(l.body, i === 0), i]).filter(([t]) => t.kind === 'head');
  const val = k => { const x = heads.filter(([t]) => t.key === k).pop(); return x ? (x[0].toks.find(z => z.t === 'value') || { s: '' }).s : ''; };
  h.push('<div class="fh">the script\'s head</div>');
  h.push('<div class="frow"><label>length</label><input id="hl" size="6" value="' + esc(val('length')) + '" placeholder="(the last frame + 1)"' + dis + '> <small>1-600 frames, given once</small></div>');
  h.push('<div class="frow"><label>folder</label><input id="hf" size="20" value="' + esc(val('folder')) + '" placeholder="MAGIC/FIRE"' + dis + '></div>');
  for (const [t, i] of heads.filter(([t]) => t.key === 'file')) {
    const v = (t.toks.find(z => z.t === 'value') || { s: '' }).s;
    h.push('<div class="frow"><label>' + esc(t.toks[0].s) + '</label><input data-file="' + i + '" size="34" value="' + esc(v) + '"' + dis + '>' + (ui.editable ? ' <button data-rm="' + i + '">remove</button>' : '') + '</div>');
  }
  if (ui.editable) h.push('<div class="frow"><input id="hn" size="34" placeholder="NAME.TIM SHEET.SPT, or NAME.RSD"> <button id="ha">add file</button> <small>files are numbered in order from 0; removing one renumbers every later file, sprite N, model N and tex=; a file that lines still use cannot be removed</small></div>');
  el.innerHTML = h.join('');
  if (!ui.editable) return;
  const $ = s => el.querySelector(s);
  $('#hl').onchange = () => ui.head('length', $('#hl').value.trim());
  $('#hf').onchange = () => ui.head('folder', $('#hf').value.trim());
  for (const inp of el.querySelectorAll('input[data-file]')) inp.onchange = () => ui.file_value(Number(inp.dataset.file), inp.value.trim());
  for (const b of el.querySelectorAll('button[data-rm]')) b.onclick = () => ui.file_remove(Number(b.dataset.rm));
  $('#ha').onclick = () => { if ($('#hn').value.trim()) ui.file_add($('#hn').value.trim()); };
}

// the section: play, base and the loop keys (`get(key)` the text written, `set(key, text|null)`), with the reader's notes
export function section_form(el, ui) {
  const h = ['<div class="fh">the effect\'s section [effect ' + esc(ui.number) + ']</div>'];
  for (const p of ui.problems || []) h.push('<div class="' + (p[1] ? 'bad' : 'note') + '">line ' + p[0] + ': ' + esc(p[2]) + '</div>');
  if (ui.loop && ui.loop.given) h.push('<div class="' + (ui.loop.on ? 'note' : 'bad') + '">' + (ui.loop.on ? 'the loop plays: the zones on the ruler' : 'the loop is off: the effect plays as a cast only') + '</div>');
  const dis = ui.editable ? '' : ' disabled';
  for (const k of SECTION_KEYS) {
    const v = ui.get(k.key);
    h.push('<div class="frow"><label>' + k.key + '</label><input data-sk="' + k.key + '" size="16" value="' + esc(v === null ? '' : v) + '" placeholder="' + esc(k.def) + '"' + (k.key === 'play' ? ' disabled' : dis) + '> <small>' +
      esc(k.note || (k.words ? k.words.join(' | ') : k.min !== undefined ? k.min + '..' + k.max : '')) + '</small></div>');
  }
  h.push('<div class="note">play = is the project\'s script name; the export writes it. Not shown in the preview: loop_hide (summons, limits) and loop_ends (KO, frog, the battle\'s end). The loop\'s places at the hand-over are approximate.</div>');
  el.innerHTML = h.join('');
  if (!ui.editable) return;
  for (const inp of el.querySelectorAll('input[data-sk]')) inp.onchange = () => ui.set(inp.dataset.sk, inp.value.trim() === '' ? null : inp.value.trim());
}
