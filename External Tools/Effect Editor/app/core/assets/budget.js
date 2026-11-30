// budget.js - (S4) the particle baker's budgets, from the DLL's own numbers (S4_PLAN 4.4; DESIGN risk 9): the script read
// by the wasm (its timeline lines, at most 2,048 with everything else: NFX_ITEMS_MAX) and its frame table for 1 to 6
// targets (at most 128 sprite draws in any update: NFX_DRAWS_MAX; an at=target line is one draw a target).
//   bake_budget(sx, script_text) -> {ok, lines, items_max, per: [{targets, draws, frame}], over: [..], problem}
export const DRAWS_MAX = 128, ITEMS_MAX = 2048;
export function bake_budget(sx, text) {
  const b = Buffer.from(text, 'latin1');
  const s = sx.scriptEd(b);
  if (!s.usable || s.refusals) { const p = (s.problems || []).find(q => q.refusal) || {}; return { ok: false, problem: 'the script with the block is refused: line ' + (p.line || 0) + ': ' + (p.text || 'not usable') }; }
  const per = [], over = [];
  const lines = (s.items || []).length;
  if (lines > ITEMS_MAX) over.push(lines + ' timeline lines (at most 2,048)');
  for (let t = 1; t <= 6; t++) {
    sx.scriptEd(b);
    sx.framesBegin(((1 << t) - 1) << 4, 0);
    const end = sx.framesEnd();
    let draws = 0, at = 0;
    for (let f = 0; f < end; f++) { const fr = sx.frame(f); if (!fr.d) continue; const n = fr.d.filter(d => d[0] === 1).length; if (n > draws) { draws = n; at = f; } }
    per.push({ targets: t, draws, frame: at });
    if (draws > DRAWS_MAX) over.push('at ' + t + ' target(s) frame ' + at + ' draws ' + draws + ' sprites (at most 128)');
  }
  return { ok: over.length === 0, lines, per, over };
}
