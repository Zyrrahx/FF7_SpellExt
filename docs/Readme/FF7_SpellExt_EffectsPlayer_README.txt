FF7 SpellExt - the native effect player: effect scripts
========================================================

A native effect is an effect number the DLL plays itself, from a script, with no effect routine of the
game's. It is named in FF7_SpellExt_Effects.ini and played by a spell like any effect copy, or by a
limit (`spell_effects = effect 0x201:0 all` in FF7_SpellExt_Limits.ini: see "A limit made of spell
effects" in FF7_SpellExt_Limits_README.txt).

    ; FF7_SpellExt_Effects.ini
    [effect 0x201]
    play = stage1_demo      ; the script SpellExtConfig\effects\stage1_demo.txt (the name, without .txt)
    base = 0x00             ; optional: the effect the spell's record holds while the script plays

    ; FF7_SpellExt_Spells.ini
    [3027]
    animation = 0x201       ; (or animation_all, for several targets)

`base` must be an effect that loads no files: 0x00-0x04 or 0x19 (0x00, Cure, if not given). It is also
what plays whenever the DLL cannot play the script (the log says why): a broken script, a missing file,
the battle's lists full. The cast's aura, animation, camera, name and damage are the spell's as always.

`play = stage0_test` still works without its file: the DLL has stage 0's timeline built in, and plays the
file SpellExtConfig\effects\stage0_test.txt instead when it is there.

"Re-init .ini files" reads the effects file and every script again. A NEW file in a mod folder is only
seen after the game is restarted (7th Heaven lists a mod's files when it starts the game).


1. A script
-----------

Lines are read one at a time. `;` or `#` (at the start, or after a space) begins a comment. Upper or lower
case does not matter. A script has a head (`key = value` lines) and a timeline.

    folder = MAGIC/FIRE
    file 0 = FIRE00.TIM FI_A01.SPT blend=add
    file 1 = FIRE01.TIM blend=add
    length = 30

    0    sound 9 pan=targets
    0-29 sprite 0 at=target bone=1 page=loop
    10   hit

Head:

  file N = TEXTURE.TIM [SHEET.SPT] [blend=KIND] [tex=A,B,...]
      The effect's files, numbered 0, 1, 2 ... in order (32 at most: 0 to 31). The game asks for NAME.TIM as
      NAME.TEX and for NAME.SPT as NAME.S. A file with a sheet (.SPT) can be drawn by `sprite`; a file
      with only a texture is there for a sheet's second (third, fourth) texture page.
      blend:  add (the default; fire and light), average (half and half), subtract, quarter (a quarter
              added). These are the engine's four blended kinds, set per file.
      tex:    the files whose textures the sheet's texture pages are, in the order the sheet names its
              pages. A sheet names 1 to 4 texture pages. The default is this file, then the next ones,
              as many as the sheet has texture pages (file 0's default here: tex=0,1; a sheet of one
              page: tex=N, its own file alone). The log refuses the effect if the sheet names more pages
              than tex gives, or if a quad of the sheet names a texture page the sheet does not list.
              With one texture page, tex's first file is the texture drawn (tex=1: file 1's texture).
              A tex= list longer than the sheet's pages is allowed: its extra files are not drawn by
              this sheet (each must still be a loaded texture). A model file is never one of a sheet's
              textures: the default list stops before it, and tex= naming one is refused.

  file N = MODEL.RSD [blend=KIND] [morph=NAME.MRF | skin=NAME.SKN]
      A 3-D model, drawn by `model` lines: the game reads NAME.RSD, the .P its PLY line names and the
      textures (.TIM, asked for as .TEX) its TEX lines name. A model's line names the .RSD alone: no
      second name and no tex=. blend: add (the default), average, subtract, quarter, or solid (drawn
      as an opaque model; solid is for a model only). morph: the model's vertex sets, for a model
      whose shape changes from frame to frame (see "Morph files" below). skin: the model's skeleton
      with its movements (see "Skeleton files" below); one of the two, not both. At "Re-init .ini files" the DLL looks for NAME.RSD
      and the .P its PLY line names (108.RSD names 101.PLY: 101.P is looked for; NAME.P when the RSD
      cannot be read or has no PLY line); its textures are only checked when the effect is cast. Sprite and model files may be mixed in
      one effect (the game's own effects do: Holy's group is a sprite sheet and a model).

  folder = FOLDER
      The archive folder the game looks in for a name magic.lgp holds in several folders, as the game's
      own loaders name them (MAGIC/FIRE, MAGIC/BIO, magic/brizag ...). Default MAGIC/FIRE. It does not
      matter for a file of the mod's own (a name the archive does not hold). One folder serves the whole
      effect, so the game's own files of two different folders cannot be mixed in one script.
      For a game model whose name magic.lgp holds twice (BRIZAG_1.RSD, .P and its .TEX files are in
      magic/brizag and magic/brizag2), folder must be the game's own (folder = magic/brizag): without it
      the file passes "Re-init .ini files" but is not found when the effect is cast ("no model" in the
      log; its spells play their base effect). A name the archive holds once is found from any folder.

  length = FRAMES
      How long the effect is, 1 to 600 frames. The battle runs 15 frames a second (30 = 2 s). The
      effect ENDS at its length whatever else is pending. Without `length`, the last frame any line
      names, plus one.

Timeline: one command a line, `FRAME` or `FIRST-LAST` first (0 to length - 1):

  FRAMES sprite FILE [key=value ...]
      Draws one page of file FILE's sprite sheet, on every frame from FIRST to LAST, as a flat picture
      facing the camera. Without a frame: the whole effect. Keys (none may contain a space):
        at=target       one sprite at each target of the cast (the default)
        at=caster       one at the caster
        at=centre       ONE sprite in the middle of the cast's targets, however many they are (also
                        at=center): the middle of their places on the floor (the point the game's own
                        sounds pan from, and Comet2's place for several targets), raised to the targets'
                        mean height at bone=N, or on the floor with bone=ground. For a picture that
                        belongs to the whole cast, not to each target: a darkened screen, a sky, a
                        shower over all the enemies. With one target it is the floor under that target,
                        raised to its bone=N height (not the bone's own place, as at=target uses).
        at=screen       ONE sprite fixed to the camera, however many targets: x=, y= and z= are its place
                        in the CAMERA's own space (x to the right, y down, z away from the camera, in the
                        battle's units), so it stays where it is on the screen whatever the camera does.
                        z is required, 1 to 32767 (below 250 the game's near plane cuts it off); x and y
                        -32767 to 32767. The picture's edges are at x = +-213.5 z / H and y = +-120 z / H
                        (FFNx at 16:9; +-160 z / H at 4:3), H being the camera's projection (512 unless
                        a camera zooms): at z=600 and H 512 the screen is about 500 units wide and 280
                        high. For what FF8 draws on the screen itself: a dark cover, a sky, a title.
                        It is depth-tested as any sprite: a small z is in front of every actor, a large
                        one behind the actors nearer than it. No bone=, depth= or each= (refused).
        at=arena        ONE sprite at a fixed place in the battle's arena, however many targets: x=, y=
                        and z= are its place in the battle's world, from the arena's centre (the point the
                        game lays the party and the enemies out around), y 0 the floor and negative up,
                        -32767 to 32767 each (default 0). It does not follow any actor, and the arena is
                        never turned: whoever casts, x, y and z are the world's own, as FF8 keeps them
                        (its enemies always stand toward -z; in FF7's normal battle the party stands at
                        z +1700 and the enemies at z below 0, the same way round). In a back attack the
                        sides are swapped and the line is not turned for it, as the camera and the lines
                        at a target are not either. For a picture fixed in the arena: FF8's Meteor drops
                        its rocks round the arena, not round the target. No bone=, depth= or each=
                        (refused).
        at=path         on the straight line in the battle's world from the caster to each target (one
                        sprite each), or to the middle of the targets (to=centre). along= says how far.
                        For anything thrown or fired. See "Something thrown: at=path" below.
        bone=N          the bone place it sits at, 0 to 49 (default 1; 0 is the model's root, inside its
                        body, not its feet; past a model's last bone: its last). bone=random: a bone
                        chosen once for each target (as Fire's bursts; not with at=centre). bone=ground:
                        on the floor under the actor (see `model`); x, y and depth still apply on top
                        at=path: bone=A>B, the caster's place A and the target's B; one number is both
        page=loop       one page a frame, from the first, round the sheet (the default)
        page=N          always page N
        page=A>B        from page A at FIRST to page B at LAST (page=0>13; page=13>0 backwards)
        palette=N       draws every quad with palette row N of its texture (0 to 255, and below the number
                        of palettes its .TEX has: see below). palette=A>B steps from row A at FIRST to row
                        B at LAST in whole rows, as page=A>B does (the last row shows on the last frame).
                        Without palette=: each quad's own row, as the sheet names it (Fire's FI_A01.S
                        picks rows 2 and 3 of FIRE00's four) - exactly as before palette= existed.
        scale=P         size in percent (100: as the sheet has it), 0 to 700; scale=W,H for a different
                        width and height (scale=200,50)
        rot=D           turned D degrees in the screen's plane, -3600 to 3600 (rot=0>360: one full turn)
        x=N y=N         moved on the screen's plane: x to the right, y down (y=-200: higher), -8192 to 8192
                        (at=screen and at=arena: the place itself, -32767 to 32767)
        z=N             at=screen: the distance from the camera, 1 to 32767 (required there); at=arena:
                        the place's z, -32767 to 32767. Not with any other at=
        zoom=fixed      at=screen only: the sprite keeps the size it has at the battle's own H (512)
                        when a camera zooms (plays another H): as FF8 draws a layer that carries its
                        own H, or a picture drawn in screen pixels. zoom=camera (the default): it grows
                        and shrinks with the zoom as everything else. Only x and y are stretched (by
                        512 / H), so its depth does not change. A line so large that the stretch would
                        pass the engine's range is drawn smaller (the log says so once a cast): give it
                        a smaller scale= and a bigger picture (or model file) if it must stay whole.
        depth=N         moved along the line of sight: negative toward the camera. depth=model (the
                        default) pulls it toward the camera by the target's height, as Fire does
                        (at=centre: by the targets' mean height). Not with at=screen or at=arena (z= is
                        its place)
        colour=R,G,B    0 to 255 each; 255,255,255 is the picture as it is (it cannot be made brighter).
                        On an additive sprite, toward 0,0,0 fades it out. (color= also works)
        each=K          targets in turn: the second target's sprite runs K frames after the first's,
                        the third's 2K after, and so on (in the order of the actors: party, then
                        enemies). Not with at=caster, at=centre, at=screen, at=arena or to=centre.
      Any value except bone, at, each, to and leave may be FROM>TO: it goes from FROM at the line's first frame to
      TO at its last, in a straight line (scale=60>140, colour=255,255,255>0,0,0, rot=0>180, y=0>-200).
      With each=K the change runs over each target's own frames.

  FRAMES model FILE [key=value ...]
      Draws file FILE's model (a file NAME.RSD), on every frame from FIRST to LAST, as a solid 3-D
      object placed in the battle's world (it does not face the camera unless face=camera). Without a
      frame: the whole effect. Keys:
        at=target       one model at each target of the cast (the default)
        at=caster       one at the caster
        at=centre       ONE model in the middle of the cast's targets (also at=center), as a sprite's
                        at=centre
        at=screen       ONE model fixed to the camera, as a sprite's at=screen: x=, y= and z= are its
                        place in the camera's own space (z required, 1 to 32767; x and y -32767 to
                        32767), its axes the screen's as with face=camera (turn=X,Y,Z about the screen's
                        x, y and z), sized by scale= in the battle's units. A model standing all round
                        the camera's view (FF8's Meteor: a dark plane, a bowl of stars, a planet wider
                        than the screen) is drawn this way. No bone=, each= or face=world (refused).
        at=arena        ONE model at a fixed place in the arena, as a sprite's at=arena: x=, y= and z=
                        are its place in the battle's world from the arena's centre (-32767 to 32767,
                        y 0 the floor, negative up), and turn= is about the world's axes as at a
                        target (never turned with the caster: see the sprite's at=arena). face=camera
                        works as at a target (its axes the screen's, at that place). No bone= or each=
                        (refused).
        at=path         on the straight line from the caster to each target (one model each), or to the
                        middle of the targets (to=centre), as a sprite's at=path (see below)
        bone=N          the bone place it sits at, 0 to 49 (default 1, as a sprite; 0 is the model's
                        root, inside its body (about the hips), NOT its feet; past a model's last bone:
                        its last). bone=random as a sprite (not with at=centre)
        bone=ground     on the floor under the actor: the actor's place now (it follows the actor when
                        a script moves it, as when it steps forward), at the floor's height (y 0, where
                        the game draws every shadow). Use it for anything that stands on the floor.
                        Offsets apply on top (y=-300: 300 above the floor). Works with at=caster,
                        at=target, at=centre (the floor in the middle of the targets) and each= as any
                        bone.
        x=N y=N z=N     moved from the bone in the battle's world units (not the screen's plane):
                        along the world's X, Y and Z axes, whichever way the target faces. y negative is
                        UP (y=-600: 600 above the bone). -8192 to 8192. A character is about 900 tall.
        turn=X,Y,Z      degrees about the world's X axis, Y (the vertical) and Z, -36000 to 36000
                        each. Any of the three may be FROM>TO by itself: turn=0,0>720,0 turns it twice
                        about the vertical over the line's frames; turn=0,0,0>360,180,90 is the same as
                        turn=0>360,0>180,0>90. A positive turn about Y looked clockwise in the game
                        (stage 3a's test); it turns the same way as a limit prop's prop_turn.
        scale=P         size in percent, 0 to 700, the same on all three axes (100: as the file has it);
        scale=X,Y,Z     one per axis (scale=300,150,300: wide and short). FROM>TO as for turn:
                        scale=200>700, scale=100,50,100>200,50,200, or scale=100,50>150,100 (Y alone).
                        The model is sized first, then turned, then moved.
        fade=A          0 to 255: 255 the model's own colours (the default), 0 fully the colour= (default
                        black). fade=255>0 over the line: on an additive model a fade-out (it darkens to
                        nothing, which is how an additive effect fades); on a solid model it darkens
                        toward black (or toward the colour), never see-through.
        colour=R,G,B    the colour the model fades toward as fade= goes from 255 to 0, 0 to 255 each
                        (color= also works). Alone (fade 255) it changes nothing. colour=0,0,255
                        fade=255>0: the model turns blue. FROM>TO as for turn (colour=255,0,0>0,0,255).
        uv=U,V          the model's texture moved by U/256 of its width and V/256 of its height, 0 to 255
                        each, wrapping round. uv=0>255,0: the texture slides once round sideways over the
                        line's frames. A polygon whose texture spans the wrap stretches across it, so a
                        scrolled model is best made of cells that scroll by whole cells.
        palette=N       the palette row of the model's first texture (TEX[0] of its RSD), 0 to 255 and
                        below that .TEX's palette count (checked when the effect is cast; past it, not
                        played). palette=A>B steps in whole rows. When one line of a file gives
                        palette=, every line of that file draws a row (row 0 when it gives none), since
                        the game keeps the row on the texture. Only for a model with one texture (an RSD
                        with NTEX=1): a model with more, or with none, is not played (its spells play their
                        base effect; the log says why).
        face=camera     the model's axes are the screen's (x right, y down, z away from the camera) at
                        its place: it always shows the same side to the camera, whichever way the camera
                        turns. Then x= and y= move it on the screen's plane, z= along the line of sight
                        (negative: toward the camera), and turn=X,Y,Z turns it about the screen's axes
                        (turn=0,0,0>0,0,360: once round in the screen's plane). face=world: the default.
                        With at=screen face=camera is implied (it may be given; face=world is refused).
        face=yaw        the model stays upright in the world and turns about the vertical to face the
                        camera (a cylindrical billboard: a tree, a pillar of light, a standing wave). Its
                        axes: x the screen's right made level, y the world's vertical (down, as y always
                        is), z the line of sight made level (away from the camera). With a level camera
                        it is face=camera; with a camera looking down it is seen tilted by that pitch
                        only. x=, y= and z= move it along those axes (y the vertical), turn=X,Y,Z turns it
                        about them (turn=0,0>360,0 spins it about the vertical). It works with at=target,
                        caster, centre and arena, bone= and each= as without it. Not with at=screen
                        (refused: a screen model's axes are the screen's). The last face= of a line counts.
                        (A camera looking within about 14 degrees of straight down takes the screen's
                        right for x instead.)
        face=path       at=path only: the model lies along the path. Its top (-y) points to the target,
                        its bottom back to the caster, and it is rolled about that line so that its front
                        is turned to the camera: a trail picture drawn for face=camera with its head at
                        the top flies head first, whichever way the throw goes. x=, y= and z= stay as with
                        face=camera (the screen's plane and the line of sight); turn= and scale= are about
                        the model's own axes first (turn=0,0,180: tail first). Caster and target the same
                        place: as face=camera.
        shape=N         a model with a morph file (morph= on its file line): its vertex set N, 0 and up
                        (below the file's set count). shape=A>B: from set A at FIRST to set B at LAST in
                        whole sets, as a sprite's page=A>B (the last set shows on the last frame;
                        shape=59>0 backwards). Without shape= a line of a morph file draws set 0.
        tween=smooth    with shape=A>B: blended between neighbouring sets instead of stepping, in 256ths
                        of a step (10 sets over 60 frames, smoothly). tween=step: the default.
        tween=follow    whole sets, one a frame, as tween=step; but where the driver draws 30 or 60 pictures
                        a second (FFNx's battle fps; a script frame is a 15th), the pictures between two
                        frames show the vertices on their way from the one frame's set to the next's. For a
                        body moving with one set for each frame (shape=0>59 over 60 frames), which otherwise
                        moves in 15 steps a second. Give it on every line of the movement: it also goes on
                        from a line into the one that takes over from it on the next frame (the same file, at
                        nearly the same place), where BOTH have it; anywhere else the new set shows at once.
                        At 15 fps, or with effect_follow = off in [Spells], the same as tween=step. The last
                        tween= of a line counts.
        clip= keys= speed= play= mix=   a model with a skeleton file (skin= on its file line): which
                        movement, which part of it and how. See "Skeleton files" below.
        zoom=fixed      at=screen only: as a sprite's zoom=fixed (the model keeps the size it has at H
                        512 whatever H a camera plays; its depth unchanged). Keep such a model's scale=
                        at 150 or below if it must stay whole down to H 128 (x 4): the matrix holds at
                        most 800 % (32767 / 4096) once stretched; past it the model is drawn smaller.
        each=K          targets in turn, as for a sprite. Not with at=caster, at=centre, at=screen or
                        at=arena.
      x, y, z, fade, colour, uv and palette may be FROM>TO too. A model has no page=, rot=, depth=
      (refused; shape= is a model's page). The colour mixing and fading above is FFNx's (the user's driver); the stock driver
      uses other routines for them: not checked.
      The game's own effect models are often tiny in their files and enlarged when the game loads them
      (Blizzaga's spike BRIZAG_1 stands 106 units tall in its file and is loaded 25 times larger): a
      script draws a model at its file's size, so such a model needs a large scale.

  Morph files: a model that changes its shape
      A model whose vertices move from frame to frame (a ribbon growing, a beam stretching, a cloud
      billowing) keeps its polygons, colours and texture and takes its vertex POSITIONS from a morph
      file, one set of them a frame:
          file 0 = RIBBON.RSD blend=add morph=RIBBON.MRF
          0-59 model 0 at=target bone=ground shape=0>59
      draws set 0 at frame 0, set 1 at frame 1, ... set 59 at frame 59.
        NAME.MRF        in SpellExtConfig\effects, beside the scripts (the DLL reads it itself, at
                        "Re-init .ini files" only its size and header, its sets when the effect plays;
                        the game never asks for it, so it is never looked for in the magic folder or
                        magic.lgp). Several file lines and scripts may name one: it is in memory once.
        its bytes       (little-endian) "SXMORPH1", then 32 (the header's size), V (the vertices of a
                        set, 1 to 32768: the .P's own count), S (the sets, 1 to 600), and three 0s; then
                        S sets of V vertices, each three 32-bit floats x, y, z in the .P's own units and
                        axes, in the .P's vertex order (group by group, as its vertex block). Exactly
                        32 + S x V x 12 bytes. Every value finite and below 2097152 either way.
                        (A 60-set ribbon of 400 vertices: 288,032 bytes.)
        the .P          an ordinary model. Its own vertices are not drawn while a morph line draws it:
                        make them set 0. Give its box block room for every set.
      One set a frame for each FILE. A file is one model in the engine, so every copy of it drawn in a
      frame shows that frame's set: several targets are fine (each gets the same set). Two lines of one
      morph file that would ask for different sets on one frame refuse the script, and so does each=
      with a changing shape= (the targets would ask for different sets): for copies at different sets,
      give each its own file line naming the same RSD and morph= (file 3 and file 4 both
      RIBBON.RSD morph=RIBBON.MRF). An each=K line is taken as on to LAST + 9 K for that test. A line
      of a morph file without shape= asks for set 0.
      So too for tween=follow: two lines that draw one morph file on the same frame both have it, or
      neither; else the script is refused.
      The sets are written into the model's own vertices each frame it is drawn, through the game's own
      vertex lock (the routine its fades use); under FFNx they reach the screen the same frame. Cost:
      12 bytes a vertex a frame for each morph file drawn.

      How much of them is in memory: effect_pose_memory, in FF7_SpellExt_Game.ini
          effect_pose_memory = 64      ; megabytes, 16 to 512; 64 without a line
      Morph files are large (a summon of FF8 has about 12 MB). A file is read when its effect is about to
      play, before its first frame, and stays for the next cast of that battle; at the battle's end all
      are freed. The key is the most that is in memory AT ONCE, not a limit for all the files you have.
      When a new effect needs room, the files that were not used for the longest time go first; never
      those of an effect or a loop (loop=, arena_effect) that still plays.
      What does not fit beside them is not drawn: those models are missing, the rest of the effect plays
      with its hits and its end, and the log says which and why. Then raise the key; the log's line at the
      end of a battle says the most it had. A file counts in whole steps of 64 KB. 512 is the end because
      the game is a 32-bit program: it had about 1500 MB free in a battle, and needs some of that itself.
      A value that is not a whole number from 16 to 512 is named in the log, and 64 is used. The key is
      read when the game starts and at "Re-init .ini files".
      A file changed or removed while the game runs is noticed when it is read (another size, other
      counts, a value that is no number): it is not drawn, with a line. After changing one, use Re-init.
      With effect_warm on, the thread that reads the custom spells' files ahead reads these ahead too.

  Skeleton files: a model with bones and movements
      A creature or a figure that moves takes much less memory as a mesh with bones than as a morph file
      (about 200 KB instead of 5 MB), every copy of it can stand in its own pose, and it moves smoothly at
      30 and 60 pictures a second without a word for it.
          file 0 = GLIDER.RSD blend=solid skin=GLIDER.SKN
          0-35  model 0 at=target each=4 clip=hover play=loop
          36-51 model 0 at=target each=4 clip=strike mix=4
      The two lines: every target gets a glider, each 4 frames later than the one before, with beating
      wings; then it strikes, and takes 4 frames to come out of the wing beat.
        NAME.SKN        in SpellExtConfig\effects, beside the scripts: the skeleton, each vertex's bones
                        (up to four, with weights) and the clips, one for each movement. It belongs to one
                        .P. Make both with the Blender add-on ff7_fx_skin (File > Export).
        clip=NAME       the clip. Without it: the file's first. Capital letters do not count.
        keys=A>B        from key A at FIRST to key B at LAST (0 is the first key; keys=20>0 backwards).
                        A clip has 15 keys a second, or what was chosen when it was made. Fewer keys than
                        frames play it slowly, not jerkily. keys=A: that pose, held.
        speed=P         plays at P percent of the clip's own speed (10-1000) from A toward B and then holds
                        B. Without keys=: the whole clip. A line with neither: speed=100.
        play=loop       after the last key (B) comes the first (A) again, blended across. It plays at
                        speed=, or 100 without. Leave a last key that is the same as the first out of the
                        clip (the Blender add-on does when the action is Cyclic). play=once: the default.
        mix=N           the first N frames of the line (1-60, no more than it lasts) blend over from the
                        line it goes on from: the one of the same file that ends on the frame before, at
                        nearly the same place. That one's clip plays on meanwhile (with keys=A>B it holds B).
                        Without mix= the change takes one frame. mix=0: a cut.
      Pictures between two frames (30 and 60 a second): the pose moves on by itself, as the place does.
      Where the place cuts, the pose cuts: when the model turns by more than a quarter between two lines,
      or the next line stands somewhere else. mix=N of 1 or more on the new line blends the pose even over
      such a turn. At 15 pictures a second, or with effect_follow = off, it goes in steps.
      A loop's end and start are such a change too (loop=, arena_effect): lines at both of the same file
      and place join.
      All else of a model line works as for any model: at=, bone=, x=, turn=, scale=, fade=, colour=, uv=,
      palette=, face=, each=. Copies of one file may show different clips and keys at once.
      shape= and tween= are for morph= only, the five words above for skin= only; the other way round the
      script is refused.
      Light: a model with a skeleton is not lit; its light and shade are its vertex colours (paint).
      Front and back: a material shows its front only, or both sides (in Blender: Backface Culling on or
      off). Every group of the .P must say which (its state's feature 4000); the add-on does.
      Something held in a hand belongs into the mesh, on the hand's bone. Something apart that goes with a
      bone needs x= y= z= lines (skn.py track writes them).
      Memory: as morph files, under effect_pose_memory: read at the cast, freed after the battle.
        its bytes       (little-endian, all parts one after another without gaps)
          header 64     "SXSKIN01", then dwords 64, V (vertices, the .P's count), B (bones), C (clips),
                        0, the file's size; the rest 0
          B bones, 80 each   name (16 bytes, filled with 0), the parent's number (16 bits; -1: none; it
                        comes before its children), 2 bytes 0, the inverse of its matrix at rest (3 rows
                        of 4 floats), its place against its parent at rest (3 floats)
          C clips, 48 each   name (16), dwords keys, keys a second, P, S, where its data starts; the rest 0
          V vertices, 20 each   place at rest (3 floats, as in the .P), 4 bone numbers, 4 weights (bytes,
                        the largest first, 255 together)
          each clip's data   P bone numbers (bones with places of their own), S bone numbers (with sizes of
                        their own), 0 up to the next 4 bytes; then for each key: B turns (quaternions w x y
                        z, 16 bits each, 32767 = 1), P places and S sizes (3 floats each)
        A bone's matrix is its parent's times (place, turn, size); a size also acts on its children.
  FRAME move hold
      (an effect that carries a move) the cast waits before FRAME while the move it carries walks;
      it ends at the arrival, when no move walks, or at its own cap (the move's time + 3 s). One
      a script. See FF7_SpellExt_Enemies_README.txt, "One battle in phases".

  FRAME move name=NAME
      (any effect) at FRAME the cast ASKS for [move NAME] of the battle's scene: after the action,
      the "after attack" wave whose move is NAME comes. It moves nothing itself. One a script, not
      together with move hold. (Read from the code; not yet seen in the game.)

  FRAME parts look=N [who=caster or targets or all]
      (enemies with a parts.ini in their model folder: the Enemies readme) at FRAME they take look N
      (0 to 15) of that file: parts of their model come or go. Without who=, the caster. It stays so
      until another line or their AI changes it, or the battle ends. One frame, not a range; as many
      lines in a script as you like; not in a loop part. (Tested outside the game only.)

  FRAME map name=NAME [out=SECONDS] [in=SECONDS] [effects=stay or fade] [start=EFFECT,EFFECT]
      (any effect, any battle) at FRAME the cast ASKS for another battle map. The change comes after the
      action: the map alone fades to black, the next one is put in, and it fades in; fighters and menus
      stay as they are, and the next action waits until it is over.
        name=           looked up in this order (capitals do not matter):
                        start           the map the battle began on, a stage folder too
                        a [map NAME]    of the battle's scene file (the Enemies readme)
                        0 to 89         the game's own map; not 1, 18, 37, 57, 58, 68, 69, 71 and 78
                                        (moving pieces, or rules of their own)
                        FOLDER          SpellExtConfig\stages\FOLDER, or FOLDER:SECTION for a folder in it
                                        (1 to 15 letters, digits, _ or - each)
        out= in=        0.1 to 5 seconds each; else the [map NAME]'s fade_out and fade_in; else 0.5.
        effects=        the looping effects that run (a battle's own and those of spells) in this change:
                        stay            all of them go on over the new map
                        fade            all of them fade out with the old map and are gone when it is black
                        Without it each does what its own loop_map says (part 6); without that it stays.
        start=          the looping effects the new map brings: 1 to 8 numbers of [effect N] sections, each
                        once, with commas between (start=0x5c1,0x5c2), or none. They come up from black with
                        the new map. Without it: the [map NAME]'s arena_effect (the Enemies readme). start=
                        counts before that list, for any name, start and a number too.
      One a script; not together with move hold. As many different maps in one battle as you like, in
      any order. A map that is not found or damaged, or a folder with a file that could not be opened
      even once: the one shown stays (the log says why). If two
      are asked for in one action, the later stands, with its own effects= and start=.
      Looping effects over a change. One that stays goes on where it is, and the fade does not darken it. One
      that fades gets darker in step with the map, whatever its blend, and ends in the black picture; it does
      not come back by itself, not with map name=start either: name it in start= or in the [map NAME]'s
      arena_effect, or cast it again. One that is named and stays goes on untouched, never twice; a spell's
      stays the spell's then, with its own loop_ends and loop_for. One that is named and fades comes back
      with the new map. New ones begin at their loop's first frame, without cast
      and without loop_intro, and are the battle's own from then on (8 at most; one that does not fit or
      cannot be loaded is left out with a line in the log; for one that is not there, one line a battle).
      Their files are loaded in the black picture.
      A change that is refused (the map is shown already, or is not there) or given up ends and starts
      nothing. Example: the planets go, another set comes with the terrace:
          20 map name=terrace out=1 in=1 effects=fade start=0x5c1
      Fighters' places, cameras, waves and the far plane are the battle's and do not change with the map:
      every map needs its floor at height 0 where they stand.
      A battle that begins on one of the nine refused maps cannot change.
      At most 256 different names in all effect scripts together; a script with one more is refused.
      The Effect Editor does not know this line yet: do not save such a script with it.
      (Folders: tested with the game's own code outside the game; not yet seen in the game.)

  FRAME hit [each=K]
      Shows the cast's result on every target (the damage number and the target's reaction). Each
      target is hit EXACTLY ONCE: by the first hit line that reaches it. A target not hit when the
      effect ends (its length, or the effect cut short) is hit then. each=K: the first target at FRAME,
      the next at FRAME + K, ... Without a frame: a third of the way in. A script with no hit line hits
      every target a third of the way in.

  FRAME hit next [sound=ID|HANDLE]
      For a spell of several hits on enemies picked at random (additional effect 0, as the game's Comet2): shows the
      cast's NEXT result, on whichever target it struck, with its own number, reaction and barrier flash. A plain
      `hit` shows a target's first result only. One line, one result, in the battle's order:
          99  hit next
          145 hit next sound=54
      The number appears the frame after. sound=: a game sound (1 to 751) or a [sound N] handle, by that target; no
      result, no sound. More lines than results: the rest do nothing. Results left when the effect ends are shown
      then: a target's earlier ones as numbers, its last with its reaction. An enemy that dies falls at its last
      result; until then it flinches. If the game's lists are full a line waits a frame.
      The damage is worked out by the spell, before the effect starts: these lines only show it.
      Not in a script with a plain `hit`, and no each=. In a limit (spell_effects) it is a plain hit.

  FRAME hit round [sound=ID|HANDLE]
      For a spell, or an enemy's attack, of several hits with hits_on_every_target = yes: shows one whole round of hits, the NEXT result of
      EVERY target at once, each with its own number, reaction and barrier flash. One line for each hit of the spell,
      whatever the number of enemies:
          317 hit round sound=54
          336 hit round sound=54
          352 hit round
      The numbers appear the frame after. sound= as for hit next, once a line, from the middle of the targets struck.
      A miss or an immune enemy has its result in the round like the others. An enemy that died at an earlier hit goes
      on flinching and falls at its last result. More lines than hits: the rest do nothing. Hits left when the effect
      ends are shown then: a target's earlier ones as numbers, its last with its reaction.
      Leave 14 frames between two rounds: a number stays for 13, and a nearer one is drawn over it. If the game's
      lists are full a part of the round waits a frame.
      Without hits_on_every_target the hits are at random targets: a round is then one more for each target that has
      one left.
      Not in a script with `hit` or `hit next`, no each=, and no land= or result= (these need hit next). In a limit
      (spell_effects) it is a plain hit.

  land=N,X,Z    (a key of `model` and `sprite` lines with at=arena, in a script with `hit next`)
      Moves the line across the arena so that the point X,Z comes down on the target of result N (1 to 255: the Nth
      `hit next`). Give every line of one falling thing the same land=, X,Z where it lands: rock, blast and ring move
      as one. Also the hidden lines that keep its place in the list (fade=0, an empty model):
          97-98  model 4 at=arena x=148>165 y=-1294>-527 z=412>458 land=1,182,506
          99-105 model 6 at=arena x=182 y=239 z=506 scale=25>81 land=1,182,506
      The target's place is taken as the effect starts. No result N: the line stays where it is. Not in a loop part.
      FF8 Meteor (F8METEOR, F8METEOR_ALL) is made this way.

  FRAME sound ID [pan=targets|caster] [kind=0x20] [each=K]
  FRAME sound HANDLE [pan=targets|caster] [each=K]
      Plays sound effect ID (1 to 751, the game's numbering; Fire's is 9). pan: from where it seems to
      come, the targets' centre (the default) or the caster. kind: 0x20 (the default, an effect's plain
      sound) or 0x28-0x2b (four channels; a sound on a channel stops the last one there), as the game's
      own effects call it. each=K with pan=targets: one sound on each target in turn. Without a frame:
      frame 0.
      HANDLE is a sound of your own, a [sound N] section of the effects file (section 5), by its number
      or its name: `6 sound 56780 pan=targets` or `6 sound ff8_fire_0 pan=targets`. It plays on the
      handle's own channel, so kind= is refused on it. A number above 751 that is no usable handle, or a
      name no usable handle has, refuses the script like any bad line.

  FIRST-LAST stage hide=all|far|none
  FIRST-LAST stage dark=A>B [colour=R,G,B]
      The battle's stage (the arena: its floor, walls and sky), while the line is on. It belongs to the
      cast, not to a target: once a frame whatever the targets, so no at=, bone= or each= (refused).
        hide=all        the stage is not drawn at all: the actors and the effect's own sprites and models
                        show against the empty background (black), as the game's Shadow Flare, Omnislash
                        or Super Nova do it
        hide=far        only the stage's far layer (its sky or distant parts) is not drawn, as Typhoon
                        does it. On a few stages (the game's stage kind 2) it hides nothing.
        hide=none       the stage drawn as the game has it (to end an earlier line's hide early)
        dark=A>B        how far the stage goes toward the colour: 0 the stage as it is, 4096 the flat
                        colour, A at the line's first frame to B at its last (dark=0>4096 darkens it,
                        dark=4096 holds it). colour=R,G,B (0-255 each, may be FROM>TO too): the colour,
                        default 0,0,0 (black). colour= needs dark=.
      hide= and dark= may be on one line. Several stage lines may be on at a frame: the LAST one in the
      script with hide= decides the hide, the last one with dark= the darkness. When no line asks, the
      stage is the game's own. When the effect ends (any way: its length, cut short, a newer cast) the
      stage is put back as the game had it; what the game itself changed meanwhile is left as the game
      wrote it. The change shows one frame after the line's frame (the stage is drawn before the effect).
      Without a frame: the whole effect.
      Under FFNx the darkening goes through FFNx's lighting (enable_lighting): to be compared in the game
      with the game's own Shadow Flare.

  FIRST-LAST fill colour=R,G,B [blend=add]
  FIRST-LAST fill alpha=A
  FIRST-LAST fill blend=alpha [colour=R,G,B] [alpha=A]
  FIRST-LAST fill blend=subtract colour=R,G,B
  FIRST-LAST flash colour=R,G,B [in=N] [out=M]
  FIRST-LAST fill layer=back colour=R,G,B
      A flat colour over the whole screen, in front of everything, each frame the line is on: the game's
      own full-screen quad (the one its white-outs and its boss deaths use). Like a stage line it belongs to
      the cast: drawn once whatever the targets, so no at=, bone= or each= (refused).
        colour=R,G,B    0-255 each (color= also works); FROM>TO over the line (colour=255,255,255>0,0,0)
        blend=add       (the default) the colour is ADDED to the picture: 255,255,255 is a white-out,
                        0,0,0 changes nothing. FF8's flashes and additive fills.
        alpha=A         0-255: black laid over the picture, A/255 of it (255: the screen black). Alone it
                        is blend=alpha with colour 0,0,0. FROM>TO allowed (alpha=0>255 fades to black).
        blend=alpha     the colour laid over the picture at alpha= (default 128, half and half: FF8's
                        "average" fills): picture x (1 - A/255) + colour x A/255. Drawn as one quad: the
                        game's darkening quad, given the colour. (blend=average also works.)
        blend=subtract  the colour taken away from the picture (FF8's subtractive fills). The game has no
                        such quad, so it is APPROXIMATED: black laid over at the colour's mean, picture x
                        (1 - mean/255). Exact on white, lighter than FF8's on a dark picture.
      alpha= goes only with blend=alpha (or alone). A fill shows on the same frame as its line.
      flash is FF8's screen flash: the colour rises from nothing over the first in= frames, holds, and falls
      over the last out= frames, frame for frame as FF8's own flash task does it (its first frame is dark
      when in= is given; in=0 out=0, the default, holds the colour throughout). FF8's flash (attack, hold,
      decay, grey) is `flash colour=grey,grey,grey in=attack out=decay` over attack+hold+decay frames.
      in= + out= may not be more than the line's frames. Several fill and flash lines may be on at a frame:
      they are all drawn, up to 16 a frame (the first 16 in the script's order). The game draws every
      ADDED colour of a frame (blend=add, flash) first and every LAID-OVER one (alpha=, blend=alpha,
      blend=subtract) after it, whatever their order in the script: a blend=alpha fill on the same frame
      as a flash covers the flash too. Without a frame: the whole effect.
      (Read from the game's code: the quad adds its colour; to be confirmed in the game, see the test
      F8ULTIMA_FLASH.)
      layer=back is not in front: an OPAQUE colour BEHIND the actors and the effect, at the far end of the
      view (the game's own Shadow Flare backdrop, 30 flat strips across the battle's view; FFNx widens them
      for a wide screen). Hide the stage with a stage line to see it everywhere: `45-62 stage hide=all` and
      `45-62 fill layer=back colour=120,160,255` stand the actors on a sky-blue picture. With the stage
      shown it is only seen where nothing of the stage is drawn. It takes colour= alone (FROM>TO allowed; no
      alpha= or blend=); of the layer=back lines on at a frame the LAST one in the script is drawn. A flash
      has no layer=.

  FIRST-LAST shake [x=N] [y=N] [z=N] [period=P]
      The whole picture (stage, actors and effect together) jolts while the line is on: N battle units
      (0 to 1024) along the SCREEN's axes, x to the right, y down, z along the line of sight (a jolt in and
      out), whatever way the camera looks. The jolt is +N for the first half of each period and -N for the
      second, counted from the line's first frame: period=2 (the default) is up one frame, down the next;
      period 2 to 60, even. Each of x, y, z may be FROM>TO: y=200>0 over 12 frames is FF8's own dying jolt.
      At least one of x=, y=, z= must be given. Of the shake lines on at a frame the LAST one in the script
      decides. The camera's own shake (the game's) is kept underneath: the line's jolt is added to it.
      When the effect ends (any way) the camera is put back as the game had it; if the game writes its own
      shake meanwhile, the game's is kept and this effect shakes no more (the log says so). The jolt shows
      one frame after the line's frame (the camera is built at the end of the frame). Without a frame: the
      whole effect. Belongs to the cast: no at=, bone= or each=.

  FIRST-LAST actors hide who=caster|allies|bystanders
  FIRST-LAST actors hide who=targets|opponents|others|all      (ending before the first hit)
  FIRST-LAST actors fade=A>B [who=W]
  FIRST-LAST actors tint=R,G,B [amount=A>B] [who=W]
      The battle's actors themselves, while the line is on: hidden, darkened, or turned toward a colour.
      who= names them, always as seen from the caster:
        who=targets     the cast's targets (the default)
        who=caster      the caster
        who=allies      the caster's side, the caster too (the party for a party member, the enemies for an
                        enemy)
        who=opponents   the other side (who=enemies also works: the caster's enemies)
        who=others      everyone but the caster
        who=all         everyone
        who=bystanders  everyone but the caster and the cast's targets, both sides (the rest of the party
                        and the enemies not targeted)
        hide            the actor's body, its weapon and its shadow are not drawn; it still acts, its
                        scripts run and effects still find its bones. hide always names its who= (no
                        default). who=caster, who=allies and who=bystanders: any frames; a target of the
                        cast is never hidden by who=caster or who=allies (a cast on its own party; the log
                        says so once), and bystanders are never targets. FF8's Meteor hides the caster's
                        side this way, Shockwave Pulsar the party and the other enemies (allies +
                        bystanders) while the target stands alone in the void.
                        who=targets, opponents, others or all can name a target: such a line must END
                        BEFORE THE SCRIPT'S FIRST HIT (the earliest hit line's frame, or a third of the
                        length when the script has none): `20 hit` allows `5-19 actors hide who=targets`
                        and refuses `5-20 ...` (the whole script is then not used). So a target is always
                        drawn when it is struck, and its death is seen. An enemy the game is not drawing
                        (dead, removed, not yet appeared) is never hidden. If the game's own death takes
                        a hidden enemy during the cast, its bit 2 is left as it is: a dead enemy is not
                        drawn either way (the log says so).
        fade=A>B        the body darkened toward black: 0 as it is, 4096 black (a silhouette). FF7 does not
                        make a body see-through: 4096 is black, not invisible (as the game's Shadow Flare
                        turns its actors black). A at the line's first frame to B at its last.
        tint=R,G,B      the body turned toward the colour (0-255 each, may be FROM>TO), by amount= (0 to
                        4096, default 4096: fully the colour; FROM>TO allowed): FF8's tinted and flashing
                        actors (tint=255,255,255 amount=4096>2048 is a white flash).
      fade= and tint= are not on one line (with tint=, amount= is how far). hide may share a line with
      either. Several actors lines may be on at a frame: for each actor the LAST one naming it with fade= or
      tint= decides its look; hide is on while any hide line names it. An actor no line names is as the game
      has it. When the effect ends (any way: its length, cut short, a newer cast) every actor is put back
      as the game had it. An actor showing a status's pulsing colour (Poison, Regen and others: the game
      moves its look every frame) is left to the game: fade= and tint= do not change it. If the game changes
      an actor's look meanwhile (a status put on, a death's fade, a summon), the game's is kept and this
      cast leaves that actor's look alone; if the game shows a
      hidden actor again, or takes it out of the picture itself (a summon), it is the game's from then on
      (the log says so). An actor that is removed or replaced during the effect is left alone. The change
      shows one frame after the line's frame. Without a frame: the whole effect. Belongs to the cast: no
      at=, bone= or each=. (Read from the game's code; to be confirmed in the game, see the tests
      F8METEOR_ACTORS and F8THUNDAGA_TINT.)

  FIRST-LAST actors move [who=W] [x=A>B] [y=A>B] [z=A>B]
  FIRST-LAST actors turn [who=W] turn=X,Y,Z
      The actors themselves moved from their own place, or turned from their own turn, while the line is
      on; who= as above (targets by default).
        move            x=, y=, z= are the offset from each actor's own place along the battle's axes, in
                        battle units, -8192 to 8192 (y negative is UP: y=0>-1024 lifts a body about a
                        character's height; the floor is y 0). FROM>TO goes straight from A at the line's
                        first frame to B at its last. An axis not given is 0. The game's own shadow, where
                        it is drawn, stays on the floor (with FFNx's enable_lighting it is not drawn).
        turn            turn=X,Y,Z adds degrees to each actor's own turn about the world's X axis,
                        its Y axis (the vertical: its facing) and the world's Z axis, -36000 to 36000
                        each; any of them FROM>TO (turn=0,0>360,0 is one turn about the vertical), or
                        X,Y,Z>X,Y,Z. The body turns about its own place (the point on the floor it stands
                        on), not about its middle: a half turn about X with no lift swings it below the
                        floor, so a flip goes with a lift (move y=). Read from the game's draw: the facing
                        is applied first, then X and Z about the WORLD's axes (so an X turn tips an actor
                        toward or away from the other side whichever way it faces); a positive X tips the
                        top of the body toward the enemies' side (the battle's -z), a positive Z toward
                        the battle's +x. To be confirmed in the game.
      move and turn may share a line (actors move turn y=0>-800 turn=0>-180,0,0) and a line with hide,
      fade= or tint=. Several lines on at a frame: for each actor the LAST one naming it with move decides
      its offset, and the last one with turn its turn. As hide, a move or turn line that can name a target
      (who=targets, opponents, others, all) must END BEFORE THE SCRIPT'S FIRST HIT (refused otherwise: the
      whole script is not used): a target is back on its own place, in its own turn, when it is struck and
      when it dies. who=caster and who=allies never move a target of the cast (the log says so once);
      who=bystanders never names one. An actor is put back on its place and turn the frame after the last
      line naming it, and at the effect's end whatever the way (its length, cut short, a newer cast); a
      later line takes it again from where it then is. An enemy the game is not drawing (dead, removed, not
      yet appeared) and an actor out of the picture (a summon's) are never moved; one that leaves the
      picture or dies meanwhile is put back at once. If the game moves or turns an actor itself while a
      line holds it (its own script stepping, a mover), that field is the game's for the rest of the cast
      (the log says so, with the offset it held): a game step taken while an actor is moved keeps that
      moment's offset. A target is never moved when the game stores its home place; a caster, ally or
      bystander moved while its own script stores its home would keep the moved place as its home. The
      move shows one frame after the line's frame. Without a frame: the whole effect. Belongs to the
      cast: no at=, bone= or each=. (Read from the game's code; to be confirmed in the game.)

Something thrown: at=path. A sprite or model line with at=path stands on the straight line between two
places of the battle: the caster's bone and the target's. It is worked out in the battle's world, so it aims
from the caster whatever the camera does, from any seat, at any distance, at any size of enemy, and for an
enemy that casts too.
    0-4   model 0 at=caster bone=12                                   ; in the hand
    5-15  model 0 at=path along=0>100 bone=12>1 leave=5 face=camera   ; thrown: hand to body in 11 frames
    15-30 sprite 1 at=target bone=1                                   ; where it lands
        along=N         percent of the way: 0 the caster, 100 the target. along=A>B flies from A at the
                        line's first frame to B at its last, at an even speed. -100 to 200 (under 0:
                        behind the caster; over 100: past the target). Default 0>100. For a trail, give
                        each piece the same line a few percent behind (along=-10>90).
        bone=A>B        the caster's bone place and the target's, 0 to 49 or ground (bone=12>1,
                        bone=ground>ground). One value is used for both. Default 1. Not random.
        to=target       a path to each target of the cast (the default); each=K sends them in turn
        to=centre       ONE path to the middle of the targets, the place at=centre uses (no each=)
        leave=FRAME     the caster's end follows the caster's hand up to this frame, and then stays where
                        it was. Give it the frame the thing leaves the hand: without it the line's start
                        goes on moving with the arm and the flight bends a little. A script frame, 0 to 599
                        (with each=K, K later for each next target). It may be before the line's own first
                        frame.
    x=, y=, depth= (a sprite) and x=, y=, z= (a model) move it from that point, as at a target; give the
    same ones to the lines before and after and nothing jumps: along=100 is exactly the at=target line's
    place (to=centre: the at=centre line's), along=0 the at=caster line's. depth=model goes from the
    caster's height to the target's on the way.
    The target's end follows a target that moves. If an actor dies or is taken away during the effect, its end
    stays where it last was and the line goes on. A target that is the caster itself: the two places are one,
    and so the line stands still there (or goes from one bone to the other).
    Each path counts as one sprite or model a frame for each target (to=centre: one), as any line does.
    Not in a loop part (section 6). A DLL from before at=path refuses the line ("at is target ..."), so it does
    not use the script at all: the spell plays its base effect. Read from the code and tested outside the
    game; not yet seen in the game.

Palettes. A .TEX file may hold several palettes (rows) of the same size: its header says how many (Fire's
FIRE00.TEX holds 4 rows of 16 colours). palette=N picks one per sprite, per frame, and FFNx draws each row
as its own texture, so two sprites of one texture may show two rows in the same frame (read from the game's
and FFNx's code; to be confirmed in the game). Every row a script
names must exist in EVERY texture the sheet draws with (file 0 = A.TIM A.SPT with tex=0,1 and a sheet of two
texture pages: A.TEX and the other file's .TEX). Only the textures the sheet draws with count: its first
pages of tex, so a later file that is not one of its pages (another sheet's texture) is not asked. This is
checked when the effect is cast (the textures must be loaded to be read): a row
past the count, and the effect is not played (its spells play their base effect; the log names the line).
A texture with no palette, or a PNG the DLL turns into a .TEX for the stock driver, has one row (0). With a
texture pack under FFNx, a replaced texture needs one picture per row (FFNx's NAME_00.png, NAME_01.png ...).

Several lines may be on at the same frame: they all draw. A per-frame description (as a program writing
a script from another game's frames would make) is simply one line per sprite per frame:
    12 sprite 0 page=3 scale=120 rot=30 colour=255,200,160
    13 sprite 0 page=4 scale=126 rot=34 colour=250,190,150


2. Limits
---------

    files per effect         32         texture pages per sheet   4
    frames (length)          600 (40 s) timeline lines per script 2048 (1048576 for all scripts together)
    lines in a script file   12000      script file size          512 KB
    sprites drawn per frame  128 (the rest of that frame is not drawn; the log says so once)
    models drawn per frame   256 (the same; counted apart from the sprites)
    turn                     -36000 to 36000 degrees about each axis
    fade                     0-255      uv                        0-255 each (256ths of the texture)
    sound ids                1-751      each=                     0-60 frames
    sound handles            1024       a handle's name           1-23 characters
    [effect] sections        1024 (effect copies and native effects together)
    scale                    0-700 %    rot                       -3600 to 3600 degrees (sprites)
    palette rows             0-255, and below the count in every .TEX the sheet draws with (checked at the cast);
                             a model's: below its first texture's count
    x, y, z, depth           -8192 to 8192
    along                    -100 to 200 %                    leave   0-599 (a frame)
    stage dark               0-4096     stage colour              0-255 each
    fill / flash colour      0-255 each fill alpha                0-255
    fill and flash lines     16 drawn a frame (the rest of that frame is not drawn; the log says so once)
    flash in=, out=          0-599, together no more than the line's frames
    shake x, y, z            0-1024     shake period              2-60, even
    actors fade, amount      0-4096     actors tint               0-255 each
    actors move x, y, z      -8192 to 8192 battle units from the actor's own place
    actors turn              -36000 to 36000 degrees about each axis
    backdrop (layer=back)    one a frame (the last line on)
    morph file (.MRF)        1-600 vertex sets of 1-32768 vertices (the .P's count); 16 MiB a file;
                             1024 names for all the scripts' morph files together; at once in memory:
                             effect_pose_memory (64 MB without a line)
    skeleton file (.SKN)     1-32768 vertices (the .P's count), 1-255 bones, 1-64 clips of 1-2400 keys, 1-60 keys a
                             second; 16 MiB a file; names 1-15 characters. In the 1024 names and the
                             memory of the morph files. 8192 bones in a picture for all copies together
                             (what is over is not drawn, with a line)
    shape                    0-599, below the morph file's set count; one set a frame for each file

The pool of timeline lines grows to what the scripts need, up to 1048576 (the log says its size after each reading:
"native effects: N timeline line(s) read into a pool of M"). If the memory for more is not to be had, the log says so
and a refusal names the size the pool has then: that is the limit for that run.

One native effect plays at a time (a cast's script waits for its effect before the next action; a limit's
second `effect` step ends the first one, whose hits are shown then). An
effect also always ends: at its length, as soon as its files are freed by another effect, or after a
watchdog (450 updates, or four per frame and 60 more for a long one) if the battle's pause flag never
clears.


3. When something is wrong
--------------------------

Every refused line is written to FF7_SpellExt.log with its file and line:
    effect script effects\stage1_demo.txt line 14: scale is in percent, 0 to 700: ...
    native effect 0201: effects\stage1_demo.txt has 1 refused line(s): not used (its spells play effect 00)
A script with any refused line is not used at all; its spells play their base effect. (At most 20 lines
are listed per script.) A file the script names and that is not found (in the mod's magic folder,
SpellExtConfig\files, or the game's magic.lgp) is refused the same way:
    effect script effects\x.txt line 2: the file F8FIRE.TEX is not found (...): native effect 0201 is not used

Notes (the line or key is ignored; the effect still plays):
    alpha=, fade=       reserved on a SPRITE: the engine's sprite call takes its alpha from the texture,
                        not per sprite (on an additive sprite, colour toward 0,0,0 fades it). On a model
                        line fade= works (see `model`).
    fade, camera                             reserved for a later stage (the screen)
    stage lines when the game's stage drawing routine (0042e52e) is not as expected: the log says
        "stage lines: OFF ..." once; the stage lines are not played, the rest of the effect is
    fill and flash lines when the game's full-screen quad (005bd436, 005bd456, 005bd473, 0066c3bf, and the
        setters 00667270, 0066727d, 0066723c) is
        not as expected: "fill lines: OFF ..." once; the fills are not drawn, the rest of the effect is
    fill layer=back lines when the game's backdrop (0057747e, its store at 005775f5, 00667297, 0066c3bf) is
        not as expected: "backdrop lines: OFF ..." once; the backdrop is not drawn, the rest of the effect is
    shake lines when the game's camera build (0041bda4, 0042d971, 00430be6) is not as expected:
        "shake lines: OFF ..." once; the shakes are not played, the rest of the effect is

Refused for now (the whole script is not used, as for any refused line):
    at=point              a fixed place in the arena is at=arena. A sprite or a model is at=target,
                          at=caster, at=centre, at=screen, at=arena or at=path.
    along=, leave=, to=, face=path or bone=A>B without at=path
    hit and hit next in one script; a key other than sound= on hit next; land= without at=arena or hit next
    hit round with hit or hit next in one script; a key other than sound= on hit round; land= or result= with hit round
    at=path with bone=random, or to=centre with each=; z= or zoom=fixed on an at=path line's sprite
    at=arena with bone=, each=, depth= (a sprite) or zoom=fixed
    each= or bone=random with at=centre   one draw for all the targets has no turn and no bone of its own
    at=screen without z=, or with z below 1; with bone=, each=, depth= (a sprite) or face=world (a model);
    z= on a sprite that is not at=screen or at=arena
    zoom=fixed on a line that is not at=screen; zoom= other than camera or fixed
    face=yaw with at=screen
    morph= on a sprite file, or a name that is not NAME.MRF; shape= on a model without morph=; tween=
    without shape=; each= with a changing shape=; two lines of one morph file asking for different sets
    on one frame, or only one of the two with tween=follow:
    effect script effects\x.txt line 14: this line and line 12 draw file 0 with different vertex sets on frame 6: a morph file shows one vertex set a frame for all its lines and copies (...)
    the morph file itself (on the file line): not found, a bad header, a size that does not match its
    counts, past 16 MiB; a shape= at or past its set count; a .P
    whose vertex count is not the morph file's (when the .P can be read at "Re-init .ini files"):
    native effects: morph file effects\RIBBON.MRF (4000 bytes): the morph file's size is not 32 + sets x vertices x 12 bytes (...)
    effect script effects\x.txt line 3: the morph file's size is not 32 + sets x vertices x 12 bytes (...)
    effect script effects\x.txt line 3: the morph file has 400 vertices in a set, but the model's .P has 396: a set holds every vertex of the .P, in the .P's order (file 0)

A sound handle refused in the effects file (section 5), or a script naming one that is not usable:
    effects file line 160: a sound handle's number is 53848 to 58089 (...); the log names the usable runs
    effects file line 163: sound 53848 cannot be used: the dword FFNx reads for it (00f51010) is 00000003, not 0: ... Pick one of 56780-57181, ...
    effect script effects\F8FIRE.txt line 13: sound NAME names a [sound N] handle of the effects file: none usable has this name ...
A handle that cannot be played when the effect reaches it plays nothing, says why once, and the rest of
the effect plays:
    sound handles: not played: the channel player 00745160 starts 55 8b ec 83 ec, not a jump out of the game to code (FFNx's, ...)

Refused when the effect is cast (not played this time; its spells play their base effect):
    native effect 0202: effects\x.txt line 12 asks for palette row 4, but file 0 (NFXPAL00.TIM) has 4 palette row(s) (0-3): not played
    native effect 0203: file 0 (BRIZAG_1.RSD): no model (the .P or a texture the RSD names was not found or not readable): not played
    native effect 0204: effects\x.txt line 20 asks for palette row 1, but the first texture of file 0 (F8RING.RSD) has 1 palette row(s) (0-0): not played
    native effect 0204: file 1 (KAYAKU.RSD): the model has no texture 0 (TEX[0]) on any of its states, so palette= cannot be checked: not played
    native effect 0204: file 0 (BRIZAG_1.RSD): palette= needs a model with one texture (its RSD names more; FFNx would draw the others with TEX[0]'s picture when the row changes): not played
    native effect 04f0: file 0 (SXF1QUAD.RSD): morph file SXF1QUAD.MRF: its .P's vertex count is not the morph file's (6, 8): not played
      (the loaded model checked against its morph file: its .P there, the group counts, no pre-lit screen
      vertices, every group's vertices within the morph file's, and the game's vertex lock giving them)
    native effects: morph files OFF: 00670196 is not as expected (byte 3 is ..., not 83); an effect with a morph file plays its base effect (first: 04f0)
      (once: the game's vertex lock 00670196 / 00670144 is not as the DLL knows it; effects without a morph
      file play as before)

A script may start with a UTF-8 byte-order mark (as some editors save one): it is passed over.

When a script loads, the log says what it plays:
    native effect 0201: plays effects\stage1_demo.txt: 2 file(s), 45 frames, 7 timeline line(s), 0 note(s); the record holds effect 00
and each cast:
    native effect 0201: started for actor 0 (effects\stage1_demo.txt, ...): 45 frames, 7 timeline line(s)
    native effect 0201: first draw at frame 0: 1 sprite(s), the last of line 10 (page 0, colour 2c808080), at (...)
    native effect 0202: first draw at frame 0: 1 sprite(s), the last of line 10 (page 0, palette row 0, colour 2c808080), at (...)
    native effect 0203: file 0 (BRIZAG_1.RSD): model record ..., polygon set ..., 4 group(s), instanced 1, matrix mode 1
    native effect 0203: first model draw at frame 0: 0 sprite(s), 2 model(s), the last model of line 16 at (...), turn (0, 0, 0), scale (300, 300, 300)
    native effect 0205: first model draw at frame 0: ..., the last model of line 12 at (...) on the ground, turn (0, 0, 0), scale (500, 500, 500), fade 255 colour none 000000 uv 0,0 row -1 (context ...)
      (the line is about the last model line drawn in that frame; the longer form when that line uses
      bone=ground or a key of fade, colour, uv, palette, face; face=yaw says "turned to the camera's yaw",
      face=path "turned along the path")
    native effects: morph file effects\SXF1QUAD.MRF: 60 vertex set(s) of 6 vertices (4 KiB)
    native effects: 1 morph file(s) named, 1 sound (4 KiB of vertex sets); each is read when its effect plays, at most 64 MB in memory at once (effect_pose_memory)
      (at the start and at "Re-init .ini files", only when a script names a morph file)
    native effects: skeleton file effects\GLIDER.SKN: 540 vertices, 12 bone(s), 3 clip(s) (15 KiB)
      (at the start and at "Re-init .ini files", for each skeleton file a script names; a file that is
      not right is named with the reason: "bone 12 (wing_l2): its parent 14 does not come before it")
    native effects: skins on (0068d2b8, 0068e1ef, 0068f860 as expected): ...
      (at the first cast with a skeleton file. "skins OFF: 0068e1ef is not as expected": another mod
      changed the game there; an effect with a skeleton file then plays its base effect)
    native effect 0301: file 0 (NAME.RSD): vertex 7 does not lie where the skeleton file NAME.SKN has it at rest: the two files were not made together: not drawn, the rest of the effect plays
    native effect 0301: (note) its poses take 40 MB together, effect_pose_memory is 16: some of its models will not be drawn (raise the key in FF7_SpellExt_Game.ini)
      (the same time: an effect that needs more than the key by itself)
    effect poses: native effect 0301: 14 file(s) read, 12020 KiB in 5.1 ms (0 there already, 0 freed for room); 12416 of 65536 KiB in memory
      (at a cast that had to read some; at most 60 lines a battle)
    effect poses: native effect 0301: 3 of its file(s) do not fit into effect_pose_memory = 16 (effects that run hold 9024 KiB of it): file 4 (NAME.RSD) and the others are not drawn this time, the rest of the effect plays
    effect poses: native effect 0301: effects\NAME.MRF: it is another size than when the scripts were read (...): file 4 (NAME.RSD) is not drawn this time, the rest of the effect plays
      (so too: it cannot be opened, it cannot be read, it is another file than when the scripts were
      read, there is no memory for it, "set 7, vertex 100, value 1 (0 x, 1 y, 2 z) is 7fc00000, not a
      finite number below 2097152": the values are looked at each time a file is read)
    effect poses: the battle had at most 12416 KiB of them in memory (effect_pose_memory = 64: 65536 KiB); 14 file(s) read, 0 freed to make room, 0 left out; all freed now
      (once, at the end of a battle that read any)
    native effects: morph files on (00670196, 00670144 as expected; the driver's vertex arrays (d3d2_flag 1: FFNx)): ...
      (once, at the first cast of an effect with a morph file)
    native effect 04f0: first morph set at frame 0: line 13, file 0 (SXF1QUAD.RSD, SXF1QUAD.MRF): set 0, 6 vertices
      (once a cast, the first set written; when that frame falls between two sets of a tween=smooth line, the
      line ends "set A and N/256 of the way to set A+1")
    native effect 0286: first arena draw at frame 90: line 896 (sprite) at (14, -6575, 61) in the world (caster 0, targets 0010)
      (once a cast, the first at=arena line drawn, at the place the line gives: the same for every caster)
    native effect 0286: first path draw at frame 5: line 20 (model) at (-880, -610, 1650), 0/4096 of the way from caster 0's (-880, -610, 1650) to target 4's (0, -900, -1300)
      (once a cast, the first at=path line drawn, before its x, y, z or depth; 4096 is the whole way)
    native effect 0286: at=path: actor 5 has no battle model: a path from or to it is not drawn (said once)
    native effect 0201: hit queued at frame 14 for targets 0010
    native effect 0278: hit next: 6 result(s); 6 shown by its lines (target@frame 5@99 7@145 4@159 7@170 6@188 5@205), 0 as it ended
      (once a cast with `hit next` lines, when its last result is out)
    native effect 0290: hit round: 30 result(s); 30 shown by its lines (target@frame 4@317 5@317 6@317 7@317 8@317 9@317 4@336 ...), 0 as it ended
      (once a cast with `hit round` lines; the first 24 results are named)
    stage lines: on (0042e52e as expected) (...)          (once, when the first script with stage lines loads)
    stage: darkening starts at native effect 027c's frame 0 (0 toward 0,0,0); the game's own 0, tint 0,0,0
    stage: hidden (07 of 07) at native effect 027c's frame 51
    stage: shown again (00 of 00) at native effect 027c's frame 219
    stage: back to the game's 00 (the effect's length)
    stage: darkening back to the game's 0, tint 0,0,0 (the effect's length)
    stage: the game wrote 08 there at frame 10 (...): left as it is, this effect hides no more
    fill lines: on (005bd436, 005bd456, 005bd473, 0066c3bf, 00667270, 0066727d, 0066723c as expected) (...)
                                                                 (once, at the first script with fills)
    fill: first quad at native effect 027e's frame 0 (line 30): colour 1,1,1 added (005bd436)
      (the first fill of each cast; a laid-over one says "black laid over at alpha 128 (005bd456)" or, for
      blend=alpha, "colour 0,0,128 laid over at alpha 13 (005bd473, set 5)")
    fill: more than 16 fill or flash lines at native effect 027e's frame 3: the rest are not drawn (line 40 first)
    shake lines: on (0041bda4, 0042d971, 00430be6 as expected) (...)            (once, at the first script with shakes)
    shake: starts at native effect 0280's frame 0: 0, 200, 0 on the screen, the camera's offset 3, 198, -35 (the game's 0, 0, 0)
    shake: back to the game's offset 0, 0, 0 (the effect's length)
    shake: the game wrote its own offset 0, 35, 0 at frame 7 (...): this effect shakes no more
    native effect 0201: ended at frame 45 (its length); ...


4. Where the files go
---------------------

A script:    SpellExtConfig\effects\NAME.txt
Its files:   the mod's magic folder (FFNx reads them from there; a PNG may stand in for a .TEX), or
             SpellExtConfig\files (the stock driver), or none at all for the game's own (magic.lgp).
             A .S sheet: header '#', then pages of quads, each quad (x, y, u, v, texture page, palette,
             w, h) in 8-pixel units; one page per picture of an animation.

Examples: effects\stage0_test.txt (one sprite, one hit, one sound) and effects\stage1_demo.txt (several
sprites, pages stepping, colour, scale, turn, targets taken in turn), both with Fire's own files;
effects\stage2a_palette.txt (palette rows), with NFXPAL00.TEX and NFXPAL01.TEX in the mod's magic folder:
Fire's two textures with row 0 made blue and row 1 grey (rows 2 and 3 Fire's own); effects\stage3a_model.txt
(model lines), with the game's own Blizzaga spike from magic.lgp (folder magic/brizag): no file needed;
effects\stage3b_model.txt (bone=ground beside bone 0, fade, colour, uv, face=camera, a solid model), with the
game's own BRIZAG_1, DYNAMITE and Fire files: no file needed; effects\SXF1_MORPH.txt (a quad stretched by its
morph file SXF1QUAD.MRF over 60 frames, then shrunk back with tween=smooth, and a face=yaw plane beside a
face=camera one), with base\magic\SXF1QUAD.RSD/.P and SXF1YAW.RSD/.P.


Files read ahead: effect_warm
-----------------------------

An effect's files are read from the disk when the effect starts, on the game's own thread. On a busy drive
that can take seconds. So a thread of the DLL's own reads the same files beforehand, for nothing but this:
the system then has them in memory, and the game's own load, which is unchanged, is quick.

    ; FF7_SpellExt_Game.ini
    effect_warm = on        ; on (the default: no line needed) or off

  - When a battle starts (after about 3 seconds): the files of the native effects the party can use now.
    First the limits of a member whose gauge is full, then the Magic lists from the top, the commands that
    cast a spell, the summons, then the other limits of the level set. 32 MB at most for one battle.
  - When such a spell is chosen, and when its action (or a limit, or an enemy's attack) is set up: its files
    at once, before what is left of the battle's list. This does not wait for the 3 seconds.

The thread reads one file at a time: a chosen spell's files wait until the file under way is read.

Read ahead: native effects (`play =`), from a mod's folder, SpellExtConfig\files or magic.lgp. Not read
ahead: files inside a mod's .iro, a model's textures that are only in magic.lgp (they are looked for beside
the model), copies of the game's own effects (`file =` renames), sounds. Those load as before; that is not
an error. A file that cannot be read ahead never stops a spell.

"Re-init .ini files" reads the key and looks for the files again. The log, at the start and at Re-init:
    effect_warm = on: the custom spells' files are read ahead by a thread of their own: 3000 file(s) known by their place (12 of them in magic.lgp), 0 not (...)
and one line a battle, once its files are read (written at the next action, battle or Re-init):
    effect_warm: the party's custom effects: 210 file(s) read ahead, 9800 KB, 640 ms (14 effect(s))


Effects and the camera at 30 and 60 fps: effect_follow
------------------------------------------------------

An effect moves 15 times a second. At 30 and 60 fps the pictures in between are worked out from the two steps
around them. With effect_follow on, each of these pictures uses its own camera, so a part that stands on the
ground stays on the ground while the camera moves. Each part is mixed only with the line it goes on from.

    ; FF7_SpellExt_Game.ini
    effect_follow = on      ; on (the default: no line needed) or off (as it was before)

A line goes on from a line that ends one frame before it starts, if both have the same model, each=, face= and
at=, and if place, turn and size are near enough for a movement. If they are not, it is a cut: the new line is
drawn at its own place at once, with nothing in between. bone=random always cuts. Three or more lines right
after each other in the script are taken as one part's track and may move fast. A part thrown along a path
(at=path) goes on into at=target (with to=centre: at=centre) from anywhere on the way, if the step is near
enough for a movement; the target counts as along=100.

For models (native effects). Sprites still move 15 times a second. Nothing changes at 15 fps.
"Re-init .ini files" reads the key. The log, once, at the first custom effect:
    effect follow: on (4 pictures a step; ...): parts are drawn with each picture's own camera
If it says "switched off until the game is closed: ...", FFNx did not behave as expected and effects are drawn
the way they were before.


5. Sound handles: sounds of your own
------------------------------------

A [sound N] section of FF7_SpellExt_Effects.ini gives a script a sound that is not one of the game's 751:

    [sound 56780]
    name = ff8_fire_0         ; optional: letters, digits and _, not starting with a digit, 1-23 characters
    channel = 4             ; optional, 1-4 (default 4): the channel it plays on
    volume = 100            ; reserved for a later stage: a note in the log, ignored

N is the sound's file: <game>\sfx\N.ogg, which in a 7th Heaven mod is base\sfx\N.ogg (restart the game
after adding a NEW file; a changed file is read at its next play). The sound is played by FFNx, so it
needs FFNx with `use_external_sfx = true` in FFNx.toml (7th Heaven's default). Without it a handle plays
nothing (the log says so once) and the rest of the effect plays.

The number. FFNx reads one value of the game's 751-entry sound table for every sound it plays (whether
the sound loops), with no check of the number. For N in 53848-58089 that value lies in the exe's
read-only resources, which never change; the DLL takes a number only where it is 0 (a sound that does not
loop) and where the size before it is at most 0x20000 (so the game's own player could never pass it to its
big-sound routine), and checks both again at each play. 2,767 numbers qualify; the longest runs:
    56780-57181, 54841-55228, 54376-54484, 53900-54005, 57742-57841, 57256-57349
56780-56999 are kept for the FF8 port (ff8_fire_0 56780, ff8_fira_0 56781, ff8_firaga_0 56782); take others
from the other runs. A number outside them is refused, and the log names the runs. Numbers 1-751 are
the game's own: a script plays them by number with no section.

A name must be unique (any case): two handles with one name are both refused, as are two sections with
one number.

The channel. A sound on a channel stops whatever played on that channel before, and is stopped by the
next sound there: the game's own effect sounds use channel 1 (kind 0x20) and a few long ones channels 1-4
(Super Nova: 1 and 2). each=K plays the handle once per target on the same channel, so each new one cuts
the last if it is still playing.

Pan and volume are FFNx's. FFNx centres every external sound while `external_sfx_always_centered = true`
(the DLL passes the pan all the same); the volume is the game's SFX slider (`external_sfx_volume = -1`).
FFNx's sfx\config.toml applies to handles as to the game's sounds, by number: [56780] shuffle = [...],
loop = true, ... (read when the game starts). FFNx also tries battle_char_XX_N.ogg first (XX the caster's
character number in hex), so one handle may sound different per caster for free.
(FFNx names an attacker's external sounds only for actors 4 to 9: enemies 7 to 11 of a
more_enemies = on battle, actors 10 to 14, play the plain sound numbers; see "Beside FFNx" in
FF7_SpellExt_Enemies_README.txt.)

The log, at "Re-init .ini files" and at the start:
    sound handle 56780 = ff8_fire_0: channel 4, file sfx\56780.ogg
    sound handles: 3, 3 usable (...); the channel player 00745160 is now a jump out of the game (FFNx's): handles play
and with each play (up to 40 lines a battle):
    sound handle 56780 = ff8_fire_0: channel 4, pan 64 (00745160 -> ...)


6. An effect that stays: the loop keys
--------------------------------------

A native effect (an [effect N] section with play =) plays its script as a CAST: the script's `length`
frames, which the battle waits for. With a `loop` key the effect goes on after the cast: its frames past
`length` are played again and again, drawing only, until the battle ends (a tornado or a dome that stays
in the arena, say). Every loop key goes in the effect's section of FF7_SpellExt_Effects.ini, so anything
that plays the effect (a spell's animation, a limit's spell_effects) gets the loop.

    [effect 0x2a0]
    play = my_arena                  ; effects\my_arena.txt: length = 40, loop part at frames 40-99
    base = 0x00
    loop = 60-99                     ; FIRST-LAST: the frames played again and again after the cast
    loop_intro = 40-59               ; optional: frames played once, before the loop (it ends at FIRST - 1)
    loop_ends = battle ko            ; optional: what ends it besides the battle's end
    loop_outro = 100-119             ; optional: frames played once when it is ended (from LAST + 1 on)
    loop_hide = summon limit         ; optional: when it draws nothing (default: summon)
    loop_at = actors                 ; optional: where its at=centre lines stand (default: held)

  loop          FIRST-LAST, decimal or 0x hex, 0 <= FIRST < LAST <= 599. FIRST may be below `length` (the cast's
                own frames looped) or at or past it (a loop part only the loop plays). The one key that turns
                the loop on: any other loop key without it refuses the loop.
  loop_intro    I-J: frames played once by the loop, right after the cast and before the loop. J must be
                FIRST - 1 of `loop`, and I at least `length`. Default: none (the loop starts at FIRST).
  loop_ends     Words: battle (always on; may be written), ko, frog, stance. ko and frog end the loop when the CASTER
                is shown KO'd or as a frog. Default: battle.
                stance (tested outside the game only): it ends when the caster leaves the idle movement it had
                when the cast ended. For an enemy whose AI gives it another idle_anim for a while (a charge,
                a guard): it lasts through hits, counters and everybody's turns, and ends when an effect of
                the caster's starts after the AI has set another idle_anim, or at the latest when that action
                is over (or 150 frames later, should there be no such action).
  loop_outro    I-J: frames played once when loop_ends or loop_for ends the loop (it drains, fades, sinks), from
                whatever frame it is at. I must be LAST + 1 of `loop`. Its lines follow the loop part's rules,
                and its sounds play. A model line with tween=follow goes over smoothly from any frame when one
                line draws it through the whole loop. Not played at the battle's end, when the effect is cast
                again, at "Re-init .ini files", or when it goes with a map change. Default: none (it is gone
                at once). Tested outside the game only.
  loop_for      0 to 32767: the most frames the loop plays, counted from the end of the cast (the intro
                counts). 0 = no limit. Default 0.
  loop_hide     Words: summon, limit, or none alone. While a summon (the game's or the DLL's own) or a limit
                is shown the loop draws nothing (its frames go on). Default: summon.
  loop_sound    no or yes. no: the loop's `sound` lines play on the intro and on the loop's first pass only;
                yes: on every pass. Default no. (A loop of the cast's own frames, FIRST below length, had its
                first pass in the cast: with no, its sounds do not play again. A hidden loop plays no sounds.)
  loop_at       Where the loop part's `at=centre` lines stand, taken when the cast ends: held (the cast's
                targets' centre), arena (the arena's origin), or actors (the middle of every actor present).
                Default held. `at=target` lines keep each target's place from the end of the cast (drawn
                whether it lives or not), `at=caster` follows the caster, `at=arena` and `at=screen` are as in
                a cast (loop_at does not move them). With held and no target that had a model at the
                hand-over, its at=centre lines are not drawn (the log says so once).
  loop_x, loop_z  -32767 to 32767: battle units added to loop_at's place (arena or actors). Default 0.
  loop_glide    0 to 600: over this many frames the at=centre place moves smoothly from the held centre to
                loop_at's place. 0: it stands there from the first frame. Default 0.
  loop_wall     R1-R2, 1 <= R1 <= R2 <= 32767: the band of the effect's wall, as floor distances from the
                loop's place (the at=centre place, glide included). Needed by loop_wall_fade and loop_outside.
  loop_wall_fade  0 to 32767 (0 = off): the width D of a fade at both edges of the wall. The loop part is drawn
                at full strength while the camera's eye is more than D inside R1, fades out toward R1, is not
                drawn between R1 and R2, and fades in again between R2 and R2 + D. Default 0.
  loop_outside  show or hide. hide: not drawn while the eye is at or past R2 (outside the wall). Default show.
  loop_map      stay or fade: what the loop does when the battle's map changes (`FRAME map name=`). stay: it
                goes on over the new map. fade: it fades out with the old map, over the same time, and ends.
                The map line's effects= counts before it. Default stay. Any blend: a solid thing darkens to
                black with the map behind it (in front of a fighter it is a dark shape until it is gone).

A key given twice in one section is refused. The numbers may be decimal or 0x hex.

What the loop part may hold. Frames from FIRST (or the intro's) on belong to the loop, and the script's
rules for them are tighter than for a cast:
  - the script must have a `length =` line, the cast's frames;
  - only sprite, model and sound lines (no hit, stage, fill, flash, shake or actors line) touch the loop's or
    the intro's frames, and no each= or at=path line;
  - a line belongs wholly to one part: it may not run across the cast's end, the intro's first frame, or the
    loop's first or last frame, and a line past `length` must lie inside the intro or the loop;
  - a script with no `hit` line is refused when its default hit (at a third of the length) would fall in the
    loop part: give it a hit line in the cast;
  - with loop_wall_fade or loop_outside = hide, every file the loop part draws must be blend=add or quarter
    (a solid or averaged one would darken, not fade).

When a key does not read, the keys do not agree (loop_intro not ending at FIRST - 1, loop_wall_fade or
loop_outside = hide without loop_wall, a value out of its range, a loop key without loop, a loop key in a
section that is not a native effect), or the loop part breaks a rule above, THE LOOP IS OFF: the effect is
still usable and plays as a cast only (frames past `length` are dropped). The log says why, at start-up and
at "Re-init .ini files", for example:
    effects file line 31: loop is FIRST-LAST, the script's frames played again and again after the cast (0 <= FIRST < LAST <= 599): the loop is off (the effect plays as a cast only)
    effects file line 31: loop_wall_fade and loop_outside = hide need loop_wall = R1-R2 (the wall's band): the loop is off (the effect plays as a cast only)
    effect script effects\my_arena.txt line 12: (note) a loop part (loop_intro, loop) draws only: sprite, model and sound lines; ...: the loop is off (the effect plays as a cast only)
(Note, not a refusal: loop_glide, loop_x and loop_z with loop_at = held are not used; the log says so.)
A DLL older than the loop keys refuses such a section whole ("unknown key"): its spells play their base.

How it runs. When the cast ends at its length the effect keeps its files (they are freed at the battle's
end) and hands over to ONE routine of the DLL, which draws every running loop (at most 4 of spells at once, and 8 of a battle's own; it needs
12 free places in the battle's list of 60). The cast ends as always: the battle does not wait for the loop.
A loop ends at the battle's end, at an end loop_ends gives, when loop_for's frames are played, when it
fades out with a map change (loop_map), or at "Re-init .ini files". A second cast of an effect whose loop is running ends that loop when the new cast
starts. Different looping effects run side by side. The log, in the battle:
    native effect 02a0: loop handed over by actor 0's cast (targets 0010, 1 of them held): intro 40-59 once, then 60-99 again and again; at=centre from (...) to (...) over 0 frame(s) (loop_at held); ends: battle; hidden for summons; wall 0-0, fade 0
    native effect 02a0: loop first drawn at frame 40 (0 frame(s) after the hand-over): at=centre at (...), the camera's eye at (...), fade 4096/4096; 2 task(s) in the list of 60
    native effect 02a0: loop ENDING at frame 83: the caster left the stance ...; idle script 0, 7 at the hand-over; now its outro 100-119
    native effect 02a0: loop ENDED: its outro was played (...)
    native effect 02a0: loop hidden at frame 71: a summon is shown
    native effect 02a0: loop ENDED: the battle's end (at frame 83; 640 frame(s) played, 10 pass(es); drawn on ... update(s), hidden on ...)
    native effect 02a0: loop not started: 4 loops run already; the cast played as always
    native effects: loops OFF: ... does not start as expected: no loop task in the list of 60
The last two mean the cast played without a loop (the second: the game's code is not as the DLL expects).
Read from the code; not seen in the game.


Without a cast. A battle can have looping effects from its first picture: `arena_effect = N`, or up to 8 of
them (`arena_effect = N, N`), in a scene file, or a line of [arena_effects] in FF7_SpellExt_Enemies.ini for the game's own battles. It starts at the
loop's first frame, without loop_intro, caster or target. While it runs, a cast of the same effect does not
end it and does not draw it a second time. See FF7_SpellExt_Enemies_README.txt, "An effect that is there
from the start". Read from the code; not seen in the game.


7. A game limit's effect: limit = N
-----------------------------------

An [effect N] section of FF7_SpellExt_Effects.ini can stand for one of the GAME's limit effects, so that a
spell plays it with the game's own routine (a limit names a game limit's effect in spell_effects itself,
with limit N:FRAME, N a limit's number 128-183; it cannot name a limit = section):

    [effect 0x2b0]
    limit = 0x3b                     ; the game's limit effect 0x00-0x4f (its set-up table has 80 entries)
    base = 0x00                      ; optional: the effect the spell's record holds (default 0x00, Cure)

    ; FF7_SpellExt_Spells.ini
    [3040]
    animation = 0x2b0

limit takes one number, 0x00 to 0x4f. The section takes no play =, copy = or file = lines (it is not a copy and
not scripted); `base` is as for a native effect (an effect that loads no files: 0x00-0x04 or 0x19). A number
past 0x4f, two different numbers ("limit is given twice, with two different effects"), or a play =, copy =
or file = line in the section, is refused with its line:
    effects file line 40: limit is a game limit's effect number, 0x00 to 0x4f (the 80 entries of the game's table 008fe860)
    effects file line 40: a game limit's effect (limit =) takes no play =, copy = or file = lines

The effect plays at the spell's effect step in place of the magic effect (a spell cast as magic; cast
through any other command it plays its base). Some limit effects cannot be played
that way, and the spell plays its `base` instead; the log says why (checked at start-up, and again at each
play). The ones the code refuses: 0x02 (its routine reads a byte only a limit's own effect step sets), a
routine another DLL has changed, one that does not load its own files (a limit's own preload does that, a
spell's cannot), and a game whose limit-effect code is not as this DLL expects. The log:
    limit effect 02b0: the game's limit effect 3b (004c4010) at a spell's effect step; the record holds effect 00 (base =)
    effects file line 40: (note) limit effect 02b0: the game's limit effect 02 cannot play now: ...; its spells play effect 00 (base =) while it cannot
The effect's hits and damage are the spell's as always. Read from the code; not seen in the game with every
limit effect (the code knows the bytes of 0x3b by name; any other must pass the checks above).

THE FILES OF skin= AND morph= IN AN OPTION FOLDER
  The files of skin= and morph= are looked for in an active folder of your mod first (effects\NAME.SKN), then in
  SpellExtConfig\effects. Put it beside the .P it was made with (magic\NAME.P in the same folder): it is taken only when
  both have the same number of vertices. A change counts from the next start of the game.
