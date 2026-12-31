/* ==== HP SHARE: BEGIN ==== equipment_break_max_hp from 32768 to 99999. The game's HP words are 16 bits, read with a sign. So a member whose real
   maximum is above 32767 has a SHARE in them: word = real HP * the game's own maximum (9999 at most) / real maximum; the real HP stands
   beside it, in four bytes of his save record that neither the game nor a known mod uses (+0x34). Bars, "is he full", "is he dead" are
   right by the share; the save is an ordinary one for the game without this DLL (the same fraction of health, 9999 at most).
     word: 0 only when dead, the own maximum only when really full, at least 1 alive, never 7777 (Lucky 7s)
     the four bytes: bit 31 in use, bits 17-30 the word as it was written, bits 0-16 the real HP
   Is the word still the one written, the real HP counts; was it changed by somebody else (today: every battle), the real HP is
   changed in the same proportion. Everybody else (real maximum 32767 or less) has true numbers in the words, as without this, and
   the four bytes are cleared if they were in use. Nothing is kept of what gear gave: taken off, the HP are cut to the ordinary
   maximum; put on again, only the maximum rises.
   The words of who uses shares are only ever changed by: the rebuild, 006cba6a (pl_add), and the hooks below. The real maximum is worked out
   at each rebuild and kept here, not in the save.
   One item with the battle's: party limits must be on; all places are checked first, then all are written or none; none: 32767 stays the limit.
     005cb50f              the rebuild's last sum: after party_limits, party_stats and hp_percent, the share
     0061faba              the field takes HP
     00716fd1, 00713bb5, 00714119    Phoenix Down, Life, Life on all: a quarter (an eighth) of the REAL maximum
     00409853, 0063c1f1    after the G-Bike: HP * what is left / 65535, records 0 to 4
     00431817              a battle's end, the levels of whoever waits: the rise of the base HP
     006e4523              the Battle Square's handicap: 30 HP for each hour played
     0060b30a, 007675e4    the Cat's Bell (step_heal_hook, normally there already): 3 HP, then an even number, of the real HP
     8 number calls        the menus' HP block and the PHS page: the real numbers
   The battle's part is hp_battle.inc: its places are checked and written together with these, after more_enemies has moved its tables. */

/* HP SHARE PURE BEGIN (no Windows, no game memory) */
#define HPX_IN_USE      0x80000000u
#define HPX_REAL        0x1ffffu

/* The game's own maximum from the base HP and the materia's percentage: what a rebuild without SpellExt gives. */
static int hpx_own(int base, int percent)
{
    int own = pl_total(base, percent, 9999);

    return own < 10 ? 10 : own == 7777 ? 7776 : own;
}

static int hpx_share(int real, int most, int own)
{
    int word;

    if (real <= 0)
        return 0;
    if (real >= most)
        return own;
    word = real * own / most;           /* (99998 * 9999 fits) */
    if (word > own - 1)
        word = own - 1;
    return word < 1 ? 1 : word == 7777 ? 7776 : word;
}

static DWORD hpx_pack(int real, int word)
{
    return HPX_IN_USE | (DWORD)word << 17 | (DWORD)real;
}

/* Are the four bytes ours? (New Threat leaves 0a 00 there for two characters; a fresh record has 0.) */
static BOOL hpx_used(DWORD four)
{
    DWORD word = four >> 17 & 0x3fff;

    return (four & HPX_IN_USE) && word <= 9999 && (word == 0) == ((four & HPX_REAL) == 0);
}

/* The real HP a word stands for. */
static int hpx_read(DWORD word, DWORD four)
{
    DWORD real = four & HPX_REAL, old = four >> 17 & 0x3fff, n;

    if (!hpx_used(four) || (old == 0 && word != 0))
        return (int)word;               /* a true number; or he was dead and somebody gave him this */
    if (word == old || word == 0)
        return word ? (int)real : 0;
    if (word > PL_HP_MOST)
        return 1;                       /* somebody took more than was there: below 0 */
    n = real * word / old;              /* (131071 * 32767 fits) */
    return n < 1 ? 1 : n > HPX_REAL ? (int)HPX_REAL : (int)n;
}
/* HP SHARE PURE END */

#define HPX_FN_BIKE             0x006cbe33u
#define HPX_AT_BIKE_LEFT        0x00dc0a50u     /* word per record 0-4: what is left, of 65535 */
#define HPX_FN_HOURS            0x006ca1efu     /* (seconds played): hours */
#define HPX_AT_LIFE_TARGET      0x00dd16d4u     /* the party slot a menu spell is cast on */
#define HPX_FOUR                0x34
#define HPX_FIRST_INDEX         (-8)            /* save record indices: the seats' are below 0 */
#define HPX_RECORDS             20

static int hpx_key;                     /* equipment_break_max_hp above 32767, as the run uses it; else 0 */
static struct { int most; WORD base, own; BYTE id; } hpx_rebuilt[HPX_RECORDS];  /* each record's real maximum, of its last rebuild, and what it stood on */
static int hpx_step_was[3];

/* load_slot_hook: another game is in memory now. Its records can have the same number, base HP and own maximum as the last one's, with
   other gear. The game rebuilds the party after a load, and everybody as the PHS opens; until then hpx_most works the maximum out. */
static void hpx_forget(void)
{
    int i;

    for (i = 0; i < HPX_RECORDS; i++)
        hpx_rebuilt[i].most = 0;
}

#define HPX_WORD(at) (*(WORD *)(at))
#define HPX_FOUR_OF(save) (*(DWORD *)((save) + HPX_FOUR))

static BYTE *hpx_record(int index)
{
    return (BYTE *)(DWORD)((int)ADDR_SAVE_RECORDS + index * SAVE_RECORD_SIZE);
}

/* The save record of party slot 0-2, or NULL. */
static BYTE *hpx_slot_record(int slot)
{
    BYTE id = slot >= 0 && slot < 3 ? ((const BYTE *)ADDR_PARTY)[slot] : 0xff;

    return id == 0xff ? NULL : hpx_record(((const int *)ADDR_SAVE_RECORD_INDEX)[id]);
}

/* ... of a member who uses shares, now; else NULL. */
static BYTE *hpx_sharer(int slot)
{
    BYTE *save = hpx_live ? hpx_slot_record(slot) : NULL;

    return save && hpx_used(HPX_FOUR_OF(save)) ? save : NULL;
}

static int hpx_worn(const BYTE *save)
{
    return hpp_live ? hpp_worn(save, 0) : 0;
}

/* The real maximum of a record that uses shares. As a rule the last rebuild's. A record not rebuilt in this run (a character without a
   seat, on the PHS page): the sum again; only HP Plus' percentage is not known there, the smallest that fits the present HP is taken. */
static int hpx_most(const BYTE *save)
{
    int index = ((int)(DWORD)save - (int)ADDR_SAVE_RECORDS) / SAVE_RECORD_SIZE - HPX_FIRST_INDEX;
    int base = HPX_WORD(save + 0x2e), own = HPX_WORD(save + 0x38), word = HPX_WORD(save + 0x2c), real = hpx_read(word, HPX_FOUR_OF(save));
    int about, off, i, sum, best = 0;

    if (index >= 0 && index < HPX_RECORDS && hpx_rebuilt[index].most && hpx_rebuilt[index].base == base && hpx_rebuilt[index].own == own &&
        hpx_rebuilt[index].id == save[0] && hpx_rebuilt[index].most >= real)
        return hpx_rebuilt[index].most;
    about = word && word < own ? (int)((DWORD)real * (DWORD)own / (DWORD)word) : real;       /* (131071 * 9999 fits) */
    sum = hpx_worn(save);
    off = word && word < own ? about / word + 2 : 0;        /* as near as the word can tell */
    for (i = 0; i <= 200; i++) {        /* 0, 1, -1, 2, ...: the first that is near enough, else the nearest */
        int percent = i & 1 ? (i + 1) / 2 : -(i / 2), n = pl_total(base, percent + sum, hpx_key), apart = n > about ? n - about : about - n;

        if (hpx_own(base, percent) != own || n < real || n <= PL_HP_MOST)
            continue;
        if (apart <= off)
            return n;
        if (!best || apart < (best > about ? best - about : about - best))
            best = n;
    }
    if (best)
        return best;
    about = about > hpx_key ? hpx_key : about;
    return about > real ? about : real;
}

/* Real HP into a slot's member who uses shares: the party's record, the save's, the four bytes. */
static void hpx_put(int slot, BYTE *save, int real, int most, int own)
{
    int word = hpx_share(real, most, own);

    HPX_WORD(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10) = HPX_WORD(save + 0x2c) = (WORD)word;
    HPX_FOUR_OF(save) = hpx_pack(real, word);
}

static int hpx_party_real(int slot, const BYTE *save)
{
    return hpx_read(HPX_WORD(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10), HPX_FOUR_OF(save));
}

/* For the DLL's own readers: the slot's real HP and maximum where the words hold shares; else the number given. */
static int hpx_slot_hp(int slot, int word)
{
    const BYTE *save = hpx_sharer(slot);

    return save ? hpx_party_real(slot, save) : word;
}

static int hpx_slot_most(int slot, int word)
{
    const BYTE *save = hpx_sharer(slot);

    return save ? hpx_most(save) : word;
}

/* The same for a save record, for the log. */
static int hpx_record_hp(const BYTE *save)
{
    return hpx_live ? hpx_read(HPX_WORD(save + 0x2c), HPX_FOUR_OF(save)) : HPX_WORD(save + 0x2c);
}

/* pl_add's first step: TRUE, the slot uses shares and it is done. */
static BOOL hpx_add(int slot, int amount, BOOL full)
{
    BYTE *save = hpx_sharer(slot);
    int most;

    if (!save)
        return FALSE;
    most = hpx_most(save);
    hpx_put(slot, save, pl_added(hpx_party_real(slot, save), most, amount, full), most, HPX_WORD(save + 0x38));
    return TRUE;
}

/* ---- The rebuild ---- */
static void __cdecl hpx_rebuild_hook(void)
{
    int base = *(const WORD *)PL_TOTAL_HP, percent, most, own, real, index;
    BYTE *record, *save;
    DWORD slot, four;

    if (hpp_live)
        hpp_rebuild_hook();
    else
        pl_rebuild_hook();
    record = *(BYTE *const *)PL_REBUILT;
    slot = ((DWORD)record - ADDR_PARTY_COPY) / PARTY_COPY_SIZE;
    if (slot > 2 || !(save = hpx_slot_record((int)slot)))
        return;
    percent = *(const short *)PL_PERCENT_HP;
    most = record[0x23] & 8 ? 0 : lb_most((int)slot, LB_HP, hpx_key);       /* (HP<->MP: the figure becomes his MP) */
    if (most)
        most = pl_total(base, percent + hpx_worn(save), most);
    index = ((const int *)ADDR_SAVE_RECORD_INDEX)[((const BYTE *)ADDR_PARTY)[slot]] - HPX_FIRST_INDEX;
    four = HPX_FOUR_OF(save);
    real = hpx_read(HPX_WORD(record + 0x10), four);
    if (most <= PL_HP_MOST) {           /* true numbers: what was made before this stands; the game then cuts the HP to the maximum */
        if (hpx_used(four)) {
            HPX_WORD(record + 0x10) = HPX_WORD(save + 0x2c) = (WORD)(real > PL_HP_MOST ? PL_HP_MOST : real);
            HPX_FOUR_OF(save) = 0;
        }
        if (index >= 0 && index < HPX_RECORDS)
            hpx_rebuilt[index].most = 0;
        return;
    }
    own = hpx_own(base, percent);
    *(WORD *)PL_TOTAL_HP = HPX_WORD(record + 0x12) = (WORD)own;
    if (index >= 0 && index < HPX_RECORDS) {
        hpx_rebuilt[index].most = most;
        hpx_rebuilt[index].base = HPX_WORD(save + 0x2e);
        hpx_rebuilt[index].own = (WORD)own;
        hpx_rebuilt[index].id = save[0];
    }
    hpx_put((int)slot, save, real > most ? most : real, most, own);
}

/* ---- HP taken and given outside battle ---- */
static void __cdecl hpx_take_hook(int slot, int amount)
{
    BYTE *save = hpx_sharer(slot);
    int most, real;

    if (!save) {
        hpp_take_hook(slot, amount);
        return;
    }
    most = hpx_most(save);
    real = hpx_party_real(slot, save);
    real = amount == 9999 || amount == PL_FULL ? 0 : pl_added(real, most, -amount, FALSE);
    hpx_put(slot, save, real, most, HPX_WORD(save + 0x38));
}

/* `amount` is the game's part of the maximum WORD of slot `of`. */
static void hpx_life(int slot, int of, int part, int amount)
{
    const BYTE *save = hpx_sharer(of);

    if (save)
        pl_add(slot, hpx_most(save) / part, FALSE, 0);          /* (not through pl_add_hp: a quarter of 40000 is 10000, "full" there) */
    else
        pl_add_hp(slot, amount);
}

static void __cdecl hpx_life_hook(int slot, int amount)
{
    hpx_life(slot, slot, 4, amount);
}

static void __cdecl hpx_life_all_hook(int slot, int amount)     /* (the game takes the maximum of the one the cursor is on, for everybody) */
{
    hpx_life(slot, *(const int *)HPX_AT_LIFE_TARGET, 8, amount);
}

/* The Cat's Bell, around step_heal_hook's body: the game's step adds 3 (pl_add), then clears bit 0 of the WORD unless he is full. */
static void hpx_step_begin(void)
{
    int slot;

    for (slot = 0; slot < 3; slot++) {
        const BYTE *save = hpx_sharer(slot);

        hpx_step_was[slot] = save ? hpx_party_real(slot, save) : -1;
    }
}

static void hpx_step_end(void)
{
    int slot;

    for (slot = 0; slot < 3; slot++) {
        BYTE *save = hpx_step_was[slot] >= 0 ? hpx_sharer(slot) : NULL;
        int real, most;

        if (!save || (real = (int)(HPX_FOUR_OF(save) & HPX_REAL)) == hpx_step_was[slot])
            continue;               /* not his accessory; or he was full */
        most = hpx_most(save);
        hpx_put(slot, save, real == most ? real : real & ~1, most, HPX_WORD(save + 0x38));
    }
}

/* ---- HP of a save record changed by the game itself ---- */
static void __cdecl hpx_bike_hook(void)
{
    int real[5], i;

    for (i = 0; i < 5; i++) {
        const BYTE *save = hpx_record(i);

        real[i] = hpx_used(HPX_FOUR_OF(save)) ? hpx_read(HPX_WORD(save + 0x2c), HPX_FOUR_OF(save)) : -1;
    }
    ((void (__cdecl *)(void))HPX_FN_BIKE)();
    for (i = 0; i < 5; i++) {
        BYTE *save = hpx_record(i);
        DWORD left = *(const WORD *)(HPX_AT_BIKE_LEFT + 2 * i), n = (DWORD)real[i];
        int word;

        if (real[i] < 0)
            continue;
        n = n / 65535 * left + n % 65535 * left / 65535;
        n = n < 1 ? 1 : n;              /* (the game: at least 1, for one who was dead too) */
        word = HPX_WORD(save + 0x2c);   /* the game's share of the share: right to 1 */
        HPX_WORD(save + 0x2c) = (WORD)(word = word == 7777 ? 7776 : word);
        HPX_FOUR_OF(save) = hpx_pack((int)n, word);
    }
}

/* A level gained while waiting: the game adds the rise of the base HP to the word. The real HP get it, the share waits for the rebuild. */
static void __cdecl hpx_level_hook(DWORD who)
{
    struct { int real; WORD word, base; } was[9];
    int i;

    for (i = 0; i < 9; i++) {
        const BYTE *save = hpx_record(i);

        was[i].word = HPX_WORD(save + 0x2c);
        was[i].base = HPX_WORD(save + 0x2e);
        was[i].real = hpx_used(HPX_FOUR_OF(save)) && was[i].word ? hpx_read(was[i].word, HPX_FOUR_OF(save)) : -1;
    }
    hpp_level_hook(who);
    for (i = 0; i < 9; i++) {
        BYTE *save = hpx_record(i);
        int real = was[i].real + HPX_WORD(save + 0x2e) - was[i].base;

        if (was[i].real < 0 || HPX_WORD(save + 0x2c) == was[i].word || was[i].word > 9999)
            continue;               /* (above 9999: a battle left it so; the proportion rule reads it at the rebuild) */
        HPX_WORD(save + 0x2c) = was[i].word;
        HPX_FOUR_OF(save) = hpx_pack(real > hpx_key ? hpx_key : real, was[i].word);
    }
}

/* The Battle Square's handicap: the hours played, for `word - 30 * hours`. The caller's [ebp-0x18] is the record's index. */
static int __cdecl hpx_hours_hook(int seconds)
{
    const int *frame = *(const int *const *)__builtin_frame_address(0);
    int hours = ((int (__cdecl *)(int))HPX_FN_HOURS)(seconds), index = frame[-6], real, most;
    BYTE *save = hpx_record(index);

    if (index < HPX_FIRST_INDEX || index >= 9 || !hpx_used(HPX_FOUR_OF(save)))
        return hours;
    real = hpx_read(HPX_WORD(save + 0x2c), HPX_FOUR_OF(save)) - 30 * hours;
    real = real < 1 ? 1 : real;         /* (the game: 0 or below becomes 1) */
    most = hpx_most(save);
    HPX_WORD(save + 0x2c) = (WORD)hpx_share(real, most, HPX_WORD(save + 0x38));
    HPX_FOUR_OF(save) = hpx_pack(real, HPX_WORD(save + 0x2c));
    return 0;
}

/* ---- The numbers of the menus: the third argument of the drawing routine (its [ebp+0x10]) says whose they are ---- */
static DWORD hpx_shown(const int *frame, BOOL phs, BOOL most, DWORD value)
{
    const BYTE *save = phs ? hpx_record(frame[4]) : hpx_sharer(frame[4]);

    if (!save || !hpx_used(HPX_FOUR_OF(save)))
        return value;
    return (DWORD)(most ? hpx_most(save) : phs ? hpx_record_hp(save) : hpx_party_real(frame[4], save));
}

#define HPX_NUMBER(name, half, left, phs) \
    static void __cdecl name(int x, int y, DWORD value, int digits, int colour, DWORD depth) \
    { \
        const int *frame = *(const int *const *)__builtin_frame_address(0); \
        pl_draw(half, left, x, y, hpx_shown(frame, phs, !(left), value), digits, colour, depth); \
    }
HPX_NUMBER(hpx_menu_hp, 0, 1, 0)
HPX_NUMBER(hpx_menu_most, 0, 0, 0)
HPX_NUMBER(hpx_phs_hp, 0, 1, 1)
HPX_NUMBER(hpx_phs_most, 0, 0, 1)
HPX_NUMBER(hpx_menu_half_hp, 1, 1, 0)
HPX_NUMBER(hpx_menu_half_most, 1, 0, 0)
HPX_NUMBER(hpx_phs_half_hp, 1, 1, 1)
HPX_NUMBER(hpx_phs_half_most, 1, 0, 1)

/* ---- The places: calls all of them ---- */
static const BYTE hpx_code_take[] = { 0x0f, 0xbf, 0xd0, 0x52, 0x8b, 0x45, 0xfc, 0x50 };
static const BYTE hpx_code_down[] = { 0x0f, 0xbf, 0x80, 0xaa, 0xa4, 0xdb, 0x00, 0x99, 0x83, 0xe2, 0x03, 0x03, 0xc2, 0xc1, 0xf8, 0x02, 0x50, 0x8b, 0x0d, 0x8c, 0x1a, 0xdd, 0x00, 0x51 };
static const BYTE hpx_code_life[] = { 0x0f, 0xbf, 0x81, 0xaa, 0xa4, 0xdb, 0x00, 0x99, 0x83, 0xe2, 0x03, 0x03, 0xc2, 0xc1, 0xf8, 0x02, 0x50, 0x8b, 0x15, 0xd4, 0x16, 0xdd, 0x00, 0x52 };
static const BYTE hpx_code_all[] = { 0x8b, 0x15, 0xd4, 0x16, 0xdd, 0x00, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x0f, 0xbf, 0x82, 0xaa, 0xa4, 0xdb, 0x00, 0x99, 0x83, 0xe2, 0x03, 0x03, 0xc2, 0xc1, 0xf8, 0x02, 0x99, 0x2b, 0xc2, 0xd1, 0xf8, 0x50, 0x8b, 0x45, 0xe8, 0x50 };
static const BYTE hpx_code_hours[] = { 0x8b, 0x75, 0xe8, 0x69, 0xf6, 0x84, 0x00, 0x00, 0x00, 0xa1, 0xb8, 0x08, 0xdc, 0x00, 0x50 };
static const BYTE hpx_code_hours_after[] = { 0x83, 0xc4, 0x04, 0x6b, 0xc0, 0x1e, 0x66, 0x8b, 0x8e, 0xb8, 0xfd, 0xdb, 0x00, 0x66, 0x2b, 0xc8 };
static const BYTE hpx_code_hp[] = { 0x8b, 0x55, 0x10, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x0f, 0xbf, 0x82, 0xa8, 0xa4, 0xdb, 0x00, 0x50 };
static const BYTE hpx_code_most[] = { 0x8b, 0x55, 0x10, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x0f, 0xbf, 0x82, 0xaa, 0xa4, 0xdb, 0x00, 0x50 };
static const BYTE hpx_code_phs_hp[] = { 0x8b, 0x45, 0x10, 0x69, 0xc0, 0x84, 0x00, 0x00, 0x00, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0xb8, 0xfd, 0xdb, 0x00, 0x51 };
static const BYTE hpx_code_phs_most[] = { 0x8b, 0x45, 0x10, 0x69, 0xc0, 0x84, 0x00, 0x00, 0x00, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0xc4, 0xfd, 0xdb, 0x00, 0x51 };
#define HPX_CODE(name) name, sizeof name
struct hpx_call {
    DWORD at;                   /* the call */
    const void *to;             /* where it goes, or: */
    const void *or_to;
    void *hook;
    const BYTE *code;           /* what must stand `before` bytes before it: what the hook takes for granted */
    int count, before;
};
static const struct hpx_call hpx_calls[] = {
    { PL_SITE_REBUILD, pl_rebuild_hook, NULL, hpx_rebuild_hook, NULL, 0, 0 },
    { HPP_SITE_TAKE, (const void *)HPP_FN_TAKE, NULL, hpx_take_hook, HPX_CODE(hpx_code_take), 8 },
    { 0x00716fd1u, (const void *)PL_AT_ADD_HP, NULL, hpx_life_hook, HPX_CODE(hpx_code_down), 24 },
    { 0x00713bb5u, (const void *)PL_AT_ADD_HP, NULL, hpx_life_hook, HPX_CODE(hpx_code_life), 24 },
    { 0x00714119u, (const void *)PL_AT_ADD_HP, NULL, hpx_life_all_hook, HPX_CODE(hpx_code_all), 38 },
    { 0x00409853u, (const void *)HPX_FN_BIKE, NULL, hpx_bike_hook, NULL, 0, 0 },
    { 0x0063c1f1u, (const void *)HPX_FN_BIKE, NULL, hpx_bike_hook, NULL, 0, 0 },
    { HPP_SITE_LEVEL, (const void *)HPP_FN_LEVEL, NULL, hpx_level_hook, NULL, 0, 0 },
    { 0x006e4523u, (const void *)HPX_FN_HOURS, NULL, hpx_hours_hook, HPX_CODE(hpx_code_hours), 15 },
    { 0x0060b30au, (const void *)FN_STEP_HEAL, step_heal_hook, step_heal_hook, NULL, 0, 0 },
    { 0x007675e4u, (const void *)FN_STEP_HEAL, step_heal_hook, step_heal_hook, NULL, 0, 0 },
    { 0x006c651au, pl_number_left, NULL, hpx_menu_hp, HPX_CODE(hpx_code_hp), 0x1f },            /* (between the two: x and y, which other mods move) */
    { 0x006c6555u, pl_number_right, NULL, hpx_menu_most, HPX_CODE(hpx_code_most), 0x1f },
    { 0x006c6940u, pl_half_left, NULL, hpx_menu_half_hp, HPX_CODE(hpx_code_hp), 0x1f },
    { 0x006c697bu, pl_half_right, NULL, hpx_menu_half_most, HPX_CODE(hpx_code_most), 0x1f },
    { 0x006c5d3du, pl_number_left, NULL, hpx_phs_hp, HPX_CODE(hpx_code_phs_hp), 0x21 },
    { 0x006c5d7au, pl_number_right, NULL, hpx_phs_most, HPX_CODE(hpx_code_phs_most), 0x21 },
    { 0x006c6161u, pl_half_left, NULL, hpx_phs_half_hp, HPX_CODE(hpx_code_phs_hp), 0x21 },
    { 0x006c619eu, pl_half_right, NULL, hpx_phs_half_most, HPX_CODE(hpx_code_phs_most), 0x21 },
};
#define HPX_CALLS ((int)(sizeof hpx_calls / sizeof hpx_calls[0]))

/* The first of these calls whose code is not the expected one, or 0. */
static DWORD hpx_calls_unlike(const struct hpx_call *c, int count)
{
    for (; count > 0; c++, count--) {
        if (!command_call_goes_to(c->at, c->to) && !(c->or_to && command_call_goes_to(c->at, c->or_to)))
            return c->at;
        if (c->code && !bytes_are(c->at - c->before, c->code, c->count))
            return c->at - c->before;
    }
    return 0;
}

static DWORD hpx_share_unlike(void)
{
    DWORD at = hpx_calls_unlike(hpx_calls, HPX_CALLS);

    return at ? at : bytes_are(0x006e4528u, hpx_code_hours_after, sizeof hpx_code_hours_after) ? 0 : 0x006e4528u;
}
/* ==== HP SHARE: END ==== */
