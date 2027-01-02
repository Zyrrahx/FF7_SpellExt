FF7 SpellExt - spell file reference
===================================

Spells are defined in FF7_SpellExt_Spells.ini, in the SpellExtConfig folder
inside the game folder. The file is read each time the game starts. Problems are reported,
with line numbers, in FF7_SpellExt.log; a bad line is skipped and the rest
of the file still loads.

Layout
------
  [3000]                     attack ID in brackets: 3000 to 65534, unique
  key = value                one per line, in any order

- The Magic list is in three groups (restore, attack, indirect), in the order
  chosen under Config > Magic order. A new spell is listed after the game's
  original spells of its own group (see `order`). Spells that one materia
  teaches together stand in a row of their own, the others in the order they
  are written here. See "Rows of the Magic list" below.
- Numbers are decimal, or hexadecimal with 0x.
- A comment starts with ; or # at the start of a line or after a space, so
  do not put " ;" or " #" inside a name or description.
- Lists take names and numbers separated by spaces or commas.

Basics
------
  name         shown in menus and the cast banner, up to 31 characters
               (about 12 fit a column of the Magic list)
  banner       other words for the cast banner only, up to 31 characters:
               a summon listed as "Storm" can announce "Fury of the Sky".
               Menus keep `name`. Without it the banner shows `name`. Not a
               key of a limit.
  description  help line, up to 95 characters
  base         kernel attack ID (0 to 0x7f) to copy; anything not set by
               another key comes from it. Needed unless `bytes` is given.
  materia      who gets the spell:
                 any            every character
                 none           nobody (the default)
                 ID or ID:level up to four materia IDs; level 1-20, default 1
               Example: materia = 0x34:2 0x32
  master       yes (the default) or no. yes: Master Magic (0x49) gives the
               spell too, Master Summon (0x5a) for a summon, as soon as the
               materia line names some magic or summon materia that can give
               it. See "Master Magic and Master Summon" below.
  family       a name of 1 to 23 characters, or none. Only needed where the
               rows of the Magic list should be others than the materia make
               them. See "Rows of the Magic list" below. Not a key of a limit.

Rows of the Magic list
----------------------
The game gives Fire, Fire2 and Fire3 a row, each in a column of its own. New
spells get the same, without any key:
- Two or more new spells of the same group (see `order`) that one materia
  teaches are a family. A family begins at the start of a row, in the order
  of the levels that teach the spells (the same level: file order), and
  nothing else stands in its rows. More than three go on in the next row. It
  makes no difference whether the link is written here (materia = 125:1) or
  in the materia file (spells = 3380:1).
- Each spell keeps its column. One the character has not learned leaves its
  place blank, as with the game's own; a row without a learned spell is not
  shown.
- After the families of the group come its other new spells, three to a row,
  in file order. The families stand in file order of their first spell.
- Two materia teach the same spell: it belongs to the first one in its
  materia line that teaches another spell of its group too (what the materia
  file adds comes after the line's own). If that leaves it without company,
  the next one counts. The rows are the same for every character, whichever
  materia taught him the spell, and with Master Magic.
- Master Magic itself, materia = any and a level its materia never reaches
  make no family. Summons and list commands keep their own order.
- family = NAME puts all spells of the group with that name together,
  whatever teaches them, in file order. family = none lets a spell stand
  with the others. Either goes before what the materia say. Capital and
  small letters are the same; a name that only one spell has does nothing.
    [3085]
    family = none            ; not in a row with what its materia also has
- FF7_SpellExt.log has one line with all families, "magic list: ...".

Support materia
---------------
Nothing is set in this file for support materia; they follow the links the
player makes, as for the original spells.
- All, Quadra Magic, MP Turbo, MP Absorb, HP Absorb, Added Cut, Steal as
  well: apply to every spell the linked materia has taught, new or original.
- Magic Counter, Sneak Attack, Final Attack: cast the last learned spell in
  the linked materia's ability list, as the Materia menu shows it. Spells
  are listed by the level that teaches them, originals before new ones, new
  ones in file order.

Master Magic and Master Summon
------------------------------
- Master Magic gives every spell of this file that some magic (or summon)
  materia can give, at whatever level. Master Summon does the same for the
  summons (list = summon), and gives them without a limit of uses, as the
  game's own, whatever else the character wears.
- Not given: a spell no materia gives (materia = none, or only a level its
  materia never reaches), and one whose line has `master = no`. materia = any
  stays what it is: everybody has the spell anyway.
- A master written in the materia line itself (0x49 or 0x5a) counts in any
  case, also with master = no.
- They stand behind the game's own: summons in file order, spells as in
  "Rows of the Magic list" above. Support materia linked to
  a master reach them as they reach the game's own: All, Quadra Magic, MP
  Turbo, MP Absorb, HP Absorb, Added Cut, Steal as well. Counter, Magic
  Counter, Sneak Attack and Final Attack linked to a master choose at random
  among the game's and these.

W-Magic and W-Summon
--------------------
Both cast the spells and summons of this file as Magic and Summon do, first
or second pick, together with the game's own: each pays its own MP, each
summon spends one of its own uses, and Mime repeats both for nothing.

Record fields (offset in the 28-byte attack record)
---------------------------------------------------
  accuracy             0x00  attack %
  impact_effect        0x01  impact effect ID
  hurt_action          0x02  target hurt action
  mp                   0x04  MP cost, 0-999. (The game keeps a cost in one
                             byte; above 255 the DLL supplies the real cost
                             for the charge, the can-afford check and the
                             number shown. MP Turbo raises it as usual, to
                             999 at most.)
  impact_sound         0x06  impact sound (2 bytes)
  camera_single        0x08  camera movement, single target (2 bytes)
  camera_multi         0x0a  camera movement, multiple targets (2 bytes)
  target               0x0c  targeting flags (list, see below)
  animation            0x0d  attack effect: the kernel spell whose animation plays
  list                 -     magic (the default) or summon. A summon sits in
                             the Summon list instead of the Magic list and
                             has a limited number of uses per battle: one
                             for each level of the materia that grants it.
                             It is shown as a summon: the summon chime, the
                             caster's summoning glow, the party fading out
                             and coming back afterwards. The effect itself
                             is still the one named by animation. Grant it
                             from a materia of kind summon.
                             The Summon list holds up to 128 summons for each
                             character, the game's sixteen included. The
                             game's keep their rows. New ones take the rows
                             the character leaves blank among the first
                             sixteen, then the rows below, in file order. A
                             list with more than 16 scrolls on, in battle and
                             in the menus. A file can hold 224 summons; any
                             after that are left out, and the log says so.
                               list = summon
  order                -     which group of the Magic list the spell sits in,
                             for the Config menu's Magic order setting:
                             restore, attack or indirect. The spell is listed
                             after the game's own spells of that group, see
                             "Rows of the Magic list" above. Left out (or
                             auto): restore if it is restorative or takes
                             statuses away, attack if it does damage,
                             indirect otherwise.
                               order = attack
  fixed_damage         -     every hit of the spell does exactly this much HP
                             damage, 1 to 9999999, whatever the formula,
                             strength, defence and elements would have made
                             it. Still held to the damage limit (see
                             FF7_SpellExt_Game.ini), and a target that
                             absorbs the element is healed by it. none or
                             left out: the normal calculation.
  battle_mp            -     MP given at each landed hit of the spell, on
                             top of what its formula does, 0 to 9999 (0 or
                             left out: none):
                               base      = 0x01      ; Cure2
                               battle_mp = 50        ; and 50 MP
                             The MP goes to the target the hit lands on and
                             shows at the end of the hit as a second
                             number, the way the game shows MP Absorb; it
                             is held to the target's max MP. When the hit
                             hurts (a damage spell, or healing on a target
                             it harms) the MP is taken instead. A hit that
                             only changes statuses gives it, when the
                             status takes (one that does not is a miss).
                             Nothing on a miss or on a target the hit KOs.
                             A hit that Reflect bounces gives nothing to
                             the reflector: the MP goes where it lands.
                             Every landed hit counts: each target of a cast
                             on several (All), each cast of Quadra Magic,
                             each of W-Magic's two, Mime's repeat, a
                             counter (Magic Counter, Sneak Attack, Final
                             Attack), a new command or a Mix result that
                             casts the spell, and an enemy that casts it.
                             The amount is always N: MP Turbo, elements and
                             criticals change the formula's amount only.
                             For the spells of this file only: the game's
                             magic, summons and limits have none (the
                             limits file refuses the key; the items file
                             has its own battle_mp). A DLL older than this
                             key reports the line as an unknown key and
                             loads the spell without it. (Read from the
                             code; not yet seen in game.)
  party_vanishes       -     for a summon: no casts it the way magic is cast,
                             with the party left on screen. Default: yes.
  animation_all        -     a different effect when the spell is cast on more
                             than one target (All, Mega All, a spell that
                             always hits a group); animation is then used
                             only for one target. Leave out, or none, to
                             use animation for both.
                               animation     = 0x9d
                               animation_all = 0x68
                             Enemy attack effects: scene.bin effect + 0x4e.
                             Enemy skill effects: + 0x36. Some effects made
                             for one target misbehave on several.
                             Seen working from a party member: 0x4e Light
                             Shell, 0x68 Big Wave, 0x9d Bubble, 0xaa Aero3,
                             0xb2 Blue Light, 0xb5 Tornade Wave, 0xba
                             St. Elmo's Fire, 0xe9 Diamond Flash, and 0xdd
                             Super Nova (the DLL makes Blue Light safe on
                             several targets and Super Nova safe outside
                             Safer Sephiroth's arena).
  hits_on_every_target -     yes or no (the default). For a spell or summon of
                             several hits (additional_effect 0,
                             additional_modifier N): each of the N hits
                             strikes EVERY target, not one of them picked at
                             random:
                               additional_effect    = 0
                               additional_modifier  = 5
                               hits_on_every_target = yes
                             Five hits on six enemies are thirty results. At
                             most 64 (thirteen hits at five enemies are too
                             many); a cast past that has its hits at random
                             targets, with a line in the log.
                             - Damage and hit chance are worked out for each
                               hit. A summon, and a spell that always strikes
                               the whole side (target: multiple without
                               toggle), does its FULL damage with every hit,
                               however many enemies there are. A spell for
                               one or all (toggle) does two thirds a hit when
                               it is cast at several, as in the game, and a
                               status that is not certain lands less often.
                               With Quadra Magic every hit does half.
                             - A status is rolled at EVERY hit: 30% five
                               times over is 83%. All statuses of the spell
                               come with one roll. status_chance = always
                               lands at once (not on the immune). Do not use
                               status_mode = toggle: an even number of hits
                               undoes it.
                             - battle_mp gives its MP at each hit, too.
                             - An enemy that falls at an early hit is still
                               struck by the later ones, and falls at its
                               last.
                             - With Quadra Magic each further cast strikes
                               everyone left alive. A spell aimed at ONE
                               target under Quadra Magic has its hits at
                               random targets, as in the game.
                             - Add special = -reflectable. Without it a
                               Reflect sends the hits back, but the game does
                               not show every death then.
                             An effect script shows such a cast with `hit
                             round` lines (FF7_SpellExt_EffectsPlayer_
                             README.txt). An effect of the game's own shows
                             each target's first hit only.
                             A limit has the same key in the limits file.
                             Read from the code and tested outside the game;
                             not yet seen in the game.
  hit_elements         -     for a spell or summon of several hits
  hit_strengths        -     (additional_effect 0, additional_modifier 2 or
  status_hits          -     more) whose hits differ: the element of each hit,
                             the strength of each hit, and the numbers of the
                             hits that carry the spell's statuses:
                               additional_effect    = 0
                               additional_modifier  = 2
                               hits_on_every_target = yes
                               hit_elements         = none, holy
                               hit_strengths        = 70, 230
                               status_hits          = 1
                             The first hit has no element, strength 70 and
                             the statuses; the second is holy, 230, without
                             them.
                             - Each key may stand alone. Without
                               hit_elements or hit_strengths every hit has
                               the spell's element or strength; without
                               status_hits every hit carries the statuses.
                             - hit_elements and hit_strengths: separated by
                               commas, at most 32. A shorter list than there
                               are hits: its last entry goes on. An entry of
                               hit_elements may name several elements, as
                               element does (fire ice, holy). A strength is
                               0 to 255.
                             - status_hits: separated by spaces or commas
                               (1 3).
                             - Without hits_on_every_target each hit still
                               strikes one target drawn at random.
                             - Each further cast of a Quadra Magic, and a
                               spell sent back by Reflect, begins with hit 1.
                             - Within one hit the damage comes first and the
                               statuses after it: MBarrier still weakens the
                               hit that takes it off, and not the next one
                               (under New Threat not with Cure's damage
                               formula, 0x25, which its Knights of Round has:
                               MBarrier does not touch that one there).
                             - fixed_damage goes before hit_strengths.
  status_from          -     an attack of the kernel, 0 to 0x7f, whose
                             statuses the spell has in place of its own:
                               status_from = 0x17     ; DeSpell
                             Its list, whether it puts them on or takes them
                             off, its chance, and whether immunity counts are
                             read from the running game at each hit, so a mod
                             with another DeSpell is followed. Also for a
                             spell of one hit. With status_hits only those
                             hits have them.
                             - The game's DeSpell takes off haste, slow, stop,
                               regen, barrier, mbarrier, reflect, shield,
                               death_force and resist. What the target is
                               immune to stays, and Peerless keeps
                               everything out.
                             - New Threat 2.0's also takes off dual,
                               death_sentence, manipulate, peerless,
                               dual_drain and lucky_girl, and no immunity
                               counts.
                             - Where no immunity counts, the game also leaves
                               the target's weakness and resistance to the
                               element out of THAT hit: give it no element.
                             - Statuses of FF7_SpellExt_Statuses.ini are not
                               taken from that attack; one named in this
                               spell's own status line still comes with the
                               hit.
                             - An attack that changes no status: the spell's
                               own list is used, with a word in the log.
                             A line that cannot be read, or a list longer than
                             the spell has hits, turns all four keys off for
                             that spell, with one line in the log.
                             The limits file has hit_elements of its own, not
                             the other three. Read from the code and tested
                             outside the game; not yet seen in the game.
  one_of               -     one of several other spells of this file is cast
                             in its place, drawn by chance at each cast:
                               [3100]                  ; what the player picks
                               name    = Roulette
                               base    = 0x1b
                               mp      = 20
                               one_of  = 3101 3102:3   ; 3102 three times as
                               materia = 0x31:1        ; often as 3101
                               [3101]
                               name    = Flame
                               base    = 0x1b
                               materia = none          ; only by the draw
                               [3102]
                               name    = Blaze
                               base    = 0x1c
                               materia = none
                             1 to 8 numbers of spells of this file, each as ID
                             or ID:WEIGHT (1 to 100, without one 1; together
                             at most 256).
                             - From the drawn spell: its effect, cameras,
                               sounds, the words on the name bar, damage,
                               accuracy, element, statuses, fixed_damage,
                               battle_mp, hits_on_every_target, special,
                               script, script_bytes, special_effect.
                             - From the spell with the key: mp, target, list,
                               party_vanishes, materia, master, order, family,
                               its name and description in the menus, its uses
                               and its support materia. The mp of the drawn
                               spells does not count.
                             - The drawn spells stay in the lists as their own
                               materia line says: none takes them out.
                             - One draw a cast. W-Magic and W-Summon draw for
                               each of their two, a Mime and a counter draw
                               anew. Quadra Magic repeats the same one. The
                               same one can come twice running.
                             - Works for magic and summons, for whoever casts
                               it. Not a key of the limits file.
                             - inflicted_by_spells (the statuses file) and an
                               enemy's AI see the number of the drawn spell.
                             - A number that is not in the file, the spell
                               itself, or a spell that has one_of too is left
                               out, with one line in the log. If none is left
                               the spell is cast as its own lines say. A DLL
                               older than this key does that too (unknown key).
                             In the log, at each cast:
                               one_of: actor 0's spell 3100: drew 3102 (2 of 2)
                             Tested outside the game; not yet seen in the game.
  special_effect       -     for an effect the game does not start from its
                             effect tables but from its special-effect
                             routine, which picks what to play by the
                             caster's command and number: a party member's
                             Magic cast never matches it, so the effect alone
                             (animation = 0xde, Heartless Angel) starts
                             nothing and the battle waits for ever. With
                             special_effect the cast stays a Magic cast (MP,
                             banner, gesture, cameras, damage as usual); only
                             when its effect loads and starts is the routine
                             shown the command and number it expects, and
                             the effect then finishes the action itself.
                             Two numbers, the command type and the number:
                               animation      = 0x2c       ; Demi3: the fallback
                               special_effect = 0x20 0x90  ; Heartless Angel
                             Only pairs the DLL has checked are taken; for
                             now one: 0x20 0x90, Heartless Angel (an angel
                             over the target, or over the middle of the
                             group; every target's number shows at the same
                             moment). Any other pair is reported in the log
                             and the line ignored. A spell file key: a limit
                             refuses it. Keep animation on a safe effect: it
                             plays if the DLL refuses at the cast (another
                             program changed the game's code there; the log
                             says why), and when the spell is cast as a
                             summon with the party vanishing (not taken).
                             With animation_all the key applies to one
                             target only. none or left out: the record's
                             effect. A DLL older than this key reports the
                             line as an unknown key and loads the spell
                             without it. (Read from the code; not yet seen in
                             game.)
  script               -     the model script the CASTER plays, in place of
                             the command's own (Magic 0x1d, Summon 0x1f): a
                             party member's battle model has 74 scripts, and
                             this picks the one that shows the casting (the
                             wind-up before the effect, and the effect step,
                             ec).
                               script = 0x20
                             0x1c-0x21, 0x23, 0x25, 0x27, 0x29, 0x2b or 0x2d
                             (hex as here, or decimal); none (the default):
                             the command's own.
                             Used only when the caster's model, as it is at
                             that moment (a transformed form's, a frog's),
                             has that script and it preloads (e8) and plays
                             the effect (ec); otherwise the command's own
                             script plays, and the log says why, once. So a
                             spell that only a form's model has a gesture for
                             is cast the plain way by anyone else.
                             A spell that can be reflected may use 0x1c-0x1f
                             only (a reflected cast gives the number to the
                             actor that reflects it, and an enemy has 32): a
                             higher number is not used at the cast. Give such
                             a spell `special = -reflectable`, or a lower one.
                             For party members only (an enemy's attacks have
                             `script` in the enemies files). Not for limits:
                             the limits file has its own `script` (bytes).
                             Refused, with a line in the log and the spell
                             kept without it: 0-0x1b (idles, reactions,
                             Attack and the Cut turns), 0x22 0x24 0x26 0x28
                             0x2a 0x2c (the game plays the next number when
                             the cast has several targets), 0x2e-0x3b (the
                             game's own scripts for every model) and 0x3c up
                             (limits).
  script_bytes         -     the CASTER's own script for this spell, as
                             bytes in hexadecimal (as a limit's `script`),
                             so a new gesture needs no edit of the model's
                             script file:
                               script_bytes = e8 fc ea 06 07 ec 09 e5 ee
                             3 to 255 bytes, or none (the default). It plays
                             in place of the command's own script (Magic
                             0x1d, Summon 0x1f) for that one cast; the
                             model's own is back for the next.
                             Any command of the battle model scripts may be
                             used, under these rules (a refusal names it):
                             - one e8 (the preload), before one effect step:
                               ec, or d6 NN (the effect step NN frames
                               later; what plays after it must last NN + 2
                               frames). The last byte is ee (or ff), once.
                             - a command that moves the caster (ed e4 b0 b1
                               d1 d0 cc cf d5 e9 99 c4 c8 d4 9a fb bd fd a8
                               ab) needs an fa after the last of them: fa
                               puts the caster home (ab puts the caster on
                               the target's spot; its a6 moves only the
                               target back). a8 NN MM walks it home over
                               MM frames after NN, but not on a cast at the
                               caster itself: put it before the fa. A move
                               over frames (d1 d0 cc cf d5 e9 99 c4 c8 d4 a8)
                               must be over before that fa: what plays
                               between them must last its frames (and
                               delay) and one more. Their frame counts are
                               not 0, d0's NN is 0-7, and at most three of
                               them start with no animation or wait between.
                             - what lasts needs its undo after it: b6 NN ..
                               aa (the camera held), e7 00 or b8 .. e7 01 or
                               e1 (hidden), e2 .. e1 (faded; both need a
                               c6 NN before them: the fade's frames), a0/af
                               NN .. ae (the target held at bone NN), ab ..
                               a6 (the target moved), 8e .. 8f.
                             - c6 NN is 01-7f, and the last c6 is c6 0e:
                               the value stays for the rest of the battle
                               and every fade (the game's own too) divides
                               by it; 0e is the battle's own.
                             - e2 .. e1: wait the fade out between them, as
                               the game does (c5 f3 waits the c6's frames):
                               what plays between must last the largest c6
                               NN from the one before the e2 to the e1, and
                               two more (three before an e7 01), else the
                               caster stays hidden for the battle (a c6 just
                               after the e2 sets the fade's frames: put the
                               c6 0e after the e1).
                             - a hold c9 .. ca needs something that waits a
                               frame between the two (an animation, a7, a9,
                               b6, or f4 01 f3) and no effect step inside.
                               b3 (skip to the next b2 while the caster is
                               small) needs that b2, and may not skip the
                               preload, the effect step, the end, a hold, fa,
                               a8, an undo or a c6.
                             - b9 NN (one of the game's built-in cameras) is
                               00-66; ad's first byte is 00-0f; d7's second
                               (the hit mark) is 00-47.
                             - f7 be c2 a1 show the results and are allowed,
                               with a line in the log: the spell's effect
                               shows its hits too, so each number may show
                               twice. Place the ec (or d6) at the hit instead.
                             Refused: 9e f1 fe c1 (never finish, or end the
                             cast early), a2 ac (reload the model), eb (the
                             Item / Throw step), da (changes the effect), 9d
                             (a limit's effect), bf dc f5 f8 90 (write or read
                             past a table), 92 93 bc e3 (stop the clock, white
                             out, change the resting camera or the home for
                             the battle), b7 c3 f6 97 (deaths), c7 (another
                             actor's script), ce (an enemy's), 98 a3 (not
                             known yet), and bb c0 cd d2 d3 d9 ef, which are
                             not commands: the game plays them as animation
                             numbers (write a7 bb to play animation bb).
                             The animation numbers are the CASTER's: 00-2b
                             and 34-8d as a byte, any number as a7 NN (it
                             starts as many frames in as the animation
                             before it has run: after a one-frame one such
                             as 06, at its frame 1), a9 xx NN (0-15 frames
                             in) or b6 NN. 2c-33 are a limit pack's and are
                             refused: a spell loads no pack. On a party
                             model 34-67 are weapon tracks, not animations;
                             animations added with anim_tool's slots get
                             68-9b or d0-ff, and 68-8d play from their first
                             frame as a plain byte.
                             Refused at reading, with a line in the log and
                             the spell kept without that line (its other
                             lines stay).
                             Not used at the cast (the command's own script
                             plays, and the log says why, once): an enemy
                             caster, a frog, a model without an animation
                             the script plays (or with a weapon track
                             there), a0/af with a bone the model lacks, d6
                             with too few frames after it, a move not over
                             before the last fa, an e2 whose fade is not
                             over before its e1, a slot a state lends, a
                             caster no line is for. The
                             frames are counted from the caster's model:
                             an animation's frames less one, f4 NN .. f3 as
                             NN, c5 .. f3 as the last c6's NN, a7 a9 b6 as
                             none, nothing a b3 may skip.
                             One line per model: start a line with the
                             model's code and a colon, the two letters of
                             its script file (as the log names it, any
                             case) or the whole name; several codes apart
                             by spaces or commas:
                               script_bytes = zo: e8 fc ea ... e5 ee
                               script_bytes = zp zq, zr: e8 fc ... e5 ee
                               script_bytes = e8 fc ea 06 07 ec 09 e5 ee
                             A line without codes is for every other
                             model. At the cast the caster plays the
                             first line naming its model, else the line
                             for every model, else the command's own
                             script (and the log says which line played,
                             or why none). Mime plays the mimic's line.
                             Each line is checked on its own: a refused
                             line is not used, the others are. Up to 32
                             lines a spell and 32 codes a line; a later
                             line for every model replaces the earlier;
                             a code a line names again is not used there;
                             none drops the lines given before it. Any
                             number of spells may carry lines, with any
                             number of lines in all: only memory bounds
                             them; were memory to run out, that spell
                             would not use its script_bytes (a line in
                             the log) and the others would.
                             With script and script_bytes both, script is
                             not used (a line in the log). For party
                             members only; not for limits (a limit has
                             its own `script`).
  script_bytes_model   -     the older way to write one model's line:
                               script_bytes_model = zo
                             makes the spell's line without codes the
                             line for zo (as `zo:` on it would). Any other
                             caster then plays the spell's other lines, or
                             the plain way. Without a line with no codes
                             it is not used (a line in the log). A caster
                             with no line is named in the log ("the
                             caster's script file is XY..AB"): those are
                             the letters to write.
  damage_formula       0x0e  damage calculation (see below)
  strength             0x0f  power used by the damage formula
  condition            0x10  hp, mp, status, none, or a number
  status_mode/_chance  0x11  see Status
  additional_effect    0x12  additional effect ID
  additional_modifier  0x13  its modifier
  status               0x14  status flags (list, 4 bytes)
  element              0x18  element flags (list, 2 bytes)
  special              0x1a  special attack flags (list, 2 bytes)

Any field can also be set by its hex offset:
  byte_10  = 0xff          one byte at offset 0x10
  word_06  = 0xffff        two bytes
  dword_14 = 0xffffffff    four bytes
  bytes    = 64 ff 00 ...  all 28 bytes as hex pairs

Status
------
  status        = sleep poison     which statuses; none = no status effect.
                                   Also yours: see "Your own statuses" below
  status_mode   = inflict          inflict (default), cure, or toggle
  status_chance = 72               percent in steps of 4, or always (default)

Names: death near_death sleep poison sadness fury confusion silence haste
slow stop frog small slow_numb petrify regen barrier mbarrier reflect dual
shield death_sentence manipulate berserk peerless paralysis darkness
dual_drain death_force resist lucky_girl imprisoned

- A damage spell can carry a status as well, as Bio does.
- The game's own values: Sleepel 72, Silence 80, Confu and Stop 60, Slow 100,
  Death 44, Bio 48, Bio3 72; Haste, Barrier, Regen, Poisona, Esuna: always;
  Mini and Toad: toggle, 72.
- The community wiki warns that inflicting dual_drain without dual crashes
  the game.

Your own statuses: a status of FF7_SpellExt_Statuses.ini goes in the same line,
by the word in [ ] there:
  [3470]
  name          = Grave Chill
  description   = Slows, and turns healing into harm
  base          = 0x14             ; Slow: its look, its aim
  mp            = 20
  status        = zombie slow
  status_chance = 60
  materia       = 0x32:2
- status_mode is the same for all in the line: inflict, cure, or toggle (on
  who has it not, off who has it).
- status_chance:
    alone (status = zombie)        exactly what you write: 25 is 25 in 100,
                                   for each target, at one or at many, with
                                   Quadra Magic too. 0 never, always or
                                   nothing written: always.
    beside statuses of the game    one roll for all of them, the game's own:
    (status = zombie slow)         all that can land do, or none. The game
                                   keeps the chance in steps of 4, so 25 is 23
                                   in 100; at several targets (a spell for one
                                   or all) two thirds of it, 15 in 100; with
                                   Quadra Magic half.
                                   Beside haste, shield or berserk yours
                                   ALWAYS lands on a party member, whatever
                                   status_chance says: the game's own rule for
                                   these three. On enemies the chance counts.
  The spell can also miss as a whole, as ever (accuracy, damage_formula).
- Who is immune to one of them still gets the others. What keeps yours away is
  in the statuses file (blocked_by, enemies, immune = in an enemy.ini).
  An action without damage misses as a whole on who is immune to all of the
  game's statuses in it: yours does not land either.
- With signs: status = +zombie puts it beside what the base does, in the base's
  way and with the base's roll.
- When the spell is named in inflicted_by_spells or cured_by_spells there too,
  this line counts and the log says so. Without the word here those lists work
  as before.
- A name that neither the game nor that file has is an error in the log, with
  the line; so is every such name when the file or its section is not there.
  The line is then not used, and the spell does what its base does.
- `order` left out: a spell that only takes off a status of yours counts as
  indirect. Write order = restore if you want it there.
- A limit takes these names in the same way (FF7_SpellExt_Limits_README.txt).
- An enemy's [attack] does not take them
  (for an [attack] there is inflicted_by_attacks), nor do items.

Element
-------
Names: fire ice lightning (or bolt) earth poison gravity water wind holy
restorative cut hit punch shoot shout hidden; or none.

Target
------
  selectable   0x01  a target can be chosen
  enemy        0x02  cursor starts on the enemy row
  multiple     0x04  all targets in a row by default
  toggle       0x08  can switch between one target and all
  one_row      0x10  cursor cannot leave its row
  short_range  0x20  half damage unless both are in the front row (physical)
  all_rows     0x40  all rows
  random       0x80  one of the selected targets at random
Examples from the game: Fire 0x0f (selectable enemy multiple toggle),
Cure 0x0d, summons 0x17.

Special
-------
`special` sets the whole field: the flags listed are on, the rest off.
So `special = drain_hp` on a copy of Fire also turns OFF Fire's own flag
(reflectable). To change flags and keep the rest of what the base has, give
every name a sign:
    special = +drain_hp            add drain, keep the base's other flags
    special = -reflectable         remove one flag
    special = +drain_hp -reflectable
The same works for `element`, `target` and `status`. A line is either all
signed names or none; mixing the two is reported as an error. The log shows
the resulting fields for any spell that uses signs.
  damage_mp              damage MP instead of HP
  darkness_affects       treated as a physical attack: darkness halves its
                         accuracy, it can be covered, and it is reduced by
                         physical defence instead of magic defence
  drain_hp               caster drains some of the damage
  drain_hp_mp            caster drains HP and MP
  ignore_status_defense  ignore status defence when inflicting
  miss_unless_dead       miss if the target is not dead
  reflectable            can be reflected
  ignore_defense         ignore defence
  no_retarget            do not re-target if the target has died
  always_critical        always a critical hit
  flag_0002, flag_0040   nothing in the game's code reads these; flag_0002 is
                         on for Fire3, Ice3, Bolt3 and the summons
Examples from the game: Fire is `reflectable`; Fire3 is `reflectable flag_0002`.

Do not combine `reflectable` with several hits (`additional_effect = 0`).
No spell in the game does (Comet2 is not reflectable), and the game does not
cope: when the hits are split between bouncing and landing, a target killed
by a hit that landed is dead for the battle's purposes but its death is not
shown. A copy of Fire given several hits should also get
`special = -reflectable`.

Damage formula
--------------
One byte: the upper digit chooses how the hit is checked, the lower digit
the formula.
  Upper: 0 physical, always hits        1 physical, uses accuracy, can crit
         2 magical, uses accuracy       3 physical, always hits
         4 magical, always hits         5 magical, always hits
  Lower: 0 no damage                    1 physical formula
         2 magical formula              3 current HP x strength / 32
         4 max HP x strength / 32       5 (strength x 22) + (level + stat) x 6
         6 strength x 20                7 strength / 32
The game's own values: 0x22 damage spells and most status spells, 0x25 Cure,
0x24 Life and FullCure, 0x23 Demi, 0x50 Barrier, Haste, Slow and Stop.

Where this comes from
---------------------
- mp, target, animation, strength, element and the status fields were
  confirmed in the engine and in the game.
- The other field names, the special flags, the target flags and the damage
  formulas are from the community wiki
  (ff7-mods.github.io/ff7-flat-wiki/FF7/Attack_data.html) and have not been
  tested in game with this DLL.

Kernel magic IDs (for base and animation)
-----------------------------------------
00 Cure       01 Cure2      02 Cure3      03 Regen      04 Poisona
05 Esuna      06 Resist     07 Life       08 Life2      09 Mini
0a Toad       0b Sleepel    0c Confu      0d Silence    0e Berserk
0f Barrier    10 MBarrier   11 Reflect    12 Wall       13 Haste
14 Slow       15 Stop       16 DeBarrier  17 DeSpell    18 Death
19 Escape     1a Remove     1b Fire       1c Fire2      1d Fire3
1e Ice        1f Ice2       20 Ice3       21 Bolt       22 Bolt2
23 Bolt3      24 Quake      25 Quake2     26 Quake3     27 Bio
28 Bio2       29 Bio3       2a Demi       2b Demi2      2c Demi3
2d Comet      2e Comet2     2f Freeze     30 Break      31 Tornado
32 Flare      33 FullCure   34 Ultima     35 Shield

Example
-------
  [3100]
  name          = Chill Touch
  description   = Ice damage that may slow the target
  base          = 0x1f
  mp            = 12
  status        = slow
  status_chance = 60
  materia       = 0x32:2
