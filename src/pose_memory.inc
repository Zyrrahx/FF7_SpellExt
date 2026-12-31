/* ==== POSE MEMORY: BEGIN ==== the morph files (.MRF, a model's poses) in memory only while an effect needs them
   (effect_pose_memory in the game file; tools/work/pose_memory/DESIGN.md)

   At a reading of the scripts (start-up, "Re-init .ini files") each named file is opened, its size and its 32-byte header are
   checked and it is closed again: what judges a script (native_script_morphs). Its sets are read into memory by
   native_poses_take, when its effect is about to play: at the end of native_load, where the effect's models are loaded, before
   its first frame. There every value is checked, each time the file is read.

   Who holds them. A file's block belongs to this table (nfx_morph.data), nobody keeps a pointer into it: native_morph_write
   copies the positions of the frame into the model's own vertices and is done, so a block may be freed between any two calls.
   "In use" is never counted, it is looked at: the files of the effect that starts, of the running cast and of every running
   loop (native_poses_in_use), if that effect's own files are loaded in this battle: what a battle before this one left marked
   as running draws nothing any more. There is nothing to give back when an effect ends, whatever ended it.

   At most effect_pose_memory is in memory at once. Room is made by freeing files that are not in use, the longest unused first.
   What still finds no room, or cannot be read, is not drawn: the lines of that file are left out (native_draw_models, and
   native_morph_write writes nothing), the rest of the effect plays with its hits, its sounds and its end, and one line says so.
   After the battle everything is freed (native_poses_free). */
#define POSE_MB             64              /* effect_pose_memory without a line: the megabytes all files together had before */
#define POSE_MB_LEAST       16              /* the largest file there can be (NFX_MORPH_FILE_BYTES) always fits */
#define POSE_MB_MOST        512             /* of the 1488 MiB the game had free in a battle (measured, 2026-12-26) about 1000 stay */
#define POSE_LINES          60              /* a battle */
#define POSE_ROOM(bytes)    (((bytes) + 0xffffu) & ~0xffffu)    /* what VirtualAlloc takes of the address space: whole 64 KiB */
typedef char pose_least_check[POSE_MB_LEAST * 0x100000u >= POSE_ROOM(NFX_MORPH_FILE_BYTES) ? 1 : -1];

static int pose_mb = POSE_MB;               /* effect_pose_memory */
static DWORD pose_readings;                 /* (effect skin) */
static DWORD pose_held;                     /* bytes in memory now (POSE_ROOM of each file's) */
static struct { DWORD most, reads, freed, left_out; int lines; } pose_battle;

static void native_poses_key_begin(void)
{
    pose_mb = POSE_MB;
}

/* effect_pose_memory's value: a whole number of megabytes, MB after it or not. FALSE: it is not, the default is used. */
static BOOL native_poses_key(char *value, char *stop)
{
    char *p = value;
    DWORD n = 0;
    BOOL ok = stop - value <= 12 && parse_number(&p, stop, &n) && p - value <= 6;

    while (ok && p < stop && is_space(*p))
        p++;
    ok = ok && (p == stop || word_is(p, stop, "mb")) && n >= POSE_MB_LEAST && n <= POSE_MB_MOST;
    pose_mb = ok ? (int)n : POSE_MB;
    return ok;
}

static BOOL pose_say(void)
{
    return pose_battle.lines++ < POSE_LINES;
}

/* Morph file m opened, its size in *size: INVALID_HANDLE_VALUE if it is not there. */
static HANDLE native_morph_open(const struct nfx_morph *m, char *path, DWORD *size)
{
    HANDLE file;

    if (m->served) {                    /* (option models) */
        lstrcpyA(path, "effects\\");
        lstrcatA(path, m->name);
        return om_open(path, size);
    }
    lstrcpyA(path, config_dir);
    lstrcatA(path, "effects\\");
    lstrcatA(path, m->name);
    file = CreateFileA(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    *size = file == INVALID_HANDLE_VALUE ? 0 : GetFileSize(file, NULL);
    return file;
}

/* (option models) Before file m is judged: whose is it, a mod's option's (<game>\direct\effects) or SpellExtConfig's? It goes with the
   .P that is served for `model`, the first line naming it: the option's is taken when both have as many vertices. Its reader,
   its judge and its read-ahead then all see that one. Nothing served: SpellExtConfig's, without a word. */
static void native_morph_place(struct nfx_morph *m, const char *model)
{
    char relative[EFFECT_NAME_MAX + 16], p_name[EFFECT_NAME_MAX], asked[EFFECT_NAME_MAX + 4];
    BYTE head[NFX_MORPH_HEADER], p_head[NATIVE_P_HEAD];
    DWORD size;
    int got, verts = -1, p_verts = -1;

    lstrcpyA(relative, "effects\\");
    lstrcatA(relative, m->name);
    if ((got = om_read(relative, head, sizeof head, &size)) < 0)
        return;
    if (got == sizeof head)             /* (both kinds of file have it at +12) */
        verts = (int)effect_dword(head + 12);
    native_model_p_file(model, p_name);
    effect_asked_name(p_name, asked);
    if (native_rsd_text(asked, (char *)p_head, NATIVE_P_HEAD) == NATIVE_P_HEAD)
        p_verts = (int)effect_dword(p_head + 0xc);
    m->served = verts >= 0 && verts == p_verts;
    if (m->served)
        log_line("native effects: effects\\%s is taken from <game>\\direct (a mod's option), not from SpellExtConfig: it goes with %s, %d vertices", m->name, asked, verts);
    else
        log_line("native effects: <game>\\direct\\effects\\%s (a mod's option) is NOT used: it does not go with the %s that is served (%d and %d vertices; -1: not read): SpellExtConfig's is taken",
                 m->name, asked, verts, p_verts);
}

/* (option models) (file warm) File m's place noted for the read-ahead: the option's by its open handle, as a magic file's. */
static void native_morph_warm(const struct nfx_morph *m)
{
    char relative[EFFECT_NAME_MAX + 16];
    DWORD size;
    HANDLE file;

    if (!m->served) {
        warm_learn_pose(m->name);
        return;
    }
    lstrcpyA(relative, "effects\\");
    lstrcatA(relative, m->name);
    file = om_open(relative, &size);
    if (file == INVALID_HANDLE_VALUE)
        return;
    warm_note_handle(file, m->name);
    CloseHandle(file);
    warm_learn(m->name, NULL);
}

/* (fx morph) Morph file m judged (once a reading, by the first script naming it): there, at most 16 MiB, a sound header, the
   size its counts give. m->state 1 and its counts, or -1 and m->why (a refusal of every script naming it; logged here, once).
   Its values are looked at when it is read into memory (native_pose_read). */
static void native_morph_judge(struct nfx_morph *m)
{
    char path[MAX_PATH + 96];
    BYTE header[NFX_MORPH_HEADER];
    DWORD size, want, got = 0;
    int verts = 0, sets = 0;
    const char *why = NULL;
    HANDLE file = native_morph_open(m, path, &size);

    m->state = -1;
    if (file == INVALID_HANDLE_VALUE) {
        m->why = m->skin ? "the skeleton file (skin=) is not found in SpellExtConfig\\effects" : "the morph file (morph=) is not found in SpellExtConfig\\effects";
        log_line("native effects: %s file %s: not found", m->skin ? "skeleton" : "morph", path);
        return;
    }
    if (m->skin) {                      /* (effect skin) */
        native_skin_judge(m, file, size);
        CloseHandle(file);
        return;
    }
    want = size < NFX_MORPH_HEADER ? size : NFX_MORPH_HEADER;
    if (size == INVALID_FILE_SIZE)
        why = "the morph file (morph=) cannot be read";
    else if (size > NFX_MORPH_FILE_BYTES)
        why = "the morph file (morph=) is larger than 16 MiB";
    else if (!ReadFile(file, header, want, &got, NULL) || got != want)
        why = "the morph file (morph=) cannot be read";
    else
        why = nfx_morph_header(header, size, &verts, &sets);
    CloseHandle(file);
    if (why) {
        m->why = why;
        log_line("native effects: morph file effects\\%s (%lu bytes): %s", m->name, size, why);
        return;
    }
    m->state = 1;
    m->bytes = size;
    m->verts = verts;
    m->sets = sets;
    log_line("native effects: morph file effects\\%s: %d vertex set(s) of %d vertices (%lu KiB)", m->name, sets, verts, size / 1024);
}

/* The morph file of the script's file entry k, or NULL. */
static struct nfx_morph *native_pose_file(const struct nfx_script *s, int k)
{
    return s->file[k].morph >= 0 && s->file[k].morph < nfx_morph_count && nfx_morphs[s->file[k].morph].state > 0
           ? &nfx_morphs[s->file[k].morph] : NULL;
}

/* The files of effect e marked (each one's `mark` = the clock): the bytes they take together, a file once. */
static DWORD native_poses_mark(int e)
{
    const struct nfx_script *s = &nfx_scripts[e];
    DWORD bytes = 0;
    int k;

    for (k = 0; k < s->file_count; k++) {
        struct nfx_morph *m = native_pose_file(s, k);

        if (m && m->mark != nfx_morph_clock) {
            m->mark = nfx_morph_clock;
            bytes += POSE_ROOM(m->bytes);
        }
    }
    return bytes;
}

/* After a script is read: a line if it can never have all its poses at once. */
static void native_poses_note(int e)
{
    DWORD need;

    nfx_morph_clock++;
    need = native_poses_mark(e);
    if (need > (DWORD)pose_mb * 0x100000u)
        log_line("native effect %04lx: (note) its poses take %lu MB together, effect_pose_memory is %d: some of its models will not be drawn (raise the key in FF7_SpellExt_Game.ini)",
                 effect_copies[e].number, (need + 0xfffffu) >> 20, pose_mb);
}

static void native_poses_report(void)
{
    DWORD bytes = 0;
    int i, sound = 0;

    if (!nfx_morph_count)
        return;                         /* (a reading without one logs as before) */
    for (i = 0; i < nfx_morph_count; i++)
        if (nfx_morphs[i].state > 0)
            sound++, bytes += nfx_morphs[i].bytes >> 10;
    log_line("native effects: %d morph file(s) named, %d sound (%lu KiB of vertex sets); each is read when its effect plays, at most %d MB in memory at once (effect_pose_memory)",
             nfx_morph_count, sound, bytes, pose_mb);
}

static void native_pose_free(struct nfx_morph *m)
{
    if (m->data) {
        VirtualFree((void *)m->data, 0, MEM_RELEASE);
        m->data = NULL;
        pose_held -= POSE_ROOM(m->bytes);
    }
}

/* The file longest unused, of those not marked, freed. FALSE: there is none. */
static BOOL native_pose_free_oldest(void)
{
    struct nfx_morph *oldest = NULL;
    int i;

    for (i = 0; i < nfx_morph_count; i++)
        if (nfx_morphs[i].data && nfx_morphs[i].mark != nfx_morph_clock &&
            (!oldest || nfx_morph_clock - nfx_morphs[i].used > nfx_morph_clock - oldest->used))
            oldest = &nfx_morphs[i];
    if (!oldest)
        return FALSE;
    native_pose_free(oldest);
    pose_battle.freed++;
    return TRUE;
}

/* Every file freed: no task draws any more. The battle's line, if it read any. */
static void native_poses_free(void)
{
    int i;

    for (i = 0; i < nfx_morph_count; i++)
        native_pose_free(&nfx_morphs[i]);
    native_skins_let_go();              /* (effect skin) */
    if (pose_battle.reads || pose_battle.left_out)
        log_line("effect poses: the battle had at most %lu KiB of them in memory (effect_pose_memory = %d: %lu KiB); %lu file(s) read, %lu freed to make room, %lu left out; all freed now",
                 pose_battle.most / 1024, pose_mb, (DWORD)pose_mb * 1024, pose_battle.reads, pose_battle.freed, pose_battle.left_out);
    pose_battle.most = pose_battle.reads = pose_battle.freed = pose_battle.left_out = 0;
    pose_battle.lines = 0;
}

/* A battle starts that does not come through native_battle_start (no new character, so perhaps no enemies = on either, whose hook
   frees at the battle's end). Nothing plays yet; what is marked as running is the last battle's (its group is not loaded in this
   one's manager), or goes on. */
static void native_poses_free_idle(void)
{
    int i;

    for (i = 0; i < NATIVE_LOOPS_MAX; i++)
        if (native_loops[i].on && native_group_now(native_loops[i].effect))
            return;
    if (!native_play.running || !native_group_now(native_play.effect))
        native_poses_free();
}

/* (native_scripts_forget) The morph files of the last reading forgotten. */
static void native_morphs_forget(void)
{
    native_poses_free();
    nfx_morph_count = 0;
    native_skins_forget();              /* (effect skin) */
}

/* Morph file m read into memory and every value checked. NULL and m->data, or why not (nothing kept). It must still be the file
   the scripts were judged by: the same size, the same counts. */
static const char *native_pose_read(struct nfx_morph *m)
{
    static char value[160];
    char path[MAX_PATH + 96];
    DWORD size, got = 0, bad;
    int verts = 0, sets = 0;
    BYTE *data = NULL;
    const char *why = NULL;
    HANDLE file = native_morph_open(m, path, &size);

    if (file == INVALID_HANDLE_VALUE)
        return "it cannot be opened (gone since start-up, or another program has it)";
    if (size != m->bytes)
        why = "it is another size than when the scripts were read (Re-init .ini files reads them again)";
    while (!why && !(data = VirtualAlloc(NULL, size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE)))
        if (!native_pose_free_oldest())
            why = "there is no memory for it";
    if (!why && (!ReadFile(file, data, size, &got, NULL) || got != size))
        why = "it cannot be read";
    CloseHandle(file);
    if (!why && m->skin)
        why = native_skin_sound(m, data, size);         /* (effect skin) */
    else if (!why && (nfx_morph_header(data, size, &verts, &sets) || verts != m->verts || sets != m->sets))
        why = "it is another file than when the scripts were read (Re-init .ini files reads them again)";
    if (!why && !m->skin && (bad = nfx_morph_values_bad(data + NFX_MORPH_HEADER, (DWORD)sets * (DWORD)verts * 3u)) != 0) {
        wsprintfA(value, "set %lu, vertex %lu, value %lu (0 x, 1 y, 2 z) is %08lx, not a finite number below 2097152",
                  (bad - 1) / 3u / (DWORD)verts, (bad - 1) / 3u % (DWORD)verts, (bad - 1) % 3u,
                  effect_dword(data + NFX_MORPH_HEADER + 4 * (bad - 1)));
        why = value;
    }
    if (why) {
        if (data)
            VirtualFree(data, 0, MEM_RELEASE);
        return why;
    }
    m->data = data;
    m->reading = ++pose_readings;       /* (effect skin) a copy of an earlier reading is known by it */
    pose_held += POSE_ROOM(size);
    if (pose_held > pose_battle.most)
        pose_battle.most = pose_held;
    pose_battle.reads++;
    return NULL;
}

/* The files of the running cast and the running loops marked, of those whose group is loaded in this battle (native_group_now). */
static void native_poses_in_use(void)
{
    int i;

    if (native_play.running && native_play.generation == native_generation && native_group_now(native_play.effect))
        native_poses_mark(native_play.effect);
    for (i = 0; i < NATIVE_LOOPS_MAX; i++)
        if (native_loops[i].on && native_loops[i].generation == native_generation && native_group_now(native_loops[i].effect))
            native_poses_mark(native_loops[i].effect);
}

/* The bytes in memory of the marked files. */
static DWORD native_poses_kept(void)
{
    DWORD bytes = 0;
    int i;

    for (i = 0; i < nfx_morph_count; i++)
        if (nfx_morphs[i].data && nfx_morphs[i].mark == nfx_morph_clock)
            bytes += POSE_ROOM(nfx_morphs[i].bytes);
    return bytes;
}

static DWORD pose_ticks(void)
{
    LARGE_INTEGER t;

    return QueryPerformanceCounter(&t) ? t.u.LowPart : 0;
}

/* Effect e is about to play: its poses read into memory, those that are not there. Never fails: what cannot be had is not drawn.
   `last`: nothing asks again before its first frame (a battle's own loop is loaded first and started after, when the loops it
   takes the place of have ended: what is missing is said, and counted, the second time). */
static void native_poses_take(int e, BOOL last)
{
    const struct nfx_script *s = &nfx_scripts[e];
    DWORD cap = (DWORD)pose_mb * 0x100000u, others, kept, from = pose_ticks(), ticks, freed = pose_battle.freed, bytes = 0;
    int k, there = 0, read = 0, unfit = 0, unread = 0, unfit_at = 0, unread_at = 0;
    const char *why, *unread_why = NULL;
    LARGE_INTEGER rate;

    nfx_morph_clock++;
    native_poses_in_use();
    others = native_poses_kept();
    native_poses_mark(e);
    kept = native_poses_kept();
    for (k = 0; k < s->file_count; k++) {       /* its own that are there already */
        struct nfx_morph *m = native_pose_file(s, k);

        if (m && m->asked != nfx_morph_clock && m->data)
            m->asked = m->used = nfx_morph_clock, there++;
    }
    for (k = 0; k < s->file_count; k++) {
        struct nfx_morph *m = native_pose_file(s, k);

        if (!m || m->asked == nfx_morph_clock)
            continue;                   /* (a file two lines name: once) */
        m->asked = nfx_morph_clock;
        if (kept + POSE_ROOM(m->bytes) > cap) {
            if (!unfit++)
                unfit_at = k;
            continue;                   /* (nothing is freed for what cannot fit) */
        }
        while (pose_held + POSE_ROOM(m->bytes) > cap && native_pose_free_oldest())
            ;
        if ((why = native_pose_read(m)) != NULL) {
            if (!unread++)
                unread_at = k, unread_why = why;
            continue;
        }
        m->used = nfx_morph_clock;
        kept += POSE_ROOM(m->bytes);
        bytes += m->bytes;
        read++;
    }
    ticks = pose_ticks() - from;
    if (read && pose_say()) {
        DWORD ms = QueryPerformanceFrequency(&rate) && !rate.u.HighPart && rate.u.LowPart >= 10000 ? ticks / (rate.u.LowPart / 10000) : 0;

        log_line("effect poses: native effect %04lx: %d file(s) read, %lu KiB in %lu.%lu ms (%d there already, %lu freed for room); %lu of %lu KiB in memory",
                 effect_copies[e].number, read, bytes / 1024, ms / 10, ms % 10, there, pose_battle.freed - freed, pose_held / 1024, cap / 1024);
    }
    if (!last)
        return;
    pose_battle.left_out += (DWORD)(unfit + unread);
    if (unfit && pose_say())
        log_line("effect poses: native effect %04lx: %d of its file(s) do not fit into effect_pose_memory = %d (effects that run hold %lu KiB of it): file %d (%s)%s not drawn this time, the rest of the effect plays",
                 effect_copies[e].number, unfit, pose_mb, others / 1024, unfit_at, s->file[unfit_at].name, unfit > 1 ? " and the others are" : " is");
    if (unread && pose_say())
        log_line("effect poses: native effect %04lx: effects\\%s: %s: file %d (%s)%s not drawn this time, the rest of the effect plays",
                 effect_copies[e].number, nfx_morphs[s->file[unread_at].morph].name, unread_why, unread_at, s->file[unread_at].name,
                 unread > 1 ? " and others are" : " is");
}
/* ==== POSE MEMORY: END ==== */
