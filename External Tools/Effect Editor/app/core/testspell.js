// testspell.js - the test spell's keys from the TARGET (S2_PLAN 9; the Spells readme): name "Test " + the source
// (31 at most), description (95), base and camera_single / camera_multi from the first spell of the target naming the
// origin effect (F8FIRE: [3030] 0x1b, 0x1a0), else base 0x1b Fire; mp 1; animation (and animation_all); materia = any
// (every character gets it, with the Magic command: CODE spell_granted 2336, fill_magic_slots_hook 2562-2575).
import * as G from './shared/grammar.js';

const hex = n => '0x' + n.toString(16);
export const parse = v => { if (v === undefined || v === null) return null; const s = String(v).trim(); const m = /^(0x[0-9a-f]+|\d+)$/i.exec(s); return m ? (/^0x/i.test(s) ? parseInt(s, 16) : parseInt(s, 10)) : null; };
// fx: {number, name, source}; all: the "all" effect or null; origin_number: the origin effect's number or null
// the first spell naming the origin effect gives base and cameras
export function spell_keys(view, number, fx, all, origin_number) {
  const text = (view.ini('FF7_SpellExt_Spells.ini') || Buffer.alloc(0)).toString('latin1');
  let found = null, cur = null;
  for (const l of G.lines(text)) {
    const b = text.slice(l.start, l.stop), stop = G.comment_stop(b, 0, b.length), [s, e] = G.trim(b, 0, stop);
    if (s === e) continue;
    const h = /^\[\s*(\d+)\s*\]/.exec(b.slice(s, e));
    if (h) { if (found) break; cur = { number: Number(h[1]), keys: {} }; continue; }
    if (!cur) continue;
    const [ks, ke, vs, ve, eq] = G.split_key(b, s, e);
    if (!eq) continue;
    const k = b.slice(ks, ke).toLowerCase(), v = b.slice(vs, ve).trim();
    cur.keys[k] = v;
    if ((k === 'animation' || k === 'animation_all') && origin_number !== null && parse(v) === origin_number) found = cur;
  }
  const base = found && parse(found.keys.base) !== null && parse(found.keys.base) <= 0x7f ? parse(found.keys.base) : 0x1b;
  return { number, name: 'Test ' + fx.source, description: 'TEST (SpellExt Effect Editor): effect ' + hex(fx.number) + ' ' + fx.name, base, animation: fx.number,
           animation_all: all ? all.number : null, camera_single: found ? parse(found.keys.camera_single) : null, camera_multi: found ? parse(found.keys.camera_multi) : null,
           from_spell: found ? found.number : null };
}
