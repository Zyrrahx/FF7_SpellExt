/* summon_list.inc - (summon list) the Summon list longer than sixteen.

   The game keeps a party slot's sixteen summons in its battle record, places 56-71 of 8 bytes; the number k of its own
   summons always sits in place k. SpellExt's take the places left blank, in file order. Those that find none go to rows
   17 and on of `summon_rows`: a table of the DLL's own with the record's spacing (0x440 a party slot = 136 rows), of which
   128 can be used and the last 8 stay blank, because the lists draw a row or two past the end while they scroll.
     The game's code that shows the list or picks from it (14 addresses, summon_addresses) reads that table instead of the
   record; it then scrolls, pages and remembers the row by itself, given the number of rows (summon_calls).
     Rows 1-16 are a copy. The record stays what the game spends, greys and fills; summon_mirror copies it after each of
   those: the end of a rebuild (order_slots_hook), the refresh of targets and grey (slot_flags_hook), an action's set-up
   (action_setup_hook).
     Rows 17 and on are only here. When such a summon's turn comes slot_match_hook lends its row to place 55, as it does
   for a Magic spell outside the window; the game takes the use from there and action_setup_hook brings it back.

   A summon's ID byte: 10h and up, by its place among the file's summons, fixed until the file is read again. The game's own
   are 00-0f, ff is blank, f0-f4 are the materia panel's lines. Magic's handles (48h-efh) use the same values: which of the
   two a byte is, is told by WHERE it is, never by its value (slot_spell_id).

   All or nothing: with one byte of the 24 places another than expected nothing is written and the list stays at sixteen. */

#define SUMMON_ROWS_ROOM        (CHARACTER_STRIDE / 8)      /* 136 */
#define SUMMON_ROWS_MAX         128
#define SUMMON_ID_FIRST         0x10
#define SUMMON_ID_COUNT         0xe0         /* 10h-efh */
#define ADDR_SUMMON_SLOTS       (ADDR_SPELL_SLOTS + SUMMON_SLOT_FIRST * 8)     /* 00dba760 */
#define ADDR_BATTLE_SUMMON_GRID 0x00dc2148u  /* cursor grid, BATTLE_GRID_STRIDE apart: one column */
#define ADDR_MATERIA_SUMMON_GRID 0x00dd1408u /* the Materia menu's Check: one column */
#define ADDR_MENU_SUMMON_GRID   0x00dd1740u  /* the Magic menu's summon page: two columns */

static BYTE summon_rows[3][CHARACTER_STRIDE] __attribute__((aligned(8)));
static int summon_row_count[3] = { SUMMON_SLOT_COUNT, SUMMON_SLOT_COUNT, SUMMON_SLOT_COUNT };   /* 16, or the last row in use */
static int summon_lent[3];              /* the row (from 1) lent to SCRATCH_SLOT; 0 = none */
static BYTE summon_owner[3] = { 0xff, 0xff, 0xff };     /* the character whose list a party slot's rows are */
static WORD summon_ids[SUMMON_ID_COUNT];
static int summon_id_count;
static int summon_long;                 /* 1: the 24 places are written */

static BYTE turbo_mp_cost(BYTE cost, BYTE flags);
static DWORD real_mp_cost(const BYTE *slot);
static BOOL bytes_are(DWORD address, const BYTE *bytes, int count);
static BOOL command_call_goes_to(DWORD site, const void *target);
static const BYTE *__cdecl get_text_hook(unsigned type, int id, int kind);
static void command_view_follow_record(int i, int k);

/* ---- ID bytes -------------------------------------------------------------------- */

/* Attack ID behind a summon's ID byte (a materia panel's line, too), or 0. */
static int summon_byte_to_id(int byte)
{
    if (byte >= PANEL_HANDLE_FIRST && byte < PANEL_HANDLE_FIRST + INFO_ABILITY_COUNT)
        return panel_ids[byte - PANEL_HANDLE_FIRST];
    if (byte < SUMMON_ID_FIRST || byte >= SUMMON_ID_FIRST + summon_id_count)
        return 0;
    return summon_ids[byte - SUMMON_ID_FIRST];
}

/* The ID byte of extended summon `id`; 0xff if it has none (the file's 225th and on). */
static BYTE summon_id_byte(int id)
{
    int i;

    for (i = 0; i < summon_id_count; i++)
        if (summon_ids[i] == id)
            return (BYTE)(SUMMON_ID_FIRST + i);
    return 0xff;
}

static BYTE *summon_row(int slot, int row)
{
    return summon_rows[slot] + row * 8;
}

/* The extended spell a slot of 8 bytes holds, by where the slot is: Magic's places hold handles, the summons' places and
   the rows here hold summon bytes. 0 for every other address: the lent place, enemy skills (whose bytes 10h-17h would
   read as summons) and whatever else. */
static int slot_spell_id(const BYTE *slot)
{
    DWORD rows = (DWORD)slot - (DWORD)summon_rows, at = (DWORD)slot - ADDR_SPELL_SLOTS;

    if (rows < sizeof summon_rows)
        return summon_byte_to_id(slot[0]);
    if (at >= 3 * CHARACTER_STRIDE || (at %= CHARACTER_STRIDE) >= (SUMMON_SLOT_FIRST + SUMMON_SLOT_COUNT) * 8)
        return 0;
    if (at >= SUMMON_SLOT_FIRST * 8)
        return summon_byte_to_id(slot[0]);
    return at < SCRATCH_SLOT * 8 ? handle_to_id(slot[0]) : 0;
}

/* ---- The table -------------------------------------------------------------------- */

/* Rows `first` and on of a party slot blank, as the game leaves a place. */
static void summon_blank(int slot, int first)
{
    int i;

    for (i = first * 8; i < (int)CHARACTER_STRIDE; i++)
        summon_rows[slot][i] = i & 7 ? 0 : 0xff;
    if (first <= SUMMON_SLOT_COUNT)
        summon_row_count[slot] = SUMMON_SLOT_COUNT;
}

/* A loan of the last action that never reached its set-up, or whose row is being made again: dropped, not brought back. */
static void summon_loan_drop(int slot)
{
    summon_lent[slot] = 0;
}

/* The spell file has been read (again): its summons numbered, every list empty until the party is rebuilt. */
static void summon_list_restart(void)
{
    int i, left_out = 0;

    summon_id_count = 0;
    for (i = 0; i < spell_count; i++)
        if (spells[i].is_summon) {
            if (summon_id_count < SUMMON_ID_COUNT)
                summon_ids[summon_id_count++] = spells[i].id;
            else
                left_out++;
        }
    for (i = 0; i < 3; i++) {
        summon_blank(i, 0);
        summon_loan_drop(i);
        summon_owner[i] = 0xff;
    }
    if (left_out)
        log_line("summon list: the spell file has %d summons; the first %d can be used, the last %d are left out", summon_id_count + left_out,
                 SUMMON_ID_COUNT, left_out);
}

/* The record's sixteen summons -> rows 1-16. `turbo`: at the end of a rebuild, before the game adds MP Turbo to the
   record's costs. */
static void summon_mirror(int slot, BOOL turbo)
{
    BYTE *rows = summon_rows[slot];
    int i;

    copy_bytes(rows, spell_slots(slot) + SUMMON_SLOT_FIRST * 8, SUMMON_SLOT_COUNT * 8);
    for (i = 0; turbo && i < SUMMON_SLOT_COUNT * 8; i += 8)
        rows[i + 1] = turbo_mp_cost(rows[i + 1], rows[i + 7]);
}

/* The end of a rebuild of `slot` (order_slots_hook): its list is this character's, nobody else's is. */
static void summon_rebuilt(int slot)
{
    BYTE id = ((const BYTE *)ADDR_PARTY)[slot];
    int i;

    for (i = 0; i < 3; i++)
        if (summon_owner[i] == id)
            summon_owner[i] = 0xff;
    summon_owner[slot] = id;
    summon_mirror(slot, TRUE);
}

/* (magic list) The same for the long Magic list, whose 18 rows in view lie in the record: the list, its length, where the
   window starts, what is lent to place 55. The contents change places, not the pointers (the live tables' directory holds
   those). k < 0: i's record is somebody's never made here; the list is what it holds, no more. */
static void magic_follow_record(int i, int k)
{
    int n, t;

    if (k < 0) {
        list_length[i] = window_base[i] = scratch_entry[i] = 0;
    } else {
        for (n = 0; spell_list[i] && spell_list[k] && n < list_capacity; n++) {
            struct list_entry e = spell_list[i][n];

            spell_list[i][n] = spell_list[k][n];
            spell_list[k][n] = e;
        }
        t = list_length[i], list_length[i] = list_length[k], list_length[k] = t;
        t = window_base[i], window_base[i] = window_base[k], window_base[k] = t;
        t = scratch_entry[i], scratch_entry[i] = scratch_entry[k], scratch_entry[k] = t;
    }
    command_view_follow_record(i, k);
}

/* The main menu's Order changes two members' places by exchanging their records (006ca6c3-006ca762), with no rebuild
   after it; the Magic menu opened next reads them. The rows here and the Magic lists are exchanged when that is seen:
   before a menu's grid, and at the start of a rebuild of one member (Equip, Item), which would else blank the other's. */
static void summon_follow_party(void)
{
    const BYTE *party = (const BYTE *)ADDR_PARTY;
    int i, k, n;

    for (i = 0; i < 3; i++) {
        if (party[i] == 0xff || summon_owner[i] == party[i])
            continue;
        for (k = 0; k < 3 && summon_owner[k] != party[i]; k++)
            ;
        magic_follow_record(i, k == 3 ? -1 : k);
        if (k == 3) {               /* a record of somebody never rebuilt here: what it holds, no more */
            summon_blank(i, 0);
            summon_mirror(i, FALSE);
        } else {
            for (n = 0; n < (int)CHARACTER_STRIDE; n++) {
                BYTE b = summon_rows[i][n];

                summon_rows[i][n] = summon_rows[k][n];
                summon_rows[k][n] = b;
            }
            n = summon_row_count[i];
            summon_row_count[i] = summon_row_count[k];
            summon_row_count[k] = n;
            summon_owner[k] = summon_owner[i];
            summon_loan_drop(k);
        }
        summon_loan_drop(i);
        summon_owner[i] = party[i];
    }
}

/* The 8 bytes of a free row for one more summon of the slot being rebuilt: one of the record's sixteen (`places`), else
   the next one here; NULL when there is none. */
static BYTE *summon_free_row(BYTE *places, int slot)
{
    int k;

    for (k = 0; k < SUMMON_SLOT_COUNT; k++)
        if (places[k * 8] == 0xff)
            return places + k * 8;
    if (!summon_long || slot < 0 || summon_row_count[slot] >= SUMMON_ROWS_MAX)
        return NULL;
    return summon_row(slot, summon_row_count[slot]++);
}

/* ---- An action with a summon of rows 17 and on ---- */

/* The place of extended summon `id` for the action about to be built: 56-71, or 55 with its row lent to it; -1 without. */
static int summon_place_for(int slot, int id)
{
    const BYTE *places = spell_slots(slot);
    BYTE byte = summon_id_byte(id), *scratch = spell_slots(slot) + SCRATCH_SLOT * 8;
    int i;

    if (byte == 0xff)
        return -1;
    for (i = SUMMON_SLOT_FIRST; i < SUMMON_SLOT_FIRST + SUMMON_SLOT_COUNT; i++)
        if (places[i * 8] == byte)
            return i;
    for (i = SUMMON_SLOT_COUNT; i < summon_row_count[slot]; i++)
        if (summon_row(slot, i)[0] == byte) {
            copy_bytes(scratch, summon_row(slot, i), 8);
            scratch[0] = 0xff;
            summon_lent[slot] = i + 1;
            return SCRATCH_SLOT;
        }
    return -1;
}

/* The end of an action's set-up: the uses the game took come back from the lent place, and the copy of the sixteen. */
static void summon_action_done(int actor)
{
    BYTE *scratch;
    int i;

    if (actor < 0 || actor > 2)
        return;
    if (summon_lent[actor]) {
        BYTE *row = summon_row(actor, summon_lent[actor] - 1);

        scratch = spell_slots(actor) + SCRATCH_SLOT * 8;
        row[2] = scratch[2];
        row[4] = scratch[4];
        for (i = 1; i < 8; i++)
            scratch[i] = 0;
        summon_loan_drop(actor);
    }
    summon_mirror(actor, FALSE);
}

/* slot_flags_hook, for the summons: targets and grey of rows 17 and on, by the rule it has for the record's. TRUE when one
   of them can be picked. */
static BOOL summon_flags(int actor, unsigned flags)
{
    WORD mp = *(const WORD *)(ADDR_BATTLE_MP + actor * BATTLE_ACTOR_STRIDE);
    BOOL usable = FALSE;
    int i;

    for (i = SUMMON_SLOT_COUNT; i < summon_row_count[actor]; i++) {
        BYTE *row = summon_row(actor, i);
        const BYTE *record = ext_record(summon_byte_to_id(row[0]));

        if (!record)
            continue;
        row[5] = record[REC_TARGET_FLAGS];
        row[6] = 2;
        if (real_mp_cost(row) <= mp && row[2] != 0 && !(flags & 0x80) && !(flags & 0x800)) {
            row[6] = 0;
            usable = TRUE;
        }
    }
    summon_mirror(actor, FALSE);
    return usable;
}

/* ---- The lists' rows, bars and texts ---- */

/* A grid's number of rows, `least` being what the game sets for sixteen summons; and its top row, which can be past the end:
   remembered from a longer list, or another member's. With sixteen and no such row nothing is written. */
static void summon_grid_rows(int *grid, int rows, int least)
{
    int last;

    if (rows > least || grid[GRID_TOTAL_ROWS] > least)
        grid[GRID_TOTAL_ROWS] = rows > least ? rows : least;
    last = grid[GRID_TOTAL_ROWS] - grid[GRID_VISIBLE_ROWS];
    if (last < 0)
        last = 0;
    if (grid[GRID_TOP_ROW] > last)
        grid[GRID_TOP_ROW] = last;
}

/* Before the input of a menu's grid, whichever is active: L1 and R1 change the character without setting the grids up. */
static void summon_menu_grid(int *grid, int character, int columns)
{
    if (!summon_long || character < 0 || character > 2)
        return;
    summon_follow_party();
    summon_grid_rows(grid, (summon_row_count[character] + columns - 1) / columns, SUMMON_SLOT_COUNT / columns);
}

/* FUN_00437679(actor, 2): the battle's Summon list opened (006da066), and each frame of its input (006da0b6). */
static void __cdecl summon_battle_grid_hook(int actor, int list)
{
    if (actor >= 0 && actor < 3)
        summon_grid_rows((int *)(ADDR_BATTLE_SUMMON_GRID + (DWORD)actor * BATTLE_GRID_STRIDE), summon_row_count[actor], SUMMON_SLOT_COUNT);
    ((void (__cdecl *)(int, int))FN_REFRESH_SLOT_FLAGS)(actor, list);
}

/* A list's scroll bar, with the list's rows and the grid's visible ones when it is longer than the game's. */
static void summon_bar(int character, const int *grid, int columns, short *bar, DWORD alpha, DWORD draw)
{
    short visible = bar[0], total = bar[BAR_TOTAL_ROWS];

    if (character >= 0 && character < 3 && summon_row_count[character] > SUMMON_SLOT_COUNT) {
        bar[0] = (short)grid[GRID_VISIBLE_ROWS];
        bar[BAR_TOTAL_ROWS] = (short)((summon_row_count[character] + columns - 1) / columns);
    }
    ((void (__cdecl *)(short *, DWORD))draw)(bar, alpha);
    bar[0] = visible;
    bar[BAR_TOTAL_ROWS] = total;
}

#define SUMMON_BAR(name, who, where, columns, draw) \
    static void __cdecl name(short *bar, DWORD alpha) \
    { \
        int character = who; \
        summon_bar(character, (const int *)(where), columns, bar, alpha, draw); \
    }
#define SUMMON_BATTLE_GRID (ADDR_BATTLE_SUMMON_GRID + (DWORD)(character < 3 ? character : 0) * BATTLE_GRID_STRIDE)
SUMMON_BAR(summon_battle_bar, *(const BYTE *)ADDR_BATTLE_MENU_ACTOR, SUMMON_BATTLE_GRID, 1, FN_DRAW_SCROLLBAR)
SUMMON_BAR(summon_battle_bar_2, *(const BYTE *)ADDR_BATTLE_MENU_ACTOR, SUMMON_BATTLE_GRID, 1, FN_DRAW_SCROLLBAR_2)
SUMMON_BAR(summon_materia_bar, *(const int *)ADDR_MATERIA_CHARACTER, ADDR_MATERIA_SUMMON_GRID, 1, FN_DRAW_SCROLLBAR)
SUMMON_BAR(summon_materia_bar_2, *(const int *)ADDR_MATERIA_CHARACTER, ADDR_MATERIA_SUMMON_GRID, 1, FN_DRAW_SCROLLBAR_2)
SUMMON_BAR(summon_menu_bar, *(const int *)ADDR_MENU_CHARACTER, ADDR_MENU_SUMMON_GRID, 2, FN_DRAW_SCROLLBAR)
SUMMON_BAR(summon_menu_bar_2, *(const int *)ADDR_MENU_CHARACTER, ADDR_MENU_SUMMON_GRID, 2, FN_DRAW_SCROLLBAR_2)

/* The Magic menu's description line: the game passes the cursor's number in the list, which is a summon's own number for
   its sixteen only. The byte of that row is asked for instead. */
static const BYTE *__cdecl summon_menu_text_hook(unsigned type, int row, int kind)
{
    int character = *(const int *)ADDR_MENU_CHARACTER;

    if (type == 1 && character >= 0 && character < 3 && row >= 0 && row < SUMMON_ROWS_MAX && summon_row(character, row)[0] != 0xff)
        return get_text_hook(1, summon_row(character, row)[0], kind);
    return ((const BYTE *(__cdecl *)(unsigned, int, int))FN_GET_TEXT)(type, row, kind);
}

/* ---- The 24 places ---- */

/* `code` before the address; the address is 00dba760, or (the last two) its distance from the character's record less the
   38h the game adds to the row's number. */
static const struct { DWORD at; BYTE code_count, code[3]; DWORD was, base; } summon_addresses[] = {
    { 0x006d75e3u, 2, { 0x81, 0xc2 }, ADDR_SUMMON_SLOTS, 0 },       /* battle: the description */
    { 0x006da08cu, 1, { 0x05 }, ADDR_SUMMON_SLOTS, 0 },             /* battle: the pick */
    { 0x006dfd74u, 1, { 0x05 }, ADDR_SUMMON_SLOTS, 0 },             /* battle: MP needed, uses; the half-size copy */
    { 0x006e03f7u, 1, { 0x05 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x006e06e3u, 1, { 0x05 }, ADDR_SUMMON_SLOTS, 0 },             /* battle: the list; the half-size copy */
    { 0x006e085cu, 1, { 0x05 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x00708db4u, 2, { 0x81, 0xc1 }, ADDR_SUMMON_SLOTS, 0 },       /* Materia menu, Check: the panel; the list */
    { 0x00709420u, 2, { 0x81, 0xc1 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x007096edu, 2, { 0x81, 0xc2 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x007098e5u, 2, { 0x81, 0xc2 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x0071186eu, 2, { 0x81, 0xc1 }, ADDR_SUMMON_SLOTS, 0 },       /* Magic menu: the whole page */
    { 0x00712c46u, 2, { 0x81, 0xc1 }, ADDR_SUMMON_SLOTS, 0 },
    { 0x0070a2cau, 3, { 0x8a, 0x8c, 0xd0 }, 0x108, ADDR_CHARACTER_RECORD + SUMMON_SLOT_FIRST * 8 },     /* Check: the description */
    { 0x0070a8eeu, 3, { 0x8a, 0x8c, 0xd0 }, 0x108, ADDR_CHARACTER_RECORD + SUMMON_SLOT_FIRST * 8 },
};
static const struct { DWORD at, to; const void *hook; } summon_calls[] = {
    { 0x006da066u, FN_REFRESH_SLOT_FLAGS, summon_battle_grid_hook }, { 0x006da0b6u, FN_REFRESH_SLOT_FLAGS, summon_battle_grid_hook },
    { 0x006e073au, FN_DRAW_SCROLLBAR, summon_battle_bar },           { 0x006e08b3u, FN_DRAW_SCROLLBAR_2, summon_battle_bar_2 },
    { 0x007096d9u, FN_DRAW_SCROLLBAR, summon_materia_bar },          { 0x007098d1u, FN_DRAW_SCROLLBAR_2, summon_materia_bar_2 },
    { 0x00711d39u, FN_DRAW_SCROLLBAR, summon_menu_bar },             { 0x00713105u, FN_DRAW_SCROLLBAR_2, summon_menu_bar_2 },
    { 0x007118b2u, FN_GET_TEXT, summon_menu_text_hook },             { 0x00712c8au, FN_GET_TEXT, summon_menu_text_hook },
};
#define SUMMON_ADDRESSES ((int)(sizeof summon_addresses / sizeof summon_addresses[0]))
#define SUMMON_CALLS ((int)(sizeof summon_calls / sizeof summon_calls[0]))
#define SUMMON_PLACES (SUMMON_ADDRESSES + SUMMON_CALLS)

/* Place n: where its four bytes are, what they are in the game's code and what they become. FALSE: the code there is another. */
static BOOL summon_place(int n, DWORD *at, DWORD *was, DWORD *wanted)
{
    if (n < SUMMON_ADDRESSES) {
        *at = summon_addresses[n].at + summon_addresses[n].code_count;
        *was = summon_addresses[n].was;
        *wanted = (DWORD)summon_rows - summon_addresses[n].base;
        return bytes_are(summon_addresses[n].at, summon_addresses[n].code, summon_addresses[n].code_count) &&
               bytes_are(*at, (const BYTE *)was, 4);
    }
    n -= SUMMON_ADDRESSES;
    *at = summon_calls[n].at + 1;
    *was = summon_calls[n].to - (*at + 4);
    *wanted = (DWORD)summon_calls[n].hook - (*at + 4);
    return *(const BYTE *)summon_calls[n].at == 0xe8 && bytes_are(*at, (const BYTE *)was, 4);
}

static BOOL summon_write(DWORD at, DWORD value)
{
    DWORD old_protect;

    if (!VirtualProtect((void *)at, 4, PAGE_EXECUTE_READWRITE, &old_protect))
        return FALSE;
    copy_bytes((BYTE *)at, (const BYTE *)&value, 4);
    VirtualProtect((void *)at, 4, old_protect, &old_protect);
    FlushInstructionCache(GetCurrentProcess(), (void *)at, 4);
    return TRUE;
}

/* The Magic menu draws 7 lines of summons (00711d7d) and 8 while it scrolls (00711d74). Enhanced Stock UI shows 8 and leaves
   the other, because with it that page never scrolled: a line coming in would then only be drawn once it has arrived. */
static void summon_menu_scroll_lines(void)
{
    static const BYTE code[] = { 0xc7, 0x45, 0xd8 }, zero[] = { 0, 0, 0 };
    BYTE rest = *(const BYTE *)0x00711d80u, moving = *(const BYTE *)0x00711d77u;

    if (!bytes_are(0x00711d74u, code, 3) || !bytes_are(0x00711d78u, zero, 3) || !bytes_are(0x00711d7du, code, 3) ||
        !bytes_are(0x00711d81u, zero, 3) || rest > 8) {
        log_line("summon list: the Magic menu's count of summon lines (00711d74) is not the one expected: left as it is; a line may appear late while that page scrolls");
        return;
    }
    if (moving <= rest)
        summon_write(0x00711d77u, (DWORD)rest + 1);
}

static void __cdecl summon_uses_hook(void);
static void __cdecl order_slots_hook(int character);
static int __cdecl slot_flags_hook(int actor, unsigned flags, int first_id, int count);
static void __cdecl slot_match_hook(int actor);
static void __cdecl action_setup_hook(void);
static void __cdecl menu_grid_input_hook(int *grid);
static void __cdecl materia_grid_input_hook(int *grid);

/* Once, with the DLL's other hooks, after them. */
static void summon_list_install(void)
{
    static const struct { DWORD at; const void *hook; } leans[] = {
        { SITE_SUMMON_USES, summon_uses_hook }, { SITE_ORDER_SLOTS, order_slots_hook }, { 0x00437789u, slot_flags_hook },
        { SITE_SLOT_MATCH, slot_match_hook }, { SITE_MENU_GRID_INPUT, menu_grid_input_hook }, { SITE_MATERIA_GRID_INPUT, materia_grid_input_hook },
    };
    DWORD at = 0, was, wanted;
    int n;

    for (n = 0; n < 3; n++)
        summon_blank(n, 0);
    for (n = 0; n < (int)(sizeof leans / sizeof leans[0]); n++)
        if (!command_call_goes_to(leans[n].at, leans[n].hook)) {
            log_line("summon list: the call at %08lx is not SpellExt's, which this needs; the list stays at sixteen", leans[n].at);
            return;
        }
    if (*(const DWORD *)ADDR_ACTION_SETUP_ENTRY != (DWORD)action_setup_hook) {
        log_line("summon list: the action set-up at %08lx is not SpellExt's, which this needs; the list stays at sixteen", (DWORD)ADDR_ACTION_SETUP_ENTRY);
        return;
    }
    for (n = 0; n < SUMMON_PLACES; n++)
        if (!summon_place(n, &at, &was, &wanted)) {
            log_line("summon list: the code at %08lx is not the game's (it names %08lx, expected %08lx); the list stays at sixteen",
                     n < SUMMON_ADDRESSES ? summon_addresses[n].at : at - 1, *(const DWORD *)at, was);
            return;
        }
    for (n = 0; n < SUMMON_PLACES; n++) {
        summon_place(n, &at, &was, &wanted);
        if (!summon_write(at, wanted))
            break;
    }
    if (n < SUMMON_PLACES) {
        DWORD failed = at;

        while (n-- > 0) {
            summon_place(n, &at, &was, &wanted);
            summon_write(at, was);
        }
        log_line("summon list: %08lx could not be written (error %lu): nothing is changed, the list stays at sixteen", failed, GetLastError());
        return;
    }
    summon_long = 1;
    summon_menu_scroll_lines();
    log_line("summon list: %d of %d places, up to %d rows", SUMMON_PLACES, SUMMON_PLACES, SUMMON_ROWS_MAX);
}
