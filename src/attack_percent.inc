/* ==== ATTACK PERCENT: BEGIN ==== attack_percent and magic_attack_percent in a section of the weapon, armour, accessory or materia file: whoever
   wears the piece or has the materia equipped has N percent of his ATTACK (MAGIC ATTACK) more; below 0: less. The figure meant is the one
   the Status page shows, not Attack% (the chance to hit). The keys are read by hp_percent.inc, as hp_percent is: the third and the fourth of its kinds.
   The sum: the figure as everything else has made it (strength and the weapon; magic and the gear; a source, a materia, wide figures of
   equipment_break_max_stats) * (100 + every percent worn) / 100, cut towards 0, then held: 255, or for whoever breaks that limit
   (break_limit = attack, magic or stats, or party_limits_for = everyone) equipment_break_max_stats. Worked out at each rebuild of a party slot
   from what the save's record says is worn: nothing is kept, nothing is stored.
   One place, written with the first of these keys that is read and never without one:
     005cb670    in the rebuild, right after attack and magic attack are in the party record (WORDS +8 and +0xc): the call goes to
                 st_derived_hook (party_stats.inc) or still to the game's 005ce425
   Who reads the two figures reads those words: the Status page, a cure cast from the menu, the Battle Square's halving of attack, and the battle
   as it takes a member in (005d05bd copies the low byte, 255 at most here; pl_battle_hook the wide figure). The Equip screen compares the
   pieces alone, as in the game. Throw adds the thrown weapon to the strength: no attack in it, so no percent of it.
   The Materia menu (percent_menu.inc): ap_lines gives a new independent materia's lines for the ability list, ap_rows the rows of the others. */

#define AP_KIND                 2            /* hpp_...[AP_KIND]: attack_percent, then magic_attack_percent */
#define AP_LINES                9            /* four percentages, five limits */
#define AP_TEXT_UNITS           100          /* a line's width in the font's units: what the ability list has room for beside the equip effects */

static LONG ap_live;
static LONG pm_lists_live, pm_names_live;       /* (percent menu) all four lists are ours, a value of 100 or more can be shown; the name's call is ours in all four panels */
#define PM_INFO_HP              6            /* (percent menu) maximum HP's place among the eight equip effects, then maximum MP's */
static DWORD ap_next;
enum { AP_TEXT_ATTACK, AP_TEXT_MAGIC, AP_TEXT_HP, AP_TEXT_MP, AP_TEXT_DAMAGE, AP_TEXT_BREAK_ATTACK, AP_TEXT_BREAK_MAGIC, AP_TEXTS };
static BYTE ap_text[AP_TEXTS][24];

/* text_fit_percent: the width one of these lines may have; 0: not one of them. */
static int ap_text_limit(const BYTE *text)
{
    return text >= (const BYTE *)ap_text && text < (const BYTE *)ap_text + sizeof ap_text ? AP_TEXT_UNITS : 0;
}

static void __cdecl ap_derived_hook(void)
{
    BYTE *record = *(BYTE *const *)PL_REBUILT;
    DWORD slot = ((DWORD)record - ADDR_PARTY_COPY) / PARTY_COPY_SIZE;
    int k, percent, most;

    ((void (__cdecl *)(void))ap_next)();
    for (k = 0; slot < 3 && k < 2; k++) {
        WORD *figure = (WORD *)(record + (k ? 0x0c : 0x08));

        if ((percent = hpp_slot((int)slot, AP_KIND + k)) == 0)
            continue;
        if ((most = lb_most_stat((int)slot, k)) == 0)
            most = 255;
        *figure = (WORD)pl_total(*figure, percent, most);
    }
}

/* hpp_report's: after each reading of the gear and materia files. */
static void ap_report(void)
{
    static LONG refused;
    int first[2] = { 0, 0 }, above, count[2], k;
    char thing[80], values[128];

    for (k = 0; k < 2; k++)
        count[k] = hpp_count(AP_KIND + k, &first[k], &above);
    if ((count[0] || count[1]) && !ap_live && !refused) {
        const void *to = st_live ? (const void *)st_derived_hook : (const void *)ST_FN_DERIVED;

        ap_next = (DWORD)to;
        if (!command_call_goes_to(ST_SITE_DERIVED, to)) {
            log_line("attack percent: NOT on: the code at %08lx is not the expected one: nothing is changed, attack_percent and magic_attack_percent do nothing", ST_SITE_DERIVED);
            omc_say_owner(ST_SITE_DERIVED, "attack percent");
            refused = 1;
        } else if (patch_call(ST_SITE_DERIVED, (DWORD)to, ap_derived_hook)) {
            ap_live = 1;
        }
    }
    for (k = 0; k < 2 && ap_live; k++)
        if (count[k]) {
            hpp_thing(thing, first[k]);
            hpp_say(values, AP_KIND + k, first[k]);
            log_line("attack percent: on: %d thing(s) have %s, the first is %s with %s percent of the wearer's %s, up to 255%s", count[k], hpp_keys[AP_KIND + k], thing, values,
                     k ? "magic attack" : "attack", st_live ? " (further for whoever breaks that limit)" : "");
        }
}

/* hpp_battle_line's, as a battle begins. */
static void ap_battle_line(int slot)
{
    int k, percent;

    for (k = 0; ap_live && k < 2; k++)
        if ((percent = hpp_slot(slot, AP_KIND + k)) != 0)
            log_line("attack percent: slot %d (character %d): %d percent more %s, which is %d now", slot, ((const BYTE *)ADDR_PARTY)[slot], percent, k ? "magic attack" : "attack",
                     *(const WORD *)(ADDR_PARTY_COPY + (DWORD)slot * PARTY_COPY_SIZE + (k ? 0x0c : 0x08)));
}

/* ---- What the Materia menu says ---- */

/* A new materia of the plain independent kind: its ability list has nothing but its name, so its lines go there. */
static BOOL ap_own_list(int id)
{
    BYTE type = materia_base[id * MATERIA_RECORD_SIZE + MATERIA_TYPE];

    return id >= NEW_MATERIA_FIRST && id < 255 && materia_base == materia_table && (type == 0x20 || type == 0x40);
}

/* ... and one without attributes of the game's (its record says HP Plus of 0): its hp_percent and mp_percent are lines there too, not under Equip effect. */
static BOOL ap_own_plus(int id)
{
    const BYTE *attributes = materia_base + id * MATERIA_RECORD_SIZE + MATERIA_ATTRIBUTES;
    int i;

    if (!pm_names_live || !pm_lists_live || !ap_own_list(id) || (attributes[0] != 8 && attributes[0] != 9))
        return FALSE;
    for (i = 1; i < MATERIA_ATTRIBUTE_COUNT; i++)
        if (attributes[i] && attributes[i] != 0xff)
            return FALSE;
    return TRUE;
}

static void ap_words(void)
{
    static const char *const words[AP_TEXTS] = { "Attack", "Magic atk", "Breaks HP limit", "Breaks MP limit", "Breaks damage limit", "Breaks attack limit", "Breaks magic limit" };
    int i;

    for (i = 0; i < AP_TEXTS; i++)
        encode_text_range(ap_text[i], sizeof ap_text[i], words[i], words[i] + lstrlenA(words[i]));
}

/* A materia the menu needs percent_menu.inc for because of this file? */
static BOOL ap_menu_there(void)
{
    int id, there = 0;

    for (id = 0; id < 255; id++)
        there |= (ap_live && (hpp_materia[AP_KIND][id].count || hpp_materia[AP_KIND + 1][id].count)) || (lb_materia[id] && ap_own_list(id));
    return there != 0;
}

/* The two percentages of a materia (ID and AP) at its level, for the rows under Equip effect: 0 0 for one that has them in its ability list. */
static void ap_rows(DWORD materia, int *percent)
{
    int k;

    for (k = 0; k < 2; k++)
        percent[k] = ap_live && !ap_own_list((int)(materia & 0xff)) ? hpp_materia_now(AP_KIND + k, materia) : 0;
}

struct ap_line { const BYTE *text; int word, percent; };      /* text NULL: the word of the game's list with this number; percent 0: the words alone */

/* The lines of a new independent materia's ability list, `plus` (0 or 1) of them HP Plus' own; without one of ours the name stays. */
static int ap_lines(DWORD materia, struct ap_line *lines)
{
    static const struct { BYTE words, text; } breaks[] = {
        { LB_HP, AP_TEXT_HP }, { LB_MP, AP_TEXT_MP }, { LB_DAMAGE, AP_TEXT_DAMAGE }, { LB_STATS | LB_ATTACK, AP_TEXT_BREAK_ATTACK }, { LB_STATS | LB_MAGIC, AP_TEXT_BREAK_MAGIC },
    };
    int id = (int)(materia & 0xff), count = 0, k;

    if (!ap_own_list(id))
        return 0;
    for (k = 0; k < 2 && hpp_live && ap_own_plus(id); k++)
        if ((lines[count].percent = hpp_materia_now(k, materia)) != 0) {
            lines[count].text = NULL;
            lines[count++].word = 0x14 + PM_INFO_HP + k;        /* MaxHP, MaxMP */
        }
    for (k = 0; k < 2 && ap_live; k++)
        if ((lines[count].percent = hpp_materia_now(AP_KIND + k, materia)) != 0)
            lines[count++].text = ap_text[AP_TEXT_ATTACK + k];
    for (k = 0; k < (int)(sizeof breaks / sizeof breaks[0]); k++)
        if (lb_materia[id] & breaks[k].words) {
            lines[count].percent = 0;
            lines[count++].text = ap_text[breaks[k].text];
        }
    return count;
}
/* ==== ATTACK PERCENT: END ==== */
