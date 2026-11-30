"""cut.py - extracted.inc from spellext.c: the DLL's pure reader blocks, cut the way the FF8 importer's native.cut does
(FF7FF8Fusion/Tools/ff8_importer/ff8imp/native.py, copied here so the importer is not imported):
  the text helpers from `static BOOL is_space(char c)` up to (not including) `static void encode_text_range`,
  the block between `EFFECT COPIES PURE BEGIN` and `EFFECT COPIES PURE END`,
  the block between `CAMERA TEXT PURE BEGIN */` and `CAMERA TEXT PURE END` (both marker lines kept).
The source is only read.

  python3 -I -B cut.py SPELLEXT_C OUT_INC
"""
import sys


def cut(src_text):
    lines = src_text.split('\n')
    out = []
    on = False
    for ln in lines:
        if ln.startswith('static BOOL is_space(char c)'): on = True
        if ln.startswith('static void encode_text_range'): on = False
        if on: out.append(ln)
    if not out: raise SystemExit('spellext.c: the text helpers (is_space) were not found')
    for begin, end in (('EFFECT COPIES PURE BEGIN', 'EFFECT COPIES PURE END'), ('CAMERA TEXT PURE BEGIN */', 'CAMERA TEXT PURE END')):
        on = False; n = 0
        for ln in lines:
            if begin in ln: on = True
            if on: out.append(ln); n += 1
            if on and end in ln and begin not in ln: on = False
        if not n: raise SystemExit('spellext.c: no %s block' % begin)
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    src = open(sys.argv[1], encoding='latin-1').read()
    with open(sys.argv[2], 'w', encoding='latin-1', newline='') as f:
        f.write(cut(src))
