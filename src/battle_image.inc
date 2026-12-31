/* ==== BATTLE IMAGE: BEGIN ==== an animated picture that crosses the battle screen again and again, set by [battle_image NAME] sections of
   FF7_SpellExt_UI.ini (tools/work/battle_ui_image: PLAN.md, READY.md). READ FROM CODE, not from a run of the game, where nothing else is said.

   Two calls of the game are chained, each only when a section needs it:
     0041bd93  in the battle's main loop 0041bab3, 0042908c(running, 2): the black fades, the last things drawn before FFNx clears the
               depth buffer and the windows come. layer = behind is drawn just before it: over models, effects and numbers.
     0041be2b  in the same loop, 006cee84(): the battle windows' lists. layer = over is drawn just after it.
   The picture is a texture object of the game's own kind (006710ac, blend mode 0: the picture's transparency counts), an 8-bit .tex with a
   transparency for each of its colours, made from the PNG in the cache folder. Nothing of the game is written.
   (tools/work/battle_ui_image/through_summons: DESIGN.md) summons = stay: it also stays while the time stop byte is set, by summons, some limits
   and enemy attacks; should the command window be away then, it glides down to the lower edge of the 3D picture, and up again. */
#define SITE_BI_BEHIND          0x0041bd93u
#define FN_BI_BEHIND            0x0042908cu
#define SITE_BI_OVER            0x0041be2bu
#define FN_BI_OVER              0x006cee84u
#define FN_BI_ADD_QUADS         0x0066e272u  /* (count, object): room at object +0x70 */
#define FN_BI_EMPTY             0x0066e62cu  /* (object): what it holds is no longer of this picture */
#define FN_BI_RENDER            0x0066e641u  /* (object, game) */
#define FN_BI_STATE             0x00660c3au  /* (state, value, game): 2 = smoothing, 0x0e = no culling, as 0042908c's neighbours do */
#define FN_BI_GAME              0x00676578u
#define FN_BI_DRAWING           0x0066c3bfu  /* 0 on an update that is not drawn */
#define FN_BI_LOAD              0x006710acu  /* (1, 0xc, source, name, context) */
#define FN_BI_FREE              0x00671082u  /* (address of the object's pointer) */
#define FN_BI_SOURCE            0x006745e6u  /* (blend mode, source) */
#define FN_BI_BLEND             0x00674659u
#define FN_BI_MODE_SET          0x0067453au
#define FN_BI_MODE_GET          0x00674530u
#define ADDR_BI_WINDOWS_ON      0x00cc0828u  /* word: 2 while the battle's windows are drawn (0041bdcf) */
#define ADDR_BI_TIME_STOP       0x00bfb2ecu  /* byte: 1 while a summon or the like has the picture */
#define ADDR_BI_HIDDEN          0x00bf2150u  /* byte: script opcode 8e sets it, 8f clears it */
#define ADDR_BI_BLACK           0x00bf2de8u  /* byte: 1 once the battle goes black for good (task 005bcd42) */
#define ADDR_BI_BLACK_LEVEL     0x00bfb2e8u  /* byte: how black, ff = wholly; 006cf5c5 lays that over the command window, 005bd456 over the 3D picture */
#define ADDR_BI_SCREEN          0x009acb5cu  /* int: 2 = 640 x 480 */
#define ADDR_BI_LEFT            0x009aad4cu  /* ints: the picture's limits; FFNx widens the left and the right one */
#define ADDR_BI_RIGHT           0x009ac108u  /* the last column */
#define ADDR_BI_BOTTOM          0x009ad198u  /* the last line of the 3D picture */
#define ADDR_BI_WINDOW          0x00dc3630u  /* pointer: window records, 0x98 each: x, y, w, h (shorts); +0x10 panes, +0x12 their x0 y0 x1 y1 */
#define ADDR_BI_WINDOW_STATE    0x00dc2068u  /* byte per window; window 0 is the battle's bottom window: 2 = open */
#define BI_MOST                 4            /* sections */
#define BI_NAME_ROOM            64
#define BI_FOLDER               "files\\images\\"        /* under SpellExtConfig */
#define BI_SINK                 8.0          /* the picture's lower edge goes this far behind the window's frame, whose outermost lines are clear */
#define BI_BAND                 30.0         /* where no window hides the lower edge, so much of the picture fades out */
#define BI_RAMP                 24.0         /* ... within so much from the window's end */
#define BI_PANES                3
#define BI_FRAME                6.0          /* an interface mod's frame begins so far inside its window: at the screen's side the lower edge would show beside it */
#define BI_CORNER               5.0          /* ... there the picture fades out within so much below the window's edge, where the frame begins, and is whole again BI_FRAME further in */
#define BI_GLIDE                0.5          /* summons = stay: seconds from the command window to the lower edge of the 3D picture */
#define BI_BARE                 5.0          /* ... its lower edge is soft everywhere after one part in so many of that way */

struct bi_picture {
    char name[24], file[BI_NAME_ROOM];
    int frames, columns, frame_ms, height, y, from_right, over, on, stay;     /* y: -1 = on the command window; stay: through summons too */
    double cross, wait, first;                                          /* seconds */
    int texture_w, texture_h, failed;
    DWORD texture;
    FILETIME made;                                                      /* the PNG's time */
    double time, turn, alpha;                                           /* in the round (below 0: before the first), in the frames, the fade in */
};
static struct bi_picture bi_pictures[BI_MOST], bi_before[BI_MOST];
static int bi_count, bi_before_count, bi_reading = -1;      /* the section being read; -1: none, -2: one too many */
static DWORD bi_retired[2 * BI_MOST];                       /* textures no section wants any more: freed before the next picture is drawn */
static int bi_retired_count;
static int bi_live[2];                                      /* the two calls: 0 not chained, 1 in, -1 refused for this run */
static DWORD bi_next[2] = { FN_BI_BEHIND, FN_BI_OVER };
static struct { LARGE_INTEGER last; int have; } bi_clock[2];
static LARGE_INTEGER bi_frequency;
static int bi_stood;                                        /* the command window has been open in this battle: before that nothing stays */
static double bi_drop[2] = { -1.0, -1.0 };                  /* a layer's way down from the window: 0 on it, 1 at the bottom, below 0: nothing is there, no way to go */

/* ---- The sections ---- */

static void bi_keys_begin(void)
{
    int i;

    for (i = 0; i < bi_count; i++)
        bi_before[i] = bi_pictures[i];
    bi_before_count = bi_count;
    bi_count = 0;
    bi_reading = -1;
}

/* A line [ ... ]: what follows battle_image in it, or NULL when it is not one of ours. */
static const char *bi_section_name(const char *start, const char *stop)
{
    static const char word[] = "battle_image";
    int i;

    start++;
    if (stop > start && stop[-1] == ']')
        stop--;
    for (i = 0; word[i]; i++)
        if (start + i >= stop || (start[i] | 0x20) != (word[i] | 0x20))
            return NULL;
    start += i;
    return start < stop && !is_space(*start) ? NULL : start;
}

/* A line [ ... ] of the UI file: 0 not one of ours, 1 one of ours begins, -1 one too many. */
static int bi_section(const char *start, const char *stop, int line)
{
    struct bi_picture *p;
    int i;

    bi_reading = -1;
    start = bi_section_name(start, stop);
    if (!start)
        return 0;
    if (stop > start && stop[-1] == ']')
        stop--;
    while (start < stop && is_space(*start))
        start++;
    while (stop > start && is_space(stop[-1]))
        stop--;
    if (bi_count == BI_MOST) {
        bi_reading = -2;
        log_line("UI file line %d: more than %d [battle_image] sections: this one is not used", line, BI_MOST);
        return -1;
    }
    bi_reading = bi_count++;
    p = &bi_pictures[bi_reading];
    for (i = 0; i < (int)sizeof *p; i++)
        ((BYTE *)p)[i] = 0;
    for (i = 0; i < (int)sizeof p->name - 1 && start + i < stop; i++)
        p->name[i] = start[i];
    p->frames = 1;
    p->frame_ms = 100;
    p->height = 100;
    p->y = -1;
    p->on = 1;
    p->cross = p->wait = 30.0;
    p->first = 5.0;
    p->time = -5.0;
    return 1;
}

/* A key of a [battle_image] section, whatever its value. */
static BOOL bi_is_key(const char *start, const char *key_end)
{
    static const char *const keys[] = { "file", "frames", "columns", "frame_ms", "height", "y", "from", "cross", "wait", "first", "layer", "enabled", "summons" };
    int i;

    for (i = 0; i < (int)(sizeof keys / sizeof keys[0]); i++)
        if (word_is(start, key_end, keys[i]))
            return TRUE;
    return FALSE;
}

/* 0: not a key of a [battle_image] section (or in none); 1: read; -1: a mistake (*fault says what; the default stays). */
static int bi_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    static const struct { const char *key; DWORD least, most; const char *fault; } numbers[] = {
        { "frames", 1, 256, "battle_image: frames is a number from 1 to 256: the line is not used" },
        { "columns", 1, 256, "battle_image: columns is a number from 1 to 256: the line is not used" },
        { "frame_ms", 10, 10000, "battle_image: frame_ms is a number from 10 to 10000 (thousandths of a second): the line is not used" },
        { "height", 8, 480, "battle_image: height is a number from 8 to 480 (the screen is 480 high): the line is not used" },
        { "cross", 1, 3600, "battle_image: cross is a number of seconds from 1 to 3600: the line is not used" },
        { "wait", 0, 3600, "battle_image: wait is a number of seconds from 0 to 3600: the line is not used" },
        { "first", 0, 3600, "battle_image: first is a number of seconds from 0 to 3600: the line is not used" },
        { "y", 8, 480, "battle_image: y is window (it stands on the command window) or the line of its lower edge, 8 to 480: the line is not used" },
    };
    struct bi_picture scratch, *p = bi_reading >= 0 ? &bi_pictures[bi_reading] : &scratch;
    int k, i, n;
    DWORD v;
    char *at = value;

    if (bi_reading == -1 || !bi_is_key(start, key_end))
        return 0;           /* a plain key of the UI file, under our section: read as anywhere */
    if (word_is(start, key_end, "file")) {
        n = (int)(stop - value);
        if (n < 5 || n >= BI_NAME_ROOM - 10 || value[n - 4] != '.' || (value[n - 3] | 0x20) != 'p' || (value[n - 2] | 0x20) != 'n' || (value[n - 1] | 0x20) != 'g') {
            *fault = "battle_image: file is the name of a .png in SpellExtConfig\\files\\images (at most 53 characters): the line is not used";
            return -1;
        }
        for (i = 0; i < n; i++)
            if ((BYTE)value[i] < 0x20 || (BYTE)value[i] > 0x7e || value[i] == '\\' || value[i] == '/' || value[i] == ':' || value[i] == '*' || value[i] == '?' ||
                value[i] == '"' || value[i] == '<' || value[i] == '>' || value[i] == '|') {
                *fault = "battle_image: file is a plain file name, without a folder: the line is not used";
                return -1;
            }
        for (i = 0; i < n; i++)
            p->file[i] = value[i];
        p->file[n] = 0;
        return 1;
    }
    if (word_is(start, key_end, "from") || word_is(start, key_end, "layer") || word_is(start, key_end, "enabled") || word_is(start, key_end, "summons")) {
        static const struct { const char *key, *zero, *one, *zero2, *one2, *fault; } pairs[] = {
            { "from", "left", "right", "left", "right", "battle_image: from is left or right: the line is not used" },
            { "layer", "behind", "over", "behind", "over", "battle_image: layer is behind or over (the windows): the line is not used" },
            { "enabled", "off", "on", "no", "yes", "battle_image: enabled is on or off: the line is not used" },
            { "summons", "hide", "stay", "hide", "stay", "battle_image: summons is hide or stay: the line is not used" },
        };

        k = word_is(start, key_end, "from") ? 0 : word_is(start, key_end, "layer") ? 1 : word_is(start, key_end, "enabled") ? 2 : 3;
        i = word_is(value, stop, pairs[k].one) || word_is(value, stop, pairs[k].one2);
        if (!i && !word_is(value, stop, pairs[k].zero) && !word_is(value, stop, pairs[k].zero2)) {
            *fault = pairs[k].fault;
            return -1;
        }
        *(k == 0 ? &p->from_right : k == 1 ? &p->over : k == 2 ? &p->on : &p->stay) = i;
        return 1;
    }
    for (k = 0; k < (int)(sizeof numbers / sizeof numbers[0]); k++)
        if (word_is(start, key_end, numbers[k].key))
            break;
    if (k == (int)(sizeof numbers / sizeof numbers[0]))
        return 0;
    if (k == 7 && word_is(value, stop, "window")) {
        p->y = -1;
        return 1;
    }
    if (!parse_number(&at, stop, &v) || at != stop || v < numbers[k].least || v > numbers[k].most) {
        *fault = numbers[k].fault;
        return -1;
    }
    switch (k) {
    case 0: p->frames = (int)v; break;
    case 1: p->columns = (int)v; break;
    case 2: p->frame_ms = (int)v; break;
    case 3: p->height = (int)v; break;
    case 4: p->cross = (double)(int)v; break;
    case 5: p->wait = (double)(int)v; break;
    case 6: p->first = (double)(int)v; p->time = -p->first; break;
    default: p->y = (int)v; break;
    }
    return 1;
}

static BOOL bi_png_time(const char *file, FILETIME *when)
{
    WIN32_FILE_ATTRIBUTE_DATA info;
    char path[MAX_PATH + 200];

    lstrcpyA(path, config_dir);
    lstrcatA(path, BI_FOLDER);
    lstrcatA(path, file);
    if (!GetFileAttributesExA(path, GetFileExInfoStandard, &info) || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY))
        return FALSE;
    *when = info.ftLastWriteTime;
    return TRUE;
}

/* The UI file is read: a texture whose section and picture are still the same is kept, the others are given up. */
static void bi_keys_end(void)
{
    int i, k;
    FILETIME now;

    bi_reading = -1;
    for (i = 0; i < bi_count; i++) {
        struct bi_picture *p = &bi_pictures[i];

        if (!p->columns || p->columns > p->frames)
            p->columns = p->frames;
        if (!p->file[0]) {
            p->failed = 1;
            if (p->on)
                log_line("battle_image %s: no file = NAME.png: it is not shown", p->name);
        }
        for (k = 0; k < bi_before_count; k++)
            if (p->on && bi_before[k].texture && !lstrcmpiA(p->file, bi_before[k].file) && bi_png_time(p->file, &now) &&
                CompareFileTime(&now, &bi_before[k].made) == 0) {
                p->texture = bi_before[k].texture;
                p->texture_w = bi_before[k].texture_w;
                p->texture_h = bi_before[k].texture_h;
                p->made = now;
                bi_before[k].texture = 0;
                break;
            }
    }
    for (k = 0; k < bi_before_count; k++)
        if (bi_before[k].texture && bi_retired_count < (int)(sizeof bi_retired / sizeof bi_retired[0])) {
            bi_retired[bi_retired_count++] = bi_before[k].texture;
            bi_before[k].texture = 0;
        }
    bi_before_count = 0;
}

/* Never in the picture they were drawn in: FFNx may still hold them for its end. */
static void bi_free_retired(void)
{
    while (bi_retired_count > 0)
        ((void (__cdecl *)(DWORD *))FN_BI_FREE)(&bi_retired[--bi_retired_count]);
}

/* load_scene_hook: a load begins (a battle's, a `next`'s): the rounds start again */
static void bi_new_battle(void)
{
    int i;

    for (i = 0; i < bi_count; i++) {
        bi_pictures[i].time = -bi_pictures[i].first;
        bi_pictures[i].turn = bi_pictures[i].alpha = 0.0;
    }
    bi_stood = 0;
}

/* ---- The PNG made into a .tex: 256 colours, each with its transparency ---- */

struct bi_bin { DWORD count, r, g, b, a; BYTE at[4]; BYTE box; };
static struct { int low[4], high[4]; DWORD count; } bi_box[256];

static void bi_measure(const struct bi_bin *bin, int bins, int box)
{
    int i, k;

    for (k = 0; k < 4; k++)
        bi_box[box].low[k] = 255, bi_box[box].high[k] = 0;
    bi_box[box].count = 0;
    for (i = 0; i < bins; i++)
        if (bin[i].box == box) {
            for (k = 0; k < 4; k++) {
                if (bin[i].at[k] < bi_box[box].low[k])
                    bi_box[box].low[k] = bin[i].at[k];
                if (bin[i].at[k] > bi_box[box].high[k])
                    bi_box[box].high[k] = bin[i].at[k];
            }
            bi_box[box].count += bin[i].count;
        }
}

/* rgba: w x h; palette: 256 x B, G, R, A; indices. FALSE: out of memory. Entry 0 is the wholly clear one, in the mean colour of what is nearly clear.
   Up to 255 other colours are kept exactly, more are brought down to 255 (median cut over colour and transparency). */
static BOOL bi_quantize(BYTE *rgba, DWORD pixels, BYTE *palette, BYTE *indices)
{
    DWORD i, n = 0, sum[4] = { 0, 0, 0, 0 };
    int k, c, boxes, bins = 0;
    DWORD *exact = PX_ALLOC(256 * 4);
    WORD *map = NULL;
    struct bi_bin *bin = NULL;
    BOOL ok = FALSE;

    if (!exact)
        return FALSE;
    for (i = 0; i < pixels; i++) {
        BYTE *p = rgba + i * 4;

        if (p[3] < 3)
            p[0] = p[1] = p[2] = p[3] = 0;
        else if (p[3] >= 0xfd)
            p[3] = 0xff;                    /* fe is a word of its own to the driver: "the game's half" */
        if (p[3] && p[3] < 0x90 && sum[3] < 0xff0000)
            sum[0] += p[0], sum[1] += p[1], sum[2] += p[2], sum[3]++;
    }
    for (i = 0; i < 1024; i++)
        palette[i] = 0;
    if (sum[3])
        for (k = 0; k < 3; k++)
            palette[2 - k] = (BYTE)(sum[k] / sum[3]);
    for (i = 0; i < pixels; i++) {
        DWORD v = *(DWORD *)(rgba + i * 4);

        if (!v) {
            indices[i] = 0;
            continue;
        }
        if (i && v == *(DWORD *)(rgba + i * 4 - 4)) {
            indices[i] = indices[i - 1];
            continue;
        }
        for (c = 0; c < (int)n && exact[c] != v; c++)
            ;
        if (c == (int)n) {
            if (n == 255)
                break;
            exact[n++] = v;
        }
        indices[i] = (BYTE)(c + 1);
    }
    if (i == pixels) {
        for (c = 0; c < (int)n; c++) {
            const BYTE *p = (const BYTE *)&exact[c];

            palette[c * 4 + 4] = p[2], palette[c * 4 + 5] = p[1], palette[c * 4 + 6] = p[0], palette[c * 4 + 7] = p[3];
        }
        PX_FREE(exact);
        return TRUE;
    }
    PX_FREE(exact);
    /* too many: bins of 4 bits a colour and 3 of transparency, cut into 255 boxes, each box's mean its colour */
#define BI_BIN(p)   ((DWORD)((p)[0] >> 4) << 11 | (DWORD)((p)[1] >> 4) << 7 | (DWORD)((p)[2] >> 4) << 3 | (DWORD)((p)[3] >> 5))
    map = PX_ALLOC(32768 * sizeof *map);
    bin = PX_ALLOC(32768 * sizeof *bin);
    if (!map || !bin)
        goto done;
    for (i = 0; i < pixels; i++) {
        const BYTE *p = rgba + i * 4;
        struct bi_bin *b;

        if (!p[3])
            continue;
        b = &bin[BI_BIN(p)];
        b->count++;
        b->r += p[0], b->g += p[1], b->b += p[2], b->a += p[3];
    }
    for (i = 0; i < 32768; i++)
        if (bin[i].count) {
            struct bi_bin b = bin[i];

            b.at[0] = (BYTE)(i >> 11), b.at[1] = (BYTE)(i >> 7 & 15), b.at[2] = (BYTE)(i >> 3 & 15), b.at[3] = (BYTE)((i & 7) * 2);
            b.box = 0;
            bin[i].count = 0;
            map[i] = (WORD)bins;
            bin[bins++] = b;                /* bins <= i: nothing unread is written over */
        }
    bi_measure(bin, bins, 0);
    for (boxes = 1; boxes < 255; boxes++) {
        int best = -1, axis = 0, half;
        DWORD most = 0, here = 0;

        for (c = 0; c < boxes; c++)
            for (k = 0; k < 4; k++) {
                DWORD wide = (DWORD)(bi_box[c].high[k] - bi_box[c].low[k]), weight = bi_box[c].count > 4000000 ? 4000000 : bi_box[c].count;

                if (wide && wide * wide * (weight / 64 + 1) > most)
                    most = wide * wide * (weight / 64 + 1), best = c, axis = k;
            }
        if (best < 0)
            break;
        /* the median along the axis; at least one step on each side */
        for (half = bi_box[best].low[axis]; half < bi_box[best].high[axis] - 1; half++) {
            for (c = 0; c < bins; c++)
                if (bin[c].box == best && bin[c].at[axis] == half)
                    here += bin[c].count;
            if (here >= bi_box[best].count / 2)
                break;
        }
        for (c = 0; c < bins; c++)
            if (bin[c].box == best && bin[c].at[axis] > half)
                bin[c].box = (BYTE)boxes;
        bi_measure(bin, bins, best);
        bi_measure(bin, bins, boxes);
    }
    for (c = 0; c < boxes; c++) {
        DWORD total = 0;
        double mean[4] = { 0, 0, 0, 0 };

        for (i = 0; i < (DWORD)bins; i++)
            if (bin[i].box == c)
                total += bin[i].count, mean[0] += bin[i].b, mean[1] += bin[i].g, mean[2] += bin[i].r, mean[3] += bin[i].a;
        for (k = 0; k < 4 && total; k++)
            palette[c * 4 + 4 + k] = (BYTE)(int)(mean[k] / total + 0.5);
        if (palette[c * 4 + 7] == 0xfe)
            palette[c * 4 + 7] = 0xff;
    }
    for (i = 0; i < pixels; i++) {
        const BYTE *p = rgba + i * 4;

        indices[i] = p[3] ? (BYTE)(bin[map[BI_BIN(p)]].box + 1) : 0;
    }
    ok = TRUE;
done:
    if (map)
        PX_FREE(map);
    if (bin)
        PX_FREE(bin);
    return ok;
}

/* The PNG at `path` as a .tex at `out`. NULL, or why not. */
static const char *bi_convert(const char *path, const char *out)
{
    HANDLE file = CreateFileA(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    DWORD size, got = 0;
    px_u32 w = 0, h = 0, tex_size = 0;
    const char *why = "could not be read";
    BYTE *png = NULL, *rgba = NULL, *indices = NULL, *tex = NULL, *palette = NULL;

    if (file != INVALID_HANDLE_VALUE) {
        size = GetFileSize(file, NULL);
        if (size == INVALID_FILE_SIZE || size >= 64u * 1024 * 1024)
            why = "too large a file";
        else if ((png = PX_ALLOC(size + 1)) == NULL)
            why = "out of memory";
        else if (ReadFile(file, png, size, &got, NULL) && got == size)
            rgba = px_decode_png(png, size, &w, &h, &why);
        CloseHandle(file);
    }
    if (rgba) {
        why = "out of memory";
        indices = PX_ALLOC(w * h);
        palette = PX_ALLOC(1024);
        if (indices && palette && bi_quantize(rgba, w * h, palette, indices))
            tex = px_build_tex_keyed(w, h, palette, indices, &tex_size, 0);
    }
    if (tex) {
        file = CreateFileA(out, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
        why = "the converted file could not be written";
        if (file != INVALID_HANDLE_VALUE) {
            if (WriteFile(file, tex, tex_size, &got, NULL) && got == tex_size)
                why = NULL;
            CloseHandle(file);
        }
    }
    if (png)
        PX_FREE(png);
    if (rgba)
        PX_FREE(rgba);
    if (indices)
        PX_FREE(indices);
    if (palette)
        PX_FREE(palette);
    if (tex)
        PX_FREE(tex);
    return why;
}

/* FALSE: it cannot be shown; said once a reading of the files */
static BOOL bi_load(struct bi_picture *p)
{
    static char folder[MAX_PATH + 200];     /* handed to the game's loader, which may keep the pointer: always the same text */
    char path[MAX_PATH + 200], cache[MAX_PATH + 200], name[BI_NAME_ROOM + 16];
    WIN32_FILE_ATTRIBUTE_DATA info;
    WORD w = 0, h = 0;
    BYTE source[0x80];
    DWORD saved, game;
    const char *why = NULL;

    lstrcpyA(path, config_dir);
    lstrcatA(path, BI_FOLDER);
    lstrcatA(path, p->file);
    lstrcpyA(folder, config_dir);
    lstrcatA(folder, CACHE_FOLDER_NAME);
    CreateDirectoryA(folder, NULL);
    lstrcatA(folder, "\\");
    lstrcpyA(name, "sximage_");
    lstrcatA(name, p->file);
    lstrcpyA(name + lstrlenA(name) - 4, ".tex");
    lstrcpyA(cache, folder);
    lstrcatA(cache, name);
    if (!bi_png_time(p->file, &p->made))
        why = "no such file";
    else {
        if (!GetFileAttributesExA(cache, GetFileExInfoStandard, &info) || CompareFileTime(&info.ftLastWriteTime, &p->made) != 0 || ci_tex_header(cache, &w, &h)) {
            why = bi_convert(path, cache);
            if (!why)
                ci_set_file_time(cache, &p->made);
        }
        if (!why)
            why = ci_tex_header(cache, &w, &h);
    }
    if (!why && ((int)w < p->columns || (int)h < (p->frames + p->columns - 1) / p->columns))
        why = "it is too small for so many frames";
    if (!why) {
        lstrcpyA(name + lstrlenA(name) - 4, ".tim");    /* the loader swaps the extension to .tex */
        game = ((DWORD (__cdecl *)(void))FN_BI_GAME)();
        saved = ((DWORD (__cdecl *)(void))FN_BI_MODE_GET)();
        ((void (__cdecl *)(int))FN_BI_MODE_SET)(0);
        ((void (__cdecl *)(int, BYTE *))FN_BI_SOURCE)(0, source);
        *(DWORD *)(source + 0x44) = 0;                  /* not from an archive */
        *(DWORD *)(source + 0x48) = 0;
        *(DWORD *)(source + 0x4c) = 0;
        *(DWORD *)(source + 0x24) = (DWORD)folder;
        ((void (__cdecl *)(int, BYTE *))FN_BI_BLEND)(0, source);        /* blend mode 0: the picture's own transparency */
        p->texture = ((DWORD (__cdecl *)(int, int, BYTE *, const char *, DWORD))FN_BI_LOAD)(1, 0xc, source, name, *(DWORD *)(game + 0x910));
        ((void (__cdecl *)(DWORD))FN_BI_MODE_SET)(saved);
        if (!p->texture)
            why = "the game's texture loader did not load it";
    }
    if (why) {
        p->failed = 1;
        log_line("battle_image %s: %s: %s: it is not shown", p->name, path, why);
        return FALSE;
    }
    p->texture_w = w;
    p->texture_h = h;
    log_line("battle_image %s: %s loaded (%d x %d, %d frames)", p->name, p->file, w, h, p->frames);
    return TRUE;
}

/* ---- The picture ---- */

struct bi_pane { double left, right, side_left, side_right; };      /* side_: where one that reaches the screen's side really ends; no such end: far away */
static struct { double line; struct bi_pane panes[BI_PANES]; int count; } bi_last;     /* the command window as it was last open */

/* The command window's upper edge and the panes that reach up to it, joined where they touch. FALSE: the window is not open. */
static BOOL bi_window(double *line, struct bi_pane *panes, int *count)
{
    const short *w = *(const short *const *)ADDR_BI_WINDOW;
    int n, i, k, top = -32768, left = *(const int *)ADDR_BI_LEFT, right = *(const int *)ADDR_BI_RIGHT + 1;

    *count = 0;
    if (!w || *(const BYTE *)ADDR_BI_WINDOW_STATE != 2 || w[2] < 32 || w[3] < 16)
        return FALSE;
    n = w[8];
    if (n < 1 || n > 16)
        return FALSE;
    for (i = 0; i < n; i++) {
        const short *p = w + 9 + i * 4;

        if (p[1] <= 16 && p[1] >= -16 && p[1] > top && p[2] - p[0] >= 32)
            top = p[1];
    }
    if (top == -32768)
        return FALSE;
    *line = (double)(w[1] + top);
    for (i = 0; i < n; i++) {
        const short *p = w + 9 + i * 4;
        double l = w[0] + p[0], r = w[0] + p[2], side_l = -1.0e6, side_r = 1.0e6;

        if (p[1] > 16 || p[1] < -16 || p[2] - p[0] < 32)
            continue;
        if (l <= left + 1)
            side_l = l, l = left - 1000.0;      /* it reaches the screen's side: no end to hide there but the frame's own (bi_corner) */
        if (r >= right - 12)
            side_r = r, r = right + 1000.0;
        for (k = 0; k < *count; k++)
            if (l <= panes[k].right + 2 && r >= panes[k].left - 2) {
                panes[k].left = l < panes[k].left ? l : panes[k].left;
                panes[k].right = r > panes[k].right ? r : panes[k].right;
                panes[k].side_left = side_l > panes[k].side_left ? side_l : panes[k].side_left;
                panes[k].side_right = side_r < panes[k].side_right ? side_r : panes[k].side_right;
                break;
            }
        if (k == *count && k < BI_PANES)
            panes[k].left = l, panes[k].right = r, panes[k].side_left = side_l, panes[k].side_right = side_r, (*count)++;
    }
    return TRUE;
}

/* How well the window hides the lower edge at x: 0 not at all, 1 wholly */
static double bi_hidden(double x, const struct bi_pane *panes, int count)
{
    double best = 0.0, d;
    int k;

    for (k = 0; k < count; k++) {
        d = (x - panes[k].left < panes[k].right - x ? x - panes[k].left : panes[k].right - x) / BI_RAMP;
        best = d > best ? d : best;
    }
    return best > 1.0 ? 1.0 : best;
}

/* How much of the lowest strip is left at x, beside the window's frame at the screen's sides: 0 nothing (up to the frame), 1 all */
static double bi_corner(double x, const struct bi_pane *panes, int count)
{
    double least = 1.0, d;
    int k;

    for (k = 0; k < count; k++) {
        d = (x - panes[k].side_left < panes[k].side_right - x ? x - panes[k].side_left : panes[k].side_right - x) / BI_FRAME - 1.0;
        least = d < least ? d : least;
    }
    return least < 0.0 ? 0.0 : least;
}

static void bi_quad(DWORD object, float z, const double *box, const double *uv, double alpha, double top_left, double top_right, double low_left, double low_right)
{
    float *v;
    int i;

    if (!((int (__cdecl *)(int, DWORD))FN_BI_ADD_QUADS)(1, object) || !(v = *(float **)(object + 0x70)))
        return;
    for (i = 0; i < 4; i++, v += 8) {   /* top left, bottom left, top right, bottom right */
        v[0] = (float)box[i & 2];
        v[1] = (float)box[(i & 1) * 2 + 1];
        v[2] = z;
        v[3] = 1.0f;
        ((DWORD *)v)[4] = (DWORD)(int)(alpha * (i == 0 ? top_left : i == 1 ? low_left : i == 2 ? top_right : low_right) * 255.0 + 0.5) << 24 | 0xffffffu;
        ((DWORD *)v)[5] = 0xff000000u;
        v[6] = (float)uv[i & 2];
        v[7] = (float)uv[(i & 1) * 2 + 1];
    }
    **(BYTE **)(object + 0x78) = 0;     /* palette 0 */
    *(DWORD *)(object + 0x7c) = 0;
}

/* drop: how far down it is from the window, 0 (always, with summons = hide) to 1 */
static void bi_draw(struct bi_picture *p, double line, const struct bi_pane *panes, int count, double drop)
{
    int left = *(const int *)ADDR_BI_LEFT, right = *(const int *)ADDR_BI_RIGHT + 1, rows = (p->frames + p->columns - 1) / p->columns, frame, i, k, cuts = 0;
    double frame_w = (double)p->texture_w / p->columns, frame_h = (double)p->texture_h / rows, wide = p->height * frame_w / frame_h, x, y, t;
    double cut[2 + 8 * BI_PANES], box[4], uv[4], u0, v0, u1, v1, alpha = p->alpha, bare = 0.0, ground = 0.0;     /* bare: no window hides the lower edge; ground: the screen's end does */
    BOOL fades = FALSE;     /* 2: only on its way, on the window its lower edge is whole everywhere, the 3D picture ends there */
    float z = p->over ? 0.001f : 0.1f;      /* behind: the numbers' depth */
    DWORD game;

    t = p->time / p->cross;
    x = p->from_right ? right - (right - left + wide) * t : left - wide + (right - left + wide) * t;
    if (p->y >= 0)
        y = p->y;
    else {
        y = line + BI_SINK;
        fades = p->over || *(const int *)ADDR_BI_BOTTOM + 1 > line + 1;     /* the 3D picture goes on below the window's edge: between and beside its panes the lower edge would show */
        if (drop > 0.0) {
            int bottom = *(const int *)ADDR_BI_BOTTOM + 1;

            bare = drop * BI_BARE < 1.0 ? drop * BI_BARE : 1.0;
            if (bottom > line)
                y += (bottom - line) * drop * drop * (3.0 - 2.0 * drop);
            if (bottom >= 480 && y > bottom)        /* the 3D picture ends with the screen; where it ends higher the lower edge stays soft */
                ground = y - bottom < BI_SINK ? (y - bottom) / BI_SINK : 1.0;
            fades = fades ? 1 : 2;
        }
    }
    if (p->stay && p->over && *(const BYTE *)ADDR_BI_BLACK)     /* the last black goes over what is under the windows by itself */
        alpha *= 1.0 - *(const BYTE *)ADDR_BI_BLACK_LEVEL / 255.0;
    frame = (int)(p->turn * 1000.0 / p->frame_ms);
    frame = frame < 0 ? 0 : frame >= p->frames ? p->frames - 1 : frame;
    u0 = (frame % p->columns * frame_w + 0.5) / p->texture_w;
    u1 = (frame % p->columns * frame_w + frame_w - 0.5) / p->texture_w;
    v0 = (frame / p->columns * frame_h + 0.5) / p->texture_h;
    v1 = (frame / p->columns * frame_h + frame_h - 0.5) / p->texture_h;
    ((void (__cdecl *)(DWORD))FN_BI_EMPTY)(p->texture);
    box[0] = x, box[1] = y - p->height, box[2] = x + wide, box[3] = y;
    uv[0] = u0, uv[1] = v0, uv[2] = u1, uv[3] = v1;
    if (!fades)
        bi_quad(p->texture, z, box, uv, alpha, 1.0, 1.0, 1.0, 1.0);
    else {
        double band = p->height < 2 * BI_BAND ? p->height / 2.0 : BI_BAND;

        box[3] = y - band;
        uv[3] = v1 - (v1 - v0) * band / p->height;
        bi_quad(p->texture, z, box, uv, alpha, 1.0, 1.0, 1.0, 1.0);
        box[1] = box[3], uv[1] = uv[3], box[3] = y, uv[3] = v1;
        cut[cuts++] = x;
        for (i = 0; i < count; i++) {
            double at[8];

            at[0] = panes[i].left, at[1] = panes[i].left + BI_RAMP, at[2] = panes[i].right - BI_RAMP, at[3] = panes[i].right;
            at[4] = panes[i].side_left + BI_FRAME, at[5] = at[4] + BI_FRAME, at[6] = panes[i].side_right - BI_FRAME, at[7] = at[6] - BI_FRAME;
            for (k = 0; k < (p->over ? 4 : 8); k++)
                if (at[k] > x && at[k] < x + wide)
                    cut[cuts++] = at[k];
        }
        cut[cuts++] = x + wide;
        for (i = 1; i < cuts; i++)              /* in order */
            for (k = i; k > 0 && cut[k] < cut[k - 1]; k--)
                t = cut[k], cut[k] = cut[k - 1], cut[k - 1] = t;
        for (i = 0; i + 1 < cuts; i++) {        /* at most 17: only one pane is at each side */
            double a = bi_hidden(cut[i], panes, count), b = bi_hidden(cut[i + 1], panes, count);

            if (cut[i + 1] - cut[i] < 0.001)
                continue;
            if (fades == 2)
                a = b = 1.0;
            a *= 1.0 - bare, b *= 1.0 - bare;
            box[0] = cut[i], box[2] = cut[i + 1];
            uv[0] = u0 + (u1 - u0) * (cut[i] - x) / wide, uv[2] = u0 + (u1 - u0) * (cut[i + 1] - x) / wide;
            if (!p->over && bi_corner((cut[i] + cut[i + 1]) / 2.0, panes, count) < 1.0) {      /* beside the frame: whole down to the window's edge, a short fade, below it what is left */
                double c = bi_corner(cut[i], panes, count), d = bi_corner(cut[i + 1], panes, count), y1 = band > BI_SINK ? y - BI_SINK : y - band, y2 = y - BI_SINK + BI_CORNER;
                double low[4];

                a = a < c ? a : c, b = b < d ? b : d;
                y1 += (y - band - y1) * bare, y2 += (y - y2) * bare;       /* the window goes: from the short fade to the long one */
                a += (1.0 - a) * ground, b += (1.0 - b) * ground;
                low[0] = y - band, low[1] = y1, low[2] = y2, low[3] = y;
                for (k = 0; k < 3; k++) {
                    if (low[k + 1] - low[k] < 0.001)
                        continue;
                    box[1] = low[k], box[3] = low[k + 1];
                    uv[1] = v1 - (v1 - v0) * (y - low[k]) / p->height, uv[3] = v1 - (v1 - v0) * (y - low[k + 1]) / p->height;
                    bi_quad(p->texture, z, box, uv, alpha, k == 2 ? a : 1.0, k == 2 ? b : 1.0, k ? a : 1.0, k ? b : 1.0);
                }
                box[1] = y - band, box[3] = y;
                uv[1] = v1 - (v1 - v0) * band / p->height, uv[3] = v1;
            } else
                bi_quad(p->texture, z, box, uv, alpha, 1.0, 1.0, a + (1.0 - a) * ground, b + (1.0 - b) * ground);
        }
    }
    game = ((DWORD (__cdecl *)(void))FN_BI_GAME)();
    ((void (__cdecl *)(int, int, DWORD))FN_BI_STATE)(2, 1, game);       /* smoothed: on is how the battle's picture has it outside its own flat things */
    ((void (__cdecl *)(int, int, DWORD))FN_BI_STATE)(0x0e, 1, game);
    ((void (__cdecl *)(DWORD, DWORD))FN_BI_RENDER)(p->texture, game);
    ((void (__cdecl *)(int, int, DWORD))FN_BI_STATE)(0x0e, 0, game);
    if (p->over)
        ((void (__cdecl *)(int, int, DWORD))FN_BI_STATE)(2, 0, game);   /* as 006cee84 left it */
    ((void (__cdecl *)(DWORD))FN_BI_EMPTY)(p->texture);
}

/* Seconds since the last picture, at most a tenth: a halt (a load, a lost focus) moves nothing. */
static double bi_seconds(int layer)
{
    LARGE_INTEGER now;
    double dt;

    if (!bi_frequency.QuadPart && !QueryPerformanceFrequency(&bi_frequency))
        bi_frequency.QuadPart = -1;
    if (bi_frequency.QuadPart <= 0 || !QueryPerformanceCounter(&now))
        return 1.0 / 60.0;
    dt = bi_clock[layer].have ? (double)(now.QuadPart - bi_clock[layer].last.QuadPart) / (double)bi_frequency.QuadPart : 0.0;
    bi_clock[layer].last = now;
    bi_clock[layer].have = 1;
    return dt < 0.0 ? 0.0 : dt > 0.1 ? 0.1 : dt;
}

static void bi_layer(int layer)
{
    struct bi_pane panes[BI_PANES];
    double line = 0.0, dt;
    int i, count = 0;
    BOOL there, open, shown;

    if (!((int (__cdecl *)(void))FN_BI_DRAWING)())
        return;
    bi_free_retired();
    dt = bi_seconds(layer);
    if (*(const BYTE *)ADDR_MOVE_PAUSED)
        dt = 0.0;
    /* the byte of 8e counts for summons = stay too: the game's three scripts with it (cpab, ctab, mtab) are entrances, no attacks */
    there = *(const BYTE *)ADDR_BATTLE_MODE == 4 && *(const short *)ADDR_BI_WINDOWS_ON == 2 && !*(const BYTE *)ADDR_BI_HIDDEN && *(const int *)ADDR_BI_SCREEN == 2;
    open = there && bi_window(&line, panes, &count);
    shown = open && !*(const BYTE *)ADDR_BI_TIME_STOP;
    if (open) {
        bi_stood = 1;
        bi_last.line = line;
        bi_last.count = count;
        for (i = 0; i < count; i++)
            bi_last.panes[i] = panes[i];
    }
    if (!there)
        bi_drop[layer] = -1.0;
    else if (bi_drop[layer] < 0.0)
        bi_drop[layer] = open ? 0.0 : 1.0;
    else if (open)
        bi_drop[layer] = bi_drop[layer] > dt / BI_GLIDE ? bi_drop[layer] - dt / BI_GLIDE : 0.0;
    else
        bi_drop[layer] = bi_drop[layer] + dt / BI_GLIDE < 1.0 ? bi_drop[layer] + dt / BI_GLIDE : 1.0;
    for (i = 0; i < bi_count; i++) {
        struct bi_picture *p = &bi_pictures[i];

        if (p->over != layer || !p->on || p->failed)
            continue;
        if (p->stay ? !there || !bi_stood : !shown) {
            p->alpha = 0.0;         /* away at once, its time stands; back where it was, with a short fade */
            continue;
        }
        if (!p->texture && !bi_load(p))
            continue;
        p->alpha += dt / 0.3;
        if (p->alpha > 1.0)
            p->alpha = 1.0;
        p->time += dt;
        if (p->time >= p->cross + p->wait)
            p->time -= p->cross + p->wait;
        p->turn += dt;
        while (p->turn >= p->frames * p->frame_ms / 1000.0)
            p->turn -= p->frames * p->frame_ms / 1000.0;
        if (p->time >= 0.0 && p->time < p->cross && p->alpha > 0.0)
            bi_draw(p, open ? line : bi_last.line, open ? panes : bi_last.panes, open ? count : bi_last.count, p->stay ? bi_drop[layer] : 0.0);
    }
}

/* 0041bd93 */
static void __cdecl bi_behind_hook(int running, int pass)
{
    bi_layer(0);
    ((void (__cdecl *)(int, int))bi_next[0])(running, pass);
}

/* 0041be2b */
static void __cdecl bi_over_hook(void)
{
    ((void (__cdecl *)(void))bi_next[1])();
    bi_layer(1);
}

/* install_hooks and "Re-init .ini files": the calls a section needs, once. Every byte first; nothing at all without a section. */
static void bi_install(void)
{
    static const struct { DWORD at; int count; int which; BYTE bytes[9]; } checks[] = {     /* which: 0, 1 that call's own; 2: a routine called, where the driver's jump is accepted */
        { SITE_BI_BEHIND - 9, 9, 0, { 0x6a, 0x02, 0x8b, 0x0d, 0xac, 0xd1, 0x9a, 0x00, 0x51 } },
        { SITE_BI_BEHIND + 5, 3, 0, { 0x83, 0xc4, 0x08 } },
        { SITE_BI_OVER - 5, 5, 1, { 0x39, 0x55, 0xcc, 0x75, 0x05 } },
        { SITE_BI_OVER + 5, 2, 1, { 0xeb, 0xc3 } },
        { FN_BI_ADD_QUADS, 6, 2, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x24 } },
        { FN_BI_EMPTY, 7, 2, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x08, 0x00 } },
        { FN_BI_RENDER, 6, 2, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x10 } },
        { FN_BI_STATE, 4, 2, { 0x55, 0x8b, 0xec, 0x51 } },
        { FN_BI_GAME, 9, 2, { 0x55, 0x8b, 0xec, 0xa1, 0xb8, 0x2b, 0xdb, 0x00, 0x5d } },
        { FN_BI_DRAWING, 9, 2, { 0x55, 0x8b, 0xec, 0xa1, 0xf0, 0xc9, 0x90, 0x00, 0x5d } },
        { FN_BI_LOAD, 9, 2, { 0x55, 0x8b, 0xec, 0x81, 0xec, 0x30, 0x01, 0x00, 0x00 } },
        { FN_BI_FREE, 7, 2, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x08, 0x00 } },
        { FN_BI_SOURCE, 7, 2, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x0c, 0x00 } },
        { FN_BI_BLEND, 7, 2, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x0c, 0x00 } },
        { FN_BI_MODE_SET, 6, 2, { 0x55, 0x8b, 0xec, 0x8b, 0x45, 0x08 } },
        { FN_BI_MODE_GET, 8, 2, { 0x55, 0x8b, 0xec, 0xa1, 0x38, 0xcf, 0x90, 0x00 } },
    };
    static const DWORD sites[2] = { SITE_BI_BEHIND, SITE_BI_OVER }, targets[2] = { FN_BI_BEHIND, FN_BI_OVER };
    static void *const hooks[2] = { (void *)bi_behind_hook, (void *)bi_over_hook };
    int layer, i;

    for (layer = 0; layer < 2; layer++) {
        DWORD wrong = 0;

        for (i = 0; i < bi_count && !(bi_pictures[i].on && bi_pictures[i].over == layer); i++)
            ;
        if (i == bi_count || bi_live[layer])
            continue;
        for (i = 0; i < (int)(sizeof checks / sizeof checks[0]) && !wrong; i++) {
            const BYTE *at = (const BYTE *)checks[i].at;

            if (checks[i].which != 2 && checks[i].which != layer)
                continue;
            if (!(checks[i].which == 2 && (at[0] == 0xe9 || at[0] == 0xe8)) && !bytes_are(checks[i].at, checks[i].bytes, checks[i].count))
                wrong = checks[i].at;
        }
        if (!wrong && (*(const BYTE *)sites[layer] != 0xe8 || !patch_call_chained(sites[layer], targets[layer], hooks[layer], &bi_next[layer])))
            wrong = sites[layer];
        bi_live[layer] = wrong ? -1 : 1;
        if (wrong)
            log_line("battle_image: layer = %s is NOT on, refused: the bytes at %08lx are not the game's; nothing was changed", layer ? "over" : "behind", wrong);
        else
            log_line("battle_image: layer = %s is on (drawn at %08lx)", layer ? "over" : "behind", sites[layer]);
    }
}
/* ==== BATTLE IMAGE: END ==== */
