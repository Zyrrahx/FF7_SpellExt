/* sxfx_core.c - the SpellExt Effect Editor's one wrapper over the DLL's own readers (S0_PLAN section 2).

   ONE C file, compiled twice:
     wasm32:  clang --target=wasm32 -O2 -nostdlib -ffreestanding -fno-builtin  + wasm-ld --no-entry (no --allow-undefined)
     native:  gcc -m32 -O2 -DSXFX_NATIVE   (sxfx_native.c includes this file and adds main())
   It includes extracted.inc (the DLL's EFFECT COPIES PURE and CAMERA TEXT PURE blocks, cut by cut.py, never edited) and
   calls only its pure functions. Every export writes its answer as text into one output buffer (JSON), so the native and
   the wasm outputs compare byte for byte. No import: the readers' `say` lands in this file's own list.

   The input text is copied into in_text fresh before every call (the readers write into it). */
#ifdef SXFX_NATIVE
#include <string.h>
#define SXFX_EXPORT(n)
#else
typedef unsigned long size_t;
void *memset(void *d, int c, size_t n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, size_t n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }
size_t strlen(const char *s) { size_t n = 0; while (s[n]) n++; return n; }
#define SXFX_EXPORT(n) __attribute__((export_name(n)))
#endif
typedef unsigned char BYTE;
typedef unsigned short WORD;
typedef unsigned int DWORD;
typedef int BOOL;
typedef long LONG;
#define TRUE 1
#define FALSE 0
#ifndef NULL
#define NULL ((void *)0)
#endif
#define SKN_NO_X87 1            /* (0.6.0) the skin reader's square root without the x87 asm (wasm has none; sqrtf is correctly rounded, so the same float) */
#define WITH_SCRIPTS 1
#define WITH_CAMERAS 1
#include "extracted.inc"

#define SXFX_ABI        3                   /* bumped when an output changes shape (2: S1, the editor's exports) */
#define IN_MAX          (8 << 20)           /* an input text (a .MRF is up to 7.4 MB; scripts at most 512 KB) */
#define OUT_MAX         (2 << 20)
#define POOL_ITEMS      65536               /* one script needs at most NFX_ITEMS_MAX (the DLL's native_pool_room) */

static char in_text[IN_MAX + 1];
static char name_text[256];
static char out[OUT_MAX];
static int out_n, out_full;

SXFX_EXPORT("in_buf") char *in_buf(void) { return in_text; }
SXFX_EXPORT("in_max") int in_max(void) { return IN_MAX; }
SXFX_EXPORT("name_buf") char *name_buf(void) { return name_text; }
SXFX_EXPORT("out_buf") char *out_buf(void) { return out; }
SXFX_EXPORT("out_len") int out_len(void) { return out_n; }
SXFX_EXPORT("abi") int abi(void) { return SXFX_ABI; }

/* ---- the emitter (no libc) ---- */
static void o_c(char c) { if (out_n < OUT_MAX - 64) out[out_n++] = c; else out_full = 1; }
static void o_s(const char *s) { while (*s) o_c(*s++); }
static void o_u(unsigned u) { char b[12]; int n = 0; do { b[n++] = (char)('0' + u % 10); u /= 10; } while (u); while (n) o_c(b[--n]); }
static void o_i(int v) { if (v < 0) { o_c('-'); o_u(0u - (unsigned)v); } else o_u((unsigned)v); }
static void o_hex4(unsigned c) { const char *h = "0123456789abcdef"; o_s("\\u00"); o_c(h[(c >> 4) & 15]); o_c(h[c & 15]); }
static void o_q(const char *s)              /* a JSON string; a latin-1 byte as its code point (sxr_check's jstr) */
{
    o_c('"');
    for (; *s; s++) {
        unsigned char c = (unsigned char)*s;
        if (c == '"' || c == '\\') { o_c('\\'); o_c((char)c); }
        else if (c < 0x20 || c >= 0x80) o_hex4(c);
        else o_c((char)c);
    }
    o_c('"');
}
static void o_k(const char *k) { o_c('"'); o_s(k); o_s("\":"); }      /* "key": */
static void o_ki(const char *k, int v) { o_k(k); o_i(v); }
static void o_begin(void) { out_n = 0; out_full = 0; }
static int o_end(void)
{
    if (out_full) { out_n = 0; o_s("{\"full\":\"the output passed "); o_i(OUT_MAX); o_s(" bytes\"}"); }
    o_c('\n');
    return out_n;
}

/* ---- the readers' problems (sxr_check's said list, the same 64 kept and the same counts) ---- */
#define SAY_MAX 64
static int said_n, refusals, notes;
static int said_line[SAY_MAX], said_ref[SAY_MAX];
static char said_text[SAY_MAX][256];
/* (ABI 2) every say() of the reading, not only the first 64: the editor marks each refused line (S1_PLAN 4.1) */
#define ALL_MAX 12100
#define ALL_TEXT 240
static int all_n;
static int all_line[ALL_MAX];
static char all_ref[ALL_MAX];
static char all_text[ALL_MAX][ALL_TEXT];
static void say(int line, int refusal, const char *what)
{
    int k;
    if (all_n < ALL_MAX) {
        all_line[all_n] = line; all_ref[all_n] = (char)(refusal != 0);
        for (k = 0; k < ALL_TEXT - 1 && what[k]; k++) all_text[all_n][k] = what[k];
        all_text[all_n][k] = 0;
        all_n++;
    }
    if (refusal) refusals++; else notes++;
    if (said_n < SAY_MAX) {
        said_line[said_n] = line; said_ref[said_n] = refusal;
        for (k = 0; k < 255 && what[k]; k++) said_text[said_n][k] = what[k];
        said_text[said_n][k] = 0;
        said_n++;
    }
}
static void problem(int line, const char *what) { say(line, 1, what); }
static void said_reset(void) { said_n = refusals = notes = 0; all_n = 0; }
static void said_json(void)
{
    int i;
    o_s("\"problems\":[");
    for (i = 0; i < said_n; i++) {
        if (i) o_c(',');
        o_s("{\"line\":"); o_i(said_line[i]); o_s(",\"refusal\":"); o_i(said_ref[i]); o_s(",\"text\":"); o_q(said_text[i]); o_c('}');
    }
    o_s("],\"refusals\":"); o_i(refusals); o_s(",\"notes\":"); o_i(notes);
}

/* ---- state the calls share ---- */
static struct effect_copy copies[EFFECT_COPY_MAX];
static int copy_count;
static struct sound_handle handles[SOUND_HANDLE_MAX];
static struct nfx_item pool[POOL_ITEMS];
static struct nfx_script scr;
static int scr_used, scr_ok, scr_loop;   /* scr_loop: (ABI 2) the reading's loop part plays (loop_now.on after the reader) */
static struct own_camera cams[MAX_OWN_CAMERAS];
static int cam_count;
static int pages_of[NFX_FILES_MAX];

/* limits: the numbers sxr_check limits prints, in its order */
SXFX_EXPORT("limits") int limits(void)
{
    o_begin();
    o_s("{\"limits\":{");
    o_ki("items", NFX_ITEMS_MAX); o_c(','); o_ki("length", NFX_LENGTH_MAX); o_c(','); o_ki("files", NFX_FILES_MAX); o_c(',');
    o_ki("sprites", NFX_DRAWS_MAX); o_c(','); o_ki("models", NFX_MODEL_DRAWS_MAX); o_c(','); o_ki("text", NFX_TEXT_MAX); o_c(',');
    o_ki("pool", NFX_POOL_ITEMS); o_c(','); o_ki("lines", NFX_LINES_MAX); o_c(','); o_ki("effects", EFFECT_COPY_MAX); o_c(',');
    o_ki("sounds", SOUND_HANDLE_MAX); o_c(','); o_ki("name", EFFECT_NAME_MAX); o_c(','); o_ki("sound_name", SOUND_NAME_MAX); o_c(',');
    o_ki("cameras", MAX_OWN_CAMERAS); o_c(','); o_ki("camera_pool", CAMERA_POOL_BYTES); o_c(',');
    o_ki("camera_ff8_segments", CAMERA_FF8_SEGMENTS);
    o_s("},\"editor\":{"); o_ki("abi", SXFX_ABI); o_c(','); o_ki("item_bytes", (int)sizeof(struct nfx_item)); o_c(',');
    o_ki("fill_max", NFX_FILLS_MAX); o_c(','); o_ki("game_sounds", SOUND_GAME_LAST); o_c(',');
    o_ki("pool_first", SOUND_POOL_FIRST); o_c(','); o_ki("pool_last", SOUND_POOL_LAST); o_s("}}");
    return o_end();
}

static void loop_json(const struct nfx_loop_keys *k)
{
    o_s("{"); o_ki("given", k->given); o_c(','); o_ki("bad", k->bad); o_c(','); o_ki("on", k->on); o_c(','); o_ki("line", k->line); o_c(',');
    o_ki("a", k->a); o_c(','); o_ki("b", k->b); o_c(','); o_ki("intro_a", k->intro_a); o_c(','); o_ki("intro_b", k->intro_b); o_c(',');
    o_ki("ends", k->ends); o_c(','); o_ki("hide", k->hide); o_c(','); o_ki("sound", k->sound); o_c(','); o_ki("at", k->at); o_c(',');
    o_ki("outside", k->outside); o_c(','); o_ki("x", k->x); o_c(','); o_ki("z", k->z); o_c(','); o_ki("glide", k->glide); o_c(',');
    o_ki("frames", k->frames); o_c(','); o_ki("wall1", k->wall1); o_c(','); o_ki("wall2", k->wall2); o_c(','); o_ki("fade", k->fade);
    o_c('}');
}

/* effects(n): FF7_SpellExt_Effects.ini through effect_file_parse; the sections kept for script_for */
SXFX_EXPORT("effects") int effects(int n)
{
    int k, r;
    o_begin();
    said_reset();
    in_text[n] = 0;
    memset(copies, 0, sizeof copies);
    copy_count = effect_file_parse(in_text, (DWORD)n, copies, EFFECT_COPY_MAX, problem);
    o_s("{\"effects\":[");
    for (k = 0; k < copy_count; k++) {
        const struct effect_copy *c = &copies[k];
        if (k) o_c(',');
        o_s("{\"number\":"); o_u(c->number); o_s(",\"line\":"); o_i(c->line); o_s(",\"usable\":"); o_i(c->usable);
        o_s(",\"play\":"); o_i(c->play); o_s(",\"name\":"); o_q(c->play_name); o_s(",\"base\":"); o_i(c->play_base);
        o_s(",\"copy\":"); o_i(c->base); o_s(",\"limit\":"); o_i(c->limit); o_s(",\"renames\":[");
        for (r = 0; r < c->rename_count && r < EFFECT_RENAMES_MAX; r++) {
            if (r) o_c(',');
            o_c('['); o_q(c->rename[r].from); o_c(','); o_q(c->rename[r].to); o_c(','); o_i(c->rename[r].line); o_c(']');
        }
        o_s("],\"loop\":"); loop_json(&c->loop); o_c('}');
    }
    o_s("],"); said_json(); o_c('}');
    return o_end();
}

/* sounds(n): the [sound N] sections through sound_file_parse; the handles then resolve the scripts' sound lines */
SXFX_EXPORT("sounds") int sounds(int n)
{
    int k, c;
    o_begin();
    said_reset();
    in_text[n] = 0;
    memset(handles, 0, sizeof handles);
    c = sound_file_parse(in_text, (DWORD)n, handles, SOUND_HANDLE_MAX, say);
    nfx_handles = handles;
    nfx_handle_count = c;
    o_s("{\"sounds\":[");
    for (k = 0; k < c; k++) {
        if (k) o_c(',');
        o_s("{\"id\":"); o_i(handles[k].id); o_s(",\"name\":"); o_q(handles[k].name);
        o_s(",\"channel\":"); o_i(handles[k].channel); o_s(",\"usable\":"); o_i(handles[k].usable); o_s(",\"line\":"); o_i(handles[k].line); o_c('}');
    }
    o_s("],"); said_json(); o_c('}');
    return o_end();
}

static void summary_json(int size)
{
    o_s("\"bytes\":"); o_i(size); o_s(",\"usable\":"); o_i(scr.usable); o_s(",\"files\":"); o_i(scr.file_count);
    o_s(",\"length\":"); o_i(scr.length); o_s(",\"lines\":"); o_i(scr.count); o_s(",\"used\":"); o_i(scr_used);
    o_s(",\"stage\":"); o_i(scr.stage); o_s(",\"fill\":"); o_i(scr.fill); o_s(",\"shake\":"); o_i(scr.shake);
    o_s(",\"actors\":"); o_i(scr.actors); o_s(",\"centre\":"); o_i(scr.centre); o_s(",\"screen\":"); o_i(scr.screen);
    o_s(",\"arena\":"); o_i(scr.arena);
    /* (ABI 3, 0.6.0) the counts of the newer lines of the script (the reader's own struct nfx_script) */
    o_s(",\"path\":"); o_i(scr.path); o_s(",\"hits_next\":"); o_i(scr.hits_next); o_s(",\"land\":"); o_i(scr.land);
    o_s(",\"hits_round\":"); o_i(scr.hits_round); o_s(",\"move_hold\":"); o_i(scr.move_hold); o_s(",\"map_ask\":"); o_i(scr.map_ask);
    o_c(',');
}

/* the validator's targets table (sxr_check script_check): sprites, models and hits for 1-6 targets */
static void targets_json(void)
{
    static const int counts[6] = { 1, 2, 3, 4, 5, 6 };
    int k, n, fr, i, t;
    o_s(",\"targets\":[");
    for (k = 0; k < 6; k++) {
        int targets = counts[k], mask = 0, caster = 0, done = 0, hits = 0, twice = 0;
        int peak = 0, peak_at = 0, mpeak = 0, mpeak_at = 0;
        for (n = 0; n < targets; n++) mask |= 1 << (4 + n);
        for (fr = 0; fr < scr.length; fr++) {
            int sprites = 0, models = 0, due;
            for (i = 0; i < scr.count; i++) {
                const struct nfx_item *it = &pool[scr.first + i];
                if (it->kind != NFX_SPRITE && it->kind != NFX_MODEL) continue;
                for (t = 0; t <= NFX_ARENA_PASS; t++) {
                    int turn = nfx_pass_turn(it, t, mask, caster);
                    if (turn < 0 || nfx_item_frame(it, fr, turn) < 0) continue;
                    if (it->kind == NFX_SPRITE) sprites++; else models++;
                }
            }
            if (sprites > peak) peak = sprites, peak_at = fr;
            if (models > mpeak) mpeak = models, mpeak_at = fr;
            due = nfx_hits_due(pool + scr.first, scr.count, fr, mask, done);
            if (due & done) twice++;
            done |= due;
        }
        for (n = 0; n < 10; n++) hits += (done >> n) & 1;
        if (k) o_c(',');
        o_s("{\"n\":"); o_i(targets); o_s(",\"mask\":"); o_i(mask); o_s(",\"sprites\":"); o_i(peak); o_s(",\"sprite_frame\":"); o_i(peak_at);
        o_s(",\"models\":"); o_i(mpeak); o_s(",\"model_frame\":"); o_i(mpeak_at); o_s(",\"hit\":"); o_i(hits); o_s(",\"twice\":"); o_i(twice); o_c('}');
    }
    o_c(']');
}

static struct nfx_loop_keys loop_now;   /* a copy of the section's keys: the reader may settle them (nfx_loop_check) */
static void read_script(int n, const struct nfx_loop_keys *loop)
{
    if (loop) loop_now = *loop;
    in_text[n] = 0;
    said_reset();
    memset(&scr, 0, sizeof scr);
    memset(pool, 0, sizeof pool);   /* the native build's stack/bss is not zero like wasm's memory: items' unread words must not differ */
    nfx_morph_count = 0; nfx_map_name_count = 0; nfx_skin_name_count = 0;   /* (0.6.0) the map line's and the skin clips' name tables is interned per process: one reading per call, so wasm and native agree (the editor does not play a map change) */                /* one reading per call (the DLL empties it before each reading: native_morphs_forget) */
    scr_used = nfx_parse_loop(in_text, (DWORD)n, &scr, pool, 0, POOL_ITEMS, say, loop ? &loop_now : NULL);
    scr_ok = scr.usable && !refusals;
    scr_loop = loop && scr_ok ? loop_now.on : 0;
    if (scr.usable) nfx_follow_pairs(pool + scr.first, scr.count, loop && loop_now.given && loop_now.on ? &loop_now : NULL);   /* (0.6.0) as the DLL does after reading a script: which line goes on from which (before, wrap) */
    memset(pages_of, 0, sizeof pages_of);
}

/* script_plain(n): the validator's way (plain nfx_parse, no loop keys): sxr_check script's fields and its targets */
SXFX_EXPORT("script_plain") int script_plain(int n)
{
    o_begin();
    in_text[n] = 0;
    said_reset();
    memset(&scr, 0, sizeof scr);
    memset(pool, 0, sizeof pool);   /* the native build's stack/bss is not zero like wasm's memory: items' unread words must not differ */
    nfx_morph_count = 0; nfx_map_name_count = 0; nfx_skin_name_count = 0;   /* (0.6.0) the map line's and the skin clips' name tables is interned per process: one reading per call, so wasm and native agree (the editor does not play a map change) */
    scr_used = nfx_parse(in_text, (DWORD)n, &scr, pool, 0, POOL_ITEMS, say);
    scr_ok = scr.usable && !refusals;
    scr_loop = 0;
    if (scr.usable) nfx_follow_pairs(pool + scr.first, scr.count, NULL);
    memset(pages_of, 0, sizeof pages_of);
    o_c('{');
    summary_json(n);
    said_json();
    if (scr_ok) targets_json();
    o_c('}');
    return o_end();
}

static void range(struct nfx_range r) { o_c(','); o_i(r.a); o_c(','); o_i(r.b); }

/* script_for(n, k): THE DLL'S WAY (native_script_read): nfx_parse_loop with section k's loop keys when it names any;
   k < 0: no section (no loop keys). The summary, every file entry and every item. */
static int script_out(int n, const struct nfx_loop_keys *loop)
{
    int i, j;
    o_begin();
    read_script(n, loop);
    o_c('{');
    summary_json(n);
    said_json();
    o_s(",\"folder\":"); o_q(scr.folder); o_s(",\"first\":"); o_i(scr.first);
    o_s(",\"sprite_files\":"); o_u(scr.sprite_files); o_s(",\"model_files\":"); o_u(scr.model_files);
    o_s(",\"loop\":"); if (loop) loop_json(&loop_now); else o_s("null");
    o_s(",\"file\":[");
    for (i = 0; i < scr.file_count && i < NFX_FILES_MAX; i++) {
        const struct nfx_file *f = &scr.file[i];
        if (i) o_c(',');
        o_s("{\"name\":"); o_q(f->name); o_s(",\"second\":"); o_q(f->second); o_s(",\"blend\":"); o_i(f->blend);
        o_s(",\"tex_count\":"); o_i(f->tex_count); o_s(",\"line\":"); o_i(f->line); o_s(",\"model\":"); o_i(f->model);
        o_s(",\"tex_default\":"); o_i(f->tex_default); o_s(",\"tex\":[");
        for (j = 0; j < f->tex_count && j < NFX_TEX_MAX; j++) { if (j) o_c(','); o_i(f->tex[j]); }
        o_s("],\"morph\":"); o_i(f->morph);
        o_s(",\"morph_name\":"); o_q(f->morph >= 0 && f->morph < nfx_morph_count ? nfx_morphs[f->morph].name : "");
        o_c('}');
    }
    /* items: kind entry at page_mode bone flags sound_kind given from to each line sound, then the ranges a,b:
       page x y depth sx sy rot r g b pal z sz, shape face, turn0 turn1 turn2 (wide a,b), fade u v */
    o_s("],\"items\":[");
    for (i = 0; i < scr.count; i++) {
        const struct nfx_item *it = &pool[scr.first + i];
        if (i) o_c(',');
        o_c('['); o_i(it->kind); o_c(','); o_i(it->entry); o_c(','); o_i(it->at); o_c(','); o_i(it->page_mode); o_c(',');
        o_i(it->bone); o_c(','); o_i(it->flags); o_c(','); o_i(it->sound_kind); o_c(','); o_i(it->given); o_c(',');
        o_i(it->from); o_c(','); o_i(it->to); o_c(','); o_i(it->each); o_c(','); o_i(it->line); o_c(','); o_i(it->sound);
        range(it->page); range(it->x); range(it->y); range(it->depth); range(it->sx); range(it->sy); range(it->rot);
        range(it->r); range(it->g); range(it->b); range(it->pal); range(it->z); range(it->sz);
        o_c(','); o_i(it->shape); o_c(','); o_i(it->face);
        for (j = 0; j < 3; j++) { o_c(','); o_i(it->turn[j].a); o_c(','); o_i(it->turn[j].b); }
        range(it->fade); range(it->u); range(it->v);
        o_c(',');  o_i(nfx_sound_route(it));
        /* (ABI 3) at=path's and the skin words' values, after route: along a, b, leave, start, centre, before, wrap */
        range(it->along); o_c(','); o_i(it->leave); o_c(','); o_i(it->start); o_c(','); o_i(it->centre); o_c(','); o_i(it->before); o_c(','); o_i(it->wrap);
        o_c(']');
    }
    o_s("]}");
    return o_end();
}
SXFX_EXPORT("script_for") int script_for(int n, int k)
{
    return script_out(n, k >= 0 && k < copy_count && copies[k].loop.given ? &copies[k].loop : NULL);
}

SXFX_EXPORT("script_length") int script_length(void) { return scr_ok ? scr.length : 0; }

/* set_pages(k, p): file k's sheet has p pages (the .S header's second word: the DLL's pages[k]) */
SXFX_EXPORT("set_pages") int set_pages(int k, int p) { if (k < 0 || k >= NFX_FILES_MAX) return 0; pages_of[k] = p; return 1; }

/* ---- the frame table: what native_task does on an ADVANCING call at frame f (native_events, then native_draw of page
   f), for a cast by `caster` on `mask` with every actor having a model. Draws past the budgets (128 sprites, then 256
   models) are kept in the table and marked cut, as the DLL leaves them undrawn. ---- */
static int fr_mask, fr_caster, fr_done;
SXFX_EXPORT("frames_begin") int frames_begin(int mask, int caster) { fr_mask = mask; fr_caster = caster; fr_done = 0; return scr_ok ? scr.length : 0; }
/* (ABI 2) the frames frame() answers: the cast's, and with the loop on the intro's and the loop's past the length */
static int fr_end(void)
{
    int e = scr_ok ? scr.length : 0;
    if (scr_ok && scr_loop) {
        if (loop_now.b + 1 > e) e = loop_now.b + 1;
        if (loop_now.intro_b + 1 > e) e = loop_now.intro_b + 1;
    }
    return e;
}
SXFX_EXPORT("frames_end") int frames_end(void) { return fr_end(); }

/* (ABI 2, S1_PLAN 9.1) the cast-wide parts of frame f, each only when the script has such lines (so the records of a
   script without them are S0's): what the DLL's own functions say is on at f. The runtime's order and caps:
   stage_fx_fill draws the fill and flash lines on at f in the script's order, NFX_FILLS_MAX of them, the 17th and later not
   drawn (spellext.c stage_fx_fill 70766-70790, copied here: `cut`); native_task_stage / native_task_actors write the
   stage, shake and actors values at the call for frame f, which the game shows one frame later (the player's rule).
     st [hide_on, hide, dark_on, dark, r, g, b]         nfx_stage_at
     fl [[item, line, alpha, over r g b, add r g b, cut]] nfx_fill_at for each fill/flash line on at f
     bk [on, r, g, b]                                   nfx_back_at (layer=back)
     sh [on, x, y, z]                                   nfx_shake_at (screen axes)
     ac [[t, hide, hide_target, look_on, amount, tint_on, r, g, b, move, turn, move_target, d0, d1, d2, u0, u1, u2]]
                                                        nfx_actors_at, every actor with anything set */
static void fx_json(const struct nfx_item *items, int f)
{
    int i, k, drawn = 0, first = 1;
    if (scr.stage) {
        struct nfx_stage_state st;
        nfx_stage_at(items, scr.count, f, &st);
        o_s(",\"st\":["); o_i(st.hide_on); o_c(','); o_i(st.hide); o_c(','); o_i(st.dark_on); o_c(','); o_i(st.dark); o_c(',');
        o_i(st.r); o_c(','); o_i(st.g); o_c(','); o_i(st.b); o_c(']');
    }
    if (scr.fill) {
        int rgb[3], on;
        o_s(",\"fl\":[");
        for (i = 0; i < scr.count; i++) {
            struct nfx_fill_draw d;
            if (!nfx_fill_at(&items[i], f, &d)) continue;
            if (!first) o_c(',');
            first = 0;
            o_c('['); o_i(i); o_c(','); o_i(items[i].line); o_c(','); o_i(d.alpha);
            for (k = 0; k < 3; k++) { o_c(','); o_i(d.over[k]); }
            for (k = 0; k < 3; k++) { o_c(','); o_i(d.add[k]); }
            o_c(','); o_i(drawn >= NFX_FILLS_MAX); o_c(']');
            if (drawn < NFX_FILLS_MAX) drawn++;
        }
        on = nfx_back_at(items, scr.count, f, rgb);
        o_s("],\"bk\":["); o_i(on); o_c(','); o_i(rgb[0]); o_c(','); o_i(rgb[1]); o_c(','); o_i(rgb[2]); o_c(']');
    }
    if (scr.shake) {
        int v[3], on = nfx_shake_at(items, scr.count, f, v);
        o_s(",\"sh\":["); o_i(on); o_c(','); o_i(v[0]); o_c(','); o_i(v[1]); o_c(','); o_i(v[2]); o_c(']');
    }
    if (scr.actors) {
        struct nfx_actor_state a[10];
        int t;
        nfx_actors_at(items, scr.count, f, fr_caster, fr_mask, a);
        o_s(",\"ac\":[");
        first = 1;
        for (t = 0; t < 10; t++) {
            const struct nfx_actor_state *x = &a[t];
            if (!(x->hide | x->hide_target | x->look_on | x->move | x->turn | x->move_target)) continue;
            if (!first) o_c(',');
            first = 0;
            o_c('['); o_i(t); o_c(','); o_i(x->hide); o_c(','); o_i(x->hide_target); o_c(','); o_i(x->look_on); o_c(',');
            o_i(x->amount); o_c(','); o_i(x->tint_on); o_c(','); o_i(x->r); o_c(','); o_i(x->g); o_c(','); o_i(x->b); o_c(',');
            o_i(x->move); o_c(','); o_i(x->turn); o_c(','); o_i(x->move_target);
            for (k = 0; k < 3; k++) { o_c(','); o_i(x->d[k]); }
            for (k = 0; k < 3; k++) { o_c(','); o_i(x->u[k]); }
            o_c(']');
        }
        o_c(']');
    }
}

static void mat_json(const short *m) { int k; for (k = 0; k < 9; k++) { o_c(','); o_i(m[k]); } }

SXFX_EXPORT("frame") int frame(int f)
{
    const struct nfx_item *items = pool + scr.first;
    int i, t, n, k, pans[10], due, drawn = 0, models = 0, full = 0, first = 1;
    DWORD pinned = 0;
    short m[16];
    BYTE sm[0x20];

    o_begin();
    if (!scr_ok || f < 0 || f >= fr_end()) { o_s("{\"f\":"); o_i(f); o_s(",\"off\":1}"); return o_end(); }
    o_s("{\"f\":"); o_i(f); o_s(",\"s\":[");
    for (i = 0; i < scr.count; i++)
        for (n = nfx_sound_masks(&items[i], f, fr_mask, fr_caster, pans), k = 0; k < n; k++) {
            if (!first) o_c(',');
            first = 0;
            o_c('['); o_i(i); o_c(','); o_i(items[i].line); o_c(','); o_i(pans[k]); o_c(','); o_i(nfx_sound_route(&items[i]));
            o_c(','); o_i(items[i].sound); o_c(','); o_i(items[i].sound_kind); o_c(']');
        }
    due = nfx_hits_due(items, scr.count, f, fr_mask, fr_done);
    fr_done |= due;
    o_s("],\"h\":"); o_i(due);
    if (f == scr.length - 1) {
        int rest = fr_mask & ~fr_done;  /* native_task: every target not yet hit gets its hit as the effect ends */
        fr_done |= rest;
        o_s(",\"e\":"); o_i(rest);
    }
    o_s(",\"d\":[");
    first = 1;
    for (i = 0; i < scr.count; i++) {
        const struct nfx_item *it = &items[i];
        if (it->kind != NFX_SPRITE) continue;
        for (t = 0; t <= NFX_ARENA_PASS; t++) {
            struct nfx_draw d;
            int own, turn = nfx_pass_turn(it, t, fr_mask, fr_caster), cut = drawn >= NFX_DRAWS_MAX;
            if (turn < 0 || (own = nfx_item_frame(it, f, turn)) < 0) continue;
            if (t == NFX_CENTRE_PASS && !fr_mask) continue;     /* native_centre_place: no target, nothing drawn */
            nfx_sprite_at(it, own, pages_of[it->entry], &d);
            if (t == NFX_SCREEN_PASS) {
                nfx_screen_sprite(sm, &d);
                for (k = 0; k < 9; k++) m[k] = (short)(sm[2 * k] | sm[2 * k + 1] << 8);
            } else
                nfx_matrix(m, d.sx, d.sy, d.rot);
            if (!first) o_c(',');
            first = 0;
            o_s("[1,"); o_i(i); o_c(','); o_i(it->line); o_c(','); o_i(t); o_c(','); o_i(own); o_c(','); o_i(it->entry); o_c(',');
            o_i(it->bone); o_c(','); o_i(it->at); o_c(','); o_i(it->flags); o_c(',');
            o_i(d.page); o_c(','); o_i(d.x); o_c(','); o_i(d.y); o_c(','); o_i(d.depth); o_c(','); o_i(d.sx); o_c(',');
            o_i(d.sy); o_c(','); o_i(d.rot); o_c(','); o_i(d.palette); o_c(','); o_u(d.colour); o_c(',');
            o_u(nfx_page_word(d.page, d.palette));
            mat_json(m);
            o_c(','); o_i(cut);
            o_c(','); o_i(it->at == NFX_AT_PATH ? nfx_along_at(it, own) : 0); o_c(','); o_i(it->leave); o_c(','); o_i(it->start); o_c(','); o_i(it->centre);  /* (ABI 3) */
            o_c(','); o_i(it->given); o_c(','); o_i(it->along.a); o_c(','); o_i(it->along.b);
            o_c(']');
            if (!cut) drawn++;
        }
    }
    for (i = 0; i < scr.count; i++)
        if (items[i].kind == NFX_MODEL && (items[i].flags & NFX_F_PALETTE)) pinned |= 1u << items[i].entry;
    for (i = 0; i < scr.count; i++) {
        const struct nfx_item *it = &items[i];
        if (it->kind != NFX_MODEL || !(scr.model_files >> it->entry & 1)) continue;
        for (t = 0; t <= NFX_ARENA_PASS; t++) {
            struct nfx_model_draw d;
            DWORD ctx[4];
            int own, turn = nfx_pass_turn(it, t, fr_mask, fr_caster), cut;
            if (turn < 0 || (own = nfx_item_frame(it, f, turn)) < 0) continue;
            if (t == NFX_CENTRE_PASS && !fr_mask) continue;
            if (models == NFX_MODEL_DRAWS_MAX) full = 1;        /* native_draw_models stops every line then */
            cut = full;
            nfx_model_at(it, own, &d);
            if (t == NFX_SCREEN_PASS) {
                nfx_screen_model(sm, &d);
                for (k = 0; k < 9; k++) m[k] = (short)(sm[2 * k] | sm[2 * k + 1] << 8);
            } else
                nfx_model_matrix(m, d.turn, d.scale);
            nfx_model_context(&d, (it->flags & NFX_F_COLOUR) != 0, (int)(pinned >> it->entry & 1), 0, ctx);
            if (!first) o_c(',');
            first = 0;
            o_s("[4,"); o_i(i); o_c(','); o_i(it->line); o_c(','); o_i(t); o_c(','); o_i(own); o_c(','); o_i(it->entry); o_c(',');
            o_i(it->bone); o_c(','); o_i(it->at); o_c(','); o_i(it->flags); o_c(',');
            o_i(d.x); o_c(','); o_i(d.y); o_c(','); o_i(d.z);
            for (k = 0; k < 3; k++) { o_c(','); o_i(d.turn[k]); }
            for (k = 0; k < 3; k++) { o_c(','); o_i(d.scale[k]); }
            o_c(','); o_i(d.fade); o_c(','); o_i(d.r); o_c(','); o_i(d.g); o_c(','); o_i(d.b); o_c(','); o_i(d.u); o_c(',');
            o_i(d.v); o_c(','); o_i(d.palette);
            mat_json(m);
            o_c(','); o_i(nfx_shape_value(it, own)); o_c(','); o_u(ctx[1]); o_c(','); o_u(ctx[2]); o_c(','); o_u(ctx[3]);
            o_c(','); o_i(it->face); o_c(','); o_i(cut);
            o_c(','); o_i(it->at == NFX_AT_PATH ? nfx_along_at(it, own) : 0); o_c(','); o_i(it->leave); o_c(','); o_i(it->start); o_c(','); o_i(it->centre);  /* (ABI 3) */
            o_c(','); o_i(it->given); o_c(','); o_i(it->along.a); o_c(','); o_i(it->along.b);
            o_c(']');
            if (!cut) models++;
        }
    }
    o_c(']');
    fx_json(items, f);
    o_c('}');
    return o_end();
}

/* ---- cameras: one file at a time into the one pool, as sxr_check cameras (a repeated number refused) ---- */
SXFX_EXPORT("cam_reset") int cam_reset(void) { cam_count = 0; camera_pool_used = 0; camera_ff8_used = 0; return 0; }
SXFX_EXPORT("camera") int camera(int n)
{
    const char *prob = NULL;
    int i, used_before = camera_pool_used, ff8_before = camera_ff8_used, line = 0;
    o_begin();
    in_text[n] = 0;
    if (cam_count == MAX_OWN_CAMERAS) { o_s("{\"problem\":\"skipped: "); o_i(MAX_OWN_CAMERAS); o_s(" cameras already\"}"); return o_end(); }
    memset(&cams[cam_count], 0, sizeof cams[cam_count]);
    prob = parse_camera_text(in_text, (DWORD)n, &cams[cam_count], &line);
    for (i = 0; !prob && i < cam_count; i++)
        if (cams[i].number == cams[cam_count].number) prob = "another file already defines this camera number";
    if (prob) {
        camera_pool_used = used_before; camera_ff8_used = ff8_before;
        o_s("{\"line\":"); o_i(line); o_s(",\"problem\":"); o_q(prob); o_c('}');
        return o_end();
    }
    o_s("{\"number\":"); o_i(cams[cam_count].number); o_s(",\"pool\":"); o_i(camera_pool_used); o_s(",\"ff8\":"); o_i(camera_ff8_used); o_c('}');
    cam_count++;
    return o_end();
}

/* rsd_ply(n): the .P a model file's .RSD names (nfx_rsd_ply; else nfx_model_p_name of the .RSD's name in name_buf) */
SXFX_EXPORT("rsd_ply") int rsd_ply(int n)
{
    char ply[EFFECT_NAME_MAX];
    int given;
    o_begin();
    in_text[n] = 0;
    name_text[255] = 0;
    memset(ply, 0, sizeof ply);
    given = nfx_rsd_ply(in_text, n, ply);
    if (!given) nfx_model_p_name(name_text, ply);
    o_s("{\"ply\":"); o_q(ply); o_s(",\"given\":"); o_i(given); o_c('}');
    return o_end();
}

/* ======== (ABI 2) the editor's exports (S1_PLAN 4.1, 8.4, 9.1) ======== */

/* problems_all(): every say() of the last reading (script, section, effects or sounds), up to ALL_MAX, as far as the
   output holds; "more" counts the ones left out of the output (never of the list) */
SXFX_EXPORT("problems_all") int problems_all(void)
{
    int i, shown = 0;
    o_begin();
    o_s("{\"all\":[");
    for (i = 0; i < all_n; i++) {
        if (out_n > OUT_MAX - 1024) break;
        if (i) o_c(',');
        o_c('['); o_i(all_line[i]); o_c(','); o_i(all_ref[i]); o_c(','); o_q(all_text[i]); o_c(']');
        shown++;
    }
    o_s("],\"n\":"); o_i(all_n); o_s(",\"more\":"); o_i(all_n - shown); o_s(",\"refusals\":"); o_i(refusals); o_s(",\"notes\":"); o_i(notes); o_c('}');
    return o_end();
}

/* section(n): ONE effect section as text (its header line and its lines: the editor's SectionDoc behind a header),
   read by effect_file_parse into the editor's own copy, apart from effects()'s list; script_ed then reads with its keys */
static struct effect_copy ed_copy[4];
static int ed_count;
SXFX_EXPORT("section") int section(int n)
{
    int r;
    o_begin();
    said_reset();
    in_text[n] = 0;
    memset(ed_copy, 0, sizeof ed_copy);
    ed_count = effect_file_parse(in_text, (DWORD)n, ed_copy, 4, problem);
    o_s("{\"count\":"); o_i(ed_count);
    if (ed_count > 0) {
        const struct effect_copy *c = &ed_copy[0];
        o_s(",\"number\":"); o_u(c->number); o_s(",\"line\":"); o_i(c->line); o_s(",\"usable\":"); o_i(c->usable);
        o_s(",\"play\":"); o_i(c->play); o_s(",\"name\":"); o_q(c->play_name); o_s(",\"base\":"); o_i(c->play_base);
        o_s(",\"copy\":"); o_i(c->base); o_s(",\"limit\":"); o_i(c->limit); o_s(",\"renames\":[");
        for (r = 0; r < c->rename_count && r < EFFECT_RENAMES_MAX; r++) {
            if (r) o_c(',');
            o_c('['); o_q(c->rename[r].from); o_c(','); o_q(c->rename[r].to); o_c(','); o_i(c->rename[r].line); o_c(']');
        }
        o_s("],\"loop\":"); loop_json(&c->loop);
    }
    o_c(','); said_json(); o_c('}');
    return o_end();
}
SXFX_EXPORT("script_ed") int script_ed(int n)
{
    return script_out(n, ed_count > 0 && ed_copy[0].loop.given ? &ed_copy[0].loop : NULL);
}

/* loop_walk(n): the loop task's frames after the hand-over for n advancing calls (nfx_loop_clock_start, then per call
   the frame shown, whether its sound lines play (nfx_loop_sounds_due), the passes done, and nfx_loop_advance's end) */
SXFX_EXPORT("loop_walk") int loop_walk(int n)
{
    struct nfx_loop_clock c;
    int i, end = 0;
    o_begin();
    if (!scr_ok || !scr_loop) { o_s("{\"walk\":null}"); return o_end(); }
    nfx_loop_clock_start(&loop_now, &c);
    o_s("{\"walk\":[");
    for (i = 0; i < n && !end; i++) {
        int f = c.frame, due = nfx_loop_sounds_due(&loop_now, &c, f, scr.length), passes = c.passes;
        end = nfx_loop_advance(&loop_now, &c);
        if (i) o_c(',');
        o_c('['); o_i(f); o_c(','); o_i(due); o_c(','); o_i(passes); o_c(','); o_i(end); o_c(']');
    }
    o_s("]}");
    return o_end();
}

/* the pure arithmetic the player ports to JS (R16 compares): nfx_shake_world, nfx_loop_fade / nfx_loop_glide (with the
   last reading's loop keys), nfx_morph_fill (the sets in in_buf; out: the positions' float bits) */
SXFX_EXPORT("shake_world") int shake_world(int r0, int r1, int r2, int r3, int r4, int r5, int r6, int r7, int r8, int v0, int v1, int v2)
{
    short r[9], s[3];
    int v[3];
    r[0] = (short)r0; r[1] = (short)r1; r[2] = (short)r2; r[3] = (short)r3; r[4] = (short)r4; r[5] = (short)r5;
    r[6] = (short)r6; r[7] = (short)r7; r[8] = (short)r8;
    v[0] = v0; v[1] = v1; v[2] = v2;
    nfx_shake_world(r, v, s);
    o_begin(); o_c('['); o_i(s[0]); o_c(','); o_i(s[1]); o_c(','); o_i(s[2]); o_c(']');
    return o_end();
}
SXFX_EXPORT("loop_fade") int loop_fade(int d) { return nfx_loop_fade(d, &loop_now); }
SXFX_EXPORT("loop_glide") int loop_glide(int from, int to, int g, int frames) { return nfx_loop_glide(from, to, g, frames); }
SXFX_EXPORT("turn_units") int turn_units(int a, int b, int from, int to, int f) { struct nfx_wide v; v.a = a; v.b = b; return nfx_turn_units(v, from, to, f); }
static BYTE morph_dst[12 * 4096];
SXFX_EXPORT("morph_fill") int morph_fill(int verts, int nsets, int value, int first, int count)
{
    int i;
    o_begin();
    if (verts < 1 || nsets < 1 || count < 0 || count > 4096 || first < 0 || first + count > verts ||
        (long long)verts * nsets * 12 > IN_MAX) { o_s("null"); return o_end(); }
    nfx_morph_fill((const BYTE *)in_text, verts, nsets, value, first, count, morph_dst, 12);
    o_c('[');
    for (i = 0; i < count * 3; i++) { if (i) o_c(','); o_u(effect_dword(morph_dst + 4 * i)); }
    o_c(']');
    return o_end();
}

/* the cast-time file checks (S1_PLAN 8.4, the regression's R8): the DLL's own pure tests on the last reading's items,
   the facts (counts) given by the caller from the files it found */
SXFX_EXPORT("palette_bad") int palette_bad(int entry, int palettes) { return scr_ok ? nfx_palette_bad(pool + scr.first, scr_used - scr.first, entry, palettes) : -1; }
SXFX_EXPORT("model_palette_bad") int model_palette_bad(int entry, int rows) { return scr_ok ? nfx_model_palette_bad(pool + scr.first, scr_used - scr.first, entry, rows) : -1; }
SXFX_EXPORT("morph_shape_bad") int morph_shape_bad(int entry, int sets) { return scr_ok ? nfx_morph_shape_bad(pool + scr.first, scr_used - scr.first, entry, sets) : -1; }
SXFX_EXPORT("morph_header") int morph_header(int n)
{
    int verts = 0, sets = 0;
    const char *why;
    DWORD bad = 0;
    o_begin();
    why = nfx_morph_header((const BYTE *)in_text, (DWORD)n, &verts, &sets);
    if (!why) bad = nfx_morph_values_bad((const BYTE *)in_text + NFX_MORPH_HEADER, (DWORD)sets * (DWORD)verts * 3u);
    o_s("{\"verts\":"); o_i(verts); o_s(",\"sets\":"); o_i(sets); o_s(",\"why\":"); if (why) o_q(why); else o_s("null");
    o_s(",\"bad_value\":"); o_u(bad); o_c('}');
    return o_end();
}

/* ---- (ABI 3, 0.6.0) at=path's own arithmetic, for the preview's JS: the point along the path and face=path's frame ---- */
/* path_point(fx, fy, fz, tx, ty, tz, along): the DLL's nfx_path_point (along in 4096ths): [x, y, z] */
SXFX_EXPORT("path_point") int path_point(int fx, int fy, int fz, int tx, int ty, int tz, int along)
{
    short a[3], b[3], p[3];
    a[0] = (short)fx; a[1] = (short)fy; a[2] = (short)fz; b[0] = (short)tx; b[1] = (short)ty; b[2] = (short)tz;
    nfx_path_point(a, b, along, p);
    o_begin(); o_c('['); o_i(p[0]); o_c(','); o_i(p[1]); o_c(','); o_i(p[2]); o_c(']');
    return o_end();
}
/* path_frame(cam9 in the name buffer as 9 shorts? no: the 9 numbers of the camera's rotation come as c0..c8 through two calls) is not needed:
   the JS puts the camera's 9 shorts and the two ends in in_buf as 15 ints (little endian), this answers the 9 ints of nfx_path_frame and the
   point `along` 4096ths of the way (the 10th) */
SXFX_EXPORT("path_frame") int path_frame(int along)
{
    const int *q = (const int *)in_text;
    short cam[9], from[3], to[3], p[3];
    int f[9], k;
    for (k = 0; k < 9; k++) cam[k] = (short)q[k];
    for (k = 0; k < 3; k++) from[k] = (short)q[9 + k], to[k] = (short)q[12 + k];
    nfx_path_frame(cam, from, to, f);
    nfx_path_point(from, to, along, p);
    o_begin(); o_c('[');
    for (k = 0; k < 9; k++) { o_i(f[k]); o_c(','); }
    o_i(p[0]); o_c(','); o_i(p[1]); o_c(','); o_i(p[2]); o_c(']');
    return o_end();
}

/* ---- (ABI 3, 0.6.0) a camera file played: the DLL's own camera_ff8_play_frame, one view a frame ----
   camera_views(): the camera last read by camera() (cams[cam_count-1]) played for `frames` effect frames from frame 0, with the actors
   the JS put in in_buf as ints:
     [0] frames   [1] caster actor   [2] target mask   [3..5] home eye   [6..8] home point looked at
     then for each actor 0..14: place x, z, bone count (0..50), body bone, then 50 bones x (x, y, z)     (ACT_INTS each)
   Answers {"kind":..,"views":[[ex,ey,ez,lx,ly,lz,h,roll], ...]} or {"problem": "..."}; a camera that is not an FF8-engine one (the game's own camera
   scripts) or a sequence camera is named, not played. The references are resolved from the table as the DLL's camera_ff8_base does from the battle. */
#define ACT_N 15
#define ACT_INTS (4 + 50 * 3)
static struct { const int *t; int caster, mask; } cv;
static void cv_actor(int actor, int bone, int out[3])
{
    const int *a = cv.t + 9 + actor * ACT_INTS;
    int bones = a[2];
    if (actor < 0 || actor >= ACT_N) { out[0] = out[1] = out[2] = 0; return; }
    if (bone != CAMERA_FF8_PLACE && bones >= 1) {
        const int *b = a + 4 + 3 * (bone < bones ? bone : bones - 1);
        out[0] = b[0]; out[1] = b[1]; out[2] = b[2];
        return;
    }
    out[0] = a[0]; out[1] = 0; out[2] = a[1];
}
static void cv_body(int actor, int out[3])
{
    const int *a = cv.t + 9 + actor * ACT_INTS;
    cv_actor(actor, a[3] >= 0 && a[3] < a[2] ? a[3] : CAMERA_FF8_PLACE, out);
}
static int cv_base(void *context, int ref, int bone, int out[3], int m[9])
{
    struct camera_ff8_play *play = (struct camera_ff8_play *)context;
    int t, n = 0, last = -1, box[4] = { 0, 0, 0, 0 }, from[3], to[3];
    out[0] = out[1] = out[2] = 0;
    if (ref == CAMERA_FF8_CAMERA || ref == CAMERA_FF8_FOCUS) { for (t = 0; t < 3; t++) out[t] = play->out[ref == CAMERA_FF8_FOCUS][t]; return 0; }
    for (t = 0; t < ACT_N; t++)
        if (cv.mask >> t & 1) {
            int x = cv.t[9 + t * ACT_INTS], z = cv.t[9 + t * ACT_INTS + 1];
            if (last < 0) box[0] = box[1] = x, box[2] = box[3] = z;
            last = t;
            box[0] = x < box[0] ? x : box[0]; box[1] = x > box[1] ? x : box[1];
            box[2] = z < box[2] ? z : box[2]; box[3] = z > box[3] ? z : box[3];
            n++;
        }
    if (ref == CAMERA_FF8_CASTER || (ref == CAMERA_FF8_TARGET && last < 0)) { cv_actor(cv.caster, bone, out); return 0; }
    if (ref == CAMERA_FF8_TARGET) { cv_actor(last, bone, out); return 0; }
    if (ref == CAMERA_FF8_EFFECT) { cv_actor(last >= 0 ? last : cv.caster, CAMERA_FF8_PLACE, out); return 0; }
    if (ref == CAMERA_FF8_GROUP) {
        int k;
        if (n == 1) cv_actor(last, CAMERA_FF8_PLACE, out);
        else if (n > 1) out[0] = (box[0] + box[1]) / 2, out[1] = 0, out[2] = (box[2] + box[3]) / 2;
        else cv_actor(cv.caster, CAMERA_FF8_PLACE, out);
        for (k = 0; k < 9; k++) m[k] = 0;
        m[0] = m[8] = cv.mask & 7 ? 4096 : -4096;
        m[4] = 4096;
        return 1;
    }
    if (ref == CAMERA_FF8_HOME || ref == CAMERA_FF8_FRAME_HOME) {
        cv_actor(cv.caster, CAMERA_FF8_PLACE, ref == CAMERA_FF8_HOME ? out : from);    /* no home spot latched here: the caster's place */
        if (ref == CAMERA_FF8_HOME) return 0;
        bone = 0;
    } else if (bone == 0) cv_actor(cv.caster, CAMERA_FF8_PLACE, from);
    else cv_body(cv.caster, from);
    if (n == 1) { if (bone == 0) cv_actor(last, CAMERA_FF8_PLACE, to); else cv_body(last, to); }
    else if (n > 1) to[0] = (box[0] + box[1]) / 2, to[1] = bone == 0 ? 0 : from[1], to[2] = (box[2] + box[3]) / 2;
    else to[0] = from[0], to[1] = from[1], to[2] = from[2];
    return camera_ff8_frame(from, to, bone, out, m) ? 1 : 2;
}
SXFX_EXPORT("camera_views") int camera_views(void)
{
    static struct camera_ff8_play play;
    const int *t = (const int *)in_text;
    const struct own_camera *c;
    int n, frames = t[0], k;
    o_begin();
    if (!cam_count) { o_s("{\"problem\":\"no camera read\"}"); return o_end(); }
    c = &cams[cam_count - 1];
    if (c->engine != CAMERA_ENGINE_FF8 || !c->ff8_count) { o_s("{\"problem\":\"engine\"}"); return o_end(); }
    if (c->sequence) { o_s("{\"problem\":\"sequence\"}"); return o_end(); }
    cv.t = t; cv.caster = t[1]; cv.mask = t[2];
    camera_ff8_play_reset(&play);
    for (k = 0; k < 3; k++) play.out[0][k] = t[3 + k], play.out[1][k] = t[6 + k];
    o_s("{\"number\":"); o_i(c->number); o_s(",\"frames\":"); o_i(c->ff8_frames); o_s(",\"zoom\":"); o_i(c->zoom); o_s(",\"views\":[");
    for (n = 0; n < frames && n < 700; n++) {
        camera_ff8_play_frame(c, &play, n, cv_base, &play);
        if (n) o_c(',');
        o_c('['); for (k = 0; k < 3; k++) { o_i(play.out[0][k]); o_c(','); } for (k = 0; k < 3; k++) { o_i(play.out[1][k]); o_c(','); }
        o_i(play.h); o_c(','); o_i(play.roll); o_c(']');
    }
    o_s("]}");
    return o_end();
}

/* ---- (0.6.0) skin= clips: the DLL's own pose (nfx_skin_poses, skn_pose_at, skn_mix, skn_matrices) for model line `item` of the last reading, `t` frames after its first.
   The skeleton file is in skn_buf (skn_load). What native_script_skin does to the DLL's items (the clip's number, the whole clip's keys) is done on copies here. ---- */
#define SKN_ED_MAX (4 << 20)
static BYTE skn_buf[SKN_ED_MAX];
static int skn_len;
SXFX_EXPORT("skn_buf") BYTE *skn_buf_at(void) { return skn_buf; }
SXFX_EXPORT("skn_max") int skn_max(void) { return SKN_ED_MAX; }
/* skn_load(n): check the n bytes in skn_buf the DLL's way; {"verts":V,"bones":B,"clips":C,"why":null|text} */
SXFX_EXPORT("skn_load") int skn_load(int n)
{
    const char *why = NULL;
    struct skn s;
    o_begin();
    skn_len = 0;
    if (n < 1 || n > SKN_ED_MAX) why = "the skeleton file is larger than the editor takes (4 MB)";
    else { why = skn_head(skn_buf, (DWORD)n, (DWORD)n); if (!why) why = skn_body(skn_buf); }
    if (!why) skn_len = n;
    memset(&s, 0, sizeof s);
    if (!why) skn_open(&s, skn_buf);
    o_s("{\"verts\":"); o_i(s.verts); o_s(",\"bones\":"); o_i(s.bones); o_s(",\"clips\":"); o_i(s.clips); o_s(",\"why\":");
    if (why) o_q(why); else o_s("null");
    o_c('}');
    return o_end();
}
static int skin_resolve(struct nfx_item *it, const struct skn *s)
{
    int c = it->page_mode & NFX_SKIN_CLIP ? skn_clip_named(s, nfx_skin_names[it->sound]) : 0;
    if (c < 0) return 0;
    it->sound = (WORD)c;
    if (!(it->page_mode & NFX_SKIN_KEYS)) it->page = nfx_pair(0, (int)skn_dword(s->clip + c * SKN_CLIP + 16) - 1);
    return 1;
}
/* skin_pose(item, t, gone): {"ok":1,"bones":B,"w":weight,"m":[12*B float bits]} or {"ok":0,"why":...} */
SXFX_EXPORT("skin_pose") int skin_pose(int item, float t, int gone)
{
    static struct skn_pose pose, other;
    struct skn s;
    struct skn_at one, two;
    struct nfx_item it, from;
    const struct nfx_item *items = pool + scr.first;
    int link, turned, i, has_from = 0, n;
    float w;
    static float mats[SKN_BONES_MAX * 12];
    o_begin();
    if (!skn_len || !scr_ok || item < 0 || item >= scr.count) { o_s("{\"ok\":0,\"why\":\"no skeleton file or no such line\"}"); return o_end(); }
    skn_open(&s, skn_buf);
    it = items[item];
    if (it.kind != NFX_MODEL || !skin_resolve(&it, &s)) { o_s("{\"ok\":0,\"why\":\"the line's clip is not in the skeleton file\"}"); return o_end(); }
    link = it.before;
    turned = link < 0;
    if (link) {
        int j = (link < 0 ? -link : link) - 1;
        if (j >= 0 && j < scr.count && items[j].kind == NFX_MODEL && items[j].entry == it.entry) { from = items[j]; has_from = skin_resolve(&from, &s); }
    }
    w = nfx_skin_poses(&s, &it, has_from ? &from : NULL, turned, gone, t, &one, &two);
    if (w >= 1) two = one;
    if (w < 1) { skn_pose_at(&s, &two, &pose); skn_pose_at(&s, &one, &other); skn_mix(&pose, &other, s.bones, w); }
    else skn_pose_at(&s, &one, &pose);
    skn_matrices(&s, &pose, mats);
    n = s.bones * 12;
    o_s("{\"ok\":1,\"bones\":"); o_i(s.bones); o_s(",\"w\":"); o_i((int)(w * 1000)); o_s(",\"m\":[");
    for (i = 0; i < n; i++) { union { float f; DWORD d; } u; u.f = mats[i]; if (i) o_c(','); o_u(u.d); }
    o_s("]}");
    return o_end();
}
