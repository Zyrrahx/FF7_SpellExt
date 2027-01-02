/* ==== SERVED CONFIG (packaging stage 3): SpellExtConfig inside a mod's .iro: begin ====

   Folder mode (SpellExtConfig a real folder beside the DLL, or in the game's folder) is untouched: nothing here runs.

   Served mode: 7th Heaven copies a DLL that a mod's .iro names in LoadLibrary out ALONE to
   <7th Heaven>\7thWorkshop\LoadLibTemp\ and loads it from there, before its file layer is live; the mod's
   SpellExtConfig then exists only in that layer, as <game>\SpellExtConfig\..., and only these calls reach it
   (measured 2026-12-14 under Wine, tools/work/iro_packaging/probe/results): CreateFileW + ReadFile +
   GetFileSize, and FindFirstFileExW / FindNextFileW with the pattern "<folder>\*". The A forms never do; plain
   FindFirstFileW lists the game's folder whatever it is asked; a pattern such as *.ini lists nothing; the
   listing's folder flag is wrong both ways (extension-less files are "folders", dotted folders "files"); the
   attribute call's buffer is garbage.

   So the DLL waits for the game's WinMain (0067db30: 7th Heaven calls it after its layer is live, before FFNx's
   window routine, called at 0067dc26, takes the game's addresses), copies the served view to the REAL folder
   <game>\SpellExtConfig_served\ (a cache, rebuilt when the served files change) and from then on runs on that
   copy exactly as in folder mode: config_dir names it, every reader, listing and cache write works unchanged.
   Then the two start-up halves that folder mode runs from DllMain (field_limits, more_enemies; with them the
   Gameplay Tweaks peek) run, still before FFNx's window routine.

   The copy is driven by SpellExtConfig\SpellExt_manifest.txt, written by the build tool (tools/iro_build):
       SpellExt-manifest 1
       set <hash of the whole set>
       f <size> <16 hex: the file's hash> <path under SpellExtConfig, backslashes, UTF-8>
   and the copy keeps its own manifest (the same form; set "incomplete" after a failure, "walk" when made by
   a walk). Same set: every file's size is checked on disk, nothing is read from the served layer. Another set:
   a file whose path, size and hash are in the copy's manifest is kept, the others copied; files of the copy's
   manifest the new set lacks are removed. Nothing else in the folder is ever touched (cache\ above all).
   Without a manifest the served view is walked (FindFirstFileExW "*" + an open to tell a file from a folder) and
   compared byte for byte (the probe: about 7 s for 8,000 files).

   All on the game's main thread (7th Heaven's hooks are not thread-safe); W calls for the served side only, A
   calls for the copy (a real folder: the A calls are the ones the readers use, and 7th Heaven never answers them). */

#define SERVED_FOLDER_NAME      "SpellExtConfig_served"
#define SERVED_MANIFEST_NAME    "SpellExt_manifest.txt"
#define SERVED_NOTE_NAME        "_SERVED_COPY_DO_NOT_EDIT.txt"
#define SERVED_WINMAIN          0x0067db30u
#define SERVED_REL_MAX          300             /* bytes of a path under SpellExtConfig */
#define SERVED_FILES_MAX        131072
#define SERVED_TEXT_MAX         (16u * 1024 * 1024)     /* the walk's paths */
#define SERVED_MANIFEST_MAX     (64u * 1024 * 1024)
#define SERVED_BUFFER           (256u * 1024)
#define SERVED_BUDGET_MS        300000u         /* the whole copy: past it, what is done is kept and the rest is absent */
#define SERVED_DEPTH_MAX        16
#define SERVED_SAY_MAX          8               /* lines about single files */

struct served_entry {
    char *path;             /* UTF-8, under SpellExtConfig, backslashes */
    DWORD size;
    char *hash;             /* 16 hex, or "-" (a walk's) */
    DWORD key;              /* name_hash of path */
    BYTE done;              /* 1: in the copy now (kept or copied) */
};

struct served_list {
    struct served_entry *e;
    DWORD count;
    char *set;              /* the set line's value, or NULL */
    char *text;             /* the manifest's bytes (VirtualAlloc'd), or NULL */
    char *walk_text, *walk_end;     /* the walk's paths (VirtualAlloc'd), or NULL */
    DWORD *slots, slot_count;       /* index + 1 into e, open-addressed by key */
};

#define served_game_w           served_game_w_early     /* the game's folder, no separator at the end (open_log) */
#define served_game_a           served_game_a_early
static BYTE *served_winmain_saved_place;        /* SERVED_WINMAIN once hooked */
static BYTE served_winmain_bytes[5];
DWORD served_winmain_target;                    /* named by the stub: where it goes on (WinMain, or the trampoline) */
static BYTE *served_trampoline;
static LONG served_ran;
static DWORD served_start, served_said;
static FILETIME served_stamp;           /* every file one run copies gets this time: the readers that compare two files'
                                           times (an enemy's ai.ai against its ai.ai.txt, an icon's PNG against its cache)
                                           never see an order the copy made up */
static BYTE *served_buffer, *served_buffer2;

static int served_wlen(const WCHAR *s)
{
    int n = 0;

    while (s[n])
        n++;
    return n;
}

static BOOL served_out_of_time(void)
{
    return GetTickCount() - served_start > SERVED_BUDGET_MS;
}

/* A path under SpellExtConfig that may be copied: relative, no drive, no "..", no empty part, not under cache\,
   not the manifest or the note at the top. '/' becomes '\'. */
static BOOL served_rel_ok(char *rel)
{
    int i, start = 0, n = lstrlenA(rel);

    if (n <= 0 || n >= SERVED_REL_MAX)
        return FALSE;
    for (i = 0; i < n; i++) {
        if (rel[i] == '/')
            rel[i] = '\\';
        if (rel[i] == ':' || (BYTE)rel[i] < 0x20)
            return FALSE;
    }
    for (i = 0; i <= n; i++)
        if (i == n || rel[i] == '\\') {
            int length = i - start;

            if (!length || (length == 1 && rel[start] == '.') || (length == 2 && rel[start] == '.' && rel[start + 1] == '.'))
                return FALSE;
            start = i + 1;
        }
    if (!lstrcmpiA(rel, SERVED_MANIFEST_NAME) || !lstrcmpiA(rel, SERVED_NOTE_NAME))
        return FALSE;
    if (n >= 6 && (rel[0] | 0x20) == 'c' && (rel[1] | 0x20) == 'a' && (rel[2] | 0x20) == 'c' && (rel[3] | 0x20) == 'h' &&
        (rel[4] | 0x20) == 'e' && rel[5] == '\\')
        return FALSE;
    return TRUE;
}

/* <game>\<folder>\<rel> as wide (rel UTF-8). FALSE if too long. */
static BOOL served_path_w(WCHAR *out, int room, const WCHAR *folder, const char *rel)
{
    int n = 0, i, got;

    for (i = 0; served_game_w[i]; i++)
        if (n < room - 1)
            out[n++] = served_game_w[i];
    if (n < room - 1)
        out[n++] = L'\\';
    for (i = 0; folder[i]; i++)
        if (n < room - 1)
            out[n++] = folder[i];
    if (n >= room - 2)
        return FALSE;
    if (rel && rel[0]) {
        out[n++] = L'\\';
        got = MultiByteToWideChar(CP_UTF8, 0, rel, -1, out + n, room - n);
        return got > 0;
    }
    out[n] = 0;
    return TRUE;
}

/* <game>\SpellExtConfig_served\<rel> in the ANSI code page (what the readers use). FALSE if it cannot be. */
static BOOL served_copy_path_a(char *out, int room, const char *rel)
{
    WCHAR wide[MAX_PATH + SERVED_REL_MAX + 64];
    BOOL lossy = FALSE;

    int i, start, n;

    if (!served_path_w(wide, sizeof wide / sizeof wide[0], L"" SERVED_FOLDER_NAME, rel))
        return FALSE;
    /* (review r1) no best-fit: Wine's cp1252 maps U+FF0E to '.', U+FF3C / U+2216 to '\', U+FF1A to ':', which would
       let a name that passed served_rel_ok leave the copy's folder or reach cache\ */
    if (WideCharToMultiByte(CP_ACP, WC_NO_BEST_FIT_CHARS, wide, -1, out, room, NULL, &lossy) <= 0 || lossy)
        return FALSE;
    /* and the ANSI tail after "<game>\SpellExtConfig_served\" checked again, part by part */
    start = lstrlenA(served_game_a) + 1 + (int)sizeof SERVED_FOLDER_NAME - 1;
    if (lstrlenA(out) <= start || out[start] != '\\')
        return FALSE;
    start++;
    n = lstrlenA(out);
    if (rel && rel[0]) {
        if (n - start >= 6 && (out[start] | 0x20) == 'c' && (out[start + 1] | 0x20) == 'a' && (out[start + 2] | 0x20) == 'c' &&
            (out[start + 3] | 0x20) == 'h' && (out[start + 4] | 0x20) == 'e' && out[start + 5] == '\\')
            return FALSE;
        for (i = start; i <= n; i++)
            if (i == n || out[i] == '\\' || out[i] == '/') {
                int length = i - start;

                if (!length || out[i - 1] == '.' || out[i - 1] == ' ')
                    return FALSE;       /* empty, ".", "..", or a part Windows would trim */
                start = i + 1;
            } else if (out[i] == ':' || (BYTE)out[i] < 0x20) {
                return FALSE;
            }
    }
    return TRUE;
}

/* Whether a served name is a file: only the BOOL of GetFileAttributesExW (7th Heaven 4.6.1 fills the buffer wrongly). */
static BOOL served_is_file_w(const WCHAR *path)
{
    WIN32_FILE_ATTRIBUTE_DATA junk;

    return GetFileAttributesExW(path, GetFileExInfoStandard, &junk) != 0;
}

/* A served file (W calls) into fresh memory, +1 byte (a 0). NULL if it does not open or cannot be read whole. */
static char *served_read_w(const WCHAR *path, DWORD *size)
{
    HANDLE file = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    char *bytes = NULL;
    DWORD got = 0;

    if (file == INVALID_HANDLE_VALUE || file == NULL)
        return NULL;
    *size = GetFileSize(file, NULL);
    if (*size != INVALID_FILE_SIZE && *size < SERVED_MANIFEST_MAX)
        bytes = VirtualAlloc(NULL, *size + 1, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (bytes && (!ReadFile(file, bytes, *size, &got, NULL) || got != *size)) {
        VirtualFree(bytes, 0, MEM_RELEASE);
        bytes = NULL;
    }
    CloseHandle(file);
    if (bytes)
        bytes[*size] = 0;
    return bytes;
}

/* A real file (A calls) into fresh memory, +1 byte (a 0), or NULL. */
static char *served_read_a(const char *path, DWORD *size)
{
    HANDLE file = CreateFileA(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    char *bytes = NULL;
    DWORD got = 0;

    if (file == INVALID_HANDLE_VALUE)
        return NULL;
    *size = GetFileSize(file, NULL);
    if (*size != INVALID_FILE_SIZE && *size < SERVED_MANIFEST_MAX)
        bytes = VirtualAlloc(NULL, *size + 1, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (bytes && (!ReadFile(file, bytes, *size, &got, NULL) || got != *size)) {
        VirtualFree(bytes, 0, MEM_RELEASE);
        bytes = NULL;
    }
    CloseHandle(file);
    if (bytes)
        bytes[*size] = 0;
    return bytes;
}

static void served_list_free(struct served_list *l)
{
    if (l->e)
        VirtualFree(l->e, 0, MEM_RELEASE);
    if (l->text)
        VirtualFree(l->text, 0, MEM_RELEASE);
    if (l->walk_text)
        VirtualFree(l->walk_text, 0, MEM_RELEASE);
    if (l->slots)
        VirtualFree(l->slots, 0, MEM_RELEASE);
    l->e = NULL; l->text = l->walk_text = l->walk_end = NULL; l->slots = NULL;
    l->count = l->slot_count = 0; l->set = NULL;
}

static BOOL served_list_room(struct served_list *l)
{
    if (!l->e)
        l->e = VirtualAlloc(NULL, SERVED_FILES_MAX * sizeof(struct served_entry), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    return l->e != NULL && l->count < SERVED_FILES_MAX;
}

static BOOL served_hex16(const char *s)
{
    int i;

    for (i = 0; i < 16; i++)
        if (!((s[i] >= '0' && s[i] <= '9') || ((s[i] | 0x20) >= 'a' && (s[i] | 0x20) <= 'f')))
            return FALSE;
    return TRUE;
}

/* Parses a manifest held in l->text (size bytes, 0 after them). The count of entries, or -1 when it is not one.
   Lines that do not parse are skipped and counted in *bad. */
static int served_parse(struct served_list *l, DWORD size, DWORD *bad)
{
    char *line, *end, *file_end = l->text + size;
    int first = 1;

    *bad = 0;
    for (line = l->text; line < file_end; line = end + 1) {
        char *stop;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        stop = end;
        if (stop > line && stop[-1] == '\r')
            stop--;
        *stop = 0;
        if (first) {
            first = 0;
            if (lstrcmpA(line, "SpellExt-manifest 1"))
                return -1;
            continue;
        }
        if (line[0] == 's' && line[1] == 'e' && line[2] == 't' && line[3] == ' ') {
            l->set = line + 4;
        } else if (line[0] == 'f' && line[1] == ' ') {
            char *p = line + 2, *hash, *path;
            DWORD value = 0;
            int digits = 0;

            while (*p >= '0' && *p <= '9' && digits < 10) {
                value = value * 10 + (DWORD)(*p++ - '0');
                digits++;
            }
            if (!digits || *p != ' ') {
                (*bad)++;
                continue;
            }
            hash = ++p;
            if (hash[0] == '-' && hash[1] == ' ') {
                hash[1] = 0;
                path = hash + 2;
            } else if (served_hex16(hash) && hash[16] == ' ') {
                hash[16] = 0;
                path = hash + 17;
            } else {
                (*bad)++;
                continue;
            }
            if (!served_rel_ok(path) || !served_list_room(l)) {
                (*bad)++;
                continue;
            }
            l->e[l->count].path = path;
            l->e[l->count].size = value;
            l->e[l->count].hash = hash;
            l->e[l->count].done = 0;
            l->count++;
        } else if (line[0]) {
            (*bad)++;
        }
    }
    return first ? -1 : (int)l->count;
}

/* Index by path (case-insensitive): lookups by served_find. Duplicates keep the first. */
static BOOL served_index(struct served_list *l)
{
    DWORD i, room = 16;

    while (room < l->count * 2 + 16)
        room <<= 1;
    l->slots = VirtualAlloc(NULL, room * sizeof(DWORD), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!l->slots)
        return FALSE;
    l->slot_count = room;
    for (i = 0; i < l->count; i++) {
        DWORD k = name_hash(l->e[i].path), s = k & (room - 1);

        l->e[i].key = k;
        while (l->slots[s] && !(l->e[l->slots[s] - 1].key == k && !lstrcmpiA(l->e[l->slots[s] - 1].path, l->e[i].path)))
            s = (s + 1) & (room - 1);
        if (!l->slots[s])
            l->slots[s] = i + 1;
    }
    return TRUE;
}

static struct served_entry *served_find(const struct served_list *l, const char *path, DWORD key)
{
    DWORD s;

    if (!l->slots)
        return NULL;
    for (s = key & (l->slot_count - 1); l->slots[s]; s = (s + 1) & (l->slot_count - 1))
        if (l->e[l->slots[s] - 1].key == key && !lstrcmpiA(l->e[l->slots[s] - 1].path, path))
            return &l->e[l->slots[s] - 1];
    return NULL;
}

/* The walk (no manifest): every file the served view lists under SpellExtConfig\<dir>. A name is a file when it
   opens (its size taken there), else a folder to list (the listing's flags are not believed). */
static void served_walk(struct served_list *l, const char *dir, int depth, DWORD *list_failed)
{
    WCHAR pattern[MAX_PATH + SERVED_REL_MAX + 64], path[MAX_PATH + SERVED_REL_MAX + 64];
    WIN32_FIND_DATAW found;
    HANDLE search;
    char rel[SERVED_REL_MAX + 8];
    int dl = lstrlenA(dir);

    if (depth > SERVED_DEPTH_MAX || served_out_of_time())
        return;
    if (!served_path_w(pattern, sizeof pattern / sizeof pattern[0], L"SpellExtConfig", dir))
        return;
    {
        int n = served_wlen(pattern);

        if (n + 3 >= (int)(sizeof pattern / sizeof pattern[0]))
            return;
        pattern[n++] = L'\\';
        pattern[n++] = L'*';
        pattern[n] = 0;
    }
    search = FindFirstFileExW(pattern, FindExInfoStandard, &found, FindExSearchNameMatch, NULL, 0);
    if (search == INVALID_HANDLE_VALUE) {
        if (depth == 0 || GetLastError() != ERROR_FILE_NOT_FOUND)
            (*list_failed)++;
        return;
    }
    do {
        HANDLE file;
        int nl;

        if (found.cFileName[0] == L'.' && (!found.cFileName[1] || (found.cFileName[1] == L'.' && !found.cFileName[2])))
            continue;
        lstrcpyA(rel, dir);
        if (dl)
            lstrcatA(rel, "\\");
        nl = WideCharToMultiByte(CP_UTF8, 0, found.cFileName, -1, rel + lstrlenA(rel), SERVED_REL_MAX - lstrlenA(rel), NULL, NULL);
        if (nl <= 0) {
            if (served_said++ < SERVED_SAY_MAX)
                log_line("served mode: a name under SpellExtConfig\\%s is too long: not copied", dir);
            continue;
        }
        if (!served_rel_ok(rel) || !served_path_w(path, sizeof path / sizeof path[0], L"SpellExtConfig", rel))
            continue;
        /* (review r1) the attribute call first: its BOOL is usable (TRUE for a served file, extension-less ones too;
           FALSE for a folder), and it creates nothing. CreateFileW on a folder's name would: 7th Heaven 4.6.1's
           HCreateFileW makes a REAL folder for an extension-less unmapped name that starts a mapped one, and a real
           <game>\SpellExtConfig turns the next start into folder mode with an empty config. */
        file = served_is_file_w(path) ? CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL)
                                      : INVALID_HANDLE_VALUE;
        if (file != INVALID_HANDLE_VALUE && file != NULL) {
            DWORD size = GetFileSize(file, NULL), length = (DWORD)lstrlenA(rel) + 1;

            CloseHandle(file);
            if (!served_list_room(l) || l->walk_text + length > l->walk_end) {
                if (served_said++ < SERVED_SAY_MAX)
                    log_line("served mode: more than %u files or %u bytes of names: SpellExtConfig\\%s and the rest are not copied",
                             SERVED_FILES_MAX, SERVED_TEXT_MAX, rel);
                break;
            }
            lstrcpyA(l->walk_text, rel);
            l->e[l->count].path = l->walk_text;
            l->e[l->count].size = size;
            l->e[l->count].hash = "-";
            l->e[l->count].done = 0;
            l->count++;
            l->walk_text += length;
        } else {
            served_walk(l, rel, depth + 1, list_failed);
        }
    } while (!served_out_of_time() && FindNextFileW(search, &found));
    FindClose(search);
}

/* Makes every folder on the way to `path` (A, a full path in the copy). */
static void served_make_folders(char *path)
{
    int i, base = lstrlenA(served_game_a) + 1 + (int)sizeof SERVED_FOLDER_NAME - 1;

    for (i = base; path[i]; i++)
        if (path[i] == '\\') {
            path[i] = 0;
            CreateDirectoryA(path, NULL);
            path[i] = '\\';
        }
}

/* Copies one served file into the copy. `want` is the manifest's size, or INVALID_FILE_SIZE (a walk's). */
static BOOL served_copy_one(const char *rel, DWORD want, const char **why)
{
    WCHAR from[MAX_PATH + SERVED_REL_MAX + 64];
    char to[MAX_PATH + SERVED_REL_MAX + 64];
    HANDLE in, out;
    DWORD size, total = 0, got, put;
    BOOL ok = TRUE;

    *why = "its path cannot be written in the ANSI code page or is too long";
    if (!served_path_w(from, sizeof from / sizeof from[0], L"SpellExtConfig", rel) || !served_copy_path_a(to, sizeof to, rel))
        return FALSE;
    in = served_is_file_w(from) ? CreateFileW(from, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL)
                                : INVALID_HANDLE_VALUE;
    if (in == INVALID_HANDLE_VALUE || in == NULL) {
        *why = "the served file does not open (is it in the mod?)";
        return FALSE;
    }
    size = GetFileSize(in, NULL);
    if (size == INVALID_FILE_SIZE || (want != INVALID_FILE_SIZE && size != want)) {
        CloseHandle(in);
        *why = "the served file's size is not the manifest's (another active mod serves this name?)";
        return FALSE;
    }
    served_make_folders(to);
    out = CreateFileA(to, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (out == INVALID_HANDLE_VALUE) {
        CloseHandle(in);
        *why = "the copy cannot be written";
        return FALSE;
    }
    for (;;) {
        got = 0;
        if (!ReadFile(in, served_buffer, SERVED_BUFFER, &got, NULL)) {
            ok = FALSE;
            break;
        }
        if (!got)
            break;
        if (!WriteFile(out, served_buffer, got, &put, NULL) || put != got) {
            ok = FALSE;
            break;
        }
        total += got;
    }
    CloseHandle(in);
    if (ok)
        SetFileTime(out, NULL, NULL, &served_stamp);
    CloseHandle(out);
    if (!ok || total != size) {
        DeleteFileA(to);
        *why = ok ? "the served file gave fewer bytes than its size" : "a read or write failed";
        return FALSE;
    }
    return TRUE;
}

/* The copy's file is the served one byte for byte (the walk's test). */
static BOOL served_same_bytes(const char *rel)
{
    WCHAR from[MAX_PATH + SERVED_REL_MAX + 64];
    char to[MAX_PATH + SERVED_REL_MAX + 64];
    HANDLE a, b;
    DWORD got_a, got_b, i;
    BOOL same = TRUE;

    if (!served_path_w(from, sizeof from / sizeof from[0], L"SpellExtConfig", rel) || !served_copy_path_a(to, sizeof to, rel))
        return FALSE;
    a = served_is_file_w(from) ? CreateFileW(from, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL)
                               : INVALID_HANDLE_VALUE;
    if (a == INVALID_HANDLE_VALUE || a == NULL)
        return FALSE;
    b = CreateFileA(to, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (b == INVALID_HANDLE_VALUE) {
        CloseHandle(a);
        return FALSE;
    }
    for (;;) {
        got_a = got_b = 0;
        if (!ReadFile(a, served_buffer, SERVED_BUFFER, &got_a, NULL) || !ReadFile(b, served_buffer2, SERVED_BUFFER, &got_b, NULL) ||
            got_a != got_b) {
            same = FALSE;
            break;
        }
        if (!got_a)
            break;
        for (i = 0; i < got_a; i++)
            if (served_buffer[i] != served_buffer2[i]) {
                same = FALSE;
                break;
            }
        if (!same)
            break;
    }
    CloseHandle(a);
    CloseHandle(b);
    return same;
}

/* The size of a file of the copy, or INVALID_FILE_SIZE when it is not there (or is a folder). */
static DWORD served_copy_size(const char *rel)
{
    char to[MAX_PATH + SERVED_REL_MAX + 64];
    WIN32_FILE_ATTRIBUTE_DATA data;

    if (!served_copy_path_a(to, sizeof to, rel) || !GetFileAttributesExA(to, GetFileExInfoStandard, &data) ||
        (data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) || data.nFileSizeHigh)
        return INVALID_FILE_SIZE;
    return data.nFileSizeLow;
}

/* Removes a file of the copy that the new set lacks, and its folders as they become empty. */
static BOOL served_remove(const char *rel)
{
    char to[MAX_PATH + SERVED_REL_MAX + 64];
    int i, base;
    BOOL gone;

    if (!served_copy_path_a(to, sizeof to, rel))
        return FALSE;
    gone = DeleteFileA(to);
    base = lstrlenA(served_game_a) + 1 + (int)sizeof SERVED_FOLDER_NAME - 1;
    for (i = lstrlenA(to) - 1; i > base; i--)
        if (to[i] == '\\') {
            to[i] = 0;
            if (!RemoveDirectoryA(to))
                break;
        }
    return gone;
}

/* Writes the copy's manifest: the set (or "incomplete") and every entry now in the copy. Through a temporary file,
   so a copy that stops half way never has a manifest that claims more than it holds. */
static void served_write_manifest(const struct served_list *l, const char *set)
{
    char path[MAX_PATH + 128], temp[MAX_PATH + 128], line[SERVED_REL_MAX + 64];
    HANDLE file;
    DWORD i, put;
    BOOL ok;

    wsprintfA(path, "%s\\" SERVED_FOLDER_NAME "\\" SERVED_MANIFEST_NAME, served_game_a);
    wsprintfA(temp, "%s.new", path);
    file = CreateFileA(temp, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (file == INVALID_HANDLE_VALUE) {
        log_line("served mode: the copy's manifest cannot be written (%s, error %lu): the next start compares again", temp, GetLastError());
        return;
    }
    wsprintfA(line, "SpellExt-manifest 1\r\nset %s\r\n", set);
    ok = WriteFile(file, line, (DWORD)lstrlenA(line), &put, NULL);
    for (i = 0; ok && i < l->count; i++) {
        if (!l->e[i].done)
            continue;
        wsprintfA(line, "f %lu %s %s\r\n", l->e[i].size, l->e[i].hash, l->e[i].path);
        ok = WriteFile(file, line, (DWORD)lstrlenA(line), &put, NULL);
    }
    CloseHandle(file);
    if (!ok || !MoveFileExA(temp, path, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        DeleteFileA(temp);
        log_line("served mode: the copy's manifest cannot be written (%s): the next start compares again", path);
    }
}

static void served_write_note(void)
{
    static const char note[] =
        "This folder is a COPY that FF7 SpellExt makes of the SpellExtConfig inside a 7th Heaven mod (.iro).\r\n"
        "It is made again whenever the mod's files change. Do not edit it: edits are lost or ignored.\r\n"
        "Edit the mod's own files instead. It is safe to delete this folder (it is made again at the next start),\r\n"
        "and it can be deleted when the mod is removed. cache\\ holds files the DLL makes (converted pictures).\r\n";
    char path[MAX_PATH + 96];
    HANDLE file;
    DWORD put;

    wsprintfA(path, "%s\\" SERVED_FOLDER_NAME "\\" SERVED_NOTE_NAME, served_game_a);
    if (GetFileAttributesA(path) != INVALID_FILE_ATTRIBUTES)
        return;
    file = CreateFileA(path, GENERIC_WRITE, 0, NULL, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, NULL);
    if (file != INVALID_HANDLE_VALUE) {
        WriteFile(file, note, sizeof note - 1, &put, NULL);
        CloseHandle(file);
    }
}

/* The copy, once a run, on the game's main thread. `when` for the log. */
static void served_copy(const char *when)
{
    struct served_list now, before;
    WCHAR manifest_w[MAX_PATH + 96];
    char root[MAX_PATH + 64], old_path[MAX_PATH + 96];
    DWORD size = 0, bad = 0, i, kept = 0, copied = 0, failed = 0, removed = 0, list_failed = 0, written_kb = 0;
    BOOL from_manifest = FALSE, same_set;
    const char *why;

    if (InterlockedExchange(&served_ran, 1))
        return;
    served_start = GetTickCount();
    GetSystemTimeAsFileTime(&served_stamp);
    now.e = before.e = NULL; now.count = before.count = 0; now.set = before.set = NULL;
    now.text = before.text = NULL; now.walk_text = now.walk_end = before.walk_text = before.walk_end = NULL;
    now.slots = before.slots = NULL; now.slot_count = before.slot_count = 0;
    log_line("served mode: %s (thread %lu): the served SpellExtConfig is copied to %s", when, GetCurrentThreadId(), config_dir);
    served_buffer = VirtualAlloc(NULL, SERVED_BUFFER * 2, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!served_buffer) {
        log_line("served mode: NO copy: no memory for the buffers; the copy as it was (if any) is read");
        return;
    }
    served_buffer2 = served_buffer + SERVED_BUFFER;
    wsprintfA(root, "%s\\" SERVED_FOLDER_NAME, served_game_a);
    CreateDirectoryA(root, NULL);
    if (GetFileAttributesA(root) == INVALID_FILE_ATTRIBUTES) {
        log_line("served mode: NO copy: the folder %s cannot be made (error %lu): no config is read this run", root, GetLastError());
        goto done;
    }

    /* the served manifest, else the walk */
    if (served_path_w(manifest_w, sizeof manifest_w / sizeof manifest_w[0], L"SpellExtConfig", SERVED_MANIFEST_NAME) &&
        served_is_file_w(manifest_w) && (now.text = served_read_w(manifest_w, &size)) != NULL) {
        if (served_parse(&now, size, &bad) < 0 || !now.set || !now.set[0]) {
            log_line("served mode: SpellExtConfig\\" SERVED_MANIFEST_NAME " is served but is not a manifest of this form: the served view is walked instead");
            served_list_free(&now);
        } else {
            from_manifest = TRUE;
            if (bad)
                log_line("served mode: the manifest has %lu line(s) that are not understood or name a path that is not copied (cache\\, \"..\", a drive): skipped", bad);
        }
    }
    if (!from_manifest) {
        now.walk_text = VirtualAlloc(NULL, SERVED_TEXT_MAX, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (!now.walk_text) {
            log_line("served mode: NO copy: no memory for the walk");
            goto done;
        }
        now.walk_end = now.walk_text + SERVED_TEXT_MAX;
        {
            char *base = now.walk_text;

            served_walk(&now, "", 0, &list_failed);
            now.walk_text = base;           /* (served_list_free frees from the start) */
        }
        now.set = "walk";
        log_line("served mode: no manifest is served (SpellExtConfig\\" SERVED_MANIFEST_NAME ", written by the build tool): the served view was walked: %lu files, %lu listing(s) failed, %lu ms",
                 now.count, list_failed, GetTickCount() - served_start);
        if (!now.count)
            log_line("served mode: NOTHING is served under <game>\\SpellExtConfig (no active mod holds a SpellExtConfig folder?)");
    }

    /* the copy's own manifest */
    wsprintfA(old_path, "%s\\" SERVED_MANIFEST_NAME, root);
    if ((before.text = served_read_a(old_path, &size)) != NULL) {
        DWORD old_bad;

        if (served_parse(&before, size, &old_bad) < 0 || !served_index(&before))
            served_list_free(&before);
    }
    same_set = from_manifest && before.set && !lstrcmpA(before.set, now.set) && lstrcmpA(now.set, "incomplete") && lstrcmpA(now.set, "walk");
    if (!served_index(&now)) {
        log_line("served mode: NO copy: no memory for the index");
        goto done;
    }

    for (i = 0; i < now.count; i++) {
        struct served_entry *e = &now.e[i], *old = served_find(&before, e->path, e->key);
        DWORD on_disk;

        if (served_out_of_time()) {
            log_line("served mode: the copy took more than %lu s: stopped; %lu file(s) are not copied this run", SERVED_BUDGET_MS / 1000, now.count - i);
            failed += now.count - i;
            break;
        }
        on_disk = served_copy_size(e->path);
        if (on_disk == e->size && e->size != INVALID_FILE_SIZE) {
            if (same_set || (from_manifest && old && old->hash[0] != '-' && !lstrcmpiA(old->hash, e->hash) && old->size == e->size)) {
                e->done = 1;
                kept++;
                continue;
            }
            if (!from_manifest && served_same_bytes(e->path)) {
                e->done = 1;
                kept++;
                continue;
            }
        }
        if (served_copy_one(e->path, from_manifest ? e->size : INVALID_FILE_SIZE, &why)) {
            e->done = 1;
            copied++;
            written_kb += (e->size + 1023) >> 10;
        } else {
            failed++;
            served_remove(e->path);     /* absent, not an older copy of it, so the reader says so */
            if (served_said++ < SERVED_SAY_MAX)
                log_line("served mode: SpellExtConfig\\%s NOT copied: %s", e->path, why);
        }
    }
    /* what the copy held that the set no longer has */
    for (i = 0; i < before.count; i++)
        if (!served_find(&now, before.e[i].path, before.e[i].key) && served_remove(before.e[i].path))
            removed++;
    served_write_manifest(&now, failed ? "incomplete" : now.set);
    served_write_note();
    if (!copied && !removed && !failed)
        log_line("served mode: unchanged: %lu files checked in %lu ms (%s)", kept, GetTickCount() - served_start,
                 from_manifest ? "the manifest's set is the copy's" : "the walk found the copy the same");
    else
        log_line("served mode: copied %lu file(s) (%lu KB), %lu unchanged, %lu removed, %lu FAILED, in %lu ms (%s)%s", copied, written_kb,
                 kept, removed, failed, GetTickCount() - served_start, from_manifest ? "manifest" : "walk",
                 failed ? ": the files that failed are absent this run; the next start tries them again" : "");
done:
    served_list_free(&now);
    served_list_free(&before);
    VirtualFree(served_buffer, 0, MEM_RELEASE);
    served_buffer = served_buffer2 = NULL;
}

/* At WinMain: put the bytes back, copy, then what folder mode runs from DllMain. */
__attribute__((force_align_arg_pointer)) void __cdecl served_at_winmain(void)
{
    DWORD old_protect;
    BYTE *p = served_winmain_saved_place;
    int i;
    static LONG once;

    if (InterlockedExchange(&once, 1))
        return;                     /* (review r1) the trampoline path leaves the jump in place: never twice */
    if (p && p[0] == 0xe9) {
        if (VirtualProtect(p, 5, PAGE_EXECUTE_READWRITE, &old_protect)) {
            for (i = 0; i < 5; i++)
                p[i] = served_winmain_bytes[i];
            VirtualProtect(p, 5, old_protect, &old_protect);
            FlushInstructionCache(GetCurrentProcess(), p, 5);
        } else {
            served_winmain_target = (DWORD)served_trampoline;   /* the jump stays: WinMain is entered through the copy of its first bytes */
            log_line("served mode: WinMain's first bytes could not be put back (error %lu): it goes on through a copy of them", GetLastError());
        }
    }
    served_copy("the game's WinMain has started");
    log_key_early();                /* (log) log = off counts from here in served mode */
    field_limits_dllmain();         /* (field limits) as folder mode at DllMain: still before FFNx's window routine */
    battle_limits_dllmain();        /* (more enemies) the same */
    live_tables_refresh("the served config copied");
}

__attribute__((naked)) void served_winmain_stub(void)
{
    __asm__(
        "pushal\n"
        "pushfl\n"
        "call _served_at_winmain\n"
        "popfl\n"
        "popal\n"
        "jmp *_served_winmain_target\n"
    );
}

/* DllMain, served mode, once the DLL is active: the jump at WinMain when its bytes are the game's. FALSE: not
   hooked (the copy is then made at the driver's entry, and field_limits / more_enemies stay off this run). */
static BOOL served_hook_winmain(void)
{
    BYTE *p = (BYTE *)SERVED_WINMAIN;
    DWORD old_protect;
    int i;

    if ((DWORD)GetModuleHandleA(NULL) != 0x00400000u || IsBadReadPtr(p, 8) ||
        p[0] != 0x55 || p[1] != 0x8b || p[2] != 0xec || p[3] != 0xb8 || p[4] != 0x74 || p[5] != 0xac || p[6] != 0x00 || p[7] != 0x00) {
        log_line("served mode: WinMain (%08lx) is not as the game has it (%02x %02x %02x %02x %02x, not 55 8b ec b8 74 ac 00 00): not hooked; the copy is made at the driver's entry, and field_limits / more_enemies stay OFF this run (FFNx takes the game's addresses before then)",
                 (DWORD)p, IsBadReadPtr(p, 5) ? 0 : p[0], IsBadReadPtr(p, 5) ? 0 : p[1], IsBadReadPtr(p, 5) ? 0 : p[2],
                 IsBadReadPtr(p, 5) ? 0 : p[3], IsBadReadPtr(p, 5) ? 0 : p[4]);
        return FALSE;
    }
    served_trampoline = VirtualAlloc(NULL, 16, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!served_trampoline || !VirtualProtect(p, 5, PAGE_EXECUTE_READWRITE, &old_protect)) {
        log_line("served mode: WinMain cannot be hooked (error %lu): the copy is made at the driver's entry, and field_limits / more_enemies stay OFF this run",
                 GetLastError());
        return FALSE;
    }
    /* the trampoline holds WinMain's first two whole instructions (push ebp; mov ebp,esp; mov eax,0000ac74: 8 bytes),
       then a jump to 0067db38 (review r1: 5 bytes would land inside the mov) */
    for (i = 0; i < 5; i++)
        served_winmain_bytes[i] = p[i];
    for (i = 0; i < 8; i++)
        served_trampoline[i] = p[i];
    served_trampoline[8] = 0xe9;
    *(DWORD *)(served_trampoline + 9) = (SERVED_WINMAIN + 8) - ((DWORD)served_trampoline + 13);
    served_winmain_target = SERVED_WINMAIN;
    served_winmain_saved_place = p;
    p[0] = 0xe9;
    *(DWORD *)(p + 1) = (DWORD)served_winmain_stub - (SERVED_WINMAIN + 5);
    VirtualProtect(p, 5, old_protect, &old_protect);
    FlushInstructionCache(GetCurrentProcess(), p, 5);
    log_line("served mode: WinMain (%08lx) goes through this DLL once: the served config is copied there", (DWORD)p);
    return TRUE;
}

/* ==== SERVED CONFIG: end ==== */
