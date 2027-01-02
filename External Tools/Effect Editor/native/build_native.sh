#!/bin/bash
# builds the cut (cut.py) and both sides of sxfx_core.c: wasm (app/wasm/sxfx.wasm + SOURCE) and native (native/out/sxfx_native)
#   native/build_native.sh [SPELLEXT_C]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-${SPELLEXT_C:-$HERE/../../../src/spellext.c}}"   # the repo's src/spellext.c
OUT="$HERE/out"; WASM_DIR="$HERE/../app/wasm"
mkdir -p "$OUT" "$WASM_DIR"
python3 -I -B "$HERE/cut.py" "$SRC" "$OUT/extracted.raw"
# the camera player's spline keeps its sums in `long double` (the x87's 80 bits); wasm has no such type without a soft-float
# library, so both builds (wasm and native, which must agree byte for byte) use `double`. The camera's eye and point are rounded to
# whole units, so this can differ from the game by one unit in a rare frame: the camera view is approximate (the editor says so).
sed 's/long double/double/g' "$OUT/extracted.raw" > "$OUT/extracted.inc"
cp "$HERE/sxfx_core.c" "$OUT/sxfx_core.c"
# wasm: no libc, no import, and NO --allow-undefined (a missing symbol fails the link)
clang --target=wasm32 -O2 -nostdlib -ffreestanding -fno-builtin -Wno-unused-function -Wno-unused-variable \
  -Wno-unused-but-set-variable -Wno-unused-const-variable -I "$OUT" -c "$OUT/sxfx_core.c" -o "$OUT/sxfx_core.o"
wasm-ld --no-entry --export-dynamic --initial-memory=67108864 --max-memory=134217728 -o "$OUT/sxfx.wasm" "$OUT/sxfx_core.o"
gcc -m32 -O2 -ftrivial-auto-var-init=zero -Wno-unused-function -Wno-unused-variable -Wno-unused-but-set-variable -I "$OUT" -I "$HERE" \
  -o "$OUT/sxfx_native" "$HERE/sxfx_native.c"
cp "$OUT/sxfx.wasm" "$WASM_DIR/sxfx.wasm"
{
  echo "spellext.c md5 $(md5sum "$SRC" | cut -c1-32)"
  echo "extracted.inc md5 $(md5sum "$OUT/extracted.raw" | cut -c1-32)   (the cut; built with long double -> double)"
  echo "sxfx_core.c md5 $(md5sum "$HERE/sxfx_core.c" | cut -c1-32)"
  echo "sxfx.wasm sha256 $(sha256sum "$WASM_DIR/sxfx.wasm" | cut -c1-64)"
} > "$WASM_DIR/SOURCE"
cat "$WASM_DIR/SOURCE"
ls -la "$WASM_DIR/sxfx.wasm" "$OUT/sxfx_native"
