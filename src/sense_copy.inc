/* sense_copy.inc - SENSE COPY PURE (Breaking Limits, `more_enemies = on`, stage 4; tools/work/more_enemies/stage4/
   STAGE4_PLAN.md 6): the DLL's copy of the game's Sense handler (action handler 0x16, FUN_005ca093) with its per-actor
   weakness array 16 long (the game's: 10 dwords at [ebp-0x38]) and its three actor loops over `actors` (the DLL: 15).
   Written from the listing (stage4/scan/sense_005ca093.dis), every instruction read; sense_iface.h states the routine.
   The max-HP threshold is read from the live code at each compare (New Threat 2.0 writes it: 005ca115).

   No Windows call, no game address, no C runtime beyond <stdint.h>: battle_limits_dll.inc includes it and gives it the
   live tables and the game's routines (struct sense_env); the stage-4 test compiles this same text (diff/sense_side.c).
   Nothing here names a character. */
/* SENSE COPY PURE BEGIN */
#include "sense_iface.h"

static uint32_t sensec_rd(const uint8_t *p, int n)
{
    uint32_t v = 0;
    int k;

    for (k = 0; k < n; k++)
        v |= (uint32_t)p[k] << 8 * k;
    return v;
}

#define SENSE_TYPES 11      /* (more types, stage 2a) the types met a Sense remembers: a battle holds up to 11 (the game: 3) */

void dll_sense(const struct sense_env *env, const uint8_t *records, const uint8_t *timers, uint32_t mask, int actors)
{
    int32_t types[SENSE_TYPES] = { -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1 };   /* 005ca0c2: the types met, -1 free; (more types,
                                                       stage 2a) 11 places, not the game's 3: a battle holds up to 11 types */
    uint32_t weak[SENSE_ACTORS_MOST];               /* [ebp+a*4-0x38]: each target's weaknesses */
    uint16_t args[8] = { 0 };                       /* [ebp-0x40]: the message words */
    uint32_t flags = 0x20, weak_n = 0, count = 0;   /* [ebp-0x10], [ebp-0x58], [ebp-0x4c] */
    int32_t interval;
    int i, k, e;

    if (actors > SENSE_ACTORS_MOST)
        actors = SENSE_ACTORS_MOST;
    for (i = 0; i < actors; i++)                    /* 005ca0de: a target of max HP at or past the threshold is dropped */
        if ((mask & 1u << i) && sensec_rd(records + i * SENSE_RECORD + 0x30, 4) >= env->threshold(env->user))
            mask &= ~(1u << i);
    if (!mask) {                                    /* 005ca131: message 0x76, nothing sensed */
        env->message(env->user, env->actor(env->user), 0x76, flags, args);
        return;
    }
    for (i = 0; i < actors; i++) {                  /* 005ca156 */
        uint32_t type;

        weak[i] = 0;
        if (!(mask & 1u << i))
            continue;
        type = sensec_rd(records + i * SENSE_RECORD + 0x24, 2);
        for (k = 0; k < SENSE_TYPES && (uint32_t)types[k] != type; k++)
            ;
        if (k == SENSE_TYPES) {                     /* a type not met yet: kept if a place is free, its weaknesses read */
            for (k = 0; k < SENSE_TYPES; k++)
                if (types[k] == -1) {
                    types[k] = (int32_t)type;
                    break;
                }
            for (e = 0; e < 16; e++)                /* 005ca208 */
                if (env->element(env->user, i, 1u << e) < 3) {
                    weak[i] |= 1u << e;
                    weak_n++;
                }
        }
        count++;                                    /* 005ca263: every target counts */
    }
    interval = count <= 1 ? 60 : 90;                /* 005ca271 */
    if (weak_n + count * 2)
        interval /= (int32_t)(weak_n + count * 2);  /* 005ca29a idiv */
    if (interval < 4)
        interval = 4;
    for (i = 0; i < actors; i++) {                  /* 005ca2ad */
        const uint8_t *rec = records + i * SENSE_RECORD;
        uint8_t letter;

        if (!(mask & 1u << i))
            continue;
        env->mark(env->user, i);
        args[0] = (uint16_t)i;
        args[1] = 0xffff;
        letter = timers[i * SENSE_TIMER + 0xf];
        if (letter != 0xff)
            args[1] = letter;
        args[2] = rec[9];
        env->message(env->user, env->actor(env->user), 0x74, flags, args);
        env->wait(env->user, interval, 0x2d7);
        args[0] = (uint16_t)sensec_rd(rec + 0x2c, 2);
        args[1] = (uint16_t)sensec_rd(rec + 0x30, 2);
        args[2] = (uint16_t)sensec_rd(rec + 0x28, 2);
        args[3] = (uint16_t)sensec_rd(rec + 0x2a, 2);
        env->message(env->user, env->actor(env->user), args[3] ? 0x75 : 0x72, 1, args);     /* 005ca3b5 neg / sbb */
        env->wait(env->user, interval, 0);
        for (e = 0; e < 16; e++)                    /* 005ca3f3 */
            if (weak[i] & 1u << e) {
                args[0] = (uint16_t)(e + 0x5d);
                env->message(env->user, env->actor(env->user), 0x6d, 1, args);
                env->wait(env->user, interval, 0);
            }
        flags = 1;                                  /* 005ca455 */
    }
}
/* SENSE COPY PURE END */
