// procs.js - the running-game refusal (S2_PLAN 6; the user's rule: install only while FF7, 7th Heaven and Wine are not
// running). One exported assert_not_running() with NO parameters: no setting, flag, environment variable or route skips
// it. It fails closed: when the list cannot be read, the command fails or times out, or the editor's own process is not
// in the list, the install is refused. The pure parts (scan_proc on a /proc-like tree, parse_tasklist on its CSV) are
// exported for the tests, which never start any of these programs.
import fs from 'node:fs';
import nodePath from 'node:path';
import { execFileSync } from 'node:child_process';

export class RunningRefused extends Error { constructor(m, hits) { super(m); this.name = 'RunningRefused'; this.hits = hits || []; } }

// Linux: every name of a process (its comm, its argv[0]'s last part after / or \) is matched, ignoring case
export const LINUX_PATTERNS = Object.freeze([
  { re: /^ff7.*\.exe$/i, what: 'FF7' },
  { re: /^7th ?heaven(\.exe)?$/i, what: '7th Heaven' },
  { re: /^wine/i, what: 'Wine' },
  { re: /\.exe$/i, what: 'a Windows program (Wine)' },
]);
export const WINDOWS_PATTERNS = Object.freeze([
  { re: /^ff7.*\.exe$/i, what: 'FF7' },
  { re: /^7th ?heaven\.exe$/i, what: '7th Heaven' },
]);
export function match(name, patterns) {
  for (const p of patterns) if (p.re.test(name)) return p.what;
  return null;
}

const base_of = s => { const parts = String(s).split(/[\\/]/); return parts[parts.length - 1]; };

// scan a /proc-like tree: {procs: [{pid, names}], error}
export function scan_proc(root, readdir, readfile) {
  const rd = readdir || (p => fs.readdirSync(p));
  const rf = readfile || (p => fs.readFileSync(p));
  let entries;
  try { entries = rd(root); } catch (e) { return { procs: [], error: 'the process list (' + root + ') cannot be read: ' + e.message }; }
  const procs = [];
  for (const n of entries) {
    if (!/^[0-9]+$/.test(n)) continue;
    const names = [];
    try { const c = rf(nodePath.join(root, n, 'comm')).toString('utf8').replace(/\n$/, ''); if (c) names.push(c); } catch (e) { /* gone meanwhile */ }
    try {
      const raw = rf(nodePath.join(root, n, 'cmdline')).toString('utf8');
      const a0 = raw.split('\0')[0];
      if (a0) { const b = base_of(a0); if (b && !names.includes(b)) names.push(b); }
    } catch (e) { /* gone or not ours to read */ }
    procs.push({ pid: Number(n), names });
  }
  return { procs, error: null };
}

// tasklist /FO CSV /NH: "Image Name","PID","Session Name","Session#","Mem Usage" per row (no header)
export function parse_tasklist(text) {
  const rows = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = [];
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"') {
        let j = i + 1, s = '';
        for (;;) { const k = line.indexOf('"', j); if (k < 0) { s += line.slice(j); j = line.length; break; } s += line.slice(j, k); if (line[k + 1] === '"') { s += '"'; j = k + 2; } else { j = k + 1; break; } }
        f.push(s); i = j;
        if (line[i] === ',') i++;
      } else { const k = line.indexOf(',', i); const e = k < 0 ? line.length : k; f.push(line.slice(i, e)); i = e + 1; }
    }
    if (f.length >= 2 && /^[0-9]+$/.test(f[1])) rows.push({ pid: Number(f[1]), names: [f[0]] });
  }
  return rows;
}

// the verdict on a list: {ok, hits: [{pid, name, what}], own_seen, message}
export function verdict(procs, own, patterns, error) {
  if (error) return { ok: false, hits: [], own_seen: false, message: 'not installed: ' + error + ' (the check fails closed)' };
  const hits = [];
  for (const p of procs) for (const n of p.names) { const w = match(n, patterns); if (w) { hits.push({ pid: p.pid, name: n, what: w }); break; } }
  const own_seen = procs.some(p => p.pid === own);
  if (!procs.length || !own_seen) return { ok: false, hits, own_seen, message: 'not installed: the process list does not show the editor itself (pid ' + own + '): it cannot be trusted (the check fails closed)' };
  if (hits.length) {
    // the most telling first (FF7, 7th Heaven, Wine itself, then any Windows program), at most 4 named
    const rank = h => patterns.findIndex(p => p.what === h.what);
    const shown = hits.slice().sort((a, b) => rank(a) - rank(b) || a.pid - b.pid).slice(0, 4);
    return { ok: false, hits, own_seen, message: 'not installed: ' + shown.map(h => h.name + ' (pid ' + h.pid + ')').join(', ') + (hits.length > 4 ? ' and ' + (hits.length - 4) + ' more Windows program(s)' : '') +
                                   (hits.length === 1 ? ' is' : ' are') + ' running: close FF7, 7th Heaven and every Wine program first' };
  }
  return { ok: true, hits, own_seen, message: 'FF7, 7th Heaven, Wine: none running (' + procs.length + ' processes checked)' };
}

// this computer's list now: {platform, procs, error}
export function list_now() {
  if (process.platform === 'win32') {
    const exe = nodePath.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', 'tasklist.exe');
    try {
      const out = execFileSync(exe, ['/FO', 'CSV', '/NH'], { timeout: 10000, windowsHide: true, maxBuffer: 16 << 20 });
      return { platform: 'win32', procs: parse_tasklist(out.toString('latin1')), error: null };
    } catch (e) { return { platform: 'win32', procs: [], error: 'tasklist failed: ' + (e && e.message || e) }; }
  }
  const r = scan_proc('/proc');
  return { platform: process.platform, procs: r.procs, error: r.error };
}

// the check as the install core calls it (no parameters): the verdict, or throws RunningRefused
export function check_now() {
  const l = list_now();
  return verdict(l.procs, process.pid, l.platform === 'win32' ? WINDOWS_PATTERNS : LINUX_PATTERNS, l.error);
}
export function assert_not_running() {
  const v = check_now();
  if (!v.ok) throw new RunningRefused(v.message, v.hits);
  return v;
}
