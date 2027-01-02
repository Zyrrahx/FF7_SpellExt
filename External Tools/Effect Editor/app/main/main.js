// main.js - the SpellExt Effect Editor's main process (S0_PLAN 1, 8.2): the window, the app:// protocol, the CSP, every
// permission denied, navigation, redirects, webviews and window.open refused, no remote URL (webRequest), the one IPC
// channel 'fx', the reader worker. Hidden runs for the tests and the Self-test: --self-test-out FILE, and --shots DIR
// (pictures of the player) with --open NAMES --shot-ticks LIST --shot-rate N --shot-targets N.
import { app, BrowserWindow, ipcMain, protocol, dialog, Menu, session, net, shell } from 'electron';
import fs from 'node:fs';
import nodePath from 'node:path';
import { Host } from './ipc.js';
import { FxHost } from './fxhost.js';
import { Store, config_app_last_folder } from './store.js';
import { serve_path, parse_argv, url_allowed, ORIGIN, CSP } from './paths.js';
import { write_report, write_shot } from './report.js';
import { smoke_may_answer } from './consent.js';

const APP_DIR = nodePath.dirname(import.meta.dirname);
const RENDERER = nodePath.join(APP_DIR, 'renderer');
const PRELOAD = nodePath.join(APP_DIR, 'preload', 'preload.cjs');
const WEBPREFS = Object.freeze({ contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
                                 preload: PRELOAD, spellcheck: false, backgroundThrottling: false });

const argv = parse_argv(process.argv.slice(1));
let sound_queue = null, asset_queue = null;
const hidden = !!(argv['self-test-out'] || argv.shots || argv['smoke-out'] || argv['tail-check'] || argv['editor-smoke']);
app.setName('SpellExt Effect Editor');
// WebGL through Chromium's software renderer when the GPU is blocklisted or absent (the page loads only the app's own
// files, never remote content, which is what the switch's warning is about)
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

app.on('web-contents-created', (e, contents) => {
  const keep_in = (ev, url) => { if (!String(url).startsWith(ORIGIN)) ev.preventDefault(); };
  contents.on('will-navigate', keep_in);
  contents.on('will-redirect', keep_in);
  contents.on('will-attach-webview', ev => ev.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});
app.on('window-all-closed', () => app.quit());

let fx = null;
app.on('will-quit', () => { if (fx) fx.close(); });

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !url_allowed(d.url) }));
  protocol.handle('app', (req) => {
    const r = serve_path(RENDERER, req.url);
    const headers = { 'content-type': r.type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (r.type.startsWith('text/html')) headers['content-security-policy'] = CSP;
    return new Response(r.body, { status: r.status, headers });
  });
  const store = new Store(app.getPath('userData'));
  fx = new FxHost(APP_DIR);
  let win = null;
  const default_folder = argv.config || store.get('last_folder') || config_app_last_folder(app.getPath('appData')) || null;
  const host = new Host({
    fx, store, argv, default_folder, app_dir: APP_DIR,
    versions: { app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
                os: process.platform + ' ' + process.arch + ' ' + (process.getSystemVersion ? process.getSystemVersion() : '') },
    dialogs: {
      pick_folder: (title) => { const r = dialog.showOpenDialogSync(win, { title, properties: ['openDirectory'] }); return r && r.length ? r[0] : null; },
      // (S1) the project and export folders; in the hidden runs the command line names them (no dialog)
      save_project: (name) => {
        if (hidden) return argv['project-dir'] || null;
        const r = dialog.showSaveDialogSync(win, { title: 'Save the project as a folder (NAME.sxfx)', defaultPath: name, properties: ['createDirectory', 'showOverwriteConfirmation'] });
        return r || null;
      },
      open_project: () => {
        if (hidden) return argv['project-dir'] || null;
        const r = dialog.showOpenDialogSync(win, { title: 'Open a project folder (NAME.sxfx)', properties: ['openDirectory'] });
        return r && r.length ? r[0] : null;
      },
      // (S3) a sound file to import (read only); the hidden runs take the next of --sound-files (paths joined by '|')
      open_sound: () => {
        if (hidden) { if (!sound_queue) sound_queue = String(argv['sound-files'] || '').split('|').filter(Boolean); return sound_queue.shift() || null; }
        const r = dialog.showOpenDialogSync(win, { title: 'Import a sound (WAV, OGG, FLAC, MP3, Opus, AAC/M4A; at most 60 s)', properties: ['openFile'],
                                                   filters: [{ name: 'Sounds', extensions: ['wav', 'ogg', 'oga', 'flac', 'mp3', 'opus', 'm4a', 'aac'] }, { name: 'All files', extensions: ['*'] }] });
        return r && r.length ? r[0] : null;
      },
      // (S4) asset sources (read only): PNG frames, an atlas, an OBJ with its MTL and textures, an OBJ sequence, a texture;
      // the hidden runs take the next group of --asset-files (groups joined by ';', paths in a group by '|')
      open_assets: (kind) => {
        if (hidden) { if (!asset_queue) asset_queue = String(argv['asset-files'] || '').split(';').map(g => g.split('|').filter(Boolean)); return asset_queue.shift() || null; }
        const t = { frames: 'Sheet from PNG frames (pick every frame)', atlas: 'Sheet from one atlas PNG', obj: 'Model from OBJ (pick the .obj, its .mtl and its texture PNGs)',
                    objseq: 'Morph from an OBJ sequence (pick every .obj, its .mtl and textures)', texture: 'A texture PNG' }[kind] || 'Import';
        const ext = kind === 'frames' || kind === 'atlas' || kind === 'texture' ? ['png'] : ['obj', 'mtl', 'png'];
        const r = dialog.showOpenDialogSync(win, { title: t, properties: kind === 'atlas' || kind === 'texture' ? ['openFile'] : ['openFile', 'multiSelections'], filters: [{ name: ext.join(', ').toUpperCase(), extensions: ext }] });
        return r && r.length ? r : null;
      },
      choose_export: () => {
        if (hidden) return argv['export-dir'] || null;
        const r = dialog.showOpenDialogSync(win, { title: 'Export to a folder (empty, outside the game and the mod)', properties: ['openDirectory', 'createDirectory'] });
        return r && r.length ? r[0] : null;
      },
      // (S2) main's own consent before an install or uninstall writes: a modal dialog, default and Esc = Cancel. The hidden
      // editor smoke answers it only with --editor-smoke AND a target under the smoke's --project-dir root (consent.js);
      // every other hidden run answers Cancel
      confirm_install: (o) => {
        if (hidden) {
          const yes = smoke_may_answer(argv, o.target);
          process.stdout.write('consent dialog (' + o.what + ' ' + o.target + '): ' + (yes ? 'answered Install by the editor smoke' : 'Cancel (a hidden run)') + '\n');
          return yes;
        }
        const r = dialog.showMessageBoxSync(win, { type: 'question', title: o.what + ' into a SpellExtConfig', message: o.message, detail: o.detail,
                                                   buttons: ['Cancel', o.what], defaultId: 0, cancelId: 0, noLink: true });
        return r === 1;
      },
      show_folder: (p) => { if (!hidden) shell.openPath(p); },
      save_report: (text) => {
        const p = dialog.showSaveDialogSync(win, { title: 'Save the Self-test report', defaultPath: 'SpellExt_Effect_Editor_selftest.txt',
                                                   filters: [{ name: 'Text', extensions: ['txt'] }] });
        return p ? write_report(p, text) : null;
      },
    },
  });
  if (default_folder) {
    const r = await host.open(default_folder);
    if (r.refused) host.start_problem = default_folder + ': ' + r.refused;
  }
  ipcMain.handle('fx', (event, msg) => {
    const url = event.senderFrame ? event.senderFrame.url : '';
    if (!msg || typeof msg !== 'object') return { refused: 'bad request' };
    return host.handle(msg.route, msg.body, url);
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'quit', accelerator: 'CmdOrCtrl+Q' }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]));
  const wb = store.get('window');
  win = new BrowserWindow(Object.assign({ width: 1400, height: 900, minWidth: 900, minHeight: 600 },
    wb && Number.isInteger(wb.width) ? wb : {}, { title: 'SpellExt Effect Editor', show: !hidden, backgroundColor: '#1d2026',
      // (S1) the editor's smoke draws the whole page offscreen (a hidden window does not repaint, so its page pictures
      // would be stale); nothing appears on the screen either way
      webPreferences: argv['editor-smoke'] ? Object.assign({}, WEBPREFS, { offscreen: true }) : WEBPREFS }));
  if (argv['editor-smoke']) win.webContents.setFrameRate(30);
  if (hidden) win.setSize(1280, 860);
  win.on('close', () => { try { if (!hidden && !win.isMaximized()) store.set({ window: win.getBounds() }); } catch (e) { /* convenience */ } });
  the_win = win;
  win.loadURL(ORIGIN + 'index.html');
  if (hidden) hidden_run(win, host).catch(e => { process.stdout.write('hidden run failed: ' + (e && e.stack || e) + '\n'); app.exit(3); });
});

// ---- the hidden runs (the tests, and --self-test-out for a report without the window) ----
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function hidden_run(win, host) {
  const killer = setTimeout(() => { process.stdout.write('hidden run: timed out\n'); app.exit(4); }, argv['editor-smoke'] ? 900000 : 240000);
  win.webContents.on('console-message', (e) => process.stdout.write('page: ' + (e.message || '') + '\n'));
  win.webContents.on('render-process-gone', (e, d) => process.stdout.write('renderer gone: ' + JSON.stringify(d) + '\n'));
  await new Promise(r => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const wait = async (code, what, ms) => {
    const t = Date.now(); let last = null;
    while (Date.now() - t < (ms || 60000)) { try { last = await js(code); if (last) return last; } catch (e) { last = String(e); } await sleep(150); }
    throw new Error('timed out waiting for ' + what + ' (last: ' + last + ')');
  };
  await wait('!!(window.SxPage && window.SxPage.ready())', 'the page');
  const result = { steps: [], ok: true };
  const step = (k, v) => { result.steps.push([k, v]); process.stdout.write('step ' + k + ' ' + JSON.stringify(v).slice(0, 200) + '\n'); };
  if (argv['self-test-out']) {
    const rep = await js('window.SxPage.runSelfTest().then(r => JSON.stringify(r))');
    const r = JSON.parse(rep);
    // the main process's own probes of the protocol (the page cannot fetch past its CSP)
    const a = await net.fetch(ORIGIN + '%2e%2e/main/main.js'), b = await net.fetch(ORIGIN + '..%2fmain%2fmain.js'), c = await net.fetch(ORIGIN + 'index.html');
    r.checks.push({ id: 'T8b', name: 'app:// refuses ".." and serves the page with its CSP', ok: a.status === 404 && b.status === 404 && c.status === 200 && c.headers.get('content-security-policy') === CSP,
                    detail: [a.status, b.status, c.status, c.headers.get('content-security-policy') === CSP ? 'CSP exact' : 'CSP differs'].join(' ') });
    const wp = win.webContents.getLastWebPreferences();
    r.checks.push({ id: 'T8c', name: 'the window\'s security settings', ok: wp.contextIsolation === true && wp.sandbox === true && wp.webSecurity === true && !wp.nodeIntegration && !wp.webviewTag,
                    detail: JSON.stringify({ contextIsolation: wp.contextIsolation, sandbox: wp.sandbox, webSecurity: wp.webSecurity, nodeIntegration: wp.nodeIntegration, webviewTag: !!wp.webviewTag }) });
    await js("location.href = 'https://spellext.invalid/', true");
    await sleep(1200);
    r.checks.push({ id: 'T8d', name: 'navigation away from the app is refused', ok: win.webContents.getURL() === ORIGIN + 'index.html', detail: win.webContents.getURL() });
    r.all_pass = r.checks.filter(x => x.ok !== null).every(x => x.ok);
    r.text = await js('window.SxPage.reportText(' + JSON.stringify(JSON.stringify(r)) + ')');
    write_report(argv['self-test-out'], r.text);
    step('selftest', { all_pass: r.all_pass, checks: r.checks.map(x => [x.id, x.ok]) });
    result.selftest = r;
    if (!r.all_pass) result.ok = false;
  }
  if (argv.shots) {
    const names = String(argv.open || 'F8FIRE,stage1_demo').split(',');
    const ticks = String(argv['shot-ticks'] || '0,6,10,14,20').split(',').map(Number);
    const rate = Number(argv['shot-rate'] || 15);
    const targets = Number(argv['shot-targets'] || 1);
    const plan = argv['shot-plan'] ? JSON.parse(fs.readFileSync(String(argv['shot-plan']), 'utf8')) : null;      // (0.6.0) the acceptance sheets: NAME -> its ticks
    if (argv.plain) await js('window.SxPage.setPlain(true)');
    for (const spec of names) {
      const [name, tg] = spec.split(':');           // NAME or NAME:TARGETS
      const nt = Number(tg || targets);
      const o = JSON.parse(await js('window.SxPage.openByName(' + JSON.stringify(name) + ', ' + nt + ', ' + rate + ').then(r => JSON.stringify(r))'));
      step('open_' + name, o);
      if (!o.ok) { result.ok = false; continue; }
      for (const t of (plan && plan[name] ? plan[name] : ticks)) {
        const s = JSON.parse(await js('window.SxPage.shot(' + t + ').then(r => JSON.stringify(r))'));
        if (!s.png) { step('shot_' + name + '_' + t, s); result.ok = false; continue; }
        const file = name + '_r' + rate + '_t' + nt + '_tick' + String(t).padStart(3, '0') + '.png';
        write_shot(argv.shots, file, Buffer.from(s.png.replace(/^data:image\/png;base64,/, ''), 'base64'));
        delete s.png;
        s.file = file;
        step('shot_' + name + '_' + t, s);
        (result.shots = result.shots || []).push(Object.assign({ name }, s));
      }
      const snd = JSON.parse(await js('window.SxPage.soundCheck().then(r => JSON.stringify(r))'));
      step('sound_' + name, snd);
      (result.sounds = result.sounds || []).push({ name, sounds: snd });
      if (!snd.every(x => x.decoded)) result.ok = false;
    }
    result.read = (await host.fx.call('opened')).ok;
  }
  if (argv['tail-check']) {                          // NAME: the end of playback lets the late sounds ring (S0_REVIEW_1 M2)
    const name = String(argv['tail-check']);
    const o = JSON.parse(await js('window.SxPage.openByName(' + JSON.stringify(name) + ', 1, 15).then(r => JSON.stringify(r))'));
    step('open_' + name, o);
    const t = o.ok ? JSON.parse(await js('window.SxPage.tailCheck().then(r => JSON.stringify(r))')) : { ok: false, refused: o.refused };
    step('tail_' + name, t);
    result.tail = Object.assign({ name }, t);
    if (t.ok === false) result.ok = false;
  }
  if (argv['editor-smoke']) await editor_smoke(js, step, result, host);
  if (argv['smoke-out']) write_report(argv['smoke-out'], JSON.stringify(result, null, 1) + '\n');
  clearTimeout(killer);
  app.exit(result.ok ? 0 : 1);
}

// (S1_PLAN 11.4) the editor's smoke: --editor-smoke STEPS (a JSON file: [[hook, ...args, {"shot": NAME, "page": true}]...]),
// each a window.SxPage hook; a step's result is recorded, a picture taken when asked (the view, or the whole page)
async function editor_smoke(js, step, result, host) {
  const steps = JSON.parse(fs.readFileSync(argv['editor-smoke'], 'utf8'));
  result.editor = [];
  for (const s of steps) {
    const [hook, ...args] = s;
    let opt = {};
    if (args.length && args[args.length - 1] && typeof args[args.length - 1] === 'object' && !Array.isArray(args[args.length - 1])) opt = args.pop();
    let r;
    const t0 = Date.now();
    process.stdout.write('editor step ' + hook + ' ...\n');
    try { r = JSON.parse(await js('Promise.resolve(window.SxPage.' + hook + '(' + args.map(a => JSON.stringify(a)).join(',') + ')).then(r => JSON.stringify(r === undefined ? null : r))')); }
    catch (e) { r = { ok: false, threw: String(e && e.message || e) }; }
    if (r && r.png) delete r.png;
    const shots = argv['editor-shots'];
    if (opt.shot && shots) {
      await sleep(120);
      // the whole page of the hidden window: kept hidden (stayHidden), repainted first; given up after 8 s
      let img = null;
      if (opt.page) {
        const wc = win_of(js);
        wc.invalidate();
        await sleep(250);
        img = await Promise.race([wc.capturePage(), sleep(8000).then(() => null)]);
        if (!img) process.stdout.write('page picture timed out: ' + opt.shot + '\n');
      }
      if (img) write_shot(shots, opt.shot + '.png', img.toPNG());
      else {
        const p = JSON.parse(await js("JSON.stringify({png: document.querySelector('#view').toDataURL('image/png')})"));
        write_shot(shots, opt.shot + '.png', Buffer.from(p.png.replace(/^data:image\/png;base64,/, ''), 'base64'));
      }
      r = Object.assign({ shot: opt.shot + '.png' }, r || {});
    }
    if (r && typeof r === 'object' && !Array.isArray(r)) r.ms = Date.now() - t0;
    step('editor_' + hook, r);
    result.editor.push([hook, args, r]);
    if (opt.expect && !(r && r[opt.expect.key] === opt.expect.value)) { result.ok = false; step('EXPECT_FAILED', { hook, want: opt.expect, got: r && r[opt.expect.key] }); }
  }
  result.read = (await host.fx.call('opened')).ok;
}
let the_win = null;
function win_of() { return the_win.webContents; }
