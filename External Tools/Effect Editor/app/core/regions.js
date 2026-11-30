// regions.js - the text an install appends (S2_PLAN 2.2, 2.3) and the export writes (one function for both): the
// marked effects region ([effect 0xNNN] sections of a project) and the test spell region ([NNNN]). Deterministic: the
// same project gives the same bytes (no date inside). Built with '\n', turned into the target file's own line end once.
// Pure: latin-1 strings and Buffers, no file access.
export const EDITOR_VERSION = '0.5.0';
const SAFE = /[^\x20-\x7e]/g;

// the target file's line end: CRLF when it holds any CRLF (or is empty), else LF (the importer's eol_of)
export function eol_of(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || '', 'latin1');
  return !b.length || b.includes(Buffer.from('\r\n')) ? '\r\n' : '\n';
}
export const to_eol = (text, eol) => text.replace(/\r\n/g, '\n').replace(/\n/g, eol);

const begin = (id, name, what) => '; ==== sxfx ' + id + ' ' + name + ': BEGIN ' + what + ' ====';
const end = (id, name) => '; ==== sxfx ' + id + ' ' + name + ': END ====';

// the effects region: fxs [{number, section (its lines, no header; play = already the project's name)}]; (S3d) sounds
// [{number, handle, channel}]: their [sound N] sections first (S3_PLAN 10.3)
export function effects_region(id, name, fxs, sounds) {
  const L = [begin(id, name, '(SpellExt Effect Editor ' + EDITOR_VERSION + '; its Uninstall removes this exactly; do not edit between these lines)')];
  for (const s of sounds || []) { L.push('[sound ' + s.number + ']'); L.push('name    = ' + s.handle); L.push('channel = ' + s.channel); }
  for (const fx of fxs) {
    L.push('[effect 0x' + fx.number.toString(16) + ']');
    const body = String(fx.section || '').replace(/\r\n/g, '\n').split('\n');
    if (body.length && body[body.length - 1] === '') body.pop();
    for (const b of body) L.push(b.replace(/\r/g, ''));
  }
  L.push(end(id, name));
  return L.join('\n') + '\n';
}

// the test spell's keys (S2_PLAN 9): {number, name, description, base, animation, animation_all|null, camera_single|null, camera_multi|null}
export function spell_clean_name(s, max) { return String(s || '').replace(/[;#]/g, ' ').replace(SAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
export function spell_region(id, name, sp) {
  const hex = n => '0x' + n.toString(16);
  const L = [begin(id, name, 'test spell [' + sp.number + '] for effect ' + hex(sp.animation) + ' (SpellExt Effect Editor ' + EDITOR_VERSION + '; its Uninstall removes it, or take out the whole block)'),
             '[' + sp.number + ']'];
  const kv = (k, v) => L.push(k.padEnd(13) + ' = ' + v);
  kv('name', spell_clean_name(sp.name, 31));
  kv('description', spell_clean_name(sp.description, 95));
  kv('base', '0x' + sp.base.toString(16).padStart(2, '0'));
  kv('mp', '1');
  kv('animation', hex(sp.animation));
  if (sp.animation_all !== null && sp.animation_all !== undefined) kv('animation_all', hex(sp.animation_all));
  if (sp.camera_single !== null && sp.camera_single !== undefined) kv('camera_single', hex(sp.camera_single));
  if (sp.camera_multi !== null && sp.camera_multi !== undefined) kv('camera_multi', hex(sp.camera_multi));
  kv('materia', 'any');
  L.push(end(id, name));
  return L.join('\n') + '\n';
}

// the bytes appended to a file: one eol when it does not end with \n (and is not empty), one eol (the blank
// separator), then the region in the file's eol; returned as a latin-1 string
export function append_text(file_bytes, region) {
  const b = Buffer.isBuffer(file_bytes) ? file_bytes : Buffer.from(file_bytes || '', 'latin1');
  const e = eol_of(b);
  const lead = b.length && b[b.length - 1] !== 0x0a ? e : '';
  return lead + e + to_eol(region, e);
}

// the BEGIN marker lines of the editor's regions in a text (the status view only: uninstall never searches by marker)
export function find_markers(text) {
  const out = [];
  const re = /^; ==== sxfx ([0-9a-f]{1,40}) (\S+): (BEGIN|END)/gm;
  let m;
  while ((m = re.exec(text))) out.push({ id: m[1], name: m[2], what: m[3], at: m.index });
  return out;
}
