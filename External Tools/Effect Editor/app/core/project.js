// project.js - the project folder NAME.sxfx/ (S1_PLAN 7): project.json (numbers, origin, the spell, preview settings, the
// view's mute/collapse by line fingerprint; unknown keys kept on save), scripts/NAME.txt (byte for byte the text the DLL
// reads: the source of truth) and sections/ID.ini (the effect's section lines, no header). Pure: the files in and out
// as {name, bytes}; main's write gate writes them, a read gate rooted at the folder reads them.
export const FORMAT = 'spellext-effect-project';
export const VERSION = 1;
const NAME = /^[A-Za-z0-9_-]{1,31}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const enc = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
const dec = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 8192))); return s; };
const utf8 = s => new TextEncoder().encode(s);

// state: {meta (project.json minus the effects' texts), effects: [{id, name, script (latin-1 text), section (text), number, assigned, origin}]}
export function to_files(state) {
  const m = Object.assign({}, state.meta || {});
  m.format = FORMAT; m.version = VERSION;
  const effects = [];
  const files = [];
  for (const e of state.effects) {
    if (!ID.test(e.id)) throw new Error('not an effect id: ' + e.id);
    if (!NAME.test(e.name)) throw new Error('a script name is 1-31 letters, digits, _ and -: ' + e.name);
    const script = 'scripts/' + e.name + '.txt', section = 'sections/' + e.id + '.ini';
    const prev = (m.effects || []).find(x => x.id === e.id) || {};
    effects.push(Object.assign({}, prev, { id: e.id, name: e.name, number: e.number === undefined ? 'auto' : e.number, assigned: e.assigned || null, script, section, origin: e.origin || null }));
    files.push({ name: script, bytes: enc(e.script) }, { name: section, bytes: enc(e.section) });
  }
  m.effects = effects;
  files.unshift({ name: 'project.json', bytes: utf8(JSON.stringify(m, null, 1) + '\n') });
  return files;
}

// read(name) -> bytes or null (names relative to the folder)
export function from_files(read) {
  const pj = read('project.json');
  if (!pj) throw new Error('no project.json: not a SpellExt effect project folder');
  let m;
  try { m = JSON.parse(new TextDecoder().decode(pj)); } catch (e) { throw new Error('project.json does not read: ' + e.message); }
  if (!m || m.format !== FORMAT) throw new Error('project.json is not a "' + FORMAT + '"');
  if (m.version > VERSION) throw new Error('project.json is version ' + m.version + ': this editor reads ' + VERSION);
  const effects = [];
  for (const e of m.effects || []) {
    if (!ID.test(e.id || '') || !NAME.test(e.name || '')) throw new Error('project.json: a bad effect entry ' + JSON.stringify(e).slice(0, 80));
    if (!/^scripts\/[A-Za-z0-9_-]{1,31}\.txt$/.test(e.script) || !/^sections\/[A-Za-z0-9_-]{1,40}\.ini$/.test(e.section)) throw new Error('project.json: a file name out of the project: ' + e.script + ' ' + e.section);
    const s = read(e.script), t = read(e.section);
    if (!s) throw new Error(e.script + ' is missing');
    if (!t) throw new Error(e.section + ' is missing');
    effects.push({ id: e.id, name: e.name, number: e.number, assigned: e.assigned || null, origin: e.origin || null, script: dec(s), section: dec(t) });
  }
  return { meta: m, effects };
}

export function new_meta(o) {
  return { format: FORMAT, version: VERSION, id: o.id, name: o.name, prefix: o.prefix, editor: o.editor,
           spell: { make: false, number: 'auto', name: o.name, single: o.single || 'single', all: null },
           preview: { targets: 1, rate: 15, aspect: '4:3', loop_passes: 2 }, view: {}, assets: [], sounds: [] };
}
