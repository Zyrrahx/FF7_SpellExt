// exe.js (S3d) - read only, from the game's ff7_en.exe bytes: which [sound N] numbers the DLL can use (its
// sound_id_check, spellext.c b11fa857 13944-13975 / 17920-17950, ported: the loop dword FFNx reads at
// 00de0e8c + (N-1)*0x1c, with the size dword 8 bytes before it, inside ONE readable, not writable section; the loop dword
// 0 and the size at most 0x20000), and the DirectSound pan table at 00967860 (128 int32, hundredths of a dB).
export function pe_sections(d) {
  const u16 = o => d[o] | d[o + 1] << 8, u32 = o => (d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24) >>> 0;
  if (d.length < 0x40 || d[0] !== 0x4d || d[1] !== 0x5a) throw new Error('not an exe');
  const pe = u32(0x3c);
  if (pe + 24 > d.length || u32(pe) !== 0x4550) throw new Error('not a PE exe');
  const n = u16(pe + 6), opt = u16(pe + 20), base = u32(pe + 24 + 28), secs = [];
  for (let i = 0; i < n; i++) {
    const o = pe + 24 + opt + 40 * i;
    secs.push({ name: String.fromCharCode(...d.subarray(o, o + 8)).replace(/\0+$/, ''), start: base + u32(o + 12), end: base + u32(o + 12) + u32(o + 8), raw: u32(o + 20), rawsize: u32(o + 16), flags: u32(o + 36) });
  }
  const dword = a => { for (const s of secs) if (a >= s.start && a + 4 <= s.end) { const off = a - s.start; return off + 4 <= s.rawsize ? u32(s.raw + off) : 0; } return null; };
  return { secs, dword };
}
export function usable_sound_numbers(d) {
  const { secs, dword } = pe_sections(d);
  const ok = new Set();
  for (let n = 53848; n <= 58089; n++) {
    const at = 0x00de0e8c + (n - 1) * 0x1c;
    const s = secs.find(x => at - 8 >= x.start && at + 4 <= x.end);
    if (!s || (s.flags & 0x80000000) || !(s.flags & 0x40000000)) continue;
    if (dword(at) === 0 && dword(at - 8) <= 0x20000) ok.add(n);
  }
  return ok;
}
export function pan_table(d) {
  const { dword } = pe_sections(d);
  const t = [];
  for (let i = 0; i < 128; i++) { const v = dword(0x00967860 + 4 * i); if (v === null) return null; t.push(v | 0); }
  return t;
}
