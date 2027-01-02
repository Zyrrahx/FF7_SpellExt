/* command_panel.inc - (command panel) a command materia's Ability list in the Materia menu and the shop's Sell list.

   The game's 005cebe5 copies the materia's five command bytes into the info block (+0x1a + 2k) and marks one as learned
   (+0x1b + 2k): the entry of the level, or the one before it at the last level. That is right as long as every level
   but the last has a command of its own, as with the game's own. With fewer commands the mark lands on an empty entry
   and nothing is white; with one level it lands before the list, in the MaxMP value. Behind the game's routine:
     - the mark goes to the command the materia gives at its level (command_materia_walk, the way the game picks it for
       the battle menu). For the game's own that is the entry already marked: not a byte changes;
     - below a live command with kind = list come the spells its materia teaches (ID, ID:N, ID:materia:N), by level,
       white when the materia has the level and gives the command, else grey. Not the ones that come another way
       (ID:level:N, enemy, item, event): the materia says nothing about them.
   The panel holds five lines, for magic materia too. A longer list moves in the same way (ability_scroll_offset); the
   name of a single command stays on the first line.
   The four panels ask for the text of command NUMBER. A line of ours has a number no command has, PANEL_HANDLE_FIRST
   and up, answered in command_text_answer: no place in the panels is written. */
#define CP_SITE                 0x005cd1e9u  /* in FUN_005cd078, the materia dispatcher: a command materia */
#define CP_FN                   0x005cebe5u  /* FUN_005cebe5(materia, ap) */
#define CP_PANEL                3            /* the panel type it sets */
#define CP_COLUMN               90           /* the width of the list's column in the width table's units: the effects' words begin 160 dots to the right of it, a
                                                unit is 5/3 of a dot (Enhanced Stock UI: 220 and 2; the small panels: half of both) */
#define CP_NAME_ROOM            40
#define CP_DOTS                 0xa9         /* the font's ... */

struct cp_line { BYTE level, learned, named; WORD id; };        /* named: a command, `id` its number; else spell `id` */

static DWORD cp_next;
static BOOL cp_lists;                       /* the spells can be shown: the panels ask this DLL for the names */
static WORD cp_commands[INFO_ABILITY_COUNT];    /* by row: the command whose name does not fit, or 0: spell panel_ids[row] */

void draw_string_a(void);

/* Is a name wider than the game's widest drawn narrower (install_text_fit)? */
static BOOL cp_squeezed(void)
{
    const BYTE *p = (const BYTE *)FN_DRAW_STRING_A;

    return p[0] == 0xe9 && FN_DRAW_STRING_A + 5 + *(const DWORD *)(p + 1) == (DWORD)draw_string_a;
}

/* The name as it fits the column. One no wider than the game's widest spell name: itself. A wider one is this row's
   copy: the name where it lies would be drawn as narrow as in the battle's list, and there is more room here. The copy
   is drawn narrower only when it is wider than the column (text_fit_percent knows it), and cut when that is not enough. */
static BYTE cp_copies[INFO_ABILITY_COUNT][CP_NAME_ROOM];
static const BYTE *cp_fitted(int row, const BYTE *name)
{
    const BYTE *widths = *(const BYTE *const *)ADDR_GLYPH_WIDTHS;
    int most = cp_squeezed() ? CP_COLUMN * 100 / TEXT_FIT_MINIMUM : CP_COLUMN;
    int width = text_width(name), n = 0, w = 0, step;
    BYTE *out = cp_copies[row];

    if (!width || width <= widest_kernel_name(0, 0x37))
        return name;
    if (width > most)
        most -= (widths[CP_DOTS] >> 5) + (widths[CP_DOTS] & 0x1f);
    for (; name[n] != 0xff && n < CP_NAME_ROOM - 3; n += step) {
        step = name[n] == 0xf8 || name[n] >= 0xfa ? 2 : 1;
        if (step == 1)
            w += (widths[name[n]] >> 5) + (widths[name[n]] & 0x1f);
        if (w > most)
            break;
        out[n] = name[n];
        if (step == 2)
            out[n + 1] = name[n + 1];
    }
    if (name[n] != 0xff)
        out[n++] = CP_DOTS;
    out[n] = 0xff;
    return out;
}

/* command_text_answer: the name for line `row` of ours. */
static const BYTE *command_panel_text(int row)
{
    const struct new_command *c = command_of(new_commands, cp_commands[row]);

    return cp_fitted(row, c ? c->name : command_spell_name(panel_ids[row]));
}

/* The lines of the panel: the commands `info` lists, each with its spells. Returns their number, 0: no spell to show. */
static int cp_gather(const BYTE *info, int level, struct cp_line *lines, int *commands)
{
    int count = 0, spells_shown = 0, k, j, i, head;

    *commands = 0;
    for (k = 0; k < INFO_ABILITY_COUNT; k++) {
        BYTE n = info[INFO_ABILITIES + 2 * k], learned = info[INFO_ABILITIES + 1 + 2 * k];
        const struct new_command *c;

        if (n == 0xff)
            continue;
        while (k + 1 < INFO_ABILITY_COUNT && info[INFO_ABILITIES + 2 * (k + 1)] == n)     /* named for the next level again: one line */
            learned |= info[INFO_ABILITIES + 1 + 2 * ++k];
        lines[count].named = 1;
        lines[count].id = n;
        lines[count].level = 0;
        lines[count].learned = learned != 0;
        head = count++;
        ++*commands;
        c = command_list_of(new_commands, n);
        for (j = 0; c && j < c->list_count && j < COMMAND_LIST_MOST; j++) {
            struct cp_line line = { 1, 0, 0, 0 };

            if (c->list_cond[j] == COMMAND_COND_MATERIA)
                line.level = (BYTE)c->list_value[j];
            else if (c->list_cond[j] != COMMAND_COND_NONE)
                continue;
            line.learned = learned && level >= line.level;
            line.id = c->list_ids[j];
            for (i = count; i > head + 1 && lines[i - 1].level > line.level; i--)
                lines[i] = lines[i - 1];
            lines[i] = line;
            count++;
            spells_shown++;
        }
    }
    return spells_shown ? count : 0;
}

static void __cdecl command_materia_hook(unsigned materia_arg, DWORD ap)
{
    static struct cp_line lines[INFO_ABILITY_COUNT * (1 + COMMAND_LIST_MOST)];
    const BYTE *record = materia_base + (materia_arg & 0xff) * MATERIA_RECORD_SIZE;
    BYTE *info = *(BYTE *const *)ADDR_MATERIA_INFO, *mark, before;
    int level, told, k, count, commands, first;

    if (!*(const BYTE *)ADDR_DESCRIBE_MODE || !info) {
        ((void (__cdecl *)(unsigned, DWORD))cp_next)(materia_arg, ap);
        return;
    }
    before = info[INFO_ABILITIES - 1];      /* (the MaxMP value's high byte) */
    ((void (__cdecl *)(unsigned, DWORD))cp_next)(materia_arg, ap);
    if (*(const BYTE *)ADDR_PANEL_TYPE != CP_PANEL)
        return;
    for (k = 0; k < INFO_ABILITY_COUNT; k++)
        if (info[INFO_ABILITIES + 2 * k] != record[MATERIA_ATTRIBUTES + k])
            return;                         /* (another DLL's list) */
    level = info[0];
    told = level > COMMAND_MATERIA_WALK_MOST ? COMMAND_MATERIA_WALK_MOST : level;
    if (told < 1)
        return;
    mark = info + INFO_ABILITIES + 1 + 2 * (told - (info[1] == told ? 2 : 1));     /* where the game has put it */
    for (k = told - 1; k >= 0 && record[MATERIA_ATTRIBUTES + k] == 0xff; k--)
        ;
    if (mark < info + INFO_ABILITIES)
        *mark = before;
    if (k < 0)
        return;                             /* no command at this level */
    if (mark != info + INFO_ABILITIES + 1 + 2 * k) {
        if (mark > info + INFO_ABILITIES)
            *mark = 0;
        info[INFO_ABILITIES + 1 + 2 * k] = 1;
    }
    count = cp_lists ? cp_gather(info, level, lines, &commands) : 0;
    if (!count)
        return;
    first = ability_scroll_offset((BYTE)materia_arg, ap, count);
    for (k = 0; k < INFO_ABILITY_COUNT; k++) {
        const struct cp_line *line = &lines[commands == 1 && !k ? 0 : first + k];
        BYTE number = 0xff, learned = 0;

        if (line < lines + count) {
            const struct new_command *c = line->named ? command_of(new_commands, line->id) : NULL;

            learned = line->learned;
            cp_commands[k] = 0;
            if (!line->named)
                panel_ids[k] = line->id;
            else if (c && c->live && text_width(c->name) > CP_COLUMN)
                cp_commands[k] = line->id;
            number = line->named && !cp_commands[k] ? (BYTE)line->id : (BYTE)(PANEL_HANDLE_FIRST + k);
        }
        info[INFO_ABILITIES + 2 * k] = number;
        info[INFO_ABILITIES + 1 + 2 * k] = learned;
    }
}

/* From install_hooks, after the text hook. */
static void command_panel_install(void)
{
    static const struct { DWORD at; int count; BYTE bytes[66]; } code[] = {
        { 0x005cd1e1u, 8, { 0x8b, 0x45, 0xfc, 0x50, 0x8a, 0x4d, 0xf4, 0x51 } },          /* the call: materia, AP pushed ... */
        { 0x005cd1eeu, 5, { 0x83, 0xc4, 0x08, 0xeb, 0x4d } },
        { 0x005cec6au, 33, {                                                               /* the routine's menu part */
            0x8b, 0x15, 0x10, 0x69, 0xc0, 0x00, 0x89, 0x55, 0xf4, 0xc7, 0x45, 0xf8, 0x00, 0x00, 0x00, 0x00, 0xeb, 0x09, 0x8b, 0x45, 0xf8, 0x83,
            0xc0, 0x01, 0x89, 0x45, 0xf8, 0x83, 0x7d, 0xf8, 0x05, 0x7d, 0x2d } },
        { 0x005ceca7u, 66, {
            0x88, 0x4c, 0x50, 0x1a, 0x8b, 0x55, 0xf8, 0x8b, 0x45, 0xf4, 0xc6, 0x44, 0x50, 0x1b, 0x00, 0xeb, 0xc4, 0x8b, 0x4d, 0xf4, 0x33, 0xd2,
            0x8a, 0x51, 0x01, 0x3b, 0x55, 0xfc, 0x75, 0x0d, 0x8b, 0x45, 0xfc, 0x8b, 0x4d, 0xf4, 0xc6, 0x44, 0x41, 0x17, 0x01, 0xeb, 0x0b, 0x8b,
            0x55, 0xfc, 0x8b, 0x45, 0xf4, 0xc6, 0x44, 0x50, 0x19, 0x01, 0xc6, 0x05, 0xb4, 0x68, 0xc0, 0x00, 0x03, 0x5e, 0x8b, 0xe5, 0x5d, 0xc3 } },
    };
    static const DWORD texts[4] = { 0x0070b48fu, 0x0070c037u, 0x0071e812u, 0x0071f35au };     /* the panels' call for a command's name */
    static const BYTE command_name[2] = { 0x6a, 0x05 };
    int k;

    for (k = 0; k < (int)(sizeof code / sizeof code[0]); k++)
        if (!bytes_are(code[k].at, code[k].bytes, code[k].count)) {
            log_line("command panel: NOT on: the code at %08lx is not the game's (another mod's?): a command materia's Ability list is left as the game makes it", code[k].at);
            return;
        }
    cp_lists = command_call_goes_to(SITE_TEXT_FETCH, text_fetch_hook);
    for (k = 0; k < 4 && cp_lists; k++)
        cp_lists = bytes_are(texts[k] - 2, command_name, 2) && command_call_goes_to(texts[k], (const void *)FN_GET_TEXT);
    if (!patch_call_chained(CP_SITE, CP_FN, command_materia_hook, &cp_next)) {
        cp_lists = FALSE;
        log_line("command panel: NOT on: the call at %08lx could not be hooked", CP_SITE);
        return;
    }
    log_line("command panel: on: a command materia's Ability list marks the command it gives%s",
             cp_lists ? ", with the spells of a list command below it" : "; the spells of a list command are NOT shown: a call for a command's name is not the game's");
}
