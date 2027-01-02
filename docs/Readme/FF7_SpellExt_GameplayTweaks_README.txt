SpellExt BESIDE GAMEPLAY TWEAKS (Postscriptthree's Gameplay Tweaks 1.78)
=======================================================================

What it is
  Gameplay Tweaks rewrites parts of the game's code that SpellExt also uses. SpellExt checks every place before it
  changes it and refuses when the bytes are not the game's. With Gameplay Tweaks 1.78 it now recognises GT's own code
  by its exact bytes (taken from GT 1.78's files) and uses the places GT moved, follows GT's own calls, or names the
  GT option that stands in the way. It never changes half of anything: each part is checked whole, then written whole.
  Only GT 1.78 is known byte for byte. Another GT version is still noticed: SpellExt then adapts nothing and its line
  names the option to turn off.

The game file key (FF7_SpellExt_Game.ini)
  gameplay_tweaks_compat = yes    yes (the default: no line needed) or no.
                                  no: SpellExt adapts nothing to Gameplay Tweaks (it refuses as SpellExt 1.0 did), but
                                  its lines still name the GT option. For comparing, or if an adaptation misbehaves.
  (Read when the game starts; a change at "Re-init .ini files" is noted in the log and waits for the next start.)

Option by option (GT 1.78; read from the code, to be confirmed in the game)
  Break Damage/HP Limit (all six values)
      GT owns the enemy damage limit and its damage pop-up. SpellExt does not write its enemy_damage_limit and does not
      put in its seven-digit pop-up; its enemy_mp_damage_limit still applies. Turn the option off to have SpellExt's
      limit. (A SpellExt fault is fixed too: with values 1 and 2 the rest of the game file, the shop additions among
      it, was skipped. It no longer is, with any mod.)
  More Materia Pairs         the materia table is moved with GT's three reads of it: new materia work.
  Show Bonuses on Equip Screen   the weapon and armour tables are moved with GT's own reads: new weapons and armour work.
  Two Accessories (1 and 2)  the wide item list and the box use GT's moved call; the box offers accessories in BOTH
                             accessory rows. Wide gear (pieces from 10000 up) works beside it in the weapon, the armour
                             and BOTH accessory rows (log: "box: wide gear: 36 of 36 sites written", then "box: wide
                             gear: Gameplay Tweaks' "Two Accessories" (1.78) recognised"). One wide accessory may be
                             worn in both rows of one character, if you own two.
                             A wide piece in the SECOND accessory row is saved in a new part of the companion file,
                             ACC2 (the first row's go into WORN, as before). So:
                             - A save with nothing wide in the second row is the same file as without GT.
                             - A run without GT, with gameplay_tweaks_compat = no, or with an OLDER SpellExt shows that
                               row as empty and keeps its pieces aside in the file, unread and untouched (a line
                               "ACC2: ... CARRIED"). They are worn again when the save is loaded with this SpellExt and
                               GT on, unless that row was changed in between: the piece then goes to the box (or the
                               item list), with a line. Nothing is lost or doubled; give_on_load gives no second copy.
                             - GT without SpellExt sees no second accessory there.
                             - Do not delete the companion files (FF7_SpellExt_Saves beside ff7_en.exe).
                             - A character in a seat (12-15) who leaves the party (a field script's MENU 0x11) gives
                               back BOTH accessory rows, as GT does for the nine: a game accessory to the items (or the
                               box), a wide one to the box (or the item list), each once (log: "MENU 0x11 ... (both
                               accessory rows ...)").
                             - Renaming a new character (12 and up) keeps its second accessory, with GT on or off and
                               with gameplay_tweaks_compat = yes or no (the nine use the game's own name screen, which
                               never reaches it).
                             - If the ACC2 part of a file is damaged (or a file holds two), it is kept as it is, the
                               second row offers no wide piece for that save, and a "*** ACC2:" line says why; the box
                               and the other rows work as usual. tools/sxc2.py FILE.sxc shows it.
                             With gameplay_tweaks_compat = no, or a GT that is not 1.78 byte for byte, wide gear stays
                             off as before (its *** REFUSED line gives the reason) and its pieces wait in the
                             companion file.
                             GT's own gap, not SpellExt's: at a battle's start GT calls the game's accessory routine
                             (005d0297) for the first row and then for the second, and that routine clears the special
                             effect (record +5) before it sets one. So with GT on, the first row's special effect is
                             lost in battle even when the second row is empty: a game accessory's and a wide one's.
                             GT keeps the second accessory in the last byte of the character's name (+0x1b). A
                             character SpellExt makes from the character file has ff there (no accessory). One an
                             older SpellExt made has 00 there, which GT shows as a Power Wrist that nobody put on: at a
                             load SpellExt puts one Power Wrist in the items and then clears that pad (log: "name pad:
                             character N ...: its name's pad is ff now"). Never twice for one character, whatever is
                             worn there later. If the Power Wrist cannot go in the items (the list is full, or 99 are
                             held), the log says so with ***, the record is left as it is and the next load tries again.
                             A name of 10 characters cannot be told from a real Power Wrist and is only named in the
                             log: take that Power Wrist off once by hand. With this option a name in the character file
                             keeps 10 characters (an 11th would be the accessory byte). With gameplay_tweaks_compat =
                             no, or GT's option off, none of this runs (new records still get the ff, which nothing
                             else reads).
  In-Battle PHS              SpellExt's new commands from 1d up keep their own menus (GT sends every command from 1d
                             up through its own code; SpellExt's live ones now go the game's way). GT's own command is
                             1d: a commands-file section [0x1d] is not used (give it another number). GT's swap list
                             shows the nine in their own places, then each seated character 12-15 that has joined and
                             is shown, and it scrolls: a seated character can be swapped in and out (one in the party
                             or at 0 HP is grey). A character without a seat is listed by the menu PHS only (it seats
                             it). A character a field script has LOCKED in the party (the leader; whoever a scene
                             requires) cannot be swapped out: in its own menu every name is grey and gets the buzzer,
                             and a locked character outside the party cannot be brought in. GT itself tests no lock.
                             (Tested outside the game; not seen in the game.)
                             After a swap a new character keeps its limit; the member who leaves ends its limit
                             state, a member who stays keeps it. If any byte of GT's list code differs from 1.78's,
                             the list stays GT's (characters 0-8 only) and the log says so.
                             The field menu's PHS keeps the game's lock for the party: a character the story has
                             locked in the party (the leader; whoever a scene requires; a seat 12-15 a field script
                             locked) cannot be taken out of it there (the buzzer, at either press). A locked
                             character GT's in-battle swap took out of the party may be put back from the grid. GT's
                             "swap required characters outside of battle" does not apply in the field menu; GT's
                             in-battle swap list is not changed. (Only while SpellExt's new characters are on: with
                             no character file, the field PHS is GT's.)
  Limit Command Rework       the same for commands (its number is 1e); its own calls of the limit routines are followed
                             and its two reads of the limit table follow the moved table. Its Limit menu is served for
                             characters 12-15 too, see "Limit Command Rework" below.
  Character Order Randomizer (field_limits = on only) the two field-limit sites GT moved are used.
  Double Bosses              the wide list's look after a battle's end is put inside GT's code.
  Item Randomizer            the wide item list is refused (GT builds the game's item word itself); a shop opens with
                             GT's random stock plus SpellExt's additions (any shop: the stock is read as it is now).
  Materia Drops              GT reads drop, steal and morph IDs 320 and up as materia: SpellExt's new weapons (320+),
                             armour (384+) and accessories (416+) given as enemy rewards become materia. Not changed.
  AP Plus, EXP Share, Fix W-Item Glitch, Show Effectiveness
                             GT's own reads of the tables SpellExt moves follow the move.

  Progressive Level Cap      counts for new characters as for the nine, in the party and waiting. EXP adds up above the
                             cap; the levels come with won battles once the cap rises. A new character made from its
                             sheet starts at the cap at most (level = 60, level = cloud + 2, ...) and keeps the EXP of
                             the level its sheet names. (A character with a base and a level of its own keeps the base's
                             EXP: its levels come only once its EXP is enough for them.) A level somebody has is not
                             lowered. Only a character with remake_on_load = yes is made anew at every load, and then at
                             the cap at most, whatever level he had. The highest cap is the option's "Final Cap": with 50,
                             somebody at level 66 gains no more levels, Cloud included. At the cap GT shows a wrong number
                             for the EXP to the next level, for everybody.
  Fixed Stat Gains           counts for new characters too. (The log calls its first value "value 2" as well.)
  EXP Share                  counts for new characters who wait, with or without a seat: EXP, AP or both. A materia with
                             more than five levels is mastered at its last level, for the nine too.
  Enemy Stat Multiplier,     EXP, AP and gil are the enemies' scaled ones for everybody. EXP and gil above 65,535 for one
  Enemy Randomizer           enemy start again from 0 (GT's own limit): some bosses then give less, not more. The enemies
                             of a DLL scene (SpellExtConfig\scenes) keep the numbers of their files: stats, HP, rewards
                             and the power of their attacks. more_enemies = on works beside every value of the multiplier
                             (it was refused with 1.2X, 1.3X and 2X before).

  Every other option         no contact found.

The log (FF7_SpellExt.log)
  "other mods: Gameplay Tweaks recognised: ..."   at the start: each GT option found, its value, or "another version".
  "... Gameplay Tweaks' "OPTION" (1.78) recognised: ..."   what was adapted, at each place.
  "...: Gameplay Tweaks' "OPTION" writes at ADDRESS, a version this DLL does not know: turn that option off to have this"
                                                  after a refusal: the GT option that stands in the way.
  "won battle: ..."          after every won battle: the EXP before and after, and the level, of each new character who was
                             in the party or waited. With no such line the fight gave no rewards (run away, lost, a battle
                             with its rewards off) or no new character has joined; or the log says "bench: ... NOT on" at
                             the start: then the line is never written, for the party either. If a character "cannot level
                             up", send this line.
  "other mods: ...: left alone: ..."   the option is on, but this part of it is not GT 1.78's: nothing was adapted there.
  No "Gameplay Tweaks" line at all: GT is not there (or none of its options is on).

Gameplay Tweaks 1.78 - "Limit Command Rework" (LimitOverhaul)
  With this option GT gives every character its own Limit command: a list of the limits it has learned, each usable
  once the gauge holds its cost (a lower level's limit costs less), the rest of the bar kept. SpellExt makes that menu
  work for its new characters (seat IDs 12-15) too: their own limit level, learned limits and gauge costs (the [N]
  section's `gauge`) are shown and used, and a pick keeps what is left of the bar, as for the nine.
  - Needs GT 1.78 recognised by all its bytes and gameplay_tweaks_compat = yes (FF7_SpellExt_Game.ini). With another GT
    version, or gameplay_tweaks_compat = no, the new characters' Limit in that menu is not served: use it only from a
    full bar, or turn the option off. The log says which ("Limit Command Rework ... served" / "NOT served (why)").
  - GT's menu has 7 cells: 1-1 1-2 2-1 2-2 3-1 3-2 4-1. A limit defined at 1-3, 2-3, 3-3, 4-2 or 4-3 cannot be picked
    there while the option is on (the log names them once).
  - A character borrowing Tifa's, Cait Sith's or Vincent's limits (limits = ...) is treated as GT treats them: no list,
    the game's Limit from a full bar, the bar emptied.
  - Give each level a `gauge` divisor at least as high as the level below: GT's cost of a limit is its level's divisor
    over the current level's, so a falling `gauge` makes a higher limit cheaper (the log warns).
  (Read from the code; not yet seen in the game.)

With FFNx
  Nothing here writes a byte FFNx replaced: every place is GT's code or one SpellExt already writes, and each is checked.
