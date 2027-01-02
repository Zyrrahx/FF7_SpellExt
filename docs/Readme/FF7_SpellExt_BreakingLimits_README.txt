FF7 SpellExt - Breaking Limits
==============================

Breaking Limits lifts limits that are built into the game's engine itself, not into its
data. Each lift is an "item" with its own key. The first item is wide battle skeletons;
the second, model skinning, the third, field limits, and the fourth, more enemies, are
off unless their own key says on. The fifth, party limits, is off unless its keys hold a
number.

Nothing of this is done unless the game file says breaking_limits = on. Without that line
the game runs exactly as without SpellExt: no code of the game is changed.


--- for FF7_SpellExt_Game.ini (the comment block at its top) -------------------------

; breaking_limits         on or off (default off). on turns on every Breaking Limits
;                         item whose own key does not say off. off, or no line:
;                         none of them; the game's own limits.
; wide_skeletons          on (default when breaking_limits is on), off, or all.
;                         on: battle models of more than 48 bones (up to 127) can
;                         be used. all: a TESTING AID: every battle model, however
;                         small, goes through the same new code (see "Testing it"
;                         below); set it back to on when done.
; model_skinning            on or off (default off). on: a battle model's file in
;                         SpellExtConfig\skins can give single vertices another
;                         bone (see "Model skinning" below). Needs breaking_limits
;                         = on and wide_skeletons on or all.
; field_limits            on or off (default off). on: a field can have up to 32
;                         models (the game: 16; 32 is the most FFNx keeps) and up
;                         to 255 entities (the game: 48), in the game and in its
;                         flevel file. Needs breaking_limits = on. Read when the
;                         game starts: a change needs a restart.
;
; more_enemies            off, moved or on (default off). Needs breaking_limits = on.
;                         on: a scene of your own (FF7_SpellExt_Enemies_README.txt)
;                         may have up to 11 enemies (the game: 3 types, 6 enemies),
;                         each of a different type, and list up to 44 (11 in one
;                         battle); see "More enemies" below. moved: a TESTING AID: the battle's
;                         tables are moved into the DLL's memory and nothing is raised.
;                         Read when the game starts: a change needs a restart.
; equipment_break_max_hp  off (default) or 10000 to 99999: the highest maximum HP of a
;                         party member (the game: 9999). Above 32767: see "More than
;                         32767 HP" below.
; equipment_break_max_mp  off (default) or 1000 to 9999: the highest maximum MP of a
;                         party member (the game: 999).
; equipment_break_max_stats
;                         off (default) or 256 to 999: the highest strength, magic,
;                         attack and magic attack of a party member (the game: 255).
;                         See "Party limits" below.
; equipment_break_max_damage
;                         off (default) or 10000 to 9999999: how much one hit of a
;                         party member on an enemy can do.
;                         These four count only for a member who wears a weapon,
;                         armour, accessory or materia with break_limit = hp, mp,
;                         stats, attack, magic or damage; everybody else keeps the
;                         limits there are.
;                         See "Limits for the wearer only" below. All four need
;                         breaking_limits = on.
;                         (Their names were party_max_hp, party_max_mp,
;                         party_max_stats and party_max_damage at first. An old name
;                         is not read; the log gives the new one.)
; party_hit_limit         off (default) or 10000 to 99999: how much one hit of an enemy
;                         takes from a party member (the game: 9999).
; party_limits_for        equipped (default) or everyone. everyone: the first three
;                         count for the whole party, whatever anybody wears.
;
; All are read at start-up only: a change needs a restart of the game
; (Re-init .ini files says so in the log and changes nothing).


--- Wide battle skeletons -------------------------------------------------------------

A battle model is a skeleton of bones, each with its own part. The game holds, for each
of the ten actors of a battle, two tables of 50 entries: where each bone is (used for hit
numbers, effects at a bone, the target cursor and props) and each bone's whole matrix.
Entry 0 is the model's root and bone n is entry n + 1. Nothing in the game checks the
count: a model of more bones writes over the actor's camera matrix and then into the next
actor's record, every frame it is drawn. The battle animation loader has the same limit
in another place (a buffer of 50 tracks). The game's own largest models have 48 bones,
so the game never meets it; enemies brought from FINAL FANTASY VIII often have more
(50 to 71).

With wide_skeletons on:
  - a model of more than 48 bones is drawn with tables of 128 entries kept by SpellExt.
    The first 50 entries are copied back into the game's tables after each draw, so
    everything that reads them (hit numbers, effects, the cursor) works as before for
    bones 0 to 48. Bones from 49 up move and are drawn, but nothing of the game can be
    aimed at them: keep any bone an effect or a script names below 49.
  - the bone count the game keeps for the actor is the model's, but at most 49. The
    game's effects that pick one of the target's bones at random and its loops over the
    bones (the target's height, the clean-up at a death) read that count; with the
    model's own count they read past the 49 bones its tables hold. So for a wide model
    they use bones 0 to 48 only: the model's own bone numbering decides which part of
    the body that is.
  - an animation of more than 49 tracks (48 bones + the root) is loaded by SpellExt's
    own copy of the game's loader loop, which calls the game's own decoder for each
    frame and the game's own routines to store it.
  - models of 48 bones or fewer, and their animations, are left to the game.
  - a model of 128 bones or more is not drawn at all (and the log says so): the
    tables would not hold it.

The effect player's bone=N (effects scripts) takes 0 to 49: the bone places the game's
tables hold. (It said 0 to 54 before: entries 50 to 54 were the actor's camera matrix.)

Making the model: the FF8 enemy converter writes the files. One thing to know: bone n's
part is the file named for index 12 + n, and the animation file is index 78, so bone 66
must be a bone without polygons (the converter's --order auto does this).


--- What it changes in the game's code ------------------------------------------------

Two calls and one store, each checked byte for byte before it is changed (and the
routines SpellExt copies or calls are checked whole); if any check fails, none of the
three is changed, the log says which, and the game keeps its limit:
  0042fab2   the battle draw's call of the body draw (005e0d3c)
  005e83c2   the animation loader's call of the animation decoder (005e7de4)
  00424b8a   the store of the actor's bone count (to 00be1188 + actor * 0x1aec), every
             frame: it becomes a call of a short SpellExt stub that stores the
             same count, but at most 49
FFNx neither replaces nor reads any of these places.


--- Model skinning --------------------------------------------------------------------

The game has one rigid part per bone, so a polygon that crosses two bones must live in
one part and tears or stretches wrongly when the joint bends. With model_skinning = on, a
model can say that single vertices of a part follow another bone. Each time the model is
drawn in battle the DLL works out where that bone puts them and writes them into the part
before it is drawn. Nothing else about the model changes. No file: the model is left alone.

The file is SpellExtConfig\skins\<first two letters of the model's parts>.skin, plain text,
the parts being named as in the battle archive (rtax, rt.skin; a new character's battle_files
letters for its own), one vertex a line; an empty line or one starting with ; or # is skipped:

  part=rtax group=0 vertex=59 bone=12 x=18.5 y=-191.7 z=30.6 rx=18.544249 ry=28.303410 rz=-86.441521

  part     the part file's name, without folder or extension (capitals do not matter)
  group    the group inside that part
  vertex   the vertex, counted inside that group
  bone     the bone it follows, from 0
  x y z    its place in that bone's frame
  rx ry rz where the part file has it (within 0.01): the check that this file belongs to
           the part that is loaded

Numbers are plain decimals. The file is taken whole or not at all: a part, group, vertex or
bone that does not exist, a vertex not at rx ry rz, a vertex listed twice, the part's own
bone given as the true bone, or a part with no vertex arrays (not FFNx) refuses the whole
file with one log line, and that model is drawn as if the file were not there. A model
made to lean on this looks wrong without it, so such a model needs this DLL.

An enemy with a model folder can have its skin in it instead:
SpellExtConfig\enemies\<folder>\model\model.skin. It is asked first; without it the file above
is, as before. The lines are the same, and part= is the part's last two letters (part=am), or
all four, of which the first two do not count: such a file does not depend on the enemy's
place in its scene, and several enemies of a battle can each have one. A model.skin that is
refused is not replaced by the other file.

Seen in the code only so far. It relies on FFNx drawing a part from the vertices it keeps in
memory; a new FFNx could change that.


--- Field limits ----------------------------------------------------------------------

With field_limits = on (and breaking_limits = on) a field can hold up to 32 models and up
to 255 entities (numbers 0 to 254), in the game and in the field's flevel file. The game
holds 16 models and 48 entities. Off is the default: with it off nothing of this is done
and no byte of the game's code is changed.

Why 16 and 48, and why 32 and 255. Nothing in a field file limits them (one byte counts
the entities, a word the models). The engine keeps a model's and an entity's state in
small tables of 16, 18, 20 or 48 entries, each packed against other data, and a 17th
model or a 49th entity writes over what follows. With the key on, SpellExt gives each of
those tables 256 entries of its own (the KAWAI work buffers: 32) and points the game's
code at them. The ceiling for models is FFNx's: it keeps 32 entries per field model, and
its KAWAI, eye and blink tables refuse a model number of 32 or more. The ceiling for
entities is the file's: the count is one byte and entity 255 means "none".

Making a field of more than 16 models (Makou Reactor, or our tools):
  - every model needs its own entity whose init runs CHAR (then XYZI to place it, and
    as wanted SOLID, TLKON, VISI and a talk script). Models are numbered in the order
    their CHAR commands run.
  - keep three numbers equal: the model loader's model count, the script header's model
    count and the number of entities that run CHAR. Makou writes the header's count as
    the number of groups whose first script has PC or CHAR, so a group with PC but no
    CHAR makes it wrong: in a field above 16, keep no PC-only group.
  - never UC 1 and no waits in an init.
  - export the map into chunks and put <field>.chunk.1 and <field>.chunk.3 in the mod's
    flevel.lgp folder (a new file needs 7th Heaven restarted).
  - Makou shows "You have more than 16 models in this field, the game may crash." With
    field_limits on that is only advice, up to 32.
Making a field of more than 48 entities:
  - add the new entities LAST, so every existing entity number (and every REQ that names
    one) keeps its meaning. Stop at 255: Makou does not refuse a 256th, it wraps the count
    to 0.
  - keep the script code (the header, the names, the entity tables and the scripts) at or
    under 65,535 bytes, and the text table under its own 64 KB.
  - a field still holds 32 LINEs at most (a 33rd is skipped silently).

A field above 32 models: SpellExt only warns (one line with three stars in the log) and
loads it as the game would; models past 32 then overrun FFNx's tables and the talk
check's, and FFNx.log says "KAWAI: invalid model id", "field_blink_eye_sub: Invalid
model ID" or "subcode[EYETX]: Invalid model ID". Keep to 32.

With field_limits off, a field of more than 16 models or 48 entities overruns memory as
in the plain game. A field made for field_limits needs it on.

FFNx's voice add-on: a voice line is not played for a window of an entity numbered 128
to 254 (it compares the speaker as a signed byte). Only voice lines; nothing else.

The new characters' bodies (field_entities = party or seats): SpellExt adds a body to a
field only when the field has room. With field_limits on there is room in more fields, so
a companion now appears in some fields where it did not before (11 of the game's fields;
25 more under New Threat for one seat).

What it changes in the game's code. Every place is checked byte for byte, whole
instruction by whole instruction, against the game's exe before anything is written; if
any is not as the exe has it (another mod's patch), none is changed, the log names it,
and fields keep 16 models and 48 entities:
  - 1,831 operands that name the tables (no instruction changes length; no call or jump
    is written): 1,645 at start-up, before FFNx takes the addresses of eight of these
    tables from the game's code (the entities' script positions, models, priorities,
    WAIT counters and script numbers; the field's name, the models' animation types and
    lights), the other 186 at the first kernel load, checked against FFNx's final code;
  - the six reads of a LINE's owner read it unsigned (movsx -> movzx, the same length),
    so an entity numbered 128 to 254 can own a line;
  - the talk check (the routine at 00636284, checked whole) keeps a 36-word array on its
    stack instead of 16 words: its frame grows by 0x28 bytes and its other locals move
    down with it;
  - five loop bounds (16, 18, 18, 20, 20) become 32;
  - the 16 model records do not move: they grow in place over the field's name, LINE
    records and three values behind them, which SpellExt moves into its own memory;
    records 22 to 31 lie on the old field info table, which the field registry
    (fields_file) has moved already, or this item copies (1,200 records).
SpellExt's own field hooks (the seats' bodies, JOIN, more than 256 texts, the field
registry, the battle menu) follow the moved tables.


--- More enemies ----------------------------------------------------------------------

The game's battle holds ten actors: three party members, a gap, and six enemies (actors
4 to 9). Its tables, masks and loops are built for ten. With more_enemies a scene of
your own (FF7_SpellExt_Enemies_README.txt) can have up to 11 enemies: its formation's
`rows` takes 1 to 11 rows, and the enemies in rows 7 to 11 are actors 10 to 14.

More enemy types. The game loads three enemy types for a battle, from a list of three in
the scene. Under on, a scene of your own may list up to 44 (`enemies =`), and each battle
loads only the ones its own formation's rows use: up to 11 different enemies in one
battle, with up to 127 attack records (the game: 32) and its enemy AI in a block of the
DLL's (up to 65535 bytes). The rules and the words of each refusal are in
FF7_SpellExt_Enemies_README.txt, "More enemy types". A scene of 1 to 3 names builds as it
always did, the key on or off.

more_enemies = off, moved or on (FF7_SpellExt_Game.ini; needs breaking_limits = on;
read when the game starts):
  - off (the default): nothing is changed.
    The package ships it off: with moved or on the battle's tables are no longer at
    the game's addresses, and another mod whose own code reads them there (not only
    one that patches the same bytes) can break. Turn it on only with mods you have
    checked; Gameplay Tweaks 1.78 is adapted (gameplay_tweaks_compat = yes).
  - moved: a TESTING AID. The battle's tables move into memory kept by SpellExt (they
    are 15 actors wide, with room for the larger record counts below; the enemy type
    tables have room for 11 types and 127 attacks), and no limit is raised: a battle
    plays as without it. If it does, the move is sound.
  - on: moved, and the limits raised: a scene of 7 to 11 rows builds, its enemies 7 to
    11 appear, can be aimed at and hit, act and die, and the game's own actions
    (magic, summons, limits) reach them. SpellExt's own features (the effects player,
    split beams, effect copies, the FF8 cameras, stage effects, the AI) take the
    battle's actor count too.

Why 11: the game keeps "several targets" as a 16-bit mask with one bit per actor, and
actor 3 and actor 15 are taken (the design notes). That
leaves actors 4 to 14.
11 is also the count of the battle model numbers SpellExt can lend to your enemies' folders:
365 to 375, the numbers left below the game's own model tables (376 entries).

Without a scene of 7 or more rows, or of 4 or more names, nothing about a battle is different
under on, apart from the tables having moved. A scene.bin scene (the game's own and other
mods') keeps six enemies and three types.

What stays as in the game (Read from the code; not seen in the game):
  - the first four different drops are given as the game gives them; a fifth or later
    different drop goes straight to the inventory with the spoils (the log says so, below);
  - one action can show up to 255 results (the game: 128) and 127 display records (the
    game: 64); the log's headroom line says how close a battle came;
  - a disintegrate death normally takes a slot of the game's list of ten; past that
    list's reserve of 4 free slots the actor plays the plain death instead (one log line
    a battle);
  - Knights of the Round and the other summons, and every magic routine, reach all 11.

What it changes in the game's code. Every place is checked byte for byte against the
game's exe before anything is written; if any is not as the exe has it (another mod's
patch), none is changed, the log names it, and battles keep the game's tables:
  - the battle's tables move at start-up (those FFNx takes the addresses of from the game's
    code) and at the first kernel load (the rest): every operand that names one is
    rewritten to name the DLL's table (no instruction changes length);
  - with `on`, the loop bounds, masks and index checks of the battle's core, menu, flow,
    set-up, targeting, cursor, hit loops, magic and summon routines are raised from 10 to
    15 actors (the "several targets" mask from 0x3ff to 0x7ff0 for enemies);
  - the AI interpreter and its runner are DLL copies, 16 actors wide;
  - FFNx's own code is not changed: it reads the DLL's tables where the game's code names
    them. FFNx names an attacker's external sounds and voices only for actors 4 to 9 (see
    "Beside FFNx" in FF7_SpellExt_Enemies_README.txt).

Testing: put a scene of 7 to 11 rows in your SpellExtConfig\scenes folder (Enemies
readme), set enemies = on, breaking_limits = on and more_enemies = on, start the game and
use test_battle. Start with moved: the game's own battles must play as before.


--- Party limits ----------------------------------------------------------------------

For whom: whoever wears something with break_limit = hp, mp or stats (see "Limits for the
wearer only"), or with party_limits_for = everyone the whole party. "The member" below is
one of those.

equipment_break_max_hp = 10000 to 99999 and equipment_break_max_mp = 1000 to 9999
  (above 32767 HP: see "More than 32767 HP" as well)
  - Nobody gets stronger by this alone. The maximum is the member's own HP or MP plus what
    gear and materia add, as ever; only the stop at 9999 or 999 moves. 9999 HP with HP Plus
    +50% are 14998.
  - Healing goes up to the new maximum, in and out of battle, and a full healing is full.
  - A hit on the party takes no more than it does without these keys. (One exception: with
    HP<->MP on and equipment_break_max_mp set, a hit can take up to 9999 instead of 999, as
    such a member can now have up to 9999 HP.)
  - The materia HP<->MP: the HP of such a member count as 9999 at most before the two are
    exchanged, so the MP are never above 9999.
  - Numbers of five digits are drawn a little closer together and take more room than the
    game's windows were made for. In the menu the first digit stands against the letters
    "HP"; with the Enhanced Stock UI's battle layout it stands on the window's left edge.
  - Gameplay Tweaks' "Break Damage/HP Limit" can stay as it is. With its value 6
    ("Unlimited Damage and HP") MP restored by one hit in battle stop at the MP limit for
    enemies.

equipment_break_max_stats = 256 to 999
  - Works with or without the other two. Vitality, spirit, dexterity, luck and the defenses
    stay as the game has them.
  - Nobody gets stronger by this alone here either: strength is base, sources, gear and
    materia added up; only the stop at 255 moves. With the game's own gear and full sources,
    attack comes to about 520 and magic attack to about 930 (four Magic Plus).
  - The damage grows with it, and very large hits no longer turn into small or negative
    ones. A hit on an enemy is still held to enemy_damage_limit: with 9999 there, much of
    the gain does not show.
  - The Status page shows the true figures. Throw, transformations and healing magic in the
    menu use them too. A battle script reads 255 at most, and a figure it writes counts as
    written.
  - Equipment that adds more than 255 to one figure in all counts in full (the game loses
    256 of it). A bonus counts as 0 to 255: in another mod's kernel a minus is kept as a high
    number (-5 as 251), and strength or magic would gain 251 from it.
  - The mod New Threat 2.0 changes the damage formula. Its rules are kept: criticals +50%,
    the back row a fifth less, Defend and Barrier a third less, Sadness 5%. The log says
    when it was found.

Saves. The save keeps the game's own base figures and sources; the higher maximum is worked
out again whenever the game works out a member. Played with the keys off or without SpellExt, a
member's HP and MP are cut to 9999 and 999 the next time that happens; with the keys on again
the higher maximum is back at once, and only the present HP and MP have to be healed.

What it changes in the game's code: 28 places for HP and MP (one item: all or none) and,
apart from them, those for strength and magic (all or none). Each is checked byte for byte
first; if one is not as the exe has it (another mod's patch), that item is not on and one
line in the log says where. Seen in the code and in tests outside the game only so far.

--- More than 32767 HP ----------------------------------------------------------------

equipment_break_max_hp = 32768 to 99999
  The game keeps HP in numbers that end at 32767. A member whose maximum is above that has a
  share there instead, out of the game's own maximum for him (9999 at most), and SpellExt
  keeps the real HP beside it. You see the real numbers; bars and colours are right. Members with
  a maximum of 32767 or less are as before.
  - Getting there: base HP is 9999 at most, so 99999 takes 901 percent more, from HP Plus and
    hp_percent together, and break_limit = hp (or party_limits_for = everyone).
  - Put on, the gear raises only the maximum. Taken off, present HP are cut to the ordinary
    maximum, 9999 at most (with Gameplay Tweaks' values 2, 4 and 6: 19998); putting it on
    again does not bring them back.
  - Items, inns, field scenes, the menu's magic, the Cat's Bell, the G-Bike and the Battle
    Square's handicap count with the real HP. Phoenix Down gives a quarter of the real maximum.
    An item that heals 500 heals 500: a small part of so many HP.
  - In battle too: hits, healing, Regen, Poison, drains, percentages, the limit gauge, KO and
    raising, transformations, the merged party, enemies' scripts, the Battle Square and Gameplay
    Tweaks' In-Battle PHS. Nothing raises him above this number: a transformation that doubles
    60000 ends at it. The gauge fills by the part of his maximum a hit takes, so more HP fill
    it more slowly. Lucky 7s need 7777 real HP.
  - Enemies' hits stay at 9999 at most (see party_hit_limit below for more).
  - While a number runs up or down in the battle's window it is about right, then exact.
  - Members with a maximum of 32767 or less, waiting or beside him, keep true numbers. At a
    battle's end nobody keeps more HP than his own maximum in that battle. A level gained there raises the maximum, not
    the HP.
  - The save is an ordinary one: no HP above 9999 for such a member, and the same share of
    health. The real HP stand in four bytes of his record the game does not use. Without
    SpellExt, or with a lower number here, the save loads as ever; 50000 of 99999 are then
    about 5000 of 9999. Coming back, the present HP follow what happened in between, in proportion.
    So one who had fewer than about 10 real HP and was healed fully in a session without
    SpellExt comes back in proportion, not full: from 1 HP with about 10000 of 99999, from 5
    with about 50000. Heal him once more.
    (A member who had between 10000 and 32767 HP in between may come back with too many, his
    maximum at most.)
  - All or nothing: 55 places, each compared first. If one is not as expected (another mod's
    patch), 32767 stays the limit and one line in the log says where.
  - Enhanced Stock UI has no room for a fifth digit in the battle's window: it stands 3 pixels
    over the window's left edge, as with 10000 to 32767 HP.

party_hit_limit = off (default) or 10000 to 99999
  How much one hit of an enemy takes from a party member; needs breaking_limits and
  equipment_break_max_hp. Without the line the game's limit stays, 9999 (or what Gameplay
  Tweaks' option makes of it; a number below that changes nothing): an attack that works out
  at 40000 takes 9999. With 99999 it takes 40000. It changes nothing for a member who cannot
  have more than 9999 HP (such a hit kills him in any case), nothing for MP, for healing or
  for what the party does to itself, and no enemy gets stronger numbers: only attacks that
  already work out above 9999 differ. Your battles get harder with it. Not used with Gameplay
  Tweaks' value 6 of "Break Damage/HP Limit", where a hit on the party has no limit at all.
  Tested outside the game; not yet seen in it.


--- Testing it ------------------------------------------------------------------------

wide_skeletons = all sends EVERY battle model and animation through the new code. A
battle with the game's own enemies and party should then look and play exactly as
without it: if it does, the new code does what the game does. The log says, once per
model and animation (at most 32 lines of each kind a run):
  wide_skeletons: actor N's model (B bones) is drawn with the DLL's bone tables ...
  wide_skeletons: an animation of T tracks (B bones), F frames, decoded by the DLL's loop ...


--- Limits for the wearer only --------------------------------------------------------

break_limit = hp, mp, stats, damage, attack, magic   (any of the six, or none)
  A key for a section of FF7_SpellExt_Weapons.ini, _Armour.ini, _Accessories.ini and
  _Materia.ini: whoever has that thing equipped passes these limits, nobody else.
      hp       needs equipment_break_max_hp
      mp       needs equipment_break_max_mp
      stats    needs equipment_break_max_stats
      damage   needs equipment_break_max_damage
      attack   the attack half of stats: strength and attack; needs equipment_break_max_stats
      magic    the other half: magic and magic attack; needs equipment_break_max_stats
  Attack is made of strength and the weapon, magic attack of magic and the gear: so each word
  lifts the stat with the figure made of it.
  With party_limits_for = everyone all but damage do nothing (everybody has those limits);
  damage is always for the wearer only.
  An example. In the game file:
      breaking_limits = on
      equipment_break_max_hp = 32767
      equipment_break_max_damage = 9999999
  and in the weapon file, in the section of a weapon:
      break_limit = hp, damage

  - It works from the weapon, the armour, the accessory (with Gameplay Tweaks' "Two
    Accessories" from both) and any materia in a slot, at any level. The same word twice
    is the same as once.
  - It lifts a ceiling and gives nothing: 7000 HP stay 7000 HP.
  - Taken off, the member's maximum is the game's again at once and present HP or MP above
    it are cut. Nothing of it is kept in the save.
  - The materia HP<->MP: mp lifts the figure that becomes the member's HP. hp does nothing
    for such a member: the HP count as 9999 at most before the exchange.
  - The attack that merges the party into one member (additional effect 0x10) takes the mean
    of all. Above 255 it goes only for a member with stats (or attack, magic, for that half); for another the others' figures
    count as 255 at most.
  - A field script that changes somebody's gear shows at the next battle or visit to the
    menu.

damage
  - Counts for every action of the wearer that takes HP from an enemy: attacks, spells,
    limits, summons, items, thrown weapons, counters, and fixed_damage and potency of
    SpellExt's own spells and commands. Not for healing, not for MP taken, not for hits on
    the party, not for enemies.
  - Hits that take a share of the enemy's HP are lifted as well.
  - The number on the screen is whole, up to seven digits.
  - The hit has to be that strong first. Above 524287 the game's own sum overflows unless
    equipment_break_max_stats is on.
  - A ceiling 1 to 3 below a multiple of 65536 (65535, 131071, 1048575, ...) is held a
    little lower (65532, 131068, 1048572): the game writes a miss as such a number. The log
    says so. The same goes for enemy_damage_limit.
  - Without Gameplay Tweaks' damage option everybody's limit is enemy_damage_limit. If it is
    as high as equipment_break_max_damage, the word changes nothing; the log says so. For
    "the wearer only", set enemy_damage_limit = 9999.
  - With Gameplay Tweaks' "Break Damage/HP Limit", values 1 to 4, everybody has that mod's
    limit (99999, or only once a level-4 limit is learned) and its numbers; the wearer goes
    past it. With values 5 and 6 nobody has a limit and equipment_break_max_damage is not
    used. With values 2, 4 and 6 everybody's maximum HP can reach 32767, with or without a
    break_limit = hp.


--- More attack or magic attack for the wearer -----------------------------------------

attack_percent = N         (-90 to 1000, without a % sign, or none; on a materia also a list)
magic_attack_percent = N   (the same for magic attack)
  A key for the same four files: whoever has that thing equipped has N percent more of the
  Attack (Magic atk) the Status page shows. NOT Attack%, the chance to hit.

      attack = (strength + weapon, as everything else has made it) x (100 + every percent worn) / 100

  - Cut to a whole number, then held to 255, or for whoever wears break_limit = attack (magic,
    stats) to equipment_break_max_stats.
  - It goes into battle with the member and counts wherever attack and magic attack do. Throw is
    made of strength and the thrown weapon: no percent of it.
  - In the log:
      attack percent: on: N thing(s) have attack_percent, the first is ...
      attack percent: NOT on: the code at 005cb670 is not the expected one: ...
      attack percent: slot S (character C): N percent more attack, which is A now   (a battle begins)


--- More HP or MP for the wearer -------------------------------------------------------

hp_percent = N   (-90 to 1000, without a % sign, or none)
mp_percent = N   (the same for MP: see "The same for MP" below)
  A key for a section of FF7_SpellExt_Weapons.ini, _Armour.ini, _Accessories.ini and
  _Materia.ini: whoever has that thing equipped has N percent of the base HP more as maximum
  HP; below 0, less. Off without a line. It needs no key in the game file.

  The sum:
      maximum HP = base HP x (100 + HP Plus + every hp_percent worn) / 100
  - Base HP: what the character has by level alone, 9999 at most.
  - HP Plus: what the materia of the game or of another mod add at their levels, 100 at most
    all together (the game's rule; New Threat 2.0's HP Plus gives 25 each).
  - hp_percent: every piece worn is added, without a limit: weapon, armour, accessory (with
    Gameplay Tweaks' "Two Accessories" both), each materia in a slot. Two of the same count
    twice.
  - A materia can have a number for each level, up to 20:
        hp_percent = 50, 100, 150, 200, 300
    One number is the same at every level; a shorter list keeps its last number. The numbers
    that count, and that the table below means, are those of the levels reached.
  - Nothing is a percentage of a percentage, and the order does not matter.

      base HP   HP Plus   hp_percent   maximum HP with break_limit = hp   without it
      5000      0         50           7500                               7500
      8000      0         50           12000                              9999
      8000      50        50           16000                              9999
      8000      50        50 and 25    18000                              9999
      9999      100       100          29997                              9999
      9999      100       128          32767                              9999
      8000      0         -50          4000                               4000

  - The limit stays: 9999, or for whoever wears something with break_limit = hp the number of
    equipment_break_max_hp. For 32767 a character with 9999 base HP needs 228 percent in
    all, one with 8700 needs 277, HP Plus counted in.
    With the value 2, 4 or 6 of Gameplay Tweaks' "Break Damage/HP Limit" the 9999 is gone for
    everybody, with break_limit or without, and the last column above does not hold:
        no hp_percent worn                             19998 at most (9999 base HP, HP Plus 100)
        with hp_percent                                22767 at most
        with hp_percent, and equipment_break_max_hp
          or equipment_break_max_mp in the game file   32767 at most
    (22767: without these keys the game's own routine does the healing outside battle, and it
    cannot count further. Above 32767 only a wearer of break_limit = hp comes.)
  - An example. In the game file:
        breaking_limits = on
        equipment_break_max_hp = 32767
    and in the materia file, for the game's own HP Plus:
        [1]
        break_limit = hp
        hp_percent = 100
    or in the armour file, for a new one with a price to pay in another place:
        [384]
        name = Titan Guard
        base = 0
        description = Maximum HP +150%, breaks the limit
        break_limit = hp
        hp_percent = 150
    or in the weapon file, strong but costly:
        [320]
        name = Blood Edge
        base = 0
        power = 200
        description = Halves maximum HP
        hp_percent = -50
  - Put on, it raises only the maximum: the present HP stay and can be healed. Taken off, the
    maximum is lower at once and present HP above it are cut; putting it on again does not
    bring them back. This is the game's own rule, as with HP Plus.
  - The maximum is never below 10 (the game's rule).
  - The materia HP<->MP: the raised figure becomes the member's MP, 9999 at most, as with HP
    Plus. The HP of such a member are not raised.
    One case is different, and it is Gameplay Tweaks' own: with its values 2, 4 and 6 and
    without equipment_break_max_hp such a member has up to 19998 MP from HP Plus alone. As soon
    as he wears any hp_percent, also one below 0, or a break_limit = mp that counts, it is 9999
    at most for him too.
  - A level gained while waiting in the PHS adds the rise of the base HP to the present HP, as
    in the game, now up to 32767 at most.
  - Nothing is written into the save but what the game writes anyway (above 32767 HP: four
    unused bytes more, see "More than 32767 HP"). Without the DLL the
    member has his ordinary maximum again.
  - Taking hp_percent lines out is safe at any time as long as equipment_break_max_hp stays on.
    IMPORTANT only when you take SpellExt itself out, or that key together with the lines: open
    the PHS once before the next battle. It cuts the HP of all who wait to their ordinary
    maximum. Somebody who waits with nearly 32767 HP and gains a level before that would come
    back with HP below 0. Without SpellExt he stays below 0 until he has been healed fully
    several times.
  - Hits that take a share of maximum HP, Regen and Poison grow with it, and the limit gauge
    fills more slowly: the game counts all of them by the maximum.
  - Where it shows: beside the character's HP in every menu, in battle, and among those who
    wait in the PHS. For a materia the Materia menu and the shop's Sell list name it under
    "Equip effect" (MaxHP +200%), with the number of its level; see
    FF7_SpellExt_Materia_README.txt. For gear Equip and the shop compare no HP or MP before
    you put a thing on, so write it in the description.
  - An item (FF7_SpellExt_Items.ini) is not worn and cannot have it.

The same for MP:
    maximum MP = base MP x (100 + MP Plus + every mp_percent worn) / 100
  - Everything above holds for it, with these numbers: base MP 999 at most; MP Plus 100 at
    most all together; the limit 999, or for whoever wears something with break_limit = mp
    the number of equipment_break_max_mp (9999 at most). Never below 10.
      base MP   MP Plus   mp_percent   maximum MP with break_limit = mp   without it
      400       0         50           600                                600
      400       50        50           800                                800
      600       0         300          2400                               999
      999       100       800          9990                               999
      500       0         -50          250                                250
  - There is no 32767 to mind and nothing to do before SpellExt is taken out: the game itself
    cuts present MP to the lower maximum.
  - With the materia HP<->MP the raised figure becomes the member's HP.

Scenes that bring the party to 1 HP: most field scripts that do this take 10000 and give 1
back; New Threat's mkt_ia takes 9999 and gives nothing, so that member ends at 0. With
equipment_break_max_hp on (or with an hp_percent where Gameplay Tweaks raised the limit), such
an amount takes all HP, also above 10000. Every other amount a scene takes is as before.


--- Log lines -------------------------------------------------------------------------

At start-up, one of:
  breaking limits: wide_skeletons on: battle models above 48 bones (up to 127) are drawn
      with the DLL's bone tables, their animations decoded by the DLL's loop (calls at
      0042fab2 and 005e83c2); the game's effects see their first 49 bones (count kept at
      00424b8a)
  TESTING AID on: wide_skeletons = all: every battle model is drawn with ...
  breaking limits: on; wide_skeletons off: battle skeletons keep the game's limit of 48 bones
  breaking limits: off (breaking_limits is not on): wide_skeletons is not taken; ...
  breaking limits: wide_skeletons NOT on (see the line above): nothing patched; ...
No line at all when neither key is in the game file.

With model_skinning asked for, at start-up, one of:
  model_skinning: on: a battle model's skins\<first two letters of its parts>.skin is honoured
      , from <game>\direct\skins\ first, then SpellExtConfig\; before both an enemy's own
      enemies\<folder>\model\model.skin
  model_skinning: NOT on: it needs breaking_limits = on and wide_skeletons on (the call at
      0042fab2): no skin file is read
In a battle (at most 64 of the first three kinds a run):
  model_skinning: skins\rt.skin taken: 3 vertices in 1 part(s) of a model of 23 bones
  model_skinning: skins\rt.skin refused whole, nothing is written: <why> (line N)
      (an enemy's own: SpellExtConfig\enemies\<folder>\model\model.skin in both lines)
  model_skinning: a model of 23 bones has no skin: <why>; part sets looked at N, without a
      set N, without data N, without a name N; first name '...', first stem '...'; file
      'skins\rt.skin' did not open
      (once per model per battle. <why> "no file for it" is the usual case: a model with no
      skin file. Read the file's name here if you expected one to be taken.)
  model_skinning: this battle: 1 skin file(s) in use; V vertices rewritten in D model draws
      of N; S draws skipped (determinant near 0); the largest move from a vertex's place
      in its file was U units
The last is one line a battle, at its end.

With field_limits asked for (breaking_limits and field_limits on), at start-up, before the
driver's entry line:
  field limits: start-up half: 1645 operands of the tables the driver takes from the
      game's code (...) now name the DLL's tables (A-B); the rest at the first kernel load
  field limits: NOT on: the game's code at A (what) is not as the exe has it (another
      mod's patch?): nothing moved; fields keep 16 models and 48 entities
then, at the first kernel load, one of:
  breaking limits: field_limits on: a field holds up to 32 models (the game: 16; 32 is the
      most FFNx keeps) and 255 entities, numbers 0-254 (the game: 48): 1831 operands, the
      6 LINE owner reads, the talk detector's frame (36 words) and 5 loop bounds changed;
      the info room is the field registry's table (or: this feature's copy)
      (and two lines with each table's address, and one on the field reader's call)
  breaking limits: field_limits NOT on: <why> at A: fields keep 16 models and 48 entities
      (; the start-up half stays (the tables the driver reads are the DLL's))
  breaking limits: on; field_limits off: fields keep 16 models and 48 entities
  breaking limits: off (breaking_limits is not on): field_limits is not taken; ...
  breaking limits: the game file now asks for field_limits on; it is off for this run
      (taken at start-up): restart the game for the change      (at a later reading)
No line at all when field_limits is not in the game file.
As a field is read (at most 64 of each a run):
  field <name>: N models (script H), E entities: above the game's 16 / 48; this run holds
      32 and 255
  *** field <name>: N models (script H); this run holds 32: models past 32 overrun FFNx's
      tables and the talk detector (...); it is loaded as the game would ***
Tripwires (once a run; they should never appear: say so if one does):
  *** field limits: model record bytes past the previous field's models were written ...
  *** field limits: the game's old <table> at A changed after it was moved: a place that
      writes it was not moved ***

With more_enemies asked for, at start-up, some of:
  more enemies (moved): start-up half: N of M rows written (...): the DLL's tables at A-B;
      the rest at the first kernel load
  breaking limits: more_enemies on: R rows checked, W written: ... (actors 0-14, enemy rows
      0-10) ...
  more enemies: NOT moved: <why> ... battles keep the game's tables
  breaking limits: on; more_enemies off: battles keep the game's tables
  breaking limits: off (breaking_limits is not on): more_enemies is not taken; battles keep
      the game's tables
  breaking limits: the game file now asks for more_enemies on; it is off for this run
      (taken at start-up): restart the game for the change      (at a later reading)
In a battle and at its end:
  more enemies: spoils: item N is a different drop past the battle's 4: it goes to the
      inventory with the spoils
  more enemies: death held to plain (battle N): actor A's disintegrate death found F of S
      slots of the 10-list free (4 kept for fades and moves): it plays the plain death
  more enemies: battle N headroom (...): results in one action R (room 256; the game's 128),
      display records in one action D (room 128; the game's 64), ... canary: ...
With one of equipment_break_max_hp, _mp and _stats asked for, at start-up, some of:
  party limits: on, 28 places: maximum HP 32767, maximum MP 9999, worked out at each rebuild
      (the save keeps the game's base numbers)
  party limits: more than 32767 HP on, 55 places, in battle too: maximum HP 99999; the save
      keeps the same fraction of the game's own maximum, and the real HP beside it
  party limits: more than 32767 HP NOT on: the code at A is not the expected one: nothing is
      changed for it, equipment_break_max_hp = 99999 counts as 32767
  party limits: one hit of an enemy takes up to N HP from a party member who can have more
      than the game's limit (without party_hit_limit: that limit)
  party limits: party_hit_limit is not used: it needs breaking_limits = on and
      equipment_break_max_hp      (or: with Gameplay Tweaks' value 6 ...)
  game file line N: party_hit_limit must be off or a number from 10000 to 99999: off is used
  party stats: on, N places: strength with attack and magic with magic attack up to 999 ...
  party limits: NOT on: the code at A is not the expected one: nothing is changed, ...
  party stats: NOT on: the code at A is not the expected one: nothing is changed, ...
  party stats: New Threat 2.0's damage formula found (criticals, back row, Defend, Barrier,
      Sadness): its rules are kept
  party limits: off (breaking_limits is not on): equipment_break_max_hp and
      equipment_break_max_mp are not used
  party stats: a hit on an enemy is still held to N: raise enemy_damage_limit for the attack
      above 255 to show
  game file line N: equipment_break_max_hp must be off or a number from 10000 to 99999: off
      is used      (and the same for the others)
  game file line N: party_max_hp is called equipment_break_max_hp now: write that name; the
      line is not read      (and the same for the others)
  party limits: the game file now says something else about ...: they are read at start-up
      only, restart the game for the change      (at a later reading)
With one of the four equipment_break_max_ keys or a break_limit somewhere, some of:
  limit breakers: equipment_break_max_hp, ... count only for a member wearing something with
      that word (N thing(s) have one); for the whole party: party_limits_for = everyone
  limit breakers: damage on, N places: a hit on an enemy by whoever wears something with
      break_limit = damage goes up to M
  limit breakers: damage NOT on: the code at A is not the expected one: nothing is changed, ...
  limit breakers: damage NOT on: Gameplay Tweaks' "..." (value 5 or 6) lets every hit go
      further already: equipment_break_max_damage is not used
  limit breakers: N thing(s) say hp, mp, stats, attack or magic, but party_limits_for is everyone: these
      words do nothing, ...
  limit breakers: item N (its name) says damage (...), but equipment_break_max_damage is not
      on: that word does nothing
  limit breakers: nothing has break_limit = mp: nobody passes that limit by
      equipment_break_max_mp
  limit breakers: equipment_break_max_damage (M) is not above the damage limit everybody
      has ...
  equipment_break_max_damage = 65535: 65532 is used (a hit of just 65535 looks to the game
      like a miss)      (or enemy_damage_limit)
  game file line N: party_limits_for must be equipped or everyone: equipped is used
  limit breakers: off (breaking_limits is not on): ...
As a battle begins, one line for each member it counts for:
  limit breakers: slot 0 (character 3) breaks: hp damage
With an hp_percent or mp_percent in one of the four files, or with equipment_break_max_hp:
  hp percent: on: N thing(s) change the maximum HP of whoever wears them, the first is item
      384 (its name) with 50 percent of the base HP
  hp percent: the maximum still ends at 9999: for more, equipment_break_max_hp ...
  hp percent: NOT on: the code at 005cb50f is not the expected one: nothing is changed, ...
  hp percent: the code at 00431817 (levels of whoever waits in the PHS) is not the expected
      one or cannot be written: ... (another mod is there: whoever wears an hp_percent has
      22767 maximum HP at most; said with equipment_break_max_hp alone, too)
  to 1 HP: on: a scene that takes 9999 or 10000 HP takes all of them, also above 10000
  to 1 HP: NOT on: the code at 0061faba is not the expected one: nothing is changed, ...
  mp percent: on: N thing(s) change the maximum MP of whoever wears them, the first is materia
      128 with 50/100/150/200/300 percent of the base MP
  mp percent: the maximum still ends at 999: for more, equipment_break_max_mp ...
  percent menu: 13 of 13 places: the Materia menu and the shop's Sell list show what ...
  percent menu: the code at 0070b81a ... is not the expected one: ... (another mod is there:
      what the line names is not shown; the percentages count all the same)
  percent menu: materia 44 (Enemy Skill): its hp_percent or mp_percent counts, but its panel
      in the menu has no room to show it
  weapon file line N: hp_percent takes a whole number from -90 to 1000, ... (or mp_percent;
      or armour, accessory, materia; the line is not read)
  materia file line N: materia 100 has 3 level(s), but hp_percent gives 5 values: the ones
      after level 3 are not used      (N: where its section begins)
  item file line N: hp_percent and mp_percent are for weapons, armour, accessories and
      materia; ...
  hp percent: slot 0 (character 3): 50 percent of 8000 base HP, maximum HP 12000
  mp percent: slot 0 (character 3): 300 percent of 600 base MP, maximum MP 2400
      (as a battle begins, for each member it counts for)
The wording is the DLL's own; the numbers vary. Read from the code; not seen in the game.
