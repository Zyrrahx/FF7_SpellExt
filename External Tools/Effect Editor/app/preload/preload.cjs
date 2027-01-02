// preload.cjs - runs isolated from the page, sandboxed (CommonJS): gives the page window.sxfx.invoke(route, body) and
// nothing else. A route not in the frozen allowlist is refused here, before anything reaches the main process (which
// checks the route, the sender and the body again). The list is main/ipc.js's ROUTES (a unit test compares the two).
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const ROUTES = Object.freeze(['app.state', 'app.pick_folder', 'app.open_recent', 'app.open_default', 'app.settings',
  'fx.sections', 'fx.section', 'fx.sound', 'fx.party', 'fx.enemy_models', 'fx.caster_for', 'selftest.run', 'selftest.save',
  'fx.read_text', 'fx.frames', 'fx.handles', 'fx.camera_list', 'fx.spell_cameras', 'fx.camera_views', 'fx.numbers', 'fx.prefix', 'project.new_from', 'project.open', 'project.save',
  'project.save_as', 'export.choose', 'export.run',
  'install.plan', 'install.reinstall_plan', 'install.commit', 'install.status', 'install.uninstall_plan', 'install.uninstall_commit', 'install.show_backup',
  'sound.import', 'sound.import_pcm', 'sound.import_game', 'sound.render', 'sound.pending', 'sound.route', 'sound.games', 'sound.view',
  'asset.import', 'asset.build', 'asset.pending', 'asset.budget']);

contextBridge.exposeInMainWorld('sxfx', Object.freeze({
  invoke(route, body) {
    if (typeof route !== 'string' || ROUTES.indexOf(route) < 0) {
      return Promise.resolve({ refused: 'refused by the preload: no route ' + String(route) });
    }
    return ipcRenderer.invoke('fx', { route, body });
  },
}));
