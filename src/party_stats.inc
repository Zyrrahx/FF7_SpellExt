/* ==== PARTY STATS: BEGIN ==== equipment_break_max_stats in the game file (needs breaking_limits = on; read at start-up): a party member's
   strength with the attack made from it, and magic with the magic attack made from it, above 255, up to 999. The other stats
   stay as the game has them. The save keeps the game's bytes: what the caps cut is worked out again at each rebuild of a party
   slot. Every byte of the game holds the figure up to 255; the wide figure stands beside it and is used only while that byte is
   the one written with it, so whoever changes the byte (a battle script) is still obeyed.
     005cb50f              (pl_rebuild_hook) strength and magic from base, sources, gear and materia without the caps
     005cb670              attack and magic attack, the party record's WORDS +8 and +0xc (005ce425 runs first)
     005cf856, 005cfd0d    (pl_battle_hook) into battle, from those two words: the Battle Square halves the first
     005d18f2, 005d18c0    the attacker's figure on its way to the action (005c7eb3 adds the battle's percentages)
     005dceea              the party merged into one member (005df5d7, additional effect 0x10)
     008ff1fc, 008ff200    the physical and the magic damage formula: the game's, in 64 bits
     005deca3              Throw, which calls the physical one; its strength
     00704dbe, 00704e61    the Status page's strength and magic; 007051a9, 00705244 at half the size
   One item of its own, beside party_limits.inc's: all places checked first, then all written, or none.
   The mod New Threat 2.0 changes the physical formula and its steps (criticals, the back row, Defend, Barrier, Sadness): a second form
   that is known (st_new_threat), and st_physical and st_shared count as it does. */

/* PARTY STATS PURE BEGIN (no Windows, no game memory) */
#define ST_MOST         999         /* three digits on the Status page */
#define ST_HOLD         10000000    /* a formula's result: above every damage limit of the game file (9999999), and what the game multiplies it by afterwards (22 times at most) stays inside 32 bits */

static int st_held(int n, int most)
{
    return n < 0 ? 0 : n > most ? most : n;
}

/* A stat before its materia, uncut. base: the record's own and its sources; gear: the sum of the pieces' bonuses; add: what the
   game adds for accessory 0x19. `now`: the byte the game made of them (the gear's sum kept in a byte, the total cut at 255): with
   another one there somebody else had a say, and it stands. */
static int st_uncut(int base, int gear, int add, int now)
{
    int game = base + (gear & 0xff) + add;

    return (game > 255 ? 255 : game) == now ? base + gear + add : now;
}

/* ... and with its materia: a percentage (held by the game to 100) and a plain amount. */
static int st_total(int uncut, int percent, int flat, int most)
{
    return st_held(uncut + uncut * (percent > 100 ? 100 : percent) / 100 + flat, most);
}

/* n / d, cut towards 0 as the game's idiv does; the low half of the quotient by one `div` (no library here divides 64 bits). */
static long long st_div(long long n, DWORD d)
{
    unsigned long long u = n < 0 ? 0 - (unsigned long long)n : (unsigned long long)n;
    DWORD high = (DWORD)(u >> 32), low = (DWORD)u, rest = high % d;

    high /= d;
    __asm__("divl %2" : "+a"(low), "+d"(rest) : "rm"(d) : "cc");
    u = (unsigned long long)high << 32 | low;
    return n < 0 ? -(long long)u : (long long)u;
}

/* The two formulas up to the action's own changes (005de617-005de682; 005de9d4-005dea17). a: attack or magic attack, level,
   d: the target's defense, power. */
static long long st_physical_base(int a, int level, int d, int power)
{
    long long base = a + (long long)(a * level / 32) * ((a + level) / 32);

    return base * (0x200 - d) * power >> 13;
}

static long long st_magic_base(int a, int level, int d, int power)
{
    return (long long)(6 * (a + level)) * (0x200 - d) * power >> 13;
}
/* PARTY STATS PURE END */

#define ST_FN_DERIVED           0x005ce425u
#define ST_SITE_DERIVED         0x005cb670u
#define ST_FN_WEIGH             0x005c7eb3u  /* (actor, value, field): the value with the battle's percentage; field 0 attack, 1 magic attack */
#define ST_FN_MERGE             0x005df5d7u
#define ST_MERGE_PERCENT        0x007b77c8u  /* signed bytes: attack, magic attack, ... */
#define ST_FN_PHYSICAL          0x005de5dfu
#define ST_FN_MAGIC             0x005de9b8u
#define ST_ENTRY_PHYSICAL       0x008ff1fcu
#define ST_ENTRY_MAGIC          0x008ff200u
#define ST_FORMULAS             0x005de5dfu  /* .. 005dea6d: both formulas and the four steps they share */
#define ST_FORMULA_SIZE         0x48e
#define ST_FN_RANDOM            0x005c8ba1u  /* the next of the game's 256 shuffled bytes */
#define ST_FN_ARMOUR            0x006cb96eu  /* (number): the record */
#define ST_FN_ACCESSORY         0x006cb97eu
#define ST_AT_TWO_ACCESSORIES   0x006c5731u  /* 69 c9: the game's; 6b c9 42 d1: Gameplay Tweaks' second accessory is counted */
#define ST_SECOND_ACCESSORY     0x1b
#define ST_ACTORS               0x009ab0dcu
#define ST_ACTOR_SIZE           0x68
#define ST_STATUS_SLOT          0x00dca478u  /* the party slot the Status page shows */

static BOOL st_new_threat;              /* the formulas are New Threat 2.0's (st_unlike) */
static int st_most;                     /* the key, as the run uses it; 0 off */
static LONG st_live;
struct st_wide { WORD value[2]; BYTE byte[2]; };    /* [0] strength or attack, [1] magic or magic attack; the byte that stood beside it */
static struct st_wide st_member[256];   /* the primary figures by character ID: right after the main menu swaps two party records, too */
static struct st_wide st_battle[3];     /* attack and magic attack in battle, by party slot */
static struct { int slot, breaks, uncut[2], materia[2], gear[2]; } st_now;     /* the rebuild going on; slot -1: none; breaks: bit 0 strength and attack, bit 1 magic and magic attack */
static int lb_most_stat(int slot, int k);   /* (limit breakers) the ceiling of attack (0) or magic attack (1) and the stat it is made of; 0: the game's */

/* What the pieces worn add to stat `type`, not cut to a byte. Each bonus is 0 to 255, as the gear files of SpellExt have it: a kernel
   that keeps a minus as a high byte (-5 as 251) is not told apart from one that adds 251. */
static int st_gear(const BYTE *record, const BYTE *save, int type, int second)
{
    const BYTE *weapon = record + 0x408 + 0x14, *p = ((const BYTE *(__cdecl *)(DWORD))ST_FN_ARMOUR)(save[SAVE_RECORD_ARMOUR]) + 0x18;
    int i, k, sum = 0;

    for (i = 0; i < 4; i++) {
        sum += weapon[i] == type ? weapon[4 + i] : 0;
        sum += p[i] == type ? p[4 + i] : 0;
    }
    for (k = 0; k <= second; k++) {
        BYTE worn = save[k ? ST_SECOND_ACCESSORY : SAVE_RECORD_ACCESSORY];

        if (worn == 0xff)
            continue;
        p = ((const BYTE *(__cdecl *)(DWORD))ST_FN_ACCESSORY)(worn);
        for (i = 0; i < 2; i++)
            sum += p[i] == type ? p[2 + i] : 0;
    }
    return sum;
}

/* pl_rebuild_hook, before the game's sums: the two figures and what the materia adds, before anything is cut. */
static void st_rebuild_before(void)
{
    const BYTE *record = *(const BYTE *const *)PL_REBUILT, *save;
    DWORD slot = ((DWORD)record - ADDR_PARTY_COPY) / PARTY_COPY_SIZE;
    int k, second = *(const BYTE *)ST_AT_TWO_ACCESSORIES == 0x6b, add;
    BYTE id;

    st_now.slot = -1;
    if (!st_live || slot > 2 || (id = ((const BYTE *)ADDR_PARTY)[slot]) == 0xff)
        return;
    st_now.breaks = 0;
    for (k = 0; k < 2; k++)         /* (limit breakers) not a wearer: the game's sums; and no wide figure of an earlier rebuild stays beside its byte */
        if (lb_most_stat((int)slot, k))
            st_now.breaks |= 1 << k;
        else
            st_member[id].value[k] = 0;
    if (!st_now.breaks)
        return;
    save = (const BYTE *)ADDR_SAVE_RECORDS + ((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE;
    add = 15 * ((save[SAVE_RECORD_ACCESSORY] == 0x19) + (second && save[ST_SECOND_ACCESSORY] == 0x19));
    for (k = 0; k < 2; k++) {
        int type = 2 * k;           /* 0 strength, 2 magic: their place in every list of the six */

        st_now.uncut[k] = st_uncut(save[2 + type] + save[8 + type], st_gear(record, save, type, second), add, *(const short *)(PL_TOTALS + 2 * type));
        st_now.materia[k] = *(const short *)(PL_FLATS + 2 * type);
    }
    st_now.slot = (int)slot;
}

/* ... and after them: the percentages are the game's (held to 100). */
static void st_rebuild_after(void)
{
    BYTE *record = *(BYTE *const *)PL_REBUILT;
    int k;

    if (st_now.slot < 0)
        return;
    for (k = 0; k < 2; k++) {
        struct st_wide *w = &st_member[((const BYTE *)ADDR_PARTY)[st_now.slot]];
        int type = 2 * k, n;

        if (!(st_now.breaks & 1 << k))
            continue;
        n = st_total(st_now.uncut[k], *(const short *)(PL_PERCENTS + 2 * type), st_now.materia[k], st_most);
        w->value[k] = (WORD)n;
        w->byte[k] = record[2 + type] = (BYTE)(n > 255 ? 255 : n);
        *(WORD *)(PL_TOTALS + 2 * type) = w->byte[k];
        st_now.gear[k] = *(const short *)(PL_DERIVED + 2 * type);   /* the weapon's attack; the gear's magic attack */
    }
}

static void __cdecl st_derived_hook(void)
{
    BYTE *record = *(BYTE *const *)PL_REBUILT;
    int k;

    ((void (__cdecl *)(void))ST_FN_DERIVED)();
    if (st_now.slot < 0)
        return;
    for (k = 0; k < 2; k++)
        if (st_now.breaks & 1 << k)
            *(WORD *)(record + (k ? 0x0c : 0x08)) = (WORD)st_held(st_now.gear[k] + st_member[((const BYTE *)ADDR_PARTY)[st_now.slot]].value[k], st_most);
    st_now.slot = -1;
}

/* A member's strength (0) or magic (1): `byte` as somebody reads it from the party record of `slot`. */
static int st_primary(int slot, int k, int byte)
{
    BYTE id = slot >= 0 && slot < 3 ? ((const BYTE *)ADDR_PARTY)[slot] : 0xff;

    return id != 0xff && st_member[id].value[k] > 255 && st_member[id].byte[k] == byte ? st_member[id].value[k] : byte;
}

/* The attack (0) or magic attack (1) of party slot 0-2 in battle. */
static int st_figure(int slot, int k)
{
    int byte = *(const BYTE *)(ST_ACTORS + (DWORD)slot * ST_ACTOR_SIZE + 0x0d + (DWORD)k);

    return st_battle[slot].value[k] > 255 && st_battle[slot].byte[k] == byte ? st_battle[slot].value[k] : byte;
}

static void st_figure_set(int slot, int k, int n, BYTE *actor)
{
    if (n > 255)
        actor[0x0d + k] = 255;          /* the game wrote its low byte */
    st_battle[slot].value[k] = (WORD)n;
    st_battle[slot].byte[k] = actor[0x0d + k];
}

/* pl_battle_hook, after the game's routine: from the party record's words. */
static void st_battle_begin(const BYTE *record, int slot, BYTE *actor)
{
    int k;

    for (k = 0; st_live && k < 2; k++)
        if (lb_most_stat(slot, k))
            st_figure_set(slot, k, *(const WORD *)(record + (k ? 0x0c : 0x08)), actor);
        else
            st_battle[slot].value[k] = 0;       /* (limit breakers) not a wearer: the byte as the game wrote it */
}

static int __cdecl st_weigh_hook(int actor, int value, int field)
{
    if (actor >= 0 && actor < 3 && (field == 0 || field == 1))
        value = st_figure(actor, field);
    return ((int (__cdecl *)(int, int, int))ST_FN_WEIGH)(actor, value, field);
}

/* The mean of those present, a percentage more, held: as 005df5d7, which knows the bytes only. */
static void __cdecl st_merge_hook(void)
{
    int actor = **(const int *const *)ADDR_ACTION_PTR, wide[2] = { 0, 0 }, bytes[2] = { 0, 0 }, count = 0, i, k;

    for (i = 0; i < 3; i++) {
        const BYTE *a = (const BYTE *)ST_ACTORS + i * ST_ACTOR_SIZE;

        if (a[8] == 0xff)
            continue;
        count++;
        for (k = 0; k < 2; k++) {
            wide[k] += st_figure(i, k);
            bytes[k] += a[0x0d + k];
        }
    }
    ((void (__cdecl *)(void))ST_FN_MERGE)();
    if (!count || actor < 0 || actor > 2)
        return;
    for (k = 0; k < 2; k++) {
        BYTE *a = (BYTE *)ST_ACTORS + actor * ST_ACTOR_SIZE;
        int percent = ((const signed char *)ST_MERGE_PERCENT)[k], w = wide[k] / count, b = bytes[k] / count;

        if (!lb_most_stat(actor, k)) {          /* (limit breakers) not a wearer: the game's own mean, of the figures as it holds them (255 at most) */
            st_battle[actor].value[k] = 0;
            continue;
        }
        w = st_held(w + w * percent / 100, st_most);
        b = b + b * percent / 100;
        if (a[0x0d + k] == (BYTE)(b > 255 ? 255 : b))   /* the game's own mean, of figures it knows cut to 255 */
            a[0x0d + k] = (BYTE)(w > 255 ? 255 : w);
        else
            w = a[0x0d + k];
        st_figure_set(actor, k, w, a);
    }
}

/* ---- The formulas: as 005de5df and 005de9b8 with the steps they share, in the same order ---- */

/* What Defend, Barrier and MBarrier leave: a half; New Threat's caves 00913d00 and 00913d22: four sixths, in one division. */
static long long st_guarded(long long n)
{
    return st_new_threat ? st_div(n * 4, 6) : st_div(n, 2);
}

/* 005de958, 005de8f4, 005de82c: Sadness (the caller's bit 0x10), the share of one among several targets, Barrier and MP Turbo. */
static long long st_shared(int *action, long long n, BOOL whole)
{
    if (action[0x8a] & 0x10)
        n -= st_new_threat ? st_div(n, 20) : st_div(n * 3, 10);
    if (action[0x2b])
        n >>= 1;
    else if (!whole && action[0x2e] >= 2 && !(action[0x14] & 0x80))
        n = st_div(n * 2, 3);
    if (action[0x1b] & 4) {
        if (action[0x8a] & 0x20000)
            action[0x86] |= 0x8000;
    } else if (action[0x8a] & 0x10000) {
        action[0x86] |= 0x4000;
    }
    if (action[0x86] & 0xc000)
        n = st_guarded(n);
    if (action[0x3a])
        n += st_div(n * action[0x3a], 100);
    return n;
}

/* 005de988: 3841 to 4096 parts of 4096, 1 instead of 0; then held. */
static int st_random(long long n)
{
    n = n * ((((int (__cdecl *)(void))ST_FN_RANDOM)() & 0xff) + 0xf01) >> 12;
    return n > ST_HOLD ? ST_HOLD : n ? (int)n : 1;
}

/* Figures no action of the game has (below 0): its own routine answers. */
static BOOL st_odd(const int *action)
{
    return action[0x13] < 0 || action[0x13] > 0xffff || action[1] < 0 || action[1] > 0xffff || action[0x84] < 0 || action[0x84] > 0x200 || action[0x12] < 0;
}

static void __cdecl st_physical(void)
{
    int *action = *(int **)ADDR_ACTION_PTR;
    DWORD target = ST_ACTORS + (DWORD)action[0x82] * ST_ACTOR_SIZE;
    long long n;
    BOOL behind;

    if (st_odd(action)) {
        ((void (__cdecl *)(void))ST_FN_PHYSICAL)();
        return;
    }
    if (!(action[0x1b] & 0x2000))
        action[0x88] |= 2;
    n = st_physical_base(action[0x13], action[1], action[0x84], action[0x12]);
    if (action[0x88] & 2)               /* a critical hit; 00913d32: the half more */
        n = st_new_threat ? n * 3 >> 1 : n << 1;
    if (action[0x32] & 0x800000)
        n = n * 3 >> 1;
    behind = FALSE;                     /* the back row, the target's or the attacker's: a short-range attack only (the game: also every attack of the enemies' command 0x20; New Threat: no such command) */
    if ((action[0x14] & 0x20) || action[0x0a] == (st_new_threat ? 0x50 : 0x20))
        behind = ((*(const DWORD *)(target + 4) | *(const DWORD *)(ST_ACTORS + (DWORD)action[0] * ST_ACTOR_SIZE + 4)) & 0x40) != 0;
    if (behind)                         /* 00913d10: four fifths (its cdq and sub change nothing from 0 up) */
        n = st_new_threat ? st_div(n * 4, 5) : st_div(n, 2);
    if (*(const DWORD *)(target + 4) & 0x20)
        n = st_guarded(n);
    if (action[0x8d] & 1)
        n = n * *(const BYTE *)(target + 0x12) >> 3;
    if (action[0x32] & 0x800)
        n >>= 2;
    n = st_shared(action, n, FALSE);
    if (action[0x32] & 0x1000)
        n = 0;
    action[0x85] = st_random(n);
}

static void __cdecl st_magic(void)
{
    int *action = *(int **)ADDR_ACTION_PTR;

    if (st_odd(action)) {
        ((void (__cdecl *)(void))ST_FN_MAGIC)();
        return;
    }
    action[0x85] = st_random(st_shared(action, st_magic_base(action[0x13], action[1], action[0x84], action[0x12]), (action[0x14] & 0x0c) == 4));
}

/* Throw (005dec8a) has just made its attack of twice the figure its set-up noted: the weapon's attack and the strength's byte. */
static void __cdecl st_throw_hook(void)
{
    int *action = *(int **)ADDR_ACTION_PTR, actor = action[0];

    if (actor >= 0 && actor < 3) {
        int byte = *(const BYTE *)(ADDR_PARTY_COPY + (DWORD)actor * PARTY_COPY_SIZE + 2);

        if (action[0x36] >= byte && action[0x13] == 2 * action[0x36])
            action[0x13] += 2 * (st_primary(actor, 0, byte) - byte);
    }
    st_physical();
}

/* ---- The Status page ---- */
#define ST_NUMBER(name, k, routine) \
    static void __cdecl name(int x, int y, DWORD value, int digits, int colour, DWORD depth) \
    { \
        value = (DWORD)st_primary(*(const int *)ST_STATUS_SLOT, k, (int)value); \
        ((void (__cdecl *)(int, int, DWORD, int, int, DWORD))routine)(x, y, value, digits, colour, depth); \
    }
ST_NUMBER(st_number_strength, 0, PL_FN_NUMBER)
ST_NUMBER(st_number_magic, 1, PL_FN_NUMBER)
ST_NUMBER(st_half_strength, 0, PL_FN_NUMBER_HALF)
ST_NUMBER(st_half_magic, 1, PL_FN_NUMBER_HALF)

/* ---- The places ---- */
static const struct { DWORD at, to; void *hook; } st_calls[] = {
    { PL_SITE_REBUILD, PL_FN_REBUILD, pl_rebuild_hook },    /* the first three: party_limits.inc's, which may have them already */
    { PL_SITE_BATTLE, PL_FN_BATTLE, pl_battle_hook },
    { PL_SITE_SQUARE, PL_FN_BATTLE, pl_battle_hook },
    { ST_SITE_DERIVED, ST_FN_DERIVED, st_derived_hook },
    { 0x005d18f2u, ST_FN_WEIGH, st_weigh_hook },
    { 0x005d18c0u, ST_FN_WEIGH, st_weigh_hook },
    { 0x005dceeau, ST_FN_MERGE, st_merge_hook },
    { 0x005deca3u, ST_FN_PHYSICAL, st_throw_hook },
    { 0x00704dbeu, PL_FN_NUMBER, st_number_strength },
    { 0x00704e61u, PL_FN_NUMBER, st_number_magic },
    { 0x007051a9u, PL_FN_NUMBER_HALF, st_half_strength },
    { 0x00705244u, PL_FN_NUMBER_HALF, st_half_magic },
};
#define ST_CALLS ((int)(sizeof st_calls / sizeof st_calls[0]))
#define ST_PLACES (ST_CALLS + 2)

/* 005de5df-005dea6c whole. */
static const BYTE st_formula_code[ST_FORMULA_SIZE] = {
    0x55, 0x8b, 0xec, 0x83, 0xec, 0x14, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x48, 0x6c, 0x81, 0xe1, 0x00, 0x20, 0x00, 0x00,
    0x85, 0xc9, 0x75, 0x1a, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x82, 0x20, 0x02, 0x00, 0x00, 0x0c, 0x02, 0x8b, 0x0d,
    0x0c, 0xce, 0x99, 0x00, 0x89, 0x81, 0x20, 0x02, 0x00, 0x00, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x42, 0x4c, 0x89,
    0x45, 0xf0, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x51, 0x04, 0x89, 0x55, 0xfc, 0x8b, 0x45, 0xfc, 0x0f, 0xaf, 0x45,
    0xf0, 0x99, 0x83, 0xe2, 0x1f, 0x03, 0xc2, 0x8b, 0xc8, 0xc1, 0xf9, 0x05, 0x8b, 0x45, 0xfc, 0x03, 0x45, 0xf0, 0x99, 0x83,
    0xe2, 0x1f, 0x03, 0xc2, 0xc1, 0xf8, 0x05, 0x0f, 0xaf, 0xc8, 0x03, 0x4d, 0xf0, 0x89, 0x4d, 0xec, 0x8b, 0x15, 0x0c, 0xce,
    0x99, 0x00, 0xb8, 0x00, 0x02, 0x00, 0x00, 0x2b, 0x82, 0x10, 0x02, 0x00, 0x00, 0x8b, 0x4d, 0xec, 0x0f, 0xaf, 0xc8, 0x8b,
    0x15, 0x0c, 0xce, 0x99, 0x00, 0x0f, 0xaf, 0x4a, 0x48, 0x8b, 0xc1, 0x99, 0x81, 0xe2, 0xff, 0x1f, 0x00, 0x00, 0x03, 0xc2,
    0xc1, 0xf8, 0x0d, 0x89, 0x45, 0xf4, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x88, 0x20, 0x02, 0x00, 0x00, 0x83, 0xe1, 0x02,
    0x85, 0xc9, 0x74, 0x08, 0x8b, 0x55, 0xf4, 0xd1, 0xe2, 0x89, 0x55, 0xf4, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x88, 0xc8,
    0x00, 0x00, 0x00, 0x81, 0xe1, 0x00, 0x00, 0x80, 0x00, 0x85, 0xc9, 0x74, 0x11, 0x8b, 0x55, 0xf4, 0x6b, 0xd2, 0x03, 0x89,
    0x55, 0xf4, 0x8b, 0x45, 0xf4, 0xd1, 0xf8, 0x89, 0x45, 0xf4, 0xc7, 0x45, 0xf8, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x0d, 0x0c,
    0xce, 0x99, 0x00, 0x8b, 0x91, 0x08, 0x02, 0x00, 0x00, 0x6b, 0xd2, 0x68, 0x8b, 0x82, 0xe0, 0xb0, 0x9a, 0x00, 0x83, 0xe0,
    0x40, 0x85, 0xc0, 0x74, 0x07, 0xc7, 0x45, 0xf8, 0x01, 0x00, 0x00, 0x00, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x51,
    0x50, 0x83, 0xe2, 0x20, 0x85, 0xd2, 0x75, 0x0b, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x83, 0x78, 0x28, 0x20, 0x75, 0x21, 0x8b,
    0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x11, 0x6b, 0xd2, 0x68, 0x8b, 0x82, 0xe0, 0xb0, 0x9a, 0x00, 0x83, 0xe0, 0x40, 0x85,
    0xc0, 0x74, 0x07, 0xc7, 0x45, 0xf8, 0x01, 0x00, 0x00, 0x00, 0xeb, 0x07, 0xc7, 0x45, 0xf8, 0x00, 0x00, 0x00, 0x00, 0x83,
    0x7d, 0xf8, 0x00, 0x74, 0x0b, 0x8b, 0x45, 0xf4, 0x99, 0x2b, 0xc2, 0xd1, 0xf8, 0x89, 0x45, 0xf4, 0x8b, 0x0d, 0x0c, 0xce,
    0x99, 0x00, 0x8b, 0x91, 0x08, 0x02, 0x00, 0x00, 0x6b, 0xd2, 0x68, 0x8b, 0x82, 0xe0, 0xb0, 0x9a, 0x00, 0x83, 0xe0, 0x20,
    0x85, 0xc0, 0x74, 0x0b, 0x8b, 0x45, 0xf4, 0x99, 0x2b, 0xc2, 0xd1, 0xf8, 0x89, 0x45, 0xf4, 0x8b, 0x0d, 0x0c, 0xce, 0x99,
    0x00, 0x8b, 0x91, 0x34, 0x02, 0x00, 0x00, 0x83, 0xe2, 0x01, 0x85, 0xd2, 0x74, 0x22, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b,
    0x88, 0x08, 0x02, 0x00, 0x00, 0x6b, 0xc9, 0x68, 0x33, 0xd2, 0x8a, 0x91, 0xee, 0xb0, 0x9a, 0x00, 0x8b, 0x45, 0xf4, 0x0f,
    0xaf, 0xc2, 0xc1, 0xf8, 0x03, 0x89, 0x45, 0xf4, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x91, 0xc8, 0x00, 0x00, 0x00,
    0x81, 0xe2, 0x00, 0x08, 0x00, 0x00, 0x85, 0xd2, 0x74, 0x09, 0x8b, 0x45, 0xf4, 0xc1, 0xf8, 0x02, 0x89, 0x45, 0xf4, 0x8b,
    0x4d, 0xf4, 0x51, 0xe8, 0x91, 0x01, 0x00, 0x00, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf4, 0x6a, 0x00, 0x8b, 0x55, 0xf4, 0x52,
    0xe8, 0x1c, 0x01, 0x00, 0x00, 0x83, 0xc4, 0x08, 0x89, 0x45, 0xf4, 0x8b, 0x45, 0xf4, 0x50, 0xe8, 0x45, 0x00, 0x00, 0x00,
    0x83, 0xc4, 0x04, 0x89, 0x45, 0xf4, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x91, 0xc8, 0x00, 0x00, 0x00, 0x81, 0xe2,
    0x00, 0x10, 0x00, 0x00, 0x85, 0xd2, 0x74, 0x07, 0xc7, 0x45, 0xf4, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x45, 0xf4, 0x50, 0xe8,
    0x75, 0x01, 0x00, 0x00, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf4, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x55, 0xf4, 0x89,
    0x91, 0x14, 0x02, 0x00, 0x00, 0x8b, 0xe5, 0x5d, 0xc3, 0x55, 0x8b, 0xec, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x48, 0x6c,
    0x83, 0xe1, 0x04, 0x85, 0xc9, 0x74, 0x31, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x82, 0x28, 0x02, 0x00, 0x00, 0x25,
    0x00, 0x00, 0x02, 0x00, 0x85, 0xc0, 0x74, 0x1a, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x91, 0x18, 0x02, 0x00, 0x00,
    0x80, 0xce, 0x80, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x89, 0x90, 0x18, 0x02, 0x00, 0x00, 0xeb, 0x30, 0x8b, 0x0d, 0x0c, 0xce,
    0x99, 0x00, 0x8b, 0x91, 0x28, 0x02, 0x00, 0x00, 0x81, 0xe2, 0x00, 0x00, 0x01, 0x00, 0x85, 0xd2, 0x74, 0x1a, 0xa1, 0x0c,
    0xce, 0x99, 0x00, 0x8b, 0x88, 0x18, 0x02, 0x00, 0x00, 0x80, 0xcd, 0x40, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x89, 0x8a,
    0x18, 0x02, 0x00, 0x00, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x88, 0x18, 0x02, 0x00, 0x00, 0x81, 0xe1, 0x00, 0xc0, 0x00,
    0x00, 0x85, 0xc9, 0x74, 0x0b, 0x8b, 0x45, 0x08, 0x99, 0x2b, 0xc2, 0xd1, 0xf8, 0x89, 0x45, 0x08, 0x8b, 0x15, 0x0c, 0xce,
    0x99, 0x00, 0x83, 0xba, 0xe8, 0x00, 0x00, 0x00, 0x00, 0x74, 0x21, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x4d, 0x08, 0x0f,
    0xaf, 0x88, 0xe8, 0x00, 0x00, 0x00, 0x8b, 0xc1, 0x99, 0xb9, 0x64, 0x00, 0x00, 0x00, 0xf7, 0xf9, 0x8b, 0x55, 0x08, 0x03,
    0xd0, 0x89, 0x55, 0x08, 0x8b, 0x45, 0x08, 0x5d, 0xc3, 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x0c, 0x00, 0x75, 0x28, 0xa1, 0x0c,
    0xce, 0x99, 0x00, 0x83, 0xb8, 0xb8, 0x00, 0x00, 0x00, 0x02, 0x7c, 0x13, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x51,
    0x50, 0x81, 0xe2, 0x80, 0x00, 0x00, 0x00, 0x85, 0xd2, 0x74, 0x07, 0xc7, 0x45, 0x0c, 0x01, 0x00, 0x00, 0x00, 0xa1, 0x0c,
    0xce, 0x99, 0x00, 0x83, 0xb8, 0xac, 0x00, 0x00, 0x00, 0x00, 0x74, 0x0a, 0x8b, 0x4d, 0x08, 0xd1, 0xf9, 0x89, 0x4d, 0x08,
    0xeb, 0x16, 0x83, 0x7d, 0x0c, 0x00, 0x75, 0x10, 0x8b, 0x45, 0x08, 0xd1, 0xe0, 0x99, 0xb9, 0x03, 0x00, 0x00, 0x00, 0xf7,
    0xf9, 0x89, 0x45, 0x08, 0x8b, 0x45, 0x08, 0x5d, 0xc3, 0x55, 0x8b, 0xec, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x88, 0x28,
    0x02, 0x00, 0x00, 0x83, 0xe1, 0x10, 0x85, 0xc9, 0x74, 0x16, 0x8b, 0x45, 0x08, 0x6b, 0xc0, 0x03, 0x99, 0xb9, 0x0a, 0x00,
    0x00, 0x00, 0xf7, 0xf9, 0x8b, 0x55, 0x08, 0x2b, 0xd0, 0x89, 0x55, 0x08, 0x8b, 0x45, 0x08, 0x5d, 0xc3, 0x55, 0x8b, 0xec,
    0xe8, 0x11, 0xa2, 0xfe, 0xff, 0x25, 0xff, 0x00, 0x00, 0x00, 0x05, 0x01, 0x0f, 0x00, 0x00, 0x8b, 0x4d, 0x08, 0x0f, 0xaf,
    0xc8, 0xc1, 0xf9, 0x0c, 0x89, 0x4d, 0x08, 0x83, 0x7d, 0x08, 0x00, 0x75, 0x07, 0xc7, 0x45, 0x08, 0x01, 0x00, 0x00, 0x00,
    0x8b, 0x45, 0x08, 0x5d, 0xc3, 0x55, 0x8b, 0xec, 0x83, 0xec, 0x0c, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x48, 0x50, 0x83,
    0xe1, 0x0c, 0x33, 0xd2, 0x83, 0xf9, 0x04, 0x0f, 0x94, 0xc2, 0x89, 0x55, 0xfc, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x48,
    0x4c, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x03, 0x4a, 0x04, 0x6b, 0xc9, 0x06, 0x89, 0x4d, 0xf4, 0xa1, 0x0c, 0xce, 0x99,
    0x00, 0xb9, 0x00, 0x02, 0x00, 0x00, 0x2b, 0x88, 0x10, 0x02, 0x00, 0x00, 0x8b, 0x45, 0xf4, 0x0f, 0xaf, 0xc1, 0x8b, 0x15,
    0x0c, 0xce, 0x99, 0x00, 0x0f, 0xaf, 0x42, 0x48, 0x99, 0x81, 0xe2, 0xff, 0x1f, 0x00, 0x00, 0x03, 0xc2, 0xc1, 0xf8, 0x0d,
    0x89, 0x45, 0xf8, 0x8b, 0x45, 0xf8, 0x50, 0xe8, 0x35, 0xff, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf8, 0x8b, 0x4d,
    0xfc, 0x51, 0x8b, 0x55, 0xf8, 0x52, 0xe8, 0xbe, 0xfe, 0xff, 0xff, 0x83, 0xc4, 0x08, 0x89, 0x45, 0xf8, 0x8b, 0x45, 0xf8,
    0x50, 0xe8, 0xe7, 0xfd, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf8, 0x8b, 0x4d, 0xf8, 0x51, 0xe8, 0x34, 0xff, 0xff,
    0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf8, 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x45, 0xf8, 0x89, 0x82, 0x14, 0x02,
    0x00, 0x00, 0x8b, 0xe5, 0x5d, 0xc3,
};
/* Gameplay Tweaks 1.78's "Fix Damage Overflow" (on with its Unlimited Damage too): the only other code taken for the formulas. */
static const BYTE st_gt_product[20] = { 0x0f, 0xaf, 0xc1, 0xf7, 0x62, 0x48, 0xc1, 0xe8, 0x0d, 0x85, 0xd2, 0x74, 0x0e, 0xc1, 0xe2, 0x17, 0x01, 0xd0, 0xeb, 0x07 };        /* 005de667 */
static const BYTE st_gt_random[22] = { 0xf7, 0xe1, 0xc1, 0xe8, 0x0c, 0x85, 0xd2, 0x74, 0x05, 0xc1, 0xe2, 0x14, 0x01, 0xd0, 0x85, 0xc0, 0x74, 0x01, 0x40, 0xeb, 0x04, 0x90 };   /* 005de99d */

/* New Threat 2.0's: seven edits in the formulas and the four caves they jump to. All of them, or the game's own code. */
static const struct { DWORD at; int count; BYTE code[19]; } st_nt_edits[] = {
    { 0x005de697u,  5, { 0xe9, 0x96, 0x56, 0x33, 0x00 } },          /* a critical hit */
    { 0x005de704u,  4, { 0x83, 0x78, 0x28, 0x50 } },                /* the command the row counts for: 0x50 instead of 0x20 */
    { 0x005de73bu,  5, { 0xe9, 0xd0, 0x55, 0x33, 0x00 } },          /* the back row */
    { 0x005de762u,  5, { 0xe9, 0xbb, 0x55, 0x33, 0x00 } },          /* Defend */
    { 0x005de8b7u,  5, { 0xe9, 0x44, 0x54, 0x33, 0x00 } },          /* Barrier, MBarrier */
    { 0x005de970u,  3, { 0x6b, 0xc0, 0x01 } },                      /* Sadness: x 1 */
    { 0x005de974u,  5, { 0xb9, 0x14, 0x00, 0x00, 0x00 } },          /* ... / 20 */
    { 0x00913d00u, 16, { 0x99, 0xc1, 0xe0, 0x02, 0xb9, 0x06, 0x00, 0x00, 0x00, 0xf7, 0xf9, 0xe9, 0xac, 0xab, 0xcc, 0xff } },
    { 0x00913d10u, 18, { 0x99, 0x29, 0xd0, 0xc1, 0xe0, 0x02, 0xb9, 0x05, 0x00, 0x00, 0x00, 0xf7, 0xf9, 0xe9, 0x1e, 0xaa, 0xcc, 0xff } },
    { 0x00913d22u, 16, { 0x99, 0xc1, 0xe0, 0x02, 0xb9, 0x06, 0x00, 0x00, 0x00, 0xf7, 0xf9, 0xe9, 0x35, 0xaa, 0xcc, 0xff } },
    { 0x00913d32u, 19, { 0x8b, 0x55, 0xf4, 0x6b, 0xd2, 0x03, 0xd1, 0xfa, 0x89, 0x55, 0xf4, 0x8b, 0x45, 0xf4, 0xe9, 0x57, 0xa9, 0xcc, 0xff } },
};
#define ST_NT_EDITS ((int)(sizeof st_nt_edits / sizeof st_nt_edits[0]))

/* The byte the formulas should hold at `at`, in the game's own form or in New Threat's. */
static BYTE st_formula_byte(DWORD at, BOOL new_threat)
{
    int i;

    for (i = 0; new_threat && i < ST_NT_EDITS; i++)
        if (at - st_nt_edits[i].at < (DWORD)st_nt_edits[i].count)
            return st_nt_edits[i].code[at - st_nt_edits[i].at];
    return st_formula_code[at - ST_FORMULAS];
}

/* The first place whose code is not the expected one, or 0. Notes whose form the formulas have. */
static DWORD st_unlike(void)
{
    static const BYTE worn[] = { 0x69, 0xc9, 0x84, 0x00 }, worn_two[] = { 0x6b, 0xc9, 0x42, 0xd1 };
    DWORD i;

    for (i = 0; i < (DWORD)ST_CALLS; i++)
        if (!command_call_goes_to(st_calls[i].at, (const void *)st_calls[i].to) && !(i < 3 && command_call_goes_to(st_calls[i].at, st_calls[i].hook)))
            return st_calls[i].at;
    if (*(const DWORD *)ST_ENTRY_PHYSICAL != ST_FN_PHYSICAL)
        return ST_ENTRY_PHYSICAL;
    if (*(const DWORD *)ST_ENTRY_MAGIC != ST_FN_MAGIC)
        return ST_ENTRY_MAGIC;
    st_new_threat = bytes_are(st_nt_edits[0].at, st_nt_edits[0].code, st_nt_edits[0].count);
    for (i = 0; i < ST_FORMULA_SIZE; i++) {
        DWORD at = ST_FORMULAS + i;

        if (at == 0x005de667u && bytes_are(at, st_gt_product, sizeof st_gt_product))
            i += sizeof st_gt_product - 1;
        else if (at == 0x005de99du && bytes_are(at, st_gt_random, sizeof st_gt_random))
            i += sizeof st_gt_random - 1;
        else if (*(const BYTE *)at != st_formula_byte(at, st_new_threat))
            return at;
    }
    for (i = 0; st_new_threat && i < (DWORD)ST_NT_EDITS; i++)       /* the caves, too */
        if (!bytes_are(st_nt_edits[i].at, st_nt_edits[i].code, st_nt_edits[i].count))
            return st_nt_edits[i].at;
    if (!bytes_are(ST_AT_TWO_ACCESSORIES, worn, sizeof worn) && !bytes_are(ST_AT_TWO_ACCESSORIES, worn_two, sizeof worn_two))
        return ST_AT_TWO_ACCESSORIES;
    return 0;
}

static DWORD st_place(int n, BYTE *bytes, int *count)
{
    DWORD at = n < ST_CALLS ? st_calls[n].at : n == ST_CALLS ? ST_ENTRY_PHYSICAL : ST_ENTRY_MAGIC;

    if (n < ST_CALLS) {
        bytes[0] = 0xe8;
        *(DWORD *)(bytes + 1) = (DWORD)st_calls[n].hook - (at + 5);
        *count = 5;
    } else {
        *(DWORD *)bytes = n == ST_CALLS ? (DWORD)st_physical : (DWORD)st_magic;
        *count = 4;
    }
    return at;
}

/* ---- The key ---- (st_asked: party_limits.inc) */
static int lb_key_line(char *start, char *key_end, char *value, char *stop, const char **fault);

/* 0: not this key; 1: read; -1: a mistake (*fault says what; the key is off). */
static int st_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    char *p = value;
    DWORD n = 0;

    if (!word_is(start, key_end, "equipment_break_max_stats"))
        return lb_key_line(start, key_end, value, stop, fault);     /* (limit breakers) */
    st_asked = 0;
    if (word_is(value, stop, "off") || word_is(value, stop, "no"))
        return 1;
    if (stop - value > 9 || !parse_number(&p, stop, &n) || p != stop || n < 256 || n > ST_MOST) {
        *fault = "equipment_break_max_stats must be off or a number from 256 to 999: off is used";
        return -1;
    }
    st_asked = (int)n;
    return 1;
}

/* pl_keys_settle, after its own places. */
static void st_settle(LONG master)
{
    static LONG settled;
    static int first;
    int most = master ? st_asked : 0;
    DWORD at;

    if (InterlockedExchange(&settled, 1)) {
        if (most != first)
            log_line("party stats: the game file now says something else about equipment_break_max_stats: it is read at start-up only, restart the game for the change");
        return;
    }
    first = most;
    if (!master && st_asked)
        log_line("party stats: off (breaking_limits is not on): equipment_break_max_stats is not used");
    if (!most)
        return;
    if ((at = st_unlike()) != 0) {
        log_line("party stats: NOT on: the code at %08lx is not the expected one: nothing is changed, equipment_break_max_stats is not used", at);
        omc_say_owner(at, "party stats");
        return;
    }
    st_most = most;
    st_now.slot = -1;
    if ((at = pl_write_places(st_place, ST_PLACES)) != 0) {
        st_most = 0;
        log_line("party stats: NOT on: %08lx could not be written: nothing is changed, equipment_break_max_stats is not used", at);
        return;
    }
    st_live = 1;
    log_line("party stats: on, %d places: strength with attack and magic with magic attack up to %d (the save keeps the game's bytes)", ST_PLACES, most);
    if (st_new_threat)
        log_line("party stats: New Threat 2.0's damage formula found (criticals, back row, Defend, Barrier, Sadness): its rules are kept");
    if (enemy_hp_limit <= 9999 && !omc_known(OMC_O_BDL))
        log_line("party stats: a hit on an enemy is still held to %lu: raise enemy_damage_limit for the attack above 255 to show", enemy_hp_limit);
}
/* ==== PARTY STATS: END ==== */
