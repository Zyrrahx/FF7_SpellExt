/* master_materia.inc - (master materia) Master Magic, Master Summon and Master Command with SpellExt's entries.

   The game's three masters add fixed lists: 005cdb18 the kernel spells 00-37, 005cdb76 the sixteen summons with uses ff
   (no limit), 005cdab6 the commands 05 06 07 09 0a 0b 0c. It knows a master by the low digit of its materia's type (8
   Command, a Magic, c Summon), and so does this. To those lists comes what some ordinary materia can give:
     Master Magic    every spell of the Magic list that a magic or summon materia (type 9 or b) gives at a level it has;
     Master Summon   every summon that one gives, with uses ff whatever else gives it;
     Master Command  every live new command that a command materia (type 6) gives at a level it has (the commands' part:
                     "Master Command" in spellext.c). Added, never in place of a lower level's.
   Not: `materia = any` alone (everybody has it), `materia = none`, and whatever has `master = no`.
   A support materia linked to a master calls routines of the game that take no materia (seven calls, master_sites); each
   gets the game's own numbers, and the same is done for the added spells. Without a master worn nothing here writes. */

enum { MASTER_COMMAND = 0x08, MASTER_MAGIC = 0x0a, MASTER_SUMMON = 0x0c };      /* the type's low digit */
enum { MASTER_ALL, MASTER_QUADRA, MASTER_TURBO, MASTER_FLAGS };                 /* master_support's `what` */
#define FN_RANDOM_BELOW         0x005c8bdcu  /* FUN_005c8bdc(n): 0 to n - 1, one byte of the game's random numbers */
#define ADDR_COUNTER_KINDS      0x007b769cu  /* by an entry's kind: 02 a spell, ff a command, 01 Attack */
#define ADDR_MASTER_COMMANDS    0x007b7688u  /* the seven commands 005c8c90 chooses from */

static BOOL master_commands_due;            /* the rebuild in progress has not come to Master Command's added commands yet */
static void master_commands_add(void);                          /* ("Master Command", with the new commands) */
static int master_command_picks(int actor, BYTE *commands);
static BOOL bytes_are(DWORD address, const BYTE *bytes, int count);

/* The low digit of a materia's type, or -1: no such record in the table in use, or an empty place (ff). */
static int materia_digit(int id)
{
    if (id < 0 || id >= (materia_base == materia_table ? MATERIA_COUNT_EXTENDED - 1 : MATERIA_COUNT_ORIGINAL))
        return -1;
    return materia_base[id * MATERIA_RECORD_SIZE + 0x0d] & 0x0f;
}

/* Is a materia of that type among the sixteen of the character being rebuilt? */
static BOOL master_worn(int digit)
{
    const DWORD *materia = (const DWORD *)ADDR_REBUILD_MATERIA;
    int m;

    for (m = 0; m < 16; m++)
        if (materia_digit((int)(materia[m] & 0xff)) == digit)
            return TRUE;
    return FALSE;
}

/* Does spell `i` belong to the master of that type? */
static BOOL master_has(int i, int digit)
{
    const struct spell *spell = &spells[i];
    int g;

    if (spell->no_master || digit != (spell->is_summon ? MASTER_SUMMON : MASTER_MAGIC))
        return FALSE;
    for (g = 0; g < spell->grant_count; g++) {
        int d = materia_digit(spell->grant_materia[g]);

        if ((d == 0x09 || d == 0x0b) && materia_level(spell->grant_materia[g], 0xffffffu) >= spell->grant_level[g])
            return TRUE;
    }
    return FALSE;
}

/* ... or does its materia line name such a master itself? */
static BOOL master_gives(int i, int digit)
{
    int g;

    if (master_has(i, digit))
        return TRUE;
    for (g = 0; g < spells[i].grant_count; g++)
        if (materia_digit(spells[i].grant_materia[g]) == digit)
            return TRUE;
    return FALSE;
}

/* ---- A support materia linked to Master Magic or Master Summon ----
   The game's routine first, then for the added spells what the hooks of an ordinary materia do (all_magic_hook ...). */
static void master_support(int digit, int what, BYTE value)
{
    int i, turbo;

    for (i = 0; spell_support && i < spell_count; i++) {
        struct spell_support *s = &spell_support[i];

        if (!master_gives(i, digit))
            continue;
        switch (what) {
        case MASTER_ALL:
            s->all_uses += value;
            break;
        case MASTER_QUADRA:
            s->quadra_count++;
            s->quadra_uses += value;
            break;
        case MASTER_TURBO:
            turbo = (s->flags >> 5) + value;
            if (turbo > 5)
                turbo = 5;
            s->flags = (BYTE)((s->flags & 0x1f) | turbo << 5);
            break;
        case MASTER_FLAGS:
            s->flags |= value;
            break;
        }
    }
}

#define MASTER_HOOK(name, routine, digit, what) \
static void __cdecl name(unsigned value) \
{ \
    ((void (__cdecl *)(unsigned))(routine))(value); \
    master_support(digit, what, (BYTE)value); \
}
#define MASTER_FLAGS_HOOK(name, routine, digit) \
static void __cdecl name(void) \
{ \
    ((void (__cdecl *)(void))(routine))(); \
    master_support(digit, MASTER_FLAGS, *(const BYTE *)ADDR_SUPPORT_FLAG); \
}
MASTER_HOOK(master_all_hook, 0x005ccdaeu, MASTER_MAGIC, MASTER_ALL)
MASTER_HOOK(master_quadra_magic_hook, 0x005ccc4bu, MASTER_MAGIC, MASTER_QUADRA)
MASTER_HOOK(master_quadra_summon_hook, 0x005cccefu, MASTER_SUMMON, MASTER_QUADRA)
MASTER_HOOK(master_turbo_magic_hook, 0x005cc623u, MASTER_MAGIC, MASTER_TURBO)
MASTER_HOOK(master_turbo_summon_hook, 0x005cc59bu, MASTER_SUMMON, MASTER_TURBO)
MASTER_FLAGS_HOOK(master_flags_magic_hook, 0x005cca2eu, MASTER_MAGIC)
MASTER_FLAGS_HOOK(master_flags_summon_hook, 0x005cc8afu, MASTER_SUMMON)

static const struct { DWORD site, target; void *hook; } master_sites[] = {
    { 0x005ccda2, 0x005ccdae, master_all_hook },                /* All (with Master Summon the game does nothing) */
    { 0x005ccb77, 0x005ccc4b, master_quadra_magic_hook },       /* Quadra Magic */
    { 0x005ccb9b, 0x005cccef, master_quadra_summon_hook },
    { 0x005cc49f, 0x005cc623, master_turbo_magic_hook },        /* MP Turbo */
    { 0x005cc4c3, 0x005cc59b, master_turbo_summon_hook },
    { 0x005cc7fa, 0x005cca2e, master_flags_magic_hook },        /* MP Absorb, HP Absorb, Steal as well, Added Cut */
    { 0x005cc813, 0x005cc8af, master_flags_summon_hook },
};

/* ---- Counter, Magic Counter, Sneak Attack, Final Attack linked to a master ----
   The game notes fd (Master Command), fe (Magic) or ff (Summon) and in battle 005c8eeb has one of three routines choose:
   one of 7 commands, of the spells 00-35, of the 16 summons, each with one byte of the random numbers. */
static BOOL master_picks_known;             /* the three routines and their table are the game's */

static const struct { DWORD at; BYTE bytes[12]; int count; } master_pick_code[] = {
    { 0x005c8c96, { 0x6a, 0x07, 0xe8, 0x3f, 0xff, 0xff, 0xff }, 7 },
    { 0x005c8cc1, { 0x6a, 0x36, 0xe8, 0x14, 0xff, 0xff, 0xff }, 7 },
    { 0x005c8cde, { 0x6a, 0x10, 0xe8, 0xf7, 0xfe, 0xff, 0xff }, 7 },
    { 0x007b7690, { 0x90, 0x8c, 0x5c, 0x00, 0xbd, 0x8c, 0x5c, 0x00, 0xda, 0x8c, 0x5c, 0x00 }, 12 },
};

/* The choice for actor's entry fd, fe or ff among the game's and ours together: still one random byte. FALSE: there is
   nothing of ours, and nothing was done (the game chooses). */
static BOOL master_pick(int actor, int kind, unsigned id, unsigned *out, unsigned *flags)
{
    int digit = id == 0xfd ? MASTER_COMMAND : id == 0xfe ? MASTER_MAGIC : MASTER_SUMMON;
    int games = id == 0xfd ? 7 : id == 0xfe ? 0x36 : 0x10, ours = 0, r, i;
    BYTE commands[16];

    if (!master_picks_known || *(const BYTE *)(ADDR_COUNTER_KINDS + kind) != (id == 0xfd ? 0xff : 0x02))
        return FALSE;
    if (id == 0xfd)
        ours = master_command_picks(actor, commands);
    else
        for (i = 0; i < spell_count; i++)
            ours += master_gives(i, digit) != 0;
    if (!ours)
        return FALSE;
    r = ((int (__cdecl *)(int))FN_RANDOM_BELOW)(games + ours);
    if (id == 0xfd || r < games) {
        unsigned chosen = id == 0xfd ? (r < games ? *(const BYTE *)(ADDR_MASTER_COMMANDS + r) : commands[r - games])
                        : id == 0xfe ? (unsigned)r : (unsigned)r + 0x38;

        *flags = ((unsigned (__cdecl *)(int, int, unsigned, unsigned *))FN_COUNTER_PICK)(actor, kind, chosen, out);
        if (r >= games)
            log_line("counter: actor %d uses command %02x, chosen among Master Command's", actor, chosen);
        return TRUE;
    }
    for (r -= games, i = 0; i < spell_count; i++)
        if (master_gives(i, digit) && !r--)
            break;
    out[0] = spells[i].is_summon ? 3 : 2;       /* (as counter_pick_hook) */
    out[1] = spells[i].id;
    *flags = spells[i].record[REC_TARGET_FLAGS];
    log_line("counter: actor %d casts ID %d, chosen among %s's", actor, out[1], digit == MASTER_SUMMON ? "Master Summon" : "Master Magic");
    return TRUE;
}

/* The game's Mega All. The code of Gameplay Tweaks' More Materia Pairs in it goes over the menu until an empty entry comes
   and knows no end: with all sixteen filled (Master Command does that easily) it went on into the magic slots. The byte
   behind the sixteenth entry says "empty" while it runs. */
static void master_mega_all(DWORD materia)
{
    BYTE *record = *(BYTE **)ADDR_REBUILD_RECORD, *behind = record + 0x4c + 16 * 6, was = *behind;

    *behind = 0xff;
    ((void (__cdecl *)(DWORD))FN_MEGA_ALL)(materia);
    *behind = was;
}

static void master_install(void)
{
    unsigned i, done = 0;

    for (i = 0; i < sizeof master_sites / sizeof master_sites[0]; i++)
        done += patch_call(master_sites[i].site, master_sites[i].target, master_sites[i].hook);
    for (i = 0; i < sizeof master_pick_code / sizeof master_pick_code[0]; i++)
        if (!bytes_are(master_pick_code[i].at, master_pick_code[i].bytes, master_pick_code[i].count))
            break;
    master_picks_known = i == sizeof master_pick_code / sizeof master_pick_code[0];
    log_line("master materia: %u of %u calls of the support materia; counters: %s", done, (unsigned)(sizeof master_sites / sizeof master_sites[0]),
             master_picks_known ? "the added entries take part" : "NOT followed, the code that chooses is not the game's");
}
