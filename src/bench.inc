/* bench.inc - (bench) experience for the new characters who wait in the PHS.

   After a won fight the game gives its nine who wait half of the fight's EXP: 005c6e7b(bits of who waits), called once,
   at 00431817, after the party had its own (each member's bit is taken out of the word there, a seat's too: 004316a9). It
   looks at the records 0 to 8 with an ID below 9 only. bench_level_hook stands at that call: it lets the game's pass run
   as always, then once more for each new character who waits, with that character's record in Cloud's place in memory and
   nobody else's bit set. The amount, the levels, HP and MP and whatever other mods changed in the routine are the game's:
   nothing is worked out here. Whose growth counts, growth_pointer_hook takes from bench_who meanwhile.
   Who waits: in a seat: shown (his bit is in the game's word) and his record is made; without a seat: he has a record and
   is not hidden (the PHS's rule, phs_build_list_hook). Each is looked at once: nobody gets it twice.
   Without a character file nothing is changed. One place is written, all the others are compared first.
   The hook also writes one line for the battle: the EXP before and after, and the level, of every new character in the party
   (the game has finished the party by then: 005c7260 kept EXP and level before it per party slot) and of all who wait. */
#define BENCH_PARTY_EXP         0x00c06640u     /* a dword per party slot: EXP before the battle's */
#define BENCH_PARTY_LEVEL       0x00c06724u     /* a byte per party slot: the level before */
#define BENCH_FIGHT_EXP         0x0099e2c0u
#define BENCH_FIGHT_AP          0x0099e2c4u
#define BENCH_AT_WORD           0x00431810u     /* mov ecx,[009ae128]; push ecx; then the call at HPP_SITE_LEVEL */
#define BENCH_AT_AFTER          0x0043181cu     /* add esp,4 */
#define BENCH_AT_PARTY_LOOP     0x004316acu     /* where the party's loop over the records starts (record_loop_starts) */
#define BENCH_AT_GROWTH         0x005c72a2u     /* its call of the growth record (growth_pointer_sites) */

typedef void (__cdecl *bench_pass)(DWORD);

/* What stood at the call, as things are now: hp_share's hook, hp_percent's or the game's routine. */
static bench_pass bench_next(void)
{
    return hpx_live ? hpx_level_hook : hpp_level_live ? hpp_level_hook : (bench_pass)HPP_FN_LEVEL;
}

static void bench_one(struct new_character *c, BYTE *record)
{
    BYTE *place = (BYTE *)ADDR_SAVE_RECORDS, kept[SAVE_RECORD_SIZE], id = record[0];
    int k;

    for (k = 0; k < 9 && !c->seated; k++)       /* (a seat's own curves are in the table already) */
        if (c->own_curve_set[k])
            copy_bytes(growth_curves + (OWN_CURVE_FIRST + SEAT_MAX * 9 + k) * CURVE_SIZE, c->own_curve[k], CURVE_SIZE);
    copy_bytes(kept, place, SAVE_RECORD_SIZE);
    copy_bytes(place, record, SAVE_RECORD_SIZE);
    place[0] = 0;
    bench_who = c;
    bench_next()(1);                            /* bit 0: only the one with ID 0 */
    bench_who = NULL;
    place[0] = id;                              /* (without a seat it is an old seat's, or fe) */
    copy_bytes(record, place, SAVE_RECORD_SIZE);
    copy_bytes(place, kept, SAVE_RECORD_SIZE);
}

/* Without a seat only: the maximum HP and MP in the record, which the PHS works out for everybody else as it opens. They rise in the
   proportion of the base, up to the ceiling; exact again when the character comes into the party. `was`: the record before. */
static void bench_maxima(BYTE *record, const BYTE *was)
{
    int k;

    for (k = 0; k < 2; k++) {                   /* 0 HP: +2c, base +2e, maximum +38; 1 MP: +30, +32, +3a */
        const WORD *old = (const WORD *)(was + 0x2c + 4 * k);
        WORD *now = (WORD *)(record + 0x2c + 4 * k), *most = (WORD *)(record + 0x38 + 2 * k);
        DWORD most_was = *most, cap, n;

        if (now[1] == old[1])
            continue;
        if (k)
            cap = most_was > 999 ? 9999 : 999;
        else if (hpx_used(HPX_FOUR_OF(was)))
            cap = 9999;                         /* (hp share) the game's own maximum stands there */
        else
            cap = most_was > (DWORD)hpp_game_cap() ? PL_HP_MOST : (DWORD)hpp_game_cap();
        n = old[1] ? most_was * now[1] / old[1] : most_was;     /* (words: fits) */
        *most = (WORD)(n > cap ? cap : n);
        if (old[0] <= most_was && now[0] > *most)
            now[0] = *most;
    }
}

/* The line's room: wsprintfA writes 1024 bytes at most, the time before it and " and N more" behind it among them. */
static struct { char text[1000]; int length, people, more, cap, cap_unknown; } bench_line;

static void bench_say(const struct new_character *c, const char *where, DWORD exp_was, int level_was, const BYTE *record, const char *state)
{
    char one[320];
    int n = wsprintfA(one, "%scharacter %d %s: EXP %lu -> %lu, level ", bench_line.people ? "; " : "", character_file_id(c), where, exp_was,
                      *(const DWORD *)(record + 0x3c));

    n += record[1] != level_was ? wsprintfA(one + n, "%d -> %d", level_was, record[1]) : wsprintfA(one + n, "%d", record[1]);
    if (bench_line.cap && record[1] >= bench_line.cap)
        n += wsprintfA(one + n, ", at or above the cap: no level until the cap passes %d", record[1]);
    else if (record[1] < 99 && !bench_line.cap_unknown)
        n += wsprintfA(one + n, ", %lu to the next", *(const DWORD *)(record + 0x80));
    n += wsprintfA(one + n, "%s%s", state, c->remake_on_load > 0 ? ", made again from its sheet at the next load" : "");
    if (bench_line.length + n > 960) {
        bench_line.more++;
        return;
    }
    lstrcpyA(bench_line.text + bench_line.length, one);
    bench_line.length += n;
    bench_line.people++;
}

static void bench_line_begin(void)
{
    int tier;

    omc_option(omc_tier, "LevelCap", &tier);
    bench_line.cap = omc_level_cap();
    bench_line.cap_unknown = omc_detected && tier == OMC_SIGNATURE;
    bench_line.people = bench_line.more = 0;
    bench_line.length = wsprintfA(bench_line.text, "won battle: EXP %lu, AP %lu", *(const DWORD *)BENCH_FIGHT_EXP, *(const DWORD *)BENCH_FIGHT_AP);
    if (bench_line.cap)
        bench_line.length += wsprintfA(bench_line.text + bench_line.length, " (Gameplay Tweaks' level cap now %d)", bench_line.cap);
    else if (bench_line.cap_unknown)
        bench_line.length += wsprintfA(bench_line.text + bench_line.length, " (Gameplay Tweaks' level cap is on, a version this DLL does not know)");
    bench_line.length += wsprintfA(bench_line.text + bench_line.length, ": ");
}

static void bench_party(void)
{
    int slot;

    for (slot = 0; slot < 3; slot++) {
        int id = ((const BYTE *)ADDR_PARTY)[slot];
        const struct new_character *c = new_characters_live ? new_character(id) : NULL;
        const BYTE *record = c ? new_character_record(id) : NULL;

        if (record && record[0] == (BYTE)id)
            bench_say(c, "in the party", ((const DWORD *)BENCH_PARTY_EXP)[slot], ((const BYTE *)BENCH_PARTY_LEVEL)[slot], record,
                      *(const DWORD *)(ADDR_ACTOR_STATE + slot * 0x68) & 0x4001 ? ", KO or petrified at the end" : "");
    }
}

static void __cdecl bench_level_hook(DWORD who)
{
    BYTE was[SAVE_RECORD_SIZE];
    int i;

    bench_line_begin();
    bench_party();
    bench_next()(who);                          /* the game's nine first, with the game's random numbers */
    for (i = 0; i < ROSTER_MAX && new_characters_live; i++) {
        struct new_character *c = &new_characters[i];
        int id = character_seat_id(c);
        BYTE *record = id >= 0 ? new_character_record(id) : c->record;

        if (!c->defined || (id >= 0 ? !(who & (1u << id)) || record[0] != (BYTE)id : !c->has_record || c->hidden))
            continue;
        copy_bytes(was, record, SAVE_RECORD_SIZE);
        bench_one(c, record);
        if (id < 0)
            bench_maxima(record, was);
        bench_say(c, "waiting", *(const DWORD *)(was + 0x3c), was[1], record, "");
    }
    if (bench_line.people)
        log_line(bench_line.more ? "%s and %d more" : "%s", bench_line.text, bench_line.more);
}

/* The first place that is not as expected, or 0. */
static DWORD bench_unlike(void)
{
    static const BYTE word[7] = { 0x8b, 0x0d, 0x28, 0xe1, 0x9a, 0x00, 0x51 }, after[3] = { 0x83, 0xc4, 0x04 };
    static const BYTE pass[126] = {             /* 005c6e7b to 005c6ef8: from record 0, ID below 9, its bit, its record. What follows is not compared: other mods change the share there, and that counts here too */
        0x55, 0x8b, 0xec, 0x83, 0xec, 0x18, 0xc7, 0x45, 0xfc, 0x00, 0x00, 0x00, 0x00, 0xeb, 0x09, 0x8b, 0x45, 0xfc, 0x83, 0xc0, 0x01,
        0x89, 0x45, 0xfc, 0x83, 0x7d, 0xfc, 0x09, 0x0f, 0x8d, 0xfb, 0x00, 0x00, 0x00, 0x8b, 0x4d, 0xfc, 0x69, 0xc9, 0x84, 0x00, 0x00,
        0x00, 0x33, 0xd2, 0x8a, 0x91, 0x8c, 0xfd, 0xdb, 0x00, 0x83, 0xfa, 0x09, 0x0f, 0x8d, 0xdc, 0x00, 0x00, 0x00, 0x8b, 0x45, 0xfc,
        0x69, 0xc0, 0x84, 0x00, 0x00, 0x00, 0x33, 0xc9, 0x8a, 0x88, 0x8c, 0xfd, 0xdb, 0x00, 0xba, 0x01, 0x00, 0x00, 0x00, 0xd3, 0xe2,
        0x8b, 0x45, 0x08, 0x23, 0xc2, 0x85, 0xc0, 0x0f, 0x84, 0xb7, 0x00, 0x00, 0x00, 0x8b, 0x4d, 0xfc, 0x69, 0xc9, 0x84, 0x00, 0x00,
        0x00, 0x81, 0xc1, 0x8c, 0xfd, 0xdb, 0x00, 0x89, 0x4d, 0xe8, 0x8b, 0x55, 0xe8, 0x33, 0xc0, 0x8a, 0x42, 0x01, 0x89, 0x45, 0xf8,
    };

    return !command_call_goes_to(HPP_SITE_LEVEL, (const void *)bench_next()) ? HPP_SITE_LEVEL
         : !bytes_are(BENCH_AT_WORD, word, sizeof word) ? BENCH_AT_WORD
         : !bytes_are(BENCH_AT_AFTER, after, sizeof after) ? BENCH_AT_AFTER
         : *(const int *)BENCH_AT_PARTY_LOOP != -seat_count - 1 ? BENCH_AT_PARTY_LOOP
         : !bytes_are(HPP_FN_LEVEL, pass, sizeof pass) ? HPP_FN_LEVEL
         : !command_call_goes_to(BENCH_AT_GROWTH, (const void *)growth_pointer_hook) ? BENCH_AT_GROWTH : 0;
}

/* At a kernel load, once, after hp_percent and hp_share have settled what stands at the call. */
static void bench_install(void)
{
    static LONG tried;
    DWORD bad;

    if (!new_characters_live || InterlockedExchange(&tried, 1))
        return;
    bad = bench_unlike();
    if (bad || !patch_call(HPP_SITE_LEVEL, (DWORD)bench_next(), bench_level_hook)) {
        log_line("bench: experience for the new characters who wait in the PHS: NOT on: the code at %08lx is not the expected one or cannot be written: they get none, as before", bad ? bad : (DWORD)HPP_SITE_LEVEL);
        return;
    }
    bench_live = 1;
    log_line("bench: experience for the new characters who wait in the PHS: on (the call at %08lx)", (DWORD)HPP_SITE_LEVEL);
}
