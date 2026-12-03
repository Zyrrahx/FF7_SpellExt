/* dir_iface.h - the shared interface of the stage-4 differential test of the cursor's DIRECTION SEARCH (more enemies,
   SpellExt). The DLL compiles this same file (src/dir_iface.h is a byte copy; run_tests.sh compares them).

   Two sides implement the functions declared at the end, from this header and STAGE4_PLAN.md sections 4-5 alone:
     ref_*  the REFERENCE MODEL (the oracle agent): the game's FUN_006e5e3b transcribed from its DISASSEMBLY
            (stage4/scan/direction_006e5e3b.dis, jump table 006e61f7), with the game's scan bound and its array size
            as parameters. Nothing of the game's code is executed (the user's rule): the model is a model.
     dll_*  the COPY the DLL ships (src/dir_copy.inc, DIR COPY PURE; diff/copy_side.c includes it unchanged).

   The game's routine (READ FROM CODE 006e5e3b-006e6216; its only caller 006e68bd pushes three dwords whose LOW WORDS
   are the arguments: cur = the byte 00dc3c94, mode = the byte 00dc3c90, dir = the word at [ebp-0x10]; the result's low
   byte is stored into 00dc3c94):
     cx, cy = point[cur]                                   (movsx words; the screen aim points A10, +0 x, +2 y)
     n = 0
     for i = 0 .. ids_most - 1 (the game: 12, 006e5e82 `cmp edx,0xc`; under `on` the row makes it 15):
         skip i == cur; mode == 1: skip i > 2; mode == 2: skip i < 3; skip unless pool bit i (the word 00dc3c60)
         tx, ty = point[i]; adx = |cx - tx|, ady = |cy - ty|   (32-bit, from sign-extended words)
         dir (jump table, read as an unsigned dword after movsx of the word; dir > 7 unsigned: the pass flag keeps its
         last value, uninitialised on the first candidate)
           0: adx <= ady && cy >= ty     1: cy >= ty && cx <= tx
           2: adx >= ady && cx <= tx     3: cy <= ty && cx <= tx
           4: adx <= ady && cy <= ty     5: cy <= ty && cx >= tx
           6: adx >= ady && cx >= tx     7: cy >= ty && cx >= tx
         pass: ids[n] = i, xs[n] = tx, ys[n] = ty, n++    (three stack arrays of `arrays` words; the game: 10)
     if n == 0: return cur (its whole low word)
     best = 0x7d00
     for k < n: d = (int16_t)((|cx - xs[k]| + |cy - ys[k]|) >> 1); if d < best (signed words): best = d, res = ids[k]
     return res                    (uninitialised in the game when no d < 0x7d00; the lowest k wins a tie: strict <)

   DEFINED cases: a result is DEFINED when the game's routine with these bounds would return a value fixed by its
   inputs. NOT defined (`*defined = 0`):
     - cur outside 0-15 (the points table has 16 entries once moved; both sides return cur);
     - dir outside 0-7 as an unsigned value (both sides return cur: the copy takes no candidate);
     - an (arrays + 1)th candidate (the game writes past its frame; the copy, with 16, never meets this at 15 IDs);
     - n > 0 and no d < 0x7d00 (the game returns an uninitialised word; both sides return cur).
   A defined result is the same on both sides, by construction of the test.

   The safe test (plan 4.2 step 2): the number of actors i in 0-14 with i != cur, the side test of `mode` and pool bit i,
   ignoring the direction. While it is 10 or less the game's routine (scan 15, arrays 10) cannot overflow, so the DLL
   calls the game's routine (its answer is the one used) and compares the copy with it.

   Plain C99, no Windows header, no C runtime beyond <stdint.h>. Compiles with gcc -m32 (tests) and mingw (DLL).
   Nothing here names a character. */
#ifndef DIR_IFACE_H
#define DIR_IFACE_H

#include <stdint.h>

#define DIR_POINTS          16      /* screen aim points once moved (A10: 16 entries of 8 bytes: +0 x, +2 y) */
#define DIR_IDS_GAME        12      /* the game's scan bound (006e5e82 `cmp edx,0xc`) */
#define DIR_IDS_WIDE        15      /* under `on` (the row raises it to 0x0f): actors 0-14 */
#define DIR_ARRAYS_GAME     10      /* the game's three stack arrays: ids [ebp-0x64], xs [ebp-0x50], ys [ebp-0x14] */
#define DIR_ARRAYS_WIDE     16      /* the copy's arrays */
#define DIR_FAR             0x7d00  /* the distance the search starts from (006e6174) */
#define DIR_SAFE_MOST       10      /* the safe test's bound: at most this many possible candidates */

/* The inputs of one search: the 16 points as the game reads them (signed words) and the pool word 00dc3c60. */
struct dir_input {
    int16_t x[DIR_POINTS];
    int16_t y[DIR_POINTS];
    uint16_t pool;
};

/* ---- the COPY (src/dir_copy.inc): scan 15 IDs, arrays of 16 ----
   cur, mode, dir: the LOW WORDS of the three arguments, sign-extended (the caller passes (int16_t) values).
   Returns the result word as the game's ax would hold it (0-14 for a candidate, else cur's word); *defined as above. */
int dll_dir_search(const struct dir_input *in, int cur, int mode, int dir, int *defined);

/* The safe test's count (plan 4.2 step 2): actors 0-14, i != cur, the side test of mode, pool bit i. */
int dll_dir_count(uint16_t pool, int cur, int mode);

/* ---- the REFERENCE MODEL (oracle/ref_direction.c, the oracle agent) ----
   The game's routine with scan bound ids_most (12 or 15) and array size arrays (10 or 16); same conventions. */
int ref_dir(const int16_t x[DIR_POINTS], const int16_t y[DIR_POINTS], uint16_t pool, int cur, int mode, int dir,
            int ids_most, int arrays, int *defined);

#endif
