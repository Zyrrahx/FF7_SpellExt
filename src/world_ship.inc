/* world_ship.inc - A FLYING SHIP OF ITS OWN ON THE OWN WORLD MAP (FF7_SpellExt_Worlds.ini: `ship`, `ship_size`, `ship_script`).
   Included by spellext.c after world_model.inc, whose file checks it uses; called from the hooks of world_map_own.inc
   (its hooks 1, 2 and 3 and its save functions). NO further byte of the game is patched.

   The game has one flying model, number 3 (0076192a, 0074ea48, 00766574, 007667b2 and FFNx's own player code all ask for 3).
   The own map's script may create it as the surface's does; what the game lacks on that map is the look and a place:

   THE LOOK. 0075942c(stage) loads a stage's vehicle models: it frees the old set by 00e2bbd0 (rows) and 00e2bbd4 (how
   many), sets both by the stage, then loads every row into its record (00e2c808, b8 bytes each). A stage number above 12
   leaves both as they are (cmp 0c / ja at 0075946d). So after the game's own load the set is freed, a copy of its rows with
   one more is put in both words, and the same routine loads that. The row's number goes into the table 00768a37 asks
   (00e3b0f8, one byte a model). At the next map the game frees our rows as its own: they are static and keep their counts.

   THE PLACE. The save block has six places of 8 bytes (00dc0c94), number 3 for this model: the surface's Highwind. While the party
   is on the own map (or in a field entered from it) the place holds OUR ship's; the Highwind's is kept here and goes back
   at the way to any other map, and into every save. Ours goes into the companion file (section WSHP), from the surface too.
   A save without the section, or of a DLL without this file: the ship has no place yet, its script gives it one. */

#define WS_FN_LOAD              0x0075942cu  /* void (int stage) */
#define WS_FN_FREE              0x00759eeau  /* void (void) */
#define WS_ADDR_ROWS            0x00e2bbd0u  /* DWORD: the set's rows, 5 DWORDs each: name, skeleton, movements, size, list of movements */
#define WS_ADDR_COUNT           0x00e2bbd4u  /* DWORD */
#define WS_ADDR_SKELETONS       0x00e2c848u  /* DWORD, one every b8 bytes: 0 = that row was not loaded */
#define WS_ADDR_ROW_OF          0x00e3b0f8u  /* BYTE a model: its row, from 1; ff none */
#define WS_ROWS_MAX             13           /* records before the walking figure's own words (00e2d160) */
#define WS_MODEL                3
#define WS_ADDR_SPECIAL         0x00e3b124u  /* DWORD: 1 = the late Highwind, with its jets */
#define WS_ADDR_ENTITIES        0x00e39a00u  /* the list of the map's figures: next at 0, tied figure at 8, model at 50 */
#define WS_SITE_PLAYER          0x0074df6cu  /* the per-frame call of the player's routine */
#define WS_FN_PLAYER            0x0074ea48u
#define WS_ADDR_PLAYER          0x00e3a7d0u  /* DWORD: the player's figure */
#define WS_ADDR_CEILING         0x00df5420u  /* DWORD: the highest flight */
#define WS_ADDR_PLAYER_LOW      0x00de6a08u  /* DWORD: not 0 while the ship takes off or lands */
#define WS_ADDR_VIEW            0x00dfc4b4u  /* DWORD: the camera's view; 3 in flight */
#define WS_LOW_GAME             500          /* the game's own limit of sinking: no ship_low */
#define WS_LOW_MIN              (-7500)      /* a height still fits the save's 14 bits with a flight's glide under it */
#define WS_LOW_BELOW            1000         /* the setting acts only below this height */
#define WS_EXTRA_NUMBER         16           /* the one extra model number allowed: the surface's Gold Saucer (no code of its own, no save place), not loaded on map 1 */
#define WS_MOVES                8
#define WS_ADDR_FLAGS           0x51         /* a figure's flags byte: 2 = its ground is loaded (set by the game; the animation and drawing ask for it), 8 = clears it, 0x80 = fixed height */
#define WS_ADDR_TAIL            0x00e39ae0u  /* the early Highwind's tail, tied to model 3 where it is made (007619d2) */

static BYTE *wo_ship_script;            /* the script used instead of `script` while the ship is there */
static int wo_ship_on;                  /* its look is loaded in this visit */
static int wo_ship_no;                  /* the game's code is not as expected, or no script: never in this run */
static struct { int in; BYTE own[8], surface[8]; } wo_ship;     /* in: OUR place is in the save block, the Highwind's here */
static int wo_models_no;                /* the extra model's script is not there or the game's code is not as expected: never in this run */
static int wo_rows_ours;                /* how many rows at the end of our copy of the set are ours (the ship, and the extra model) */
static int wo_ship_lent;                /* a save is being made: the Highwind's place is lent back to the block */

/* The value of `ship`: none, or NAME, or NAME MOVEMENT. cid and cgd are the game's two Highwinds. */
static const char *world_ship_key(struct world_own_config *c, char *value, char *end)
{
    static const char wrong[] = "ship is none, cid (the game's Highwind), or NAME MOVEMENT: the names, without endings, of a skeleton and a movement (1 to 8 letters and digits)";
    char *stop = value, *rest, *p;

    while (stop < end && !is_space(*stop))
        stop++;
    rest = stop;
    trim(&rest, &end);
    c->ship[0] = c->ship_move[0] = 0;
    for (p = value; p < end; p++)
        if (*p == '.' || *p == '-')
            return wrong;
    if (!world_own_word(value, stop, c->ship, sizeof c->ship) || (rest < end && !world_own_word(rest, end, c->ship_move, sizeof c->ship_move))) {
        c->ship[0] = c->ship_move[0] = 0;
        return wrong;
    }
    if (word_is(value, stop, "none")) {
        c->ship[0] = 0;
        return rest < end ? wrong : NULL;
    }
    if (lstrcmpiA(c->ship, "cid") == 0 || lstrcmpiA(c->ship, "cgd") == 0)
        lstrcpyA(c->ship_move, lstrcmpiA(c->ship, "cid") == 0 ? "CMA" : "CIC");
    else if (!c->ship_move[0]) {
        c->ship[0] = 0;
        return "ship: a skeleton of one's own needs its movement too: NAME MOVEMENT";
    }
    return NULL;
}

/* model_16 = NAME SIZE MOVEMENT [MOVEMENT ...] (up to 8 movements; the first is the standing one, the second the one used when it moves), or none */
static const char *world_ship_model_key(struct world_own_config *c, char *value, char *end)
{
    static const char wrong[] = "model_16 is none, or NAME SIZE MOVEMENT [MOVEMENT ...]: NAME and the movements (up to 8) are names without endings (1 to 8 letters and digits), SIZE is 512 to 4096";
    char *p = value, *stop;
    int size, n = 0;

    c->extra.name[0] = 0;
    c->extra.moves = 0;
    while (p < end && is_space(*p))
        p++;
    for (stop = p; stop < end && !is_space(*stop); stop++)
        if (*stop == '.' || *stop == '-')
            return wrong;
    if (word_is(p, stop, "none")) {
        for (p = stop; p < end && is_space(*p); p++)
            ;
        return p < end ? wrong : NULL;
    }
    if (!world_own_word(p, stop, c->extra.name, sizeof c->extra.name))
        return c->extra.name[0] = 0, wrong;
    for (p = stop; p < end && is_space(*p); p++)
        ;
    for (stop = p; stop < end && !is_space(*stop); stop++)
        ;
    if (p == stop || !world_own_number(p, stop, 512, 4096, &size))
        return c->extra.name[0] = 0, wrong;
    c->extra.size = size;
    for (;;) {
        for (p = stop; p < end && is_space(*p); p++)
            ;
        if (p >= end)
            break;
        for (stop = p; stop < end && !is_space(*stop); stop++)
            if (*stop == '.' || *stop == '-')
                return c->extra.name[0] = 0, wrong;
        if (n == WS_MOVES || !world_own_word(p, stop, c->extra.move[n], sizeof c->extra.move[n]))
            return c->extra.name[0] = 0, wrong;
        n++;
    }
    if (!n)
        return c->extra.name[0] = 0, wrong;
    c->extra.moves = n;
    return NULL;
}

static const char *world_ship_model_far_key(struct world_own_config *c, char *value, char *end)
{
    if (word_is(value, end, "yes"))
        return c->extra.far_draw = 1, NULL;
    if (word_is(value, end, "no"))
        return c->extra.far_draw = 0, NULL;
    return "model_16_far is yes or no";
}

/* At the start, before the hooks go in. */
static void world_ship_install(void)
{
    static const BYTE start[9] = { 0x55, 0x8b, 0xec, 0x81, 0xec, 0x34, 0x04, 0x00, 0x00 };
    static const BYTE count[14] = { 0x83, 0x3d, 0xd4, 0xbb, 0xe2, 0x00, 0x00, 0x74, 0x05, 0xe8, 0x86, 0x0a, 0x00, 0x00 };
    static const BYTE above[13] = { 0x83, 0xbd, 0xe0, 0xfb, 0xff, 0xff, 0x0c, 0x0f, 0x87, 0x25, 0x01, 0x00, 0x00 };
    static const BYTE freed[6] = { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x08 }, freed_count[6] = { 0x3b, 0x0d, 0xd4, 0xbb, 0xe2, 0x00 };
    static const BYTE freed_rows[6] = { 0x8b, 0x15, 0xd0, 0xbb, 0xe2, 0x00 }, row_of[7] = { 0x0f, 0xbe, 0x82, 0xf8, 0xb0, 0xe3, 0x00 };
    static const BYTE record[6] = { 0x81, 0xc1, 0x08, 0xc8, 0xe2, 0x00 }, tail[7] = { 0xc7, 0x40, 0x08, 0xe0, 0x9a, 0xe3, 0x00 };
    char path[MAX_PATH + 160];
    DWORD size = 0;

    if (!wo.ship[0])
        return;
    wo_ship_no = 1;
    if (!bytes_are(WS_FN_LOAD, start, 9) || !bytes_are(0x00759456u, count, 14) || !bytes_are(0x0075946du, above, 13) || !bytes_are(WS_FN_FREE, freed, 6) ||
        !bytes_are(0x00759f05u, freed_count, 6) || !bytes_are(0x00759f6au, freed_rows, 6) || !bytes_are(0x00768a58u, row_of, 7) ||
        !bytes_are(0x00768acdu, record, 6) || !bytes_are(0x007619d2u, tail, 7)) {
        log_line("world map: ship: REFUSED: the game's loading of vehicle models (0075942c, 00759eea, 00768a37, 007619d2) is not the game's own: no ship, and the script without it");
        return;
    }
    if (!wo.ship_script[0]) {
        log_line("world map: ship: *** no ship_script is given (the script that makes the ship): no ship ***");
        return;
    }
    wo_ship_script = world_own_map_file(wo.ship_script, path, &size);
    if (!wo_ship_script || size != WO_SCRIPT_BYTES) {
        log_line("world map: ship: *** ship_script = %s is not there or not 0x7000 bytes: no ship, and the script without it ***", wo.ship_script);
        wo_ship_script = NULL;
        return;
    }
    wo_ship_no = 0;
    if (wo.extra.name[0]) {
        wo_models_no = 1;
        if (!wo.models_script[0])
            log_line("world map: model_16 = %s is given without models_script: the model is not used", wo.extra.name);
        else {
            wo_models_script = world_own_map_file(wo.models_script, path, &size);
            if (!wo_models_script || size != WO_SCRIPT_BYTES) {
                log_line("world map: model_16: *** models_script = %s is not there or not 0x7000 bytes: the model is not used, ship_script stays ***", wo.models_script);
                wo_models_script = NULL;
            } else
                wo_models_no = 0;
        }
    }
    log_line("world map: ship: %s, movement %s, size %d, script %s; its place is its own (companion section WSHP), the Highwind's stays the surface's",
             wo.ship, wo.ship_move, wo.ship_size, wo.ship_script);
}

static BOOL world_ship_wanted(void)
{
    return wo.ship[0] && !wo_ship_no;
}

/* ---- the place ---- */
static void world_ship_put(const BYTE *place)
{
    copy_bytes((BYTE *)WO_ADDR_SLOT + WS_MODEL * 8, place, 8);
    *(BYTE *)WO_ADDR_SUM = world_own_sum();
}

/* Hook 1, on the way to our map; again after a battle and after a load. */
static void world_ship_place_in(void)
{
    if (!world_ship_wanted() || wo_ship.in)
        return;
    copy_bytes(wo_ship.surface, (const BYTE *)WO_ADDR_SLOT + WS_MODEL * 8, 8);
    world_ship_put(wo_ship.own);
    wo_ship.in = 1;
}

/* Hook 1, on the way to any other map. */
static void world_ship_place_out(void)
{
    if (!wo_ship.in)
        return;
    copy_bytes(wo_ship.own, (const BYTE *)WO_ADDR_SLOT + WS_MODEL * 8, 8);
    world_ship_put(wo_ship.surface);
    wo_ship.in = 0;
}

static void world_ship_forget(void)     /* another load, a new game: the block is another game's */
{
    int i;

    wo_ship.in = wo_ship_lent = 0;
    for (i = 0; i < 8; i++)
        wo_ship.own[i] = 0;
}

/* Around a save, outside of world_own_save_begin and _end. */
static void world_ship_save_begin(void)
{
    wo_ship_lent = wo_ship.in;
    world_ship_place_out();
}

static void world_ship_save_end(void)
{
    if (wo_ship_lent) {
        world_ship_put(wo_ship.own);
        wo_ship.in = 1;
    }
    wo_ship_lent = 0;
}

/* The section WSHP: 0 bytes while the ship has never had a place. Kept with the feature off too, so that no place is lost. */
static DWORD world_ship_section_bytes(void)
{
    return world_own_none(wo_ship.own) ? 0 : WSHP_SECTION;
}

static BYTE *world_ship_section_write(BYTE *p)
{
    int i;

    for (i = 0; i < WSHP_SECTION; i++)
        p[i] = 0;
    p[0] = 'W', p[1] = 'S', p[2] = 'H', p[3] = 'P';
    p[6] = WSHP_VERSION;
    p[8] = 8;
    copy_bytes(p + 12, wo_ship.own, 8);
    return p + WSHP_SECTION;
}

/* As world_own_section_met; but one a DLL without this feature carried through its saves is good: the ship cannot have moved there. */
static BOOL world_ship_section_met(const BYTE *head, BOOL own)
{
    if (head[0] != 'W' || head[1] != 'S' || head[2] != 'H' || head[3] != 'P')
        return FALSE;
    if (!own || (head[4] & ~1) || head[5] || head[6] != WSHP_VERSION || head[7] || head[8] != 8 || head[9] || head[10] || head[11] ||
        (*(const DWORD *)(head + 12) >> 19 & 0x1f) != WS_MODEL) {
        log_line("world map: ship: the companion's WSHP section is not this save's own, or of another build (%s, version %u): not read; the ship's script gives it a place",
                 own ? "its own file" : "a file found by the fallback search", head[6]);
        return TRUE;
    }
    copy_bytes(wo_ship.own, head + 12, 8);
    return TRUE;
}

/* ---- the look ---- */

/* A look of one's own: every file is there and the movement is for the skeleton's bones (the game would take a bad one unasked). */
static BOOL world_ship_look_good(const char *model, const char *const *moves, int count)
{
    DWORD size;
    BYTE *file;
    BOOL good = TRUE;
    int bones, i;

    if (!driver_reads_files_itself()) {
        lstrcpyA(wm_problem, "FFNx is not the driver, and only FFNx reads files of the world map from a mod");
        return FALSE;
    }
    bones = world_model_skeleton(model);
    if (!bones)
        return FALSE;
    for (i = 0; i < count && good; i++) {
        file = world_model_file(moves[i], "A", &size);
        if (!file) {
            wsprintfA(wm_problem, "%s.A is not there", moves[i]);
            return FALSE;
        }
        {
            const DWORD *head = (const DWORD *)file;

            /* version, frames, bones; 24 bytes a frame and 12 a bone after a head of 36 */
            good = size >= 36 && head[0] == 1 && head[1] && head[1] <= 0xff && head[2] == (DWORD)bones && size >= 36 + head[1] * (24 + 12 * head[2]);
        }
        VirtualFree(file, 0, MEM_RELEASE);
        if (!good)
            wsprintfA(wm_problem, "%s.A is not a movement of 1 to 255 frames for the %d bones of %s.HRC", moves[i], bones, model);
    }
    return good;
}

static BOOL world_ship_files_good(void)
{
    const char *moves[1] = { wo.ship_move };

    return world_ship_look_good(wo.ship, moves, 1);
}

static BOOL world_ship_extra_good(void)
{
    const char *moves[WS_MOVES];
    int i;

    for (i = 0; i < wo.extra.moves; i++)
        moves[i] = wo.extra.move[i];
    return world_ship_look_good(wo.extra.name, moves, wo.extra.moves);
}

/* Hook 2: the game's set and one row more, and with `extra` the row of model 16 as well. Result: bit 0 the ship's row loaded, bit 1 the extra row loaded.
   0 with no change to the game's set when there is no room. */
static int world_ship_look_load(const char *model, const char *move, int extra)
{
    static DWORD rows[WS_ROWS_MAX][5];
    static char skeleton[16], movement[16], x_skeleton[16], x_move[WS_MOVES][16];
    static const char *list[1] = { movement }, *x_list[WS_MOVES];
    DWORD *count = (DWORD *)WS_ADDR_COUNT, *at = (DWORD *)WS_ADDR_ROWS, n = *count, own;
    int i, got = 0;

    own = *at == (DWORD)rows ? (DWORD)wo_rows_ours : 0;     /* a second look after a first: our rows are replaced */
    if (extra || own == 2)
        *(BYTE *)(WS_ADDR_ROW_OF + WS_EXTRA_NUMBER) = 0xff;     /* (the game's own value: no row) only where this feature was or is at work */
    if (!n || n < own || n - own + 1 + (extra ? 1 : 0) > WS_ROWS_MAX)
        return 0;
    ((void (__cdecl *)(void))WS_FN_FREE)();
    *count = 0;                                     /* (nothing is left for the loader to free) */
    if (*at != (DWORD)rows)
        copy_bytes((BYTE *)rows, (const BYTE *)*at, (int)(n * 20));
    n -= own;
    wsprintfA(skeleton, "/%s.hrc", model);
    wsprintfA(movement, "%s.a", move);
    rows[n][0] = (DWORD)"ship";
    rows[n][1] = (DWORD)skeleton;
    rows[n][2] = 1;
    rows[n][3] = (DWORD)wo.ship_size;
    rows[n][4] = (DWORD)list;
    if (extra) {
        wsprintfA(x_skeleton, "/%s.hrc", wo.extra.name);
        for (i = 0; i < wo.extra.moves; i++) {
            wsprintfA(x_move[i], "%s.a", wo.extra.move[i]);
            x_list[i] = x_move[i];
        }
        rows[n + 1][0] = (DWORD)"extra";
        rows[n + 1][1] = (DWORD)x_skeleton;
        rows[n + 1][2] = (DWORD)wo.extra.moves;
        rows[n + 1][3] = (DWORD)wo.extra.size;
        rows[n + 1][4] = (DWORD)x_list;
    }
    wo_rows_ours = extra ? 2 : 1;
    *at = (DWORD)rows;
    *count = n + (DWORD)wo_rows_ours;
    ((void (__cdecl *)(int))WS_FN_LOAD)(WS_ROWS_MAX);
    if (*(const DWORD *)(WS_ADDR_SKELETONS + n * 0xb8)) {
        *(BYTE *)(WS_ADDR_ROW_OF + WS_MODEL) = (BYTE)(n + 1);
        got |= 1;
    }
    if (extra && *(const DWORD *)(WS_ADDR_SKELETONS + (n + 1) * 0xb8)) {
        *(BYTE *)(WS_ADDR_ROW_OF + WS_EXTRA_NUMBER) = (BYTE)(n + 2);
        got |= 2;
    }
    return got;
}

static void world_ship_loaded(void)
{
    static int said;
    BOOL stock;

    wo_ship_on = 0;
    if (!world_ship_wanted())
        return;
    stock = lstrcmpiA(wo.ship, "cid") == 0 || lstrcmpiA(wo.ship, "cgd") == 0;
    lstrcpyA(wm_problem, "the game could not load it");
    wo_models_on = 0;
    if (stock || world_ship_files_good()) {
        int want = wo.extra.name[0] && !wo_models_no, got;

        if (want && !world_ship_extra_good()) {
            if (said++ < 20)
                log_line("world map: model_16: *** %s is NOT used: %s; the set loads without it and ship_script is used ***", wo.extra.name, wm_problem);
            want = 0;
        }
        got = world_ship_look_load(wo.ship, wo.ship_move, want);
        if (want && !got) {                     /* no room for both rows (a set of exactly 12): the ship's row alone, as without the list (review 1, minor 6) */
            if (said++ < 20)
                log_line("world map: model_16: *** no room for the ship's row and %s: the set loads without it and ship_script is used ***", wo.extra.name);
            got = world_ship_look_load(wo.ship, wo.ship_move, 0);
            want = 0;
        }
        if (want && (got & 3) == 1) {           /* the ship's row loaded and the extra's did not: again without it */
            if (said++ < 20)
                log_line("world map: model_16: *** the game could not load %s: the set loads without it and ship_script is used ***", wo.extra.name);
            got = world_ship_look_load(wo.ship, wo.ship_move, 0);
        } else if (want && (got & 3) == 2) {    /* (the extra's row without the ship's: the ship's fallback below loads the set again) */
            got = 0;
        }
        wo_ship_on = got & 1;
        wo_models_on = wo_ship_on && (got & 2) && wo_models_script;
        if (wo_models_on && said < 20)
            log_line("world map: model_16 = %s (size %d, %d movement%s, drawn when within 32,000 units on each axis: %s): loaded; models_script = %s is the script", wo.extra.name, wo.extra.size, wo.extra.moves, wo.extra.moves == 1 ? "" : "s", wo.extra.far_draw ? "yes" : "no", wo.models_script);
    }
    if (!wo_ship_on && !stock) {
        if (said++ < 20)
            log_line("world map: ship: *** %s.HRC is NOT used: %s; the game's Highwind stands in ***", wo.ship, wm_problem);
        wo_ship_on = world_ship_look_load("cid", "CMA", 0) & 1;
        wo_models_on = 0;
    }
    if (!wo_ship_on) {
        if (said++ < 20)
            log_line("world map: ship: *** the ship's model could not be loaded: no ship in this visit, and the script without it ***");
        if (*(const BYTE *)WO_ADDR_VEHICLE == WS_MODEL) {       /* (saved aboard) the game would board a ship that is not there */
            *(BYTE *)WO_ADDR_VEHICLE = 0;
            *(BYTE *)WO_ADDR_SUM = world_own_sum();
        }
    }
}

/* Hook 3, every frame, after the scripts and before the drawing: the ship is not a Highwind. The game ties the early one's
   tail to model 3 (a model this map has not loaded: the ship would not be drawn at all) and gives the late one jets. */
static void world_ship_frame(void)
{
    BYTE *figure;
    int i;

    if (!wo_ship_on)
        return;
    *(DWORD *)WS_ADDR_SPECIAL = 0;
    for (figure = *(BYTE **)WS_ADDR_ENTITIES, i = 0; figure && i < 16; figure = *(BYTE **)figure, i++)
        if (figure[0x50] == WS_MODEL && *(const DWORD *)(figure + 8) == WS_ADDR_TAIL)
            *(DWORD *)(figure + 8) = 0;
    /* FAR: the game sets "its ground is loaded" (bit 2 of +51) on a figure only while the land cell under it is loaded (0074cc07 callers, 00762d74), and
       animates and draws only such figures (0076328f). This hook (0074e0fe) runs before 0076323a (0074e12d), which animates all. A figure of the extra
       model at a FIXED height (bit 0x80: the land does not give it its height) is marked here every frame, unless the game says "hidden" (bit 8, which
       0076328f itself turns into a clear of bit 2). Only the extra model; nothing else of the game's figures. */
    if (wo_models_on && wo.extra.far_draw)
        for (figure = *(BYTE **)WS_ADDR_ENTITIES, i = 0; figure && i < 256; figure = *(BYTE **)figure, i++)
            if (figure[0x50] == WS_EXTRA_NUMBER && (figure[WS_ADDR_FLAGS] & 0x88) == 0x80) {
                /* The game puts the distance from the party (the point at 00e04918 / 00e04920, 0075042b) through 16-bit words when it places a figure
                   (0074d50e: mov [ebp-8],ax at 0074d653 / 0074d662 / 0074d671), so beyond 32,767 on an axis he would be drawn exactly 65,536 off.
                   Mark him only inside 32,000 of the wrapped distance on both axes; outside, clear the mark. */
                int dx = *(const int *)(figure + 0x0c) - *(const int *)0x00e04918u, dz = *(const int *)(figure + 0x14) - *(const int *)0x00e04920u;
                dx += dx < -0x24000 ? 0x48000 : dx > 0x23fff ? -0x48000 : 0;
                dz += dz < -0x1c000 ? 0x38000 : dz > 0x1bfff ? -0x38000 : 0;
                if (dx > -32000 && dx < 32000 && dz > -32000 && dz < 32000) figure[WS_ADDR_FLAGS] |= 2;
                else figure[WS_ADDR_FLAGS] &= (BYTE)~2;
            }
}

/* ---- ship_low: how low the ship may fly ----
   The game stops sinking at world height 500 (cmp 1f4 at 0074f215 in 0074ea48; FFNx 1.26's own player code has the same at 103e53df), counted from
   height 0 and not from the ground. A map of one's own with water far under 0 is out of reach then. With `ship_low = H` (a world height, H below 500) the ship's
   height is, while it flies below 1,000, shown to the player's code 500 - H higher, and the ceiling (00df5420) with it, and both are put back after the call:
   so the game's (or FFNx's) own stick, keys, gliding and ceiling work as before, only the stop lies at H. The floor of 200 above the ground (0074db8c)
   is a part of another routine and stays. The call is chained: whoever the call goes to (the game's routine or FFNx's) is called from the hook. */
static DWORD wo_ship_low_next;
static int wo_ship_low_live;

static const char *world_ship_low_key(struct world_own_config *c, char *value, char *end)
{
    static const char wrong[] = "ship_low is a world height from -7500 to 500 (500: the game's own limit); the setting is not used";
    char *p = value;
    DWORD n = 0;
    int minus = 0, h;

    c->ship_low = WS_LOW_GAME;
    if (p < end && *p == '-')
        minus = 1, p++;
    if (!parse_number(&p, end, &n) || p != end || n > 8192)
        return wrong;
    h = minus ? -(int)n : (int)n;
    if (h < WS_LOW_MIN || h > WS_LOW_GAME)
        return wrong;
    c->ship_low = h;
    return NULL;
}

static void __cdecl world_ship_low_hook(void)
{
    BYTE *p = *(BYTE **)WS_ADDR_PLAYER;
    int by = WS_LOW_GAME - wo.ship_low;

    if (!wo_on || !wo_ship_on || wo.ship_low >= WS_LOW_GAME || !p || p[0x50] != WS_MODEL || *(const DWORD *)WS_ADDR_VIEW != 3 ||
        *(const DWORD *)WS_ADDR_PLAYER_LOW || *(int *)(p + 0x10) > WS_LOW_BELOW) {
        ((void (__cdecl *)(void))wo_ship_low_next)();
        return;
    }
    *(int *)(p + 0x10) += by;
    *(int *)WS_ADDR_CEILING += by;
    ((void (__cdecl *)(void))wo_ship_low_next)();
    *(int *)WS_ADDR_CEILING -= by;
    if (*(BYTE **)WS_ADDR_PLAYER == p)          /* (a figure was not made or freed meanwhile) */
        *(int *)(p + 0x10) -= by;
}

/* Once, after hooks 1 to 3 are in. */
static void world_ship_low_install(void)
{
    static const BYTE before[6] = { 0x89, 0x0d, 0x04, 0x6a, 0xde, 0x00 }, after[5] = { 0xe8, 0xd7, 0xfa, 0xff, 0xff };     /* mov [00de6a04], ecx  |  call | call 0074da4d */

    if (wo.ship_low >= WS_LOW_GAME)
        return;
    if (!world_ship_wanted()) {
        log_line("world map: ship_low = %d is not used: this map has no ship of its own", wo.ship_low);
        return;
    }
    if (*(const BYTE *)WS_SITE_PLAYER != 0xe8 || !bytes_are(WS_SITE_PLAYER - 6, before, 6) || !bytes_are(WS_SITE_PLAYER + 5, after, 5)) {
        log_line("world map: ship_low: REFUSED: the call at %08lx is not the game's call of the player's routine (0074ea48) with the game's bytes around it: the ship sinks to 500 as before", (unsigned long)WS_SITE_PLAYER);
        return;
    }
    /* its target may be another's (FFNx's): patch_call_chained follows it */
    wo_ship_low_live = patch_call_chained(WS_SITE_PLAYER, WS_FN_PLAYER, world_ship_low_hook, &wo_ship_low_next);
    log_line("world map: ship_low = %d: %s", wo.ship_low, wo_ship_low_live ? "the ship may sink to there (hook on the player's call, chained)" : "NOT hooked: the ship sinks to 500 as before");
}
