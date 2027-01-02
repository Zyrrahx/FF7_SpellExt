// paths.js - the app:// protocol (only files under renderer/, '..' refused, 404 otherwise), the page's
// Content-Security-Policy (SpellExt Config's, exactly), the URL filter (no remote content) and the command line.
// Plain functions, no Electron: the unit tests run them under node.
import fs from 'node:fs';
import nodePath from 'node:path';

export const ORIGIN = 'app://spellext/';
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
                   "connect-src 'none'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

export function serve_path(renderer_dir, url_string) {
  const nf = { status: 404, type: 'text/plain; charset=utf-8', body: 'not found' };
  let u;
  try { u = new URL(url_string); } catch (e) { return nf; }
  if (u.protocol !== 'app:' || u.host !== 'spellext') return nf;
  let p;
  try { p = decodeURIComponent(u.pathname); } catch (e) { return nf; }
  if (p === '/' || p === '') p = '/index.html';
  if (p.indexOf('\0') >= 0 || p.indexOf('\\') >= 0 || p.split('/').some(x => x === '..' || x === '.')) return nf;
  const ext = nodePath.extname(p).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(TYPES, ext)) return nf;
  const root = nodePath.resolve(renderer_dir);
  const file = nodePath.resolve(root, '.' + p);
  if (!file.startsWith(root + nodePath.sep)) return nf;
  let st;
  try { st = fs.statSync(file); } catch (e) { return nf; }
  if (!st.isFile()) return nf;
  return { status: 200, type: TYPES[ext], body: fs.readFileSync(file) };
}

// "no remote content": the only URLs a request may name (session.webRequest.onBeforeRequest cancels the rest)
export function url_allowed(url) {
  const s = String(url);
  return s.startsWith(ORIGIN) || s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('devtools:') || s.startsWith('chrome-error:');
}

// --config DIR, --game DIR, --self-test-out FILE, --shots DIR, --open NAMES, --shot-ticks LIST, --shot-rate N,
// --shot-targets N (each as "--x V" or "--x=V"); anything else is left alone
export function parse_argv(args) {
  const out = { config: null, game: null, 'self-test-out': null, shots: null, open: null, 'shot-ticks': null, 'shot-rate': null,
                'shot-targets': null, 'smoke-out': null, 'tail-check': null, 'project-dir': null, 'export-dir': null, 'editor-smoke': null, 'editor-shots': null, 'sound-files': null, 'asset-files': null, plain: null, 'shot-plan': null };   // (S4) asset-files: the hidden runs' import dialogs   // (S3) sound-files: the hidden runs' Import... answers
  for (let i = 0; i < args.length; i++) {
    const m = /^--(config|game|self-test-out|shots|open|shot-ticks|shot-rate|shot-targets|smoke-out|tail-check|project-dir|export-dir|editor-smoke|editor-shots|sound-files|asset-files|plain|shot-plan)(?:=(.*))?$/.exec(args[i]);
    if (!m) continue;
    if (m[2] !== undefined) out[m[1]] = m[2];
    else if (i + 1 < args.length) out[m[1]] = args[++i];
  }
  return out;
}
