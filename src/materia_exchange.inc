/* materia_exchange.inc - (materia exchange) the new characters in the Materia menu's Exchange screen.

   The game's screen lists the characters 0 to 8 that are shown, as nine bytes at 00dd1648, and works out the record of
   a list entry at 40 places, always with the same three instructions: xor r,r / mov r8,[i+00dd1648] / imul r,r,84h;
   it then adds 00dbfd8c itself. A new character's record is no multiple of 84h (a seat's lies below 00dbfd8c, one
   without a seat has its record in this DLL), so each of the 40 becomes one read of mx_offset[i]: the record's address
   less 00dbfd8c, for anybody. Same result register, same index register, no call. Two more places ask whether a row is
   empty (its byte is ff) and read the same table: 000000ff is no record's offset.
   The one call of the game's list routine (0070df64) comes to mx_list_hook, which lets that routine run, takes its list
   and adds the new characters; the count goes into the game's own byte, from which the game takes the cursor's limit,
   the scroll limit and the scroll bar. The screen writes through the same addresses it reads from: always the real
   record, never a copy. The places are the ones of the original game; Enhanced Stock UI, Gameplay Tweaks and New
   Threat change none of them (tools/work/materia_exchange/PLAN.md). All 43 or none. */
#define MX_ROOM                 48              /* 9 + ROSTER_MAX people at most, and one row past the last is read while the list moves */
#define MX_NOBODY               0xffu
#define MX_SITE_LIST            0x0070df64u     /* the only call of the next */
#define MX_FN_LIST              0x0070ebefu     /* FUN_0070ebef(): the list, its count, the screen's three grids */
#define MX_ADDR_LIST            0x00dd1648u     /* nine bytes: a character 0-8, ff = none */
#define MX_ADDR_COUNT           0x00dd1654u     /* a byte */
#define MX_ADDR_CURSOR          0x00dd1668u     /* the cursor's row in the window, 0-3; kept from visit to visit, and so is the next */
#define MX_ADDR_TOP             0x00dd166cu     /* the first row shown */
#define MX_PAGE_FIRST           0x0070d000u     /* the four pages all the places lie in; none crosses a page's end */
#define MX_PAGES                4

typedef char mx_table_is_large_enough[MX_ROOM > 9 + ROSTER_MAX + 1 ? 1 : -1];

static DWORD mx_offset[MX_ROOM];

/* The places by form. A: eax from edx, C: ecx from eax, D: edx from ecx (14 bytes each); E: the two "is it empty" tests, ecx from eax (8 bytes). */
static const DWORD mx_sites_a[] = { 0x0070f106u, 0x0070f9eau, 0x0070fff2u, 0x00710020u, 0x007102e8u, 0x00710318u, 0x0071038eu, 0x00710402u,
                                    0x007105acu, 0x007105dau, 0x0071063eu, 0x00710666u, 0x00710728u, 0x00710756u };
static const DWORD mx_sites_c[] = { 0x0070f122u, 0x0070f15eu, 0x0070fa06u, 0x0070fa42u, 0x007100b4u, 0x007100e1u, 0x007101c7u, 0x007101f6u,
                                    0x00710501u, 0x0071052eu, 0x00710562u, 0x00710589u, 0x007106d6u, 0x00710703u };
static const DWORD mx_sites_d[] = { 0x0070ed3cu, 0x0070f17au, 0x0070f1bdu, 0x0070f626u, 0x0070fa5eu, 0x0070faa1u, 0x00710369u, 0x007103d7u,
                                    0x007104b8u, 0x007104dfu, 0x00710684u, 0x007106abu };
static const DWORD mx_sites_e[] = { 0x0070f0efu, 0x0070f9d3u };
static const struct mx_form {
    const DWORD *sites;
    int count, length;
    BYTE old[14], new_head[3];                  /* the new instruction's first three bytes; then the table's address, then a nop as long as the rest */
} mx_forms[] = {
    { mx_sites_a, sizeof mx_sites_a / sizeof mx_sites_a[0], 14, { 0x33, 0xc0, 0x8a, 0x82, 0x48, 0x16, 0xdd, 0x00, 0x69, 0xc0, 0x84, 0, 0, 0 }, { 0x8b, 0x04, 0x95 } },
    { mx_sites_c, sizeof mx_sites_c / sizeof mx_sites_c[0], 14, { 0x33, 0xc9, 0x8a, 0x88, 0x48, 0x16, 0xdd, 0x00, 0x69, 0xc9, 0x84, 0, 0, 0 }, { 0x8b, 0x0c, 0x85 } },
    { mx_sites_d, sizeof mx_sites_d / sizeof mx_sites_d[0], 14, { 0x33, 0xd2, 0x8a, 0x91, 0x48, 0x16, 0xdd, 0x00, 0x69, 0xd2, 0x84, 0, 0, 0 }, { 0x8b, 0x14, 0x8d } },
    { mx_sites_e, sizeof mx_sites_e / sizeof mx_sites_e[0], 8, { 0x33, 0xc9, 0x8a, 0x88, 0x48, 0x16, 0xdd, 0x00 }, { 0x8b, 0x0c, 0x85 } },
};
#define MX_FORMS                ((int)(sizeof mx_forms / sizeof mx_forms[0]))
static const BYTE mx_list_call[5] = { 0xe8, 0x86, 0x0c, 0x00, 0x00 };

static int mx_add(int rows, const BYTE *record)
{
    if (rows < MX_ROOM - 1)
        mx_offset[rows++] = (DWORD)record - ADDR_SAVE_RECORDS;
    return rows;
}

/* In the place of the game's list routine, each time the screen is entered. Who is listed: the game's nine as the game
   lists them; then the characters in the seats that have joined and are shown, or are in the party; then those without
   a seat that have a record and are not hidden (the PHS's rule, phs_build_list_hook). If that is nobody, the party's
   members: the cursor always stands on a row and the screen's input does not ask whether anybody is in it. */
static void __cdecl mx_list_hook(void)
{
    const BYTE *party = (const BYTE *)ADDR_PARTY, *list = (const BYTE *)MX_ADDR_LIST;
    int *top = (int *)MX_ADDR_TOP, *cursor = (int *)MX_ADDR_CURSOR, old_top, old_cursor, most;
    int rows = 0, given, i, k;

    new_characters_joining();
    ((void (__cdecl *)(void))MX_FN_LIST)();
    for (i = 0; i < MX_ROOM; i++)
        mx_offset[i] = MX_NOBODY;
    given = *(const BYTE *)MX_ADDR_COUNT;
    for (i = 0; i < given && i < 9; i++)
        rows = mx_add(rows, record_at_index(list[i]));
    for (i = NEW_CHARACTER_FIRST_ID; i < NEW_CHARACTER_FIRST_ID + seat_count && new_characters_live; i++)
        if (new_character(i) && *new_character_record(i) == (BYTE)i &&
            (((const WORD *)ADDR_PHS_MASKS)[1] & (1 << i) || party[0] == i || party[1] == i || party[2] == i))
            rows = mx_add(rows, new_character_record(i));
    for (i = 0; i < ROSTER_MAX && new_characters_live; i++) {
        const struct new_character *c = &new_characters[i];

        if (c->defined && !c->seated && c->has_record && !c->hidden)
            rows = mx_add(rows, c->record);
    }
    if (!rows)
        for (i = 0; i < 3; i++)
            if (party[i] < NEW_CHARACTER_FIRST_ID) {
                const BYTE *record = record_at_index(((const int *)ADDR_ID_TO_RECORD)[party[i]]);

                for (k = 0; k < rows && mx_offset[k] != (DWORD)record - ADDR_SAVE_RECORDS; k++)
                    ;
                if (k == rows)
                    rows = mx_add(rows, record);
            }
    *(BYTE *)MX_ADDR_COUNT = (BYTE)rows;
    /* the two are the last visit's: the list may be shorter now. The game's own limits. */
    old_top = *top;
    old_cursor = *cursor;
    most = rows > 4 ? rows - 4 : 0;
    *top = old_top < 0 ? 0 : old_top > most ? most : old_top;
    most = rows > 4 ? 3 : rows ? rows - 1 : 0;
    *cursor = old_cursor < 0 ? 0 : old_cursor > most ? most : old_cursor;
    if (*top != old_top || *cursor != old_cursor)
        log_line("materia exchange: %d people listed, fewer than at the last visit: first row %d -> %d, cursor %d -> %d", rows, old_top, *top,
                 old_cursor, *cursor);
}

/* The first place that does not hold `want`'s bytes, or 0. */
static DWORD mx_differs(DWORD site, const BYTE *want, int length)
{
    int i;

    for (i = 0; i < length; i++)
        if (((const BYTE *)site)[i] != want[i])
            return site;
    return 0;
}

static void mx_install(void)
{
    static const char off[] = "the screen lists the game's nine as before";
    DWORD old[MX_PAGES], other, bad = mx_differs(MX_SITE_LIST, mx_list_call, 5);
    const BYTE *want = mx_list_call;
    int length = 5, f, i, k, page, places = 1;

    for (f = 0; f < MX_FORMS && !bad; f++)
        for (i = 0; i < mx_forms[f].count && !bad; i++) {
            want = mx_forms[f].old;
            length = mx_forms[f].length;
            bad = mx_differs(mx_forms[f].sites[i], want, length);
        }
    if (bad) {
        char is[3 * 14 + 1], was[3 * 14 + 1];

        for (i = 0; i < length; i++) {
            wsprintfA(is + 3 * i, " %02x", ((const BYTE *)bad)[i]);
            wsprintfA(was + 3 * i, " %02x", want[i]);
        }
        log_line("materia exchange: NOT on: %08lx holds%s, expected%s (another mod's?): %s", bad, is, was, off);
        return;
    }
    for (i = 0; i < MX_ROOM; i++)
        mx_offset[i] = MX_NOBODY;
    for (page = 0; page < MX_PAGES; page++)         /* every page first: a refusal finds nothing written */
        if (!VirtualProtect((void *)(MX_PAGE_FIRST + page * 0x1000), 0x1000, PAGE_EXECUTE_READWRITE, &old[page])) {
            DWORD error = GetLastError();
            int failed = page;

            while (--page >= 0)
                VirtualProtect((void *)(MX_PAGE_FIRST + page * 0x1000), 0x1000, old[page], &other);
            log_line("materia exchange: NOT on: VirtualProtect failed at %08lx, error %lu: %s", (DWORD)(MX_PAGE_FIRST + failed * 0x1000), error, off);
            return;
        }
    *(DWORD *)(MX_SITE_LIST + 1) = (DWORD)mx_list_hook - (MX_SITE_LIST + 5);
    for (f = 0; f < MX_FORMS; f++)
        for (i = 0; i < mx_forms[f].count; i++, places++) {
            static const BYTE nop7[7] = { 0x0f, 0x1f, 0x80, 0, 0, 0, 0 };
            BYTE *p = (BYTE *)mx_forms[f].sites[i];

            copy_bytes(p, mx_forms[f].new_head, 3);
            *(DWORD *)(p + 3) = (DWORD)mx_offset;
            for (k = 7; k < mx_forms[f].length; k++)
                p[k] = mx_forms[f].length == 14 ? nop7[k - 7] : 0x90;
        }
    for (page = 0; page < MX_PAGES; page++)
        VirtualProtect((void *)(MX_PAGE_FIRST + page * 0x1000), 0x1000, old[page], &other);
    FlushInstructionCache(GetCurrentProcess(), (void *)MX_PAGE_FIRST, MX_PAGES * 0x1000);
    log_line("materia exchange: on: the Materia menu's Exchange lists the new characters after the game's nine (%d places)", places);
}
