/* battle_list.inc - (the game's battles) the battle page's second and third list: the battles 0-1019 of the scene.bin the game itself
   opens, by number and by enemy. Included in the battle menu's block; the page's part is battle_list_page.inc. No byte of the game's
   code is changed for it.

   READ FROM CODE. The loader FUN_005d1050(battle) takes scene = battle >> 2; FUN_005d14a9 finds the scene's 0x2000-byte block with the
   64 bytes at 0099dd2c (the first scene of each block, from the kernel); the call at 005d10d5 reads that block with
   FUN_00419210("scene.bin", block << 13, 0x2000, &out, 0), after 005dfe08 went to the battle folder (FUN_006900fc(path, old)) and before
   005dfe51 goes back (FUN_006900fc(old, 0)); one scene is inflated (0x1e80 bytes) and its formation's parts are copied. With size 0
   FUN_00419210 gives back the whole file and its size: the same open as the loader's, so the same file, a mod's too. The folder
   pointer 008ff290 is empty before the first battle (0041b7e2 sets it), so the path is made here as 0041b78b makes it: the string at
   *(009a06b8) and "BATTLE". */
#define FN_BL_READ_FILE         0x00419210u  /* 55 8b ec 83 ec 08 56 57 8b 45 08 50: (name, at, size, &out, 0): the bytes read; out from the game's heap */
#define FN_BL_FOLDER            0x006900fcu  /* 55 8b ec 81 ec d0 00 00 00 c7 85 34 ff ff ff 00: (path, old [200] or 0): not 0: changed */
#define FN_BL_FREE              0x0065fb40u  /* 55 8b ec 81 ec e8 00 00 00 83 7d 08 00 0f 84: (pointer, source name, line) */
#define SITE_BL_BLOCK           0x005d10d5u  /* e8 36 81 e4 ff 83 c4 14: the loader's read of a block; FFNx may have its own there */
#define ADDR_BL_BLOCKS          0x0099dd2cu  /* 64 bytes: the first scene of each block (ff: none) */
#define ADDR_BL_ROOT            0x009a06b8u  /* pointer: the data folder's path, with its separator */
#define ADDR_BL_LINKED_FLAGS    0x0099ce08u  /* dword: bit 4: the linked fights' record is begun (00438080) */
#define ADDR_BL_LINKED          0x00c06640u  /* 0x68 bytes: their rows still alive, and HP (00437db0, 00430dd0) */

/* BATTLE LIST PURE BEGIN  (no Win32 call but wsprintfA and lstrlenA) */
#define BL_SCENES               255          /* scene 255 is past the block table: load_scene_hook plays battle 0 for it */
#define BL_BATTLES              (BL_SCENES * 4)
#define BL_BLOCK                0x2000
#define BL_NAME_MAX             32
#define BL_STAGE_LAST           305          /* the stage n is battle model 370 + n, and the two-letter names end at 675 */
#define BL_EMPTY                0            /* states */
#define BL_GOOD                 1
#define BL_BROKEN               2
#define BL_WHY_SCENE            1            /* why a battle is broken */
#define BL_WHY_ENEMY            2
#define BL_WHY_STAGE            3
#define BL_WHY_NEXT             4
#define BL_LOOPS                0x01         /* marks, in the order the page's word is taken */
#define BL_SPECIAL              0x02
#define BL_SAVE                 0x04
#define BL_CHAIN                0x08
#define BL_NO_RUN               0x10
#define BL_AI_READS             1            /* what a script does */
#define BL_AI_WRITES            2
#define BL_AI_OWN_END           4

struct bl_battle {
    BYTE state, why, marks, kind;
    WORD stage, next;
    short name[3];                      /* its enemies' names (3 x scene + place), as its rows have them, a name once; -1 */
    BYTE count[3], names;
};
struct bl_enemy_row { WORD battle; short name; };
struct bl_data {
    int good, empty, broken, by_numbers, by_enemies;
    struct bl_battle battle[BL_BATTLES];
    WORD id[BL_SCENES][3];
    char name[BL_SCENES * 3][BL_NAME_MAX + 1];  /* "": none, or without a name */
    WORD by_number[BL_BATTLES];
    struct bl_enemy_row by_enemy[BL_BATTLES * 3];
    BYTE image[EN_IMAGE_SIZE];
};

static WORD bl_word(const BYTE *b)
{
    return (WORD)(b[0] | b[1] << 8);
}

/* FUN_005d14a9: the block that holds `scene`. */
static int bl_block_of(const BYTE *blocks, int scene)
{
    int i;

    for (i = 1; i < 64 && blocks[i] <= scene; i++)
        ;
    return i - 1;
}

/* Scene `slot` of a block, inflated into `image`; FALSE: the block has no whole scene there. */
static BOOL bl_unpack(const BYTE *block, int slot, BYTE *image)
{
    DWORD at, flags;

    if (slot < 0 || slot > 15)
        return FALSE;
    at = (DWORD)bl_word(block + 4 * slot) | (DWORD)bl_word(block + 4 * slot + 2) << 16;
    if (at < 0x10 || at >= (BL_BLOCK - 18) / 4)
        return FALSE;
    at *= 4;
    if (block[at] != 0x1f || block[at + 1] != 0x8b || block[at + 2] != 8)
        return FALSE;
    flags = block[at + 3];
    at += 10;
    if (flags & 4)
        at += 2 + (DWORD)bl_word(block + at);
    if (flags & 8)
        while (at < BL_BLOCK && block[at++])
            ;
    if (flags & 16)
        while (at < BL_BLOCK && block[at++])
            ;
    if (flags & 2)
        at += 2;
    return at < BL_BLOCK && enemies_inflate(block + at, BL_BLOCK - at, image, EN_IMAGE_SIZE) == EN_IMAGE_SIZE;
}

/* What the script at `at` does, up to `end` (the next script's start): the instruction lengths are ai_script_check's. 95 takes
   (mode, offset), pushed just before it: mode 1 writes the save's byte 00dc08dc + offset, 0 reads it. The addresses 2110
   and 2160 are the battle's end flags and its rules: a script that names one of them (10-13) sets it. */
static unsigned bl_script(const BYTE *b, DWORD at, DWORD end)
{
    long mode = -1, last = -1;
    unsigned does = 0;

    while (at < end) {
        BYTE op = b[at++];

        if (op >= 0x60 && op <= 0x62) {
            DWORD n = op - 0x5fu, k;

            if (at + n > end)
                break;
            mode = last;
            for (last = 0, k = 0; k < n; k++)
                last |= (long)b[at + k] << 8 * k;
            at += n;
            continue;
        }
        if (op <= 0x03 || (op >= 0x10 && op <= 0x13) || (op >= 0x70 && op <= 0x72)) {
            if (at + 2 > end)
                break;
            if (op >= 0x10 && op <= 0x13 && (bl_word(b + at) == 0x2110 || bl_word(b + at) == 0x2160))
                does |= BL_AI_OWN_END;
            if (op <= 0x13) {           /* a value of the battle's, or an address: not known here (New Threat names 95's byte so; the mode stays) */
                mode = last;
                last = -1;
                at += 2;
                continue;
            }
            at += 2;
        } else if (op == 0x93) {
            while (at < end && b[at] != 0xff)
                at += b[at] >= 0xea && b[at] <= 0xf1 ? 3 : 1;
            at++;
        } else if (op == 0xa0) {
            for (at++; at < end && b[at]; at++)
                ;
            at++;
        } else if (op == 0x95) {
            does |= mode == 1 ? BL_AI_WRITES : BL_AI_READS;
        } else if (!((op >= 0x30 && op <= 0x37) || (op >= 0x40 && op <= 0x45) || (op >= 0x50 && op <= 0x52) || op == 0x73 || op == 0x74 ||
                     op == 0x75 || (op >= 0x80 && op <= 0x87) || (op >= 0x90 && op <= 0x96) || op == 0xa1)) {
            break;
        }
        mode = last = -1;
    }
    return does;
}

/* What all scripts of entry `entry` do, in an AI block of `size` bytes and `entries` entries. */
static unsigned bl_scripts(const BYTE *b, DWORD size, int entries, int entry)
{
    DWORD base = bl_word(b + 2 * entry);
    unsigned does = 0;
    int s, e, k;

    if (base + 32 > size)
        return 0;
    for (s = 0; s < 16; s++) {
        DWORD at = bl_word(b + base + 2 * s), end = size;

        if (at == 0xffff || base + at >= size)
            continue;
        at += base;
        for (e = 0; e < entries; e++) {
            DWORD other = bl_word(b + 2 * e);

            if (other + 32 > size)
                continue;
            if (other > at && other < end)
                end = other;
            for (k = 0; k < 16; k++) {
                DWORD start = bl_word(b + other + 2 * k);

                if (start != 0xffff && other + start > at && other + start < end)
                    end = other + start;
            }
        }
        does |= bl_script(b, at, end);
    }
    return does;
}

/* The four battles of `scene` from its image (NULL: it does not unpack), as far as the scene alone tells. */
static void bl_scene(struct bl_data *d, int scene, const BYTE *image)
{
    unsigned does[3];
    int f, r, i, k;

    for (i = 0; i < 3; i++) {
        d->name[scene * 3 + i][0] = 0;
        d->id[scene][i] = image ? bl_word(image + EN_O_IDS + 2 * i) : 0xffff;
        does[i] = 0;
        if (d->id[scene][i] == 0xffff)
            continue;
        game_text(d->name[scene * 3 + i], image + EN_O_ENEMY + 0xb8 * i, BL_NAME_MAX + 1);
        if (!lstrcmpA(d->name[scene * 3 + i], "(no name)"))
            d->name[scene * 3 + i][0] = 0;
        does[i] = bl_scripts(image + EN_O_ENEMY_AI, 0x1000, 3, i);
    }
    for (f = 0; f < 4; f++) {
        struct bl_battle *b = &d->battle[scene * 4 + f];
        const BYTE *setup = image ? image + EN_O_SETUP + 0x14 * f : NULL;
        unsigned all = 0;

        b->state = b->why = b->marks = b->kind = b->names = 0;
        b->stage = b->next = 0xffff;
        b->name[0] = b->name[1] = b->name[2] = -1;
        b->count[0] = b->count[1] = b->count[2] = 0;
        if (!image) {
            b->state = BL_BROKEN;
            b->why = BL_WHY_SCENE;
            continue;
        }
        b->stage = bl_word(setup);
        b->next = bl_word(setup + 2);
        b->kind = setup[0x12];
        for (r = 0; r < 6; r++) {
            WORD id = bl_word(image + EN_O_ROWS + 0x60 * f + 0x10 * r);

            if (id == 0xffff)
                continue;
            if (b->state == BL_EMPTY)
                b->state = BL_GOOD;
            for (i = 0; i < 3 && d->id[scene][i] != id; i++)
                ;
            if (i == 3) {               /* (FUN_005d0690 would take a fourth record) */
                b->why = BL_WHY_ENEMY;
                continue;
            }
            all |= does[i];
            if (!d->name[scene * 3 + i][0])
                continue;
            for (k = 0; k < b->names && lstrcmpA(d->name[b->name[k]], d->name[scene * 3 + i]); k++)
                ;
            if (k == b->names)
                b->name[b->names++] = (short)(scene * 3 + i);
            b->count[k]++;
        }
        if (b->state == BL_EMPTY)
            continue;
        if (!b->why && b->stage > BL_STAGE_LAST)
            b->why = BL_WHY_STAGE;
        if (b->why)
            b->state = BL_BROKEN;
        all |= bl_scripts(image + EN_O_FORMATION_AI, 0x200, 4, f);
        if (all & BL_AI_OWN_END)
            b->marks |= BL_SPECIAL;
        if ((all & BL_AI_READS) && (all & BL_AI_WRITES))
            b->marks |= BL_SAVE;
        if (!(bl_word(setup + 0x10) & 4))
            b->marks |= BL_NO_RUN;
    }
}

static int bl_name_order(const char *a, const char *b)
{
    for (; *a && en_lower(*a) == en_lower(*b); a++, b++)
        ;
    return (int)(BYTE)en_lower(*a) - (int)(BYTE)en_lower(*b);
}

/* The name a by-enemy row stands under. */
static const char *bl_row_name(const struct bl_data *d, const struct bl_enemy_row *r)
{
    return r->name < 0 ? "(no name)" : d->name[r->name];
}

/* Once the scenes are in: each chain of next battles followed to its end, then the counts and the two lists. */
static void bl_lists(struct bl_data *d)
{
    int n, i, k, gap;

    for (n = 0; n < BL_BATTLES; n++) {
        struct bl_battle *b = &d->battle[n];

        b->marks &= (BYTE)~(BL_LOOPS | BL_CHAIN);
        if (b->why == BL_WHY_NEXT) {
            b->why = 0;
            b->state = BL_GOOD;
        }
    }
    d->good = d->empty = d->broken = d->by_numbers = d->by_enemies = 0;
    for (n = 0; n < BL_BATTLES; n++) {
        struct bl_battle *b = &d->battle[n];
        WORD next = b->next;

        if (b->state == BL_EMPTY || next == 0xffff)
            continue;
        b->marks |= BL_CHAIN;
        for (i = 0; next != 0xffff && i <= BL_BATTLES; i++) {
            if (next >= BL_BATTLES || d->battle[next].state == BL_EMPTY || (d->battle[next].why && d->battle[next].why != BL_WHY_NEXT))
                break;
            next = d->battle[next].next;
        }
        if (i > BL_BATTLES)
            b->marks |= BL_LOOPS;
        else if (next != 0xffff && !b->why)
            b->why = BL_WHY_NEXT;       /* (the state after the walk: the walks see each battle's own faults only) */
    }
    for (n = 0; n < BL_BATTLES; n++) {
        struct bl_battle *b = &d->battle[n];

        if (b->why)
            b->state = BL_BROKEN;
        if (b->state == BL_EMPTY) {
            d->empty++;
            continue;
        }
        if (b->state == BL_BROKEN)
            d->broken++;
        else
            d->good++;
        d->by_number[d->by_numbers++] = (WORD)n;
        for (k = 0; k < b->names || (k == 0 && b->state == BL_GOOD); k++) {
            d->by_enemy[d->by_enemies].battle = (WORD)n;
            d->by_enemy[d->by_enemies++].name = b->name[k];
        }
    }
    for (gap = 1; gap < d->by_enemies / 3; gap = gap * 3 + 1)
        ;
    for (; gap > 0; gap /= 3)
        for (i = gap; i < d->by_enemies; i++) {
            struct bl_enemy_row one = d->by_enemy[i];

            for (k = i; k >= gap; k -= gap) {
                int order = bl_name_order(bl_row_name(d, &d->by_enemy[k - gap]), bl_row_name(d, &one));

                if (order < 0 || (order == 0 && d->by_enemy[k - gap].battle <= one.battle))
                    break;
                d->by_enemy[k] = d->by_enemy[k - gap];
            }
            d->by_enemy[k] = one;
        }
}

/* The whole file: every scene as the loader would take it. */
static void bl_file(struct bl_data *d, const BYTE *bytes, DWORD size, const BYTE *blocks)
{
    int s;

    for (s = 0; s < BL_SCENES; s++) {
        int block = bl_block_of(blocks, s);

        bl_scene(d, s, ((DWORD)block + 1) * BL_BLOCK <= size && bl_unpack(bytes + (DWORD)block * BL_BLOCK, s - blocks[block], d->image) ? d->image : NULL);
    }
    bl_lists(d);
}

/* The battle after (step 1) or before (-1) `battle` by number that can be fought, round; battle < 0: the first, the last. -1: none. */
static int bl_neighbour(const struct bl_data *d, int battle, int step)
{
    int n, at = battle >= 0 && battle < BL_BATTLES ? battle : step > 0 ? BL_BATTLES - 1 : 0;

    for (n = 0; n < BL_BATTLES; n++) {
        at = (at + step + BL_BATTLES) % BL_BATTLES;
        if (d->battle[at].state == BL_GOOD)
            return at;
    }
    return -1;
}

/* A battle's enemies in words, `first` (a name, or -1) before the others. `out`: 3 x (BL_NAME_MAX + 5) and an end. */
static void bl_enemies(const struct bl_data *d, int battle, int first, char *out)
{
    const struct bl_battle *b = &d->battle[battle];
    int pass, k, n = 0;

    out[0] = 0;
    for (pass = 0; pass < 2; pass++)
        for (k = 0; k < b->names; k++) {
            if ((b->name[k] == first) != (pass == 0))
                continue;
            n += wsprintfA(out + n, b->count[k] > 1 ? "%s%s x%d" : "%s%s", n ? ", " : "", d->name[b->name[k]], b->count[k]);
        }
    if (!n)
        lstrcpyA(out, b->why == BL_WHY_SCENE ? "-" : "(no name)");
}

static const char *bl_mark_word(const struct bl_battle *b)
{
    return b->state == BL_BROKEN ? "broken" : b->marks & BL_LOOPS ? "loops" : b->marks & BL_SPECIAL ? "special" : b->marks & BL_SAVE ? "save"
         : b->marks & BL_CHAIN ? "chain" : b->marks & BL_NO_RUN ? "no run" : "";
}

static const char *bl_kind_word(int kind)
{
    return kind == 1 ? "first" : kind == 2 ? "back" : kind == 3 ? "side" : kind == 4 ? "pincer" : "-";
}

/* Why a battle is broken. `out`: 80. */
static void bl_why_text(const struct bl_battle *b, char *out)
{
    if (b->why == BL_WHY_NEXT)
        wsprintfA(out, "its next battle (%d), or one after it, is empty or broken", b->next);
    else if (b->why == BL_WHY_STAGE)
        wsprintfA(out, "it names stage %d, which there is not", b->stage);
    else
        lstrcpyA(out, b->why == BL_WHY_ENEMY ? "it places an enemy its scene does not have" : "its scene cannot be unpacked");
}

/* The marks in words, for the bottom line; 64 characters at most (short words when the long ones do not fit). */
static void bl_marks_text(const struct bl_battle *b, char *out)
{
    int terse, n;

    for (terse = 0; terse < 2; terse++) {
        n = 0;
        out[0] = 0;
#define BL_SAY(mark, text, brief) if (b->marks & (mark)) n += wsprintfA(out + n, "%s%s", n ? " " : "", terse ? brief : text)
        BL_SAY(BL_NO_RUN, "You cannot run away.", "No running.");
        if (b->marks & BL_LOOPS)
            n += wsprintfA(out + n, "%s%s", n ? " " : "", terse ? "Never ends by winning." : "Winning never ends it: the fight comes back.");
        else if (b->marks & BL_CHAIN)
            n += wsprintfA(out + n, terse ? "%sThen %d." : "%sA win goes on to battle %d.", n ? " " : "", b->next);
        BL_SAY(BL_SPECIAL, "It has rules of its own.", "Own rules.");
        BL_SAY(BL_SAVE, "It goes by the save's story bytes.", "Goes by the save.");
#undef BL_SAY
        if (n <= 64)
            return;
    }
}

/* Left and right: the list's place of the next (step 1) or last (-1) row whose first enemy shown is another; `at`: there is none. */
static int bl_other_enemy(const struct bl_data *d, int by_enemy, int at, int step)
{
    int count = by_enemy ? d->by_enemies : d->by_numbers, k;
    const char *here = NULL;

    for (k = at; k >= 0 && k < count; k += step) {
        struct bl_enemy_row r;
        const char *name;

        if (by_enemy) {
            r = d->by_enemy[k];
        } else {
            r.battle = d->by_number[k];
            r.name = d->battle[r.battle].name[0];
        }
        name = bl_row_name(d, &r);
        if (!here)
            here = name;
        else if (lstrcmpA(here, name))
            return k;
    }
    return at;
}
/* BATTLE LIST PURE END */

/* ---- the reader ---- */
static struct bl_data *bl;                  /* NULL until the game's list is first shown */
static BOOL bl_read, bl_failed;             /* the list is made; it could not be (tried again when the page is opened) */
static LONG bl_stale;                       /* the config files were read again since: read anew when the page is opened */
static LONG bl_check = -1;                  /* the page's battle the field has started and the loader has not brought yet */
static int bl_key_vanilla = -1;             /* battle_menu_vanilla: -1 not given (on) */

static BOOL battle_list_on(void)
{
    return bl_key_vanilla != 0;
}

/* The three routines are the exe's (or another module's in their place, called through its jump). */
static BOOL bl_routines(void)
{
    static const BYTE read_file[] = { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x08, 0x56, 0x57, 0x8b, 0x45, 0x08, 0x50 };
    static const BYTE folder[] = { 0x55, 0x8b, 0xec, 0x81, 0xec, 0xd0, 0x00, 0x00, 0x00, 0xc7, 0x85, 0x34, 0xff, 0xff, 0xff, 0x00 };
    static const BYTE release[] = { 0x55, 0x8b, 0xec, 0x81, 0xec, 0xe8, 0x00, 0x00, 0x00, 0x83, 0x7d, 0x08, 0x00, 0x0f, 0x84 };

    return form_routine_is(FN_BL_READ_FILE, read_file, sizeof read_file) && form_routine_is(FN_BL_FOLDER, folder, sizeof folder) &&
           form_routine_is(FN_BL_FREE, release, sizeof release);
}

/* To the battle folder; `old` [200]: where from. FALSE: the game stays where it is. */
static BOOL bl_folder_in(char *old)
{
    const char *root = *(const char *const *)ADDR_BL_ROOT;
    char path[MAX_PATH + 16];

    old[0] = 0;
    if (!root || IsBadReadPtr(root, 1) || !root[0] || lstrlenA(root) >= MAX_PATH)
        return FALSE;
    lstrcpyA(path, root);
    lstrcatA(path, "BATTLE");
    return ((int (__cdecl *)(const char *, char *))FN_BL_FOLDER)(path, old) != 0;
}

static void bl_folder_out(char *old)
{
    ((int (__cdecl *)(const char *, char *))FN_BL_FOLDER)(old, NULL);
}

/* Way B: the file opened here, with the wide call (the one 7th Heaven's file layer answers). `path`: MAX_PATH + 64. */
static BYTE *bl_own_open(DWORD *size, char *path)
{
    static const char *const tails[2] = { "data\\lang-en\\battle\\scene.bin", "data\\battle\\scene.bin" };
    WCHAR wide[MAX_PATH + 64];
    DWORD n = GetModuleFileNameA(NULL, path, MAX_PATH), got = 0;
    int t;

    while (n > 0 && path[n - 1] != '\\' && path[n - 1] != '/')
        n--;
    for (t = 0; t < 2; t++) {
        HANDLE file;
        BYTE *bytes = NULL;

        lstrcpyA(path + n, tails[t]);
        if (MultiByteToWideChar(CP_ACP, 0, path, -1, wide, MAX_PATH + 64) <= 0)
            continue;
        file = CreateFileW(wide, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, 0, NULL);
        if (file == INVALID_HANDLE_VALUE || !file)
            continue;
        *size = GetFileSize(file, NULL);
        if (*size != INVALID_FILE_SIZE && *size >= BL_BLOCK && *size <= 0x200000)
            bytes = VirtualAlloc(NULL, *size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (bytes && (!ReadFile(file, bytes, *size, &got, NULL) || got != *size)) {
            VirtualFree(bytes, 0, MEM_RELEASE);
            bytes = NULL;
        }
        CloseHandle(file);
        if (bytes)
            return bytes;
    }
    return NULL;
}

/* The list, made once. FALSE: it could not be (said in the log). */
static BOOL battle_list_ready(void)
{
    DWORD started, size = 0;
    char old[200], path[MAX_PATH + 64];
    const char *why = NULL;
    BYTE *bytes = NULL, *own = NULL;

    if (bl_read)
        return TRUE;
    if (bl_failed)
        return FALSE;
    started = GetTickCount();
    if (!bl)
        bl = VirtualAlloc(NULL, sizeof *bl, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!bl) {
        bl_failed = TRUE;
        log_line("battle menu: the game's battles are NOT listed: no memory for the list (%lu bytes)", (DWORD)sizeof *bl);
        return FALSE;
    }
    if (!bl_routines()) {
        why = "the game's file routines (00419210, 006900fc, 0065fb40) are not as the exe has them";
    } else if (!bl_folder_in(old)) {
        why = "the game did not go to its battle folder";
    } else {
        size = (DWORD)((int (__cdecl *)(const char *, int, int, BYTE **, void *))FN_BL_READ_FILE)("scene.bin", 0, 0, &bytes, NULL);
        bl_folder_out(old);
        if (!bytes)
            why = "the game's own open found no scene.bin";
        else if (size < BL_BLOCK || size > 0x200000 || IsBadReadPtr(bytes, size))
            why = "what the game's own open gave is no scene.bin";
    }
    if (!why) {
        bl_file(bl, bytes, size, (const BYTE *)ADDR_BL_BLOCKS);
    } else {
        log_line("battle menu: *** the game's scene.bin is not read the game's way: %s; opened by its path instead ***", why);
        own = bl_own_open(&size, path);
        if (own) {
            bl_file(bl, own, size, (const BYTE *)ADDR_BL_BLOCKS);
            VirtualFree(own, 0, MEM_RELEASE);
        }
    }
    if (bytes)
        ((void (__cdecl *)(void *, const char *, int))FN_BL_FREE)(bytes, "spellext battle list", 0);
    if (why && !own) {
        bl_failed = TRUE;
        log_line("battle menu: the game's battles are NOT listed: no scene.bin could be opened (data\\lang-en\\battle, data\\battle)");
        return FALSE;
    }
    bl_read = TRUE;
    InterlockedExchange(&bl_stale, 0);
    log_line("battle menu: the game's battles listed from scene.bin (%lu bytes, %s%s): %d to fight, %d broken (shown grey, refused), %d empty (left out); %d rows by enemy; %lu ms",
             size, why ? "opened by its path: " : "as the game's loader opens it", why ? path : "", bl->good, bl->broken, bl->empty, bl->by_enemies, GetTickCount() - started);
    return TRUE;
}

/* The page is opened: after Re-init, or when it failed, the file is read again at the next look at the list. */
static void battle_list_opened(void)
{
    bl_failed = FALSE;
    if (InterlockedExchange(&bl_stale, 0))
        bl_read = FALSE;
}

/* OK on a battle: its scene once more, by the call the loader itself makes (FFNx's own there looks for a file that replaces the
   block, named by the word 00cc0d8a). TRUE: something of the scene is another than listed; the lists are made again then. */
static BOOL bl_again(int battle)
{
    static const BYTE after[] = { 0x83, 0xc4, 0x14 };
    const BYTE *site = (const BYTE *)SITE_BL_BLOCK, *blocks = (const BYTE *)ADDR_BL_BLOCKS;
    WORD *asked = (WORD *)ADDR_FIELD_REQUEST_ARG, was = *asked;
    struct bl_battle before[4];
    char old[200], names[3][BL_NAME_MAX + 1];
    int scene = battle >> 2, block = bl_block_of(blocks, scene), i, changed = 0;
    WORD ids[3];
    BYTE *bytes = NULL;
    DWORD target = SITE_BL_BLOCK + 5 + *(const DWORD *)(site + 1);
    const char *why = NULL;

    if (!bl_routines() || site[0] != 0xe8 || !bytes_are(SITE_BL_BLOCK + 5, after, sizeof after)) {
        why = "the loader's read at 005d10d5, or a routine it uses, is not as the exe has it";
    } else if (IsBadReadPtr((const void *)target, 1)) {
        why = "the loader's read at 005d10d5 leads to no code";
    } else if (!bl_folder_in(old)) {
        why = "the game did not go to its battle folder";
    } else {
        int got;

        *asked = (WORD)battle;
        got = ((int (__cdecl *)(const char *, int, int, BYTE **, void *))target)("scene.bin", block * BL_BLOCK, BL_BLOCK, &bytes, NULL);
        *asked = was;
        bl_folder_out(old);
        if (!bytes || !got || IsBadReadPtr(bytes, BL_BLOCK))
            why = "its block could not be read";
    }
    if (why) {
        log_line("battle menu: battle %d: its scene is not looked at once more (%s): the list as it was read counts", battle, why);
        if (bytes)
            ((void (__cdecl *)(void *, const char *, int))FN_BL_FREE)(bytes, "spellext battle list", 0);
        return FALSE;
    }
    for (i = 0; i < 4; i++) {
        before[i] = bl->battle[scene * 4 + i];
        if (before[i].why == BL_WHY_NEXT) {     /* (of the chain, as the two marks: bl_scene asks the scene alone) */
            before[i].why = 0;
            before[i].state = BL_GOOD;
        }
        before[i].marks &= (BYTE)~(BL_LOOPS | BL_CHAIN);
    }
    copy_bytes((BYTE *)ids, (const BYTE *)bl->id[scene], sizeof ids);
    copy_bytes((BYTE *)names, (const BYTE *)bl->name[scene * 3], sizeof names);
    bl_scene(bl, scene, bl_unpack(bytes, scene - blocks[block], bl->image) ? bl->image : NULL);
    ((void (__cdecl *)(void *, const char *, int))FN_BL_FREE)(bytes, "spellext battle list", 0);
    for (i = 0; i < (int)sizeof before; i++)
        changed |= ((const BYTE *)before)[i] ^ ((const BYTE *)&bl->battle[scene * 4])[i];
    for (i = 0; i < 3; i++)
        changed |= (ids[i] ^ bl->id[scene][i]) | (lstrcmpA(names[i], bl->name[scene * 3 + i]) != 0);
    bl_lists(bl);
    if (changed)
        log_line("battle menu: battle %d: scene %d is another now than in the list (a file of the driver's direct folder, or a mod switched): its rows are made again",
                 battle, scene);
    return changed != 0;
}

/* The battle in words for the log: "the game's scene 81, formation 0: Guard Scorpion; You cannot run away." `out`: 256. */
static void battle_list_words(LONG battle, char *out)
{
    char enemies[3 * (BL_NAME_MAX + 6) + 2], marks[160];

    enemies[0] = marks[0] = 0;
    if (bl_read && battle >= 0 && battle < BL_BATTLES) {
        bl_enemies(bl, (int)battle, -1, enemies);
        bl_marks_text(&bl->battle[battle], marks);
    }
    wsprintfA(out, "the game's scene %ld, formation %ld: %s%s%s", battle >> 2, battle & 3, enemies, marks[0] ? "; " : "", marks);
}

/* From battle_number_hook: the page's battle is the game's own. */
static void battle_list_hand_over(LONG battle)
{
    InterlockedExchange(&bl_check, battle);
    log_line("battle menu: battle %ld is the game's own: nothing is built, [battle_map] and test_battle are not asked", battle);
}

/* load_scene_hook, last: the battle the loader has brought against the list. */
static void battle_list_loaded(DWORD number)
{
    const WORD *ids = (const WORD *)ADDR_SCENE_ENEMY_IDS;
    LONG asked = bl_check;
    WORD stage;
    char names[3][36];
    int i, wrong;

    if (asked < 0 || *(const DWORD *)ADDR_LOADER_STATE || *(const DWORD *)ADDR_LOADER_DONE != 1)
        return;
    InterlockedExchange(&bl_check, -1);
    if (!bl_read || asked >= BL_BATTLES)
        return;
    stage = *(const WORD *)ADDR_SCENE_SETUP;
    wrong = number != (DWORD)asked;
    if (!(*(const WORD *)ADDR_BATTLE_FIELD_FLAGS & 0x40))       /* (the Battle Square's flag: the loader itself writes stage 0x25, 005d1323) */
        wrong |= stage != bl->battle[asked].stage;
    for (i = 0; i < 3; i++)
        wrong |= ids[i] != bl->id[asked >> 2][i];
    if (!wrong) {
        log_line("battle menu: the battle that came is the one chosen (%ld: enemies %d %d %d, stage %u, as listed)", asked, (short)ids[0], (short)ids[1], (short)ids[2], stage);
        return;
    }
    for (i = 0; i < 3; i++) {
        lstrcpyA(names[i], "-");
        if (ids[i] != 0xffff)
            game_text(names[i], (const BYTE *)ADDR_SCENE_ENEMIES + i * 0xb8, 34);
    }
    log_line("*** battle menu: the battle that came is NOT the one chosen: battle %ld was listed with enemies %d %d %d, stage %u; battle %lu came with %d '%s', %d '%s', %d '%s', stage %u: the list and the game's loader read different files ***",
             asked, (short)bl->id[asked >> 2][0], (short)bl->id[asked >> 2][1], (short)bl->id[asked >> 2][2], bl->battle[asked].stage, number,
             (short)ids[0], names[0], (short)ids[1], names[1], (short)ids[2], names[2], stage);
}

/* ---- the save's story bytes and the linked fights' HP: copied at the hand-over, put back at the field's return ----
   AI instruction 95 (FUN_005d9799) writes bytes of the 0x500 at 00dc08dc, the ones the field scripts keep the story in: a test battle
   must not leave them changed. Not in the save: the five linked formations keep their enemies' HP for the next party. */
#define BL_BANK_BYTES           0x500        /* FORGET_BANK_BYTES */
#define BL_BANK_LINES           16
#define BL_LINKED_BYTES         0x68
static LONG bl_banks_due;
static BYTE bl_banks[BL_BANK_BYTES], bl_linked[BL_LINKED_BYTES];
static DWORD bl_linked_flags;

static void battle_banks_take(void)
{
    copy_bytes(bl_banks, (const BYTE *)ADDR_FORGET_BANKS, BL_BANK_BYTES);
    copy_bytes(bl_linked, (const BYTE *)ADDR_BL_LINKED, BL_LINKED_BYTES);
    bl_linked_flags = *(const DWORD *)ADDR_BL_LINKED_FLAGS;
    InterlockedExchange(&bl_banks_due, 1);
}

/* Offsets that stay as the battle left them: the game's counts of battles and escapes (18-1b), and the request the custom commands'
   learning reads. */
static BOOL bl_bank_stays(int offset)
{
    return (offset >= 0x18 && offset <= 0x1b) ||
           (command_learning.request >= 0 && (offset == command_learning.request || offset == command_learning.request + 1));
}

static void battle_banks_back(void)
{
    BYTE *banks = (BYTE *)ADDR_FORGET_BANKS;
    int i, n = 0, linked = 0;

    if (!InterlockedExchange(&bl_banks_due, 0))
        return;
    for (i = 0; i < BL_BANK_BYTES; i++) {
        if (banks[i] == bl_banks[i] || bl_bank_stays(i))
            continue;
        if (n++ < BL_BANK_LINES)
            log_line("battle menu:   save byte %03x (00dc08dc + it): %02x -> %02x, as before the battle", i, banks[i], bl_banks[i]);
        banks[i] = bl_banks[i];
    }
    if (n)
        log_line("battle menu: %d story byte(s) of the save the battle had changed are put back%s", n, n > BL_BANK_LINES ? " (the first 16 are named)" : "");
    for (i = 0; i < BL_LINKED_BYTES; i++) {
        linked |= ((BYTE *)ADDR_BL_LINKED)[i] ^ bl_linked[i];
        ((BYTE *)ADDR_BL_LINKED)[i] = bl_linked[i];
    }
    linked |= (int)((*(const DWORD *)ADDR_BL_LINKED_FLAGS ^ bl_linked_flags) & 4);
    *(DWORD *)ADDR_BL_LINKED_FLAGS = (*(const DWORD *)ADDR_BL_LINKED_FLAGS & ~4u) | (bl_linked_flags & 4u);
    if (linked)
        log_line("battle menu: the linked fights' record of their enemies' HP (00c06640) is put back");
}

static void battle_banks_drop(const char *why)
{
    if (InterlockedExchange(&bl_banks_due, 0))
        log_line("battle menu: the copy of the save's story bytes is dropped, not written (%s)", why);
}
