/* ai_copy.inc - AI COPY PURE (Breaking Limits, `more_enemies = on`, stage 3; tools/work/more_enemies/stage3/
   STAGE3_PLAN.md): the DLL's copies of the game's AI interpreter 005d7fe4 (with its private helpers 005d7cf0-005d94c3),
   the AI runner 005c86e0 and action handler 0x11 005c9f5a, made 16 wide by one rule (ai_iface.h):
     - every loop over actors 0-9 visits the actors of `all`, ascending (a loop's own mask test kept);
     - the push of a per-actor value walks 15 down to 0 under the same test (the game: 9 down to 0);
     - every 0x3ff "all actors" is `all`;
     - vector entries 0-9 stay where the game has them in the action block; 10-15 live in ext[].
   With all == 0x3ff this is the game's code step for step: the same bytes written in the action block (the AI's
   workspace, which the game reads back: handler 0x11 re-reads +0x10 and +0x18), in the same order, and the same calls
   with the same arguments. ext[] is then never read or written.

   Written from the listing (stage3/decomp/DIS_005d7cf0.txt, DIS_005c86e0.txt, DIS_005c9f5a.txt; 005c8041 and
   005d1960 from the exe's objdump), every instruction read; each routine names the addresses it copies. No Windows
   call, no game address, no C runtime beyond <stdint.h>: battle_limits_dll.inc includes it and gives it the live
   tables and the game's routines (struct ai_env); the stage-3 differential test compiles this same text
   (diff/copy_side.c).

   Where the game's behaviour is undefined the run stops (done = 1) with an ai_iface.h fault bit: a stack byte outside
   the action block (AI_F_STACK), an AI address outside the tables (AI_F_MEM), division by 0 (AI_F_DIV0: the game
   faults), opcode a0 popping a 19th value (AI_F_A0: past what lands in its own frame), a script byte past
   script_room (AI_F_CODE), the step cap (AI_F_STEPS). A load of size 4-15 (the game: an uninitialised word) gives 0,
   sets AI_F_UNDEF and goes on. Nothing here names a character. */
/* AI COPY PURE BEGIN */
#include "ai_iface.h"

#define AIC_STOPS       (AI_F_STACK | AI_F_CODE | AI_F_MEM | AI_F_DIV0 | AI_F_A0 | AI_F_STEPS)
#define AIC_A0_FRAME    17      /* opcode a0's array: 17 dwords at ebp-0x1ac; its 18th value lands on the count (ebp-0x168) */
#define AIC_LOCALS      0       /* 005d7df2's three blocks */
#define AIC_GLOBALS     1
#define AIC_RECORD      2

/* An observer of every run (the DLL's lines): called after each step (end 0) and once at the run's end (end 1). It
   reads the state only. NULL in the test (and until the DLL sets it). */
static void (*aic_watch)(const struct ai_state *s, int end);
/* (hp battle) A word of memory read, or written: a party member's HP can need more than 16 bits. NULL: as written below. */
static uint32_t (*aic_word_read)(const uint8_t *p);
static void (*aic_word_write)(uint8_t *p, uint32_t value);

static int aic_halted(const struct ai_state *s)
{
    return (s->faults & AIC_STOPS) != 0;
}

static void aic_fault(struct ai_state *s, uint32_t bit)
{
    s->faults |= bit;
    if (bit & AIC_STOPS)
        s->done = 1;
}

/* ---- the workspace: the action block, read again at each use as the game reads [00c3f330 + n] ---- */
static uint32_t aic_get(const struct ai_state *s, int at)
{
    const uint8_t *p = s->action + at;

    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static void aic_set(struct ai_state *s, int at, uint32_t v)
{
    uint8_t *p = s->action + at;

    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
    p[2] = (uint8_t)(v >> 16);
    p[3] = (uint8_t)(v >> 24);
}

static uint32_t aic_get16(const struct ai_state *s, int at)
{
    return (uint32_t)s->action[at] | (uint32_t)s->action[at + 1] << 8;
}

static void aic_set16(struct ai_state *s, int at, uint32_t v)
{
    s->action[at] = (uint8_t)v;
    s->action[at + 1] = (uint8_t)(v >> 8);
}

#define AIC_KIND(p)     (AI_WS_KIND + 4 * (p))          /* p: 0 = operand A, 1 = B */
#define AIC_SIZE(p)     (AI_WS_SIZE + 4 * (p))
#define AIC_MASK(p)     (AI_WS_MASK + 2 * (p))

/* Vector entry i of operand p: 0-9 in the block (+0x2c + p * 0x28 + 4i), 10-15 in ext[6p + i - 10]. */
static uint32_t aic_vec(const struct ai_state *s, int p, int i)
{
    if (i < AI_GAME_ACTORS)
        return aic_get(s, AI_WS_VEC_A + p * (AI_WS_VEC_B - AI_WS_VEC_A) + 4 * i);
    return s->ext[6 * p + i - AI_GAME_ACTORS];
}

static void aic_vec_set(struct ai_state *s, int p, int i, uint32_t v)
{
    if (i < AI_GAME_ACTORS)
        aic_set(s, AI_WS_VEC_A + p * (AI_WS_VEC_B - AI_WS_VEC_A) + 4 * i, v);
    else
        s->ext[6 * p + i - AI_GAME_ACTORS] = v;
}

/* The rule: actor i (0-15) takes part when it is one of `all` (the game: i < 10). */
static int aic_in(const struct ai_state *s, int i)
{
    return (s->all >> i) & 1;
}

/* ---- the script ---- */
static uint32_t aic_code(struct ai_state *s, uint32_t at)
{
    if (at >= s->script_room) {
        aic_fault(s, AI_F_CODE);
        return 0;
    }
    return s->script[at];
}

/* 005d8e63: the next two script bytes, little-endian (PC written after each). */
static uint32_t aic_fetch_word(struct ai_state *s)
{
    uint32_t lo, hi;

    lo = aic_code(s, aic_get(s, AI_WS_PC));
    aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
    hi = aic_code(s, aic_get(s, AI_WS_PC));
    aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
    return lo | hi << 8;
}

/* ---- the stack: a byte at action + 0x7c + SP ---- */
static int aic_stack_ok(int32_t sp)
{
    return sp >= -AI_WS_STACK && sp < AI_ACTION_BYTES - AI_WS_STACK;
}

/* 005d8fc7's step: SP - 1 written, then the byte there. */
static void aic_push_byte(struct ai_state *s, uint32_t b)
{
    int32_t sp = (int32_t)(aic_get(s, AI_WS_SP) - 1);

    aic_set(s, AI_WS_SP, (uint32_t)sp);
    if (!aic_stack_ok(sp)) {
        aic_fault(s, AI_F_STACK);
        return;
    }
    s->action[AI_WS_STACK + sp] = (uint8_t)b;
}

/* 005d9208's step: the byte at SP, then SP + 1 written. */
static uint32_t aic_pop_byte(struct ai_state *s)
{
    int32_t sp = (int32_t)aic_get(s, AI_WS_SP);
    uint32_t b;

    if (!aic_stack_ok(sp)) {
        aic_fault(s, AI_F_STACK);
        return 0;
    }
    b = s->action[AI_WS_STACK + sp];
    aic_set(s, AI_WS_SP, (uint32_t)sp + 1);
    return b;
}

/* 005d8fc7(size, value): 3, 2 or 1 bytes (size 0 and 1: one), the low byte first (it lands highest); 4-15 nothing. */
static void aic_push_bytes(struct ai_state *s, uint32_t size, uint32_t v)
{
    switch (size) {
    case 3:
        aic_push_byte(s, v & 0xff);
        v >>= 8;
        if (aic_halted(s))
            return;
        /* fall through */
    case 2:
        aic_push_byte(s, v & 0xff);
        v >>= 8;
        if (aic_halted(s))
            return;
        /* fall through */
    case 0:
    case 1:
        aic_push_byte(s, v & 0xff);
        break;
    default:
        break;
    }
}

/* 005d9208(size): 3, 2 or 1 bytes, the first popped the highest; 4-15: 0, nothing popped. */
static uint32_t aic_pop_bytes(struct ai_state *s, uint32_t size)
{
    uint32_t v = 0;

    switch (size) {
    case 3:
        v |= aic_pop_byte(s);
        if (aic_halted(s))
            return 0;
        /* fall through */
    case 2:
        v = v << 8 | aic_pop_byte(s);
        if (aic_halted(s))
            return 0;
        /* fall through */
    case 0:
    case 1:
        v = v << 8 | aic_pop_byte(s);
        return aic_halted(s) ? 0 : v;
    default:
        return 0;
    }
}

/* 005d8ecf(type): the operand A, by the type's high nibble: 0 its value (size = the low nibble), 1 its value as 2
   bytes, 2 one value per actor of its mask (the highest actor first; the game: 9 down to 0), then the mask word; then
   the type byte (3-15: only the type byte). */
static void aic_push_typed(struct ai_state *s, uint32_t type)
{
    int32_t kind = (int32_t)type >> 4;
    uint32_t size = type & 0xf;
    int i;

    if (kind == 0) {
        aic_push_bytes(s, size, aic_vec(s, 0, 0));
    } else if (kind == 1) {
        aic_push_bytes(s, 2, aic_vec(s, 0, 0));
    } else if (kind == 2) {
        for (i = AI_WIDE_ACTORS - 1; i >= 0 && !aic_halted(s); i--)       /* 005d8f30: i = 10 .. 1, entry i - 1 */
            if (aic_in(s, i) && (aic_get16(s, AIC_MASK(0)) >> i & 1))
                aic_push_bytes(s, size, aic_vec(s, 0, i));
        if (!aic_halted(s))
            aic_push_bytes(s, 2, aic_get16(s, AIC_MASK(0)));
    }
    if (!aic_halted(s))
        aic_push_byte(s, type);
}

/* 005d9099(p): pops a typed value into operand p. Its kind (high nibble) and size (low nibble) are written; kind 0:
   the mask = all (005d9123; the game 0x3ff), one value for every actor of the rule (005d914b); kind 1: 2 bytes into
   entry 0, the mask kept; kind 2: the mask word, then a value for each actor of the rule in it, lowest first
   (005d91b6); kind 3-15: nothing more. Returns the type byte. */
static uint32_t aic_pop(struct ai_state *s, int p)
{
    uint32_t type = aic_pop_byte(s), size, v;
    int32_t kind;
    int i;

    if (aic_halted(s))
        return 0;
    kind = (int32_t)type >> 4;
    size = type & 0xf;
    aic_set(s, AIC_KIND(p), (uint32_t)kind);
    aic_set(s, AIC_SIZE(p), size);
    if (kind == 0) {
        aic_set16(s, AIC_MASK(p), s->all);
        v = aic_pop_bytes(s, size);
        if (aic_halted(s))
            return type;
        for (i = 0; i < AI_WIDE_ACTORS; i++)
            if (aic_in(s, i))
                aic_vec_set(s, p, i, v);
    } else if (kind == 1) {
        v = aic_pop_bytes(s, 2);
        if (!aic_halted(s))
            aic_vec_set(s, p, 0, v);
    } else if (kind == 2) {
        v = aic_pop_bytes(s, 2);
        if (aic_halted(s))
            return type;
        aic_set16(s, AIC_MASK(p), v);
        for (i = 0; i < AI_WIDE_ACTORS; i++)
            if (aic_in(s, i) && (aic_get16(s, AIC_MASK(p)) >> i & 1)) {
                v = aic_pop_bytes(s, size);
                if (aic_halted(s))
                    return type;
                aic_vec_set(s, p, i, v);
            }
    }
    return type;
}

/* 005d92eb(p): a pop into operand p, the stack pointer put back. */
static uint32_t aic_peek(struct ai_state *s, int p)
{
    uint32_t sp = aic_get(s, AI_WS_SP), type = aic_pop(s, p);

    aic_set(s, AI_WS_SP, sp);
    return type;
}

/* 005d7f16(p): a per-actor operand (kind 2) made one value: the entry of the first actor of its mask (0 if none), in
   every actor's entry, the mask = all (005d7f9c; the game 0x3ff). The kind stays 2. 1 if it was per-actor. */
static int aic_reduce(struct ai_state *s, int p)
{
    uint32_t v = 0;
    int i;

    if (aic_get(s, AIC_KIND(p)) != 2)
        return 0;
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && (aic_get16(s, AIC_MASK(p)) >> i & 1)) {
            v = aic_vec(s, p, i);
            break;
        }
    aic_set16(s, AIC_MASK(p), s->all);
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i))
            aic_vec_set(s, p, i, v);
    return 1;
}

/* 005d94c3(p): 1 when an actor of operand p's mask has a value other than 0. */
static uint32_t aic_any(const struct ai_state *s, int p)
{
    uint32_t bits = 0;
    int i;

    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && (aic_get16(s, AIC_MASK(p)) >> i & 1) && aic_vec(s, p, i) != 0)
            bits |= 1u << i;
    return (bits & 0xffff) != 0;
}

/* 005d931d(i, i): A[i] op B[i] by the opcode (30 add, 31 sub, 32 mul, 33 div, 34 mod, 35 and, 36 or, 37 not A),
   unsigned; 38-3f: 0. */
static uint32_t aic_arith(struct ai_state *s, int i)
{
    uint32_t a = aic_vec(s, 0, i), b = aic_vec(s, 1, i);

    switch (aic_get(s, AI_WS_OP) - 0x30) {
    case 0:
        return a + b;
    case 1:
        return a - b;
    case 2:
        return a * b;
    case 3:
        if (!b) {
            aic_fault(s, AI_F_DIV0);
            return 0;
        }
        return a / b;
    case 4:
        if (!b) {
            aic_fault(s, AI_F_DIV0);
            return 0;
        }
        return a % b;
    case 5:
        return a & b;
    case 6:
        return a | b;
    case 7:
        return ~a;
    default:
        return 0;
    }
}

/* 005d93ef(i, i): A[i] against B[i] by the opcode (40 ==, 41 !=, 42 >=, 43 <=, 44 >, 45 <), unsigned; 46-4f: 0. */
static int aic_compare(const struct ai_state *s, int i)
{
    uint32_t a = aic_vec(s, 0, i), b = aic_vec(s, 1, i);

    switch (aic_get(s, AI_WS_OP) - 0x40) {
    case 0:
        return a == b;
    case 1:
        return a != b;
    case 2:
        return a >= b;
    case 3:
        return a <= b;
    case 4:
        return a > b;
    case 5:
        return a < b;
    default:
        return 0;
    }
}

/* ---- AI addresses (005d7df2): below 2000 the actor's locals (A4: locals + actor * 0x80), 2000-3fff the global block
   (ctx), 4000 up the actor's record (ctx + 0x3c + actor * 0x68). The address is a bit offset in its block. ---- */
static int32_t aic_resolve(int32_t address, int *block)
{
    if (address < 0x2000) {
        *block = AIC_LOCALS;
        return address;
    }
    if (address < 0x4000) {
        *block = AIC_GLOBALS;
        return address - 0x2000;
    }
    *block = AIC_RECORD;
    return address - 0x4000;
}

/* The n bytes at byte `at` of an actor's block, or NULL (AI_F_MEM) when they are not inside the table it lies in. */
static uint8_t *aic_mem(struct ai_state *s, int block, int32_t actor, int32_t at, int32_t n)
{
    uint8_t *base = s->ctx;
    int32_t room = AI_CTX_BYTES, from = 0;

    if (block != AIC_GLOBALS && (actor < 0 || actor >= AI_WIDE_ACTORS)) {
        aic_fault(s, AI_F_MEM);
        return 0;
    }
    if (block == AIC_LOCALS) {
        base = s->locals;
        room = AI_LOCALS_BYTES;
        from = actor * AI_LOCAL_BYTES;
    } else if (block == AIC_RECORD) {
        from = AI_CTX_HEADER + actor * AI_RECORD_BYTES;
    }
    if (at < -from || at > room - from - n) {
        aic_fault(s, AI_F_MEM);
        return 0;
    }
    return base + from + at;
}

/* 005d7e5c(actor, size, address): size 0 a bit, 1 a byte (bit offset >> 3), 2 a word ((>> 4) * 2), 3 a dword
   ((>> 5) * 4); 4-15: AI_F_UNDEF, 0. */
static uint32_t aic_load(struct ai_state *s, int32_t actor, uint32_t size, int32_t address)
{
    int block;
    int32_t off = aic_resolve(address, &block);
    const uint8_t *p;

    switch (size) {
    case 0:
        p = aic_mem(s, block, actor, off >> 3, 1);
        return p ? (uint32_t)(*p >> (off & 7)) & 1 : 0;
    case 1:
        p = aic_mem(s, block, actor, off >> 3, 1);
        return p ? *p : 0;
    case 2:
        p = aic_mem(s, block, actor, (off >> 4) * 2, 2);
        if (p && aic_word_read)
            return aic_word_read(p);
        return p ? (uint32_t)p[0] | (uint32_t)p[1] << 8 : 0;
    case 3:
        p = aic_mem(s, block, actor, (off >> 5) * 4, 4);
        return p ? (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24 : 0;
    default:
        aic_fault(s, AI_F_UNDEF);
        return 0;
    }
}

/* 005d7cf0(actor, size, address, value): size 0 sets or clears a bit (by value != 0), 1 a byte, 2 a word, 3 a dword
   (the byte offset of sizes 1-3 rounded toward 0, as the game's cdq / and / add / sar); 4-15: nothing. */
static void aic_store(struct ai_state *s, int32_t actor, uint32_t size, int32_t address, uint32_t value)
{
    int block;
    int32_t off = aic_resolve(address, &block);
    uint8_t *p, bit;

    switch (size) {
    case 0:
        if (!(p = aic_mem(s, block, actor, off >> 3, 1)))
            return;
        bit = (uint8_t)(1u << (off & 7));
        *p &= (uint8_t)~bit;
        if (value)
            *p |= bit;
        return;
    case 1:
        if ((p = aic_mem(s, block, actor, (off + (off >> 31 & 7)) >> 3, 1)) != 0)
            p[0] = (uint8_t)value;
        return;
    case 2:
        if ((p = aic_mem(s, block, actor, ((off + (off >> 31 & 15)) >> 4) * 2, 2)) != 0) {
            if (aic_word_write) {
                aic_word_write(p, value);
                return;
            }
            p[0] = (uint8_t)value;
            p[1] = (uint8_t)(value >> 8);
        }
        return;
    case 3:
        if ((p = aic_mem(s, block, actor, ((off + (off >> 31 & 31)) >> 5) * 4, 4)) != 0) {
            p[0] = (uint8_t)value;
            p[1] = (uint8_t)(value >> 8);
            p[2] = (uint8_t)(value >> 16);
            p[3] = (uint8_t)(value >> 24);
        }
        return;
    default:
        return;
    }
}

/* 005d1960 (count's popcount): the set bits of the low word. */
static uint32_t aic_popcount16(uint32_t x)
{
    uint32_t n = 0;

    for (x &= 0xffff; x; x >>= 1)
        n += x & 1;
    return n;
}

/* 005c8041 (the attack opcode's actor from the SELF word): shifts right until 0, counting the shifts that leave
   something (0 and 1 give 0). */
static int32_t aic_log2(uint32_t x)
{
    int32_t n = 0;

    for (;;) {
        x >>= 1;
        if (!x)
            break;
        n++;
    }
    return n;
}

/* ---- the interpreter 005d7fe4 ---- */

/* Its entry (005d7fe4-005d8027): done 0; 00c3f334 = script and 00c3f330 = the action block (env->enter); the block's
   actor, PC 0, SP 0x200. */
void dll_ai_begin(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                  uint32_t script_room, int32_t character)
{
    s->done = 0;
    s->script = script;
    s->script_room = script_room;
    s->character = character;
    s->steps = 0;
    s->faults = 0;
    s->a0_count = 0;
    if (e->enter)
        e->enter(e->user, s->action, script);
    aic_set(s, AI_WS_ACTOR, (uint32_t)actor);
    aic_set(s, AI_WS_PC, 0);
    aic_set(s, AI_WS_SP, AI_STACK_TOP);
}

/* Group 3, arithmetic (005d819b): B's size and kind 0, its mask all (005d81ba; the game 0x3ff); B popped unless 37
   (not), then A; each actor of the rule in maskA & maskB (005d81f2) gets A op B; the result's type the larger size
   (signed compare), with 0x20 and maskA &= maskB when either kind is not 0. */
static void aic_op_arith(struct ai_state *s)
{
    uint32_t type;
    int i;

    aic_set(s, AIC_SIZE(1), 0);
    aic_set(s, AIC_KIND(1), 0);
    aic_set16(s, AIC_MASK(1), s->all);
    if (aic_get(s, AI_WS_LO) != 7) {
        aic_pop(s, 1);
        if (aic_halted(s))
            return;
    }
    aic_pop(s, 0);
    if (aic_halted(s))
        return;
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && ((aic_get16(s, AIC_MASK(0)) & aic_get16(s, AIC_MASK(1))) >> i & 1)) {
            uint32_t v = aic_arith(s, i);

            if (aic_halted(s))
                return;
            aic_vec_set(s, 0, i, v);
        }
    type = (int32_t)aic_get(s, AIC_SIZE(0)) > (int32_t)aic_get(s, AIC_SIZE(1)) ? aic_get(s, AIC_SIZE(0)) : aic_get(s, AIC_SIZE(1));
    if (aic_get(s, AIC_KIND(0)) != 0 || aic_get(s, AIC_KIND(1)) != 0) {
        type |= 0x20;
        aic_set16(s, AIC_MASK(0), aic_get16(s, AIC_MASK(0)) & aic_get16(s, AIC_MASK(1)));
    }
    aic_push_typed(s, type);
}

/* Group 4, compare (005d82c9): B and A popped; the bits of the actors of the rule in maskA & maskB (005d82f6) whose
   compare holds; both kinds 0: A[0] = (bits != 0), type 0; else A[0] = bits, type 2. */
static void aic_op_compare(struct ai_state *s)
{
    uint32_t bits = 0;
    int i;

    aic_pop(s, 1);
    if (aic_halted(s))
        return;
    aic_pop(s, 0);
    if (aic_halted(s))
        return;
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && ((aic_get16(s, AIC_MASK(0)) & aic_get16(s, AIC_MASK(1))) >> i & 1) && aic_compare(s, i))
            bits |= 1u << i;
    if (aic_get(s, AIC_KIND(0)) == 0 && aic_get(s, AIC_KIND(1)) == 0) {
        aic_vec_set(s, 0, 0, bits != 0);
        aic_push_typed(s, 0);
    } else {
        aic_vec_set(s, 0, 0, bits);
        aic_push_typed(s, 2);
    }
}

/* Group 8, 84 maxof / 85 minof (005d87cf / 005d8898): A popped; over the actors of the rule in maskA, the largest
   (smallest) value, ties OR'd into the bits (a word); start 0 (0xffffff); A[0] = the bits, type 2. */
static void aic_op_extreme(struct ai_state *s, int largest)
{
    uint32_t best = largest ? 0 : 0xffffffu, bits = 0;
    int i;

    aic_pop(s, 0);
    if (aic_halted(s))
        return;
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && (aic_get16(s, AIC_MASK(0)) >> i & 1)) {
            uint32_t v = aic_vec(s, 0, i);

            if (v == best) {
                bits = (bits | 1u << i) & 0xffff;
            } else if (largest ? v > best : v < best) {
                best = v;
                bits = (1u << i) & 0xffff;
            }
        }
    aic_vec_set(s, 0, 0, bits & 0xffff);
    aic_push_typed(s, 2);
}

/* Group 9, 90 store (005d89eb): the value A popped and reduced, the address B popped (its size is the store's).
   Below 4000: the running actor's. 4000 up: B popped again; the mask = the value at that address for the running
   actor (B's new size); the value stored for each actor of the rule in it (005d8a77), ascending. */
static void aic_op_store(struct ai_state *s)
{
    uint32_t size, address, mask;
    int i;

    aic_pop(s, 0);
    if (aic_halted(s))
        return;
    aic_reduce(s, 0);
    aic_pop(s, 1);
    if (aic_halted(s))
        return;
    size = aic_get(s, AIC_SIZE(1));
    if (aic_vec(s, 1, 0) < 0x4000) {
        aic_store(s, (int32_t)aic_get(s, AI_WS_ACTOR), size, (int32_t)aic_vec(s, 1, 0), aic_vec(s, 0, 0));
        return;
    }
    address = aic_vec(s, 1, 0);
    aic_pop(s, 1);
    if (aic_halted(s))
        return;
    mask = aic_load(s, (int32_t)aic_get(s, AI_WS_ACTOR), aic_get(s, AIC_SIZE(1)), (int32_t)aic_vec(s, 1, 0));
    if (aic_halted(s))
        return;
    for (i = 0; i < AI_WIDE_ACTORS && !aic_halted(s); i++)
        if (aic_in(s, i) && (mask >> i & 1))
            aic_store(s, i, size, (int32_t)address, aic_vec(s, 0, 0));
}

/* Group 9, 94 copystats (005d8be1): B and A popped; the first actor of the rule in B[0] (the source: 005d8c07); for it,
   every actor of the rule in A[0], ascending (005d8c38): copystats(to, from). Only the first source: the game's
   outer loop is left after its first match (005d8c68). */
static void aic_op_copystats(struct ai_state *s, const struct ai_env *e)
{
    int from, to;

    aic_pop(s, 1);
    if (aic_halted(s))
        return;
    aic_pop(s, 0);
    if (aic_halted(s))
        return;
    for (from = 0; from < AI_WIDE_ACTORS; from++) {
        if (!aic_in(s, from) || !(aic_vec(s, 1, 0) >> from & 1))
            continue;
        for (to = 0; to < AI_WIDE_ACTORS; to++)
            if (aic_in(s, to) && (aic_vec(s, 0, 0) >> to & 1) && e->copystats)
                e->copystats(e->user, to, from);
        break;
    }
}

/* Group 10, a0 (005d8cff): a count byte, a zero-ended string skipped, then count times: A popped and reduced, kept in
   a frame array of 17; the 18th lands on the count itself (the game's frame: ebp-0x1ac + 17 * 4 = ebp-0x168), so the
   loop goes on to that value; a 19th would write past what this copy models: AI_F_A0. */
static void aic_op_a0(struct ai_state *s)
{
    uint32_t frame[AIC_A0_FRAME], c;
    int32_t k;

    s->a0_count = (int32_t)aic_code(s, aic_get(s, AI_WS_PC));
    aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
    do {
        c = aic_code(s, aic_get(s, AI_WS_PC));
        aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
        if (aic_halted(s))
            return;
    } while (c != 0);
    for (k = 0; k < s->a0_count; k++) {
        if (k > AIC_A0_FRAME) {
            aic_fault(s, AI_F_A0);
            return;
        }
        aic_pop(s, 0);
        if (aic_halted(s))
            return;
        aic_reduce(s, 0);
        if (k < AIC_A0_FRAME)
            frame[k] = aic_vec(s, 0, 0);
        else
            s->a0_count = (int32_t)aic_vec(s, 0, 0);
    }
    (void)frame;
}

/* One pass of 005d7fe4's loop (005d802e-005d8dd9): the opcode at PC, PC + 1, the opcode / its low nibble / its high
   nibble written, then the high nibble's group (table 005d8de3; 2 and 11-15 nothing). Returns done. */
int dll_ai_step(struct ai_state *s, const struct ai_env *e)
{
    uint32_t v, t;

    if (s->done)
        return 1;
    if (s->step_cap && s->steps >= s->step_cap) {
        aic_fault(s, AI_F_STEPS);
        return 1;
    }
    s->steps++;
    v = aic_code(s, aic_get(s, AI_WS_PC));
    if (aic_halted(s))
        return 1;
    aic_set(s, AI_WS_OP, v);
    aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
    aic_set(s, AI_WS_LO, aic_get(s, AI_WS_OP) & 0xf);
    aic_set(s, AI_WS_HI, (uint32_t)((int32_t)aic_get(s, AI_WS_OP) >> 4));
    switch (aic_get(s, AI_WS_HI)) {
    case 0:                             /* 005d80bc: load */
        v = aic_fetch_word(s) & 0xffff;
        if (aic_halted(s))
            break;
        if (v >= 0x4000) {
            int i;

            for (i = 0; i < AI_WIDE_ACTORS && !aic_halted(s); i++)     /* 005d80e4 */
                if (aic_in(s, i)) {
                    t = aic_load(s, i, aic_get(s, AI_WS_OP), (int32_t)v);
                    if (!aic_halted(s))
                        aic_vec_set(s, 0, i, t);
                }
            if (aic_halted(s))
                break;
            aic_set16(s, AIC_MASK(0), s->all);                          /* 005d8118 */
            aic_push_typed(s, aic_get(s, AI_WS_LO) + 0x20);
        } else {
            t = aic_load(s, (int32_t)aic_get(s, AI_WS_ACTOR), aic_get(s, AI_WS_OP), (int32_t)v);
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, t);
            aic_push_typed(s, aic_get(s, AI_WS_OP));
        }
        break;
    case 1:                             /* 005d8172: an address */
        v = aic_fetch_word(s) & 0xffff;
        if (aic_halted(s))
            break;
        aic_vec_set(s, 0, 0, v);
        aic_push_typed(s, aic_get(s, AI_WS_OP));
        break;
    case 3:                             /* 005d819b */
        aic_op_arith(s);
        break;
    case 4:                             /* 005d82c9 */
        aic_op_compare(s);
        break;
    case 5:                             /* 005d839f: 50 and, 51 or, 52 not (of "any") */
        switch (aic_get(s, AI_WS_LO)) {
        case 0:
        case 1:
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            v = aic_any(s, 1);
            t = aic_any(s, 0);
            aic_vec_set(s, 0, 0, aic_get(s, AI_WS_LO) == 0 ? v & t : v | t);
            aic_push_typed(s, 0);
            break;
        case 2:
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, aic_any(s, 0) == 0);
            aic_push_typed(s, 0);
            break;
        default:
            break;
        }
        break;
    case 6:                             /* 005d8484: 1, 2 or 3 bytes; 63-6f: A[0] = 0 only */
        {
            uint32_t n = 0, lo = aic_get(s, AI_WS_LO);

            aic_vec_set(s, 0, 0, 0);
            if (lo > 2)
                break;
            if (lo == 2) {
                t = aic_code(s, aic_get(s, AI_WS_PC) + 2);
                aic_vec_set(s, 0, 0, aic_vec(s, 0, 0) | t << 16);
                n++;
            }
            if (lo >= 1) {
                t = aic_code(s, aic_get(s, AI_WS_PC) + 1);
                aic_vec_set(s, 0, 0, aic_vec(s, 0, 0) | t << 8);
                n++;
            }
            t = aic_code(s, aic_get(s, AI_WS_PC));
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, aic_vec(s, 0, 0) | t);
            aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1 + n);
            aic_push_typed(s, n + 1);   /* 008ff1d8[n]: 1, 2, 3 (MEASURED) */
        }
        break;
    case 7:                             /* 005d8584: jumps, end, pop, link (table 005d8e0f) */
        switch (aic_get(s, AI_WS_LO)) {
        case 0:                         /* jz */
            t = aic_fetch_word(s) & 0xffff;
            if (aic_halted(s))
                break;
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_reduce(s, 0);
            if (aic_vec(s, 0, 0) == 0)
                aic_set(s, AI_WS_PC, t);
            break;
        case 1:                         /* jne: B popped, A peeked (it stays on the stack) */
            t = aic_fetch_word(s) & 0xffff;
            if (aic_halted(s))
                break;
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_reduce(s, 1);
            aic_peek(s, 0);
            if (aic_halted(s))
                break;
            aic_reduce(s, 0);
            if (aic_vec(s, 0, 0) != aic_vec(s, 1, 0))
                aic_set(s, AI_WS_PC, t);
            break;
        case 2:                         /* jmp */
            t = aic_fetch_word(s) & 0xffff;
            if (!aic_halted(s))
                aic_set(s, AI_WS_PC, t);
            break;
        case 3:                         /* end */
            s->done = 1;
            break;
        case 4:
            aic_pop(s, 0);
            break;
        case 5:                         /* link: the current target of the call at 005d8685 */
            aic_pop(s, 0);
            if (!aic_halted(s) && s->character >= 0 && e->link)
                e->link(e->user, s->character, aic_vec(s, 0, 0));
            break;
        default:
            break;
        }
        break;
    case 8:                             /* 005d8692: table 005d8e27 */
        switch (aic_get(s, AI_WS_LO)) {
        case 0:                         /* mask: A peeked; unless an address, A popped, B popped, maskA &= B[0] */
            aic_peek(s, 0);
            if (aic_halted(s) || aic_get(s, AIC_KIND(0)) == 1)
                break;
            t = aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_set16(s, AIC_MASK(0), aic_get16(s, AIC_MASK(0)) & aic_vec(s, 1, 0));
            aic_push_typed(s, t);
            break;
        case 1:                         /* rand (005d191a) */
            aic_vec_set(s, 0, 0, (e->rand16 ? e->rand16(e->user) : 0) & 0xffff);
            aic_push_typed(s, 2);
            break;
        case 2:                         /* randbit (005d19a4) */
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, (e->randbit ? e->randbit(e->user, aic_vec(s, 0, 0) & 0xffff) : 0) & 0xffff);
            aic_push_typed(s, 2);
            break;
        case 3:                         /* count: per-actor: reduced, type its size; else popcount(A[0] & all) */
            t = 1;
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            if (aic_reduce(s, 0))
                t = aic_get(s, AIC_SIZE(0));
            else
                aic_vec_set(s, 0, 0, aic_popcount16(aic_vec(s, 0, 0) & s->all));     /* 005d87a6: & 0x3ff in the game */
            aic_push_typed(s, t);
            break;
        case 4:                         /* maxof */
            aic_op_extreme(s, 1);
            break;
        case 5:                         /* minof */
            aic_op_extreme(s, 0);
            break;
        case 6:                         /* mpcost (005d975b; SpellExt's hook 005d9775 inside it): its eax as it is */
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, e->mpcost ? e->mpcost(e->user, aic_vec(s, 0, 0)) : 0);
            aic_push_typed(s, 2);
            break;
        case 7:                         /* tobit */
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            aic_vec_set(s, 0, 0, 1u << (aic_vec(s, 0, 0) & 31));
            aic_push_typed(s, 2);
            break;
        default:
            break;
        }
        break;
    case 9:                             /* 005d89c2: table 005d8e47 */
        switch (aic_get(s, AI_WS_LO)) {
        case 0:
            aic_op_store(s);
            break;
        case 1:
            aic_pop(s, 0);
            break;
        case 2:                         /* attack: 005d969c(log2(SELF), A[0] word, B[0] word), called at 005d8b28 */
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_pop(s, 0);
            if (aic_halted(s))
                break;
            if (e->attack)
                e->attack(e->user, aic_log2((uint32_t)s->ctx[AI_CTX_SELF] | (uint32_t)s->ctx[AI_CTX_SELF + 1] << 8),
                          aic_vec(s, 0, 0) & 0xffff, aic_vec(s, 1, 0) & 0xffff);
            break;
        case 3:                         /* say: text(script + PC), then the current target of the call at 005d8b63 */
            t = e->text ? e->text(e->user, s->script + aic_get(s, AI_WS_PC)) : 0;
            if (e->say)
                e->say(e->user, (int16_t)aic_get16(s, AI_WS_ACTOR), 0x21, t + 0x100);
            for (;;) {                  /* the text skipped to its ff; ea-f1 take 2 more bytes */
                t = aic_code(s, aic_get(s, AI_WS_PC));
                aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 1);
                if (aic_halted(s) || t == 0xff)
                    break;
                if (t >= 0xea && t < 0xf2)
                    aic_set(s, AI_WS_PC, aic_get(s, AI_WS_PC) + 2);
            }
            break;
        case 4:
            aic_op_copystats(s, e);
            break;
        case 5:                         /* globalvar (005d9799) */
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_pop(s, 0);
            if (!aic_halted(s) && e->globalvar)
                e->globalvar(e->user, aic_vec(s, 0, 0), aic_vec(s, 1, 0));
            break;
        case 6:                         /* elemtarget (004337f3, its third argument 0) */
            aic_pop(s, 1);
            if (aic_halted(s))
                break;
            aic_pop(s, 0);
            if (!aic_halted(s) && e->elemtarget)
                e->elemtarget(e->user, aic_vec(s, 0, 0), aic_vec(s, 1, 0));
            break;
        default:
            break;
        }
        break;
    case 10:                            /* 005d8cd6: a0, a1 */
        if (aic_get(s, AI_WS_LO) == 0) {
            aic_op_a0(s);
        } else if (aic_get(s, AI_WS_LO) == 1) {
            aic_pop(s, 1);
            if (!aic_halted(s))
                aic_pop(s, 0);
        }
        break;
    default:                            /* 2 and 11-15: nothing */
        break;
    }
    return s->done;
}

/* 005d7fe4(actor, script, character): the entry, then steps until done. */
void dll_ai_run(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                uint32_t script_room, int32_t character)
{
    dll_ai_begin(s, e, actor, script, script_room, character);
    while (!dll_ai_step(s, e))
        if (aic_watch)
            aic_watch(s, 0);
    if (aic_watch)
        aic_watch(s, 1);
}

/* 005c86e0(actor, section, arg): the section's bit in the pending sections (a word); an enemy's script from its
   formation row's type (E1 + (actor - 4) * 0x10, a signed word; 005c88c7 on the scene's block); a party member's from
   its character (A6 + actor * 0x10, a signed byte; 008fee38 maps it unless ff) through the current target of the call
   at 005c8786; actor 3 none. With a script: every actor of the rule's size / idle / damage-animation bytes kept
   (005c87ad; the game: a 52-byte array of 10), the globals (005d9550), the run (the script's room: the state's), then
   00436e15 for each actor whose size changed and 00437185 for each whose damage animation did (005c882f). */
void dll_ai_runner(struct ai_state *s, const struct ai_env *e, int32_t actor, int32_t section, uint32_t arg)
{
    const uint8_t *script = 0, *rec;
    int32_t character = -1;
    uint8_t kept[AI_WIDE_ACTORS][3];
    int i;

    *s->sections = (uint16_t)(*s->sections | (uint16_t)(1u << (section & 31)));
    if (actor >= 4) {
        int32_t row = actor - 4;

        if (row >= 11) {                /* E1 holds 11 rows */
            aic_fault(s, AI_F_MEM);
            return;
        }
        if (e->find)
            script = e->find(e->user, 0, (int16_t)(s->rows[row * 0x10] | s->rows[row * 0x10 + 1] << 8), section);
    } else if (actor < 3) {
        if (actor < 0) {
            aic_fault(s, AI_F_MEM);
            return;
        }
        character = (int8_t)s->info[actor * 0x10];
        if (character != -1) {
            if (character < 0) {        /* 008fee38 + a negative index: outside the table as sized here */
                aic_fault(s, AI_F_MEM);
                return;
            }
            if (s->remap[character] != 0xff)
                character = s->remap[character];
        }
        if (e->find)
            script = e->find(e->user, 1, character, section);
    }
    if (!script)
        return;
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i)) {
            rec = s->ctx + AI_CTX_HEADER + i * AI_RECORD_BYTES;
            kept[i][0] = rec[AI_REC_SIZE];
            kept[i][1] = rec[AI_REC_IDLE];
            kept[i][2] = rec[AI_REC_DAMAGE_ANIM];
        }
    if (e->globals)
        e->globals(e->user, actor, arg);
    dll_ai_run(s, e, actor, script, s->script_room, character);
    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i)) {
            rec = s->ctx + AI_CTX_HEADER + i * AI_RECORD_BYTES;
            if (kept[i][0] != rec[AI_REC_SIZE] && e->size_event)
                e->size_event(e->user, i, rec[AI_REC_SIZE]);
            if (kept[i][2] != rec[AI_REC_DAMAGE_ANIM] && e->anim_event)
                e->anim_event(e->user, i, kept[i][2], rec[AI_REC_DAMAGE_ANIM]);
        }
}

/* 005c9f5a, handler 0x11 (command 0x22): for every actor of the rule whose bit the action's +0x18 (dword) holds, the
   runner on section +0x10 (dword), arg 0. Both read again from the action block at each actor (005c9f85, 005c9f96):
   an AI run before rewrites them (+0x10 the last opcode's low nibble, +0x18 the last kind popped). */
void dll_ai_handler11(struct ai_state *s, const struct ai_env *e)
{
    int i;

    for (i = 0; i < AI_WIDE_ACTORS; i++)
        if (aic_in(s, i) && (aic_get(s, 0x18) >> i & 1))
            dll_ai_runner(s, e, i, (int32_t)aic_get(s, 0x10), 0);
}
/* AI COPY PURE END */
