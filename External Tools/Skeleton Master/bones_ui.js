/* Skeleton Master, the Add bones tab (browser only). The work is bones_core.js (tested under node); this file loads files,
   draws the model (on a plain 2D canvas, so it needs no internet), edits the recipe and saves. The recipe
   (bones_core newRecipe) is the only thing edited: undo and redo keep copies of it. */
(function () {
  'use strict';
  const B = window.SKELETON_MASTER_BONES, R = window.SKELETON_MASTER_RETARGET, A = window.SKELETON_MASTER, AB = window.SKELETON_MASTER_AB;
  const RI = R._internal, $ = id => document.getElementById(id), hx = A.hex;
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el[k] = v; else if (k === 'key') el.dataset.key = v; else if (k === 'class') el.className = v; else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v; else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    return el;
  }
  const box = (kind, lines) => h('div', { class: 'msg ' + kind }, [].concat(lines).map(t => h('div', {}, t)));
  function fill(id, ...kids) { const e = $(id); e.innerHTML = ''; kids.flat().forEach(k => { if (k) e.appendChild(k); }); }
  function say(id, text, kind) { const t = [].concat(text || []).filter(Boolean); fill(id, t.length ? box(kind || 'ok', t) : null); }
  const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  function readFile(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result)); r.onerror = () => rej(r.error || new Error('could not be read')); r.readAsArrayBuffer(f); }); }
  function download(name, bytes) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }

  /* ================================================================== state */
  // aa: { name, folder, bytes, sk, prefix }; anims: [{ id, name, folder, bytes, info, mult }]; parts: old bone -> { points, tris, colours }
  const st = { aa: null, abName: null, anims: [], parts: new Map(), partFiles: [], skins: [], len: 0, other: null, recipe: null, chain: 0, undo: [], redo: [], file: null, anim: 0, frame: 0, parent: 0, built: null, hold: false, nextId: 1, ghost: false, loadNo: 0 };
  const info = () => ({ prefix: st.aa ? st.aa.prefix : 'xx', weapons: st.aa ? st.aa.sk.weapons : 0, pairs: st.aa && usable() ? oldPairs() : undefined });
  // the old bones as they are, and with the recipe's new lengths
  const wasPairs = () => st.aa.sk.bones.map(b => [b.parent, b.length]), oldPairs = () => (usable() ? B.pairsOf(st.aa.sk, st.recipe) : wasPairs());
  // the bones as the files get them (bones_core planOf). The page counts the new bones as the recipe does, base + place in it, and shows the numbers of the files
  let planned = { key: null }; function planNow() { if (!usable()) return null; const key = JSON.stringify([st.recipe.bones, st.recipe.chains, st.recipe.lengths, st.aa.name, st.aa.sk.count]); if (planned.key !== key) planned = { key, plan: B.planOf(st.recipe, oldPairs()) }; return planned.plan; }
  const fileNumber = i => { const p = i >= base() ? planNow() : null; return p ? p.number[i - base()] : i; }, addedCount = () => { const p = planNow(); return p ? p.bones.length : newCount(); }, lengthCount = () => (st.recipe && st.recipe.lengths || []).length;
  const base = () => st.aa.sk.count, newCount = () => (st.recipe ? st.recipe.bones.length : 0);
  const usable = () => !!(st.aa && st.recipe && st.aa.sk.count >= 2 && st.recipe.base === st.aa.sk.count && st.recipe.check === B.checkOf(st.aa.bytes, st.aa.sk.count));
  const ready = () => st.anims.filter(a => a.info.ok);
  const stemOf = n => n.replace(/\.[^.]*$/, ''), fileLabel = a => (a.folder ? a.folder + '/' : '') + a.name;
  const allPairs = () => oldPairs().concat(st.recipe.bones.map(b => [b.parent, -b.length]));

  let sliding = null;                                        // the recipe from before a drag of the length slider
  function endSlide() {                                      // a drag ends (or any other change begins): the recipe from before it comes back
    if (sliding !== null) { st.recipe = JSON.parse(sliding); sliding = null; }
  }
  function commit(recipe, chain) {                           // a change to the recipe, undoable
    endSlide(); st.undo.push({ r: JSON.stringify(st.recipe), chain: st.chain }); if (st.undo.length > 200) st.undo.shift(); st.redo = [];
    st.recipe = recipe; if (chain !== undefined) st.chain = chain; changed();
  }
  function step(from, to) { endSlide(); if (!from.length) return; to.push({ r: JSON.stringify(st.recipe), chain: st.chain }); const x = from.pop(); st.recipe = JSON.parse(x.r); st.chain = x.chain; changed(); say('bn-chain-msg', ''); }
  function changed() {
    st.built = null; if (st.recipe) st.chain = Math.max(0, Math.min(st.chain, st.recipe.chains.length - 1));
    if (st.aa && st.recipe && st.parent >= base() + newCount()) st.parent = 0;
    inspectAll(); renderAll();
  }
  function inspectAll() { if (!st.aa) return; st.anims.forEach(a => { a.info = B.inspect(a.name, a.bytes, base(), addedCount()); }); }

  /* ================================================================== 1: files */
  let queue = Promise.resolve(); const take = list => (queue = queue.then(() => takeNow(list)).catch(e => say('bn-load-msg', 'The files could not be read: ' + (e.message || e), 'bad')));   // one load after another
  async function takeNow(list) {
    // list: [{ file, path }]
    const only = String($('bn-only').value || '').trim().toLowerCase(), good = [], bad = [], skipped = [], hasPath = list.some(x => /\//.test(x.path)); let recipes = [];
    const parsed = list.map(x => { const name = x.path.split('/').pop(), stem = stemOf(name).toLowerCase(), plain = /^[a-z]{2}$/.test(stem), four = plain || /^[a-z0-9]{2}[a-z]{2}$/.test(stem), end = stem.slice(-2); return { file: x.file, name, folder: x.path.split('/').slice(0, -1).join('/'), stem, four, two: four && !plain ? stem.slice(0, 2) : '', what: /\.bones$/i.test(name) ? 'recipe' : /\.skin$/i.test(name) ? 'skin' : /\.a\d\d$/i.test(name) ? 'pack' : !four || /\.(tex|png|skin|txt|md|ini|zip|js)$/i.test(name) ? '' : end === 'aa' ? 'aa' : end === 'ab' ? 'ab' : end === 'da' ? 'da' : end >= 'am' ? 'part' : 'texture' }; }).filter(p => !only || !p.four || p.what === 'pack' || p.what === 'recipe' || p.what === 'skin' || p.two === only);
    if (only && !/^[a-z0-9]{2}$/.test(only)) { say('bn-load-msg', '"Only the model" takes its two letters, such as rt.', 'bad'); return; }
    const aas = parsed.filter(p => p.what === 'aa'), loadNo = ++st.loadNo, kept = [], repeated = [], names = l => l.slice(0, 8).join(' ') + (l.length > 8 ? ' and ' + (l.length - 8) + ' more' : '');
    // Is this load another look of the model? Yes when a file of a name and folder already loaded comes with other bytes (not a 15 against a 60 frames/s file). Then its identical files belong to that look too.
    let another = false;
    for (const p of parsed) {
      if (another) break; if (p.what !== 'da' && p.what !== 'pack' && p.what !== 'part') continue;
      const here = p.what === 'part' ? st.partFiles.filter(x => x.name.toLowerCase() === p.name.toLowerCase() && x.folder === p.folder) : st.anims.filter(a => a.name.toLowerCase() === p.name.toLowerCase() && a.from === p.folder); if (!here.length) continue;
      try { const bytes = await readFile(p.file); if (here.some(x => sameBytes(x.bytes, bytes))) continue; if (p.what === 'part') { another = true; continue; } const inf = B.inspect(p.name, bytes, st.aa ? base() : 0, addedCount()); if (inf.records && here.some(a => B.speedOf(p.folder, inf, [a.info]).how !== 'twin')) another = true; } catch (e) { /* named when it is read below */ }
    }
    if (new Set(aas.map(p => p.two)).size > 1) { say('bn-load-msg', ['There are the skeletons of ' + new Set(aas.map(p => p.two)).size + ' models here (' + aas.slice(0, 8).map(p => p.name).join(', ') + (aas.length > 8 ? ', ..' : '') + '). Bones are added to one model at a time: write its two letters under "Only the model" and choose again.'], 'bad'); return; }
    if (aas.length > 1) { const b = await Promise.all(aas.map(p => readFile(p.file))); if (b.some(x => x.length !== b[0].length || x.some((v, i) => v !== b[0][i]))) { say('bn-load-msg', 'There are ' + aas.length + ' different skeletons named ' + aas[0].name + ' here: choose the files again with the one the game loads.', 'bad'); return; } }
    if (aas.length) {
      const p = aas[0];
      try {
        const bytes = await readFile(p.file), sk = B.readSkeleton(bytes); if (sk.count < 2) throw new Error('this model has ' + (sk.count === 1 ? 'one bone' : 'no bones') + ': bones cannot be added to it (its records are of another kind)');
        if (sk.count >= B.MOST) throw new Error('it has ' + sk.count + ' bones already, and ' + B.MOST + ' is the most a model can have');
        const again = st.aa && st.aa.name.toLowerCase() === p.name.toLowerCase() && sameBytes(st.aa.bytes, bytes), stay = again || B.hasWork(st.recipe);
        if (again) aas.forEach(q => { if (q.folder && !st.aa.folder) st.aa.folder = q.folder; else if (q.folder && q.folder !== st.aa.folder && !st.aa.also.includes(q.folder)) st.aa.also.push(q.folder); else if (another && q === aas[0] && q.folder === st.aa.folder && st.aa.load !== loadNo) { st.aa.also.push(q.folder); kept.push(q.name); } });
        else { st.aa = { name: p.name, folder: p.folder, also: aas.slice(1).map(q => q.folder), bytes, sk, prefix: stemOf(p.name).slice(0, -2), load: loadNo }; st.parts.clear(); st.partFiles = []; st.skins = []; st.parent = 0; st.len = 0; st.other = null; } st.built = null;
        if (!stay) { st.recipe = B.newRecipe(bytes); st.recipe.loops = B.DEFAULT_LOOPS.slice(); st.abName = null; st.undo = []; st.redo = []; st.chain = 0; }
        good.push(p.name + ': ' + sk.count + ' bones' + (sk.weapons ? ', ' + sk.weapons + ' weapons' : ''));
      } catch (e) { bad.push(p.name + ': ' + e.message + '.'); }
    }
    let partCount = 0, animCount = 0; const both = [];
    for (const p of parsed) {
      try {
        if (p.what === 'da' || p.what === 'pack') {
          const bytes = await readFile(p.file), inf = B.inspect(p.name, bytes, st.aa ? base() : 0, addedCount());
          if (!inf.records) { bad.push(p.name + ': ' + inf.text + '.'); continue; }
          // the same file again (one of the two without a folder, or both from one folder) takes the old one's place; anything else is kept beside it
          const named = st.anims.filter(a => a.name.toLowerCase() === p.name.toLowerCase()), old = named.find(a => sameBytes(a.bytes, bytes) && (!a.from || !p.folder || a.from === p.folder)); animCount++;
          const second = old && another && old.load !== loadNo && old.from === p.folder && !named.some(a => a.load === loadNo && a.from === p.folder && sameBytes(a.bytes, bytes));   // the same file in another look: kept for it as well
          if (old && !second) { if (old.load !== loadNo && p.folder && old.from === p.folder) repeated.push(p.name); if (!old.from && p.folder) { old.from = p.folder; old.how = ''; } old.info = inf; continue; }
          if (second) kept.push(p.name); else
          if (p.folder ? named.some(a => a.from === p.folder) : named.some(a => !a.from)) both.push([p.folder ? p.folder.split('/').pop() : '', p.name]);
          st.anims.push({ id: st.nextId++, name: p.name, folder: '', from: p.folder, bytes, info: inf, mult: 1, how: '', load: loadNo });
        } else if (p.what === 'ab') {
          if (!st.recipe) { skipped.push(p.name + ' (load the skeleton first)'); continue; }
          st.recipe.loops = B.loopsOf(AB, await readFile(p.file));
          [st.undo, st.redo].forEach(l => l.forEach(x => { const q = JSON.parse(x.r); q.loops = st.recipe.loops; x.r = JSON.stringify(q); }));   // a fact of the files, not an edit: Undo keeps it
          st.abName = p.name; st.built = null; good.push(p.name + ': the animations its scripts repeat are ' + (st.recipe.loops.map(hx).join(' ') || 'none'));
        } else if (p.what === 'part') {
          if (!st.aa) { skipped.push(p.name); continue; }
          const e = p.stem.slice(-2), n = (e.charCodeAt(0) - 97) * 26 + e.charCodeAt(1) - 97 - 12; if (n >= base() || p.two !== st.aa.prefix.toLowerCase()) continue;
          const bytes = await readFile(p.file), shape = B.readPart(bytes); if (!st.parts.has(n)) st.parts.set(n, shape); partCount++; st.built = null;
          const l = st.partFiles.filter(x => x.bone === n), old = l.find(x => sameBytes(x.bytes, bytes) && (!x.folder || !p.folder || x.folder === p.folder));
          const second = old && another && old.load !== loadNo && old.folder === p.folder && !l.some(x => x.load === loadNo && x.folder === p.folder && sameBytes(x.bytes, bytes));
          if (old && !second) { if (old.load !== loadNo && p.folder && old.folder === p.folder) repeated.push(p.name); old.folder = old.folder || p.folder; continue; }
          if (second) kept.push(p.name); else if (l.some(x => x.folder === p.folder)) both.push([p.folder ? p.folder.split('/').pop() : '', p.name]); st.partFiles.push({ bone: n, name: p.name, folder: p.folder, bytes, load: loadNo });
        } else if (p.what === 'skin') {
          if (!st.aa || (p.stem !== st.aa.prefix.toLowerCase() && p.stem !== 'model')) continue; const text = new TextDecoder().decode(await readFile(p.file)); st.skins = st.skins.filter(x => x.name !== p.name || x.folder !== p.folder).concat([{ name: p.name, folder: p.folder, text }]); good.push(p.name + ', to see what the new lengths do to it');
        } else if (p.what === 'recipe') recipes.push(p); else if (p.what === '' && !hasPath) skipped.push(p.name);
      } catch (e) { bad.push(p.name + ': ' + e.message + '.'); }
    }
    if (st.aa) inspectAll();
    sortOut();
    Array.from(new Set(both.map(x => x[0]))).forEach(f => good.push('a second, different file of the same name' + (f ? ' from a folder named ' + f : '') + ': ' + names(both.filter(x => x[0] === f).map(x => x[1])) + '. Both are kept, in folders of their own (take out the one you do not want)'));
    if (kept.length) good.push(names(kept) + ': the same in this look and in an earlier one from a folder of the same name. Each look keeps its own copy, in a folder of its own');
    if (repeated.length) bad.push('Loaded before from a folder of the same name, and not added again: ' + names(repeated) + '. If they belong to another look, choose the whole mod folder, so that each look keeps its own folder.');
    if (animCount) good.push(animCount + ' animation file' + (animCount > 1 ? 's' : '')); if (partCount) good.push(partCount + ' parts of the body, to look at');
    if (recipes.length > 1) bad.push('Open one recipe at a time.'); else if (recipes.length) await openRecipe(recipes[0].file);
    st.built = null; if (!st.file || !ready().some(a => a.id === st.file)) { const f = ready()[0]; st.file = f ? f.id : null; pickFirst(); }
    renderAll(); view.fit();
    if (skipped.length) bad.push('Not used: ' + skipped.slice(0, 10).join(', ') + (skipped.length > 10 ? ' and ' + (skipped.length - 10) + ' more' : '') + '. This tab reads a skeleton (xxaa), animations (xxda, .a00), scripts (xxab), part files (xxam ..), a skin file (.skin) and a recipe (.bones).');
    fill('bn-load-msg', good.length ? box('ok', 'Loaded: ' + good.join('; ') + '.') : null, bad.length ? box(good.length ? 'warn' : 'bad', bad.map(cap)) : null, !good.length && !bad.length && !recipes.length ? box('warn', 'Nothing here that this tab can use' + (only ? ' for the model "' + only + '"' : '') + '.') : null);
  }
  /* each file's speed, by the best evidence there is now, and its folder in the .zip: two files of one name never share one */
  const RANK = { '': 0, guess: 1, look: 2, twin: 3, folder: 4, user: 5 };
  function sortOut() {
    const l = st.anims, twins = a => l.filter(b => b !== a && b.name.toLowerCase() === a.name.toLowerCase());
    l.forEach(a => { const s = B.speedOf(a.from, a.info, twins(a).map(b => b.info)); if (RANK[s.how] >= RANK[a.how]) { a.mult = s.mult; a.how = s.how; } });
    const used = new Set(l.filter(a => a.typed).map(a => (a.folder + '/' + a.name).toLowerCase()));
    l.filter(a => !a.typed).sort((a, b) => a.mult - b.mult || a.id - b.id).forEach(a => {
      const fps = a.mult === 4 ? '60fps' : '15fps', free = f => !used.has((f + '/' + a.name).toLowerCase()), first = a.from || fps, second = a.from && twins(a).some(b => b.mult !== a.mult) ? a.from + '_' + fps : first; let f = free(first) ? first : second, k = 2;
      while (!free(f)) f = second + '_' + k++; a.folder = f; used.add((f + '/' + a.name).toLowerCase());
    });
  }
  async function openRecipe(file) {
    try {
      const r = B.readRecipe(new TextDecoder().decode(await readFile(file))), notes = r.notes; delete r.notes; if (!r.loops) r.loops = st.abName && st.recipe ? st.recipe.loops : B.DEFAULT_LOOPS.slice();
      if (st.recipe) commit(r, 0); else { st.recipe = r; st.chain = 0; }
      const c = st.aa ? B.checkRecipe(r, st.aa.bytes, info().prefix).problems : [];
      if (r.lengths.length) { st.len = r.lengths[0].bone; st.other = null; }
      say('bn-recipe-msg', [file.name + ': ' + [r.bones.length ? r.bones.length + ' new bone' + (r.bones.length > 1 ? 's' : '') : null, r.lengths.length ? r.lengths.length + ' new length' + (r.lengths.length > 1 ? 's' : '') : null].filter(Boolean).join(' and ') + ' for a skeleton of ' + r.base + '.'].concat(c, notes, st.aa ? [] : ['Now load the old skeleton and every animation file.']), c.length ? 'bad' : notes.length ? 'warn' : 'ok');
    } catch (e) { say('bn-recipe-msg', file.name + ': ' + e.message + '. The recipe before it is kept.', 'bad'); }
  }
  const fromInput = e => { const l = Array.from(e.target.files || []).map(f => ({ file: f, path: (f.webkitRelativePath || f.name).replace(/\\/g, '/') })); const done = take(l); e.target.value = ''; return done; };
  $('bn-files').onchange = fromInput; $('bn-folder').onchange = fromInput; $('bn-open').onchange = fromInput;
  const drop = $('bn-drop'), here = () => !$('tab-bones').hidden;
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); }; drop.ondragleave = () => drop.classList.remove('on');
  // a drop beside the box must not make the browser open the file and lose the work
  ['dragover', 'drop'].forEach(t => window.addEventListener(t, e => { if (!here() || e.defaultPrevented) return; e.preventDefault(); if (t === 'drop') say('bn-load-msg', 'Drop the files inside the dashed box.', 'warn'); }));
  drop.ondrop = async e => {
    e.preventDefault(); drop.classList.remove('on'); const out = [], folders = [], inside = [];
    // all taken before the first wait: the list is gone after it. A plain file is taken as it is: from a page opened from disk, Chrome refuses entry.file()
    const items = Array.from(e.dataTransfer.items || []).filter(i => i.kind === undefined || i.kind === 'file');
    if (items.length) items.forEach(i => { const en = i.webkitGetAsEntry && i.webkitGetAsEntry(); if (en && en.isDirectory) folders.push(en); else { const f = i.getAsFile && i.getAsFile(); if (f) out.push({ file: f, path: f.name }); } });
    else Array.from(e.dataTransfer.files || []).forEach(f => out.push({ file: f, path: f.name }));
    const walk = async en => {
      if (en.isFile) inside.push({ file: await new Promise((a, b) => en.file(a, b)), path: en.fullPath.replace(/^\//, '') });
      else { const rd = en.createReader(); for (;;) { const some = await new Promise((a, b) => rd.readEntries(a, b)); if (!some.length) break; for (const x of some) await walk(x); } }
    };
    try { for (const f of folders) await walk(f); }
    catch (err) { say('bn-load-msg', 'This browser does not let the page read a dropped folder' + (err && err.message ? ' (' + err.message + ')' : '') + '. Nothing was loaded: use the "Files" or the "whole folder" button above.', 'bad'); return; }
    await take(out.concat(inside));
  };
  $('bn-clear').onclick = () => { Object.assign(st, { aa: null, abName: null, anims: [], recipe: null, chain: 0, undo: [], redo: [], file: null, anim: 0, frame: 0, parent: 0, built: null, ghost: false, partFiles: [], skins: [], len: 0, other: null }); st.parts.clear(); stop(); ['bn-len-msg', 'bn-load-msg', 'bn-recipe-msg', 'bn-chain-msg', 'bn-save-msg'].forEach(i => say(i, '')); renderAll(); };

  // an xxda whose first letters are not the skeleton's: the bone count alone does not say whose it is
  const foreign = a => a.info.kind !== 'limit pack' && st.aa && stemOf(a.name).slice(0, -2).toLowerCase() !== st.aa.prefix.toLowerCase();
  function missing() {
    const L = [], r = ready(), da = r.filter(a => a.info.kind !== 'limit pack' && !foreign(a)), pk = r.filter(a => a.info.kind === 'limit pack');
    if (!newCount() && lengthCount()) {                      // new lengths alone
      if (!st.recipe.feet && !st.recipe.weapon) return L; const slow = r.some(a => a.mult === 1), fast = r.some(a => a.mult === 4), t = ' must be changed too, or ' + (st.recipe.feet && st.recipe.weapon ? 'the feet and the weapon are' : st.recipe.feet ? 'the feet are' : 'the weapon is') + ' wrong in it.';
      if (!da.length) L.push('No animations (xxda) for this skeleton are loaded: they' + t.replace(' in it', ' in them')); if (!pk.length) L.push('No limit pack (.a00) is loaded. If the model has one, it' + t); if (r.length && !fast) L.push('No 60 frames/s copy is loaded. If the mod has one, it' + t); if (r.length && !slow) L.push('No 15 frames/s file is loaded, only 60 ones. If the game plays one, it' + t);
      r.filter(foreign).forEach(a => L.push(a.name + ' has other first letters than ' + st.aa.name + ', only the same number of bones: take it out if it is another model\'s.')); return L;
    }
    if (!da.length) L.push('No animations (xxda) for this skeleton are loaded: the new bones would fly about in all of them.');
    if (!pk.length) L.push('No limit pack (.a00) is loaded. If the model has one, the new bones will fly about in it until it is converted too.');
    r.filter(foreign).forEach(a => L.push(a.name + ' has other first letters than ' + st.aa.name + ', only the same number of bones: take it out if it is another model\'s.'));
    r.filter(a => a.how === 'guess').forEach(a => L.push('The speed of ' + fileLabel(a) + ' is not known: 15 frames/s is only a guess. Set it under "Speed". (A 60 frames/s file taken for 15 moves the new bones four times too fast.)'));
    const at = m => new Map(r.filter(a => a.mult === m).map(a => [a.name.toLowerCase(), a.name])), slow = at(1), fast = at(4), alone = (x, y) => Array.from(x).filter(([k]) => !y.has(k)).map(([, v]) => v).join(', ');
    if (r.length && !slow.size) L.push('No 15 frames/s file is loaded, only 60 ones. The ones the game plays at 15 need the same bones, or the new bones will fly about in them.');
    else if (alone(fast, slow)) L.push('Only the 60 frames/s copy is loaded of: ' + alone(fast, slow) + '. The 15 frames/s file needs the same bones.');
    if (r.length && !fast.size) L.push('No 60 frames/s copy is loaded. If the mod has one (a folder such as anim_x4), it needs the same bones.');
    else if (slow.size && alone(slow, fast)) L.push('Only the 15 frames/s file is loaded of: ' + alone(slow, fast) + '. If the mod has a 60 frames/s copy, it needs the same bones.');
    if (!st.abName) L.push('No scripts (xxab) loaded: animations ' + ((st.recipe && st.recipe.loops || []).map(hx).join(' ') || 'none') + ' are taken as the ones that repeat. It matters little: every animation begins and ends at rest anyway.');
    return L;
  }
  function renderFiles() {
    const t = $('bn-list').tBodies[0]; t.innerHTML = '';
    if (st.aa) t.appendChild(h('tr', {}, h('td', { class: 'mono' }, st.aa.name), h('td', {}, 'skeleton'), h('td', {}, st.aa.sk.count + ' bones'), h('td', {}), h('td', {}, st.aa.folder || '(top)'), h('td', {})));
    const others = st.anims.filter(a => st.aa && !a.info.ok && !a.info.already && a.from), shown = st.anims.filter(a => !others.includes(a));
    shown.forEach(a => t.appendChild(h('tr', {},
      h('td', { class: 'mono' }, a.name), h('td', {}, a.info.kind), h('td', {}, h('span', { class: 'tag' + (st.aa ? (a.info.ok ? ' body' : ' bad') : '') }, st.aa ? a.info.text : 'waits for the skeleton')),
      h('td', {}, h('select', { title: 'So that the bones move at the same speed in both', onchange: e => { if (e.target.value) { a.mult = +e.target.value; a.how = 'user'; } sortOut(); st.built = null; renderAll(); } }, a.how === 'guess' ? h('option', { value: '', selected: true }, 'not known: choose') : null, h('option', { value: '1', selected: a.how !== 'guess' && a.mult === 1 }, '15 frames/s'), h('option', { value: '4', selected: a.how !== 'guess' && a.mult === 4 }, '60 frames/s'))),
      h('td', {}, h('input', { type: 'text', size: '14', value: a.folder, title: 'Its folder in the .zip', onchange: e => { a.folder = B.cleanFolder(e.target.value) || (a.mult === 4 ? '60fps' : '15fps'); a.typed = true; sortOut(); st.built = null; renderAll(); } })),
      h('td', {}, h('button', { onclick: () => { st.anims = st.anims.filter(b => b !== a); if (st.file === a.id) { const f = ready()[0]; st.file = f ? f.id : null; pickFirst(); } st.built = null; renderAll(); } }, 'Take out')))));
    say('bn-files-msg', [others.length ? others.length + ' animation file' + (others.length > 1 ? 's' : '') + ' for other skeletons left out: ' + others.slice(0, 6).map(a => a.name).join(', ') + (others.length > 6 ? ', ..' : '') + '.' : null].concat(st.aa && st.anims.length ? missing() : []), 'warn');
    $('bn-loops').value = st.recipe && st.recipe.loops ? st.recipe.loops.map(hx).join(' ') : '';
  }
  $('bn-loops').onchange = e => {
    if (!st.recipe) return; const w = String(e.target.value).trim().split(/[\s,]+/).filter(Boolean);
    if (!w.every(x => /^[0-9a-f]{1,2}$/i.test(x))) { say('bn-load-msg', '"Animations that repeat" takes numbers in hex, such as 00 01 0c.', 'bad'); renderFiles(); return; }
    const r = B.clone(st.recipe); r.loops = Array.from(new Set(w.map(x => parseInt(x, 16)))).sort((a, b) => a - b); commit(r);
  };

  /* ================================================================== the animation shown */
  const cache = new Map();
  function parsedOf(a, i) { const k = a.id + ':' + i; let c = cache.get(k); if (!c || c.rec !== a.info.records[i]) { let fr = null; try { fr = B.readFrames(a.info.records[i]); } catch (e) { /* shown as no frames */ } c = { rec: a.info.records[i], fr }; if (cache.size > 40) cache.clear(); cache.set(k, c); } return c.fr; }
  const isBody = (a, i) => { const r = a.info.records[i]; return !!r && (r[0] | r[1] << 8) === base() + 1 && (r[8] > 10 || r[9] || r[10]); };
  const bodiesOf = a => a.info.records.map((r, i) => i).filter(i => isBody(a, i));
  const fileNow = () => ready().find(a => a.id === st.file) || null;
  function pickFirst() { const a = fileNow(), l = a ? bodiesOf(a) : []; st.anim = l.length ? l[0] : 0; st.frame = 0; }
  function shown() {                                         // -> { fr, frames: with the body moved, angles: the new bones' in each frame | null, weapon: its frames before and after | null } or null
    const a = st.aa && fileNow(); if (!a || !isBody(a, st.anim)) return null;
    const fr = parsedOf(a, st.anim); if (!fr) return null; const loop = a.info.kind !== 'limit pack' && (st.recipe && st.recipe.loops || []).includes(st.anim);
    if (!usable() || !(newCount() || lengthCount())) return { fr, frames: fr.frames, angles: null, loop, weapon: null };
    const key = a.id + ':' + st.anim + ':' + a.mult + ':' + st.hold + ':' + JSON.stringify(st.recipe);
    if (!shown.c || shown.c.key !== key || shown.c.fr !== fr) {
      const q = st.recipe, r = st.hold ? Object.assign({}, q, { chains: q.chains.map(c => Object.assign({}, c, { strength: 0 })) }) : q, was = wasPairs(), now = oldPairs(), up = lengthCount() && q.feet ? B.liftOf(fr.frames, was, now, q.feet, q.stand) : null, frames = up ? B.lifted(fr.frames, up) : fr.frames; let weapon = null;
      if (lengthCount() && q.weapon) { const off = a.info.kind === 'limit pack' ? 8 : B.weaponOffset(st.aa.sk), x = off && a.info.records[st.anim + off], w = x && x[0] === 1 && parsedOf(a, st.anim + off); if (w) { const by = B.carryOf(w.frames, fr.frames, up || fr.frames.map(() => 0), was, now, q.weapon, q.feet, a.mult).by; weapon = w.frames.map((f, i) => ({ ang: f.ang, was: f.pos, pos: f.pos.map((v, j) => v + by[i][j]) })); } }
      shown.c = { key, fr, frames, loop, weapon, angles: newCount() ? B.moved(Object.assign({}, fr, { frames }), now, r, a.mult, loop) : null };
    }
    return shown.c;
  }
  function poseNow() {                                       // world [turning, end] and start of every bone, old and new
    const s = shown(); if (!s) return null; const f = Math.min(st.frame, s.fr.game - 1), old = s.frames[f], pairs = s.angles ? allPairs() : oldPairs();
    const w = B.poseBones(pairs, { pos: old.pos, ang: s.angles ? old.ang.concat(s.angles[f]) : old.ang }, null);
    return w.map((b, i) => ({ rot: b[0], end: b[1], start: pairs[i][0] < 0 ? old.pos : w[pairs[i][0]][1] }));
  }
  function reference() {                                     // the pose "right / back / up" are read in: the first animation's first frame
    const l = ready(), a = l.find(x => x.info.kind !== 'limit pack' && x.mult === 1) || l.find(x => x.info.kind !== 'limit pack') || l[0]; if (!a) return null;
    for (const i of bodiesOf(a)) { const fr = parsedOf(a, i); if (fr) return fr.frames[0]; } return null;
  }
  function namedDirections(parent) {
    const fr = reference(); if (!fr) throw new Error('Load the model\'s animations (xxda) first: they say how it stands.');
    const n = base(), rest = [].concat.apply([], st.recipe.bones.map(b => b.turn));
    return B.directions(allPairs(), { pos: fr.pos, ang: fr.ang.slice(0, 3 * n + 3).concat(rest) }, parent, $('bn-axes').value, Number($('bn-front').value) || 0);
  }

  /* ================================================================== the 3D view, on a 2D canvas */
  const COL = { old: '#6f7a8a', joint: '#9aa4b2', fresh: '#ff5a5a', chosen: '#ffb347', parent: '#5ab0ff', ghost: '#ffe066', length: '#c58bff', weapon: '#5fd6c0' };
  const view = { yaw: 0.5, pitch: 0.18, dist: 2600, at: [0, -450, 0], follow: [0, 0, 0], home: [0, 0, 0], hover: null, pts: [], drag: null, pending: false };
  const canvas = h('canvas', {}), capEl = h('div', { class: 'cap' }), overEl = h('div', { class: 'over' }), tipEl = h('div', { class: 'tip' }); tipEl.hidden = true;
  $('bn-view').append(canvas, capEl, overEl, tipEl);
  // the picture goes along with the model's steps (follow), so it does not walk out of it
  view.turn = p => { const x = p[0] - view.at[0] - view.follow[0], y = p[1] - view.at[1], z = p[2] - view.at[2] - view.follow[2], c = Math.cos(view.yaw), s = Math.sin(view.yaw), a = Math.cos(view.pitch), b = Math.sin(view.pitch), zz = s * x + c * z; return [c * x - s * z, a * y + b * zz, a * zz - b * y]; };
  view.back = v => { const c = Math.cos(view.yaw), s = Math.sin(view.yaw), a = Math.cos(view.pitch), b = Math.sin(view.pitch), y = a * v[1] - b * v[2], zz = b * v[1] + a * v[2]; return [c * v[0] + s * zz + view.at[0] + view.follow[0], y + view.at[1], c * zz - s * v[0] + view.at[2] + view.follow[2]]; };
  const spot = () => { const s = shown(); return s ? s.fr.frames[Math.min(st.frame, s.fr.game - 1)].pos : [0, 0, 0]; };
  view.size = () => ({ w: $('bn-view').clientWidth || 400, ht: $('bn-view').clientHeight || 340 });
  view.flat = p => { const v = view.turn(p), { w, ht } = view.size(), d = v[2] + view.dist; if (d < 20) return null; const k = 1.3 * ht / d; return [w / 2 + v[0] * k, ht / 2 + v[1] * k, v[2], k]; };
  // a part's points, stretched when the recipe says so
  const longer = n => { const l = (st.recipe && usable() && st.recipe.lengths || []).find(x => x.bone === n); return l || null; }, shape = (q, n) => { const l = st.recipe && st.recipe.stretch && longer(n); if (!l) return q.points; const k = l.to / l.from; return q.points.map(v => [v[0], v[1], v[2] * k]); };
  view.fit = () => {
    const p = poseNow(); if (!p) return; view.home = spot(); view.follow = [0, 0, 0]; const lo = [1e9, 1e9, 1e9], hi = [-1e9, 0, -1e9], put = v => v.forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); });
    p.forEach(b => put(b.end)); st.parts.forEach((q, n) => shape(q, n).forEach(v => put(RI.app(p[n].rot, v).map((x, i) => x + p[n].start[i]))));
    view.at = lo.map((v, i) => (v + hi[i]) / 2); const { w, ht } = view.size(); view.dist = Math.max(300, Math.max(hi[1] - lo[1], Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) * ht / w) * 1.3 * 1.25); view.draw();
  };
  view.draw = () => { if (view.pending) return; view.pending = true; requestAnimationFrame(() => { view.pending = false; view.paint(); }); };
  view.paint = () => {
    if ($('tab-bones').hidden) return; const g = canvas.getContext('2d'), { w, ht } = view.size(), ratio = window.devicePixelRatio || 1; view.pts = [];
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(ht * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(ht * ratio); canvas.style.width = w + 'px'; canvas.style.height = ht + 'px'; }
    const p = poseNow(); overEl.textContent = p ? '' : !st.aa ? 'Load a model to see it here.' : ready().length ? 'This number holds no animation of the body.' : 'Load the model\'s animations (xxda) to see it stand.'; overEl.hidden = !!p;
    if (p) { const q = spot(); view.follow = [q[0] - view.home[0], 0, q[2] - view.home[2]]; }
    if (p) view.pts = p.map(b => ({ a: view.flat(b.start), b: view.flat(b.end) }));
    if (!g || !g.beginPath) return;                          // no drawing surface (the tests)
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.fillStyle = '#101216'; g.fillRect(0, 0, w, ht); if (!p) return; g.lineCap = 'round';
    const line = (a, b, c, t) => { if (!a || !b) return; g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    const dotAt = (a, r, c) => { if (!a) return; g.fillStyle = c; g.beginPath(); g.arc(a[0], a[1], r, 0, 7); g.fill(); };
    for (let i = -5; i <= 5; i++) { line(view.flat([i * 200, 0, -1000]), view.flat([i * 200, 0, 1000]), '#23272f', 1); line(view.flat([-1000, 0, i * 200]), view.flat([1000, 0, i * 200]), '#23272f', 1); }
    if ($('bn-body').checked && st.parts.size) {
      const tris = [];
      st.parts.forEach((q, n) => {
        const b = p[n]; if (!b) return; const T = b.rot, S = b.start, ws = shape(q, n).map(v => [0, 1, 2].map(i => T[i][0] * v[0] + T[i][1] * v[1] + T[i][2] * v[2] + S[i])), fl = ws.map(view.flat);
        q.tris.forEach(t => { const a = fl[t[0]], c = fl[t[1]], d = fl[t[2]]; if (!a || !c || !d) return; const x = ws[t[0]], y = ws[t[1]], z = ws[t[2]], nr = RI.norm(RI.cross([y[0] - x[0], y[1] - x[1], y[2] - x[2]], [z[0] - x[0], z[1] - x[1], z[2] - x[2]])); tris.push([a[2] + c[2] + d[2], a, c, d, Math.round(62 + 60 * Math.abs(nr[1] * 0.5 + nr[2] * 0.7 + nr[0] * 0.3))]); });
      });
      tris.sort((a, b) => b[0] - a[0]); g.lineWidth = 1; tris.forEach(([, a, c, d, v]) => { g.fillStyle = g.strokeStyle = 'rgb(' + v + ',' + v + ',' + (v + 8) + ')'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.fill(); g.stroke(); });
    }
    const n0 = base(), ch = st.recipe && st.recipe.chains[st.chain], all = $('bn-numbers').checked;
    view.pts.forEach((o, i) => { const fresh = i >= n0, c = fresh ? (ch && i - n0 >= ch.first && i - n0 <= ch.last ? COL.chosen : COL.fresh) : longer(i) ? COL.length : COL.old; line(o.a, o.b, i === st.parent && !fresh ? COL.parent : c, fresh ? 5 : i === view.hover || i === st.parent || longer(i) ? 4 : 2); });
    const wp = shown().weapon; if (wp) { const q = wp[Math.min(st.frame, wp.length - 1)], T = R.fromAngles(q.ang[0], q.ang[1], q.ang[2]), a = view.flat(q.pos); line(a, view.flat(RI.app(T, [0, 0, -250]).map((v, i) => v + q.pos[i])), COL.weapon, 3); dotAt(a, 5, COL.weapon); }
    view.pts.forEach((o, i) => { const fresh = i >= n0; dotAt(o.b, fresh ? 5 : i === st.parent || i === view.hover ? 5 : 2.5, i === st.parent ? COL.parent : fresh ? COL.fresh : COL.joint); });
    const ghost = st.ghost && ghostJoints(); if (ghost) { g.setLineDash([6, 5]); ghost.forEach((q, i) => { if (i) line(view.flat(ghost[i - 1]), view.flat(q), COL.ghost, 2); }); g.setLineDash([]); }
    try { const D = namedDirections(st.parent), b = p[st.parent], from = view.flat(b.end); [['right', D.right], ['back', D.back], ['up', D.up]].forEach(([t, d]) => { const e = view.flat(RI.app(b.rot, d.map(v => v * 110)).map((v, i) => v + b.end[i])); line(from, e, '#7be07b', 1.5); if (e) { g.fillStyle = '#7be07b'; g.font = '11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(t, e[0], e[1] - 3); } }); } catch (e) { /* no pose to read them in yet */ }
    g.font = 'bold 12px system-ui, sans-serif'; g.textAlign = 'left';
    view.pts.forEach((o, i) => { if (!o.b || !o.a || !(all || i >= n0 || i === view.hover || i === st.parent)) return; const x = (o.a[0] + o.b[0]) / 2 + 6, y = (o.a[1] + o.b[1]) / 2 - 4; g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x - 2, y - 11, String(fileNumber(i)).length * 8 + 3, 14); g.fillStyle = i >= n0 ? '#ffd0d0' : '#ffffff'; g.fillText(String(fileNumber(i)), x, y); });
  };
  function ghostJoints() {                                   // the chain the form describes, before it is added, in the pose shown
    try { const p = poseNow(), f = form(), bones = B.chainBones(f, namedDirections(f.parent)), b = p[f.parent]; return [b.end].concat(B.jointsFromBones(bones).map(j => RI.app(b.rot, j).map((v, i) => v + b.end[i]))); } catch (e) { return null; }
  }
  view.pick = (x, y, joints) => {                            // the bone (or, joints: the new bone whose end is) under the pointer
    let best = null, d = joints ? 11 : 10; const n0 = st.aa ? base() : 0;
    view.pts.forEach((o, i) => {
      if (!o.a || !o.b || (joints && i < n0)) return; let q;
      if (joints) q = Math.hypot(x - o.b[0], y - o.b[1]); else { const vx = o.b[0] - o.a[0], vy = o.b[1] - o.a[1], l = vx * vx + vy * vy, t = l ? Math.max(0, Math.min(1, ((x - o.a[0]) * vx + (y - o.a[1]) * vy) / l)) : 0; q = Math.hypot(x - o.a[0] - t * vx, y - o.a[1] - t * vy); }
      if (q < d) { d = q; best = i; }
    }); return best;
  };
  const where = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function dragJoint(k, x, y) {                              // the end of new bone k goes to the pointer, at its own depth
    const r = B.clone(st.recipe), c = r.chains.find(q => k >= q.first && k <= q.last), p = poseNow(), P = p[r.bones[c.first].parent], { w, ht } = view.size(), z = view.drag.depth, kk = (z + view.dist) / (1.3 * ht);
    const to = view.back([(x - w / 2) * kk, (y - ht / 2) * kk, z]), list = r.bones.slice(c.first, c.last + 1), js = B.jointsFromBones(list); js[k - c.first] = RI.app(RI.tr(P.rot), to.map((v, i) => v - P.end[i]));
    B.bonesFromJoints(js).forEach((b, i) => Object.assign(r.bones[c.first + i], b)); st.recipe = r;
  }
  canvas.addEventListener('pointerdown', e => {
    const [x, y] = where(e), j = usable() && $('bn-drag').checked && e.button === 0 && !e.shiftKey ? view.pick(x, y, true) : null; canvas.setPointerCapture(e.pointerId);
    view.drag = { x, y, moved: false, pan: e.button === 2 || e.button === 1 || e.shiftKey, joint: j === null ? null : j - base(), before: JSON.stringify(st.recipe), depth: j === null ? 0 : view.pts[j].b[2] };
  });
  canvas.addEventListener('pointermove', e => {
    const [x, y] = where(e), d = view.drag;
    if (!d) { const b = view.pick(x, y); if (b !== view.hover) { view.hover = b; tipEl.textContent = b === null ? '' : boneText(b); tipEl.hidden = b === null; view.draw(); } return; }
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 4) return; d.moved = true;
    if (d.joint !== null) {
      if (!st.hold) { st.hold = true; const p = poseNow(), o = p && view.flat(p[base() + d.joint].end); if (o) d.depth = o[2]; stop(); }   // shaped at rest: the movement would shift it under the hand
      dragJoint(d.joint, x, y);
    } else if (d.pan) { const k = view.dist / (1.3 * view.size().ht), a = view.back([0, 0, 0]), b = view.back([-(x - d.x) * k, -(y - d.y) * k, 0]); view.at = view.at.map((v, i) => v + b[i] - a[i]); d.x = x; d.y = y; }
    else { view.yaw += (x - d.x) * 0.01; view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch + (y - d.y) * 0.01)); d.x = x; d.y = y; }
    view.draw();
  });
  canvas.addEventListener('pointerup', e => {
    const d = view.drag; view.drag = null; if (!d) return; const [x, y] = where(e);
    if (d.joint !== null && d.moved) { const now = st.recipe; st.hold = false; st.recipe = JSON.parse(d.before); commit(now, now.chains.findIndex(c => d.joint >= c.first && d.joint <= c.last)); say('bn-chain-msg', 'Moved the end of ' + now.bones[d.joint].name + '. Undo takes it back.'); return; }
    if (!d.moved && !d.pan) { const b = view.pick(x, y); if (b !== null && st.aa) setParent(b); }
  });
  canvas.addEventListener('pointercancel', () => { const d = view.drag; view.drag = null; st.hold = false; if (d && d.joint !== null) { st.recipe = JSON.parse(d.before); renderAll(); } });
  canvas.addEventListener('pointerleave', () => { if (!view.drag && view.hover !== null) { view.hover = null; tipEl.hidden = true; view.draw(); } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); view.dist = Math.max(120, Math.min(20000, view.dist * Math.exp(e.deltaY * 0.001))); view.draw(); }, { passive: false });
  if (window.ResizeObserver) new ResizeObserver(() => view.draw()).observe($('bn-view')); else window.addEventListener('resize', () => view.draw());
  window.addEventListener('sm-tab', () => { if ($('tab-bones').hidden) stop(); else view.draw(); });
  [['bn-v-front', 0], ['bn-v-right', 1], ['bn-v-back', 2], ['bn-v-left', 3]].forEach(([id, n]) => { $(id).onclick = () => { let f = 0; const fr = reference(); if (fr && st.aa) { const d = B.frontOf(st.aa.sk.bones.map(b => [b.parent, b.length]), fr).dir; f = Math.atan2(-d[0], -d[2]); } view.yaw = f + n * Math.PI / 2; view.pitch = 0.12; view.fit(); }; });
  ['bn-body', 'bn-numbers', 'bn-drag'].forEach(id => { $(id).onchange = () => view.draw(); });

  function boneText(i) {
    const n0 = base(), n = fileNumber(i), nm = B.partName(info().prefix, n);
    if (i < n0) { const b = st.aa.sk.bones[i], l = longer(i); return 'bone ' + i + (b.parent < 0 ? (i ? ', from the root' : ', the first') : ', from ' + b.parent) + ', ' + Math.round(Math.abs(b.length)) + ' long' + (l ? ', now ' + l.to : '') + (b.part ? ', part ' + nm : ', no part'); }
    const b = st.recipe.bones[i - n0]; return 'NEW bone ' + n + ', ' + b.name + ', from ' + fileNumber(b.parent) + ', ' + b.length + ' long' + (b.part ? ', part ' + nm : ', no part');
  }
  function setParent(b) { st.parent = b; if (st.aa && b < base()) { st.len = b; st.other = null; renderLengths(); } $('bn-parent').value = String(b); if (st.aa && b >= base()) { const k = b - base(), c = st.recipe.chains.findIndex(q => k >= q.first && k <= q.last); if (c !== st.chain) { st.chain = c; renderChains(); } } say('bn-pick-msg', 'Hang from ' + boneText(b) + '.'); st.ghost = true; view.draw(); }

  /* the time line */
  let timer = null; function stop() { if (timer) clearTimeout(timer); timer = null; $('bn-play').textContent = 'Play'; }
  function tick() { const s = shown(), a = fileNow(); if (!s || !a || $('tab-bones').hidden) { stop(); return; } st.frame = (st.frame + 1) % s.fr.game; frameText(); view.draw(); timer = setTimeout(tick, 1000 / (15 * a.mult * Number($('bn-speed').value))); }
  $('bn-play').onclick = () => { if (timer) { stop(); return; } if (!shown()) return; $('bn-play').textContent = 'Stop'; tick(); };
  $('bn-scrub').oninput = e => { stop(); st.frame = +e.target.value; frameText(); view.draw(); };
  $('bn-file').onchange = e => { st.file = +e.target.value; const a = fileNow(); if (!a || !isBody(a, st.anim)) pickFirst(); st.frame = 0; renderShown(); };
  $('bn-anim').onchange = e => { st.anim = +e.target.value; st.frame = 0; renderShown(); };
  $('bn-prev').onclick = () => skip(-1); $('bn-next').onclick = () => skip(1);
  function skip(d) { const a = fileNow(); if (!a) return; const l = bodiesOf(a); if (!l.length) return; st.anim = l[(l.indexOf(st.anim) + d + l.length) % l.length]; st.frame = 0; renderShown(); }
  function frameText() { const s = shown(), n = s ? s.fr.game : 0; $('bn-scrub').value = String(Math.min(st.frame, Math.max(0, n - 1))); $('bn-frame').textContent = n ? (Math.min(st.frame, n - 1) + 1) + ' / ' + n : '0 / 0'; }
  function renderShown() {
    const f = $('bn-file'), s = $('bn-anim'), l = st.aa ? ready() : [], a = st.aa && fileNow(); f.innerHTML = ''; s.innerHTML = '';
    l.forEach(x => f.appendChild(h('option', { value: String(x.id), selected: x.id === st.file }, fileLabel(x))));
    if (a) bodiesOf(a).forEach(i => s.appendChild(h('option', { value: String(i), selected: i === st.anim }, hx(i) + (a.info.kind !== 'limit pack' && (st.recipe && st.recipe.loops || []).includes(i) ? ' (repeats)' : ''))));
    const w = shown(); if (w && st.frame >= w.fr.game) st.frame = 0; $('bn-scrub').max = String(w ? w.fr.game - 1 : 0); frameText();
    let t = ''; if (w && w.angles && st.recipe) { const m = B.largestTurn(w.angles, st.recipe); t = m.deg > 1 ? 'Largest turn of a new bone here: ' + m.deg.toFixed(0) + ' degrees in one frame (bone ' + fileNumber(m.bone) + ', frame ' + (m.frame + 1) + ').' : w.angles.some(x => x.some((v, i) => v !== w.angles[0][i])) ? 'The new bones move softly here: under 1 degree a frame.' : 'The new bones do not move by themselves here: they ride with the bone they hang from.'; }
    capEl.textContent = a ? a.name + ' ' + hx(st.anim) : ''; $('bn-shown').textContent = t; view.draw();
  }

  /* ================================================================== 2: the chain form */
  const numbers = (id, what, count) => { const w = String($(id).value || '').trim().replace(/,/g, ' ').split(/\s+/).filter(Boolean).map(Number); if (!w.length || w.some(v => !isFinite(v)) || (count && w.length !== count)) throw new Error(what + ' takes ' + (count === 1 ? 'one number' : count ? count + ' numbers' : 'one number, or one for each bone') + (count === 3 ? ', such as 0 0 0' : '') + '.'); return w; };
  function form() {
    return { parent: +$('bn-parent').value || 0, count: numbers('bn-count', '"How many bones"', 1)[0], offset: numbers('bn-offset', '"Start"', 3), reach: $('bn-reach').value, lengths: numbers('bn-length', '"Length"'), dir: numbers('bn-dir', '"Direction"', 3),
      bendUp: numbers('bn-bend-up', '"Bend up"', 1)[0], bendBack: numbers('bn-bend-back', '"Bend back"', 1)[0], parts: $('bn-parts').checked, name: String($('bn-name').value || '').trim() || 'bone', strength: +$('bn-start-move').value };
  }
  const refusedText = l => (l.length ? ['No part of its own for ' + l.length + ' bone' + (l.length > 1 ? 's' : '') + ': ' + l[0] + '. Such a bone works without a part; its "Part" box is off.'] : []);
  function needModel() { endSlide(); if (!usable()) throw new Error(!st.aa ? 'Load the model first (step 1).' : 'The recipe is not for this skeleton: open the right one, or press "Start again" and load the files anew.'); }
  $('bn-add').onclick = () => {
    try { needModel(); const f = form(); if (!/^\w+$/.test(f.name)) throw new Error('The name may hold letters, digits and _ only.'); const x = B.addChain(st.recipe, f.parent, B.chainBones(f, namedDirections(f.parent)), f, info()); st.ghost = false; commit(x.recipe, x.chain); const c = x.recipe.chains[x.chain], n0 = base();
      say('bn-chain-msg', ['Added bone' + (c.last > c.first ? 's ' + fileNumber(n0 + c.first) + ' to ' : ' ') + fileNumber(n0 + c.last) + ', hanging from bone ' + fileNumber(f.parent) + '.'].concat(refusedText(x.refused)), x.refused.length ? 'warn' : 'ok'); } catch (e) { say('bn-chain-msg', cap(e.message), 'bad'); }
  };
  $('bn-replace').onclick = () => {
    try { needModel(); const c = st.recipe.chains[st.chain]; if (!c) throw new Error('There is no chain to change yet: add one first.'); const f = form(), p = st.recipe.bones[c.first].parent; if (f.parent >= base() + c.first && f.parent <= base() + c.last) f.parent = p; if (f.parent >= base() + c.first) throw new Error('A chain cannot hang from a bone that comes after it.');
      const bones = B.chainBones(f, namedDirections(f.parent)), x = B.replaceChain(st.recipe, st.chain, bones, info()), n = x.recipe.chains[st.chain]; x.recipe.bones[n.first].parent = f.parent; B.fixParts(x.recipe, info(), x.refused); st.ghost = false; commit(x.recipe);
      say('bn-chain-msg', ['The chain has its new shape.' + (x.gone.length ? ' Gone: ' + x.gone.join(', ') + '.' : '')].concat(refusedText(x.refused)), x.refused.length ? 'warn' : 'ok'); } catch (e) { say('bn-chain-msg', cap(e.message), 'bad'); }
  };
  const showGhost = () => { st.ghost = true; view.draw(); };
  ['bn-count', 'bn-offset', 'bn-reach', 'bn-length', 'bn-bend-up', 'bn-bend-back', 'bn-axes', 'bn-front'].forEach(id => { $(id).oninput = $(id).onchange = showGhost; });
  $('bn-dir').oninput = $('bn-dir').onchange = () => { $('bn-way').value = ''; showGhost(); }; $('bn-way').onchange = e => { if (e.target.value) $('bn-dir').value = e.target.value; showGhost(); };
  $('bn-parent').onchange = e => setParent(+e.target.value);
  $('bn-undo').onclick = () => step(st.undo, st.redo); $('bn-redo').onclick = () => step(st.redo, st.undo);

  function renderForm() {
    const s = $('bn-parent'); s.innerHTML = ''; if (st.aa) for (let i = 0; i < base() + (usable() ? newCount() : 0); i++) s.appendChild(h('option', { value: String(i), selected: i === st.parent }, boneText(i)));
    const ok = usable(); $('bn-add').disabled = !ok; $('bn-replace').disabled = !ok || !st.recipe.chains.length; $('bn-undo').disabled = !st.undo.length; $('bn-redo').disabled = !st.redo.length;
    const fr = st.aa && reference(); $('bn-front-note').textContent = fr ? (B.frontOf(st.aa.sk.bones.map(b => [b.parent, b.length]), fr).sure ? 'The front was found from the toes.' : 'The toes do not tell the front: look at the green arrows, and correct it here if they are wrong.') : '';
  }

  /* ================================================================== 3: the new bones */
  function setBone(i, change) { const r = B.clone(st.recipe), refused = []; Object.assign(r.bones[i], change); B.fixParts(r, info(), refused); commit(r); if (refused.length) say('bn-chain-msg', refusedText(refused), 'warn'); }
  // which numbers of new bones may have parts, as text: "47 to 49, 67 to 99"
  function partNumbers() { const i = info(), out = []; let from = null; for (let n = base(); n <= B.MOST; n++) { const ok = n < B.MOST && !B.partClash(i.prefix, n, i.weapons); if (ok && from === null) from = n; if (!ok && from !== null) { out.push(from === n - 1 ? String(from) : from + ' to ' + (n - 1)); from = null; } } return out.join(', ') || 'none'; }
  function kimeraText(ci) {
    const p = planNow(), c = p && p.chains[ci], q = st.recipe.chains[ci]; if (!c) return ''; const lost = !p.right[p.number[q.first]];
    if (!q.kimera) return lost ? 'Off: Kimera 0.96/0.97 (and KimeraCS without our patch) draws this chain in the wrong place.' : 'Not needed here: the bone it hangs from is still open at the end of the list, so Kimera 0.96/0.97 finds it.';
    if (c.open) return 'Costs nothing: the bone it hangs from is still open at the end of the list.';
    if (c.straight) return 'Costs no extra bone. The first bone runs from the root straight to where it ends, and moves with bone ' + st.recipe.bones[q.first].parent + '; by itself it stays still. Its turns are rounded: the check says how far off a bone can be.';
    return 'Costs ' + c.extra + ' extra bone' + (c.extra > 1 ? 's' : '') + ' without a part, ' + (c.extra > 1 ? 'copies of the bones' : 'a copy of the bone') + ' it hangs from. Nothing is rounded.';
  }
  function numCell(i, get, set, what, low, high) { return h('input', { type: 'number', value: String(get), onchange: e => { const v = Number(e.target.value); if (e.target.value === '' || !isFinite(v) || v < low || v > high) { say('bn-chain-msg', what + ' must be from ' + low + ' to ' + high + '.', 'bad'); renderChains(); return; } set(v); } }); }
  function renderChains() {
    const root = $('bn-chains'); root.innerHTML = ''; if (!st.recipe || !st.recipe.bones.length) { root.appendChild(h('p', { class: 'help' }, 'None yet.')); return; }
    const r = st.recipe, n0 = r.base, pre = info().prefix;
    if (usable()) root.appendChild(h('p', { class: 'help' }, addedCount() + ' new bone' + (addedCount() > 1 ? 's' : '') + ' in the files. New bones that may have a part of their own, by number: ' + partNumbers() + '.'));
    r.chains.forEach((c, ci) => {
      const names = r.bones.slice(c.first, c.last + 1), on = ci === st.chain, strength = h('span', { class: 'mono' }, c.strength + '%'), move = v => { const q = B.clone(st.recipe); q.chains[ci].strength = v; commit(q, ci); };
      const slider = h('input', { type: 'range', min: '0', max: String(B.STRENGTH_MAX), step: '10', value: String(c.strength), 'aria-label': 'movement strength', onchange: e => move(+e.target.value), oninput: e => { strength.textContent = e.target.value + '%'; } });
      root.appendChild(h('div', { class: 'bn-chain' + (on ? ' on' : '') },
        h('div', { class: 'row' }, h('button', { class: on ? 'primary' : '', onclick: () => { st.chain = ci; renderChains(); view.draw(); } }, (on ? 'Chosen: ' : 'Choose ') + names[0].name + (names.length > 1 ? ' to ' + names[names.length - 1].name : '')), h('span', { class: 'help' }, 'bones ' + fileNumber(n0 + c.first) + (c.last > c.first ? '-' + fileNumber(n0 + c.last) : '') + ', from bone ' + fileNumber(names[0].parent)),
          h('button', { onclick: () => mirror(ci), title: 'A copy of this chain on the other side of the bone it hangs from' }, 'Copy to the other side'), h('button', { onclick: () => remove(c.first) }, 'Remove the chain')),
        h('div', { class: 'row seg' }, h('span', { class: 'help' }, 'Movement'), [[0, 'Still'], [B.GENTLE, 'Gentle'], [B.STRONG, 'Strong']].map(([v, t]) => h('button', { class: c.strength === v ? 'on' : '', onclick: () => move(v) }, t)), slider, strength),
        h('div', { class: 'row' }, h('label', {}, h('input', { type: 'checkbox', checked: !!c.kimera, onchange: e => { try { needModel(); const x = B.setKimera(st.recipe, ci, e.target.checked, info()); commit(x.recipe, ci); say('bn-chain-msg', refusedText(x.refused), 'warn'); } catch (err) { say('bn-chain-msg', cap(err.message), 'bad'); renderChains(); } } }), ' Works in Kimera 0.96/0.97'), h('span', { class: 'help' }, kimeraText(ci) + (c.kimera && !(planNow() && planNow().chains[ci].open) ? ' If you change the movement in Kimera later, the chain does not go along.' : ''))),
        h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['No.', 'Name', 'From', 'Length', 'Turn x', 'Turn y', 'Turn z', 'Part', 'Part file', ''].map(t => h('th', {}, t)))), h('tbody', {}, names.map((b, k) => {
          const i = c.first + k, n = fileNumber(n0 + i), clash = B.partClash(pre, n, info().weapons), turn = a => numCell(i, b.turn[a], v => { const t = b.turn.slice(); t[a] = B.snapTurn(v); setBone(i, { turn: t }); }, 'A turn', -4096, 4096);
          return h('tr', {}, h('td', { class: 'mono' }, n), h('td', {}, h('input', { type: 'text', size: '6', value: b.name, onchange: e => { const v = String(e.target.value).trim(); if (!/^\w+$/.test(v) || r.bones.some((x, j) => j !== i && x.name === v)) { say('bn-chain-msg', 'A name holds letters, digits and _ only, and no two bones may share one.', 'bad'); renderChains(); return; } setBone(i, { name: v }); } })),
            h('td', {}, k ? String(fileNumber(b.parent)) : h('select', { title: 'The bone the chain hangs from', onchange: e => setBone(i, { parent: +e.target.value }) }, Array.from({ length: n0 + i }, (_, j) => h('option', { value: String(j), selected: j === b.parent }, String(fileNumber(j)))))),
            h('td', {}, numCell(i, b.length, v => setBone(i, { length: v }), 'A length', 1, 5000)), h('td', {}, turn(0)), h('td', {}, turn(1)), h('td', {}, turn(2)),
            h('td', {}, h('input', { type: 'checkbox', checked: b.part, 'aria-label': 'bone ' + n + ' has a part', onchange: e => { const want = e.target.checked; if (want && clash) { say('bn-chain-msg', 'Refused: ' + clash + '. Leave this bone without a part, or remove bones before it.', 'bad'); renderChains(); return; } setBone(i, { part: want }); } })),
            h('td', { class: 'mono' }, b.part ? B.partName(pre, n) : clash ? 'not possible' : 'none'), h('td', {}, h('button', { title: 'This bone and all that hangs from it', onclick: () => remove(i) }, 'Remove')));
        }))))));
    });
  }
  function remove(i) { const x = B.removeBone(st.recipe, i, info()); st.ghost = false; commit(x.recipe); say('bn-chain-msg', ['Removed ' + x.gone.join(', ') + '.' + (x.renumbered ? ' The new bones after ' + (x.gone.length > 1 ? 'them' : 'it') + ' have new numbers: look at their part files\' names.' : '')].concat(refusedText(x.refused)), x.renumbered || x.refused.length ? 'warn' : 'ok'); }
  function mirror(ci) {
    try {
      needModel(); const c = st.recipe.chains[ci], bones = st.recipe.bones.slice(c.first, c.last + 1), parent = bones[0].parent, fr = reference(); if (!fr) throw new Error('Load the model\'s animations (xxda) first.');
      const rest = [].concat.apply([], st.recipe.bones.map(b => b.turn)), D = B.directions(allPairs(), { pos: fr.pos, ang: fr.ang.concat(rest) }, parent, 'bone', Number($('bn-front').value) || 0);
      const x = B.addChain(st.recipe, parent, B.mirrorBones(bones, D.right), { name: bones[0].name.replace(/\d+$/, '') + '_other', strength: c.strength, kimera: c.kimera }, info()); st.ghost = false; commit(x.recipe, x.chain);
      say('bn-chain-msg', ['A copy on the other side of bone ' + fileNumber(parent) + '. (Right for a bone in the middle of the body, such as the chest. For an arm or a leg, add a new chain on the other limb.)'].concat(refusedText(x.refused)), x.refused.length ? 'warn' : 'ok');
    } catch (e) { say('bn-chain-msg', cap(e.message), 'bad'); }
  }

  /* ================================================================== 4: lengths of old bones */
  const oldLength = i => B.plainNumber(Math.abs(st.aa.sk.bones[i].length)), newLength = i => { const l = longer(i); return l ? l.to : oldLength(i); };
  const otherOf = i => (st.other !== null && st.other.of === i ? st.other.bone : B.otherSide(wasPairs(), i)), lenSay = (t, k) => say('bn-len-msg', t, k);
  // the recipe with bone i at this length, and the bone on the other side in the same proportion
  function withLength(r, i, to) { const o = $('bn-len-both').checked ? otherOf(i) : null, l = [[i, to]]; if (o !== null && o !== i && oldLength(o) >= 1) l.push([o, to === null ? null : Math.round(oldLength(o) * to / oldLength(i) * 100) / 100]); return B.setLengths(r, st.aa.sk, l); }
  function setLength(to) { try { needModel(); const r = withLength(st.recipe, st.len, to); commit(r); lenSay(''); } catch (e) { lenSay(cap(e.message), 'bad'); renderLengths(); } }
  $('bn-len').onchange = e => { const v = Number(e.target.value); if (e.target.value === '' || !isFinite(v)) { lenSay('The length takes one number.', 'bad'); renderLengths(); return; } setLength(v); };
  // the slider shows it live; only letting go is a change that Undo knows
  const slide = v => Math.round(oldLength(st.len) * v) / 100;
  $('bn-len-slide').oninput = e => { if (!usable() || oldLength(st.len) < 1) return; if (sliding === null) sliding = JSON.stringify(st.recipe); try { st.recipe = withLength(st.recipe, st.len, slide(+e.target.value)); $('bn-len').value = String(slide(+e.target.value)); lengthText(); view.draw(); } catch (err) { lenSay(cap(err.message), 'bad'); } };
  $('bn-len-slide').onchange = e => { endSlide(); setLength(slide(+e.target.value)); };
  const slideEnds = () => { endSlide(); setTimeout(() => { if (sliding === null) { renderLengths(); view.draw(); } }, 0); };   // the slider keeps the dragged value until the "change" has read it; a drag that ends where it began sends none: the timer shows the recipe again
  $('bn-len-slide').addEventListener('pointerup', slideEnds); $('bn-len-slide').addEventListener('blur', slideEnds);
  $('bn-len-bone').onchange = e => { st.len = +e.target.value; st.other = null; renderLengths(); view.draw(); };
  $('bn-len-other').onchange = e => { st.other = { of: st.len, bone: e.target.value === '' ? null : +e.target.value }; renderLengths(); }; $('bn-len-both').onchange = () => renderLengths();
  $('bn-len-reset').onclick = () => setLength(null); $('bn-len-reset-all').onclick = () => { if (!lengthCount()) return; const r = B.clone(st.recipe); r.lengths = []; commit(r); };
  $('bn-len-undo').onclick = () => $('bn-undo').onclick(); $('bn-len-redo').onclick = () => $('bn-redo').onclick();
  function option(change) { try { needModel(); const r = B.clone(st.recipe); change(r); commit(r); lenSay(''); } catch (e) { lenSay(cap(e.message), 'bad'); renderLengths(); } }
  $('bn-stretch').onchange = e => option(r => { r.stretch = e.target.checked; });
  $('bn-floor').onchange = e => option(r => { r.feet = null; if (e.target.checked) { const fr = reference(); if (!fr) throw new Error('Load the model\'s animations (xxda) first: they say where the feet are.'); const f = B.feetOf(wasPairs(), fr).feet; if (!f.length) throw new Error('No feet found: write the bones of the feet in the "feet" field (such as 17 22).'); r.feet = f; r.stand = B.standOf(wasPairs(), fr, r.feet); } });
  $('bn-feet').onchange = e => option(r => { const w = String(e.target.value).trim().split(/[\s,]+/).filter(Boolean); if (!w.length || !w.every(x => /^\d+$/.test(x) && +x < base())) throw new Error('"feet" takes numbers of the model\'s own bones, such as 17 22.'); const fr = reference(); if (!fr) throw new Error('Load the model\'s animations (xxda) first: they say where the feet are.'); r.feet = Array.from(new Set(w.map(Number))).sort((a, b) => a - b); r.stand = B.standOf(wasPairs(), fr, r.feet); });
  // the stance and its weapon track, from an xxda
  function holder(bone) {
    const a = ready().find(x => x.info.kind !== 'limit pack' && x.mult === 1) || ready().find(x => x.info.kind !== 'limit pack'); if (!a) throw new Error('Load the model\'s animations (xxda) first: they say where the weapon is.'); const best = B.holderOf(st.aa.sk, a.info.records); if (!best) throw new Error('This model has no weapon tracks: there is no weapon to keep in the hand.');
    if (bone === undefined || bone === best.bone) return best; const w = B.readFrames(a.info.records[B.weaponOffset(st.aa.sk)]).frames[0].pos, e = B.poseBones(wasPairs(), B.readFrames(a.info.records[0]).frames[0], null)[bone][1]; return { bone, at: Math.round(Math.hypot(w[0] - e[0], w[1] - e[1], w[2] - e[2]) * 10) / 10 };
  }
  $('bn-hold').onchange = e => option(r => { r.weapon = e.target.checked ? holder() : null; }); $('bn-hold-bone').onchange = e => option(r => { r.weapon = holder(+e.target.value); });
  function lengthText() { const o = oldLength(st.len), n = newLength(st.len); $('bn-len-text').textContent = o < 1 ? 'only a joint: it has no length' : 'was ' + o + ', now ' + n + ' (' + Math.round(100 * n / o) + '%)'; }
  // what a .skin file says about the changed bones
  function skinNotes() {
    const ch = (st.recipe && st.recipe.lengths || []).map(l => l.bone), out = []; if (!ch.length) return out; const names = ch.map(i => B.partName('', i));
    st.skins.forEach(k => { let part = 0, bone = 0; k.text.split(/\r\n|\r|\n/).forEach(t => { const m = /^\s*part=(\S+)\s.*?bone=(\d+)/i.exec(t); if (!m) return; if (names.includes(m[1].toLowerCase().slice(-2))) part++; if (ch.includes(+m[2])) bone++; });
      out.push(!part && !bone ? (k.folder ? k.folder + '/' : '') + k.name + ': not touched by these lengths.' : (k.folder ? k.folder + '/' : '') + k.name + ': ' + part + ' of its vertices are in the parts of the changed bones, ' + bone + ' follow a changed bone.' + (part && st.recipe.stretch ? ' SpellExt will refuse the whole file with the stretched parts.' : '') + ' Make it again.'); });
    return out;
  }
  const unstretched = () => (st.recipe && st.recipe.stretch ? st.recipe.lengths.filter(l => st.aa.sk.bones[l.bone].part && !st.partFiles.some(p => p.bone === l.bone)).map(l => B.partName(info().prefix, l.bone)) : []);
  function renderLengths() {
    const ok = !!st.aa && usable(), ids = ['bn-len-bone', 'bn-len', 'bn-len-slide', 'bn-len-reset', 'bn-len-reset-all', 'bn-len-both', 'bn-len-other', 'bn-stretch', 'bn-floor', 'bn-feet', 'bn-hold', 'bn-hold-bone']; ids.forEach(i => { $(i).disabled = !ok; });
    $('bn-len-undo').disabled = !st.undo.length; $('bn-len-redo').disabled = !st.redo.length; ['bn-len-bone', 'bn-len-other', 'bn-hold-bone'].forEach(i => { $(i).innerHTML = ''; }); fill('bn-len-list'); fill('bn-len-notes'); $('bn-len-found').textContent = ''; if (!ok) { $('bn-len-text').textContent = ''; $('bn-len').value = ''; return; }
    if (st.len >= base()) st.len = 0; const i = st.len, r = st.recipe, o = otherOf(i), found = B.otherSide(wasPairs(), i), both = $('bn-len-both').checked;
    for (let k = 0; k < base(); k++) { $('bn-len-bone').appendChild(h('option', { value: String(k), selected: k === i }, boneText(k))); $('bn-hold-bone').appendChild(h('option', { value: String(k), selected: r.weapon && r.weapon.bone === k }, String(k))); }
    $('bn-len-other').appendChild(h('option', { value: '', selected: o === null }, 'none')); for (let k = 0; k < base(); k++) if (k !== i) $('bn-len-other').appendChild(h('option', { value: String(k), selected: k === o }, boneText(k)));
    $('bn-len-found').textContent = !both ? 'Only bone ' + i + ' changes.' : o === null ? (found === null && st.other === null ? 'No other side found for bone ' + i + ' (a bone in the middle, or several alike): only it changes. Choose one if there is.' : 'Only bone ' + i + ' changes.') : 'Bones ' + i + ' and ' + o + ' change together' + (o === found ? ' (found: the same lengths on the other side).' : ' (chosen by you).');
    $('bn-len').value = String(newLength(i)); $('bn-len-slide').value = String(oldLength(i) >= 1 ? Math.round(100 * newLength(i) / oldLength(i)) : 100); $('bn-len').disabled = $('bn-len-slide').disabled = oldLength(i) < 1; lengthText();
    $('bn-stretch').checked = !!r.stretch; $('bn-floor').checked = !!r.feet; $('bn-feet').value = r.feet ? r.feet.join(' ') : '';  $('bn-hold').checked = !!r.weapon; $('bn-hold-bone').disabled = !r.weapon;
    if (!r.lengths.length) return;
    fill('bn-len-list', h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Bone', 'Was', 'Now', '', 'Part', ''].map(t => h('th', {}, t)))), h('tbody', {}, r.lengths.map(l => h('tr', {}, h('td', { class: 'mono' }, String(l.bone)), h('td', {}, String(l.from)), h('td', {}, String(l.to)), h('td', {}, Math.round(100 * l.to / l.from) + '%'),
      h('td', { class: 'mono' }, st.aa.sk.bones[l.bone].part ? B.partName(info().prefix, l.bone) + (r.stretch ? ', ' + (st.partFiles.filter(p => p.bone === l.bone).length || 'not') + ' loaded' : '') : 'none'), h('td', {}, h('button', { onclick: () => { commit(B.setLengths(st.recipe, st.aa.sk, [[l.bone, null]])); } }, 'As it was'))))))));
    const L = [], miss = unstretched(), sk = skinNotes(); if (miss.length) L.push('Not loaded, so not stretched: ' + miss.join(', ') + '. Load the part files in step 1, of every look the model has.'); if (!r.stretch) L.push('The parts are not stretched: there will be a gap, or an overlap, at the joint.');
    if (r.feet && !r.weapon && st.aa.sk.weapons) L.push('The body is moved to keep the feet down, but the weapon stays where it was: it may leave the hand. Tick "keep the weapon in the hand" too.');
    if (!r.feet && r.lengths.some(l => { const f = reference(); return f && B.feetOf(wasPairs(), f).feet.some(b => { for (let p = b; p >= 0; p = st.aa.sk.bones[p].parent) if (p === l.bone) return true; return false; }); })) L.push('The legs changed: without "keep the feet on the floor" the model sinks into the floor or hangs above it.');
    fill('bn-len-notes', L.concat(sk).length ? box('warn', L.concat(sk)) : null, h('p', { class: 'help' }, 'Effects, hits and cameras that follow a bone go with it by themselves. The numbers in the xxab do not (how far off others stop, the shadow\'s size, the height of the status marks).' + (st.skins.length ? '' : ' A .skin file (SpellExt) may have to be made again: load it in step 1 to see whether it is touched.')));
  }

  /* ================================================================== 5: warnings, checking and saving */
  const needsAnims = () => newCount() > 0 || !!(st.recipe && (st.recipe.feet || st.recipe.weapon));
  function renderNotes() {
    const c = B.hasWork(st.recipe) ? B.checkRecipe(st.recipe, st.aa ? st.aa.bytes : null, info().prefix) : null;
    fill('bn-notes', c && c.problems.length ? box('bad', c.problems) : null, c && c.red.length ? box('bad', c.red) : null, c && c.warnings.length ? box('warn', c.warnings) : null);
    const can = !!(c && !c.problems.length && st.aa); $('bn-zip').disabled = $('bn-check').disabled = !can || (!ready().length && needsAnims()); $('bn-save-recipe').disabled = !B.hasWork(st.recipe);
  }
  function build() {                                         // every ready file converted; throws in plain words
    if (st.built) return st.built; needModel(); if (!B.hasWork(st.recipe)) throw new Error('There is nothing to save yet: add a chain, or change a length.');
    const c = B.checkRecipe(st.recipe, st.aa.bytes, info().prefix); if (c.problems.length) throw new Error(c.problems[0]); const l = ready(); if (!l.length && needsAnims()) throw new Error('No animation file for this skeleton is loaded.');
    const out = l.map(a => { const x = B.convertFile(a.bytes, { recipe: st.recipe, skeleton: st.aa.sk, mult: a.mult, loops: st.recipe.loops || [], name: fileLabel(a) }); return { id: a.id, folder: a.folder, name: a.name, kind: a.info.kind, mult: a.mult, bytes: x.bytes, report: x.report, was: a.bytes.length }; });
    const parts = !st.recipe.stretch ? [] : st.partFiles.filter(p => longer(p.bone)).map(p => { const l = longer(p.bone); return { folder: p.folder || st.aa.folder || 'parts', name: p.name, bone: p.bone, stretched: true, bytes: B.stretchPart(p.bytes, l.to / l.from) }; });
    st.built = { aa: B.buildSkeleton(st.aa.bytes, st.recipe), files: out.filter(f => f.report.changed), same: out.filter(f => !f.report.changed).map(fileLabel), parts }; return st.built;
  }
  const zipEnd = () => (newCount() ? '_new_bones' : '_new_lengths'), fileStem = () => (st.aa ? st.aa.prefix : '') || 'model', recipeName = () => fileStem() + '_new.bones';
  function results(b) {
    const turns = [].concat.apply([], b.files.map(f => f.report.turns.map(t => Object.assign({ f }, t)))).sort((x, y) => y.deg * y.f.mult - x.deg * x.f.mult), big = turns.filter(t => t.deg > B.FEW_DEGREES * 0.8 / t.f.mult);
    const L = b.files.map(f => fileLabel(f) + ': ' + (newCount() ? f.report.bodies + ' animations converted, ' + (f.report.copied + f.report.placeholders - f.report.weapons.length) + ' weapon tracks and empty ones kept' : f.report.moved.length + ' animations and ' + f.report.weapons.length + ' weapon tracks changed') + ', ' + f.was + ' to ' + f.bytes.length + ' bytes').concat(b.same.length ? ['Nothing changes in ' + b.same.join(', ') + ': not in the .zip.'] : [], b.parts.length ? [b.parts.length + ' part files stretched.'] : [], !b.files.length && !b.same.length ? ['No animation file changes: the new lengths are in the skeleton alone.'] : []), notes = [].concat.apply([], b.files.map(f => B.reportLines(f.report).map(t => fileLabel(f) + ': ' + t + '.')));
    fill('bn-results', box('ok', L), notes.length ? box('warn', notes) : null,
      turns.length ? h('p', { class: 'help' }, 'By itself a new bone turns ' + B.CAP + ' degrees in 1/15 of a second at most. ' + (big.length ? big.length + ' animation' + (big.length > 1 ? 's come' : ' comes') + ' near that, where the body itself jumps or spins.' : 'None comes near that.') + ' The fastest (click to see it):') : null,
      turns.length ? h('div', { class: 'row' }, turns.slice(0, 10).map(t => h('button', { onclick: () => { stop(); st.file = t.f.id; st.anim = t.index; st.frame = t.frame; renderShown(); } }, t.f.name + (t.f.mult === 4 ? ' (60)' : '') + ' ' + hx(t.index) + ' frame ' + (t.frame + 1) + ': ' + t.deg.toFixed(0) + '°'))) : null,
      h('div', { class: 'row' }, h('span', { class: 'help' }, 'One file at a time:'), h('button', { onclick: () => download(st.aa.name, b.aa) }, st.aa.name), b.files.map(f => h('button', { onclick: () => download(f.name, f.bytes) }, fileLabel(f)))));
  }
  $('bn-check').onclick = () => { try { results(build()); say('bn-save-msg', 'Every animation was converted without trouble. Nothing is saved yet.'); } catch (e) { fill('bn-results'); say('bn-save-msg', cap(e.message), 'bad'); } };
  $('bn-zip').onclick = () => {
    try {
      const b = build(), pre = info().prefix, test = $('bn-test-parts').checked, nm = recipeName(), files = [{ folder: st.aa.folder, name: st.aa.name, bytes: b.aa }].concat(st.aa.also.map(f => ({ folder: f, name: st.aa.name, bytes: b.aa })), b.files), partList = b.parts.slice(), plan = planNow();
      if (test) st.recipe.bones.forEach((x, i) => { if (x.part) partList.push({ folder: 'test parts', name: B.partName(pre, plan.number[i]), bytes: B.testPart(x.length, Math.max(6, Math.min(28, x.length * 0.1)), Math.max(4, Math.min(18, x.length * 0.065)), i % 2 ? [150, 60, 60] : [190, 90, 70]) }); });
      const placed = B.placeFiles(files.concat(partList)), an = placed.filter(p => p.report), text = B.readMe({ prefix: pre, skeleton: placed[0].path, copies: placed.slice(1, 1 + st.aa.also.length).map(p => p.path), files: an.map(p => ({ path: p.path, kind: p.kind, mult: p.mult, lines: B.reportLines(p.report) })), same: b.same, recipe: st.recipe, plan, recipeName: nm, testParts: test, missing: missing(), stretched: placed.filter(p => p.stretched).map(p => ({ path: p.path, bone: p.bone })), unstretched: unstretched(), skins: skinNotes(), weapons: st.aa.sk.weapons });
      const all = placed.map(p => ({ name: p.path, bytes: p.bytes })).concat([{ name: nm, bytes: new TextEncoder().encode(B.writeRecipe(st.recipe)) }, { name: 'READ ME.txt', bytes: new TextEncoder().encode(text) }]);
      download(fileStem() + zipEnd() + '.zip', A.writeZip(all, new Date())); results(b); const need = st.recipe.bones.map((x, i) => (x.part ? B.partName(pre, plan.number[i]) : null)).filter(Boolean);
      say('bn-save-msg', [fileStem() + zipEnd() + '.zip: ' + all.length + ' files. Its READ ME says where each one goes; the skeleton goes last.', need.length ? 'Part files the model now needs: ' + need.join(', ') + (test ? ' (plain test blocks are in the folder "test parts").' : '. Make them before you start the game, or tick "test parts".') : null]);
    } catch (e) { say('bn-save-msg', cap(e.message), 'bad'); }
  };
  $('bn-save-recipe').onclick = () => { if (!B.hasWork(st.recipe)) return; download(recipeName(), new TextEncoder().encode(B.writeRecipe(st.recipe))); say('bn-recipe-msg', 'Saved ' + recipeName() + '. Open it here with the OLD files to do the same to any number of them.'); };

  function renderAll() { if (!st.built) fill('bn-results'); renderFiles(); renderForm(); renderChains(); renderLengths(); renderNotes(); renderShown(); }
  window.SM_BONES = { state: st, view, take };              // for the page's tests
  renderAll();
})();
