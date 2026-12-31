/* clean_missing.inc - "Clean missing entries" of the SpellExt menu (menu_view CLEAN_VIEW).

   A save goes on holding what a section of the config files once defined: materia 96-254 in the stock and on the
   characters, items and gear in the item list and in the box. This page lists those whose number NOTHING defines now,
   and takes the marked ones out of the MEMORY after a question. The disk changes when the player saves, not before.
   No byte of the game's code is written and nothing here runs unless the page is open.

   Nothing may be taken because a file failed. A number counts as missing only if
     - the table it belongs to is this DLL's in this run, and has nothing under the number;
     - its file was read whole at the last reading, with a section loaded and no line with a problem (config_health,
       set by the readers);
     - the file ON THE DISK, read again when the page opens and once more before anything is taken, has a section still
       and has none with this number;
     - for the items 105-127, which a kernel or a character's limit item may name too: the same for the limits and the
       character file, and the kernel has no name there.
   Anything else is counted as "not checked" and stays. A section that is only commented out, and every item 105-127
   (another mod's kernel may own it when that mod is on), is listed but starts unmarked.

   Left alone: worn gear (said: change it in Equip first), characters nothing defines, wide rows that are kept or
   carried unseen, the stolen materia (00dc07d4: the flashback's stash lies there too), learned commands and limits, and
   every number of the game itself.

   Before anything is taken, each piece gets a line in FF7_SpellExt_Saves\removed_entries.txt (the log is written afresh
   at every start of the game). Can that file not be written, nothing is taken. */
#define CLEAN_VIEW              13
#define CLEAN_ROWS              12           /* lines of the list on the page */
#define CLEAN_MOST              1024         /* numbers in the list; what is past them is said and stays */
#define CLEAN_LINE              232          /* bytes of one line of the record, at most */
#define CLEAN_RECORD_NAME       "removed_entries.txt"

enum { CLEAN_FINE, CLEAN_MISSING, CLEAN_COMMENTED, CLEAN_NOT_LOADED, CLEAN_UNSURE };    /* what a number is */
enum { CLEAN_TAKE, CLEAN_WORN };                                                        /* what a line is: can be marked; is worn, only said */

struct clean_row {
    short number;
    BYTE kind, materia, marked, commented;
    short stock, masters, worn, holder;     /* materia: in the stock, mastered ones, equipped, the first who has it; CLEAN_WORN: who wears it */
    int listed, boxed;                      /* pieces in the item list, pieces in the box */
};
static struct clean_row clean_rows[CLEAN_MOST], clean_before[CLEAN_MOST];
static int clean_count, clean_before_count, clean_past, clean_not_loaded;
static BYTE clean_sections[2][BOX_NUMBERS];     /* [materia] what the files on the disk say of a number: 1 a section, 2 one that is commented out */
#define CLEAN_COUNTED           4               /* (and this look's own mark: the number is counted in a note) */
static const char *clean_file_why[CONFIG_FILES];/* why a file is not to be judged by; NULL: it is */
static const char *clean_why[CONFIG_FILES];     /* by the kind's file: why its numbers are not checked, */
static int clean_unsure[CONFIG_FILES];          /* and how many numbers of this save that leaves open */
static char clean_notes[CONFIG_FILES + 2][80];
static int clean_note_count;
static int clean_cursor, clean_top, clean_ask, clean_yes;
static char clean_said[64];

static const char *const clean_file_names[CONFIG_FILES] = {
    CHARACTER_FILE_NAME, LIMITS_FILE_NAME, MATERIA_FILE_NAME, WEAPON_FILE_NAME, ARMOUR_FILE_NAME, ACCESSORY_FILE_NAME, ITEM_FILE_NAME,
};
static const char *const clean_kind_names[CONFIG_FILES] = { "Characters", "Limits", "Materia", "Weapons", "Armour", "Accessories", "Items" };

/* The number of `[n]`, or of `limit_item = n`, if that is all there is in [s, e) but for a comment after it; -1 otherwise. */
static int clean_header(char *s, char *e, BOOL limit)
{
    char *stop, *equals;
    DWORD n;

    for (stop = s; stop < e; stop++)
        if ((*stop == ';' || *stop == '#') && (stop == s || is_space(stop[-1])))
            break;
    trim(&s, &stop);
    if (limit) {
        for (equals = s; equals < stop && *equals != '='; equals++)
            ;
        e = equals;
        trim(&s, &e);
        if (equals == stop || !word_is(s, e, "limit_item"))
            return -1;
        s = equals + 1;
        trim(&s, &stop);
        return parse_number(&s, stop, &n) && s == stop && n < BOX_NUMBERS ? (int)n : -1;
    }
    if (s == stop || *s++ != '[')
        return -1;
    return parse_number(&s, stop, &n) && s + 1 == stop && *s == ']' && n < BOX_NUMBERS ? (int)n : -1;
}

/* A file as it is on the disk now: its sections into clean_sections. NULL, or why nothing is to be judged by it. */
static const char *clean_read(int f)
{
    BYTE *sections = clean_sections[f == CONFIG_MATERIA];
    char *text, *line, *end, *file_end;
    DWORD size = 0;
    int live = 0, n;

    if (!config_health[f].read)
        return "its file was not read";
    if (config_health[f].problems)
        return "its file has lines with problems";
    if (config_health[f].loaded <= 0)
        return "its file has no section";
    text = read_whole_file(clean_file_names[f], &size);
    if (!text)
        return "its file cannot be read now";
    file_end = text + size;
    for (line = text; line < file_end; line = end + 1) {
        char *s = line, *e;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        e = end;
        trim(&s, &e);
        if (s == e)
            continue;
        if (*s != ';' && *s != '#') {
            live += *s == '[';
            n = clean_header(s, e, f == CONFIG_LIMITS);
            if (n >= 0 && f != CONFIG_CHARACTERS)       /* (a character's number is not an item's) */
                sections[n] |= 1;
            continue;
        }
        while (s < e && (*s == ';' || *s == '#' || is_space(*s)))
            s++;
        n = clean_header(s, e, f == CONFIG_LIMITS);
        if (n < 0) {                        /* one word may stand before it, as in ";OFF [337]"; a number inside a sentence is none */
            while (s < e && !is_space(*s))
                s++;
            n = clean_header(s, e, f == CONFIG_LIMITS);
        }
        if (n >= 0 && f != CONFIG_CHARACTERS)
            sections[n] |= 2;
    }
    VirtualFree(text, 0, MEM_RELEASE);
    return live ? NULL : "its file is empty now";
}

/* The file whose sections define a number of the item list; -1: the game's own numbers, and those nothing ever has. */
static int clean_file_of(int number)
{
    if ((number >= NEW_ITEM_FIRST && number < NEW_ITEM_FIRST + NEW_ITEM_LOW_COUNT) || (number >= NEW_ITEM_HIGH_FIRST && number < NEW_ITEM_HIGH_FIRST + NEW_ITEM_HIGH_COUNT) ||
        wide_item_number(number))
        return CONFIG_ITEMS;
    if (number < NEW_WEAPON_FIRST_ITEM || (number > (int)WIDE_NARROW_MAX && gear_wide_kind(number) < 0))
        return -1;
    return CONFIG_WEAPONS + box_kind_of(number) - 1;
}

/* What a number is, and the file it belongs to; `why`: for CLEAN_UNSURE. */
static int clean_judge(int materia, int number, int *file, const char **why)
{
    int f = materia ? CONFIG_MATERIA : clean_file_of(number);
    BOOL low = !materia && number < ITEM_COUNT_ORIGINAL;

    *file = f;
    *why = NULL;
    if (f < 0 || (materia && (number < NEW_MATERIA_FIRST || number > MATERIA_COUNT_EXTENDED - 2)))
        return CLEAN_FINE;
    if (materia ? materia_base != materia_table
        : wide_item_number(number) ? !wide_items_ready() : gear_wide_kind(number) >= 0 ? !gear_wide_live
        : f == CONFIG_WEAPONS ? !weapon_table_live : f == CONFIG_ARMOUR ? !armour_table_live : f == CONFIG_ACCESSORIES ? !accessory_table_live : !low && !item_table_live) {
        *why = "not at work in this run";
        return CLEAN_UNSURE;
    }
    if (materia ? materia_base[number * MATERIA_RECORD_SIZE + MATERIA_TYPE] != 0xff : box_number_defined(number))
        return CLEAN_FINE;
    if (low) {
        const BYTE *name = ((const BYTE *(__cdecl *)(int, int, int))FN_TEXT_FETCH)(*(const BYTE *)(ADDR_TEXT_SECTION_BASE + TEXT_TYPE_ITEM) + TEXT_NAME_OFFSET, number, 0);

        if (!name || IsBadReadPtr(name, 1) || *name != 0xff)
            return CLEAN_FINE;              /* the kernel's own item (another mod's) */
        *why = clean_file_why[CONFIG_LIMITS] ? "the limits file is not in order" : clean_file_why[CONFIG_CHARACTERS] ? "the character file is not in order" : NULL;
    }
    if (clean_file_why[f])
        *why = clean_file_why[f];
    if (*why)
        return CLEAN_UNSURE;
    return clean_sections[materia][number] & 1 ? CLEAN_NOT_LOADED : clean_sections[materia][number] & 2 ? CLEAN_COMMENTED : CLEAN_MISSING;
}

static struct clean_row *clean_find(struct clean_row *rows, int count, int kind, int materia, int number)
{
    int i;

    for (i = 0; i < count; i++)
        if (rows[i].kind == kind && rows[i].materia == materia && rows[i].number == number)
            return &rows[i];
    return NULL;
}

/* The line of a number, made if it has none yet; NULL: it is not missing, or cannot be judged (counted, once a number). */
static struct clean_row *clean_line(int kind, int materia, int number)
{
    struct clean_row *r;
    const char *why;
    int f, what, i;

    if (number < 0 || number >= BOX_NUMBERS || (what = clean_judge(materia, number, &f, &why)) == CLEAN_FINE)
        return NULL;
    if (what == CLEAN_UNSURE || what == CLEAN_NOT_LOADED) {
        if (!(clean_sections[materia][number] & CLEAN_COUNTED)) {
            clean_sections[materia][number] |= CLEAN_COUNTED;
            if (what == CLEAN_NOT_LOADED)
                clean_not_loaded++;
            else if (!clean_unsure[f]++)
                clean_why[f] = why;
        }
        return NULL;
    }
    r = clean_find(clean_rows, clean_count, kind, materia, number);
    if (r)
        return r;
    if (clean_count == CLEAN_MOST) {
        clean_past++;
        return NULL;
    }
    r = &clean_rows[clean_count++];
    for (i = 0; i < (int)sizeof *r; i++)
        ((BYTE *)r)[i] = 0;
    r->kind = (BYTE)kind;
    r->materia = (BYTE)materia;
    r->number = (short)number;
    r->holder = -1;
    r->commented = what == CLEAN_COMMENTED;
    return r;
}

/* The look: the files, then everything this game holds. `keep`: the marks as they were, and what was not in the list is not
   marked. It only reads. */
static void clean_look(BOOL keep)
{
    const DWORD *stock = (const DWORD *)ADDR_MATERIA_STOCK;
    struct clean_row *r;
    int i, k, h, number, quantity;

    copy_bytes((BYTE *)clean_before, (const BYTE *)clean_rows, sizeof clean_rows);
    clean_before_count = keep ? clean_count : 0;
    clean_count = clean_past = clean_not_loaded = clean_note_count = 0;
    for (i = 0; i < BOX_NUMBERS; i++)
        clean_sections[0][i] = clean_sections[1][i] = 0;
    for (i = 0; i < CONFIG_FILES; i++) {
        clean_unsure[i] = 0;
        clean_why[i] = NULL;
        clean_file_why[i] = clean_read(i);
    }
    for (i = 0; i < MATERIA_STOCK_SLOTS; i++)
        if (stock[i] != 0xffffffff && (r = clean_line(CLEAN_TAKE, 1, (BYTE)stock[i])) != NULL)
            r->stock++, r->masters += (short)(stock[i] >> 8 == 0xffffff);
    for (h = 0; h < GEAR_HOLDERS; h++) {
        const BYTE *record = h == GEAR_HOLDER_STASH ? NULL : gear_holder_record(h);

        if (!record)
            continue;
        for (k = 0; k < 16; k++) {
            DWORD held = *(const DWORD *)(record + SAVE_RECORD_MATERIA + k * 4);

            if (held != 0xffffffff && (r = clean_line(CLEAN_TAKE, 1, (BYTE)held)) != NULL) {
                r->worn++, r->masters += (short)(held >> 8 == 0xffffff);
                if (r->holder < 0)
                    r->holder = (short)h;
            }
        }
        for (k = 0; k < 3 + (gear_gt_live != 0); k++) {     /* weapon, armour, accessory, and the second accessory of another mod */
            int kind = k > 2 ? 2 : k, worn = record[k > 2 ? GEAR_GT_ACC2 : SAVE_RECORD_WEAPON + k];

            if (worn == 0xff || worn < (kind ? NEW_ARMOUR_FIRST : NEW_WEAPON_FIRST) || gear_lent[kind][worn])
                continue;                   /* (a slot lent to a wide piece is not the number itself) */
            number = kind == 0 ? worn + ITEM_ID_WEAPON_BASE : kind == 1 ? worn - NEW_ARMOUR_FIRST + NEW_ARMOUR_FIRST_ITEM : worn - NEW_ACCESSORY_FIRST + NEW_ACCESSORY_FIRST_ITEM;
            if ((r = clean_line(CLEAN_WORN, 0, number)) != NULL && !r->worn++)
                r->holder = (short)h;
        }
    }
    for (i = 0; i < stock_rows(); i++)
        if (stock_row(i, &number, &quantity) && (r = clean_line(CLEAN_TAKE, 0, number)) != NULL)
            r->listed += quantity;
    for (number = 0; box_acts() && number < BOX_NUMBERS; number++)
        if (box_count[number] && (r = clean_line(CLEAN_TAKE, 0, number)) != NULL)
            r->boxed = box_count[number];
    for (i = 1; i < clean_count; i++) {     /* materia, items and gear, then what is worn; each by number */
        struct clean_row one;

        copy_bytes((BYTE *)&one, (const BYTE *)&clean_rows[i], sizeof one);
#define CLEAN_KEY(r)            (((r).kind << 17) + (!(r).materia << 16) + (r).number)
        for (k = i; k > 0 && CLEAN_KEY(clean_rows[k - 1]) > CLEAN_KEY(one); k--)
            copy_bytes((BYTE *)&clean_rows[k], (const BYTE *)&clean_rows[k - 1], sizeof one);
        copy_bytes((BYTE *)&clean_rows[k], (const BYTE *)&one, sizeof one);
    }
    for (i = 0; i < clean_count; i++) {
        const struct clean_row *was = clean_find(clean_before, clean_before_count, CLEAN_TAKE, clean_rows[i].materia, clean_rows[i].number);

        if (clean_rows[i].kind == CLEAN_TAKE)
            clean_rows[i].marked = keep ? was && was->marked : !clean_rows[i].commented && (clean_rows[i].materia || clean_rows[i].number >= ITEM_COUNT_ORIGINAL);
    }
    for (i = 0; i < CONFIG_FILES; i++)
        if (clean_unsure[i])
            wsprintfA(clean_notes[clean_note_count++], "%s: %d not checked: %s", clean_kind_names[i], clean_unsure[i], clean_why[i]);
    if (clean_not_loaded)
        wsprintfA(clean_notes[clean_note_count++], "%d in the files but not loaded: run Re-init, or see the log", clean_not_loaded);
    if (clean_past)
        lstrcpyA(clean_notes[clean_note_count++], "The list is full: take these out, then look again");
}

static int clean_marked(int *pieces)
{
    int i, n = 0;

    *pieces = 0;
    for (i = 0; i < clean_count; i++)
        if (clean_rows[i].marked) {
            n++;
            *pieces += clean_rows[i].stock + clean_rows[i].worn + clean_rows[i].listed + clean_rows[i].boxed;
        }
    return n;
}

static BOOL clean_takes(int materia, int number)
{
    const struct clean_row *r = clean_find(clean_rows, clean_count, CLEAN_TAKE, materia, number);

    return r && r->marked;
}

/* One line of the record, without its end: what was where, and the line of an .ini file that gives it again. */
static void clean_describe(char *out, const char *when, int materia, DWORD what, int quantity, const char *place)
{
    static const char *const kinds[4] = { "item", "weapon", "armour", "accessory" };
    char ap[16];

    if (materia) {
        if (what >> 8 == 0xffffff)
            lstrcpyA(ap, "master");
        else
            wsprintfA(ap, "%lu", what >> 8);
        wsprintfA(out, "%s materia %lu raw=%08lx AP=%s place=%s   back, once it has its section: give_materia = %lu:%s", when, what & 0xff, what, ap, place, what & 0xff, ap);
    } else if (what < NEW_WEAPON_FIRST_ITEM || wide_item_number((int)what)) {
        wsprintfA(out, "%s item %lu x%d place=%s   back, once it has its section: items_on_load = %lu:%d", when, what, quantity, place, what, quantity > 99 ? 99 : quantity ? quantity : 1);
    } else {
        wsprintfA(out, "%s %s %lu x%d place=%s   back: give_on_load = yes in its section (gives one)", when, kinds[box_kind_of((int)what)], what, quantity, place);
    }
}

/* Every marked thing where it lies, one after another. `text`: a line of the record for each, from there on; `take`: it is
   taken out. Neither: they are only counted. Returns how many; *worn = those a character had equipped. */
static int clean_walk(char *text, const char *when, BOOL take, int *worn)
{
    DWORD *stock = (DWORD *)ADDR_MATERIA_STOCK;
    char place[40], line[CLEAN_LINE];
    int i, k, h, number, quantity, n = 0, list_changed = 0;

#define CLEAN_EACH(materia, what, quantity) do { \
        n++; \
        if (text) { \
            clean_describe(line, when, materia, what, quantity, place); \
            log_line("clean missing: %s", line + 17);       /* (the log has a time of its own) */ \
            text += wsprintfA(text, "%s\r\n", line); \
        } } while (0)
    *worn = 0;
    for (i = 0; i < MATERIA_STOCK_SLOTS; i++) {
        if (stock[i] == 0xffffffff || !clean_takes(1, (BYTE)stock[i]))
            continue;
        wsprintfA(place, "stock/%d", i + 1);
        CLEAN_EACH(1, stock[i], 1);
        if (take)
            stock[i] = 0xffffffff;
    }
    for (h = 0; h < GEAR_HOLDERS; h++) {
        BYTE *record = h == GEAR_HOLDER_STASH ? NULL : gear_holder_record(h);

        for (k = 0; record && k < 16; k++) {
            DWORD *held = (DWORD *)(record + SAVE_RECORD_MATERIA + k * 4);

            if (*held == 0xffffffff || !clean_takes(1, (BYTE)*held))
                continue;
            wsprintfA(place, "character/%d/%s/%d", gear_worn_code(h), k < 8 ? "weapon" : "armour", (k & 7) + 1);
            CLEAN_EACH(1, *held, 1);
            ++*worn;
            if (take)
                *held = 0xffffffff;
        }
    }
    for (i = 0; i < stock_rows(); i++) {
        if (!stock_row(i, &number, &quantity) || !clean_takes(0, number))
            continue;
        wsprintfA(place, "items/%d", i + 1);
        CLEAN_EACH(0, (DWORD)number, quantity);
        if (take) {
            if (wide_live)
                wide_list[i] = WIDE_EMPTY;
            else
                ((WORD *)ADDR_STOCK)[i] = 0xffff;
            list_changed = 1;
        }
    }
    for (number = 0; box_acts() && number < BOX_NUMBERS; number++) {
        if (!box_count[number] || !clean_takes(0, number))
            continue;
        lstrcpyA(place, "box");
        CLEAN_EACH(0, (DWORD)number, box_count[number]);
        if (take)
            box_take(number, box_count[number]);
    }
#undef CLEAN_EACH
    if (list_changed) {
        if (wide_live) {
            wide_wrote("Clean missing entries", 0);
            wide_paint();
        }
        wide_watch("Clean missing entries", TRUE);      /* (the DLL's own change of many kinds, not a foreign one) */
    }
    return n;
}

/* The lines at the end of the record: whole and on the disk, or not at all. The companion folder, else the game's save folder. */
static BOOL clean_record(const char *text, DWORD size)
{
    char path[MAX_PATH + 96];
    int where;

    for (where = 0; where < SXC2_PLACES; where++) {
        HANDLE file;
        DWORD written = 0, before;

        sxc2_place_path(path, where);
        if (!where)
            CreateDirectoryA(path, NULL);       /* (a game never saved with the DLL has none) */
        lstrcatA(path, "\\" CLEAN_RECORD_NAME);
        file = CreateFileA(path, GENERIC_WRITE, FILE_SHARE_READ, NULL, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
        if (file != INVALID_HANDLE_VALUE) {
            before = SetFilePointer(file, 0, NULL, FILE_END);
            if (before != INVALID_SET_FILE_POINTER) {
                if (WriteFile(file, text, size, &written, NULL) && written == size && FlushFileBuffers(file)) {
                    CloseHandle(file);
                    log_line("clean missing: the lines above are in %.200s too", path);
                    return TRUE;
                }
                SetFilePointer(file, (LONG)before, NULL, FILE_BEGIN);       /* half a record says something untrue */
                SetEndOfFile(file);
            }
            CloseHandle(file);
        }
        log_line("clean missing: %.200s could not be written (error %lu)", path, GetLastError());
    }
    return FALSE;
}

/* "3 entries (5 pieces)" */
static const char *clean_amount(int entries, int pieces)
{
    static char text[40];

    wsprintfA(text, "%d %s (%d %s)", entries, entries == 1 ? "entry" : "entries", pieces, pieces == 1 ? "piece" : "pieces");
    return text;
}

/* "Yes": looked at once more, recorded, taken out. */
static void clean_take(void)
{
    char when[20], place[33], *text, *p;
    const BYTE *block = (const BYTE *)ADDR_SAVE_BLOCK;
    int entries, pieces, lines, worn, i;
    DWORD seconds = *(const DWORD *)(block + SLOT_PLAY_TIME);
    SYSTEMTIME now;

    wide_sync("Clean missing entries");
    clean_look(TRUE);
    entries = clean_marked(&pieces);
    lines = clean_walk(NULL, NULL, FALSE, &worn);
    if (!entries || !lines) {
        lstrcpyA(clean_said, "Nothing was taken out: nothing marked is missing now");
        return;
    }
    text = VirtualAlloc(NULL, (DWORD)(lines + 1) * CLEAN_LINE, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!text) {
        lstrcpyA(clean_said, "Nothing was taken out: no memory for the record");
        return;
    }
    GetLocalTime(&now);
    wsprintfA(when, "%04d-%02d-%02d %02d:%02d", now.wYear, now.wMonth, now.wDay, now.wHour, now.wMinute);
    for (i = 0; i < 32 && block[SLOT_PREVIEW_PLACE + i] != 0xff; i++)
        place[i] = block[SLOT_PREVIEW_PLACE + i] < 0x5f ? (char)(block[SLOT_PREVIEW_PLACE + i] + 0x20) : '?';
    place[i] = 0;
    log_line("clean missing: %d entries, %d pieces to be taken out of the game in memory (the save on the disk stays as it is until the player saves):", entries, pieces);
    p = text + wsprintfA(text, "%s ---- %d entries, %d pieces; play time %lu:%02lu:%02lu, gil %lu, last saved at: %s\r\n", when, entries, pieces,
                         seconds / 3600, seconds / 60 % 60, seconds % 60, *(const DWORD *)(block + SLOT_GIL), place);
    clean_walk(p, when, FALSE, &worn);
    if (!clean_record(text, (DWORD)lstrlenA(text))) {
        VirtualFree(text, 0, MEM_RELEASE);
        log_line("clean missing: the record could not be written: NOTHING was taken out");
        lstrcpyA(clean_said, "Nothing was taken out: no record could be written (see log)");
        return;
    }
    VirtualFree(text, 0, MEM_RELEASE);
    lines = clean_walk(NULL, NULL, TRUE, &worn);
    if (worn)
        party_changed();                    /* figures, command lists and links of the party again, as the PHS does it */
    log_line("clean missing: taken out: %d places emptied (%d of them on characters)", lines, worn);
    clean_look(TRUE);
    wsprintfA(clean_said, "Taken out: %s. Save to keep it.", clean_amount(entries, pieces));
}

static const char *menu_clean(void)
{
    clean_cursor = clean_top = clean_ask = clean_yes = 0;
    clean_said[0] = 0;
    clean_look(FALSE);
    log_line("clean missing: the page is opened: %d in the list, %d note(s)", clean_count, clean_note_count);
    menu_view = CLEAN_VIEW;
    return NULL;
}

/* A character's name as it is in its record. */
static const BYTE *clean_holder_name(int holder)
{
    static BYTE name[24];
    const BYTE *record = holder < 0 ? NULL : gear_holder_record(holder);
    int i;

    for (i = 0; record && i < 12 && record[RECORD_NAME + i] != 0xff; i++)
        name[i] = record[RECORD_NAME + i];
    name[i] = 0xff;
    if (!i && holder >= 0) {
        char number[20];

        wsprintfA(number, "character %d", gear_worn_code(holder));
        encode_text(name, number);
    }
    return name;
}

static void clean_draw_row(int y, const struct clean_row *r)
{
    static const char *const kinds[4] = { "Item", "Weapon", "Armour", "Accessory" };
    int colour = r->kind == CLEAN_TAKE && r->marked ? 7 : 0;

    screen_line(0x28, y, r->marked ? 6 : 0, r->kind == CLEAN_WORN ? "worn" : r->marked ? "Take out" : "leave");
    screen_line(0x88, y, colour, "%s %d", r->materia ? "Materia" : kinds[box_kind_of(r->number)], r->number);
    if (r->kind == CLEAN_WORN) {
        screen_line(0x120, y, 0, r->worn > 1 ? "%t +%d: change it in Equip first" : "%t: change it in Equip first", clean_holder_name(r->holder), r->worn - 1);
        return;
    }
    screen_line(0x120, y, colour, "x%d", r->stock + r->worn + r->listed + r->boxed);
    if (r->materia && r->worn)
        screen_line(0x150, y, colour, r->worn > 1 ? "%s%t +%d" : "%s%t", r->stock ? "stock, " : "on ", clean_holder_name(r->holder), r->worn - 1);
    else
        screen_line(0x150, y, colour, r->materia ? "stock" : !r->boxed ? "bag" : r->listed ? "bag, box" : "box");
    if (r->masters)
        screen_line(0x1c8, y, colour, r->commented ? "commented out, %d master" : "%d master", r->masters);
    else
        screen_line(0x1c8, y, colour, r->commented ? "commented out" : !r->materia && r->number < ITEM_COUNT_ORIGINAL ? "another mod's?" : "");
}

static void draw_clean_view(void)
{
    int row, y = 0x33 + 0x0c, pieces, entries = clean_marked(&pieces), lines = clean_count + clean_note_count;

    if (clean_ask) {
        screen_line(0x30, y + 2 * VIEW_ROW_PITCH, 7, "Take out %s?", clean_amount(entries, pieces));
        screen_line(0x30, y + 3 * VIEW_ROW_PITCH, 6, "If a mod or an option is off just now, answer No.");
        screen_line(0x30, y + 4 * VIEW_ROW_PITCH, 7, "The save on the disk stays as it is until you save.");
        screen_line(0x48, y + 6 * VIEW_ROW_PITCH, 7, "No");
        screen_line(0x48, y + 7 * VIEW_ROW_PITCH, 7, "Yes, take them out");
        lstrcpyA(spell_view_line, "OK: answer   Cancel: No");
        ((void (__cdecl *)(int, int, DWORD))FN_DRAW_CURSOR)(0x18, y + (6 + clean_yes) * VIEW_ROW_PITCH + 2, DEPTH_CURSOR);
        return;
    }
    if (!clean_count)
        screen_line(0x30, y, 7, clean_note_count ? "Nothing is missing in what could be checked" : "Nothing is missing");
    else
        screen_line(0x30, y, entries ? 7 : 0, "Take out the marked entries (%d)", entries);
    y += VIEW_ROW_PITCH;
    if (clean_count) {
        menu_text_ascii(0x88, y, "What", 5);
        menu_text_ascii(0x150, y, "Where", 5);
    }
    for (row = 0; row < CLEAN_ROWS && clean_top + row < lines; row++) {
        int k = clean_top + row;

        y += VIEW_ROW_PITCH;
        if (k < clean_count)
            clean_draw_row(y, &clean_rows[k]);
        else
            screen_line(0x28, y, 4, "%s", clean_notes[k - clean_count]);
    }
    if (clean_said[0]) {
        screen_line(0x30, 0x33 + 0x0c + (CLEAN_ROWS + 2) * VIEW_ROW_PITCH, 6, "%s", clean_said);
        lstrcpyA(spell_view_line, "To undo it, load without saving   Cancel: back");
        if (clean_said[0] == 'N')
            lstrcpyA(spell_view_line, "Cancel: back");
    } else if (!clean_count) {
        lstrcpyA(spell_view_line, "Cancel: back");
    } else {
        wsprintfA(spell_view_line, clean_cursor ? "OK: take or leave   Cancel: back   (%d of %d)" : "OK: go on   Down: the list   Cancel: back", clean_cursor, lines);
    }
    ((void (__cdecl *)(int, int, DWORD))FN_DRAW_CURSOR)(0x04, 0x33 + 0x0c + (clean_cursor ? clean_cursor - 1 - clean_top + 2 : 0) * VIEW_ROW_PITCH + 2, DEPTH_CURSOR);
}

static void clean_view_input(void)
{
    int before = clean_cursor, last = clean_count + clean_note_count, pieces;
    BOOL ok, cancel;

    if (clean_ask) {
        if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x1000, 1) || ((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x4000, 2)) {
            clean_yes = !clean_yes;
            ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
            return;
        }
        ok = ((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x20) != 0;
        cancel = !ok && ((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x40);
        if (!ok && !cancel)
            return;
        clean_ask = 0;
        ((void (__cdecl *)(int))FN_MENU_SOUND)(cancel || !clean_yes ? 4 : 1);
        if (cancel || !clean_yes) {
            lstrcpyA(clean_said, "Nothing was taken out");
            return;
        }
        clean_take();
        clean_cursor = clean_top = 0;
        return;
    }
    if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x1000, 1))
        clean_cursor--;
    else if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x4000, 2))
        clean_cursor++;
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(4))
        clean_cursor -= CLEAN_ROWS;
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(8))
        clean_cursor += CLEAN_ROWS;
    clean_cursor = clean_cursor < 0 ? 0 : clean_cursor > last ? last : clean_cursor;
    if (clean_cursor && clean_cursor - 1 < clean_top)
        clean_top = clean_cursor - 1;
    if (clean_cursor > clean_top + CLEAN_ROWS)
        clean_top = clean_cursor - CLEAN_ROWS;
    if (!clean_cursor)
        clean_top = 0;
    if (clean_cursor != before) {
        clean_said[0] = 0;
        ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
        return;
    }
    if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x20)) {
        struct clean_row *r = clean_cursor && clean_cursor <= clean_count ? &clean_rows[clean_cursor - 1] : NULL;

        clean_said[0] = 0;
        ok = r ? r->kind == CLEAN_TAKE : !clean_cursor && clean_marked(&pieces) > 0;
        ((void (__cdecl *)(int))FN_MENU_SOUND)(ok ? 1 : 3);
        if (ok && r)
            r->marked = !r->marked;
        else if (ok)
            clean_ask = 1, clean_yes = 0;
        else if (!clean_cursor && clean_count)
            lstrcpyA(clean_said, "Nothing is marked");
    } else if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x40)) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(4);
        menu_view = 0;
    }
}
