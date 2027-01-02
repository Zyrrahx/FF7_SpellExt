// fighters.js - (S4, the user's request: "ways to remove the preview cloud placeholders") the preview's stand-in
// fighters: which are DRAWN, and how. Pure (no DOM, no GL): the tests import it under node.
//   THE RULE (S4_PLAN 7.3): hiding a fighter only stops drawing it. scene() always returns every actor at its place, with
//   its bones, whatever is shown: at=, bone=, each= and the sound's pan read those places, so the effect's own numbers
//   (the frame table, the places, the pan) never change. The switches and the look reach draw_actors / draw_hits only;
//   they never reach the worker (fx.frames takes the target count alone).
//   groups: caster = slot 0; other party = slots 1-2; targets = slots 4..3+n; bystander = slot 4+n (an enemy that is not a
//   target; none with 6 targets, placement.js)
import * as P from './placement.js';

export const LOOKS = Object.freeze(['cloud', 'markers', 'none']);
// (0.6.0) model: the caster's model, '' = the Cloud stand-in, else an enemies\NAME\model folder of the opened config (a script that names bone 25 of its caster needs a caster that has one)
export const DEFAULT_FIGHTERS = Object.freeze({ caster: true, party: true, targets: true, bystander: true, hits: true, look: 'cloud', model: '' });
export const NOTE = 'Hiding a fighter only stops drawing it. It still stands where it is: at=, bone=, each= and the sound\'s pan use its place, so the effect\'s numbers do not change.';

// a settings / project value made safe: every field checked, the defaults for the rest
export function clean(v) {
  const d = Object.assign({}, DEFAULT_FIGHTERS);
  if (!v || typeof v !== 'object') return d;
  for (const k of ['caster', 'party', 'targets', 'bystander', 'hits']) if (typeof v[k] === 'boolean') d[k] = v[k];
  if (LOOKS.includes(v.look)) d.look = v.look;
  if (typeof v.model === 'string' && /^[A-Za-z0-9_-]{0,60}$/.test(v.model)) d.model = v.model;
  return d;
}
export const all_hidden = f => !f.caster && !f.party && !f.targets && !f.bystander && !f.hits;
export function hide_all(f, hide) { return Object.assign({}, f, { caster: !hide, party: !hide, targets: !hide, bystander: !hide, hits: !hide }); }

export function groups(n) {
  const g = { caster: [0], party: [1, 2], targets: [], bystander: [] };
  for (let i = 0; i < n; i++) g.targets.push(4 + i);
  if (4 + n <= 9) g.bystander.push(4 + n);
  return g;
}
export function label_of(slot, n) {
  if (slot === 0) return 'C';
  if (slot === 1 || slot === 2) return 'P' + slot;
  if (slot >= 4 && slot < 4 + n) return 'T' + (slot - 3);
  return 'B';
}
// the scene: EVERY actor (the effect's places), and the slots drawn
export function scene(party, n, f, caster_party) {
  const actors = P.actors(party, n, true, caster_party);
  const fx = clean(f), g = groups(n);
  const drawn = fx.look === 'none' ? [] : Object.keys(actors).map(Number).filter(s => (g.caster.includes(s) && fx.caster) || (g.party.includes(s) && fx.party) ||
                                                                                    (g.targets.includes(s) && fx.targets) || (g.bystander.includes(s) && fx.bystander));
  return { actors, drawn, look: fx.look, hits: fx.hits };
}

// the bones the script's draws name at an actor (for the Markers look's dots): from the frame table's sprite and model draws
export function bones_named(frames) {
  const out = new Set();
  for (const fr of frames || []) for (const d of fr.d || []) {
    const b = d[0] === 1 ? d[P.SPRITE.bone] : d[0] === 4 ? d[P.MODEL.bone] : null;
    if (Number.isInteger(b) && b >= 0 && b < 64) out.add(b);
  }
  return [...out].sort((a, b) => a - b);
}

// (0.6.0) how many bones a script needs of its caster and of its targets: a draw at the caster (pass 0) or a path's start (at=path, start=) needs the caster's joint, a draw at a target (pass 4..14) or
// at the centre of the targets (pass 10) the targets' joint. face=bone names the joint + 1. bone=ground / random (< 0) needs none. Returns { caster, targets } (joint counts) and which lines ask for them.
export function bones_needed(frames) {
  const o = { caster: 0, targets: 0, caster_lines: new Set(), targets_lines: new Set() };
  const want = (who, n, line) => { if (n > o[who]) o[who] = n; if (n > 0) o[who + '_lines'].add(line); };
  for (const fr of frames || []) for (const d of fr.d || []) {
    const F = d[0] === 1 ? P.SPRITE : d[0] === 4 ? P.MODEL : null; if (!F || d[F.cut]) continue;
    const t = d[F.pass], bone = d[F.bone], line = d[2];
    if (d[0] === 4 && (d[F.face] & P.FACE_BONE) && t < 15) { want(t === 0 ? 'caster' : 'targets', bone, line); continue; }
    if (d[F.at] === P.AT_PATH) { want('caster', d[F.start] + 1, line); if (t >= 4 && t <= 14 && bone >= 0) want('targets', bone + 1, line); if (t === 10 && bone >= 0) want('targets', bone + 1, line); continue; }
    if (bone < 0 || d[F.at] === 3 || d[F.at] === 4 || t === P.PASS_SCREEN || t === P.PASS_ARENA) continue;
    if (t === 0) want('caster', bone + 1, line); else if ((t >= 4 && t <= 14) || t === P.PASS_CENTRE) want('targets', bone + 1, line);
  }
  return { caster: o.caster, targets: o.targets, caster_lines: [...o.caster_lines].sort((a, b) => a - b), target_lines: [...o.targets_lines].sort((a, b) => a - b) };
}

// a tiny stroke font (C, P, T, B and the digits) on a 4 x 6 grid
const GLYPH = {
  C: [[4, 0, 0, 0], [0, 0, 0, 6], [0, 6, 4, 6]], P: [[0, 6, 0, 0], [0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3]], T: [[0, 0, 4, 0], [2, 0, 2, 6]],
  B: [[0, 0, 0, 6], [0, 0, 3, 0], [3, 0, 4, 1], [4, 1, 4, 2], [4, 2, 3, 3], [0, 3, 3, 3], [3, 3, 4, 4], [4, 4, 4, 5], [4, 5, 3, 6], [3, 6, 0, 6]],
  0: [[0, 0, 4, 0], [4, 0, 4, 6], [4, 6, 0, 6], [0, 6, 0, 0]], 1: [[2, 0, 2, 6], [1, 1, 2, 0]], 2: [[0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 6], [0, 6, 4, 6]],
  3: [[0, 0, 4, 0], [4, 0, 4, 6], [4, 6, 0, 6], [0, 3, 4, 3]], 4: [[0, 0, 0, 3], [0, 3, 4, 3], [4, 0, 4, 6]], 5: [[4, 0, 0, 0], [0, 0, 0, 3], [0, 3, 4, 3], [4, 3, 4, 6], [4, 6, 0, 6]],
  6: [[4, 0, 0, 0], [0, 0, 0, 6], [0, 6, 4, 6], [4, 6, 4, 3], [4, 3, 0, 3]],
};
// the Markers look of one actor as world-space line pairs [[a, b, colour]]: a box as high as the stand-in, a floor
// disc, a facing tick, the label above it (screen-facing: built with the camera's axes), the named bones' dots
export function marker_lines(a, label, cam, bones, colour) {
  const L = [], c = colour || [1, 0.85, 0.3, 1];
  const half = 160, h = a.height || 1000, cs = Math.cos(a.turn), sn = Math.sin(a.turn);
  const at = (x, y, z) => [a.pos[0] + cs * x + sn * z, a.pos[1] + y, a.pos[2] - sn * x + cs * z];
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    L.push([at(x0, 0, z0), at(x1, 0, z1), c], [at(x0, -h, z0), at(x1, -h, z1), c], [at(x0, 0, z0), at(x0, -h, z0), c]);
  }
  for (let i = 0; i < 24; i++) { const t0 = i / 24 * Math.PI * 2, t1 = (i + 1) / 24 * Math.PI * 2; L.push([at(300 * Math.cos(t0), -2, 300 * Math.sin(t0)), at(300 * Math.cos(t1), -2, 300 * Math.sin(t1)), c]); }
  L.push([at(0, -2, 0), at(0, -2, -460), [1, 0.4, 0.3, 1]]);           // facing: a party member at facing 0 looks toward -z
  if (cam) {
    const X = cam.R[0], Y = cam.R[1], k = 34, top = [a.pos[0], -h - 120, a.pos[2]];
    let x = -(label.length * 5 - 1) * k / 2;
    for (const ch of label) {
      for (const [x0, y0, x1, y1] of GLYPH[ch] || []) {
        const p = (gx, gy) => [top[0] + X[0] * (x + gx * k) + Y[0] * (gy - 6) * k, top[1] + X[1] * (x + gx * k) + Y[1] * (gy - 6) * k, top[2] + X[2] * (x + gx * k) + Y[2] * (gy - 6) * k];
        L.push([p(x0, y0), p(x1, y1), [1, 1, 1, 1]]);
      }
      x += 5 * k;
    }
  }
  for (const b of bones || []) {
    const q = a.bones[Math.min(b, a.bones.length - 1)];
    if (!q) continue;
    for (const d of [[40, 0, 0], [0, 40, 0], [0, 0, 40]]) L.push([[q[0] - d[0], q[1] - d[1], q[2] - d[2]], [q[0] + d[0], q[1] + d[1], q[2] + d[2]], [0.4, 1, 0.6, 1]]);
  }
  return L;
}
