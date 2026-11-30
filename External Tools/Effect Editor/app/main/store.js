// store.js - the editor's own settings: settings.json in its userData folder (the only file it writes besides the
// Self-test report the user saves). { last_folder, recent: [path...], window, targets, rate, fighters }
import fs from 'node:fs';
import nodePath from 'node:path';

export const DEFAULTS = Object.freeze({ last_folder: null, recent: [], window: null, targets: 1, rate: 15, fighters: null });   // (S4) fighters: the Fighters menu's choice

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.path = nodePath.join(dir, 'settings.json');
    this.data = Object.assign({}, DEFAULTS, { recent: [] });
    this.unreadable = false;
    try {
      const got = JSON.parse(fs.readFileSync(this.path, 'utf8'));
      if (got && typeof got === 'object' && !Array.isArray(got)) for (const k of Object.keys(DEFAULTS)) if (k in got) this.data[k] = got[k];
      else this.unreadable = true;
      if (!Array.isArray(this.data.recent)) this.data.recent = [];
    } catch (e) { if (e.code !== 'ENOENT') this.unreadable = true; }
  }
  get(k) { return this.data[k]; }
  set(values) {
    for (const [k, v] of Object.entries(values)) { if (!(k in DEFAULTS)) throw new Error('not a setting: ' + k); this.data[k] = v; }
    this.write();
  }
  remember(folder) {
    this.data.recent = [folder].concat(this.data.recent.filter(r => r !== folder)).slice(0, 5);
    this.data.last_folder = folder;
    this.write();
  }
  write() {
    if (this.unreadable) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = this.path + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1) + '\n');
      fs.renameSync(tmp, this.path);
    } catch (e) { /* settings are a convenience */ }
  }
}

// SpellExt Config's own last folder (its settings.json, READ ONLY; the same user's): the default when the editor has none
export function config_app_last_folder(app_data) {
  try {
    const s = JSON.parse(fs.readFileSync(nodePath.join(app_data, 'SpellExt Config', 'settings.json'), 'utf8'));
    return s && typeof s.last_folder === 'string' ? s.last_folder : null;
  } catch (e) { return null; }
}
