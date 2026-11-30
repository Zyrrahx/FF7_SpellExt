// reading.js - what the worker does with the texts of one effect on each edit (S1_PLAN 4.2). Pure (the wasm and the
// texts in; no file is read here): the section read by effect_file_parse behind a header line (the wasm `section`), the
// script read THE DLL'S WAY with that section's loop keys (`script_ed`), every problem of both (`problems_all`).
// A refused script gives the reader NO items (spellext.c nfx_parse_loop's end: `if (!s->usable) s->count = 0`), so when
// there are refusals the script is read again with each refused line blanked (spaces of the same length: the line
// numbers kept), up to 3 times (a later refusal may only show once an earlier line is gone); the lines refused in any
// pass are marked and the rest give the preview, under "the DLL would play none of this".

export const latin1_bytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
const asText = (x) => {
  if (typeof x === 'string') return x;
  let s = '';
  for (let i = 0; i < x.length; i += 8192) s += String.fromCharCode.apply(null, Array.from(x.subarray(i, i + 8192)));
  return s;
};

// the one-section text the wasm reads: the header (the project's number) on its own line, then the section's lines
export function section_text(number, body) {
  const n = Number.isInteger(number) ? number : 0x600;
  return '[effect 0x' + n.toString(16) + ']\r\n' + asText(body || '');
}

// the script's text with the given 1-based lines blanked (the same bytes but spaces; CR and LF kept)
export function blank_lines(text, lines) {
  if (!lines.size) return text;
  const parts = text.split('\n');
  for (const ln of lines) {
    const i = ln - 1;
    if (i < 0 || i >= parts.length) continue;
    parts[i] = parts[i].replace(/[^\r]/g, ' ');
  }
  return parts.join('\n');
}

export function verdict_text(name, s, base) {
  if (s.usable && !s.refusals) return 'usable: plays effects\\' + name + '.txt: ' + s.files + ' file(s), ' + s.length + ' frames, ' + s.lines + ' timeline line(s)';
  const b = base >= 0 ? base : 0;
  return 'not used: its spells play effect ' + b.toString(16).padStart(2, '0') + ' (base)';
}

// read one effect: {section, script, problems: [[line, refusal, text]], section_problems, refused: [lines], preview,
// preview_text, verdict, ok}
export function read_effect(sx, script_text, section_body, number) {
  const st = section_text(number, section_body);
  const sec = sx.section(latin1_bytes(st));
  const sall = sx.problemsAll();
  // the section's lines are the SectionDoc's lines + 1 (the header line)
  const section_problems = sall.all.map(([l, r, t]) => [Math.max(0, l - 1), r, t]);
  const text = asText(script_text);
  let s = sx.scriptEd(latin1_bytes(text));
  const first = s;
  const problems = sx.problemsAll().all;
  // "past the effect's length" follows from any other refusal in a script with a loop part (the reader runs the loop
  // check only while the script is usable, so the loop part's lines fall past the length): such lines are blanked only
  // when nothing else is refused, and the ones that clear once the others are blanked are `follows` (shown amber)
  const PAST = "this frame is past the effect's length";
  let preview = s, preview_text = text, passes = 1, whole = false, cur = problems;
  const blanked = new Set();
  while (!(preview.usable && !preview.refusals) && passes < 5) {
    const ref = cur.filter(p => p[1]);
    if (!ref.length || ref.some(p => p[0] <= 0)) { whole = true; break; }
    const primary = new Set(ref.filter(p => !p[2].startsWith(PAST)).map(p => p[0]));
    const take = primary.size ? primary : new Set(ref.map(p => p[0]));
    for (const l of take) blanked.add(l);
    preview_text = blank_lines(text, blanked);
    preview = sx.scriptEd(latin1_bytes(preview_text));
    cur = sx.problemsAll().all;
    passes++;
  }
  const refused = new Set(blanked);
  if (!(preview.usable && !preview.refusals)) for (const p of cur) if (p[1]) refused.add(p[0]);
  // every problem of the first pass, marked when it only followed from another line; the ones a later pass found too
  const marked = problems.map(p => (p[1] && !refused.has(p[0]) ? [p[0], 0, p[2] + ' (this follows from a refusal on another line)', 'follows'] : p));
  const later = [];
  if (passes > 1) for (const p of cur) if (p[1] && !problems.some(q => q[0] === p[0] && q[2] === p[2])) later.push(p.concat(['later']));
  const ok = !!(first.usable && !first.refusals);
  const shown = !!(preview.usable && !preview.refusals);
  return { section: sec, section_problems, script: first, problems: marked.concat(later), refused: [...refused].sort((a, b) => a - b),
           preview: shown ? preview : null, preview_text: shown ? preview_text : null, passes, whole_refused: whole,
           verdict: verdict_text(sec.name || '?', first, sec.base), ok, section_ok: !!(sec.count && sec.usable) };
}
