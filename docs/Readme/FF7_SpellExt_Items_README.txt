FF7 SpellExt - item file
========================

File: FF7_SpellExt_Items.ini, in the SpellExtConfig folder next to ff7_en.exe.

Each new item is a section whose name is its ITEM ID: 105 to 127 (the 23
item numbers the game leaves unused) or 448 to 511, 87 in all. (An ID of
105 to 127 can be an item of this file or a character's limit item in the
limits file, not both: this file comes first, and the limits file's
limit_item is refused with a line in the log.) Both ranges behave the
same. With these the game's item numbers are used up: 0-511 is all a stock
entry of the game can hold.

WIDE ITEMS: with the wide item list on (wide_items = on in the game file,
and "THE SWITCH IS ON" in the log) a section may also be a number from 1024
to 9999: 8,976 more items. A wide item takes exactly the keys below and
behaves as a [448] item does. What is different about it:
  - it lives in the save's COMPANION file (FF7_SpellExt_Saves), not in the
    save itself, which holds an empty row in its place;
  - without the switch it is defined but cannot enter the bag (one line in
    the log says so), and wide items a save already holds wait unseen;
  - it is never throwable (Throw throws WEAPONS: it reads a weapon's record,
    thrown model and effect, and an item has none of them). For a thing to
    throw, number it as a WIDE WEAPON from 10000 in the weapon file with
    throw = yes, equip = none, icon = item, its own power and a throw_like
    (FF7_SpellExt_Weapons_README.txt);
  - [512] to [1023] are never used; [10000] to [27999] are the numbers of
    WIDE GEAR (weapons 10000-15999, armour 16000-21999, accessories
    22000-27999, in their own files) and are not read here; 28000 and up
    are not given to anything.
Read FF7_SpellExt_WideItems_README.txt before using one.

A section numbered for another kind (a weapon's 320-383, an armour's 384-415,
an accessory's 416-447, the game's own 0-104 or its gear 128-319, a wide gear
number) is NOT read, and the log says whose number it is and where items are
numbered, e.g.
    item file line 4: [420] is a new accessory number (416 to 447 are accessory
    numbers), not an item's: new items are [105] to [127] and [448] to [511]; for
    more items, number them from 1024 ([1024] to [9999], with wide_items = on in
    the game file). The section is not read
(The table of numbers is in FF7_SpellExt_Weapons_README.txt.)

    [1024]
    name = Mega Tonic
    base = 0
    menu_hp = 2000

    [106]
    name = Test Tonic
    base = 0

A comment starts with ; or # at the start of a line or after a space.
Problems are reported in FF7_SpellExt.log with the line number. The file is
read every time the game loads its kernel data (at start-up).


Required
--------
base            The game's item to copy everything from, 0 to 104 (0 is the
                Potion; never another new or wide item). In battle the new item is used as the base is: the
                same animation and the same kind of effect, with whatever
                the keys below change.


Text
----
name            Up to 31 characters.
description     Up to 95 characters.


In battle
---------
battle          yes or no: whether it can be used in battle. Default: as
                the base.
strength        0-255. The base's formula decides what it means: a Potion's
                strength 5 restores 100 HP (20 each), so 25 restores 500.
damage_formula  0-255, as in the spell file.
target          List of: selectable enemy multiple toggle one_row
                short_range all_rows random.
element         List of element names (restorative for healing items).
status          Statuses it deals with, by name.
status_chance   The record's status byte (0-255), as the base's unless given.
animation       0-255: which of the game's item effects is shown.
battle_mp       0-9999: MP restored by each hit of the item that lands, on
                top of what its formula does (one record restores HP or MP,
                not both): base = 1 (Hi-Potion) with strength = 25 and
                battle_mp = 75 restores 500 HP and 75 MP. The MP goes to the
                target the hit landed on and is shown at the end of the hit
                as a second number, the way the game shows MP Absorb's; it is
                held to the target's max MP. Nothing on a miss or for a
                target that is KO'd; if the hit hurt instead of healing (a
                target that healing harms, or an item that is not
                restorative), the MP is TAKEN. An item command's potency
                (commands file) applies to it, and Mime repeats it. For any
                use of the item as an item: Item, W-Item, an item command, a
                Mix result. Default 0. (Read from the code; not yet seen in
                game.)


In the Item menu
----------------
menu_hp         HP restored when used on a character from the Item menu:
                a number up to 9999, or all.
menu_mp         MP restored likewise.
                With neither key the item cannot be used from the menu. It
                works as a Potion or Ether does: one living character who
                is not already full. Other menu effects of the game's items
                (reviving, curing, stat sources, tents) belong to their item
                numbers and are not available to a new item yet.
                menu_hp and menu_mp may both be given: one use restores both
                (it can be used while either is not full).

A teaching item (stage 9b of the commands file; read from the code, not
yet seen in game): an item that a list command's entry names
(spells = ID:item:ITEM in FF7_SpellExt_Commands.ini) teaches that entry
to the character it is used on in the Item menu, as the game's limit
manuals do. Give it no menu_hp or menu_mp (an item that restores
something is not taken as a teaching item, with a line in the log) and
base = 87 (a limit manual), so that the menu aims it at one character.
It is used from the Item menu only, never in battle, whatever its base
says. It must not be a character's limit item. See the commands file's
readme, "Entries learned".

Icon (a picture of your own)
----------------------------
icon            file:NAME.png or file:NAME.tex: the item shows this picture
                instead of the game's item icon. The file is in
                SpellExtConfig\files\icons\ (make the folder); NAME may give
                sub-folders: icon = file:potions/blue.png. Any number of
                sections (of this file and of the weapon, armour and accessory
                files) may name the same file.
                For new items [105]-[127], [448]-[511] and wide items
                [1024]-[9999]. The weapon, armour and accessory files take the
                same key (see their readmes).
                - Shown in the Item menu's list, the shop's buy and sell lists,
                  the box screen and the battle's Item, W-Item and Throw list,
                  for the game's numbers and the wide ones alike. Also in the
                  game's half-size display mode (its low-resolution settings),
                  at half size; with FFNx that mode is never used.
                - A PNG of any size up to 2048 a side is made square (stretched
                  if it is not) at 32, 64 or 128 pixels; 128 x 128 is best (the
                  size of the Enhanced Stock UI's icons). It is drawn at the size
                  of the game's icons.
                - Transparency: a pixel whose alpha is below 128 is not drawn;
                  every other pixel is drawn solid (hard edges, like the game's
                  own icons). Up to 255 colours are kept exactly.
                - The converted picture is kept in SpellExtConfig\cache as
                  sxicon_NAME.tex (folders become ~) and made again whenever the
                  PNG's date is not the cached file's (also when you put back an
                  older PNG); the cache is safe to delete.
                - A .tex is used as it is, once its header has been checked
                  against the file (version 1, a size of 1 to 2048, 1 to 4 bytes
                  a pixel, a palette for 1 byte a pixel, and a file long enough
                  for its palette and pixels).
                - A missing or unusable file: the item shows the game's icon
                  and FF7_SpellExt.log says why ("custom icon file:...").
                - Up to 1024 different files may be named. At most 64 pictures
                  are kept loaded at once; for a new one the one shown least
                  recently is let go (and loaded again when it is shown again).
                  A list that shows more than 64 different pictures at the same
                  moment (no list of the game shows that many) shows the game's
                  icon for the rest, and the log says so once ("custom icons:
                  ... shows more than 64 different icon files at once").
                - "Re-init .ini files" (in the SpellExt debug menu) reads the
                  icon lines again and looks at every picture again: a changed
                  or new `icon =` line and a changed PNG or .tex show without
                  restarting the game.
                - With Enhanced Stock UI's "Expanded Icons" on, that mod hides
                  the game's icons in these lists and draws its own: no custom
                  icon is drawn there, and the log says so once
                  ("custom icons: ... another mod hides the game's icons").
                - The icons folder is inside SpellExtConfig\files, whose files
                  also replace the game's archive files of the same name: an
                  icon file named like a game file (cloud.png, say) ALSO
                  replaces that file. Give icons names of their own.

Shops and selling
-----------------
price           Shop price. Selling pays half. Default: the base's.
sell            yes or no: whether it can be sold. Default: as the base.


Arrange > Type (where the item sorts)
-------------------------------------
The Item menu's "Arrange > Type" sorts by item NUMBER (the game numbered its
items by kind, so number order looks like type order). A new item from 448
up, or a wide item, therefore lands after all the game's gear. These two keys
give it a place among the game's own things instead:

sort_type       One of these words: the item comes right after the LAST of
                the game's things of that group:
                  restore    after 7 Phoenix Down     (0-7: Potion .. Phoenix Down)
                  cure       after 19 Vaccine         (8-19: Antidote .. Vaccine)
                  battle     after 61 Cauldron        (20-61: Grenade .. Cauldron)
                  greens     after 69 Gysahl Greens   (62-69: the greens)
                  source     after 76 Luck Source     (70-76: the Tent and the Sources)
                  nut        after 84 Pepio Nut       (77-84: the nuts)
                  manual     after 94 Highwind        (87-94: the limit manuals)
                  other      after 104 Guide Book     (the end of the game's items)
                  weapon     after 255 Masamune       (the last of the game's weapons)
                  armour     after 287 Chocobracelet  (the last of the game's armour)
                  accessory  after 319 HypnoCrown     (the last of the game's accessories)
                Any kind of thing may take any word: it is only a place.
                'battle' is a group of the game's items (those used on
                enemies in battle); it has nothing to do with Arrange's own
                "Battle" mode, which these keys do not change.
sort_after      One of the game's numbers: right after that thing. 0 to 104
                (items) or 128 to 319 (weapons 128-255, armour 256-287,
                accessories 288-319); hex is allowed (0x13). 105 to 127 and
                anything from 320 up are refused with a line: only the game's
                own things can be named, because only they never move.

    [448]
    name = Test Draught
    base = 3
    sort_type = restore          ; Arrange > Type: right after Phoenix Down

- Several things after the same game thing go by number among themselves
  ([448] and [450] both with sort_type = restore: Phoenix Down, 448, 450,
  Antidote).
- Both keys in one section: sort_after is used (one line in the log).
- Without either key the item keeps its place by number, as before. With no
  key anywhere, Arrange > Type gives exactly the order it always gave (one
  difference: an empty row now always comes last, also when you hold an item
  511).
- Only "Arrange > Type" follows the keys. Customize, Field, Battle, Throw,
  Name, Most and Least are unchanged. The box's own list is NOT ordered by
  these keys. The battle's Item, W-Item and Throw lists show the order the
  last Arrange left, as always.
- Taken in the section of a new item ([105]-[127], [448]-[511]) or a wide
  item ([1024]-[9999]); the weapon, armour and accessory files take the same
  two keys. A character's limit item (limits file) keeps its place by number.
- "Re-init .ini files" reads the keys again; the new places show at the next
  Arrange > Type (rows already arranged do not move by themselves).
- Nothing is stored in a save: only the order of the rows, as with any
  Arrange.
- FF7_SpellExt.log says at start-up
    item sort by type: Arrange > Type (the comparer pushed at 007146c8) is the DLL's at ...
  and, at each reading when a key is given, which things go where:
    item sort by type: 2 thing(s) placed in Arrange > Type right after the game's thing they name:
    item sort by type:   [448] "Test Draught" after 7 "Phoenix Down" (restore)
  (the first 16, then "and N more"). A mistake is said with its line:
    item file line 16: sort_type = potions is not a group (restore cure battle ...): [448] keeps its place by number
  If another mod holds that part of the game's code, a line with *** says so
  at start-up; the keys are then read but not used and Arrange > Type sorts
  by number, as before.
  (Read from the code; not yet seen in the game.)


Testing aid
-----------
give_on_load    yes = whenever a save is loaded, one is put in the stock
                unless the save already has one (in stock or equipped).
                Remove the line once the item is handed out another way.


Raw record bytes
----------------
byte_XX         One byte of the record, XX = its offset in hex (two digits).
word_XX         Two bytes.
                For anything the keys above do not cover.

Record layout, for the raw keys (28 bytes): 08 camera, 0a restrictions,
0c target, 0d animation, 0e formula, 0f strength, 10 condition,
11 status chance, 12 additional effect, 13 its modifier, 14 statuses
(4 bytes), 18 elements, 1a special flags.


Drops, steals and sorting of new IDs (items, weapons, armour, accessories)
--------------------------------------------------------------------------
- An enemy may DROP, and Steal or Morph may give, a WIDE ITEM (1024-9999) that the file defines, once wide items
  are admitted: it goes into the bag as that item. A number from 1024 up that is NOT a defined wide item is given
  to nobody, and the log says so with *** (it is never read as a materia or turned into another item).
- An enemy may DROP a new armour (384-415), accessory (416-447) or item (448-511): it goes into the stock as
  that thing. (The game by itself reads every dropped ID from 384 up as "materia number ID - 384"; an ID in that
  range that no file defines is still read that way, for mods that count on it.) New weapons (320-383) and items
  105-127 were already dropped correctly by the game's own code.
- A new weapon, armour, accessory or item may be STOLEN or MORPHED: it arrives in the battle's Item list with the
  target and use flags of its record (what the Item list and Throw read), as the game's own things do.
- "Arrange > Name" in the Item menu: the game's own things keep the game's order exactly (the game has ONE list
  by name for items, weapons, armour and accessories together). A thing these files define (weapons 320-383,
  armour 384-415, accessories 416-447, items 105-127 and 448-511, wide items 1024-9999, a character's limit item) takes its
  alphabetical place AMONG them, by the name it has now: capitals and small letters alike, after a game thing
  of the same name, two new things of the same name by ID. One with no name comes after everything named.
  The places are worked out again at "Re-init .ini files". (The game's own list is out of alphabetical order
  in three spots, such as "HP Shout" before "Hairpin": a new name goes where the fewest of the game's names
  are on the wrong side of it, and of equal places the latest.) An item 105-127 that nothing defines keeps its
  place at the end.
- "Arrange > Type": by number, unless the section gives sort_type or sort_after (see "Arrange > Type" above).


Testing aids for drops and steals (keys of FF7_SpellExt_Game.ini)
-----------------------------------------------------------------
; test_drop               TESTING AID: the next battle won adds these to what
;                         it drops, as if dropped and taken: item IDs (0 to
;                         511, or a wide item's number 1024 to 9999, which is
;                         left out with a line unless it is defined and wide
;                         items are admitted), each with an optional count (ID:count, 1 to
;                         99), up to 4 entries. They are added when the win
;                         screen closes: the win screen itself does NOT list
;                         them. Look in the Item menu (and the Materia menu)
;                         afterwards. An ID from 384 up that the armour,
;                         accessory or item file defines arrives as that thing.
;                         An ID from 384 up that no file defines arrives as
;                         the game reads it, as materia "ID - 384": name one
;                         only if that materia exists (384-474 = the game's
;                         0-90, 433 = Fire; from 480 up only what the materia
;                         file defines), on a save you do not keep. A battle
;                         has four places for spoils: an entry that finds none
;                         free is left out (the log says so), and if none of
;                         them finds a place they all wait for the next battle
;                         won. Given once after the game starts and once after
;                         each "Re-init .ini files". A line with a mistake
;                         gives nothing at all (the log names the line). The
;                         log says when it was used. Remove the line when done.
;
; test_steal              TESTING AID: the next items gained in the middle of a
;                         battle (Steal, Morph, and an item handed back when an
;                         Item, Throw or W-Item command is cancelled) are
;                         replaced by these item IDs (0 to 511, or a wide item's
;                         number 1024 to 9999, skipped with a line unless it is
;                         defined and wide items are admitted), one each, in
;                         order: up to 8. Do not let a character die with an
;                         item command waiting while testing: the item handed
;                         back would be replaced and one ID spent. A line with
;                         a mistake gives nothing at all. The battle's message
;                         still names what was really stolen; the battle's Item
;                         list and, after the battle, the Item menu hold the
;                         item named here. Starts again from the first after
;                         each "Re-init .ini files". The log says each time it
;                         was used. Remove the line when done.

; examples (off unless the lines are there):
; test_drop  = 448:2 384 416 433
; test_steal = 448 320 384

Both keys are OFF unless the line is in the file. With either set the log says at every reading of the file:
  TESTING AIDS on: test_drop (N entries: ...) and test_steal (N IDs: ...); remove the lines when done
and, at a re-read ("Re-init .ini files") when the hook the key needs was refused at start-up:
  test_drop: the spoils hook is not installed: nothing will be given
  test_steal: the battle gain hook is not installed: nothing will be replaced
(at start-up the file is read before the hooks go in: there the sign is the hook's own "NOT hooked" line).
