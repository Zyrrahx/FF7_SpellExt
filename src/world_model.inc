/* world_model.inc - A CHARACTER'S OWN WALKING FIGURE ON THE WORLD MAP (the character file: `world_model`, `world_model_when`,
   `world_model_lead`). Included by spellext.c after world_map_own.inc, whose file calls it uses.

   The game has three figures (0096b3d0, 24 bytes each: name, skeleton, number of movements, size, list of movement
   names, 0) and picks one from the party (0076736e: Cloud if he is anywhere in it, else Tifa, else Cid, else Cloud).
   One call loads it, 00768b5f to 00759a65, when the figure's number has none loaded.

   THE RULE HERE: a character's world_model is shown while its STORY BIT is on (`world_model_lead`, a save bit that a field
   script turns on when the story makes this character the leader) AND the character is in the party. Then it wins over
   Cloud, Tifa and Cid in the party and over another mod's choice, because the story says so. In every other case the
   call goes on as it came: the game's own choice, and what another mod made of it, is neither read nor changed.
   Two in the party with their bits on: the first of them in the party.
   The party is the FIELD's copy (00dc09e5, three bytes), the one the game's own choice reads. The order the player gives
   the party in the menu (00dc0230) decides nothing. Both copies hold the same people whenever a figure is chosen: the game
   makes them agree at the start of a map and at the return from its menu (00767218), before it asks for the figure.
   A world_model without world_model_lead is never shown (said once, when the file is read).

   Two calls are chained (patch_call_chained: whoever a call goes to already is called on):
     00768b5f -> 00759a65  the loading. The game's first record is lent the two names for the length of the call, the
                           skeleton's and the list of ten movements: one without the other would put the figure in the ground.
                           The count, 10, stays, so the unloader (0075a01d) frees exactly what was loaded.
     0074fd79 -> 0076741c  back from the menu on the map, the party's two copies have just been made to agree. The game
                           loads again only when its own number changes; a character who joined or left under the same
                           number needs the three "loaded" bytes (00e3b0f8) set back to ff, as the game's own start of a
                           map has them.
   A visit to the map (from a field, a battle, a load, another map) always loads afresh and needs nothing.
   Off without the keys: nothing is hooked. Read from the code; see the paper of this feature. */

#define WM_SITE_LOAD            0x00768b5fu
#define WM_FN_LOAD              0x00759a65u  /* void (int number): frees the figure there is, loads another */
#define WM_SITE_SYNC            0x0074fd79u
#define WM_FN_SYNC              0x0076741cu  /* void (void) */
#define WM_AT_RECORD            0x00759ac3u  /* mov [00e2d160], 0096b3d0; mov [00e2d164], 1 */
#define WM_AT_MARK              0x00768bb6u  /* the "loaded" bytes set to ff */
#define WM_ADDR_RECORD          0x0096b3d0u  /* DWORD[5]: name, skeleton, movements, size, list */
#define WM_ADDR_PARTY           0x00dc09e5u  /* BYTE[3]: the party, the field's copy (0076736e reads it); ff = empty */
#define WM_ADDR_LOADED          0x00e3b0f8u  /* BYTE[3]: ff = that figure is not loaded */
#define WM_ADDR_SKELETON        0x00e2c470u  /* DWORD: the loaded figure's skeleton; 0 = none */
#define WM_MOVEMENTS            10
#define WM_GAME_BONES           21           /* the first record's skeleton and movements */

static DWORD wm_next_load, wm_next_sync;
static BOOL wm_load_live, wm_sync_live, wm_tried;
static char wm_now[24];                 /* the figure loaded last: "WUAA WUEA", "" = the game's */
static char wm_said[200];               /* the last line about it */
static char wm_problem[160];

/* The game's own three figures, by name: 0-2, else -1. They need no file and have their own movements. */
static int world_model_stock(const char *model)
{
    return !lstrcmpA(model, "BBE") ? 0 : !lstrcmpA(model, "DLB") ? 1 : !lstrcmpA(model, "ATA") ? 2 : -1;
}

/* NAME of the world archive's kind where FFNx looks for it before the archive: <game>\direct\world\, \world.lgp\,
   \world_us.lgp\ (its lgp_open_file, the same in 1.24.3 and 1.26). A mod manager answers for its mods' `world` folder. */
static BYTE *world_model_look(const char *stem, const char *ending, DWORD *size)
{
    static const char *const folders[3] = { "direct\\world\\", "direct\\world.lgp\\", "direct\\world_us.lgp\\" };
    char rest[96], path[MAX_PATH + 160];
    DWORD size_there;
    BYTE *data = NULL;
    int i;

    for (i = 0; i < 3 && !data; i++) {
        wsprintfA(rest, "%s%s.%s", folders[i], stem, ending);
        world_own_game_path(path, rest);
        if (size) {
            data = world_own_read(path, size);
        } else {
            HANDLE file = world_own_open(path);

            if (file == INVALID_HANDLE_VALUE)
                continue;
            size_there = GetFileSize(file, NULL);
            CloseHandle(file);
            if (size_there && size_there != INVALID_FILE_SIZE)
                data = (BYTE *)1;
        }
    }
    if (!data)
        wsprintfA(wm_problem, "%s.%s was not found (direct\\world: a mod's world folder)", stem, ending);
    return data;
}

/* A text or a movement, read whole (world_own_read: under 1 MB). */
static BYTE *world_model_file(const char *stem, const char *ending, DWORD *size)
{
    return world_model_look(stem, ending, size);
}

/* Is the file there, and not empty? For meshes and pictures, which may be of any size (4 MB and more). */
static BOOL world_model_there(const char *stem, const char *ending)
{
    return world_model_look(stem, ending, NULL) != NULL;
}

/* The next line of a text, without its end and outer blanks; 0 when there is none. */
static int world_model_line(char **p, char *end, char **start, char **stop)
{
    if (*p >= end)
        return 0;
    for (*start = *p; *p < end && **p != '\n'; (*p)++)
        ;
    *stop = *p;
    if (*p < end)
        (*p)++;
    trim(start, stop);
    return 1;
}

/* One word, up to a blank or a dot, into `out` (room for 24). */
static BOOL world_model_stem(char **p, char *stop, char *out)
{
    int n = 0;

    while (*p < stop && is_space(**p))
        (*p)++;
    while (*p < stop && !is_space(**p) && **p != '.') {
        if (n == 23)
            return FALSE;
        out[n++] = *(*p)++;
    }
    out[n] = 0;
    return n > 0;
}

/* A part (NAME.RSD): the mesh and the pictures it names are there. */
static BOOL world_model_part(const char *stem)
{
    DWORD size;
    char *text = (char *)world_model_file(stem, "RSD", &size), *p = text, *start, *stop, name[24];
    BOOL good = TRUE, mesh = FALSE;

    if (!text)
        return FALSE;
    while (good && world_model_line(&p, text + size, &start, &stop)) {
        const char *ending = NULL;

        if (stop - start > 4 && start[0] == 'P' && start[1] == 'L' && start[2] == 'Y' && start[3] == '=')
            ending = "P", start += 4, mesh = TRUE;
        else if (stop - start > 4 && start[0] == 'T' && start[1] == 'E' && start[2] == 'X' && start[3] == '[') {
            while (start < stop && *start != '=')
                start++;
            if (start == stop)
                continue;
            ending = "TEX", start++;
        }
        if (!ending)
            continue;
        if (!world_model_stem(&start, stop, name)) {
            wsprintfA(wm_problem, "%s.RSD names no file in one of its lines", stem);
            good = FALSE;
        } else if (!world_model_there(name, ending))
            good = FALSE;
    }
    VirtualFree(text, 0, MEM_RELEASE);
    if (good && !mesh)
        wsprintfA(wm_problem, "%s.RSD names no mesh (PLY=)", stem);
    return good && mesh;
}

/* The skeleton NAME.HRC, read as the game's loader reads it (after the head, four lines a bone: name, parent, length,
   "count part part ..."), every file it leads to being there. Its bones, or 0 with wm_problem said. */
static int world_model_skeleton(const char *stem)
{
    DWORD size;
    char *text = (char *)world_model_file(stem, "HRC", &size), *p = text, *start, *stop, name[24];
    DWORD said = 0, parts;
    int bones = 0, line = 0;
    BOOL good = TRUE;

    if (!text)
        return 0;
    while (good && world_model_line(&p, text + size, &start, &stop)) {
        if (start == stop || *start == '#')
            continue;
        if (*start == ':') {
            if (stop - start > 6 && start[1] == 'B' && start[2] == 'O' && start[3] == 'N' && start[4] == 'E' && start[5] == 'S') {
                start += 6;
                trim(&start, &stop);
                if (!parse_number(&start, stop, &said))
                    said = 0;
            }
            continue;
        }
        if (line++ % 4 != 3)
            continue;
        bones++;
        if (!parse_number(&start, stop, &parts))
            good = FALSE;
        while (good && parts--)
            if (!world_model_stem(&start, stop, name)) {
                good = FALSE;
            } else if (!world_model_part(name)) {
                VirtualFree(text, 0, MEM_RELEASE);
                return 0;
            }
    }
    VirtualFree(text, 0, MEM_RELEASE);
    if (!good || line % 4 || !bones || (DWORD)bones != said) {
        wsprintfA(wm_problem, "%s.HRC is not a skeleton the game can read (it says %lu bones, %d were read)", stem, said, bones);
        return 0;
    }
    return bones;
}

/* The ten movements' names: the first one's with its last letter counted up. */
static void world_model_movement(const char *first, int i, char *out)
{
    int n = lstrlenA(first);

    lstrcpyA(out, first);
    out[n - 1] = (char)(out[n - 1] + i);
}

/* All of a look's files, once until the character file is read again. */
static BOOL world_model_ready(struct new_character *c, int which)
{
    struct world_look *look = &c->world_look[which];
    int bones, i;

    if (look->found)
        return look->found > 0;
    look->found = -1;
    if (world_model_stock(look->model) >= 0) {
        look->found = 1;
        return TRUE;
    }
    if (!driver_reads_files_itself()) {
        lstrcpyA(wm_problem, "FFNx is not the driver, and only FFNx reads files of the world map from a mod");
        bones = 0;
    } else
        bones = world_model_skeleton(look->model);
    if (bones && !look->moves[0] && bones != WM_GAME_BONES) {
        wsprintfA(wm_problem, "%s.HRC has %d bones, and without movements of its own it is moved by the game's, which are for %d", look->model, bones, WM_GAME_BONES);
        bones = 0;
    }
    for (i = 0; bones && look->moves[0] && i < WM_MOVEMENTS; i++) {
        char name[8];
        DWORD size;
        BYTE *file;

        world_model_movement(look->moves, i, name);
        file = world_model_file(name, "A", &size);
        if (!file) {
            bones = 0;
        } else {
            const DWORD *head = (const DWORD *)file;

            /* version, frames, bones; 24 bytes a frame and 12 a bone after a head of 36 */
            if (size < 36 || head[0] != 1 || !head[1] || head[1] > 0x1000 || head[2] != (DWORD)bones || size < 36 + head[1] * (24 + 12 * head[2])) {
                wsprintfA(wm_problem, "%s.A is not a movement for the %d bones of %s.HRC", name, bones, look->model);
                bones = 0;
            }
            VirtualFree(file, 0, MEM_RELEASE);
        }
    }
    if (!bones) {
        log_line("character %d: %s: %s.HRC is NOT used on the world map: %s; %s", character_file_id(c), which ? "world_model_when" : "world_model", look->model,
                 wm_problem, which ? "the figure of world_model stays" : "the game's own figure walks");
        return FALSE;
    }
    log_line("character %d: %s: %s.HRC and all it needs found in FFNx's direct folder (a mod's world folder), %d bones, %s", character_file_id(c),
             which ? "world_model_when" : "world_model", look->model, bones, look->moves[0] ? "movements of its own" : "the game's first figure's movements");
    look->found = 1;
    return TRUE;
}

/* Right before the loading: are the skeleton and the ten movements still there? The game leaves the place of a movement it
   cannot load as it was, unwritten, and would free that; so this cannot wait until after. */
static BOOL world_model_still(const struct world_look *look)
{
    char name[8];
    int i;

    if (!world_model_there(look->model, "HRC"))
        return FALSE;
    for (i = 0; look->moves[0] && i < WM_MOVEMENTS; i++) {
        world_model_movement(look->moves, i, name);
        if (!world_model_there(name, "A"))
            return FALSE;
    }
    return TRUE;
}

/* The look for the map now, or NULL: the game's own figure. The first in the party whose story bit is on. */
static struct world_look *world_model_wanted(struct new_character **who)
{
    int i;

    for (i = 0; i < 3; i++) {
        struct new_character *c = *who = new_character(((const BYTE *)WM_ADDR_PARTY)[i]);

        if (!c || !c->world_look[0].model[0] || !outfit_bit_on(c->world_lead_flag))
            continue;
        if (c->world_look[1].model[0] && outfit_bit_on(c->world_when_flag) && world_model_ready(c, 1))
            return &c->world_look[1];
        if (world_model_ready(c, 0))
            return &c->world_look[0];
    }
    return NULL;
}

/* Why the game's own figure walks, for the log (out: 160 bytes). */
static void world_model_why_not(char *out)
{
    char bit[16];
    int i;

    for (i = 0; i < ROSTER_MAX; i++) {
        const struct new_character *c = &new_characters[i];
        const BYTE *party = (const BYTE *)WM_ADDR_PARTY;

        if (!c->defined || !c->world_look[0].model[0] || !outfit_bit_on(c->world_lead_flag))
            continue;
        forget_flag_text(c->world_lead_flag, bit);
        if (new_character(party[0]) == c || new_character(party[1]) == c || new_character(party[2]) == c)
            wsprintfA(out, "save bit %s is on, but the files of character %d are not used (see the line about them)", bit, character_file_id(c));
        else
            wsprintfA(out, "save bit %s is on, but character %d is not in the party", bit, character_file_id(c));
        return;
    }
    lstrcpyA(out, "no character's world_model_lead bit is on");
}

static void world_model_key(const struct world_look *look, char *out)
{
    out[0] = 0;
    if (look)
        wsprintfA(out, "%s %s", look->model, look->moves);
}

/* Chained behind 00768b5f. */
static void __cdecl world_model_load_hook(int number)
{
    static char skeleton[16], movement[WM_MOVEMENTS][12];
    static const char *list[WM_MOVEMENTS];
    void (__cdecl *next)(int) = (void (__cdecl *)(int))wm_next_load;
    DWORD *record = (DWORD *)WM_ADDR_RECORD;
    struct new_character *c;
    struct world_look *look = world_model_wanted(&c);
    char say[sizeof wm_said];
    int stock = look ? world_model_stock(look->model) : -1, i;

    if (look && stock < 0 && !world_model_still(look)) {
        log_line("character %d: %s; it was there before: %s.HRC is not used until the character file is read again", character_file_id(c), wm_problem, look->model);
        look->found = -1;
        look = NULL;
    }
    if (look && stock < 0) {
        DWORD old_skeleton = record[1], old_list = record[4];

        wsprintfA(skeleton, "/%s.hrc", look->model);
        record[1] = (DWORD)skeleton;
        if (look->moves[0]) {
            for (i = 0; i < WM_MOVEMENTS; i++) {
                world_model_movement(look->moves, i, movement[i]);
                lstrcatA(movement[i], ".a");
                list[i] = movement[i];
            }
            record[4] = (DWORD)list;
        }
        next(0);
        record[1] = old_skeleton;
        record[4] = old_list;
        if (!*(const DWORD *)WM_ADDR_SKELETON) {        /* there, and the game's loader refused it: not asked again until the file is read again */
            log_line("character %d: the game could not load %s.HRC: the game's own figure walks", character_file_id(c), look->model);
            look->found = -1;
            look = NULL;
            next(number);
        }
    } else
        next(stock >= 0 ? stock : number);
    world_model_key(look, wm_now);
    if (look) {
        char bit[16];

        forget_flag_text(c->world_lead_flag, bit);
        wsprintfA(say, "world map: character %d walks as %s.HRC, because save bit %s is on and it is in the party", character_file_id(c), look->model, bit);
    } else {
        lstrcpyA(say, "world map: the game's own figure walks, because ");
        world_model_why_not(say + lstrlenA(say));
    }
    if (lstrcmpA(say, wm_said)) {
        lstrcpyA(wm_said, say);
        log_line("%s", say);
    }
}

/* Chained behind 0074fd79: the menu was left on the map. */
static void __cdecl world_model_sync_hook(void)
{
    struct new_character *c;
    char want[sizeof wm_now];
    int i;

    ((void (__cdecl *)(void))wm_next_sync)();
    world_model_key(world_model_wanted(&c), want);
    if (lstrcmpA(want, wm_now))
        for (i = 0; i < 3; i++)
            ((BYTE *)WM_ADDR_LOADED)[i] = 0xff;      /* loaded again at the next asking, as after the game's own change of figure */
}

/* At the start, and after a Re-init of the files: what the keys came to, and the two hooks when the first key is met. */
static void world_model_start(void)
{
    static const BYTE load_before[5] = { 0x0f, 0xbf, 0x45, 0x08, 0x50 }, load_after[9] = { 0x83, 0xc4, 0x04, 0xc7, 0x05, 0xac, 0xa8, 0xe3, 0x00 };
    static const BYTE sync_before[3] = { 0x83, 0xc4, 0x08 }, sync_after[1] = { 0xe8 };
    static const BYTE routine[16] = { 0x55, 0x8b, 0xec, 0x81, 0xec, 0x34, 0x04, 0x00, 0x00, 0x56, 0x57, 0xe8, 0x03, 0xcb, 0xf1, 0xff };
    static const BYTE lent[20] = { 0xc7, 0x05, 0x60, 0xd1, 0xe2, 0x00, 0xd0, 0xb3, 0x96, 0x00, 0xc7, 0x05, 0x64, 0xd1, 0xe2, 0x00, 0x01, 0x00, 0x00, 0x00 };
    static const BYTE mark[7] = { 0xc6, 0x05, 0xfa, 0xb0, 0xe3, 0x00, 0xff };
    int i, any = 0;

    for (i = 0; i < ROSTER_MAX; i++) {
        struct new_character *c = &new_characters[i];
        char bit[16], lead[16];

        if (!c->defined)
            continue;
        if (c->world_look[0].model[0] && c->world_lead_flag == FORGET_FLAG_NONE) {
            log_line("character %d: world_model is not used: the character has no world_model_lead (BANK:BYTE.BIT, the save bit the story turns on while this character leads); the game's own figure walks", character_file_id(c));
            c->world_look[0].model[0] = c->world_look[1].model[0] = 0;
            c->world_when_flag = FORGET_FLAG_NONE;
        }
        if (!c->world_look[0].model[0] && c->world_lead_flag != FORGET_FLAG_NONE) {
            log_line("character %d: world_model_lead is not used: the character has no world_model (the figure to show)", character_file_id(c));
            c->world_lead_flag = FORGET_FLAG_NONE;
        }
        if (c->world_look[1].model[0] && !c->world_look[0].model[0]) {
            log_line("character %d: world_model_when is not used: the character has no world_model (the figure while the bit is off)", character_file_id(c));
            c->world_look[1].model[0] = 0;
            c->world_when_flag = FORGET_FLAG_NONE;
        }
        if (!c->world_look[0].model[0])
            continue;
        any++;
        if (c->world_look[1].model[0] && !c->world_look[1].moves[0] && world_model_stock(c->world_look[1].model) < 0)
            lstrcpyA(c->world_look[1].moves, c->world_look[0].moves);       /* the same movements for both looks */
        forget_flag_text(c->world_lead_flag, lead);
        if (c->world_look[1].model[0]) {
            forget_flag_text(c->world_when_flag, bit);
            log_line("character %d: world_model: on the world map it walks as %s.HRC while save bit %s is on and it is in the party, as %s.HRC while save bit %s is on too (looked at when the map is entered)",
                     character_file_id(c), c->world_look[0].model, lead, c->world_look[1].model, bit);
        } else
            log_line("character %d: world_model: on the world map it walks as %s.HRC while save bit %s is on and it is in the party (looked at when the map is entered)", character_file_id(c), c->world_look[0].model, lead);
    }
    if (!any || wm_load_live || wm_tried)
        return;
    wm_tried = TRUE;
    if (*(const BYTE *)WM_SITE_LOAD != 0xe8 || !bytes_are(WM_SITE_LOAD - 5, load_before, 5) || !bytes_are(WM_SITE_LOAD + 5, load_after, 9) ||
        *(const BYTE *)WM_SITE_SYNC != 0xe8 || !bytes_are(WM_SITE_SYNC - 3, sync_before, 3) || !bytes_are(WM_SITE_SYNC + 5, sync_after, 1) ||
        !bytes_are(WM_FN_LOAD, routine, 16) || !bytes_are(WM_AT_RECORD, lent, 20) || !bytes_are(WM_AT_MARK, mark, 7) ||
        ((const DWORD *)WM_ADDR_RECORD)[2] != WM_MOVEMENTS) {
        log_line("world_model: REFUSED: the game's loading of the walking figure (00768b5f, 0074fd79, 00759a65, 00768bb6, 0096b3d0) is not the game's own: the game's figures walk");
        return;
    }
    wm_load_live = patch_call_chained(WM_SITE_LOAD, WM_FN_LOAD, world_model_load_hook, &wm_next_load);
    wm_sync_live = wm_load_live && patch_call_chained(WM_SITE_SYNC, WM_FN_SYNC, world_model_sync_hook, &wm_next_sync);
    log_line("world_model: %s", !wm_load_live ? "NOT on: the game's code could not be written" : wm_sync_live ? "on: the walking figure's loading (00768b5f) goes through this DLL, and a change of the party in the map's menu is seen (0074fd79)" :
             "on, but a change of the party in the map's menu shows only when the map is entered again (0074fd79 could not be written)");
}
