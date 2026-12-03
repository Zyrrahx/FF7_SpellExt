/* ai_iface.h - the shared interface of the stage-3 differential test (more enemies, SpellExt).

   Two sides implement the functions declared at the end, from this header and STAGE3_PLAN.md section 3 alone:
     ref_*  the REFERENCE MODEL: the game's own AI routines transcribed from the DISASSEMBLY of ff7_en.exe
            (005d7cf0-005d94c3, 005c86e0, 005c9f5a), ten wide; with `wide` = 1 the same text with every "ten"
            replaced by the generalized rule below.
     dll_*  the COPY that goes into the DLL (a PURE block of spellext.c, compiled unchanged into the test).
   Nothing of the game's code is executed (the user's rule): the reference is a model, not the exe.

   The generalized rule (the only change from the game, applied by both `ref` with wide = 1 and `dll`):
     - every `for (i = 0; i < 10; i++)` over actors becomes `for (i = 0; i < 16; i++) if (all >> i & 1)`, with
       the loop's own mask test (if any) kept: the order stays ascending;
     - the push of a per-actor value walks i = 15 down to 0 under the same test (the game: 9 down to 0);
     - every 0x3ff "all actors" (005d7f9c, 005d8118, 005d81ba, 005d87a6, 005d9123) becomes `all`;
     - vector entry i < 10 lives where the game has it (action + 0x2c + 4i for A, + 0x54 + 4i for B);
       entry i >= 10 lives in ext[] (A: ext[i - 10], B: ext[6 + i - 10]). Nothing else moves.
   With all == 0x3ff this is the game, bit for bit: ext[] is then never read or written.

   Plain C99, no Windows header, no C runtime beyond <stdint.h>. Compiles with gcc -m32 (tests) and mingw (DLL).
   Nothing here names a character. */
#ifndef AI_IFACE_H
#define AI_IFACE_H

#include <stdint.h>

/* ---- the action block = the interpreter's workspace (READ FROM CODE 005d7fe4 entry: 00c3f330 = *0099ce0c) ---- */
#define AI_ACTION_BYTES     0x400   /* 0099e308; 00435d81 zeroes 0x100 dwords of it at each action build */
#define AI_WS_ACTOR         0x00    /* int32: the running actor (written at entry; the game's action[0]) */
#define AI_WS_PC            0x04    /* int32: offset of the next script byte from the script start (00c3f334) */
#define AI_WS_SP            0x08    /* int32: stack pointer, 0x200 at entry, a push decrements it first */
#define AI_WS_OP            0x0c    /* int32: the opcode byte */
#define AI_WS_LO            0x10    /* int32: opcode & 0xf  (the game's action[4]: handler 0x11 reads it back) */
#define AI_WS_HI            0x14    /* int32: opcode >> 4 */
#define AI_WS_KIND          0x18    /* int32[2]: kind of operand A, B: 0 scalar, 1 address, 2 one value per actor
                                       (the game's action[6]: handler 0x11 reads it back) */
#define AI_WS_SIZE          0x20    /* int32[2]: size code of A, B (0 bit, 1 byte, 2 word, 3 "dword" = 3 bytes on the stack) */
#define AI_WS_MASK          0x28    /* uint16[2]: actor mask of A (+0x28), B (+0x2a) */
#define AI_WS_VEC_A         0x2c    /* uint32[10]: A[0..9] */
#define AI_WS_VEC_B         0x54    /* uint32[10]: B[0..9] */
#define AI_WS_STACK         0x7c    /* uint8[0x200]: the byte stack; a byte at action + 0x7c + sp */
#define AI_STACK_TOP        0x200
#define AI_GAME_ACTORS      10
#define AI_WIDE_ACTORS      16      /* vector entries 0..15; `all` never holds bit 15 in a battle (15 = "several") */
#define AI_EXT_WORDS        12      /* ext[0..5] = A[10..15], ext[6..11] = B[10..15] */
#define AI_ALL_GAME         0x03ffu

/* ---- the context: 009ab0a0, the global block (0x3c bytes) then the actor records (0x68 each) ----
   Records 0-9 are the game's (009ab0dc); 10-15 follow at once (009ab4ec..009ab75b, grown in place under `on`,
   stage 2). AI address 2000-3fff = bits of ctx + 0 on; 4000+ = bits of ctx + 0x3c + actor * 0x68 on. */
#define AI_CTX_HEADER       0x3c
#define AI_RECORD_BYTES     0x68
#define AI_CTX_BYTES        (AI_CTX_HEADER + AI_WIDE_ACTORS * AI_RECORD_BYTES)
#define AI_LOCAL_BYTES      0x80    /* AI address 0000-1fff = bits of locals + actor * 0x80 on (A4, moved by stage 1) */
#define AI_LOCALS_BYTES     (AI_WIDE_ACTORS * AI_LOCAL_BYTES)
/* header words the AI reads as actor masks (offsets in ctx; the AI's 2050..20e0) */
#define AI_CTX_ACTIVE       0x0a    /* 2050 */
#define AI_CTX_SELF         0x0c    /* 2060: 1 << actor (005d9550); the attack opcode takes its actor from here */
#define AI_CTX_TARGET       0x0e    /* 2070: the target mask an attack / say is queued with (005d969c) */
#define AI_CTX_ALLIES       0x10    /* 2080 */
#define AI_CTX_DEAD_ALLIES  0x12    /* 2090 */
#define AI_CTX_ENEMIES      0x14    /* 20a0 */
#define AI_CTX_DEAD_ENEMIES 0x16    /* 20b0 */
#define AI_CTX_PARTY        0x18    /* 20c0 */
#define AI_CTX_ENEMY_ACTORS 0x1a    /* 20d0 */
#define AI_CTX_ALL_ACTORS   0x1c    /* 20e0 */
#define AI_CTX_BANK_BYTE    0x02    /* 2010: globalvar's byte (005d9799) */
/* record fields the runner and the test touch (offsets in a record) */
#define AI_REC_IDLE         0x10    /* byte (runner snapshot, not compared) */
#define AI_REC_DAMAGE_ANIM  0x11    /* byte (runner: 00437185 when it changes) */
#define AI_REC_SIZE         0x13    /* byte (runner: 00436e15(actor, 4, size, 0x10) when it changes) */
#define AI_REC_LAST_TARGETS 0x18    /* word 40c0: 005d969c writes the target mask here for the queuing actor */
#define AI_REC_LAST_ATTACKER 0x1a   /* word 40d0 */
#define AI_REC_LAST_PHYS    0x1c    /* word 40e0 */
#define AI_REC_LAST_MAG     0x1e    /* word 40f0 */

/* ---- faults: what the game would do is outside any defined behaviour; both sides set the bit and STOP the run
   (done = 1) so the two can be compared. A test case that faults is reported, not failed, unless the sides differ.
   The faulting step (DIFF_r1 4.3): on a stop fault the run stops at once; that opcode's call, write or push is not
   made. Outputs other than the fault bits and `done` are not compared in that step (the copy follows this rule; the
   model may finish the step with safe values, and the harness classes such a case FAULTSTEP / FAULTCALL). */
#define AI_F_STACK          0x01u   /* a stack byte outside the action block: action + 0x7c + sp not in [0, 0x400) */
#define AI_F_CODE           0x02u   /* a script byte at or past script_room */
#define AI_F_MEM            0x04u   /* an AI address or actor outside ctx / locals / rows / info as sized here */
#define AI_F_DIV0           0x08u   /* div (33) or mod (34) by 0: the game raises a CPU fault */
#define AI_F_UNDEF          0x10u   /* a load (00-0f) or store with size code 4-15 READ: the game returns an
                                       uninitialised stack word (005d7e5c local_10). Both sides give 0, set the bit,
                                       and go on (not a stop) */
#define AI_F_A0             0x20u   /* opcode a0 about to pop a 19th value (a stop, before that pop). The game's
                                       array is 17 dwords at ebp-0x1ac; the 18th value lands on the count itself
                                       (ebp-0x168): defined, done by both sides, no bit (DIFF_r1 4.2) */
#define AI_F_STEPS          0x40u   /* the test's step cap reached (the game would loop for ever) */

/* ---- the state both sides run on ---- */
struct ai_state {
    /* memory, in the game's layouts: the DLL points these at the live tables, a test at its own arrays */
    uint8_t       *action;      /* AI_ACTION_BYTES; also the handler's and runner's action (*0099ce0c) */
    uint32_t      *ext;         /* AI_EXT_WORDS; the DLL: one static array for the whole run, zeroed at battle start */
    uint8_t       *ctx;         /* AI_CTX_BYTES */
    uint8_t       *locals;      /* AI_LOCALS_BYTES */
    const uint8_t *rows;        /* runner: E1, 11 rows x 0x10; +0 the type index as a signed 16-bit word (-1 none) */
    const uint8_t *info;        /* runner: A6, 16 x 0x10; +0 the character ID as a signed byte (-1 none) */
    const uint8_t *remap;       /* runner: 008fee38, 256 bytes (0xff = keep the ID) */
    uint16_t      *sections;    /* runner: 009aad14, the formation AI's pending sections */
    /* the running interpreter (the game keeps these outside the action block) */
    const uint8_t *script;      /* 00c3f334: the script start; PC counts from here; jumps are absolute from here */
    uint32_t       script_room; /* readable bytes from `script` on (a test's bound; the DLL: 0xffffffff) */
    int32_t        character;   /* the interpreter's 3rd argument (-1: opcode 75 does nothing) */
    int32_t        done;        /* the game's local_8: 1 after opcode 73 */
    uint16_t       all;         /* the "all actors" mask: 0x3ff in every battle of 6 enemies or fewer */
    uint8_t        wide;        /* ref only: 0 = the game's ten (all must be 0x3ff); 1 = the generalized rule */
    uint8_t        pad;
    uint32_t       steps;       /* opcodes executed in this run */
    uint32_t       step_cap;    /* 0 = none (the DLL); a test sets one; reaching it sets AI_F_STEPS and done */
    uint32_t       faults;      /* AI_F_* seen in this run */
    int32_t        a0_count;    /* opcode a0's count while it pops (the game's ebp-0x168; see AI_F_A0) */
};

/* ---- what the routines call outside themselves (not copied; the DLL calls the game's, a test calls stubs).
   Values are passed as the game pushes them; only the bits named are meaningful (the test compares those).
   Each call is made at the same point of the same opcode as in the game, with the action block, ctx and
   locals in the state the game has at that call (the test's stubs record a CRC of the three at each call). */
struct ai_env {
    void *user;
    /* entry: the game writes 00c3f334 = script and 00c3f330 = action here (005d7ff8, 005d8003) */
    void     (*enter)(void *user, uint8_t *action, const uint8_t *script);
    /* 81 rand: 005d191a -> 005c8bf2; the low 16 bits are used */
    uint32_t (*rand16)(void *user);
    /* 82 randbit: 005d19a4(mask low 16); returns one set bit (0 for 0); low 16 bits used */
    uint32_t (*randbit)(void *user, uint32_t mask16);
    /* 86 mpcost: 005d975b(A[0]) (SpellExt hooks 005d9775 inside it); low 16 bits used */
    uint32_t (*mpcost)(void *user, uint32_t id);
    /* 92 attack: 005d969c(actor, command, id) called at 005d8b28; actor = log2 of the ctx SELF word
       (005c8041: shifts right until 0, counting); command = A[0] low 16, id = B[0] low 16.
       Stub effect (the game's, AI-visible): the record of `actor` gets LAST_TARGETS = ctx TARGET word. */
    void     (*attack)(void *user, int32_t actor, uint32_t command16, uint32_t id16);
    /* 93 say: the CURRENT target of the call at 005d8b63 (005d969c, or FFNx's voice function that calls it):
       (actor = the low 16 bits of action + 0 as a signed word, 0x21, text() + 0x100). Same stub effect. */
    void     (*say)(void *user, int32_t actor16, uint32_t command, uint32_t id16);
    /* 93 say: 0041d20a(script + PC, 009ab0d4): the text's number; called before `say` */
    uint32_t (*text)(void *user, const uint8_t *at);
    /* 75 link: the CURRENT target of the call at 005d8685 (005c8b65, or SpellExt's ai_link_hook): (character, A[0]) */
    void     (*link)(void *user, int32_t character, uint32_t value);
    /* 94 copystats: 005d97d5(to, from). Stub effect (AI-visible): record `to` gets from `from`: dword +0x00
       (statuses), word +0x28 (MP), dword +0x2c (HP), dword +0x44 (initial statuses) [READ FROM CODE 005d97d5] */
    void     (*copystats)(void *user, int32_t to, int32_t from);
    /* 95 globalvar: 005d9799(A[0], B[0]): op 0 ctx[BANK_BYTE] = bank[index]; op 1 bank[index] = ctx[BANK_BYTE] */
    void     (*globalvar)(void *user, uint32_t op, uint32_t index);
    /* 96 elemtarget: 004337f3(A[0], B[0], 0); the stub records it only */
    void     (*elemtarget)(void *user, uint32_t a, uint32_t b);
    /* runner: the script of (actor, section) or NULL. party = 1: the CURRENT target of the call at 005c8786
       (005c88c7 or SpellExt's party_ai_section_hook) with (0099d42c, index, section); party = 0: 005c88c7(009a9cfc,
       type, section). The stub implements 005c88c7 itself on the test's two blocks (it is pure). */
    const uint8_t *(*find)(void *user, int32_t party, int32_t index, int32_t section);
    /* runner: 005d9550(actor, arg, 0) (fills the ctx header masks; the stub implements its documented effect) */
    void     (*globals)(void *user, int32_t actor, uint32_t arg);
    /* runner: 00436e15(actor, 4, size, 0x10) and 00437185(actor, old, new, 0) after the run (both record only) */
    void     (*size_event)(void *user, int32_t actor, int32_t size);
    void     (*anim_event)(void *user, int32_t actor, int32_t old_anim, int32_t new_anim);
};

/* ---- each side provides these (ref_ = the model, dll_ = the copy) ----
   begin: the interpreter's entry (005d7fe4 .. 005d8006): env->enter, action+0 = actor, PC 0, SP 0x200, done 0,
          steps 0, faults 0; s->script / script_room / character set.
   step:  ONE pass of the game's loop: if done, return 1; else fetch the opcode at script + PC, PC + 1, write
          OP / LO / HI, execute it (operands fetched as the game does), return done. Decoding is the game's
          switch, exactly: the high nibble picks the group, and high nibbles 2 and 11-15 do nothing more. Inside a
          group the low nibble is used only as the game uses it: groups 0, 1, 3 and 4 never test it (0x38 pops and
          runs the arithmetic loop with no operation, giving 0s; 0x04-0x0f load with an undefined size: AI_F_UNDEF);
          group 6 with a low nibble of 3 or more sets A[0] = 0 and nothing else; groups 5, 7, 8, 9, 10 do nothing
          for a low nibble they have no case for. STAGE3_PLAN.md 3.2 has the table, with the game's addresses.
   run:   begin + step until done (the interpreter, 005d7fe4).
   runner: 005c86e0(actor, section, arg): sections |= 1 << (section & 31); the script by find(); if found:
          snapshot SIZE / IDLE / DAMAGE_ANIM of every actor of the rule, env->globals(actor, arg), run(actor,
          script, character index or -1), then the two events for every actor of the rule whose value changed.
          Actor 3 finds no script (the game: actor < 4 and not < 3). Party character index: info[actor] (-1 none),
          then remap[index] unless 0xff.
   handler11: 005c9f5a: for every actor of the rule: if (int32 at action + 0x18) has its bit, runner(actor,
          int32 at action + 0x10, 0). BOTH words are read again at each actor, from the action block, as the game
          does: an AI run before rewrites them (+0x10 = the last opcode's low nibble, +0x18 = the last kind popped). */
void ref_ai_begin(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                  uint32_t script_room, int32_t character);
int  ref_ai_step(struct ai_state *s, const struct ai_env *e);
void ref_ai_run(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                uint32_t script_room, int32_t character);
void ref_ai_runner(struct ai_state *s, const struct ai_env *e, int32_t actor, int32_t section, uint32_t arg);
void ref_ai_handler11(struct ai_state *s, const struct ai_env *e);

void dll_ai_begin(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                  uint32_t script_room, int32_t character);
int  dll_ai_step(struct ai_state *s, const struct ai_env *e);
void dll_ai_run(struct ai_state *s, const struct ai_env *e, int32_t actor, const uint8_t *script,
                uint32_t script_room, int32_t character);
void dll_ai_runner(struct ai_state *s, const struct ai_env *e, int32_t actor, int32_t section, uint32_t arg);
void dll_ai_handler11(struct ai_state *s, const struct ai_env *e);

/* ---- what the test compares after every step and at the end (the observable outputs) ----
   - action[0 .. 0x400): byte for byte (the workspace image, the stack, and what the AI left in the action);
   - ext[0 .. 12): equal (T-A: also unchanged from the start, since all == 0x3ff);
   - ctx[0 .. AI_CTX_BYTES) and locals[0 .. AI_LOCALS_BYTES): byte for byte (every store, every stub effect);
   - *sections (runner);
   - done, steps, faults, and the trace of env calls: the function, its meaningful argument bits, its return,
     and the CRC32 of action / ctx / locals at the call, in order.
   The script bytes are read-only to both sides. */

#endif /* AI_IFACE_H */
