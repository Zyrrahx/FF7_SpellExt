/* world_map_own.inc - A WORLD MAP OF ONE'S OWN: the game's unused world map number 1 with a mod's own script, exits,
   names, encounters, music, darkness and no surface minimap (FF7_SpellExt_Worlds.ini).
   Included by spellext.c just before the save guard of the field capacity (fields_save_begin).

   Four calls of the game's world module are chained (patch_call_chained: whoever a call goes to already is called on):
     hook 1  0074dc3c -> 00766b9f   the first frame of a visit, after the map number was chosen: WHICH MAP
     hook 2  0074dc9c -> 0075e683   the same frame, after everything of the map was loaded: OUR FILES over the game's tables
     hook 3  0074e0fe -> 00767d68   every frame: the minimap (left out), and the shade
     hook 4  0076760b -> 00767641   the draw of a random battle: a number of the list becomes a SpellExt battle
   Hooks 1-3 go in together or not at all; hook 4 is judged alone. No byte FFNx replaced is touched.

   THE PLACE ON THE SURFACE. The save block has one place for "where the party stands on the world map" (slot 0) and one
   byte for the map it is on. Going down from a field, the surface's place is remembered here; it is what a missing file,
   and a save opened without this DLL, fall back to. A save made below holds the surface's place and map 0; the real
   place goes into the companion file (section WMAP), read back only from that save's own companion.
   Everything here is read from the code (0074db8c and what it calls); see the build paper of this feature. */

#define WO_FILE                 "FF7_SpellExt_Worlds.ini"
#define WO_SITE_MAP             0x0074dc3cu
#define WO_SITE_LOADED          0x0074dc9cu
#define WO_SITE_MINIMAP         0x0074e0feu
#define WO_SITE_BATTLE          0x0076760bu
#define WO_FN_STAGE             0x00766b9fu  /* int (void): the story stage */
#define WO_FN_QUIET             0x0075e683u  /* void (void): stops the world's sounds */
#define WO_FN_MINIMAP           0x00767d68u  /* void (short): the minimap */
#define WO_FN_BATTLE            0x00767641u  /* int (void): the random battle's number, bits 30 and 31 its kind; -1 none */
#define WO_ADDR_MODE            0x00cc1644u  /* DWORD: 0 from a field, 1 after a battle, 2 a loaded save */
#define WO_ADDR_K               0x00cc1648u  /* DWORD: the entry number a field gave */
#define WO_ADDR_MAP             0x00e045e8u  /* DWORD: 0 the surface, 1 (unused), 2 under water, 3 the snow field */
#define WO_ADDR_MODULE          0x00e045e4u  /* DWORD: the world module's own mode; 6 and 7 are not walking visits */
#define WO_ADDR_SLOT            0x00dc0c94u  /* 8 bytes: the party's place */
#define WO_ADDR_VIEW            0x00dc0cd4u  /* WORD: camera, and the minimap's mode in its two top bits */
#define WO_ADDR_VEHICLE         0x00dc0cd9u  /* BYTE */
#define WO_ADDR_SAVED_MAP       0x00dc0cdau  /* BYTE */
#define WO_ADDR_SUM             0x00dc0cdbu  /* BYTE: minus the sum of 00dc0c5c .. 00dc0cda (00766ecb) */
#define WO_ADDR_SUM_FROM        0x00dc0c5cu
#define WO_ADDR_SHIP_BITS       0x00dc095bu  /* BYTE: bit 4 = save bit 1020, the Highwind is there; bit 5 = 1021, aboard */
#define WO_ADDR_SCRIPT          0x00df5448u
#define WO_ADDR_EXITS           0x00e37d30u
#define WO_ADDR_NAMES           0x00e36120u
#define WO_ADDR_ENCOUNTERS      0x00de6b78u
#define WO_SCRIPT_BYTES         0x7000u
#define WO_EXITS_BYTES          0x600u
#define WO_NAMES_BYTES          0x1000u
#define WO_NAMES_LEAST          32
#define WO_ENCOUNTERS_BYTES     0x8a0u
#define WO_ADDR_MUSIC_ROW       0x00e2d608u  /* const BYTE *: the visit's row of track numbers */
#define WO_ADDR_SURFACE_ROW     0x0096d598u  /* 8 bytes: the surface's */
#define WO_ADDR_MUSIC_NAMES     0x009684c8u  /* const char *[99] */
#define WO_ADDR_DRAW            0x00de68fcu  /* the visit's drawing routine */
#define WO_FN_DRAW_SNOW         0x0074c589u  /* the game's own for the snow field: land and models, no sky */
#define WO_FN_DRAW_WATER        0x0074c3f0u  /* and under water (FFNx's own in its place has fog) */
#define WO_AT_DRAW_SNOW         0x0075a394u  /* mov [00de68fc], imm32 */
#define WO_AT_DRAW_WATER        0x0075a35cu
#define WO_AT_LEFT              0x0075552bu  /* mov eax, [imm32]: the picture's left edge (the game's 00e2c424, or FFNx's) */
#define WO_AT_WIDTH             0x007556bcu  /* and its width (the game's 00de68f8, or FFNx's) */
#define WO_ADDR_TOP             0x00e2c428u
#define WO_ADDR_HEIGHT          0x00de67e8u
#define WO_ADDR_WEATHER         0x00e2c3f8u  /* the snow field's weather object: drawn after land and models, before texts and fades; 0 on other maps */
#define WO_ADDR_MINIMAP_MODE    0x00e3a898u
#define WO_ADDR_MINIMAP_SAVED   0x00e3a8a0u
#define WO_FN_GAME              0x00676578u
#define WO_FN_DRAWING           0x0074c969u  /* int (void): is this frame drawn? */
#define WO_FN_SOURCE            0x006745e6u  /* void (int kind, void *source) */
#define WO_FN_BLEND             0x00674659u  /* void (int blend, void *source) */
#define WO_FN_OBJECT            0x006710acu  /* void *(int, int, void *source, void *texture, void *heap) */
#define WO_FN_QUADS             0x0066e272u  /* int (int quads, void *object): room for them in this frame */
#define WO_PAIRS                32
#define WO_BATTLES              32
#define WO_NAME_ROOM            64
#define WMAP_VERSION            1
#define WMAP_BYTES              16           /* map, vehicle, 1 if the save's bit 1021 is of our making, 0, the place (8), 0 x 4 */
#define WMAP_SECTION            (12 + WMAP_BYTES)
#define WSHP_VERSION            1
#define WSHP_SECTION            (12 + 8)     /* (world_ship.inc) the own ship's place */

#define WO_UNDER_MAX            4
struct world_own_pass { int floor, roof, enter, x[4], z[4]; };      /* (world_under.inc) one passage under a bridge */
struct world_own_config {
    int registered;                 /* [world_maps] has "1 = NAME" */
    char name[WO_NAME_ROOM];
    int pairs, battles;
    struct { char field[32]; DWORD id; BYTE k; } pair[WO_PAIRS];        /* field "": by number */
    struct { WORD from, to; } battle[WO_BATTLES];
    char script[WO_NAME_ROOM], exits[WO_NAME_ROOM], names[WO_NAME_ROOM], encounters[WO_NAME_ROOM], music[WO_NAME_ROOM];
    int music_number;
    int sky;                        /* 0 none, 1 the surface's */
    int darkness;                   /* 0 none, 1 our shade, 2 FFNx's fog */
    int strength;
    int minimap_hidden;
    int surface_k, surface_foot_k;
    char ship[9], ship_move[9], ship_script[WO_NAME_ROOM];      /* (world_ship.inc) */
    int ship_size;
    int ship_low;                   /* (world_ship.inc) how low the ship may fly, a world height; 500 = the game's own limit (off) */
    int under_n;                    /* (world_under.inc) the lines ship_under */
    struct world_own_pass under[WO_UNDER_MAX];
    char models_script[WO_NAME_ROOM];   /* (world_ship.inc) the script used when the ship and the extra model are there */
    struct { char name[9]; int size, moves; char move[8][9]; int far_draw; } extra;      /* (world_ship.inc) model_16 = NAME SIZE MOVEMENT [MOVEMENT...], model_16_far */
};
static struct world_own_config wo;
/* world_ship.inc, included after world_model.inc: a flying ship of the map's own */
static BYTE *wo_ship_script;
static int wo_ship_on;
static const char *world_ship_key(struct world_own_config *c, char *value, char *end);
static void world_ship_install(void);
static void world_ship_place_in(void);
static void world_ship_place_out(void);
static void world_ship_forget(void);
static void world_ship_save_begin(void);
static void world_ship_save_end(void);
static void world_ship_loaded(void);
static void world_ship_frame(void);
static const char *world_ship_low_key(struct world_own_config *c, char *value, char *end);
static void world_ship_low_install(void);
static const char *world_under_key(struct world_own_config *c, char *value, char *end);
static void world_under_install(void);
static BYTE *wo_models_script;
static int wo_models_on;
static const char *world_ship_model_key(struct world_own_config *c, char *value, char *end);
static const char *world_ship_model_far_key(struct world_own_config *c, char *value, char *end);
static BOOL world_own_live;         /* hooks 1-3 are in */
static BOOL world_own_battles_live; /* hook 4 is in */
static int wo_on;                   /* this visit is to our map (hook 1; hook 2 clears it for any other) */
static DWORD wo_next_stage, wo_next_quiet, wo_next_minimap, wo_next_battle;
static BYTE *wo_script, *wo_exits, *wo_names, *wo_encounters;
static DWORD wo_names_size;
static char wo_script_path[MAX_PATH + 160], wo_ini_path[MAX_PATH + 160];
static char wo_missing[MAX_PATH + 160];
static BYTE wo_music_row[8];
static const char *wo_music_was;    /* the name the table entry held, while ours is there */
static int wo_music_at;             /* and the entry; 0: none of ours */
static int wo_entries_said;
static void *wo_shade;              /* our object, made once */
static int wo_shade_no, wo_shade_now;       /* it could not be made; it is drawn in this visit */
static unsigned wo_minimap_mode;    /* the surface's, as the save's word had it at the entry */

static struct { int have; BYTE slot[8], vehicle; } wo_surface;                          /* where the party last stood on the surface */
static struct { int pending; BYTE slot[8], vehicle, map, sum, place[SAVE_PLACE_BYTES]; int place_too, ship_put; } wo_save;    /* the real place, while a save is made */
static struct { int have; BYTE slot[8], vehicle, ship_put; } wo_loaded;                           /* a loaded companion's WMAP section */

/* ---- files ---- */
static HANDLE world_own_open(const char *path)
{
    WCHAR wide[MAX_PATH + 200];
    HANDLE file;

    /* the wide call: the one 7th Heaven's file layer answers */
    if (MultiByteToWideChar(CP_ACP, 0, path, -1, wide, MAX_PATH + 200) <= 0)
        return INVALID_HANDLE_VALUE;
    file = CreateFileW(wide, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, 0, NULL);
    return file == NULL ? INVALID_HANDLE_VALUE : file;
}

static BOOL world_own_there(const char *path)
{
    HANDLE file = world_own_open(path);

    if (file == INVALID_HANDLE_VALUE)
        return FALSE;
    CloseHandle(file);
    return TRUE;
}

/* <the game's folder>\ and `rest` */
static void world_own_game_path(char *path, const char *rest)
{
    DWORD n = GetModuleFileNameA(NULL, path, MAX_PATH);

    if (n >= MAX_PATH)
        n = 0;
    while (n && path[n - 1] != '\\' && path[n - 1] != '/')
        n--;
    lstrcpyA(path + n, rest);
}

static BYTE *world_own_read(const char *path, DWORD *size)
{
    HANDLE file = world_own_open(path);
    BYTE *data = NULL;
    DWORD got = 0;

    if (file == INVALID_HANDLE_VALUE)
        return NULL;
    *size = GetFileSize(file, NULL);
    if (*size != INVALID_FILE_SIZE && *size < 0x100000)
        data = VirtualAlloc(NULL, *size + 1, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (data && (!ReadFile(file, data, *size, &got, NULL) || got != *size)) {
        VirtualFree(data, 0, MEM_RELEASE);
        data = NULL;
    }
    CloseHandle(file);
    return data;
}

/* A file of the map: <game>\direct\world\NAME, else <config folder>\world\NAME. `path` is where it was found, or the first place. */
static BYTE *world_own_map_file(const char *name, char *path, DWORD *size)
{
    char other[MAX_PATH + 160];
    BYTE *data;

    world_own_game_path(path, "direct\\world\\");
    lstrcatA(path, name);
    data = world_own_read(path, size);
    if (data)
        return data;
    lstrcpyA(other, config_dir);
    lstrcatA(other, "world\\");
    lstrcatA(other, name);
    data = world_own_read(other, size);
    if (data)
        lstrcpyA(path, other);
    return data;
}

/* ---- the ini file ---- */
static BOOL world_own_word(const char *start, const char *end, char *out, int room)
{
    int n = 0;

    while (start < end) {
        char c = *start++;

        if (n == room - 1 || !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || (c == '.' && n)))
            return FALSE;
        out[n++] = c;
    }
    out[n] = 0;
    return n > 0;
}

static BOOL world_own_number(char *start, char *end, DWORD low, DWORD high, int *out)
{
    DWORD value;

    if (!parse_number(&start, end, &value) || start != end || value < low || value > high)
        return FALSE;
    *out = (int)value;
    return TRUE;
}

/* entry numbers the game sends to another map or stage: 30, 31, 36-39, 42, 56 (0074dbc3 and on) */
static BOOL world_own_k_good(int k)
{
    return k >= 1 && k <= 59 && k != 30 && k != 31 && !(k >= 36 && k <= 39) && k != 42 && k != 56;
}

static const char *world_own_pairs(struct world_own_config *c, char *p, char *end)
{
    while (p < end) {
        char *stop = p, *colon, *name, *name_end, *digits;
        DWORD id;
        int k;

        while (stop < end && *stop != ',')
            stop++;
        for (colon = p; colon < stop && *colon != ':'; colon++)
            ;
        name = p, name_end = colon;
        trim(&name, &name_end);
        digits = colon + 1;
        if (colon < stop) {
            char *value_end = stop;

            trim(&digits, &value_end);
            if (!world_own_number(digits, value_end, 0, 255, &k))
                return "enter_from: a pair is FIELD:K, K a number";
        } else
            return "enter_from: a pair is FIELD:K";
        if (!world_own_k_good(k))
            return "enter_from: K must be 1 to 59, but not 30, 31, 36 to 39, 42 or 56 (the game gives those another map or stage)";
        if (c->pairs == WO_PAIRS)
            return "enter_from: more than 32 pairs";
        digits = name;
        c->pair[c->pairs].field[0] = 0;
        c->pair[c->pairs].id = 0;
        if (parse_number(&digits, name_end, &id) && digits == name_end)
            c->pair[c->pairs].id = id;
        else if (!world_own_word(name, name_end, c->pair[c->pairs].field, 32))
            return "enter_from: that is not a field's name";
        c->pair[c->pairs++].k = (BYTE)k;
        p = stop + 1;
    }
    return NULL;
}

static const char *world_own_key(struct world_own_config *c, char *key, char *key_end, char *value, char *end)
{
    static const struct { const char *key; int at; } files[] = {
        { "script", (int)(ULONG_PTR)&((struct world_own_config *)0)->script }, { "exits", (int)(ULONG_PTR)&((struct world_own_config *)0)->exits },
        { "names", (int)(ULONG_PTR)&((struct world_own_config *)0)->names }, { "encounters", (int)(ULONG_PTR)&((struct world_own_config *)0)->encounters },
        { "music", (int)(ULONG_PTR)&((struct world_own_config *)0)->music } };
    int i;

    for (i = 0; i < 5; i++)
        if (word_is(key, key_end, files[i].key))
            return world_own_word(value, end, (char *)c + files[i].at, WO_NAME_ROOM) ? NULL : "a plain file name is wanted (letters, digits, _ - .)";
    if (word_is(key, key_end, "ship"))
        return world_ship_key(c, value, end);
    if (word_is(key, key_end, "ship_script"))
        return world_own_word(value, end, c->ship_script, WO_NAME_ROOM) ? NULL : "a plain file name is wanted (letters, digits, _ - .)";
    if (word_is(key, key_end, "ship_size"))
        return world_own_number(value, end, 512, 4096, &c->ship_size) ? NULL : "ship_size is 512 to 4096 (the Highwind: 768); the game loads nothing smaller than 512";
    if (word_is(key, key_end, "ship_low"))
        return world_ship_low_key(c, value, end);
    if (word_is(key, key_end, "ship_under"))
        return world_under_key(c, value, end);
    if (word_is(key, key_end, "model_16"))
        return world_ship_model_key(c, value, end);
    if (word_is(key, key_end, "model_16_far"))
        return world_ship_model_far_key(c, value, end);
    if (word_is(key, key_end, "models_script"))
        return world_own_word(value, end, c->models_script, WO_NAME_ROOM) ? NULL : "a plain file name is wanted (letters, digits, _ - .)";
    if (word_is(key, key_end, "enter_from"))
        return world_own_pairs(c, value, end);
    if (word_is(key, key_end, "music_number"))
        return world_own_number(value, end, 1, 98, &i) && i != 13 ? (c->music_number = i, NULL) : "music_number is 1 to 98, not 13";
    if (word_is(key, key_end, "sky"))
        return word_is(value, end, "none") ? (c->sky = 0, NULL) : word_is(value, end, "overworld") ? (c->sky = 1, NULL) : "sky is none or overworld";
    if (word_is(key, key_end, "darkness"))
        return word_is(value, end, "none") ? (c->darkness = 0, NULL) : word_is(value, end, "shade") ? (c->darkness = 1, NULL) :
               word_is(value, end, "fog") ? (c->darkness = 2, NULL) : "darkness is shade, fog or none";
    if (word_is(key, key_end, "darkness_strength"))
        return world_own_number(value, end, 0, 100, &c->strength) ? NULL : "darkness_strength is 0 to 100";
    if (word_is(key, key_end, "minimap"))
        return word_is(value, end, "hidden") ? (c->minimap_hidden = 1, NULL) : word_is(value, end, "game") ? (c->minimap_hidden = 0, NULL) : "minimap is hidden or game";
    if (word_is(key, key_end, "surface_k"))
        return world_own_number(value, end, 1, 59, &i) && world_own_k_good(i) ? (c->surface_k = i, NULL) :
               "surface_k is 1 to 59, but not 30, 31, 36 to 39, 42 or 56 (the game gives those another map or stage)";
    if (word_is(key, key_end, "surface_foot_k"))
        return world_own_number(value, end, 1, 59, &i) && world_own_k_good(i) ? (c->surface_foot_k = i, NULL) :
               "surface_foot_k is 1 to 59, but not 30, 31, 36 to 39, 42 or 56 (the game gives those another map or stage)";
    if (key_end - key > 7 && word_is(key, key + 6, "battle") && is_space(key[6])) {
        int from, to;

        for (key += 7; key < key_end && is_space(*key); key++)
            ;
        if (!world_own_number(key, key_end, 1, 1023, &from) || !world_own_number(value, end, 1024, 16383, &to))
            return "battle N = M: N is 1 to 1023, M 1024 to 16383";
        if (c->battles == WO_BATTLES)
            return "more than 32 battle lines";
        c->battle[c->battles].from = (WORD)from;
        c->battle[c->battles++].to = (WORD)to;
        return NULL;
    }
    return "unknown key";
}

/* Reads the ini's text into `c`. `say`: the faults go to the log (the start-up; the reading at an entry is silent). */
static void world_own_parse(char *text, DWORD size, struct world_own_config *c, BOOL say)
{
    char *p = text, *all_end = text + size;
    int line = 0, in = 0, i, pass, said = 0;    /* in: 0 elsewhere, 1 [world_maps], 2 our map's section */

    for (i = 0; i < (int)sizeof *c; i++)
        ((BYTE *)c)[i] = 0;
    c->music_number = 15;
    c->darkness = 1;
    c->strength = 50;
    c->minimap_hidden = 1;
    c->surface_k = 45;
    c->surface_foot_k = 1;
    c->ship_size = 768;
    c->ship_low = 500;
    c->under_n = 0;
    for (pass = 0; pass < 2; pass++) {          /* the maps' names first: the sections may stand in any order */
        p = text, line = in = 0;
        if (size >= 3 && (BYTE)p[0] == 0xef && (BYTE)p[1] == 0xbb && (BYTE)p[2] == 0xbf)
            p += 3;
        while (p < all_end) {
            char *start = p, *end, *equals, *key_end, *value;
            const char *fault = NULL;

            while (p < all_end && *p != '\n')
                p++;
            for (end = start; end < p && *end != ';'; end++)
                ;
            p++, line++;
            trim(&start, &end);
            if (start == end)
                continue;
            if (*start == '[') {
                char *name = start + 1, *name_end = end - 1, one[WO_NAME_ROOM];

                in = 0;
                if (end[-1] != ']')
                    fault = "a section's line ends with ]";
                else if (trim(&name, &name_end), word_is(name, name_end, "world_maps"))
                    in = 1;
                else if (name_end - name > 10 && word_is(name, name + 9, "world_map") && is_space(name[9])) {
                    name += 10;
                    trim(&name, &name_end);
                    if (!world_own_word(name, name_end, one, WO_NAME_ROOM))
                        fault = "a map's name has letters, digits, _ and - only";
                    else if (c->registered && lstrcmpiA(one, c->name) == 0)
                        in = 2;
                } else
                    fault = "unknown section";
            } else {
                for (equals = start; equals < end && *equals != '='; equals++)
                    ;
                key_end = equals, value = equals < end ? equals + 1 : end;
                {
                    char *key = start, *stop = end;

                    trim(&key, &key_end);
                    trim(&value, &stop);
                    if (equals == end || value == stop)
                        fault = in ? "KEY = VALUE is wanted" : NULL;
                    else if (in == 1 && !pass) {
                        if (!world_own_number(key, key_end, 1, 1, &i))
                            fault = "only map number 1 can be given a map of one's own";
                        else if (!world_own_word(value, stop, c->name, WO_NAME_ROOM))
                            fault = "a map's name has letters, digits, _ and - only";
                        else
                            c->registered = 1;
                    } else if (in == 2 && pass)
                        fault = world_own_key(c, key, key_end, value, stop);
                }
            }
            if (fault && say && (pass || in == 1) && said++ < 20)
                log_line("world map: %s line %d: %s: the line is not used", WO_FILE, line, fault);
        }
    }
    if (c->sky && c->darkness) {
        if (say)
            log_line("world map: sky = overworld goes with darkness = none only (the surface's drawing shows neither the shade nor the fog): no darkness");
        c->darkness = 0;
    }
}

static char *world_own_ini(DWORD *size)
{
    BYTE *text;

    lstrcpyA(wo_ini_path, config_dir);
    lstrcatA(wo_ini_path, WO_FILE);
    text = world_own_read(wo_ini_path, size);
    if (text)
        return (char *)text;
    world_own_game_path(wo_ini_path, "direct\\spellext\\" WO_FILE);
    return (char *)world_own_read(wo_ini_path, size);
}

/* ---- the save block's world part ---- */
static BYTE world_own_sum(void)
{
    const BYTE *p = (const BYTE *)WO_ADDR_SUM_FROM;
    BYTE sum = 0;

    while (p < (const BYTE *)WO_ADDR_SUM)
        sum = (BYTE)(sum + *p++);
    return (BYTE)-sum;
}

static void world_own_put(const BYTE *slot, BYTE vehicle, BYTE map)
{
    copy_bytes((BYTE *)WO_ADDR_SLOT, slot, 8);
    *(BYTE *)WO_ADDR_VEHICLE = vehicle;
    *(BYTE *)WO_ADDR_SAVED_MAP = map;
    *(BYTE *)WO_ADDR_SUM = world_own_sum();
}

static BOOL world_own_none(const BYTE *slot)        /* the party has never stood on the surface */
{
    int i;

    for (i = 0; i < 8; i++)
        if (slot[i])
            return FALSE;
    return TRUE;
}

static void world_own_music_back(void)  /* the borrowed number plays the game's own track again */
{
    const char **names = (const char **)WO_ADDR_MUSIC_NAMES;

    if (wo_music_at && names[wo_music_at] == wo.music)
        names[wo_music_at] = wo_music_was;
    wo_music_at = 0;
}

static void world_own_forget(void)      /* another load, a new game */
{
    wo_surface.have = wo_loaded.have = 0;
    world_ship_forget();
    world_own_music_back();
}

/* Is every file of the map there? The first one missing is named in wo_missing. */
static BOOL world_own_files_there(void)
{
    static const char *const game_files[3] = { "data\\wm\\WM1.MAP", "data\\wm\\WM1.BOT", "mesh\\world\\wm1.gltf" };
    BOOL mesh = *(const DWORD *)(WO_AT_DRAW_SNOW + 6) != WO_FN_DRAW_SNOW;      /* FFNx draws the land from glTF files */
    int i;

    if (!wo_script) {
        lstrcpyA(wo_missing, wo.script[0] ? wo_script_path : "(no script key)");
        return FALSE;
    }
    for (i = 0; i < (mesh ? 3 : 2); i++) {
        world_own_game_path(wo_missing, game_files[i]);
        if (!world_own_there(wo_missing))
            return FALSE;
    }
    lstrcpyA(wo_missing, wo_script_path);
    return world_own_there(wo_missing);
}

static BOOL world_own_entered_from(DWORD field, DWORD k)
{
    int i;

    for (i = 0; i < wo.pairs; i++)
        if (wo.pair[i].k == k && (wo.pair[i].field[0] ? fields_same_name(fields_name_at(field), wo.pair[i].field) : wo.pair[i].id == field))
            return TRUE;
    return FALSE;
}

/* HOOK 1: the map number is chosen (00e045e8); nothing of the map is loaded yet. The caller reads map, mode and K again. */
static int __cdecl world_own_map_hook(void)
{
    int tier = ((int (__cdecl *)(void))wo_next_stage)();
    DWORD *map = (DWORD *)WO_ADDR_MAP, *mode = (DWORD *)WO_ADDR_MODE, *k = (DWORD *)WO_ADDR_K;
    BYTE saved = *(const BYTE *)WO_ADDR_SAVED_MAP;
    DWORD module = *(const DWORD *)WO_ADDR_MODULE, field = *(const WORD *)ADDR_FIELD_ID_PREVIOUS;
    BOOL want = *mode == 0 ? *map == 0 && module != 6 && module != 7 && world_own_entered_from(field, *k) : *map == 1;

    wo_on = 0;
    if (!world_own_live)
        return tier;                /* (not every hook could be written: this one only passes on) */
    if (!want) {
        /* up from below by an entry number: the save block still holds the place BELOW, and the surface's script gives a place of
           its own for some numbers only (45: only with the Highwind). So the last place on the surface goes back first */
        if (*mode == 0 && *map == 0 && saved == 1 && wo_surface.have && !world_own_none(wo_surface.slot))
            world_own_put(wo_surface.slot, wo_surface.vehicle, 0);
        wo_surface.have = 0;        /* on another map the save block's own place counts again */
        world_ship_place_out();     /* (world_ship.inc) and the Highwind's */
        return tier;
    }
    if (world_own_files_there()) {
        if (*mode == 0 && saved != 1) {
            /* (0) from the surface; the byte turns 1 when the game first saves its state below. (2, 3: the sea floor's or the
               snow field's place is no place on the surface: none is remembered) */
            wo_surface.have = saved == 0;
            copy_bytes(wo_surface.slot, (const BYTE *)WO_ADDR_SLOT, 8);
            wo_surface.vehicle = *(const BYTE *)WO_ADDR_VEHICLE;
        }
        world_ship_place_in();      /* (world_ship.inc) this map's ship has its own place */
        *map = 1;
        wo_on = 1;
        if (wo_entries_said++ < 40)
            log_line("world map: map 1 = %s (%s %lu, entry %lu); a place on the surface is %s", wo.name,
                     *mode == 0 ? "from field" : *mode == 1 ? "after a battle; last field" : "a loaded save; last field", field, *k,
                     wo_surface.have ? "remembered" : "not known");
        return tier;
    }
    {
        const char *how = "the last place on the surface";

        world_ship_place_out();
        if (saved == 1 && wo_surface.have)
            world_own_put(wo_surface.slot, wo_surface.vehicle, 0);
        if ((saved != 0 && !wo_surface.have) || world_own_none((const BYTE *)WO_ADDR_SLOT)) {
            BYTE *ship = (BYTE *)WO_ADDR_SHIP_BITS;

            *mode = 0;
            *k = (DWORD)wo.surface_foot_k;
            if (*ship & 0x10) {
                *ship |= 0x20;      /* the surface's script boards the ship only with both bits */
                *k = (DWORD)wo.surface_k;
            }
            how = "the surface's entry for that case";
        } else
            *mode = 2;
        *(BYTE *)WO_ADDR_SAVED_MAP = 0;
        *(BYTE *)WO_ADDR_SUM = world_own_sum();
        *map = 0;
        wo_surface.have = 0;
        if (wo_entries_said++ < 40)
            log_line("world map: *** %s is not there: map 1 (%s) is NOT entered; the party goes to %s (entry kind %lu, number %lu) ***", wo_missing, wo.name, how, *mode, *k);
    }
    return tier;
}

/* ---- the shade ---- */
static void world_own_shade_make(void)
{
    BYTE source[0x7c];
    BYTE *game;
    int i;

    if (wo_shade || wo_shade_no)
        return;
    /* as 0075a5d5 makes the game's fade (its fourth object): untextured quads, blended by the corners' own transparency */
    for (i = 0; i < (int)sizeof source; i++)
        source[i] = 0;
    game = ((BYTE *(__cdecl *)(void))WO_FN_GAME)();
    if (game) {
        ((void (__cdecl *)(int, void *))WO_FN_SOURCE)(4, source);
        *(DWORD *)(source + 0x44) = 1;
        *(DWORD *)(source + 0x48) = 5;
        *(DWORD *)(source + 0x4c) = 0;
        *(DWORD *)(source + 0x24) = 0x00e2d1d8u;
        ((void (__cdecl *)(int, void *))WO_FN_BLEND)(0, source);
        *(DWORD *)(source + 0x70) |= 0x4000u;
        wo_shade = ((void *(__cdecl *)(int, int, void *, void *, void *))WO_FN_OBJECT)(1, 8, source, NULL, *(void **)(game + 0x910));
    }
    if (!wo_shade) {
        wo_shade_no = 1;
        log_line("world map: *** the shade could not be made: no darkness ***");
    }
}

static void world_own_shade_draw(void)
{
    float left, top, width, height;
    int far_part = wo.strength * 3 / 2, near_part = wo.strength / 2, strip;
    float *corner;

    if (far_part > 95)
        far_part = 95;
    if (!((int (__cdecl *)(void))WO_FN_DRAWING)() || !((int (__cdecl *)(int, void *))WO_FN_QUADS)(3, wo_shade))
        return;
    corner = *(float **)((BYTE *)wo_shade + 0x70);
    if (!corner)
        return;
    left = (float)*(const int *)*(const DWORD *)(WO_AT_LEFT + 1);
    width = (float)*(const int *)*(const DWORD *)(WO_AT_WIDTH + 1);
    top = (float)*(const int *)WO_ADDR_TOP;
    height = (float)*(const int *)WO_ADDR_HEIGHT;
    for (strip = 0; strip < 3; strip++) {
        float from = top + height * (strip == 0 ? 0.0f : strip == 1 ? 0.35f : 0.6f), to = top + height * (strip == 0 ? 0.35f : strip == 1 ? 0.6f : 1.0f);
        DWORD dark = (DWORD)((strip == 2 ? near_part : far_part) * 255 / 100) << 24, dark_to = (DWORD)((strip == 0 ? far_part : near_part) * 255 / 100) << 24;
        int c;

        for (c = 0; c < 4; c++, corner += 8) {      /* left top, left bottom, right top, right bottom, as 0075551a */
            corner[0] = c & 2 ? left + width : left;
            corner[1] = c & 1 ? to : from;
            corner[2] = 0.0f;
            corner[3] = 1.0f;
            ((DWORD *)corner)[4] = c & 1 ? dark_to : dark;
            ((DWORD *)corner)[5] = 0xff000000u;
            corner[6] = corner[7] = 0.0f;
        }
    }
}

/* HOOK 2: the game has loaded everything of the visit's map; its script has not started, the save's words are not read,
   no music plays. */
static void __cdecl world_own_loaded_hook(void)
{
    static int no_track_said, fog_said;
    const char **names = (const char **)WO_ADDR_MUSIC_NAMES;
    int region, list;

    ((void (__cdecl *)(void))wo_next_quiet)();
    wo_shade_now = 0;
    wo_ship_on = 0;
    wo_models_on = 0;
    if (wo_shade && *(void **)WO_ADDR_WEATHER == wo_shade)
        *(void **)WO_ADDR_WEATHER = NULL;           /* never left for the snow field, which makes and frees its own there */
    world_own_music_back();
    if (*(const DWORD *)WO_ADDR_MAP != 1)
        wo_on = 0;
    if (!wo_on)
        return;
    world_ship_loaded();            /* (world_ship.inc) first: whether the ship's look is there chooses the script */
    copy_bytes((BYTE *)WO_ADDR_SCRIPT, wo_models_on ? wo_models_script : wo_ship_on ? wo_ship_script : wo_script, WO_SCRIPT_BYTES);
    if (wo_exits)
        copy_bytes((BYTE *)WO_ADDR_EXITS, wo_exits, WO_EXITS_BYTES);
    if (wo_names)
        copy_bytes((BYTE *)WO_ADDR_NAMES, wo_names, (int)wo_names_size);
    if (wo_encounters)
        copy_bytes((BYTE *)WO_ADDR_ENCOUNTERS, wo_encounters, WO_ENCOUNTERS_BYTES);
    else
        for (region = 0; region < 16; region++)
            for (list = 0; list < 4; list++)
                *(WORD *)(WO_ADDR_ENCOUNTERS + 0xa0 + (DWORD)region * 0x80 + (DWORD)list * 0x20) &= (WORD)~1;      /* bit 0: the list is on */
    if (wo.music[0]) {
        char path[MAX_PATH + 160];

        world_own_game_path(path, "music\\vgmstream\\");
        lstrcatA(path, wo.music);
        lstrcatA(path, ".ogg");
        if (world_own_there(path)) {
            copy_bytes(wo_music_row, (const BYTE *)WO_ADDR_SURFACE_ROW, 8);     /* battles, the ship and the rest as on the surface */
            wo_music_row[0] = (BYTE)wo.music_number;
            wo_music_at = wo.music_number;
            wo_music_was = names[wo_music_at];
            names[wo_music_at] = wo.music;
            *(const BYTE **)WO_ADDR_MUSIC_ROW = wo_music_row;
        } else if (!no_track_said++)
            log_line("world map: *** %s is not there: the game's own music row for map 1 stays ***", path);
    }
    wo_minimap_mode = *(const WORD *)WO_ADDR_VIEW >> 14;
    if (!wo.sky)
        *(DWORD *)WO_ADDR_DRAW = *(const DWORD *)(WO_AT_DRAW_SNOW + 6);
    if (wo.darkness == 2 && *(const DWORD *)(WO_AT_DRAW_WATER + 6) != WO_FN_DRAW_WATER)
        *(DWORD *)WO_ADDR_DRAW = *(const DWORD *)(WO_AT_DRAW_WATER + 6);
    else if (wo.darkness) {
        if (wo.darkness == 2 && !fog_said++)
            log_line("world map: darkness = fog, but the drawing under water is the game's own, without fog (no external world mesh in FFNx): the shade is used");
        {
            static struct world_own_config now;
            DWORD size;
            char *text = (char *)world_own_read(wo_ini_path, &size);    /* the strength again: a change in the file shows at the next entry */

            if (text) {
                world_own_parse(text, size, &now, FALSE);
                if (now.registered)
                    wo.strength = now.strength;
                VirtualFree(text, 0, MEM_RELEASE);
            }
        }
        world_own_shade_make();
        if (wo_shade) {
            *(void **)WO_ADDR_WEATHER = wo_shade;
            wo_shade_now = 1;
        }
    }
}

/* HOOK 3, every frame: the minimap is the surface's picture. Its mode is put back each frame, so that whatever the keys did
   to it, the state the game saves here still holds the surface's. */
static void __cdecl world_own_minimap_hook(short angle)
{
    if (wo_on)
        world_ship_frame();
    if (wo_on && wo_shade_now)
        world_own_shade_draw();
    if (wo_on && wo.minimap_hidden) {
        *(DWORD *)WO_ADDR_MINIMAP_MODE = wo_minimap_mode;
        *(DWORD *)WO_ADDR_MINIMAP_SAVED = wo_minimap_mode;
        return;
    }
    ((void (__cdecl *)(short))wo_next_minimap)(angle);
}

/* HOOK 4: a number of our map's list becomes a SpellExt battle; its two top bits (ambush, special meeting) stay. */
static int __cdecl world_own_battle_hook(void)
{
    int battle = ((int (__cdecl *)(void))wo_next_battle)(), i;
    static int said;

    if (!wo_on || battle == -1 || !enemies_live)
        return battle;
    for (i = 0; i < wo.battles; i++)
        if (((DWORD)battle & 0x3fffffffu) == wo.battle[i].from) {
            if (said++ < 40)
                log_line("world map: random battle %u of the list is SpellExt battle %u", wo.battle[i].from, wo.battle[i].to);
            return (int)(((DWORD)battle & 0xc0000000u) | wo.battle[i].to);
        }
    return battle;
}

/* ---- saves ---- */

/* The entry number for a save without a place on the surface. As hook 1 does it: if the Highwind is anywhere, the party goes
   aboard; the surface's script asks for both bits, so 1021 is lent to the save (world_own_save_end takes it back). */
static WORD world_own_save_number(void)
{
    BYTE *ship = (BYTE *)WO_ADDR_SHIP_BITS;

    if (!(*ship & 0x10))
        return (WORD)wo.surface_foot_k;
    if (!(*ship & 0x20)) {
        *ship |= 0x20;
        wo_save.ship_put = 1;
    }
    return (WORD)wo.surface_k;
}

static void world_own_save_ship_back(void)
{
    if (wo_save.ship_put)
        *(BYTE *)WO_ADDR_SHIP_BITS &= (BYTE)~0x20;
    wo_save.ship_put = 0;
}

/* AT A SAVE, first of all: on our map or in a field below it, the save block gets the party's place on the surface. */
static void world_own_save_begin(void)
{
    BYTE *place = (BYTE *)ADDR_SAVE_PLACE;
    int i;

    world_ship_save_begin();        /* (world_ship.inc) the Highwind's place back into the block, whatever map it is */
    wo_save.pending = 0;
    if (!world_own_live || *(const BYTE *)WO_ADDR_SAVED_MAP != 1)
        return;
    if (!wo_surface.have) {
        /* no place on the surface is known (the party came from the sea floor or the snow field): as if it never stood there */
        for (i = 0; i < 8; i++)
            wo_surface.slot[i] = 0;
        wo_surface.vehicle = 0;
        wo_surface.have = 1;
    }
    copy_bytes(wo_save.slot, (const BYTE *)WO_ADDR_SLOT, 8);
    wo_save.vehicle = *(const BYTE *)WO_ADDR_VEHICLE;
    wo_save.map = 1;
    wo_save.sum = *(const BYTE *)WO_ADDR_SUM;
    for (i = 0; i < SAVE_PLACE_BYTES; i++)
        wo_save.place[i] = place[i];
    wo_save.place_too = wo_save.ship_put = 0;
    world_own_put(wo_surface.slot, wo_surface.vehicle, 0);
    wo_save.pending = 1;
    if (world_own_none(wo_surface.slot) && *(const WORD *)(place + SAVE_PLACE_MODE) == 3) {
        /* no place on the surface: the save enters it as from a field, by number */
        *(WORD *)place = 0;
        *(WORD *)(place + SAVE_PLACE_ID) = world_own_save_number();
        wo_save.place_too = 1;
    }
    log_line("world map: a save below the surface: the save itself %s; the real place goes into the companion file (section WMAP)",
             world_own_none(wo_surface.slot) ? "enters the surface by number (no place there is known)" : "holds the last place on the surface");
}

/* For fields_save_begin: a save in a registered field below our map continues on the surface, not at fields_fallback. */
static BOOL world_own_save_place(BYTE *place)
{
    int i;

    if (!wo_save.pending)
        return FALSE;
    for (i = 0; i < SAVE_PLACE_BYTES; i++)
        place[i] = 0;
    *(WORD *)place = world_own_none(wo_surface.slot) ? 0 : 2;       /* 2: a loaded save; 0: by number, for want of a place */
    *(WORD *)(place + SAVE_PLACE_MODE) = 3;
    *(WORD *)(place + SAVE_PLACE_ID) = *(WORD *)place ? (WORD)wo.surface_k : world_own_save_number();
    return TRUE;
}

/* ON EVERY WAY OUT of save_write_hook, after fields_save_end: the game's memory as it was. */
static void world_own_save_end(void)
{
    BYTE *place = (BYTE *)ADDR_SAVE_PLACE;
    int i;

    if (!wo_save.pending) {
        world_ship_save_end();
        return;
    }
    wo_save.pending = 0;
    world_own_put(wo_save.slot, wo_save.vehicle, wo_save.map);
    *(BYTE *)WO_ADDR_SUM = wo_save.sum;
    world_own_save_ship_back();
    if (wo_save.place_too)
        for (i = 0; i < SAVE_PLACE_BYTES; i++)
            place[i] = wo_save.place[i];
    world_ship_save_end();          /* last: its place, and the block's checksum with it */
}

/* When no companion file will be written after all. */
static void world_own_save_alone(void)
{
    if (!wo_save.pending)
        return;
    if (*(const WORD *)((const BYTE *)ADDR_SAVE_PLACE + SAVE_PLACE_MODE) != 3)
        world_own_save_ship_back();     /* (fields_save_end put the field's own place back) the save does not enter the surface by number */
    log_line("world map: *** no companion file is written for this save (see the save lines above): it knows the surface ALONE, not the place below ***");
}

/* For the companion file being built: the WMAP section's length (0: none), and the section written at `p`. */
static DWORD world_own_section_bytes(void)
{
    return wo_save.pending ? WMAP_SECTION : 0;
}

static BYTE *world_own_section_write(BYTE *p)
{
    int i;

    for (i = 0; i < WMAP_SECTION; i++)
        p[i] = 0;
    p[0] = 'W', p[1] = 'M', p[2] = 'A', p[3] = 'P';     /* flags 0: this build's own */
    p[6] = WMAP_VERSION;
    p[8] = WMAP_BYTES;
    p[12] = wo_save.map;
    p[13] = wo_save.vehicle;
    p[14] = (BYTE)wo_save.ship_put;
    copy_bytes(p + 16, wo_save.slot, 8);
    return p + WMAP_SECTION;
}

/* From sxc3_take_sections: TRUE if it is a WMAP section (taken here, NEVER carried forward). `own`: as fields_fldx_met. */
static BOOL world_own_section_met(const BYTE *head, BOOL own)
{
    if (head[0] != 'W' || head[1] != 'M' || head[2] != 'A' || head[3] != 'P')
        return FALSE;
    wo_loaded.have = 0;
    if (!own || (head[4] & 1) || head[5] || head[6] != WMAP_VERSION || head[7] || head[8] != WMAP_BYTES || head[9] || head[10] || head[11] || head[12] != 1) {
        log_line("world map: the companion's WMAP section is not this save's own, or of another build (%s, flags %u, version %u): not read, not carried; the save continues where it says",
                 own ? "its own file" : "a file found by the fallback search", head[4], head[6]);
        return TRUE;
    }
    wo_loaded.vehicle = head[13];
    wo_loaded.ship_put = head[14];
    copy_bytes(wo_loaded.slot, head + 16, 8);
    wo_loaded.have = 1;
    return TRUE;
}

/* From load_accepted_hook, after fields_after_load and before the Load menu closes. */
static void world_own_after_load(void)
{
    BYTE *place = (BYTE *)ADDR_SAVE_PLACE;

    if (!wo_loaded.have)
        return;
    wo_loaded.have = 0;
    if (!world_own_live) {
        log_line("world map: this save was made below the surface; no map of one's own is at work in this run: it continues on the surface");
        return;
    }
    if (*(const BYTE *)WO_ADDR_SAVED_MAP != 0) {
        log_line("world map: the companion's WMAP section does not match this save (its map byte is %u, not 0): not read", *(const BYTE *)WO_ADDR_SAVED_MAP);
        return;
    }
    if (!world_own_files_there()) {
        log_line("world map: *** this save was made below the surface, but %s is not there: it continues on the surface ***", wo_missing);
        return;
    }
    copy_bytes(wo_surface.slot, (const BYTE *)WO_ADDR_SLOT, 8);
    wo_surface.vehicle = *(const BYTE *)WO_ADDR_VEHICLE;
    wo_surface.have = 1;
    world_own_put(wo_loaded.slot, wo_loaded.vehicle, 1);
    if (wo_loaded.ship_put)
        *(BYTE *)WO_ADDR_SHIP_BITS &= (BYTE)~0x20;      /* lent to the save only */
    if (*(const WORD *)(place + SAVE_PLACE_MODE) == 3)
        *(WORD *)place = 2;         /* on the map itself: a loaded save, whatever the save's own way back was */
    log_line("world map: this save was made below the surface: its place there is put back from the companion file");
}

/* ---- the start ---- */
static BOOL world_own_names_good(const BYTE *data, DWORD size)
{
    DWORD count, i, at;

    if (size < 2 || size > WO_NAMES_BYTES)
        return FALSE;
    count = *(const WORD *)data;
    if (count < WO_NAMES_LEAST || 2 + count * 2 > size)
        return FALSE;
    for (i = 0; i < count; i++) {
        for (at = *(const WORD *)(data + 2 + i * 2); at < size && data[at] != 0xff; at++)
            ;
        if (at >= size || *(const WORD *)(data + 2 + i * 2) < 2 + count * 2)
            return FALSE;
    }
    return TRUE;
}

/* A game routine we call: its own first bytes, or a jump another DLL put there (it then answers for it). */
static BOOL world_own_routine(DWORD at)
{
    static const BYTE frame[3] = { 0x55, 0x8b, 0xec };

    return *(const BYTE *)at == 0xe9 || bytes_are(at, frame, 3);
}

/* The call at `site` with the bytes around it; its target may be another's. */
static BOOL world_own_site(DWORD site, const BYTE *before, int before_count, const BYTE *after, int after_count)
{
    if (*(const BYTE *)site == 0xe8 && bytes_are(site - (DWORD)before_count, before, before_count) && bytes_are(site + 5, after, after_count))
        return TRUE;
    log_line("world map: REFUSED: the bytes at %08lx are not the game's call", site);
    return FALSE;
}

/* Once, at the kernel load (after fields_start: the driver has started, the ini folder is known). */
static void world_own_install(void)
{
    static const BYTE map_before[8] = { 0x8b, 0x45, 0xe0, 0xa3, 0xe8, 0x45, 0xe0, 0x00 }, map_after[3] = { 0x89, 0x45, 0xf8 };
    static const BYTE loaded_before[3] = { 0x83, 0xc4, 0x04 }, loaded_after[4] = { 0x83, 0x7d, 0xf8, 0x03 };
    static const BYTE minimap_before[1] = { 0x50 }, minimap_after[3] = { 0x83, 0xc4, 0x04 }, battle_after[3] = { 0x89, 0x45, 0xe8 };
    static const BYTE draw[6] = { 0xc7, 0x05, 0xfc, 0x68, 0xde, 0x00 }, load[1] = { 0xa1 };
    static const DWORD routines[6] = { WO_FN_GAME, WO_FN_DRAWING, WO_FN_SOURCE, WO_FN_BLEND, WO_FN_OBJECT, WO_FN_QUADS };
    static int done;
    char path[MAX_PATH + 160];
    char *text;
    DWORD size = 0;
    int i;

    if (done++)
        return;
    text = world_own_ini(&size);
    if (!text)
        return;                     /* the feature is off: nothing is hooked, nothing is said */
    world_own_parse(text, size, &wo, TRUE);
    VirtualFree(text, 0, MEM_RELEASE);
    if (!wo.registered) {
        log_line("world map: %s has no map 1 under [world_maps]: off", wo_ini_path);
        return;
    }
    if (!world_own_site(WO_SITE_MAP, map_before, 8, map_after, 3) || !world_own_site(WO_SITE_LOADED, loaded_before, 3, loaded_after, 4) ||
        !world_own_site(WO_SITE_MINIMAP, minimap_before, 1, minimap_after, 3))
        return;
    if (!bytes_are(WO_AT_DRAW_SNOW, draw, 6) || !bytes_are(WO_AT_DRAW_WATER, draw, 6) || !bytes_are(WO_AT_LEFT, load, 1) || !bytes_are(WO_AT_WIDTH, load, 1)) {
        log_line("world map: REFUSED: the game's drawing set-up (0075a394, 0075a35c, 0075552b, 007556bc) is not the game's: nothing is hooked");
        return;
    }
    if (wo.script[0]) {
        wo_script = world_own_map_file(wo.script, wo_script_path, &size);
        if (wo_script && size != WO_SCRIPT_BYTES) {
            log_line("world map: *** %s is %lu bytes, not 0x7000: the map is refused (its entries lead back to the surface) ***", wo_script_path, size);
            wo_script = NULL;
        }
    }
    if (wo.exits[0] && (wo_exits = world_own_map_file(wo.exits, path, &size)) != NULL && size != WO_EXITS_BYTES)
        wo_exits = NULL;
    if (wo.names[0] && (wo_names = world_own_map_file(wo.names, path, &wo_names_size)) != NULL && !world_own_names_good(wo_names, wo_names_size))
        wo_names = NULL;
    if (wo.encounters[0] && (wo_encounters = world_own_map_file(wo.encounters, path, &size)) != NULL && size != WO_ENCOUNTERS_BYTES)
        wo_encounters = NULL;
    if (wo.exits[0] && !wo_exits)
        log_line("world map: *** exits = %s is not there or not 0x600 bytes: the game's own exits stay ***", wo.exits);
    if (wo.names[0] && !wo_names)
        log_line("world map: *** names = %s is not there, over 0x1000 bytes, has under 32 texts or a bad offset: the game's own names stay ***", wo.names);
    if (wo.encounters[0] && !wo_encounters)
        log_line("world map: *** encounters = %s is not there or not 0x8a0 bytes: no random battles on this map ***", wo.encounters);
    world_ship_install();
    for (i = 0; i < 6 && !wo_shade_no; i++)
        if (!world_own_routine(routines[i])) {
            log_line("world map: the drawing routine %08lx is not the game's: no shade", routines[i]);
            wo_shade_no = 1;
        }
    if (!patch_call_chained(WO_SITE_MAP, WO_FN_STAGE, world_own_map_hook, &wo_next_stage) ||
        !patch_call_chained(WO_SITE_LOADED, WO_FN_QUIET, world_own_loaded_hook, &wo_next_quiet) ||
        !patch_call_chained(WO_SITE_MINIMAP, WO_FN_MINIMAP, world_own_minimap_hook, &wo_next_minimap)) {
        /* (the memory could not be written) what is in stays in and only passes on: world_own_live stays off */
        log_line("world map: *** not every hook went in: off ***");
        return;
    }
    world_own_live = TRUE;
    world_ship_low_install();
    world_under_install();
    if (wo.battles && world_own_site(WO_SITE_BATTLE, NULL, 0, battle_after, 3))
        world_own_battles_live = patch_call_chained(WO_SITE_BATTLE, WO_FN_BATTLE, world_own_battle_hook, &wo_next_battle);
    log_line("world map: map 1 = %s (%s): %d way(s) in, script %s, exits %s, names %s, random battles %s (%d of SpellExt's%s), music %s, sky %s, darkness %s %d, minimap %s", wo.name,
             wo_ini_path, wo.pairs, wo_script ? "read" : "*** MISSING ***", wo_exits ? "read" : "the game's", wo_names ? "read" : "the game's",
             wo_encounters ? "read" : "none", wo.battles, wo.battles && !world_own_battles_live ? ", NOT hooked" : "", wo.music[0] ? wo.music : "the game's",
             wo.sky ? "the surface's" : "none", wo.darkness == 1 ? "shade" : wo.darkness ? "fog" : "none", wo.strength, wo.minimap_hidden ? "hidden" : "the game's");
}
