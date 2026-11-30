#!/bin/bash
# copies SpellExt Config's core modules the editor uses into app/core/shared/, byte for byte (the closure of the imports of
# archives.js, battlemodel.js, discover.js and (S1) document.js); and grammar.js also into app/renderer/doc/shared/ (the page
# loads only files under renderer/). tests/unit/s0.test.mjs and s1 check the sha256s against the source.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${CONFIG_APP_CORE:-}"   # SpellExt Config's app/core; app/core/shared already holds the copies
[ -n "$SRC" ] || { echo "copy_shared.sh: CONFIG_APP_CORE is not set: keeping the copies in app/core/shared"; exit 0; }
DST="$HERE/../app/core/shared"
RDST="$HERE/../app/renderer/doc/shared"
FILES="aitool.js archives.js battlemodel.js cfmt.js difflib.js discover.js document.js grammar.js kernels.js lzma.js lzs.js py.js safety.js validate.js"
# (S2) the readers' ports for the whole-config check: rules/*.js (their imports: ../grammar.js ../py.js ../validate.js ../cfmt.js)
RULES="characters.js enemies.js fields.js game.js gearcommon.js gear.js index.js limits.js materia.js shops.js spells.js weapons.js"
mkdir -p "$DST" "$RDST"
mkdir -p "$DST/rules"
for f in $FILES; do cp "$SRC/$f" "$DST/$f"; done
for f in $RULES; do cp "$SRC/rules/$f" "$DST/rules/$f"; done
( cd "$DST" && sha256sum $FILES && for f in $RULES; do sha256sum "rules/$f"; done ) > "$DST/SHA256SUMS.txt"
echo "$SRC" > "$DST/FROM.txt"
cp "$SRC/grammar.js" "$RDST/grammar.js"
( cd "$RDST" && sha256sum grammar.js ) > "$RDST/SHA256SUMS.txt"
echo "$SRC" > "$RDST/FROM.txt"
cat "$DST/SHA256SUMS.txt" "$RDST/SHA256SUMS.txt"
