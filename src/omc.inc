/* omc.inc - OTHER MODS' CODE: recognising another mod's patch of the game's code, so a SpellExt feature can use the
   site that mod moved, chain behind its call, or say clearly which of its options stands in the way.

   Gameplay Tweaks (Postscriptthree's 7th Heaven mod) is its first and only table: omc_gt178.inc, GENERATED from GT
   1.78's hext files by tools/work/compat_gameplaytweaks/pyscripts/gen_omc_gt.py (never edited by hand). Naming a MOD
   here is fine; nothing names a character.

   Each GT folder (one option value's hext files) is found at one of three tiers:
     OMC_KNOWN      every byte its hext writes is in memory (a byte another GT folder that can be on at the same time
                    writes there counts as well; in the spans an adaptation does not rest on, a third mod's byte counts
                    too, never the game's own: Enhanced Stock UI rewrites parts of GT's menu code): SpellExt adapts (the
                    site lists, chains and the thunk at their sites);
     OMC_SIGNATURE  the known test fails but GT's mark is there (a jump from one of its game sites into one of its code
                    caves, or the first bytes of a rewritten block): another GT version or an edited copy. Nothing is
                    adapted; the refusal lines name the option and what to turn off;
     OMC_NONE       neither: today's behaviour and today's lines.
   The memory is read ONCE (omc_detect, at the first reading of the game file, from the first kernel load, before any
   table is moved), and the Character Order Randomizer folder also at DllMain, for the field limits' start-up half.
   Every adaptation reads the tiers kept here, never the bytes again (by then SpellExt's own writes are in GT's spans).

   gameplay_tweaks_compat = yes | no in the game file (taken at start-up; yes unless it says no): no keeps the
   recognition and the naming lines and adapts nothing (SpellExt then refuses as SpellExt 1.0 does).

   OMC PURE BEGIN ... OMC PURE END holds what the offline harness compiles by itself (gcc -m32, over memory images):
   no Windows call, no C runtime. */

/* OMC PURE BEGIN */
enum { OMC_NONE, OMC_SIGNATURE, OMC_KNOWN };
enum { OMC_T_MATERIA, OMC_T_WEAPON, OMC_T_ARMOUR, OMC_T_LIMIT, OMC_T_BATTLE_ITEMS, OMC_T_SCRIPT_POS, OMC_T_COUNT };
struct omc_span { DWORD at; WORD length; WORD off; BYTE essential; WORD vanilla_off; };
struct omc_alt { DWORD at; BYTE value; };
struct omc_sig { DWORD at; BYTE kind, length; WORD off; };
struct omc_cave { DWORD low, high; };
struct omc_folder { const char *folder, *id, *option; int value; WORD first_span, spans, first_sig, sigs; BYTE shared; };   /* shared: more than one option turns it on: it names, never decides */
struct omc_operand { DWORD operand, holds; BYTE folder, table, prefix_length; BYTE prefix[4]; };
typedef const BYTE *(*omc_reader)(DWORD at, DWORD n);  /* n bytes at a game address, or NULL when not all are readable */

#include "omc_gt178.inc"

static int omc_same_text(const char *a, const char *b)
{
    while (*a && *a == *b)
        a++, b++;
    return *a == *b;
}

static int omc_same_bytes(const BYTE *a, const BYTE *b, int n)
{
    while (n-- > 0)
        if (*a++ != *b++)
            return 0;
    return 1;
}

static DWORD omc_dword(const BYTE *p)
{
    return p[0] | (DWORD)p[1] << 8 | (DWORD)p[2] << 16 | (DWORD)p[3] << 24;
}

/* Is `have` at `at` a byte another GT folder (one that can be on with it) writes there? */
static int omc_alt_ok(DWORD at, BYTE have)
{
    int low = 0, high = OMC_GT_ALT_COUNT - 1;

    while (low <= high) {
        int mid = (low + high) / 2;
        const struct omc_alt *a = &omc_gt_alts[mid];

        if (a->at < at || (a->at == at && a->value < have))
            low = mid + 1;
        else if (a->at > at || a->value > have)
            high = mid - 1;
        else
            return 1;
    }
    return 0;
}

static int omc_in_cave(DWORD at)
{
    int i;

    for (i = 0; i < (int)(sizeof omc_gt_caves / sizeof omc_gt_caves[0]); i++)
        if (at >= omc_gt_caves[i].low && at < omc_gt_caves[i].high)
            return 1;
    return 0;
}

/* Is GT's mark there? A jump from its site into one of GT's caves, or the first bytes of a rewritten block. */
static int omc_sig_there(const struct omc_sig *sig, omc_reader read)
{
    const BYTE *p = read(sig->at, sig->kind ? sig->length : 5);

    if (!p)
        return 0;
    if (sig->kind)
        return omc_same_bytes(p, omc_gt_sig_bytes + sig->off, sig->length);
    return p[0] == omc_gt_sig_bytes[sig->off] && omc_in_cave(sig->at + 5 + omc_dword(p + 1));
}

/* The Enemy Stat Multiplier's value is two bytes (the factor over the divisor) inside the scaler. Its folders
   EnemyScaling\\NoRando and EnemyScaling\\Rando come with a pair of their own, which the value's folder then overwrites.
   omc_factor: the folder whose pair is there, or -1. So the scaler's folders are known with any of the five pairs, and a
   value's folder only with exactly its own. */
#define OMC_FACTOR_AT           0x009a7836u
#define OMC_DIVISOR_AT          0x009a783bu
static int omc_factor(omc_reader read)
{
    static const BYTE of[5][3] = { { OMC_F_ENEMYSCALING_10_, 0x0a, 0x0b }, { OMC_F_ENEMYSCALING_20_, 5, 6 }, { OMC_F_ENEMYSCALING_30_, 0x0a, 0x0d },
                                   { OMC_F_ENEMYSCALING_50_, 2, 3 }, { OMC_F_ENEMYSCALING_100_, 1, 2 } };
    const BYTE *a = read(OMC_FACTOR_AT, 1), *b = read(OMC_DIVISOR_AT, 1);
    int i;

    for (i = 0; a && b && i < 5; i++)
        if (*a == of[i][1] && *b == of[i][2])
            return of[i][0];
    return -1;
}

static int omc_folder_tier(int f, omc_reader read)
{
    if (f == OMC_F_ENEMYSCALING_10_ || f == OMC_F_ENEMYSCALING_20_ || f == OMC_F_ENEMYSCALING_30_ || f == OMC_F_ENEMYSCALING_50_ || f == OMC_F_ENEMYSCALING_100_)
        return omc_factor(read) == f ? OMC_KNOWN : OMC_NONE;
    const struct omc_folder *folder = &omc_gt_folders[f];
    int s, k, known = 1;

    for (s = folder->first_span; known && s < folder->first_span + folder->spans; s++) {
        const struct omc_span *span = &omc_gt_spans[s];
        const BYTE *p = read(span->at, span->length), *want = omc_gt_bytes + span->off;

        if (!p) {
            known = 0;
            break;
        }
        for (k = 0; k < span->length; k++)
            if (p[k] != want[k] && ((span->at + k != OMC_FACTOR_AT && span->at + k != OMC_DIVISOR_AT) || omc_factor(read) < 0) && !omc_alt_ok(span->at + k, p[k]) &&
                (span->essential || p[k] == omc_gt_vanilla[span->vanilla_off + k])) {
                known = 0;      /* (a span the adaptation does not rest on may hold a third mod's byte; never the game's own) */
                break;
            }
    }
    if (known)
        return OMC_KNOWN;
    for (s = folder->first_sig; s < folder->first_sig + folder->sigs; s++)
        if (omc_sig_there(&omc_gt_sigs[s], read))
            return OMC_SIGNATURE;
    return OMC_NONE;
}

/* Does folder f write exactly the bytes that are at `at`? */
static int omc_folder_wrote(int f, DWORD at, int n, omc_reader read)
{
    const struct omc_folder *folder = &omc_gt_folders[f];
    const BYTE *p = read(at, n);
    int s;

    for (s = folder->first_span; p && s < folder->first_span + folder->spans; s++) {
        const struct omc_span *span = &omc_gt_spans[s];

        if (at >= span->at && at + n <= span->at + span->length)
            return omc_same_bytes(p, omc_gt_bytes + span->off + (at - span->at), n);
    }
    return 0;
}

/* An option at the signature tier: is every mark of it that is there a KNOWN folder's of another option? (The Enemy Stat
   Multiplier and the Enemy Randomizer write the same two jumps.) Then it is not on, and the summary does not name it. */
static int omc_only_anothers(const BYTE *tier, const char *id, omc_reader read)
{
    int f, g, s;

    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++) {
        const struct omc_folder *folder = &omc_gt_folders[f];

        if (tier[f] != OMC_SIGNATURE || folder->shared || !omc_same_text(folder->id, id))
            continue;
        for (s = folder->first_sig; s < folder->first_sig + folder->sigs; s++) {
            const struct omc_sig *sig = &omc_gt_sigs[s];

            if (!omc_sig_there(sig, read))
                continue;
            for (g = 0; g < OMC_GT_FOLDER_COUNT; g++)
                if (tier[g] == OMC_KNOWN && !omc_same_text(omc_gt_folders[g].id, id) &&
                    omc_folder_wrote(g, sig->at, sig->kind ? sig->length : 5, read))
                    break;
            if (g == OMC_GT_FOLDER_COUNT)
                return 0;
        }
    }
    return 1;
}

static DWORD omc_folder_bytes(int f)
{
    const struct omc_folder *folder = &omc_gt_folders[f];
    DWORD n = 0;
    int s;

    for (s = folder->first_span; s < folder->first_span + folder->spans; s++)
        n += omc_gt_spans[s].length;
    return n;
}

/* An option (GT's mod.xml ID) as one: the KNOWN folder of its with the most bytes (two values of one option often
   share their spans, the larger holding the smaller), or -1; *tier the option's tier. */
static int omc_option(const BYTE *tier, const char *id, int *option_tier)
{
    int f, best = -1, sig = 0;

    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++) {
        if (!omc_same_text(omc_gt_folders[f].id, id) || omc_gt_folders[f].shared)
            continue;
        if (tier[f] == OMC_KNOWN && (best < 0 || omc_folder_bytes(f) > omc_folder_bytes(best)))
            best = f;
        sig |= tier[f] == OMC_SIGNATURE;
    }
    *option_tier = best >= 0 ? OMC_KNOWN : sig ? OMC_SIGNATURE : OMC_NONE;
    return best;
}

/* The option's value as mod.xml numbers it: the highest of its KNOWN folders' (a value's folders hold a lower one's:
   Two Accessories 2 = 1's code + the ESUI part). 0 when none is known. */
static int omc_option_value(const BYTE *tier, const char *id)
{
    int f, value = 0;

    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++)
        if (tier[f] == OMC_KNOWN && omc_same_text(omc_gt_folders[f].id, id) && !omc_gt_folders[f].shared && omc_gt_folders[f].value > value)
            value = omc_gt_folders[f].value;
    return value;
}

/* Does folder f write a byte at `at`? */
static int omc_folder_covers(int f, DWORD at)
{
    const struct omc_folder *folder = &omc_gt_folders[f];
    int s;

    for (s = folder->first_span; s < folder->first_span + folder->spans; s++)
        if (at >= omc_gt_spans[s].at && at < omc_gt_spans[s].at + omc_gt_spans[s].length)
            return 1;
    return 0;
}

/* Does a folder whose tier is not NONE write a byte at `at`? The first such folder, or -1. */
static int omc_folder_at(const BYTE *tier, DWORD at)
{
    int f;

    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++)
        if (tier[f] != OMC_NONE && omc_folder_covers(f, at))
            return f;
    return -1;
}

/* A list of operands: `base` without `drop`, then `add`. -1 (and nothing promised) when a drop is not in the base, an add
   is in it already, or `room` is short. */
static int omc_list_build(const DWORD *base, int n, const DWORD *drop, int drops, const DWORD *add, int adds, DWORD *out, int room)
{
    int i, k, count = 0, dropped = 0;

    for (i = 0; i < n; i++) {
        int gone = 0;

        for (k = 0; k < drops; k++)
            gone |= base[i] == drop[k];
        for (k = 0; k < adds; k++)
            if (base[i] == add[k])
                return -1;
        if (gone) {
            dropped++;
            continue;
        }
        if (count == room)
            return -1;
        out[count++] = base[i];
    }
    if (dropped != drops)
        return -1;
    for (k = 0; k < adds; k++) {
        if (count == room)
            return -1;
        out[count++] = add[k];
    }
    return count;
}

/* The enemy damage limit (FUN_005da5da's two immediates) and the pop-up's hook: who writes what. A pure decision; the
   caller writes. hp7/mp7: the 7 bytes at 005daa92 / 005daa99; popup5: the 5 at 005bb6fd (GT's detour into the pop-up's
   value). bdl_known: Gameplay Tweaks' "Break Damage/HP Limit" recognised (1.78). compat: gameplay_tweaks_compat. */
enum { DAMAGE_PLAIN, DAMAGE_REFUSED, DAMAGE_GT, DAMAGE_OTHER_JUMP };
struct damage_plan { int write_hp, write_mp, hook_popup, reason; DWORD enemy_hp_limit, found_hp; };
static void damage_limit_plan(const BYTE *hp7, const BYTE *mp7, const BYTE *popup5, int bdl_known, int compat, DWORD key_hp,
                              struct damage_plan *plan)
{
    static const BYTE popup_game[5] = { 0x66, 0x8b, 0x48, 0x0e, 0x51 };    /* mov cx, [eax+0x0e] / push ecx */
    int hp_ok = hp7[0] == 0xc7 && hp7[1] == 0x45 && hp7[2] == 0xfc;
    int mp_ok = mp7[0] == 0xc7 && mp7[1] == 0x45 && mp7[2] == 0xf0;
    int jump = hp7[0] == 0xe9 && hp7[5] == 0x90 && hp7[6] == 0x90;
    int popup_game_ok = omc_same_bytes(popup5, popup_game, 5);

    plan->write_hp = plan->write_mp = plan->hook_popup = 0;
    plan->found_hp = hp_ok ? omc_dword(hp7 + 3) : 0;
    plan->enemy_hp_limit = 9999;
    if (compat && bdl_known) {
        /* GT owns the HP limit and feeds the pop-up a 17-bit value: SpellExt writes neither and keeps its MP limit */
        plan->reason = DAMAGE_GT;
        plan->write_mp = mp_ok;
        plan->enemy_hp_limit = hp_ok ? plan->found_hp : 9999;
        return;
    }
    if (compat && jump) {
        /* another mod's code owns the HP limit: left to it; the pop-up hooked only while its value is the game's */
        plan->reason = DAMAGE_OTHER_JUMP;
        plan->write_mp = mp_ok;
        plan->hook_popup = popup_game_ok;
        return;
    }
    if (hp_ok && mp_ok) {
        /* both checked before either is written (all or nothing) */
        plan->reason = DAMAGE_PLAIN;
        plan->write_hp = plan->write_mp = 1;
        plan->hook_popup = compat ? popup_game_ok : 1;     /* (no: as SpellExt 1.0 did) */
        plan->enemy_hp_limit = key_hp;
        return;
    }
    plan->reason = DAMAGE_REFUSED;
}

/* The two forms of the 39 bytes at 006d9528 (In-Battle PHS: nops at 006d9545; Limit Command Rework: its jump there):
   1 or 2, or 0 when neither. */
static int omc_command_form(const BYTE *p)
{
    return omc_same_bytes(p, omc_gt_cmd_form_phs, 39) ? 1 : omc_same_bytes(p, omc_gt_cmd_form_lo, 39) ? 2 : 0;
}

/* GT's test at 006d9535 (cmp cl,1d / jl: signed), with the thunk: 0 the game's way (the cursor action the list entry
   holds), 1 GT's. `live`: a live SpellExt new command of that number. */
static __attribute__((unused)) int omc_command_route(BYTE command, int live)   /* (the harness's model of the thunk) */
{
    if ((signed char)command < 0x1d)
        return 0;
    return live ? 0 : 1;
}

/* Gameplay Tweaks' "Progressive Level Cap": its own search (007b5a00) in its own table: rows of a game moment (a signed
   word) and a level, the first row whose moment is not below this one. 0: no row. */
static int omc_cap_at(const BYTE *row, int moment)
{
    int i;

    for (i = 0; i < 8; i++, row += 3)
        if ((short)(row[0] | row[1] << 8) >= moment)
            return (signed char)row[2];
    return 0;
}

/* OMC PURE END */

/* ---- The DLL's side: the memory, the tiers kept, the names ---------------------------------------------------- */
enum { OMC_O_BDL, OMC_O_MOREPAIRS, OMC_O_FIXEQUIP, OMC_O_TWOACCS, OMC_O_BATTLEPHS, OMC_O_LIMITOVERHAUL, OMC_O_CHARORDER,
       OMC_O_DOUBLEBOSSES, OMC_O_ITEMRANDO, OMC_O_MATERIADROPS, OMC_O_EXPSHARE, OMC_O_APPLUS, OMC_O_WITEMFIX, OMC_O_SHOWWEAK,
       OMC_O_COUNT };
static const char *const omc_option_ids[OMC_O_COUNT] = {
    "BDL", "MorePairs", "MagicDisplayFix", "TwoAccs", "BattlePHS", "LimitOverhaul", "CharOrderRando",
    "DoubleBosses", "ItemRando", "MateriaDrops", "EXPShare", "APPlus", "FixWItem", "ShowWeak",
};
static BYTE omc_tier[OMC_GT_FOLDER_COUNT];
static int omc_opt_tier[OMC_O_COUNT], omc_opt_folder[OMC_O_COUNT], omc_opt_value[OMC_O_COUNT];
static LONG omc_detected;
static int omc_compat = 1, omc_compat_asked = 1, omc_compat_taken;
static int omc_cor_dllmain = -1;        /* the Character Order Randomizer folder's tier at DllMain (field limits' start-up half), -1 not looked */

static const BYTE *omc_read_memory(DWORD at, DWORD n)
{
    static DWORD image_end;

    if (!image_end) {
        const BYTE *image = (const BYTE *)GetModuleHandleA(NULL);
        const BYTE *pe = image + *(const DWORD *)(image + 0x3c);

        image_end = (DWORD)image + *(const DWORD *)(pe + 0x50);     /* SizeOfImage */
    }
    if (at < 0x00401000u || at >= image_end || n > image_end - at)
        return NULL;
    return (const BYTE *)at;
}

/* Is one folder recognised whole (and gameplay_tweaks_compat yes)? For an adaptation that rests on that folder's code. */
static int omc_known_folder(int f)
{
    return omc_compat && omc_detected && omc_tier[f] == OMC_KNOWN;
}

/* Is the option recognised at this tier (and, for an adaptation, is gameplay_tweaks_compat yes)? */
static int omc_known(int option)
{
    return omc_compat && omc_opt_tier[option] == OMC_KNOWN;
}

/* The level cap at this moment of the story, from GT's own table in memory; 0: the option is not on, or not recognised
   whole. omc_level_held: the level a character made NOW from its sheet starts at (gameplay_tweaks_compat = yes only). */
#define OMC_GT_CAP_TABLE        0x007b5a40u
#define OMC_GAME_MOMENT        0x00dc08dcu
static int omc_level_cap(void)
{
    int tier;
    const BYTE *row;

    if (!omc_detected || omc_option(omc_tier, "LevelCap", &tier) < 0)
        return 0;
    row = omc_read_memory(OMC_GT_CAP_TABLE, 24);
    return row ? omc_cap_at(row, *(const short *)OMC_GAME_MOMENT) : 0;
}

static int omc_level_held(int level)
{
    int cap = omc_compat ? omc_level_cap() : 0;

    return cap > 0 && level > cap ? cap : level;
}

static const char *omc_option_name(int option)
{
    return omc_opt_folder[option] >= 0 ? omc_gt_folders[omc_opt_folder[option]].option : omc_option_ids[option];
}

/* The game file's gameplay_tweaks_compat, from load_game_settings: 0 not this key; 1 read; -1 a mistake (yes is used). */
static int omc_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    if (!word_is(start, key_end, "gameplay_tweaks_compat"))
        return 0;
    if (word_is(value, stop, "yes") || word_is(value, stop, "on"))
        omc_compat_asked = 1;
    else if (word_is(value, stop, "no") || word_is(value, stop, "off"))
        omc_compat_asked = 0;
    else {
        omc_compat_asked = 1;
        *fault = "gameplay_tweaks_compat must be yes or no: yes is used";
        return -1;
    }
    return 1;
}

/* Is GT's scaler (its code at 009a77a0: a folder of the Enemy Stat Multiplier or of the Enemy Randomizer) recognised whole? */
static int omc_scaler_known(void)
{
    return omc_known_folder(OMC_F_ENEMYSCALING_NORANDO) || omc_known_folder(OMC_F_RANDOMIZER_BATTLERANDO);
}

/* Is folder f, or folder g, of option `id` there by its mark only, and is the mark not another option's? */
static int omc_marked(int f, int g, const char *id)
{
    return (omc_tier[f] == OMC_SIGNATURE || omc_tier[g] == OMC_SIGNATURE) && !omc_only_anothers(omc_tier, id, omc_read_memory);
}

/* One line for each levelling and enemy option recognised: what it does for a new character. One for a part of it that is
   there and not as known. */
static void omc_say_levelling(void)
{
    static const struct { const char *id, *what; } say[] = {
        { "LevelCap", "new characters are held at it as the nine are, one made from its sheet too" },
        { "FixedStatGains", "counts for new characters too, nothing to adapt" },
        { "EXPShare", "counts for new characters who wait, with or without a seat" },
        { "StatMult", "new characters get the scaled EXP, AP and gil as the nine do; enemies of a DLL scene keep their file's numbers" },
        { "BattleRando", "enemies of a DLL scene keep their file's numbers" },
    };
    int i, tier;

    for (i = 0; omc_compat && i < (int)(sizeof say / sizeof say[0]); i++) {
        int f = omc_option(omc_tier, say[i].id, &tier);

        if (f >= 0 && (i < 3 || omc_scaler_known()))        /* (the multiplier's value is two bytes: known without its scaler) */
            log_line("other mods: \"%s\" (value %d): %s", omc_gt_folders[f].option, omc_option_value(omc_tier, say[i].id), say[i].what);
    }
    if (!omc_compat)
        return;
    if (!omc_scaler_known() && (omc_marked(OMC_F_ENEMYSCALING_NORANDO, OMC_F_ENEMYSCALING_NORANDO, "StatMult") ||
                                omc_marked(OMC_F_RANDOMIZER_BATTLERANDO, OMC_F_RANDOMIZER_BATTLERANDO, "BattleRando")))
        log_line("other mods: \"Enemy Stat Multiplier\" / \"Enemy Randomizer\": the code that scales enemies is there, but not as in Gameplay Tweaks %s: left alone: it may still scale the magic attacks of a DLL scene's enemies",
                 OMC_GT_VERSION);
    if (!omc_known_folder(OMC_F_EXPSHARE_AP) && !omc_known_folder(OMC_F_EXPSHARE_EXPANDAP) &&
        omc_marked(OMC_F_EXPSHARE_AP, OMC_F_EXPSHARE_EXPANDAP, "EXPShare"))
        log_line("other mods: \"EXP Share\": its code that shares AP is there, but not as in Gameplay Tweaks %s: left alone: whoever waits may get wrong AP with SpellExt's materia, weapons or armour",
                 OMC_GT_VERSION);
}

/* Once, at the first reading of the game file (from the first kernel load), before anything SpellExt moves: every GT
   folder's tier, and one line when anything of GT's is in memory. A later reading says a changed key, nothing else. */
static void omc_detect(void)
{
    char line[1000];
    int o, f, n = 0, said = 0;

    if (InterlockedExchange(&omc_detected, 1)) {
        if (omc_compat_asked != omc_compat_taken)
            log_line("other mods: the game file now says gameplay_tweaks_compat = %s; it is %s for this run (taken at start-up): restart the game for the change",
                     omc_compat_asked ? "yes" : "no", omc_compat_taken ? "yes" : "no");
        return;
    }
    omc_compat = omc_compat_taken = omc_compat_asked;
    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++)
        omc_tier[f] = (BYTE)omc_folder_tier(f, omc_read_memory);
    if (omc_cor_dllmain == OMC_KNOWN)
        omc_tier[OMC_F_RANDOMIZER_CHARACTERORDERRANDO] = OMC_KNOWN;     /* found whole at DllMain, before the field limits' start-up half wrote into its span */
    for (o = 0; o < OMC_O_COUNT; o++) {
        omc_opt_folder[o] = omc_option(omc_tier, omc_option_ids[o], &omc_opt_tier[o]);
        omc_opt_value[o] = omc_option_value(omc_tier, omc_option_ids[o]);
    }
    /* the summary: every option of GT's found, known or not */
    n = wsprintfA(line, "other mods: Gameplay Tweaks recognised%s:", omc_compat ? "" : " (gameplay_tweaks_compat = no: nothing adapted)");
    for (f = 0; f < OMC_GT_FOLDER_COUNT; f++) {
        const struct omc_folder *folder = &omc_gt_folders[f];
        int t, best = omc_option(omc_tier, folder->id, &t), g, first = 1;

        if (t == OMC_NONE)
            continue;
        for (g = 0; g < f; g++)
            first &= !omc_same_text(omc_gt_folders[g].id, folder->id);
        if (!first || (t == OMC_SIGNATURE && omc_only_anothers(omc_tier, folder->id, omc_read_memory)))
            continue;               /* one entry per option; none for one whose marks are another's */
        if (n > 860) {
            log_line("%s ...", line);
            n = wsprintfA(line, "other mods: Gameplay Tweaks recognised (more):");
        }
        if (t == OMC_KNOWN)
            n += wsprintfA(line + n, "%s \"%s\" (%s, value %d)", said++ ? "," : "", omc_gt_folders[best].option, OMC_GT_VERSION,
                           omc_option_value(omc_tier, folder->id));
        else
            n += wsprintfA(line + n, "%s \"%s\" (another version: not adapted)", said++ ? "," : "", folder->option);
    }
    if (said)
        log_line("%s", line);
    omc_say_levelling();
    if (omc_opt_tier[OMC_O_MATERIADROPS] != OMC_NONE)
        log_line("other mods: Gameplay Tweaks' \"Materia Drops\" reads drop, steal and morph IDs 320 and up as materia (ID - 320): SpellExt's new weapons (320+), armour (384+) and accessories (416+) given as enemy rewards become materia");
    if (omc_opt_tier[OMC_O_ITEMRANDO] != OMC_NONE)
        log_line("other mods: Gameplay Tweaks' \"Item Randomizer\" rewrites the field's STITM at 0061e66c: the wide item list will be refused (it builds the game's 16-bit item word); a shop opens with its random stock and SpellExt's additions");
}

static BOOL is_space(char c);
static void trim(char **start, char **end);

/* At DllMain, from the field limits' start-up peek of the game file: gameplay_tweaks_compat as omc_key_line will read
   it (yes unless the file says no or off). */
static int omc_peek_compat(char *text, DWORD size)
{
    char *line, *end, *file_end = text + size;
    int compat = 1;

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
        if (word_is(start, key_end, "gameplay_tweaks_compat"))
            compat = !(word_is(value, stop, "no") || word_is(value, stop, "off"));
    }
    return compat;
}

/* Once at DllMain, before the field limits' start-up half: the Character Order Randomizer folder only. */
static int omc_detect_cor(void)
{
    omc_cor_dllmain = omc_folder_tier(OMC_F_RANDOMIZER_CHARACTERORDERRANDO, omc_read_memory);
    return omc_cor_dllmain;
}

/* After a refusal at `at`: one line naming the GT option that writes there, when one does (either tier). */
static void omc_say_owner(DWORD at, const char *what)
{
    int f = omc_detected ? omc_folder_at(omc_tier, at) : -1, t;
    const struct omc_folder *folder;

    if (f < 0)
        return;
    folder = &omc_gt_folders[f];
    omc_option(omc_tier, folder->id, &t);
    if (t == OMC_KNOWN && omc_compat)
        log_line("%s: Gameplay Tweaks' \"%s\" (%s) writes at %08lx: this DLL knows that version but cannot use it here: turn that option off to have this",
                 what, folder->option, OMC_GT_VERSION, at);
    else if (t == OMC_KNOWN)
        log_line("%s: Gameplay Tweaks' \"%s\" (%s) writes at %08lx; gameplay_tweaks_compat = no, so this DLL does not adapt: set it to yes, or turn that option off, to have this",
                 what, folder->option, OMC_GT_VERSION, at);
    else
        log_line("%s: Gameplay Tweaks' \"%s\" writes at %08lx, a version this DLL does not know: turn that option off to have this",
                 what, folder->option, at);
}

/* Writes one dword of code (VirtualProtect, flush). */
static BOOL omc_put_dword(DWORD at, DWORD value)
{
    DWORD old_protect;

    if (!VirtualProtect((void *)at, 4, PAGE_EXECUTE_READWRITE, &old_protect))
        return FALSE;
    *(DWORD *)at = value;
    VirtualProtect((void *)at, 4, old_protect, &old_protect);
    FlushInstructionCache(GetCurrentProcess(), (void *)at, 4);
    return TRUE;
}

/* The operand list of a table SpellExt moves, with a recognised GT option's own reads in it: `base` itself, or a
   list built once (the edit the generator derived), with one line. */
static const DWORD *omc_table_operands(int table, const DWORD *base, int n, int *count)
{
    static DWORD built[3][160];
    static int built_count[3] = { -1, -1, -1 };
    const DWORD *drop, *add;
    int drops, adds, total, option, k = table == OMC_T_MATERIA ? 0 : table == OMC_T_WEAPON ? 1 : 2;

    *count = n;
    if (table == OMC_T_MATERIA) {
        option = OMC_O_MOREPAIRS, drop = omc_gt_materia_drop, drops = OMC_GT_MATERIA_DROP_COUNT, add = omc_gt_materia_add,
        adds = OMC_GT_MATERIA_ADD_COUNT, total = OMC_GT_MATERIA_TOTAL;
    } else if (table == OMC_T_WEAPON) {
        option = OMC_O_FIXEQUIP, drop = omc_gt_weapon_drop, drops = OMC_GT_WEAPON_DROP_COUNT, add = omc_gt_weapon_add,
        adds = OMC_GT_WEAPON_ADD_COUNT, total = OMC_GT_WEAPON_TOTAL;
    } else {
        option = OMC_O_FIXEQUIP, drop = omc_gt_armour_drop, drops = OMC_GT_ARMOUR_DROP_COUNT, add = omc_gt_armour_add,
        adds = OMC_GT_ARMOUR_ADD_COUNT, total = OMC_GT_ARMOUR_TOTAL;
    }
    if (!omc_known(option))
        return base;
    if (built_count[k] < 0) {
        built_count[k] = omc_list_build(base, n, drop, drops, add, adds, built[k], 160);
        if (built_count[k] != total) {
            log_line("%s table: Gameplay Tweaks' \"%s\" recognised, but this DLL's own list does not fit the edit made for it (%d, not %d: a fault of this build): the list is used as it is",
                     k == 0 ? "materia" : k == 1 ? "weapon" : "armour", omc_option_name(option), built_count[k], total);
            built_count[k] = 0;
        } else if (k == 0)
            log_line("materia table: Gameplay Tweaks' \"%s\" (%s) recognised: its %d reads of the table are among the operands (%d dropped, %d of its own added): %d operands",
                     omc_option_name(option), OMC_GT_VERSION, adds, drops, adds, total);
        else
            log_line("%s table: Gameplay Tweaks' \"%s\" (%s) recognised: %d operand(s) dropped (now its code), %d of its own added: %d operands",
                     k == 1 ? "weapon" : "armour", omc_option_name(option), OMC_GT_VERSION, drops, adds, total);
    }
    if (built_count[k] <= 0)
        return base;
    *count = built_count[k];
    return built[k];
}

/* The "extras": GT's own reads of a table SpellExt has just moved, in recognised GT code. Each is checked by its
   instruction's bytes and the address it holds, then repointed; a failure costs one line and nothing else. */
static void omc_apply_extras(int table, DWORD old_base, DWORD new_base, const char *what)
{
    int i, done = 0, n = 0;
    char where[200];

    if (!omc_detected || !omc_compat || new_base == old_base)
        return;
    where[0] = 0;
    for (i = 0; i < OMC_GT_EXTRA_COUNT; i++) {
        const struct omc_operand *e = &omc_gt_extras[i];
        const BYTE *p;

        if (e->table != table || omc_tier[e->folder] != OMC_KNOWN)
            continue;
        {
            int k, twice = 0;

            for (k = 0; k < i; k++)     /* two values of one option with the same read (EXP Share AP, EXP and AP): once */
                twice |= omc_gt_extras[k].operand == e->operand && omc_gt_extras[k].table == table && omc_tier[omc_gt_extras[k].folder] == OMC_KNOWN;
            if (twice)
                continue;
        }
        p = omc_read_memory(e->operand - e->prefix_length, e->prefix_length + 4u);
        if (!p || !omc_same_bytes(p, e->prefix, e->prefix_length) || omc_dword(p + e->prefix_length) != e->holds ||
            !omc_put_dword(e->operand, e->holds - old_base + new_base)) {
            log_line("%s: Gameplay Tweaks' \"%s\": its read at %08lx is not as expected (holds %08lx): left alone; that option reads the game's old table there",
                     what, omc_gt_folders[e->folder].option, e->operand, p ? omc_dword(p + e->prefix_length) : 0);
            continue;
        }
        done++;
        if (n < 180)
            n += wsprintfA(where + n, "%s%08lx (%s)", n ? ", " : "", e->operand, omc_gt_folders[e->folder].option);
    }
    if (done)
        log_line("%s: %d read(s) in Gameplay Tweaks' own code repointed to this DLL's table: %s", what, done, where);
}

/* Calls in another mod's code chained to a hook of this DLL: every site checked first (e8, and its target), then all
   patched, or none (one that fails puts the others back). 1 when all are in. */
static int omc_patch_calls(const DWORD *sites, int n, DWORD target, void *hook, const char *what)
{
    int i, k;

    for (i = 0; i < n; i++) {
        const BYTE *p = omc_read_memory(sites[i], 5);

        if (!p || p[0] != 0xe8 || sites[i] + 5 + omc_dword(p + 1) != target) {
            log_line("%s: NOT chained: the call at %08lx is not a call of %08lx (%02x): nothing patched", what, sites[i], target, p ? p[0] : 0);
            return 0;
        }
    }
    for (i = 0; i < n; i++)
        if (!patch_call(sites[i], target, hook)) {
            for (k = 0; k < i; k++)
                patch_call(sites[k], (DWORD)hook, (void *)target);
            log_line("%s: NOT chained: the call at %08lx could not be written: the others are put back", what, sites[i]);
            return 0;
        }
    return 1;
}

/* The Equip menu's kind (00dca5c4) as the box and wide gear read it: Gameplay Tweaks' second accessory row (kind 3,
   once "Two Accessories" is recognised and adapted: omc_apply_wide) is an accessory row. */
static int omc_equip_kind3;
static int equip_kind(int kind)
{
    return kind == 3 && omc_equip_kind3 ? 2 : kind;
}
