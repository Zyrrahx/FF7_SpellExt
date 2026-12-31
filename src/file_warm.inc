/* ==== FILE WARM: BEGIN ==== the custom spells' files read ahead (effect_warm in the game file, on by default)

   A native effect's group of files is loaded by FUN_0068aa06 on the game's thread at the effect step (native_load), about
   3.5 s after the action's set-up. With a busy drive that load can take seconds. Here one thread of this DLL READS the
   same files beforehand and throws the bytes away: they are then in the system's file cache, and the game's own load,
   which stays where it is and as it is, finds them there. Nothing is handed to the game; a file that cannot be read
   ahead is simply loaded as before.

   Which files: a usable script's file entries, the .P each .RSD names, and (found by the thread in the .RSD's text) its
   textures, looked for beside the .RSD; (pose memory) and its morph files. When:
     - a battle starts (battle_start_party_hook): the effects the party can use now, nearest need first (warm_battle_start);
     - a spell is queued (enqueue_hook) and when its action, a limit's or an enemy's attack is set up: that effect's files,
       before anything left of the battle's list.

   Where they are: FFNx asks <game>\direct\magic\NAME and 7th Heaven answers that open with a file of a mod's folder. Its
   hooks (AppLoader.dll: CreateFileW, CreateFile2, ReadFile, CloseHandle ...) must not be entered from a second thread: one
   plain global (inDotNetCode) makes an open on any other thread skip 7th Heaven while one is inside it, so the game's own
   open at that moment would miss the mod's file. So
     - the real place of each file is asked of the handle the DLL opens anyway, on the game's thread, when the scripts'
       files are looked for (supplied_in_direct_folder: GetFinalPathNameByHandleW, not hooked);
     - the thread opens that place with ntdll's NtCreateFile, NtReadFile and NtClose, which lie below every hook. It calls
       no file function of KERNEL32, nothing of the game's or the driver's, and does not log.
   A file inside a mod's .iro has no place of its own (the handle's name is the archive's): it is not read ahead. An entry
   of magic.lgp is read at its offset in the archive.

   Threads: the thread is made on the game's thread at the first request (never in DllMain), lower than normal, and sleeps
   on an event when it has nothing to do. The two sides share no list: a request is one block with its own copy of every
   name and folder, owned by whoever holds its pointer, and pointers change hands by InterlockedExchange. No lock, so the
   game's thread never waits for the other, whatever the drive does. Nothing ends the thread: the process's exit does.

   The .inc is compiled natively by tools/work/file_warm/tests. */

#define WARM_FILES_MAX      6144            /* files known by their place, of all scripts */
#define WARM_SLOTS          8192            /* (a power of 2 above it) */
#define WARM_DIRS_MAX       12              /* folders they lie in (magic.lgp counts as one) */
#define WARM_PATH_MAX       400
#define WARM_NONE           0xff            /* a file with no place of its own */
#define WARM_CAP_BYTES      (32u * 1024 * 1024)     /* a battle's list stops here */
#define WARM_FILE_BYTES     (16u * 1024 * 1024)     /* of one file (a morph file may be as large) */
#define WARM_CHUNK          0x10000u
#define WARM_DELAY_MS       3000            /* from the battle's start: its own load goes first (a cast does not wait for this) */
#define WARM_PAUSE_MOST     200             /* after a slow file the thread rests as long as it took, to this */
#define WARM_CASTS_MAX      8               /* casts waiting for the thread; one more is not asked */
#define WARM_TEXTURES_MAX   16              /* of one .RSD */

struct warm_file {
    char name[EFFECT_NAME_MAX];             /* as the disk has it; "" = a free slot */
    DWORD at;                               /* magic.lgp: the entry's offset */
    WORD also;                              /* an .RSD: 1 + the slot of its .P */
    WORD stamp;                             /* the last request it was put in */
    BYTE dir, lgp;                          /* dir: WARM_NONE = no place of its own */
};
struct warm_item { char name[EFFECT_NAME_MAX]; DWORD at; WORD effect; BYTE dir, lgp; };
struct warm_block {
    struct warm_block *next;                /* casts waiting */
    int count, effects;
    DWORD start;                            /* a battle's list: when it was asked; the main loop's mode then */
    WORD mode;
    /* written by the thread, read by the game's thread once it holds the block again */
    int reached;                            /* items done; below count: stopped there */
    int stopped;                            /* WARM_STOP_* */
    DWORD files, bytes, missing, ms;
    WCHAR dir[WARM_DIRS_MAX][WARM_PATH_MAX];
    struct warm_item item[1];
};
#define WARM_STOP_CAP       1
#define WARM_STOP_BATTLE    2


/* the game's thread only */
static struct warm_file *warm_table;
static WCHAR warm_dir[WARM_DIRS_MAX][WARM_PATH_MAX];
static int warm_dirs, warm_known, warm_unknown, warm_in_lgp, warm_learning;
static WCHAR warm_seen[WARM_PATH_MAX];      /* the real place of the last file opened in the direct folder ("" unknown) */
static char warm_seen_name[EFFECT_NAME_MAX + 4];
static WORD warm_stamp, warm_effect_stamp[EFFECT_COPY_MAX];
static HANDLE warm_event;                   /* (made once, before the thread) */
static int warm_state;                      /* 0 no thread yet, 1 running, -1 could not be made */

/* changed only by the Interlocked calls */
static struct warm_block *warm_next;        /* game to thread: the battle's list */
static struct warm_block *warm_casts;       /* game to thread: casts, the newest first */
static struct warm_block *warm_done;        /* thread to game: a battle's list that is finished */
static LONG warm_casts_waiting, warm_battles_out;

#define warm_swap(place, block) ((struct warm_block *)InterlockedExchange((LONG volatile *)(place), (LONG)(block)))

/* ---- The key ---- */

/* 0: not this key; 1: read; -1: a mistake (*fault says what; on is used). */
static int warm_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    if (!word_is(start, key_end, "effect_warm"))
        return 0;
    warm_on = !word_is(value, stop, "off") && !word_is(value, stop, "no");
    if (warm_on && !word_is(value, stop, "on") && !word_is(value, stop, "yes")) {
        *fault = "effect_warm must be on or off: on is used";
        return -1;
    }
    return 1;
}

/* ---- Where the files are (the game's thread, at start-up and Re-init) ---- */

/* supplied_in_direct_folder's open handle, before it is closed: the file's real place. */
static void warm_note_handle(HANDLE file, const char *asked)
{
    static DWORD (WINAPI *final_path)(HANDLE, WCHAR *, DWORD, DWORD);
    static int looked;
    DWORD n = 0;

    if (!warm_learning || lstrlenA(asked) >= (int)sizeof warm_seen_name)
        return;
    if (!looked) {
        looked = 1;
        final_path = (DWORD (WINAPI *)(HANDLE, WCHAR *, DWORD, DWORD))(void *)GetProcAddress(GetModuleHandleA("KERNEL32.dll"),
                                                                                            "GetFinalPathNameByHandleW");
    }
    if (final_path)
        n = final_path(file, warm_seen, WARM_PATH_MAX, 0);
    if (n >= WARM_PATH_MAX)
        n = 0;
    warm_seen[n] = 0;
    lstrcpyA(warm_seen_name, asked);
}

/* The slot of a name, or the free one it would take. */
static int warm_slot(const char *name)
{
    DWORD slot = name_hash(name) & (WARM_SLOTS - 1);

    while (warm_table[slot].name[0] && lstrcmpiA(warm_table[slot].name, name))
        slot = (slot + 1) & (WARM_SLOTS - 1);
    return (int)slot;
}

/* The index of path[0 .. n) among the folders, added if it is new; WARM_NONE if there is no room. */
static BYTE warm_dir_of(const WCHAR *path, int n)
{
    int d, i;

    for (d = 0; d < warm_dirs; d++) {
        for (i = 0; i < n && warm_dir[d][i] == path[i]; i++)
            ;
        if (i == n && !warm_dir[d][n])
            return (BYTE)d;
    }
    if (d == WARM_DIRS_MAX || n < 1 || n >= WARM_PATH_MAX - EFFECT_NAME_MAX)
        return WARM_NONE;
    for (i = 0; i < n; i++)
        warm_dir[d][i] = path[i];
    warm_dir[d][n] = 0;
    warm_dirs++;
    return (BYTE)d;
}

/* A file's place from a full path of the form \\?\X:\...: its folder in the form ntdll takes (\??\X:\...) and its name
   as the disk has it. FALSE: another form, or the last part is not the name asked for (the handle is an archive's). */
static BOOL warm_place(struct warm_file *f, WCHAR *path, const char *asked)
{
    char name[EFFECT_NAME_MAX];
    int n = 0, i, k;

    if (path[0] != '\\' || path[1] != '\\' || path[2] != '?' || path[3] != '\\')
        return FALSE;
    for (i = 0; path[i]; i++)
        if (path[i] == '\\')
            n = i + 1;
    if (i - n < 1 || i - n >= EFFECT_NAME_MAX)
        return FALSE;
    for (k = 0; k <= i - n; k++) {
        if (path[n + k] > 0x7e)
            return FALSE;
        name[k] = (char)path[n + k];
    }
    if (lstrcmpiA(name, asked))
        return FALSE;
    path[1] = '?';
    f->dir = warm_dir_of(path, n);
    if (f->dir == WARM_NONE)
        return FALSE;
    lstrcpyA(f->name, name);
    return TRUE;
}

/* The scripts' files are about to be looked for (native_scripts_check_files): what was known is forgotten. */
static void warm_learn_start(void)
{
    int i;

    warm_dirs = warm_known = warm_unknown = warm_in_lgp = warm_learning = 0;
    warm_seen_name[0] = 0;
    if (!warm_on || !effect_natives_usable)
        return;
    if (!warm_table)
        warm_table = VirtualAlloc(NULL, WARM_SLOTS * sizeof *warm_table, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!warm_table)
        return;
    for (i = 0; i < WARM_SLOTS; i++) {
        warm_table[i].name[0] = 0;
        warm_table[i].at = warm_table[i].also = warm_table[i].stamp = 0;
    }
    warm_learning = 1;
}

/* A script's file was found (native_file_source, just before): its place, by the same order the driver looks in.
   `rsd` (or NULL): the model whose .P it is. */
static void warm_learn(const char *list_name, const char *rsd)
{
    char asked[EFFECT_NAME_MAX + 4], path[MAX_PATH + 200];
    struct warm_file *f;
    int slot, length;
    DWORD i;

    if (!warm_learning)
        return;
    effect_asked_name(list_name, asked);
    length = lstrlenA(asked);
    if (length < 1 || length >= EFFECT_NAME_MAX)
        return;
    slot = warm_slot(asked);
    f = &warm_table[slot];
    if (!f->name[0]) {
        WCHAR wide[WARM_PATH_MAX];
        BOOL direct = warm_seen_name[0] && !lstrcmpiA(warm_seen_name, asked), ok = FALSE;

        if (warm_known + warm_unknown >= WARM_FILES_MAX)
            return;
        f->lgp = 0;
        if (direct)
            ok = warm_place(f, warm_seen, asked);
        else if ((!driver_reads_files_itself() || lstrcmpiA(asked + (length > 4 ? length - 4 : 0), ".tex")) && find_loose_file(asked, path)) {
            wide[0] = wide[1] = wide[3] = '\\', wide[2] = '?';
            ok = MultiByteToWideChar(CP_ACP, 0, path, -1, wide + 4, WARM_PATH_MAX - 4) > 0 && warm_place(f, wide, asked);
        } else if (in_magic_lgp(asked)) {
            DWORD n = GetModuleFileNameA(NULL, path, MAX_PATH);

            while (n > 0 && path[n - 1] != '\\' && path[n - 1] != '/')
                n--;
            lstrcpyA(path + n, NATIVE_MAGIC_LGP);
            wide[0] = wide[3] = '\\', wide[1] = wide[2] = '?';
            n = (DWORD)MultiByteToWideChar(CP_ACP, 0, path, -1, wide + 4, WARM_PATH_MAX - 4);
            f->dir = n > 1 ? warm_dir_of(wide, (int)n + 3) : WARM_NONE;
            for (i = 0; i < magic_lgp_count && !ok && f->dir != WARM_NONE; i++) {
                char name[21];

                copy_bytes((BYTE *)name, magic_lgp_names + i * 27, 20);
                name[20] = 0;
                if (!lstrcmpiA(name, asked)) {
                    f->at = *(const DWORD *)(magic_lgp_names + i * 27 + 20);
                    f->lgp = 1;
                    ok = TRUE;
                }
            }
            warm_in_lgp += ok;
        }
        if (ok) {
            warm_known++;               /* (warm_place kept the name as the disk has it) */
        } else {
            f->dir = WARM_NONE;         /* kept, so that it is not looked for again */
            warm_unknown++;
        }
        if (!ok || f->lgp)
            lstrcpyA(f->name, asked);
    }
    if (rsd) {
        int model;

        effect_asked_name(rsd, asked);
        model = warm_slot(asked);
        if (warm_table[model].name[0])
            warm_table[model].also = (WORD)(slot + 1);
    }
}

/* (pose memory) A script's morph file, in SpellExtConfig\effects: it is read into memory when the effect plays (pose_memory.inc). */
static void warm_learn_pose(const char *name)
{
    char path[MAX_PATH + 96];
    WCHAR wide[WARM_PATH_MAX];
    struct warm_file *f;

    if (!warm_learning || warm_known + warm_unknown >= WARM_FILES_MAX || lstrlenA(name) >= EFFECT_NAME_MAX)
        return;
    f = &warm_table[warm_slot(name)];
    if (f->name[0])
        return;
    lstrcpyA(path, config_dir);
    lstrcatA(path, "effects\\");
    lstrcatA(path, name);
    wide[0] = wide[1] = wide[3] = '\\', wide[2] = '?';
    f->lgp = 0;
    if (MultiByteToWideChar(CP_ACP, 0, path, -1, wide + 4, WARM_PATH_MAX - 4) > 0 && warm_place(f, wide, name)) {
        warm_known++;
    } else {
        f->dir = WARM_NONE;
        lstrcpyA(f->name, name);
        warm_unknown++;
    }
}

static void warm_learn_end(void)
{
    if (!warm_on) {
        log_line("effect_warm = off: the custom spells' files are read when the spell plays, not before");
        return;
    }
    if (!warm_learning)
        return;
    warm_learning = 0;
    log_line("effect_warm = on: the custom spells' files are read ahead by a thread of their own: %d file(s) known by their place (%d of them in magic.lgp), %d not (inside a mod's archive, or no name was given for the open file): those load as before",
             warm_known, warm_in_lgp, warm_unknown);
}

/* ---- The thread ---- */

struct warm_nt_string { WORD length, room; WCHAR *text; };
struct warm_nt_object { DWORD length; HANDLE root; struct warm_nt_string *name; DWORD attributes; void *security, *quality; };
struct warm_nt_status { LONG status; DWORD information; };
static LONG (WINAPI *warm_nt_create)(HANDLE *, DWORD, struct warm_nt_object *, struct warm_nt_status *, LARGE_INTEGER *, DWORD, DWORD,
                                     DWORD, DWORD, void *, DWORD);
static LONG (WINAPI *warm_nt_read)(HANDLE, HANDLE, void *, void *, struct warm_nt_status *, void *, DWORD, LARGE_INTEGER *, DWORD *);
static LONG (WINAPI *warm_nt_close)(HANDLE);

static BYTE warm_buffer[WARM_CHUNK + 1];    /* the thread's alone */
static DWORD warm_buffered;

static DWORD warm_read_at(HANDLE file, DWORD at, DWORD bytes)
{
    struct warm_nt_status io;
    LARGE_INTEGER offset;

    io.information = 0;
    offset.u.LowPart = at;
    offset.u.HighPart = 0;
    if (warm_nt_read(file, NULL, NULL, NULL, &io, warm_buffer, bytes, &offset, NULL) < 0)
        return 0;
    return io.information <= bytes ? io.information : 0;
}

/* Reads one file, or one entry of magic.lgp (its 20-byte name, its size, its bytes). Its first bytes stay in warm_buffer
   when they are all of it (warm_buffered). Shared with every other use, writing and deleting included. */
static void warm_read_file(struct warm_block *b, const WCHAR *dir, const char *name, DWORD at, int lgp)
{
    WCHAR path[WARM_PATH_MAX];
    struct warm_nt_string text;
    struct warm_nt_object object;
    struct warm_nt_status io;
    HANDLE file = NULL;
    DWORD left = WARM_FILE_BYTES, got, total = 0;
    int n, i;

    warm_buffered = 0;
    for (n = 0; dir[n] && n < WARM_PATH_MAX - EFFECT_NAME_MAX; n++)
        path[n] = dir[n];
    for (i = 0; !lgp && name[i] && i < EFFECT_NAME_MAX; i++)
        path[n++] = (BYTE)name[i];
    text.text = path;
    text.length = text.room = (WORD)(n * 2);
    object.length = sizeof object;
    object.root = NULL;
    object.name = &text;
    object.attributes = 0x40;               /* OBJ_CASE_INSENSITIVE */
    object.security = object.quality = NULL;
    /* FILE_READ_DATA | SYNCHRONIZE; share read, write, delete; FILE_OPEN; FILE_SYNCHRONOUS_IO_NONALERT | FILE_NON_DIRECTORY_FILE */
    if (warm_nt_create(&file, 0x00100001u, &object, &io, NULL, 0, 7, 1, 0x60, NULL, 0) < 0) {
        b->missing++;
        return;
    }
    if (lgp) {
        left = warm_read_at(file, at, 24) == 24 ? *(const DWORD *)(warm_buffer + 20) : 0;
        if (left > WARM_FILE_BYTES)
            left = 0;
        at += 24;
    }
    while (left) {
        DWORD want = left < WARM_CHUNK ? left : WARM_CHUNK;

        got = warm_read_at(file, at, want);
        at += got;
        total += got;
        left -= got;
        if (got < want)
            break;
    }
    warm_nt_close(file);
    warm_buffered = total < WARM_CHUNK ? total : 0;
    b->files++;
    b->bytes += total;
}

/* The files the TEX[n]= lines of an .RSD's text name, as the game asks for them (.TIM as .TEX). How many. */
static int warm_rsd_textures(const char *text, int size, char (*out)[EFFECT_NAME_MAX], int most)
{
    int i = 0, n = 0, k;

    while (i < size && n < most) {
        if (size - i > 4 && text[i] == 'T' && text[i + 1] == 'E' && text[i + 2] == 'X' && text[i + 3] == '[') {
            while (i < size && text[i] != '=' && text[i] != '\n')
                i++;
            for (k = 0, i++; i < size && k < EFFECT_NAME_MAX - 5 && (BYTE)text[i] > ' ' && text[i] != '.' && text[i] != '\\' && text[i] != '/'; i++)
                out[n][k++] = text[i];
            if (k && i < size && text[i] == '.') {
                out[n][k++] = '.', out[n][k++] = 'T', out[n][k++] = 'E', out[n][k++] = 'X', out[n][k] = 0;
                n++;
            }
        }
        while (i < size && text[i] != '\n')
            i++;
        i++;
    }
    return n;
}

/* The block's next item, and an .RSD's textures with it (each once a block). */
static void warm_step(struct warm_block *b)
{
    static DWORD drawn[256];                /* the textures this block has read, by their names' hashes */
    char texture[WARM_TEXTURES_MAX][EFFECT_NAME_MAX];
    const struct warm_item *it = &b->item[b->reached];
    DWORD from = GetTickCount();
    int n = lstrlenA(it->name), i;

    if (!b->reached)
        for (i = 0; i < 256; i++)
            drawn[i] = 0;
    warm_read_file(b, b->dir[it->dir], it->name, it->at, it->lgp);
    if (!it->lgp && warm_buffered && n > 4 && effect_same_name(it->name + n - 4, ".RSD")) {
        n = warm_rsd_textures((const char *)warm_buffer, (int)warm_buffered, texture, WARM_TEXTURES_MAX);
        for (i = 0; i < n; i++) {
            DWORD hash = name_hash(texture[i]);

            if (drawn[hash & 255] == hash)
                continue;
            drawn[hash & 255] = hash;
            warm_read_file(b, b->dir[it->dir], texture[i], 0, 0);
        }
    }
    b->reached++;
    b->ms += GetTickCount() - from;
}

/* The battle's list is finished with: back to the game's thread, which logs it. */
static void warm_hand_back(struct warm_block *b, int stopped)
{
    b->stopped = stopped;
    b = warm_swap(&warm_done, b);
    if (b)                                  /* the one before was never asked for */
        VirtualFree(b, 0, MEM_RELEASE);
    InterlockedDecrement(&warm_battles_out);
}

static DWORD WINAPI warm_thread(LPVOID unused)
{
    struct warm_block *battle = NULL, *cast = NULL, *b, *newer, **end;
    DWORD wait, before;

    (void)unused;
    for (;;) {
        /* casts: what was pushed since the last look, the oldest first, behind those already here */
        for (b = warm_swap(&warm_casts, NULL), newer = NULL; b; ) {
            struct warm_block *older = b->next;

            b->next = newer;
            newer = b;
            b = older;
        }
        for (end = &cast; *end; end = &(*end)->next)
            ;
        *end = newer;
        if (cast) {
            if (cast->reached < cast->count) {
                warm_step(cast);
                continue;
            }
            b = cast;
            cast = b->next;
            VirtualFree(b, 0, MEM_RELEASE);
            InterlockedDecrement(&warm_casts_waiting);
            continue;
        }
        if (warm_next) {
            if (battle)
                warm_hand_back(battle, WARM_STOP_BATTLE);
            battle = warm_swap(&warm_next, NULL);
        }
        wait = INFINITE;
        if (battle) {
            DWORD since = GetTickCount() - battle->start;
            WORD mode = *(volatile const WORD *)ADDR_GAME_MODE;

            if (mode != battle->mode && mode != 2) {    /* the battle is over */
                warm_hand_back(battle, WARM_STOP_BATTLE);
                battle = NULL;
                continue;
            }
            if (since < WARM_DELAY_MS) {
                wait = WARM_DELAY_MS - since;
            } else if (battle->reached == battle->count || battle->bytes >= WARM_CAP_BYTES) {
                warm_hand_back(battle, battle->reached < battle->count ? WARM_STOP_CAP : 0);
                battle = NULL;
                continue;
            } else {
                before = battle->ms;
                warm_step(battle);
                wait = battle->ms - before;
                if (wait > WARM_PAUSE_MOST)
                    wait = WARM_PAUSE_MOST;
                if (!wait && battle->reached % 4)
                    continue;
                if (!wait)
                    wait = 1;
            }
        }
        WaitForSingleObject(warm_event, wait);      /* (a new request ends the wait) */
    }
    return 0;                               /* (never: the process's exit ends it) */
}

/* ---- The requests (the game's thread) ---- */

static BOOL warm_ready(void)
{
    return warm_on && warm_known > 0 && warm_state >= 0;
}

static BOOL warm_thread_there(void)
{
    HMODULE ntdll, self;
    HANDLE thread = NULL;
    DWORD id;

    if (warm_state)
        return warm_state > 0;
    ntdll = GetModuleHandleA("ntdll.dll");
    if (ntdll) {
        warm_nt_create = (void *)GetProcAddress(ntdll, "NtCreateFile");
        warm_nt_read = (void *)GetProcAddress(ntdll, "NtReadFile");
        warm_nt_close = (void *)GetProcAddress(ntdll, "NtClose");
    }
    /* the DLL is kept loaded for good, as log_start does (which does not run when the log file cannot be opened) */
    if (warm_nt_create && warm_nt_read && warm_nt_close &&
        GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN, (LPCSTR)warm_thread, &self) && (warm_event = CreateEventA(NULL, FALSE, FALSE, NULL)) != NULL)
        thread = CreateThread(NULL, 0x40000, warm_thread, NULL, 0x00010000 /* the size is the reservation */, &id);
    warm_state = thread ? 1 : -1;
    if (thread) {
        SetThreadPriority(thread, THREAD_PRIORITY_BELOW_NORMAL);
        CloseHandle(thread);
    } else {
        log_line("effect_warm: the reading thread could not be made: the files load as before");
    }
    return thread != NULL;
}

static struct warm_block *warm_block_new(int most)
{
    struct warm_block *b;
    int d, i;

    if (most > warm_known)
        most = warm_known;
    b = VirtualAlloc(NULL, sizeof *b + (DWORD)most * sizeof b->item[0], MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);  /* (zeroed) */
    if (!b)
        return NULL;
    for (d = 0; d < warm_dirs; d++)
        for (i = 0; (b->dir[d][i] = warm_dir[d][i]) != 0; i++)
            ;
    if (!++warm_stamp)
        warm_stamp = 1;
    return b;
}

/* Effect c's files (an index in effect_copies, -1 none), each once a block; `most`: the block's room. */
static void warm_add(struct warm_block *b, int most, int c)
{
    const struct nfx_script *s;
    int k, j, slot, before = b->count;

    if (c < 0 || c >= effect_copy_count || !effect_copies[c].usable || !effect_copies[c].play || !nfx_scripts[c].usable ||
        warm_effect_stamp[c] == warm_stamp)
        return;
    warm_effect_stamp[c] = warm_stamp;
    s = &nfx_scripts[c];
    for (k = 0; k < s->file_count; k++)
        for (j = 0; j < 3; j++) {
            char asked[EFFECT_NAME_MAX + 4];
            const struct nfx_morph *m = s->file[k].morph >= 0 && s->file[k].morph < nfx_morph_count ? &nfx_morphs[s->file[k].morph] : NULL;
            const char *name = j == 2 ? (m && !m->data ? m->name : "") : j ? s->file[k].second : s->file[k].name;   /* (pose memory) */

            if (!*name)
                continue;
            if (j == 2)
                lstrcpyA(asked, name);
            else
                effect_asked_name(name, asked);
            for (slot = warm_slot(asked); warm_table[slot].name[0]; slot = warm_table[slot].also - 1) {
                struct warm_file *f = &warm_table[slot];

                if (f->dir != WARM_NONE && f->stamp != warm_stamp && b->count < most && b->count < warm_known) {
                    struct warm_item *it = &b->item[b->count++];

                    f->stamp = warm_stamp;
                    lstrcpyA(it->name, f->name);
                    it->at = f->at;
                    it->effect = (WORD)effect_copies[c].number;
                    it->dir = f->dir;
                    it->lgp = f->lgp;
                }
                if (!f->also)
                    break;              /* (an .RSD's .P has none itself) */
            }
        }
    b->effects += b->count > before;
}

/* A spell's effects: on one target, on several. (one of) Of a spell that draws: those of all it can draw, which draw none themselves. */
static void warm_add_spell(struct warm_block *b, int most, int id)
{
    int i = id == NO_SPELL ? -1 : ext_index(id);

    if (i < 0)
        return;
    if (spells[i].form_count) {
        int k;

        for (k = 0; k < spells[i].form_count; k++)
            warm_add_spell(b, most, spells[i].form_id[k]);
        return;
    }
    if (spells[i].animation_copy)
        warm_add(b, most, effect_copy_index(spells[i].animation_copy));
    if (spells[i].has_animation_all && spells[i].animation_all_copy)
        warm_add(b, most, effect_copy_index(spells[i].animation_all_copy));
}

/* The native effects of a limit's spell_effects. */
static void warm_add_limit(struct warm_block *b, int most, const struct new_character *c, int position)
{
    int k;

    for (k = 0; k < c->limit_seq_count[position] && k < LIMIT_SEQ_MAX; k++)
        if (c->limit_seq_flags[position][k] & SEQ_NATIVE)
            warm_add(b, most, effect_copy_index(c->limit_seq_native[position][k]));
}

/* The limits of the level a new character with limits of its own has set. */
static void warm_add_limits(struct warm_block *b, int most, int id)
{
    const struct new_character *c = new_character(id);
    const BYTE *record;
    int k, level;

    if (!c || !c->own_limits)
        return;
    record = new_character_record(id);
    level = record[0x0e];
    if (record[0] != id || level < 1 || level > 4)
        return;
    for (k = (level - 1) * 3; k < level * 3; k++)
        if ((*(const WORD *)(record + 0x22) >> k & 1) && c->limit_command[k] != 0xff)
            warm_add_limit(b, most, c, k);
}

/* A cast's block to the thread, before what is left of the battle's list. */
static void warm_send_cast(struct warm_block *b)
{
    if (!b->count || !warm_thread_there()) {
        VirtualFree(b, 0, MEM_RELEASE);
        return;
    }
    InterlockedIncrement(&warm_casts_waiting);
    do
        b->next = warm_casts;
    while (InterlockedCompareExchange((LONG volatile *)&warm_casts, (LONG)b, (LONG)b->next) != (LONG)b->next);
    SetEvent(warm_event);
}

#define WARM_CAST_ITEMS     (2 * 3 * NFX_FILES_MAX)     /* two effects of 32 files, as many .P or .S and as many .MRF or .SKN */

/* An action was set up: the effect chosen now, then the ones it may still become when its targets are trimmed. */
static void warm_cast(int now, int single, int several)
{
    struct warm_block *b;

    if ((now < 0 && single < 0 && several < 0) || !warm_ready() || warm_casts_waiting >= WARM_CASTS_MAX ||
        !(b = warm_block_new(WARM_CAST_ITEMS)))
        return;
    warm_add(b, WARM_CAST_ITEMS, now);
    warm_add(b, WARM_CAST_ITEMS, single);
    warm_add(b, WARM_CAST_ITEMS, several);
    warm_send_cast(b);
}

/* A party member's command was queued: a spell of the spell file (the queue's entry already holds its real ID). */
static void warm_queued(int actor, int command, int id)
{
    struct warm_block *b;

    if (actor > 2 || (command != 2 && command != 3 && !command_list_of(new_commands, command)) || ext_index(id) < 0 || !warm_ready() ||
        warm_casts_waiting >= WARM_CASTS_MAX || !(b = warm_block_new(WARM_CAST_ITEMS)))
        return;
    warm_add_spell(b, WARM_CAST_ITEMS, id);
    warm_send_cast(b);
}

/* A new character's limit was set up. */
static void warm_limit(const struct new_character *c, int position)
{
    struct warm_block *b;

    if (!warm_ready() || warm_casts_waiting >= WARM_CASTS_MAX || !(b = warm_block_new(WARM_FILES_MAX)))
        return;
    warm_add_limit(b, WARM_FILES_MAX, c, position);
    warm_send_cast(b);
}

/* One line for a battle's list the thread is finished with (asked at each battle's start and action's set-up, at Re-init). */
static void warm_report(void)
{
    struct warm_block *b;
    char left[200];
    int i, at = 0, effects = 0;

    if (!warm_done || !(b = warm_swap(&warm_done, NULL)))
        return;
    left[0] = 0;
    if (b->reached < b->count) {
        for (i = b->reached; i < b->count; i++)
            if (i == b->reached || b->item[i].effect != b->item[i - 1].effect) {
                if (effects++ < 12)
                    at += wsprintfA(left + at, " %04x", (unsigned)b->item[i].effect);
            }
        if (effects > 12)
            lstrcpyA(left + at, " ...");
    }
    log_line("effect_warm: the party's custom effects: %lu file(s) read ahead, %lu KB, %lu ms (%d effect(s))%s%s%s", b->files,
             b->bytes / 1024, b->ms, b->effects,
             b->stopped == WARM_STOP_CAP ? "; 32 MB is the most for one battle, left out: effects" :
             b->stopped == WARM_STOP_BATTLE ? "; the battle ended first, left out: effects" : "", left,
             b->missing ? "; some files are not in the mod's folder (textures that are only in magic.lgp, or files gone since the start): they load as before" : "");
    VirtualFree(b, 0, MEM_RELEASE);
}

/* A battle starts (battle_start_party_hook, the party's battle data just built): the effects its members can use now.
   First the limits of a member whose gauge is full, then the Magic lists in their order, a spell of each member in turn
   (on one target, then on several), the commands that cast, the summons, last the limits of the others. */
static void warm_battle_start(void)
{
    const BYTE *party = (const BYTE *)ADDR_PARTY;
    struct warm_block *b;
    int slot, i, j, most = 0;

    warm_report();
    if (!warm_ready())
        return;
    if (warm_battles_out > 0)
        log_line("effect_warm: the last battle's files are not all read yet (a slow drive?): that list is dropped");
    if (!(b = warm_block_new(WARM_FILES_MAX)))
        return;
#define WARM_GAUGE_FULL(slot) (*(const WORD *)((const BYTE *)ADDR_BATTLE_LIMIT + (slot) * 0x34 + 8) == 0xff)
    for (slot = 0; slot < 3; slot++)
        if (party[slot] != 0xff && WARM_GAUGE_FULL(slot))
            warm_add_limits(b, WARM_FILES_MAX, party[slot]);
    for (slot = 0; slot < 3; slot++)
        if (party[slot] != 0xff && spell_list[slot] && list_length[slot] > most)
            most = list_length[slot];
    for (i = 0; i < most; i++)
        for (slot = 0; slot < 3; slot++)
            if (party[slot] != 0xff && spell_list[slot] && i < list_length[slot])
                warm_add_spell(b, WARM_FILES_MAX, spell_list[slot][i].id);
    for (slot = 0; slot < 3; slot++)
        for (i = 0; i < 16 && party[slot] != 0xff; i++) {
            const struct new_command *c = command_of(new_commands, ((const BYTE *)ADDR_MENU_ENTRIES)[slot * CHARACTER_STRIDE +
                                                                                                     i * COMMAND_MENU_ENTRY_SIZE]);

            if (!c || !c->live)
                continue;
            if (c->kind == COMMAND_KIND_SPELL) {
                warm_add_spell(b, WARM_FILES_MAX, c->spell);
                warm_add_spell(b, WARM_FILES_MAX, c->spell_all);
            }
            for (j = 0; c->kind == COMMAND_KIND_LIST && j < c->list_count && j < COMMAND_LIST_MOST; j++)
                warm_add_spell(b, WARM_FILES_MAX, c->list_ids[j]);
        }
    for (slot = 0; slot < 3; slot++)
        for (i = 0; i < summon_row_count[slot] && party[slot] != 0xff; i++)     /* (summon list) rows 1-16 are the record's */
            warm_add_spell(b, WARM_FILES_MAX, summon_byte_to_id(summon_row(slot, i)[0]));
    for (slot = 0; slot < 3; slot++)
        if (party[slot] != 0xff && !WARM_GAUGE_FULL(slot))
            warm_add_limits(b, WARM_FILES_MAX, party[slot]);
#undef WARM_GAUGE_FULL
    if (!b->count || !warm_thread_there()) {
        VirtualFree(b, 0, MEM_RELEASE);
        return;
    }
    b->start = GetTickCount();
    b->mode = *(const WORD *)ADDR_GAME_MODE;
    InterlockedIncrement(&warm_battles_out);
    b = warm_swap(&warm_next, b);
    if (b) {                                /* the thread never took the last one: it is this thread's again */
        VirtualFree(b, 0, MEM_RELEASE);
        InterlockedDecrement(&warm_battles_out);
    }
    SetEvent(warm_event);
}

/* After the files are read (start-up, Re-init), behind atb_dex_install and as it does: with something to read ahead and the
   battle-start call not this DLL's yet, it is put in (patch_call checks its bytes). Refused: only casts are read ahead. */
static void warm_install(void)
{
    static int refused;

    if (!warm_ready() || battle_start_site_in || refused)
        return;
    if (!battle_start_install()) {
        refused = 1;
        log_line("effect_warm: the battle-start call %08lx could not be put in: a spell's files are read ahead from its choice on only",
                 SITE_BATTLE_START_PARTY);
    }
}
/* ==== FILE WARM: END ==== */
