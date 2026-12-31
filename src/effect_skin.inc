/* ==== EFFECT SKIN: BEGIN ==== models with a skeleton in effect scripts (skin=NAME.SKN), the part that runs in the game
   (tools/work/effect_skinning/DESIGN.md; the format, the poses and the words are in the pure block: EFFECT SKIN PURE)

   All copies of a model share one set of live vertices, and the game draws them after the scripts have run. So a copy's pose is written
   when that copy is drawn, by the game's own means: before each copy's draw FFNx calls FUN_0068d2b8(group, polygon set, record =
   copy + 0x4c), which gives the vertices the copy's colour. The record's first byte is the colour's kind; kind 0x10 calls the
   function at record + 0x10 once for each vertex (FUN_0068e1ef), with the address of its colour and the record. For each copy:
     1. native_draw_models works out the bones' matrices (native_skin_pose) and has the copy added as ever;
     2. native_skin_mark finds it (the head of the set's list), keeps its kind and puts 0x10 and native_skin_vertex there;
     3. native_skin_vertex, at a group's first vertex, writes the group's places and has FUN_0068d2b8 do the colour with the kind kept.
   Nothing of the game or of FFNx is patched. The first copy's pose is also written at once, as a morph file's set is
   (native_morph_write): with one copy the picture would be right without 3. */
#define SKIN_COPIES         1024            /* copies in a picture, all effects together (native_draw_models adds 256 an update) */
#define SKIN_MATRICES       8192            /* bones' matrices in a picture, all effects together: 384 KiB */
#define SKIN_KIND_CALL      0x10
#define SKIN_RECORD         0x44            /* a copy's record, at copy + 0x4c (FFNx struc_173) */
#define SKIN_REST_NEAR      0.01f
#define FN_NATIVE_COPY_COLOUR   0x0068d2b8u     /* FUN_0068d2b8(group, polygon set, record), cdecl */
#define NATIVE_SET_COPIES_AT    0x20        /* the picture (its instance's count) the set's list of copies is of */
#define NATIVE_SET_COPIES_HEAD  0x24        /* the newest copy */
#define NATIVE_SET_INSTANCE     0x28        /* the manager's instance: its first dword counts the pictures */
#define NATIVE_PDATA_PLACES     0x40        /* the .P's vertices, float[3] each */
#define NATIVE_HUNDRED_OPTIONS  0x08        /* a p_hundred's states that are on, and which it sets at all */
#define NATIVE_HUNDRED_FEATURES 0x0c
#define NATIVE_STATE_DEFER      0x10        /* FFNx's V_TMAPBLEND */
#define NATIVE_STATE_TWO_SIDED  0x4000      /* FFNx's V_NOCULL */

static struct { DWORD record, set, reading; const struct nfx_morph *file; int matrices; BYTE kind; } skin_copies[SKIN_COPIES];
static float skin_matrices[SKIN_MATRICES][12];
static int skin_copy_count, skin_matrix_count;
static DWORD skin_instance, skin_picture;   /* which picture they are of: the instance and its count */
static struct { const struct nfx_morph *file; DWORD reading; struct skn_at one, two; float w; int matrices; } skin_last;    /* the last pose, for copies with the same */
static DWORD native_skin_out[EFFECT_COPY_MAX];      /* the files, a bit each, whose .P is not at rest as the skeleton file says */
static int native_skin_state;               /* 0 not looked at, 1 as expected, -1 not */
static int skin_mark_said;

/* The bytes the way above relies on, as ff7_en.exe has them (objdump, 2026-12-26); the vertex lock is native_morph_routines_ok's. Asked
   only by an effect whose script has a skeleton file. */
static BOOL native_skin_routines_ok(DWORD number)
{
    static const BYTE at_68d2b8[] = {     /* the start, the kinds up to 0x12, the table */
        0x55, 0x8b, 0xec, 0x83, 0xec, 0x60, 0x8b, 0x45, 0x10, 0x33, 0xc9, 0x8a, 0x08, 0x89, 0x4d, 0xd8, 0x83, 0x7d, 0xd8, 0x12,
        0x0f, 0x87, 0x79, 0x02, 0x00, 0x00, 0x8b, 0x55, 0xd8, 0xff, 0x24, 0x95, 0x43, 0xd6, 0x68, 0x00
    };
    static const BYTE at_68d4fe[] = {     /* kind 0x10: 0068e1ef(record +0x10, record, group, set) */
        0x8b, 0x45, 0x0c, 0x50, 0x8b, 0x4d, 0x08, 0x51, 0x8b, 0x55, 0x10, 0x52, 0x8b, 0x45, 0x10, 0x8b, 0x48, 0x10, 0x51, 0xe8,
        0xd9, 0x0c, 0x00, 0x00, 0x83, 0xc4, 0x10
    };
    static const BYTE at_68d683[] = {     /* the table's entry for it */
        0xfe, 0xd4, 0x68, 0x00
    };
    static const BYTE at_68e1ef[] = {     /* the call for each vertex, whole */
        0x55, 0x8b, 0xec, 0x83, 0xec, 0x10, 0xe8, 0x7e, 0x83, 0xfe, 0xff, 0x89, 0x45, 0xfc, 0x8b, 0x45, 0xfc, 0x50, 0x8b, 0x4d,
        0x14, 0x51, 0x8b, 0x55, 0x10, 0x52, 0xe8, 0x88, 0x1f, 0xfe, 0xff, 0x83, 0xc4, 0x0c, 0x89, 0x45, 0xf8, 0x83, 0x7d, 0xf8,
        0x00, 0x74, 0x56, 0x8b, 0x45, 0xf8, 0x8b, 0x48, 0x08, 0x89, 0x4d, 0xf4, 0xc7, 0x45, 0xf0, 0x00, 0x00, 0x00, 0x00, 0xeb,
        0x09, 0x8b, 0x55, 0xf0, 0x83, 0xc2, 0x01, 0x89, 0x55, 0xf0, 0x8b, 0x45, 0xf8, 0x8b, 0x4d, 0xf0, 0x3b, 0x48, 0x04, 0x7d,
        0x1c, 0x8b, 0x55, 0x0c, 0x52, 0x8b, 0x45, 0xf4, 0x83, 0xc0, 0x10, 0x50, 0xff, 0x55, 0x08, 0x83, 0xc4, 0x08, 0x8b, 0x4d,
        0xf4, 0x83, 0xc1, 0x20, 0x89, 0x4d, 0xf4, 0xeb, 0xd0, 0x8b, 0x55, 0xfc, 0x52, 0x8b, 0x45, 0x14, 0x50, 0x8b, 0x4d, 0x10,
        0x51, 0xe8, 0xd7, 0x1e, 0xfe, 0xff, 0x83, 0xc4, 0x0c, 0x8b, 0xe5, 0x5d, 0xc3
    };
    static const BYTE at_68f860[] = {     /* a new copy: it becomes the head, whole but its end */
        0x55, 0x8b, 0xec, 0x83, 0xec, 0x08, 0xc7, 0x45, 0xfc, 0x00, 0x00, 0x00, 0x00, 0x83, 0x7d, 0x08, 0x00, 0x0f, 0x84, 0x9d,
        0x00, 0x00, 0x00, 0x8b, 0x45, 0x08, 0x8b, 0x4d, 0x0c, 0x8b, 0x50, 0x0c, 0x3b, 0x11, 0x73, 0x28, 0x8b, 0x45, 0x08, 0xc7,
        0x00, 0x01, 0x00, 0x00, 0x00, 0x8b, 0x4d, 0x08, 0xc7, 0x41, 0x10, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x55, 0x08, 0xc7, 0x42,
        0x04, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x45, 0x08, 0x8b, 0x4d, 0x0c, 0x8b, 0x11, 0x89, 0x50, 0x0c, 0x8b, 0x45, 0x0c, 0x8b,
        0x48, 0x04, 0x51, 0xe8, 0x3d, 0x5e, 0x01, 0x00, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf8, 0x8b, 0x55, 0xf8, 0x89, 0x55, 0xfc,
        0x83, 0x7d, 0xfc, 0x00, 0x74, 0x4a, 0x8b, 0x45, 0xfc, 0xc7, 0x40, 0x08, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x4d, 0x08, 0x83,
        0x79, 0x10, 0x00, 0x74, 0x16, 0x8b, 0x55, 0xfc, 0x8b, 0x45, 0x08, 0x8b, 0x48, 0x10, 0x89, 0x0a, 0x8b, 0x55, 0x08, 0x8b,
        0x45, 0xfc, 0x89, 0x42, 0x10, 0xeb, 0x12, 0x8b, 0x4d, 0xfc, 0xc7, 0x01, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x55, 0x08, 0x8b,
        0x45, 0xfc, 0x89, 0x42, 0x10, 0x8b, 0x4d, 0x08
    };
    static const struct { DWORD at; const BYTE *bytes; int n; } sites[] = {
        { 0x0068d2b8u, at_68d2b8, sizeof at_68d2b8 }, { 0x0068d4feu, at_68d4fe, sizeof at_68d4fe }, { 0x0068d683u, at_68d683, sizeof at_68d683 },
        { 0x0068e1efu, at_68e1ef, sizeof at_68e1ef }, { 0x0068f860u, at_68f860, sizeof at_68f860 },
    };
    int i, k;

    if (native_skin_state)
        return native_skin_state > 0;
    native_skin_state = 1;
    for (i = 0; i < (int)(sizeof sites / sizeof sites[0]) && native_skin_state > 0; i++)
        for (k = 0; k < sites[i].n; k++)
            if (((const BYTE *)sites[i].at)[k] != sites[i].bytes[k]) {
                log_line("native effects: skins OFF: %08lx is not as expected (byte %d is %02x, not %02x); an effect with a skeleton file plays its base effect (first: %04lx)",
                         sites[i].at, k, ((const BYTE *)sites[i].at)[k], sites[i].bytes[k], number);
                native_skin_state = -1;
                break;
            }
    if (native_skin_state > 0)
        log_line("native effects: skins on (0068d2b8, 0068e1ef, 0068f860 as expected): each copy of a model with a skeleton gets its pose as it is drawn, through the game's own colour kind 10");
    return native_skin_state > 0;
}

/* The newest copy in the set's list for this picture; 0: none yet (the head is then an older picture's). */
static DWORD native_skin_head(DWORD set)
{
    DWORD instance = *(const DWORD *)(set + NATIVE_SET_INSTANCE);

    return instance && !IsBadReadPtr((const void *)instance, 4) && *(const DWORD *)(set + NATIVE_SET_COPIES_AT) == *(const DWORD *)instance
           ? *(const DWORD *)(set + NATIVE_SET_COPIES_HEAD) : 0;
}

/* Room for `bones` matrices and a copy, in this picture: FALSE when there is none. What is kept is of one picture: it starts anew when the count
   its copies were added under has gone on, or when this set's list is of another instance: every battle's manager makes its own (0068f7ea at 0068a732), all
   sets it loads have it (0068aa45), and the last battle's, freed, can hold its last count for ever. On a paused picture nothing is added and the last
   one's copies are drawn again, from here. */
static BOOL native_skin_room(DWORD set, int bones)
{
    DWORD instance = *(const DWORD *)(set + NATIVE_SET_INSTANCE);

    if (!instance || IsBadReadPtr((const void *)instance, 4))
        return FALSE;
    if (skin_instance != instance || IsBadReadPtr((const void *)skin_instance, 4) || *(const DWORD *)skin_instance != skin_picture) {
        skin_instance = instance;
        skin_picture = *(const DWORD *)instance;
        skin_copy_count = skin_matrix_count = 0;
        skin_last.file = NULL;
    }
    return skin_copy_count < SKIN_COPIES && skin_matrix_count + bones <= SKIN_MATRICES;
}

/* Vertices first .. first + count - 1 of file m, posed by the matrices from `matrices` on, into the live vertices at `live`. */
static void native_skin_group(const struct nfx_morph *m, int matrices, int first, int count, BYTE *live)
{
    struct skn s;

    skn_open(&s, m->data);
    skn_skin(&s, skin_matrices[matrices], first, count, live, NATIVE_VERTEX_STRIDE);
}

/* The game's call for a vertex of a marked copy (FUN_0068e1ef: cdecl, the address of its colour, live vertex + 0x10, and the copy's record). A
   group's first vertex does all for the group; the others have nothing left to do. A record that is not known keeps the colours and places it finds. */
static void __cdecl native_skin_vertex(DWORD colour, const BYTE *record)
{
    static DWORD done, done_from, done_to;
    DWORD live = colour - 0x10, set, pdata, pgroups;
    BYTE plain[SKIN_RECORD];
    int i, g, groups;

    if ((DWORD)record == done && live > done_from && live < done_to)
        return;
    for (i = skin_copy_count - 1; i >= 0 && skin_copies[i].record != (DWORD)record; i--)
        ;
    if (i < 0)
        return;
    set = skin_copies[i].set;
    groups = *(const int *)(set + NATIVE_SET_GROUPS);
    pdata = *(const DWORD *)(set + NATIVE_SET_PDATA);
    pgroups = *(const DWORD *)(set + NATIVE_SET_PGROUPS);
    for (g = 0; g < groups; g++)
        if (*(const DWORD *)(pgroups + (DWORD)g * NATIVE_PGROUP_SIZE + 8) == live && *(const DWORD *)(pgroups + (DWORD)g * NATIVE_PGROUP_SIZE + 4))
            break;
    if (g == groups)
        return;
    done = (DWORD)record;
    done_from = live;
    done_to = live + *(const DWORD *)(pgroups + (DWORD)g * NATIVE_PGROUP_SIZE + 4) * NATIVE_VERTEX_STRIDE;
    if (skin_copies[i].file->data && skin_copies[i].file->reading == skin_copies[i].reading) {  /* (else freed or read anew since the copy was added) */
        const DWORD *gd = (const DWORD *)(*(const DWORD *)(pdata + NATIVE_PDATA_GROUPDATA) + (DWORD)g * NATIVE_PGROUP_DATA_SIZE);

        if (gd[3] <= (DWORD)skin_copies[i].file->verts && gd[4] <= (DWORD)skin_copies[i].file->verts - gd[3] &&
            gd[4] == *(const DWORD *)(pgroups + (DWORD)g * NATIVE_PGROUP_SIZE + 4))
            native_skin_group(skin_copies[i].file, skin_copies[i].matrices, (int)gd[3], (int)gd[4], (BYTE *)live);
    }
    copy_bytes(plain, record, SKIN_RECORD);
    plain[0] = skin_copies[i].kind;
    plain[2] = plain[3] = plain[4] = plain[5] = plain[6] = plain[7] = 0;    /* (texture place, row, state: the call that led here does them) */
    ((void (__cdecl *)(int, DWORD, const BYTE *))FN_NATIVE_COPY_COLOUR)(g, set, plain);
}

/* The copy that was just added to the set's list (its head was `before`) is drawn in the pose of file m at `matrices`. */
static void native_skin_mark(DWORD set, DWORD before, const struct nfx_morph *m, int matrices)
{
    DWORD copy = native_skin_head(set), record = copy + 0x4c;

    if (!copy || copy == before || skin_copy_count == SKIN_COPIES)
        return;                         /* (nothing was added: an update without a picture) */
    if (*(const BYTE *)record == SKIN_KIND_CALL) {
        if (!skin_mark_said++)
            log_line("native effects: skins: a copy came with a colour kind 10 of another's: it is left as it is (said once)");
        return;
    }
    skin_copies[skin_copy_count].record = record;
    skin_copies[skin_copy_count].set = set;
    skin_copies[skin_copy_count].file = m;
    skin_copies[skin_copy_count].reading = m->reading;
    skin_copies[skin_copy_count].matrices = matrices;
    skin_copies[skin_copy_count++].kind = *(const BYTE *)record;
    *(DWORD *)(record + 0x10) = (DWORD)native_skin_vertex;
    *(BYTE *)record = SKIN_KIND_CALL;
}

/* The pose of model line i on page f, its own frame `own`, for the copy to be added (after native_follow_blend, which gave `mixed`): the place of its
   matrices in skin_matrices, or -1 (no room in this picture). In a picture between two steps it is k n-ths of a frame on from the
   last step's, on the line's own clip or over from the line it goes on from. */
static int native_skin_pose(const struct nfx_item *items, int i, int f, int own, int mixed, const struct nfx_morph *m, DWORD set)
{
    static struct skn_pose pose, other;
    const struct nfx_item *it = &items[i], *from = NULL;
    const struct native_loop *l = native_now->loop;
    int j, link = it->before;
    struct skn_at one, two;
    struct skn s;
    float t = (float)(own - it->from), w;

    if (!m->data || !native_skin_room(set, m->bones))
        return -1;
    if (l && it->from == effect_copies[native_now->effect].loop.a) {
        if (l->clock.passes || (!l->arena && effect_copies[native_now->effect].loop.b == nfx_scripts[native_now->effect].length - 1))
            link = it->wrap;            /* the loop has come round, or the cast has just drawn its last frame: from the line that ended it */
        else
            link = 0;                   /* (the frame before the loop's first was not drawn last) */
    }
    if (link)
        from = &items[(link < 0 ? -link : link) - 1];
    if (native_follow.k && mixed && mixed != 2 && (j = native_follow_from(it, i, f, own)) >= 0 &&
        !(j == i && native_now->follow_page == f))      /* (a page that stands: nothing moves) */
        t += (float)native_follow.k / (float)native_follow.n - 1;
    skn_open(&s, m->data);
    w = nfx_skin_poses(&s, it, from, link < 0, mixed == 3, t, &one, &two);
    if (w >= 1)
        two = one;
    if (skin_last.file == m && skin_last.reading == m->reading && skin_last.w == w && skin_last.one.clip == one.clip && skin_last.one.k0 == one.k0 &&
        skin_last.one.k1 == one.k1 && skin_last.one.f == one.f && skin_last.two.clip == two.clip && skin_last.two.k0 == two.k0 &&
        skin_last.two.k1 == two.k1 && skin_last.two.f == two.f)
        return skin_last.matrices;
    if (w < 1) {
        skn_pose_at(&s, &two, &pose);
        skn_pose_at(&s, &one, &other);
        skn_mix(&pose, &other, s.bones, w);
    } else
        skn_pose_at(&s, &one, &pose);
    skn_matrices(&s, &pose, skin_matrices[skin_matrix_count]);
    skin_last.file = m, skin_last.reading = m->reading, skin_last.one = one, skin_last.two = two, skin_last.w = w;
    skin_last.matrices = skin_matrix_count;
    skin_matrix_count += s.bones;
    return skin_last.matrices;
}

/* After effect e's files are in memory (native_poses_take): each skeleton file's places at rest against its loaded .P's. One that differs is not of this
   .P: that model is left out. (Its vertex count and groups are native_load's.) What FFNx would not draw as a skinned copy needs is said. */
static void native_skin_rest(int e, BOOL last)
{
    const struct nfx_script *s = &nfx_scripts[e];
    int k, i, g;

    native_skin_out[e] = 0;
    for (k = 0; k < s->file_count; k++) {
        const struct nfx_morph *m = native_pose_file(s, k);
        DWORD record, set, pdata, places, hundreds;
        struct skn skn;

        if (!m || !m->skin || !m->data)
            continue;
        record = ((DWORD (__cdecl *)(int, DWORD))FN_NATIVE_MODEL_RECORD)(k, native_handles[e]);
        set = record && !IsBadReadPtr((const void *)record, 8) ? *(const DWORD *)(record + 4) : 0;
        pdata = set && !IsBadReadPtr((const void *)set, NATIVE_SET_PGROUPS + 4) ? *(const DWORD *)(set + NATIVE_SET_PDATA) : 0;
        places = pdata && !IsBadReadPtr((const void *)pdata, NATIVE_PDATA_GROUPDATA + 4) ? *(const DWORD *)(pdata + NATIVE_PDATA_PLACES) : 0;
        skn_open(&skn, m->data);
        if (!places || IsBadReadPtr((const void *)places, (UINT_PTR)m->verts * 12)) {
            native_skin_out[e] |= 1u << k;
            if (last && native_say())
                log_line("native effect %04lx: file %d (%s): the places of its .P cannot be read, so the skeleton file %s cannot be compared: not drawn, the rest of the effect plays",
                         effect_copies[e].number, k, s->file[k].name, m->name);
            continue;
        }
        for (i = 0; i < 3 * m->verts; i++) {
            float d = ((const float *)places)[i] - ((const float *)(skn.vert + i / 3 * SKN_VERTEX))[i % 3];

            if (!(d < SKIN_REST_NEAR && d > -SKIN_REST_NEAR))
                break;
        }
        if (i < 3 * m->verts) {
            native_skin_out[e] |= 1u << k;
            if (last && native_say())
                log_line("native effect %04lx: file %d (%s): vertex %d does not lie where the skeleton file %s has it at rest: the two files were not made together: not drawn, the rest of the effect plays",
                         effect_copies[e].number, k, s->file[k].name, i / 3, m->name);
            continue;
        }
        hundreds = *(const DWORD *)(set + NATIVE_SET_HUNDREDS);
        for (g = 0; last && hundreds && g < *(const int *)(set + NATIVE_SET_GROUPS); g++) {
            DWORD at = hundreds + (DWORD)g * NFX_HUNDRED_SIZE;

            if (IsBadReadPtr((const void *)at, NFX_HUNDRED_SIZE))
                break;
            if ((*(const DWORD *)(at + NATIVE_HUNDRED_OPTIONS) & NATIVE_STATE_DEFER) || !(*(const DWORD *)(at + NATIVE_HUNDRED_FEATURES) & NATIVE_STATE_TWO_SIDED)) {
                if (native_say())
                    log_line("native effect %04lx: (note) file %d (%s), group %d: state options %05lx, features %05lx: %s", effect_copies[e].number, k, s->file[k].name, g,
                             *(const DWORD *)(at + NATIVE_HUNDRED_OPTIONS), *(const DWORD *)(at + NATIVE_HUNDRED_FEATURES),
                             (*(const DWORD *)(at + NATIVE_HUNDRED_OPTIONS) & NATIVE_STATE_DEFER)
                             ? "option 10 puts its drawing off, and then all its copies show the first one's pose"
                             : "it does not say whether it has two sides (feature 4000), so the model drawn before it decides");
                break;
            }
        }
    }
}

/* ---- reading: what pose_memory.inc and native_script_morphs ask for a skeleton file ---- */
static BYTE skin_head[SKN_HEAD_MAX];        /* the header, bones and clips of the file looked at last */
static int skin_head_of = -1;               /* its index in nfx_morphs; -1 none */
static HANDLE native_morph_open(const struct nfx_morph *m, char *path, DWORD *size);
static void native_script_say(int line, int refusal, const char *what);

/* (native_poses_free) No file is in memory and nothing is drawn any more: the next copy starts the store anew, whatever the game's memory has at the old
   instance's place by then. What is kept stays findable until that copy comes. */
static void native_skins_let_go(void)
{
    skin_instance = 0;
    skin_last.file = NULL;
}

static void native_skins_forget(void)
{
    skin_head_of = -1;
    nfx_skin_name_count = 0;
}

/* The open file's head (`size` bytes in all) into skin_head and judged: NULL, or why not. */
static const char *native_skin_look(HANDLE file, const struct nfx_morph *m, DWORD size)
{
    DWORD want = size < SKN_HEAD_MAX ? size : SKN_HEAD_MAX, got = 0;
    const char *why;

    skin_head_of = -1;
    if (size == INVALID_FILE_SIZE || !ReadFile(file, skin_head, want, &got, NULL) || got != want)
        return "the skeleton file cannot be read";
    if ((why = skn_head(skin_head, got, size)) == NULL)
        skin_head_of = (int)(m - nfx_morphs);
    return why;
}

/* (native_morph_judge) Skeleton file m judged, open, its size known: as a morph file, but a refusal's text is in the log's line. */
static void native_skin_judge(struct nfx_morph *m, HANDLE file, DWORD size)
{
    const char *why = native_skin_look(file, m, size);

    if (why) {
        m->why = "the skeleton file (skin=) is refused: the log says why, in the line about that file above";
        log_line("native effects: skeleton file effects\\%s (%lu bytes): %s", m->name, size, why);
        return;
    }
    m->state = 1;
    m->bytes = size;
    m->verts = (int)effect_dword(skin_head + 12);
    m->bones = (int)effect_dword(skin_head + 16);
    m->sets = (int)effect_dword(skin_head + 20);
    m->sum = skn_sum(skin_head);
    log_line("native effects: skeleton file effects\\%s: %d vertices, %d bone(s), %d clip(s) (%lu KiB)", m->name, m->verts, m->bones, m->sets, size / 1024);
}

/* (native_pose_read) The whole file m, read into memory at `data`: NULL, or why it is not taken. */
static const char *native_skin_sound(const struct nfx_morph *m, const BYTE *data, DWORD size)
{
    const char *why = skn_head(data, size, size);

    if (!why && skn_sum(data) != m->sum)
        why = "it is another file than when the scripts were read (Re-init .ini files reads them again)";
    return why ? why : skn_body(data);
}

/* (native_script_morphs) The clips and keys the lines of file k ask for: each line's clip by its number, keys= below the clip's count, both keys filled in
   when the line has none. FALSE: a line was refused. */
static BOOL native_script_skin(const struct nfx_script *s, int k, const struct nfx_morph *m)
{
    struct nfx_item *items = nfx_pool + s->first;
    char path[MAX_PATH + 96];
    struct skn skn;
    BOOL ok = TRUE;
    int i, c;

    if (skin_head_of != (int)(m - nfx_morphs)) {        /* (another skeleton file was looked at since) */
        DWORD size;
        HANDLE file = native_morph_open(m, path, &size);
        const char *why = file == INVALID_HANDLE_VALUE ? "gone" : native_skin_look(file, m, size);

        if (file != INVALID_HANDLE_VALUE)
            CloseHandle(file);
        if (why || skn_sum(skin_head) != m->sum) {
            native_script_say(s->file[k].line, 1, "the skeleton file (skin=) changed while the scripts were read");
            return FALSE;
        }
    }
    skn_open(&skn, skin_head);
    for (i = 0; i < s->count; i++) {
        struct nfx_item *it = &items[i];
        int keys, past;

        if (it->kind != NFX_MODEL || it->entry != k)
            continue;
        c = it->page_mode & NFX_SKIN_CLIP ? skn_clip_named(&skn, nfx_skin_names[it->sound]) : 0;
        if (c < 0) {
            char text[480];
            int at = 0, n;

            wsprintfA(text, "clip=%s: the skeleton file has no such clip; it has", nfx_skin_names[it->sound]);
            at = lstrlenA(text);
            for (n = 0; n < skn.clips && at < 440; n++)
                at += wsprintfA(text + at, "%s %s", n ? "," : "", (const char *)skn.clip + n * SKN_CLIP);
            if (n < skn.clips)
                lstrcpyA(text + at, " ...");
            native_script_say(it->line, 1, text);
            ok = FALSE;
            continue;
        }
        it->sound = (WORD)c;
        keys = (int)effect_dword(skn.clip + c * SKN_CLIP + 16);
        past = it->page.a > it->page.b ? it->page.a : it->page.b;
        if (!(it->page_mode & NFX_SKIN_KEYS))
            it->page = nfx_pair(0, keys - 1);
        else if (past >= keys) {
            native_script_say(it->line, 1, skn_text("keys= asks for key # of clip @, which has 0 to #", past, keys - 1, 0, (const char *)skn.clip + c * SKN_CLIP));
            ok = FALSE;
        }
    }
    return ok;
}

/* After the lines are paired (nfx_follow_pairs): a note for a mix= with nothing to come from. */
static void native_script_mixes(const struct nfx_script *s)
{
    const struct nfx_item *items = nfx_pool + s->first;
    int i;

    for (i = 0; i < s->count; i++)
        if (items[i].kind == NFX_MODEL && s->file[items[i].entry].morph >= 0 && nfx_morphs[s->file[items[i].entry].morph].skin &&
            (items[i].page_mode & NFX_SKIN_MIX) && items[i].depth.b && !items[i].before && !items[i].wrap)
            native_script_say(items[i].line, 0, "mix= finds no line that this one goes on from (one of the same file that ends the frame before, at the same place): it starts with its own pose");
}
/* ==== EFFECT SKIN: END ==== */
