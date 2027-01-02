FF7 SpellExt - character file
=============================

File: FF7_SpellExt_Characters.ini, in the SpellExtConfig folder next to ff7_en.exe. Read once, when the
game starts. Problems are reported in FF7_SpellExt.log with the line number.
Without this file the game has its original nine characters only.

Each new character is a section named by an ID of its own, [12] to [43]: up
to 32 characters, the ROSTER. [12] is kept in the save file itself; the others
in a small companion file written with every save (see Known limits).

Seats
-----
The game itself can only know four new characters at a time: character IDs
12, 13, 14 and 15, the SEATS. (Two, 12 and 13, with `seats = 2` in
FF7_SpellExt_Game.ini, or if another mod has changed the piece of the game
that makes room for 14 and 15; the log says which.) A character of the roster
takes a seat when it is put in the party, and that seat's ID is what the game
sees: in the party, in the PHS, in a save. A character without a seat exists
only in this mod: it keeps its record (level, equipment, materia) and gets it
back when it is seated again, for as long as the game runs.

  - When the game starts, and after a load of a save that says nothing else,
    each seat holds the character whose section has the seat's own ID: [12]
    in seat 12, [13] in seat 13, and so on. A save remembers who sat where.
  - The External Characters screen of the SpellExt menu (debug = true in the
    game file) lists the whole roster and puts any of them in a party slot,
    giving it a seat: an empty one, else that of a character who is not in
    the party (who keeps its record).
  - The game's PHS shows the characters who have joined (see Joining below),
    with a seat or without one, unless a field script hides them. A seat
    alone is not enough. Putting a character in the party from the External
    Characters screen makes it join.
    With more than nine characters to show, the PHS grid scrolls: Down on
    its bottom row (or Up on its top row) moves it one row, and a line under
    the grid says which rows are shown. While a character in the grid is
    chosen and waits for the second press, the grid does not scroll (the
    buzzer): choose the party member first, then scroll to the other one.
  - The Materia menu's Exchange lists the game's nine and then every new
    character the PHS would show, with a seat or without one, and any who
    is in the party. Materia can be moved between all of them and the
    stock. A character who has not joined, or whom the story hides, is not
    listed. (A character without a seat shows its old HP and MP in the PHS
    after an HP Plus or MP Plus was moved: they are worked out again when it
    comes into the party.)
  - Huge Materia: a mastered materia counts for Master Magic, Master
    Summon and Master Command whoever wears it: the game's nine, or a new
    character the PHS would show (with a seat or without one) or who is in
    the party. The same for Bahamut and Neo Bahamut and the Bahamut ZERO
    stone. In the original game one of each is then taken for a master:
    from the nine first, then the stock, then the new characters. New
    Threat 2.0 takes none. What a hidden character wears does not count and
    is not taken. With all 200 places of the materia stock taken, what a
    new character wears does not count either: the materia given would be
    lost. Make room for one first.
  - After a won fight a new character who waits in the PHS gets the same
    experience as an original one who waits: half of the fight's (all of it
    with Gameplay Tweaks' EXP Share), with the levels, HP and MP that come
    with it. With or without a seat. A character who has not joined, or whom
    the story hides, gets none. No limits are learned while waiting, as in
    the game. The highest HP and MP of a character without a seat may change
    by a point or two when it comes into the party: only then does the game
    work them out exactly.
  - Fort Condor's watch room picks the fight, when the enemy reaches the shed,
    by how many people are in the party and by their average level. Every
    party member counts now: a new character with its own level, the game's
    nine as before (Aeris the way the game, or New Threat, counts her). With
    none of the nine in the party the game divided by zero there and would
    have crashed; it no longer does. No field file is changed: it is done in
    memory as the room is read. The room is known in four forms: the game's,
    New Threat's, and this mod's own copy of each. If another mod has
    changed that one script, the room is left as it is and
    FF7_SpellExt.log says so ("watch-room levels NOT changed").
  - A character the game has locked in the party (a field script's lock:
    the leader, or whoever a scene requires; seats 12-15 too) cannot be
    taken out of the party by the PHS (the buzzer), also when another mod
    has turned the game's own refusal off. A locked character who is in
    the grid (another mod's battle swap took it out) may be put back. A
    character without a seat never takes a locked member's place, nor the
    seat of a locked seated character.
  - A field script that names character 12 to 15 means "whoever is in that
    seat"; if the seat is empty, the character whose section has that ID.

    [12]
    name = Tester
    base = 7

A comment starts with ; or # at the start of a line or after a space.
Numbers can be decimal or 0x-prefixed hex.


Two ways to define a character
------------------------------
1. From a base.  Give `base = <one of the nine>`. The character starts as a
   copy of that character's record and borrows their growth, battle model,
   portrait and equipment. Override whatever you like with the keys below.

2. From its own sheet.  Leave `base` out. The starting record is worked out
   from the level and growth you give here. Anything the sheet leaves out is
   still borrowed from one of the nine (the `battle_like` character, or
   Cloud), and the log says how much was borrowed.

A complete sheet, with no base:

    [12]
    name         = Tester
    battle_like = vincent
    equip_like   = vincent
    portrait     = tester
    level        = 20
    ;              at level:  1   11   21   31   41   51   61   81   99
    strength     =           12   22   33   45   55   62   68   78   84
    vitality     =           10   20   31   42   50   57   63   73   78
    magic        =           13   25   38   52   62   71   79   90   96
    spirit       =           11   23   35   48   60   69   77   89   95
    dexterity    =            6   14   21   29   37   43   48   52   55
    luck         =           14   16   17   18   20   22   23   24   25
    hp           =          190  390  830 1550 2450 3550 4800 7200 8900
    mp           =           20   85  165  255  355  455  600  770  910
    exp_rate     = 70 72 75 76 76 76 76 76
    weapon       = 242
    armour       = 256
    accessory    = none


Identity
--------
copy_of         The ID of a character defined EARLIER in this file: this one
                starts with everything that one's section says (and, unless
                the limits file has sections for it, that one's limit
                breaks), to be changed by the lines that follow. Put it first
                in the section. Not copied: party_slot and join. A copy can
                equip what an `equip` list names its original for.
                    [14]
                    copy_of = 12
                    name    = Newchar 2
name            Up to 11 characters (10 with Gameplay Tweaks' "Two
                Accessories": the 11th would be its second accessory byte;
                the log says when a name is cut). A record made from this
                file has ff in every byte after the name, so Gameplay
                Tweaks sees no accessory in its second row. A record an
                older SpellExt made has 00 there, read by Gameplay Tweaks as
                a Power Wrist: with "Two Accessories" on, it is repaired once
                at a load, and one Power Wrist is put in the items (see the
                Gameplay Tweaks readme). A name of 11 characters made without
                Gameplay Tweaks, or by an older SpellExt, keeps its 11th
                character in that byte: rename it to 10 characters before you
                give it a second accessory with "Two Accessories" on.
                Renaming a new character (12 and up) keeps its second
                accessory, with Gameplay Tweaks on or off: the name screen
                gives at most 9 letters and pads the new name with ff only up
                to the byte before that accessory byte. (The nine use the
                game's own screen, which never reaches it.)
keep_seat       yes: the character always has a seat, and its seat is never
                given to another (not when someone is put in the party, not
                from the PHS, not by "unseat"). At a load or a new game it
                is seated if it is not: in the seat of its own ID if there is
                one (whoever is there gives it up, unless that one keeps its
                seat too), else in any seat that can be had. More keepers
                than seats cannot all be seated; the log says so. Default: no.
                Not copied by copy_of.
                A section numbered 16 or higher has no seat of its own ID:
                keep_seat alone does not say WHICH seat it gets (that hangs
                on who else is in the file). To fix it, use seat, below.
seat            12, 13, 14 or 15: this seat is the character's own, or none
                (the default). It is put there before anybody else is seated
                - at the start, at a new game and at every load - and nobody
                else is ever given that seat, not even while it is empty.
                    [26]
                    seat = 13
                For a character that field scripts name: a script can only
                say "seat 13", never "section 26", so that character must
                sit in 13 in every game. keep_seat adds nothing to it.
                  - A save with somebody else in the seat: the owner takes
                    it, and everybody's record, place in the party, PHS lock
                    and shown / hidden state go with the PERSON. Whoever lost
                    the seat and was in the party gets another seat if one
                    can be had; else it leaves the party. Its record is kept
                    and the PHS offers it as one without a seat. An owner
                    that has not joined in that save is not made by it.
                  - Two sections that name one seat: the one further up in
                    the file has it, the other is seated as if it had no such
                    key (the log says REFUSED).
                  - A seat_when key of another character may borrow the seat
                    while its bit is on. A character with a seat_when key of
                    its own does not use seat.
                  - With fewer seats in the game (seats = 2 in the game file)
                    seat = 14 and 15 are not used; the log says so.
                  - Re-init .ini files reads the key, but moves nobody: it
                    counts from the next load or new game.
                Not copied by copy_of (two cannot have one seat). A key that
                does not read is skipped with its line:
                    character file line 12: seat must be 12, 13, 14 or 15 (the seat's character ID), or none
                Tested outside the game; not seen in the game.
base            Optional. One of the original nine, by number:
                  0 Cloud   1 Barret   2 Tifa      3 Aeris    4 Red XIII
                  5 Yuffie  6 Cait Sith  7 Vincent  8 Cid


Looks
-----
portrait        The character's portrait: a picture file of your own, or one
                of the game's own portraits. Three forms (NAME is 1 to 12
                letters, digits or _, without extension):
                  portrait = NAME       a picture file NAME if there is one
                                        (below); else, if NAME is one of the
                                        game's portraits, that portrait;
                                        else the base's portrait is shown
                  portrait = game:NAME  the game's portrait, even if a file
                                        of that name exists
                  portrait = file:NAME  the picture file only, never the
                                        game's portrait
                The game's portraits, by the name battle_like takes, by the
                menu archive's own file name, or by number:
                  cloud      cloud   0     red        red     4
                  barret     barre   1     yuffie     yufi    5
                  tifa       tifa    2     caitsith   ketc    6
                  aeris      earith  3     vincent    bins    7
                  (aerith)                 cid        cido    8
                  youngcloud pcloud  9     sephiroth  pcefi  10
                             choco  11 (the chocobo)
                A game portrait needs no file: the DLL reads it from the menu
                archive (menu_us.lgp) exactly as the game reads it, so a mod
                that replaces that portrait (Enhanced Stock UI's avatars,
                Ninostyle ...) shows its picture for this character too.
                Example, a character built on Cloud with Sephiroth's face:
                  base = 0
                  portrait = game:sephiroth
                (plain "portrait = sephiroth" works too, unless a file
                named sephiroth is under SpellExtConfig\files: then the file wins)
                A picture file: put <name>.png anywhere under
                SpellExtConfig\files. Any size: it is scaled to fill the
                portrait frame (7 : 8, slightly taller than wide; a square
                picture loses a little from each side). <name>_l.png, a
                smaller version, is optional. Game-format <name>.tex and
                <name>_l.tex work too and are used as they are.
                Enhanced Stock UI's battle window shows a small avatar: a
                file <name>_b.tex if there is one; else, for a picture file,
                one made from its PNG, and for a game portrait the same
                picture as the menu, drawn small (a few columns at its right
                edge are cut, as on the PHS).
                FF7_SpellExt.log says, for each character, where its portrait
                comes from, e.g. "character 14: portrait sephiroth = the
                game's own portrait 10 (pcefi.tex or ...)" or "... = the file
                ...\sephiroth.tex (a file of that name takes precedence ...)".
                Files are found when the game starts: restart after adding
                one. Default: the base's portrait.
portrait_fit    yes (default) or no. no = the PNG is already laid out as the
                game's texture and must not be scaled (see files\README.txt).
                Not used for a game portrait.
battle_like     Whose place the character takes in battle, by character name
                  cloud barret tifa aeris red yuffie caitsith vincent cid
                  youngcloud sephiroth
                or by model number 0-16:
                  0-8 the nine in the order above, 9 young Cloud,
                  10 Sephiroth, 11-13 Barret's other weapon arms,
                  14-15 Vincent's other guns, 16 Cloud in the last battle.
                Default: the base's, including its weapon-dependent variants
                (Barret and Vincent change entry with the weapon equipped).
                The game works from a fixed list of 17 battle models and has
                no entry for a new character, so the character stands in one
                of them. This does NOT make it look like that character when
                it has files of its own (`battle_files`): it decides
                  - which entry of the list it uses (the original character
                    keeps their own model);
                  - where any model file you have not supplied is taken from;
                  - who lends anything else the sheet leaves out, when there
                    is no `base`.
                Without `battle_files` the character does use that model.
                (`battle_model` is the old name of this key and still works.)
battle_files    Two letters: the prefix of the character's own battle model
                files, in the game's naming (za -> zaaa, zaab, zaac ...).
                Put the files anywhere under SpellExtConfig\files. Prefixes
                up to sm are the game's own, but other mods add models of
                their own after that (New Threat 2.0 uses sn to vm): take a
                prefix from the end of the alphabet (z..) and check that no
                other mod you use has battle files of that prefix. Two mods
                with the same prefix show one model for both.
                The parts follow the model named in `battle_like`: aa is
                the skeleton, ab the scripts, ac ad ... the textures,
                am onward the body parts, ck-cz the weapon models, da the
                animations (for Vincent's model: sfaa -> snaa, sfac -> snac,
                and so on).
                A part you do not supply is taken from the `battle_like` model
                only for the skeleton (aa), the scripts (ab) and the animations
                (da). FFNx reads the body parts, textures and weapon models
                itself, so a missing one is not drawn (the character is
                invisible; FFNx.log shows "failed to find file"): supply the
                full set, every part renamed to your prefix.
                The character then has its own model, separate from the
                original character's, who keeps theirs.
body_blend      yes or no; default no. In battle the game draws every group of
                a party member's body solid, whatever its .P file says; only
                weapons and enemies keep the blend mode of each group. With
                yes, the groups of this character's own model keep theirs,
                so a cloak or a veil can be see-through: a group marked
                blend 4 stays solid, one marked 0-3 blends (0 half and half,
                1 adds to what is behind it, 2 subtracts, 3 adds a quarter).
                It needs `battle_files` (it does nothing for a model of the
                game's: the log says so) and takes effect at the next battle.
                A blended group is drawn after the solid ones, with the
                depth test on and writing no depth, and back faces are not
                drawn. `copy_of` copies it. Any other character is not
                touched.
equip_like      One of the nine (name or 0-8): the character may equip
                whatever they can. Or none: the character may equip only
                what all nine can (armour and accessories every one of the
                nine may wear; no original character's own weapons), and
                whatever an `equip` list of the weapon, armour or accessory
                file names it for (equip = 12, or its name; a section of
                one of the game's own pieces, [128] to [319], can name it
                too). A piece only
                some of the nine may wear (in the game: Escort Guard, the
                men's; Minerva Band, the women's) is not for it unless a
                list names it. Default: the base, or the battle_like
                character.


Limit breaks
------------
limits          none (default), or one of the nine (name or 0-8). The
                character then has that character's limit breaks: the same
                twelve limits, learned by the same numbers of kills and
                uses, with the same gauge speed. The Limit menu, the gauge
                in battle and the Limit command all work as they do for the
                original.
                The limit ANIMATIONS belong to a battle model, so choose the
                same character as `battle_like`, or expect odd-looking
                results. Vincent's limits are transformations into other
                models and have not been tried with a new character; Cloud's
                are the simplest to start with. A transformed character acts
                by itself, so it needs a battle AI (`ai_like = vincent`,
                below), or it will stand idle.
                Limit breaks of the character's own are not possible yet.


Battle AI
---------
The original characters have small battle scripts in the kernel ("character
AI"): Sephiroth's makes him fight by himself, Vincent's picks the beast
forms' attacks, Cloud's and Aeris's keep the date scores. A new character
has none unless given one of these keys (one or the other, not both):

ai_like         One of cloud barret tifa aeris red yuffie caitsith vincent
                cid youngcloud sephiroth, or a kernel entry 0-11, or none
                (default). The character gets its OWN COPY of the kernel's
                whole character-AI block, as the game loaded it (so under a
                kernel mod such as New Threat, that mod's scripts), and runs
                that character's entry. Its scripts never touch the original
                character's: a script that switches to another entry ("link")
                switches inside the copy.
ai              A file name, without extension, of 1 to 31 letters, digits,
                _ or -: the character's block is the file NAME.ai, in the
                kernel's own layout (a table of entry offsets, each entry 16
                section offsets, then the scripts; 65535 bytes at most).
                Entry 0 is the character; further entries are what its
                scripts may link to. The project's tool tools\ai_tool.py
                writes such files from text and checks them.
                The file is looked for in two places, the first that has it
                is used:
                  1. <game>\direct\ai\NAME.ai: where a mod manager serves
                     a mod's files. Under 7th Heaven that is the file
                     ai\NAME.ai of an active folder of a mod (for this mod a
                     <ModFolder> of mod.xml), so a mod option can switch a
                     character's AI on or off (a folder with ActiveWhen).
                     Asked with or without FFNx: the DLL opens it itself.
                  2. SpellExtConfig\ai\NAME.ai.
                With neither, the log says "no file is served or found for
                it" and the character has no AI of its own, as without the
                key (not an error: a mod option may simply be off). A new
                file is seen only after the game restarts (like any new
                file of a mod).
                Or none (default).

Both keys in one section: the second is ignored, with a line in the log.
With copy_of, the copy has the keys of the one it copies (and a block of its
own); one line of its own replaces them.

Every block is checked before it is used: every script must stay inside the
block, use only the interpreter's instructions, end with "end" (73), and jump
only onto an instruction of its own script. A block that fails is refused
with one log line (file, entry, section, offset, why) and the character has
no AI, as without the key. The log also says, for each character with an AI,
which of its sections it has.

What runs when (as for the original characters):
  init          at the start of each battle
  main          on the character's turn, but ONLY while the game treats it
                as AI-controlled: after a transformation (Vincent's limits),
                or when its own script sets the bit 4024 (Sephiroth's init
                does). Otherwise the turn opens the menu as usual.
  counter       after every action, for each of its targets
  death         when the character dies
  physical, magical  when hit by that kind of attack
  battle_end    at the end of the battle
  pre_action    before every action in the battle (anyone's): each
                actor's own script runs, with the battle's last command
                and attack being the coming action's
  custom1-8     when an action with command 0x22 runs that section on it
So `ai_like = sephiroth` makes the character take every turn by itself, with
Sephiroth's choices of attack (and his immunities, which his init sets).

Links ("link" in a script) last until the end of the battle: each battle
starts again from the character's own entry. (The original characters keep a
link for as long as the game runs; Barret's, Tifa's and Yuffie's first battle
sends them to Aeris's entry.)

The date scores: Cloud's and Aeris's scripts (and Barret's, Tifa's and
Yuffie's, which link to Aeris's) change the save's affection values for the
date at the Gold Saucer. A character with ai_like = cloud, aeris, barret, tifa
or yuffie therefore changes those values too, as the original would.

Berserk, Confusion and Manipulate do not use these scripts and are unchanged.

Dexterity changed by a script and the time gauge: a party member's gauge
speed is worked out from its dexterity (AI variable 40a0) only at battle
start, a KO or revive, Haste/Slow/Stop and the like, and copystats. A script
that changes dexterity in battle (for example a pre_action script that does
store 40a0) changes hit rate and evasion at once, but the gauge only at the
next of those. With

    atb_follows_dexterity = yes

in FF7_SpellExt_Game.ini the DLL compares the three party slots' dexterity
at the set-up of every action (and when an action starts to play) and, on a
change, has the game work that member's gauge speed out again with its own
routine. The gauge's fill is kept; only its speed changes. Default no (the
game's behaviour). Read again with the rest of the game file. The log says
"atb_follows_dexterity: party slot N: dexterity A -> B ..." (eight lines a
battle at most). Enemies are not followed. The key works only when the
character file defines at least one new character (SpellExt's battle-start
step is then in); otherwise the log says "NOT at work: it needs the
battle-start hook" once, and the gauge behaves as the game's.


Growth
------
strength vitality magic spirit dexterity luck hp mp
                Nine values each: what the stat should be at levels
                  1, 11, 21, 31, 41, 51, 61, 81 and 99.
                The DLL turns them into a growth curve of the character's
                own. Between those levels the stat rises steadily. As with
                the original characters, each level-up has a little
                randomness, so a character tracks its curve without matching
                it exactly.
                Limits: values must not go down; stats up to 255, hp up to
                9999, mp up to 999. If two neighbouring values are too far
                apart for the game's format the log says so.
exp_rate        Eight numbers (0-255), one per level band (1-10, 11-20,
                21-30, 31-40, 41-50, 51-60, 61-80, 81-99). Higher means more
                experience needed. The nine use values around 68-77.
                Default: the base's.
curves          Alternative to the above: nine kernel curve numbers (0-63),
                in the order strength vitality magic spirit dexterity luck
                HP MP experience; - keeps the base's.


Starting record
---------------
With `base`: a copy of the base character's record as it is at that moment
(so the same level), without the materia. Without `base`: worked out from
`level` and the growth above (stats, HP, MP and experience all follow).
Either way these keys then set single values:

level           1-99. Without a base this is the level the sheet is worked
                out for (default 1). With a base it only changes the number;
                set the stats too.
                Instead of a number it can follow someone's level at the
                moment the character is created:
                  level = cloud         the same level as Cloud
                  level = cloud + 2     two above Cloud
                  level = tifa - 3      three below Tifa
                  level = party         the average of whoever is in the
                                        party (the original nine only)
                  level = party + 1
                Names: cloud barret tifa aeris red yuffie caitsith vincent
                cid, or party. The result is kept within 1-99. Stats, HP, MP
                and experience are worked out for that level, exactly as for
                a number. It is read once, when the character is created;
                after that the character levels up on its own.
strength vitality magic spirit dexterity luck
                ONE value: the starting value (0-255).
hp, mp          ONE value: starting current and maximum.
exp             Total experience.
weapon          The weapon's item ID: 128-255 for a kernel weapon, 320-383
                for a new one from the weapon file, 10000-15999 for a WIDE
                weapon (see "A piece of wide gear on a sheet" below).
                Default without a base: the equip_like character's first
                weapon. With equip_like = none: the first weapon it may
                equip (the game's weapons first, then the weapon file's
                320-383); if there is none, its base's first, which it may
                not equip (a line in the log says so). With a base: the
                base's weapon; with equip_like = none a line in the log says
                so when the character may not equip it.
armour          Armour item ID: 256-287, 384-415 for a new one from the
                armour file, 16000-21999 for a WIDE armour.
accessory       Accessory item ID: 288-319, 416-447 for a new one from the
                accessory file, 22000-27999 for a WIDE accessory, or none.
                A new piece (320-447) that no gear file defines when the
                character is created is replaced by the stand-in below, with
                a line in the log.
weapon_materia  The materia in the weapon's slots when the character is created,
armour_materia  and in the armour's: one entry per slot, in slot order, separated
                by commas. An entry is
                  49          a materia ID (0-254; 96 upward are from the
                              materia file), with no AP
                  49:2000     with that much AP
                  49:master   mastered
                  none        an empty slot
                  weapon_materia = 49:2000, 23, none, 53:master
                Up to 8 each. Materia put in a slot the weapon or armour does
                not really have still shows and works, but the game removes
                it the next time that piece of equipment is changed. Linked
                slots are a property of the weapon, not of this line.
                Like the rest of the starting record, this applies when the
                character is first created, not to one already in a save.
remake_on_load  yes = TESTING AID: the character is rebuilt from this sheet at
                every load and what the save holds for it is ignored (level,
                experience, equipment, materia, learned limits). Use it to
                try changes to the starting record; remove it afterwards, or
                progress is lost at each load. Default: no.

(A stat key appears with nine values for growth OR one value for a starting
value. To give both, write the key twice.)

A piece of wide gear on a sheet
- It needs box = on or auto and wide_items = on in the game file, and the
  piece defined in its gear file (FF7_SpellExt_Weapons.ini and the others).
  A wide number of the wrong kind (armour = 10000) is refused.
- The piece is MADE when the character is created (it is not taken from
  the item list or the box, except by a character with remake_on_load: see
  below). It is worn as any wide piece is: through a lent slot; a save holds
  a stand-in in its place and the companion file's WORN section holds the
  piece. A sleeping box (box = auto) does NOT wake for it.
- When it cannot be worn the character is created wearing the STAND-IN (the
  first of the game's weapons its equip_like character can wear, or with
  equip_like = none the first weapon it may equip, as for `weapon` above;
  armour 256; no accessory) and the log says why in one line: wide gear
  not at work in this run (box = off, wide_items off, nothing defined at
  start-up, refused) or the number not defined (nothing is made then). If
  the character may not equip it (its equip list names neither the
  character nor the one it equips like; with equip_like = none: its list
  does not name the character and it is not for all nine) or every lent
  slot of the kind is in use, the piece is made and goes into the ITEM LIST
  instead (box = on: the box; the box also when the list has no row for it)
  (with remake_on_load it is NOT made, since it would be made again at
  every load; one already in the item list or the box stays there).
- remake_on_load: the character is made anew at every load and never adds
  a piece. It wears again the piece the save holds (also when it is
  created later than the load, by a field script or the PHS), or takes one
  of that number from the item list or the box when one holds it (say after
  you swapped it off in the Equip menu: the row it was in goes); one is made
  only when there is none of it in the item list, the box or on the
  character. Change the number on the sheet and the old piece goes to the
  item list (or the box), the new one is made (or taken back). If the
  piece's equip list stops naming the character, the piece it wore goes to
  the item list or the box (a *** line) and stays there.
- give_on_load of the same piece then gives none: the save owns one.


Joining
-------
join            script (default): the character is created the first time a
                  field script adds character 12 to the party or makes it
                  visible in the PHS.
                load: created in every save you load. For testing.
party_slot      1-3: testing only. Also put the character into this party
                slot when it is created on load. Implies join = load. It is
                given a seat for that (if every seat's character is in the
                party there is none, and the log says so).

Once a save holds the character, it is loaded from the save and none of the
starting-record or joining keys apply to it any more.

forget_flag     BANK:BYTE.BIT, a save bit (the bank as a field script names
                it: 1, 3, 11, 13 or 15, or B, D, F; a byte 0-255; a bit 0-7),
                or none (the default). For a GUEST: a character that joins
                for one scene (a fight, say) and joins for real later, made
                afresh from this sheet then, as if the first time had never
                happened.
                    forget_flag = 3:1.4
                When a field script turns that bit ON, the DLL looks at every
                character whose forget_flag names it, at the next party
                rebuild (a menu, a battle, the PHS) or at the end of a load.
                A character is FORGOTTEN only when all of this holds:
                  - it is not in the party (nor in the field's copy of it),
                    and the PHS neither shows it nor locks it in the party
                    (so the field script hides it, MMBud 0, BEFORE it turns
                    the bit on);
                  - it is untouched: it wears exactly its sheet's weapon,
                    armour and accessory (a wide piece of the sheet through
                    its lent slot), and holds materia of the sheet's kinds in
                    the sheet's slots (their AP is not compared: a fight adds
                    AP).
                    So a materia of the SAME KIND put in place of the
                    sheet's own (a mastered Lightning for its Lightning, in
                    the Materia menu or its Exchange) goes with the record:
                    take it back before the guest leaves.
                Forgotten: its record goes (level, experience, stats,
                equipment, materia and their AP, limits learned, kills, the
                limit gauge), and the wide pieces its sheet made for it go
                with it (they are made again when it joins: none is added to
                or lost from the item list or the box). Its seat stays its
                own with keep_seat = yes; it stays hidden. The next time a
                field script adds it to the party or shows it in the PHS it
                is made from this sheet, at the level the sheet says then.
                Anything else is NOT forgotten and nothing is lost: one line
                in the log says why (in the party, shown, locked, another
                piece worn, its wide piece not worn, other materia, a gear
                key the sheet leaves out while it has a base, wide gear not
                at work in this run). Either way the bit is then turned OFF:
                it is a one-shot request, and a character refused keeps its
                record for good. (Only while a load is still putting its wide
                pieces on does the bit stay on, to the next look.)
                Several characters may name one bit. A bit no character
                names is left alone. Bytes 192-255 of bank 11 (a character's
                record) and bytes 9-11 of bank 3 (the field's party) are
                refused. Not copied by copy_of.
                Use it with keep_seat = yes, and only for a character whose
                real join cannot come before the bit is turned on: the DLL
                cannot tell a guest from a member who really joined, was
                hidden again and still wears exactly its starting gear and
                materia. Install the DLL AND the forget_flag lines before
                the bit can be turned on (for a guest scene in a playthrough:
                before the playthrough reaches that scene): a DLL without
                this key, or a sheet without the line, leaves the bit on,
                and a later look could then forget the character once it
                has really joined and is hidden again. Do not add the line
                to a game that is already past that scene.
seat_when       BANK:BYTE.BIT SEAT, or none (the default). While that save bit
                is ON the character sits in seat SEAT (13, 14 or 15) of the
                game's new-character seats: whoever sat there steps aside,
                keeping its record, and has the seat back when the bit goes
                off. It is the game's own way with a flashback character (one
                who borrows a record nobody uses at that time), done per
                seat: a field script that names the seat's ID gets this
                character while the bit is on.
                    seat_when = 3:1.5 13
                The bit is written as in forget_flag (the bank as a field
                script names it: 1, 3, 11, 13 or 15, or B, D, F; a byte
                0-255; a bit 0-7), and a field script turns it on and off.
                Looked at wherever the seats are settled: every party
                rebuild (a menu, the PHS), the end of a load and the
                reading of a field; never during a battle.
                  - Seat 12 cannot be named (its record is the one the save
                    file itself holds). A seat past the game's seats (14
                    and 15 need seats = 4 in the game file) is read, but the
                    character is not seated while it is missing (the log
                    says so at each change).
                  - One key to a seat: when two sections name one seat the
                    second key is off.
                  - A seat that another character KEEPS (keep_seat) may be
                    borrowed: its keeper steps aside while the bit is on and
                    has the seat back when it goes off. A character with a
                    seat_when key does not use keep_seat (it sits only
                    while the bit is on).
                  - If the seat's ID is in the party when the bit changes,
                    the party slot is rebuilt at once; the way back waits
                    until it is safe (the seat's ID out of the party).
                  - Who stepped aside is kept in the save's companion file,
                    so a save made with the bit on comes back as it was.
                Not copied by copy_of (two keys cannot name one seat). A key
                that does not read is skipped with its line:
                    character file line 12: seat_when: the seat must be 13, 14 or 15 (a seat's character ID)
                    character file line 12: seat_when: expected BANK:BYTE.BIT (such as 3:40.1) and then a seat, 13 to 15, or none
                The log says what the key does:
                    character 13: seat_when: while save bit 3:1.5 is on it sits in seat 13; whoever sits there (a keeper too) steps aside with its record and has the seat back when the bit goes off
                    seat_when 3:1.5 is on (...): character 13 takes seat 13 ...; ... steps aside
                    seat_when 3:1.5 is off (...): character 13 steps aside from seat 13 ...
                    character 14: seat_when 3:1.5 13 is REFUSED: character 13's seat_when names seat 13 already (one key a seat); the key is off
                    ... character 14 is NOT seated: this game has 2 seats (12 to 13; ...), so seat 14 is not there
                Read from the code; not seen in the game.
stance_scripts  NAME SS:II [SS:II ...]. For a weapon with `stance = NAME` in
                the weapon file (see FF7_SpellExt_Weapons_README.txt,
                "Stances"): while the character wears such a weapon, slot SS
                of its battle model's script table plays entry II of the
                model's own script file, for the whole battle. SS and II are
                hex, one or two digits each:
                    stance_scripts = twohand 00:4a 14:4f
                This gives a character a different idle, attack or other
                script for a weapon (a rifle stance, say) without the
                weapon changing the model. A character may have up to 4
                lines, one for each stance name; a weapon whose stance the
                character has no line for plays the character's own
                scripts. Copied by copy_of.
                NAME is 1 to 15 letters, digits or _ (any case: the same
                name as the weapon's). SS is 00 to 2d (the slots the
                game's own pickers play). Refused with the line (the line is not kept):
                  - slots 2e-32 and 34-3b (the game takes them from the exe
                    for every model), 33, and 3c-49 (the limits and the
                    follow-ups: a limit's script goes in the limits file);
                  - entries 2e-32 and 34-3b (the places of the exe's
                    scripts); a slot given twice in a line; a line with no
                    pair; a name given in two lines; a fifth line.
                When the model loads, the DLL checks every script it names
                (inside the file's table, ending in 255 bytes or less; a
                standing slot's script may end in fe c0, a turn's in 9e;
                no script that could spin inside one frame) and every
                animation they play (in the model's animation file, with its
                weapon track, and a body animation). If anything is wrong
                NOTHING is written and the model plays its own scripts; the
                log says why (up to 32 "stance:" lines a run):
                    stance: character 13 in slot 0: stance twohand (its weapon's model digit f; character file line 31): 2 script slots play entries of its script file (00:4a 14:4f)
                    stance: character 13 in slot 0 wears a weapon of stance twohand (its model digit f) and has no stance_scripts line for it: its own scripts play
                    stance: character 13 in slot 0: stance twohand (character file line 31) is NOT used: slot 14 (entry 4f): ... Its own scripts play
                A line that does not read says why at its line:
                    character file line 31: each pair is SS:II, a slot and an entry of the script file in hex (one or two digits each), like 14:4f
                Read from the code; not seen in the game.
world_model     NAME [MOVES], or none (the default): the character's own
                walking figure on the world map (all its maps: the world,
                under water, the snow field, a map of a mod). The game has
                three: Cloud, Tifa and Cid; everybody else walks as one of
                them.
                    world_model = WUAA WUEA
                NAME is the skeleton (WUAA for wuaa.hrc), 3 or 4 letters and
                digits. MOVES is the first of its ten movement files, whose
                last letter is counted up: WUEA stands for wuea.a, wueb.a ...
                wuej.a, in the order of the game's own ten (cloud: bid.a ...).
                Without MOVES the figure is moved by Cloud's movements and
                must have his 21 bones.
                The figure is shown while the character's STORY BIT is on
                (world_model_lead, below) and the character is in the party.
                Without world_model_lead it is never shown; the log says so
                once.
                  - All its files (.hrc, .rsd, .p, .tex, .a) lie in the
                    folder  world  of a 7th Heaven mod (or in direct\world
                    of the game's folder). It needs FFNx. The names must not
                    be ones the game uses (world_us.lgp), or every figure
                    with that name changes.
                  - All of them are looked for once, when first needed. If
                    one is missing or does not fit, the game's own figure
                    walks and the log names the file, once. Re-init .ini
                    files looks again.
                  - Somebody taken into the party or out of it in the menu on
                    the map: the figure changes as soon as the menu is closed
                    (in a vehicle: on getting off).
                  - BBE, DLB and ATA are the game's Cloud, Tifa and Cid, with
                    their own movements: world_model = DLB lets the character
                    walk as Tifa without any file.
                Copied by copy_of.
world_model_when  BANK:BYTE.BIT NAME [MOVES], or none (the default): another
                walking figure while that bit of the save is on, as
                field_model_when is for the fields. Use the same bit, so that
                the two agree. Needs world_model. Without MOVES it has
                world_model's. Looked at when the map is entered and when its
                menu is closed. If a file of it is missing, the figure of
                world_model stays.
                    world_model_when = 3:62.0 WSAA
                Copied by copy_of.
world_model_lead  BANK:BYTE.BIT, or none (the default): the save bit that
                says "the story has this character lead now". A field script
                of your mod turns it on when it makes the character the
                leader, and off when somebody else leads (BITON, BITOFF).
                    world_model_lead = 3:254.0
                BANK is 1, 3, 11, 13 or 15 (or B, D, F), BYTE 0-255, BIT 0-7;
                not 3:9 to 3:11 and not 11:192 to 11:255. Take a bit that no
                script uses.
                  - Bit on and the character in the party: the figure of
                    world_model walks, also when Cloud, Tifa or Cid is in the
                    party, and also against another mod's choice (Gameplay
                    Tweaks' Party Leader Override).
                  - Bit off, or the character not in the party: the game
                    chooses as always (Cloud, else Tifa, else Cid, else
                    Cloud), and another mod's choice stands.
                  - The order of the party in the menu decides nothing.
                  - Two characters in the party with their bits on: the first
                    of them in the party (the field's order) is shown.
                  - Looked at when the map is entered (from a field, a battle
                    or a load) and when its menu is closed.
                  - It changes nothing else: who walks in the fields and who
                    is locked is the script's work.
                Copied by copy_of (the same bit: the first in the party of
                the two is shown).
                The log says what the three keys do:
                    character 12: world_model: on the world map it walks as WUAA.HRC while save bit 3:254.0 is on and it is in the party, as WSAA.HRC while save bit 3:62.0 is on too (looked at when the map is entered)
                    world map: character 12 walks as WUAA.HRC, because save bit 3:254.0 is on and it is in the party
                    world map: the game's own figure walks, because no character's world_model_lead bit is on
                    character 12: world_model: WUAA.HRC is NOT used on the world map: WUCA.P was not found (direct\world: a mod's world folder); the game's own figure walks
                This rule is tested outside the game; not seen in the game.


Known limits
------------
- Saving. [12]'s record is inside the save file. Everyone else's (level,
  stats, equipment, materia, limits; seated or not) is written to
  FF7_SpellExt_Saves\<number>.sxc beside ff7_en.exe each time the game is
  saved, and the save remembers that number, so the save file can be copied
  or moved freely as long as that folder stays with the game. A save loaded
  without its companion file (deleted, or a save made before this) makes the
  others afresh from their sheets; the log says which happened. Overwriting a
  save deletes the companion of the save it replaces.
- Four new characters at most are known to the game at one time (the seats).
- The game's other searches for "who has this materia" do not look at new
  characters. (The Huge Materia and the Exchange do.)
- Limit breaks can only be borrowed whole from one of the nine.
- A battle model of the character's own replaces parts of an existing
  model; the skeleton and animations must suit the `battle_like` character's
  battle script.
- A save made with the new character in the party needs the DLL and this
  file to load correctly.
- Field scripts must not use variables 192-255 of banks 11 and 12: the
  character's record is stored there.
- weapon_materia fills eight slots whatever the piece has, wide or new
  pieces included (see weapon_materia above).
