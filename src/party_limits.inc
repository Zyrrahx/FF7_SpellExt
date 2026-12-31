/* ==== PARTY LIMITS: BEGIN ==== equipment_break_max_hp and equipment_break_max_mp in the game file (both need breaking_limits = on; read at start-up):
   a party member's maximum HP up to 32767 and maximum MP up to 9999. The save keeps the game's own numbers (base HP at most
   9999, base MP at most 999): the higher maximum is worked out again at each rebuild of a party slot, so nothing is stored.
   One item: every place below is checked first, then all of them are written, or none (one line in the log says why).
     005cb50f              the rebuild's last sum (005ce517): the two totals again in 32 bits, held to the keys
     005cf856, 005cfd0d    the party's battle figures (005d05bd): its two limits per slot (009a8dce HP, 009a8dcc MP) are
                           kept as the limit of a HIT, then raised, for what restores
     005daae5              (fixed_damage_hook, there already) a hit that does not restore is cut to the limit kept
     006cba6a, 006cbbbf    add HP / MP outside battle: jumps to a routine that adds in 32 bits; 10000 is "full"
     006e46eb              the Battle Square's test for HP that fell below 0 (more than 9999): 32767
     22 number calls       a number with more digits than its field: one digit more, only then
   Not above 32767: the game reads these words with a sign.
   (equipment_break_max_stats, party_stats.inc, is a second item: it shares the first three calls.) */

/* PARTY LIMITS PURE BEGIN (no Windows, no game memory: the test calls these by themselves too) */
#define PL_HP_MOST      32767
#define PL_HP_ASKED     99999       /* (hp share) the key's highest; above PL_HP_MOST hp_share.inc has to be on */
#define PL_MP_MOST      9999
#define PL_FULL         10000       /* the amount the game's own items and inns add for "full" */

/* A total: the base and what the materia adds (`percent`, held by the game to 100 at most), from 0 to `most`. */
static int pl_total(int base, int percent, int most)
{
    int n = base + base * percent / 100;

    return n < 0 ? 0 : n > most ? most : n;
}

/* Both totals of a rebuild. most_hp / most_mp: the keys, 0 = off (the game's own total stands). swapped: HP<->MP is on; the
   game exchanges the two maxima after this, so the HP total has to be one that MP can hold. */
static void pl_totals(int base_hp, int base_mp, int percent_hp, int percent_mp, int swapped, int most_hp, int most_mp, int *hp, int *mp)
{
    if (most_hp)
        *hp = pl_total(base_hp, percent_hp, most_hp);
    if (most_mp)
        *mp = pl_total(base_mp, percent_mp, most_mp);
    if (swapped && *hp > PL_MP_MOST)
        *hp = PL_MP_MOST;
}

/* What is there after `amount` is added (or, below 0, taken away). */
static int pl_added(int now, int most, int amount, int full)
{
    int n = now + amount;

    return full || n > most ? most : n < 0 ? 0 : n;
}

/* A slot's limits in battle: what the game wrote, what a hit may take, what a restoring one may give. */
struct pl_limits { WORD hit_hp, hit_mp, heal_hp, heal_mp; };
/* own_hp / own_mp: as 005d05bd wrote them; plain_hp: the HP limit it writes without HP<->MP (9999; Gameplay Tweaks: 32767). With
   HP<->MP the game writes 999 for HP, the most such a member could have: with MP up to 9999 that would make them nearly
   impossible to beat, so a hit has the plain limit. */
static struct pl_limits pl_battle_limits(int own_hp, int own_mp, int plain_hp, int swapped, int most_hp, int most_mp)
{
    struct pl_limits l;

    l.hit_hp = (WORD)(swapped && most_mp ? plain_hp : own_hp);
    l.hit_mp = (WORD)own_mp;
    l.heal_hp = (WORD)(swapped ? (most_mp ? most_mp : own_hp) : most_hp ? most_hp : own_hp);
    l.heal_mp = (WORD)(swapped || !most_mp ? own_mp : most_mp);
    return l;
}

static int pl_digits(DWORD n)
{
    int d = 1;

    while (n >= 10)
        n /= 10, d++;
    return d;
}

/* A number wider than its field: how many digits it gets, and where it begins. x, digits: the game's; pitch: the distance of two
   digits there; narrow: the game's narrower one, used for this number. left: it grows to the left (its last digit stays put). */
static int pl_wide_number(DWORD value, int *x, int digits, int pitch, int narrow, int left)
{
    int need = pl_digits(value);

    if (need <= digits || need > 5)
        return digits;
    if (left)
        *x += (digits - 1) * pitch - (need - 1) * narrow;
    return need;
}
/* PARTY LIMITS PURE END */

#define PL_SITE_REBUILD         0x005cb50fu
#define PL_FN_REBUILD           0x005ce517u  /* the sums, their caps, and the party record's words */
#define PL_SITE_BATTLE          0x005cf856u  /* the battle's start (and Gameplay Tweaks' In-Battle PHS, through 005cf650) */
#define PL_SITE_SQUARE          0x005cfd0du  /* the Battle Square's next round */
#define PL_FN_BATTLE            0x005d05bdu  /* (party record, battle data 009a8db8 + slot * 0x34, actor) */
#define PL_AT_PLAIN_HP          0x005d067cu  /* 66 c7 41 16 <word>: the HP limit without HP<->MP */
#define PL_AT_CLAMP             0x005daa66u  /* the reads of the two limits */
#define PL_AT_CLAMP_END         0x005daa90u  /* eb 0e; Gameplay Tweaks' value 6: 90 90, the party falls through to the enemies' limit */
#define PL_AT_SQUARE            0x006e46e9u
#define PL_AT_ADD_HP            0x006cba6au
#define PL_AT_ADD_MP            0x006cbbbfu
#define PL_FN_NUMBER            0x006f9739u  /* (x, y, value, digits, colour, depth) */
#define PL_FN_NUMBER_HALF       0x006fcf5bu
#define PL_NARROW               0x00dc12dcu  /* 1: the narrower digits (the menus) */
#define PL_TOTAL_HP             0x00c06890u
#define PL_TOTAL_MP             0x00c06892u
#define PL_PERCENT_HP           0x00c068a8u
#define PL_PERCENT_MP           0x00c068aau
#define PL_TOTALS               0x00c0687cu  /* words: strength, vitality, magic, ... */
#define PL_DERIVED              0x00c06888u  /* words: attack, defense, magic attack, magic defense, of the gear alone until 005cb51c */
#define PL_PERCENTS             0x00c06898u  /* words, the materia's percentages in the order of PL_TOTALS */
#define PL_FLATS                0x00c06980u  /* ... and its plain amounts */
#define PL_REBUILT              0x00c068b0u  /* the party record being rebuilt */
#define PL_BATTLE_DATA          0x009a8db8u
#define PL_BATTLE_DATA_SIZE     0x34

static int pl_hp, pl_mp;                /* the keys, as the run uses them; 0 off */
static LONG pl_live, pl_uncut;          /* all places written; Gameplay Tweaks' value 6: hits on the party have no limit of their own */
static struct pl_limits pl_slot[3];
static int pl_enemy, pl_asked_enemy;    /* (hp battle) party_hit_limit, as the run uses it, and as the file has it; 0 off */

static BOOL party_limits_live(void)
{
    return pl_live != 0;
}

static void st_rebuild_before(void);    /* (equipment_break_max_stats) party_stats.inc: it shares the next two hooks */
static void st_rebuild_after(void);
static void st_battle_begin(const BYTE *record, int slot, BYTE *actor);
static int st_key_line(char *start, char *key_end, char *value, char *stop, const char **fault);
static void st_settle(LONG master);
static void hpb_begin(int slot, const BYTE *data);   /* (hp battle) hp_battle.inc, this and the next three */
static DWORD hpb_limit(int slot, DWORD word);
static int pl_enemy_line(char *value, char *stop, const char **fault);
static void pl_enemy_settle(LONG master);
static int lb_most(int slot, int word, int key);      /* (limit breakers) limit_breakers.inc: a member's own ceiling: the key, or 0 (the game's) */
static int lb_most_hp(int slot);
static void lb_settle(LONG master);

static void __cdecl pl_rebuild_hook(void)
{
    int base_hp = *(const WORD *)PL_TOTAL_HP, base_mp = *(const WORD *)PL_TOTAL_MP, hp, mp, slot, most_hp, most_mp;
    BYTE *record;

    st_rebuild_before();
    ((void (__cdecl *)(void))PL_FN_REBUILD)();
    st_rebuild_after();
    if (!pl_live)
        return;
    record = *(BYTE *const *)PL_REBUILT;
    slot = (int)(((DWORD)record - ADDR_PARTY_COPY) / PARTY_COPY_SIZE);
    most_hp = lb_most_hp(slot);
    most_mp = lb_most(slot, 2, pl_mp);
    if (!most_hp && !most_mp)
        return;             /* (limit breakers) not a wearer: the game's own totals stand */
    hp = *(const short *)PL_TOTAL_HP;
    mp = *(const short *)PL_TOTAL_MP;
    pl_totals(base_hp, base_mp, *(const short *)PL_PERCENT_HP, *(const short *)PL_PERCENT_MP, record[0x23] & 8, most_hp, most_mp, &hp, &mp);
    *(WORD *)PL_TOTAL_HP = *(WORD *)(record + 0x12) = (WORD)hp;
    *(WORD *)PL_TOTAL_MP = *(WORD *)(record + 0x16) = (WORD)mp;
}

static void __cdecl pl_battle_hook(const BYTE *record, BYTE *data, void *actor)
{
    DWORD slot = ((DWORD)data - PL_BATTLE_DATA) / PL_BATTLE_DATA_SIZE;
    WORD *mp_limit = (WORD *)(data + 0x14), *hp_limit = (WORD *)(data + 0x16);

    ((void (__cdecl *)(const BYTE *, BYTE *, void *))PL_FN_BATTLE)(record, data, actor);
    if (slot > 2)
        return;
    st_battle_begin(record, (int)slot, (BYTE *)actor);
    if (!pl_live)
        return;
    pl_slot[slot] = pl_battle_limits(*hp_limit, *mp_limit, *(const WORD *)(PL_AT_PLAIN_HP + 4), record[0x23] & 8, lb_most_hp((int)slot), lb_most((int)slot, 2, pl_mp));
    *hp_limit = pl_slot[slot].heal_hp;
    *mp_limit = pl_slot[slot].heal_mp;
    hpb_begin((int)slot, data);         /* (hp battle) */
}

/* The limit of a hit on party slot 0-2, MP or HP, that restores or not: what the DLL's own amounts (fixed_damage, potency,
   battle_mp) are held to. The game's word, unless this feature raised it and the hit takes. */
static DWORD party_hit_limit(int target, BOOL mp, BOOL restores)
{
    DWORD at = PL_BATTLE_DATA + (DWORD)target * PL_BATTLE_DATA_SIZE, word = *(const WORD *)(at + (mp ? 0x14 : 0x16));

    restores = restores || cs_turns(target);    /* (custom status) healing that hurts keeps the limit of healing */
    if (restores && !mp)
        return hpb_limit(target, word);     /* (hp battle) */
    if (!pl_live || restores || word != (mp ? pl_slot[target].heal_mp : pl_slot[target].heal_hp))
        return word;            /* (written since by somebody else: theirs) */
    if (!mp && pl_enemy > pl_slot[target].hit_hp && (*(int *const *)ADDR_ACTION_PTR)[ACT_ACTOR] > 3)
        return (DWORD)pl_enemy;             /* (hp battle) party_hit_limit */
    return mp ? pl_slot[target].hit_mp : pl_slot[target].hit_hp;
}

/* fixed_damage_hook's last step before the game's own check: a hit on the party that takes is cut to the hit's limit. */
static void party_limits_hit(int *action, int target)
{
    DWORD limit;

    if (!pl_live || pl_uncut || target < 0 || target > 2 || (action[0x88] & 1) || cs_turns(target))
        return;
    limit = party_hit_limit(target, (action[0x88] & 4) != 0, FALSE);
    if (action[0x85] > (int)limit)
        action[0x85] = (int)limit;
}

/* Adds HP or MP to a party slot, in the party's record and the save's. full: to the maximum, whatever the amount. */
static void pl_add(int slot, int amount, BOOL full, int mp)
{
    WORD *now = (WORD *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + (mp ? 0x14 : 0x10));
    BYTE id;

    if (slot < 0 || slot > 2 || (id = ((const BYTE *)ADDR_PARTY)[slot]) == 0xff)
        return;
    if (!mp && hpx_add(slot, amount, full))
        return;                 /* (hp share) the word holds a share of his HP */
    now[0] = (WORD)pl_added((short)now[0], (short)now[1], amount, full);
    *(WORD *)(ADDR_SAVE_RECORDS + (DWORD)((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE + (mp ? 0x30 : 0x2c)) = now[0];
}

/* In the place of 006cba6a and 006cbbbf. Their callers pass a word: the game's own routines add its low 16 bits. */
static void __cdecl pl_add_hp(int slot, int amount)
{
    pl_add(slot, (short)amount, (short)amount == PL_FULL, 0);
}

static void __cdecl pl_add_mp(int slot, int amount)
{
    pl_add(slot, (short)amount, (short)amount == PL_FULL, 1);
}

/* A spell of SpellExt cast from the menu: `amount` is a true amount, even 10000. */
static void party_menu_heal(int slot, int amount, BOOL full)
{
    if (pl_live) {
        pl_add(slot, amount, full, 0);
        return;
    }
    ((void (__cdecl *)(int, int))FN_MENU_HEAL)(slot, hpp_menu_heal(slot, amount > 30000 ? 30000 : amount));     /* (hp percent) */
}

/* ---- The numbers ---- */

/* The distance of the last digit in one of the two number routines: 6b /r <byte> there (the Enhanced Stock UI changes it). */
static int pl_pitch(DWORD at, int usual)
{
    return *(const BYTE *)at == 0x6b ? *(const signed char *)(at + 2) : usual;
}

static void pl_draw(int half, int left, int x, int y, DWORD value, int digits, int colour, DWORD depth)
{
    int *narrow = (int *)PL_NARROW, was = *narrow, close, pitch, wide;

    digits = (signed char)digits;
    close = half ? pl_pitch(0x006fd2beu, 6) : pl_pitch(0x006f9a85u, 12);
    pitch = was ? close : half ? pl_pitch(0x006fd2d8u, 7) : pl_pitch(0x006f9a99u, 14);
    wide = pl_wide_number(value, &x, digits, pitch, close, left);
    if (wide != digits)
        *narrow = 1;
    ((void (__cdecl *)(int, int, DWORD, int, int, DWORD))(half ? PL_FN_NUMBER_HALF : PL_FN_NUMBER))(x, y, value, wide, colour, depth);
    *narrow = was;
}

#define PL_NUMBER(name, half, left) \
    static void __cdecl name(int x, int y, DWORD value, int digits, int colour, DWORD depth) \
    { \
        pl_draw(half, left, x, y, value, digits, colour, depth); \
    }
PL_NUMBER(pl_number_left, 0, 1)         /* before a slash */
PL_NUMBER(pl_number_right, 0, 0)        /* after one */
PL_NUMBER(pl_half_left, 1, 1)
PL_NUMBER(pl_half_right, 1, 0)

/* ---- The places ---- */
static const struct { DWORD at, to; void *hook; } pl_calls[] = {
    { PL_SITE_REBUILD, PL_FN_REBUILD, pl_rebuild_hook },
    { PL_SITE_BATTLE, PL_FN_BATTLE, pl_battle_hook },
    { PL_SITE_SQUARE, PL_FN_BATTLE, pl_battle_hook },
    { 0x006c651au, PL_FN_NUMBER, pl_number_left },      { 0x006c6555u, PL_FN_NUMBER, pl_number_right },         /* the menus */
    { 0x006c5d3du, PL_FN_NUMBER, pl_number_left },      { 0x006c5d7au, PL_FN_NUMBER, pl_number_right },         /* PHS, those outside the party */
    { 0x006dd879u, PL_FN_NUMBER, pl_number_left },      { 0x006dd8aeu, PL_FN_NUMBER, pl_number_left },          /* battle: HP (two lists of the same) */
    { 0x006dd960u, PL_FN_NUMBER, pl_number_right },
    { 0x006e1496u, PL_FN_NUMBER, pl_number_left },      { 0x006e14cbu, PL_FN_NUMBER, pl_number_left },          /* battle: the list beside a healing item */
    { 0x006e153fu, PL_FN_NUMBER, pl_number_right },
    { 0x006e000eu, PL_FN_NUMBER, pl_number_right },     /* battle: the MP left, beside a spell */
    { 0x006c6940u, PL_FN_NUMBER_HALF, pl_half_left },   { 0x006c697bu, PL_FN_NUMBER_HALF, pl_half_right },      /* the same at half the size */
    { 0x006c6161u, PL_FN_NUMBER_HALF, pl_half_left },   { 0x006c619eu, PL_FN_NUMBER_HALF, pl_half_right },
    { 0x006de240u, PL_FN_NUMBER_HALF, pl_half_left },   { 0x006de275u, PL_FN_NUMBER_HALF, pl_half_left },
    { 0x006de327u, PL_FN_NUMBER_HALF, pl_half_right },
    { 0x006e1ac2u, PL_FN_NUMBER_HALF, pl_half_left },   { 0x006e1af7u, PL_FN_NUMBER_HALF, pl_half_left },
    { 0x006e1b6bu, PL_FN_NUMBER_HALF, pl_half_right },
    { 0x006e0691u, PL_FN_NUMBER_HALF, pl_half_right },
};
#define PL_CALLS ((int)(sizeof pl_calls / sizeof pl_calls[0]))
#define PL_PLACES (PL_CALLS + 3)
#define PL_KEPT 64                      /* (hp battle) pl_write_places: so many places, of so many bytes, at most */
#define PL_KEPT_BYTES 14

/* 006cba6a whole. 006cbbbf is the same with the MP's addresses: 4 more at each place of pl_add_words. */
static const BYTE pl_add_code[0xbd] = {
    0x55, 0x8b, 0xec, 0x51, 0x8b, 0x45, 0x08, 0x33, 0xc9, 0x8a, 0x88, 0x30, 0x02, 0xdc, 0x00, 0x81, 0xf9, 0xff, 0x00, 0x00,
    0x00, 0x75, 0x05, 0xe9, 0x9d, 0x00, 0x00, 0x00, 0x8b, 0x55, 0x08, 0x33, 0xc0, 0x8a, 0x82, 0x30, 0x02, 0xdc, 0x00, 0x8b,
    0x0c, 0x85, 0x28, 0x99, 0x91, 0x00, 0x89, 0x4d, 0xfc, 0x8b, 0x55, 0x08, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x66, 0x8b,
    0x82, 0xa8, 0xa4, 0xdb, 0x00, 0x66, 0x03, 0x45, 0x0c, 0x8b, 0x4d, 0x08, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x66, 0x89,
    0x81, 0xa8, 0xa4, 0xdb, 0x00, 0x8b, 0x55, 0x08, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x0f, 0xbf, 0x82, 0xa8, 0xa4, 0xdb,
    0x00, 0x8b, 0x4d, 0x08, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x0f, 0xbf, 0x91, 0xaa, 0xa4, 0xdb, 0x00, 0x3b, 0xc2, 0x7e,
    0x20, 0x8b, 0x45, 0x08, 0x69, 0xc0, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x4d, 0x08, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x66,
    0x8b, 0x90, 0xaa, 0xa4, 0xdb, 0x00, 0x66, 0x89, 0x91, 0xa8, 0xa4, 0xdb, 0x00, 0x8b, 0x45, 0x08, 0x69, 0xc0, 0x40, 0x04,
    0x00, 0x00, 0x8b, 0x4d, 0xfc, 0x69, 0xc9, 0x84, 0x00, 0x00, 0x00, 0x66, 0x8b, 0x90, 0xa8, 0xa4, 0xdb, 0x00, 0x66, 0x89,
    0x91, 0xb8, 0xfd, 0xdb, 0x00, 0x8b, 0xe5, 0x5d, 0xc3,
};
static const BYTE pl_add_words[8] = { 0x3d, 0x51, 0x61, 0x71, 0x8e, 0x95, 0xae, 0xb5 };
static const BYTE pl_clamp_code[0x2a] = {
    0x83, 0x7d, 0x0c, 0x03, 0x7d, 0x26, 0x8b, 0x45, 0x0c, 0x6b, 0xc0, 0x34, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0xce, 0x8d, 0x9a, 0x00,
    0x89, 0x4d, 0xfc, 0x8b, 0x55, 0x0c, 0x6b, 0xd2, 0x34, 0x33, 0xc0, 0x66, 0x8b, 0x82, 0xcc, 0x8d, 0x9a, 0x00, 0x89, 0x45, 0xf0,
};

/* The first place whose code is not the expected one, or 0. */
static DWORD pl_unlike(void)
{
    static const BYTE plain[] = { 0x66, 0xc7, 0x41, 0x16 }, on[] = { 0xeb, 0x0e }, through[] = { 0x90, 0x90 },
                      square[] = { 0x81, 0xfa, 0x0f, 0x27, 0x00, 0x00, 0x7f, 0x16 }, square_wide[] = { 0x81, 0xfa, 0xff, 0x7f, 0x00, 0x00, 0x7f, 0x16 };
    BYTE mp_code[sizeof pl_add_code];
    int i;

    for (i = 0; i < PL_CALLS; i++)
        if (!command_call_goes_to(pl_calls[i].at, (const void *)pl_calls[i].to))
            return pl_calls[i].at;
    if (!bytes_are(PL_AT_ADD_HP, pl_add_code, sizeof pl_add_code))
        return PL_AT_ADD_HP;
    copy_bytes(mp_code, pl_add_code, sizeof mp_code);
    for (i = 0; i < (int)sizeof pl_add_words; i++)
        mp_code[pl_add_words[i]] += 4;
    if (!bytes_are(PL_AT_ADD_MP, mp_code, sizeof mp_code))
        return PL_AT_ADD_MP;
    if (!bytes_are(PL_AT_SQUARE, square, sizeof square) && !bytes_are(PL_AT_SQUARE, square_wide, sizeof square_wide))
        return PL_AT_SQUARE;
    if (!bytes_are(PL_AT_PLAIN_HP, plain, sizeof plain))
        return PL_AT_PLAIN_HP;
    if (!bytes_are(PL_AT_CLAMP, pl_clamp_code, sizeof pl_clamp_code))
        return PL_AT_CLAMP;
    if (!bytes_are(PL_AT_CLAMP_END, on, 2) && !bytes_are(PL_AT_CLAMP_END, through, 2))
        return PL_AT_CLAMP_END;
    if (!command_call_goes_to(SITE_HIT_IMMUNE_CHECK, fixed_damage_hook))
        return SITE_HIT_IMMUNE_CHECK;       /* (the cut of a hit rests on it) */
    return 0;
}

/* The bytes of place n: where, how many (5 or 2), what. */
static DWORD pl_place(int n, BYTE *bytes, int *count)
{
    DWORD at = n < PL_CALLS ? pl_calls[n].at : n == PL_CALLS ? PL_AT_ADD_HP : n == PL_CALLS + 1 ? PL_AT_ADD_MP : PL_AT_SQUARE + 2;
    void *to = n < PL_CALLS ? pl_calls[n].hook : n == PL_CALLS ? (void *)pl_add_hp : (void *)pl_add_mp;

    if (n == PL_PLACES - 1) {
        bytes[0] = PL_HP_MOST & 0xff;
        bytes[1] = PL_HP_MOST >> 8;
        *count = 2;
        return at;
    }
    bytes[0] = n < PL_CALLS ? 0xe8 : 0xe9;
    *(DWORD *)(bytes + 1) = (DWORD)to - (at + 5);
    *count = 5;
    return at;
}

static BOOL pl_write(DWORD at, const BYTE *bytes, int count)
{
    DWORD old_protect;

    if (!VirtualProtect((void *)at, (DWORD)count, PAGE_EXECUTE_READWRITE, &old_protect))
        return FALSE;
    copy_bytes((BYTE *)at, bytes, count);
    VirtualProtect((void *)at, (DWORD)count, old_protect, &old_protect);
    FlushInstructionCache(GetCurrentProcess(), (void *)at, (DWORD)count);
    return TRUE;
}

/* All places (PL_KEPT at most), or none: 0, or the address that could not be written (what was written before it is put back). */
static DWORD pl_write_places(DWORD (*place)(int n, BYTE *bytes, int *count), int places)
{
    static BYTE was[PL_KEPT][PL_KEPT_BYTES];
    BYTE bytes[PL_KEPT_BYTES];
    DWORD at = 0;
    int n, count;

    for (n = 0; n < places; n++) {
        at = place(n, bytes, &count);
        copy_bytes(was[n], (const BYTE *)at, count);
        if (!pl_write(at, bytes, count))
            break;
    }
    if (n == places)
        return 0;
    while (n-- > 0) {
        DWORD back = place(n, bytes, &count);

        pl_write(back, was[n], count);
    }
    return at;
}

/* ---- The keys ---- */
static void lb_keys_begin(void);        /* (limit breakers) */
static int pl_asked_hp, pl_asked_mp, st_asked;

static void pl_keys_begin(void)
{
    pl_asked_hp = pl_asked_mp = st_asked = pl_asked_enemy = 0;
    lb_keys_begin();
}

/* 0: not one of these keys; 1: read; -1: a mistake (*fault says what; the key is off). */
static int pl_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    int hp = word_is(start, key_end, "equipment_break_max_hp");
    char *p = value;
    DWORD n;

    if (word_is(start, key_end, "party_hit_limit"))
        return pl_enemy_line(value, stop, fault);       /* (hp battle) */
    if (!hp && !word_is(start, key_end, "equipment_break_max_mp"))
        return st_key_line(start, key_end, value, stop, fault);
    if (word_is(value, stop, "off") || word_is(value, stop, "no")) {
        n = 0;
    } else if (stop - value > 9 || !parse_number(&p, stop, &n) || p != stop || n < (hp ? 10000u : 1000u) || n > (hp ? PL_HP_ASKED : PL_MP_MOST)) {
        *(hp ? &pl_asked_hp : &pl_asked_mp) = 0;
        *fault = hp ? "equipment_break_max_hp must be off or a number from 10000 to 99999: off is used" : "equipment_break_max_mp must be off or a number from 1000 to 9999: off is used";
        return -1;
    }
    if (hp && n > PL_HP_MOST)
        n = lb_ceiling("equipment_break_max_hp", n);
    *(hp ? &pl_asked_hp : &pl_asked_mp) = (int)n;
    return 1;
}

static void pl_text(char *out, int n)
{
    if (n)
        wsprintfA(out, "%d", n);
    else
        lstrcpyA(out, "the game's");
}

/* The pop-up's digits (normally on already, from damage_limit_apply): needed for a heal above 9999. Another mod's stays. */
static void pl_popup(void)
{
    static const BYTE game[] = { 0x66, 0x8b, 0x48, 0x0e, 0x51 };

    if (command_call_goes_to(SITE_DAMAGE_POPUP, damage_popup_hook) || omc_known(OMC_O_BDL))
        return;
    if (bytes_are(SITE_DAMAGE_VALUE_DETOUR, game, sizeof game) && command_call_goes_to(SITE_DAMAGE_POPUP, (const void *)FN_DAMAGE_POPUP) &&
        patch_call(SITE_DAMAGE_POPUP, FN_DAMAGE_POPUP, damage_popup_hook))
        return;
    log_line("party limits: the number that pops up over a fighter is another mod's: one above 9999 may be drawn wrong");
}

static void pl_settle(LONG master)
{
    static LONG settled;
    static int first_hp, first_mp;
    int hp = master ? pl_asked_hp : 0, mp = master ? pl_asked_mp : 0;
    char most_hp[16], most_mp[16];
    DWORD at;

    if (InterlockedExchange(&settled, 1)) {
        if (hp != first_hp || mp != first_mp)
            log_line("party limits: the game file now says something else about equipment_break_max_hp or equipment_break_max_mp: they are read at start-up only, restart the game for the change");
        return;
    }
    first_hp = hp;
    first_mp = mp;
    if (hp > PL_HP_MOST)
        hp = PL_HP_MOST;        /* (hp share) hpx_settle adds the rest, for whoever comes above it */
    if (!master && (pl_asked_hp || pl_asked_mp))
        log_line("party limits: off (breaking_limits is not on): equipment_break_max_hp and equipment_break_max_mp are not used");
    if (!hp && !mp)
        return;
    if ((at = pl_unlike()) != 0) {
        log_line("party limits: NOT on: the code at %08lx is not the expected one: nothing is changed, equipment_break_max_hp and equipment_break_max_mp are not used", at);
        omc_say_owner(at, "party limits");
        return;
    }
    pl_hp = hp;
    pl_mp = mp;
    pl_uncut = *(const BYTE *)PL_AT_CLAMP_END == 0x90;
    if ((at = pl_write_places(pl_place, PL_PLACES)) != 0) {
        pl_hp = pl_mp = 0;
        log_line("party limits: NOT on: %08lx could not be written: nothing is changed, equipment_break_max_hp and equipment_break_max_mp are not used", at);
        return;
    }
    pl_live = 1;
    pl_popup();
    pl_text(most_hp, hp);
    pl_text(most_mp, mp);
    log_line("party limits: on, %d places: maximum HP %s, maximum MP %s, worked out at each rebuild (the save keeps the game's base numbers)", PL_PLACES, most_hp, most_mp);
    if (pl_uncut)
        log_line("party limits: Gameplay Tweaks' value 6 of Break Damage/HP Limit: a hit on the party has no limit of its own, and MP restored by one hit in battle stops at the MP limit against enemies (%lu); Elixirs are not held",
                 *(const DWORD *)(ADDR_ENEMY_MP_LIMIT + 3));
}

/* After each reading of the game file (at its end: the hit's call, the damage limit and the pop-up are settled before). `master`:
   breaking_limits. Two items: equipment_break_max_hp with equipment_break_max_mp, and equipment_break_max_stats; either works without the other. */
static void pl_keys_settle(LONG master)
{
    pl_settle(master);
    st_settle(master);
    lb_settle(master);          /* (limit breakers) */
    hpx_settle(master);         /* (hp share) */
    pl_enemy_settle(master);    /* (hp battle) */
}
/* ==== PARTY LIMITS: END ==== */
