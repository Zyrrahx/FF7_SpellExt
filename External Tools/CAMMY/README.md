# CAMMY: a battle camera tool for Final Fantasy VII (FF7 and FF8 cameras)

CAMMY shows a battle camera in 3D and lets you edit it: where the camera stands, what it looks at, and how both move
over time. It reads and writes the camera text files that **FF7 SpellExt** loads from `SpellExtConfig/cameras/`, and it
can open any camera from the game's own `camdat0.bin`, `camdat1.bin` and `camdat2.bin` to start from.

It is one web page: open `index.html` in a browser (Firefox, Chrome, Edge). Nothing to install. It needs an internet
connection once, for the 3D library (three.js, loaded from jsdelivr).

## Using it
- **Open game camera**: pick `data/lang-en/battle/camdat0.bin` (or 1, 2) and type a camera number (hex), for example
  `4e`. It is loaded with the number 190; give it a number of its own (190 and up) before saving.
- **Open .txt**: a SpellExt camera file.
- **Play** or drag the timeline. The orange line is the camera's path, the green line the point it looks at; the
  framed view in the corner is roughly what the game shows.
- **Script tab**: one row per command. Change numbers, reorder, add commands with the buttons under each list. For a
  row with x / y / z: orbit the 3D view to where you want the camera (or the point it should look at, which is the
  centre the view turns around) and press **Use view**.
- **Templates** (Script tab): over the shoulder, orbit the target, push in on the face, a wide side shot, a cut
  from the attacker to the target. Pick one and adjust it.
- **Drag**: click a row with x / y / z (or click the orange camera or the green focus marker) and drag the white ball:
  along the ground, or up and down with Shift held. Each row shows the frame it runs at.
  Ctrl+Z / Ctrl+Y undo and redo; Escape lets go of the selected row.
- **Battlefield tab**: who attacks, who is targeted, where the party and the enemies stand.
- **Save .txt**: put the file into `SpellExtConfig/cameras/` of the FF7 SpellExt mod and name the camera in a spell or
  limit (`camera_single = 0x190`, `camera_multi = 0x190`). Cameras are read at each battle's start, so a new battle
  shows the change.

## FF8 cameras (`engine = ff8`)
SpellExt can also play cameras built the way FINAL FANTASY VIII builds them. A camera text whose header says
`engine = ff8` opens in CAMMY's **FF8 pane** (the header shows `FF8`); an FF7 camera opens as before. The two kinds are
never converted into each other.

An FF8 camera has no commands. It has **keys**: each says where the eye stands and what the camera looks at, each
measured from a *reference* (`caster`, `target`, `frame1` = the line from the caster to the target, `world`,
`camera` / `focus` = the battle's own view, `group`, `home`, `effect`, and bones `target.bone N` / `caster.bone N`), and
how many frames to the next key. Two keys glide (with an *ease*); three or more are FF8's smooth spline. A *segment*
can zoom (`H`, 512 = the battle's own) and roll. Segments with the same A.V make a *chain*; `select = 0.0` plays one
chain, `select = sequence` lets FF8's own camera program (the `[sequence]` section, shown as text with its bytes) pick
the chains.

- **Open**: *Open .txt*, or paste into the Text tab and Apply. Files are read byte for byte (Latin-1), so a file opened
  and saved without a change is identical; comments, blank lines and spacing are kept. A camera the DLL would refuse
  still opens, with the DLL's message and line shown above the header.
- **Create**: *New* offers a blank FF8 camera (it holds the battle's view), a blank sequence camera, five templates
  (push in on the target; orbit it with a spline; a sweep with zoom and roll; hold the battle view, glide to a wide shot
  and blend back; a sequence skeleton with a dice), and a copy of the open camera under a new number. *Check folder*
  (FF8 pane) reads `SpellExtConfig/cameras` as the DLL does, remembers the numbers it found, and *New* then takes the next
  free number (otherwise 190).
- **Edit**: the Header form (number, file name, `select`, `unit_scale`, `zoom`, `blend`, `clock`, `camera_mode`), the
  chain chips, one card per segment (snap, ease, H, roll, move to another chain) and one row per key (frames, and for the
  eye and the target a reference, a bone, x y z). Click a key and drag the white ball, or fly the 3D view and press
  **Use view** on the eye or the target. Frame references (`frame1` ...) turn the point into the key's own units for you.
  The sequence box assembles as you type (bytes in the grey column, the DLL's message under it). The Battlefield tab
  gains *FF8 camera: battle inputs* (body heights, the camera_mode pick, a seed, who is present / KO / weak) and
  *Chances* (which chain the program starts over 4096 casts).
- **Save**: the file is `<name>_<number>.txt`, written byte for byte (a new camera with CRLF line ends; an opened file keeps the line ends it had). Save refuses a camera the DLL
  would refuse (the same line and message as the DLL gives; the reader was checked against the DLL's own code), and warns
  about a name over 60 characters (SpellExt skips it without a message), a number below 190, a number found in the
  folder you checked, and that an FF8 camera plays only under a SpellExt native effect (or with `clock = action`).
- **Self-check**: the *Self-check* button (or opening `index.html?selfcheck=1`) loads the sample cameras bundled in
  `tests/` (FF8 and FF7), plays and saves them, makes every template and reports what it found.

**Not confirmed in the game (read from the code only)**: the size of FF8's units in FF7's arena (`unit_scale`); which way
a positive roll turns the picture; whether the zoom (`H`) looks like FF8's; where FF7's point 0 sits against FF8's points
(`target.bone`, `caster.bone`; CAMMY puts every bone at a body height you can set); the home spot (CAMMY uses the
actor's place); and everything about `clock = action`. The five templates are starting values, not seen in the game. The
user's own game test settles these.

## How close is the preview
It replays the commands as decoded from the game's two camera interpreters. Not modelled yet: bones other than the
root (they are placed at the actor's feet), the actors' facing (offsets are added in the battle's axes), the flags and
the facing placements (`f2`, `f3`). The party's places are an estimate you can change. Always check a camera in a
battle. Corrections are welcome.

## Files
- `index.html`: the page.
- `cammy_core.js`: the camera format, the game files, playback and the text form (no display code).
- `cammy_ff8.js`: FF8 cameras: the reader and writer (the DLL's rules and messages), FF8's arithmetic, the chain player
  and the sequence machine (no display code).
- `cammy_ff8_ui.js`: the FF8 pane, the templates, Use view and drag, battle inputs, Check folder, the self-check.
- `tests/run_tests.js`: `node tests/run_tests.js [battle folder]` checks the core against the game's three camera files,
  against cameras exported by `cam_tool.py`, and against SpellExt's own camera files.
- `tests/run_ff8_tests.js` (`node tests/run_ff8_tests.js [cameras folder]`): the FF8 core against the samples in
  `tests/ff8/`, the DLL's refusals, the assembler and the sequence machine; no game data is needed.
  `tests/run_template_tests.js`: the templates in `tests/templates/`. `tests/make_samples_js.js` rebuilds
  `tests/selfcheck_samples.js` (the page cannot read its sibling files from `file://`). Every FF8 sample here is
  hand-made; no test file is taken from the game's data. Pass a cameras folder to `run_ff8_tests.js` to read your own
  files too; without one that part is skipped and the test says so.

Background on the format: `docs/Cameras_Guide.md` in the FF7_SpellExt repository.
