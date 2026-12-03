/* sense_iface.h - the shared interface of the stage-4 test of the SENSE copy (more enemies, SpellExt). The DLL compiles
   this same file (src/sense_iface.h is a byte copy; run_tests.sh compares them).

   Two sides implement the function declared at the end, from this header and STAGE4_PLAN.md section 6 alone:
     ref_sense  the REFERENCE MODEL (the oracle agent): the game's handler 0x16, FUN_005ca093, transcribed from its
                DISASSEMBLY (stage4/scan/sense_005ca093.dis), with its actor loops' bound and its array as parameters;
     dll_sense  the COPY the DLL ships (src/sense_copy.inc, SENSE COPY PURE; diff/sense_side.c includes it unchanged).
   Both call the game's routines through struct sense_env, so a test compares the two call traces. Nothing of the game's
   code is executed (the user's rule).

   The game's handler (READ FROM CODE 005ca093-005ca464; called by 00435d81 with no argument; the targets are the dword
   at action +0x18, the action block *0099ce0c):
     - the logic records: 009ab0dc + a * 0x68 (records 10-15 follow in place under `on`): +0x30 dword max HP (the first
       loop's compare, unsigned, with the imm32 at 005ca115: 0x7530 in the exe, New Threat 2.0 writes 0xffff), +0x24 word
       the enemy's type, +9 byte level, +0x2c / +0x30 / +0x28 / +0x2a words HP, max HP, MP, max MP;
     - the timers A5 (moved: bat_base[BAT_A5]), a * 0x44 + 0xf: the instance letter byte (0xff: none);
     - 00433510(a, 1 << e, 0): an element's answer for actor a, a weakness when it is below 3 (signed);
     - 00435139(2, a, 0x16, 0): the actor's sensed mark; 005c7d59(action[0], text, flags, args): a message, args the
       handler's word buffer (8 bytes in the game); 00436e5c(frames, arg): a wait.
   The game's loops run over actors 0-9 with an array of 10 (`actors` = 10 here); the DLL's copy runs over 0-14 with 16
   (`actors` = 15). With the target mask's bits 10-15 clear, both are the same routine.
   The message 0x76 ("no target sensed") passes the game's buffer UNINITIALISED: its argument words are not compared.

   Plain C99, no Windows header, no C runtime beyond <stdint.h>. Nothing here names a character. */
#ifndef SENSE_IFACE_H
#define SENSE_IFACE_H

#include <stdint.h>

#define SENSE_ACTORS_MOST   16
#define SENSE_RECORD        0x68    /* a logic record */
#define SENSE_TIMER         0x44    /* an A5 record */
#define SENSE_ARGS          4       /* the words of the buffer the handler writes (ebp-0x40 .. -0x3a) */

/* The game's routines, as the handler calls them (cdecl; the arguments as it pushes them). `user` is the caller's. */
struct sense_env {
    void *user;
    int32_t (*actor)(void *user);                                   /* action[0], read again before each message */
    uint32_t (*threshold)(void *user);                              /* the dword at 005ca115 now (read at each compare) */
    int32_t (*element)(void *user, int32_t a, uint32_t bit);        /* 00433510(a, bit, 0) */
    void (*mark)(void *user, int32_t a);                            /* 00435139(2, a, 0x16, 0) */
    void (*message)(void *user, int32_t actor, uint32_t text, uint32_t flags, const uint16_t *args);  /* 005c7d59 */
    void (*wait)(void *user, int32_t frames, uint32_t arg);         /* 00436e5c(frames, arg) */
};

/* The handler over actors 0 .. actors - 1 (1-16); records: 009ab0dc; timers: A5; mask: the action's target dword. */
void dll_sense(const struct sense_env *env, const uint8_t *records, const uint8_t *timers, uint32_t mask, int actors);
void ref_sense(const struct sense_env *env, const uint8_t *records, const uint8_t *timers, uint32_t mask, int actors);

#endif
