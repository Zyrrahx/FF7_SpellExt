/* ==== HP PERCENT: BEGIN ==== hp_percent = N in a section of the weapon, armour, accessory or materia file: whoever wears the piece or has
   the materia equipped has N percent of the base HP more (below 0: less) as maximum HP. And the field scenes that bring somebody "to 1 HP".
   mp_percent is the same for maximum MP. On a materia both take a list, a value for each level (percent_menu.inc shows them).
   The sum: base * (100 + the materia's own percentage, as the game holds it to 100 + every hp_percent worn) / 100. The base is the
   member's own (record +0x2e, 9999 at most); no percentage counts on top of another. Then the ceiling, as for everybody: 9999, or for
   whoever breaks it equipment_break_max_hp (limit_breakers.inc). With Gameplay Tweaks' values 2, 4 and 6 everybody may pass 9999: up to
   32767 where party_limits is on, else up to 22767 (hpp_rebuild_hook says why). It is worked out at each rebuild of a party slot from what the save's
   record says is worn: nothing is kept, nothing is stored. Taken off, the game itself cuts the present HP to the lower maximum.
   MP: the same sum (record +0x32, MP Plus), to 999, or for whoever breaks it equipment_break_max_mp (9999 at most: no 16-bit trap).
   Three places, each written alone, only when it is needed, and only if it is as expected:
     005cb50f    the rebuild's last sum; the call goes to pl_rebuild_hook or still to the game's 005ce517: written when the first
                 hp_percent or mp_percent is read, and never without one
     00431817    a battle's end, the levels of whoever waits (its only call of 005c6e7b): written with 005cb50f, and at
                 start-up without an hp_percent where more than 9999 HP are possible (hpp_report). The game adds the rise of the
                 base HP to the present HP in the save, without a ceiling: from 32767 it became a number below 0, which no rebuild cuts
     0061faba    the field command that takes HP (its only call of 006cb9d2): most scenes that do this take 10000 and give 1 back; New
                 Threat's mkt_ia takes 9999 and gives nothing, that member ends at 0. With more HP than that the amount becomes all of it. Every other amount stays. Written with equipment_break_max_hp (or where
                 another mod raised the ceiling and an hp_percent is read) */

#define HPP_LEAST               (-90)
#define HPP_MOST                1000
#define HPP_SITE_TAKE           0x0061fabau
#define HPP_SITE_LEVEL          0x00431817u
#define HPP_FN_LEVEL            0x005c6e7bu  /* (bits of the characters who wait and learn): EXP and levels in the save's nine records */
#define HPP_FN_TAKE             0x006cb9d2u  /* (party slot, amount): down to 0, in the party's record and the save's */

static LONG hpp_live, hpp_take_live, hpp_level_live;
static LONG hpx_live;           /* (hp share) its hooks stand at this feature's three places and call these */

static const char *const hpp_keys[HPP_KINDS] = { "hp_percent", "mp_percent", "attack_percent", "magic_attack_percent" };     /* (the last two: attack_percent.inc) */

/* The key's place in hpp_keys; -1: another key. */
static int hpp_which(const char *key, const char *key_end)
{
    int k;

    for (k = 0; k < HPP_KINDS; k++)
        if (word_is(key, key_end, hpp_keys[k]))
            return k;
    return -1;
}

static BOOL hpp_number(char *p, char *end, int *percent)
{
    char *start = p;
    BOOL minus = p < end && *p == '-';
    DWORD n = 0;

    p += minus;
    if (end - start > 6 || !parse_number(&p, end, &n) || p != end || n > (DWORD)(minus ? -HPP_LEAST : HPP_MOST))
        return FALSE;
    *percent = minus ? -(int)n : (int)n;
    return TRUE;
}

/* The value of one of the keys for a weapon, an armour or an accessory: what is wrong with it, or NULL and *percent. */
static const char *hpp_value(int which, char *value, char *end, int *percent)
{
    static const char *const wrong[HPP_KINDS] = {
#define HPP_WRONG(key, what) key " takes a whole number from -90 to 1000, without a % sign (50: the wearer's maximum " what " rises by half of the base " what "), or none"
#define HPP_WRONG_FIGURE(key, what) key " takes a whole number from -90 to 1000, without a % sign (20: the wearer's " what " rises by a fifth), or none"
        HPP_WRONG("hp_percent", "HP") ". The line is not read", HPP_WRONG("mp_percent", "MP") ". The line is not read",
        HPP_WRONG_FIGURE("attack_percent", "attack") ". The line is not read", HPP_WRONG_FIGURE("magic_attack_percent", "magic attack") ". The line is not read",
    };

    if (word_is(value, end, "none")) {
        *percent = 0;
        return NULL;
    }
    return hpp_number(value, end, percent) ? NULL : wrong[which];
}

/* The same for a materia: up to 20 values, one for each level. A mistake in one of them: the line is not read. */
static const char *hpp_values(int which, char *value, char *end, struct hpp_list *list)
{
    static const char *const wrong[HPP_KINDS] = {
        HPP_WRONG("hp_percent", "HP") "; on a materia also up to 20 of them, one for each level. The line is not read",
        HPP_WRONG("mp_percent", "MP") "; on a materia also up to 20 of them, one for each level. The line is not read",
        HPP_WRONG_FIGURE("attack_percent", "attack") "; on a materia also up to 20 of them, one for each level. The line is not read",
        HPP_WRONG_FIGURE("magic_attack_percent", "magic attack") "; on a materia also up to 20 of them, one for each level. The line is not read",
    };
    struct hpp_list found;
    char *p = value, *word_end;
    int n;

    found.count = 0;
    if (word_is(value, end, "none")) {
        *list = found;
        return NULL;
    }
    while ((word_end = next_word(&p, end)) != NULL) {
        if (found.count == HPP_LEVELS || !hpp_number(p, word_end, &n))
            return wrong[which];
        found.value[found.count++] = (short)n;
        p = word_end;
    }
    if (!found.count)
        return wrong[which];
    *list = found;
    return NULL;
}

static void hpp_item_set(int id, const int *percent)
{
    int k;

    for (k = 0; k < HPP_KINDS && id >= 0 && id < LB_ITEMS; k++)
        hpp_item[k][id] = (short)percent[k];
}

/* line: of the materia file, where the section begins. */
static void hpp_materia_set(int id, const struct hpp_list *lists, int line)
{
    int which, levels;

    for (which = 0; which < HPP_KINDS && id >= 0 && id < 255; which++) {
        hpp_materia[which][id] = lists[which];
        materia_level_of((BYTE)id, 0, &levels, NULL);
        if (lists[which].count > levels)
            log_line("materia file line %d: materia %d has %d level(s), but %s gives %d values: the ones after level %d are not used", line, id, levels, hpp_keys[which], lists[which].count, levels);
    }
}

/* What a materia gives at the level its AP come to. materia: as the save holds it, the ID in the low byte, the AP above. */
static int hpp_materia_now(int which, DWORD materia)
{
    const struct hpp_list *list = &hpp_materia[which][materia & 0xff];
    int level = list->count > 1 ? materia_level((BYTE)materia, materia >> 8) : 1;

    return list->count ? list->value[(level < list->count ? level : list->count) - 1] : 0;      /* (ff, no materia, never has a value) */
}

/* What everything worn adds up to, by the save's record: the same places as lb_words. */
static int hpp_worn(const BYTE *save, int which)
{
    static const int at[3] = { 0x1c, SAVE_RECORD_ARMOUR, SAVE_RECORD_ACCESSORY };
    int sum = 0, i;

    for (i = 0; i < 3; i++)
        sum += hpp_item[which][lb_worn_number(i, save[at[i]])];
    if (*(const BYTE *)ST_AT_TWO_ACCESSORIES == 0x6b)
        sum += hpp_item[which][lb_worn_number(2, save[ST_SECOND_ACCESSORY])];
    for (i = 0; i < 16; i++)
        sum += hpp_materia_now(which, *(const DWORD *)(save + 0x40 + 4 * i));
    return sum;
}

/* Of whoever stands in party slot 0-2, now. */
static int hpp_slot(int slot, int which)
{
    BYTE id = slot >= 0 && slot < 3 ? ((const BYTE *)ADDR_PARTY)[slot] : 0xff;

    return id == 0xff ? 0 : hpp_worn((const BYTE *)ADDR_SAVE_RECORDS + ((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE, which);
}

/* The ceiling of everybody's maximum HP: 9999; Gameplay Tweaks' values 2, 4 and 6: 32767. */
static int hpp_game_cap(void)
{
    int cap = *(const BYTE *)LB_AT_HP_CAP == 0x3d ? *(const int *)(LB_AT_HP_CAP + 1) : 0;

    return cap > 9999 && cap <= PL_HP_MOST ? cap : 9999;
}

static void __cdecl hpp_rebuild_hook(void)
{
    int base = *(const WORD *)PL_TOTAL_HP, base_mp = *(const WORD *)PL_TOTAL_MP, percent, most;
    BYTE *record;
    DWORD slot;

    pl_rebuild_hook();          /* the game's sums, and what party_limits and party_stats make of them if they are on */
    record = *(BYTE *const *)PL_REBUILT;
    slot = ((DWORD)record - ADDR_PARTY_COPY) / PARTY_COPY_SIZE;
    if (slot > 2)
        return;
    if ((percent = hpp_slot((int)slot, 1)) != 0) {      /* mp_percent; before the game exchanges the two (HP<->MP), as for MP Plus */
        if ((most = lb_most((int)slot, LB_MP, pl_mp)) == 0)
            most = 999;
        *(WORD *)PL_TOTAL_MP = *(WORD *)(record + 0x16) = (WORD)pl_total(base_mp, *(const short *)PL_PERCENT_MP + percent, most);
    }
    if ((percent = hpp_slot((int)slot, 0)) == 0)
        return;
    if ((most = lb_most_hp((int)slot)) == 0)
        most = hpp_game_cap();
    if ((!pl_live || !hpp_level_live) && most > PL_HP_MOST - PL_FULL)
        most = PL_HP_MOST - PL_FULL;        /* 22767: without hpp_level_hook a waiting member's levels add up to 9998 more to it; without party_limits the game's own 006cba6a is still there and adds up to 10000 in 16 bits with a sign: from higher HP the sum would run below 0, into the save */
    if ((record[0x23] & 8) && most > PL_MP_MOST)
        most = PL_MP_MOST;      /* HP<->MP: the figure becomes the member's MP */
    *(WORD *)PL_TOTAL_HP = *(WORD *)(record + 0x12) = (WORD)pl_total(base, *(const short *)PL_PERCENT_HP + percent, most);
}

/* party_menu_heal, party_limits off: the same sum with an amount that can be above 10000 (a percentage of the maximum): held so that it ends at 32767 at most;
   006cba6a then cuts to the maximum as always. */
static int hpp_menu_heal(int slot, int amount)
{
    int room;

    if (!hpp_live || slot < 0 || slot > 2)
        return amount;
    room = PL_HP_MOST - *(const short *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10);
    return amount > room ? room : amount;
}

/* The levels of whoever waits; then no HP in the save above 32767, in any of the nine records. */
static void __cdecl hpp_level_hook(DWORD who)
{
    int i;

    ((void (__cdecl *)(DWORD))HPP_FN_LEVEL)(who);
    for (i = 0; i < 9; i++) {
        WORD *hp = (WORD *)(ADDR_SAVE_RECORDS + (DWORD)i * SAVE_RECORD_SIZE + 0x2c);

        if (*hp > PL_HP_MOST)
            *hp = PL_HP_MOST;
    }
}

/* With the first hp_percent, or at start-up (hpp_report); once. Not possible: hpp_rebuild_hook keeps its ceiling at 22767. */
static void hpp_level_install(void)
{
    static LONG tried;

    if (bench_live)
        hpp_level_live = 1;         /* (bench) its hook stands there and calls this one from now on */
    if (hpp_level_live || InterlockedExchange(&tried, 1))
        return;
    if (command_call_goes_to(HPP_SITE_LEVEL, (const void *)HPP_FN_LEVEL) && patch_call(HPP_SITE_LEVEL, HPP_FN_LEVEL, hpp_level_hook)) {
        hpp_level_live = 1;
        return;
    }
    log_line("hp percent: the code at %08lx (levels of whoever waits in the PHS) is not the expected one or cannot be written: nothing is changed there, and whoever wears an hp_percent has %d maximum HP at most", HPP_SITE_LEVEL, PL_HP_MOST - PL_FULL);
    omc_say_owner(HPP_SITE_LEVEL, "hp percent");
}

static void __cdecl hpp_take_hook(int slot, int amount)
{
    if ((amount == 9999 || amount == PL_FULL) && slot >= 0 && slot < 3) {
        int now = *(const short *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10);

        if (now > amount)
            amount = now;
    }
    ((void (__cdecl *)(int, int))HPP_FN_TAKE)(slot, amount);
}

/* The scenes: with a member who can have more than 9999 HP, once. */
static void hpp_take_install(void)
{
    static const BYTE before[] = { 0x0f, 0xbf, 0xd0, 0x52, 0x8b, 0x45, 0xfc, 0x50 };     /* movsx edx,ax; push edx; mov eax,[ebp-4]; push eax */
    static LONG tried;

    if ((!pl_live || !pl_hp) && (!hpp_live || hpp_game_cap() <= 9999))
        return;
    if (InterlockedExchange(&tried, 1))
        return;
    if (hpx_live) {
        hpp_take_live = 1;
        log_line("to 1 HP: on: a scene that takes 9999 or 10000 HP takes all of them, also above 10000");
        return;
    }
    if (!bytes_are(HPP_SITE_TAKE - sizeof before, before, sizeof before) || !command_call_goes_to(HPP_SITE_TAKE, (const void *)HPP_FN_TAKE)) {
        log_line("to 1 HP: NOT on: the code at %08lx is not the expected one: nothing is changed, a scene that brings the party to 1 HP takes only 9999 or 10000", HPP_SITE_TAKE);
        return;
    }
    if (patch_call(HPP_SITE_TAKE, HPP_FN_TAKE, hpp_take_hook)) {
        hpp_take_live = 1;
        log_line("to 1 HP: on: a scene that takes 9999 or 10000 HP takes all of them, also above 10000");
    }
}

static void ap_report(void);            /* (attack percent) attack_percent.inc, this and the next */
static void ap_battle_line(int slot);

static void hpp_thing(char *out, int n)
{
    if (n < LB_ITEMS)
        wsprintfA(out, "item %d (%s)", n, type_log_name(n));
    else
        wsprintfA(out, "materia %d", n - LB_ITEMS);
}

/* The values of thing n, "50" or "50/100/150" (at most 20 x 5 letters). */
static void hpp_say(char *out, int which, int n)
{
    int i;

    if (n < LB_ITEMS) {
        wsprintfA(out, "%d", hpp_item[which][n]);
        return;
    }
    for (i = 0; i < hpp_materia[which][n - LB_ITEMS].count; i++)
        out += wsprintfA(out, i ? "/%d" : "%d", hpp_materia[which][n - LB_ITEMS].value[i]);
}

/* How many things have one that is not 0, which is the first, and how many have one above 0. */
static int hpp_count(int which, int *first, int *above)
{
    int count = 0, n, i;

    *above = 0;
    for (n = 0; n < LB_ITEMS + 255; n++) {
        BOOL some = FALSE, more = FALSE;

        if (n < LB_ITEMS)
            some = hpp_item[which][n] != 0, more = hpp_item[which][n] > 0;
        else
            for (i = 0; i < hpp_materia[which][n - LB_ITEMS].count; i++)
                some |= hpp_materia[which][n - LB_ITEMS].value[i] != 0, more |= hpp_materia[which][n - LB_ITEMS].value[i] > 0;
        if (some && !count++)
            *first = n;
        *above += more;
    }
    return count;
}

/* After each reading of the gear and materia files (after lb_report). Nothing without an hp_percent or mp_percent. */
static void hpp_report(void)
{
    static LONG refused;
    int first[2] = { 0, 0 }, above[2], count = hpp_count(0, &first[0], &above[0]), count_mp = hpp_count(1, &first[1], &above[1]);
    char thing[80], values[128];

    if ((count || count_mp) && hpx_live)
        hpp_live = 1;           /* (hp share) its hook stands there and calls this one */
    if (count && hpx_live)
        hpp_level_live = 1;
    if ((count || count_mp) && !hpp_live && !refused) {
        const void *to = command_call_goes_to(PL_SITE_REBUILD, pl_rebuild_hook) ? (const void *)pl_rebuild_hook : (const void *)PL_FN_REBUILD;

        if (!command_call_goes_to(PL_SITE_REBUILD, to)) {
            log_line("hp percent: NOT on: the code at %08lx is not the expected one: nothing is changed, hp_percent and mp_percent do nothing", PL_SITE_REBUILD);
            omc_say_owner(PL_SITE_REBUILD, "hp percent");
            refused = 1;
        } else if (patch_call(PL_SITE_REBUILD, (DWORD)to, hpp_rebuild_hook)) {
            hpp_live = 1;
        }
    }
    if (count && hpp_live)
        hpp_level_install();
    if (pl_live && (pl_hp || hpp_game_cap() > 9999)) {      /* with no hp_percent left, too: HP it gave can still wait in the save, up to 32767 */
        if (hpx_live)
            hpp_level_live = 1;         /* (hp share) hpx_level_hook stands there */
        hpp_level_install();
    }
    hpp_take_install();
    ap_report();                /* (attack percent) */
    pm_install();               /* (percent menu) */
    if (count && hpp_live) {
        hpp_thing(thing, first[0]);
        hpp_say(values, 0, first[0]);
        log_line("hp percent: on: %d thing(s) change the maximum HP of whoever wears them, the first is %s with %s percent of the base HP", count, thing, values);
        if (above[0] && !pl_hp && hpp_game_cap() == 9999)
            log_line("hp percent: the maximum still ends at 9999: for more, equipment_break_max_hp (with breaking_limits = on) in the game file and break_limit = hp on something worn");
    }
    if (count_mp && hpp_live) {
        hpp_thing(thing, first[1]);
        hpp_say(values, 1, first[1]);
        log_line("mp percent: on: %d thing(s) change the maximum MP of whoever wears them, the first is %s with %s percent of the base MP", count_mp, thing, values);
        if (above[1] && !pl_mp)
            log_line("mp percent: the maximum still ends at 999: for more, equipment_break_max_mp (with breaking_limits = on) in the game file and break_limit = mp on something worn");
    }
}

/* load_scene_hook, as a battle begins: a line for each member who wears such a thing. */
static void hpp_battle_line(void)
{
    int slot, percent;

    for (slot = 0; slot < 3; slot++) {
        BYTE id = ((const BYTE *)ADDR_PARTY)[slot];

        ap_battle_line(slot);           /* (attack percent) */
        if (!hpp_live)
            continue;
        if ((percent = hpp_slot(slot, 0)) != 0)
            log_line("hp percent: slot %d (character %d): %d percent of %d base HP, maximum HP %d", slot, id, percent,
                     *(const WORD *)(ADDR_SAVE_RECORDS + (DWORD)((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE + 0x2e),
                     hpx_slot_most(slot, *(const WORD *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x12)));
        if ((percent = hpp_slot(slot, 1)) != 0)
            log_line("mp percent: slot %d (character %d): %d percent of %d base MP, maximum MP %d", slot, id, percent,
                     *(const WORD *)(ADDR_SAVE_RECORDS + (DWORD)((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE + 0x32),
                     *(const WORD *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x16));
    }
}
/* ==== HP PERCENT: END ==== */
