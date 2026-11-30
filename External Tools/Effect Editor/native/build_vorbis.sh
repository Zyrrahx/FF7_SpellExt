#!/bin/bash
# (S3a) builds app/wasm/sxv.wasm: the Vorbis ENCODER, libvorbis 1.3.7 + libogg 1.3.6 (the xiph release tarballs in
# native/vendor/, sha256 pinned here and equal to xiph's SHA256SUMS) with clang --target=wasm32 + wasm-ld alone (no
# emscripten, no wasi-libc). The libc pieces are native/vorbis/inc + shim.c; seven transcendental math functions are
# imported from the host (JS Math). No network: a missing tarball fails unless --fetch is given (then curl, checked).
#   native/build_vorbis.sh [--fetch]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; VEN="$HERE/vendor"; SH="$HERE/vorbis"; WASM_DIR="$HERE/../app/wasm"
V=b33cc4934322bcbf6efcbacf49e3ca01aadbea4114ec9589d1b1e9d20f72954b   # libvorbis-1.3.7.tar.xz
O=5c8253428e181840cd20d41f3ca16557a9cc04bad4a3d04cce84808677fa1061   # libogg-1.3.6.tar.xz
fetch() { [ -f "$VEN/$1" ] && return 0; [ "${FETCH:-}" = 1 ] || { echo "build_vorbis.sh: $VEN/$1 missing (run with --fetch)" >&2; exit 2; }
  curl -fL --retry 3 -o "$VEN/$1.part" "$2/$1"; mv "$VEN/$1.part" "$VEN/$1"; }
[ "${1:-}" = --fetch ] && FETCH=1
fetch libvorbis-1.3.7.tar.xz https://downloads.xiph.org/releases/vorbis
fetch libogg-1.3.6.tar.xz https://downloads.xiph.org/releases/ogg
echo "$V  $VEN/libvorbis-1.3.7.tar.xz" | sha256sum -c --quiet; echo "$O  $VEN/libogg-1.3.6.tar.xz" | sha256sum -c --quiet
B="$HERE/out/vorbis_build"; rm -rf "$B"; mkdir -p "$B/src_vorbis" "$B/src_ogg" "$B/obj"
tar -xJf "$VEN/libvorbis-1.3.7.tar.xz" -C "$B/src_vorbis"; tar -xJf "$VEN/libogg-1.3.6.tar.xz" -C "$B/src_ogg"
SRC="$B/src_vorbis/libvorbis-1.3.7"; OGG="$B/src_ogg/libogg-1.3.6"
CC=(clang --target=wasm32 -O2 -ffreestanding -nostdlib -w -I "$SH/inc" -I "$SRC/include" -I "$OGG/include" -I "$SRC/lib")
for f in analysis bitrate block codebook envelope floor0 floor1 info lookup lpc lsp mapping0 mdct psy registry res0 sharedbook smallft synthesis vorbisenc window; do
  "${CC[@]}" -c "$SRC/lib/$f.c" -o "$B/obj/$f.o"; done
for f in bitwise framing; do "${CC[@]}" -c "$OGG/src/$f.c" -o "$B/obj/$f.o"; done
for f in shim glue; do "${CC[@]}" -c "$SH/$f.c" -o "$B/obj/$f.o"; done
mkdir -p "$WASM_DIR/LICENSES"
wasm-ld --no-entry --initial-memory=4194304 --max-memory=268435456 -z stack-size=1048576 \
  --export=sxv_begin --export=sxv_pcm --export=sxv_input --export=sxv_finish --export=sxv_out --export=sxv_out_len \
  --export=sxv_heap_used --export=sxv_heap_failed -o "$WASM_DIR/sxv.wasm" "$B"/obj/*.o
cp "$SRC/COPYING" "$WASM_DIR/LICENSES/libvorbis-COPYING.txt"; cp "$OGG/COPYING" "$WASM_DIR/LICENSES/libogg-COPYING.txt"
{
  echo "libvorbis-1.3.7.tar.xz sha256 $V"
  echo "libogg-1.3.6.tar.xz sha256 $O"
  echo "shim.c md5 $(md5sum "$SH/shim.c" | cut -c1-32)"
  echo "glue.c md5 $(md5sum "$SH/glue.c" | cut -c1-32)"
  echo "sxv.wasm sha256 $(sha256sum "$WASM_DIR/sxv.wasm" | cut -c1-64)"
  echo "licences: LICENSES/libvorbis-COPYING.txt, LICENSES/libogg-COPYING.txt (BSD-3-Clause, Xiph.Org Foundation)"
} > "$WASM_DIR/SXV_SOURCE"
rm -rf "$B"
cat "$WASM_DIR/SXV_SOURCE"
