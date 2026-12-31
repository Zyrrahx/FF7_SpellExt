/* huge_materia.inc - (huge materia) the stones that trade a set of mastered materia for its master, and the new characters.

   A field script asks with MENU 0x16 whether the whole set is there (006fe53a) and takes it with MENU 0x17 (006fe8da).
   Both go through the set one ID at a time and ask one of the game's inner routines, which look at the characters 0 to 8
   that are shown and at the stock. Those seven calls come here. The game's own routine is asked first; only when it finds
   none are the new characters looked at, so whatever the nine and the stock have is found and taken exactly as before.
   Which IDs make a set is the game's: its four tables are not looked at here. All seven calls or none.
   (tools/work/character_gaps/PLAN_huge.md) */
#define HM_FN_MASTERED          0x006fe654u     /* FUN_006fe654(ID): 1 if one of the nine who is shown wears a mastered one, or the stock has it */
#define HM_FN_ANY               0x006fe7c5u     /* FUN_006fe7c5(ID): the same at any AP (Bahamut and Neo Bahamut) */
#define HM_FN_TAKE              0x006fe9c3u     /* FUN_006fe9c3(ID): empties the first slot that holds a mastered one; always returns 0 */
#define HM_CODE                 0x006fe53au     /* the five routines, one after the other */
#define HM_CODE_SIZE            0x5b7u
#define HM_CODE_CRC             0x19bf5f2bu
#define HM_PAGE                 0x006fe000u     /* the one page that holds them */

static DWORD crc32_of(const BYTE *bytes, DWORD count, DWORD crc);

/* The first slot of a record that holds materia `id`: mastered, or at any AP. */
static DWORD *hm_in(BYTE *record, DWORD id, BOOL mastered)
{
    DWORD *slot = (DWORD *)(record + SAVE_RECORD_MATERIA);
    int i;

    for (i = 0; i < 16; i++)
        if (mastered ? slot[i] == (0xffffff00u | id) : (slot[i] & 0xff) == id)
            return &slot[i];
    return NULL;
}

/* The first one on a new character, or NULL; *file_id: whose. The checks and the removal all come here: the same people in
   the same order, always their real record. First the seats whose character has joined and is shown, or is in the party
   (the game's copy of it or the field's: a script changes the field's first); then those without a seat that have a
   record and are not hidden. Nobody is made or forgotten here (new_characters_joining is not called): that must not
   happen between the check and the removal. */
static DWORD *hm_find(DWORD id, BOOL mastered, int *file_id)
{
    const BYTE *party = (const BYTE *)ADDR_PARTY, *field_party = (const BYTE *)ADDR_FIELD_PARTY;
    DWORD *slot;
    int i, k;

    if (!new_characters_live)
        return NULL;
    for (i = NEW_CHARACTER_FIRST_ID; i < NEW_CHARACTER_FIRST_ID + seat_count; i++) {
        BOOL counts = (((const WORD *)ADDR_PHS_MASKS)[1] >> i) & 1;

        for (k = 0; k < 3; k++)
            counts |= party[k] == i || field_party[k] == i;
        if (!counts || !new_character(i) || *new_character_record(i) != (BYTE)i)
            continue;
        slot = hm_in(new_character_record(i), id, mastered);
        if (slot) {
            *file_id = character_file_id(new_character(i));
            return slot;
        }
    }
    for (i = 0; i < ROSTER_MAX; i++) {
        struct new_character *c = &new_characters[i];

        if (!c->defined || c->seated || !c->has_record || c->hidden)
            continue;
        slot = hm_in(c->record, id, mastered);
        if (slot) {
            *file_id = character_file_id(c);
            return slot;
        }
    }
    return NULL;
}

/* Whether the stock has a free place. The game drops what the stone gives when it has none (006cc0ea). */
static BOOL hm_room(void)
{
    const DWORD *stock = (const DWORD *)ADDR_MATERIA_STOCK;
    int i;

    for (i = 0; i < MATERIA_STOCK_SLOTS; i++)
        if (stock[i] == 0xffffffffu)
            return TRUE;
    return FALSE;
}

/* The game found none: does a new character's count? Not with a full stock: this "yes" would then cost the player the
   materia given (and the set with it), where today the stone just stays silent. */
static int hm_counts(DWORD id, BOOL mastered)
{
    int who = -1;

    if (!hm_find(id, mastered, &who))
        return 0;
    if (!hm_room()) {
        log_line("huge materia: materia %lu on character %d not counted: the materia stock is full, and what the stone gives would be lost", id, who);
        return 0;
    }
    log_line("huge materia: materia %lu%s counted on character %d", id, mastered ? " (mastered)" : "", who);
    return 1;
}

static int __cdecl hm_mastered_hook(int id)
{
    return ((int (__cdecl *)(int))HM_FN_MASTERED)(id) ? 1 : hm_counts((DWORD)id, TRUE);
}

static int __cdecl hm_any_hook(int id)
{
    return ((int (__cdecl *)(int))HM_FN_ANY)(id) ? 1 : hm_counts((DWORD)id, FALSE);
}

/* The game's removal does not say whether it took one, so its check is asked first: one is taken, never two. */
static int __cdecl hm_take_hook(int id)
{
    DWORD *slot;
    int who = -1;

    if (((int (__cdecl *)(int))HM_FN_MASTERED)(id))
        return ((int (__cdecl *)(int))HM_FN_TAKE)(id);
    slot = hm_find((DWORD)id, TRUE, &who);
    if (slot) {
        *slot = 0xffffffffu;
        log_line("huge materia: materia %d taken from character %d", id, who);
    } else
        log_line("huge materia: materia %d was to be taken and nobody has a mastered one now", id);
    return 0;
}

static const struct {
    DWORD site;
    BYTE want[5];
    int (__cdecl *hook)(int);
} hm_calls[] = {
    { 0x006fe584u, { 0xe8, 0xcb, 0x00, 0x00, 0x00 }, hm_mastered_hook },        /* the checks: Magic, */
    { 0x006fe5bfu, { 0xe8, 0x90, 0x00, 0x00, 0x00 }, hm_mastered_hook },        /* Summon, */
    { 0x006fe5f4u, { 0xe8, 0x5b, 0x00, 0x00, 0x00 }, hm_mastered_hook },        /* Command, */
    { 0x006fe629u, { 0xe8, 0x97, 0x01, 0x00, 0x00 }, hm_any_hook },             /* Bahamut ZERO */
    { 0x006fe91du, { 0xe8, 0xa1, 0x00, 0x00, 0x00 }, hm_take_hook },            /* the removals: Magic, */
    { 0x006fe956u, { 0xe8, 0x68, 0x00, 0x00, 0x00 }, hm_take_hook },            /* Summon, */
    { 0x006fe98fu, { 0xe8, 0x2f, 0x00, 0x00, 0x00 }, hm_take_hook },            /* Command (Bahamut ZERO takes nothing) */
};
#define HM_CALLS                ((int)(sizeof hm_calls / sizeof hm_calls[0]))

static void hm_install(void)
{
    static const char off[] = "what a new character wears does not count, and is not taken";
    DWORD old, crc;
    int i, k;

    for (i = 0; i < HM_CALLS; i++) {
        const BYTE *is = (const BYTE *)hm_calls[i].site, *want = hm_calls[i].want;

        for (k = 0; k < 5 && is[k] == want[k]; k++)
            ;
        if (k < 5) {
            log_line("huge materia: NOT on: %08lx holds %02x %02x %02x %02x %02x, expected %02x %02x %02x %02x %02x (another mod's?): %s",
                     hm_calls[i].site, is[0], is[1], is[2], is[3], is[4], want[0], want[1], want[2], want[3], want[4], off);
            return;
        }
    }
    crc = crc32_of((const BYTE *)HM_CODE, HM_CODE_SIZE, 0);
    if (crc != HM_CODE_CRC) {
        log_line("huge materia: NOT on: the code at %08lx-%08lx is not the game's (checksum %08lx, expected %08lx; another mod's?): %s",
                 (DWORD)HM_CODE, (DWORD)(HM_CODE + HM_CODE_SIZE - 1), crc, (DWORD)HM_CODE_CRC, off);
        return;
    }
    if (!VirtualProtect((void *)HM_PAGE, 0x1000, PAGE_EXECUTE_READWRITE, &old)) {
        log_line("huge materia: NOT on: VirtualProtect failed at %08lx, error %lu: %s", (DWORD)HM_PAGE, GetLastError(), off);
        return;
    }
    for (i = 0; i < HM_CALLS; i++)
        *(DWORD *)(hm_calls[i].site + 1) = (DWORD)hm_calls[i].hook - (hm_calls[i].site + 5);
    VirtualProtect((void *)HM_PAGE, 0x1000, old, &old);
    FlushInstructionCache(GetCurrentProcess(), (void *)HM_PAGE, 0x1000);
    log_line("huge materia: on: the Huge Materia stones count what the new characters wear, and take it after the nine's and the stock's (%d calls)", HM_CALLS);
}
