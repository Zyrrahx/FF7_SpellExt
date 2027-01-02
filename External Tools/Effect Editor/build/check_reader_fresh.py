"""check_reader_fresh.py - tells when the editor's reader (app/wasm/sxfx.wasm) is OLDER than the DLL's source.
The reader is cut out of the DLL's spellext.c (native/cut.py) and built to wasm; app/wasm/SOURCE keeps the md5 of the
cut (extracted.inc) it was built from. This cuts the given source the same way and compares.
    python3 -I -B build/check_reader_fresh.py [SPELLEXT_C]      exit 0: same; 1: the reader is older (rebuild with native/build_native.sh); 2: cannot check
SPELLEXT_C defaults to $SPELLEXT_C, else the repository's src/spellext.c."""
import hashlib, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'native')); sys.dont_write_bytecode = True
import cut
DEFAULT = os.path.join(ROOT, '..', '..', 'src', 'spellext.c')
src = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('SPELLEXT_C', DEFAULT)
if not os.path.isfile(src):
    print('cannot check: no DLL source at %s (give its spellext.c as the argument)' % src); sys.exit(2)
want = None
for ln in open(os.path.join(ROOT, 'app', 'wasm', 'SOURCE')):
    m = re.match(r'extracted\.inc md5 ([0-9a-f]{32})', ln)
    if m: want = m.group(1)
if not want: print('cannot check: app/wasm/SOURCE has no extracted.inc md5'); sys.exit(2)
got = hashlib.md5(cut.cut(open(src, encoding='latin-1').read()).encode('latin-1')).hexdigest()
if got == want: print('the editor\'s reader is the DLL source\'s (extracted.inc md5 %s)' % got); sys.exit(0)
print('THE EDITOR\'S READER IS OLDER THAN THE DLL\'S SOURCE: the source now cuts to md5 %s, the reader was built from %s.' % (got, want))
print('Rebuild: native/build_native.sh %s   (then run the tests)' % src); sys.exit(1)
