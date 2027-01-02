FF7 SpellExt - a world map of your own
======================================

The game has four world maps: the surface, one it never uses (number 1), the sea floor
and the snow field. SpellExt can give number 1 a mod's own land: its script, exits, names,
random battles, music, darkness, and no minimap of the surface.

Nothing of this is done without the file FF7_SpellExt_Worlds.ini. The example beside this
readme, FF7_SpellExt_Worlds_EXAMPLE.ini, explains every key; it does nothing under that name.


--- the files a map needs ---------------------------------------------------------------

In a 7th Heaven mod (folders at the mod's top):

  wm\WM1.MAP, wm\WM1.BOT       the land
  world\wm1.ev                 the script. The game opens this name itself, so ship it even
                               if "script" names another file (best: script = wm1.ev)
  world\...                    the files named by exits, names and encounters
  mesh\world\wm1.gltf          only if FFNx draws the world from external meshes
                               (enable_worldmap_external_mesh, as Cosmos Gaia uses it)
  spellext\FF7_SpellExt_Worlds.ini
  music\vgmstream\NAME.ogg     the track

Files named in the ini are looked for in <game>\direct\world\ (a mod's world\ folder), then
in SpellExtConfig\world\.


--- in and out ----------------------------------------------------------------------------

A field leads to the map when it is left for the world map (MAPJUMP or a gateway with a
number below 64) with a number listed in enter_from. The map's script places the party for
that number, as the surface's script does. Any other number leads to the surface as always.
The party's last place on the surface is put back first; the surface's script then moves it if
it has a place for that number.

If a file is missing the map is not entered. The party goes back to where it last stood on
the surface, or into the Highwind if it came in it. The log names the file.
If it came from the sea floor or the snow field, no such place is known: then it goes aboard
the Highwind if there is one (surface_k), else to the entry surface_foot_k. A save does the same.


--- saves -----------------------------------------------------------------------------------

A save made on the map, or in a field below it, holds the last place on the SURFACE. The real
place is in the companion file (FF7_SpellExt_Saves). So:

  with SpellExt and the map's files    the save goes on where it was made
  without either                       the save goes on on the surface

A registered field below the map uses this place too, instead of fields_fallback. A field
that is entered from the surface itself keeps fields_fallback.


--- random battles -----------------------------------------------------------------------------

They come only on ground with trigger 0. Use regions 0 to 15; for forest ground 0, 1, 3, 4, 6,
9, 11, 13 or 14 (the others can start Yuffie's meeting). "battle N = M" needs enemies = on;
with it off, battle N itself is played, so let N be a harmless battle.


--- good to know --------------------------------------------------------------------------------

- The shade goes by height on the screen, not by distance: strong at the top, weak at the
  party. Seen from high above, the lower part stays lighter.
- With sky = none there is no sky, no clouds and no Meteor, and no dust or spray either.
- A names file must have a text for every region number used, or the menu crashes; one with
  fewer than 32 texts is refused.
- The box of items takes 60 pieces beyond its full cap of 12,000 kinds instead of 64.
