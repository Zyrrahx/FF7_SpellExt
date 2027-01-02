FF7 SpellExt - enemies and scenes of your own
=============================================

Files: FF7_SpellExt_Game.ini (the switch, test_battle), FF7_SpellExt_Enemies.ini
(which folders count, which battle of the game becomes which of yours), and the
folders SpellExtConfig\enemies and SpellExtConfig\scenes. The HP bars at the end of
this text have their switch in FF7_SpellExt_UI.ini. Problems are reported
in FF7_SpellExt.log, each line starting with "enemies:".

A SCENE of yours is a battle setting: up to three enemies (with more_enemies =
on, up to 44, 11 in one battle: see "More enemy types" below), where they stand,
the arena, the camera, and up to four formations. Its battles are numbered
scene x 4 + formation. Your scenes are numbered 256 to 4095, so their battles
are 1024 to 16383 (the game's own are 0 to 1023).


The switch
----------
In FF7_SpellExt_Game.ini:

    enemies = on                     ; or off (the default)

Read when the game starts only: restart the game after changing it. With off,
or without the line, nothing below happens: no file is read, nothing is hooked
for it, and the game plays as before.


Testing a battle: test_battle
-----------------------------
    test_battle = 1200               ; every battle becomes battle 1200
    test_battle = 300:0              ; the same, as scene:formation

With enemies = on, test_battle takes 1 to 16383 (scene 0 to 4095). A battle of
yours (1024 and up) with enemies = off is refused at start-up with a line, and
test_battle is off. Remove the line when done.

To rush through a test battle, also in FF7_SpellExt_Game.ini (any battle, not
only yours):

    test_party_damage = 9999         ; each party hit on an enemy takes 9999 HP

1 to 9999999 (held to enemy_damage_limit); off, 0 or no line is off. Misses,
healing, absorbed hits, MP damage and hits on the party are the game's. Re-init
.ini files reads it; the log says "TESTING AID: test_party_damage = ..." when
it is on. Remove the line when done.


FF7_SpellExt_Enemies.ini
------------------------
Optional. Without it every enemy folder and scene file counts, no battle of the
game is replaced, and no pool model is assigned outside your battles.

    [enemies]
    load = all                       ; or folder names, comma or space separated

    [scenes]
    load = all                       ; or scene file names without .ini

    [battle_map]                     ; where : the game's battle = your battle
    field 123 : 268 = 1200           ; in field 123, the game's battle 268 becomes 1200
    world : 140 = 1204               ; on the world map
    any : 16 = 1028                  ; anywhere (a line for the place wins over an any line)

    [arena_effects]                  ; a looping effect for the game's own battles
    battle 268 = 0x5c0               ;   (see "An effect that is there from the start")
    location 12 = 0x5c0

    [models]                         ; a testing aid (see "Beside FFNx")
    365 = my_enemy

    [attack 0x1b]                    ; an attack ID: its effect and cameras in ANY battle
    effect = 0x210                   ;   (see "Enemy attacks with SpellExt's effects")
    effect_all = 0x211
    camera = 0x1a0

- `load` may be given on several lines; the names add up (512 at most).
- A map line's right side must be one of your battles, 1024 to 16383. At most
  256 map lines. A line with a mistake is skipped with a line in the log.
- [arena_effects]: at most 256 lines; a wrong line is skipped with a line in
  the log.
- [attack N]: N is an attack ID, 0x00-0x7f or 0x100-0x7fff; at most 256 such
  sections; a section given twice keeps the first.
- Any other section ([defaults] and the like: the converter's) is skipped, with
  a line in the log. Anything after a ; or # (at the start or after a space) is
  a comment.
- "Re-init .ini files" reads this file again, and the two folders.


The folders
-----------
    SpellExtConfig\enemies\<folder>\generated.ini      the converter's enemy (do not edit)
    SpellExtConfig\enemies\<folder>\enemy.ini          YOUR enemy: a key here wins
    SpellExtConfig\enemies\<folder>\ai.ai.txt          the AI as text (tools/ai_tool.py)
    SpellExtConfig\enemies\<folder>\ai.ai              the AI assembled (tools/ai_tool.py asm)
    SpellExtConfig\enemies\<folder>\model\aa, ab, ...  the enemy's model files
    SpellExtConfig\scenes\generated\<scene>.ini        the converter's scene (do not edit)
    SpellExtConfig\scenes\<scene>.ini                  YOUR scene: a key here wins

The keys are those of the text formats (content\README.md of the converter's
work): the DLL reads exactly what tools/scene_compile.py reads, and refuses what
it refuses, with the same words, naming the file and the line. A folder or scene
file name is 1 to 31 letters, digits, _ and -.

The overlay rule: the generated file first; every key your file gives wins; a
[section] only in your file is added after the generated ones. To take a
generated value back, delete the key from your file.

Your edits take effect at the next battle of yours: every file of a scene is
read again when its battle is handed over (no restart, no re-init). A new
scene file is seen at the next battle too (the folders are looked at again when
they were written since).


Limits both the DLL and the compiler keep
-----------------------------------------
- An attack ID is 00-7f (a kernel attack) or 0100-7fff (a scene attack): the
  game reads an AI's attack ID as a signed number.
- `next` is none, a battle 0-1019 or 1024-16383 (scene 255 has no battles).
- `camera` is scene:formation, scene 0-254 of the game's scene.bin, formation 0-3.
- An [attack NAME] section's NAME is at most 31 characters.
- An enemy has up to 32 attacks. The first 16 of its enemy.ini are in the game's own
  record, the rest the DLL keeps beside it; `manipulate` names only those of the first 16.
  The battle's own limit (32, or 127 with more_enemies = on) counts all its enemies'
  attacks together: without that key one enemy of 32 leaves no room for another's.
  tools/scene_compile.py and the config editor still say 16 and refuse such a file.
- An AI may only use (after push.b 20) attack IDs its enemy has: the scene is
  refused otherwise, naming the IDs.
- A status of your own (FF7_SpellExt_Statuses.ini, its readme) can stand in an enemy's `immune`,
  beside the game's: immune = death zombie. The word is known only while that file is there with
  such a section. Without it it is an unknown status: the enemy is refused, and the game's own
  battle plays in place of every battle that has him.
- A battle number the game's loader cannot take (scene 255, or past 4095) is
  never handed to it: battle 0 plays in its place, with a line.
- A formation's `rows` takes 1 to 6 rows; with more_enemies = on (and breaking_limits = on) in
  FF7_SpellExt_Game.ini it takes 1 to 11. Rows 7 to 11 are kept by the DLL beside the
  scene's image, not in it, and their enemies are actors 10 to 14. Without the key a scene
  of 7 or more rows is refused: "1 to 6 rows (7 to 11 need more_enemies = on in
  FF7_SpellExt_Game.ini)". The compiler checks the same with --rows-most.
- kind = surrounded keeps at most 2 enemies in front of each party member, 6 in all
  (EN_SUR_PER_PLACE in the DLL: a value other than 2 needs its own check, as the
  rule's other numbers follow from it). More than 6 rows with it is refused.
- With more_enemies = on a formation of 7 to 11 rows may be a `next` battle; below that
  the DLL refuses it.
- `enemies =` lists 1 to 3 folders; with more_enemies = on (and breaking_limits = on)
  1 to 44, and then each battle takes only the folders its own formation's rows name
  (11 different ones at most). See "More enemy types" below for the words of each refusal.
- A battle holds 32 attack records; with more_enemies = on, 127.


The AI
------
`ai = ai.ai.txt` in enemy.ini means the ASSEMBLED block beside it, ai.ai: the
DLL has no assembler. Assemble it with
    python3 -I tools/ai_tool.py asm ai.ai.txt -o ai.ai
after each change of the text. When ai.ai is older than ai.ai.txt the log says
so at the battle (the block is used as it is). Missing ai.ai: the scene is
refused. `ai = none` gives the enemy a plain AI: it attacks a random party
member with its first attack (it needs at least one attack).


The models
----------
In one of your scenes, enemy slot 0, 1 and 2 (the order of `enemies =`) are
drawn as models 365, 366 and 367 (files ob.., oc.., od..), whatever `model`
says. With more_enemies = on and more than three names, the numbers go up to 375
(files up to ol..): see "More enemy types" below for which name gets which. For that battle, each model's files come from its enemy's model folder:

    enemies\<folder>\model\aa        the skeleton
    enemies\<folder>\model\ab
    enemies\<folder>\model\ac ...    the textures (as many as aa says)
    enemies\<folder>\model\am ...    the parts: one per bone with a part (aa says which)
    enemies\<folder>\model\da        the animations

Each file is named by its last two letters only: the game's file OBAC is
model\ac here.

WARNING: the game's battle archive holds a model of its own under these
letters (an unused one: obaa, obab, obam ..., ocaa ...). So:
- a folder with aa must have EVERY file its aa lists (ab, da, each texture,
  each part): otherwise the scene is REFUSED with a line naming the missing
  file, because the archive's file of that name would be mixed in;
- a folder with no model\aa at all is served nothing: the archive's own model
  of that number is drawn (whole), and the hand-over line says so.


Parts shown and hidden
----------------------
A file parts.ini beside the model's files says which parts are left out, by
looks. All parts are in the model from the start; what is hidden is loaded and
moved as always and only not drawn.

    [parts]
    ai_byte = 03f0        ; optional: the byte of the enemy's own AI memory
                          ; that holds the look's number
    [look 0]              ; how every battle begins; without it: all shown
    hide = bd be          ; parts by the last two letters of their files, or none
    [look 1]              ; 0 to 15
    hide = bb bc

A bone's children are not hidden with it: name each part.
The look is changed in two ways, and the later one stands until the battle is
over:
- an effect script's line `12 parts look=1` (who=targets, who=all; the
  Effects Player readme): at that frame;
- the enemy's AI writes the number into ai_byte (0000 to 03f8, in steps of 8).
  Only a change of the byte counts, and never while an action is shown: the
  game runs the scripts before it shows the action. So a byte written by a
  counter script counts after the blow that woke it and before the attack it
  queues. To change the look inside an attack use the effect line.
A look the file does not have is not taken. A mistake in the file: it is
refused with one line, and every part is drawn. A frog or another stand-in body
is not touched. Needs no key: the file is the switch. Read again at each battle.
Tested outside the game only.

In the log:
    model_parts: enemies\kraken\model\parts.ini: 2 look(s); AI byte 03f0
    model_parts: on: parts are left out around the game's three draw calls (...)
    model_parts: actor 4 (kraken): look 1 (effect 0700)      or (its AI)
    model_parts: actor 4 (kraken): its AI asks for look 3, which parts.ini
        does not have: look 1 stays
    model_parts: enemies\kraken\model\parts.ini names 1 part(s) the model does
        not have: eg
    model_parts: ... line N: <why>: the file is not used, every part is drawn
    model_parts: NOT on: the code at ... is not the game's: every part of every
        model is drawn

A skin file (model skinning, the Breaking Limits readme) can lie there too, as
model.skin.


Where it all happens, and when the game's own battle plays
----------------------------------------------------------
- When the game hands a battle over to the battle module, a map line or
  test_battle may name one of your battles. The scene is built then (its files
  read, checked, turned into the game's scene data). If anything is wrong, one
  line says what and where, and the GAME'S OWN battle plays.
- The Battle Square plays no scene of yours (refused with a line).
- The battle then loads the STAND-IN battle (the scene:formation that your
  formation's `camera` names); then everything is your scene's: its camera
  placement and pre-battle camera are those of `camera` in the GAME'S OWN
  scene.bin (read at start-up), as the compiler builds them, whichever
  scene.bin a mod makes the active one (New Threat's differs from the game's
  in 202 formations' camera bytes: your scene now looks the same under it).
- A battle of yours named by a scene's `next` or by a field's own BATTLE is
  built when it loads; if it cannot be built, the stand-in battle 0 (scene 0:0)
  plays instead, with a line.


What the log says
-----------------
At start-up:
    enemies: FF7_SpellExt_Enemies.ini: enemies all, scenes all, 1 battle map line(s), [models] 0 of 5 ...
    enemies: scene attacks indexed from ...\data\lang-en\battle\scene.bin (270336 bytes, 256 scenes, 696 records)
    enemies: registered (start-up): 2 enemies (...), 1 scenes (...), 0 file(s) skipped; 12 ms
    enemies: on: 2 enemies, 1 scenes ..., model pool 365-375 ...; the hand-over at 004082b5 is hooked; model files served through this DLL ...
At a battle of yours:
    enemies: battle 268 -> 1200 (DLL scene 300 'my_scene' formation 0; map, field 123 ...): enemies 365 'Name' (folder), ...; stand-in battle 318 (scene 79:2); AI 602 of 4096 bytes; 14 attacks (8 of the kernel); built in 9 ms
    enemies: DLL scene 300 written over stand-in 318 after loader call 1; field flags ...; pool models served from the enemy folders: the driver's file opens pass through this DLL until the battle is over
    battle 1200 (DLL scene 300 'my_scene', formation 0): enemies 365 'Name' (folder), ...; rows hold 365 366 365 -1 -1 -1; party ...
    enemies: model file OBAA -> enemies\folder\model\aa (asked by the driver)
    enemies: the DLL battle is over (its 3D data is freed): the driver's file opens are its own again
    enemies: the pool models of the last DLL battle are given back (another battle loads); the driver's file opens are its own
A refusal:
    enemies: battle 1200 (DLL scene 300 'my_scene', formation 0; test_battle) refused: folder/enemy.ini line 4: "abc" is not a number; the game's own battle 268 (scene 67, formation 0) plays


Attacks of several hits
-----------------------
In an [attack NAME] of a scene attack (id 0x100 and up):

    hits = 5                    ; 1 to 30 hits
    hits_on_every_target = yes  ; yes or no (no without the line)
    hit_elements = fire, ice    ; the element of the 1st hit, the 2nd, ... (8 at most;
                                ; the last one goes on), in place of `element`

- With `hits` alone each hit goes to ONE of the targets, picked at random by the game.
- With hits_on_every_target = yes each hit goes to EVERY target. It needs hits = 2 or more.
  All results together are at most 64: 21 hits at three targets, 16 at four. An attack
  with more is played with the game's random pick, with a line.
- hit_elements then go by hit: the 1st element for everybody's 1st hit, and so on.
- Each hit is worked out by itself at each target: it can miss, be critical, and
  give the attack's status by itself. For a status once in the attack use a low status_chance.
- The damage of one hit is what the attack does without the key. What the game
  takes off for several targets depends on `target`: with target = 0x07 nothing is
  taken off, with 0x0f each of several targets takes two thirds.
- An effect script shows one round of hits at each line `FRAME hit round` (the
  Effects Player readme). Use such a script for these attacks: a plain `hit`, and an
  effect of the game's own, show only the first hit on each target, and not the fall
  of one who dies at a later hit.
- tools/scene_compile.py and the config editor do not know these three keys yet.

Log lines:
    enemies: hits_on_every_target: 1 of this battle's 2 enemy type(s) have attacks with it
    enemies: hits_on_every_target is OFF: the code at 005d9dc8 is not the game's: ...
      (another mod changed that place: each hit goes to one target, as the game picks)

Enemy attacks with SpellExt's effects and cameras (stage 6a)
-----------------------------------------------------------
An [attack NAME] of an enemy (enemy.ini / generated.ini) may name a native
effect of FF7_SpellExt_Effects.ini (one with play =) and cameras of its own:

    [attack fire]
    id = 0x1b                        ; a kernel spell (00-37: magic)
    script = 4                       ; the model's cast script (it has the ec step)
    camera = 0x1a0                   ; the camera on one target (as before: any number)
    camera_multi = 0x1a1             ; the camera on several targets (needs camera)
    effect = 0x210                   ; the effect on one target
    effect_all = 0x211               ; the effect when the record has results on several (needs effect)

    [attack quake]
    id = 0x047c                      ; a scene attack (0x100 and up)
    ...
    script = 4
    effect = 0x270                   ; 0x100 and up: a SpellExt effect; 0-255 / none: the game's effect byte, as before
    impact = none

- A kernel attack takes effect on magic only (00-37): the game plays an
  enemy's summon (38-47), enemy skill (48-5f) or limit (60-7f) as one, with
  tables of its own (refused, with the line). Its record stays the kernel's
  (power, element, MP, the name shown); only the look is SpellExt's.
- A scene attack with effect 0x100 and up gets the game's enemy effect 94 in
  its record: a routine that loads no file and shows the hit. The DLL plays the
  native effect over it; when it cannot (see below), that plain hit is shown.
  Its record no longer has the effect byte ff, so what the game does for an
  ff attack is not done for it (Cover; a frog enemy's script choice).
- A kernel attack's effect and effect_all must have the same base (the native
  effect's `base =` in the effects file): the record holds one effect byte.
- The effect plays at the model script's effect step (ec): script 4 is the cast
  of every converted monster. With script 3 (the attack, f7, no effect step)
  the effect is never played: the DLL and the compiler say so (not refused).
- One target or several: chosen from the targets the attack has results on, as
  for a party member's spell with animation_all.
- Nothing of this goes in the scene image but a scene attack's effect byte, so
  the compiler's image and the DLL's stay the same bytes.
- Two enemies of one scene may give the same kernel ID different extras: each
  enemy (slot) keeps its own.

FF7_SpellExt_Enemies.ini [attack N] gives the same for attack ID N in any
battle (a battle of the game's own too), when the battle's DLL scene gives
none for that enemy and ID. Keys: effect, effect_all, camera, camera_multi
(needs camera), script (the model script played, 3 to 0x3f: your choice; the
enemy's model must have that script; 0 and 1 are idle loops and 2 the death,
so they are refused, here and in an [attack] section). When the DLL scene's
enemy lists the ID without extras of its own, the registry gives it effect,
effect_all and camera_multi only: that enemy keeps its own camera and script. A camera here is set by the DLL for one target
and, without camera_multi, several. Kernel IDs are every enemy's (one
[attack 0x1b] changes every enemy's Fire); scene IDs are unique in the game.

If the effect is refused at the attack's set-up, nothing of the effect is changed and the
game's own effect plays (a kernel spell's own, a scene attack's plain hit of
enemy effect 94), with one line that says why: the effect is not in the effects
file, is a copy (an enemy attack plays native effects, play =, not copies), its
script is refused, the two effects have other bases, native effects are off,
or (scene attacks) the enemy effect 94 is not the game's file-less routine
(checked at start-up). A native effect that cannot start at its effect step
(its files, no task slot) plays the game's routine of the record's byte instead:
for a kernel attack that is the native effect's base (00-04 or 19: base 0x00,
which every native effect of the effects file has today, is Cure's routine, so
Cure's look is shown); for a scene attack the plain hit of enemy effect 94.

Log lines (at most 200 in a run):
    enemies: scene-attack effects: enemy effect 94 is the game's file-less routine 005d4788 (no preload): ...
    enemies: actor 4's attack 001b (DLL scene 330, enemy slot 0): native effect 0210 (0211 on several), record effect 00, type 02, targets 0001; cameras 01a0 (one target) 01a1 (several)
    native effect 0210: started for actor 4 (effects\F8FIRE.txt, record effect 00, targets 0001, ...)
    enemies: actor 5's attack 0318 (...): effect 0299 NOT played: effect 0299 is not in FF7_SpellExt_Effects.ini; the game's effect 94 plays (type 20)


The picture of one of FF7's own spells: show
--------------------------------------------
In an [attack NAME] of a scene attack (id 0x100 and up):

    show = 0x02 0x13            ; the kind of the spell and its number, here Haste; or none
    camera = 0x20               ; the cameras stay yours: these are the game's own of Haste
    camera_multi = 0x25
    effect = 0x5a               ; plays only if the DLL cannot show the spell

- The attack then looks and sounds like that spell. Its name on the screen, damage,
  statuses, MP and cameras stay the attack's own. `script` must be a cast script, one
  with the ec step (4 in every converted monster).
- These can be shown; any other is refused, with this list:

    0x02 0x02  Cure3            0x02 0x03  Regen            0x02 0x08  Life2
    0x02 0x0b  Sleepel          0x02 0x0d  Silence          0x02 0x0e  Berserk
    0x02 0x13  Haste            0x02 0x15  Stop             0x02 0x17  DeSpell
    0x0d 0x14  Death Sentence   0x0d 0x16  Shadow Flare

  (0x02 is magic, 0x0d an enemy skill.)
- show and an effect of 0x100 and up (or an effect_all) cannot stand together.
- Not for a kernel attack (id below 0x100), nor in FF7_SpellExt_Enemies.ini.
- A DLL older than this key refuses an enemy that has it, and with it the battle:
  take the lines out before you put an older DLL in.
- tools/scene_compile.py and the config editor do not know the key yet.

Log lines (at most 64 in a run):
    enemies: actor 4's effect step: show 02 13 (Haste) shown
    enemies: actor 4's effect step: show 02 13 (Haste) NOT shown: the effect table's entry is not the game's: the attack's own effect plays


Beside FFNx
-----------
FFNx reads a battle model's files itself. While a battle of yours whose
enemies have model folders lasts, FFNx's two file-open imports (CreateFileA and
CreateFileW) pass through this DLL; they are given back when that battle is
over (at the first file the driver opens after it), or when another battle
loads. Every request that is not a pool model's file is handed on unchanged,
and nothing of FFNx's code is changed.

FFNx can replace a scene.bin block from a file scene.bin.chunk.N of a mod; it
looks for N from the game's ORIGINAL battle (the one the map line or
test_battle replaced), not from your battle or its stand-in. So a mod that
ships a chunk for that original scene puts its block in place of the
stand-in's: the stand-in's member index then picks another scene's member of
that block, or a garbage offset, and the stand-in's load reads that (what this
DLL writes over the loaded scene afterwards is your scene's either way; a
garbage offset may fail the load itself). No mod known to this project ships
one (New Threat 2.0 does not).

External sounds and voices of enemies 7 to 11. FFNx names an attacker's external sound files
(battle_enemy_XXXX_N, from the attacking enemy's number) and the enemy voice only for actors
4 to 9 (its sfx.cpp line 211 and voice.cpp line 842, "actor_id >= 4 && actor_id < 10"). So
enemies 7 to 11 (actors 10 to 14, more_enemies = on) play the plain sound numbers and have no
enemy voice. Read from the code of FFNx 1.24.3, the source this project has; the driver in
use is 1.25.2; not seen in the game. The effects player's own sounds (FF7_SpellExt_
EffectsPlayer_README.txt) are not affected.

[models] of FF7_SpellExt_Enemies.ini (365 = folder) is a testing aid: it serves
a pool model from a folder in EVERY battle, and while it assigns one, the two
imports pass through this DLL for the whole run. A battle of yours replaces the
assignment while it lasts.


More enemy types: 4 to 44 names (more_enemies = on)
---------------------------------------------------
The game loads three enemy TYPES for a battle (three different enemies, however
many of each). With more_enemies = on and breaking_limits = on in
FF7_SpellExt_Game.ini (FF7_SpellExt_BreakingLimits_README.txt), a scene of yours
may list up to 44 folders in `enemies =`, and one battle may hold up to 11
different enemies: one for each of its 11 rows.

    [scene]
    number  = 1707
    enemies = geezard, bite_bug, blood_soul, buel, bomb, funguar, cactuar, blobra, caterchipillar, glacial_eye, grat

    [formation 0]                    ; battle 6828: all eleven
    rows = geezard:-1500,0,-3000 bite_bug:-500,0,-3000 ... grat:1200,0,-2000
    [formation 1]                    ; battle 6829: five of them
    rows = cactuar:-1200,0,-3000 blobra:0,0,-3000 ...

The rules (the DLL's and the tools' alike):
- 1 to 3 names: exactly as before. Every battle of the scene takes all of them,
  the key on or off.
- 4 to 44 names: each battle takes only the names its OWN formation's rows use,
  in the order of `enemies =`, and loads only those folders. A battle holds at
  most 11 different names; 44 = 4 formations x 11.
- Each name once in the list.
- Model numbers: with 1 to 11 names, the n-th name is model 364 + n in every
  battle of the scene (the 11th is 375). With 12 to 44 names, each battle numbers
  its own: the k-th name its rows use (in list order) is model 364 + k. So a `next`
  from one formation to another of such a scene may give a number another folder.
- Models 370 to 375 (the 6th to 11th name of a list of 6 to 11, or the 6th to 11th
  enemy of a battle of 12 to 44 names) have the same files as battle stages 0 to 5
  (og.. to ol..): such an enemy cannot be in a battle on the stage of the same number
  (370 on stage 0 ... 375 on stage 5), and a folder without model\aa cannot be one of
  them. The DLL and the tools refuse either, with one line.
- Attacks: a battle holds up to 127 attack records (the game: 32); the first 32
  are in the scene's image, the rest the DLL keeps beside it.
- The AI: a battle of 4 to 11 enemies, or whose AI passes the scene's 4090 bytes,
  keeps it in the DLL's own block (up to 65535 bytes) instead of the scene's.
- A name no formation uses is never loaded: the log says so once (a note, not a
  refusal):
    enemies: scene my_scene: listed but used by no formation, so never loaded (1): bomb
- A mistake in one folder refuses only the battles whose rows name it, when that
  battle is built. The config tool's "Check this scene" builds all four battles.

Refused, with these words, naming the file and the line:
    ...: 4 to 44 enemies need more_enemies = on in FF7_SpellExt_Game.ini (1 to 3 without it)
    ...: 1 to 44 enemies (at most 11 different ones in a formation)
    ...: 4 to 44 enemies work in a DLL scene (number 256 and up) only: scene N is a scene.bin scene
    ...: enemy NAME is listed twice (a list of 4 to 44 names each once)
    ...: formation N names N different enemies: a battle holds at most 11
    the battle has N attack records: at most 127 (32 without more_enemies = on)
    the battle's enemy AI (N types) does not fit in 65535 bytes
Without the key, a list of more than 44 names says "1 to 3 enemies", as before.

The hand-over line says the AI's place and the attacks beside the image, for example:
    ... AI 4700 of 65535 bytes (this DLL's block); 45 attacks (21 of the kernel, 32 in the scene, the rest beside it); ...

The compiler (tools/scene_compile.py) builds such a scene's four battles one by
one, and with --images writes each battle's image and what lies beside it
(<scene>.b<battle>.raw and .beside.json); scene_readback.py --dll reads them back.

Beside other mods: Gameplay Tweaks 1.78's Enemy Stat Multiplier and Enemy
Randomizer scale the records the game's loader copies; a scene of yours writes
its own records over them, so they never scaled its enemies, and still do not
(its loop covers three types only in any case). Read from the code; not seen in
the game.

External sounds and voices are named by the enemy's model number (365 to 375 here,
0x016d to 0x0177), as for 365 to 369 before.


Where the DLL and the converter's compiler differ (by design)
-------------------------------------------------------------
- A UTF-8 byte-order mark at the start of a file is skipped (the compiler
  refuses such a file).
- `ai` names the assembled block (ai.ai for ai.ai.txt); `ai = none` exists.
- Numbers: decimal or 0x hex only (Python's 0o, 0b and _ are not taken).
- Kernel attacks (ID below 0x100) carry the ACTIVE kernel's record and name, as
  the game shows them (a SpellExt rename counts); items by name are the active
  game's item names (0-127).
- A formation's camera placement and pre-battle camera, and a scene attack's
  `base`, come from the scene.bin the DLL read at start-up (the log line says
  which file: the game's own, data\lang-en\battle\scene.bin). If it could not
  be read, the camera placement is the stand-in's as the ACTIVE scene.bin holds
  it (the stage 2b behaviour), and the line says so.
Testing battles from the menu
-----------------------------
With debug = true, the SpellExt menu's row "Fight: any battle" lists
every registered scene (its battles, file, enemies and stage) and starts the
one you pick from the field you stand in, as a test battle by default (no
rewards, a loss returns to the field, the party put back). It goes before
[battle_map] and test_battle for that one battle. See
FF7_SpellExt_BattleMenu_README.txt.


A battle's own music: music
---------------------------
In a scene file's [formation N]:

    music = 10                       ; 1 to 98, the game's music numbers

The battle starts with this music wherever it is started from: the SpellExt
menu, a field script, [battle_map], test_battle. Some numbers: 7 the normal
battle, 10 the boss battle, 52 J-E-N-O-V-A. Without the line the battle has the
music the field or the world map gives it, as before.

- Formations 1-3 take formation 0's value unless their own section gives one.
- FFNx, with its external music on, takes a file bat_NUMBER.ogg of its music
  folder first when the battle starts from a field, NUMBER the battle's
  (scene x 4 + formation), whatever number stands here - unless that number
  is already playing: FFNx ignores it then and looks for no bat_NUMBER file.
- A battle that follows by `next` goes on with the music of the first one. A
  wave's `music N` changes it as usual.
- A value that is not a number from 1 to 98 refuses the scene, with its file
  and line in the log. A DLL older than this key refuses every scene file that
  has it, and so do tools/scene_compile.py and the config editor.
Tested outside the game; not yet seen in the game.


A formation's far plane: far_plane
----------------------------------
In a scene file's [formation N]:

    far_plane = 155000               ; 64000 to 400000

The distance from the camera past which the battle draws nothing. The game's
own is 64000 for every battle; a large stage (a sky dome, a distant coast)
needs more. Without the line nothing is written and the battle is the game's.
Formations 1-3 take formation 0's value unless their own section gives one,
as with every key. A value that is not a whole number from 64000 to 400000
refuses the scene with its file and line, and the game's own battle plays.

The battle's end puts the game's 64000 back, so the field and the world map
find what a game battle leaves them. The log says "far_plane: on" at start-up,
then "far_plane: battle N (...): the far plane is 155000" in the battle and
"the far plane 64000 is put back" at its end. With "far_plane: NOT on" at
start-up (the game's code is not as this DLL expects it) the line is read but
not applied: the battle draws to 64000.

tools/scene_compile.py and the config editor do not take this key yet: they
refuse a scene file that has it, while the DLL plays it.


An effect that is there from the start: arena_effect
----------------------------------------------------
A looping effect can be in the arena as the battle fades in. Nobody casts it,
and nothing flies in: it is in place and moving in the first picture. In a
scene file's [formation N]:

    arena_effect = 0x5c0             ; an [effect N] number, or none
    arena_effect = 0x5c0, 0x5c1      ; or several at once, 8 at most

For the game's own battles, in FF7_SpellExt_Enemies.ini:

    [arena_effects]
    battle 268 = 0x5c0               ; the game's battle number, 0 to 1019
    location 12 = 0x5c0              ; every game battle on this location, 0 to 89
    battle 300 = none                ; not in this one, whatever its location says
    location 30 = 0x5c0, 0x5c1       ; several, as in a scene file

- N is a native effect with a loop (`play =` and `loop =` in
  FF7_SpellExt_Effects.ini; see FF7_SpellExt_EffectsPlayer_README.txt, part 6).
- Formations 1-3 take formation 0's value unless their own section gives one.
- A battle line wins over a location line. Your own battles (1024 and up) use
  their scene file only.
- Up to 8 effects per battle, with a comma between them, each once. One that
  cannot be shown is left out, with its line in the log; the others play. Up to
  4 loops of spells can run beside them.
- Order: solid things are drawn in the list's order, and the nearer one covers
  the other whatever the order. See-through ones lie over each other in the
  order in which they were first loaded in the battle: the list's order, unless
  a `next` formation asks for them in another one, which changes nothing.
- The game keeps 50 groups of effect files in a battle. With 34 or more of them
  in use an effect of this list, a single one too, is left out (a log line says
  so): the rest is for spells.
- Over a map change (`map name=` in an effect script) they go on: the map
  fades, they do not. An effect with `loop_map = fade` in its section, or all of
  them with `effects=fade` on the map line, fade out with the old map instead. A
  new map can bring its own: `start=` on the map line, or arena_effect in its
  [map NAME] (below).
- Keep the 3D models of all of them together under about 450 in a picture
  (Floating Planets has 60). FFNx with enable_lighting keeps 1024 draws a
  picture for everything, fighters and menus included.
- It plays the loop's frames (`loop =`), never `loop_intro`. There is no caster
  and no target: `at=target` and `at=caster` lines are not drawn, `loop_ends =
  ko` or `frog` never comes, and it stands in the arena's middle (plus loop_x,
  loop_z; with `loop_at = held` those two are not used).
- `loop_hide`, `loop_for`, `loop_sound` and the wall keys work as for a spell.
- It ends with the battle. "Re-init .ini files" ends it too; the next battle has
  it again.
- `next`: an effect the next formation asks for too goes on without a restart.
  The others end, and the new ones start. After a map change that ended or
  brought looping effects, a formation without an arena_effect of its own (one
  that only takes formation 0's) leaves what is there as it is; with one of its
  own, that list counts.
- If a spell of the same effect is cast, there is no second set: the one in the
  arena goes on.
- A value that is not none or 0x100 to 0xffff, or a list with a mistake in it,
  refuses the scene file. A number
  without a usable loop does not: the battle plays without the effect, and the
  log says why ("arena_effect: battle N: effect N is NOT shown: ...").

It needs enemies = on and stage_section on (they are unless you switched them
off). The log says "arena_effect: on" at start-up. An older SpellExt refuses a
scene file that has this key, or a list in it. tools/scene_compile.py and the config editor do
not take it yet.
Read from the code; not seen in the game.


A stage of your own: stage_model
--------------------------------
In a scene file's [formation N]:

    stage = 60                       ; the CARRIER: an ordinary location
    stage_model = mystage:s1         ; NAME or NAME:FOLDER

The battle draws the stage in SpellExtConfig\stages\NAME\ instead of the
carrier location's own. With a FOLDER, the files of
SpellExtConfig\stages\NAME\FOLDER\ win over those of NAME\, file by file (so
the textures can be shared and each folder have its own parts). Each name is
1 to 15 letters, digits, _ or -, folded to lower case.

The files are the game's stage files (battle.lgp's STAGEnn files), each named
by its last two letters, as in the enemy model folders: aa (the header), ab,
the textures from ac, the parts from am. The DLL serves them for that battle
only, in place of the carrier's own files; every other battle, and the
carrier location itself in the game's battles, stay as they are.

- Every file the header lists must be there, and each is checked before
  anything is served (the header's counts, the textures' and the parts' exact
  sizes). If one is missing, unreadable or wrong, nothing is served: one log
  line names the file, and the carrier's own stage plays.
- A folder with no aa is a note when the scene is read, not a refusal: the
  carrier's own stage plays.
- The carrier must be an ordinary location. 37, 57, 58 and 78 refuse the scene
  (the game has code of its own for those locations, whatever is drawn). A
  stage whose part 1 is drawn as an underlay (without depth), as the game does
  at 60, wants such a carrier: 60 is a good one.
- A `next` formation keeps the stage of the battle's start: the game loads no
  stage for it (the log says so). A stage with a stage.ini can still move to
  another of its sections at a `next` (stage_section, below).
- It needs FFNx: the files are served through the driver's own file opens (see
  "Beside FFNx"). The log says "stage_model: on" at start-up; with
  "stage_model: NOT on" the line is read but not applied.
- To FFNx the stage IS the carrier's (STAGE60 for carrier 60): its HD texture
  files (battle\STAGE60_T00_00.DDS and on) and its names in FFNx's
  lighting\config.toml are the carrier's. An HD file for the carrier in any mod
  applies to the served stage and to the carrier's own battles alike.
- Summons hide the stage's parts by the served stage's own ab, as for any
  stage.

The log, in such a battle:

    stage_model: battle N (...): stages\mystage\s1\ (28 parts, 8 textures: 38 files, ...) is served as location 60's files (qo..; FFNx names them STAGE60) until the battle is over
    stage_model: the driver asks for qoaa: stages\mystage\aa is served (the first of the stage's files)
    stage_model: the battle is over: the stage of battle N (...) is given back: 38 of its 38 files served; ...

The stage is given back at the battle's end (a win, an escape, a loss, a game
over), when the next battle loads, or once the battle's 3D data is freed,
whichever comes first.


A formation's cameras: camera_records
-------------------------------------
In a scene file's [formation N]:

    camera_records = -8455 -3238 -11571  3750 -1200 3500 | 971 -3175 -10741  0 -1200 -1500

One to three camera records split by |, each six numbers: the eye x y z, then
the point it looks at (focus) x y z, each -32768 to 32767 (white space or
commas between them). They replace the stand-in's three records (`camera`);
a record not given is a copy of record 0. `camera` is still needed: it gives
the opening sweep and the set-up's camera words.

Record 0 is the view the battle rests on between actions. The game moves to
record 1 or 2 only when a model script, an opening sweep or an enemy effect
asks for it; the action cameras play their own paths whatever the records
are. An eye equal to its focus refuses the scene. Check the eye yourself: the
game does not keep it out of the stage's walls, and the far plane (far_plane)
must reach the stage from it.

The log says, in the battle:

    camera_records: battle N (...): the formation's camera records are the scene file's (record 0, the resting view: eye (...), focus (...))

tools/scene_compile.py and the config editor do not take stage_model,
camera_records or stage_section yet: they refuse a scene file that has them,
while the DLL plays it.


A stage in its own frame, drawn at a section: stage_section and stage.ini
-------------------------------------------------------------------------
A stage folder can hold ONE stage in its own frame (its parts where the whole
place is, not moved under the battle) and a file stage.ini that names spots in
it, the sections. A formation then says where in that stage the battle is:

    stage = 60
    stage_model = mystage:whole      ; the folder holding the parts and stage.ini
    stage_section = 2                ; 1 to 16: a section stage.ini names

The DLL draws the stage moved so that the section's spot sits under the
battle's own centre. The fighters, the cameras and the effects stay where they
always are: only the stage moves. Without stage_section a formation is at
section 1. stage_section without stage_model refuses the scene.

stage.ini (beside the parts, in the folder stage_model names last: with
NAME:FOLDER it is FOLDER\stage.ini; with NAME alone NAME\stage.ini):

    [stage]
    sky_parts = still        ; still (the default) or move
    move = cut               ; how a change of section looks: cut (the default) or run
    run_speed = 4000         ; move = run: stage units a second, 1000 to 20000 (default 4000)
    run_most = 8             ; move = run: the longest run, in seconds, 1 to 30 (default 8)
    run_ease = 10            ; move = run: per cent of the run spent speeding up, as much slowing down, 0 to 50 (default 10)
    run_camera = 40          ; move = run: degrees the view turns round the point it looks at, out and back, -170 to 170 (default 40; 0 holds the resting view)
    fade_frames = 15         ; each fade, 1 to 120 drawn battle frames
    section 1 = 0 0 4000     ; x y z of the spot in the stage's own frame
    section 2 = 0 0 -7500    ; (y is down; each -65534 to 65534)

- `;` starts a comment. Keys and words in any case. Up to 16 sections, each
  named once; at most 4096 bytes, lines of at most 255 characters.
- sky_parts = still: parts 2, 3 and 4 (the files am+1 .. am+3 of the folder:
  for a stage made like the game's own, the sky, the far sea and the clouds)
  are drawn where the battle is, never moved, so the horizon stays put.
- A folder with a stage.ini is all or nothing, as every stage: its stage.ini
  must read well, every part must be in that folder (not in NAME\ above it),
  the stage's descriptor (ab) must say draw mode 1, and the formation's
  section must be one stage.ini names. Otherwise nothing is served (one log
  line) and the carrier's own stage plays.
- Section folders without a stage.ini (the baked kind) are served as they
  always were, never moved.
- The stage is moved only once it is loaded, and only when its header, its
  descriptor and every part were the folder's files (one log line otherwise).

Moving in a battle: a formation with `next` whose next formation names the
same stage_model (the same NAME:FOLDER) and another section moves the battle
there. The screen fades to black (fade_frames), the stage changes while it is
black, it stays black until the next formation's enemies are placed (at most
150 frames), then fades back. The party stays where it stands; the game's own
camera glides to the next formation's record 0, as at every `next`. A next
naming the section the battle is at already, a section stage.ini does not
name, or another stage keeps the section (the log says so). Pausing holds the
fade; leaving the battle in any way ends it.

With move = run in stage.ini the move is a RUN instead of the fade: the stage slides
along the straight line from the old section's spot to the new one's, speeding up and
slowing down (run_ease), at run_speed units a second, while the standing party members
play the game's own running-away animation, the view turns by run_camera degrees round
the point it looks at and back, the battle's time stands, a knocked-out member fades out
and back in at the arrival, and the next formation's enemies stay hidden until the
arrival, then fade in. The run starts once the last enemy's death has finished. A run
that would take longer than run_most seconds (distance over run_speed) is a cut, as with
move = cut. Each of the four run_ keys is one whole number in its range, given once; a
fault refuses the stage.ini, and the log says the line. The log, besides the lines below:
    stage_section: ...: the battle moves from section 2 to section 3: a run of 3.50 s (run_speed 4000, run_ease 10%, run_camera 40), once the chain reaches its mode 7
    stage_section: ...: a run from section 2 to section 3 would take 9.12 s, more than run_most = 8: a cut
(Read from the code; not yet seen in the game.)

The log:

    stage_section: on (0042e5a6 -> 004302e8, 0042e9f0 and 0042ea24 -> 0042f1ad: 3 of 3 chained; ...)
    stage_section: battle N (...): stages\mystage\whole\ is a stage in its own frame (4 sections; the sky parts still; cut, 15 frames a fade): section 2, drawn moved by (0, 0, 7500) once it is loaded
    stage_section: battle N (...): section 2: the stage is drawn moved by (0, 0, 7500); the sky parts 2-4 are not
    stage_section: battle N+1 (...): the battle moves from section 2 to section 3: a fade to black, the new section, a fade back
    stage_section: battle N (...): moved to section 3 (the screen black): the stage is drawn moved by (0, 0, 24000)
    stage_section: battle N (...): faded back in at section 3
    stage_section: the battle is over: the stage of battle N (...) (stages\mystage\whole\) is given back (it was drawn moved, at section 3)

At start-up "stage_section: NOT on" (the game's bytes not as expected, or
stage_model not on) means a folder with a stage.ini is not served; the
others are.


Maps the battle may change to: [map NAME]
-----------------------------------------
An effect script's line "map name=NAME" changes the battle's map (the Effects Player readme). A folder of
SpellExtConfig\stages can be named there directly; a [map NAME] section gives a map a name and settings:

    [map Night]
    stage_model = mystage:dark       ; FOLDER or FOLDER:SECTION, as in a formation
    stage = 60                       ; the location whose rules it has; 60 when not given
    fade_out = 1                     ; seconds, 0.1 to 5, when the script gives none
    fade_in = 1.5

    stage_section = 3                ; for a folder with a stage.ini: the section under the battle (else 1)
    textures = 15                    ; own (when not given), or 0 to 89: the map goes by that game map's name, so
                                     ; HD pictures made for it are used, as in a battle that begins on the folder

    arena_effect = 0x5c1, 0x5c2      ; the looping effects that come in with this map, 8 at most, or none

Without stage_model, stage = 0 to 89 is the game's own map (not 1, 18, 37, 57, 58, 68, 69, 71, 78).
- arena_effect: they come up from black with the map. One of them that runs already goes on (a spell's stays the
  spell's, with its own loop_ends and loop_for); what runs and is not in the list stays too, unless
  it fades (loop_map = fade in its section, or effects=fade on the map line). A start= on the map line counts
  instead of this list. To give a game map a list, write a section with stage = its number and ask for the section's
  name: "map name=2" itself has no list. The map a battle begins on takes its effects from the [formation N];
  "map name=start" brings none of them back by itself.
- NAME: 1 to 31 letters, digits, _ or -; not only digits; not start.
- The sections belong to the whole scene file, all its formations; the file may hold 64 sections in all.
  A battle that goes on in another scene (next) uses that scene's.
- A battle that begins on a folder may change too; start brings that folder back, at its section. A next
  formation that names another section of it while another map is shown moves the place start leads to.
- A wave's move to an [area] moves the stage only while that stage is shown. While another map is shown the
  move stays in the arena, and start comes back at the place the stage was left, not at the wave's area.
- far_plane belongs to the formation, not the map: a battle that goes to a deep map (Junon) needs
  far_plane = 205000 from its beginning.
A wrong key or value refuses the scene, with the file and line in the log. A folder that is not there is a
note in the log, and the change to it is refused.
The log says "map change: folders on" at start-up.

A map of your own, step by step:

1. Make the folder SpellExtConfig\stages\mymap (1 to 15 letters, digits, _ or -; not only digits).
2. Put the map's files in it: aa, ab, the pictures from ac, the parts from am ("A stage of your own",
   above). The easy way is to begin with a map of the game: take its files out of battle.lgp and leave out
   the first two letters of each name (ogaa becomes aa). Map 0 is og.., 1 is oh.., 19 is oz.., 20 is pa..,
   60 is qo.. Then change the pictures or the parts. Not one of the nine maps named above.
   Maps 10, 11, 27, 28, 40, 70, 80, 81 and 85 draw their floor in another way. For a copy of one of them
   write a section with that map's number, here for a copy of map 40:

       [map Mine]
       stage_model = mymap
       stage = 40

   and ask for map name=Mine. Named directly, the copy has the rules of map 60 and its floor disappears,
   all of it or a part, and the log does not say so. In a formation too: stage = that number.
3. If you make the parts yourself:
   - the floor is at height 0 under every place where somebody stands in the battle;
   - the first part (am) is drawn without depth: all that is drawn after it covers it. If a sky or the
     ground beyond is drawn behind your floor, make am a small piece hidden under the floor, and let the
     floor be a later part;
   - the picture of a group of faces is the number at +0x10 of the group's drawing record (100 bytes). The
     number in the group itself is not used. The first picture (ac) is 0;
   - at most 10 pictures and 100 parts; faces are seen from one side only.
4. For the same place in another light, make a folder in the folder (stages\mymap\night) with only the files
   that differ. Its name is mymap:night.
5. Make an effect script with the line, for example, 10 map name=mymap (the scripts MAPTOUR2_*.txt of the
   test battle do nothing else), give it a number in FF7_SpellExt_Effects.ini, and let an enemy's attack or
   a spell use that effect. A [map NAME] is needed only for the settings above, and for a copy of one of
   the maps listed in step 2 (10, 11, 27, 28, 40, 70, 80, 81, 85).
6. Start the game again: new files are found at its start only. If the map does not come, the log's
   "map change:" lines say which file is wrong.

HD pictures and FFNx's light: a map that is changed to goes by its own name, STAGE_MYMAP, or
STAGE_MYMAP~NIGHT for a folder in it, so its HD files are battle\STAGE_MYMAP_T00_00.DDS and on, and
STAGE_MYMAP_T00 is its name in FFNx's lighting\config.toml. A battle that BEGINS on the folder still gives
it the name of the formation's `stage` (STAGE60_T00_00.DDS). With textures = 60 both use the same files.
(Read from the code; not yet seen in the game.)


One battle in phases: waves, places and moves
---------------------------------------------
A DLL scene's formation can play as one battle in phases: enemies come in waves,
and the party and the enemies can move to new places, walk or run there, or
travel along a sectioned stage (stage_model with stage_section). Everything here
works in a DLL scene (number 256 and up) only. The log says "waves:", "places:",
"walks:", "frames:" and "triggers:".

THE WAVES: [waves N], beside [formation N]

    [waves 0]
    stay = 1                       ; rows there from the start to the end (a boss)
    wave 1 = 2 3                   ; there from the start
    wave 2 = none | after hp 1 70 | retire fade | music 62 | move fall_back
    wave 3 = 4 5 | after hp 1 40 | retire stay
    wave 4 = 6 | after attack | move last_stand
    move_var = 20f0

- Rows are numbered 1-11 in the order of `rows`. Every row is in `stay` or in
  exactly one wave. stay and wave 1 together name a row at least. A wave may be
  `none` (no row: a phase). Waves are numbered 1, 2, 3 ... in turn, up to 16.
  Wave 1 takes no option.
- Options of waves 2 and up, after `|`, each once:
    after dead      (the default) every row of the earlier waves is out of the
                    fight (stay rows do not count)
    after hp R P    row R's HP is at or below P per cent (1-99). R is a stay row
                    or a row of an earlier wave that no wave in between retires.
                    Needs retire stay or retire fade.
    after attack    the wave comes when its move is ASKED (below). Needs move NAME.
    retire stay     (the default when no retire is given) the earlier waves'
                    living rows fight on
    retire fade     they leave the fight as the wave comes: faded out, out of
                    the queue, their time gauge stopped, a Manipulate on them
                    ended. They give no EXP, AP, gil or items. A retired row
                    takes no leg in the wave's move. A row turned to stone
                    is not retired: it stays (and fights on if cured).
    music N         the battle's music becomes N (1-98, the game's music
                    numbers) as the wave comes; not if the battle is ending
                    then. Give it on the wave or as music = N in its move.
    appear fade     (the default) the game's fade-in where the wave stands
    move NAME       the wave comes with [move NAME] (below)
- Whatever its trigger, a wave also comes when nothing else is left to fight.
  So the battle is won only after the last wave, and never stands with
  nothing to fight (an after attack wave whose caller died comes this way).
- One wave comes after an action. A wave's enemies can be targeted once their
  fade-in is over. Until their wave comes they cannot be seen, targeted or hit.
  An enemy's AI may still bring in a row itself, the vanilla way (4020-4024).
- move_var = WORD: an AI global word (20f0, 2100 or 2130: words no game code
  and no vanilla AI script uses; the game clears them at the battle's start).
  Not 2040: vanilla AI reads it as a target mask (Vincent's Limit forms, some
  enemies). The AI writes n there (ai_tool: addr.word 20f0 / push.b 03 /
  store); after that action the DLL reads it, writes 0 back, and asks for the
  scene's n-th [move NAME] (in the order of the file, 1-16). Needs an after
  attack wave. An ask that does nothing (below) is used up: write it again on
  a later turn.
- ASKING for a move: an after attack wave comes when its move is asked, at the
  end of the action that asked it:
    - by move_var (the enemy's AI), or
    - by a native effect line `FRAME move name=NAME` (any cast that plays the
      effect: an enemy's attack, a party member's spell, limit or E.Skill).
  The wave comes only if it is the NEXT wave and its move is NAME; any other
  ask (another move, a wave not yet next, a move already walking) does nothing,
  with one log line.
- The music is played through the game's own battle-music call, so FFNx plays
  it on the battle's channel (the field's music resumes after the battle as
  usual). The victory fanfare and the escape's music are the game's own; a wave
  that comes as the battle is won or fled plays no music.
- Named and refused, for later: section S, appear drop / script N; the keys
  mover, hold_time, stay_script (a stay row walks through its leg in a move).

THE PLACES: party_spots, [spots N], [party_spots NAME]

    [formation 0]
    party_spots = line             ; where the party stands at the start (not with kind = surrounded)

    [party_spots line]             ; slots in order; a count not given: the game's own layout
    3 = -1400, 0, 2600 | 0, 0, 2600 | 1400, 0, 2600
    2 = -700, 0, 2600 | 700, 0, 2600
    1 = 0, 0, 2600
    face = keep                    ; keep (default) | enemies | degrees (0 looks toward the enemies' usual side)

    [spots 0]                      ; named places of formation 0 (spots 0-3, one section per formation)
    front = -600, 0, -1500
    flank = -2800, 0, -2000 | face 120

- A place moved this way is the actor's new home for the rest of the battle:
  every action, a KO and a raise bring it back there.
- A back-row member stands 516 behind its place.
- Formations 1-3 inherit formation 0's party_spots (as its other keys).
- Refused: two places of one layout, two enemies, or a party place and an
  enemy, closer than 300; places outside -32767..32767.
- Check every place with the target finger in mind: the finger shows only when
  the target's aim point is inside the battle view above the command window.

THE MOVES: [move NAME]

    [move fall_back]
    carrier = 0x0709               ; the scene attack that carries a walk (below)
    mover = 1                      ; optional: the row that carries it first
    camera = follow                ; follow | carrier (the default)
    area = s3                      ; optional: the move ends in [area s3]
    dead = fade                    ; fade | carry | stay: the party's knocked-out members
    music = 62                     ; optional: the music as the move starts
    party = line | walk | anim run | via 600, 0, 9000 | shape curve | time 5 | ease 20
    row 1 = to 0, 0, -3400 | walk | anim own 2 | via -500, 0, 6500 | shape curve | time 5 | end_face party
    row 3 = to 1800, 0, -2600 | fade | delay 3

- A leg: `party = PARTY_SPOTS | ...` or `row R = to X, Y, Z | ...` (to SPOT,
  or path P > .. > T). Its kind: jump (the default: at its place at once),
  walk, or fade (faded out, placed, faded in).
- Leg options: end_face keep|party|enemies|D (where it faces at the end; an
  enemy faces the party by default in a normal battle), row keep|front|back
  (the party; kinds normal, preemptive and back), row N and cover BITS (an
  enemy's row and cover mask).
- Walk options: via P > .. (the party's: its centre; at most 6), shape
  line|curve, speed U (units a second: party 4000, enemies 2500) or time S
  (0.1-20 s), ease P (0-50 %, default 10), delay S (walk and fade), face
  path|keep|D and turn_rate D (720 a second), anim run|own N|none (run: the
  party's escape run, its default; own N: the model's animation N looped; none:
  its idle, an enemy's default), face_offset D (-180..180: while the walk's
  animation plays the facing is turned by D, for an animation that turns the
  model itself; anim run takes 180 by itself, anim own 0).
- A move with a walk or a fade is CARRIED by an action, so nothing else acts
  meanwhile; battle time stands; the wave appears at the arrival.
    carrier = ID   an [attack] of a row's enemy with target = 0 and a SpellExt
                   effect (0x100 and up) whose script holds `N move hold`. The
                   DLL queues it itself (priority 0); the AI need not use it.
    mover = R      the row that carries it first (else the first living row
                   whose enemy lists the carrier). With no mover the move is
                   made as jumps.
- camera = follow: the view rides with the walkers (the party's centre).
- [area NAME] = section N (stage.ini's section N: the formation needs
  stage_section) or offset = X, Y, Z, and turn = D (-180..180). With area =
  NAME every leg's target is a place IN THE AREA; via points are in the arena
  the move starts in. It needs camera = follow or frame = carry, a walking
  party leg whose party_spots give 3, 2 and 1 members, dead = fade or carry,
  and a leg for every row that may stand in the fight (stay rows and earlier
  waves' rows, except the ones a retire fade took out). After the carrier's
  action the whole fight is put back at the battle's origin and the stage
  moved under it, in one step: the picture does not change.
- frame = carry (with an area, not with follow): the stage slides and turns
  under the fight every frame instead.
- In a surrounded formation only enemies move (no party leg, no party_spots,
  no area). In battle kinds other than normal, facings are keep, 0 or 180.
  In a pincer an enemy that crosses z 0 changes its side (log line "places: ... row N now stands behind the party
  (pincer): its group is the back one").
- Refused, each with its file and line: a walk with no carrier, a carrier on
  jumps or not fit to carry, a walk past a short or longer than 20 s, two
  walkers (or a walker and a standing actor) closer than 300, two enemies with
  one home, music on both the wave and its move, and the rest named above.
- A section area's walks are checked in the game only for the +-32767 limit:
  check the rest yourself (the deck, the target finger, the spacing).

Not seen in the game: the waves, places and moves above are read from the code and
tested offline only; the tests that need the game are still to be done.


A pincer battle: kind = pincer
------------------------------
Enemies on both sides of the party, with the game's own pincer rules. In a scene file's [formation N]:

    stage = 79
    camera = 29:0                    ; the cameras of one of the game's own pincers
    kind = pincer
    rows = geezard:-900,0,-3000:1 geezard:900,0,-3000:1 bite_bug:0,0,3000:1

A row's z is its side: below 0 in front of the party, above 0 behind it (0 counts as in front: do not use it).
The DLL writes the game's front / back mark from it; there is no key for it.
- 1 to 6 rows, or 1 to 11 with more_enemies = on, split as you like.
- The party stands at z -200 to 200. The game's own pincers have their enemies 2000 to 6000 away.
- A blow from the side a member is not turned to counts as from behind (doubled) and turns them round.
- "All enemies" is one side: left and right change it in the menu; else chance chooses.
- No escape while both sides have an enemy to fight. The enemies' time gauges start nearly full, the party's empty.
- Row numbers and cover bits are compared over both sides: give the nearest enemies of each side row 1, and use
  other cover bits on each side.
- [waves N]: a hidden row belongs to its side from the start; a side with only hidden rows counts as empty.
- [move NAME]: an enemy moved over z 0 belongs to its new side from then on. Give it end_face 0 (now behind the
  party) or end_face 180 (now in front of it): it is not turned by itself.
- party_spots: keep the party near z 0. A `next` after a pincer should be a pincer too.
- With every row on one side the battle plays, with one log line: "kind = pincer, and every row stands ...".
Read from the code and tested offline with the game's own code; not seen in the game.


The party's places in a surrounded battle: party_radius and party_front
-----------------------------------------------------------------------
In a scene file's [formation N], for a formation with kind = surrounded (the party stands in a triangle
with the enemies round it; in any other kind the two keys are read but not used):

    kind = surrounded
    party_radius = 600               ; 200 to 3000, default 600
    party_front = 0                  ; 0 to 359 degrees, default 0

The party's three places stand on a circle round the arena's origin, party_radius battle units from it,
120 degrees apart: place 0 (the leader) in the direction party_front, then place 1 at party_front + 120 and
place 2 at party_front + 240. Each member faces outward, away from the origin. party_front turns the whole
triangle (at 0 place 0 stands at x = 0, z = -party_radius). Each enemy belongs to the place whose direction
is nearest its bearing from the origin and faces that place. Without the lines the defaults hold; formations 1-3 take formation 0's value
unless they give their own, as with every key. A value that is not a whole number in its range refuses the
scene with its file and line:
    (the scene file) line N: 5000 is outside 200..3000
At most 2 enemies may stand in front of each of the three places (6 rows in all): a surrounded
formation with more rows, or with more than 2 in one place, is refused with its file and line.
Neither key is in the scene image: the DLL keeps them beside it. The log, in the battle:
    surrounded: battle N formation 0, ...: party_radius 600, party_front 0 degrees: ...
and "surrounded: ... plays as a normal battle" when the placement calls are not hooked (the start-up line
"surrounded:" says so). Read from the code; not seen in the game.


60 fps battle animations: animfps and battle_frame_factor.txt
-------------------------------------------------------------
The game's battle animations run at 15 frames a second; FFNx can draw them at 60. A mod that ships battle
animations with F times the frames (an animation of n frames played once has F*n - F + 1, one that loops
F*n, original frame k at F*k; the 60 fps sets have F = 4) tells the DLL by one file:

    <mod folder>\spellext\battle_frame_factor.txt         contains:  4

7th Heaven serves it to the DLL as <game>\direct\spellext\battle_frame_factor.txt, from the mod folders
that are active, so the folder that holds the F-times animations is the one that holds the marker too.
The file holds one whole number from 1 to 8 (one or two digits; spaces, line ends and a UTF-8 byte-order
mark are passed over; at most 64 bytes). It is read at start-up and at "Re-init .ini files". No file, or
a file that is not such a number, means F = 1: the animations are the original frames and everything is as
it was before the marker existed. With F above 1 two things change, nothing else:
  - a prop's prop_frames (FF7_SpellExt_Limits_README.txt) keep counting the ORIGINAL frames: the prop is
    shown while frame / F is in its FIRST-LAST, so the last original frame stays on screen until the next one's;
  - an enemy model the DLL serves from SpellExtConfig\enemies\FOLDER takes its animations (`da`) from
    enemies\FOLDER\model_x<F>\da (model_x4\da for F = 4) when the folder has that file, else from
    model\da as before (the original frames, which play F times too fast at 60 fps).
The log, one line at each reading:
    battle animations: factor 4 (start-up, <game>\direct\spellext\battle_frame_factor.txt): prop_frames counts the original frames (...)
    battle animations: factor 1 (start-up): no <game>\direct\spellext\battle_frame_factor.txt is served, so they are taken as the original frames; ...
    battle animations: factor 1 (start-up): <game>\direct\spellext\battle_frame_factor.txt is served but it is not one number from 1 to 8: ...
and, for a model folder with no 4x file (up to 20 lines a run):
    enemies: model file ..: enemies\FOLDER\model_x4\da is missing (the battle animations are x4): model\da is served, so model N's animations are the original frames

animfps is the name of the 7th Heaven option (in the mod's mod.xml, a list: Original or 60 fps (4x)) that the
author of such a mod gives players to choose which set is served: a ModFolder with ActiveWhen="animfps = 1"
holds the F-times files and the marker, and is listed ABOVE the folders that hold the original files (7th
Heaven serves a name from the first active folder that holds it). It is not a key of any SpellExt file; the
DLL knows only the marker. The player sets it to match the FPS mode of the 60/30 FPS Gameplay mod (Original
with Original, 60 fps (4x) with Full 60 or Full 30), and restarts 7th Heaven and the game after a change.
This package contains no such animations and no animfps option. Read from the code and mod.xml; not seen in
the game here.


More enemies: rows 7 to 11
--------------------------
A formation's `rows` line takes up to 11 enemy:x,y,z (optionally :row and :cover) with
more_enemies = on and breaking_limits = on in FF7_SpellExt_Game.ini
(FF7_SpellExt_BreakingLimits_README.txt). The first six go in the scene image as before;
rows 7 to 11 are kept by the DLL beside it. The enemies are the scene's three enemy
folders, as many rows as you like of each; the battle's enemy count is the number of rows.

    rows = a:-1000,0,-1500:1 a:0,0,-1500:1 b:1000,0,-1500:1 b:-1000,0,-2600:2 a:0,0,-2600:2 a:1000,0,-2600:2 b:-500,0,-3700:2 b:500,0,-3700:2

What changes in a battle of 7 or more enemies (Read from the code; not seen in the game):
  - the party's menus, cursor and "all" targets reach every enemy;
  - spoils: the game gives the first four different drops; a fifth or later different drop
    is added to the inventory with the spoils (the log has a line for it);
  - deaths: a disintegrate death needs a slot of the game's list of ten; the list keeps 4
    free for fades and moves, so with many enemies dying at once the later ones play the
    plain death (one log line a battle);
  - one action shows up to 255 results and 127 display records (the game: 128 and 64);
    the headroom line at the end of a battle says how close it came;
  - no enemy of more than 48 bones needs special care in rows 7 to 11 (the wide models'
    tables follow the battle's actors);
  - the converter's compiler (scene_compile.py) takes 11 rows for a DLL scene and says
    that rows 7 to 11 need the two keys; --rows-most 6 checks a scene as without them.
The config app's check says the same, and its 3D view draws the 11 enemies.


Each enemy's HP as a bar: enemy_hp_bars
---------------------------------------
In FF7_SpellExt_UI.ini, the file for what SpellExt adds to the screen (make it if it
is not there):

    enemy_hp_bars = on               ; or off (the default, also without a line)

Every living enemy gets a small bar over its model, which goes where it goes. Its
length is the HP left; no number and no name is shown. Its colour is green at full
HP, turns to yellow towards half and to red towards a fifth, and is red below. It
works in every battle, the game's and yours, with up to 11 enemies.
"Re-init .ini files" reads a change of the file at once.

The SpellExt mod has a switch for this in 7th Heaven: the option "Enemy HP bars" (My
Mods, the mod, Configure Mod). Where a mod has that option, IT decides, and
enemy_hp_bars in the file above does not count. A change of it counts from the next
start of the game. The file decides when there is no such option. The log says which:

    enemy HP bars: on by the mod's option (...)

A mod of your own gives its players the switch in the same way: 7th Heaven serves one
of two folders, each with a text file spellext\enemy_hp_bars.txt that says on or off
(one word, at most 64 bytes). If the file says anything else, the log has a line with
"is not used" and FF7_SpellExt_UI.ini decides. In mod.xml, beside the option enemyhpbars:

    <ModFolder Folder="hpbars_on" ActiveWhen="enemyhpbars = 1" />
    <ModFolder Folder="hpbars_off" ActiveWhen="enemyhpbars = 0" />

- A bar moves when the damage number is shown, each hit by itself, and follows
  healing too. At 0 it fades out.
- The bars come when the battle's opening view is over (about 4 seconds, not
  measured). Safer Sephiroth, Heli Gunner and Motor Ball have theirs when their entrance
  is over.
- A petrified enemy keeps its bar.
- An enemy the party cannot aim at has no bar. An enemy that hides, or has no body
  on the screen at that moment, has none until it is back.
- During summons, long limits and effects that hide the arena the bars belong to the
  scene: an enemy keeps its bar for as long as you see the enemy. What stands before
  the enemy covers the bar too, and flashes and fades lie over both. An enemy the
  effect takes away has no bar meanwhile; the bar is back with it at once, with the
  HP it then has. There are none while an opening view or an entrance runs.
- Bars that would cover each other are stacked. A bar stays on the screen, between
  the action's name and the command window: where an enemy's top reaches behind the
  name, it lies over its body.
- An enemy with several targets (parts) has a bar for each.
- The log says "enemy HP bars: on ..." at the start and one line a battle. If
  another mod changed one of the places in the game it needs, it stays off and the
  log says which; the rest of SpellExt goes on. If it is only the place at 0041bd76,
  the bars work, but are away during summons and the like.
The bars were seen in the game on 2026-12-26; the single cases above, and the bars
during summons, are read from the code and tested outside the game.

ANOTHER LOOK FROM AN OPTION OF YOUR MOD
  A folder of the mod that an option switches on (ModFolder with ActiveWhen in mod.xml) may hold
      enemies\FOLDER\model\...       every file of the model, and model.skin, parts.ini if it uses them
      enemies\FOLDER\model_x4\da     its animations for 60 frames a second
  While it is on, that enemy is taken from there, whole, and nothing of it from SpellExtConfig\enemies\FOLDER. The
  folder in SpellExtConfig stays: it is the look with the option off, and the scene is checked by it.
  The two must be the same figure for the battle: at least as many movements, in the same order, and the same bones
  where the enemy's AI, parts.ini or the scene name one.
  If a file its aa names is missing, or da (or model_x4\da) has another number of movements than aa says, the option's
  folder is not used and FF7_SpellExt.log says why. A model.skin, parts.ini or model_x4\da it does not have is simply
  not there; the one in SpellExtConfig is not used beside it.
