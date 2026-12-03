/* dir_copy.inc - DIR COPY PURE (Breaking Limits, `more_enemies = on`, stage 4; tools/work/more_enemies/stage4/
   STAGE4_PLAN.md 4): the DLL's copy of the target cursor's direction search FUN_006e5e3b, with its three stack arrays
   16 long (the game's: 10) and its scan over actors 0-14 (the game's: 0-11). Written from the listing
   (stage4/scan/direction_006e5e3b.dis; jump table 006e61f7 read from the exe: 006e5f17 006e604b 006e5fb1 006e60b2
   006e5f64 006e60ed 006e5ffe 006e6080 for dir 0-7), every instruction read. dir_iface.h states the routine, the cases
   the game leaves undefined and what both sides do there.

   No Windows call, no game address, no C runtime beyond <stdint.h>: battle_limits_dll.inc includes it and gives it the
   live points and pool; the stage-4 differential test compiles this same text (diff/copy_side.c). Nothing here names a
   character. */
/* DIR COPY PURE BEGIN */
#include "dir_iface.h"

static int dirc_abs(int v)
{
    return v < 0 ? -v : v;
}

/* The game's side tests (006e5e8b-006e5ed8): i is skipped when it is cur, past the party in mode 1, the party in mode 2,
   or not in the pool. `cur`, `mode`: sign-extended words, as the game's movsx reads them. */
static int dirc_takes(uint16_t pool, int cur, int mode, int i)
{
    if (i == cur)
        return 0;
    if (mode == 1 && i > 2)
        return 0;
    if (mode == 2 && i < 3)
        return 0;
    return (pool >> i & 1) != 0;
}

/* Does the point (tx, ty) pass direction `dir` (0-7) from (cx, cy)? The jump table's eight cases (006e5f17-006e6122). */
static int dirc_passes(int dir, int cx, int cy, int tx, int ty)
{
    int adx = dirc_abs(cx - tx), ady = dirc_abs(cy - ty);

    switch (dir) {
    case 0: return adx <= ady && cy >= ty;      /* 006e5f17 */
    case 1: return cy >= ty && cx <= tx;        /* 006e604b */
    case 2: return adx >= ady && cx <= tx;      /* 006e5fb1 */
    case 3: return cy <= ty && cx <= tx;        /* 006e60b2 */
    case 4: return adx <= ady && cy <= ty;      /* 006e5f64 */
    case 5: return cy <= ty && cx >= tx;        /* 006e60ed */
    case 6: return adx >= ady && cx >= tx;      /* 006e5ffe */
    default: return cy >= ty && cx >= tx;       /* 7: 006e6080 */
    }
}

int dll_dir_count(uint16_t pool, int cur, int mode)
{
    int i, n = 0;

    for (i = 0; i < DIR_IDS_WIDE; i++)
        n += dirc_takes(pool, cur, mode, i);
    return n;
}

/* The search (006e5e3b-006e61f6) with scan 0-14 and arrays of 16 (15 candidates at most). */
int dll_dir_search(const struct dir_input *in, int cur, int mode, int dir, int *defined)
{
    int16_t ids[DIR_ARRAYS_WIDE], xs[DIR_ARRAYS_WIDE], ys[DIR_ARRAYS_WIDE];
    int i, k, n = 0, cx, cy, best = DIR_FAR, res = cur, found = 0;

    *defined = 1;
    if (cur < 0 || cur >= DIR_POINTS || (uint32_t)dir > 7u) {      /* undefined in the game: no move */
        *defined = 0;
        return cur;
    }
    cx = in->x[cur];
    cy = in->y[cur];
    for (i = 0; i < DIR_IDS_WIDE; i++) {
        if (!dirc_takes(in->pool, cur, mode, i) || !dirc_passes(dir, cx, cy, in->x[i], in->y[i]))
            continue;
        ids[n] = (int16_t)i;
        xs[n] = in->x[i];
        ys[n] = in->y[i];
        n++;
    }
    if (n == 0)
        return cur;                                 /* 006e616e: mov ax,[ebp+8] */
    for (k = 0; k < n; k++) {
        int d = (int16_t)(uint16_t)((uint32_t)(dirc_abs(cx - xs[k]) + dirc_abs(cy - ys[k])) >> 1);    /* 006e61c6 sar, 006e61c8 word */

        if (d < best) {                             /* 006e61d4 cmp / jge: strict, the lowest k wins a tie */
            best = d;
            res = ids[k];
            found = 1;
        }
    }
    if (!found) {                                   /* the game returns an uninitialised word here */
        *defined = 0;
        return cur;
    }
    return res;
}
/* DIR COPY PURE END */
