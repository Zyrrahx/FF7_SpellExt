/* ==== CUSTOM STATUS: BEGIN ==== FF7_SpellExt_Statuses.ini, optional: statuses the game does not have. One [name] section each; the first one
   written is a "zombie" (healing hurts, reviving kills). Without the file, or without a section in it, nothing in the game is changed.
   The game's 32 statuses are all taken. A custom one is a bit, 16 to 31, of the actor's other word (009ab0e0 + actor * 0x68), of which the game,
   FFNx 1.26 and Gameplay Tweaks 1.78 use bits 0 to 14 only; a battle script reads it as address 4020 + bit (bit 16: 4030).
   One hit is FUN_005da5da. Its action, in ints: [20] [21] [22] the statuses inflicted, cured, toggled; [82] the target after Cover, [85] the
   amount, [86] 1 missed, 2 no amount, [88] 1 restores, 4 MP, [8a] the target's statuses, [8b] its immunities, [8c] the element's result.
     005da663  after 00433887: the status's `immune` joins the target's immunities; what puts one on or cures one is no miss because the
               target is kept from all the game's statuses in it (a Remedy, a Ribbon)
     005da759  before 005db593: what revives, and a full recovery, becomes the game's own "death by element": it kills through any immunity
               after it: what still restores takes instead, HP or MP, held to the limit of healing (cs_turns, party_limits.inc)
     005da4b8  before 005df0f0: the same for what is given at the end of a hit (HP and MP Absorb, drains, battle_mp)
     005df450  in 005df3ed, FUN_005df30b(user, target, amount, 1 MP | 2 HP): only for drain = reverse (cs_drain_hook); New Threat, whose drains
               give a quarter, has the call at 005df453
     007c2998  the table entry 00434149 (Regen and the drain of Dual come or go): Regen's part of the drift counts down
     005d9e12  hit_target_hook, around the hit: a landed hit puts a status on or takes it off; KO ends it
     005b9f29  after 005ba335: the body's colour, at the game's own refresh
     006e1830  and 006e1e5c, 006e186d, 006e1e99: the status names of the battle's party list (window 15, large and small): a custom one takes
               its turn among them (cs_names_step). Only with a name to show; all four or none, and only the names are off then
   The first four: all of them, each the game's or this DLL's own, or none. In-Battle PHS writes the word of all three slots anew
   (005cf650): cs_notes puts a bit back for whoever stayed. */
#define CS_FILE_NAME            "FF7_SpellExt_Statuses.ini"
#define CS_MOST                 8           /* sections */
#define CS_SOURCES_MOST         256         /* what puts them on or takes them off */
#define CS_NAME_MOST            23
#define CS_LINES_MOST           200         /* battle lines of one reading */

#define CS_SITE_RULE            0x005da663u /* e8 1f 92 e5 ff */
#define CS_FN_RULE              0x00433887u
#define CS_SITE_ELEMENT         0x005da759u /* e8 35 0e 00 00 */
#define CS_FN_ELEMENT           0x005db593u
#define CS_SITE_PENDING         0x005da4b8u /* e8 33 4c 00 00, in 005da3f5 */
#define CS_FN_CHANGE            0x005df0f0u
#define CS_SITE_COLOUR          0x005b9f29u /* e8 07 04 00 00, in 005b9ec2 */
#define CS_FN_COLOUR            0x005ba335u
#define CS_SITE_DRAIN           0x005df450u /* e8 b6 fe ff ff */
#define CS_SITE_DRAIN_NT        0x005df453u /* e8 b3 fe ff ff */
#define CS_FN_DRAIN             0x005df30bu
#define CS_ENTRY_DRIFT          0x007c2998u /* 49 41 43 00: entry 6 of 007c2980 */
#define CS_FN_DRIFT             0x00434149u
#define CS_FN_EVENT             0x005da562u /* (result, amount, flags, effect, sound): the number shown; ffff is "Miss" */
#define CS_SITE_NAMES           0x006e1830u /* the party list's status page, large; per slot (short [ebp-8]): is there a status? 12 bytes, then je */
#define CS_SITE_NAMES_SMALL     0x006e1e5cu
#define CS_SITE_NAME_DRAW       0x006e186du /* e8: (x, y, name, colour, depth); then add esp, 14 */
#define CS_SITE_NAME_DRAW_SMALL 0x006e1e99u
#define CS_AT_CLOCK             0x006e1790u /* and edx, 0f: how long a name stays. Enhanced Stock UI has 1f */
#define CS_AT_CLOCK_SMALL       0x006e1dbcu
#define CS_SHOWN_WORD(slot)     (*(const DWORD *)(0x00bfb2a8u + (DWORD)(slot) * 4))    /* the statuses the list names */
#define CS_SHOWN_INDEX(slot)    (*(int *)(0x00dc3bf0u + (DWORD)(slot) * 4))            /* which of them has its turn */
#define CS_MENU_TICK            (*(const DWORD *)0x00dc1f44u)
#define CS_LABEL_MOST           9           /* letters; the game's longest are this long */
#define CS_FN_RANDOM            0x005c8bdcu /* (100): 0 to 99 */

#define CS_STATUS(actor)        (*(DWORD *)(ADDR_ACTOR_STATE + (DWORD)(actor) * 0x68))
#define CS_FLAGS(actor)         (*(DWORD *)(ADDR_ACTOR_STATE + 4 + (DWORD)(actor) * 0x68))
#define CS_MOST_HP(actor)       (*(const DWORD *)(ADDR_ACTOR_STATE + 0x30 + (DWORD)(actor) * 0x68))
#define CS_DRIFT(actor)         (*(short *)(BAT(A5, 0x009a8b16u) + (DWORD)(actor) * 0x44))
#define CS_ALLOWED(actor)       (*(const DWORD *)(BAT(A5, 0x009a8b44u) + (DWORD)(actor) * 0x44))  /* a set bit: that status does not land */
#define CS_BIT31_MODE           (*(const BYTE *)0x009aad1eu)

enum { CS_DEATH = 1, CS_PETRIFY = 0x4000, CS_REGEN = 0x8000, CS_REFLECT = 0x40000, CS_PEERLESS = 0x1000000, CS_DUAL_DRAIN = 0x8000000 };
enum { CS_BY_SPELL, CS_BY_ATTACK, CS_BY_ITEM };

static struct custom_status {
    char name[CS_NAME_MOST + 1];
    DWORD bit;                  /* the mask, 0: not given yet */
    BYTE tint, rgb[3], pulse;
    short strength;             /* of 1000 (hex) */
    BYTE healing_hurts, revive_kills, drain_reverse, enemy_rule;   /* enemy_rule: an enemy immune to death is immune */
    int regen_rate;             /* percent */
    DWORD immune, blocked;
    BYTE label[CS_LABEL_MOST + 1];                  /* its name in the battle window, the game's text; ff first: none */
} custom_statuses[CS_MOST];
static struct cs_source { BYTE status, way, cures; BYTE chance; WORD id; } cs_sources[CS_SOURCES_MOST];
static int cs_count, cs_source_count, cs_lines;
static DWORD cs_all, cs_healing, cs_reviving, cs_draining;     /* the masks of all, of those with healing = damage, with revive = ko, with drain = reverse */

static LONG cs_live, cs_tint_live, cs_drain_live;
static DWORD cs_rule_next = CS_FN_RULE, cs_element_next = CS_FN_ELEMENT;
static int cs_turned_target = -1;                   /* the running hit's target, when its healing was turned */
static int cs_drained_target = -1;                  /* the running hit's target, when its drain goes the other way */
/* A limit of the limits file, by its character and its place among the twelve: the custom ones of `status` and of `status2`. Not in cs_sources: a
   limit has no number of its own, its table entry is lent to whoever sits in a seat (limit_entry_owner). */
static struct cs_limit { DWORD bits[2]; BYTE mode[2], chance, names[2]; } cs_limits[ROSTER_MAX][12];      /* names: as the limits file has them, by their place in cs_limit_names */
static char cs_limit_names[CS_MOST][CS_NAME_MOST + 1];      /* the names the limits file used when it was read last: no more than there were statuses */
static int cs_limit_roll, cs_limit_landed;          /* the running hit: its one roll (-1 not made yet); the target a limit has put one on, or -1 */
static DWORD cs_types[11];                          /* the battle's enemy types: the statuses their enemy.ini keeps away */
static struct { DWORD bits; BYTE who; } cs_notes[3];
static LONG cs_names_live;
static DWORD cs_name_next[2];                       /* where the two draws went before */
static const BYTE *cs_name_now;                     /* the slot being drawn: the custom name in place of the game's */
/* bits, who: what the body shows, and whose it is. turn: the custom status (its place in the table) whose name shows, -1: one of the game's.
   last: the game's turn at the list's last pass. */
static struct { DWORD bits; BYTE who; int turn, last; } cs_names[3] = { { 0, 0xff, -1, 0 }, { 0, 0xff, -1, 0 }, { 0, 0xff, -1, 0 } };

/* Does the running hit on `target` take what would have been given? It keeps the limit of healing then. */
static BOOL cs_turns(int target)
{
    return cs_turned_target >= 0 && cs_turned_target == target;
}

static void csg_install(void);                      /* (custom status on gear) custom_status_gear.inc, these */
static void csg_battle_line(void);
static void csg_before_hit(void);
static void csg_element_note(const int *a);
static int csg_does(int *a, DWORD bit);
static BOOL csg_keeps(int target, DWORD bit);

static BOOL cs_actor(int actor)
{
    return cs_live && actor >= 0 && actor < battle_limits_actor_cap();
}

static BOOL cs_say(void)
{
    if (cs_lines == CS_LINES_MOST)
        log_line("custom status: %d lines in this reading of the files; no more are written", CS_LINES_MOST);
    return cs_lines++ < CS_LINES_MOST;
}

/* Regen counts down for a status with healing = damage; the drain of Dual as ever. Never touches the clocks. */
static void cs_drift(int actor)
{
    DWORD st = CS_STATUS(actor), on = CS_FLAGS(actor) & cs_healing;
    int part = (int)(CS_MOST_HP(actor) >> 5), drift = 0, i;

    if (st & CS_DEATH || (!(st & (CS_REGEN | CS_DUAL_DRAIN)) && !(st & 0x80000000u)))
        return;
    if (st & CS_REGEN) {
        drift = part;
        for (i = 0; on && i < cs_count; i++)
            if (custom_statuses[i].bit & on) {
                drift = -(int)((unsigned)part * (unsigned)custom_statuses[i].regen_rate / 100);
                break;
            }
    }
    if ((st & CS_DUAL_DRAIN) || ((st & 0x80000000u) && CS_BIT31_MODE == 1))
        drift -= part;
    CS_DRIFT(actor) = (short)(drift < -32768 ? -32768 : drift > 32767 ? 32767 : drift);
}

/* A status comes or goes: the word, the note for In-Battle PHS, Regen's direction. */
static void cs_put(int actor, DWORD bits)
{
    DWORD was = CS_FLAGS(actor) & cs_all;

    CS_FLAGS(actor) = (CS_FLAGS(actor) & ~cs_all) | bits;
    if (actor < 3) {
        cs_notes[actor].bits = bits;
        cs_notes[actor].who = ((const BYTE *)ADDR_PARTY)[actor];
    }
    if ((was ^ bits) & cs_healing)
        cs_drift(actor);
}

/* KO ends them; a member who stayed through a swap gets back what 005cf650 wiped. Before each hit, and after a swap. */
static void cs_settle(void)
{
    int i, end = battle_limits_actor_end();

    if (!cs_live || !cs_all)
        return;
    for (i = 0; i < 3; i++)
        if (cs_names[i].who != ((const BYTE *)ADDR_PARTY)[i])
            cs_names[i].bits = 0;       /* somebody else stands there: his name is gone for good, also when he comes back */
    for (i = 0; i < 3; i++)
        if (cs_notes[i].bits && !(CS_FLAGS(i) & cs_all) && cs_notes[i].who == ((const BYTE *)ADDR_PARTY)[i] && !(CS_STATUS(i) & CS_DEATH))
            cs_put(i, cs_notes[i].bits & cs_all);
    for (i = 0; i < end; i++) {
        if (CS_STATUS(i) & CS_DEATH)
            CS_FLAGS(i) &= ~cs_all;
        if (i < 3) {
            cs_notes[i].bits = CS_FLAGS(i) & cs_all;
            cs_notes[i].who = ((const BYTE *)ADDR_PARTY)[i];
        }
    }
}

/* load_scene_hook: a load begins. The game writes every actor's word anew. */
static void cs_new_battle(void)
{
    int i;

    for (i = 0; i < 3; i++) {
        cs_notes[i].bits = cs_names[i].bits = 0;
        cs_names[i].turn = -1;
        cs_names[i].last = 0;
    }
    for (i = 0; i < 11; i++)
        cs_types[i] = 0;
    cs_turned_target = cs_drained_target = -1;
    csg_battle_line();
}

/* enemies_overwrite: what the enemy files of a DLL scene say (`immune = zombie`). */
static void cs_enemy_type(int type, DWORD bits)
{
    if (type >= 0 && type < 11)
        cs_types[type] = bits;
}

/* (enemies, env.status_word) A word of an enemy's `immune` the game does not know. */
static BOOL cs_word(const char *word, int length, DWORD *bits)
{
    int i;

    for (i = 0; i < cs_count; i++)
        if (word_is(word, word + length, custom_statuses[i].name)) {
            *bits |= custom_statuses[i].bit;
            return TRUE;
        }
    return FALSE;
}

/* ---- Inside a hit ---- */
static BOOL cs_bounces(const int *a, int target)
{
    return !(a[0x1b] & 0x200) && !(*(const WORD *)0x00c3f37cu & (1u << target)) && (a[0x8a] & CS_REFLECT);
}

static int cs_does(const int *a, int s, int *chance);       /* below */

static void __cdecl cs_rule_hook(void)
{
    int *a, target, i, way, chance;
    DWORD on, keeps = 0;

    ((void (__cdecl *)(void))cs_rule_next)();
    a = current_action();
    target = a[0x82];
    /* A Remedy on somebody with a Ribbon: he is kept from every status it treats, so the game says "nothing lands" (20, with power 0 and no
       element) and makes it a miss. Not when it would put a custom status on or take one off; [8b] still keeps the game's own away. */
    if (cs_actor(target) && a[0x8c] == 0x20 && !a[0x12] && !a[0x11])
        for (i = 0; i < cs_count; i++)
            if ((way = cs_does(a, i, &chance)) != 0 && (way < 0) == ((CS_FLAGS(target) & custom_statuses[i].bit) != 0))
                a[0x8c] = 0;
    if (!cs_actor(target) || !(on = CS_FLAGS(target) & cs_all) || !(a[0x1b] & 0x80))    /* 80 clear: the attack asks no immunity */
        return;
    for (i = 0; i < cs_count; i++)
        if (custom_statuses[i].bit & on)
            keeps |= custom_statuses[i].immune;
    a[0x8b] |= (int)keeps;
}

static void __cdecl cs_element_hook(void)
{
    int *a = current_action(), target = a[0x82];
    BOOL here = cs_actor(target) && (CS_FLAGS(target) & cs_all) && !(a[0x86] & 1) && !(a[0x8a] & CS_DEATH) && !cs_bounces(a, target);
    BOOL drains = here && cs_drain_live && (CS_FLAGS(target) & cs_draining) && !(a[0x1b] & 0x10) && !(a[0x88] & 1) && a[0x3d] != target;

    if (here && (CS_FLAGS(target) & cs_reviving) && !(a[0x8c] & 0x20) && ((a[0x21] & CS_DEATH) || (a[0x8c] & 0x80))) {
        if (a[0x8a] & (CS_PEERLESS | CS_PETRIFY)) {
            a[0x8c] = 0x20;             /* nothing hurts him now */
            a[0x86] |= 1;
        } else {
            a[0x8c] = 1;
            if (cs_say())
                log_line("custom status: actor %d's action %d would revive or fully restore actor %d: it kills", a[ACT_ACTOR], a[ACT_ATTACK_ID], target);
        }
    }
    csg_element_note(a);
    ((void (__cdecl *)(void))cs_element_next)();
    a = current_action();
    /* drain = reverse: the hit restores the target. The game itself then takes what it gave from the user (005df30b), at the end of the pass. */
    if (drains && !(a[0x86] & 1) && !(a[0x8c] & 0x81)) {
        a[0x88] |= 1;
        cs_drained_target = target;
        return;
    }
    if (here && (CS_FLAGS(target) & cs_healing) && (a[0x88] & 1) && !(a[0x86] & 1)) {
        a[0x88] &= ~1;
        cs_turned_target = target;
    }
}

/* A drain of HP and MP at once (3): the game turns the amount's sign twice when the hit restores, and would take the MP but give the HP. Each by
   itself is right. */
static void __cdecl cs_drain_hook(int user, int target, int amount, DWORD what)
{
    void (__cdecl *next)(int, int, int, DWORD) = (void (__cdecl *)(int, int, int, DWORD))CS_FN_DRAIN;

    if (cs_drained_target >= 0 && cs_drained_target == target) {
        if (cs_actor(user) && (CS_STATUS(user) & CS_DEATH))
            return;                     /* killed by an earlier hit of it: the dead pay nothing (and the game would keep it for when he is raised) */
        if ((what & 3) == 3) {
            next(user, target, amount, 1);
            what = 2;
        }
    }
    next(user, target, amount, what);
}

/* 005df0f0 fills the limit gauge of a member an enemy hurts, through [81]: here still the pointer of the last hit's target, ffffffff for an enemy. */
static void __cdecl cs_pending_hook(void)
{
    int *a = current_action(), target = a[0x82], kept = a[0x81];
    BOOL turned = cs_actor(target) && (CS_FLAGS(target) & cs_healing) && !(CS_STATUS(target) & CS_DEATH) && (a[0x88] & 1);

    if (turned) {
        a[0x88] &= ~1;                  /* it stays so: the number is shown as damage */
    }
    /* A member who drained a zombie takes damage here too, and so does one whose Reflect threw an enemy's drain back at it. */
    if ((turned || (cs_drain_live && cs_draining)) && target >= 0 && target < 3)
        a[0x81] = (int)(PL_BATTLE_DATA + (DWORD)target * PL_BATTLE_DATA_SIZE);
    ((void (__cdecl *)(void))CS_FN_CHANGE)();
    a[0x81] = kept;
    if (cs_drain_live && cs_draining && cs_actor(target) && (CS_STATUS(target) & CS_DEATH)) {
        *(int *)(BAT(A5, 0x009a8b3cu) + (DWORD)target * 0x44) = 0;     /* what he still owes, HP and MP: the game skips the dead and would take it later */
        *(int *)(BAT(A5, 0x009a8b40u) + (DWORD)target * 0x44) = 0;
    }
    if (cs_actor(target) && (CS_FLAGS(target) & cs_all) && (CS_STATUS(target) & CS_DEATH))
        cs_put(target, 0);
}

static void __cdecl cs_drift_hook(int actor, DWORD status, int on)
{
    ((void (__cdecl *)(int, DWORD, int))CS_FN_DRIFT)(actor, status, on);
    if (!cs_actor(actor) || !(CS_FLAGS(actor) & cs_all))
        return;
    if (CS_STATUS(actor) & CS_DEATH)
        cs_put(actor, 0);               /* Regen itself has killed him: the game takes Regen off, and no hit comes by */
    else if (CS_FLAGS(actor) & cs_healing)
        cs_drift(actor);
}

/* ---- The body's colour ---- (slow-numb and petrify keep the game's) */
static void __cdecl cs_colour_hook(int actor, int colour)
{
    DWORD at = (DWORD)actor * 0x1aecu, on;
    int i;

    ((void (__cdecl *)(int, int))CS_FN_COLOUR)(actor, colour);
    if (cs_live && actor >= 0 && actor < 3) {       /* the game has just taken over the statuses the party list names: so here */
        cs_names[actor].bits = (CS_STATUS(actor) & CS_DEATH) ? 0 : CS_FLAGS(actor) & cs_all;
        cs_names[actor].who = ((const BYTE *)ADDR_PARTY)[actor];
    }
    if (!cs_actor(actor) || !(on = CS_FLAGS(actor) & cs_all) || (CS_STATUS(actor) & CS_DEATH) || colour == 5 || colour == 10)
        return;
    for (i = 0; i < cs_count; i++) {
        const struct custom_status *s = &custom_statuses[i];

        if (!(s->bit & on) || !s->tint)
            continue;
        *(short *)(BAT(A1, 0x00be118cu) + at) = s->strength;
        *(BYTE *)(BAT(A1, 0x00be11a0u) + at) = s->rgb[0];
        *(BYTE *)(BAT(A1, 0x00be11a1u) + at) = s->rgb[1];
        *(BYTE *)(BAT(A1, 0x00be11a2u) + at) = s->rgb[2];
        if (s->pulse)
            *(BYTE *)(BAT(A1, 0x00be119du) + at) |= 8;
        else
            *(BYTE *)(BAT(A1, 0x00be119du) + at) &= (BYTE)~8;
        return;
    }
}

/* ---- The name in the battle window ----
   The party list that opens while a target is picked for an item or a spell of the "status" kind (page 2 of window 15) names one status of each
   member at a time. 006e1308 (006e193b in the small form) goes on to his next one whenever (tick & mask) is 0, or at once when the shown one is
   gone, then asks "is there one?" and draws it. The custom ones come after the last of the game's: when it begins its round again the first of
   them has its turn, then the next, then the game's from the lowest. Its word is left alone (it masks and counts it, and would not end on a bit
   it does not know); only its turn is held at the lowest during a custom one, so none of its names is skipped. */
static int cs_named(DWORD bits, int from)       /* the first status from `from` on that is in `bits` and has a name, or -1 */
{
    for (; from < cs_count; from++)
        if ((custom_statuses[from].bit & bits) && custom_statuses[from].label[0] != 0xff)
            return from;
    return -1;
}

/* In place of the game's question, after its own turn: 0 draws nothing. `clock`: that form's `and edx, mask`. */
int __cdecl cs_names_step(int slot, DWORD clock)
{
    DWORD word, bits = 0;
    int first, next = -1, index, lowest = 0;
    BOOL edge;

    cs_name_now = NULL;
    if (slot < 0 || slot > 2)
        return CS_SHOWN_WORD(slot) != 0;
    word = CS_SHOWN_WORD(slot);
    if (cs_names_live && cs_names[slot].who == ((const BYTE *)ADDR_PARTY)[slot] && !(*(const DWORD *)(ADDR_TICK_STATUS + (DWORD)slot * 0x10) & CS_DEATH))
        bits = cs_names[slot].bits;
    if ((first = cs_named(bits, 0)) >= 0) {
        edge = !(CS_MENU_TICK & ((const BYTE *)clock)[2]);
        index = CS_SHOWN_INDEX(slot);
        if (cs_names[slot].turn >= 0) {
            next = cs_named(bits, cs_names[slot].turn + (edge ? 1 : 0));        /* one that is gone: the next at once */
            if (next < 0 && !word)
                next = first;
        } else if (!word || index < cs_names[slot].last || (edge && index == cs_names[slot].last))
            next = first;               /* he has none of the game's, or it has just begun its round again */
    }
    if (word && (next >= 0 || cs_names[slot].turn >= 0)) {      /* also when the custom one was cured in its turn */
        while (!(word >> lowest & 1))
            lowest++;
        CS_SHOWN_INDEX(slot) = lowest;
    }
    cs_names[slot].turn = next;
    cs_names[slot].last = CS_SHOWN_INDEX(slot);
    if (next >= 0)
        cs_name_now = custom_statuses[next].label;
    return next >= 0 || word != 0;
}

/* ebp is still the game's; it loads eax, ecx and edx anew behind the je. */
__attribute__((naked)) void cs_names_hook(void)
{
    __asm__("movswl -8(%ebp), %eax\n"
            "pushl $0x006e1790\n"
            "pushl %eax\n"
            "call _cs_names_step\n"
            "addl $8, %esp\n"
            "testl %eax, %eax\n"
            "ret\n");
}

__attribute__((naked)) void cs_names_hook_small(void)
{
    __asm__("movswl -8(%ebp), %eax\n"
            "pushl $0x006e1dbc\n"
            "pushl %eax\n"
            "call _cs_names_step\n"
            "addl $8, %esp\n"
            "testl %eax, %eax\n"
            "ret\n");
}

static void cs_name_draw(int form, int x, int y, const BYTE *name, int colour, DWORD depth)
{
    const BYTE *ours = cs_name_now;

    cs_name_now = NULL;
    ((void (__cdecl *)(int, int, const BYTE *, int, DWORD))cs_name_next[form])(x, y, ours ? ours : name, colour, depth);
}

static void __cdecl cs_name_draw_hook(int x, int y, const BYTE *name, int colour, DWORD depth)
{
    cs_name_draw(0, x, y, name, colour, depth);
}

static void __cdecl cs_name_draw_hook_small(int x, int y, const BYTE *name, int colour, DWORD depth)
{
    cs_name_draw(1, x, y, name, colour, depth);
}

/* Once, when a status has a name to show: all four places are looked at, then written in one go. */
static void cs_names_install(void)
{
    static const struct { DWORD ask, draw, clock; void (*ask_hook)(void); void (__cdecl *draw_hook)(int, int, const BYTE *, int, DWORD); } form[2] = {
        { CS_SITE_NAMES, CS_SITE_NAME_DRAW, CS_AT_CLOCK, cs_names_hook, cs_name_draw_hook },
        { CS_SITE_NAMES_SMALL, CS_SITE_NAME_DRAW_SMALL, CS_AT_CLOCK_SMALL, cs_names_hook_small, cs_name_draw_hook_small },
    };
    static const BYTE ask[14] = { 0x0f, 0xbf, 0x55, 0xf8, 0x83, 0x3c, 0x95, 0xa8, 0xb2, 0xbf, 0x00, 0x00, 0x74, 0x37 }, and_edx[2] = { 0x83, 0xe2 },
                      test_edx[2] = { 0x85, 0xd2 }, call[1] = { 0xe8 }, after[3] = { 0x83, 0xc4, 0x14 };
    static LONG done;
    DWORD unlike = 0, old_protect;
    int i, k;

    if (cs_named(cs_all, 0) < 0 || InterlockedExchange(&done, 1))
        return;
    for (i = 0; i < 2 && !unlike; i++)
        unlike = !bytes_are(form[i].ask, ask, sizeof ask) ? form[i].ask
               : !bytes_are(form[i].draw, call, sizeof call) || !bytes_are(form[i].draw + 5, after, sizeof after) ? form[i].draw
               : !bytes_are(form[i].clock, and_edx, sizeof and_edx) || !bytes_are(form[i].clock + 3, test_edx, sizeof test_edx) ? form[i].clock : 0;
    if (!unlike && !cs_tint_live)
        unlike = CS_SITE_COLOUR;            /* it says when a status shows */
    if (unlike) {
        log_line("custom status: no names in the battle window (the code at %08lx is not the expected one); the rest works", unlike);
        return;
    }
    if (!VirtualProtect((void *)CS_SITE_NAMES, CS_SITE_NAME_DRAW_SMALL + 5 - CS_SITE_NAMES, PAGE_EXECUTE_READWRITE, &old_protect)) {
        log_line("custom status: no names in the battle window (VirtualProtect error %lu); the rest works", GetLastError());
        return;
    }
    for (i = 0; i < 2; i++) {
        BYTE *draw = (BYTE *)form[i].draw, *question = (BYTE *)form[i].ask;

        cs_name_next[i] = form[i].draw + 5 + *(const DWORD *)(draw + 1);        /* the game's, or whoever sits there already */
        *(DWORD *)(draw + 1) = (DWORD)form[i].draw_hook - (form[i].draw + 5);
        question[0] = 0xe8;
        *(DWORD *)(question + 1) = (DWORD)form[i].ask_hook - (form[i].ask + 5);
        for (k = 5; k < 12; k++)
            question[k] = 0x90;             /* the flags stay as the hook leaves them for the je */
    }
    VirtualProtect((void *)CS_SITE_NAMES, CS_SITE_NAME_DRAW_SMALL + 5 - CS_SITE_NAMES, old_protect, &old_protect);
    FlushInstructionCache(GetCurrentProcess(), (void *)CS_SITE_NAMES, CS_SITE_NAME_DRAW_SMALL + 5 - CS_SITE_NAMES);
    cs_names_live = 1;
    log_line("custom status: names in the battle window: on (they are drawn through %08lx and %08lx)", cs_name_next[0], cs_name_next[1]);
}

/* ---- Around the hit (hit_target_hook) ---- */
static int cs_before_hit(void)
{
    cs_turned_target = cs_drained_target = cs_limit_roll = cs_limit_landed = -1;
    csg_before_hit();
    cs_settle();
    return *(const int *)ADDR_RESULT_COUNT;
}

/* `cures` of a source: 0 puts it on, 1 takes it off, 2 whichever he needs. CS_OWN: named by the spell's own `status` line. Beside statuses of the
   game's those come with the game's one roll for all of them ([91]: the statuses that roll let through); alone with a roll of their own. */
#define CS_OWN                  0x80
#define CS_WAY                  3

/* The running action's limit, if it is one of the limits file's. Command type 14 with a number from 80 up is a limit itself (its follow-ups are below);
   the game's own end where the lent entries begin. Asked while the action runs: nobody's entry changes hands in it. */
static const struct cs_limit *cs_limit_of(const int *a)
{
    const struct new_character *c;
    int position;

    if (a[ACT_COMMAND_TYPE] != 0x14 || a[ACT_ATTACK_ID] < 0x80 || !(c = limit_entry_owner(a[ACT_ATTACK_ID] - 0x80, &position)))
        return NULL;
    return &cs_limits[c - new_characters][position];
}

/* cs_does for a limit: with statuses of the game's (status2 included) their one roll; else the limit's own chance. */
static int cs_limit_does(const int *a, DWORD bit, int *chance)
{
    const struct cs_limit *l = cs_limit_of(a);
    int k;

    if (!l || !((l->bits[0] | l->bits[1]) & bit))
        return 0;
    k = l->bits[0] & bit ? 0 : 1;
    *chance = l->chance;
    if (a[0x20] | a[0x21] | a[0x22]) {
        if (!a[0x91])
            return 0;
        *chance = 100;
    }
    if (l->mode[k] == 2)
        return (CS_FLAGS(a[0x82]) & bit) ? -1 : 1;
    return l->mode[k] ? -1 : 1;
}

/* One roll a hit for all a limit's custom ones, as the game's for its own. */
static BOOL cs_fails(const int *a, int chance)
{
    if (chance >= 100)
        return FALSE;
    if (a[ACT_COMMAND_TYPE] != 0x14)
        return ((int (__cdecl *)(int))CS_FN_RANDOM)(100) >= chance;
    if (cs_limit_roll < 0)
        cs_limit_roll = ((int (__cdecl *)(int))CS_FN_RANDOM)(100);
    return cs_limit_roll >= chance;
}

/* (dexterity_per_target) As the game's: only a list that inflicts counts. */
static void cs_limit_note(const int *a, DWORD bit, int target)
{
    const struct cs_limit *l = cs_limit_of(a);

    if (l && (((l->bits[0] & bit) && !l->mode[0]) || ((l->bits[1] & bit) && !l->mode[1])))
        cs_limit_landed = target;
}

static BOOL cs_limit_landed_on(int target)
{
    return cs_live && target >= 0 && cs_limit_landed == target;
}

/* Does the running action put status `s` on (1), take it off (-1), or neither (0)? The target must be an actor. */
static int cs_does(const int *a, int s, int *chance)
{
    int type = a[ACT_COMMAND_TYPE], way, id = a[ACT_ATTACK_ID], i;

    if (type == COMMAND_ITEM)
        way = CS_BY_ITEM;
    else if (type == 0x20)
        way = CS_BY_ATTACK;
    else if (spell_mp_attack_id(a) >= 0)
        way = CS_BY_SPELL;
    else if (type == 0x14)
        return cs_limit_does(a, custom_statuses[s].bit, chance);
    else
        return 0;
    if (way == CS_BY_SPELL && hbh_bare_hit())
        return 0;                       /* (hit by hit) status_hits: this hit carries none */
    for (i = 0; i < cs_source_count; i++)
        if (cs_sources[i].status == s && cs_sources[i].way == way && cs_sources[i].id == id) {
            *chance = cs_sources[i].chance;
            if ((cs_sources[i].cures & CS_OWN) && (a[0x20] | a[0x21] | a[0x22])) {
                if (!a[0x91])
                    return 0;
                *chance = 100;
            }
            if ((cs_sources[i].cures & CS_WAY) == 2)
                return (CS_FLAGS(a[0x82]) & custom_statuses[s].bit) ? -1 : 1;
            return (cs_sources[i].cures & CS_WAY) ? -1 : 1;
        }
    return 0;
}

static BOOL cs_enemy_immune(const struct custom_status *s, int actor)
{
    int type;

    if (actor < 4)
        return FALSE;
    if (s->enemy_rule && ((CS_ALLOWED(actor) & CS_DEATH) || (CS_FLAGS(actor) & 0x1000)))
        return TRUE;
    type = *(const short *)(ADDR_SCENE_FORMATION + (DWORD)(actor - 4) * 0x10);
    return type >= 0 && type < 11 && (cs_types[type] & s->bit);
}

static void cs_after_hit(int results)
{
    int *a, target, i, way, chance = 0;
    BYTE *entry;
    BOOL landed = FALSE, missed = FALSE;

    if (!cs_live || !cs_all)
        return;
    a = current_action();
    target = a[0x82];
    if (!cs_actor(target))
        return;
    if (CS_STATUS(target) & CS_DEATH) {
        if (CS_FLAGS(target) & cs_all)
            cs_put(target, 0);
        return;
    }
    entry = (BYTE *)(ADDR_ACTION_RESULTS + (DWORD)results * SPELL_MP_RESULT_SIZE);
    if ((a[0x86] & 1) || results < 0 || results > battle_limits_results_most() || entry[0] != (BYTE)target || (entry[4] & 2))
        return;                         /* missed, or Reflect sent it on */
    for (i = 0; i < cs_count; i++) {
        const struct custom_status *s = &custom_statuses[i];
        BOOL on = (CS_FLAGS(target) & s->bit) != 0, weapon = FALSE;

        if (!(way = cs_does(a, i, &chance)) && (way = csg_does(a, s->bit)) != 0)
            weapon = TRUE, chance = 100;        /* (custom status on gear) the weapon's: its roll is made */
        if (!way || (way < 0 && !on))
            continue;
        if (way > 0 && ((CS_STATUS(target) & s->blocked) || cs_enemy_immune(s, target) || csg_keeps(target, s->bit))) {
            if (cs_say())
                log_line("custom status: %s does not land on actor %d (%s)", s->name, target, (CS_STATUS(target) & s->blocked) ? "a status of his keeps it away" :
                         csg_keeps(target, s->bit) ? "his gear or materia keeps it away" : "immune");
            continue;                   /* the game shows nothing for an immune target either */
        }
        if (weapon && way > 0 && on)
            continue;                   /* the game says nothing either when a weapon's status is there already */
        if ((way > 0 && on) || cs_fails(a, chance)) {
            missed = TRUE;
            continue;
        }
        landed = TRUE;
        cs_put(target, (CS_FLAGS(target) & cs_all) ^ s->bit);
        if (way > 0 && !weapon)
            cs_limit_note(a, s->bit, target);
        if (way > 0 && (CS_STATUS(target) & s->immune)) {
            CS_STATUS(target) &= ~s->immune;        /* a Doom that is counting: the game stops its clock when the bit is gone */
            a[0x8a] = (int)CS_STATUS(target);
            *(DWORD *)(entry + 8) = CS_STATUS(target);
        }
        if (cs_say())
            log_line("custom status: %s %s actor %d (actor %d, action %d)", s->name, way > 0 ? "lands on" : "is taken off", target, a[ACT_ACTOR], a[ACT_ATTACK_ID]);
    }
    if (landed) {
        entry[4] |= 8;                  /* a status has changed */
        if ((a[0x86] & 0x800002) == 0x800002)
            entry[3] = 0xff;            /* the game saw no change and no amount: its "Miss" is not shown */
    } else if (missed && (a[0x86] & 0x800002) == 0x800002 && entry[3] == 0xff) {
        ((int (__cdecl *)(BYTE *, int, int, int, int))CS_FN_EVENT)(entry, 0xffff, 0, 0xffff, 0xffff);
    }
}

/* ---- The file ---- */
static const char *cs_list(int status, int way, BOOL cures, char *value, char *stop)
{
    char *word_end;

    while ((word_end = next_word(&value, stop)) != NULL) {
        DWORD id, chance = 100;
        char *p = value;

        if (!parse_number(&p, word_end, &id) || id > 0xffff ||
            (p < word_end && (*p++ != ':' || !parse_number(&p, word_end, &chance) || p != word_end || chance < 1 || chance > 100)))
            return "a number, or NUMBER:CHANCE with a chance from 1 to 100, separated by spaces: the rest of the line is not used";
        if (cs_source_count == CS_SOURCES_MOST)
            return "too many: the rest of the line is not used";
        cs_sources[cs_source_count].status = (BYTE)status;
        cs_sources[cs_source_count].way = (BYTE)way;
        cs_sources[cs_source_count].cures = (BYTE)cures;
        cs_sources[cs_source_count].chance = (BYTE)chance;
        cs_sources[cs_source_count++].id = (WORD)id;
        value = word_end;
    }
    return NULL;
}

static const char *cs_choice(char *value, char *stop, const char *no, const char *yes, BYTE *out)
{
    static char problem[80];

    if (!word_is(value, stop, no) && !word_is(value, stop, yes)) {
        wsprintfA(problem, "must be %s or %s", no, yes);
        return problem;
    }
    *out = (BYTE)word_is(value, stop, yes);
    return NULL;
}

/* The name shown: `name`, or without that line the section's, as "doom_two" -> "Doom two", cut after nine letters. */
static const char *cs_label(struct custom_status *s, const char *text, const char *stop)
{
    const char *p;

    for (p = text; p < stop && *p >= 0x20 && *p < 0x7f; p++)
        ;
    if (text == stop || p < stop || stop - text > CS_LABEL_MOST)
        return "name must be 1 to 9 letters, digits or signs without accents, or none: the section's name is shown";
    encode_text_range(s->label, sizeof s->label, text, stop);
    return NULL;
}

static void cs_label_of_section(struct custom_status *s)
{
    char text[CS_LABEL_MOST + 1];
    int i;

    for (i = 0; i < CS_LABEL_MOST && s->name[i]; i++)
        text[i] = s->name[i] == '_' ? ' ' : s->name[i];
    if (text[0] >= 'a' && text[0] <= 'z')
        text[0] -= 0x20;
    while (i && text[i - 1] == ' ')
        i--;
    encode_text_range(s->label, sizeof s->label, text, text + i);
}

static const char *cs_key(int status, char *key, char *key_end, char *value, char *stop)
{
    static const struct { const char *key; BYTE way, cures; } lists[6] = {
        { "inflicted_by_spells", CS_BY_SPELL, 0 }, { "inflicted_by_attacks", CS_BY_ATTACK, 0 }, { "inflicted_by_items", CS_BY_ITEM, 0 },
        { "cured_by_spells", CS_BY_SPELL, 1 }, { "cured_by_attacks", CS_BY_ATTACK, 1 }, { "cured_by_items", CS_BY_ITEM, 1 },
    };
    struct custom_status *s = &custom_statuses[status];
    char *p = value, *word_end;
    DWORD n;
    int i;

    for (i = 0; i < 6; i++)
        if (word_is(key, key_end, lists[i].key))
            return word_is(value, stop, "none") ? NULL : cs_list(status, lists[i].way, lists[i].cures, value, stop);
    if (word_is(key, key_end, "bit")) {
        if (!parse_number(&p, stop, &n) || p != stop || n < 16 || n > 31)
            return "bit must be a number from 16 to 31";
        for (i = 0; i < cs_count; i++)
            if (i != status && custom_statuses[i].bit == 1u << n)
                return "another section has this bit";
        s->bit = 1u << n;
        return NULL;
    }
    if (word_is(key, key_end, "name")) {
        if (!word_is(value, stop, "none"))
            return cs_label(s, value, stop);
        s->label[0] = 0xff;
        return NULL;
    }
    if (word_is(key, key_end, "tint")) {
        s->tint = 0;
        if (word_is(value, stop, "none"))
            return NULL;
        for (i = 0; i < 3 && (word_end = next_word(&p, stop)) != NULL; i++, p = word_end) {
            if (word_end - p != 2 || hex_digit(p[0]) < 0 || hex_digit(p[1]) < 0)
                break;
            s->rgb[i] = (BYTE)(hex_digit(p[0]) * 16 + hex_digit(p[1]));
        }
        if (i != 3 || next_word(&p, stop))
            return "tint must be none or three bytes: red green blue, 00 to ff each, like 90 30 c0";
        s->tint = 1;
        return NULL;
    }
    if (word_is(key, key_end, "tint_strength")) {
        if (!parse_number(&p, stop, &n) || p != stop || n < 1 || n > 100)
            return "tint_strength must be a percentage from 1 to 100";
        s->strength = (short)(n * 0x1000 / 100);
        return NULL;
    }
    if (word_is(key, key_end, "tint_mode"))
        return cs_choice(value, stop, "steady", "pulse", &s->pulse);
    if (word_is(key, key_end, "healing"))
        return cs_choice(value, stop, "normal", "damage", &s->healing_hurts);
    if (word_is(key, key_end, "revive"))
        return cs_choice(value, stop, "normal", "ko", &s->revive_kills);
    if (word_is(key, key_end, "drain"))
        return cs_choice(value, stop, "normal", "reverse", &s->drain_reverse);
    if (word_is(key, key_end, "enemies"))
        return cs_choice(value, stop, "all", "not_immune_to_death", &s->enemy_rule);
    if (word_is(key, key_end, "regen_rate")) {
        if (!parse_number(&p, stop, &n) || p != stop || n > 1000)
            return "regen_rate must be a percentage from 0 to 1000";
        s->regen_rate = (int)n;
        return NULL;
    }
    if (word_is(key, key_end, "immune") || word_is(key, key_end, "blocked_by")) {
        if (!parse_flags(value, stop, status_flags, 0xffffffffu, &n))
            return "an unknown status name: the line is not used";
        *(word_is(key, key_end, "immune") ? &s->immune : &s->blocked) = n;
        return NULL;
    }
    return "unknown key";
}

static void cs_masks(void)
{
    int i, k, n = 0;

    for (i = 0; i < cs_count; i++) {
        if (!custom_statuses[i].bit) {
            log_line("statuses file: [%s] has no bit: the section is not used", custom_statuses[i].name);
            for (k = 0; k < cs_source_count; k++)
                if (cs_sources[k].status == i)
                    cs_sources[k].status = 0xff;
            continue;
        }
        if (n != i) {
            custom_statuses[n] = custom_statuses[i];
            for (k = 0; k < cs_source_count; k++)
                if (cs_sources[k].status == i)
                    cs_sources[k].status = (BYTE)n;
        }
        if (custom_statuses[n].pulse && custom_statuses[n].strength < 0x800)
            custom_statuses[n].strength = 0x800;    /* the game's pulse goes 800 down from it and back */
        n++;
    }
    cs_count = n;
    cs_all = cs_healing = cs_reviving = cs_draining = 0;
    for (i = 0; i < n; i++) {
        cs_all |= custom_statuses[i].bit;
        cs_healing |= custom_statuses[i].healing_hurts ? custom_statuses[i].bit : 0;
        cs_reviving |= custom_statuses[i].revive_kills ? custom_statuses[i].bit : 0;
        cs_draining |= custom_statuses[i].drain_reverse ? custom_statuses[i].bit : 0;
    }
}

static BOOL cs_file_there;

/* apply_key: a word of a spell's `status` that neither the game nor this file knows. */
static const char *cs_unknown(const char *word, int length)
{
    static char problem[200];
    char name[CS_NAME_MOST + 1];
    int i;

    for (i = 0; i < length && i < CS_NAME_MOST; i++)
        name[i] = word[i];
    name[i] = 0;
    wsprintfA(problem, "unknown name in the list: %s is no status of the game, and it is not defined: %s", name,
              cs_file_there ? CS_FILE_NAME " has no section of that name with a bit" : "there is no " CS_FILE_NAME);
    return problem;
}

/* `status` and `status2`: the custom names are taken out of the text, so the game's list is read as ever. */
static const char *cs_names_out(char *value, char *end, DWORD *custom)
{
    char *q, *word_end;
    DWORD mask;

    for (q = value; (word_end = next_word(&q, end)) != NULL; q = word_end)
        if (cs_word(q, (int)(word_end - q), custom))
            for (; q < word_end; q++)
                *q = ' ';
        else if (!parse_flags(q, word_end, status_flags, 0xffffffffu, &mask))
            return cs_unknown(q, (int)(word_end - q));
    return NULL;
}

/* load_limits: nothing until the file says it. */
static void cs_limits_clear(void)
{
    int i;

    for (i = 0; i < (int)sizeof cs_limits; i++)
        ((BYTE *)cs_limits)[i] = 0;
    for (i = 0; i < CS_MOST; i++)
        cs_limit_names[i][0] = 0;
}

/* load_statuses_file, at a Re-init: the limits keep theirs by name until their file is read, which it is not when the characters stay as they were.
   By the names kept, not by the bits of before: a status whose section was out at one Re-init and is back at the next is the limit's again. */
static void cs_limits_follow(void)
{
    int who, i, k, s;

    for (who = 0; who < ROSTER_MAX; who++)
        for (i = 0; i < 12; i++)
            for (k = 0; k < 2; k++) {
                DWORD bits = 0;

                for (s = 0; s < CS_MOST; s++)
                    if (cs_limits[who][i].names[k] >> s & 1)
                        cs_word(cs_limit_names[s], lstrlenA(cs_limit_names[s]), &bits);
                cs_limits[who][i].bits[k] = bits;
            }
}

/* cs_limit: the places in cs_limit_names of the statuses in `bits`, a bit each. */
static BYTE cs_limit_name_bits(DWORD bits)
{
    int s, i, found = 0;

    for (s = 0; s < cs_count; s++) {
        if (!(custom_statuses[s].bit & bits))
            continue;
        for (i = 0; i < CS_MOST && cs_limit_names[i][0] && lstrcmpA(cs_limit_names[i], custom_statuses[s].name); i++)
            ;
        if (i == CS_MOST)
            continue;                   /* (cannot be: one reading of the limits file sees one set of statuses) */
        lstrcpyA(cs_limit_names[i], custom_statuses[s].name);
        found |= 1 << i;
    }
    return (BYTE)found;
}

/* finish_limit: the custom ones of a limit's section. `mode`, `percent`: as written, -1 without the line. */
static void cs_limit(int who, int index, BYTE *record, const DWORD custom[2], int mode, int mode2, int percent, int line)
{
    static const char *const does[3] = { "puts on", "takes off", "toggles" };
    struct cs_limit *l = &cs_limits[who][index];
    DWORD mask = *(const DWORD *)(record + REC_STATUS);
    BOOL beside = mask && mask != 0xffffffffu && record[REC_STATUS_CHANGE] >> 6 < 3;
    int s, k;

    l->bits[0] = custom[0];
    l->bits[1] = custom[1] & ~custom[0];
    l->names[0] = cs_limit_name_bits(l->bits[0]);
    l->names[1] = cs_limit_name_bits(l->bits[1]);
    if (!(custom[0] | custom[1]))
        return;
    if (mask == 0xffffffffu)
        record[REC_STATUS_CHANGE] = 0xff;       /* "no status" with a mode and a chance would be all of them */
    l->mode[0] = (BYTE)(beside ? record[REC_STATUS_CHANGE] >> 6 : mode < 0 ? 0 : mode);
    l->mode[1] = (BYTE)mode2;
    if (beside && percent < 0)                  /* only shown: the record's chance counts there */
        percent = (record[REC_STATUS_CHANGE] & 63) == 63 ? 100 : (record[REC_STATUS_CHANGE] & 63) * 4;
    l->chance = (BYTE)(percent < 0 ? 100 : percent);
    if (custom[0] & custom[1])
        log_line("limits file line %d: a custom status is in `status` and in `status2` of this limit: `status` counts for it", line);
    for (s = 0; s < cs_count; s++)
        for (k = 0; k < 2; k++)
            if (l->bits[k] & custom_statuses[s].bit)
                log_line("character %d limit %d-%d: %s %s, %d in 100, or the one chance of the game's statuses beside it", NEW_CHARACTER_FIRST_ID + who,
                         index / 3 + 1, index % 3 + 1, does[l->mode[k]], custom_statuses[s].name, l->chance);
}

/* limit_status2_apply: the limit's chance as the game has it in an action (0 to fc), or -1: it has no custom ones. */
static int cs_limit_chance(int who, int index)
{
    const struct cs_limit *l = &cs_limits[who][index];

    return !(l->bits[0] | l->bits[1]) ? -1 : l->chance >= 100 ? 0xfc : (l->chance + 2) / 4 * 4;
}

/* finish_spell: the custom statuses of a spell's own section (`bits`). They count before the lists of the statuses file, which were read earlier. */
static void cs_spell(int id, DWORD bits, int mode, int percent, BOOL beside, int line)
{
    static const char *const does[3] = { "puts on", "takes off", "toggles" };
    int s, i;

    for (s = 0; s < cs_count; s++) {
        if (!(custom_statuses[s].bit & bits))
            continue;
        for (i = 0; i < cs_source_count; i++)
            if (cs_sources[i].status == s && cs_sources[i].way == CS_BY_SPELL && cs_sources[i].id == id)
                break;
        if (i == CS_SOURCES_MOST) {
            log_line("spell file line %d: spell %d: %s is not used: more than %d spells, attacks and items have a custom status", line, id,
                     custom_statuses[s].name, CS_SOURCES_MOST);
            continue;
        }
        if (i < cs_source_count)
            log_line("spell file line %d: spell %d: %s is named here and in a list of " CS_FILE_NAME " (%s, %d in 100): this line counts, the list does not",
                     line, id, custom_statuses[s].name, does[cs_sources[i].cures & CS_WAY], cs_sources[i].chance);
        else
            cs_source_count++;
        cs_sources[i].status = (BYTE)s;
        cs_sources[i].way = CS_BY_SPELL;
        cs_sources[i].cures = (BYTE)(mode | CS_OWN);
        cs_sources[i].chance = (BYTE)percent;
        cs_sources[i].id = (WORD)id;
        if (beside)
            log_line("spell %d: %s %s, together with its other statuses", id, does[mode], custom_statuses[s].name);
        else
            log_line("spell %d: %s %s, %d in 100", id, does[mode], custom_statuses[s].name, percent);
    }
}

/* load_game_settings, at start-up and at "Re-init .ini files". */
static void load_statuses_file(void)
{
    char *text, *line, *end, *file_end;
    const char *fault;
    DWORD size = 0;
    int line_number = 0, problems = 0, in = -1, i;

    cs_count = cs_source_count = cs_lines = 0;
    cs_all = cs_healing = cs_reviving = cs_draining = 0;
    text = read_whole_file(CS_FILE_NAME, &size);
    cs_file_there = text != NULL;
    if (!text) {
        cs_limits_follow();
        return;
    }
    file_end = text + size;
    for (line = ui_text_start(text, size); line < file_end; line = end + 1) {
        char *start = line, *stop, *equals, *key_end, *value;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        line_number++;
        for (stop = start; stop < end; stop++)
            if ((*stop == ';' || *stop == '#') && (stop == start || is_space(stop[-1])))
                break;
        trim(&start, &stop);
        if (start == stop)
            continue;
        if (*start == '[') {
            struct custom_status *s = &custom_statuses[cs_count];

            in = -1;
            fault = NULL;
            start++;
            if (stop[-1] == ']')
                stop--;
            trim(&start, &stop);
            if (start == stop || stop - start > CS_NAME_MOST)
                fault = "a status's name is 1 to 23 characters";
            else if (cs_count == CS_MOST)
                fault = "more than 8 statuses";
            for (i = 0; !fault && start + i < stop; i++) {
                char c = start[i] >= 'A' && start[i] <= 'Z' ? (char)(start[i] + 0x20) : start[i];

                if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_'))
                    fault = "a status's name is letters, digits and _";
                s->name[i] = c;
            }
            if (cs_count < CS_MOST)         /* a ninth section has no place in the table */
                s->name[fault ? 0 : i] = 0;
            for (i = 0; !fault && status_flags[i].name; i++)
                if (word_is(start, stop, status_flags[i].name))
                    fault = "the game has a status of this name";
            for (i = 0; !fault && i < cs_count; i++)
                if (word_is(start, stop, custom_statuses[i].name))
                    fault = "this status has a section already";
            if (fault) {
                log_line("statuses file line %d: %s: its lines are not used", line_number, fault);
                problems++;
                continue;
            }
            s->bit = s->immune = s->blocked = 0;
            s->tint = s->pulse = s->healing_hurts = s->revive_kills = s->drain_reverse = 0;
            s->enemy_rule = 1;
            s->strength = 0x800;
            s->regen_rate = 100;
            cs_label_of_section(s);
            in = cs_count++;
            continue;
        }
        if (in < 0) {
            if (!cs_count && !problems++)
                log_line("statuses file line %d: before the first [name]: not used", line_number);
            continue;
        }
        for (equals = start; equals < stop && *equals != '='; equals++)
            ;
        key_end = equals;
        value = equals < stop ? equals + 1 : stop;
        trim(&start, &key_end);
        trim(&value, &stop);
        fault = cs_key(in, start, key_end, value, stop);
        if (fault) {
            log_line("statuses file line %d: %s", line_number, fault);
            problems++;
        }
    }
    VirtualFree(text, 0, MEM_RELEASE);
    cs_masks();
    cs_limits_follow();
    log_line("statuses file: %d custom status(es), %d source(s) (%d line(s) with problems)", cs_count, cs_source_count, problems);
}

/* ---- The places ---- */

/* An item command that comes to life at a "Re-init .ini files", behind this file's hook: its own hook goes in between. */
static BOOL cs_takes_rule(void *hook)
{
    if (!cs_live || cs_rule_next != CS_FN_RULE || !command_call_goes_to(CS_SITE_RULE, cs_rule_hook))
        return FALSE;
    cs_rule_next = (DWORD)hook;
    return TRUE;
}

/* The first place that is neither the game's nor this DLL's, or 0. */
static DWORD cs_unlike(void)
{
    if (command_call_goes_to(CS_SITE_RULE, command_hit_rule_hook))
        cs_rule_next = (DWORD)command_hit_rule_hook;
    else if (!command_call_goes_to(CS_SITE_RULE, (const void *)CS_FN_RULE))
        return CS_SITE_RULE;
    if (command_call_goes_to(CS_SITE_ELEMENT, lb_element_hook))
        cs_element_next = (DWORD)lb_element_hook;
    else if (!command_call_goes_to(CS_SITE_ELEMENT, (const void *)CS_FN_ELEMENT))
        return CS_SITE_ELEMENT;
    if (!command_call_goes_to(CS_SITE_PENDING, (const void *)CS_FN_CHANGE))
        return CS_SITE_PENDING;
    if (*(const DWORD *)CS_ENTRY_DRIFT != CS_FN_DRIFT)
        return CS_ENTRY_DRIFT;
    return command_call_goes_to(SITE_HIT_TARGET, hit_target_hook) ? 0 : SITE_HIT_TARGET;
}

/* After every other hook at start-up, and at "Re-init .ini files": the places, once, when there is a status. */
static void cs_install(void)
{
    static LONG done;
    DWORD at;
    int i;

    if (!cs_count)
        return;
    if (!InterlockedExchange(&done, 1)) {
        if ((at = cs_unlike()) != 0) {
            log_line("custom status: NOT on: the code at %08lx is not the expected one: nothing is changed, " CS_FILE_NAME " does nothing", at);
            return;
        }
        if (!patch_call(CS_SITE_RULE, cs_rule_next, cs_rule_hook) || !patch_call(CS_SITE_ELEMENT, cs_element_next, cs_element_hook) ||
            !patch_call(CS_SITE_PENDING, CS_FN_CHANGE, cs_pending_hook) || !patch_pointer(CS_ENTRY_DRIFT, CS_FN_DRIFT, cs_drift_hook)) {
            log_line("custom status: NOT on: a place could not be written (see the line above); those written only pass on");
            return;                     /* cs_live stays 0: every hook calls the game's routine and nothing else */
        }
        cs_live = 1;
        at = command_call_goes_to(CS_SITE_DRAIN_NT, (const void *)CS_FN_DRAIN) ? CS_SITE_DRAIN_NT : CS_SITE_DRAIN;
        cs_drain_live = command_call_goes_to(at, (const void *)CS_FN_DRAIN) && patch_call(at, CS_FN_DRAIN, cs_drain_hook);
        if (!cs_drain_live)
            log_line("custom status: drain = reverse does nothing (the call at %08x is not the game's); the rest works", CS_SITE_DRAIN);
        cs_tint_live = patch_call(CS_SITE_COLOUR, CS_FN_COLOUR, cs_colour_hook);
        if (!cs_tint_live)
            log_line("custom status: the bodies are not coloured (the call at %08x is not the game's); the rest works", CS_SITE_COLOUR);
    }
    if (!cs_live) {
        log_line("custom status: NOT on (see the line at start-up)");
        return;
    }
    for (i = 0; i < cs_count; i++) {
        const struct custom_status *s = &custom_statuses[i];
        int bit = 16;

        while (!(s->bit >> bit & 1))
            bit++;
        log_line("custom status: %s is on: bit %d (a battle script reads it at %04x), healing %s, reviving %s, drains %s, Regen %d%%, immune %08lx, blocked by %08lx",
                 s->name, bit, 0x4020 + bit, s->healing_hurts ? "hurts" : "as ever", s->revive_kills ? "kills" : "as ever", s->drain_reverse ? "reversed" : "as ever", s->regen_rate, s->immune, s->blocked);
    }
    cs_names_install();
    csg_install();
}
/* ==== CUSTOM STATUS: END ==== */
