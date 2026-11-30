SpellExt Effect Editor 0.5.0 (stage S4), Windows x64
=====================================================

Extract the zip anywhere and run "SpellExt Effect Editor.exe". No install, no Python, no browser needed.

FIRST: the Self-test
  Click "Self-test" (top right), then "Run the Self-test", then "Save report..." and send the saved text file
  back. It checks that the DLL's own readers (compiled to WebAssembly) give on this computer exactly the answers
  the native build gave on Linux, on the editor's own sample files (no game data); that the sound decoders and
  WebGL2 drawing work; that the window's security settings hold; and (T9) that the editor's text model edits and
  undoes the sample scripts exactly and that the write gate refuses a protected folder; (T10a, new in S2) that the
  running-game check reads this computer's process list and sees the editor itself; (T10b) that an install and
  an exact uninstall work, on the editor's own sample copied into a temp folder (removed after; when FF7, 7th
  Heaven or Wine runs, T10b says "refused ... (as it must)" and passes); (T11, new in 0.4.0) the sound side: T11a the Vorbis encoder on a bundled tone ("differs from
  the Linux build's bytes: still valid" is a pass with a note), T11a-dec Chromium decodes it, T11b-wav and T11b the
  import decoders on bundled files (a format this build lacks says "not supported here"), T11c an install and
  uninstall with one sound in the temp folder (base\sfx\N.ogg made and removed), T11d the sound route reader on
  bundled fixtures; (T12, new in 0.5.0) the asset side: T12a our PNG decoder on bundled PNGs, T12b a sheet from
  16 bundled frames, T12c a model from a bundled OBJ and a ring morph, T12d an install and uninstall with one
  sheet in the temp folder (base\magic files made and removed), T12e the Fighters menu never changing the effect's
  numbers, T12f the particle baker. If a SpellExtConfig folder is open, it
  also lists what it reads of your install. It runs without the window too:
      "SpellExt Effect Editor.exe" --self-test-out report.txt

What it does
  - Opens a SpellExtConfig folder READ ONLY ("Open folder...": the folder itself or the mod folder holding it).
    It reads FF7_SpellExt_Effects.ini, effects\*.txt, the mod's base\magic and base\sfx, and from the game folder
    (found through 7th Heaven's settings) data\battle\magic.lgp, data\battle\battle.lgp, data\sound\audio.fmt +
    audio.dat and FFNx.toml. It never writes into the game, the mod or 7th Heaven; it writes into the config only
    when you Install (below).
  - Lists every [effect N] section with the DLL's own verdict (the DLL's readers, the same source as your DLL).
  - Plays a native effect script: sprite, model, hit and sound lines, and (new in S1) stage, fill, flash,
    backdrop, shake and actors lines, morph sets and the loop part, over a floor grid and posed party models,
    with a scrubber, play/pause, and the 15 / 30 / 60 rates (at 30 and 60 it shows what FFNx does: models, and a
    sprite when it is the update's only draw, blended between updates: FFNx's rule). Its sound plays in sync: a
    game sound from audio.dat, or a [sound N] handle's base\sfx\N.ogg. A [sound N] handle plays in the game only
    through FFNx's external sounds (use_external_sfx = true); the editor says which way each sound goes.
  - EDITS (new in S1): "New project from this" copies an installed effect (a new name with a 3-letter prefix; its
    number is given at the export, from 0x600). Then drag bars on the timeline (move; drag an edge to stretch;
    Alt-drag copies), edit any line in its form or in the Text tab, retime a selection, ease a ramp into segments,
    move the length and the loop zones on the ruler. Every change is read at once by the DLL's own reader: a line
    it would refuse goes red with its sentence. Ctrl+Z / Ctrl+Shift+Z undo and redo; Ctrl+S saves.
  - A project is a folder NAME.sxfx that you choose (project.json, scripts\NAME.txt byte for byte, sections\).
    "Export..." writes a pack into an empty folder you choose: effects\NAME.txt, ini\effects.ini (the section to
    insert), manifest.json and report.txt (every check: the DLL's reading, the cast-time file checks, the effects
    file with the pack appended, the budgets). Nothing is installed by an export.
  - INSTALL (new in S2): "Install..." installs the open project into the OPENED SpellExtConfig, and only there.
    It shows a list first: the free numbers (effects from 0x600, a test spell from 3200) and why each is free, the
    new script file, the marked block appended to FF7_SpellExt_Effects.ini (and to FF7_SpellExt_Spells.ini for the
    test spell), the backup folder (SpellExtConfig\EffectEditor\backup\), and the check that the DLL's readers
    then read exactly your config plus this project. "Dry run" shows the list again and writes nothing. Install is
    enabled only when every check passed and you tick "I have read this list"; then the editor asks once more in
    its own dialog (Cancel is the default). It refuses while FF7, 7th Heaven or any Wine program runs (no setting
    skips this): close them first, then start the game after the install.
    The test spell ("Test NAME", materia = any) is given to every character: in battle, Magic, last of the attack
    spells. The Installed tab lists what the editor installed: Uninstall removes exactly what it wrote and says
    whether each file is byte-identical to before the install (or lists your own later changes, which are kept);
    Reinstall does both with the same numbers. The editor never touches mod.xml, the DLL, Materia.ini, base\ or
    7th Heaven's files.
    (0.3.1) A block you took out by hand (for example the test spell's whole block), or a script you deleted,
    is "already removed by you": Uninstall removes the rest exactly and says so. It is still refused, changing
    nothing, when a block is there in part, changed, or the file has other changes besides that removal.
  - SOUNDS (new in 0.4.0, S3): the Sounds tab. "Import..." takes a sound file (WAV of any common kind, Ogg, FLAC,
    MP3, Opus, AAC/M4A; at most 60 s, mono or stereo); it is decoded once and kept in the project
    (sounds\NAME.src.wav, float32 at 44.1 kHz). "Game sounds..." lists the game's 750 sounds (hear one, add a line
    with it, or copy it into the project as a clip). Trim with the in/out handles of the waveform, fade in/out
    (lin, sin, exp), gain, normalize, mono/stereo, 44.1 or 22.05 kHz, the Vorbis quality, the channel (1-4);
    "Trim lead-in to the attack"; "Play clip" plays the encoded Ogg Vorbis file, what FFNx will play. "Attach at
    the playhead" (or Add line... -> Sound -> a project clip) writes "F sound NAME pan=targets".
    The preview plays every sound as the game routes it: every channel cuts (a handle on its own channel 1-4; a
    game sound of kind 0x20 on channel 1, or 6 when over 0x20000 bytes), the pan is the game's formula on the
    preview's camera. The Sounds tab reads (never writes) FFNx.toml, 7th Heaven's profile and the active mods'
    mod.xml and warns when custom sounds would be silent (use_external_sfx off) or always centred.
    Install writes each clip as [sound N] (from 54845, a number the DLL can use on your exe and no file or mod
    names) inside the project's block of FF7_SpellExt_Effects.ini, and the file N.ogg into the mod's base\sfx
    (created only, never over an existing name in any case). Uninstall removes exactly those. A manifest with
    sounds is version 2: editors before 0.4.0 refuse it rather than half-uninstall. Restart 7th Heaven after an
    install (a new .ogg). The Vorbis encoder is libvorbis 1.3.7 + libogg 1.3.6 (Xiph.Org, BSD licence: see
    resources\app\wasm\LICENSES\), built into resources\app\wasm\sxv.wasm; no network is used.
  - FIGHTERS (new in 0.5.0, S4): the "Fighters" button beside the player (F; Shift+H hides or shows them all) chooses
    which stand-ins are drawn (the caster, the other party, the targets, the bystander enemy, the hit rings), how
    (the Cloud model, simple markers with labels C, P1, P2, T1-T6, B, or none) and the target count (1-6). Hiding a
    fighter only stops drawing it: it still stands where it is, so at=, bone=, each= and the sound's pan, and every
    number of the effect, stay the same. The choice is kept in the editor's settings and in a saved project.
  - ASSETS (new in 0.5.0, S4): the Assets tab makes the effect's own files. "Sheet from PNG frames..." (or from one
    atlas) makes a sprite sheet (NAME.TEX with 1 or more palette rows and NAME.S) with the DLL's own colour
    reduction: see-through below an alpha cut, premultiply, trim, a pivot, a scale, shared or per-frame palette
    rows, recoloured rows. "Model from OBJ..." makes NAME.P + NAME.RSD + one NAME T<k>.TEX a texture (Kimera is the
    tool for anything more); "Morph from OBJ sequence...", "Ring..." and "Ribbon..." make a morphing model with its
    NAME.MRF; "Particles..." bakes ordinary sprite lines into a marked block of the script, within the 2,048-line
    and 128-sprites-a-frame budgets at 1-6 targets. The tab shows the texture pages AS QUANTIZED (what the game
    gets; never the source PNGs), the names, sizes and sha256s; "Use in script" writes the file lines. The sources
    are kept in the project (assets\<id>\). Export adds magic\ and effects\*.MRF. Install writes the files into
    the mod's base\magic (created only, never over a name that is anywhere the game looks, in any case; base\magic
    must exist) and the .MRF into SpellExtConfig\effects; Uninstall removes exactly those. A manifest holding them
    is version 3: 0.4.x refuses it whole. Start the game again from 7th Heaven after an install (new files).
  - ADD LINE (new in S2): the "Add line..." menu beside the player's buttons inserts a valid default line of the
    chosen kind at the playhead (one undo step); a kind that cannot be valid there is greyed with the reason.
  - The picture is a sketch of what the game draws, from the same files and the DLL's own timing; not the game's
    renderer. Placement, camera, blends, the stage, the backdrop and the actors' looks are approximate. The
    spell's camera, the cast animation and damage numbers are not shown.
Mouse: drag the picture to turn the view, the wheel zooms; Space plays, the arrow keys step (Shift+arrows move
the selected lines a frame, [ and ] stretch). On the timeline Ctrl+wheel zooms time, Shift+wheel pans.
