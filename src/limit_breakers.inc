/* ==== LIMIT BREAKERS: BEGIN ==== break_limit = hp, mp, stats, damage, attack, magic in a section of the weapon, armour, accessory or materia file:
   whoever wears the piece or has the materia equipped may pass those limits, nobody else. Two keys of the game file, read at start-up:
     party_limits_for = equipped | everyone     whom equipment_break_max_hp, _mp and _stats are for (party_limits.inc, party_stats.inc:
                                                both ask here for each member, at each rebuild and battle start); equipped without a line
     equipment_break_max_damage = off | 10000 to 9999999    how far a hit on an enemy goes when its actor wears `damage`; it only raises
   stats is strength, magic, attack and magic attack; attack only strength and attack, magic only magic and magic attack (the one is made of
   the other); their ceiling is equipment_break_max_stats for all three words.
   (These four were party_max_hp, _mp, _stats and _damage for a day: an old name is not read, the log gives the new one.)
   The words are read from the save's record of the member at the moment they are needed: nothing is kept, nothing is stored.
   Several pieces with one word are one word. The damage part is one item: every place below is checked first, then all written, or none.
     005da759    the hit's element step (005db593): the amount is noted after it, before anybody's limit
     005daae5    (fixed_damage_hook, there already) the amount is given back to a wearer's hit
     005da556    HP given or taken later (drains, poison): the event's amount is noted for its number
     005bb724    the number's call, only where Gameplay Tweaks' "Break Damage/HP Limit" owns the number: ours is drawn when that mod's
                 five digits cannot show it, else its own. (Without that mod the call is damage_popup_hook's already.) */

#define LB_HP                   1
#define LB_MP                   2
#define LB_STATS                4
#define LB_DAMAGE               8
#define LB_ATTACK               16          /* strength and attack */
#define LB_MAGIC                32          /* magic and magic attack */
#define LB_WORDS                6
#define LB_CEILINGS             (LB_HP | LB_MP | LB_STATS | LB_ATTACK | LB_MAGIC)
#define LB_ITEMS                28000       /* item IDs, the wide ones too */
#define LB_SITE_ELEMENT         0x005da759u
#define LB_FN_ELEMENT           0x005db593u
#define LB_SITE_EVENT           0x005da556u
#define LB_FN_EVENT             0x005da562u  /* (result, amount, flags, HP, MP): 16 bits of each */
#define LB_AT_HP_CAP            0x005ce816u  /* 3d <dword>: the rebuild's cap of maximum HP (9999; Gameplay Tweaks' values 2, 4, 6: 32767) */
#define LB_GT_NUMBER_MOST       99999        /* the five digits of Gameplay Tweaks' values 1 to 4 */

static const char *type_log_name(int number);
static const char *const lb_names[LB_WORDS] = { "hp", "mp", "stats", "damage", "attack", "magic" };
static const char *const lb_keys[LB_WORDS] = { "equipment_break_max_hp", "equipment_break_max_mp", "equipment_break_max_stats", "equipment_break_max_damage", "equipment_break_max_stats", "equipment_break_max_stats" };
static BYTE lb_item[LB_ITEMS];          /* the words by item ID, as the three gear files give them */
static BYTE lb_materia[256];            /* ... and by materia ID */
static BYTE lb_materia_seen[NEW_MATERIA_FIRST];     /* a game's own materia has had its section */
static int lb_equipped = 1;             /* party_limits_for = equipped (also without a line), as the run uses it */
static int lb_damage;                   /* equipment_break_max_damage, the same; 0 off */
static int lb_noted;                    /* the hit under way: its amount before the limits */
static int lb_asked_equipped = 1, lb_asked_damage;
static BOOL lb_said_equipped;            /* the file has a line party_limits_for */

/* ---- The files ---- */

/* The value of break_limit: what is wrong with it, or NULL and *words. */
static const char *lb_value(char *value, char *end, int *words)
{
    static const char wrong[] = "break_limit takes hp, mp, stats, damage, attack, magic (separated by commas), or none. The line is not read";
    char *p = value, *word_end;
    int found = 0, none = 0, count = 0, i;

    while ((word_end = next_word(&p, end)) != NULL) {
        for (i = 0; i < LB_WORDS && !word_is(p, word_end, lb_names[i]); i++)
            ;
        if (i < LB_WORDS)
            found |= 1 << i;
        else if (word_is(p, word_end, "none"))
            none = 1;
        else
            return wrong;
        count++;
        p = word_end;
    }
    if (!count)
        return wrong;
    if (none && count > 1)
        return "break_limit = none stands alone. The line is not read";
    *words = found;
    return NULL;
}

/* A file is read (again): its things have no words until their sections give them. kind: 0 weapons, 1 armour, 2 accessories, 3 materia. */
static void lb_clear(int kind)
{
    static const struct { int first, last; } spans[3][3] = {
        { { 128, 255 }, { 320, 383 }, { 10000, 15999 } }, { { 256, 287 }, { 384, 415 }, { 16000, 21999 } }, { { 288, 319 }, { 416, 447 }, { 22000, 27999 } },
    };
    int s, n, k;

    for (n = 0; kind == 3 && n < 256; n++)
        for (lb_materia[n] = 0, k = 0; k < HPP_KINDS; k++)
            hpp_materia[k][n].count = 0;
    for (n = 0; kind == 3 && n < NEW_MATERIA_FIRST; n++)
        lb_materia_seen[n] = 0;
    for (s = 0; kind >= 0 && kind < 3 && s < 3; s++)
        for (n = spans[kind][s].first; n <= spans[kind][s].last; n++)
            for (lb_item[n] = 0, k = 0; k < HPP_KINDS; k++)
                hpp_item[k][n] = 0;         /* (hp percent) read from the same sections */
}

static void lb_item_words(int id, int words)
{
    if (id >= 0 && id < LB_ITEMS)
        lb_item[id] = (BYTE)words;
}

static void lb_materia_words(int id, int words)
{
    if (id >= 0 && id < 255)
        lb_materia[id] = (BYTE)words;
}

/* A section [0] to [95] of the materia file begins: why it cannot be read, or NULL. */
static const char *lb_game_materia(int id, const BYTE *table)
{
    if (table[id * MATERIA_RECORD_SIZE + MATERIA_TYPE] == 0xff)
        return "the game has no materia of this number in the kernel that is loaded. The section is not read";
    if (lb_materia_seen[id])
        return "this materia ID is already used: an earlier section of this file has it. The section is not read";
    lb_materia_seen[id] = 1;
    return NULL;
}

/* ---- Who wears what ---- */

/* The item ID of the weapon (0), armour (1) or accessory (2) a byte of a save's record stands for; 0: nothing worn. */
static int lb_worn_number(int kind, int byte)
{
    static const int base[3] = { ITEM_ID_WEAPON_BASE, ITEM_ID_ARMOUR_BASE, ITEM_ID_ACCESSORY_BASE };
    int number = gear_slot_lendable(kind, byte) ? gear_lent[kind][byte] : base[kind] + byte;

    if (kind == 2 && byte == 0xff)
        return 0;
    return number > 0 && number < LB_ITEMS ? number : 0;
}

static int lb_worn(int kind, int byte)
{
    return lb_item[lb_worn_number(kind, byte)];         /* (0, a Potion, never has a word) */
}

static int lb_words(const BYTE *save)
{
    int words = lb_worn(0, save[0x1c]) | lb_worn(1, save[SAVE_RECORD_ARMOUR]) | lb_worn(2, save[SAVE_RECORD_ACCESSORY]), i;

    if (*(const BYTE *)ST_AT_TWO_ACCESSORIES == 0x6b)       /* Gameplay Tweaks' second accessory is counted */
        words |= lb_worn(2, save[ST_SECOND_ACCESSORY]);
    for (i = 0; i < 16; i++)            /* eight of the weapon, eight of the armour; the rest of each dword is AP or Enemy Skills */
        words |= lb_materia[save[0x40 + 4 * i]];            /* (ff, no materia, never has a word) */
    return words;
}

/* Of whoever stands in party slot 0-2, now. */
static int lb_slot(int slot)
{
    BYTE id = slot >= 0 && slot < 3 ? ((const BYTE *)ADDR_PARTY)[slot] : 0xff;

    return id == 0xff ? 0 : lb_words((const BYTE *)ADDR_SAVE_RECORDS + ((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE);
}

/* ---- HP, MP and stats: the ceiling of one member; 0: the game's own ---- */
static int lb_most(int slot, int word, int key)
{
    return !lb_equipped || (key && (lb_slot(slot) & word)) ? key : 0;
}

/* ... of attack (0) or magic attack (1) and the stat it is made of. */
static int lb_most_stat(int slot, int k)
{
    return lb_most(slot, LB_STATS | (k ? LB_MAGIC : LB_ATTACK), st_most);
}

/* The same for HP. Where another mod raised the game's own cap for everybody, that is the game's own here: no wearer has less, and
   the others keep it, with the total made in 32 bits as for everyone. */
static int lb_most_hp(int slot)
{
    int most = lb_most(slot, LB_HP, pl_hp), cap;

    if (!lb_equipped || !pl_hp || *(const BYTE *)LB_AT_HP_CAP != 0x3d)
        return most;
    cap = *(const int *)(LB_AT_HP_CAP + 1);
    return cap > 9999 && cap <= PL_HP_MOST && cap > most ? cap : most;
}

/* ---- Damage ---- */

/* Is it a hit whose limit `damage` lifts: a wearer's own action, on an enemy, HP taken (not restored, not MP)? */
static BOOL lb_breaks(const int *action, int target)
{
    return lb_damage && action[ACT_ACTOR] >= 0 && action[ACT_ACTOR] < 3 && target >= 4 && !(action[0x88] & 5) &&
           (lb_slot(action[ACT_ACTOR]) & LB_DAMAGE) != 0;
}

/* What the DLL's own amounts (fixed_damage, an item command's potency, test_party_damage) are held to; `limit`: everybody else's. */
static DWORD lb_enemy_limit(const int *action, int target, DWORD limit)
{
    return limit < (DWORD)lb_damage && lb_breaks(action, target) ? (DWORD)lb_damage : limit;
}

static void __cdecl lb_element_hook(void)
{
    ((void (__cdecl *)(void))LB_FN_ELEMENT)();
    lb_noted = (*(int *const *)ADDR_ACTION_PTR)[0x85];
}

/* fixed_damage_hook's first step, right after the limit: what it cut off is given back. Between the note and here the amount is only
   ever cut by the limit, or cleared (a miss, a reflected hit). */
static void lb_hit(int *action, int target)
{
    int noted = lb_noted, amount = action[0x85];

    lb_noted = 0;
    if (!lb_damage || amount <= 0 || noted <= amount || (action[0x86] & 3) || !lb_breaks(action, target))
        return;
    action[0x85] = noted <= lb_damage ? noted : amount > lb_damage ? amount : lb_damage;
}

/* A hit has been worked out (hit_target_hook): its number's note. */
static void lb_hit_note(const int *action)
{
    if (!lb_damage) {                   /* as without this feature */
        if (!(action[0x86] & 1) && (DWORD)action[0x85] >= BIG_HIT_FIRST && action[0x85] > 0)
            big_hit_add(action[0x82], (DWORD)action[0x85], FALSE);
        return;
    }
    big_hit_drop(action[0x82], (action[0x86] & 1) ? 0 : (WORD)action[0x85]);
    if (!(action[0x86] & 1) && (DWORD)action[0x85] >= BIG_HIT_FIRST && action[0x85] > 0)
        big_hit_add(action[0x82], (DWORD)action[0x85], lb_breaks(action, action[0x82]));
}

static int __cdecl lb_event_hook(const signed char *result, DWORD amount_arg, DWORD flags, DWORD a, DWORD b)
{
    int amount = (*(int *const *)ADDR_ACTION_PTR)[0x85], target = result[0];
    int answer = ((int (__cdecl *)(const signed char *, DWORD, DWORD, DWORD, DWORD))LB_FN_EVENT)(result, amount_arg, flags, a, b);

    if ((WORD)amount == (WORD)amount_arg) {
        big_hit_drop(target, (WORD)amount);
        if (amount > 0 && (DWORD)amount >= BIG_HIT_FIRST)
            big_hit_add(target, (DWORD)amount, (lb_slot(target) & LB_DAMAGE) != 0);     /* what a wearer drained */
    }
    return answer;
}

/* The number's call while Gameplay Tweaks' option owns it: that mod carries the amount's bit 16 in bit 15 of the flags and draws five
   digits; a wearer's number past those, or one whose low 16 bits are the game's words ("miss" and the like), is drawn here. */
static void __cdecl lb_popup_hook(DWORD a, DWORD b, DWORD value, DWORD d, DWORD flags)
{
    const short *task = (const short *)(ADDR_WATCHER_TASK_DATA + *(const short *)0x00bf2df4u * 0x20);
    int k = big_hit_find(*(const int *)(task + 8), (WORD)value);

    if (k >= 0 && big_hits[k].wearer && (big_hits[k].amount > LB_GT_NUMBER_MOST || (WORD)value >= BIG_HIT_FIRST))
        damage_popup_hook(a, b, value & 0xffff, d, flags & 0x7fff);
    else
        ((void (__cdecl *)(DWORD, DWORD, DWORD, DWORD, DWORD))FN_DAMAGE_POPUP)(a, number_apart(b), value, d, flags);  /* (numbers apart) */
}

static struct { DWORD at, to; void *hook; } lb_calls[3] = {
    { LB_SITE_ELEMENT, LB_FN_ELEMENT, lb_element_hook },
    { LB_SITE_EVENT, LB_FN_EVENT, lb_event_hook },
    { SITE_DAMAGE_POPUP, FN_DAMAGE_POPUP, lb_popup_hook },
};

/* The first place whose code is not the expected one, or 0; *places how many are to be written. */
static DWORD lb_unlike(int *places)
{
    static const BYTE game[] = { 0x66, 0x8b, 0x48, 0x0e, 0x51 };
    int i;

    *places = 3;
    for (i = 0; i < 2; i++)
        if (!command_call_goes_to(lb_calls[i].at, (const void *)lb_calls[i].to))
            return lb_calls[i].at;
    if (!command_call_goes_to(SITE_HIT_IMMUNE_CHECK, fixed_damage_hook))
        return SITE_HIT_IMMUNE_CHECK;
    if (omc_known(OMC_O_BDL))           /* found whole, byte for byte */
        return command_call_goes_to(SITE_DAMAGE_POPUP, (const void *)FN_DAMAGE_POPUP) ? 0 : SITE_DAMAGE_POPUP;
    if (!bytes_are(SITE_DAMAGE_VALUE_DETOUR, game, sizeof game))
        return SITE_DAMAGE_VALUE_DETOUR;
    if (command_call_goes_to(SITE_DAMAGE_POPUP, damage_popup_hook)) {
        *places = 2;
        return 0;
    }
    lb_calls[2].hook = damage_popup_hook;
    return command_call_goes_to(SITE_DAMAGE_POPUP, (const void *)FN_DAMAGE_POPUP) ? 0 : SITE_DAMAGE_POPUP;
}

static DWORD lb_place(int n, BYTE *bytes, int *count)
{
    bytes[0] = 0xe8;
    *(DWORD *)(bytes + 1) = (DWORD)lb_calls[n].hook - (lb_calls[n].at + 5);
    *count = 5;
    return lb_calls[n].at;
}

/* ---- The keys of the game file ---- */
static void lb_keys_begin(void)
{
    lb_asked_equipped = 1;
    lb_asked_damage = 0;
    lb_said_equipped = FALSE;
}

/* A ceiling many hits end at exactly must not end in the 16 bits the game writes for a miss and its like (fffd to ffff): a later miss
   on the same target would show the hit's number. Then it is the next lower one that does not. */
static DWORD lb_ceiling(const char *key, DWORD n)
{
    DWORD held = (n & 0xffff) >= BIG_HIT_FIRST ? (n & ~0xffffu) + BIG_HIT_FIRST - 1 : n;

    if (held != n)
        log_line("%s = %lu: %lu is used (a hit of just %lu looks to the game like a miss)", key, n, held, n);
    return held;
}

/* 0: not one of these keys; 1: read; -1: a mistake (*fault says what). */
static int lb_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    static const struct { const char *old, *fault; } renamed[4] = {
#define LB_RENAMED(what) { "party_max_" what, "party_max_" what " is called equipment_break_max_" what " now: write that name; the line is not read" }
        LB_RENAMED("hp"), LB_RENAMED("mp"), LB_RENAMED("stats"), LB_RENAMED("damage"),
    };
    char *p = value;
    DWORD n = 0;
    int i;

    for (i = 0; i < 4; i++)
        if (word_is(start, key_end, renamed[i].old)) {
            *fault = renamed[i].fault;
            return -1;
        }
    if (word_is(start, key_end, "party_limits_for")) {
        lb_said_equipped = TRUE;
        lb_asked_equipped = !word_is(value, stop, "everyone");
        if (!lb_asked_equipped || word_is(value, stop, "equipped"))
            return 1;
        *fault = "party_limits_for must be equipped or everyone: equipped is used";
        return -1;
    }
    if (!word_is(start, key_end, "equipment_break_max_damage"))
        return 0;
    lb_asked_damage = 0;
    if (word_is(value, stop, "off") || word_is(value, stop, "no"))
        return 1;
    if (stop - value > 9 || !parse_number(&p, stop, &n) || p != stop || n < 10000 || n > DAMAGE_LIMIT_MAX) {
        *fault = "equipment_break_max_damage must be off or a number from 10000 to 9999999: off is used";
        return -1;
    }
    lb_asked_damage = (int)lb_ceiling("equipment_break_max_damage", n);
    return 1;
}

static void lb_settle_damage(int most)
{
    int places;
    DWORD at;

    if (omc_known(OMC_O_BDL) && enemy_hp_limit > DAMAGE_LIMIT_MAX) {
        log_line("limit breakers: damage NOT on: Gameplay Tweaks' \"%s\" (value %d) lets every hit go further already: equipment_break_max_damage is not used",
                 omc_option_name(OMC_O_BDL), omc_opt_value[OMC_O_BDL]);
        return;
    }
    if ((at = lb_unlike(&places)) != 0) {
        log_line("limit breakers: damage NOT on: the code at %08lx is not the expected one: nothing is changed, equipment_break_max_damage is not used", at);
        omc_say_owner(at, "limit breakers");
        return;
    }
    if ((at = pl_write_places(lb_place, places)) != 0) {
        log_line("limit breakers: damage NOT on: %08lx could not be written: nothing is changed, equipment_break_max_damage is not used", at);
        return;
    }
    lb_damage = most;
    big_hit_notes = BIG_HIT_NOTES_MOST;     /* all hits of an action are worked out before the first is shown */
    big_hit_wait = 120000;
    log_line("limit breakers: damage on, %d places: a hit on an enemy by whoever wears something with break_limit = damage goes up to %d", places, most);
    if ((DWORD)most <= enemy_hp_limit)
        log_line("limit breakers: equipment_break_max_damage (%d) is not above the damage limit everybody has (enemy_damage_limit, %lu): it changes nothing", most, enemy_hp_limit);
    if (!st_live)
        log_line("limit breakers: equipment_break_max_stats is not on: the game's own damage sum runs over from 524288 up and such a hit can come out small or as nothing; with equipment_break_max_stats on it is worked out in full");
}

/* pl_keys_settle's last step. */
static void lb_settle(LONG master)
{
    static LONG settled;
    static int first_equipped, first_damage;
    int equipped = lb_asked_equipped, most = master ? lb_asked_damage : 0;

    if (InterlockedExchange(&settled, 1)) {
        if (equipped != first_equipped || most != first_damage)
            log_line("limit breakers: the game file now says something else about party_limits_for or equipment_break_max_damage: they are read at start-up only, restart the game for the change (break_limit in the gear and materia files is read again)");
        return;
    }
    first_equipped = equipped;
    first_damage = most;
    if (!master && (lb_said_equipped || lb_asked_damage))
        log_line("limit breakers: off (breaking_limits is not on): party_limits_for and equipment_break_max_damage are not used");
    lb_equipped = equipped;
    if (most)
        lb_settle_damage(most);
}

/* The words that do something in this run. */
static int lb_at_work(void)
{
    return (lb_equipped ? (pl_hp ? LB_HP : 0) | (pl_mp ? LB_MP : 0) | (st_live ? LB_STATS | LB_ATTACK | LB_MAGIC : 0) : 0) | (lb_damage ? LB_DAMAGE : 0);
}

/* After each reading of the gear and materia files: what the words found do. Nothing without a word and without the keys. */
static void lb_report(void)
{
    int count[LB_WORDS] = { 0 }, first[LB_WORDS] = { 0 }, any = 0, live = lb_at_work(), n, i;
    char thing[80];

    for (n = 0; n < LB_ITEMS + 255; n++) {
        int words = n < LB_ITEMS ? lb_item[n] : lb_materia[n - LB_ITEMS];

        any += (words & LB_CEILINGS) != 0;
        for (i = 0; words && i < LB_WORDS; i++)
            if (words & 1 << i && !count[i]++)
                first[i] = n;
    }
    if (lb_equipped && (live & LB_CEILINGS))
        log_line("limit breakers: equipment_break_max_hp, equipment_break_max_mp and equipment_break_max_stats count only for a member wearing something with that word (%d thing(s) have one); for the whole party: party_limits_for = everyone", any);
    else if (lb_equipped && lb_said_equipped)
        log_line("limit breakers: party_limits_for = equipped, but none of equipment_break_max_hp, equipment_break_max_mp and equipment_break_max_stats is on: it changes nothing");
    else if (any && !lb_equipped)
        log_line("limit breakers: %d thing(s) say hp, mp, stats, attack or magic, but party_limits_for is everyone: these words do nothing, everybody has what equipment_break_max_hp, equipment_break_max_mp and equipment_break_max_stats say", any);
    for (i = 0; i < LB_WORDS; i++) {
        if (i != 3 && !lb_equipped)
            continue;
        if (live & 1 << i) {
            if (!count[i] && i < 4 && !(i == 2 && (count[4] || count[5])))
                log_line("limit breakers: nothing has break_limit = %s: nobody passes that limit by %s", lb_names[i], lb_keys[i]);
        } else if (count[i]) {
            if (first[i] < LB_ITEMS)
                wsprintfA(thing, "item %d (%s)", first[i], type_log_name(first[i]));
            else
                wsprintfA(thing, "materia %d", first[i] - LB_ITEMS);
            log_line("limit breakers: %s says %s (%d thing(s) in all), but %s is not on: that word does nothing", thing, lb_names[i], count[i], lb_keys[i]);
        }
    }
}

/* load_scene_hook, as a battle begins: one line for each member with a word that does something. */
static void lb_battle_line(void)
{
    char text[48];
    int slot, i, words, live = lb_at_work();

    for (slot = 0; live && slot < 3; slot++) {
        if (!(words = lb_slot(slot) & live))
            continue;
        text[0] = 0;
        for (i = 0; i < LB_WORDS; i++)
            if (words & 1 << i) {
                lstrcatA(text, " ");
                lstrcatA(text, lb_names[i]);
            }
        log_line("limit breakers: slot %d (character %d) breaks:%s", slot, ((const BYTE *)ADDR_PARTY)[slot], text);
    }
}
/* ==== LIMIT BREAKERS: END ==== */
