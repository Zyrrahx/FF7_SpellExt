/* ==== HP BATTLE: BEGIN ==== the battle's part of equipment_break_max_hp above 32767 (hp_share.inc is the part outside). The battle works out
   HP, damage and healing in 32 bits already (009ab108, 009ab10c + actor * 0x68); the copies around that are 16 bits, and those are followed here.
     A member with shares fights with his real HP and maximum. The party's record (what the windows, bars and colours read) holds his share,
     the number drawn is the real one. Everybody else: true numbers, as without this, and his limit in battle is what it was.
   Three rules keep the save whole: the limit of healing, merging and transforming is the member's own (with shares: the key, else the game's
   word); at a battle's end, a round of the Battle Square and a swap in the fight EVERY member's HP are held to 0 .. his own real maximum of
   the last rebuild before they are written; and nothing is written here into a 16-bit word that was not cut to fit it.
     hpb_shown     the HP shown (the word 009a8b4c + actor * 0x44, still written): 7 places read this instead. Actors 3 and up: the word's 16 bits, as ever
     hpb_ring      the HP after each result (the word 009aba0e + result * 0xe, still written)
     hpb_slot      each slot's maximum at the start (009a8dca) and his limit (009a8dce)
   more_enemies moves the first two of the game's tables: the places are compared after it, with the addresses it left (hpx_kernel_load).
     5 more hooks stand in other code: pl_battle_hook (the start, the next round, the swap), party_hit_limit, form_end_refused, the 7777 test of
     the new commands, and ai_copy.inc's reads and writes of 16 bits (more_enemies' copy of the script interpreter). */

#define HPB_ACTORS              16
#define HPB_RESULTS             256
#define HPB_AT_ACTORS           0x009ab0dcu     /* 0x68 per actor: +0x2c HP, +0x30 maximum HP */
#define HPB_ACTOR_SIZE          0x68

static __attribute__((used)) struct { int hp; BYTE rest[0x40]; } hpb_shown[HPB_ACTORS];
static __attribute__((used)) struct { int hp; BYTE rest[10]; } __attribute__((packed)) hpb_ring[HPB_RESULTS];
static __attribute__((used)) struct { int most, limit; BYTE rest[0x2c]; } hpb_slot[3];
static __attribute__((used)) DWORD hpb_at_shown = 0x009a8b4cu, hpb_at_ring = 0x009aba08u;       /* the game's two tables, where they are now */
static int hpb_hp[3], hpb_most[3];      /* what the party's record last got: his HP shown, and the maximum his share is of */
typedef char hpb_steps_fit[sizeof hpb_shown[0] == 0x44 && sizeof hpb_ring[0] == 0xe && sizeof hpb_slot[0] == PL_BATTLE_DATA_SIZE ? 1 : -1];

#define HPB_ACTOR_HP(slot) (*(int *)(HPB_AT_ACTORS + 0x2c + (DWORD)(slot) * HPB_ACTOR_SIZE))
#define HPB_ACTOR_MOST(slot) (*(int *)(HPB_AT_ACTORS + 0x30 + (DWORD)(slot) * HPB_ACTOR_SIZE))

/* ---- The start: pl_battle_hook's last step, for the start of a battle, the Battle Square's next round and a swap in the fight ---- */
static void hpb_begin(int slot, const BYTE *data)
{
    const BYTE *save = hpx_live ? hpx_slot_record(slot) : NULL;
    int hp, own;

    if (!save)
        return;
    own = HPX_WORD(save + 0x38);
    hp = hpx_read(HPX_WORD(save + 0x2c), HPX_FOUR_OF(save));    /* (the save's: in a swap the party's record of who stays still holds the number that runs) */
    hpb_slot[slot].most = HPX_WORD(data + 0x12);
    hpb_slot[slot].limit = HPX_WORD(data + 0x16);
    if (hpx_used(HPX_FOUR_OF(save))) {
        hpb_slot[slot].most = hpx_most(save);
        hpb_slot[slot].limit = hpx_key;
        HPB_ACTOR_MOST(slot) = hpb_slot[slot].most;
        HPX_WORD(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10) = (WORD)hpx_share(hp, hpb_slot[slot].most, own);
    }
    if (hp > HPB_ACTOR_MOST(slot))
        hp = HPB_ACTOR_MOST(slot);
    HPB_ACTOR_HP(slot) = hpb_shown[slot].hp = hpb_hp[slot] = hp;
    hpb_most[slot] = HPB_ACTOR_MOST(slot);
    *(WORD *)(hpb_at_shown + (DWORD)slot * 0x44) = (WORD)hp;
}

/* The slot's limit for what restores; `word`: the game's. */
static DWORD hpb_limit(int slot, DWORD word)
{
    return hpx_sharer(slot) ? (DWORD)hpb_slot[slot].limit : word;
}

static int hpb_start_most(int slot, int word)
{
    return hpx_sharer(slot) ? hpb_slot[slot].most : word;
}

/* Lucky 7s: the word is 7777 at 73313 HP too. */
static BOOL hpb_not_sevens(int actor)
{
    return hpx_live && actor >= 0 && actor < 3 && hpb_shown[actor].hp != 7777;
}

/* ---- Each tick: the party's record ---- */
static __attribute__((used)) void __cdecl hpb_tick(DWORD at, int hp)
{
    int slot = (int)(at / PARTY_COPY_SIZE);
    const BYTE *save = hpx_sharer(slot);

    if (slot < 3)
        hpb_hp[slot] = hp;
    HPX_WORD(ADDR_PARTY_COPY + 0x10 + at) = (WORD)(save ? hpx_share(hp, hpb_most[slot], HPX_WORD(save + 0x38)) : hp);
}

/* Event 0x18: another maximum (transformed, merged; or the one of the start again). */
static __attribute__((used)) void __cdecl hpb_new_most(DWORD at, int most)
{
    int slot = (int)(at / PARTY_COPY_SIZE);
    const BYTE *save = hpx_sharer(slot);

    if (slot < 3)
        hpb_most[slot] = most;
    HPX_WORD(ADDR_PARTY_COPY + 0x12 + at) = save ? HPX_WORD(save + 0x38) : (WORD)most;
}

/* ---- The end, a round's end, a swap ---- */
static __attribute__((used)) void __cdecl hpb_end(BYTE *save, int slot, int hp)
{
    BOOL shares = hpx_used(HPX_FOUR_OF(save)), seated = hpx_slot_record(slot) == save;
    int own = HPX_WORD(save + 0x38), most = own;

    /* The maximum he began with. The game gives the EXP before this (00431796): with a level the base HP is another one by now, and
       hpx_most would only guess, from the HP he had when the battle began: 0 if he was dead then. */
    if (shares)
        most = seated && hpb_slot[slot].most > PL_HP_MOST ? hpb_slot[slot].most : hpx_most(save);
    if (own < 1 || own > PL_HP_MOST)
        most = own = PL_HP_MOST;        /* (never rebuilt: nobody who fights) */
    hp = hp < 0 ? 0 : hp > most ? most : hp;
    if (shares && seated) {
        hpx_put(slot, save, hp, most, own);
        return;
    }
    HPX_WORD(save + 0x2c) = (WORD)(shares ? hpx_share(hp, most, own) : hp);
    if (shares)
        HPX_FOUR_OF(save) = hpx_pack(hp, HPX_WORD(save + 0x2c));
}

/* ---- Scripts: a party member's HP or maximum read and written in 16 bits ---- */
static int *hpb_script_word(DWORD at, int *slot)
{
    DWORD off = at - (HPB_AT_ACTORS + 0x2c);

    *slot = (int)(off / HPB_ACTOR_SIZE);
    off %= HPB_ACTOR_SIZE;
    return at >= HPB_AT_ACTORS + 0x2c && *slot < 3 && (off == 0 || off == 4) ? (int *)at : NULL;
}

static __attribute__((used)) DWORD __cdecl hpb_script_read(DWORD at)
{
    int slot, *whole = hpb_script_word(at, &slot);

    return whole ? (DWORD)*whole : HPX_WORD(at);
}

static __attribute__((used)) void __cdecl hpb_script_write(DWORD at, int value)
{
    int slot, *whole = hpb_script_word(at, &slot), most;

    if (!whole || !hpx_sharer(slot)) {
        HPX_WORD(at) = (WORD)value;
        return;
    }
    most = whole == &HPB_ACTOR_HP(slot) ? HPB_ACTOR_MOST(slot) : hpx_key;
    *whole = value < 0 ? 0 : value > most ? most : value;
}

/* ---- The game's code calls these in the place of its own two moves of a word. They change only the register those changed. ---- */
/* 00437254: eax = result * 0xe, ecx = actor * 0x44 (0 to 2) */
__attribute__((naked)) void hpb_ring_take(void)
{
    __asm__(
        "movl _hpb_ring(%eax), %edx\n"
        "movl %edx, _hpb_shown(%ecx)\n"
        "pushl %eax\n"
        "movl _hpb_at_shown, %eax\n"
        "movw %dx, (%eax,%ecx)\n"
        "popl %eax\n"
        "ret\n"
    );
}

/* 00432bc8: ecx = actor * 0x68, edx = actor * 0x44 */
__attribute__((naked)) void hpb_begin_shown(void)
{
    __asm__(
        "movl 0x009ab108(%ecx), %eax\n"
        "cmpl $(3 * 0x44), %edx\n"
        "jb 1f\n"
        "movzwl %ax, %eax\n"
        "1:\n"
        "movl %eax, _hpb_shown(%edx)\n"
        "pushl %ecx\n"
        "movl _hpb_at_shown, %ecx\n"
        "movw %ax, (%ecx,%edx)\n"
        "popl %ecx\n"
        "ret\n"
    );
}

/* 005da5b5: edx = actor * 0x68, eax = the result's record */
__attribute__((naked)) void hpb_ring_write(void)
{
    __asm__(
        "movl 0x009ab108(%edx), %ecx\n"
        "movw %cx, 6(%eax)\n"
        "cmpl $(3 * 0x68), %edx\n"
        "jb 1f\n"
        "movzwl %cx, %ecx\n"
        "1:\n"
        "pushl %eax\n"
        "subl _hpb_at_ring, %eax\n"
        "movl %ecx, _hpb_ring(%eax)\n"
        "popl %eax\n"
        "ret\n"
    );
}

/* 00435714: edx = slot * 0x440 */
__attribute__((naked)) void hpb_tick_write(void)
{
    __asm__(
        "pushl -0x10(%ebp)\n"
        "pushl %edx\n"
        "call _hpb_tick\n"
        "addl $8, %esp\n"
        "ret\n"
    );
}

/* 0043505d: eax = slot * 0x68, ecx = slot * 0x440 */
__attribute__((naked)) void hpb_most_form(void)
{
    __asm__(
        "pushl 0x009ab10c(%eax)\n"
        "pushl %ecx\n"
        "call _hpb_new_most\n"
        "addl $8, %esp\n"
        "ret\n"
    );
}

/* 00435099: eax = slot * 0x34, ecx = slot * 0x440 */
__attribute__((naked)) void hpb_most_back(void)
{
    __asm__(
        "pushl _hpb_slot(%eax)\n"
        "pushl %ecx\n"
        "call _hpb_new_most\n"
        "addl $8, %esp\n"
        "ret\n"
    );
}

/* 005c6c8b: ecx = the save's record */
__attribute__((naked)) void hpb_end_write(void)
{
    __asm__(
        "pushl -0x14(%ebp)\n"
        "pushl -4(%ebp)\n"
        "pushl %ecx\n"
        "call _hpb_end\n"
        "addl $12, %esp\n"
        "ret\n"
    );
}

/* 00431b50: eax = slot * 0x68, ecx = the record's index * 0x84 */
__attribute__((naked)) void hpb_square_write(void)
{
    __asm__(
        "pushl 0x009ab108(%eax)\n"
        "pushl -8(%ebp)\n"
        "addl $0x00dbfd8c, %ecx\n"
        "pushl %ecx\n"
        "call _hpb_end\n"
        "addl $12, %esp\n"
        "ret\n"
    );
}

/* 005d7ee5: ecx + eax * 2 = the address; the value goes to [ebp-0xc] */
__attribute__((naked)) void hpb_script_reads(void)
{
    __asm__(
        "leal (%ecx,%eax,2), %edx\n"
        "pushl %edx\n"
        "call _hpb_script_read\n"
        "addl $4, %esp\n"
        "movl %eax, -0xc(%ebp)\n"
        "ret\n"
    );
}

/* 005d7db8: eax = the address */
__attribute__((naked)) void hpb_script_writes(void)
{
    __asm__(
        "pushl 0x14(%ebp)\n"
        "pushl %eax\n"
        "call _hpb_script_write\n"
        "addl $8, %esp\n"
        "ret\n"
    );
}

static uint32_t hpb_aic_read(const uint8_t *at)
{
    return hpb_script_read((DWORD)at);
}

static void hpb_aic_write(uint8_t *at, uint32_t value)
{
    hpb_script_write((DWORD)at, (int)value);
}

/* ---- The windows' numbers: the caller's [ebp-0x18] or [ebp-8] is the slot (a word) ---- */
static DWORD hpb_drawn(int slot, BOOL most, DWORD value)
{
    const BYTE *save = hpx_sharer(slot);
    DWORD own;

    if (!save)
        return value;
    if (most)
        return (DWORD)hpb_most[slot];
    if (value == HPX_WORD(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + 0x10))
        return (DWORD)hpb_hp[slot];
    own = HPX_WORD(save + 0x38);        /* the number runs: about where it is */
    return value >= own ? (DWORD)hpb_most[slot] : value * (DWORD)hpb_most[slot] / own;
}

#define HPB_NUMBER(name, half, left, at) \
    static void __cdecl name(int x, int y, DWORD value, int digits, int colour, DWORD depth) \
    { \
        const BYTE *frame = *(const BYTE *const *)__builtin_frame_address(0); \
        pl_draw(half, left, x, y, hpb_drawn(*(const short *)(frame - (at)), !(left), value), digits, colour, depth); \
    }
HPB_NUMBER(hpb_window_hp, 0, 1, 0x18)
HPB_NUMBER(hpb_window_most, 0, 0, 0x18)
HPB_NUMBER(hpb_window_half_hp, 1, 1, 0x18)
HPB_NUMBER(hpb_window_half_most, 1, 0, 0x18)
HPB_NUMBER(hpb_list_hp, 0, 1, 8)
HPB_NUMBER(hpb_list_most, 0, 0, 8)
HPB_NUMBER(hpb_list_half_hp, 1, 1, 8)
HPB_NUMBER(hpb_list_half_most, 1, 0, 8)

/* ---- The places ---- */
static const BYTE hpb_code_18_hp[] = { 0x0f, 0xbf, 0x45, 0xe8, 0x8b, 0x0c, 0x85, 0xa0, 0x3a, 0xdc, 0x00, 0xc1, 0xf9, 0x08, 0x51 };
static const BYTE hpb_code_18_most[] = { 0x0f, 0xbf, 0x45, 0xe8, 0x69, 0xc0, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x4d, 0xfc, 0x0f, 0xbf, 0x54, 0x01, 0x12, 0x52 };
static const BYTE hpb_code_8_hp[] = { 0x0f, 0xbf, 0x45, 0xf8, 0x8b, 0x0c, 0x85, 0xa0, 0x3a, 0xdc, 0x00, 0xc1, 0xf9, 0x08, 0x51 };
static const BYTE hpb_code_8_most[] = { 0x0f, 0xbf, 0x55, 0xf8, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x45, 0xfc, 0x0f, 0xbf, 0x4c, 0x10, 0x12, 0x51 };
static const struct hpx_call hpb_calls[] = {
    { 0x006dd879u, pl_number_left, NULL, hpb_window_hp, HPX_CODE(hpb_code_18_hp), 0x22 },
    { 0x006dd8aeu, pl_number_left, NULL, hpb_window_hp, HPX_CODE(hpb_code_18_hp), 0x22 },
    { 0x006dd960u, pl_number_right, NULL, hpb_window_most, HPX_CODE(hpb_code_18_most), 0x25 },
    { 0x006de240u, pl_half_left, NULL, hpb_window_half_hp, HPX_CODE(hpb_code_18_hp), 0x22 },
    { 0x006de275u, pl_half_left, NULL, hpb_window_half_hp, HPX_CODE(hpb_code_18_hp), 0x22 },
    { 0x006de327u, pl_half_right, NULL, hpb_window_half_most, HPX_CODE(hpb_code_18_most), 0x25 },
    { 0x006e1496u, pl_number_left, NULL, hpb_list_hp, HPX_CODE(hpb_code_8_hp), 0x22 },          /* the list beside a healing item or spell */
    { 0x006e14cbu, pl_number_left, NULL, hpb_list_hp, HPX_CODE(hpb_code_8_hp), 0x22 },
    { 0x006e153fu, pl_number_right, NULL, hpb_list_most, HPX_CODE(hpb_code_8_most), 0x26 },
    { 0x006e1ac2u, pl_half_left, NULL, hpb_list_half_hp, HPX_CODE(hpb_code_8_hp), 0x22 },
    { 0x006e1af7u, pl_half_left, NULL, hpb_list_half_hp, HPX_CODE(hpb_code_8_hp), 0x22 },
    { 0x006e1b6bu, pl_half_right, NULL, hpb_list_half_most, HPX_CODE(hpb_code_8_most), 0x26 },
    { LB_SITE_EVENT, (const void *)LB_FN_EVENT, lb_event_hook, lb_event_hook, NULL, 0, 0 },     /* (limit breakers) HP given or taken later: the number of one above 65532 */
};
#define HPB_CALLS ((int)(sizeof hpb_calls / sizeof hpb_calls[0]))

/* What stands at each place, from `before` bytes ahead of it (what sets up the registers) to what uses the result. */
static const BYTE hpb_code_tick_read[] = { 0x8b, 0x4d, 0xf8, 0x6b, 0xc9, 0x44, 0x33, 0xd2, 0x66, 0x8b, 0x91, 0x4c, 0x8b, 0x9a, 0x00, 0x89, 0x55, 0xf0 };
static const BYTE hpb_code_sevens_order[] = { 0x6b, 0xc0, 0x44, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0x4c, 0x8b, 0x9a, 0x00, 0x81, 0xf9, 0x61, 0x1e, 0x00, 0x00 };
static const BYTE hpb_code_sevens_hit[] = { 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x02, 0x6b, 0xc0, 0x44, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0x4c, 0x8b, 0x9a, 0x00, 0x81, 0xf9, 0x61, 0x1e, 0x00, 0x00 };
static const BYTE hpb_code_sevens_amount[] = { 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x08, 0x6b, 0xc9, 0x44, 0x33, 0xd2, 0x66, 0x8b, 0x91, 0x4c, 0x8b, 0x9a, 0x00, 0x81, 0xfa, 0x61, 0x1e, 0x00, 0x00 };
static const BYTE hpb_code_by_hp[] = { 0x8b, 0x55, 0xec, 0x6b, 0xd2, 0x44, 0x33, 0xc9, 0x66, 0x8b, 0x8a, 0x4c, 0x8b, 0x9a, 0x00, 0x0f, 0xaf, 0xc1 };
static const BYTE hpb_code_hp_amount[] = { 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x08, 0x6b, 0xc9, 0x44, 0x33, 0xd2, 0x66, 0x8b, 0x91, 0x4c, 0x8b, 0x9a, 0x00, 0xa1, 0x0c, 0xce, 0x99, 0x00, 0x89, 0x90, 0x14, 0x02, 0x00, 0x00 };
static const BYTE hpb_code_lost_amount[] = { 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x02, 0x6b, 0xc0, 0x44, 0x33, 0xd2, 0x66, 0x8b, 0x90, 0x4c, 0x8b, 0x9a, 0x00, 0x8b, 0x81, 0x0c, 0xb1, 0x9a, 0x00, 0x2b, 0xc2 };
static const BYTE hpb_code_ring_read[] = { 0x0f, 0xbf, 0x45, 0x0c, 0x6b, 0xc0, 0x0e, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0x0e, 0xba, 0x9a, 0x00, 0x8b, 0x55, 0xfc, 0x6b, 0xd2, 0x68, 0x3b, 0x8a, 0x0c, 0xb1, 0x9a, 0x00 };
static const BYTE hpb_code_ring_take[] = { 0x0f, 0xbf, 0x45, 0x0c, 0x6b, 0xc0, 0x0e, 0x8b, 0x4d, 0xfc, 0x6b, 0xc9, 0x44, 0x66, 0x8b, 0x90, 0x0e, 0xba, 0x9a, 0x00, 0x66, 0x89, 0x91, 0x4c, 0x8b, 0x9a, 0x00 };
static const BYTE hpb_code_begin_shown[] = { 0x8b, 0x4d, 0xfc, 0x6b, 0xc9, 0x68, 0x8b, 0x55, 0xfc, 0x6b, 0xd2, 0x44, 0x66, 0x8b, 0x81, 0x08, 0xb1, 0x9a, 0x00, 0x66, 0x89, 0x82, 0x4c, 0x8b, 0x9a, 0x00 };
static const BYTE hpb_code_ko[] = { 0x8b, 0x4d, 0x08, 0x6b, 0xc9, 0x34, 0x33, 0xd2, 0x66, 0x8b, 0x91, 0xca, 0x8d, 0x9a, 0x00, 0x8b, 0x45, 0x08, 0x6b, 0xc0, 0x68, 0x89, 0x90, 0x0c, 0xb1, 0x9a, 0x00 };
static const BYTE hpb_code_limit_hit[] = { 0x83, 0x7d, 0x0c, 0x03, 0x7d, 0x26, 0x8b, 0x45, 0x0c, 0x6b, 0xc0, 0x34, 0x33, 0xc9, 0x66, 0x8b, 0x88, 0xce, 0x8d, 0x9a, 0x00, 0x89, 0x4d, 0xfc };
static const BYTE hpb_code_limit_merge[] = { 0x8b, 0x55, 0xbc, 0x6b, 0xd2, 0x34, 0x33, 0xc0, 0x66, 0x8b, 0x82, 0xce, 0x8d, 0x9a, 0x00, 0x89, 0x45, 0xfc };
static const BYTE hpb_code_limit_form[] = { 0x8b, 0x55, 0xfc, 0x6b, 0xd2, 0x34, 0x33, 0xc0, 0x66, 0x8b, 0x82, 0xce, 0x8d, 0x9a, 0x00, 0x39, 0x81, 0x0c, 0xb1, 0x9a, 0x00 };
static const BYTE hpb_code_limit_form2[] = { 0x8b, 0x4d, 0xfc, 0x6b, 0xc9, 0x34, 0x33, 0xd2, 0x66, 0x8b, 0x91, 0xce, 0x8d, 0x9a, 0x00, 0x8b, 0x45, 0xfc, 0x6b, 0xc0, 0x68, 0x89, 0x90, 0x0c, 0xb1, 0x9a, 0x00 };
static const BYTE hpb_code_ring_write[] = { 0x8b, 0x55, 0xf8, 0x6b, 0xd2, 0x68, 0x8b, 0x45, 0xfc, 0x66, 0x8b, 0x8a, 0x08, 0xb1, 0x9a, 0x00, 0x66, 0x89, 0x48, 0x06 };
static const BYTE hpb_code_tick_write[] = { 0x8b, 0x55, 0xf8, 0x69, 0xd2, 0x40, 0x04, 0x00, 0x00, 0x66, 0x8b, 0x45, 0xf0, 0x66, 0x89, 0x82, 0xa8, 0xa4, 0xdb, 0x00 };
static const BYTE hpb_code_most_form[] = { 0x8b, 0x45, 0x08, 0x6b, 0xc0, 0x68, 0x8b, 0x4d, 0x08, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x66, 0x8b, 0x90, 0x0c, 0xb1, 0x9a, 0x00, 0x66, 0x89, 0x91, 0xaa, 0xa4, 0xdb, 0x00 };
static const BYTE hpb_code_most_back[] = { 0x8b, 0x45, 0x08, 0x6b, 0xc0, 0x34, 0x8b, 0x4d, 0x08, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x66, 0x8b, 0x90, 0xca, 0x8d, 0x9a, 0x00, 0x66, 0x89, 0x91, 0xaa, 0xa4, 0xdb, 0x00 };
static const BYTE hpb_code_end[] = { 0x8b, 0x4d, 0xe0, 0x66, 0x8b, 0x55, 0xec, 0x66, 0x89, 0x51, 0x2c };
static const BYTE hpb_code_square[] = { 0x8b, 0x45, 0xf8, 0x6b, 0xc0, 0x68, 0x8b, 0x4d, 0xf4, 0x69, 0xc9, 0x84, 0x00, 0x00, 0x00, 0x66, 0x8b, 0x90, 0x08, 0xb1, 0x9a, 0x00, 0x66, 0x89, 0x91, 0xb8, 0xfd, 0xdb, 0x00 };
static const BYTE hpb_code_script_read[] = { 0x8b, 0x45, 0x10, 0xc1, 0xf8, 0x04, 0x8b, 0x4d, 0xf8, 0x33, 0xd2, 0x66, 0x8b, 0x14, 0x41, 0x89, 0x55, 0xf4 };
static const BYTE hpb_code_script_write[] = { 0x8b, 0x45, 0xf8, 0x66, 0x8b, 0x4d, 0x14, 0x66, 0x89, 0x08 };

/* A read: 8b <regs> <the table's address>, the rest nop. A hook: a call, the rest nop. word, word2: where in `code` the address of a table stands that
   more_enemies moves (0: none); of what: 1 the shown HP, 2 the results. */
static const struct {
    DWORD at;
    BYTE bytes, before, regs, word, of, word2, of2;
    const void *to;             /* the table, or the hook (regs 0) */
    const BYTE *code;
    BYTE count;
} hpb_places[] = {
    { 0x00435638u, 9, 6, 0x91, 11, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_tick_read) },
    { 0x00436408u, 9, 3, 0x88, 8, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_sevens_order) },
    { 0x005c9e3cu, 9, 11, 0x88, 16, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_sevens_hit) },
    { 0x005dab1au, 9, 10, 0x91, 15, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_sevens_amount) },
    { 0x005dd49cu, 9, 6, 0x8a, 11, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_by_hp) },
    { 0x005ded08u, 9, 10, 0x91, 15, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_hp_amount) },
    { 0x005ded36u, 9, 11, 0x90, 16, 1, 0, 0, &hpb_shown[0].hp, HPX_CODE(hpb_code_lost_amount) },
    { 0x00437230u, 9, 7, 0x88, 12, 2, 0, 0, &hpb_ring[0].hp, HPX_CODE(hpb_code_ring_read) },
    { 0x00433c7bu, 9, 6, 0x91, 0, 0, 0, 0, &hpb_slot[0].most, HPX_CODE(hpb_code_ko) },
    { 0x005daa72u, 9, 12, 0x88, 0, 0, 0, 0, &hpb_slot[0].limit, HPX_CODE(hpb_code_limit_hit) },
    { 0x005df610u, 9, 6, 0x82, 0, 0, 0, 0, &hpb_slot[0].limit, HPX_CODE(hpb_code_limit_merge) },
    { 0x005dfae6u, 9, 6, 0x82, 0, 0, 0, 0, &hpb_slot[0].limit, HPX_CODE(hpb_code_limit_form) },
    { 0x005dfafdu, 9, 6, 0x91, 0, 0, 0, 0, &hpb_slot[0].limit, HPX_CODE(hpb_code_limit_form2) },
    { 0x00437254u, 14, 13, 0, 16, 2, 23, 1, hpb_ring_take, HPX_CODE(hpb_code_ring_take) },
    { 0x00432bc8u, 14, 12, 0, 22, 1, 0, 0, hpb_begin_shown, HPX_CODE(hpb_code_begin_shown) },
    { 0x005da5b5u, 11, 9, 0, 0, 0, 0, 0, hpb_ring_write, HPX_CODE(hpb_code_ring_write) },
    { 0x00435714u, 11, 9, 0, 0, 0, 0, 0, hpb_tick_write, HPX_CODE(hpb_code_tick_write) },
    { 0x0043505du, 14, 15, 0, 0, 0, 0, 0, hpb_most_form, HPX_CODE(hpb_code_most_form) },
    { 0x00435099u, 14, 15, 0, 0, 0, 0, 0, hpb_most_back, HPX_CODE(hpb_code_most_back) },
    { 0x005c6c8bu, 8, 3, 0, 0, 0, 0, 0, hpb_end_write, HPX_CODE(hpb_code_end) },
    { 0x00431b50u, 14, 15, 0, 0, 0, 0, 0, hpb_square_write, HPX_CODE(hpb_code_square) },
    { 0x005d7ee5u, 9, 9, 0, 0, 0, 0, 0, hpb_script_reads, HPX_CODE(hpb_code_script_read) },
    { 0x005d7db8u, 7, 3, 0, 0, 0, 0, 0, hpb_script_writes, HPX_CODE(hpb_code_script_write) },
};
#define HPB_PLACES ((int)(sizeof hpb_places / sizeof hpb_places[0]))
#define HPX_PLACES (HPX_CALLS + HPB_CALLS + HPB_PLACES)
typedef char hpx_places_fit[HPX_PLACES <= PL_KEPT ? 1 : -1];            /* (pl_write_places keeps that many) */

static DWORD hpx_unlike(void)
{
    BYTE code[40];
    DWORD at = hpx_share_unlike();
    int i;

    if (at || (at = hpx_calls_unlike(hpb_calls, HPB_CALLS)) != 0)
        return at;
    for (i = 0; i < HPB_PLACES; i++) {
        copy_bytes(code, hpb_places[i].code, hpb_places[i].count);
        if (hpb_places[i].word)
            *(DWORD *)(code + hpb_places[i].word) = hpb_places[i].of == 1 ? hpb_at_shown : hpb_at_ring + 6;
        if (hpb_places[i].word2)
            *(DWORD *)(code + hpb_places[i].word2) = hpb_at_shown;
        if (!bytes_are(hpb_places[i].at - hpb_places[i].before, code, hpb_places[i].count))
            return hpb_places[i].at - hpb_places[i].before;
    }
    return 0;
}

static DWORD hpx_place(int n, BYTE *bytes, int *count)
{
    const struct hpx_call *call = n < HPX_CALLS ? &hpx_calls[n] : n < HPX_CALLS + HPB_CALLS ? &hpb_calls[n - HPX_CALLS] : NULL;
    int i;

    if (call) {
        bytes[0] = 0xe8;
        *(DWORD *)(bytes + 1) = (DWORD)call->hook - (call->at + 5);
        *count = 5;
        return call->at;
    }
    n -= HPX_CALLS + HPB_CALLS;
    *count = hpb_places[n].bytes;
    for (i = 0; i < *count; i++)
        bytes[i] = 0x90;
    if (hpb_places[n].regs) {
        bytes[0] = 0x8b;
        bytes[1] = hpb_places[n].regs;
        *(DWORD *)(bytes + 2) = (DWORD)hpb_places[n].to;
    } else {
        bytes[0] = 0xe8;
        *(DWORD *)(bytes + 1) = (DWORD)hpb_places[n].to - (hpb_places[n].at + 5);
    }
    return hpb_places[n].at;
}

static BOOL hpx_wanted;

/* pl_keys_settle's last step: what the game file asks for (party limits not on: it has said so). */
static void hpx_settle(LONG master)
{
    static LONG settled;

    if (!InterlockedExchange(&settled, 1))
        hpx_wanted = master && pl_asked_hp > PL_HP_MOST && pl_live;
}

/* kernel_loader_hook, once, right after more_enemies has moved its tables (it compares the game's own code there) and before the first rebuild. */
static void hpx_kernel_load(void)
{
    static LONG done;
    DWORD at;

    if (InterlockedExchange(&done, 1) || !hpx_wanted)
        return;
    hpb_at_shown = BAT(A5, 0x009a8b4cu);
    hpb_at_ring = BAT(DMG, 0x009aba08u);
    if ((at = hpx_unlike()) != 0) {
        log_line("party limits: more than %d HP NOT on: the code at %08lx is not the expected one: nothing is changed for it, equipment_break_max_hp = %d counts as %d", PL_HP_MOST, at, pl_asked_hp, PL_HP_MOST);
        omc_say_owner(at, "party limits");
        return;
    }
    if ((at = pl_write_places(hpx_place, HPX_PLACES)) != 0) {
        log_line("party limits: more than %d HP NOT on: %08lx could not be written: nothing is changed for it, equipment_break_max_hp = %d counts as %d", PL_HP_MOST, at, pl_asked_hp, PL_HP_MOST);
        return;
    }
    hpx_key = pl_asked_hp;
    hpx_live = 1;
    aic_word_read = hpb_aic_read;
    aic_word_write = hpb_aic_write;
    log_line("party limits: more than %d HP on, %d places, in battle too: maximum HP %d; the save keeps the same fraction of the game's own maximum, and the real HP beside it", PL_HP_MOST, HPX_PLACES, hpx_key);
}

/* ---- party_hit_limit = N: how much one hit of an enemy takes. A key of its own, needs only equipment_break_max_hp. The game holds a
   hit to the member's own limit first (005daa72), which is never below his maximum: a hit past that kills him in any case ---- */
/* 1: read; -1: a mistake. */
static int pl_enemy_line(char *value, char *stop, const char **fault)
{
    char *p = value;
    DWORD n = 0;

    pl_asked_enemy = 0;
    if (word_is(value, stop, "off") || word_is(value, stop, "no"))
        return 1;
    if (stop - value > 9 || !parse_number(&p, stop, &n) || p != stop || n < 10000 || n > PL_HP_ASKED) {
        *fault = "party_hit_limit must be off or a number from 10000 to 99999: off is used";
        return -1;
    }
    pl_asked_enemy = (int)lb_ceiling("party_hit_limit", n);
    return 1;
}

static void pl_enemy_settle(LONG master)
{
    static LONG settled;
    static int first;
    int n = master ? pl_asked_enemy : 0, game = *(const WORD *)(PL_AT_PLAIN_HP + 4);        /* the game's limit (Gameplay Tweaks: 32767) */

    if (InterlockedExchange(&settled, 1)) {
        if (n != first)
            log_line("party limits: the game file now says something else about party_hit_limit: it is read at start-up only, restart the game for the change");
        return;
    }
    first = n;
    if (!pl_asked_enemy)
        return;
    if (!master || !pl_hp) {
        log_line("party limits: party_hit_limit is not used: it needs breaking_limits = on and equipment_break_max_hp");
    } else if (pl_uncut) {
        log_line("party limits: party_hit_limit is not used: with Gameplay Tweaks' value 6 of Break Damage/HP Limit a hit on the party has no limit of its own");
    } else {
        pl_enemy = n;
        log_line("party limits: one hit of an enemy takes up to %d HP from a party member who can have more than the game's limit (without party_hit_limit: that limit)", n > game ? n : game);
    }
}
/* ==== HP BATTLE: END ==== */
