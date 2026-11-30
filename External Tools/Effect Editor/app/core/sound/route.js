// route.js (S3c) - where a sound line's audio comes from in game, read only (S3_PLAN 2.1, 2.9, 7): the game's FFNx.toml,
// 7th Heaven's settings.xml / profiles/<current>.xml / library.xml, each ACTIVE mod's mod.xml (<FFNxConfig> entries with
// their option conditions, <ModFolder> conditions) and its sfx folders with their config.toml. Never written.
// The effective value of each FFNx key is the toml's, then each active mod's matching entry in profile order, the last
// winning (the memory note's rule: GUESS until the try list's risk 2 is settled). Which mod's game-sound replacement wins
// is the same rule (GUESS).
//   rd: { read(path) -> Buffer|null, list(dir) -> [names]|null, iro(path) -> {names(), read(name)}|null, join, dirname, basename }
import { read_ffnx } from '../ffnxtoml.js';
export const SFX_KEYS = ['use_external_sfx', 'external_sfx_always_centered', 'external_sfx_path', 'external_sfx_ext'];
// built-in knowledge, used only when a mod's mod.xml cannot be read (USER_DECISIONS, memory ffnx-external-sfx-on)
export const KNOWN_MODS = Object.freeze([
  { match: /new threat/i, entries: [{ key: 'use_external_sfx', value: true, when: ['HighSFX', '1'] }, { key: 'use_external_sfx', value: false, when: ['HighSFX', '0'] }], note: 'New Threat 2.0: its "High-quality SFX" option must be Enabled, or it turns external sounds off' },
  { match: /cosmo memory/i, entries: [{ key: 'use_external_sfx', value: true, when: null }, { key: 'external_sfx_always_centered', value: true, when: ['Center', '1'] }], note: 'Cosmo Memory: its "Center Battle SFX" option centres every external sound' },
  { match: /spellext/i, entries: [{ key: 'use_external_sfx', value: true, when: ['spellextsfx', '1'] }], note: 'FF7 SpellExt: its option spellextsfx turns external sounds on' },
]);
const xml_text = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tagv = (s, t) => { const m = new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>').exec(s); return m ? xml_text(m[1].trim()) : null; };
const val = v => (v === 'true' ? true : v === 'false' ? false : /^-?\d+$/.test(v) ? Number(v) : v);

export function parse_profile(text) {
  const items = [];
  const re = /<ProfileItem>([\s\S]*?)<\/ProfileItem>/g; let m;
  while ((m = re.exec(text))) {
    const b = m[1], settings = {};
    const rs = /<ProfileSetting>\s*<ID>([\s\S]*?)<\/ID>\s*<Value>([\s\S]*?)<\/Value>\s*<\/ProfileSetting>/g; let s;
    while ((s = rs.exec(b))) settings[xml_text(s[1].trim())] = xml_text(s[2].trim());
    items.push({ id: (tagv(b, 'ModID') || '').toLowerCase(), name: tagv(b, 'Name') || '', active: tagv(b, 'IsModActive') === 'true', settings });
  }
  return items;
}
export function parse_library(text) {
  const out = new Map();
  const re = /<InstalledItem>([\s\S]*?)<\/InstalledItem>/g; let m;
  while ((m = re.exec(text))) { const id = (tagv(m[1], 'ModID') || '').toLowerCase(); const loc = (m[1].match(/<InstalledLocation>([\s\S]*?)<\/InstalledLocation>/g) || []).map(x => xml_text(x.replace(/<\/?InstalledLocation>/g, '').trim())).pop(); if (id && loc) out.set(id, loc); }
  return out;
}
// a mod.xml: its option defaults, the <FFNxConfig> entries of the four sfx keys, the <ModFolder>s
export function parse_modxml(text) {
  const defaults = {};
  const rc = /<ConfigOption>([\s\S]*?)<\/ConfigOption>/g; let m;
  while ((m = rc.exec(text))) { const id = tagv(m[1], 'ID'); const dv = tagv(m[1], 'DefaultValue'); if (id) defaults[id] = dv === null ? null : dv; }
  const entries = [];
  const rf = /<FFNxConfig>([\s\S]*?)<\/FFNxConfig>/g;
  while ((m = rf.exec(text))) {
    const re = /<([A-Za-z0-9_]+)((?:\s+[A-Za-z0-9_]+\s*=\s*"[^"]*")*)\s*>([\s\S]*?)<\/\1>/g; let e;
    while ((e = re.exec(m[1]))) {
      if (!SFX_KEYS.includes(e[1])) continue;
      const when = []; const ra = /([A-Za-z0-9_]+)\s*=\s*"([^"]*)"/g; let a;
      while ((a = ra.exec(e[2]))) when.push([a[1], a[2]]);
      entries.push({ key: e[1], value: val(xml_text(e[3].trim())), when });
    }
  }
  const folders = [];
  const rm = /<ModFolder\s+([^>]*?)\/?>/g;
  while ((m = rm.exec(text))) { const f = /Folder\s*=\s*"([^"]*)"/.exec(m[1]); const w = /ActiveWhen\s*=\s*"([^"]*)"/.exec(m[1]); if (f) folders.push({ folder: xml_text(f[1]), when: w ? xml_text(w[1]) : null }); }
  return { defaults, entries, folders };
}
// FFNx's sfx/config.toml: {N: {sequential|shuffle: [ids], skip}}
export function parse_sfx_toml(text) {
  const out = {}; let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.replace(/#.*$/, '').trim(); if (!l) continue;
    let m = /^\[\s*"?([^\]"]+)"?\s*\]$/.exec(l);
    if (m) { cur = m[1]; out[cur] = out[cur] || {}; continue; }
    m = /^([A-Za-z_]+)\s*=\s*(.*)$/.exec(l);
    if (m && cur) { const v = m[2].trim(); out[cur][m[1]] = v.startsWith('[') ? v.replace(/[[\]\s]/g, '').split(',').filter(Boolean).map(x => x.replace(/"/g, '')) : val(v); }
  }
  return out;
}
const cond_ok = (when, opts) => when.every(([k, v]) => String(opts[k]) === String(v));
// "HighSFX = 1" (the simple form; anything else counts as active, said so)
function folder_active(when, opts) {
  if (!when) return { on: true };
  const m = /^\s*([A-Za-z0-9_]+)\s*=\s*([^\s]+)\s*$/.exec(when);
  if (!m) return { on: true, guess: true };
  return { on: String(opts[m[1]]) === m[2] };
}

// the whole reading: o = {game, mod_dir}
export function read_route(rd, o) {
  const out = { toml: null, seventh: null, mods: [], effective: {}, banners: [], problems: [] };
  if (o.game) {
    const names = rd.list(o.game) || [];
    const t = names.find(n => n.toLowerCase() === 'ffnx.toml');
    if (t) { const b = rd.read(rd.join(o.game, t)); if (b) out.toml = { path: rd.join(o.game, t), values: read_ffnx(b.toString('latin1')) }; }
    else out.problems.push('no FFNx.toml in the game folder');
  } else out.problems.push('no game folder: FFNx.toml not read');
  const eff = {};
  for (const k of SFX_KEYS) eff[k] = { value: out.toml && out.toml.values[k] !== undefined ? out.toml.values[k] : DEFAULTS[k], from: out.toml && out.toml.values[k] !== undefined ? 'FFNx.toml' : 'FFNx default' };
  // 7th Heaven: the mods folder is the opened mod's parent; its root holds 7thWorkshop
  const mods_dir = o.mod_dir ? rd.dirname(o.mod_dir) : null, root = mods_dir ? rd.dirname(mods_dir) : null;
  const ws = root && (rd.list(root) || []).find(n => n.toLowerCase() === '7thworkshop');
  if (ws) {
    const W = rd.join(root, ws), wn = rd.list(W) || [];
    const get = n => { const f = wn.find(x => x.toLowerCase() === n.toLowerCase()); return f ? rd.read(rd.join(W, f)) : null; };
    const set = get('settings.xml'), lib = get('library.xml');
    const prof = set ? tagv(set.toString('utf8'), 'CurrentProfile') : null;
    const pdir = wn.find(x => x.toLowerCase() === 'profiles');
    const pb = prof && pdir ? (() => { const ps = rd.list(rd.join(W, pdir)) || []; const f = ps.find(x => x.toLowerCase() === prof.toLowerCase() + '.xml'); return f ? rd.read(rd.join(W, pdir, f)) : null; })() : null;
    out.seventh = { root, profile: prof, library_location: set ? tagv(set.toString('utf8'), 'LibraryLocation') : null };
    if (!pb) out.problems.push('7th Heaven\'s current profile could not be read');
    const items = pb ? parse_profile(pb.toString('utf8')) : [];
    const library = lib ? parse_library(lib.toString('utf8')) : new Map();
    const mnames = rd.list(mods_dir) || [];
    items.forEach((it, order) => {
      if (!it.active) return;
      const loc = library.get(it.id) || null;
      const mod = { order, id: it.id, name: it.name, location: loc, self: !!(loc && o.mod_dir && rd.basename(o.mod_dir).toLowerCase() === loc.toLowerCase()), kind: 'missing', options: Object.assign({}, it.settings), entries: [], sfx: [], problem: null };
      out.mods.push(mod);
      const hit = loc && mnames.find(n => n.toLowerCase() === loc.toLowerCase());
      if (!hit) { mod.problem = 'not found in the mods folder (' + (loc || 'no location in library.xml') + ')'; return use_known(mod); }
      const P = rd.join(mods_dir, hit);
      let xml = null, listing = [];
      if (/\.iro$/i.test(hit)) {
        mod.kind = 'iro';
        const a = rd.iro(P);
        if (!a) { mod.problem = 'the .iro could not be read'; return use_known(mod); }
        const ns = a.names(); const x = ns.find(n => /^mod\.xml$/i.test(n));
        if (x) { try { xml = a.read(x).toString('utf8'); } catch (e) { xml = null; } }
        listing = ns.filter(n => /(^|\\)sfx\\[^\\]+$/i.test(n)).map(n => ({ path: n, read: () => a.read(n) }));
        // (S4) the names in its magic folders (FFNx's direct\magic is filled from every active mod's magic folders)
        mod.magic = ns.filter(n => /(^|\\)magic\\[^\\]+$/i.test(n)).map(n => ({ folder: n.split('\\').slice(0, -1).join('\\'), name: n.split('\\').pop() }));
      } else {
        mod.kind = 'folder';
        const ns = rd.list(P) || []; const x = ns.find(n => /^mod\.xml$/i.test(n));
        if (x) { const b = rd.read(rd.join(P, x)); xml = b ? b.toString('utf8') : null; }
        // (S4) its magic folders: P\magic and P\<folder>\magic
        mod.magic = [];
        for (const top of [null].concat(ns.filter(n => !/\./.test(n)))) {
          const D = top ? rd.join(P, top) : P, m = (rd.list(D) || []).find(n => n.toLowerCase() === 'magic');
          if (m) for (const n of rd.list(rd.join(D, m)) || []) mod.magic.push({ folder: (top ? top + '\\' : '') + m, name: n });
        }
        for (const sub of [['base', 'sfx'], ['sfx']]) {
          let d = P, rel = [];
          for (const s of sub) { const f = (rd.list(d) || []).find(n => n.toLowerCase() === s); if (!f) { d = null; break; } d = rd.join(d, f); rel.push(f); }
          if (d) for (const n of rd.list(d) || []) listing.push({ path: rel.join('\\') + '\\' + n, read: ((dd, nn) => () => rd.read(rd.join(dd, nn)))(d, n) });
        }
      }
      if (!xml) { mod.problem = 'no mod.xml'; return use_known(mod); }
      const mx = parse_modxml(xml);
      for (const [k, v] of Object.entries(mx.defaults)) if (mod.options[k] === undefined && v !== null) mod.options[k] = v;
      mod.entries = mx.entries.map(e => Object.assign({ applies: cond_ok(e.when, mod.options) }, e));
      // the sfx folders, each with its names and config.toml, active by its <ModFolder> condition
      const byFolder = new Map();
      for (const f of listing) { const dir = f.path.split('\\').slice(0, -1).join('\\'); if (!byFolder.has(dir)) byFolder.set(dir, []); byFolder.get(dir).push(f); }
      for (const [dir, files] of byFolder) {
        const parent = dir.split('\\').slice(0, -1).join('\\');
        const mf = mx.folders.find(x => x.folder.toLowerCase() === parent.toLowerCase());
        const act = mod.kind === 'folder' ? { on: true } : !parent ? { on: true } : mf ? folder_active(mf.when, mod.options) : { on: false, why: 'no <ModFolder> names ' + parent };
        const tf = files.find(f => /\\config\.toml$/i.test(f.path));
        let toml = {};
        if (tf) { try { toml = parse_sfx_toml(tf.read().toString('utf8')); } catch (e) { toml = {}; } }
        mod.sfx.push({ folder: dir, active: act.on, guess: !!act.guess, names: files.map(f => f.path.split('\\').pop()), toml, read: name => { const f = files.find(x => x.path.split('\\').pop().toLowerCase() === name.toLowerCase()); return f ? f.read() : null; } });
      }
    });
  } else if (o.mod_dir) out.problems.push('no 7th Heaven folder above the mod (7thWorkshop): only FFNx.toml is read');
  // the effective values: the toml, then each active mod's applying entries in profile order, the last winning
  for (const m of out.mods) for (const e of m.entries) if (e.applies) eff[e.key] = { value: e.value, from: m.name + (e.when.length ? ' (option ' + e.when.map(([k, v]) => k + ' = ' + v).join(', ') + ')' : ''), mod: m.name };
  out.effective = eff;
  out.banners = banners(out);
  return out;
  function use_known(mod) {
    const k = KNOWN_MODS.find(x => x.match.test(mod.name));
    if (k) { mod.entries = k.entries.map(e => ({ key: e.key, value: e.value, when: e.when ? [e.when] : [], applies: e.when ? String(mod.options[e.when[0]]) === e.when[1] : true, known: true })); mod.note = k.note + ' (built-in knowledge: ' + mod.problem + ')'; }
  }
}
const DEFAULTS = { use_external_sfx: false, external_sfx_always_centered: false, external_sfx_path: 'sfx', external_sfx_ext: 'ogg' };

export function banners(r) {
  const B = [], e = r.effective;
  const ext = e.use_external_sfx, cen = e.external_sfx_always_centered;
  if (ext.value !== true) B.push({ level: 'red', key: 'silent', text: 'Custom sounds are SILENT in game: ' + ext.from + ' turns use_external_sfx off' + (ext.value === undefined ? ' (not set)' : '') });
  else {
    B.push({ level: 'ok', key: 'on', text: 'External sounds are ON in game: use_external_sfx = true from ' + ext.from + '; set by ' + ['FFNx.toml'].filter(() => r.toml && r.toml.values.use_external_sfx === true).concat(r.mods.filter(m => m.entries.some(x => x.key === 'use_external_sfx' && x.applies && x.value === true)).map(m => m.name + (m.entries.find(x => x.key === 'use_external_sfx' && x.applies).when.map(([k, v]) => ' ' + k + ' = ' + v).join('')))).join(', ') });
    for (const m of r.mods) for (const x of m.entries) if (x.key === 'use_external_sfx' && x.when.length && x.applies) B.push({ level: 'note', key: 'option', text: m.name + ' sets it only while its option ' + x.when.map(([k, v]) => k + ' = ' + v).join(', ') + ': changing that option could turn custom sounds off' });
  }
  if (cen.value === true) B.push({ level: 'amber', key: 'centred', text: 'Every external sound is CENTRED in game (' + cen.from + '): the editor\'s pan is not heard (the preview centres too; "hear the panned version" to compare)' });
  if (String(e.external_sfx_path.value).replace(/[\\/]+$/, '').toLowerCase() !== 'sfx' || !String(e.external_sfx_ext.value).split(/[,\s]+/).map(x => x.toLowerCase()).includes('ogg'))
    B.push({ level: 'red', key: 'path', text: 'FFNx would not find the editor\'s files (external_sfx_path = ' + e.external_sfx_path.value + ', external_sfx_ext = ' + e.external_sfx_ext.value + '): sounds cannot be installed' });
  const se = r.mods.find(m => m.entries.some(x => x.when.some(([k]) => k === 'spellextsfx')));
  if (se && String(se.options.spellextsfx) === '0') B.push({ level: 'note', key: 'spellextsfx', text: 'FF7 SpellExt\'s option spellextsfx is Off: it does not turn external sounds on itself' });
  for (const m of r.mods) if (m.note) B.push({ level: 'note', key: 'known', text: m.note });
  return B;
}
// the effective settings in short (for the session's route lines and the install's checks)
export function route_settings(r) {
  const d = k => ({ value: DEFAULTS[k], from: 'not read' });
  const e = Object.fromEntries(SFX_KEYS.map(k => [k, (r && r.effective && r.effective[k]) || d(k)]));
  r = Object.assign({ banners: [] }, r);
  return { external: e.use_external_sfx.value === true, centred: e.external_sfx_always_centered.value === true, path: String(e.external_sfx_path.value), ext: String(e.external_sfx_ext.value),
           installable: !r.banners.some(b => b.key === 'path'), from: { external: e.use_external_sfx.from, centred: e.external_sfx_always_centered.from } };
}
// which active mods replace game sound `id` with external sounds: [{mod, folder, via, file}], the last (in profile order) first (GUESS: it wins)
export function game_sound_replacements(r, id) {
  const out = [];
  for (const m of r.mods) for (const f of m.sfx) {
    if (!f.active) continue;
    const t = f.toml[String(id)];
    if (t && t.skip) { out.push({ mod: m.name, folder: f.folder, via: 'config.toml [' + id + '] skip', file: null }); continue; }
    if (t && (t.sequential || t.shuffle)) { const list = t.sequential || t.shuffle; const name = list[0] + '.ogg'; out.push({ mod: m.name, folder: f.folder, via: 'config.toml [' + id + '] ' + (t.sequential ? 'sequential' : 'shuffle') + ' = [' + list.join(', ') + ']' + (t.shuffle ? ' (shuffle: the first shown)' : ''), file: f.names.find(n => n.toLowerCase() === name.toLowerCase()) ? name : null, read: f.read, want: name }); continue; }
    const own = f.names.find(n => n.toLowerCase() === id + '.ogg');
    if (own) out.push({ mod: m.name, folder: f.folder, via: id + '.ogg', file: own, read: f.read, want: own });
  }
  return out.reverse();
}
// every number a name in an active mod's sfx folder (any folder of it) or its config.toml takes: Map n -> why
export function other_mods_numbers(r, number_of, lo, hi) {
  const t = new Map();
  for (const m of r.mods) for (const f of m.self ? [] : m.sfx) {
    for (const n of f.names) { const k = number_of(n); if (k !== null && k >= lo && k <= hi && !t.has(k)) t.set(k, m.name + ': ' + f.folder + '\\' + n); }
    for (const [k, v] of Object.entries(f.toml)) { const n = Number(k); if (n >= lo && n <= hi && !t.has(n)) t.set(n, m.name + ': ' + f.folder + '\\config.toml [' + k + ']'); for (const x of (v.sequential || v.shuffle || [])) { const q = Number(x); if (q >= lo && q <= hi && !t.has(q)) t.set(q, m.name + ': ' + f.folder + '\\config.toml [' + k + '] names ' + q); } }
  }
  return t;
}

// (S4) the magic names every OTHER active mod holds: Map(NAME upper -> who) (a new effect file must be in none of them)
export function other_mods_magic(r) {
  const t = new Map();
  for (const m of r.mods) if (!m.self) for (const f of m.magic || []) { const k = f.name.toUpperCase(); if (!t.has(k)) t.set(k, m.name + ': ' + f.folder + '\\' + f.name); }
  return t;
}
