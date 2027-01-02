/* ==== WEAPON MODEL: BEGIN ==== model_file = NAME in a section of the weapon file: whoever wears the weapon shows the model file NAME of the
   mods' `battle` folders (1 to 8 letters, digits or _), not one of the sixteen the character's own model has. `model` keeps every meaning it has:
   the body of characters 1 and 7, the muzzle flash, number 15's fading, and the weapon that shows when the file cannot be used.
   How: the game loads a party model and the ONE weapon it wears together, 0042a41c -> 005e1ad2, and asks for the weapon as "STEM.Wnn", which
   archive_name_hook turns into the battle archive's letters. The two hooks are there already for the new characters. So:
     load_character_model_hook   slot 0-2: what the slot wears, by the save's record (lent numbers resolved); the file is read as the loader
                                 will read it and looked through (wmf_check); only then the name is noted, for this one load
     archive_name_hook           answers that one "STEM.Wnn" with NAME; every other question as before
   No place of the game's code is new. Every load of a party model comes this way (battle start, forms, the way back, another mod's exchange of
   members), so nothing has to be put back. A weapon without the key is never looked at beyond "has it a name".
   The file is checked because the loader checks nothing but the version: a missing file leaves an empty weapon (nothing in the hand), counts that are
   not the file's own are memory read past its end.
   The name has no texture of its own: a weapon is loaded with its wearer's body's textures (005e7334). */
#define MF_KERNEL               WEAPON_COUNT_ORIGINAL
#define MF_WEAPONS              (MF_KERNEL + NEW_WEAPON_COUNT + 6000)
#define MF_FILE_MOST            0x400000u    /* the largest weapon found is 103 KB */
#define MF_SAID_FAULT           1
#define MF_SAID_SHOWN           2
#define MF_SAID_PROP            4
#define FN_MF_LOAD_P            0x0069a028u  /* the game's .P reader; FFNx puts its own in its place (a jump) */
#define SITE_MF_OPEN            0x0069a062u  /* its call of the file open (open_file_hook while loose files are on) */
#define FN_MF_READ              0x00682601u  /* (bytes, buffer, file) */
#define FN_MF_SIZE              0x0068283bu  /* (file) */
#define FN_MF_CLOSE             0x00682091u  /* (file) */

static char wmf_names[MF_WEAPONS][MF_NAME_MOST + 1];     /* by weapon, upper case; "" none */
static BYTE wmf_said[MF_WEAPONS];                        /* MF_SAID_*: said since the file was read */
static int wmf_count;                                    /* how many have a name */
static int wmf_state;                                    /* 0 not asked for yet, 1 on, -1 cannot be */
static struct { const char *name; char part[24]; int asked; } wmf_due;   /* the load under way: NAME, for this "STEM.Wnn" */
static WORD wmf_shown[3];                                /* the weapon whose file each slot's model was loaded with, or 0 */

/* WEAPON MODEL PURE BEGIN  (no Win32 call, no address: tested natively) */
/* A weapon's place in the tables, or -1: 128-255, 320-383, 10000-15999. */
static int wmf_place(int id)
{
    if (id >= ITEM_ID_WEAPON_BASE && id < ITEM_ID_WEAPON_BASE + MF_KERNEL)
        return id - ITEM_ID_WEAPON_BASE;
    if (id >= NEW_WEAPON_FIRST_ITEM && id < NEW_WEAPON_FIRST_ITEM + NEW_WEAPON_COUNT)
        return id - NEW_WEAPON_FIRST_ITEM + MF_KERNEL;
    return id >= 10000 && id < 16000 ? id - 10000 + MF_KERNEL + NEW_WEAPON_COUNT : -1;
}

static DWORD wmf_dword(const BYTE *p)
{
    return (DWORD)p[0] | (DWORD)p[1] << 8 | (DWORD)p[2] << 16 | (DWORD)p[3] << 24;
}

/* A .P file's `size` bytes: NULL, or why it is not taken. Everything the loader and the drawing read by number is looked at: the counts against
   the length, each group's runs, each polygon's points, each state's blend and texture number. All 1290 weapon files at hand pass (the game's,
   NinoStyle's, this project's). Bytes after the last part are allowed: many tools leave some, and the loader does not read them. */
static const char *wmf_file_bad(const BYTE *d, DWORD size)
{
    /* the parts in the file's order: where the header has the count, and the bytes of one (the list counted at 0x14, which no file uses and the
       game and FFNx look for in different places, is not taken) */
    static const BYTE part[12][2] = { { 0x0c, 12 }, { 0x10, 12 }, { 0x18, 8 }, { 0x1c, 4 }, { 0x24, 4 }, { 0x20, 4 }, { 0x24, 24 }, { 0x28, 24 },
                                      { 0x2c, 3 }, { 0x30, 100 }, { 0x34, 56 }, { 0x38, 28 } };
    enum { AT_POINTS = 0, AT_POLYGONS = 6, AT_STATES = 9, AT_GROUPS = 10 };
    DWORD at[12], o = 0x80, n, i, k, g, points, normals, polygons, shown = 0;
    const BYTE *q, *r;

    if (size < 0x80)
        return "it is shorter than a model's header";
    if (wmf_dword(d) != 1 || wmf_dword(d + 0x14))
        return "it is not a model of this kind";
    for (i = 0; i < 12; i++) {
        n = wmf_dword(d + part[i][0]);
        if (n > (size - o) / part[i][1])
            return "it is cut off: shorter than its counts say";
        at[i] = o;
        o += n * part[i][1];
    }
    points = wmf_dword(d + 0x0c);
    normals = wmf_dword(d + 0x10);
    polygons = wmf_dword(d + 0x24);
    if (wmf_dword(d + 0x3c)) {           /* a normal's number for each point */
        if (points > (size - o) / 4)
            return "it is cut off: shorter than its counts say";
        for (i = 0; normals && i < points; i++)
            if (wmf_dword(d + o + 4 * i) >= normals)
                return "a point has a normal the file does not hold";
    }
    if (!points || !polygons || !wmf_dword(d + 0x34))
        return "there is nothing to draw in it";
    if (wmf_dword(d + 0x1c) != points)
        return "it has not one colour for each point";
    if (wmf_dword(d + 0x30) != wmf_dword(d + 0x34))
        return "it has not one drawing state for each group";
    for (i = 0; i < 3 * points; i++)
        if ((wmf_dword(d + at[AT_POINTS] + 4 * i) & 0x7fffffff) > 0x49742400)    /* 1,000,000.0; no number at all is above it too */
            return "a point lies beyond any battlefield";
    for (g = 0; g < wmf_dword(d + 0x34); g++) {
        DWORD first, count, first_point, group_points;

        q = d + at[AT_GROUPS] + 56 * g;
        first = wmf_dword(q + 4);
        count = wmf_dword(q + 8);
        first_point = wmf_dword(q + 12);
        group_points = wmf_dword(q + 16);
        if (first > polygons || count > polygons - first || first_point > points || group_points > points - first_point ||
            wmf_dword(q + 20) > wmf_dword(d + 0x20) || wmf_dword(q + 24) > wmf_dword(d + 0x20) - wmf_dword(q + 20))
            return "a group reaches past the file's points or polygons";
        if (wmf_dword(q + 48) && (wmf_dword(q + 44) > wmf_dword(d + 0x18) || group_points > wmf_dword(d + 0x18) - wmf_dword(q + 44)))
            return "a textured group reaches past the file's texture points";
        for (i = first; i < first + count; i++)
            for (r = d + at[AT_POLYGONS] + 24 * i + 2, k = 0; k < 3; k++) {
                if ((DWORD)(r[2 * k] | r[2 * k + 1] << 8) >= group_points)
                    return "a polygon has a point its group does not hold";
                if (normals && (DWORD)(r[2 * k + 6] | r[2 * k + 7] << 8) >= normals)
                    return "a polygon has a normal the file does not hold";
            }
        shown += count != 0;
        q = d + at[AT_STATES] + 100 * g;       /* its drawing state */
        if (wmf_dword(q + 0x44) > 4)
            return "a group has a blend mode the game does not know";
        if (wmf_dword(q + 0x14) || ((wmf_dword(q + 8) & 2) && wmf_dword(q + 0x10) > 9))
            return "a group has a texture number no battle model has";
    }
    return shown ? NULL : "there is nothing to draw in it";
}

/* The value of model_file: what is wrong with it, or NULL and the name in `out` ("" for none). */
static const char *wmf_value(const char *value, const char *end, char *out)
{
    static const char wrong[] = "model_file is the name of a file in a mod's battle folder: 1 to 8 letters, digits or _, without an extension; or none. The line is not read";
    char name[MF_NAME_MOST + 1];
    int i;

    if (value >= end || end - value > MF_NAME_MOST)
        return wrong;
    for (i = 0; value + i < end; i++) {
        char c = value[i] >= 'a' && value[i] <= 'z' ? (char)(value[i] - 32) : value[i];

        if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_'))
            return wrong;
        name[i] = c;
    }
    name[i] = 0;
    if (name[0] == 'N' && name[1] == 'O' && name[2] == 'N' && name[3] == 'E' && !name[4])
        name[0] = 0;
    for (i = 0; i <= MF_NAME_MOST; i++)
        out[i] = 0;
    for (i = 0; name[i]; i++)
        out[i] = name[i];
    return NULL;
}
/* WEAPON MODEL PURE END */

/* ---- The weapon file ---- */

static void wmf_clear(void)
{
    int i;

    for (i = 0; i < MF_WEAPONS; i++)
        wmf_names[i][0] = 0, wmf_said[i] = 0;
    wmf_count = 0;
}

/* A section is finished. */
static void wmf_take(int id, const char *name)
{
    int at = wmf_place(id);

    if (at < 0 || !name[0])
        return;
    lstrcpyA(wmf_names[at], name);
    wmf_count++;
}

/* ---- The two hooks ---- */

/* FFNx's .P reader stands in the place of the game's: it opens the file itself. */
static BOOL wmf_driver_reads(void)
{
    return *(const BYTE *)FN_MF_LOAD_P == 0xe9;
}

/* 0042a41c goes to load_character_model_hook, put in once, by whoever needs it first: the new characters, or a weapon's model_file. */
static BOOL party_model_call_ready(void)
{
    static int state;                   /* 0 not tried, 1 in, -1 not */

    if (!state)
        state = patch_call(SITE_LOAD_CHARACTER_MODEL, FN_LOAD_CHARACTER_MODEL, load_character_model_hook) ? 1 : -1;
    return state > 0;
}

/* The weapon file is read: with a name in it the two hooks, once. */
static void wmf_install(void)
{
    static const struct { DWORD at; BYTE bytes[6]; } routines[] = {
        { FN_MF_READ, { 0x55, 0x8b, 0xec, 0x81, 0xec, 0xd0 } }, { FN_MF_SIZE, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x08 } },
        { FN_MF_CLOSE, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x08 } }, { FN_OPEN_FILE, { 0x55, 0x8b, 0xec, 0x81, 0xec, 0xb0 } },
        { FN_MF_LOAD_P, { 0x55, 0x8b, 0xec, 0x81, 0xec, 0xd4 } }, { FN_FORM_CHDIR, { 0x55, 0x8b, 0xec, 0x51, 0x8b, 0x45 } },
        { FN_FORM_OLDDIR, { 0x55, 0x8b, 0xec, 0x8b, 0x45, 0x08 } }, { FN_FORM_NAME_CALLBACK, { 0x55, 0x8b, 0xec, 0x8b, 0x45, 0x0c } },
    };
    static const DWORD kind[5] = { 0, 1, 1, 2, FN_FORM_NAME_CALLBACK };
    const char *off = NULL;
    DWORD at = 0;
    int i;

    if (!wmf_count)
        return;
    if (!wmf_state) {
        for (i = 0; i < (int)(sizeof routines / sizeof routines[0]) && !at; i++)
            if (!form_routine_is(routines[i].at, routines[i].bytes, 6))
                at = routines[i].at;
        for (i = 0; i < 5 && !at; i++)
            if (((const DWORD *)ADDR_FORM_LOAD_KIND)[i] != kind[i])
                at = ADDR_FORM_LOAD_KIND + 4 * (DWORD)i;
        if (!at && !wmf_driver_reads() && *(const BYTE *)SITE_MF_OPEN != 0xe8)
            at = SITE_MF_OPEN;
        if (at)
            off = "is not as the game has it";
        else if (!archive_name_ready())
            at = SITE_ARCHIVE_NAME, off = "could not be followed (said above)";
        else if (!party_model_call_ready())
            at = SITE_LOAD_CHARACTER_MODEL, off = "could not be followed (said above)";
        wmf_state = off ? -1 : 1;
        if (off)
            log_line("weapon model files: NOT on: the code at %08lx %s: every weapon shows its normal model", at, off);
    }
    if (wmf_state > 0)
        log_line("weapon file: %d weapon(s) with a model file of their own (model_file)", wmf_count);
}

/* The weapon the member in a party slot wears, by its item ID, or 0. */
static int wmf_worn(int slot)
{
    BYTE id = ((const BYTE *)ADDR_PARTY)[slot];

    return id == 0xff ? 0 : lb_worn_number(0, ((const BYTE *)ADDR_SAVE_RECORDS + ((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE)[0x1c]);
}

/* The file of the load under way, opened and read as the .P reader opens and reads it: the party loader's file context (battle archive, name
   callback), between the loader's own chdir pair, by the driver's open where the driver has the reader, else by whatever the reader's call goes to. */
static const char *wmf_check(DWORD *size)
{
    DWORD context[4] = { 0, 1, 2, FN_FORM_NAME_CALLBACK }, open = FN_OPEN_FILE;
    BYTE olddir[0x100], *data = NULL;
    const char *fault = "not found";
    void *file;

    *size = 0;
    if (!wmf_driver_reads())
        open = SITE_MF_OPEN + 5 + *(const DWORD *)(SITE_MF_OPEN + 1);
    ((void (__cdecl *)(void *))FN_FORM_CHDIR)(olddir);
    file = ((void *(__cdecl *)(void *, const char *))open)(context, wmf_due.part);
    if (file) {
        *size = ((DWORD (__cdecl *)(void *))FN_MF_SIZE)(file);
        if (!*size)
            fault = "not used: it is empty";
        else if (*size > MF_FILE_MOST)
            fault = "not used: it is larger than 4 MB";
        else if (!(data = VirtualAlloc(NULL, *size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE)))
            fault = "not used: no memory to look at it";
        else if (!((int (__cdecl *)(DWORD, void *, void *))FN_MF_READ)(*size, data, file))
            fault = "not used: it could not be read";
        else
            fault = wmf_file_bad(data, *size);
        if (data)
            VirtualFree(data, 0, MEM_RELEASE);
        ((void (__cdecl *)(void *))FN_MF_CLOSE)(file);
    }
    ((void (__cdecl *)(void *))FN_FORM_OLDDIR)(olddir);
    return fault;
}

/* load_character_model_hook, before the load. Returns the weapon whose file this load will ask for, or 0. */
static int wmf_begin(int slot, const char *name)
{
    const char *fault;
    DWORD size;
    int id, at, n;

    wmf_due.name = NULL;
    if (slot < 0 || slot > 2)
        return 0;
    wmf_shown[slot] = 0;
    if (!wmf_count || wmf_state <= 0 || !name || (at = wmf_place(id = wmf_worn(slot))) < 0 || !wmf_names[at][0])
        return 0;
    n = *(const BYTE *)(ADDR_WEAPON_MODEL + (DWORD)slot * 0x440) & 0x0f;
    if (!state_weapon_part_name(wmf_due.part, name, n))
        return 0;
    wmf_due.name = wmf_names[at];
    fault = wmf_check(&size);
    wmf_due.asked = 0;
    if (fault) {
        wmf_due.name = NULL;
        if (!(wmf_said[at] & MF_SAID_FAULT))
            log_line("weapon %d: model_file %s %s%s: weapon model %d is shown", id, wmf_names[at],
                     fault[0] == 'n' && fault[1] == 'o' && fault[2] == 't' ? "" : "not used: ", fault, n);
        wmf_said[at] |= MF_SAID_FAULT;
        return 0;
    }
    return id;
}

/* ... and after it. */
static void wmf_end(int slot, int id)
{
    int at = wmf_place(id);

    if (at >= 0 && wmf_due.asked) {      /* (a model with no weapon, a beast's, never asks) */
        wmf_shown[slot] = (WORD)id;
        if (!(wmf_said[at] & MF_SAID_SHOWN))
            log_line("weapon %d: its model is the file %s", id, wmf_names[at]);
        wmf_said[at] |= MF_SAID_SHOWN;
    }
    wmf_due.name = NULL;
}

/* Is this the weapon of the load under way? */
static BOOL wmf_is_due(const char *name)
{
    return wmf_due.name && name && !lstrcmpiA(name, wmf_due.part);
}

/* archive_name_hook */
static BOOL wmf_letters(const char *name, char *out)
{
    if (!wmf_is_due(name))
        return FALSE;
    lstrcpyA(out, wmf_due.name);
    wmf_due.asked = 1;
    return TRUE;
}

/* `prop = weapon` (state_weapon_prop_name): the name of the file in the actor's hand, if the magic folder has its two copies, NAME.RSD and
   NAME.P; else FALSE, and the copy of the normal model is taken as ever. */
static BOOL wmf_prop_name(int actor, char *out)
{
    static const char *const ends[2] = { ".RSD", ".P" };
    char file[MF_NAME_MOST + 8], path[MAX_PATH + 200];
    int at = actor >= 0 && actor < 3 ? wmf_place(wmf_shown[actor]) : -1, i;

    if (at < 0 || !wmf_names[at][0])
        return FALSE;
    for (i = 0; i < 2; i++) {
        lstrcpyA(file, wmf_names[at]);
        lstrcatA(file, ends[i]);
        if (!supplied_in_direct_folder(3, file) && (wmf_driver_reads() || !find_loose_file(file, path))) {
            if (!(wmf_said[at] & MF_SAID_PROP))
                log_line("weapon %d: prop = weapon: no %s in a magic folder: the normal weapon model's copy is used", (int)wmf_shown[actor], file);
            wmf_said[at] |= MF_SAID_PROP;
            return FALSE;
        }
    }
    lstrcpyA(out, wmf_names[at]);
    return TRUE;
}
/* ==== WEAPON MODEL: END ==== */
