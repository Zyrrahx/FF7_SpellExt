FF7 SpellExt - accessory file
=============================

File: FF7_SpellExt_Accessories.ini, in the SpellExtConfig folder next to
ff7_en.exe.

Each new accessory is a section whose name is its ITEM ID, from 416 to 447
(32 in all). That is the number to use when giving it from a field script.
For more accessories, number them from 22000: WIDE ACCESSORIES, [22000] to
[27999] (box = on or auto and wide_items = on in the game file; see
FF7_SpellExt_Box_README.txt, "WIDE GEAR"). Do NOT add 10000 to an accessory
number: 10000-15999 are weapons. A section numbered for another kind (a
weapon's, an armour's 384-415, an item's 448-511, 512-1023, 28000 and up) is
NOT read, and the log says whose number it is (the table of numbers is in
FF7_SpellExt_Weapons_README.txt). A section numbered for one of the game's own
accessories, [288] to [319], CHANGES that accessory: see "The game's own
accessories" below.

    [416]
    name = Test Charm
    base = 0

A comment starts with ; or # at the start of a line or after a space.
Problems are reported in FF7_SpellExt.log with the line number. The file is
read every time the game loads its kernel data (at start-up).


The game's own accessories: [288] to [319]
------------------------------------------
A section numbered for one of the game's own accessories (its item ID, 288
to 319: the accessory number + 288) changes THAT accessory as the kernel the
game loaded has it. Each key the section gives replaces that one thing;
everything it does not give stays the kernel's. No base is needed.

    [288]               ; the Power Wrist (accessory 0)
    equip = everyone 12

equip REPLACES the list of who may equip it: name everyone who is to keep
it.
- Every key of this readme can be used, except base and give_on_load: a
  line with either is not read (the log says so) and the rest of the
  section is. Where a key says "Default: the base's" or "as the base", for
  the game's own accessory read "the kernel's".
- name and description change the texts the game shows for it.
- special gives the accessory one of the built-in effects listed below; the
  game's own accessories that do something by their item number (not by
  their record) keep doing it whatever the section says.
- Each of the game's accessories can have one section; a second is not read.
- base of a new accessory (and of a wide one) always copies the KERNEL's
  accessory, never the changed one.
- Takes effect at start-up and at "Re-init .ini files". Take the section
  out and the kernel's values are back at the next of either.
- The log says after the file's own line how many of the game's
  accessories were changed and which ("accessory file: 1 of the game's own
  accessories changed by their sections ([288] to [319]): 288; 0 line(s) of
  those sections with problems (each said above)").


Required (for a new accessory)
------------------------------
base            The game's accessory to copy everything from: its number
                (0-31) or its item ID (288-319). 0 is the Power Wrist. Every
                key below overrides one thing from that copy. Not used in a
                section of one of the game's own accessories.


Text
----
name            Up to 31 characters.
description     Up to 95 characters.


Effects
-------
bonus           Up to two stat bonuses, e.g.  bonus = strength 20, magic 20
                Stats: strength vitality magic spirit dexterity luck.
                bonus = none removes the base's bonuses.
special         One of the game's built-in accessory effects:
                  haste        starts battle in Haste (Sprint Shoes)
                  berserk      always Berserk (Fury Ring)
                  curse        Death Sentence, as the Cursed Ring
                  reflect      Reflect (Reflect Ring)
                  steal        better Steal (Sneak Glove)
                  manipulate   better Manipulate (Hypno Crown)
                  wall         Barrier and MBarrier (Protect Ring)
                  none
                An accessory has one of these at most. Other built-in
                behaviours of the game's accessories belong to their item
                numbers and cannot be given to a new one.
status_defense  Statuses it protects against, by name, e.g.
                  status_defense = poison sleep silence
                Names as in the spell file: death sleep poison sadness fury
                confusion silence slow stop frog small slow_numb petrify
                berserk paralysis darkness death_sentence ...  or none.
                Statuses of your own from FF7_SpellExt_Statuses.ini can stand
                there too:  status_defense = poison zombie
                See "On gear and materia" in FF7_SpellExt_Statuses_README.txt.
                base does not copy a status of your own.
                The line REPLACES all the piece (or its base) protects
                against: write every status it shall keep. The Ribbon with
                zombie as well (one line, in section [306]; for New Threat's Ribbon see
                "On gear and materia" in FF7_SpellExt_Statuses_README.txt):
status_defense = sleep poison sadness fury confusion silence frog small slow_numb petrify death_sentence berserk paralysis darkness zombie
element         Elements it acts on: fire ice lightning earth poison gravity
                water wind holy restorative cut hit punch shoot shout hidden.
element_effect  What it does with them: absorb, nullify, halve or none.
                Give both keys together.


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
icon            file:NAME.png or file:NAME.tex: the accessory shows the picture
                SpellExtConfig\files\icons\NAME instead of the game's accessory
                icon, in the Item menu's list, the shop's buy and sell lists,
                the box screen and the battle's item list. For the game's own
                [288]-[319], the new [416]-[447] and the wide [22000]-[27999].
                A missing or unusable file: the game's icon, and the log says
                why. The Equip menu draws no item icons. Sizes, transparency,
                the cache, how many, "Re-init .ini files" and the rest:
                FF7_SpellExt_Items_README.txt, "Icon (a picture of your own)".


Break a limit for whoever wears it
----------------------------------
break_limit     One or more of hp, mp, stats, damage, attack, magic, separated by
                commas; or none (the default). Whoever has the accessory equipped may pass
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
- One of the game's own accessories can have it as well:
      [288]               ; the Power Wrist
      break_limit = hp, damage
- It only lifts a ceiling. Nobody gets stronger by the word itself.
- Take the accessory off and the game's limits are back at once.
- base does not copy it: an accessory made from one with break_limit has none
  of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- With Gameplay Tweaks' "Two Accessories" the second accessory counts too.
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "Limits for the
  wearer only". Read from the code; not yet seen in the game.


More HP or MP for whoever wears it
----------------------------------
hp_percent      A whole number from -90 to 1000, without a % sign, or none
mp_percent      (the default). Whoever has the accessory equipped has that many
                percent of the BASE HP (mp_percent: of the BASE MP) more as
                maximum HP (MP); below 0, less. The base is what the character
                has without gear and materia.
    [416]
    name = Life Ring
    base = 0
    description = Maximum HP +50%, maximum MP +20%
    hp_percent = 50
    mp_percent = 20
- One of the game's own can have them as well:
      [288]               ; the Power Wrist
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
- base does not copy them: an accessory made from one with hp_percent or
  mp_percent has none of its own.
- A line with a mistake is not read, and the log says so. Read again at
  "Re-init .ini files" (it shows at the next battle or visit to the menu).
- All about it: FF7_SpellExt_BreakingLimits_README.txt, "More HP or MP
  for the wearer". Tested outside the game; not yet seen in it.


More Attack or Magic attack for whoever wears it
------------------------------------------------
attack_percent        A whole number from -90 to 1000, without a % sign, or none
magic_attack_percent  (the default). Whoever has the accessory equipped has that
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


Arrange > Type (where the accessory sorts)
------------------------------------------
sort_type       restore, cure, battle, greens, source, nut, manual, other,
                weapon, armour or accessory: in the Item menu's
                "Arrange > Type" the accessory comes right after the LAST of the
                game's things of that group (accessory: after 319, the last of the
                game's accessories).
sort_after      One of the game's numbers, 0 to 104 or 128 to 319: right
                after that thing (sort_after = 143: after Ultima Weapon, the
                end of the game's first run of weapons, 128-143).
                For new accessories [416]-[447] and wide accessories [22000]-[27999]. A section of one of the game's
                own accessories ([288]-[319]) does not take them (one line in the log): the
                game's things keep their order. Without either key the accessory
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
                New accessories only.


Raw record bytes
----------------
byte_XX         One byte of the record, XX = its offset in hex (two digits).
word_XX         Two bytes.
                For anything the keys above do not cover.

Record layout, for the raw keys (16 bytes): 00-01 bonus stats, 02-03 amounts,
04 element effect, 05 special, 06 elements, 08 status protection (4 bytes),
0c equip mask, 0e restrictions.


What is not covered
-------------------
- The game's shops only sell what their own lists hold; a new accessory
  reaches the player through give_on_load or a field script.
