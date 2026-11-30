# literals.py CUT OUT [REFERENCE_DLL]: the string literals (16+ characters, no escapes) of the wasm cut, C comments left out, for the
# editor's feature detection (core/features.js; S2_PLAN 5). Read only on CUT; writes OUT (wasm/literals.json).
import json, sys
src = open(sys.argv[1], 'rb').read().decode('latin-1')
lits, i, n = [], 0, len(src)
while i < n:
    c = src[i]
    if src.startswith('//', i):
        j = src.find('\n', i); i = n if j < 0 else j
    elif src.startswith('/*', i):
        j = src.find('*/', i + 2); i = n if j < 0 else j + 2
    elif c == "'":
        j = i + 1
        while j < n and src[j] != "'":
            j += 2 if src[j] == '\\' else 1
        i = j + 1
    elif c == '"':
        j, s = i + 1, []
        while j < n and src[j] != '"':
            if src[j] == '\\': s.append(src[j:j + 2]); j += 2
            else: s.append(src[j]); j += 1
        t = ''.join(s).replace('\\\\', '\\').replace('\\"', '"')
        if '\\' not in t and len(t) >= 16 and '\n' not in t: lits.append(t)
        i = j + 1
    else:
        i += 1
out = sorted(set(lits))
# a literal the compiler left out of the reference build (dead code) is kept apart, so the fast path can say "all"
dropped = []
if len(sys.argv) > 3:
    import hashlib
    ref = open(sys.argv[3], 'rb').read()
    dropped = [s for s in out if s.encode('latin-1') not in ref]
    out = [s for s in out if s not in dropped]
    refname = hashlib.md5(ref).hexdigest()[:8]
else:
    refname = None
json.dump({'from': 'native/out/extracted.inc (the cut of spellext.c)', 'reference_dll_md5': refname, 'count': len(out), 'literals': out,
           'not_in_reference_build': dropped}, open(sys.argv[2], 'w'), indent=0)
print('literals', len(out), 'left out (not in the reference build):', len(dropped))
