// consent.js - may a hidden run answer main's install consent dialog? (S2_PLAN 11, risk 9: the smoke's answer must
// never become a way round consent). Only the editor smoke (--editor-smoke) and only for a target whose realpath lies
// under the smoke's own root: the folder holding its --project-dir. Everything else: no (the dialog's Cancel).
import fs from 'node:fs';
import nodePath from 'node:path';

export function smoke_may_answer(argv, target) {
  if (!argv || !argv['editor-smoke'] || !argv['project-dir'] || typeof target !== 'string') return false;
  let root, real;
  try { root = fs.realpathSync.native(nodePath.dirname(nodePath.resolve(argv['project-dir']))); real = fs.realpathSync.native(target); } catch (e) { return false; }
  const r = nodePath.relative(root, real);
  return !!r && !r.startsWith('..') && !nodePath.isAbsolute(r);
}
