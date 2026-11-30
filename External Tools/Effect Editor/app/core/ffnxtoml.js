// ffnxtoml.js - the five keys of FFNx.toml the sound route display needs (read only; the editor never writes it):
// use_external_sfx, external_sfx_path, external_sfx_ext, external_sfx_always_centered, ff7_fps_limiter.
export const KEYS = ['use_external_sfx', 'external_sfx_path', 'external_sfx_ext', 'external_sfx_always_centered', 'ff7_fps_limiter'];
export function read_ffnx(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const ln = raw.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(ln);
    if (!m || !KEYS.includes(m[1])) continue;
    let v = m[2].trim();
    if (v === 'true') v = true; else if (v === 'false') v = false;
    else if (/^-?\d+$/.test(v)) v = Number(v);
    else if (/^".*"$/.test(v)) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}
// the route line shown for one sound (S0_PLAN 4)
export function route_line(route, id, ffnx, modDir) {
  if (route === 2) {
    // FFNx: <mod>/base/<external_sfx_path>/<id>.<external_sfx_ext>, written with the mod path's own separator
    const sep = modDir && !modDir.includes('\\') ? '/' : '\\';
    const sub = String(ffnx && typeof ffnx.external_sfx_path === 'string' && ffnx.external_sfx_path ? ffnx.external_sfx_path : 'sfx').replace(/[\\/]+/g, sep);
    const ext = ffnx && typeof ffnx.external_sfx_ext === 'string' && ffnx.external_sfx_ext ? ffnx.external_sfx_ext : 'ogg';
    const file = (modDir ? modDir.replace(/[\\/]+$/, '') : '<mod>') + sep + 'base' + sep + sub + sep + id + '.' + ext;
    if (ffnx && ffnx.use_external_sfx === false) return '[sound ' + id + '] plays ' + file + ' only through FFNx\'s external sounds: silent on this install (use_external_sfx = false in FFNx.toml); the DLL logs it once.';
    const here = ffnx && ffnx.use_external_sfx === true ? 'here: use_external_sfx = true, read from FFNx.toml' : 'FFNx.toml not read: whether it plays depends on use_external_sfx';
    return '[sound ' + id + '] plays ' + file + ' through FFNx\'s external sounds (' + here + '; no D1). Without external sounds it is silent; the DLL logs it once.' +
      (ffnx && ffnx.external_sfx_always_centered === false ? ' Panned (external_sfx_always_centered = false).' : ffnx && ffnx.external_sfx_always_centered === true ? ' Always centred (external_sfx_always_centered = true).' : '');
  }
  if (route === 1) return 'the game\'s own sound ' + id + ' (audio.dat).';
  return 'not played: sound ' + id + ' is neither a game sound (1-751) nor a [sound N] handle.';
}
