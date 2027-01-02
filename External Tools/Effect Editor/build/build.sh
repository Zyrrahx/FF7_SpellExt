#!/bin/bash
# Builds the SpellExt Effect Editor release zips from the pinned Electron v44.7.0 zips (S0_PLAN 9.1). No npm, nothing
# compiled for Windows (the readers are one portable .wasm). Never touches the game, 7th Heaven or the installed mod.
#
#   build/build.sh [linux] [win]       (both when none is named)
#
# 1 the cut and both sides of sxfx_core.c (native/build_native.sh: no --allow-undefined); the shared copies
# 2 the Electron zips READ IN PLACE from SpellExt Config's cache (tools/spellext_config_app/build/downloads/v44.7.0),
#   verified twice (verify.sh: the release's SHASUMS256.txt and the sha256 pinned here); our own downloads/ only if
#   that cache is gone (network for this only)
# 3 stage dist/stage/SpellExt_Effect_Editor_linux64 and _win64: unzip, drop default_app.asar, rename the binary, the
#   fuses off (fuses.py, then --check), our app/ as resources/app, the README
# 4 zip with bsdtar into dist/ (zip_release.sh), SHA256SUMS.txt
set -euo pipefail
ELECTRON=v44.7.0
SHA_LINUX=3ae7d5bdad61c664486c6ab61361dd084d064c8c08af8d13a687096e18ce555a   # electron-v44.7.0-linux-x64.zip (SpellExt Config's pin)
SHA_WIN=eee30dc8fa1f5ea95490e59f44e46ea68dd24c6e93d22facf70fe5c2d4c2665c     # electron-v44.7.0-win32-x64.zip
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"; APP="$ROOT/app"; DIST="$ROOT/dist"
CACHE="${ELECTRON_CACHE:-$HERE/downloads}/$ELECTRON"   # a folder of the pinned Electron zips, if you have one
DL="$CACHE"; [ -f "$DL/SHASUMS256.txt" ] || DL="$HERE/downloads/$ELECTRON"
BASE="https://github.com/electron/electron/releases/download/$ELECTRON"
TARGETS=("$@"); [ ${#TARGETS[@]} -gt 0 ] || TARGETS=(linux win)
for t in "${TARGETS[@]}"; do case "$t" in linux|win) ;; *) echo "build.sh: unknown target $t" >&2; exit 2 ;; esac; done
want() { local x; for x in "${TARGETS[@]}"; do [ "$x" = "$1" ] && return 0; done; return 1; }
"$ROOT/native/build_native.sh" > /dev/null
python3 -I -B "$HERE/check_reader_fresh.py" || echo "build.sh: WARNING the reader is not the source's" >&2
# (S3a) the Vorbis encoder from the pinned xiph tarballs in native/vendor (no network)
"$ROOT/native/build_vorbis.sh" > /dev/null
"$HERE/copy_shared.sh" > /dev/null
# (S2) the cut's literals for the feature check (wasm/literals.json); a literal the reference DLL (the installed one, read
# only) does not hold is kept apart (the compiler dropped it). Without the reference DLL the shipped list is kept.
REF_DLL="${REF_DLL:-}"   # optional: an installed FF7_SpellExt.dll to check the literals against
if [ -f "$REF_DLL" ]; then python3 -I -B "$HERE/literals.py" "$ROOT/native/out/extracted.inc" "$APP/wasm/literals.json" "$REF_DLL" > /dev/null; fi
if [ "$DL" = "$HERE/downloads/$ELECTRON" ]; then
  mkdir -p "$DL"; files=(SHASUMS256.txt)
  want linux && files+=("electron-$ELECTRON-linux-x64.zip"); want win && files+=("electron-$ELECTRON-win32-x64.zip")
  for f in "${files[@]}"; do [ -f "$DL/$f" ] || { curl -fL --retry 3 -o "$DL/$f.part" "$BASE/$f"; mv "$DL/$f.part" "$DL/$f"; }; done
fi
"$HERE/verify.sh" "$DL" "$ELECTRON" "$SHA_LINUX" "$SHA_WIN" "${TARGETS[@]}"
VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$APP/package.json")"
mkdir -p "$DIST/stage"
copy_app() {
  mkdir -p "$1/resources/app"
  (cd "$APP" && tar --exclude='__pycache__' --exclude='*.part' -cf - .) | (cd "$1/resources/app" && tar -xf -)
}
if want linux; then
  L="$DIST/stage/SpellExt_Effect_Editor_linux64"; rm -rf "$L"; mkdir -p "$L"
  unzip -q "$DL/electron-$ELECTRON-linux-x64.zip" -d "$L"
  rm -f "$L/resources/default_app.asar"; mv "$L/electron" "$L/spellext-effect-editor"
  python3 -I -B "$HERE/fuses.py" "$L/spellext-effect-editor"
  python3 -I -B "$HERE/fuses.py" --check "$L/spellext-effect-editor"
  copy_app "$L"; cp "$HERE/README_linux.txt" "$L/README.txt"
fi
if want win; then
  W="$DIST/stage/SpellExt_Effect_Editor_win64"; rm -rf "$W"; mkdir -p "$W"
  unzip -q "$DL/electron-$ELECTRON-win32-x64.zip" -d "$W"
  rm -f "$W/resources/default_app.asar"; mv "$W/electron.exe" "$W/SpellExt Effect Editor.exe"
  python3 -I -B "$HERE/fuses.py" "$W/SpellExt Effect Editor.exe"
  python3 -I -B "$HERE/fuses.py" --check "$W/SpellExt Effect Editor.exe"
  copy_app "$W"; sed 's/$/\r/' "$HERE/README_windows.txt" > "$W/README.txt"
fi
zt=(); want linux && zt+=(linux); want win && zt+=(win)
"$HERE/zip_release.sh" "$DIST/stage" "$DIST" "$VERSION" "${zt[@]}"
