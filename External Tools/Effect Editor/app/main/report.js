// report.js - the only files the app writes besides settings.json: the Self-test report (a path the user chose in the
// save dialog, or --self-test-out on the command line) and the test pictures of --shots (a folder named on the command
// line). Nothing here writes into the game, the mod or the config.
import fs from 'node:fs';
import nodePath from 'node:path';

export function write_report(path, text) { fs.writeFileSync(path, text); return path; }
export function write_shot(dir, name, png_bytes) {
  if (!/^[A-Za-z0-9_.-]{1,80}\.png$/.test(name)) throw new Error('not a picture name: ' + name);
  fs.mkdirSync(dir, { recursive: true });
  const p = nodePath.join(dir, name);
  fs.writeFileSync(p, png_bytes);
  return p;
}
