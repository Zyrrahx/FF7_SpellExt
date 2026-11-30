#!/bin/bash
# the last step of build.sh: per platform, the old zip removed, the new one written with bsdtar; SHA256SUMS.txt lists all
#   build/zip_release.sh STAGE DIST VERSION linux|win ...
set -euo pipefail
STAGE="$(cd "$1" && pwd)"; mkdir -p "$2"; REL="$(cd "$2" && pwd)"; VERSION="$3"; shift 3
for t in "$@"; do
  case "$t" in linux) p=linux64 ;; win) p=win64 ;; *) echo "zip_release.sh: unknown target $t" >&2; exit 2 ;; esac
  rm -f "$REL"/SpellExt_Effect_Editor_*_"$p".zip
  (cd "$STAGE" && bsdtar --format zip -cf "$REL/SpellExt_Effect_Editor_${VERSION}_$p.zip" "SpellExt_Effect_Editor_$p")
done
cd "$REL"; sha256sum SpellExt_Effect_Editor_*.zip | tee SHA256SUMS.txt
