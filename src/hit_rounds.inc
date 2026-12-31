/* hit_rounds.inc - (hit rounds) `hits_on_every_target = yes` for a spell or a summon of the spells file: each hit of a record of several
   (additional_effect 0, additional_modifier N) at EVERY target, as the limits' key of that name. Included just before
   every_target_pick_hook, whose call (005d9dc8, one hook for both) asks hit_rounds_pick first. Nothing here runs and nothing is
   patched unless a spell has the key.
   Read from the code: FUN_005d9940 works a cast out in groups, each with a display record of its own: the cast; the targets a
   Reflect sent it on to; each further cast of a Quadra Magic (action[0x2b] of them left), at what the last pick left alive. Per
   group action[0x2c] counts down from action[0x3f], the hits, and per hit one target is picked at 005d9dc8; the game's own summons
   (type 3) skip the pick, and so strike everyone. An extended summon is carried out as magic, type 2 (action_setup_hook), like every
   extended spell: cast by a party member or an enemy, by W-Magic, W-Summon, Mime, a counter or a Final Attack.
   Whether there is room is settled at a group's first hit and kept for the whole group, so no group is half one way: the group's
   results (64 at most, EVERY_TARGET_MAX), and the action's list of results, which must also hold the casts still to come. A group
   without the room is the game's own: each hit at one target, picked at random. So is one more: a spell aimed at ONE target under
   Quadra Magic. FUN_005dc390 then puts the whole side in the mask, for the game to pick from; the cast was not at everyone. */
#define HIT_ROUNDS_MAGIC        2            /* action[10] of an extended spell or summon being carried out */
#define HIT_ROUNDS_SIDE         0x0c         /* action[0x14], the target flags: several at first (4), one or all (8) */
#define HIT_ROUNDS_ALWAYS       0x04         /* ... of these only the first: always the whole side */
#define HIT_ROUNDS_ABSORB       0xc0         /* action[0x24]: HP or MP absorb is linked: a few results more, for the caster */
#define HIT_ROUNDS_SPARE        4
#define HIT_ROUNDS_LINES        40           /* log lines per run of the game */
#define ADDR_ROUNDS_USED        0x009aeaa0u  /* int: the action's results so far, each group's end mark counted */
static struct {
    int whole;                  /* the group being worked out: 1 every target with each hit, 0 the game's pick */
    LONG said;
} hit_rounds;

/* Whether `hits` hits at `n` targets each fit an action with `used` results out of `most`, `casts` more casts like it to come. */
static int hit_rounds_room(int used, int n, int hits, int casts, int spare, int most)
{
    return used + n * hits + 1 + casts * (n * hits + 1) + spare <= most;
}

static BOOL enemy_rounds_has(const int *action);    /* (enemy rounds) an enemy's attack whose [attack] section has the key */

/* (enemy rounds) Which hit (0 on) of such an attack is being worked out, each at every target; -1: another action, or the game's pick. */
static int hit_rounds_enemy_hit(const int *action)
{
    return action && hit_rounds.whole && action[ACT_TURN_HITS] >= 2 && enemy_rounds_has(action) ? action[ACT_TURN_HITS] - action[0x2c] : -1;
}

/* The pick's call: TRUE if this hit is at the whole of `mask`. */
static BOOL hit_rounds_pick(const int *action, int mask)
{
    unsigned targets = (unsigned)mask;
    int spell, n, hits, casts, used, most, one;
    const char *what = "spell";

    if (!action || (hits = action[ACT_TURN_HITS]) < 2)
        return FALSE;
    if (enemy_rounds_has(action))
        what = "enemy's attack";
    else if (action[ACT_COMMAND_TYPE] != HIT_ROUNDS_MAGIC || (spell = ext_index(action[ACT_ATTACK_ID])) < 0 || !spells[spell].hits_every)
        return FALSE;
    if (action[0x2c] == hits) {         /* the group's first hit */
        n = every_target_count(targets, battle_limits_actor_end());
        casts = action[0x2b] > 1 ? action[0x2b] - 1 : 0;
        used = *(const int *)ADDR_ROUNDS_USED;
        most = battle_limits_results_most();
        one = action[0x2b] && (action[ACT_TARGET_FLAGS] & HIT_ROUNDS_SIDE) != HIT_ROUNDS_ALWAYS &&
              every_target_count((unsigned)action[0x25], battle_limits_actor_end()) < 2;
        hit_rounds.whole = !one && targets == (targets & battle_limits_actor_mask()) && every_target_fits(n, hits, battle_limits_actor_end()) &&
                           hit_rounds_room(used, n, hits, casts, action[ACT_FLAGS] & HIT_ROUNDS_ABSORB ? HIT_ROUNDS_SPARE : 0, most);
        if (InterlockedIncrement(&hit_rounds.said) <= HIT_ROUNDS_LINES) {
            if (hit_rounds.whole)
                log_line("hits on every target: %s %d, actor %d: each of its %d hits at all %d target(s) (mask %04x), %d results",
                         what, action[ACT_ATTACK_ID], action[ACT_ACTOR], hits, n, targets, n * hits);
            else if (one)
                log_line("hits on every target: %s %d, actor %d: aimed at one target and cast %d more time(s) (Quadra Magic): each hit at one "
                         "target, as the game picks", what, action[ACT_ATTACK_ID], action[ACT_ACTOR], casts);
            else
                log_line("hits on every target: %s %d, actor %d: %d hits at mask %04x, %d results made and %d more cast(s) to come: no room (%d a "
                         "group, %d an action): each hit at one target, as the game picks",
                         what, action[ACT_ATTACK_ID], action[ACT_ACTOR], hits, targets, used, casts, EVERY_TARGET_MAX, most);
        }
    }
    return hit_rounds.whole;
}

static void every_target_install(void);

/* The spells file has been read: with the key in it, the pick's call is hooked (once a run; the limits hook it too) and one line
   names the spells. A record without several hits has nothing to share out: said, and the key does nothing. */
static void hit_rounds_loaded(void)
{
    char list[24 * 8 + 8];
    int i, n = 0, count = 0;

    list[0] = 0;
    for (i = 0; i < spell_count; i++) {
        const BYTE *record = spells[i].record;

        if (!spells[i].hits_every)
            continue;
        if (record[REC_ADDITIONAL_EFFECT] != 0 || record[REC_ADDITIONAL_MODIFIER] < 2 || record[REC_ADDITIONAL_MODIFIER] == 0xff)
            log_line("spell %d has hits_on_every_target, but not several hits (additional_effect = 0, additional_modifier = 2 or more): the key does nothing",
                     spells[i].id);
        if (count++ < 24)
            n += wsprintfA(list + n, " %u", spells[i].id);
    }
    if (!count)
        return;
    every_target_install();
    log_line("hits on every target: %d spell(s) with the key:%s%s%s", count, list, count > 24 ? " ..." : "",
             every_target_live ? "" : ": NOT on, their hits are at random targets as the game picks");
}
