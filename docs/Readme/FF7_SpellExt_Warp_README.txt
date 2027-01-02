SpellExt WARP MENU and GameMoment editor  (a TESTING AID)
==========================================================

What it is
  A page of the SpellExt menu to jump to any field of the game, at one of its entrances, and to set the story's progress
  number (GameMoment), so a field can be tested without playing up to it. It changes nothing unless you use it.

Where
  Main menu -> SpellExt (needs  debug = true  in FF7_SpellExt_Game.ini) -> "Warp: fields, GameMoment".
  Open the main menu with the menu button on a field (not at a save point, not from a script, not on the world map).

The game file key
  warp_menu = on        on (the default) or off. Off: the row is not in the SpellExt list.
  (Read at start-up and at "Re-init .ini files".)

The table
  SpellExtConfig\warp\generated.txt lists the fields, their titles, their warnings and their entrances. It is made by
  tools\warp_table.py from the fields AS INSTALLED (the game's flevel.lgp, then the mods in 7th Heaven's order), so it must be
  made again when a mod that changes fields is added or removed. The page reads it when it is opened (and again after
  "Re-init .ini files"). With no table the page says so and warps nowhere. It is not a file to edit.
  The registered fields of FF7_SpellExt_Fields.ini that have a field file are listed too.

The page
  GameMoment      OK opens a five-digit number editor (0 to 65535). Left/Right: the digit. Up/Down: change it. OK writes the
                  number at once (the word at 00dc08dc, field variable [2:0]); Cancel leaves it.
                  It is the story's progress number: setting it changes what the fields do. A testing aid, nothing more.
  Again           warps to the place of the last warp.
  the list        the fields by id (from 65; 1-64 are the world map), with title, how many entrances it has, and a warning
                  (movie, mini, btl, scene) where the field plays a movie, starts a mini-game or a battle from its script, or
                  has no way in or out. Up/Down: a row. The page buttons: 11 rows. Left/Right: 100 rows.
                  [SWITCH]: a number editor to go to a field by id. OK: the field's entrances.
  the entrances   the first row is the centre of the field's first walkmesh triangle (always possible); then each gateway
                  (gate N) or MAPJUMP (jump) of another field that leads into this one: x, y, triangle, direction.
                  OK warps there. A field with a warning asks for a second OK on the same row.

What a warp does
  It writes what a gateway writes (field id, x, y, triangle, direction, then the request) and closes the menu. The game then
  fades, loads the field and runs its scripts and camera as on any entry. The leader is placed as the game places it (only while
  the field's control is on). A table entry that does not fit the field as it is installed is moved to the centre of its
  triangle (or of triangle 0) when the field is read; the log says so.
  It is refused (in red, and in the log) from the world map, from a menu that a script or a save point opened, from the menu after
  a battle, while a movie plays, and for a target that is not listed.

The log (FF7_SpellExt.log), lines that begin "warp menu:"
  table read ... fields, ... entrances     the table was read when the page opened
  WARP to NAME (field N ...)               what was asked, with the six values
  arrived in NAME ...: kept | moved to the centre of the triangle | triangle past the walkmesh
  LOST: ...                                a script or a gateway took a different field first; nothing was moved
  warp table differs for NAME: rebuild it  the field as loaded is not the one the table was made from
  GameMoment ... A -> B                    the number was written
