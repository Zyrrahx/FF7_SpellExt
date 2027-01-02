FF7 SpellExt - an animated picture on the battle screen: [battle_image NAME]
============================================================================

A picture of your own slides slowly across the battle screen, goes away, and
comes again while the battle lasts. It can stand on the command window's upper
edge as if it peeked over it.

Files: FF7_SpellExt_UI.ini (the section below; it is the file for what SpellExt
adds to the screen: make it if it is not there) and a PNG in
SpellExtConfig\files\images. Without a section nothing changes in the game.
"Re-init .ini files" in the SpellExt menu reads changes at once, a changed PNG
too. FF7_SpellExt.log says what is wrong: "UI file line N: ..." for a mistake in a
line of the file, "battle_image NAME: ..." when a picture cannot be shown.


The section
-----------
In FF7_SpellExt_UI.ini, one section for each picture, up to 4:

    [battle_image my_picture]
    file     = my_picture.png
    frames   = 6
    columns  = 3
    frame_ms = 43

Only file is needed. The other keys and what they are without a line:

    file      the PNG's name, without a folder, at most 53 letters
    frames    1        how many pictures the sheet holds, 1 to 256
    columns   = frames how many of them stand in one row
    frame_ms  100      how long each one shows, in thousandths of a second,
                       10 to 10000
    height    100      height on the screen, which is 480 high; 8 to 480. The
                       width follows from the picture
    y         window   window: stands on the command window. A number, 8 to
                       480: the picture's lower edge is at this height, counted
                       from the top
    from      left     left | right: the side it comes from
    cross     30       seconds from one side to the other, 1 to 3600
    wait      30       seconds away until it comes again, 0 to 3600
    first     5        seconds from the battle's start to the first time
    layer     behind   behind: over the fight, under all windows
                       over: over the windows too. Not tried yet with FFNx
                       and an interface mod: behind is the safe choice
    enabled   on       on | off
    summons   hide     hide: it goes away while a summon or another long effect
                       stops the battle, and comes back afterwards
                       stay: it stays and moves on through them


How it behaves
--------------
- It comes in from outside the picture and leaves past the other edge, in
  widescreen too.
- It keeps the same speed at 15, 30 and 60 pictures a second.
- While the battle is paused it stands still and stays visible.
- It is away in the opening and at the victory. With summons = hide it is also
  away while the command window is, and in summons, long limits and enemy attacks
  that stop the battle. Its time waits, and it comes back at the same place.
- With summons = stay it moves on through all of these effects and lies over
  their scenes. This includes the last scenes of some bosses. A summon or limit
  that darkens its scene does not darken the picture, in either layer.
  layer = behind: only SpellExt's own black fills and a battle's last black go
  over it. layer = over: nothing covers it, but it fades out with a battle's
  last black.
- With summons = stay and y = window, should another mod take the command window
  away in a battle, the picture glides down to the lower edge of the 3D picture,
  and up again when the window is back.
- Each battle, and each next formation of one, starts again with "first".
- If the interface in use has a gap in the command window, the picture's lower
  end fades out over the gap. Beside the window's frame at the two sides of the
  screen the lowest strip of the picture is left out.
- Enemy HP bars (enemy_hp_bars = on) are drawn over the picture. In summons and
  other long effects they belong to the scene, and the picture lies over them.
  If the bars are switched on later in the same session, by "Re-init .ini
  files", they are drawn under it until the game is started again.


The PNG
-------
One sheet: all pictures the same size, side by side, row under row, read from
the upper left. At most 2048 x 2048, 8 bits a channel, not interlaced. Its
transparency counts. More than 255 colours are brought down to 255.
Do not give it the name of one of the game's own textures: a PNG under
SpellExtConfig\files stands in for the texture of its name.

A GIF becomes such a sheet with gif_to_sheet.py (Python 3 with Pillow):

    python3 gif_to_sheet.py my_picture.gif my_picture.png --scale 2

It takes away a plain background from the outside, so that light parts inside
the figure stay, and prints the lines for the section. --keep-background
leaves the background: for one that is wanted, or a GIF without one already.
