FF7 SpellExt - the battle page: fight any battle from the SpellExt menu
=======================================================================

Files: FF7_SpellExt_Game.ini (the keys below), and what the enemies facility
already reads (SpellExtConfig\scenes, SpellExtConfig\enemies,
FF7_SpellExt_Enemies.ini: see FF7_SpellExt_Enemies_README.txt). Every start,
refusal and test-mode step is written to FF7_SpellExt.log, each line starting
with "battle menu:".

The SpellExt menu (debug = true) has a row "Fight: any battle". It lists every
DLL scene the enemies facility registered and, after [MENU], the game's own
battles, and starts the one you choose, from the field you are standing in.
The battle comes back to the same spot, as after a random encounter. No
test_battle line and no Re-init are needed to go from one battle to the next.

It needs:
- debug = true (the SpellExt menu), and
- for the SpellExt battles enemies = on (read when the game starts). The game's
  own battles do not need it.

[MENU] on the page goes round its three lists: the SpellExt battles, the
game's battles by number, the game's battles by enemy. Each keeps its own
cursor and its own Again. The page opens on the list used last; with
enemies = off, or no SpellExt battle there, on the game's.


The SpellExt battles
--------------------
    Again      battle 1320   scene 330   f0   myscene
    Next       battle 1324   scene 331   f0   ff8_e075
    Previous   battle 1316   scene 329   f0   ff8_e073
    Battle  Scene  F  File            Enemies                   Stage
    1024    256    0  ff8_e000        G-Soldier                 24
    1028    257    0  ff8_e001        G-Soldier                 24
    ...

- Again: the last battle started from this page (grey "none yet" before the
  first). Next / Previous: the registered scene after or before it, by number,
  round from the end to the start, in the same formation. With nothing fought
  yet, Next is the first scene and Previous the last.
- The list: every registered scene, by number, eleven at a time. Battle is
  scene x 4 + formation; F is the formation shown; File is the scene file's
  name (without .ini); Enemies are the `name =` of up to three enemy folders
  of `enemies =` (the folder's name when it has none, ? for a folder that is
  not registered); Stage is the formation's `stage =` (formation 0's when the
  formation has no section or key of its own).
- The bottom line ends with how many scenes are listed.

Buttons:
    Up / Down         a row
    page buttons      eleven rows (100 rows after [SWITCH]; [SWITCH] again: eleven)
    Left / Right      the formation (0-3) of the row under the cursor; kept
                      while the page is open, 0 again the next time it opens
    OK                fight it
    Cancel            back to the SpellExt list

The names are read when the scenes are registered (at start-up, at Re-init
.ini files, and when a scene or enemy folder was written since). After Re-init
the list is made again at once; the cursor stays on its row number.


The game's own battles
----------------------
    Battle  Enemies                             Kind    Stage  Note
    324     Guard Scorpion                      -       11     no run
    868     Gargoyle x2                         -       54
    925     Sephiroth                           -       78     special

- They are read from the scene.bin the game itself opens: with a mod that
  brings its own (New Threat, for example), the list is that mod's. It is read
  when the list is first shown, and again after Re-init when the page is
  opened next. Numbers without an enemy are left out.
- By number: one row per battle. By enemy: one row for each enemy of each
  battle, by name; that enemy stands first in its row.
- Kind: first (you strike first), back, side, pincer; - for a plain one.
- Note, one word; the bottom line says all that is true of the battle:
    loops     winning never ends it, the same fight comes back: run or lose
    special   its scripts end it themselves or change the battle's rules
    save      it goes by story bytes of your save (HP left from the last
              meeting, for example), so it can be easier or harder than in
              the story
    chain     another battle follows when you win
    no run    you cannot run away
    broken    grey, and OK refuses it: the file is wrong there (an enemy its
              scene does not have, a stage there is not, a next battle that is
              empty or broken)
- Again / Next / Previous: as in the other list, by number; Next and Previous
  pass over broken ones.

Buttons: as in the other list, but
    Left / Right      the row before or after with another first enemy (by
                      enemy: from name to name)

What the number does not bring, because the story's script sets it: a time
limit, the rules of the Battle Square, a boss's own music, and what happens
afterwards. From here each is a plain fight, and the field you stand in comes
back.

What OK does
------------
1. The checks (below). A refusal is written over the list in red, whole, until
   the cursor moves, and in the log. Nothing is written into the game.
2. The scene is built as at a battle's start: a scene file with a mistake is
   refused on the page with the same line the log gives (file, line, what).
   A battle of the game's own is not built: its scene is read once more, and
   refused if it is broken now; the game loads it as ever.
3. The menu closes and the field starts the battle the way a random encounter
   does: the swirl, the battle music (battle_menu_music, below), then
   your battle. Your
   battle goes before [battle_map] lines and before test_battle, for this one
   battle; the next battle of the field is the game's own again (or
   test_battle's, if that line is on).
4. After the battle the field comes back at the same spot.

Refused (nothing written; the line says which):
- enemies = off (a SpellExt battle only); or the hand-over at 004082b5 is not
  hooked (see the log);
- a battle of the game's own that is broken;
- the world map: battles start from a field only (the world map is a later
  stage);
- a menu that is not a field's main menu opened with the menu button: a menu
  opened by a script (a tutorial's), the menu after a won battle;
- a special scene is running (the game's SPECIAL flag);
- with battle_menu_locked = refuse: a field whose random battles are off
  (the field's BTLON lock, or no encounter table on: towns).
A save point is no reason to refuse: its menu is the menu button's.


Test mode (on unless you say otherwise)
---------------------------------------
A battle from the page is a test: it should not change your game.
- No rewards: no EXP, AP, gil or items won, no level-up, no battle-end
  screen (the game's own "no rewards" battle flag, bit 0x80).
- A lost battle is not a game over: the field comes back (the game's own
  switch that scripted "you may lose this" battles use).
- The party is put back: the three party members' records (HP, MP, status,
  limit gauge and level, EXP, the materia they hold with its AP, kills) are
  copied when the battle starts and written back when the field returns,
  before the field draws or runs a script. A new character in a seat is put
  back the same way. The game's working copy of the party's HP and MP is set
  to match, so walking with a Cat's Bell (or a field's healing) starts from
  the HP put back, not from the battle's.
- The save's story bytes are put back: some enemies write into them (one that
  notes it was beaten, or its HP for the next meeting). What the battle
  changed is written back when the field returns, one log line each. So is the
  HP the game keeps between the linked parts of its last fights. This goes
  with battle_menu_restore, for the SpellExt battles too.

NOT put back:
- items used up in the battle (Potions, thrown items) and items stolen: the
  item list is as the battle leaves it;
- the game's own counters in the save: battles fought, escapes;
- Steam achievements: FFNx gives them, for good, and a battle from this page
  counts like any other (read from FFNx's source, not seen). Always: any
  battle on stage 37 (a fight in the Battle Square) and a character's first
  limit break. With battle_menu_rewards = on, or battle_menu_test = off
  without a rewards line of its own, a win counts too: the first battle won,
  battles 287, 980 and 982 to 986 (Ultimate, Diamond, Ruby and Emerald
  Weapon), a character at level 99, a mastered materia, Cait Sith's 40th
  kill, 99,999,999 gil;
- a party member who changed seats or left between the battle's start and
  its return (that record is left as it is; the log says so).
After a lost test battle with battle_menu_restore = off the party is on the
field with 0 HP, as after a scripted battle you may lose: a Phoenix Down or a
rest fixes it.

If the field never takes the battle (you opened the menu again at once,
another battle came first, or - rarely - a field script that was about to
start its own battle took the request for it), the request is forgotten and
the log says so ("NOT taken", with what the DLL can tell of the cause); test
mode's loss switch and the request's random-encounter mark are put back, so
no scripted battle plays twice.


The keys (FF7_SpellExt_Game.ini)
--------------------------------
Read at start-up and at Re-init .ini files; taken at once (the next battle
started from the page uses them).

    battle_menu         = on       ; on | off. off: no row "Fight: any battle"
    battle_menu_test    = on       ; on | off. The master of the three below
    battle_menu_rewards = off      ; on | off. Each of these three, when given,
    battle_menu_lose    = return   ; return | game_over    wins over the master;
    battle_menu_restore = party    ; party | off           left out, the master decides
    battle_menu_fast    = off      ; on | off. on: no victory fanfare, no victory pose
    battle_menu_locked  = allow    ; allow | refuse. Fields whose random battles are off
    battle_menu_music   = auto     ; auto | field | a music number, 1 to 98
    battle_menu_vanilla = on       ; on | off. off: the SpellExt battles only, as before

- battle_menu_test = off makes all three the game's: rewards given, a loss is
  a game over, the party stays as the battle leaves it.
- battle_menu_rewards = on with test on: you get the rewards (and the
  battle-end screen), but with battle_menu_restore = party the party's
  records are put back after it (EXP, levels and AP undone for the three
  party members; gil and items kept, and the half EXP the game gives the
  characters outside the party kept too). Use battle_menu_restore = off with
  it to keep everything.
- battle_menu_fast = on: the battle flags 0x20 (no fanfare) and 0x100 (no
  victory pose) as well; read from the game's code only, not yet seen.
- battle_menu_music: what plays in a battle from this page.
    auto    the field's own battle music. A field that has none (one without
            random battles, a town, an airship) gets the game's normal battle
            music, number 7; without this its own music went on.
            About 20 fields lock their music on purpose, so that it runs
            through the battles (MULCK in the script): a battle from this
            page gets number 7 there too. battle_menu_music = field stops it.
    field   the field's own only: where there is none, the field's music goes on.
    N       this one, in every field.
  A scene with a line `music = N` (the Enemies readme) plays its own, whatever
  the key says. FFNx, with its external music on, takes a file bat_NUMBER.ogg
  of its music folder first, NUMBER the battle's (scene x 4 + formation).
  Not when the number asked for is the one already playing: FFNx ignores that
  and looks for no bat_NUMBER file.
  The field's own number is put back when the battle starts, or when the
  request is forgotten.
- A line with a wrong value is said in the log and its default is used.
- When the party cannot be put back (the field reader's call at 0060ba9f is
  not the game's: another mod's code there), the log says so at the first
  test battle and the page's battles leave the party as they find it; the
  loss switch still works, and is put back at the next battle.

The keys may be left out: the defaults are the values shown above.


The log
-------
    battle menu: the SpellExt menu's "Fight: any battle" is on; test mode on: ...
    battle menu: TEST MODE SET: 00cc0dc5 (a loss is no game over) 0 -> 1 in field 117
    battle menu: the battle's music (00cc0dcc) 0 -> 7 in field 117 until the battle starts: ...
    battle menu: START battle 1320 (DLL scene 330 'myscene', formation 0) asked from field 117 (...)
    battle menu: the field started battle 1320, the page's (...); TEST MODE SET: battle flags 00db958a 0000 -> 0080 (...)
    battle menu: the battle's music (00cc0dcc) back to the field's 0 (the game has asked for it, the battle starts)
    enemies: battle 1320 -> 1320 (DLL scene 330 'myscene' formation 0; battle menu): enemies ...
    battle menu: back on the field after the test battle (result word 00db958a = ...): the party is put back:
    battle menu:   character 0: HP 120 -> 314, MP ...
    battle menu: TEST MODE RESTORED: 3 of 3 record(s) put back; the menu's party copy (...) of 3 made the same
    battle menu: 00cc0dc5 (a loss is no game over) back to the field's 0 (the field resumes after the test battle)
    battle menu: battle 1320 REFUSED: <why> (mode ..., request ...)
    battle menu: the request for battle 1320 was NOT taken ...: dropped

and for the game's own:

    battle menu: the game's battles listed from scene.bin (270336 bytes, as the game's loader opens it): 996 to fight, 0 broken ...
    battle menu: START battle 324 (the game's scene 81, formation 0: Guard Scorpion; You cannot run away.) asked from field 117 (...)
    battle menu: battle 324 is the game's own: nothing is built, [battle_map] and test_battle are not asked
    battle menu: the battle that came is the one chosen (324: enemies ..., stage 11, as listed)
    battle menu:   save byte 07b (00dc08dc + it): 08 -> 00, as before the battle

A line "*** battle menu: the battle that came is NOT the one chosen ..." means
the list and the game read different files: please report it.


Beside test_battle and [battle_map]
-----------------------------------
They are independent. With test_battle on, the start-up line "TESTING AID on:
test_battle" still prints and every battle of the game becomes that one; a
battle from the page is the page's, for that one battle.


Nothing names a character, a game or a monster: the page lists what your files
and the game's own scene.bin hold.
