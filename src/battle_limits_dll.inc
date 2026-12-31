/* battle_limits_dll.inc - BATTLE LIMITS, the DLL's side (Breaking Limits, `more_enemies`; tools/work/more_enemies/
   DESIGN.md r2 and stage0/STAGE0.md; stage 1 part A). Included by spellext.c after the field limits; the native tests
   (tools/work/more_enemies/stage1/tests) compile this same text with stubs of the Windows calls it makes.

   A battle holds at most 10 actors (4 party slots, 6 enemies) because ~30 per-actor tables in the game's data are
   10 entries long (6 for the enemy rows) and packed against other data, and the action's result, damage-record,
   display-record and per-record-list buffers are 128 / 128 / 64 / 78 long. `more_enemies = moved` (with
   breaking_limits = on) gives each of those 30 tables its own room in the DLL (16 actors, 11 rows, 256 results,
   255 damage records, 128 display records, 256 list entries) and rewrites the 3,893 operands that name them, from the
   GENERATED table battle_limits_sites.inc, all or nothing. NOTHING is raised in this mode: no loop bound, mask, cursor
   or count changes, so a battle plays as in the plain game; it is the testing aid that proves the move before any
   count rises.
   (Stage 2) `more_enemies = on`: the same move, and at the kernel moment, in the same all-or-nothing check, the
   raised rows of stage 2 (core, menu and flow bounds to 15 actors / 11 rows, the masks 0x3f0 -> 0x7ff0, the hit loop's
   seven compares, the set-up, opening and placement loops, the targets' centre, the stack rows of 004383f5), five rows
   of later stages taken early (the enemy-name bound, Ice 3's three loops, Shiva's one), and three new rows: the end of
   the enemies' model-state set-up 0042a5d8 (else "everyone finished" 0042d808 waits on actors 10-14 for ever), the
   AI's `count` mask 005d87a6 (0x3ff, wider only in a battle with rows 7-8) and the drop roll 004315ab (a 5th different
   drop kept for the inventory). (Stage 2 fix) And the fade gate: the call of 0042c31c at 0042e340 (its wrapper
   0042e338 checked whole), so a fade request waits while the game's 10-list has no free slot for it, where the game
   would write slot -1 and leave the actor in the blended pass for the battle (8 enemy and 3 party fade-ins at a
   battle's start are 11 tasks for 10 slots). A DLL scene may then hold up to 8 enemy rows (actors 4-11); E1's rows
   6-10 hold 0xff unless a DLL scene's rows 7-8 are there. With 6 enemies or fewer a battle plays as before (the gate
   only holds a request the game's list could not take).
   (Stage 3) Under `on` the AI is 16 wide: the interpreter 005d7fe4, the runner 005c86e0 and handler 0x11 jump to this
   DLL's copies (ai_copy.inc), in the same all-or-nothing check; the three calls the copies follow (005c8786, 005d8685,
   005d8b63) must hold a call. With 6 enemies or fewer the copies run the game's code step for step.
   (Stage 4) Under `on` a DLL scene may hold up to 11 enemy rows (actors 4-14). In the same all-or-nothing check: the
   cursor's six bounds raised to 15; the direction search's call 006e68bd to blim_dir_search (dir_copy.inc, arrays of
   16; the game's routine is called instead wherever it cannot overflow, and the two answers compared); Sense's table
   entry 008feea0 to blim_sense (sense_copy.inc, when a target is past actor 9; else the game's handler); 00436cf2's
   per-target array moved in place to 16 entries (PLAN_CHECK M1: a kill of actor 10-14 overran its frame); the death
   gate on the two 10-list adds of a disintegrate death (0042572f, 0042594c: with 7+ rows and 4 or fewer free slots the
   plain death plays instead). The fade gate keeps the order of a held fade-out and a later fade-in, and keeps one slot
   for the summon's own fades with 7+ rows. Before any row, the code taken over or resumed in is compared with the exe's
   (blim_bodies).

   Two moments, as field_limits':
     - DllMain, before FFNx captures their addresses: the model state, small state, idle-script and display-record
       tables (FFNx 1.25.2 captures 0042b743, 0042275d, 0041fea8 and 0042cc1c), the two .data pointers to actor 3's
       model state (007f9850, 00804578), and the chained call at 0041cd25 (bl_battle_init_clear: the game's old clear
       of the display records goes on, so the DLL's are zeroed at every battle start from then on);
     - the first kernel load, after FFNx and the mods' hext: every other table, the damage ring's next-record routine
       (a DLL copy that wraps at 255), the per-record list's reset (a DLL copy over 256 entries), the sign rows, the
       stride rows, the exit-clear sizes and the five per-action buffer bounds; the 22 BLOCK clears are checked only.
   Off (the default) allocates nothing and writes nothing. Nothing here names a character. */

#define BLIM_STATE_OFF          0       /* not asked (or given back) */
#define BLIM_STATE_HALF         1       /* the DllMain tables moved */
#define BLIM_STATE_REFUSED      2       /* asked, and the DllMain half refused: nothing moved */
#define BLIM_STATE_ON           3       /* both halves moved */
#define BLIM_KEY_OFF            0
#define BLIM_KEY_MOVED          1
#define BLIM_KEY_ON             2       /* (stage 2) moved and raised: up to 8 enemies in a DLL scene */
#define BLIM_KEY_BAD            3
#define BLIM_RING_INDEX         0x009aea98u     /* the damage ring's next index (dword), the game's */
#define BLIM_PAGES_MOST         2048
#define BLIM_PAGE               0x1000u

/* (part B) spellext.c's BAT_* table numbers (BATTLE TABLE BASES, its first lines) are the generated table's groups */
typedef char blim_bat_order[(BAT_A1 == BLIM_G_A1_MODEL && BAT_A2 == BLIM_G_A2_SMALL && BAT_A9 == BLIM_G_A9_IDLE &&
                             BAT_A4 == BLIM_G_A4_AILOCAL && BAT_A5 == BLIM_G_A5_TIMER && BAT_A6 == BLIM_G_A6_MISC &&
                             BAT_A7 == BLIM_G_A7_WEAPON && BAT_A8 == BLIM_G_A8_SUMDRAW && BAT_A10 == BLIM_G_A10_SCREEN &&
                             BAT_A11 == BLIM_G_A11_HOME && BAT_A12 == BLIM_G_A12_DRAWFLAG && BAT_A13 == BLIM_G_A13_DRAWLIST &&
                             BAT_A14 == BLIM_G_A14_STASH && BAT_A15 == BLIM_G_A15_ST1 && BAT_A16 == BLIM_G_A16_ST2 &&
                             BAT_A17 == BLIM_G_A17_ST3 && BAT_A18 == BLIM_G_A18_ST4 && BAT_A19 == BLIM_G_A19_ST5 &&
                             BAT_A20 == BLIM_G_A20_MATRIX && BAT_E1 == BLIM_G_E1_FORM && BAT_E4 == BLIM_G_E4_MANIP &&
                             BAT_H1 == BLIM_G_H1_REFL_COPY && BAT_H2 == BLIM_G_H2_REFL_TGT && BAT_H3 == BLIM_G_H3_REFL_NEXT &&
                             BAT_RES == BLIM_G_RES && BAT_DMG == BLIM_G_DMG && BAT_DREC == BLIM_G_DREC &&
                             BAT_PRL_B70 == BLIM_G_PRL_B70 && BAT_PRL_E68 == BLIM_G_PRL_E68 && BAT_PRL_A40 == BLIM_G_PRL_A40 &&
                             BAT_TABLES == BLIM_MOVED_GROUP_COUNT) ? 1 : -1];

static int blim_state;
static int blim_asked, blim_given;      /* this reading of the game file */
static LONG blim_settled;
static int blim_taken;                  /* the first full reading asked for it (with breaking_limits on): BLIM_KEY_MOVED or _ON */
static int blim_raised;                 /* (stage 2) both halves in with `on`: the raised rows are written */
static int blim_peeked;                 /* (stage 2) what the start-up peek asked for: BLIM_KEY_MOVED or _ON */
static BYTE *blim_space;                /* the DLL's tables (BLIM_SPACE_BYTES), allocated only when asked */
static struct blim_plan blim_plan_now;  /* mode, new bases, routines, aliases */
static DWORD blim_init_next;            /* the call at 0041cd25's own target (00432040) */
static int blim_gt_phs;                 /* (other mods' code) GT BattlePHS adapted at the kernel moment */

/* ---- the game file's key ---- */
static int blim_key_word(char *value, char *stop)
{
    if (word_is(value, stop, "off") || word_is(value, stop, "no"))
        return BLIM_KEY_OFF;
    if (word_is(value, stop, "moved"))
        return BLIM_KEY_MOVED;
    if (word_is(value, stop, "on") || word_is(value, stop, "yes"))
        return BLIM_KEY_ON;
    return BLIM_KEY_BAD;
}

/* The game file as load_game_settings reads it (flim_peek's line rules), for breaking_limits and more_enemies only.
   Read from DllMain, before the full reading. */
static void blim_peek(char *text, DWORD size, int *breaking, int *asked)
{
    char *line, *end, *file_end = text + size;

    *breaking = 0;
    *asked = BLIM_KEY_OFF;
    for (line = text; line < file_end; line = end + 1) {
        char *start = line, *stop, *equals, *key_end, *value;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        for (stop = start; stop < end; stop++)
            if ((*stop == ';' || *stop == '#') && (stop == start || is_space(stop[-1])))
                break;
        trim(&start, &stop);
        if (start == stop || *start == '[')
            continue;
        for (equals = start; equals < stop && *equals != '='; equals++)
            ;
        key_end = equals;
        value = equals < stop ? equals + 1 : stop;
        trim(&start, &key_end);
        trim(&value, &stop);
        if (word_is(start, key_end, "breaking_limits"))
            *breaking = word_is(value, stop, "on") || word_is(value, stop, "yes");
        else if (word_is(start, key_end, "more_enemies"))
            *asked = blim_key_word(value, stop);
    }
}

static void blim_keys_begin(void)
{
    blim_asked = BLIM_KEY_OFF;
    blim_given = 0;
}

/* 0: not this key; 1: read; -1: a mistake or a value not built (*fault says what; off is used). */
static int blim_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    if (!word_is(start, key_end, "more_enemies"))
        return 0;
    blim_given = 1;
    blim_asked = blim_key_word(value, stop);
    if (blim_asked == BLIM_KEY_BAD) {
        blim_asked = BLIM_KEY_OFF;
        *fault = "more_enemies must be off, moved or on: off is used";
        return -1;
    }
    return 1;
}

static const char *blim_key_name(int key)
{
    return key == BLIM_KEY_ON ? "on" : key == BLIM_KEY_MOVED ? "moved" : "off";
}

/* After each reading of the game file, behind flim_keys_settle: taken at the first reading (the move itself is at
   DllMain and at the kernel load); a later change is said, not taken. `master` is breaking_limits. */
static void blim_keys_settle(LONG master)
{
    int wanted = master && (blim_asked == BLIM_KEY_MOVED || blim_asked == BLIM_KEY_ON) ? blim_asked : BLIM_KEY_OFF;

    if (InterlockedExchange(&blim_settled, 1)) {
        if (wanted != blim_taken)
            log_line("breaking limits: the game file now asks for more_enemies %s; it is %s for this run (taken at start-up): restart the game for the change",
                     blim_key_name(wanted), blim_state == BLIM_STATE_ON ? (blim_raised ? "on" : "moved") : blim_state == BLIM_STATE_HALF ? "half moved" : "off");
        return;
    }
    blim_taken = wanted;
    if (!blim_given)
        return;
    if (!master)
        log_line("breaking limits: off (breaking_limits is not on): more_enemies is not taken; battles keep the game's tables");
    else if (!wanted)
        log_line("breaking limits: on; more_enemies off: battles keep the game's tables");
}

/* ---- the DLL's routines (called by the game's code: cdecl, as the routines they replace) ---- */
static void blim_watch_ring(void);              /* (part B) the lines: below */
static void blim_watch_record(void);
static void blim_watch_battle_start(void);
static void blim_watch_start(void);

static BYTE *__cdecl blim_ring_next(BYTE *result)
{
    blim_watch_ring();
    return blim_ring_next_on((BYTE *)blim_plan_now.new_base[BLIM_G_DMG], (DWORD *)BLIM_RING_INDEX, result);
}

static void __cdecl blim_list_reset(void)
{
    blim_watch_record();        /* (the count of the record before, still there) */
    blim_list_reset_on((BYTE *)blim_plan_now.new_base[BLIM_G_PRL_B70], (BYTE *)blim_plan_now.new_base[BLIM_G_PRL_E68],
                       BLIM_LIST_ENTRIES);
}

/* ---- (stage 2) `on`: the battle's enemy rows, the AI's "all", the spoils ---- */
#define BLIM_SPOILS_LIST        0x0099e2f0u     /* 4 x { item ID, count, taken } (words): the battle's drops (spellext.c ADDR_SPOILS) */
#define BLIM_SPOILS_COUNT       0x009ae12cu     /* dword: its entries in use (0 at 00430dfc, +1 at 00431658) */
#define BLIM_EXTRA_DROPS        16              /* different drops kept past the list's 4, in one battle */
#define BLIM_EXTRA_LINES        64              /* lines a run about them */
static int blim_rows_now = BLIM_ENEMIES_GAME;   /* the enemy rows of the battle loaded last (6 unless a DLL scene's rows 7-11) */
static int blim_dyn32_dead;                     /* the code at 005d87a6 was not as this DLL left it: no more writes there */
static DWORD blim_roll_next;                    /* the drop roll's own target (005c7cae), from the row's bytes */
static DWORD blim_fade_next;                    /* (fix) the fade gate's own target (0042c31c), from the row's bytes */
static DWORD blim_dir_next;                     /* (stage 4) the game's direction search 006e5e3b, from the row's call */
static int blim_dir_shadow = 1;                 /* (stage 4) 0 when its body differs from the exe's: the copy alone */
static DWORD blim_sense_next;                   /* (stage 4) the game's handler 0x16, 005ca093, from the row */
static DWORD blim_death_next;                   /* (stage 4) the 10-list add 005becf1 (FFNx's jump at 60 fps), from the row's call */
static struct blim_extra_drop blim_extra[BLIM_EXTRA_DROPS];
static int blim_extras, blim_extras_dropped, blim_extra_lines;
static void __cdecl blim_fade_gate(DWORD actor);        /* (fix) the lines' section, below */
static DWORD __cdecl blim_dir_search(DWORD cur, DWORD mode, DWORD dir);    /* (stage 4) the stage-4 section, below */
static void __cdecl blim_sense(void);
static void blim_death_stub(void);
static BYTE blim_s5_space[BLIM_S5_SPACE_BYTES] __attribute__((aligned(16)));    /* (stage 5a; 5b after 5a's, 5c after 5b's, 5d after 5c's, 5e after 5d's) the arrays it moves: zero at load, as the game's (.bss) */
static int blim_guard_live;                     /* (stage 5a) the guard's code reads are as the exe has them (kernel moment) */
static int blim_guard_prereqs(void);            /* (stage 5a) the guard's section, below */

/* ---- (more types, stage 1: tools/work/more_types/PLAN.md 4, PLAN_CHECK M1 and minors 1, 3, 6, 7) the type tables moved ----
   With `moved` and `on`, at the kernel moment and all or nothing with the rest, the game's eight per-type tables go to this
   DLL's blim_mt_space (laid out by the GENERATED more_types_sites.inc: the scene's enemy IDs 16 words, the type records 12 x
   0xb8, the type counts 16 bytes, the attacks' records / IDs / names 128 each, the model table 16 entries, the model IDs by
   slot 16), their 91 address operands repointed, the frog's slot 6 -> 14 at its 6 places and the battle-end free loop 7 -> 16.
   Nothing is raised: the game still takes 3 types and 32 attacks. Gameplay Tweaks 1.78's own reads of the type records and
   of the formation's rows (its stat scaler and its Show Steal and Morph code) are repointed with them, their bytes checked
   first; GT code there that this DLL does not know refuses the move. The tables are reset at each battle's start (IDs ffff,
   records, counts and attacks 0, attacks 32-127 ff, model IDs -1) and the IDs 3-15 and attacks 32-127 again at each load. */
#include "more_types_sites.inc"
#define BLIM_MT_ATTACKS_GAME    32              /* the attacks the game's loader copies (and a DLL scene's image holds) */
#define BLIM_MT_CANARY_LINES    32
/* 0x400: Gameplay Tweaks' scaler steps over an empty type with a 16-bit add (0091718b), from +0x1a0 to +0x3c8 at most: its low
   word cannot carry then (Windows moves a DLL by 64 KB). The build script checks the address. */
static BYTE blim_mt_space[BLIM_MT_SPACE_BYTES] __attribute__((aligned(0x400)));     /* the moved tables: zero at load (.bss) */
static struct blim_row blim_mt_rows[BLIM_MT_ROW_COUNT];        /* more_types_sites.inc's rows, their offsets made addresses */
static struct blim_row blim_mt_gt_rows[BLIM_MT_GT_COUNT];      /* GT 1.78's reads recognised now, as rows (IMM32, the operand) */
static int blim_mt_gt_n;                                        /* ... how many */
/* (fix, REVIEW_s1 M1) Gameplay Tweaks 1.78's "In-Battle PHS" writes the frog's model slot as the number 6: after a swap, for
   each party member k (0-2) with Frog status, `mov dword [small state + k*0x74 + 0x32], 6` at 009a7dd5 / 009a7df3 / 009a7e11
   (READ FROM CODE: its run 009a7a00 of BattlePHS/hext/BattlePHS.txt). Stage 0's rows repoint those instructions' disp32
   (blim_gt_phs_rows, +2..+5); these rows are the imm32's low byte (+6), disjoint from them, as 005bd650 is: 6 -> 14 with the
   type tables, when that GT code was adapted (blim_gt_phs), checked and written all or nothing with the rows above. */
#define BLIM_MT_PHS_ROWS        3
static const struct blim_row blim_mt_phs_rows[BLIM_MT_PHS_ROWS] = {
    { 0x009a7ddbu, 6, BLIM_MT_FROG_SLOT, BLIM_MT_FROG_SLOT, 1, 0, 1, BLIM_K_IMM8, BLIM_G_MTYPES, BLIM_M_MOVED | BLIM_M_ON, 8, 0, { 0x06 } },
    { 0x009a7df9u, 6, BLIM_MT_FROG_SLOT, BLIM_MT_FROG_SLOT, 1, 0, 1, BLIM_K_IMM8, BLIM_G_MTYPES, BLIM_M_MOVED | BLIM_M_ON, 8, 0, { 0x06 } },
    { 0x009a7e17u, 6, BLIM_MT_FROG_SLOT, BLIM_MT_FROG_SLOT, 1, 0, 1, BLIM_K_IMM8, BLIM_G_MTYPES, BLIM_M_MOVED | BLIM_M_ON, 8, 0, { 0x06 } },
};
static int blim_mt_live;                                        /* the tables are moved (both halves in) */
#define BLIM_MT_CANARY_BYTES    0x0a20u
static BYTE blim_mt_canary_base[BLIM_MT_CANARY_BYTES];          /* the old places' baseline (the canary spans, one after another) */
static BYTE blim_mt_canary_said[BLIM_MT_TABLE_COUNT];
static int blim_mt_canary_lines, blim_mt_canary_on;

/* The moved table `t` (MT_T1 ..), in this DLL's space. */
static BYTE *blim_mt_table(int t)
{
    return blim_mt_space + blim_mt_tables[t].new_off;
}

/* spellext.c's MT_OLD_* are the generated tables' bases, and nothing is moved yet (else a build mistake: nothing moves). */
static int blim_mt_bases_agree(void)
{
    int t;

    for (t = 0; t < BLIM_MT_TABLE_COUNT; t++)
        if (mt_old[t] != blim_mt_tables[t].base || mt_base[t] != mt_old[t])
            return 0;
    return MT_TABLES == BLIM_MT_TABLE_COUNT && mt_model_slots == MT_MODEL_SLOTS_GAME;
}

/* The rows with their values made: an offset into the space (BLIM_F_MT_REL) becomes its address in `space`. */
static void blim_mt_prepare(DWORD space)
{
    int i;

    for (i = 0; i < BLIM_MT_ROW_COUNT; i++) {
        blim_mt_rows[i] = blim_mt_rows_stock[i];
        if (blim_mt_rows[i].flags & BLIM_F_MT_REL) {
            blim_mt_rows[i].moved += space;
            blim_mt_rows[i].raised += space;
        }
    }
}

/* Is GT's read `g` in memory as the generator read it from GT 1.78's hext: its opcode bytes, then the old address? */
static int blim_mt_gt_bytes(BYTE *image, DWORD image_size, const struct blim_mt_gt *g)
{
    const BYTE *p = blim_place(image, FLIM_IMAGE, image_size, g->at, g->prefix_length + 4u);
    int k;

    if (!p)
        return 0;
    for (k = 0; k < g->prefix_length; k++)
        if (p[k] != g->prefix[k])
            return 0;
    return blim_read(p + g->prefix_length, 4) == g->holds;
}

/* GT 1.78's reads of the moved tables (PLAN_CHECK M1, minor 7), cave by cave: a cave none of whose GT folders is on (omc's
   tiers) is left alone; else, with gameplay_tweaks_compat = yes, the first folder recognised whole (KNOWN) whose every read in
   that cave is in memory as GT writes it is taken, and its reads become rows (IMM32 at the instruction, the operand the field,
   checked and written with the others). A cave on with no such folder, or with gameplay_tweaks_compat = no, refuses the move:
   -1, *why and *bad (the first read of that cave whose folder is on) say it. Else the rows made (blim_mt_gt_rows). E1 is stage
   0's moved table (the plan's base). */
static int blim_mt_gt_plan(BYTE *image, DWORD image_size, DWORD space, const char **why, int *bad)
{
    int c, i, k, n = 0;

    for (c = 0; c < BLIM_MT_GT_CAVES; c++) {
        int chosen = -1, any = -1;

        for (i = 0; i < BLIM_MT_GT_COUNT; i++) {
            const struct blim_mt_gt *g = &blim_mt_gt[i];
            int all = 1;

            if (g->cave != c || !omc_detected || omc_tier[g->folder] == OMC_NONE)
                continue;
            if (any < 0)
                any = i;
            if (chosen >= 0 || omc_tier[g->folder] != OMC_KNOWN)
                continue;
            for (k = 0; k < BLIM_MT_GT_COUNT; k++)
                if (blim_mt_gt[k].cave == c && blim_mt_gt[k].folder == g->folder && !blim_mt_gt_bytes(image, image_size, &blim_mt_gt[k]))
                    all = 0;
            if (all)
                chosen = g->folder;
        }
        if (any < 0)
            continue;
        if (!omc_compat || chosen < 0) {
            *why = !omc_compat ? "gameplay_tweaks_compat = no: this DLL does not adapt its code" :
                                 "its code there is not as this DLL knows it (another version of GT, or another mod's bytes)";
            *bad = any;
            return -1;
        }
        for (i = 0; i < BLIM_MT_GT_COUNT; i++) {
            const struct blim_mt_gt *g = &blim_mt_gt[i];
            struct blim_row *r = &blim_mt_gt_rows[n];
            DWORD value;

            if (g->cave != c || g->folder != chosen)
                continue;
            if (g->table == BLIM_MT_GT_E1)
                value = blim_plan_now.new_base[BLIM_G_E1_FORM] + (g->holds - blim_groups[BLIM_G_E1_FORM].old_base);
            else
                value = space + blim_mt_tables[g->table].new_off + (g->holds - blim_mt_tables[g->table].base);
            r->at = g->at;
            r->stock = g->holds;
            r->moved = r->raised = value;
            r->length = (BYTE)(g->prefix_length + 4);
            r->off = g->prefix_length;
            r->width = 4;
            r->kind = BLIM_K_IMM32;
            r->group = BLIM_G_MTYPES;
            r->modes = BLIM_M_MOVED | BLIM_M_ON;
            r->stage = 8;
            r->flags = 0;
            for (k = 0; k < 12; k++)
                r->code[k] = k < g->prefix_length ? g->prefix[k] : k < g->prefix_length + 4 ? (BYTE)(g->holds >> 8 * (k - g->prefix_length)) : 0;
            n++;
        }
    }
    return n;
}

/* At the kernel moment, before the rows: each moved table from the game's (no battle has run: all zero but the frog's
   slot), the model table's slots 0-5 and the frog's 6 -> 14, the model IDs -1 but slots 3-5 (the game's three). */
static void blim_mt_fill(void)
{
    int t, k;
    DWORD *slots = (DWORD *)blim_mt_table(MT_T7), *ids = (DWORD *)blim_mt_table(MT_T8);
    const DWORD *old_slots = (const DWORD *)blim_mt_tables[MT_T7].base, *old_ids = (const DWORD *)blim_mt_tables[MT_T8].canary_lo;

    for (t = 0; t < BLIM_MT_TABLE_COUNT; t++)
        if (t != MT_T7 && t != MT_T8)
            copy_bytes(blim_mt_table(t), (const BYTE *)blim_mt_tables[t].base, (int)blim_mt_tables[t].span);
    for (k = 0; k < BLIM_MT_MODEL_SLOTS; k++)
        slots[k] = k < MT_MODEL_SLOTS_GAME - 1 ? old_slots[k] : k == BLIM_MT_FROG_SLOT ? old_slots[MT_MODEL_SLOTS_GAME - 1] : 0;
    for (k = 0; k < BLIM_MT_MODEL_SLOTS; k++)
        ids[k] = k >= 3 && k < 6 ? old_ids[k - 3] : 0xffffffffu;
}

/* The attacks past the game's 32 (32-127): every byte ff, so the searches' "not found" (index 0x20) reads an empty record,
   an ID ffff and an empty name (the game read the next table there). */
static void blim_mt_attacks_tail(void)
{
    int t;

    for (t = MT_T4; t <= MT_T6; t++) {
        DWORD k, e = blim_mt_tables[t].element;

        for (k = BLIM_MT_ATTACKS_GAME * e; k < blim_mt_tables[t].new_bytes; k++)
            blim_mt_table(t)[k] = 0xff;
    }
}

/* blim_battle_init_clear (the game has just zeroed the old places, 0041ccbd and 0041cd1e): IDs ffff, the records, counts and
   attacks 0, attacks 32-127 ff, model IDs -1. The model table is the game's to keep (its free loop, 00428f59, empties it). */
static void blim_mt_reset_battle(void)
{
    int t;
    DWORD k;

    if (!blim_mt_live)
        return;
    for (t = MT_T1; t <= MT_T6; t++)
        for (k = 0; k < blim_mt_tables[t].new_bytes; k++)
            blim_mt_table(t)[k] = t == MT_T1 ? 0xff : 0;
    blim_mt_attacks_tail();
    for (k = 0; k < blim_mt_tables[MT_T8].new_bytes; k++)
        blim_mt_table(MT_T8)[k] = 0xff;
}

/* ---- (more types, stage 2a: PLAN 3.3 "raised only under on", 3.4) up to 11 enemy types and 127 attacks a battle ----
   Under `on` blim_mt_on_rows (more_types_sites.inc) raise the type bounds to 11 and the attack bounds to 0x7f, and chain the
   model load's phase 3 (0042a313) to blim_mt_load_phase. A DLL scene's battle hands its types 4-11, attacks 33-127 and (when
   it has more than 3 types or more than 4,090 bytes of it) its AI to the moved tables and to this DLL's battle AI block
   (battle_limits_scene_types / _attacks / _ai, from enemies_overwrite); every load (a `next` too) puts them back first. */
#define BLIM_MT_TYPE_COUNT_AT   0x00bf2040u     /* byte: the enemy types the formation's rows use (0042a869 / 0042ab4a) */
#define BLIM_MT_LOAD_PHASE_AT   0x00bf2dec      /* byte: the model load's phase (0042a2cf / 2fb / 327: 1, 2, 3); the set-up waits
                                                   (00429c2e, 00429f7e) until it equals the count above */
#define BLIM_MT_PHASE_THREE     0x0042a31au     /* the load's phase 3 (push 2; call 0042c1e6; 00bf2dec = 3): cdecl, no argument */
#define BLIM_MT_PHASE_LINES     40              /* "load phase" lines a run */
#define BLIM_AI_BLOCK_MOST      0xffff          /* a battle's enemy AI in this DLL's block: 16-bit offsets (ai_block_check's bound) */
static DWORD blim_mt_phase_three = BLIM_MT_PHASE_THREE;    /* (the native tests put a stub here) */
static DWORD blim_battles;                                  /* (a tentative definition: the canary's count, defined below) */
static int blim_mt_phase_lines;
#define BLIM_MT_AI_SCENE        0x009a9cfcu     /* the scene's enemy-AI area (BLIM_AI_ENEMY_BLOCK below, 005c872a) */
static DWORD blim_ai_enemy_block = BLIM_MT_AI_SCENE;        /* the enemy AI block blim_ai_find passes: the scene's, or blim_battle_ai */
static BYTE blim_battle_ai[BLIM_AI_BLOCK_MOST + 1] __attribute__((aligned(4)));     /* a DLL battle's enemy AI, a copy */
static DWORD blim_battle_ai_bytes;

/* 0042a313's call (phase 2 -> 3), chained under `on`: the game's phase 3 first, then the phase byte = the types-used count when
   that is past 3 (the chain stops at 3: with 4-11 types the set-up would wait for ever). Nothing else reads the phase byte
   (PLAN_CHECK 2: its 9 references); the party's load writes 3 afterwards, as before (0042a537 / 0042a5a9 / 0042a5c7). */
static void __cdecl blim_mt_load_phase(void)
{
    int types;

    ((void (__cdecl *)(void))blim_mt_phase_three)();
    types = *(const signed char *)BLIM_MT_TYPE_COUNT_AT;
    if (types > BLIM_MT_TYPES_GAME && types <= BLIM_MT_TYPES_ON)
        *(signed char *)BLIM_MT_LOAD_PHASE_AT = (signed char)types;
    if (blim_mt_phase_lines < BLIM_MT_PHASE_LINES) {
        blim_mt_phase_lines++;
        log_line("more types: load phase %d of %d (battle %lu: the enemy models of %d types loaded%s)%s",
                 *(const signed char *)BLIM_MT_LOAD_PHASE_AT, types, (DWORD)blim_battles, types,
                 types > BLIM_MT_TYPES_GAME ? "; the phase byte set to the count, the set-up goes on" : "",
                 blim_mt_phase_lines == BLIM_MT_PHASE_LINES ? " (the run's last such line)" : "");
    }
}

/* enemies_overwrite: a DLL scene's types 4-11 (`count` of them: their model IDs and 0xb8 records) after the image's three.
   Nothing unless `on` applied (the scene reader refuses 4+ types without it). */
static void battle_limits_scene_types(const WORD *ids, const BYTE (*records)[0xb8], int count)
{
    WORD *t1;
    int k;

    if (!blim_raised || !blim_mt_live)
        return;
    t1 = (WORD *)blim_mt_table(MT_T1);
    if (count > BLIM_MT_TYPES_ON - BLIM_MT_TYPES_GAME)
        count = BLIM_MT_TYPES_ON - BLIM_MT_TYPES_GAME;
    for (k = 0; k < count; k++) {
        t1[BLIM_MT_TYPES_GAME + k] = ids[k];
        copy_bytes(blim_mt_table(MT_T2) + (DWORD)(BLIM_MT_TYPES_GAME + k) * 0xb8u, records[k], 0xb8);
    }
}

/* enemies_overwrite: a DLL scene's attacks past the image's 32 (`count`: entries 32 .. 31 + count, at most 126; 127 stays the
   ff "not found"). Nothing unless `on` applied. */
static void battle_limits_scene_attacks(const BYTE (*records)[0x1c], const WORD *ids, const BYTE (*names)[0x20], int count)
{
    int k;

    if (!blim_raised || !blim_mt_live)
        return;
    if (count > BLIM_MT_ATTACKS_ON - BLIM_MT_ATTACKS_GAME)
        count = BLIM_MT_ATTACKS_ON - BLIM_MT_ATTACKS_GAME;
    for (k = 0; k < count; k++) {
        copy_bytes(blim_mt_table(MT_T4) + (DWORD)(BLIM_MT_ATTACKS_GAME + k) * 0x1cu, records[k], 0x1c);
        ((WORD *)blim_mt_table(MT_T5))[BLIM_MT_ATTACKS_GAME + k] = ids[k];
        copy_bytes(blim_mt_table(MT_T6) + (DWORD)(BLIM_MT_ATTACKS_GAME + k) * 0x20u, names[k], 0x20);
    }
}

/* enemies_overwrite: a DLL scene's enemy AI in this DLL's block (a copy: a later build never changes a running battle's), its
   types' entries as the scene's area has them (one u16 offset per type, then each entry); the AI runner's copy (`on`) takes it
   from blim_ai_find. `block` NULL: the scene's own area (009a9cfc), as the game. Returns whether the DLL's block is used. */
static int battle_limits_scene_ai(const BYTE *block, DWORD bytes)
{
    blim_ai_enemy_block = BLIM_MT_AI_SCENE;
    blim_battle_ai_bytes = 0;
    if (!block || !bytes || bytes > BLIM_AI_BLOCK_MOST || !blim_raised)
        return 0;
    copy_bytes(blim_battle_ai, block, (int)bytes);
    blim_battle_ai_bytes = bytes;
    blim_ai_enemy_block = (DWORD)blim_battle_ai;
    return 1;
}

/* A load begins (load_scene_hook, a `next`'s included): IDs 3-15 ffff (the loader writes 0-3), attacks 32-127 ff; (stage 2a)
   the type records 3-10 zero (a game battle after a DLL battle sees none of its types), the AI from the scene's own area. */
static void blim_mt_reset_load(void)
{
    DWORD k;

    blim_ai_enemy_block = BLIM_MT_AI_SCENE;         /* (stage 2a) */
    blim_battle_ai_bytes = 0;
    if (!blim_mt_live)
        return;
    for (k = 3 * 2; k < blim_mt_tables[MT_T1].new_bytes; k++)
        blim_mt_table(MT_T1)[k] = 0xff;
    for (k = BLIM_MT_TYPES_GAME * 0xb8u; k < BLIM_MT_TYPES_ON * 0xb8u; k++)     /* (stage 2a) records 3-10; 11, the sink, stays 0 */
        blim_mt_table(MT_T2)[k] = 0;
    blim_mt_attacks_tail();
}

/* The new row of stage2_sites.inc of a kind (DYN32, CALL), or NULL. */
static const struct blim_row *blim_s2_row(int kind)
{
    int i;

    for (i = 0; i < BLIM_S2_ROW_COUNT; i++)
        if (blim_s2_rows[i].kind == kind)
            return &blim_s2_rows[i];
    return NULL;
}

/* (fix) The new CALL row of stage2_sites.inc that names a routine (BLIM_R_SPOILS_ROLL, BLIM_R_FADE_GATE), or NULL. */
static const struct blim_row *blim_s2_call(DWORD routine)
{
    int i;

    for (i = 0; i < BLIM_S2_ROW_COUNT; i++)
        if (blim_s2_rows[i].kind == BLIM_K_CALL && blim_s2_rows[i].raised == routine)
            return &blim_s2_rows[i];
    return NULL;
}

/* The AI's `count` mask (005d87a6, `and edx,imm32`): written only when it changes, only under `on`, and only while
   the instruction is as this DLL left it (its opcode bytes and the value it wrote last); else never again, one line. */
static void blim_dyn32_put(DWORD value, const char *why)
{
    const struct blim_row *row = blim_s2_row(BLIM_K_DYN32);
    BYTE *p;
    DWORD old;

    if (!blim_raised || blim_dyn32_dead || !row || value == blim_plan_now.dyn32)
        return;
    p = (BYTE *)row->at;
    if (p[0] != row->code[0] || p[1] != row->code[1] || blim_field(p, row) != blim_plan_now.dyn32 || (value & ~BLIM_S4_AICOUNT_MOST)) {
        blim_dyn32_dead = 1;
        log_line("more enemies: the AI's count mask at %08lx is not as this DLL left it (%02x %02x, %08lx; another patch?), or %08lx is past %08lx: not written again; `count` keeps dropping actors 10-14 (%s)",
                 row->at, p[0], p[1], blim_field(p, row), value, (DWORD)BLIM_S4_AICOUNT_MOST, why);
        return;
    }
    if (!VirtualProtect(p, row->length, PAGE_EXECUTE_READWRITE, &old)) {
        blim_dyn32_dead = 1;
        log_line("more enemies: the AI's count mask at %08lx could not be made writable (error %lu): not written (%s)", row->at, GetLastError(), why);
        return;
    }
    blim_put(p, row, value);
    VirtualProtect(p, row->length, old, &old);
    FlushInstructionCache(GetCurrentProcess(), p, row->length);
    blim_plan_now.dyn32 = value;
}

/* E1's rows 6-10 (the DLL's table, BAT(E1) + 0x60): `extra_count` rows of `extra`, then 0xff; the AI's "all" for the
   rows the battle has. Nothing unless `on` applied. */
static void blim_rows_put(const BYTE (*extra)[BLIM_E1_ROW], int extra_count, const char *why)
{
    if (!blim_raised)
        return;
    if (extra_count < 0)
        extra_count = 0;
    if (extra_count > BLIM_ON_ENEMIES_MOST - BLIM_ENEMIES_GAME)
        extra_count = BLIM_ON_ENEMIES_MOST - BLIM_ENEMIES_GAME;
    blim_e1_tail((BYTE *)bat_base[BAT_E1], extra, extra_count);
    blim_rows_now = BLIM_ENEMIES_GAME + extra_count;
    blim_dyn32_put(blim_ai_all(blim_rows_now), why);
}

/* load_scene_hook, at a new load (the loader's state 0): rows 6-10 0xff and the AI's "all" 0x3ff, so a game battle
   after a DLL battle of 7-11 (a `next`, or the next encounter) sees no row the game's loader did not write (its `push 0x60`
   writes rows 0-5 only). enemies_overwrite then gives a DLL scene's rows 7-11 (battle_limits_scene_rows). */
static void battle_limits_scene_load_begin(void)
{
    blim_rows_put(NULL, 0, "a new battle loads");
    blim_mt_reset_load();       /* (more types, stage 1) under `moved` and `on`: the IDs 3-15, the attacks 32-127 */
}

/* enemies_overwrite: a DLL scene's formation, its rows past the six (0-5 of them; 16 bytes each, as the image's). */
static void battle_limits_scene_rows(const BYTE (*extra)[BLIM_E1_ROW], int count)
{
    blim_rows_put(extra, count, "a DLL scene's rows");
}

/* The most enemy rows a DLL scene may have now: 11 under `on` (applied), else 6 (the scene reader refuses more). */
static int battle_limits_rows_most(void)
{
    return blim_raised ? BLIM_ON_ENEMIES_MOST : BLIM_ENEMIES_GAME;
}

/* The last enemy actor of the battle now: 9, or 3 + its rows under `on` (test_party_damage reaches them all). */
static int battle_limits_last_enemy(void)
{
    return blim_raised && blim_rows_now > BLIM_ENEMIES_GAME ? 3 + blim_rows_now : 9;
}

/* The actor loops' bound now: 15 under `on` (the game's raised loops), else 10. */
static int blim_actors_now(void)
{
    return blim_raised ? BLIM_ACTORS_ON : BLIM_ACTORS_GAME;
}

/* ---- (stage 6) SpellExt's own features to 15 actors: the bounds they take ----
   Two rules. A LOOP over the actors, an actor MASK and the action's buffer limits follow the battle: `end` is 10 under
   `off`, under `moved` and under `on` with 6 or fewer enemy rows (exactly stage 4's and 5e's), 4 + rows (11-15) under `on`
   with 7-11 rows. A check that GUARDS AN INDEX or a pointer (a DLL array, a game table moved by `on`) takes the capacity,
   blim_actors_now(): it never follows the rows, which fall back to 6 when any load begins, a `next`'s included, while the
   last formation's actors may still be drawn (stage 6 plan check M2). spellext.c's arrays are BATTLE_ACTORS (15) long. */
#define BLIM_S6_ACCESSORS       1       /* (stage 6) the accessors below exist (the tests build older sources too) */
#define BLIM_RECORD_MOST_GAME   0x4e    /* the per-record list the game holds (00c05e68: 78) */
#define BLIM_RECORD_MOST_BIG    0xff    /* ... the DLL's (BLIM_LIST_ENTRIES 256), as far as a byte counts (00bfd088) */
#define BLIM_RESULTS_MOST_GAME  0x80    /* the result count's stop (00436cd0 `cmp 0x80`): entry 0x80 taken again */
#define BLIM_RESULTS_MOST_BIG   0xff    /* ... raised by stage 0's row under `moved` and `on` */
#define BLIM_DISPLAY_MOST_GAME  0x40    /* the display records' stop (00436c96 `cmp 0x40`) */
#define BLIM_DISPLAY_MOST_BIG   0x7f    /* ... raised by stage 0's row under `moved` and `on` */

/* The actors' loop bound now: 10, or 4 + the rows under `on` with 7-11 rows (11-15). */
static int battle_limits_actor_end(void)
{
    return battle_limits_last_enemy() + 1;
}

/* An index guard's bound: the capacity, 15 under `on` (the moved tables and this DLL's arrays), else 10. */
static int battle_limits_actor_cap(void)
{
    return blim_actors_now();
}

/* Whether this battle has actors past 9 (`on`, 7-11 rows). */
static int battle_limits_big(void)
{
    return battle_limits_actor_end() > BLIM_ACTORS_GAME;
}

/* Actors 0 .. end - 1 as a mask: 0x3ff, or up to 0x7fff. */
static unsigned battle_limits_actor_mask(void)
{
    return (1u << battle_limits_actor_end()) - 1u;
}

/* Enemies 4 .. end - 1 as a mask: 0x3f0, or up to 0x7ff0. */
static unsigned battle_limits_enemy_mask(void)
{
    return battle_limits_actor_mask() & ~0x0fu;
}

/* The results of one display record that a feature follows (the per-record list): 0x4e, or 0xff in a big battle. */
static int battle_limits_record_most(void)
{
    return battle_limits_big() ? BLIM_RECORD_MOST_BIG : BLIM_RECORD_MOST_GAME;
}

/* The action's result count's stop (009aeaa0): 0x80, or 0xff in a big battle. */
static int battle_limits_results_most(void)
{
    return battle_limits_big() ? BLIM_RESULTS_MOST_BIG : BLIM_RESULTS_MOST_GAME;
}

/* The result entries a result's number may name (009acb98, 0x0c each): 0x80, or 256 (the moved table) in a big battle. */
static int battle_limits_results_entries(void)
{
    return battle_limits_big() ? BLIM_RESULTS_MOST_BIG + 1 : BLIM_RESULTS_MOST_GAME;
}

/* The action's display records' stop (009aea9c): 0x40, or 0x7f in a big battle. */
static int battle_limits_display_most(void)
{
    return battle_limits_big() ? BLIM_DISPLAY_MOST_BIG : BLIM_DISPLAY_MOST_GAME;
}

/* (stage 6, 6b) The display-event ring's pending events now ((write - read) & 0xf; 16 reads as 0): native_hits' pacing.
   The ring's addresses are the stage-5a guard's (BLIM_RING_WRITE / _READ, below); read only. */
#define BLIM_S6_RING_WRITE      0x00c065a8u     /* = BLIM_RING_WRITE (005bfaa4) */
#define BLIM_S6_RING_READ       0x00c065acu     /* = BLIM_RING_READ (005bfae5) */
static __attribute__((unused)) int battle_limits_ring_pending(void)
{
    return blim_ring_pending(*(const DWORD *)BLIM_S6_RING_WRITE, *(const DWORD *)BLIM_S6_RING_READ);
}

/* BLIM_R_SPOILS_ROLL (CALL at 004315ab, FUN_00430dd0 state 5): the game's roll FUN_005c7cae(record, 0, 0, 0x100) first;
   a new ID while the list's 4 entries are used is kept for the inventory and the game is told "no drop" (0xffff), so
   it never writes a 5th entry over 0099e308. cdecl, as the call it replaces (004315b0 `add esp,0x10`); only ax is read
   (004315b3). */
static DWORD __cdecl blim_spoils_roll(DWORD record, DWORD a, DWORD b, DWORD c)
{
    DWORD roll = ((DWORD (__cdecl *)(DWORD, DWORD, DWORD, DWORD))blim_roll_next)(record, a, b, c);
    int dropped = blim_extras_dropped, kept = blim_extras;
    DWORD give = blim_spoils_take((const WORD *)BLIM_SPOILS_LIST, *(const DWORD *)BLIM_SPOILS_COUNT, roll, blim_extra,
                                  &blim_extras, BLIM_EXTRA_DROPS, &blim_extras_dropped);

    if (give != roll && blim_extra_lines < BLIM_EXTRA_LINES) {
        blim_extra_lines++;
        if (blim_extras_dropped != dropped)
            log_line("more enemies: spoils: item %lu is a different drop past the battle's 4 and past %d more kept: NOT given",
                     roll & 0xffff, BLIM_EXTRA_DROPS);
        else
            log_line("more enemies: spoils: item %lu is %s different drop past the battle's 4: it goes to the inventory with the spoils%s",
                     roll & 0xffff, blim_extras != kept ? "a" : "again a", spoils_live ? "" : " (NOT: the spoils hook is not in, so it is not given)");
    }
    return give;
}

/* spoils_hook, after the game's routine gave the listed four: the kept drops given the same way, four at a time, through
   `give` (spoils_hook's own giving, on the list at 0099e2f0 as if they were listed and taken); the list put back. */
static void battle_limits_spoils_extras(void (*give)(WORD *list), WORD *list)
{
    WORD saved[4 * 3];
    int i, k, done = 0;

    if (!blim_extras)
        return;
    for (k = 0; k < 4 * 3; k++)
        saved[k] = list[k];
    while (done < blim_extras) {
        for (i = 0; i < 4; i++) {
            int x = done + i;

            list[i * 3] = x < blim_extras ? blim_extra[x].id : 0xffff;
            list[i * 3 + 1] = x < blim_extras ? blim_extra[x].count : 0;
            list[i * 3 + 2] = x < blim_extras;
        }
        give(list);
        done += 4;
    }
    for (k = 0; k < 4 * 3; k++)
        list[k] = saved[k];
    log_line("more enemies: spoils: %d different drop(s) past the battle's 4 given with the spoils", blim_extras);
    blim_extras = 0;
}

/* ---- (stage 3) `on`: the AI 16 wide (ai_copy.inc; tools/work/more_enemies/stage3/STAGE3_PLAN.md) ----
   The game's interpreter 005d7fe4, runner 005c86e0 and handler 0x11 (table entry 008fee8c) go to the DLL's copies,
   which visit the actors of the battle's "all" (blim_ai_all: 0x3ff with 6 enemies or fewer, where the copies are the
   game's code step for step). The workspace stays the game's action block (*0099ce0c); vector entries 10-15 live in
   blim_ai_ext, zeroed at each battle's start. The copies call the game's routines at their addresses, and three calls
   through the CURRENT target of the game's call instruction, decoded at each use (an e8 is required, else that call is
   skipped with one line; the kernel moment refuses `on` without the three): 005c8786 (the party's lookup; SpellExt's
   party_ai_section_hook once installed), 005d8685 (opcode 75's link; SpellExt's ai_link_hook), 005d8b63 (opcode 93's
   say; FFNx's voice function). FFNx reads the call at 005c89d1 (the formation AI's, which finds 005d7fe4, now the
   jump to the copy) and the one at 005d8b63: neither is written here. SpellExt's hook at 005d9775 stays live: the copy
   calls 005d975b. The ENTRY rows keep moved's table rows inside the old bodies (dead code once the jumps are in). */
#include "ai_copy.inc"
#include "dir_copy.inc"     /* (stage 4) DIR COPY PURE: the direction search, 16 wide */
#include "sense_copy.inc"   /* (stage 4) SENSE COPY PURE: handler 0x16, 16 wide */
#define BLIM_AI_ACTION_PTR      0x0099ce0cu     /* the action block's pointer (written once, at 00401028: 0099e308) */
#define BLIM_AI_NOW_ACTION      0x00c3f330u     /* the interpreter's workspace pointer (005d8003) */
#define BLIM_AI_NOW_SCRIPT      0x00c3f334u     /* the interpreter's script (005d7ff8; spellext.c's crash lines read it) */
#define BLIM_AI_CTX             0x009ab0a0u     /* the global block (0x3c), then the actor records (0x68; 10-15 grown in place under `on`) */
#define BLIM_AI_SECTIONS        0x009aad14u     /* word: the formation AI's pending sections (005c86fe) */
#define BLIM_AI_REMAP           0x008fee38u     /* 256 bytes: a character's AI index, ff = its own (005c875d) */
#define BLIM_AI_TEXT_ARGS       0x009ab0d4u     /* 0041d20a's second argument (005d8b35) */
#define BLIM_AI_PARTY_BLOCK     0x0099d42cu     /* the kernel's character-AI block (005c8781) */
#define BLIM_AI_ENEMY_BLOCK     0x009a9cfcu     /* the scene's enemy-AI block (005c872a) */
#define BLIM_AI_SITE_FIND       0x005c8786u     /* e8 3c 01 00 00: 005c88c7 in the exe */
#define BLIM_AI_SITE_LINK       0x005d8685u     /* e8 db 04 ff ff: 005c8b65 */
#define BLIM_AI_SITE_SAY        0x005d8b63u     /* e8 34 0b 00 00: 005d969c */
#define BLIM_AI_FN_FIND         0x005c88c7u     /* (block, index, section): a script or 0; called at 005c872f */
#define BLIM_AI_FN_RAND         0x005d191au     /* (): called at 005d874e */
#define BLIM_AI_FN_RANDBIT      0x005d19a4u     /* (mask): one of its bits; called at 005d8729 */
#define BLIM_AI_FN_MPCOST       0x005d975bu     /* (id): its MP cost (a zero-extended word); called at 005d8973 */
#define BLIM_AI_FN_ATTACK       0x005d969cu     /* (actor, command, id); called at 005d8b28 */
#define BLIM_AI_FN_TEXT         0x0041d20au     /* (text, 009ab0d4): the text's number; called at 005d8b49 */
#define BLIM_AI_FN_COPYSTATS    0x005d97d5u     /* (to, from); called at 005d8c5e */
#define BLIM_AI_FN_GLOBALVAR    0x005d9799u     /* (op, index); called at 005d8c95 */
#define BLIM_AI_FN_ELEMTARGET   0x004337f3u     /* (a, b, 0); called at 005d8cc9 */
#define BLIM_AI_FN_GLOBALS      0x005d9550u     /* (actor, arg, 0); called at 005c8801 */
#define BLIM_AI_FN_SIZE_EVENT   0x00436e15u     /* (actor, 4, size, 0x10); called at 005c886e */
#define BLIM_AI_FN_ANIM_EVENT   0x00437185u     /* (actor, old, new, 0); called at 005c88b6 */
#define BLIM_AI_SITES           3
#define BLIM_AI_STEPS_MOST      1000000u        /* a run stopped here, one line (the game would loop for ever) */
#define BLIM_AI_FAULT_KINDS     6
static const DWORD blim_ai_sites[BLIM_AI_SITES] = { BLIM_AI_SITE_FIND, BLIM_AI_SITE_LINK, BLIM_AI_SITE_SAY };
static const char *const blim_ai_site_what[BLIM_AI_SITES] = { "the party's AI lookup", "opcode 75's link", "opcode 93's say" };
static const uint32_t blim_ai_fault_bit[BLIM_AI_FAULT_KINDS] = { AI_F_STACK, AI_F_MEM, AI_F_DIV0, AI_F_UNDEF, AI_F_A0, AI_F_STEPS };
static const char *const blim_ai_fault_what[BLIM_AI_FAULT_KINDS] = {
    "a stack byte outside the action block: the run stopped (the game would read or write past its workspace)",
    "an AI address outside the tables: the run stopped (the game would read or write other memory there)",
    "a division by 0: the run stopped (the game would crash)",
    "a value of size 4-15 read: 0 given, the run went on (the game gives an uninitialised word)",
    "opcode a0 popping a 19th value: the run stopped (the game would write past its frame)",
    "1000000 steps in one run: the run stopped (the game would loop for ever)",
};
static uint32_t blim_ai_ext[AI_EXT_WORDS];      /* vector entries 10-15 of A and B (shared by nested runs, as the block is) */
static int blim_ai_live;                        /* the three rows are in */
static int blim_ai_inside;                      /* the copies running now (the crash lines) */
static BYTE blim_ai_site_said[BLIM_AI_SITES], blim_ai_fault_said[BLIM_AI_FAULT_KINDS];
static DWORD blim_ai_runs, blim_ai_deepest, blim_ai_longest;    /* this battle */

/* The current target of the call at blim_ai_sites[k], or 0 (one line a run) when no e8 is there. */
static DWORD blim_ai_site_target(int k)
{
    const BYTE *p = (const BYTE *)blim_ai_sites[k];

    if (p[0] == 0xe8)
        return blim_ai_sites[k] + 5 + blim_read(p + 1, 4);
    if (!blim_ai_site_said[k]) {
        blim_ai_site_said[k] = 1;
        log_line("more enemies: the AI copy: the call at %08lx (%s) is not a call any more (%02x %02x %02x %02x %02x; another patch?): that call is skipped",
                 blim_ai_sites[k], blim_ai_site_what[k], p[0], p[1], p[2], p[3], p[4]);
    }
    return 0;
}

/* struct ai_env: the game's routines (cdecl, the arguments as the game pushes them). */
static void blim_ai_enter(void *user, uint8_t *action, const uint8_t *script)
{
    (void)user;
    *(const uint8_t **)BLIM_AI_NOW_SCRIPT = script;
    *(uint8_t **)BLIM_AI_NOW_ACTION = action;
}

static uint32_t blim_ai_rand16(void *user)
{
    (void)user;
    return ((DWORD (__cdecl *)(void))BLIM_AI_FN_RAND)();
}

static uint32_t blim_ai_randbit(void *user, uint32_t mask16)
{
    (void)user;
    return ((DWORD (__cdecl *)(DWORD))BLIM_AI_FN_RANDBIT)(mask16);
}

static uint32_t blim_ai_mpcost(void *user, uint32_t id)
{
    (void)user;
    return ((DWORD (__cdecl *)(DWORD))BLIM_AI_FN_MPCOST)(id);
}

static void blim_ai_attack(void *user, int32_t actor, uint32_t command16, uint32_t id16)
{
    (void)user;
    ((void (__cdecl *)(int, DWORD, DWORD))BLIM_AI_FN_ATTACK)(actor, command16, id16);
}

static void blim_ai_say(void *user, int32_t actor16, uint32_t command, uint32_t id16)
{
    DWORD to = blim_ai_site_target(2);

    (void)user;
    if (to)
        ((void (__cdecl *)(int, DWORD, DWORD))to)(actor16, command, id16);
}

static uint32_t blim_ai_text(void *user, const uint8_t *at)
{
    (void)user;
    return ((DWORD (__cdecl *)(const uint8_t *, DWORD))BLIM_AI_FN_TEXT)(at, BLIM_AI_TEXT_ARGS);
}

static void blim_ai_link(void *user, int32_t character, uint32_t value)
{
    DWORD to = blim_ai_site_target(1);

    (void)user;
    if (to)
        ((void (__cdecl *)(int, DWORD))to)(character, value);
}

static void blim_ai_copystats(void *user, int32_t to, int32_t from)
{
    (void)user;
    ((void (__cdecl *)(int, int))BLIM_AI_FN_COPYSTATS)(to, from);
}

static void blim_ai_globalvar(void *user, uint32_t op, uint32_t index)
{
    (void)user;
    ((void (__cdecl *)(DWORD, DWORD))BLIM_AI_FN_GLOBALVAR)(op, index);
}

static void blim_ai_elemtarget(void *user, uint32_t a, uint32_t b)
{
    (void)user;
    ((void (__cdecl *)(DWORD, DWORD, DWORD))BLIM_AI_FN_ELEMTARGET)(a, b, 0);
}

static const uint8_t *blim_ai_find(void *user, int32_t party, int32_t index, int32_t section)
{
    DWORD to = party ? blim_ai_site_target(0) : BLIM_AI_FN_FIND;

    (void)user;
    if (!to)
        return NULL;
    return ((const uint8_t *(__cdecl *)(DWORD, int, int))to)(party ? BLIM_AI_PARTY_BLOCK : blim_ai_enemy_block, index, section);   /* (more types, stage 2a) */
}

static void blim_ai_globals(void *user, int32_t actor, uint32_t arg)
{
    (void)user;
    ((void (__cdecl *)(int, DWORD, DWORD))BLIM_AI_FN_GLOBALS)(actor, arg, 0);
}

static void blim_ai_size_event(void *user, int32_t actor, int32_t size)
{
    (void)user;
    ((void (__cdecl *)(int, int, int, int))BLIM_AI_FN_SIZE_EVENT)(actor, 4, size, 0x10);
}

static void blim_ai_anim_event(void *user, int32_t actor, int32_t old_anim, int32_t new_anim)
{
    (void)user;
    ((void (__cdecl *)(int, int, int, int))BLIM_AI_FN_ANIM_EVENT)(actor, old_anim, new_anim, 0);
}

static const struct ai_env blim_ai_env = {
    .user = NULL, .enter = blim_ai_enter, .rand16 = blim_ai_rand16, .randbit = blim_ai_randbit, .mpcost = blim_ai_mpcost,
    .attack = blim_ai_attack, .say = blim_ai_say, .text = blim_ai_text, .link = blim_ai_link, .copystats = blim_ai_copystats,
    .globalvar = blim_ai_globalvar, .elemtarget = blim_ai_elemtarget, .find = blim_ai_find, .globals = blim_ai_globals,
    .size_event = blim_ai_size_event, .anim_event = blim_ai_anim_event,
};

/* The copies' state on the live tables: the action block, ext, the records (009ab0a0), the DLL's A4 / E1 / A6, the
   remap, the pending sections; `all` for the battle's rows; no script bound (the game's); the step cap. */
static void blim_ai_state(struct ai_state *s)
{
    s->action = *(uint8_t *const *)BLIM_AI_ACTION_PTR;
    s->ext = blim_ai_ext;
    s->ctx = (uint8_t *)BLIM_AI_CTX;
    s->locals = (uint8_t *)bat_base[BAT_A4];
    s->rows = (const uint8_t *)bat_base[BAT_E1];
    s->info = (const uint8_t *)bat_base[BAT_A6];
    s->remap = (const uint8_t *)BLIM_AI_REMAP;
    s->sections = (uint16_t *)BLIM_AI_SECTIONS;
    s->script = NULL;
    s->script_room = 0xffffffffu;
    s->character = -1;
    s->done = 0;
    s->all = (uint16_t)blim_ai_all(blim_rows_now);
    s->wide = 0;
    s->pad = 0;
    s->steps = 0;
    s->step_cap = BLIM_AI_STEPS_MOST;
    s->faults = 0;
    s->a0_count = 0;
}

/* aic_watch: after each step the stack's depth; at each run's end its steps and, once a game session for each kind
   (blim_ai_fault_said is not reset at a battle's start: 6 lines at most), a fault. */
static void blim_ai_watch(const struct ai_state *s, int end)
{
    int32_t sp = (int32_t)aic_get(s, AI_WS_SP);
    int k;

    if (sp < AI_STACK_TOP && sp >= -AI_WS_STACK && (DWORD)(AI_STACK_TOP - sp) > blim_ai_deepest)
        blim_ai_deepest = (DWORD)(AI_STACK_TOP - sp);
    if (!end)
        return;
    blim_ai_runs++;
    if (s->steps > blim_ai_longest)
        blim_ai_longest = s->steps;
    for (k = 0; k < BLIM_AI_FAULT_KINDS; k++)
        if ((s->faults & blim_ai_fault_bit[k]) && !blim_ai_fault_said[k]) {
            blim_ai_fault_said[k] = 1;
            log_line("more enemies: the AI copy: actor %ld's script at %08lx, at %04lx (opcode %02lx): %s; said once a game session for this kind of fault",
                     (long)(int32_t)aic_get(s, AI_WS_ACTOR), (DWORD)s->script, (DWORD)aic_get(s, AI_WS_PC),
                     (DWORD)aic_get(s, AI_WS_OP), blim_ai_fault_what[k]);
        }
}

/* BLIM_R_AI_INTERP (ENTRY 005d7fe4): the game's interpreter (actor, script, character), cdecl, eax not read. */
static void __cdecl blim_ai_interp(int actor, const BYTE *script, int character)
{
    struct ai_state s;

    blim_ai_state(&s);
    blim_ai_inside++;
    dll_ai_run(&s, &blim_ai_env, actor, script, s.script_room, character);
    blim_ai_inside--;
}

/* BLIM_R_AI_RUNNER (ENTRY 005c86e0): the game's runner (actor, section, arg), cdecl, eax not read. */
static void __cdecl blim_ai_runner(int actor, int section, DWORD arg)
{
    struct ai_state s;

    blim_ai_state(&s);
    blim_ai_inside++;
    dll_ai_runner(&s, &blim_ai_env, actor, section, arg);
    blim_ai_inside--;
}

/* BLIM_R_HANDLER_11 (TABLE 008fee8c): the game's handler 0x11, called by 00435d81 with nothing. */
static void __cdecl blim_ai_handler11(void)
{
    struct ai_state s;

    blim_ai_state(&s);
    blim_ai_inside++;
    dll_ai_handler11(&s, &blim_ai_env);
    blim_ai_inside--;
}

/* The kernel moment: the three call sites the copies follow hold a call (e8). 1, or 0 with *bad its address. */
static int blim_ai_sites_ok(DWORD *bad)
{
    int k;

    for (k = 0; k < BLIM_AI_SITES; k++)
        if (*(const BYTE *)blim_ai_sites[k] != 0xe8) {
            *bad = blim_ai_sites[k];
            return 0;
        }
    return 1;
}

/* spellext.c's crash lines: is one of the copies running (or a routine it called)? */
static __attribute__((unused)) int battle_limits_ai_inside(void)
{
    return blim_ai_inside > 0;
}

/* Chained at 0041cd25, the last act of the battle-start clears (0041ccb2): the call it replaces, then each table of
   blim_init_clear that is moved now, zeroed whole (the game's own clears go on over the old places). (Stage 2) Under
   `on`: E1's rows 6-10 0xff after the zeroing (the scene's load comes after this clear: STAGE2_PLAN 3.3), the AI's
   "all" 0x3ff, no drop kept. (Stage 3) The AI copy's vector entries 10-15 zeroed. */
static void __cdecl blim_battle_init_clear(void)
{
    int i;
    DWORD k;

    ((void (__cdecl *)(void))blim_init_next)();
    for (i = 0; i < BLIM_INIT_CLEAR_COUNT; i++) {
        int g = blim_init_clear[i];

        if (!blim_init_clear_takes(g, blim_state == BLIM_STATE_HALF || blim_state == BLIM_STATE_ON, blim_state == BLIM_STATE_ON))
            continue;
        for (k = 0; k < blim_groups[g].new_bytes; k++)
            ((BYTE *)blim_plan_now.new_base[g])[k] = 0;
    }
    blim_rows_put(NULL, 0, "a battle starts");      /* (stage 2) nothing unless `on` applied */
    blim_mt_reset_battle();                         /* (more types, stage 1) the moved type tables, as the game's clears left the old */
    blim_extras = blim_extras_dropped = 0;
    for (i = 0; i < AI_EXT_WORDS; i++)                  /* (stage 3) */
        blim_ai_ext[i] = 0;
    blim_watch_battle_start();  /* (part B) the canary's baseline, after every clear; the peaks afresh */
}

/* ---- the moments ---- */
static void blim_set_plan(int key)
{
    int g;

    blim_plan_now.mode = key == BLIM_KEY_ON ? BLIM_M_ON : BLIM_M_MOVED;
    blim_plan_now.dyn32 = BLIM_AI_ALL_GAME;
    blim_plan_now.routine[BLIM_R_SPOILS_ROLL] = (DWORD)blim_spoils_roll;
    blim_plan_now.routine[BLIM_R_FADE_GATE] = (DWORD)blim_fade_gate;
    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++)
        blim_plan_now.new_base[g] = (DWORD)blim_space + blim_groups[g].new_offset;
    blim_plan_now.routine[BLIM_R_RING_NEXT] = (DWORD)blim_ring_next;
    blim_plan_now.routine[BLIM_R_INIT_CLEAR] = (DWORD)blim_battle_init_clear;
    blim_plan_now.routine[BLIM_R_LIST_RESET] = (DWORD)blim_list_reset;
    blim_plan_now.routine[BLIM_R_AI_INTERP] = (DWORD)blim_ai_interp;       /* (stage 3) written under `on` only */
    blim_plan_now.routine[BLIM_R_AI_RUNNER] = (DWORD)blim_ai_runner;
    blim_plan_now.routine[BLIM_R_HANDLER_11] = (DWORD)blim_ai_handler11;
    blim_plan_now.routine[BLIM_R_SENSE] = (DWORD)blim_sense;               /* (stage 4) written under `on` only */
    blim_plan_now.routine[BLIM_R_DIRECTION] = (DWORD)blim_dir_search;
    blim_plan_now.routine[BLIM_R_DEATH_ADD] = (DWORD)blim_death_stub;
    blim_plan_now.routine[BLIM_R_MT_LOAD_PHASE] = (DWORD)blim_mt_load_phase;   /* (more types, stage 2a) written under `on` only */
    blim_plan_now.aliases = 0;
    blim_plan_now.s4_off = 0;
    blim_plan_now.s5_base = (DWORD)blim_s5_space;                         /* (stage 5a) written under `on` only */
}

/* The row at 0041cd25 (the INIT_CLEAR chain): its call's own target, from the exe's bytes. */
static DWORD blim_init_target(void)
{
    int i;

    for (i = 0; i < BLIM_ROW_COUNT; i++)
        if (blim_rows[i].kind == BLIM_K_CALL && blim_rows[i].moved == BLIM_R_INIT_CLEAR)
            return blim_rows[i].at + 5 + blim_rows[i].stock;
    return 0;
}

/* The pages that hold the written rows of a moment (rows[0..count)), each made writable once; its protection kept to
   put back. FALSE (and each page as it was) when one cannot be. */
struct blim_pages { DWORD n, page[BLIM_PAGES_MOST], old[BLIM_PAGES_MOST]; };
static struct blim_pages blim_pages_now;

static int blim_page_listed(const struct blim_pages *pg, DWORD page)
{
    DWORD i;

    for (i = pg->n; i > 0; i--)
        if (pg->page[i - 1] == page)
            return 1;
    return 0;
}

static BOOL blim_unprotect(struct blim_pages *pg, const struct blim_row *rows, int count, int moment)
{
    int i;
    DWORD page, k;

    for (i = 0; i < count; i++) {
        const struct blim_row *row = &rows[i];
        DWORD at;

        if (!blim_in(&blim_plan_now, row, moment) || !blim_writes(&blim_plan_now, row))
            continue;
        at = blim_at(&blim_plan_now, row);
        for (page = at & ~(BLIM_PAGE - 1); page < at + row->length; page += BLIM_PAGE) {
            if (blim_page_listed(pg, page))
                continue;
            if (pg->n == BLIM_PAGES_MOST || !VirtualProtect((void *)page, BLIM_PAGE, PAGE_EXECUTE_READWRITE, &pg->old[pg->n])) {
                log_line("more enemies: the page at %08lx could not be made writable (error %lu)", page, GetLastError());
                for (k = pg->n; k > 0; k--)
                    VirtualProtect((void *)pg->page[k - 1], BLIM_PAGE, pg->old[k - 1], &pg->old[k - 1]);
                pg->n = 0;
                return FALSE;
            }
            pg->page[pg->n++] = page;
        }
    }
    return TRUE;
}

static void blim_reprotect(struct blim_pages *pg)
{
    DWORD k, old;

    for (k = 0; k < pg->n; k++) {
        FlushInstructionCache(GetCurrentProcess(), (void *)pg->page[k], BLIM_PAGE);
        VirtualProtect((void *)pg->page[k], BLIM_PAGE, pg->old[k], &old);
    }
    pg->n = 0;
}

/* The new tables of a moment: each old table's bytes, the rest zero (the DLL's memory is zero when allocated). */
static void blim_fill(int moment)
{
    int g;

    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++)
        if (blim_groups[g].moment == moment)
            copy_bytes((BYTE *)blim_plan_now.new_base[g], (const BYTE *)blim_groups[g].old_base, (int)blim_groups[g].old_span);
}

static const char *blim_row_what(const struct blim_row *rows, int bad)
{
    return bad >= 0 ? blim_group_what(rows[bad].group) : "?";
}

static DWORD blim_row_place(const struct blim_row *rows, int bad)
{
    return bad >= 0 ? blim_at(&blim_plan_now, &rows[bad]) : 0;
}

/* ---- (part B) what SpellExt's own code needs of the move ----
   blim_written: a bit per row, set when this DLL wrote the row at its own address (the row's moment applied, its
   function not replaced by FFNx, no other code there); SpellExt's byte checks then expect the row's new field. */
static BYTE blim_written[(BLIM_ROW_COUNT + 7) / 8];

static void blim_mark(int moment, int on)
{
    int i;

    for (i = 0; i < BLIM_ROW_COUNT; i++) {
        const struct blim_row *row = &blim_rows[i];

        if (!blim_in(&blim_plan_now, row, moment) || !blim_writes(&blim_plan_now, row))
            continue;
        if (on && blim_at(&blim_plan_now, row) == row->at &&
            blim_fn_live((BYTE *)FLIM_IMAGE, FLIM_IMAGE, flim_image_size(), row))
            blim_written[i >> 3] |= (BYTE)(1 << (i & 7));
        else
            blim_written[i >> 3] &= (BYTE)~(1 << (i & 7));
    }
}

/* Each table of the moment: its base for SpellExt's own reads (bat_base, spellext.c's first lines) the DLL's (on) or
   the game's again. */
static void blim_bases(int moment, int on)
{
    int g;

    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++)
        if (blim_groups[g].moment == moment)
            bat_base[g] = on ? blim_plan_now.new_base[g] : bat_old[g];
}

/* bytes_are and the other byte checks of spellext.c: the byte to expect at `at` where the exe has `stock` (see
   blim_want_byte). The exe's byte itself while nothing is moved. */
static BYTE blim_code_want(DWORD at, BYTE stock)
{
    if (blim_state != BLIM_STATE_HALF && blim_state != BLIM_STATE_ON)
        return stock;
    return blim_want_byte(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, blim_written, at, stock);
}

/* spellext.c's old bases (bat_old) are the generated table's: else nothing moves (a build mistake). */
static int blim_bases_agree(void)
{
    int g;

    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++)
        if (bat_old[g] != blim_groups[g].old_base || bat_base[g] != bat_old[g])
            return 0;
    return 1;
}

/* SpellExt's own code over a start-up row (written after DllMain, before the kernel load): wide skeletons' call of
   bl_bone_count_stub at 00424b8a (e8 rel32 + 6 nops) over `mov [ecx+00be1188], dx` (the A1 row 00424b8e), whose stub
   writes the count through bat_base[BAT_A1] itself. The rows under it are dropped (alias 0): not checked again, not
   expected by byte checks. How many. */
#define BLIM_OWN_BONE_COUNT_AT  0x00424b8au
#define BLIM_OWN_BONE_COUNT_LEN 11
void bl_bone_count_stub(void);
static int blim_own_patches(void)
{
    const BYTE *p = (const BYTE *)BLIM_OWN_BONE_COUNT_AT;
    int i, n = 0;

    if (p[0] != 0xe8 || BLIM_OWN_BONE_COUNT_AT + 5 + *(const DWORD *)(p + 1) != (DWORD)bl_bone_count_stub)
        return 0;
    for (i = 0; i < BLIM_ROW_COUNT; i++) {
        const struct blim_row *row = &blim_rows[i];

        if (row->at < BLIM_OWN_BONE_COUNT_AT || row->at >= BLIM_OWN_BONE_COUNT_AT + BLIM_OWN_BONE_COUNT_LEN)
            continue;
        if (blim_at(&blim_plan_now, row) == row->at && blim_alias_add(&blim_plan_now, row->at, 0))
            n++;
        blim_written[i >> 3] &= (BYTE)~(1 << (i & 7));
    }
    return n;
}

/* From DllMain, after open_log: when the game file says breaking_limits = on and more_enemies = moved, the DllMain
   tables are moved now, before FFNx captures their addresses. Nothing at all (no memory, no line) otherwise. */
static void battle_limits_dllmain(void)
{
    char *text;
    DWORD size = 0, image_size;
    int breaking, asked, bad = -1, checked, written;
    BYTE *image = (BYTE *)FLIM_IMAGE;

    text = read_whole_file(FLIM_GAME_FILE, &size);
    if (!text)
        return;
    blim_peek(text, size, &breaking, &asked);
    VirtualFree(text, 0, MEM_RELEASE);
    if (!breaking || (asked != BLIM_KEY_MOVED && asked != BLIM_KEY_ON))
        return;
    blim_peeked = asked;
    if (!blim_bases_agree()) {
        blim_state = BLIM_STATE_REFUSED;
        log_line("more enemies: NOT moved: this build's table bases (spellext.c, BATTLE TABLE BASES) are not the generated table's; battles keep the game's tables");
        return;
    }
    blim_space = VirtualAlloc(NULL, BLIM_SPACE_BYTES, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!blim_space) {
        blim_state = BLIM_STATE_REFUSED;
        log_line("more enemies: NOT moved: no memory for the DLL's tables (%lu bytes); battles keep the game's tables", (DWORD)BLIM_SPACE_BYTES);
        return;
    }
    blim_set_plan(asked);
    blim_init_next = blim_init_target();
    image_size = flim_image_size();
    if ((checked = blim_check(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_DLLMAIN, 0, &bad)) < 0 ||
        !blim_init_next) {
        blim_state = BLIM_STATE_REFUSED;
        log_line("more enemies: NOT moved: the game's code at %08lx (%s) is not as the exe has it (another mod's patch?): nothing moved; battles keep the game's tables",
                 blim_row_place(blim_rows, bad), blim_row_what(blim_rows, bad));
        VirtualFree(blim_space, 0, MEM_RELEASE);
        blim_space = NULL;
        return;
    }
    if (!blim_unprotect(&blim_pages_now, blim_rows, BLIM_ROW_COUNT, BLIM_DLLMAIN)) {
        blim_state = BLIM_STATE_REFUSED;
        log_line("more enemies: NOT moved: the game's code could not be made writable: nothing moved; battles keep the game's tables");
        VirtualFree(blim_space, 0, MEM_RELEASE);
        blim_space = NULL;
        return;
    }
    blim_fill(BLIM_DLLMAIN);
    written = blim_apply(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_DLLMAIN);
    blim_reprotect(&blim_pages_now);
    blim_mark(BLIM_DLLMAIN, 1);         /* (part B) SpellExt's byte checks expect these rows' new fields */
    blim_bases(BLIM_DLLMAIN, 1);        /* (part B) and its own reads go to these tables */
    blim_state = BLIM_STATE_HALF;
    log_line("more enemies (%s): start-up half: %d of %d rows written (the model state, small state, idle-script and display-record tables FFNx takes from the game's code, the 2 pointers to actor 3's model state, and the battle-start clear's chain at 0041cd25): the DLL's tables at %08lx-%08lx; the rest at the first kernel load",
             blim_key_name(asked), written, checked, (DWORD)blim_space, (DWORD)blim_space + BLIM_SPACE_BYTES);
}

/* DllMain, when the DLL goes inactive (no driver entry): the start-up half put back before the driver has seen it. */
static __attribute__((unused)) void battle_limits_give_back(void)
{
    DWORD image_size;
    int bad = -1;

    if (blim_state != BLIM_STATE_HALF)
        return;
    image_size = flim_image_size();
    if (blim_check(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, (BYTE *)FLIM_IMAGE, FLIM_IMAGE, image_size, BLIM_DLLMAIN, 1, &bad) < 0 ||
        !blim_unprotect(&blim_pages_now, blim_rows, BLIM_ROW_COUNT, BLIM_DLLMAIN)) {
        log_line("more enemies: the start-up half could NOT be given back (the code at %08lx is not as this DLL left it)",
                 blim_row_place(blim_rows, bad));
        return;
    }
    blim_undo(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, (BYTE *)FLIM_IMAGE, FLIM_IMAGE, image_size, BLIM_DLLMAIN);
    blim_reprotect(&blim_pages_now);
    blim_mark(BLIM_DLLMAIN, 0);
    blim_bases(BLIM_DLLMAIN, 0);
    VirtualFree(blim_space, 0, MEM_RELEASE);
    blim_space = NULL;
    blim_state = BLIM_STATE_OFF;
    log_line("more enemies: the start-up half is given back: the game's code is as it was");
}

static void blim_kernel_refused(const char *why, DWORD at)
{
    char where[16];

    where[0] = 0;
    if (at)
        wsprintfA(where, " at %08lx", at);
    log_line("breaking limits: more_enemies NOT moved%s: %s%s: battles keep the game's tables%s", blim_peeked == BLIM_KEY_ON ? " (nor raised: on)" : "", why, where,
             blim_state == BLIM_STATE_HALF ? " (the start-up half stays: the tables FFNx reads, the 2 pointers and the battle-start chain are the DLL's)" : "");
}

/* (other mods' code) Gameplay Tweaks' "In-Battle PHS", at the kernel moment, while the start-up half is in: its jump
   at 00433b69 checked, and its code's operands that name the start-up tables (model state, small state) repointed
   whether or not the kernel half applies (review r2 m1: else its party change writes the game's old tables). 1 when
   adapted (the alias is then set for the kernel half). */
static int blim_gt_phs_start(BYTE *image, DWORD image_size)
{
    static struct blim_pages pages;
    const BYTE *jump = blim_place(image, FLIM_IMAGE, image_size, BLIM_GT_PHS_JUMP_AT, 7);
    int bad = -1, n;

    if (!jump || !blim_gt_phs_jump_is(jump))
        return 0;           /* not GT's jump: the kernel check finds the row as the exe has it, or names what is there */
    if (!omc_known_folder(OMC_F_BATTLEPHS)) {
        log_line("more enemies: Gameplay Tweaks' \"In-Battle PHS\" jump is at %08lx, but this DLL does not adapt it (%s): its code still names the game's old model tables (with more_enemies = moved, turn In-Battle PHS off or set gameplay_tweaks_compat = yes)",
                 (DWORD)BLIM_GT_PHS_JUMP_AT, omc_compat ? "not the version this DLL knows" : "gameplay_tweaks_compat = no");
        return 0;
    }
    pages.n = 0;
    if (blim_check(&blim_plan_now, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_DLLMAIN, 0, &bad) < 0 ||
        !blim_unprotect(&pages, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, BLIM_DLLMAIN)) {
        log_line("more enemies: Gameplay Tweaks' \"In-Battle PHS\" (%s): its code at %08lx is not as expected: left alone; its party change writes the game's old model tables (turn that option off with more_enemies = moved)",
                 OMC_GT_VERSION, bad >= 0 ? blim_gt_phs_rows[bad].at : 0);
        return 0;
    }
    n = blim_apply(&blim_plan_now, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_DLLMAIN);
    blim_reprotect(&pages);
    log_line("more enemies: Gameplay Tweaks' \"In-Battle PHS\" (%s) recognised: %d of its operands that name the model and small state repointed to this DLL's tables",
             OMC_GT_VERSION, n);
    blim_gt_phs_alias(&blim_plan_now);
    return 1;
}

/* (stage 4) The row of a table at `at` of `kind`, or NULL. */
static const struct blim_row *blim_row_at(const struct blim_row *rows, int count, DWORD at, int kind)
{
    int i;

    for (i = 0; i < count; i++)
        if (rows[i].at == at && rows[i].kind == kind)
            return &rows[i];
    return NULL;
}

/* (stage 4) The kernel moment under `on`, before any row: each body (blim_bodies) compared with the exe's bytes (their
   masked bytes skipped). Returns the parts that differ (BLIM_S4_P_*), *first_at the first differing address of each
   part's first such body (indexed by the part's bit number), and says one line per part. */
static DWORD blim_bodies_check(BYTE *image, DWORD image_size, DWORD *first_at)
{
    DWORD parts = 0;
    int i;

    for (i = 0; i < BLIM_BODY_COUNT; i++) {
        const struct blim_body *b = &blim_bodies[i];
        const BYTE *p = blim_place(image, FLIM_IMAGE, image_size, b->lo, b->hi - b->lo);
        long k = p ? blim_body_differs(p, b, blim_body_bytes, blim_body_spans) : 0;
        int bit;

        if (k < 0 || (parts & b->part))
            continue;
        parts |= b->part;
        for (bit = 0; bit < 5 && !(b->part >> bit & 1); bit++)
            ;
        first_at[bit] = b->lo + (DWORD)k;
        log_line("more enemies: %s at %08lx-%08lx differs from the exe at %08lx (%02x, the exe %02x; another mod's patch?): %s",
                 b->what, b->lo, b->hi, b->lo + (DWORD)k, p ? p[k] : 0, blim_body_bytes[b->off + (DWORD)k],
                 b->part & (BLIM_S4_P_AI | BLIM_S4_P_STACK) ? "more_enemies = on is not taken (the copy would skip that patch)"
                 : b->part == BLIM_S4_P_DIR ? "the DLL's direction search answers alone (the game's routine is not called beside it)"
                 : b->part == BLIM_S4_P_SENSE ? "Sense stays the game's handler (targets past actor 9 are not sensed)"
                 : "the death gate is not taken (a disintegrate death of a 7th or later enemy may find the 10-list full)");
    }
    return parts;
}

/* At the first kernel load, after the field limits: the rest, checked against the code as FFNx and the mods left it.
   All or nothing. */
static void battle_limits_kernel_load(void)
{
    static LONG done;
    BYTE *image = (BYTE *)FLIM_IMAGE;
    DWORD image_size;
    int bad = -1, checked, extra = 0, written, extra_written = 0, s2_checked = 0, s2_written = 0, s4_checked = 0, s4_written = 0;
    int s5_checked = 0, s5_written = 0, s5b_written = 0, s5c_written = 0, s5d_written = 0, s5e_written = 0;
    int mt_checked = 0, mt_written = 0, mt_gt_written = 0, mt_bad = 0, i;     /* (more types, stage 1) */
    int mt_phs_checked = 0, mt_phs_written = 0;                                 /* (fix, REVIEW_s1 M1) */
    int mt_on_checked = 0, mt_on_written = 0;                                   /* (more types, stage 2a) the raises */
    const struct blim_row *roll, *fade, *dir, *sense, *death;
    DWORD site_bad = 0, parts = 0, first_at[5] = { 0 };
    const char *mt_why = NULL;

    if (InterlockedExchange(&done, 1))
        return;
    if (!blim_taken && blim_state != BLIM_STATE_HALF)
        return;                                 /* not asked: the settle said so, or nothing is to be said */
    if (blim_state == BLIM_STATE_REFUSED) {
        blim_kernel_refused("the start-up half was refused (the line at start-up)", 0);
        return;
    }
    if (blim_state != BLIM_STATE_HALF) {
        blim_kernel_refused("the start-up peek of the game file did not find breaking_limits = on and more_enemies = moved or on", 0);
        return;
    }
    image_size = flim_image_size();
    blim_gt_phs = blim_gt_phs_start(image, image_size);    /* (other mods' code) before any refusal below: review r2 m1 */
    if (!blim_taken) {
        blim_kernel_refused("the game file's full reading does not ask for it (breaking_limits on and more_enemies = moved or on); the start-up peek did", 0);
        return;
    }
    if (blim_taken != blim_peeked) {     /* (stage 2) the file changed between the two readings: restart for it */
        blim_kernel_refused(blim_taken == BLIM_KEY_ON ? "the game file's full reading asks for on, the start-up peek found moved (restart the game)"
                                                      : "the game file's full reading asks for moved, the start-up peek found on (restart the game)", 0);
        return;
    }
    roll = blim_s2_call(BLIM_R_SPOILS_ROLL);
    blim_roll_next = roll ? roll->at + 5 + roll->stock : 0;     /* (stage 2) the drop roll's own target, 005c7cae */
    fade = blim_s2_call(BLIM_R_FADE_GATE);
    blim_fade_next = fade ? fade->at + 5 + fade->stock : 0;     /* (fix) the fade gate's own target, 0042c31c */
    dir = blim_row_at(blim_rows, BLIM_ROW_COUNT, 0x006e68bdu, BLIM_K_CALL);       /* (stage 4) */
    blim_dir_next = dir ? dir->at + 5 + dir->stock : 0;         /* 006e5e3b */
    sense = blim_row_at(blim_rows, BLIM_ROW_COUNT, BLIM_S4_SENSE_AT, BLIM_K_TABLE);
    blim_sense_next = sense ? sense->stock : 0;                 /* 005ca093 */
    death = blim_row_at(blim_s4_rows, BLIM_S4_ROW_COUNT, 0x0042572fu, BLIM_K_CALL);
    blim_death_next = death ? death->at + 5 + death->stock : 0; /* 005becf1 */
    if (blim_plan_now.mode == BLIM_M_ON) {     /* (stage 4) the bodies, before any row: a part that differs is left out */
        parts = blim_bodies_check(image, image_size, first_at);
        if (parts & (BLIM_S4_P_AI | BLIM_S4_P_STACK)) {
            omc_say_owner(first_at[parts & BLIM_S4_P_AI ? 0 : 1], "more enemies");
            blim_kernel_refused("the game's code is not as the exe has it", first_at[parts & BLIM_S4_P_AI ? 0 : 1]);
            return;
        }
        blim_plan_now.s4_off = parts & (BLIM_S4_P_SENSE | BLIM_S4_P_DEATH);
        blim_dir_shadow = !(parts & BLIM_S4_P_DIR);
    }
    if (blim_own_patches())             /* (part B) SpellExt's own code over a start-up row: wide skeletons' stub */
        log_line("more enemies: wide_skeletons' call at %08lx is over the start-up row there: its stub writes the bone count into this DLL's model state",
                 (DWORD)BLIM_OWN_BONE_COUNT_AT);
    if (blim_check(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_DLLMAIN, 1, &bad) < 0) {
        blim_kernel_refused("a start-up row is no longer as this DLL wrote it (the driver rewrote it?)", blim_row_place(blim_rows, bad));
        return;
    }
    if ((checked = blim_check(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        log_line("breaking limits: more_enemies: the game's code at %08lx (%s) is not as the exe has it (another mod's patch?)",
                 blim_row_place(blim_rows, bad), blim_row_what(blim_rows, bad));
        omc_say_owner(blim_row_place(blim_rows, bad), "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", blim_row_place(blim_rows, bad));
        return;
    }
    if (blim_gt_phs &&
        (extra = blim_check(&blim_plan_now, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        blim_kernel_refused("Gameplay Tweaks' \"In-Battle PHS\" code is not as expected", bad >= 0 ? blim_gt_phs_rows[bad].at : 0);
        return;
    }
    if (blim_plan_now.mode == BLIM_M_ON &&     /* (stage 2) the new rows (and the fix's gate), in the same all-or-nothing check */
        ((s2_checked = blim_check(&blim_plan_now, blim_s2_rows, BLIM_S2_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0 ||
         !blim_roll_next || !blim_fade_next)) {
        log_line("breaking limits: more_enemies = on: the game's code at %08lx (%s) is not as the exe has it (another mod's patch?)",
                 bad >= 0 ? blim_s2_rows[bad].at : 0, bad >= 0 ? blim_group_what(blim_s2_rows[bad].group) : !blim_roll_next ? "the drop roll" : "the fade gate");
        omc_say_owner(bad >= 0 ? blim_s2_rows[bad].at : 0, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", bad >= 0 ? blim_s2_rows[bad].at : 0);
        return;
    }
    if (blim_plan_now.mode == BLIM_M_ON &&     /* (stage 4) its new rows, in the same check */
        ((s4_checked = blim_check(&blim_plan_now, blim_s4_rows, BLIM_S4_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0 ||
         !blim_dir_next || !blim_sense_next || !blim_death_next)) {
        log_line("breaking limits: more_enemies = on: the game's code at %08lx (%s) is not as the exe has it (another mod's patch?)",
                 bad >= 0 ? blim_s4_rows[bad].at : 0, bad >= 0 ? blim_group_what(blim_s4_rows[bad].group) : "a stage-4 row's own target");
        omc_say_owner(bad >= 0 ? blim_s4_rows[bad].at : 0, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", bad >= 0 ? blim_s4_rows[bad].at : 0);
        return;
    }
    if (blim_plan_now.mode == BLIM_M_ON &&     /* (stage 5a) its new rows, in the same check */
        (s5_checked = blim_check(&blim_plan_now, blim_s5_rows, BLIM_S5_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        log_line("breaking limits: more_enemies = on: the game's code at %08lx (%s) is not as the exe has it (another mod's patch?)",
                 bad >= 0 ? blim_s5_rows[bad].at : 0, bad >= 0 ? blim_group_what(blim_s5_rows[bad].group) : "a stage-5a row");
        omc_say_owner(bad >= 0 ? blim_s5_rows[bad].at : 0, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", bad >= 0 ? blim_s5_rows[bad].at : 0);
        return;
    }
    if (blim_plan_now.mode == BLIM_M_ON && !blim_ai_sites_ok(&site_bad)) {     /* (stage 3) the calls the AI copy follows */
        log_line("breaking limits: more_enemies = on: the call at %08lx that the AI's copy follows is not a call (%02x; another mod's patch?)",
                 site_bad, *(const BYTE *)site_bad);
        omc_say_owner(site_bad, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", site_bad);
        return;
    }
    /* (more types, stage 1) the type tables' rows, then GT 1.78's reads of them, in the same all-or-nothing check (moved and on) */
    if (!blim_mt_bases_agree()) {
        blim_kernel_refused("this build's type-table bases (spellext.c MT_OLD_*) are not more_types_sites.inc's", 0);
        return;
    }
    blim_mt_prepare((DWORD)blim_mt_space);
    if ((mt_checked = blim_check(&blim_plan_now, blim_mt_rows, BLIM_MT_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        log_line("breaking limits: more_enemies: the game's code at %08lx (the enemy type tables: %s) is not as the exe has it (another mod's patch?)",
                 bad >= 0 ? blim_mt_rows[bad].at : 0, bad >= 0 && blim_mt_row_table[bad] < BLIM_MT_TABLE_COUNT ? blim_mt_tables[blim_mt_row_table[bad]].what :
                 bad >= 0 && blim_mt_row_table[bad] == BLIM_MT_TABLE_COUNT ? "the frog's model slot" : "the battle-end free loop");
        omc_say_owner(bad >= 0 ? blim_mt_rows[bad].at : 0, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", bad >= 0 ? blim_mt_rows[bad].at : 0);
        return;
    }
    if ((blim_mt_gt_n = blim_mt_gt_plan(image, image_size, (DWORD)blim_mt_space, &mt_why, &mt_bad)) < 0) {
        log_line("more enemies: Gameplay Tweaks' \"%s\" reads the enemy type records or the formation's rows at %08lx (%s): %s: nothing is moved (turn that option off to have more_enemies)",
                 omc_gt_folders[blim_mt_gt[mt_bad].folder].option, blim_mt_gt[mt_bad].at, blim_mt_gt_cave_what[blim_mt_gt[mt_bad].cave], mt_why);
        blim_kernel_refused("Gameplay Tweaks' code reads the old type tables", blim_mt_gt[mt_bad].at);
        return;
    }
    if (blim_check(&blim_plan_now, blim_mt_gt_rows, blim_mt_gt_n, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad) < 0) {
        blim_kernel_refused("Gameplay Tweaks' code is not as expected", bad >= 0 ? blim_mt_gt_rows[bad].at : 0);   /* (cannot: just read) */
        return;
    }
    if (blim_gt_phs &&      /* (fix, REVIEW_s1 M1) In-Battle PHS's frog slot 6: its bytes as GT 1.78 writes them (stage 0 checked them whole) */
        (mt_phs_checked = blim_check(&blim_plan_now, blim_mt_phs_rows, BLIM_MT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        blim_kernel_refused("Gameplay Tweaks' \"In-Battle PHS\" frog slot (6) is not as expected", bad >= 0 ? blim_mt_phs_rows[bad].at : 0);
        return;
    }
    /* (more types, stage 2a) the raises, `on` only (under `moved` no row of them is in: 0 checked) */
    if ((mt_on_checked = blim_check(&blim_plan_now, blim_mt_on_rows, BLIM_MT_ON_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL, 0, &bad)) < 0) {
        log_line("breaking limits: more_enemies: the game's code at %08lx (more types: %s) is not as the exe has it (another mod's patch?)",
                 bad >= 0 ? blim_mt_on_rows[bad].at : 0, bad >= 0 && blim_mt_on_rows[bad].kind == BLIM_K_CALL ? "the model load's phase 3 call" :
                 bad >= 0 && blim_mt_on_rows[bad].stock == BLIM_MT_TYPES_GAME ? "a type bound (3)" : "an attack bound (0x20)");
        omc_say_owner(bad >= 0 ? blim_mt_on_rows[bad].at : 0, "more enemies");
        blim_kernel_refused("the game's code is not as the exe has it", bad >= 0 ? blim_mt_on_rows[bad].at : 0);
        return;
    }
    if (!blim_unprotect(&blim_pages_now, blim_rows, BLIM_ROW_COUNT, BLIM_KERNEL) ||
        (blim_gt_phs && !blim_unprotect(&blim_pages_now, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, BLIM_KERNEL)) ||
        (blim_plan_now.mode == BLIM_M_ON && !blim_unprotect(&blim_pages_now, blim_s2_rows, BLIM_S2_ROW_COUNT, BLIM_KERNEL)) ||
        (blim_plan_now.mode == BLIM_M_ON && !blim_unprotect(&blim_pages_now, blim_s4_rows, BLIM_S4_ROW_COUNT, BLIM_KERNEL)) ||
        (blim_plan_now.mode == BLIM_M_ON && !blim_unprotect(&blim_pages_now, blim_s5_rows, BLIM_S5_ROW_COUNT, BLIM_KERNEL)) ||
        !blim_unprotect(&blim_pages_now, blim_mt_rows, BLIM_MT_ROW_COUNT, BLIM_KERNEL) ||          /* (more types, stage 1) */
        !blim_unprotect(&blim_pages_now, blim_mt_gt_rows, blim_mt_gt_n, BLIM_KERNEL) ||
        (blim_gt_phs && !blim_unprotect(&blim_pages_now, blim_mt_phs_rows, BLIM_MT_PHS_ROWS, BLIM_KERNEL)) ||
        !blim_unprotect(&blim_pages_now, blim_mt_on_rows, BLIM_MT_ON_ROW_COUNT, BLIM_KERNEL)) {        /* (more types, stage 2a) */
        blim_reprotect(&blim_pages_now);
        blim_kernel_refused("the game's code could not be made writable", 0);
        return;
    }
    blim_fill(BLIM_KERNEL);
    blim_mt_fill();                     /* (more types, stage 1) */
    written = blim_apply(&blim_plan_now, blim_rows, BLIM_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
    mt_written = blim_apply(&blim_plan_now, blim_mt_rows, BLIM_MT_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
    mt_gt_written = blim_apply(&blim_plan_now, blim_mt_gt_rows, blim_mt_gt_n, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
    if (blim_gt_phs)
        mt_phs_written = blim_apply(&blim_plan_now, blim_mt_phs_rows, BLIM_MT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
    mt_on_written = blim_apply(&blim_plan_now, blim_mt_on_rows, BLIM_MT_ON_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);   /* (stage 2a) */
    if (blim_gt_phs)
        extra_written = blim_apply(&blim_plan_now, blim_gt_phs_rows, BLIM_GT_PHS_ROWS, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
    if (blim_plan_now.mode == BLIM_M_ON) {
        s2_written = blim_apply(&blim_plan_now, blim_s2_rows, BLIM_S2_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);
        s4_written = blim_apply(&blim_plan_now, blim_s4_rows, BLIM_S4_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);     /* (stage 4) */
        s5_written = blim_apply(&blim_plan_now, blim_s5_rows, BLIM_S5A_ROW_COUNT, image, FLIM_IMAGE, image_size, BLIM_KERNEL);     /* (stage 5a) */
        s5b_written = blim_apply(&blim_plan_now, blim_s5_rows + BLIM_S5A_ROW_COUNT, BLIM_S5B_ROW_COUNT - BLIM_S5A_ROW_COUNT, image, FLIM_IMAGE,
                                 image_size, BLIM_KERNEL);     /* (stage 5b) its rows follow 5a's in the same table, checked with them */
        s5c_written = blim_apply(&blim_plan_now, blim_s5_rows + BLIM_S5B_ROW_COUNT, BLIM_S5C_ROW_COUNT - BLIM_S5B_ROW_COUNT, image, FLIM_IMAGE,
                                 image_size, BLIM_KERNEL);     /* (stage 5c) its rows follow 5b's, checked with them all or nothing */
        s5d_written = blim_apply(&blim_plan_now, blim_s5_rows + BLIM_S5C_ROW_COUNT, BLIM_S5D_ROW_COUNT - BLIM_S5C_ROW_COUNT, image, FLIM_IMAGE,
                                 image_size, BLIM_KERNEL);     /* (stage 5d) its rows follow 5c's, checked with them all or nothing */
        s5e_written = blim_apply(&blim_plan_now, blim_s5_rows + BLIM_S5D_ROW_COUNT, BLIM_S5_ROW_COUNT - BLIM_S5D_ROW_COUNT, image, FLIM_IMAGE,
                                 image_size, BLIM_KERNEL);     /* (stage 5e) its rows follow 5d's, checked with them all or nothing */
    }
    blim_reprotect(&blim_pages_now);
    blim_mark(BLIM_KERNEL, 1);          /* (part B) */
    blim_bases(BLIM_KERNEL, 1);
    blim_state = BLIM_STATE_ON;
    blim_raised = blim_plan_now.mode == BLIM_M_ON;
    for (i = 0; i < BLIM_MT_TABLE_COUNT; i++)      /* (more types, stage 1) SpellExt's own reads (MT()) go to the moved tables */
        mt_base[i] = (DWORD)blim_mt_table(i);
    mt_model_slots = BLIM_MT_MODEL_SLOTS;
    blim_mt_live = 1;
    log_line("more enemies: the enemy type tables (more types, stage 1): %d of %d rows written (%d address operands of the scene's enemy IDs, the type records, the type counts, the 32 attacks' records / IDs / names, the model table and the model IDs by slot; the frog's model slot 6 -> %d at its 6 places; the battle-end free loop 7 -> %d): this DLL's tables at %08lx-%08lx (the model table 16 slots); %s",
             mt_written, mt_checked, BLIM_MT_ADDR_ROWS, BLIM_MT_FROG_SLOT, BLIM_MT_MODEL_SLOTS, (DWORD)blim_mt_space, (DWORD)blim_mt_space + BLIM_MT_SPACE_BYTES,
             blim_raised ? "raised under on (the next line: more types, stage 2a)" : "nothing raised: 3 enemy types and 32 attacks a battle, as the game");
    for (i = 0; i < blim_mt_gt_n; i++) {
        int k;

        for (k = 0; k < BLIM_MT_GT_COUNT && (blim_mt_gt[k].at != blim_mt_gt_rows[i].at || omc_tier[blim_mt_gt[k].folder] != OMC_KNOWN); k++)
            ;
        log_line("more enemies: Gameplay Tweaks' \"%s\" (%s): its read at %08lx (`%s`, the game's %s %08lx) repointed to this DLL's table: %08lx (%d of %d written)",
                 k < BLIM_MT_GT_COUNT ? omc_gt_folders[blim_mt_gt[k].folder].option : "?", OMC_GT_VERSION, blim_mt_gt_rows[i].at,
                 k < BLIM_MT_GT_COUNT ? blim_mt_gt[k].what : "?",
                 k < BLIM_MT_GT_COUNT && blim_mt_gt[k].table != BLIM_MT_GT_E1 ? blim_mt_tables[blim_mt_gt[k].table].what : "the formation's rows",
                 blim_mt_gt_rows[i].stock, blim_mt_gt_rows[i].raised, mt_gt_written, blim_mt_gt_n);
    }
    if (blim_gt_phs)        /* (fix, REVIEW_s1 M1) */
        log_line("more enemies: Gameplay Tweaks' \"In-Battle PHS\" (%s): its frog model slot 6 -> %d at %08lx / %08lx / %08lx (%d of %d written): a frog stays the frog after a swap",
                 OMC_GT_VERSION, BLIM_MT_FROG_SLOT, blim_mt_phs_rows[0].at, blim_mt_phs_rows[1].at, blim_mt_phs_rows[2].at, mt_phs_written, mt_phs_checked);
    if (blim_raised) {      /* (more types, stage 2a) */
        log_line("more types: raised (more_enemies on): %d of %d rows written: a battle's enemy types 3 -> %d (0042a8a3 the model set-up, 005d06b8 the counts' clear, 005d080d the set-up's search), its attacks 32 -> %d (005c7e90, 005d0ad3, 005df0b8; entry 127 the not-found sink), the model load's phase 3 call 0042a313 chained (then the phase = the types-used count); a DLL scene may list up to 44 enemies, 11 different in one battle, with up to %d bytes of enemy AI",
                 mt_on_written, mt_on_checked, BLIM_MT_TYPES_ON, BLIM_MT_ATTACKS_ON, BLIM_AI_BLOCK_MOST);
        for (i = 0; i < blim_mt_gt_n; i++)
            if (blim_mt_gt_rows[i].stock == 0x009a8ebcu) {      /* PLAN_CHECK M1 point 3: GT's scaler loop ends after record 2 */
                log_line("more types: Gameplay Tweaks' enemy stat scaler (its read at %08lx) scales the game's 3 enemy types of a scene.bin battle; a DLL scene's types are its own (not scaled)",
                         blim_mt_gt_rows[i].at);
                break;
            }
    }
    if (blim_raised) {
        log_line("breaking limits: more_enemies on: %d rows checked, %d written: the move as `moved` writes it, and raised: the core, menu and flow bounds and masks (actors 0-14, enemy rows 0-10), the hit loop's seven compares, the set-up, opening and placement loops, the targets' centre, the stack rows of 004383f5, the enemy-name bound, Ice 3's and Shiva's loops (%d rows of stage 2 and %d taken early), the AI's entries (%d rows of stage 3), the cursor and its two routines (%d rows of stage 4); and %d new rows written of %d checked (0042a5d8 the enemies' model-state set-up to actor 14, 005d87a6 the AI's count mask, 004315ab the drop roll, 0042e340 the fade gate: a fade waits while the game's 10-list has no slot for it; its wrapper 0042e338 checked only); %d block clears checked only: a DLL scene may hold up to %d enemies",
                 checked, written, BLIM_S2_ON_ROWS, BLIM_S2_PROMOTE_COUNT, BLIM_S3_PROMOTE_COUNT,
                 BLIM_S4_PROMOTE_COUNT - (blim_plan_now.s4_off & BLIM_S4_P_SENSE ? 1 : 0), s2_written, s2_checked, checked - written, BLIM_ON_ENEMIES_MOST);
        /* (stage 3) the AI 16 wide: its three rows are among `written` (blim_s3_promote) */
        blim_ai_live = 1;
        aic_watch = blim_ai_watch;
        log_line("more enemies: the AI is 16 wide: 005d7fe4 (the interpreter), 005c86e0 (the runner) and handler 0x11 (008fee8c) go to this DLL's copies; party lookup / link / say through the calls at %08lx / %08lx / %08lx, now to %08lx / %08lx / %08lx (followed at each use); the enemy set-up and opening scripts stay the game's (raised in place)",
                 blim_ai_sites[0], blim_ai_sites[1], blim_ai_sites[2], blim_ai_site_target(0), blim_ai_site_target(1), blim_ai_site_target(2));
        /* (stage 4) */
        log_line("more enemies: up to 11 enemies (stage 4): %d of %d new rows written (00436cf2's per-target array to 16 entries, frame 0x48: a kill of actor 10-14 no longer overruns it%s; %d block(s) checked only); the cursor's six bounds to 15; the direction search 006e68bd -> this DLL's (16 wide; %s); Sense 008feea0 -> %s; the fade gate keeps a held actor's order and, with 7+ rows, one slot for the summon's fades; %d bodies compared with the exe (%s)",
                 s4_written, s4_checked, blim_plan_now.s4_off & BLIM_S4_P_DEATH ? "" : "; the death gate on 0042572f / 0042594c: with 7+ rows and 4 or fewer free 10-list slots a disintegrate death plays the plain one",
                 s4_checked - s4_written, blim_dir_shadow ? "the game's 006e5e3b called beside it wherever it cannot overflow, its answer used" : "the copy alone: its body differs",
                 blim_plan_now.s4_off & BLIM_S4_P_SENSE ? "NOT taken (its body differs): the game's handler" : "this DLL's when a target is past actor 9, else the game's",
                 BLIM_BODY_COUNT, parts ? "some differ: the lines above" : "all as the exe has them, masked bytes aside");
        /* (stage 5a) */
        blim_guard_live = blim_guard_prereqs();
        log_line("more enemies: effects on 11 enemies (stage 5a): Knights of the Round and every magic routine: %d show loops raised to 15 (among the rows written above), %d of %d new rows written (KotR's 7 HOLD loops raised; the 15 operands of its 4 per-target arrays moved to 16 entries at %08lx); the guard for routines not yet widened (%d whitelisted: their results on actors 10-14 shown the game's way, 2 frames after the record's first show) %s",
                 BLIM_S5A_PROMOTE_COUNT, s5_written, BLIM_S5A_ROW_COUNT, blim_plan_now.s5_base, BLIM_S5_GUARD_COUNT,
                 blim_guard_live ? "is on" : "is OFF (the code it reads is not as the exe has it: the line above)");
        /* (stage 5b) */
        log_line("more enemies: effects on 11 enemies (stage 5b): the other 16 summons: %d show loops raised to 15 and %d enemy masks to 0x7ff0 (among the rows written above), %d of %d new rows written (%d HOLD loops raised; the %d operands of %d per-target arrays moved to 16 entries at %08lx); no summon is guarded any more",
                 BLIM_S5B_PROMOTE_COUNT - BLIM_S5A_PROMOTE_COUNT - BLIM_S5B_MASK_COUNT, BLIM_S5B_MASK_COUNT, s5b_written, BLIM_S5B_ROW_COUNT - BLIM_S5A_ROW_COUNT,
                 BLIM_S5B_HOLD_COUNT, BLIM_S5B_ROW_COUNT - BLIM_S5A_ROW_COUNT - BLIM_S5B_HOLD_COUNT, BLIM_S5B_ARRAY_COUNT - BLIM_S5A_ARRAY_COUNT,
                 blim_plan_now.s5_base + BLIM_S5A_SPACE_BYTES);
        /* (stage 5c) */
        log_line("more enemies: effects on 11 enemies (stage 5c): Enemy Skills, items, Throw / Coin and the special starter 005c1484: %d show loops raised to 15 (among the rows written above), %d of %d new rows written (%d HOLD loops raised; the %d operands of %d arrays and lists moved to 16 entries at %08lx: Roulette's list, Coin's and Matra Magic's targets and shuffles among them); none of them is guarded any more",
                 BLIM_S5C_PROMOTE_COUNT - BLIM_S5B_PROMOTE_COUNT, s5c_written, BLIM_S5C_ROW_COUNT - BLIM_S5B_ROW_COUNT, BLIM_S5C_HOLD_COUNT,
                 BLIM_S5C_ROW_COUNT - BLIM_S5B_ROW_COUNT - BLIM_S5C_HOLD_COUNT, BLIM_S5C_ARRAY_COUNT - BLIM_S5B_ARRAY_COUNT,
                 blim_plan_now.s5_base + BLIM_S5B_SPACE_BYTES);
        /* (stage 5d) */
        log_line("more enemies: effects on 11 enemies (stage 5d): the limit breaks: %d show loops raised to 15 (among the rows written above), %d of %d new rows written (%d loops raised; the %d operands of %d arrays moved to 16 entries at %08lx: Finishing Touch's and Lunatic High's particle buffers among them); one limit keeps the guard (its fixed 6-target show), the others are not guarded any more",
                 BLIM_S5D_PROMOTE_COUNT - BLIM_S5C_PROMOTE_COUNT, s5d_written, BLIM_S5D_ROW_COUNT - BLIM_S5C_ROW_COUNT, BLIM_S5D_LOOP_COUNT,
                 BLIM_S5D_ROW_COUNT - BLIM_S5C_ROW_COUNT - BLIM_S5D_LOOP_COUNT, BLIM_S5D_ARRAY_COUNT - BLIM_S5C_ARRAY_COUNT,
                 blim_plan_now.s5_base + BLIM_S5C_SPACE_BYTES);
        /* (stage 5e) */
        log_line("more enemies: effects on 11 enemies (stage 5e): the enemy attacks and the model script's limit family: %d show and target loops raised to 15 (among the rows written above), %d of %d new rows written (%d HOLD loops raised; the %d operands of %d arrays and lists moved to 16 entries at %08lx: a counter list and the arrays its task indexes among them); no enemy attack is guarded any more (%d key left: the limit above)",
                 BLIM_S5_PROMOTE_COUNT - BLIM_S5D_PROMOTE_COUNT, s5e_written, BLIM_S5_ROW_COUNT - BLIM_S5D_ROW_COUNT, BLIM_S5E_LOOP_COUNT,
                 BLIM_S5_ROW_COUNT - BLIM_S5D_ROW_COUNT - BLIM_S5E_LOOP_COUNT, BLIM_S5_ARRAY_COUNT - BLIM_S5D_ARRAY_COUNT,
                 blim_plan_now.s5_base + BLIM_S5D_SPACE_BYTES, BLIM_S5_GUARD_COUNT);
    } else
    log_line("breaking limits: more_enemies moved: %d rows checked, %d written (the other 26 per-actor tables, the action's results (256), the damage ring (255, its next-record routine this DLL's), the per-record lists (256, their reset this DLL's), the sign, stride and exit-clear rows, the 5 per-action buffer bounds); %d block clears checked only; nothing raised: battles keep 10 actors",
             checked, written, checked - written);
    if (blim_gt_phs)
        log_line("more enemies: Gameplay Tweaks' \"In-Battle PHS\": its copy of the timer write (%08lx, for %08lx) and %d more of its operands repointed (%d checked)",
                 (DWORD)BLIM_GT_PHS_COPY_AT, (DWORD)BLIM_GT_PHS_JUMP_AT, extra_written, extra);
    blim_watch_start();                 /* (part B) the canary, the headroom line, the `9e` watch */
}

/* ---- (part B) THE LINES: the canary, the headroom line, the `9e` watch (DESIGN 4.3a, 4.10, 4.14) ----
   Only with both halves moved (BLIM_STATE_ON); nothing is allocated, chained or said otherwise. What each costs:
   - the canary keeps a baseline of the 30 old places (their old spans, 81,176 bytes, one copy), taken at each
     battle's start right after the clears (blim_battle_init_clear). It looks at one sixteenth of them each frame (about
     5,074 bytes compared: a full look every 16 frames, a quarter second at 60 fps) and at all of them at the battle's
     end. Not a per-frame full scan; not page guards (the old places share their pages with live data, so every
     neighbour's access would fault). A write that is put back to the baseline's byte within a quarter second, or a
     write of 0, is not seen: the canary reports writes that stay, which is what a missed operand makes.
   - the headroom line: one read of three game counts each frame and at each record and ring call; one line a battle.
   - the `9e` watch: each frame two byte reads (the played target and record 15's +0x26); only while a record of
     several results plays (target 0x0f) and record 15 is not done does it read each actor's script byte. At the
     first frame of a wait it sees, and when such a wait ends with the record still of several results, it compares
     record 15 + 0x26 with the game's byte 00bfa572 (review r1 m3): one read and a compare, one line a battle at most.
   The frame call: 0041bd60 in the battle's main loop FUN_0041bab3 (push 1 / call 004297b9 / add esp,4), on the path
   of every frame, paused or not (READ FROM CODE 0041bd2c-0041bd6f: both branches join at 0041bd2c); FFNx's 1.25.2
   writes in FUN_0041bab3 are at 0041bd3c, 0041bd82, 0041bddd and 0041bde8, not there (stage 0's FFNx list). Chained, not
   replaced: the game's call is made first.
   (Stage 2, under `on`) The canary leaves the first 0x270 bytes of A4's old place alone (the logic records 10-15 grow
   there); the `9e` watch looks at actors 0-14; the headroom line adds the 100- and 60-lists' peaks; two more lines:
   - WAIT: from the first frame where every present actor (009a8894) is finished, with the 100-list empty, an ABSENT
     actor whose finished byte (model state +0x26) is not 1 for 3 seconds is named, once a battle: "everyone finished"
     (0042d808, raised to 15) waits on it, so the battle's next record cannot end. A missed set-up like 0042a5d8's
     shows here at once. Cost: 15 byte reads and a mask read a frame.
   - an action of actor 10 or more built with no target (action_setup_hook, at handler 0x0c): its AI took a target
     from an actor-record value that the game's interpreter fills for actors 0-9 only (STAGE2_PLAN 2.6), once a
     battle. */
#define BLIM_RESULT_COUNT       0x009aeaa0u     /* int: the action's results written (FUN_00436cb5) */
#define BLIM_RECORD_COUNT       0x009aea9cu     /* int: the action's display records written (FUN_00436c66) */
#define BLIM_IN_RECORD          0x00bfd088u     /* byte: the results of the record being played (0042d3cb), unsigned */
#define BLIM_PLAYED_TARGET      0x00bfcde0u     /* signed byte: the played record's one target; 0x0f: several results */
#define BLIM_GAME_REC15_DONE    0x00bfa572u     /* the game's "record 15 + 0x26" (00be119e + 15 * 0x1aec): a byte of the menu draw buffer 00bf70a4 */
#define BLIM_MODEL_POINTERS     0x00bfb2b8u     /* each model slot's holder (spellext.c ADDR_MODEL_POINTERS) */
#define BLIM_FRAME_SITE         0x0041bd60u
#define BLIM_FRAME_NEXT         0x004297b9u
#define BLIM_CANARY_SLICES      16
#define BLIM_CANARY_LINES       64              /* canary lines a run */
#define BLIM_9E_WAIT_MS         2000
#define BLIM_9E_LINES           32              /* `9e` lines a run: one per model slot and script */
#define BLIM_9E_DIFF_LINES      32              /* "record 15 differs" lines a run: one a battle at most */
#define BLIM_HEADROOM_LINES     400
#define BLIM_LIST100_COUNT      0x00c05ebcu     /* (stage 2) the 100-list's count (0042d876 reads it) */
#define BLIM_LIST60_COUNT       0x00be10e8u     /* the 60-list's count */
#define BLIM_ACTORS_PRESENT     0x009a8894u     /* word: the battle's actors (spellext.c ADDR_BATTLE_ACTORS) */
#define BLIM_FINISHED           0x00be119eu     /* model state +0x26: the actor's finished byte (0042d808 reads it), BAT(A1) */
#define BLIM_WAIT_MS            3000
#define BLIM_WAIT_LINES         32
#define BLIM_EMPTY_LINES        32
#define BLIM_TEN_FNS            0x00be10c0u     /* (fix) the 10-list's functions, 10 dwords (005bed16; FFNx effect10_array_fn = 005becf1+0x48) */
#define BLIM_TEN_RUN            0x00c05ec0u     /* (fix) word: the 10-list runner's index (005bed20; FFNx effect10_array_idx = 005becf1+0x32) */
#define BLIM_FADE_FLAGS         0x00be11b6u     /* (fix) model state +0x3e: the fade request bits (0042c32b), BAT(A1) */
#define BLIM_FADE_LINES         32              /* (fix) "fade held" lines a run: one a battle at most */
#define BLIM_TEN_DATA           0x00bf2e70u     /* (stage 4) the 10-list's data, 0x20 a slot (0042c38a writes +4 .. +0xe) */
#define BLIM_TEN_COUNT          0x00bfd0e8u     /* (stage 4) word: the 10-list's count (every access a word, MEASURED) */

static BYTE *blim_canary;                      /* the old places' baseline, one after another */
static DWORD blim_canary_off[BLIM_MOVED_GROUP_COUNT + 1], blim_canary_at;
static int blim_canary_lines, blim_canary_battle;
static BYTE blim_canary_said[BLIM_MOVED_GROUP_COUNT];
static DWORD blim_frame_next;
static int blim_frame_live, blim_battle_open;
static DWORD blim_battles, blim_frames;
static struct blim_peaks blim_peaks_now;
static DWORD blim_9e_since[16], blim_9e_said[BLIM_9E_LINES];
static DWORD blim_peak100, blim_peak60;         /* (stage 2) the lists' peaks this battle */
static DWORD blim_wait_since;                   /* (stage 2) the WAIT line: the frame an absent holder was first seen (0: none) */
static int blim_wait_armed, blim_wait_said, blim_wait_lines, blim_empty_said, blim_empty_lines;
static int blim_9e_lines, blim_headroom_lines, blim_9e_diff_said, blim_9e_diff_lines;
static DWORD blim_fade_held, blim_fade_actors;  /* (fix) this battle: requests held (one per actor per frame), and whose */
static int blim_fade_said, blim_fade_lines;
static WORD blim_fade_delayed;                  /* (stage 4) this battle: actors the gate has held (their order is kept) */
static DWORD blim_fade_split;                   /* (stage 4) this battle: a fade-out handed on before its fade-in */

static void blim_canary_say(int g, long k)
{
    const struct blim_group *gr = &blim_groups[g];

    if (blim_canary_said[g])
        return;
    blim_canary_said[g] = 1;
    blim_canary_battle++;
    if (blim_canary_lines >= BLIM_CANARY_LINES)
        return;
    blim_canary_lines++;
    log_line("more enemies: CANARY (battle %lu): a write into the game's OLD %s: %08lx (offset 0x%lx of its old place %08lx-%08lx) is now %02x: some code still names the old table (no more lines for it this battle%s)",
             blim_battles, gr->what, gr->old_base + (DWORD)k, (DWORD)k, gr->old_base, gr->old_base + gr->old_span,
             ((const BYTE *)gr->old_base)[k], blim_canary_lines == BLIM_CANARY_LINES ? "; this was the run's last canary line" : "");
}

/* The old places from byte `from` of the baseline, `n` bytes. */
static void blim_canary_scan(DWORD from, DWORD n)
{
    int g;

    for (g = 0; g < BLIM_MOVED_GROUP_COUNT && blim_canary; g++) {
        DWORD first = blim_canary_off[g] + blim_canary_from(g, blim_raised);     /* (stage 2) A4: past the grown records */
        DWORD lo = from > first ? from : first;
        DWORD hi = from + n < blim_canary_off[g + 1] ? from + n : blim_canary_off[g + 1];
        long k;

        if (lo >= hi)
            continue;
        k = blim_canary_look((const BYTE *)blim_groups[g].old_base, blim_canary + blim_canary_off[g], lo - blim_canary_off[g], hi - lo);
        if (k >= 0)
            blim_canary_say(g, k);
    }
}

/* (more types, stage 1) The canary over the type tables' old places (their canary spans: never the types-used count 00bf2040
   or the enemy count 00bf2050 beside them, which stay the game's): `take` the baseline (each battle's start), else a full
   look (each frame: 2,587 bytes, and at the battle's end). A byte that changed and is not 0 is a write some code still makes
   into an old place (a missed operand): one line per table a battle, at most BLIM_MT_CANARY_LINES a run. */
static void blim_mt_canary(int take)
{
    DWORD off = 0;
    int t;

    if (!blim_mt_canary_on)
        return;
    for (t = 0; t < BLIM_MT_TABLE_COUNT; t++) {
        const struct blim_mt_table *m = &blim_mt_tables[t];
        DWORD n = m->canary_hi - m->canary_lo;
        long k;

        if (take) {
            copy_bytes(blim_mt_canary_base + off, (const BYTE *)m->canary_lo, (int)n);
            blim_mt_canary_said[t] = 0;
        } else if ((k = blim_canary_look((const BYTE *)m->canary_lo, blim_mt_canary_base + off, 0, n)) >= 0 && !blim_mt_canary_said[t]) {
            blim_mt_canary_said[t] = 1;
            blim_canary_battle++;
            if (blim_mt_canary_lines < BLIM_MT_CANARY_LINES) {
                blim_mt_canary_lines++;
                log_line("more enemies: CANARY (battle %lu): a write into the game's OLD %s: %08lx (offset 0x%lx of its old place %08lx-%08lx) is now %02x: some code still names the old table (more types, stage 1; no more lines for it this battle%s)",
                         blim_battles, m->what, m->canary_lo + (DWORD)k, (DWORD)k, m->canary_lo, m->canary_hi, ((const BYTE *)m->canary_lo)[k],
                         blim_mt_canary_lines == BLIM_MT_CANARY_LINES ? "; this was the run's last such line" : "");
            }
        }
        off += n;
    }
}

/* The script byte actor `a` is at now (its model's script table: model slot 00bf23f2 + a * 0x74, its holder at
   00bfb2b8, +0x68; its record's script +2 and position +0x3c), or 0 when it cannot be read. */
static BYTE blim_opcode_of(int a, int *model, int *script, int *pos)
{
    const BYTE *rec = (const BYTE *)(bat_base[BAT_A1] + (DWORD)a * 0x1aecu);
    DWORD **holder;
    const DWORD *table;
    const BYTE *code;

    *model = *(const signed char *)(bat_base[BAT_A2] + 0x32u + (DWORD)a * 0x74u);
    *script = *(const short *)(rec + 2);
    *pos = rec[0x3c];
    if (*model < 0 || *model >= mt_model_slots || *script < 0 || *script >= 74)   /* (more types, stage 1) 16 slots once moved */
        return 0;
    holder = *(DWORD ***)(MT(T7, BLIM_MODEL_POINTERS) + (DWORD)*model * 4);
    if (!holder || IsBadReadPtr(holder, 4) || !*holder || IsBadReadPtr((const BYTE *)*holder + 0x68 + *script * 4, 4))
        return 0;
    table = (const DWORD *)((const BYTE *)*holder + 0x68);
    code = (const BYTE *)table[*script];
    if (!code || IsBadReadPtr(code + *pos, 1))
        return 0;
    return code[*pos];
}

/* (review r1 m3) At the first frame of a seen `9e` wait on record 15, or at its end with the record still of several
   results: this DLL's record 15 + 0x26 against the game's byte there (00bfa572, the menu draw buffer, which the game's
   own writes of record 15 reach in the plain game). Once a battle. */
static void blim_9e_compare(int a, BYTE done15, int script, const char *when)
{
    BYTE game;

    if (blim_9e_diff_said || blim_9e_diff_lines >= BLIM_9E_DIFF_LINES)
        return;
    game = *(const BYTE *)BLIM_GAME_REC15_DONE;
    if (!blim_9e_differs(done15, game))
        return;
    blim_9e_diff_said = 1;
    blim_9e_diff_lines++;
    log_line("more enemies: record 15 differs from the game's byte (DLL %02x, game %02x at %08lx), actor %d, script %d, %s (battle %lu): %s (DESIGN 4.14: send this line; no more such lines this battle)",
             done15, game, (DWORD)BLIM_GAME_REC15_DONE, a, script, when, blim_battles,
             done15 == 1 ? "this DLL's record says done where the game's byte does not: the script may move on sooner than in the game"
                         : "the game's byte says done where this DLL's record does not: the script may wait where the game's moves on");
}

/* Each frame: a `9e` that has waited on record 15 longer than 2 seconds, said once per model slot and script. */
static void blim_9e_watch(void)
{
    int special = *(const signed char *)BLIM_PLAYED_TARGET, a, model, script, pos, k;
    BYTE done15 = *(const BYTE *)(bat_base[BAT_A1] + 15 * 0x1aecu + 0x26), op;
    DWORD now;

    if (special != 0x0f || done15 == 1) {
        for (a = 0; a < blim_actors_now(); a++) {
            if (blim_9e_since[a] && special == 0x0f)        /* (m3) a seen wait ends: record 15 now done */
                blim_9e_compare(a, done15, *(const short *)(bat_base[BAT_A1] + (DWORD)a * 0x1aecu + 2), "at the end of its wait");
            blim_9e_since[a] = 0;
        }
        return;
    }
    now = GetTickCount() | 1;   /* (0: not waiting) */
    for (a = 0; a < blim_actors_now(); a++) {
        op = blim_opcode_of(a, &model, &script, &pos);
        if (!blim_9e_on_15(special, done15, op)) {
            if (blim_9e_since[a])                           /* (m3) a seen wait ends: the script moved on */
                blim_9e_compare(a, done15, script, "at the end of its wait");
            blim_9e_since[a] = 0;
            continue;
        }
        if (!blim_9e_since[a]) {
            blim_9e_since[a] = now;
            blim_9e_compare(a, done15, script, "at the first frame of its wait");   /* (m3) */
            continue;
        }
        if (now - blim_9e_since[a] <= BLIM_9E_WAIT_MS)
            continue;
        for (k = 0; k < blim_9e_lines && blim_9e_said[k] != ((DWORD)model << 16 | (DWORD)script); k++)
            ;
        if (k < blim_9e_lines || blim_9e_lines >= BLIM_9E_LINES)
            continue;
        blim_9e_said[blim_9e_lines++] = (DWORD)model << 16 | (DWORD)script;
        log_line("more enemies: `9e` WAIT ON RECORD 15 (battle %lu): actor %d (model slot %d) has waited %lu ms at script %d, position %d, for record 15 (the target of a record of several results), which this DLL's table holds as not done; the game's own byte there (%08lx) holds %02x now (DESIGN 4.14: send this line)",
                 blim_battles, a, model, now - blim_9e_since[a], script, pos, (DWORD)BLIM_GAME_REC15_DONE, *(const BYTE *)BLIM_GAME_REC15_DONE);
    }
}

/* (stage 2) Each frame under `on`: an absent actor whose finished byte holds "everyone finished" (0042d808). */
static void blim_wait_watch(void)
{
    BYTE finished[BLIM_ACTORS_ON];
    DWORD present = *(const WORD *)BLIM_ACTORS_PRESENT, now;
    int a, holder;

    for (a = 0; a < BLIM_ACTORS_ON; a++)
        finished[a] = *(const BYTE *)(BAT(A1, BLIM_FINISHED) + (DWORD)a * 0x1aecu);
    if (!blim_wait_armed && blim_wait_setup_done(finished, BLIM_ACTORS_ON, present))
        blim_wait_armed = 1;            /* the set-up is done: every present actor has been finished once */
    holder = blim_wait_armed ? blim_wait_holder(finished, BLIM_ACTORS_ON, present, *(const WORD *)BLIM_LIST100_COUNT) : -1;   /* (stage 3, n1) a word, as the game reads it */
    if (holder < 0) {
        blim_wait_since = 0;
        return;
    }
    now = GetTickCount() | 1;
    if (!blim_wait_since)
        blim_wait_since = now;
    if (now - blim_wait_since <= BLIM_WAIT_MS || blim_wait_said || blim_wait_lines >= BLIM_WAIT_LINES)
        return;
    blim_wait_said = 1;
    blim_wait_lines++;
    log_line("more enemies: WAIT (battle %lu): actor %d is not in the battle (actors %04lx), but its finished byte (model state +0x26) is 00 (not finished, as 0042d808 tests it) for %lu ms while every actor in the battle is finished and the 100-list is empty: the game's \"everyone finished\" (0042d808, raised to 15 actors) waits on it, so the battle's next record cannot end (a set-up this DLL did not raise to actor 14; send this line)",
             blim_battles, holder, present, now - blim_wait_since);
}

/* (stage 2 fix) BLIM_R_FADE_GATE (CALL at 0042e340, in the wrapper 0042e338 that the party loop 0042e275 and the enemy
   loop 0042e3ca call each frame for each actor; written only under `on`, with the kernel half). The wrapper pushes eax
   after `mov ax,[ebp+8]` (0042e33b): only its low word is the actor, which 0042c31c reads as a signed word (0042c31f).
   The actor's request bits are read through the DLL's model state (BAT(A1), moved at DllMain), never the game's old
   place. While the request asks for more 10-list tasks than the list has free slots (the add's own test), the handler
   is not called: the bits stay set and the same loop asks again the next frame; else it is called as the game does.
   (Stage 4) blim_fade_rule: an actor the gate has held this battle keeps its order (a fade-out it asks with a fade-in
   goes first, alone; a fade-in waits while its fade-out task is in the list: stage2fix review m1), and with 7+ rows
   one slot stays free for the summon's direct fades (005c1c1d, 005c1d7b: actor 3, which neither loop passes here).
   cdecl, as the call it replaces (0042e345 `add esp,4`; nothing returned). */
static void __cdecl blim_fade_gate(DWORD actor)
{
    int a = (short)(WORD)actor;

    if (a >= 0 && a < BLIM_ACTORS_ON) {
        BYTE *at = (BYTE *)(BAT(A1, BLIM_FADE_FLAGS) + (DWORD)a * 0x1aecu), flags = *at;
        const DWORD *fns = (const DWORD *)BLIM_TEN_FNS;
        const BYTE *data = (const BYTE *)BLIM_TEN_DATA;
        short run = *(const short *)BLIM_TEN_RUN;
        int delayed = blim_fade_delayed >> a & 1, reserve = blim_rows_now > BLIM_ENEMIES_GAME ? 1 : 0;
        int rule = blim_fade_rule(flags, fns, data, run, a, delayed, reserve);

        if (rule == BLIM_FADE_HOLD) {
            blim_fade_held++;
            blim_fade_actors |= 1u << a;
            blim_fade_delayed |= (WORD)(1u << a);      /* (stage 4) its order is kept from now on, this battle */
            if (!blim_fade_said && blim_fade_lines < BLIM_FADE_LINES) {
                blim_fade_said = 1;
                blim_fade_lines++;
                log_line("more enemies: fade held (battle %lu): the 10-list is full for actor %d's %s (%d task(s) asked, %d of %d slots free%s): it waits and starts when a slot frees (the game would write its task over slot -1 and leave the actor see-through); no more such lines this battle",
                         blim_battles, a, (flags & BLIM_FADE_OUT_BIT) && (flags & BLIM_FADE_IN_BIT) ? "fade-out and fade-in" : flags & BLIM_FADE_IN_BIT ? "fade-in" : "fade-out",
                         blim_fade_need(flags), blim_ten_free(fns, run), BLIM_TEN_SLOTS,
                         reserve ? ", 1 kept for the summon's fades (7+ rows)" : delayed && (flags & BLIM_FADE_IN_BIT) ? ", its fade-out still running" : "");
            }
            return;
        }
        if (rule == BLIM_FADE_OUT_ONLY) {               /* (stage 4) the fade-out first: 0042c31c sees bit 4 clear */
            blim_fade_split++;
            *at = (BYTE)(flags & ~BLIM_FADE_IN_BIT);
            ((void (__cdecl *)(DWORD))blim_fade_next)(actor);
            *at |= BLIM_FADE_IN_BIT;
            return;
        }
        if (delayed && blim_fade_settled(flags, fns, data, a))
            blim_fade_delayed &= (WORD)~(1u << a);
    }
    ((void (__cdecl *)(DWORD))blim_fade_next)(actor);
}

/* (stage 5e) load_scene_hook, when a load begins through the `next` formation's set-up (004382be), before E1's rows are
   reset (battle_limits_scene_load_begin): blim_battle_init_clear does not run at a `next` (the battle goes on), so the AI
   copy's vector entries 10-15 of the last formation are zeroed here, as at a battle's start (PRECHECK_5e 8). The fade gate's
   held actors (blim_fade_delayed) are kept on purpose: an actor number's fade task of the last formation may still be in the
   10-list, and the order the gate keeps is what protects the new enemy of that number. Under `on` only; one line a `next`
   (at most BLIM_NEXT_LINES a run). */
#define BLIM_NEXT_LINES         32
static int blim_next_lines;
static void battle_limits_next_load(DWORD from, DWORD number)
{
    int i;

    if (!blim_raised)
        return;
    for (i = 0; i < AI_EXT_WORDS; i++)
        blim_ai_ext[i] = 0;
    if (blim_next_lines < BLIM_NEXT_LINES) {
        blim_next_lines++;
        log_line("more enemies: next (battle %lu -> %lu): the last formation had %d enemy rows; the AI's entries 10-15 cleared, the fade gate's held actors (%04x) kept",
                 from, number, blim_rows_now, (unsigned)blim_fade_delayed);
    }
}

/* ---- (stage 4) `on`: the direction search, Sense, the death gate (STAGE4_PLAN 4, 6, 8.2) ---- */
#define BLIM_DIR_POOL           0x00dc3c60u     /* word: the cursor's pool of actors (006e5ec3) */
#define BLIM_DIR_LINES          32              /* "the copy gave" lines a run: one a battle at most */
#define BLIM_LOGIC_RECORDS      0x009ab0dcu     /* the AI's actor records (0x68 each; 10-15 grown in place under `on`) */
#define BLIM_SENSE_THRESHOLD    0x005ca115u     /* the imm32 of Sense's max-HP compare 005ca10f (New Threat 2.0 writes it) */
#define BLIM_SENSE_FN_ELEMENT   0x00433510u     /* (a, bit, 0): an element's answer; called at 005ca231 */
#define BLIM_SENSE_FN_MARK      0x00435139u     /* (2, a, 0x16, 0): the sensed mark; called at 005ca2f0 */
#define BLIM_SENSE_FN_MESSAGE   0x005c7d59u     /* (actor, text, flags, args): a message; called at 005ca149 .. 005ca43d */
#define BLIM_SENSE_FN_WAIT      0x00436e5cu     /* (frames, arg): a wait; called at 005ca363 .. 005ca44b */
#define BLIM_WIDE_TARGETS       0x7c00u         /* actors 10-14 in a target mask */
#define BLIM_HUNDRED_DATA       0x00bfb718u     /* the 100-list's data (0x20 a slot): case 0 writes +8 actor, +6 flag (004256d1, 004256e3) */
#define BLIM_DEATH_LINES        32
#define BLIM_SUMMON_LINES       32
static DWORD blim_dir_diffs, blim_dir_copies;   /* this battle: shadow calls that differed; searches the copy answered */
static int blim_dir_said, blim_dir_lines;
static DWORD blim_sense_copies;                 /* this battle */
static DWORD blim_hundred_add = 0x005bec50u;    /* the 100-list add, called as case 0 calls it (FFNx's jump at 60 fps) */
static DWORD blim_deaths_held, blim_deaths_lost;
static int blim_death_said, blim_death_lines;
static DWORD blim_summon_starved;               /* frames actor 3 asked a fade with no free slot */
static int blim_summon_said, blim_summon_lines;
static DWORD blim_peak10;                       /* the 10-list's peak (its count 00bfd0e8, a word) */
static DWORD blim_sense_fn[4] = { BLIM_SENSE_FN_ELEMENT, BLIM_SENSE_FN_MARK, BLIM_SENSE_FN_MESSAGE, BLIM_SENSE_FN_WAIT };    /* (the tests' stubs) */

/* BLIM_R_DIRECTION (CALL at 006e68bd): the game's 006e5e3b(cur, mode, dir), cdecl, its result in ax (the caller stores
   al). The copy answers every search; while the actors that could pass are 10 or fewer (dll_dir_count) the game's own
   routine (its scan raised to 15 by the row 006e5e82) is called too, and ITS answer is used: a difference is a fault of
   the copy, one line a battle. With more, only the copy can hold them (11-14 candidates). */
static DWORD __cdecl blim_dir_search(DWORD cur, DWORD mode, DWORD dir)
{
    const BYTE *points = (const BYTE *)bat_base[BAT_A10];
    struct dir_input in;
    int c = (short)(WORD)cur, m = (short)(WORD)mode, d = (short)(WORD)dir, def, mine, i;
    DWORD game;

    in.pool = *(const WORD *)BLIM_DIR_POOL;
    for (i = 0; i < DIR_POINTS; i++) {
        in.x[i] = *(const short *)(points + i * 8);
        in.y[i] = *(const short *)(points + i * 8 + 2);
    }
    mine = dll_dir_search(&in, c, m, d, &def);
    if (!blim_dir_shadow || dll_dir_count(in.pool, c, m) > DIR_SAFE_MOST) {
        blim_dir_copies++;
        return (WORD)mine;
    }
    game = ((DWORD (__cdecl *)(DWORD, DWORD, DWORD))blim_dir_next)(cur, mode, dir);
    if (def && (WORD)game != (WORD)mine) {
        blim_dir_diffs++;
        if (!blim_dir_said && blim_dir_lines < BLIM_DIR_LINES) {
            char pts[16 * 14 + 1];
            int n = 0;

            blim_dir_said = 1;
            blim_dir_lines++;
            for (i = 0; i < 15; i++)
                n += wsprintfA(pts + n, " %d,%d", in.x[i], in.y[i]);
            log_line("more enemies: the direction search: the copy gave %d, the game's routine %d (cur %d, mode %d, dir %d, pool %04x; points%s): the game's is used (battle %lu; a fault of the copy: send this line; no more such lines this battle)",
                     mine, (short)(WORD)game, c, m, d, in.pool, pts, blim_battles);
        }
    }
    return game;
}

/* struct sense_env: the game's routines (cdecl, the arguments as handler 0x16 pushes them). */
static int32_t blim_sense_actor(void *user)
{
    (void)user;
    return **(const int32_t *const *)BLIM_AI_ACTION_PTR;
}

static uint32_t blim_sense_threshold(void *user)
{
    (void)user;
    return *(const DWORD *)BLIM_SENSE_THRESHOLD;
}

static int32_t blim_sense_element(void *user, int32_t a, uint32_t bit)
{
    (void)user;
    return ((int (__cdecl *)(int, DWORD, DWORD))blim_sense_fn[0])(a, bit, 0);
}

static void blim_sense_mark(void *user, int32_t a)
{
    (void)user;
    ((void (__cdecl *)(int, int, int, int))blim_sense_fn[1])(2, a, 0x16, 0);
}

static void blim_sense_message(void *user, int32_t actor, uint32_t text, uint32_t flags, const uint16_t *args)
{
    (void)user;
    ((void (__cdecl *)(int, DWORD, DWORD, const uint16_t *))blim_sense_fn[2])(actor, text, flags, args);
}

static void blim_sense_wait(void *user, int32_t frames, uint32_t arg)
{
    (void)user;
    ((void (__cdecl *)(int, DWORD))blim_sense_fn[3])(frames, arg);
}

static const struct sense_env blim_sense_env = {
    .user = NULL, .actor = blim_sense_actor, .threshold = blim_sense_threshold, .element = blim_sense_element,
    .mark = blim_sense_mark, .message = blim_sense_message, .wait = blim_sense_wait,
};

/* BLIM_R_SENSE (TABLE 008feea0): handler 0x16, called by 00435d81 with nothing. A target mask (action +0x18) without
   actors 10-14 goes to the game's handler (with New Threat's threshold, whatever else is in it); one with them to the
   copy, over actors 0-14. */
static void __cdecl blim_sense(void)
{
    DWORD mask = (*(const DWORD *const *)BLIM_AI_ACTION_PTR)[6];

    if (!(mask & BLIM_WIDE_TARGETS)) {
        ((void (__cdecl *)(void))blim_sense_next)();
        return;
    }
    blim_sense_copies++;
    dll_sense(&blim_sense_env, (const uint8_t *)BLIM_LOGIC_RECORDS, (const uint8_t *)bat_base[BAT_A5], mask, BLIM_ACTORS_ON);
}

/* BLIM_R_DEATH_ADD: the death gate, through blim_death_stub at the two `call 005becf1` of a disintegrate death. `fn` the
   task pushed (005bbf31), `ebp` the death starter's frame, `ret` the call's return address (it names the site). The
   game's add (the call's own target) unless blim_death_plain says the 10-list is short under `on` with 7+ rows: then
   case 0's plain death, its actor word [ebp+8] and flag byte (sign-extended, as 004256d8 / 004258f5) in the 100-list's
   new slot (nothing written when the add finds it full: PLAN_CHECK m2), and the high half of the result names the
   site's resume point (its `jmp` to the epilogue), where the stub returns. Low half: the add's result (ax is read). */
struct blim_death_site { DWORD ret, resume, flag; };
static struct blim_death_site blim_death_sites[2] = {
    { 0x00425734u, 0x0042576fu, 0x10 },         /* 0042567e(actor, type, flag): call 0042572f, jmp 0042576f */
    { 0x00425951u, 0x0042598cu, 0x0c },         /* 00425890(actor, flag): call 0042594c, jmp 0042598c */
};
static unsigned long long __cdecl blim_death_add(DWORD fn, DWORD ebp, DWORD ret) __asm__("blim_death_add_c") __attribute__((used));
static unsigned long long __cdecl blim_death_add(DWORD fn, DWORD ebp, DWORD ret)
{
    const struct blim_death_site *site = NULL;
    WORD actor, flag;
    short slot;
    int k;

    for (k = 0; k < 2; k++)
        if (blim_death_sites[k].ret == ret)
            site = &blim_death_sites[k];
    if (!site || !blim_death_plain(blim_raised, blim_rows_now, (const DWORD *)BLIM_TEN_FNS, *(const short *)BLIM_TEN_RUN))
        return ((DWORD (__cdecl *)(DWORD))blim_death_next)(fn);
    actor = *(const WORD *)(ebp + 8);
    flag = (WORD)(short)*(const signed char *)(ebp + site->flag);
    slot = (short)((DWORD (__cdecl *)(DWORD))blim_hundred_add)(BLIM_PLAIN_DEATH_FN);
    blim_deaths_held++;
    if (slot >= 0 && slot < BLIM_HUNDRED_SLOTS) {
        *(WORD *)(BLIM_HUNDRED_DATA + (DWORD)slot * 0x20 + 8) = actor;
        *(WORD *)(BLIM_HUNDRED_DATA + (DWORD)slot * 0x20 + 6) = flag;
    } else
        blim_deaths_lost++;
    if (!blim_death_said && blim_death_lines < BLIM_DEATH_LINES) {
        blim_death_said = 1;
        blim_death_lines++;
        log_line("more enemies: death held to plain (battle %lu): actor %d's disintegrate death found %d of %d slots of the 10-list free (%d kept for fades and moves): it plays the plain death%s; no more such lines this battle",
                 blim_battles, (short)actor, blim_ten_free((const DWORD *)BLIM_TEN_FNS, *(const short *)BLIM_TEN_RUN), BLIM_TEN_SLOTS,
                 BLIM_DEATH_KEEP, slot >= 0 && slot < BLIM_HUNDRED_SLOTS ? "" : " (NOT: the 100-list is full too; the death is lost, as the game would lose it)");
    }
    return (unsigned long long)site->resume << 32;
}

/* At 0042572f / 0042594c in place of `call 005becf1` (the task's address pushed before it). Passes the pushed task,
   the caller's EBP (both death starters keep an EBP frame) and the return address; returns as the call would, or, when
   the high half of the answer is not 0, to that address instead (the case's jump to the epilogue, which puts ESP back
   from EBP: the pushed task's slot goes with it). eax as the add left it; ecx / edx the caller does not keep. */
__attribute__((naked)) static void blim_death_stub(void)
{
    __asm__(
        "pushl (%esp)\n"           /* the return address */
        "pushl %ebp\n"             /* the death starter's frame */
        "pushl 12(%esp)\n"         /* the task pushed before the call */
        "call blim_death_add_c\n"
        "addl $12, %esp\n"
        "testl %edx, %edx\n"
        "jz 1f\n"
        "movl %edx, (%esp)\n"      /* resume at the case's jump to the epilogue */
        "1:\n"
        "ret\n"
    );
}

/* ---- (stage 5a) the guard for effects not yet widened, and the lists watched (STAGE5_PLAN 6, PLAN_CHECK M1 / M3) ----
   The rule is the engine's (blim_guard_frame); here are the game's reads it is given and the call it makes. All of it
   only under `on` with both halves in (blim_raised), the guard only in a battle with more than 6 enemy rows. */
#define BLIM_PLAYED_RECORD      0x00bf2a38u     /* signed byte: the display record played (0042cbf9) */
#define BLIM_EFFECT_SEVERAL     0x00bf2e1cu     /* byte: the record played has several results (00427c8b reads it) */
#define BLIM_EFFECT_TARGETS     0x00bfd0f8u     /* word: the effect's targets (00427cf6 passes it) */
#define BLIM_COMMAND_TYPE       0x00be119bu     /* model state +0x23: the action's command type (00427c4e), BAT(A1) */
#define BLIM_EFFECT_NUMBER      0x00be119au     /* model state +0x22: its effect number (00427ca0), BAT(A1) */
#define BLIM_PRL_TARGETS        0x00c05e68u     /* the per-record list's targets (0042de46), BAT(PRL_E68) */
#define BLIM_HUNDRED_FNS        0x00bf2858u     /* the 100-list's routines, 100 dwords (005bec75) */
#define BLIM_SIXTY_FNS          0x00bfb1b0u     /* the 60-list's routines, 60 dwords (005bedb7) */
#define BLIM_SIXTY_DATA         0x00bfc3a0u     /* the 60-list's data, 0x20 a slot (005bedec) */
#define BLIM_RING_KIND          0x00c06428u     /* the display-event ring: 16 kinds (005bfaac) */
#define BLIM_RING_DATA          0x00c06468u     /* its 16 events of 0x14 bytes, the target word first (005bfabc) */
#define BLIM_RING_WRITE         0x00c065a8u     /* its write index (005bfaa4) */
#define BLIM_RING_READ          0x00c065acu     /* its read index (005bfae5) */
#define BLIM_PAUSED             0x00dc0e70u     /* byte: the battle's pause (spellext.c ADDR_PAUSE_TOGGLE) */
#define BLIM_NOT_PAUSED_LATCHED 0x009ad1acu     /* dword: the battle not paused, latched: (00dc0e6c == 0), written at 0041bc38-0041bcf8;
                                                   00dc0e6c is the pause toggle 00dc0e70 copied at 006ce974-006ce97a before 006ce9b7
                                                   flips it, so one frame late at each edge. 0: the frame skips 0042d971 (0041bd9b) */
#define BLIM_CANARY_A           0x00bfb6f8u     /* a failed 100-list add's slot -1 data (00bfb718 - 0x20), 0x18 bytes (00bfb710 named) */
#define BLIM_CANARY_B           0x00bfc380u     /* a failed 60-list add's slot -1 data = the 100-list's slot 99 data, 0x18 bytes */
#define BLIM_SLOT99_FN          0x00bf29e4u     /* the 100-list's slot 99 (KotR's camera writes it unchecked: 00476aab) */
#define BLIM_CANARY_BYTES       0x18
#define BLIM_GUARD_LINES        64              /* guard lines a run: one per effect per battle at most */
#define BLIM_GUARD_SEEN_MOST    16              /* effects a battle the guard remembers having named */
#define BLIM_S5_LINES           32              /* the lists' lines (mismatch, canary, 60-list near full) a run */
#define BLIM_SIXTY_NEAR         50              /* the 60-list's occupied slots that make the "near full" line (the KotR gate) */
static struct blim_guard blim_guard_now;
static DWORD blim_guard_show_fn = 0x005c0158u;  /* the game's show (the tests' stub) */
static int (*blim_own_show)(void);              /* spellext.c: one of its own show features runs (limit_seq, every_target, a state) */
static DWORD blim_guard_fn_show[2], blim_guard_fn_summon, blim_guard_fn_death[BLIM_S5_DEATH_PUSHES];
static DWORD blim_guard_old[4];                 /* 100-list slots holding a show task at the effect step (bits) */
static DWORD blim_guard_shown, blim_guard_effects;      /* this battle: results the guard showed; effects it showed for */
static WORD blim_guard_said[BLIM_GUARD_SEEN_MOST];      /* this battle: (command << 8 | number) + 1 of the effects named */
static int blim_guard_lines;
static DWORD blim_ring_peak, blim_high100, blim_high60, blim_mis100, blim_mis60, blim_canary_s5;
static DWORD blim_sixty_near;                   /* frames the 60-list had BLIM_SIXTY_NEAR or more occupied */
static BYTE blim_canary_a[BLIM_CANARY_BYTES], blim_canary_b[BLIM_CANARY_BYTES];
static int blim_canary_b_ok, blim_s5_said, blim_s5_lines;

/* The code the guard reads, as the exe has it: the pushes it takes its routines from (the show task twice, the
   summon's script task, the seven death cases), and 005c0158's own bytes up to its two event calls (which SpellExt's
   show_hit_event_hook may have chained: not compared). The routines are read live (FFNx's, where it pushes its own). */
static int blim_guard_prereqs(void)
{
    static const BYTE show[] = { 0x55, 0x8b, 0xec, 0x51, 0x0f, 0xbf, 0x05, 0x70, 0x5f, 0xc0, 0x00, 0xba, 0x01, 0x00, 0x00, 0x00,
                                 0x8b, 0x4d, 0x08, 0xd3, 0xe2, 0x23, 0xc2, 0x85, 0xc0, 0x74, 0x0f, 0x6a, 0x06 };
    static const BYTE push4[] = { 0x83, 0xc4, 0x04, 0x89, 0x45, 0xfc, 0xeb, 0x0d, 0x6a, 0x04 };
    const DWORD at[3] = { BLIM_S5_PUSH_SHOW_A, BLIM_S5_PUSH_SHOW_B, BLIM_S5_PUSH_SUMMON };
    int i;

    for (i = 0; i < 3; i++)
        if (*(const BYTE *)at[i] != 0x68)
            goto off;
    for (i = 0; i < BLIM_S5_DEATH_PUSHES; i++)
        if (*(const BYTE *)blim_s5_death_push[i] != 0x68)
            goto off;
    if (!bytes_are(0x005c0158u, show, (int)sizeof show) || !bytes_are(0x005c017au, push4, (int)sizeof push4))
        goto off;
    blim_guard_fn_show[0] = *(const DWORD *)(BLIM_S5_PUSH_SHOW_A + 1);
    blim_guard_fn_show[1] = *(const DWORD *)(BLIM_S5_PUSH_SHOW_B + 1);
    blim_guard_fn_summon = *(const DWORD *)(BLIM_S5_PUSH_SUMMON + 1);
    for (i = 0; i < BLIM_S5_DEATH_PUSHES; i++)
        blim_guard_fn_death[i] = *(const DWORD *)(blim_s5_death_push[i] + 1);
    return 1;
off:
    log_line("more enemies: the guard (stage 5a) is OFF: the game's code it reads (005c0158, the show task's pushes 0042e060 / 0042e0bd, the summon script's 0042dfde, the death starter's seven cases) is not as the exe has it (another mod's patch?): enemies 7-11 get no number from an effect not yet widened");
    return 0;
}

static int blim_guard_is_show(DWORD fn)
{
    return fn && (fn == blim_guard_fn_show[0] || fn == blim_guard_fn_show[1]);
}

static int blim_guard_is_death(DWORD fn)
{
    int i;

    for (i = 0; fn && i < BLIM_S5_DEATH_PUSHES; i++)
        if (fn == blim_guard_fn_death[i])
            return 1;
    return 0;
}

/* The game's memory, as the guard's rule takes it. */
static void blim_guard_read(struct blim_guard_view *v)
{
    const DWORD *fns = (const DWORD *)BLIM_HUNDRED_FNS, *ten = (const DWORD *)BLIM_TEN_FNS;
    const BYTE *list = (const BYTE *)BAT(PRL_E68, BLIM_PRL_TARGETS);
    DWORD w = *(const DWORD *)BLIM_RING_WRITE & 0xfu, r = *(const DWORD *)BLIM_RING_READ & 0xfu;
    int i, n = *(const BYTE *)BLIM_IN_RECORD;

    v->record = *(const signed char *)BLIM_PLAYED_RECORD;
    v->effect = *(const WORD *)BLIM_EFFECT_TARGETS;
    v->results = v->showing = v->dying = 0;
    v->summon_script = 0;
    v->pending = blim_ring_pending(w, r);
    for (i = 0; i < n && i < BLIM_LIST_ENTRIES; i++)
        if (list[i] < 16)
            v->results |= (WORD)(1u << list[i]);
    for (i = 0; i < 100; i++) {
        WORD t = *(const WORD *)(BLIM_HUNDRED_DATA + (DWORD)i * 0x20u + 8);

        if (!fns[i]) {
            blim_guard_old[i >> 5] &= ~(1u << (i & 31));        /* a freed slot: a show there later is new */
            continue;
        }
        if (blim_guard_is_show(fns[i]) && !(blim_guard_old[i >> 5] >> (i & 31) & 1) && t < 16)
            v->showing |= (WORD)(1u << t);
        if (blim_guard_is_death(fns[i]) && t < 16)
            v->dying |= (WORD)(1u << t);
        if (fns[i] == blim_guard_fn_summon)
            v->summon_script = 1;
    }
    for (i = 0; i < BLIM_TEN_SLOTS; i++) {
        WORD t = *(const WORD *)(BLIM_TEN_DATA + (DWORD)i * 0x20u + 8);

        if (blim_guard_is_death(ten[i]) && t < 16)
            v->dying |= (WORD)(1u << t);
    }
    for (; r != w; r = (r + 1) & 0xfu) {       /* events queued, not yet drained (0042de61) */
        DWORD kind = ((const DWORD *)BLIM_RING_KIND)[r];
        WORD t = *(const WORD *)(BLIM_RING_DATA + r * 0x14u);

        if ((kind == 4 || kind == 5 || kind == 6 || kind == 9 || kind == 10) && t < 16)
            v->showing |= (WORD)(1u << t);
    }
}

/* summon_effect_hook (the three calls of 00427c22, script `ec`), before the game's effect step: arm the guard for the
   routine this step starts, or leave it off. */
static __attribute__((unused)) void battle_limits_effect_step(int actor, int (*own)(void))
{
    const DWORD *fns = (const DWORD *)BLIM_HUNDRED_FNS;
    int i, command, number;

    blim_own_show = own;
    if (!blim_raised || !blim_guard_live || actor < 0 || actor >= BLIM_ACTORS_ON || (blim_own_show && blim_own_show())) {
        blim_guard_now.armed = 0;
        return;
    }
    command = *(const BYTE *)(BAT(A1, BLIM_COMMAND_TYPE) + (DWORD)actor * 0x1aecu);
    number = *(const BYTE *)(BAT(A1, BLIM_EFFECT_NUMBER) + (DWORD)actor * 0x1aecu);
    if (blim_guard_arm(&blim_guard_now, blim_s5_guard, BLIM_S5_GUARD_COUNT, blim_rows_now, command, *(const BYTE *)BLIM_EFFECT_SEVERAL,
                       number, *(const signed char *)BLIM_PLAYED_RECORD) != BLIM_GUARD_ARM_ON)
        return;
    for (i = 0; i < 4; i++)
        blim_guard_old[i] = 0;
    for (i = 0; i < 100; i++)               /* the show tasks running now are an earlier record's */
        if (blim_guard_is_show(fns[i]))
            blim_guard_old[i >> 5] |= 1u << (i & 31);
}

/* Each frame (not while paused): the guard's shows. */
static void blim_guard_tick(void)
{
    struct blim_guard_view v;
    WORD now;
    int k, named = 0, key;

    if (!blim_guard_now.armed)
        return;
    /* (review r2 m1) a record change is seen on any frame, before the pause test: 0042d1e5 adds 1 whatever 009ad1ac is,
       0042d1fa puts 0 back only when it is not 0 (0042d1f1), so R+1 may show only on a frame with 009ad1ac 0 */
    if (*(const signed char *)BLIM_PLAYED_RECORD != blim_guard_now.record) {
        blim_guard_now.armed = 0;
        return;
    }
    if (!*(const DWORD *)BLIM_NOT_PAUSED_LATCHED)     /* (review r1) the battle paused (latched): wait */
        return;
    if (blim_own_show && blim_own_show()) {
        blim_guard_now.armed = 0;
        return;
    }
    blim_guard_read(&v);
    if (!(now = blim_guard_frame(&blim_guard_now, &v)))
        return;
    for (k = 10; k < 15; k++)
        if (now >> k & 1) {
            ((short *(__cdecl *)(int))blim_guard_show_fn)(k);
            blim_guard_shown++;
        }
    key = (blim_guard_now.command << 8 | blim_guard_now.number) + 1;
    for (k = 0; k < BLIM_GUARD_SEEN_MOST && blim_guard_said[k]; k++)
        if (blim_guard_said[k] == key)
            named = 1;
    if (named)
        return;
    blim_guard_effects++;
    if (k < BLIM_GUARD_SEEN_MOST)
        blim_guard_said[k] = (WORD)key;
    if (blim_guard_lines < BLIM_GUARD_LINES) {
        blim_guard_lines++;
        log_line("more enemies: effect %02x:%02x (command type, number; battle %lu) showed no hit on actor(s) %04x of 10-14: the DLL showed their results the game's way (number, hurt, death); its picture there comes in a later stage; once per effect a battle",
                 blim_guard_now.command, blim_guard_now.number, blim_battles, now);
    }
}

/* Each frame under `on` (read only; PLAN_CHECK M3): the lists' highest occupied slots, their counts against the slots,
   the ring's pending events, and the two places a failed add writes. One line a battle for each kind. */
static void blim_lists_watch(void)
{
    int h100, h60, n100, n60, pending, k, canary = 0;
    WORD c100 = *(const WORD *)BLIM_LIST100_COUNT, c60 = *(const WORD *)BLIM_LIST60_COUNT;
    const BYTE *a = (const BYTE *)BLIM_CANARY_A, *b = (const BYTE *)BLIM_CANARY_B;
    const char *what = NULL;

    n100 = blim_list_occupied((const DWORD *)BLIM_HUNDRED_FNS, 100, &h100);
    n60 = blim_list_occupied((const DWORD *)BLIM_SIXTY_FNS, 60, &h60);
    pending = blim_ring_pending(*(const DWORD *)BLIM_RING_WRITE, *(const DWORD *)BLIM_RING_READ);
    if (h100 + 1 > (int)blim_high100)
        blim_high100 = (DWORD)(h100 + 1);
    if (h60 + 1 > (int)blim_high60)
        blim_high60 = (DWORD)(h60 + 1);
    if ((DWORD)pending > blim_ring_peak)
        blim_ring_peak = (DWORD)pending;
    if (n60 >= BLIM_SIXTY_NEAR)
        blim_sixty_near++;
    for (k = 0; k < BLIM_CANARY_BYTES && !canary; k++)
        if (a[k] != blim_canary_a[k])
            canary = 1;
    if (*(const DWORD *)BLIM_SLOT99_FN)
        blim_canary_b_ok = 0;               /* slot 99 in use: its data is its task's; a new baseline once it is free */
    else if (!blim_canary_b_ok) {
        copy_bytes(blim_canary_b, b, BLIM_CANARY_BYTES);
        blim_canary_b_ok = 1;
    } else
        for (k = 0; k < BLIM_CANARY_BYTES && !canary; k++)
            if (b[k] != blim_canary_b[k])
                canary = 2;
    if (canary) {
        blim_canary_s5++;
        copy_bytes(blim_canary_a, a, BLIM_CANARY_BYTES);        /* counted once per write */
        if (blim_canary_b_ok)
            copy_bytes(blim_canary_b, b, BLIM_CANARY_BYTES);
        what = canary == 1 ? "CANARY: a failed 100-list add wrote its slot -1 (00bfb6f8-00bfb70f)"
                           : "CANARY: a failed 60-list add wrote its slot -1 (00bfc380-00bfc397, the 100-list's slot 99 data, slot 99 empty)";
    }
    if (n100 != c100) {
        blim_mis100++;
        what = what ? what : "the 100-list's count word differs from its occupied slots";
    }
    if (n60 != c60) {
        blim_mis60++;
        what = what ? what : "the 60-list's count word differs from its occupied slots";
    }
    if (!what || blim_s5_said || blim_s5_lines >= BLIM_S5_LINES)
        return;
    blim_s5_said = 1;
    blim_s5_lines++;
    log_line("more enemies: lists (battle %lu): %s: the 100-list %d occupied (count %u, highest slot %d), the 60-list %d occupied (count %u, highest slot %d); a task may be lost: send this line; no more such lines this battle",
             blim_battles, what, n100, c100, h100, n60, c60, h60);
}

/* (stage 2) action_setup_hook (handler 0x0c), before the game's set-up: an action of actor 10 or more with no target.
   Its AI took the target from an actor-record value (4000+), which the game's interpreter fills for actors 0-9 only
   until stage 3 (STAGE2_PLAN 2.6); the game's no-target path then runs (GUESS: no lock). Once a battle. */
static void battle_limits_action_note(const int *action)
{
    if (!blim_raised || !action || action[0] < BLIM_ACTORS_GAME || (action[6] & 0xffff) || blim_empty_said ||
        blim_empty_lines >= BLIM_EMPTY_LINES)
        return;
    blim_empty_said = 1;
    blim_empty_lines++;
    if (blim_ai_live)           /* (stage 3) the AI fills actors 10-14 now: not that gap */
        log_line("more enemies: actor %d (enemy %d) acts with NO target (command %x, attack %d): the AI is 16 wide, so its script chose no actor (as it could in the game); the game's no-target path plays it (battle %lu; once a battle)",
                 action[0], action[0] - 3, action[3], action[0xb], blim_battles);
    else
    log_line("more enemies: actor %d (enemy %d) acts with NO target (command %x, attack %d): its AI took the target from an actor value the game's AI fills for actors 0-9 only until stage 3 (a `last attacker` or an own-HP test); the game's no-target path plays it (battle %lu; once a battle)",
             action[0], action[0] - 3, action[3], action[0xb], blim_battles);
}

/* (stage 4) Each frame under `on`: actor 3 (the summon's model, faded by 005c1c1d / 005c1d7b directly, not through the
   gate) asking a fade while the 10-list has no free slot: the game would write that task over slot -1. Once a battle. */
static void blim_summon_watch(void)
{
    BYTE flags = *(const BYTE *)(BAT(A1, BLIM_FADE_FLAGS) + 3 * 0x1aecu);

    if (!blim_fade_need(flags) || blim_ten_free((const DWORD *)BLIM_TEN_FNS, *(const short *)BLIM_TEN_RUN))
        return;
    blim_summon_starved++;
    if (blim_summon_said || blim_summon_lines >= BLIM_SUMMON_LINES)
        return;
    blim_summon_said = 1;
    blim_summon_lines++;
    log_line("more enemies: the summon's fade (battle %lu): actor 3 asks a fade (+0x3e %02x) while the 10-list has no free slot: the game's own call writes it over slot -1 (a CANARY line may follow); send this line; no more such lines this battle",
             blim_battles, flags);
}

static void blim_sample(void)
{
    blim_peaks_sample(&blim_peaks_now, *(const DWORD *)BLIM_RESULT_COUNT, *(const DWORD *)BLIM_RECORD_COUNT,
                      *(const BYTE *)BLIM_IN_RECORD);
}

static void __cdecl blim_frame_hook(int arg)
{
    DWORD slice;

    ((void (__cdecl *)(int))blim_frame_next)(arg);
    if (!blim_battle_open)
        return;
    blim_frames++;
    blim_sample();
    if (blim_canary) {
        slice = (blim_canary_off[BLIM_MOVED_GROUP_COUNT] + BLIM_CANARY_SLICES - 1) / BLIM_CANARY_SLICES;
        blim_canary_scan(blim_canary_at, slice);
        blim_canary_at += slice;
        if (blim_canary_at >= blim_canary_off[BLIM_MOVED_GROUP_COUNT])
            blim_canary_at = 0;
    }
    blim_mt_canary(0);          /* (more types, stage 1) */
    blim_9e_watch();
    if (blim_raised) {          /* (stage 2) */
        blim_peaks_lists(&blim_peak100, &blim_peak60, *(const WORD *)BLIM_LIST100_COUNT, *(const WORD *)BLIM_LIST60_COUNT);   /* (stage 4) both words, as the game reads them */
        blim_peaks_lists(&blim_peak10, &blim_peak10, *(const WORD *)BLIM_TEN_COUNT, 0);   /* (stage 4) the 10-list's */
        blim_wait_watch();
        blim_summon_watch();    /* (stage 4) */
        blim_lists_watch();     /* (stage 5a) read only */
        if (!*(const BYTE *)BLIM_PAUSED)
            blim_guard_tick();  /* (stage 5a) */
    }
}

static void blim_watch_ring(void)
{
    if (blim_battle_open)
        blim_peaks_ring(&blim_peaks_now, *(const DWORD *)BLIM_RESULT_COUNT);
}

static void blim_watch_record(void)
{
    if (blim_battle_open)
        blim_sample();
}

/* The battle's line: `seen` at its end (spellext.c's far_exit_hook and wide_battle_end_hook, when they are in): the
   counts' last sample and the canary's last full look first. Not `seen` (at the next battle's start, its end not
   seen): neither, since the game left the battle in between (what other modes write at those addresses, and the
   counts the new battle's start left, are not this battle's); its frame looks stand. */
static void blim_battle_close(const char *why, int seen)
{
    const struct blim_peaks *p = &blim_peaks_now;

    if (blim_state != BLIM_STATE_ON || !blim_battle_open)
        return;
    blim_battle_open = 0;
    if (seen) {
        blim_sample();
        blim_canary_scan(0, blim_canary_off[BLIM_MOVED_GROUP_COUNT]);
        blim_mt_canary(0);      /* (more types, stage 1) */
    }
    if (blim_headroom_lines++ >= BLIM_HEADROOM_LINES)
        return;
    if (blim_raised)            /* (stage 2) the lists, and the enemies this battle had */
        log_line("more enemies: battle %lu lists (%s): the 100-list at most %lu (room 100), the 60-list at most %lu (room 60), the 10-list at most %lu (room 10); fades held %lu actor-frame(s) (actors %04lx: a fade waited for a free 10-list slot), %lu fade-out(s) handed on before their fade-in, the summon's fade without a slot %lu frame(s); deaths held to plain %lu (%lu lost: the 100-list full); the direction search: %lu answered by the copy alone, %lu shadow difference(s)%s; Sense by the copy %lu; enemy rows %d (actors 4-%d)",
                 blim_battles, why, blim_peak100, blim_peak60, blim_peak10, blim_fade_held, blim_fade_actors, blim_fade_split, blim_summon_starved,
                 blim_deaths_held, blim_deaths_lost, blim_dir_copies, blim_dir_diffs, blim_dir_shadow ? "" : " (no shadow: its body differs)",
                 blim_sense_copies, blim_rows_now, 3 + blim_rows_now);
    if (blim_raised)            /* (stage 5a) the effects' line */
        log_line("more enemies: battle %lu effects (%s): the guard showed %lu result(s) on actors 10-14 for %lu effect(s) not yet widened; the display-event ring at most %lu pending (room 15: 16 read as empty); the 100-list's highest slot %lu (of 100), the 60-list's %lu (of 60), %lu frame(s) with 50 or more of its slots taken; count words against occupied slots: %lu / %lu frame(s) differing; canary writes (a failed add's slot -1): %lu",
                 blim_battles, why, blim_guard_shown, blim_guard_effects, blim_ring_peak, blim_high100, blim_high60, blim_sixty_near,
                 blim_mis100, blim_mis60, blim_canary_s5);
    if (blim_ai_live)           /* (stage 3) the AI copies this battle */
        log_line("more enemies: battle %lu AI (%s): %lu script runs by the 16-wide copy, all actors %04lx, the deepest stack %lu bytes (room 512), the longest run %lu steps",
                 blim_battles, why, blim_ai_runs, blim_ai_all(blim_rows_now), blim_ai_deepest, blim_ai_longest);
    log_line("more enemies: battle %lu headroom (%s): results in one action %lu (room 256; the game's 128), display records in one action %lu (room 128; the game's 64), results in one display record %lu (room 256; the game's 78), damage records in one action %lu (room 255; the game's ring 128)%s; %lu frames watched%s; canary: %s%s",
             blim_battles, why, p->results, p->records, p->in_record, p->ring, p->ring_wrapped ? ": THE RING WENT ROUND INSIDE AN ACTION" : "",
             blim_frames, blim_frame_live ? "" : " (the frame call is not chained: no frame looks)",
             blim_canary ? (blim_canary_battle ? "WRITES SEEN (the lines above)" : "no write into an old place") : "off (no memory)",
             blim_9e_lines ? "; `9e` lines this run: see above" : "");
}

static void battle_limits_battle_end(const char *why)
{
    blim_battle_close(why, 1);
}

/* blim_battle_init_clear's end: a new battle. */
static void blim_watch_battle_start(void)
{
    int g;

    if (blim_state != BLIM_STATE_ON)
        return;
    if (blim_battle_open)
        blim_battle_close("said at the next battle's start: its end was not seen", 0);
    blim_battles++;
    blim_frames = 0;
    blim_peaks_now = (struct blim_peaks){ 0 };
    blim_peaks_now.ring_last_results = 0xffffffffu;   /* the first ring call starts an action */
    for (g = 0; g < 16; g++)
        blim_9e_since[g] = 0;
    blim_peak100 = blim_peak60 = 0;
    blim_ai_runs = blim_ai_deepest = blim_ai_longest = 0;      /* (stage 3) */
    blim_wait_since = 0;
    blim_wait_armed = blim_wait_said = blim_empty_said = 0;
    blim_9e_diff_said = 0;
    blim_fade_held = blim_fade_actors = 0;      /* (fix) */
    blim_fade_said = 0;
    blim_fade_delayed = 0;                      /* (stage 4) */
    blim_fade_split = blim_summon_starved = blim_peak10 = 0;
    blim_dir_diffs = blim_dir_copies = blim_sense_copies = blim_deaths_held = blim_deaths_lost = 0;
    blim_dir_said = blim_death_said = blim_summon_said = 0;
    blim_guard_now.armed = 0;                   /* (stage 5a) */
    blim_guard_shown = blim_guard_effects = blim_ring_peak = blim_high100 = blim_high60 = 0;
    blim_mis100 = blim_mis60 = blim_canary_s5 = blim_sixty_near = 0;
    for (g = 0; g < BLIM_GUARD_SEEN_MOST; g++)
        blim_guard_said[g] = 0;
    blim_s5_said = 0;
    blim_canary_b_ok = 0;
    if (blim_raised)
        copy_bytes(blim_canary_a, (const BYTE *)BLIM_CANARY_A, BLIM_CANARY_BYTES);
    blim_canary_battle = 0;
    blim_canary_at = 0;
    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++) {
        blim_canary_said[g] = 0;
        if (blim_canary)
            copy_bytes(blim_canary + blim_canary_off[g], (const BYTE *)blim_groups[g].old_base, (int)blim_groups[g].old_span);
    }
    blim_mt_canary(1);                          /* (more types, stage 1) its baseline */
    blim_battle_open = 1;
}

/* The kernel half applied: the canary's memory and the frame call. */
static void blim_watch_start(void)
{
    static const BYTE before[2] = { 0x6a, 0x01 }, after[3] = { 0x83, 0xc4, 0x04 };
    int g;
    DWORD mt_span = 0;

    for (g = 0; g < BLIM_MOVED_GROUP_COUNT; g++)
        blim_canary_off[g + 1] = blim_canary_off[g] + blim_groups[g].old_span;
    blim_canary = VirtualAlloc(NULL, blim_canary_off[BLIM_MOVED_GROUP_COUNT], MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    for (g = 0; g < BLIM_MT_TABLE_COUNT; g++)   /* (more types, stage 1) the type tables' old places, in a static baseline */
        mt_span += blim_mt_tables[g].canary_hi - blim_mt_tables[g].canary_lo;
    blim_mt_canary_on = blim_mt_live && mt_span <= BLIM_MT_CANARY_BYTES;
    blim_frame_live = bytes_are(BLIM_FRAME_SITE - 2, before, 2) && bytes_are(BLIM_FRAME_SITE + 5, after, 3) &&
                      patch_call_chained(BLIM_FRAME_SITE, BLIM_FRAME_NEXT, (void *)blim_frame_hook, &blim_frame_next);
    log_line("more enemies: the lines: the canary %s%s; the headroom line at each battle's end; the frame call at %08lx %s",
             blim_canary ? "watches the 30 old places (a baseline at each battle's start, a sixteenth of them each frame, all at the end)"
                         : "is OFF (no memory for its baseline)",
             blim_raised ? " (under on, not the first 0x270 bytes of the AI locals' old place: the logic records 10-15 grow there)" : "",
             (DWORD)BLIM_FRAME_SITE, blim_frame_live ? (blim_raised ? "chained (the canary's frame looks, the `9e` watch, the lists' peaks, the WAIT watch)" : "chained (the canary's frame looks, the `9e` watch)")
                                                     : "NOT chained (the code there is not the game's): no `9e` watch, the canary looks only at each battle's end");
    if (blim_mt_live)       /* (more types, stage 1) */
        log_line("more enemies: the canary %s",
                 blim_mt_canary_on ? "also watches the 8 type tables' old places (2,587 bytes: a baseline at each battle's start, a full look each frame and at the end)"
                                   : "does NOT watch the type tables' old places (their spans pass its baseline: a fault of this build)");
}
