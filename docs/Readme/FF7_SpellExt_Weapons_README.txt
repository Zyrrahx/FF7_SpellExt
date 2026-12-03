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
status          The weapon's status-attack byte (255 = none).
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
byte_XX         Set one byte of the 44-byte record; XX is the offset in hex.
word_XX         Set two bytes.
                e.g.  byte_04 = 99   is the same as  power = 99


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
- Shops show a new weapon (and a wide weapon, 10000-15999) as a plain item when
  buying: no comparison panel.
- The equip menu's Optimize-style search ignores new weapons.
- A save that contains a new weapon needs the DLL and the weapon file to
  load correctly.
- Changing the slots of one of the game's weapons that a character wears
  with materia in it is not tested: take the materia off first.
