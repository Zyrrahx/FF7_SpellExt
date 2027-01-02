FF7 SpellExt - custom statuses
==============================

File: FF7_SpellExt_Statuses.ini, in the SpellExtConfig folder. It is optional.
Without it, or without a [name] section in it, nothing in the game is changed.

A custom status is one the game does not have. The one this was written for is
"Zombie": healing hurts, reviving kills, until it is cured. Up to 8 statuses.
The names are yours; nothing in the DLL knows them.

    [zombie]
    bit                  = 16
    name                 = Zombie
    tint                 = 90 30 c0
    healing              = damage
    revive               = ko
    immune               = death death_sentence
    blocked_by           = resist peerless
    inflicted_by_spells  = 3460
    inflicted_by_attacks = 0x0f30 0x0f34
    cured_by_items       = 15 451

A comment starts with ; or # at the start of a line or after a space. Problems
are reported in FF7_SpellExt.log with the line number; a bad line is not used.
The file is read at every start and at "Re-init .ini files" of the SpellExt
menu.
To see what was read: "Check External Statuses" in the SpellExt menu (debug =
true in FF7_SpellExt_Game.ini) lists every status, and OK on one shows all of
its settings and everything that gives it, cures it or keeps it away.
See FF7_SpellExt_Reloading_README.txt.


What it is
----------
bit             REQUIRED. Its place, 16 to 31, another one for each status. A
                battle script reads it at address 4020 + bit (both hexadecimal:
                bit 16 is 4030, bit 17 is 4031 ... bit 31 is 403f).
The word in [ ] is 1 to 23 letters, digits or _, and none of the game's own
statuses.
name            The name the player sees in battle: 1 to 9 letters, digits or
                signs, no accents. Without this line the word in [ ] is shown,
                its first letter a capital, _ as a space, cut after 9 letters
                (doom_two: Doom two). none: no name is shown.
                Many wide letters (WWWWWWWWW) are drawn as wide as they are.


Where the name shows
--------------------
In the place where the game names its own: the small list of the party that
opens while you choose a target for an item or a spell that deals with
statuses (Remedy, Echo Drops, Esuna, Haste ...). For HP items (Potion) that
list shows HP, for others nothing, as ever.
The game shows one name of each member at a time. A custom one takes its turn
after the last of the game's, for as long as each of them stays; alone it
stays on. It appears when the hit is shown, with the colour, and is gone when
the cure is shown, at KO, and at once when In-Battle PHS puts somebody else
in. Enemies are not in that list.

On the Status screen, page Effect, every custom status stands behind the
game's own names, under Attack and under Defend: grey, or white when the
member's gear and materia give it (see "On gear and materia"). name = none:
it is not listed. When the names need more rows than there is room for, the
rows of that page are drawn closer together; what still has no room is left
out, those that are not active first, and the log says so.


What it does
------------
healing         normal (the default) or damage. damage: whatever would give
                the target HP takes as many, and whatever would give MP takes
                MP: spells, items, enemy skills, limits, Regen, HP Absorb and
                MP Absorb, drains, battle_mp. The number is shown as damage.
                It is still held to the limit of a heal, not to the limit of
                a hit on the party.
regen_rate      0 to 1000, percent, default 100: how fast Regen takes HP from
                somebody with healing = damage, against how fast it gives
                them. At 100 one whole Regen takes nearly all of the maximum.
revive          normal (the default) or ko. ko: what would revive, and a full
                recovery (Elixir), kills at once, also somebody immune to
                death. Not somebody who is Peerless or petrified. It counts
                what the attack does, not its name: a mod's cure that also
                revives kills too (New Threat's FullCure).
drain           normal (the default) or reverse. reverse: a drain goes the other way.
                Who has the status GAINS what the drain would take, shown as
                healing, and whoever drains LOSES what they would gain, and
                can be KO'd by it. HP and MP drains, by the party and by
                enemies. In New Threat a drain gives a quarter of its damage,
                so the one who drains loses a quarter. HP Absorb and MP Absorb
                on other attacks stay as they are.
immune          Statuses of the game that do not land on somebody who has this
                one, by name, as in the spell file. When it lands, those he
                already has go. An attack that ignores immunities ignores this
                as well. Without death in this line Death kills as usual.
tint            none (the default), or the body's colour: red green blue, each
                00 to ff. Slow-numb and petrify keep the game's colours; any
                other colour of the game waits until the status is gone.
tint_strength   1 to 100, percent, default 50.
tint_mode       steady (the default) or pulse, as the game's colours come and
                go. With pulse the strength is 50 at least.


Who keeps it away
-----------------
blocked_by      Statuses of the game that keep it away, by name. None unless
                you say so. The game's own Ribbon does not keep it away, unless
                you give it the status, beside all it has already: see the
                example under "On gear and materia".
enemies         not_immune_to_death (the default): an enemy that is immune to
                Death does not get it. all: every enemy can.
One enemy of yours: write the status's name in the `immune` line of its
enemy.ini, beside the game's (immune = death zombie). The word is only known
while this file has a section of that name (with a bit). Take the section or
the file away and it is an unknown status: the enemy is refused, the log names
the line, and the game's own battle plays in place of yours. So a mod whose
enemies say it must bring this file too.
Nothing is shown when it is kept away; the log says why.


Where it comes from, and what cures it
--------------------------------------
A SPELL names it itself, in its section of FF7_SpellExt_Spells.ini, by the
word in [ ], beside the game's statuses or alone:
    status        = zombie
    status_mode   = inflict       ; or cure, or toggle
    status_chance = 25            ; or always
See "Status" in FF7_SpellExt_Spells_README.txt.
A LIMIT of FF7_SpellExt_Limits.ini does it with the same lines, and with status2
as well: see "Your own statuses" in FF7_SpellExt_Limits_README.txt.
For the game's own spells, for enemies' attacks and for items there are the
lists here:

inflicted_by_spells   inflicted_by_attacks   inflicted_by_items
cured_by_spells       cured_by_attacks       cured_by_items
                (Gear and materia: see "On gear and materia" below.)
                Numbers, separated by spaces, or none. NUMBER:CHANCE for a
                chance in percent (0x0f00:50); without it, always. The attack
                also has to hit.
  spells        numbers of the spell file, and the game's (0 to 0x7f), whoever
                casts them, enemies too. When a spell's own section names the
                status as well, the section counts, with its way and its
                chance, and the log says so once.
  attacks       an enemy's own attacks: the id of an [attack] section.
  items         item numbers (15 is the Remedy). A cure listed here works also
                on somebody protected from all the game's statuses it treats
                (a Remedy on who wears a Ribbon).
- The attack stays what it is otherwise. An attack without damage and without
  a status of its own just sets it.
- "Miss" is shown when the chance fails, or when he has it already.
- Nothing else cures it: not Esuna, unless you list it (5).
- KO always ends it. So does the end of the battle.
- With Gameplay Tweaks' In-Battle PHS: who stays keeps it, who comes in is
  clean, also when he had it before he left.


On gear and materia
-------------------
The word in [ ] can stand in these lines, beside the game's statuses or alone:
    status         = zombie    in the materia file and the weapon file
    status_defense = zombie    in the armour file and the accessory file
- A MATERIA with it does nothing alone. Linked with Added Effect in a weapon,
  the member's weapon hits can bring the status; in armour, he is protected.
- A WEAPON with it: the hits of whoever wears it can bring the status.
- ARMOUR and ACCESSORIES with it protect whoever wears them.
- On a weapon, armour or accessory the line REPLACES the piece's own statuses,
  those of its base too: write every one it shall keep. The game's Ribbon that
  also keeps zombie away (one line, in the accessory file):
    [306]
    status_defense = sleep poison sadness fury confusion silence frog small slow_numb petrify death_sentence berserk paralysis darkness zombie
  New Threat's Ribbon keeps more away; there the line is:
    status_defense = sleep poison sadness fury confusion silence haste slow stop frog small slow_numb petrify dual death_sentence manipulate berserk paralysis darkness dual_drain death_force zombie
  Another mod's can differ again: take the names from what it protects against.
  With "status_defense = zombie" alone it would keep only zombie away.
  Weapons and armour have room for one of the game's statuses, as ever.
  In a section [0] to [95] of the materia file the line only adds.
- Weapon hits are Attack and the commands that strike with the weapon (Mug,
  Slash-All, Flash, 2x-Cut, 4x-Cut ...), not spells, items or most limits.
- The chance is the game's own for Added Effect, about 1 in 5 for each hit;
  All, MP Turbo and Flash change it as they change the game's statuses. With
  one of the game's statuses on the same weapon, both come or neither does.
- Protection is complete: nothing brings the status to him, also no attack
  that ignores immunity. It cures nobody who has it already.
- blocked_by, immune and enemies count here as everywhere.
- A name that this file does not have (any more) gives one line in the log;
  the rest of the materia's or gear's line counts.


In the log
----------
    custom status: zombie is on: bit 16 (a battle script reads it at 4030), healing hurts, ...
    custom status: zombie lands on actor 1 (actor 4, action 3888)
    custom status: names in the battle window: on ...
    custom status: names on the Effect page of the Status screen: on
    custom status: 1 piece(s) of gear have one; the first is item 256 (zombie)
    custom status: 1 materia have one for Added Effect; the first is materia 130 (zombie)
    custom status: slot 0 (character 0): his weapon's hits carry: none; he is kept from: zombie
    custom status: NOT on: the code at 005da663 is not the expected one ...
The last one: another mod changed a place this needs. Then nothing of it is
on, and the game is as without the file. "the bodies are not coloured": only
the colour is off. "no names in the battle window": only the names are off.

For modders: the places are 005da663, 005da759, 005da4b8, 005b9f29 and the
table entry 007c2998, each checked before it is used; for the names 006e1830,
006e186d and, in the small form of the window, 006e1e5c, 006e1e99 (the two
calls lead on to whoever had them before). For gear and materia 005cba19 and
005cba33 (every linked pair) and the table entry 008fee80 (a weapon action's
set-up); for the Status screen 007041bd and 007045c8, whose surroundings may
have other places and widths (Enhanced Stock UI), but no other code. A place
that is not as expected switches off its own part only. The status is a bit of
the word at 009ab0e0 + actor x 0x68. None of FFNx 1.26, Gameplay Tweaks 1.78
and New Threat 2.0 uses these places or bits 16 to 31 (read from their files).

Tested outside the game, with the game's own code; not yet seen in the game.
