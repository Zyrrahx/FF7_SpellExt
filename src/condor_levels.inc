/* condor_levels.inc - (condor levels) Fort Condor's watch room counts the new characters by their own level.

   When the enemy reaches the shed, a script of the room (field convil_2) asks the game for the levels (field command
   MENU, type 18h: FUN_006cbdce copies those of eight of the nine to 00dc0aa0), adds up who is in the party, divides,
   and leaves two words in the field's temporary bank: [6:19] the average level, [6:21] the number of people. The room
   picks the battle by them. The script knows the game's nine only, so a new character was nobody there, and with
   none of the nine in the party it divided by zero.
   Here: as that field is read, the script is cut down in memory to its first command, the request (the rest becomes
   RET: same length, nothing moves); and when the request is answered (its two calls, 0040987e and 0063c21c) the DLL
   leaves the two words itself. The game's nine give the numbers the script gave, New Threat's way of counting
   Aeris included; a seat's character counts with the level on its record; nobody at all gives 0 and 0.
   Only a script that is one of the four known ones, byte for byte, is cut; any other room stays as it is. The same
   request in another field (las4_4) gets the game's answer and nothing else. No file and no save byte is changed. */
#define CONDOR_FIELD            "convil_2"
#define CONDOR_SITE_A           0x0040987eu     /* call FN_CONDOR_LEVELS in the main loop's return from a menu */
#define CONDOR_SITE_B           0x0063c21cu     /* the same in the field loop: the one that runs in the field */
#define FN_CONDOR_LEVELS        0x006cbdceu
#define CONDOR_ADDR_LEVELS      0x00dc0aa0u     /* eight bytes: the levels of 0 1 2 4 5 6 7 8, those shown in the PHS */
#define CONDOR_ADDR_BANK        0x00cc14d0u     /* the field's temporary bank (5 and 6) */
#define CONDOR_LINES_MOST       60              /* log lines of a kind in one run */

static const BYTE condor_code_a[14] = { 0xeb, 0x05, 0xe8, 0x4b, 0x25, 0x2c, 0x00, 0x0f, 0xbe, 0x15, 0x89, 0x0d, 0xcc, 0x00 };
static const BYTE condor_code_b[14] = { 0xeb, 0x05, 0xe8, 0xad, 0xfb, 0x08, 0x00, 0x0f, 0xbe, 0x0d, 0x89, 0x0d, 0xcc, 0x00 };
/* "is this character in the party" (field command IFPRTYQ, FUN_0061c696), whose rule the count below copies: only looked at */
static const BYTE condor_code_party[21] = { 0x88, 0x45, 0xfc, 0xc7, 0x45, 0xf8, 0, 0, 0, 0, 0xeb, 0x09, 0x8b, 0x4d, 0xf8, 0x83, 0xc1, 0x01, 0x89, 0x4d, 0xf8 };
static const BYTE condor_code_party_end[1] = { 0xaf };
static const struct condor_place {
    DWORD at;
    const BYTE *code;
    int length, call;           /* call: where in it the four bytes stand that another DLL may have changed, or 0 */
} condor_places[] = {
    { CONDOR_SITE_A - 2, condor_code_a, 14, 3 },
    { CONDOR_SITE_B - 2, condor_code_b, 14, 3 },
    { 0x0061c6b8u, condor_code_party, 21, 0 },
    { 0x0061c714u, condor_code_party_end, 1, 0 },
};

/* The script's known forms, from the request to its RET. */
static const BYTE condor_body_g[162] = {     /* the game's own (also Echo-S's and most of Enhanced Stock UI's) */
    0x49, 0x00, 0x18, 0x00, 0x81, 0x60, 0x13, 0x00, 0x00, 0x81, 0x60, 0x15, 0x00, 0x00, 0xcb, 0x00, 0x0f, 0x9c, 0x63, 0x00,
    0x08, 0xc4, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x01, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc5, 0x00,
    0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x02, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13,
    0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x04, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc7, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96,
    0x06, 0x15, 0xcb, 0x05, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc8, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb,
    0x06, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc9, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x07, 0x0f, 0x9c,
    0x63, 0x00, 0x08, 0xca, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x08, 0x0f, 0x9c, 0x63, 0x00, 0x08,
    0xcb, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0x8c, 0x66, 0x13, 0x15, 0x00, 0xcb, 0x03, 0x04, 0x96, 0x06,
    0x15, 0x00
};
static const BYTE condor_body_nt[173] = {     /* New Threat 2.0's (also Enhanced Stock UI's for New Threat) */
    0x49, 0x00, 0x18, 0x00, 0x81, 0x60, 0x13, 0x00, 0x00, 0x81, 0x60, 0x15, 0x00, 0x00, 0xcb, 0x00, 0x0f, 0x9c, 0x63, 0x00,
    0x08, 0xc4, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x01, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc5, 0x00,
    0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x02, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13,
    0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x03, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96,
    0x06, 0x15, 0xcb, 0x04, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc7, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb,
    0x05, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc8, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x06, 0x0f, 0x9c,
    0x63, 0x00, 0x08, 0xc9, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x07, 0x0f, 0x9c, 0x63, 0x00, 0x08,
    0xca, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x08, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xcb, 0x00, 0x86,
    0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0x8c, 0x66, 0x13, 0x15, 0x00, 0x00
};
static const BYTE condor_body_mg[168] = {     /* the field file shipped with this mod, over the game's */
    0x49, 0x00, 0x18, 0x00, 0x81, 0x60, 0x13, 0x00, 0x00, 0x81, 0x60, 0x15, 0x00, 0x00, 0xcb, 0x00, 0x0f, 0x9c, 0x63, 0x00,
    0x08, 0xc4, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x01, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc5, 0x00,
    0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x02, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13,
    0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x04, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc7, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96,
    0x06, 0x15, 0xcb, 0x05, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc8, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb,
    0x06, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc9, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x07, 0x0f, 0x9c,
    0x63, 0x00, 0x08, 0xca, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x08, 0x0f, 0x9c, 0x63, 0x00, 0x08,
    0xcb, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0x8c, 0x66, 0x13, 0x15, 0x00, 0xcb, 0x03, 0x04, 0x96, 0x06,
    0x15, 0xcb, 0x0c, 0x04, 0x96, 0x06, 0x15, 0x00
};
static const BYTE condor_body_mnt[179] = {     /* the same over New Threat's */
    0x49, 0x00, 0x18, 0x00, 0x81, 0x60, 0x13, 0x00, 0x00, 0x81, 0x60, 0x15, 0x00, 0x00, 0xcb, 0x00, 0x0f, 0x9c, 0x63, 0x00,
    0x08, 0xc4, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x01, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc5, 0x00,
    0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x02, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13,
    0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x03, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc6, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96,
    0x06, 0x15, 0xcb, 0x04, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc7, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb,
    0x05, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xc8, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x06, 0x0f, 0x9c,
    0x63, 0x00, 0x08, 0xc9, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x07, 0x0f, 0x9c, 0x63, 0x00, 0x08,
    0xca, 0x00, 0x86, 0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0xcb, 0x08, 0x0f, 0x9c, 0x63, 0x00, 0x08, 0xcb, 0x00, 0x86,
    0x66, 0x13, 0x08, 0x00, 0x96, 0x06, 0x15, 0x8c, 0x66, 0x13, 0x15, 0x00, 0xcb, 0x0c, 0x04, 0x96, 0x06, 0x15, 0x00
};
static const struct condor_form {
    const char *name;
    const BYTE *body;
    int length, new_threat;     /* new_threat: Aeris is counted in the average, with the third byte (Tifa's) */
} condor_forms[] = {
    { "the game's", condor_body_g, sizeof condor_body_g, 0 },
    { "New Threat's", condor_body_nt, sizeof condor_body_nt, 1 },
    { "the game's with one line more", condor_body_mg, sizeof condor_body_mg, 0 },
    { "New Threat's with one line more", condor_body_mnt, sizeof condor_body_mnt, 1 },
};
#define CONDOR_FORMS            ((int)(sizeof condor_forms / sizeof condor_forms[0]))

/* ---- CONDOR PURE: no game memory ---- */

/* Where the jump or test at s[p] goes, or 0 (no such command). */
static DWORD condor_target(const BYTE *s, DWORD p)
{
    switch (s[p]) {
    case 0x10: return p + 1 + s[p + 1];
    case 0x11: return p + 1 + fm_u16(s + p + 1);
    case 0x12: return p - s[p + 1];
    case 0x13: return p - fm_u16(s + p + 1);
    case 0x14: return p + 5 + s[p + 5];
    case 0x15: return p + 5 + fm_u16(s + p + 5);
    case 0x16: case 0x18: return p + 7 + s[p + 7];
    case 0x17: case 0x19: return p + 7 + fm_u16(s + p + 7);
    case 0x30: case 0x31: case 0x32: return p + 3 + s[p + 3];
    case 0xcb: case 0xcc: return p + 2 + s[p + 2];
    }
    return 0;
}

/* The counting script in a script section (s, n bytes): its form, and where it starts in *at. -1: none that may be
   cut, `why` says why. Every command of the section is walked: nothing may lead into the middle of the script. */
static int condor_find(const BYTE *s, DWORD n, DWORD *at, char *why, int why_cap)
{
    DWORD rows, code, texts, p, end, i, length;
    int form, hits = 0, met = 0;

    fm_why(why, why_cap, "", -1);
    if (n < 32 || fm_u16(s) != 0x0502) {
        fm_why(why, why_cap, "the script section does not start as expected", -1);
        return -1;
    }
    texts = fm_u16(s + 4);
    rows = 32 + s[2] * 8u + fm_u16(s + 6) * 4u;
    code = rows + s[2] * 64u;
    if (code > texts || texts > n) {
        fm_why(why, why_cap, "the script section's tables do not fit it", -1);
        return -1;
    }
    for (p = code; p + 4 <= texts; p++)
        if (s[p] == 0x49 && s[p + 1] == 0x00 && s[p + 2] == 0x18 && s[p + 3] == 0x00) {
            hits++;
            *at = p;
        }
    if (hits != 1) {
        fm_why(why, why_cap, hits ? "the request for the levels is there more than once, times " : "no request for the levels in it", hits ? hits : -1);
        return -1;
    }
    for (form = 0; form < CONDOR_FORMS; form++) {
        length = condor_forms[form].length;
        if (length > texts - *at)
            continue;
        for (i = 0; i < length && s[*at + i] == condor_forms[form].body[i]; i++)
            ;
        if (i == length)
            break;
    }
    if (form == CONDOR_FORMS) {
        fm_why(why, why_cap, "the script is none of the four known ones, at offset ", (long)*at);
        return -1;
    }
    end = *at + condor_forms[form].length;
    for (i = 0; i < s[2] * 32u; i++) {
        p = fm_u16(s + rows + i * 2);
        if (p > *at && p < end) {
            fm_why(why, why_cap, "a script starts in the middle of it, entity ", (long)(i / 32));
            return -1;
        }
    }
    for (p = code; p < texts; p += length) {
        length = fm_command_length(s, p, texts);
        if (!length) {
            fm_why(why, why_cap, "the scripts do not decode, at offset ", (long)p);
            return -1;
        }
        if (p == *at)
            met = 1;
        if (p < *at || p >= end) {
            i = condor_target(s, p);
            if (i > *at && i < end) {
                fm_why(why, why_cap, "a command leads into the middle of it, at offset ", (long)p);
                return -1;
            }
        }
    }
    if (!met) {
        fm_why(why, why_cap, "it does not start at a command, offset ", (long)*at);
        return -1;
    }
    return form;
}

/* The request stays, the rest becomes RET. */
static void condor_cut(BYTE *s, DWORD at, int form)
{
    volatile BYTE *body = s + at;       /* volatile: no call of memset, which the DLL has none of */
    int i;

    for (i = 4; i < condor_forms[form].length; i++)
        body[i] = 0x00;
}

struct condor_sum {
    int people, sum, average;           /* people: [6:21] */
    int last;                           /* the level the script would have read last of all, -1: none */
    int counted, id[3], level[3];       /* with a level, in the order counted */
    int plain;                          /* counted after the division, without a level (Aeris in the game's form) */
};

/* The count. party: three IDs, ff = nobody; bytes: the game's eight; seats[i]: the level of ID 12 + i, -1 = no such seat. */
static void condor_count(const BYTE *party, const BYTE *bytes, const int *seats, int new_threat, struct condor_sum *r)
{
    static const BYTE order[9][2] = { { 0, 0 }, { 1, 1 }, { 2, 2 }, { 3, 2 }, { 4, 3 }, { 5, 4 }, { 6, 5 }, { 7, 6 }, { 8, 7 } };   /* ID, its byte */
    int i, id, level;

    r->people = r->sum = r->average = r->counted = r->plain = 0;
    r->last = -1;
    for (i = 0; i < 9 + SEAT_MAX; i++) {
        id = i < 9 ? order[i][0] : NEW_CHARACTER_FIRST_ID + i - 9;
        if (party[0] != id && party[1] != id && party[2] != id)
            continue;
        if (id == 3 && !new_threat) {
            r->plain = 1;
            continue;
        }
        level = i < 9 ? bytes[order[i][1]] : seats[i - 9];
        if (level < 0)
            continue;
        if (i < 9)
            r->last = level;
        r->sum += level;
        r->id[r->counted] = id;
        r->level[r->counted++] = level;
    }
    if (r->counted)
        r->average = r->sum / r->counted;
    r->people = r->counted + r->plain;
}
/* ---- CONDOR PURE end ---- */

static LONG condor_live;                        /* both calls and the field reader's come to this DLL */
static int condor_new_threat;                   /* how the script that was cut counted */
static DWORD condor_next[2] = { FN_CONDOR_LEVELS, FN_CONDOR_LEVELS };

/* The request has been answered in the watch room: the two words, as the script would leave them. The party is read
   from 00dc0230: the field's own copy (00dc09e5), which the script asks, is made equal to it right after this call
   (FUN_0061c577), so it can still hold the party before a change made in battle. */
static void condor_levels(void)
{
    static LONG lines;
    const BYTE *party = (const BYTE *)ADDR_PARTY;
    struct condor_sum r;
    int seats[SEAT_MAX], i;
    char ids[64], levels[64];

    for (i = 0; i < SEAT_MAX; i++) {
        seats[i] = -1;
        if (i < seat_count) {
            const BYTE *record = new_character_record(NEW_CHARACTER_FIRST_ID + i);

            seats[i] = record[0] == (BYTE)(NEW_CHARACTER_FIRST_ID + i) ? record[1] : 1;
        }
    }
    condor_count(party, (const BYTE *)CONDOR_ADDR_LEVELS, seats, condor_new_threat, &r);
    *(WORD *)(CONDOR_ADDR_BANK + 19) = (WORD)r.average;
    *(WORD *)(CONDOR_ADDR_BANK + 21) = (WORD)r.people;
    if (r.last >= 0)
        *(WORD *)(CONDOR_ADDR_BANK + 8) = (WORD)r.last;     /* the script's working word, which it left behind too */
    if (InterlockedIncrement(&lines) > CONDOR_LINES_MOST)
        return;
    ids[0] = levels[0] = 0;
    for (i = 0; i < r.counted; i++) {
        wsprintfA(ids + lstrlenA(ids), " %d", r.id[i]);
        wsprintfA(levels + lstrlenA(levels), i ? " + %d" : " %d", r.level[i]);
    }
    if (r.plain)
        lstrcatA(ids, " 3 (without a level)");
    log_line("Fort Condor watch room: party%s | levels%s = %d | counted %d | average %d", ids[0] ? ids : " nobody", levels[0] ? levels : " none",
             r.sum, r.people, r.average);
}

static void __cdecl condor_hook_a(void)
{
    ((void (__cdecl *)(void))condor_next[0])();
    if (condor_script)
        condor_levels();
}

static void __cdecl condor_hook_b(void)
{
    ((void (__cdecl *)(void))condor_next[1])();
    if (condor_script)
        condor_levels();
}

/* From field_read_hook, a field read afresh, after the seats' entities were added: is it the watch room, and may its
   script be cut? condor_script was cleared before the reader ran. */
static void condor_field_read(const char *name, int result)
{
    static LONG lines, refusals;
    BYTE *file = *(BYTE **)ADDR_FIELD_FILE;
    const DWORD *sections = (const DWORD *)ADDR_FIELD_SECTIONS;
    DWORD room = *(const DWORD *)ADDR_FIELD_FILE_ROOM, first, second, at = 0;
    char why[96];
    int form = -1;

    if (!condor_live || !result || !name || !fields_same_name(fields_last_part(name), CONDOR_FIELD))
        return;                 /* no result: the reader made no buffer, the pointer may be the last field's */
    if (!file || room < 42 || room > 0x10000000u || IsBadWritePtr(file, room))
        fm_why(why, sizeof why, "there is no field file where the game keeps it", -1);
    else {
        first = fm_u32(file + 6);
        second = fm_u32(file + 10);
        if (fm_u16(file) != 0 || fm_u32(file + 2) != 9 || first < 42 || second > room || first > second || second - first < 4 || sections[0] != first)
            fm_why(why, sizeof why, "the file's header is not as expected", -1);
        else
            form = condor_find(file + first + 4, second - first - 4, &at, why, sizeof why);
    }
    if (form < 0) {
        if (InterlockedIncrement(&refusals) <= CONDOR_LINES_MOST)
            log_line("field " CONDOR_FIELD ": watch-room levels NOT changed: %s (the room counts as the game has it)", why);
        return;
    }
    condor_cut(file + first + 4, at, form);
    condor_new_threat = condor_forms[form].new_threat;
    condor_script = 1;
    if (InterlockedIncrement(&lines) <= CONDOR_LINES_MOST)
        log_line("field " CONDOR_FIELD ": watch-room script shortened (%s form, %d bytes at +%04lx); the DLL counts the party", condor_forms[form].name,
                 condor_forms[form].length, at);
}

/* The field reader's call goes through field_read_hook: already, or put in now with the field capacity's checks. */
static BOOL condor_field_hook(void)
{
    static const BYTE after[5] = { 0x83, 0xc4, 0x04, 0x85, 0xc0 };      /* add esp, 4 / test eax, eax */
    const BYTE *code = (const BYTE *)(SITE_FIELD_READ - 5);

    if (code[5] == 0xe8 && SITE_FIELD_READ + 5 + *(const DWORD *)(code + 6) == (DWORD)field_read_hook)
        return TRUE;
    if (!flim_push_ok(code) || !fields_bytes_are(SITE_FIELD_READ + 5, after, 5))
        return FALSE;
    return patch_call_chained(SITE_FIELD_READ, FN_FIELD_READ, field_read_hook, &field_read_next);
}

static void condor_install(void)
{
    static const char off[] = "the watch room is as the game has it";
    static const DWORD sites[2] = { CONDOR_SITE_A, CONDOR_SITE_B };
    void (__cdecl *const hooks[2])(void) = { condor_hook_a, condor_hook_b };
    DWORD old[2], other;
    int i, k;

    if (condor_live)
        return;
    for (i = 0; i < (int)(sizeof condor_places / sizeof condor_places[0]); i++) {
        const struct condor_place *p = &condor_places[i];

        for (k = 0; k < p->length; k++)
            if (((const BYTE *)p->at)[k] != p->code[k] && !(p->call && k >= p->call && k < p->call + 4)) {
                char is[3 * 21 + 1], was[3 * 21 + 1];

                for (k = 0; k < p->length; k++) {
                    wsprintfA(is + 3 * k, " %02x", ((const BYTE *)p->at)[k]);
                    wsprintfA(was + 3 * k, " %02x", p->code[k]);
                }
                log_line("fort condor levels: NOT on: %08lx holds%s, expected%s (another mod's?): %s", p->at, is, was, off);
                return;
            }
    }
    for (i = 0; i < 2; i++)         /* both pages first: a refusal finds nothing written */
        if (!VirtualProtect((void *)sites[i], 5, PAGE_EXECUTE_READWRITE, &old[i])) {
            DWORD error = GetLastError();

            if (i)
                VirtualProtect((void *)sites[0], 5, old[0], &other);
            log_line("fort condor levels: NOT on: VirtualProtect failed at %08lx, error %lu: %s", sites[i], error, off);
            return;
        }
    if (condor_field_hook()) {
        for (i = 0; i < 2; i++) {
            condor_next[i] = sites[i] + 5 + *(const DWORD *)(sites[i] + 1);
            if (condor_next[i] != FN_CONDOR_LEVELS)
                log_line("fort condor levels: the call at %08lx already goes to %08lx (another DLL's hook): chained", sites[i], condor_next[i]);
            *(DWORD *)(sites[i] + 1) = (DWORD)hooks[i] - (sites[i] + 5);
        }
        condor_live = 1;
    }
    for (i = 0; i < 2; i++) {
        VirtualProtect((void *)sites[i], 5, old[i], &other);
        FlushInstructionCache(GetCurrentProcess(), (void *)sites[i], 5);
    }
    if (condor_live)
        log_line("fort condor levels: on: the watch room counts the new characters by their own level");
    else
        log_line("fort condor levels: NOT on: the field reader's call at %08lx is not the game's: %s", SITE_FIELD_READ, off);
}
