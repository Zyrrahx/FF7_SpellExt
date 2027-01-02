FF7 SpellExt - armour file
==========================

File: FF7_SpellExt_Armour.ini, in the SpellExtConfig folder next to ff7_en.exe.

Each new armour is a section whose name is its ITEM ID, from 384 to 415
(32 in all). That is the number to use when giving it from a field script.
For more armour, number it from 16000: WIDE ARMOUR, [16000] to [21999] (box = on
or auto and wide_items = on in the game file; see FF7_SpellExt_Box_README.txt,
"WIDE GEAR"). Do NOT add 10000 to an armour number: 10000-15999 are weapons.
A section numbered for another kind (a weapon's 320-383, an accessory's
416-447, an item's, 512-1023, 28000 and up) is NOT read, and the log says whose
number it is (the table of numbers is in FF7_SpellExt_Weapons_README.txt).
A section numbered for one of the game's own armour, [256] to [287], CHANGES
that armour: see "The game's own armour" below.

    [384]
    name = Test Bangle
    base = 0

A comment starts with ; or # at the start of a line or after a space.
Problems are reported in FF7_SpellExt.log with the line number. The file is
read every time the game loads its kernel data (at start-up).


The game's own armour: [256] to [287]
-------------------------------------
A section numbered for one of the game's own armour (its item ID, 256 to
287: the armour number + 256) changes THAT armour as the kernel the game
loaded has it. Each key the section gives replaces that one thing;
everything it does not give stays the kernel's. No base is needed.

    [256]               ; the Bronze Bangle (armour 0)
    defense = 20
    equip = everyone 12

equip REPLACES the list of who may equip it: name everyone who is to keep
it.
- Every key of this readme can be used, except base and give_on_load: a
  line with either is not read (the log says so) and the rest of the
  section is. Where a key says "Default: the base's" or "as the base", for
  the game's own armour read "the kernel's".
- name and description change the texts the game shows for it.
- Each of the game's armour can have one section; a second is not read.
- base of a new armour (and of a wide one) always copies the KERNEL's
  armour, never the changed one.
- Takes effect at start-up and at "Re-init .ini files". Take the section
  out and the kernel's values are back at the next of either.
- The log says after the file's own line how many of the game's armour
  were changed and which ("armour file: 1 of the game's own armour changed
  by their sections ([256] to [287]): 256; 0 line(s) of those sections with
  problems (each said above)").
- Changing the slots of an armour a character wears with materia in it is
  not tested: take the materia off first.


Required (for a new armour)
---------------------------
base            The game's armour to copy everything from: its number (0-31)
                or its item ID (256-287). 0 is the Bronze Bangle. Every key
                below overrides one thing from that copy. Not used in a
                section of one of the game's own armour.


Text
----
name            Up to 31 characters.
description     Up to 95 characters.


Stats
-----
defense         0-255.            (defence is accepted too)
magic_defense   0-255.
evade           0-255. Defense %.
magic_evade     0-255. Magic defense %.
growth          Materia growth: none, normal, double or triple.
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
bonus           Up to four stat bonuses, e.g.  bonus = vitality 10, spirit 5
                Stats: strength vitality magic spirit dexterity luck.
                bonus = none removes the base's bonuses.
element         Elements it acts on: fire ice lightning earth poison gravity
                water wind holy restorative cut hit punch shoot shout hidden.
element_effect  What it does with them: absorb, nullify, halve or none.
                Give both keys together.
status_defense  One status it protects against (as Ribbon-like armour in the
                game do), by name, or none. Names as in the spell file:
                death sleep poison sadness fury confusion silence slow stop
                frog small slow_numb petrify berserk paralysis darkness ...
                Beside it, or alone, any statuses of your own from
                FF7_SpellExt_Statuses.ini:  status_defense = zombie
                See "On gear and materia" in FF7_SpellExt_Statuses_README.txt.
                base does not copy a status of your own.
                The line replaces the piece's own status (or its base's):
                write that too if it shall keep it.


Who
---
equip           Who can equip it: cloud barret tifa aeris red yuffie
                caitsith vincent cid youngcloud sephiroth, or everyone,
                or none. Default: as the base. A new character can equip
                whatever the character named in its `equip_like` can
                (equip_like = none: whatever all nine can).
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

Shops and selling
-----------------
price           Shop price. Selling pays half. Default: the base's.
sell            yes or no: whether it can be sold. Default: as the base.


Icon (a picture of your own)
----------------------------
icon            file:NAME.png or file:NAME.tex: the armour shows the picture
                SpellExtConfig\files\icons\NAME instead of the game's armour
                icon, in the Item menu's list, the shop's buy and sell lists,
                the box screen and the battle's item list. For the game's own
                [256]-[287], the new [384]-[415] and the wide [16000]-[21999].
                A missing or unusable file: the game's icon, and the log says
                why. The Equip menu draws no item icons. Sizes, transparency,
                the cache, how many, "Re-init .ini files" and the rest:
                FF7_SpellExt_Items_README.txt, "Icon (a picture of your own)".


Break a limit for whoever wears it
----------------------------------
break_limit     One or more of hp, mp, stats, damage, attack, magic, separated by
                commas; or none (the default). Whoever has the armour equipped may pass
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
- One of the game's own armour can have it as well:
      [256]               ; the Bronze Bangle
      break_limit = hp, damage
- It only lifts a ceiling. Nobody gets stronger by the word itself.
- Take the armour off and the game's limits are back at once.
- base does not copy it: an armour made from one with break_limit has none
  of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "Limits for the
  wearer only". Read from the code; not yet seen in the game.


More HP or MP for whoever wears it
----------------------------------
hp_percent      A whole number from -90 to 1000, without a % sign, or none
mp_percent      (the default). Whoever has the armour equipped has that many
                percent of the BASE HP (mp_percent: of the BASE MP) more as
                maximum HP (MP); below 0, less. The base is what the character
                has without gear and materia.
    [384]
    name = Life Guard
    base = 0
    description = Maximum HP +50%, maximum MP +20%
    hp_percent = 50
    mp_percent = 20
- One of the game's own can have them as well:
      [256]               ; the Bronze Bangle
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
- base does not copy them: an armour made from one with hp_percent or
  mp_percent has none of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "More HP or MP
  for the wearer". Tested outside the game; not yet seen in it.


More Attack or Magic attack for whoever wears it
------------------------------------------------
attack_percent        A whole number from -90 to 1000, without a % sign, or none
magic_attack_percent  (the default). Whoever has the armour equipped has that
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


Arrange > Type (where the armour sorts)
---------------------------------------
sort_type       restore, cure, battle, greens, source, nut, manual, other,
                weapon, armour or accessory: in the Item menu's
                "Arrange > Type" the armour comes right after the LAST of the
                game's things of that group (armour: after 287, the last of the
                game's armour).
sort_after      One of the game's numbers, 0 to 104 or 128 to 319: right
                after that thing (sort_after = 143: after Ultima Weapon, the
                end of the game's first run of weapons, 128-143).
                For new armour [384]-[415] and wide armour [16000]-[21999]. A section of one of the game's
                own armour ([256]-[287]) does not take them (one line in the log): the
                game's things keep their order. Without either key the armour
                keeps its place by number, as before (after all the game's
                accessories). Only "Arrange > Type" follows them; the box's
                own list is not ordered by them. 'battle' is a group of the
                game's items, not Arrange's "Battle" mode. The groups, the
                rules and the log lines: FF7_SpellExt_Items_README.txt,
                "Arrange > Type". (Read from the code; not yet seen in the
                game.)


Testing aid
-----------
give_on_load    yes = whenever a save is loaded, one is put in the stock
                unless the save already has one (in stock or equipped).
                Remove the line once the item is handed out another way.
                New armour only.


Raw record bytes
----------------
byte_XX         One byte of the record, XX = its offset in hex (two digits).
word_XX         Two bytes.
                For anything the keys above do not cover.

Record layout, for the raw keys (36 bytes): 01 element effect, 02 defense,
03 magic defense, 04 evade, 05 magic evade, 06 status, 09-10 slots,
11 growth, 12 equip mask, 14 elements, 18-1b bonus stats, 1c-1f amounts,
20 restrictions.


What is not covered
-------------------
- The game's shops only sell what their own lists hold; a new armour reaches
  the player through FF7_SpellExt_Shops.ini (add = 385), give_on_load or a field
  script. In a shop it is shown as the game's own: the faces with A and D, and after
  OK on it the Slot and Growth panel.
- The equip menu's "optimum" search ignores new armour.
