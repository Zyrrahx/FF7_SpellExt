/* ==== OPTION MODELS: BEGIN ==== another look of an enemy or of an effect's skinned model, given by a mod's option
   (tools/work/vertex_style/switch/READY.md)

   An option of the mod (a ModFolder with ActiveWhen in mod.xml) may hold, beside the magic\ files FFNx asks for itself,
       enemies\<folder>\model\..  and  enemies\<folder>\model_x<F>\da      (else SpellExtConfig\enemies\<folder>\..)
       effects\<name>.SKN, .MRF                                            (else SpellExtConfig\effects\..)
   7th Heaven serves them as <game>\direct\enemies\.. and <game>\direct\effects\.., to an open with the wide CreateFile and to
   nothing else (the open of read_character_ai_file): so every question here is such an open, never GetFileAttributes.

   One figure comes whole from one place. An enemy is judged when its folder is given a pool number (om_figure_look): the
   option's folder must hold the skeleton aa and every file it lists, and its movements must fit: as many in da (and in the
   da of the frame factor in use) as aa says, and no fewer than SpellExtConfig's own figure has, whose movements the enemy's
   scripts and the scene name by number. Then every file of it, model.skin and parts.ini too, is the option's, and one it lacks is
   missing: SpellExtConfig's is never put beside it. Else nothing of it is used and one line says why. An effect's skeleton or
   morph file goes with the .P that is served for it: it is taken when both have the same number of vertices (native_morph_place).
   SpellExtConfig's figure stays needed: a scene is judged by it as before (en_model_check), so an option can stop no battle.

   No option, or a folder without these files: one failed open for each figure, no line, and everything as before. */
#define OM_DIRECT               "direct\\"
#define OM_AA_MOST              (0x34 + 12 * 600)   /* a skeleton's header and bones, all that is looked at */
#define OM_LOG_MOST             200
#define OM_PATH_ROOM            (MAX_PATH + 200)

static char *read_whole_file(const char *name, DWORD *size);
static void mp_again(int index);        /* (model parts) */

/* OPTION MODELS PURE BEGIN  (no Win32 call inside: tested natively) */
static DWORD om_dword(const BYTE *p)
{
    return (DWORD)p[0] | (DWORD)p[1] << 8 | (DWORD)p[2] << 16 | (DWORD)p[3] << 24;
}

/* A skeleton file's first bytes (`got` of its `size`): NULL, or why the game could not read it (en_model_check's rule). */
static const char *om_aa_bad(const BYTE *h, DWORD got, DWORD size)
{
    if (size < 0x34 || got < 0x34)
        return "its aa is shorter than a skeleton's header";
    if (om_dword(h + 0x0c) > 600 || om_dword(h + 0x18) > 10 || om_dword(h + 0x24) > 16 || got < 0x34 + 12 * om_dword(h + 0x0c))
        return "its aa is not a battle skeleton the game can read";
    return NULL;
}

/* The nth file a sound skeleton names, its two letters in `suffix`: ab, da, the textures from ac, each bone's part from am,
   the weapons from ck. 1: a file; 0: a bone without a part; -1: past the last. */
static int om_aa_file(const BYTE *h, DWORD n, char *suffix)
{
    DWORD bones = om_dword(h + 0x0c), textures = om_dword(h + 0x18), weapons = om_dword(h + 0x24), k;

    if (n < 2)
        k = n ? 3 * 26 : 1;
    else if ((n -= 2) < textures)
        k = 2 + n;
    else if ((n -= textures) < bones) {
        if (!om_dword(h + 0x34 + 12 * n + 8))
            return 0;
        k = 12 + n;
    } else if ((n -= bones) < weapons)
        k = 2 * 26 + 10 + n;
    else
        return -1;
    suffix[0] = (char)('a' + k / 26);
    suffix[1] = (char)('a' + k % 26);
    suffix[2] = 0;
    return 1;
}

/* How many movements a skeleton has: its own and its weapons' (da begins with the same number). */
static DWORD om_aa_movements(const BYTE *h)
{
    return om_dword(h + 0x1c) + om_dword(h + 0x28);
}
/* OPTION MODELS PURE END */

static volatile LONG om_figure[ENEMIES_POOL_COUNT];     /* 1: this pool number's files are the option's, all of them */
static LONG om_logged;

static BOOL om_say(void)
{
    return InterlockedIncrement(&om_logged) <= OM_LOG_MOST;
}

/* <game>\direct\ (with nothing after it) into `path`; its length, 0 when it cannot be had. */
static DWORD om_folder(char *path)
{
    DWORD n = GetModuleFileNameA(NULL, path, MAX_PATH);

    if (n == 0 || n >= MAX_PATH) {
        path[0] = 0;
        return 0;
    }
    while (n > 0 && path[n - 1] != '\\' && path[n - 1] != '/')
        n--;
    lstrcpyA(path + n, OM_DIRECT);
    return n + (DWORD)lstrlenA(OM_DIRECT);
}

/* <game>\direct\<relative> into `path` (OM_PATH_ROOM); FALSE when it does not fit. */
static BOOL om_path(char *path, const char *relative)
{
    DWORD n = om_folder(path);

    if (!n || n + (DWORD)lstrlenA(relative) >= OM_PATH_ROOM)
        return FALSE;
    lstrcpyA(path + n, relative);
    return TRUE;
}

/* A path om_path made, from its "direct\" on, for the log; NULL: another path. */
static const char *om_shown(const char *path)
{
    char folder[OM_PATH_ROOM];
    DWORD n = om_folder(folder), i;

    for (i = 0; i < n; i++)
        if (path[i] != folder[i])
            return NULL;
    return n ? path + n - lstrlenA(OM_DIRECT) : NULL;
}

/* An open of such a path in the caller's own way, but by the wide call, the one a mod manager answers. */
static HANDLE om_open_as(const char *path, DWORD access, DWORD share, LPSECURITY_ATTRIBUTES security, DWORD disposition, DWORD flags,
                         HANDLE template_file)
{
    WCHAR wide[OM_PATH_ROOM];
    HANDLE file;
    int i;

    for (i = 0; path[i] && i < OM_PATH_ROOM - 1; i++)
        wide[i] = (BYTE)path[i];
    wide[i] = 0;
    file = CreateFileW(wide, access, share, security, disposition, flags, template_file);
    return file ? file : INVALID_HANDLE_VALUE;
}

static HANDLE om_open(const char *relative, DWORD *size)
{
    char path[OM_PATH_ROOM];
    HANDLE file = INVALID_HANDLE_VALUE;

    if (om_path(path, relative))
        file = om_open_as(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, 0, NULL);
    *size = file == INVALID_HANDLE_VALUE ? 0 : GetFileSize(file, NULL);
    return file;
}

/* Up to `most` first bytes of the option's file `relative`: how many (0: it cannot be read), or -1: none is served. */
static int om_read(const char *relative, BYTE *to, DWORD most, DWORD *size)
{
    HANDLE file = om_open(relative, size);
    DWORD want = *size < most ? *size : most, got = 0;

    if (file == INVALID_HANDLE_VALUE)
        return -1;
    if (*size == INVALID_FILE_SIZE || !ReadFile(file, to, want, &got, NULL) || got != want)
        got = 0;
    CloseHandle(file);
    return (int)got;
}

static BOOL om_there(const char *relative)
{
    DWORD size;
    HANDLE file = om_open(relative, &size);

    if (file == INVALID_HANDLE_VALUE)
        return FALSE;
    CloseHandle(file);
    return TRUE;
}

/* As read_whole_file, from the option. */
static char *om_read_whole(const char *relative, DWORD *size)
{
    HANDLE file = om_open(relative, size);
    char *text = NULL;
    DWORD got = 0;

    if (file == INVALID_HANDLE_VALUE)
        return NULL;
    if (*size != INVALID_FILE_SIZE)
        text = VirtualAlloc(NULL, *size + 1, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (text && (!ReadFile(file, text, *size, &got, NULL) || got != *size)) {
        VirtualFree(text, 0, MEM_RELEASE);
        text = NULL;
    }
    CloseHandle(file);
    return text;
}

/* Whether the da at `relative` has `movements` movements: 1, 0, or -1: it is not there. */
static int om_da_fits(const char *relative, DWORD movements)
{
    BYTE count[4];
    DWORD size;
    int got = om_read(relative, count, 4, &size);

    return got < 0 ? -1 : got == 4 && om_dword(count) == movements;
}

/* (enemies_model_assign) Pool number `index` is given `folder`: does the option hold that figure, whole? */
static void om_figure_look(int index, const char *folder)
{
    static BYTE aa[OM_AA_MOST];
    char relative[MAX_PATH], suffix[3];
    const char *problem = NULL;
    char *own, detail[8];
    DWORD size = 0, own_size = 0, n, files = 1;
    int got, is, x = -1, factor = battle_frame_factor;

    om_figure[index] = 0;
    if (!folder[0] || !enemies_model_path("", folder, "aa", relative, sizeof relative) || (got = om_read(relative, aa, sizeof aa, &size)) < 0)
        return;
    detail[0] = 0;
    problem = got ? om_aa_bad(aa, (DWORD)got, size) : "its aa cannot be read";
    for (n = 0; !problem && (is = om_aa_file(aa, n, suffix)) >= 0; n++) {
        if (!is)
            continue;
        if (!enemies_model_path("", folder, suffix, relative, sizeof relative) || !om_there(relative)) {
            problem = "it lacks a file its skeleton needs: ";
            lstrcpyA(detail, suffix);
        }
        files++;
    }
    if (!problem && enemies_model_path("", folder, "da", relative, sizeof relative) && om_da_fits(relative, om_aa_movements(aa)) != 1)
        problem = "its da has not as many movements as its aa says (two versions mixed?)";
    if (!problem && factor > 1 && enemies_model_x_path("", folder, factor, "da", relative, sizeof relative) &&
        (x = om_da_fits(relative, om_aa_movements(aa))) == 0)
        problem = "the da of its model_x folder has not as many movements as its aa says (two versions mixed?)";
    if (!problem && enemies_model_path("", folder, "aa", relative, sizeof relative) && (own = read_whole_file(relative, &own_size)) != NULL) {
        if (own_size >= 0x34 && om_aa_movements((const BYTE *)own) > om_aa_movements(aa))
            problem = "it has fewer movements than SpellExtConfig's figure, for which the battle is written";
        VirtualFree(own, 0, MEM_RELEASE);
    }
    if (problem) {
        if (om_say())
            log_line("enemies: <game>\\direct\\enemies\\%s (a mod's option) is NOT used: %s%s: the whole figure is SpellExtConfig's", folder, problem, detail);
        return;
    }
    om_figure[index] = 1;
    if (om_say()) {
        BOOL skin = enemies_model_path("", folder, "model.skin", relative, sizeof relative) && om_there(relative);
        BOOL parts = enemies_model_path("", folder, "parts.ini", relative, sizeof relative) && om_there(relative);

        log_line("enemies: enemies\\%s is taken whole from <game>\\direct (a mod's option), nothing of it from SpellExtConfig: %lu files, %lu movements; model.skin %s, parts.ini %s%s",
                 folder, files, om_aa_movements(aa), skin ? "yes" : "no", parts ? "yes" : "no",
                 factor <= 1 ? "" : x == 1 ? ", its own da for the frame rate" : ", no da for the frame rate");
    }
}

/* enemies_model_file for a figure of the option's: the same answer and the same lines, from its folder. */
static BOOL om_model_file(int index, const char *folder, const char *suffix, const char *bare, const char *who, char *path)
{
    char relative[MAX_PATH];
    int factor = battle_frame_factor;

    if (factor > 1 && suffix[0] == 'd' && suffix[1] == 'a') {
        if (enemies_model_x_path("", folder, factor, suffix, relative, sizeof relative) && om_there(relative) && om_path(path, relative))
            return TRUE;
        if (!enemies_bit(enemies_x_missing_bits, index, TRUE) && InterlockedIncrement(&enemies_x_missing_logged) <= ENEMIES_X_MISSING_LOG_MAX)
            log_line("enemies: model file %s: <game>\\direct\\enemies\\%s\\model_x%d\\da is missing (the battle animations are x%d): its own model\\da is served, so model %d's animations are the original frames",
                     bare, folder, factor, factor, ENEMIES_POOL_FIRST + index);
    }
    if (enemies_model_path("", folder, suffix, relative, sizeof relative) && om_there(relative) && om_path(path, relative))
        return TRUE;
    if (suffix[0] == 'a' && suffix[1] == 'a')
        return FALSE;                   /* the skeleton: the caller drops the figure, with a line (om_figure_dropped) */
    if (!enemies_bit(enemies_missing_bits, index * ENEMIES_SUFFIXES + (suffix[0] - 'a') * 26 + (suffix[1] - 'a'), TRUE) &&
        InterlockedIncrement(&enemies_missing_logged) <= ENEMIES_MISSING_LOG_MAX)
        log_line("enemies: model file %s: <game>\\direct\\%s is MISSING (model %d is served from there); %s looks for %s itself",
                 bare, relative, ENEMIES_POOL_FIRST + index, who, bare);
    return FALSE;
}

/* `bare` is not there, or its open failed: TRUE when it was the skeleton of an option's figure, the first file asked of a
   model. The figure is SpellExtConfig's from here (parts.ini read again), and the caller asks anew. */
static BOOL om_figure_dropped(const char *bare)
{
    char suffix[3];
    int index = enemies_model_index(bare, ENEMIES_POOL_FIRST, ENEMIES_POOL_COUNT, suffix);

    if (index < 0 || !om_figure[index] || suffix[0] != 'a' || suffix[1] != 'a')
        return FALSE;
    om_figure[index] = 0;
    if (om_say())
        log_line("enemies: <game>\\direct\\enemies\\%s: its skeleton was there but does not open now: the whole figure is SpellExtConfig's", enemies_models[index]);
    mp_again(index);
    return TRUE;
}

/* model.skin and parts.ini (`relative`: enemies\<folder>\model\..) from where the figure of pool number `index` comes. */
static char *om_model_text(int index, const char *relative, DWORD *size, const char **from)
{
    BOOL option = om_figure[index] != 0;
    char *text = option ? om_read_whole(relative, size) : read_whole_file(relative, size);

    if (text)
        *from = option ? "<game>\\direct\\" : "SpellExtConfig\\";
    return text;
}
/* ==== OPTION MODELS: END ==== */
