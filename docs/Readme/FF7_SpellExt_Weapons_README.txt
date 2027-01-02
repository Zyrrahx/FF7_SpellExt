FF7 SpellExt - weapon file
==========================

File: FF7_SpellExt_Weapons.ini, in the SpellExtConfig folder next to ff7_en.exe. Read every time the game
loads its kernel data (at start-up). Problems are reported in FF7_SpellExt.log
with the line number.

Each new weapon is a section whose name is its ITEM ID, from 320 to 383 (64 in all).
That is the number to use when giving the item from a field script.
(Inside the game the weapon's own number is the item ID minus 128.)

For more weapons, number them from 10000: WIDE WEAPONS, [10000] to [15999]. They
need box = on or auto and wide_items = on in the game file, and live in the item
list, in the box or on a character (read FF7_SpellExt_Box_README.txt, "WIDE GEAR").

The numbers belong to one kind each, and a section numbered for another kind is
NOT read: the log says whose number it is and where weapons are numbered, e.g.
    weapon file line 12: [400] is a new armour number (384 to 415 are armour
    numbers), not a weapon's: new weapons are [320] to [383]; for more weapons,
    number them from 10000 ([10000] to [15999], with box = on or auto and
    wide_items = on in the game file). The section is not read
    0-104 the game's items          105-127 new items
    128-255 the game's weapons      256-287 the game's armour
    288-319 the game's accessories  320-383 new weapons
    384-415 new armour              416-447 new accessories
    448-511 new items               512-1023 never used (the game's own
                                    arithmetic makes values there)
    1024-9999 wide items            10000-15999 wide weapons
    16000-21999 wide armour         22000-27999 wide accessories
    28000 and up: not given to anything.
A section numbered for one of the game's own weapons, [128] to [255], CHANGES
that weapon: see "The game's own weapons" below.

    [320]
    name = Test Blade
    base = 0

A comment starts with ; or # at the start of a line or after a space.


The game's own weapons: [128] to [255]
--------------------------------------
A section numbered for one of the game's own weapons (its item ID, 128 to
255: the weapon number + 128) changes THAT weapon as the kernel the game
loaded has it (the game's own KERNEL.BIN, or a mod's such as New Threat's).
Each key the section gives replaces that one thing; everything it does not
give stays the kernel's. No base is needed.

    [128]               ; the Buster Sword (weapon 0)
    equip = cloud 12

lets Cloud and character 12 of the character file equip the Buster Sword.
equip REPLACES the list of who may equip it: name everyone who is to keep
it (here Cloud).

- Every key of this readme can be used, except base and give_on_load: a
  line with either is not read (the log says so) and the rest of the
  section is. Where a key says "Default: as the base", for the game's own
  weapon read "the kernel's".
- name and description change the texts the game shows for the weapon.
- Each of the game's weapons can have one section; a second is not read.
- base of a new weapon (and of a wide one) always copies the KERNEL's
  weapon, never the changed one, wherever the sections are in the file.
- Takes effect at start-up and at "Re-init .ini files". Take the section
  out and the kernel's values are back at the next of either.
- The log says after the file's own line how many of the game's weapons
  were changed, which, and how many lines of those sections had problems:
    weapon file: 1 of the game's own weapons changed by their sections
    ([128] to [255]): 128; 0 line(s) of those sections with problems
    (each said above)
- The game's sort by name keeps a renamed weapon at the game's place for
  it.
- If the weapon table could not be moved (the start of the log says so),
  these sections are not read.


Required (for a new weapon)
---------------------------
base            The kernel weapon to copy everything from: its weapon number
                (0-127) or its item ID (128-255). Every key below overrides
                one thing from that copy. Choose a base that belongs to the
                character who will use the weapon: the battle model and
                attack animation come from the base. Not used in a section
                of one of the game's own weapons.


Text
----
name            Up to 31 characters.
description     Up to 95 characters.


Stats
-----
power           0-255. Attack power.
accuracy        0-255. Hit chance.
critical        0-255. Critical hit chance.
growth          Materia growth rate: 0 none, 1 normal, 2 double, 3 triple.
element         List of: fire ice lightning earth poison gravity water wind
                holy restorative cut hit punch shoot shout hidden, or none.
status          The status its hits can bring: the name of ONE of the game's
                (names as in the spell file), or its number (255 = none), or
                none. Beside it, or alone, any statuses of your own from
                FF7_SpellExt_Statuses.ini:  status = zombie
                See "On gear and materia" in FF7_SpellExt_Statuses_README.txt.
                base does not copy a status of your own.
                The line replaces the weapon's own status (or its base's):
                write that too if it shall keep it.
bonus           Up to four stat bonuses, e.g.  bonus = strength 10, magic 5
                Stats: strength vitality magic spirit dexterity luck.
                bonus = none removes the base weapon's bonuses.
slots           Materia slots, left to right, up to 8 in total:
                  pair              two linked slots
                  single            one unlinked slot
                  pair_nogrowth     two linked slots that give no AP
                  single_nogrowth   one unlinked slot that gives no AP
                  chain3 ... chain8 three to eight slots linked in a row
                  chain3_nogrowth   (and so on) a chain that gives no AP
                  none              no slots
                e.g.  slots = pair pair single
                      slots = chain5 single
                In a chain every materia works with the one on either side
                of it, so a support materia in the middle serves both its
                neighbours:
                  Fire - All - Ice - MP Turbo - Lightning
                gives All to Fire and Ice, and MP Turbo to Ice and Lightning.
                Two support materia either side of one magic materia both
                apply to it (All - Fire - MP Turbo). Materia two places
                apart do not affect each other.


Who and where
-------------
equip           Who can equip it: cloud barret tifa aeris red yuffie
                caitsith vincent cid youngcloud sephiroth, or everyone,
                or none. Default: as the base.
                A character can also be given by its ID number: 0 Cloud,
                1 Barret, 2 Tifa, 3 Aeris, 4 Red XIII, 5 Yuffie, 6 Cait Sith,
                7 Vincent, 8 Cid; and 12 to 43 for the characters of the
                character file, by the ID of their section. Names and IDs
                can be mixed:  equip = vincent 12
                A character of the character file is allowed wherever it is
                seated; one made with copy_of can equip what its original is
                named for.
                A number written as 0x.... is the raw mask instead (one bit
                per ID up to 15; 0x1000 is the same as 12).
                A new character can be given by the name its section of the
                character file has, too:  equip = newchar   (one word; capital
                letters do not matter).
sell            yes or no. Default: as the base.
throw           yes or no. Default: as the base. Also for wide weapons
                (10000-15999): with throw = yes the battle's Throw list offers
                one and it is thrown with its own power (it needs
                wide_throw = on, the default: FF7_SpellExt_WideItems_README.txt,
                "WIDE THROW"). A wide weapon with throw = yes, equip = none and
                icon = item is a thing that is only ever thrown.
price           Buying price in gil; selling pays half. Default: as the base.
icon            Item icon: sword glove gunarm headdress staff spear shuriken
                megaphone gun, or a kernel weapon number; or armour (also
                armor), accessory or item for that kind's icon (e.g. for a
                character who has no weapon of their own). Only the icon
                changes: the weapon is still equipped and used as a weapon.
                Also for wide weapons. Default: as the base.
                icon = file:NAME.png (or file:NAME.tex) shows a picture of
                your own instead: see "Icon (a picture of your own)" below.
throw_like      Kernel weapon whose thrown model and effect to use.
                Default: the base. Kernel weapons 0, 16-31, 48-61 and 127
                have no throw effect; name another one here if the weapon
                is to be throwable. Also for wide weapons.
                A confused character's Throw (random Throw) may throw a new
                weapon 320-383 and a wide weapon with throw = yes too (the
                game's own threw only the game's weapons); like the game's, it
                never chooses a weapon that cannot be sold (sell = no).


Advanced
--------
target          Target flags byte.
damage_formula  Damage formula byte.
model           Model byte: selects the weapon model within the character's
                battle model (see the wiki's weapon data page).
model_file      A model file of this weapon's own, instead of one of the sixteen
                weapon models the character has:
                    [320]
                    base       = 128
                    name       = Red Sword
                    model_file = REDSWORD
                and the file REDSWORD (no extension) in the `battle` folder of
                your mod. See "A model of its own" below.
                none = no file of its own (the default).
byte_XX         Set one byte of the 44-byte record; XX is the offset in hex.
word_XX         Set two bytes.
                e.g.  byte_04 = 99   is the same as  power = 99


A model of its own
------------------
model_file = NAME, in a section of the game's own weapons [128]-[255], a new
weapon [320]-[383] or a wide weapon [10000]-[15999]. Whoever wears the weapon
has the model NAME in the hand in battle.

- NAME: 1 to 8 letters, digits or _. No extension, no folder. Not the name of
  a file the game has, unless you mean that file: model_file = RTCK shows
  Cloud's first sword.
- The file is a weapon model as the game's own are (a .P file, the kind of
  RTCK, made for the hand of the character who wears it). It goes where
  battle models go: the `battle` folder of a mod, or the game's folder
  direct\battle. A new file needs a restart of the game.
- Coloured models only: a weapon cannot have textures of its own. A part of it
  marked as textured shows the textures of the character's body.
- Every character who can wear the weapon gets the same file. A weapon for
  several characters: take a shape that suits all their hands.
- `model` still counts: for Barret (1) and Vincent (7) its high digit chooses
  the body; its low digit chooses where the muzzle flash of a gun is, and 15
  fades as Ultima Weapon does. It is also the model that shows when NAME
  cannot be used, so leave it at a number the character has (the base's is).
- NAME missing, damaged or larger than 4 MB: the weapon shows its normal model
  and the log says why, once:
    weapon 320: model_file REDSWORD not found: weapon model 0 is shown
  When it is shown the log says so too:
    weapon 320: its model is the file REDSWORD
- A section does not take model_file from its base: write it in each.
- "Re-init .ini files" reads the line again; the next battle shows it.
- `prop = weapon` of a limit or a state shows a second copy of the weapon. For
  a weapon with model_file the copy is NAME.RSD and NAME.P in the mod's `magic`
  folder; without them it is the copy of the normal model.
- A mod with two looks to choose from: one file of the same NAME in each look's
  `battle` folder.
(Read from the code and tested outside the game. NOT YET SEEN IN THE GAME.)


Icon (a picture of your own)
----------------------------
icon = file:NAME.png or file:NAME.tex, in a section of the game's own weapons
[128]-[255], a new weapon [320]-[383] or a wide weapon [10000]-[15999]: the
weapon shows the picture SpellExtConfig\files\icons\NAME in the Item menu's
list, the shop's buy and sell lists, the box screen and the battle's Item,
W-Item and Throw list. The Equip menu draws no item icons, so nothing changes
there.

It goes beside the icon words, which keep their meaning: a section may have
both lines, e.g.

    icon = gun
    icon = file:rifle.png

and the word (or, without one, the base's icon) is what shows where the
picture cannot be (a missing or unusable file: the log says why).

Sizes, transparency, the cache, how many, "Re-init .ini files" and the rest
are as in FF7_SpellExt_Items_README.txt, "Icon (a picture of your own)".


Stances
-------
stance = NAME or none, in a weapon's section (no line: the model byte stays as it is): a weapon of a STANCE makes a character that has a
stance_scripts line for it (FF7_SpellExt_Characters_README.txt) play other scripts from its own script file
while it wears the weapon.

    [320]
    base = 128
    name = Long Rifle
    stance = twohand                 ; 1 to 15 letters, digits or _; any case; none = digit 0 (no stance)

A name is read the first time the file gives it and takes a number from the weapon model byte's high digit:
the first name gets f, the next e, and so on down to 4, so a file may give 12 stances. A 13th is not read
("the weapon file may name 12 stances: this is a 13th. The line is not read"). The DLL lays the digit over
the model byte (`model`, byte_09) when the section is finished, whatever order the lines come in; so a
section with a stance sets the high digit of its model byte itself. The game's own weapons have digits 0-3
only, so a weapon based on one of them without `stance` is never read as a stance. `stance = none` writes 0
into that digit (it clears a high digit that the section's own model = value set); on a weapon of characters 1
or 7 whose digit is 1-3 it changes their model, so leave the line out there. The game itself reads
that digit only for characters 1 (Barret) and 7 (Vincent) (their model variant); worn by them a stance weapon
shows their first model, and the log says so:
    weapon file line 20: weapon 320: its stance is the high digit of its model byte, which characters 1 and 7 of the game also read (...)
A bad name is refused with its line (weapon file line N: stance is a name of 1 to 15 letters, digits or _ ...,
or none). Read from the code; not seen in the game.


Break a limit for whoever wears it
----------------------------------
break_limit     One or more of hp, mp, stats, damage, attack, magic, separated by
                commas; or none (the default). Whoever has the weapon equipped may pass
                these limits, nobody else in the party:
                    hp      maximum HP above 9999, up to equipment_break_max_hp
                    mp      maximum MP above 999, up to equipment_break_max_mp
                    stats   strength, magic, attack and magic attack above
                            255, up to equipment_break_max_stats
                    damage  a hit on an enemy above the damage limit, up to
                            equipment_break_max_damage
                    attack  the attack half of stats: strength and attack
                    magic   the other half: magic and magic attack
                            (both up to equipment_break_max_stats)
                The four numbers are keys of FF7_SpellExt_Game.ini, with
                breaking_limits = on; a word whose key is off does nothing.
                (With party_limits_for = everyone there, all but damage are
                lifted for the whole party and these words do nothing.)
- One of the game's own weapons can have it as well:
      [135]               ; weapon 7
      break_limit = hp, damage
- It only lifts a ceiling. Nobody gets stronger by the word itself.
- Take the weapon off and the game's limits are back at once.
- base does not copy it: a weapon made from one with break_limit has none
  of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "Limits for the
  wearer only". Read from the code; not yet seen in the game.


More HP or MP for whoever wears it
----------------------------------
hp_percent      A whole number from -90 to 1000, without a % sign, or none
mp_percent      (the default). Whoever has the weapon equipped has that many
                percent of the BASE HP (mp_percent: of the BASE MP) more as
                maximum HP (MP); below 0, less. The base is what the character
                has without gear and materia.
    [320]
    name = Life Blade
    base = 0
    description = Maximum HP +50%, maximum MP +20%
    hp_percent = 50
    mp_percent = 20
- One of the game's own can have them as well:
      [128]               ; the Buster Sword
      mp_percent = 25
- All percentages are of the base and simply add up: HP Plus or MP Plus (the
  game counts at most 100 of each) and every percentage worn. 8000 base HP
  with HP Plus 50 and hp_percent = 50 is 8000 + 4000 + 4000 = 16000.
- They do not break the limits of 9999 HP and 999 MP by themselves. That takes
  break_limit = hp (or mp) on something worn, and equipment_break_max_hp (or
  equipment_break_max_mp) in FF7_SpellExt_Game.ini.
- Only a materia can have a list with a number for each level.
- No screen names them for gear. The new maximum shows beside the character's
  HP and MP in the menus as soon as the thing is on. The figures that Equip
  and the shop compare have no HP or MP: say it in the description.
- base does not copy them: a weapon made from one with hp_percent or
  mp_percent has none of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "More HP or MP
  for the wearer". Tested outside the game; not yet seen in it.


More Attack or Magic attack for whoever wears it
------------------------------------------------
attack_percent        A whole number from -90 to 1000, without a % sign, or none
magic_attack_percent  (the default). Whoever has the weapon equipped has that
                      many percent more attack (magic attack); below 0, less.
- It is the Attack or Magic atk the Status page shows, NOT Attack%, the chance
  to hit. No key here changes Attack%.
- The sum: the figure as everything else has made it (strength and the weapon,
  magic and the gear, materia) and that many percent of it; all percentages
  worn add up first, and the result is cut to a whole number. Attack 143 with
  30 is 185.
- It does not break the limit of 255 by itself: that takes break_limit = attack
  (or magic, or stats) on something worn, and equipment_break_max_stats in
  FF7_SpellExt_Game.ini. Without it, someone with 255 gains nothing.
- It counts on the Status page, in battle, and for magic attack in the cures
  cast from the menu. Damage rises faster than attack: 30 percent more attack
  is about half as much damage again; 30 percent more magic attack is about a
  quarter more. Throw does not use attack: no percent of it.
- The figures that Equip and the shop compare are the pieces' own: a
  percentage is not in them. Say it in the description.
- base does not copy it. Only a materia can have a number for each level.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- Tested outside the game; not yet seen in it.


Arrange > Type (where the weapon sorts)
---------------------------------------
sort_type       restore, cure, battle, greens, source, nut, manual, other,
                weapon, armour or accessory: in the Item menu's
                "Arrange > Type" the weapon comes right after the LAST of the
                game's things of that group (weapon: after 255, the last of the
                game's weapons).
sort_after      One of the game's numbers, 0 to 104 or 128 to 319: right
                after that thing (sort_after = 143: after Ultima Weapon, the
                end of the game's first run of weapons, 128-143).
                For new weapons [320]-[383] and wide weapons [10000]-[15999]. A section of one of the game's
                own weapons ([128]-[255]) does not take them (one line in the log): the
                game's things keep their order. Without either key the weapon
                keeps its place by number, as before (after all the game's
                accessories). Only "Arrange > Type" follows them; the box's
                own list is not ordered by them. 'battle' is a group of the
                game's items, not Arrange's "Battle" mode. The groups, the
                rules and the log lines: FF7_SpellExt_Items_README.txt,
                "Arrange > Type". (Read from the code; not yet seen in the
                game.)


Testing aid
-----------
give_on_load    yes puts one of the weapon in the stock whenever a save is
                loaded that does not already have it (in stock or equipped).
                Remove it once the weapon is handed out by a field script.
                New weapons only.


Known limits
------------
- 64 new weapons (item IDs 320-383).
- In a shop a new weapon (and a wide weapon, 10000-15999) is shown as the game's own:
  the faces with A and D, and after OK on it the Slot and Growth panel. Where things
  are sold the game has neither, for its own weapons too.
- The equip menu's Optimize-style search ignores new weapons.
- A save that contains a new weapon needs the DLL and the weapon file to
  load correctly.
- Changing the slots of one of the game's weapons that a character wears
  with materia in it is not tested: take the materia off first.
