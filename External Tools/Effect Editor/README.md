# SpellExt Effect Editor

A standalone editor (Linux and Windows) for **FF7 SpellExt**'s custom battle effects: their scripts, their sounds and
their assets. It plays an effect as the game does, with its sounds, and it installs it into a SpellExtConfig folder,
with a backup and an exact uninstall.

The ready-to-run builds are the release zips (`SpellExt_Effect_Editor_<version>_linux64.zip` and `_win64.zip`). Extract
one and run `spellext-effect-editor` (or `.exe`). Run **Self-test** first, top right.

## What it does
- **Reads:** it opens a SpellExtConfig folder read only and lists every `[effect N]` with the DLL's own verdict. The
  DLL's readers are compiled to WebAssembly from the same `src/spellext.c`.
- **Plays:** it plays an effect over a floor grid and posed party models at 15, 30 and 60 fps, on up to 11 targets, showing
  what FFNx does at the higher rates. It can use the spell's own camera and plays models with a skeleton (`skin=`). The effect's game sounds or `[sound N]` files play in sync.
- **Edits:** projects are made from an installed effect. You can drag bars on the timeline, edit lines in forms or as
  text, retime and ease them. The text is the source of truth.
- **Sounds:** WAV or OGG imports become `[sound N]` handles and `base/sfx/N.ogg` files. They play in the game through
  FFNx's external sounds (`use_external_sfx = true`).
- **Assets:** sprite sheets from PNG frames, models from OBJ, morph sets and baked particles, all into `base/magic`.
- **Installs:** Install writes the effect, a test spell and a manifest into SpellExtConfig and the mod's `base` folders.
  It backs up first and can uninstall exactly. It refuses while FF7, 7th Heaven or Wine runs.

It never writes into the game or 7th Heaven.

**Known limits (Beta 0.6):** `map`, `parts`, `move`, the camera roll and some cameras are listed, not played. A few effects look
different from the game. The Windows build has not been started on Windows by the author. Keep a copy of a script before you edit it.

## Layout
- `app/`: the Electron app.
  - `main/`: the main process, its write and install gates.
  - `preload/`
  - `renderer/`: the page.
  - `core/`: readers, the project, export and install.
  - `core/shared/`: byte-for-byte copies from SpellExt Config.
  - `wasm/`: the prebuilt readers, with `SOURCE` and `LICENSES`.
  - `samples/`: the Self-test's own small files. They hold no game data.
- `native/`: the build of the WebAssembly readers.
  - `cut.py` cuts the readers out of `src/spellext.c`.
  - `sxfx_core.c` and `sxfx_native.c` are the wasm and native sides.
  - `vorbis/` holds the Vorbis encoder glue.
  - `vendor/` holds the pinned libogg 1.3.6 and libvorbis 1.3.7 tarballs, with their SHA256SUMS (BSD licence).
- `build/`: the release build. `build.sh` builds the readers and unpacks the pinned Electron v44.7.0 zips, checking
  their sha256. It then turns the fuses off and zips the release.

## Building
You need: bash, python3, clang with the wasm32 target, wasm-ld, gcc with `-m32`, bsdtar and curl. curl is only for
the first download of the Electron zips.

```
build/build.sh            # both zips into dist/
build/build.sh linux      # or win
```

Optional environment variables:
- `ELECTRON_CACHE`: a folder that already holds `v44.7.0/` with the pinned Electron zips.
- `REF_DLL`: an installed FF7_SpellExt.dll, used to check the readers' literals against it.
- `CONFIG_APP_CORE`: SpellExt Config's `app/core`, to refresh `app/core/shared`. Without it, the copies here are kept.
