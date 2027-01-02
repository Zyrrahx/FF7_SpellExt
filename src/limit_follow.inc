/* ==== LIMIT FOLLOW: BEGIN ==== `followed_by = 27 1-1, 28 1-1` in a limit's section: when this limit has been used from the
   battle menu, each character named, if in the party and able to act, follows with that limit of its own, in that order, as an
   action of its own, before anyone else's turn.
   How: the way the game does Added Cut. At the end of the building of the limit's action (the call at 004365ef, which
   command_mime_hook has; the hits are known there, nothing has been shown) FUN_00432687(actor, 3, 0x14, entry, targets)
   queues it, as 0043675d-0043678c does for Added Cut. Priority 3 is taken after the whole display of this action, before every
   menu command (limits 5, others 6) and turn. The game drops it when its actor is dead (FUN_00435789) and does not take it any
   more once every enemy is gone (only priority 0 is taken then). It closes no turn (FUN_00436a5b runs above 4 only), is not
   stored for Mime (004365f4), and the dequeue checks no other status: limit_follow_handler does.
   A follow-up costs nothing: the limit handler (008fee60) leaves gauge, use count and the menu's limit alone for it.
   FUN_005c94d3 finds a party limit's record only among the three entries of the actor's CURRENT limit level (battle record
   +0xac, the records at +0xb4) and reads a NULL one otherwise: limit_follow_lend puts the entry there for that one call.
   No loop: only a limit taken at priority 5 (the menu) has followers; a follow-up (3), Mime (4) and a counter's Mime (1) have none.
   Without the key nothing here acts. No patch of its own but the shared call at 004365ef. */
#define LIMIT_FOLLOW_PRIORITY   3
#define ADDR_QUEUE_ADDED        0x009a9af3u  /* byte a priority: entries ever added; the next one's order number (FUN_0043258a) */
#define FN_LIMIT_FOLLOW_QUEUE   0x00432687u  /* FUN_00432687(actor, priority, command, id, targets): 55 8b ec 83 ec 08 8a 45 */
#define ADDR_FOLLOW_QUEUE_ENTRY 0x009a9884u  /* the entry being built: [0] priority, [1] order, [2] actor (ADDR_COMMAND_QUEUE_ENTRY) */
#define ADDR_FOLLOW_BUILD_ACTOR 0x009aea64u  /* int: the actor of the action being built (ADDR_COMMAND_BUILD_ACTOR) */
#define SITE_FOLLOW_BUILT       0x004365efu  /* e8 fe 06 00 00: call 00436cf2 (SITE_MIME_STORE_CALL) */
/* dead, sleep, confusion, silence, stop, frog, petrified, manipulated, berserk, paralysed, imprisoned */
#define LIMIT_FOLLOW_UNABLE     0x82c04cc5u
#define LIMIT_FOLLOW_LINES      60           /* log lines, a run of the game */

enum { FOLLOW_NONE = 0, FOLLOW_STEP, FOLLOW_REFUSED };
static struct { BYTE live, entry, order; struct new_character *c; } follow_step[3];     /* per party slot: the follow-up queued for it */
static int follow_now;                  /* what the limit command being built is: written by the handler at 008fee60, read at 008fee78 */
static int follow_keys;                 /* limits with the key */
static int follow_lines, follow_why_said;
static struct { BYTE on, entry, record[ATTACK_RECORD_SIZE]; BYTE *slot, *at; } follow_lent;

static BOOL follow_may_log(void)
{
    return follow_lines < LIMIT_FOLLOW_LINES && ++follow_lines;
}

static void limit_follow_battle_start(void)
{
    follow_step[0].live = follow_step[1].live = follow_step[2].live = 0;
    follow_now = FOLLOW_NONE;
}

/* Why nothing may be queued, or NULL. A follow-up that the two handlers do not know would be taken for a use of the gauge, or read a NULL record. */
static const char *limit_follow_why_not(void)
{
    static const BYTE head[8] = { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x08, 0x8a, 0x45 };

    return *(const DWORD *)ADDR_LIMIT_COMMAND_ENTRY != (DWORD)limit_command_handler_hook ? "the limit handler at 008fee60 is not SpellExt's"
         : *(const DWORD *)ADDR_ACTION_SETUP_ENTRY != (DWORD)action_setup_hook ? "the attack set-up at 008fee78 is not SpellExt's"
         : !bytes_are(FN_LIMIT_FOLLOW_QUEUE, head, sizeof head) ? "the queue routine at 00432687 is not the game's" : NULL;
}

/* The handler at 008fee60, first: TRUE for a follow-up (or a stray copy of one), which then costs nothing. No route of the
   game's queues a party limit at priority 3, so a lent entry there is always one of these. */
static BOOL limit_follow_handler(int *action, int queued, int actor)
{
    const BYTE *taken = (const BYTE *)ADDR_FOLLOW_QUEUE_ENTRY;
    struct new_character *c;
    const char *why = NULL;
    int position;

    follow_now = FOLLOW_NONE;
    if (taken[0] != LIMIT_FOLLOW_PRIORITY || actor < 0 || actor > 2 || queued < LIMIT_LENT_FIRST || queued >= LIMIT_LENT_FIRST + LIMIT_NEW_COUNT)
        return FALSE;
    c = limit_entry_owner(queued, &position);
    if (!follow_step[actor].live || follow_step[actor].entry != queued || follow_step[actor].order != taken[1])
        why = "it is not the one that was queued";
    else if (!c || c != follow_step[actor].c || ((const BYTE *)ADDR_PARTY)[actor] != character_seat_id(c))
        why = "another character stands there now";
    else if (*(const DWORD *)(ADDR_ACTOR_STATE + actor * 0x68) & LIMIT_FOLLOW_UNABLE)
        why = "a status keeps him from acting";
    follow_step[actor].live = 0;
    follow_now = why ? FOLLOW_REFUSED : FOLLOW_STEP;
    action[ACT_ATTACK_ID] = why ? 0 : queued + 0x80;
    if (why)
        action[ACT_SCRIPT] = -1;        /* the hit loop (FUN_005d9940) then does nothing and nothing is shown */
    if (follow_may_log())
        log_line("followed_by: slot %d, limit entry %02x: %s%s", actor, queued, why ? "dropped: " : "its turn to follow: gauge and uses stay", why ? why : "");
    return TRUE;
}

/* At 008fee78: TRUE when the limit command being built is a follow-up that was refused: no set-up for it. */
static BOOL limit_follow_refused(const int *action)
{
    return action[ACT_COMMAND] == 0x14 && follow_now == FOLLOW_REFUSED;
}

/* At 008fee78, around the game's set-up of a follow-up: its entry and record in the third of the actor's three, when they hold another level's. */
static void limit_follow_lend(const int *action)
{
    BYTE *battle = (BYTE *)ADDR_BATTLE_RECORDS + action[ACT_ACTOR] * 0x440;
    int entry = action[ACT_QUEUED_ID];

    follow_lent.on = 0;
    if (action[ACT_COMMAND] != 0x14 || follow_now != FOLLOW_STEP || battle[0xac] == entry || battle[0xad] == entry || battle[0xae] == entry)
        return;
    follow_lent.slot = battle + 0xae;
    follow_lent.at = battle + 0xb4 + 2 * ATTACK_RECORD_SIZE;
    follow_lent.entry = *follow_lent.slot;
    copy_bytes(follow_lent.record, follow_lent.at, ATTACK_RECORD_SIZE);
    *follow_lent.slot = (BYTE)entry;
    copy_bytes(follow_lent.at, limit_table + entry * ATTACK_RECORD_SIZE, ATTACK_RECORD_SIZE);
    follow_lent.on = 1;
}

static void limit_follow_give_back(void)
{
    if (!follow_lent.on)
        return;
    follow_lent.on = 0;
    *follow_lent.slot = follow_lent.entry;
    copy_bytes(follow_lent.at, follow_lent.record, ATTACK_RECORD_SIZE);
}

/* Whom a follow-up aims at: the living of the first limit's targets on the side its own record is for (byte 0x0c, bit 2: the
   enemies), else any living one of that side; one of them for a limit for one target, all for one for all (bits 4 and 8:
   FUN_005dc390 then makes its own choice). 0 = nobody left. A target that dies before its turn is replaced by the game. */
static unsigned limit_follow_targets(const int *action, const BYTE *record)
{
    unsigned side = record[0x0c] & 2 ? battle_limits_enemy_mask() : 7, living = *(const WORD *)ADDR_LIVING & ~*(const WORD *)ADDR_DEAD & side, aim;
    int k;

    for (k = 0; k < battle_limits_actor_end(); k++)     /* (the word of the dead is behind until the action is over) */
        if (*(const DWORD *)(ADDR_ACTOR_STATE + k * 0x68) & 1)
            living &= ~(1u << k);
    aim = (unsigned)action[0x25] & living;
    if (!aim)
        aim = living;
    return record[0x0c] & 4 ? living : aim & (0u - aim);
}

/* At 004365ef, in the building of every action (command_mime_hook). */
static void limit_follow_built(void)
{
    const int *action = current_action();
    int actor = *(const int *)ADDR_FOLLOW_BUILD_ACTOR, position, k, slot;
    struct new_character *c;
    const char *why;

    if (!follow_keys || actor < 0 || actor > 2 || action[ACT_COMMAND] != 0x14 || *(const BYTE *)ADDR_FOLLOW_QUEUE_ENTRY != 5)
        return;
    c = limit_entry_owner(action[ACT_QUEUED_ID], &position);
    if (!c || !c->limit_follower_count[position])
        return;
    /* not carried out: no script, nobody to aim at, a frog (FUN_005dbe6f refuses a limit) */
    if (action[ACT_SCRIPT] == -1 || !action[6] || action[0x32] & 0x800)
        return;
    if ((why = limit_follow_why_not()) != NULL) {
        if (!follow_why_said++)
            log_line("followed_by: NOT done: %s", why);
        return;
    }
    for (k = 0; k < c->limit_follower_count[position]; k++) {
        int id = c->limit_follower[position][k] >> 4, index = c->limit_follower[position][k] & 15, entry;
        struct new_character *f = roster_character(id);
        BYTE *added = (BYTE *)ADDR_QUEUE_ADDED + LIMIT_FOLLOW_PRIORITY, order;
        DWORD state, *flags;
        unsigned targets;

        for (slot = 0; slot < 3 && (!f || ((const BYTE *)ADDR_PARTY)[slot] != character_seat_id(f)); slot++)
            ;
        if (slot == 3 || slot == actor)
            continue;                   /* not in the party */
        state = ADDR_ACTOR_STATE + slot * 0x68;
        why = f->limit_command[index] == 0xff ? "no such limit"
            : *(const BYTE *)(state + 8) == 0xff || *(const DWORD *)state & LIMIT_FOLLOW_UNABLE ? "not able to act" : NULL;
        targets = why ? 0 : limit_follow_targets(action, f->limit_record[index]);
        if (!why && !targets)
            why = "nobody left to aim at";
        if (why) {
            if (follow_may_log())
                log_line("followed_by: character %d (slot %d) does not follow: %s", id, slot, why);
            continue;
        }
        entry = LIMIT_LENT_FIRST + limit_block_for(f) * 12 + index;
        flags = (DWORD *)(state + 4);
        order = *added;
        state = *flags & 0x20;          /* Defend, which FUN_0043258a ends: a follow-up does not */
        ((void (__cdecl *)(int, int, int, int, int))FN_LIMIT_FOLLOW_QUEUE)(slot, LIMIT_FOLLOW_PRIORITY, 0x14, entry, (int)targets);
        *flags |= state;
        if (*added == order) {          /* (64 entries wait: FUN_0043258a drops it without a word) */
            if (follow_may_log())
                log_line("followed_by: character %d does not follow: the action queue is full", id);
            continue;
        }
        follow_step[slot].live = 1;
        follow_step[slot].entry = (BYTE)entry;
        follow_step[slot].order = order;
        follow_step[slot].c = f;
        if (follow_may_log())
            log_line("followed_by: slot %d used %d-%d: character %d (slot %d) follows with %d-%d (entry %02x, targets %04x)", actor, position / 3 + 1, position % 3 + 1,
                     id, slot, index / 3 + 1, index % 3 + 1, entry, targets);
    }
}

/* The key's value: up to LIMIT_FOLLOWERS of `27 1-1`, with commas or spaces between. NULL = good. */
static const char *limit_follow_parse(char *q, char *stop, int own, WORD *out, BYTE *count)
{
    static const char shape[] = "followed_by is who follows with what: character, level - position, as 27 1-1, 28 1-1 (at most four, each character once, not its own)";
    char *end;
    DWORD id;
    int k;

    *count = 0;
    while ((end = next_word(&q, stop)) != NULL) {
        if (*count == LIMIT_FOLLOWERS || !parse_number(&q, end, &id) || q != end || id == (DWORD)own || !roster_character((int)id))
            goto bad;
        for (k = 0; k < *count; k++)
            if ((DWORD)(out[k] >> 4) == id)
                goto bad;
        end = next_word(&q, stop);
        if (!end || end - q != 3 || q[0] < '1' || q[0] > '4' || q[1] != '-' || q[2] < '1' || q[2] > '3')
            goto bad;
        out[(*count)++] = (WORD)(id << 4 | (DWORD)((q[0] - '1') * 3 + q[2] - '1'));
        q = end;
    }
    if (*count)
        return NULL;
bad:
    *count = 0;
    return shape;
}

/* The limits file has been read: the keys counted and said; the call put in when there is one. */
static void limit_follow_read(void)
{
    int n, i, k;

    follow_keys = 0;
    limit_follow_battle_start();
    for (n = 0; n < ROSTER_MAX; n++)
        for (i = 0; i < 12 && new_characters[n].defined; i++)
            for (k = 0; k < new_characters[n].limit_follower_count[i]; k++) {
                int v = new_characters[n].limit_follower[i][k];
                const struct new_character *f = roster_character(v >> 4);

                follow_keys++;
                log_line("character %d limit %d-%d: followed by character %d's %d-%d%s", NEW_CHARACTER_FIRST_ID + n, i / 3 + 1, i % 3 + 1, v >> 4,
                         (v & 15) / 3 + 1, (v & 15) % 3 + 1, f && f->limit_command[v & 15] != 0xff ? "" : ", which is not defined: nothing follows");
            }
    if (follow_keys && !command_call_goes_to(SITE_FOLLOW_BUILT, (const void *)command_mime_hook))
        log_line("followed_by: the call at %08lx (-> 00436cf2, an action built) %s", (DWORD)SITE_FOLLOW_BUILT,
                 patch_call(SITE_FOLLOW_BUILT, 0x00436cf2u, command_mime_hook) ? "is followed" : "is not the game's: nobody follows");
}
/* ==== LIMIT FOLLOW: END ==== */
