# How to make a pincer battle

A pincer is a battle with enemies on both sides of the party. The game has its own rules for it, and with this DLL change a battle of your own gets the same rules. Not seen in the game yet: read from the code and tested offline with the game's own code.

## What you write

In your scene file (`SpellExtConfig/scenes/NAME.ini`):

    [scene]
    number = 1901                ; a free scene number; the battle is number x 4 + formation = 7604
    enemies = geezard, bite_bug

    [formation 0]
    stage = 79
    camera = 29:0                ; the cameras of one of the game's own pincers
    kind = pincer
    rows = geezard:-900,0,-3000:1  geezard:900,0,-3000:1  bite_bug:0,0,3000:1
    next = none

One row is `enemy:x,y,z:row:cover`. **The third number, z, is the side:**

- z below 0: in front of the party
- z above 0: behind the party

That is all. You do not set any flag; the DLL does it from z. Do not put an enemy at z 0 (it would count as in front).

A big enemy in two parts is the same thing with two rows, one on each side:

    rows = body:0,0,-6500:1  tail:-1500,0,5000:1

## Good numbers

- The party stands between z -200 and 200, at x -1600, 0 and 1600. In the game's own pincers the enemies stand 2,000 to 6,000 away; 3,000 is usual.
- **Cameras:** use those of a pincer battle. A normal battle's cameras look only at the front. Some of the game's: `2:0`, `6:0`, `29:0`, `44:2`, `130:0`, `177:2`. For places farther away than theirs, check that each enemy is in the picture and above the command window.
- 1 to 6 enemies in all; up to 11 with `more_enemies = on`. Any split between the sides.

## What the game then does

- **An enemy hits a member from behind** when it stands on the other side from the one the member last attacked. That blow is doubled, and the member turns round, so the next blow from there is a normal one.
- **"All enemies" is one side.** In the menu, left and right change the side. A spell on all that did not come from a chosen side takes one side by chance.
- **Nobody can run away** while both sides have an enemy to fight. When one side is empty, running works again.
- **Start:** the enemies' time bars are nearly full, the party's are empty.
- **Rows:** Change does not work and the party has no back row.
- **A summon** shows the side it hits; the other side is hidden for that time.

At the very start of the battle, before a member has attacked, the first blow on them may already count as from behind. The game's own pincers do this too.

## Row and cover numbers

The game compares these over **both** sides together:

- Give the nearest enemies of **each** side the same row number, 1. If one side starts at 2, all of it is "back row": normal weapons do half damage to it.
- If you use cover, use other bits on each side. If the two sides share a bit, an enemy in front can cover one behind the party.

## Later waves

`[waves N]` works. Each enemy belongs to its side from the start, also while it is hidden. A side whose enemies are all still hidden counts as empty: the party can run away, and "all" reaches the other side.

## An enemy that changes sides

A move (`[move NAME]`) may take an enemy over the party. It then belongs to its new side. Turn it round yourself, or it shows its back:

    [move jump_over]
    row 1 = to 0, 0, 4000 | end_face 0        ; now behind the party
    row 2 = to 0, 0, -4000 | end_face 180     ; now in front of it

In a pincer `end_face` can only be keep, 0 or 180.

If you use `party_spots`, keep the party near z 0. The sides are counted from z 0, not from the party.

## A battle that follows with `next`

If one battle of a `next` chain is a pincer, make them all pincers. The kind of the first one stays for the way the fighters stand and turn.

## If it does not work

- The log says `kind = pincer, and every row stands in front of the party` (or `behind`): all z have the same sign, so there is only one side. It still plays.
- Test battle ready to use: **6081** (three enemies on each side), in the SpellExt menu under "Fight: external battles".

## Back attack, side attack, surrounded

These need no change. `kind = back`: put the enemies at z above 0. `kind = side`: put the enemies near z 0; the party is split and stands on both sides of them. `kind = surrounded` has its own rules in the Enemies Readme.
