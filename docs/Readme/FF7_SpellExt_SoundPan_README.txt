SpellExt BATTLE SOUND PAN FIX
=============================

What it is
  A fix of the PC game's own battle sound pan (left/right). The game turns a fighter's place on the screen into the pan of
  its sounds with a sum written for the PlayStation's 320-wide screen; on PC the screen is 640 wide, so the pan jumps from
  hard right to hard left at the middle of the screen: a sound made by a fighter standing near the centre line plays in
  one ear only, and may seem to drop out. The fix makes the sum fit 640: the pan goes evenly from left to right across the
  whole screen. It changes two bytes of the game's code (00430d55 and 005bbbc6: 5 becomes 10), both or neither, once, when
  the game starts. A fighter off the edge of the screen still gets the game's own wrapped pan, as before.

The game file key (FF7_SpellExt_Game.ini)
  sfx_pan_fix = on      on (the default: no line needed) or off. Off: the game's pan, as without SpellExt.
  (Read when the game starts; a change at "Re-init .ini files" is noted in the log and waits for the next start.)

The log (FF7_SpellExt.log)
  "sfx pan: fixed: ..."       the two bytes were changed.
  "sfx pan: off ..."          sfx_pan_fix = off: nothing changed.
  "sfx pan: NOT fixed: ..."   the game's code is not what the DLL expects there (another mod or another exe changed it):
                              nothing was changed.

With FFNx
  FFNx calls the game's routine that plays these sounds but does not replace it (read in FFNx's source). The DLL checks
  the game's code before it changes it, and changes nothing if it is not the game's.
