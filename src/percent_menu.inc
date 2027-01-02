/* ==== PERCENT MENU: BEGIN ==== hp_percent and mp_percent of a materia (hp_percent.inc) where the game shows a materia's effects: the
   Materia menu and the shop's Sell list, each with a full panel and one for the small screen. (Exchange, Arrange and the shop's Buy list
   show no effects.) The panel's Equip effects list has a line for "MaxHP" and one for "MaxMP" with sign, number and %: the values of the
   level reached go in there, added to an equip effect of the same kind.
     005cd0f4                                  the eight equip effects of the materia described: the values are added
     0070b81a 0070c3a7 0071eb9d 0071f6ca       the list. The game's own routine draws it, but it knows two digits and has room for six
                                               lines: with a value of 100 or more the same lines are drawn here, the digits growing to the
                                               left; with more than six lines all of them, closer together
   (attack percent) attack_percent and magic_attack_percent have no word of the game's in that list: their rows are drawn here after its eight.
     0070b812 0070c39f 0071eb95 0071f6c2       the materia's name in the ability list. HP Plus and MP Plus have a line with their value
                                               there, by their materia ID: a new materia (96 up) of their kind gets the same line; under it, or
                                               in the name's place, its attack percentages and the limits it breaks, and without
                                               attributes of the game's its hp_percent and mp_percent (ap_lines)
     0070b125 0070bcf6 0071e4a8 0071f019       the panel begins. The game's three Master materia have no lists: with a value, theirs
   Not shown: Enemy Skill, its panel is full. Places, distances and words are read from the game's code at each drawing, where a mod
   (Enhanced Stock UI) puts its own. Written with the first of these keys on a materia, or the first new materia of the HP Plus kind;
   never without one. A call that goes elsewhere already is chained. */

#define PM_SITE_EFFECTS         0x005cd0f4u
#define PM_FN_EFFECTS           0x005cd278u  /* (materia ID): in describe mode the eight words at +0x0a of the info block */
#define PM_INFO_EFFECTS         0x0a
#define PM_INFO_ATTRIBUTE       0x1a         /* bytes: an independent materia's number (8 HP Plus, 9 MP Plus) and its value */
#define PM_FN_PALETTE           0x006cbcf3u
#define PM_ENEMY_SKILL          0x2c
#define PM_ROOM                 6            /* lines the panel holds at the game's distance */

/* The places of one line: a label, a sign, a number, a %. As addresses of the instructions that hold them, then as numbers. */
enum { PM_LABEL_X, PM_LABEL_Y, PM_SIGN_X, PM_SIGN_Y, PM_NUMBER_X, PM_NUMBER_Y, PM_PERCENT_X, PM_PERCENT_Y, PM_PLACES };

struct pm_size {
    DWORD text, glyph, number;          /* the game's drawing: (x, y, text, colour, depth), (x, y, letter, colour, depth), (x, y, value, digits, colour, depth) */
    DWORD digit[2];                     /* the distance of two digits: the wide ones, the narrow ones (PL_NARROW) */
    short list[PM_PLACES], pitch, words, info;  /* offsets in the list routine */
    short plus[2][PM_PLACES + 1];       /* ... from the beginning of HP Plus' line and of MP Plus'; the last one: the word */
};
static const struct pm_size pm_sizes[2] = {
    { 0x006f5b03u, 0x006f5c0cu, 0x006f9c44u, { 0x006f9d3au, 0x006f9d26u },
      { 0x111, 0x10a, 0x9e, 0x98, 0xe1, 0xda, 0x13d, 0x136 }, 0x107, 0xfe, 0x2b,
      { { 0x11, 0x0c, 0x53, 0x4e, 0x35, 0x30, 0x6e, 0x69, 0x07 }, { 0x0e, 0x09, 0x4f, 0x4a, 0x31, 0x2c, 0x6a, 0x65, 0x04 } } },
    { 0x006fab2fu, 0x006fac38u, 0x006fd48bu, { 0x006fd595u, 0x006fd57bu },
      { 0x111, 0x10a, 0x9e, 0x98, 0xe1, 0xda, 0x13a, 0x133 }, 0x107, 0xfe, 0x2b,
      { { 0x11, 0x0c, 0x50, 0x4b, 0x35, 0x30, 0x6b, 0x66, 0x07 }, { 0x0e, 0x09, 0x4c, 0x47, 0x31, 0x2c, 0x67, 0x62, 0x04 } } },
};
static const struct pm_panel { DWORD list_site, list, name_site, palette_site, plus[2], heading; int small; } pm_panels[4] = {
    { 0x0070b81au, 0x0070ba7eu, 0x0070b812u, 0x0070b125u, { 0x0070b560u, 0x0070b4e4u }, 0x0070b307u, 0 },   /* the Materia menu */
    { 0x0070c3a7u, 0x0070c601u, 0x0070c39fu, 0x0070bcf6u, { 0x0070c102u, 0x0070c08cu }, 0x0070beb2u, 1 },
    { 0x0071eb9du, 0x0071ee01u, 0x0071eb95u, 0x0071e4a8u, { 0x0071e8e3u, 0x0071e867u }, 0x0071e68au, 0 },   /* the shop, Sell */
    { 0x0071f6cau, 0x0071f924u, 0x0071f6c2u, 0x0071f019u, { 0x0071f425u, 0x0071f3afu }, 0x0071f1d5u, 1 },
};
static DWORD pm_effects_next, pm_list_next[4], pm_name_next[4], pm_palette_next[4];

/* The number in the instruction at `at`: a push, an add to eax, ecx or edx, a multiplication by a byte, a load of eax. FALSE: none of these. */
static BOOL pm_operand(DWORD at, int *n)
{
    const BYTE *p = (const BYTE *)at;

    if (p[0] == 0x68 || p[0] == 0x05 || p[0] == 0xa1)
        *n = *(const int *)(p + 1);
    else if (p[0] == 0x6a)
        *n = (signed char)p[1];
    else if (p[0] == 0x81 && (p[1] & 0xf8) == 0xc0)
        *n = *(const int *)(p + 2);
    else if (p[0] == 0x6b)
        *n = (signed char)p[2];
    else
        return FALSE;
    return TRUE;
}

static BOOL pm_places(DWORD base, const short *offsets, int *places, int count)
{
    int i;

    for (i = 0; i < count; i++)
        if (!pm_operand(base + (DWORD)offsets[i], &places[i]))
            return FALSE;
    return TRUE;
}

static int pm_digit_pitch(const struct pm_size *size)
{
    int n;

    return pm_operand(size->digit[*(const DWORD *)PL_NARROW != 0], &n) ? n : 0;
}

static void pm_glyph(const struct pm_size *size, int x, int y, int letter, DWORD depth)
{
    ((void (__cdecl *)(int, int, int, int, DWORD))size->glyph)(x, y, letter, TEXT_WHITE, depth);
}

static void pm_text(const struct pm_size *size, int x, int y, int text, int colour, DWORD depth)
{
    ((void (__cdecl *)(int, int, int, int, DWORD))size->text)(x, y, text, colour, depth);
}

static void pm_number(const struct pm_size *size, int x, int y, int value, int digits, int colour, DWORD depth)
{
    ((void (__cdecl *)(int, int, int, int, int, DWORD))size->number)(x, y, value, digits, colour, depth);
}

#define PM_DEPTH                0x3dcccccdu
#define PM_DEPTH_SIGN           0x3dced917u  /* in HP Plus' line */

/* The equip effects list, as the game's routine draws it (its order, words, colours), with every digit a value has. Two digits and a % stay
   where they are, a third and a fourth digit push the sign to the left. */
static void pm_list_draw(int panel, const int *more)
{
    const struct pm_panel *where = &pm_panels[panel];
    const struct pm_size *size = &pm_sizes[where->small];
    int place[PM_PLACES], pitch, words, info, digit = pm_digit_pitch(size), lines = 0, line = 0, i, value[10];
    const short *effects;

    if (!pm_places(where->list, size->list, place, PM_PLACES) || !pm_operand(where->list + (DWORD)size->pitch, &pitch) ||
        !pm_operand(where->list + (DWORD)size->words, &words) || !pm_operand(where->list + (DWORD)size->info, &info))
        return;                 /* (looked at before the hook was written) */
    effects = (const short *)(*(const BYTE *const *)(DWORD)info + PM_INFO_EFFECTS);
    for (i = 0; i < 10; i++) {
        value[i] = i < 8 ? effects[i] : more[i - 8];
        lines += value[i] != 0;
    }
    for (i = 0; i < 10; i++) {
        int n = value[i] < 0 ? -value[i] : value[i], digits = pl_digits((DWORD)n), left, right = 0, down;

        if (!n)
            continue;
        digits = digits < 2 ? 2 : digits;
        left = (digits - 2) * digit;
        if (i >= 8)
            right = left, left = 0;     /* (attack percent) "Magic atk" is as long as the room before the sign: to the right */
        down = lines > PM_ROOM ? line * pitch * (PM_ROOM - 1) / (lines - 1) : line * pitch;
        line++;
        pm_glyph(size, place[PM_SIGN_X] - left, place[PM_SIGN_Y] + down, value[i] < 0 ? 0xe1 : 0xb3, PM_DEPTH);
        pm_number(size, place[PM_NUMBER_X] - left, place[PM_NUMBER_Y] + down, n, digits, value[i] < 0 ? 2 : 6, PM_DEPTH);
        pm_text(size, place[PM_LABEL_X], place[PM_LABEL_Y] + down, i < 8 ? words + (i + 0x14) * 0x14 : (int)ap_text[AP_TEXT_ATTACK + i - 8], TEXT_WHITE, PM_DEPTH);
        if (i >= PM_INFO_HP)
            pm_glyph(size, place[PM_PERCENT_X] + right, place[PM_PERCENT_Y] + down, 0xd3, PM_DEPTH);
    }
}

static void pm_list(int panel, DWORD materia)
{
    const short *effects;
    int info, lines = 0, wide = 0, i, more[2];

    pm_operand(pm_panels[panel].list + (DWORD)pm_sizes[pm_panels[panel].small].info, &info);
    effects = (const short *)(*(const BYTE *const *)(DWORD)info + PM_INFO_EFFECTS);
    for (i = 0; i < 8; i++) {
        lines += effects[i] != 0;
        wide |= effects[i] > 99 || effects[i] < -99;
    }
    ap_rows(materia, more);
    if (wide || lines > PM_ROOM || more[0] || more[1])
        pm_list_draw(panel, more);
    else
        ((void (__cdecl *)(void))pm_list_next[panel])();
}

/* The materia's lines of the ability list, from HP Plus' place down, each as HP Plus' line is: its words, sign, number and %. `plus`: the first line is
   the game's own (HP Plus' or MP Plus'). More digits than two push the % to the right. */
static void pm_ability_lines(int panel, const int *place, const struct ap_line *lines, int count, int plus)
{
    const struct pm_panel *where = &pm_panels[panel];
    const struct pm_size *size = &pm_sizes[where->small];
    int digit = pm_digit_pitch(size), pitch, words, i, all = count + plus;

    if (!pm_operand(where->list + (DWORD)size->pitch, &pitch) || !pm_operand(where->list + (DWORD)size->words, &words))
        return;
    for (i = 0; i < count; i++) {
        int row = i + plus, down = all > PM_ROOM ? row * pitch * (PM_ROOM - 1) / (all - 1) : row * pitch;
        int n = lines[i].percent < 0 ? -lines[i].percent : lines[i].percent, digits = pl_digits((DWORD)n);

        pm_text(size, place[PM_LABEL_X], place[PM_LABEL_Y] + down, lines[i].text ? (int)lines[i].text : words + lines[i].word * 0x14, TEXT_WHITE, PM_DEPTH);
        if (!n)
            continue;
        digits = digits < 2 ? 2 : digits;
        pm_number(size, place[PM_NUMBER_X], place[PM_NUMBER_Y] + down, n, digits, lines[i].percent < 0 ? 2 : 6, PM_DEPTH);
        pm_glyph(size, place[PM_SIGN_X], place[PM_SIGN_Y] + down, lines[i].percent < 0 ? 0xe1 : 0xb3, PM_DEPTH_SIGN);
        pm_glyph(size, place[PM_PERCENT_X] + (digits - 2) * digit, place[PM_PERCENT_Y] + down, 0xd3, PM_DEPTH_SIGN);
    }
}

/* The materia's name in the ability list. materia: the panel's argument, ID and AP. */
static void pm_name(int panel, DWORD materia, int x, int y, int text, int colour, DWORD depth)
{
    const struct pm_panel *where = &pm_panels[panel];
    const struct pm_size *size = &pm_sizes[where->small];
    const BYTE *record = materia_base + (materia & 0xff) * MATERIA_RECORD_SIZE, *info = *(const BYTE *const *)ADDR_MATERIA_INFO;
    int place[PM_PLACES + 1], mp = record[MATERIA_ATTRIBUTES] - 8, right, count;
    struct ap_line lines[AP_LINES];
    int n;

    count = ap_lines(materia, lines);
    if (count && (!pm_places(where->plus[0], size->plus[0], place, PM_PLACES + 1) || !pm_operand(where->list + (DWORD)size->pitch, &n) || !pm_operand(where->list + (DWORD)size->words, &n)))
        count = 0;
    if (count)          /* (attack percent) */
        pm_ability_lines(panel, place, lines, count, !(mp & ~1) && info[PM_INFO_ATTRIBUTE] == record[MATERIA_ATTRIBUTES] && info[PM_INFO_ATTRIBUTE + 1]);
    if ((materia & 0xff) < NEW_MATERIA_FIRST || (record[MATERIA_TYPE] != 0x20 && record[MATERIA_TYPE] != 0x40) || (mp & ~1) ||
        info[PM_INFO_ATTRIBUTE] != record[MATERIA_ATTRIBUTES] || !info[PM_INFO_ATTRIBUTE + 1] ||
        !pm_places(where->plus[mp], size->plus[mp], place, PM_PLACES + 1)) {
        if (count)
            return;
        ((void (__cdecl *)(int, int, int, int, DWORD))pm_name_next[panel])(x, y, text, colour, depth);
        return;
    }
    right = info[PM_INFO_ATTRIBUTE + 1] > 99 ? pm_digit_pitch(size) : 0;       /* 100 to 255: the % one digit further, as in Cover's line */
    pm_text(size, place[PM_LABEL_X], place[PM_LABEL_Y], place[PM_PLACES], TEXT_WHITE, PM_DEPTH);
    pm_number(size, place[PM_NUMBER_X], place[PM_NUMBER_Y], info[PM_INFO_ATTRIBUTE + 1], right ? 3 : 2, 6, PM_DEPTH);
    pm_glyph(size, place[PM_SIGN_X], place[PM_SIGN_Y], 0xb3, PM_DEPTH_SIGN);
    pm_glyph(size, place[PM_PERCENT_X] + right, place[PM_PERCENT_Y], 0xd3, PM_DEPTH_SIGN);
}

/* The panel begins (the palette of its materia's picture is asked for): Master Command, Master Magic and Master Summon with a value get
   the list's heading and the list. */
static int pm_panel_begins(int panel, DWORD id, DWORD materia)
{
    static const short heading[3] = { 0x11, 0x0c, 0x07 };
    const struct pm_panel *where = &pm_panels[panel];
    int palette = ((int (__cdecl *)(DWORD))pm_palette_next[panel])(id), place[3], more[2];

    id &= 0xff;
    ap_rows(materia, more);
    if ((id == 0x30 || id == 0x49 || id == 0x5a) && (((hpp_materia[0][id].count || hpp_materia[1][id].count) && hpp_live) || more[0] || more[1]) && pm_lists_live) {
        if (pm_places(where->heading, heading, place, 3))
            pm_text(&pm_sizes[where->small], place[0], place[1], place[2], 5, PM_DEPTH);
        pm_list(panel, materia);
    }
    return palette;
}

/* The caller's frame holds its first argument at +8: the materia, ID and AP (005cd078's and the four panels'). */
#define PM_CALLERS_MATERIA() (*(const DWORD *)(*(const BYTE *const *)__builtin_frame_address(0) + 8))
#define PM_HOOKS(k) \
static void __cdecl pm_list_hook_##k(void) \
{ \
    pm_list(k, PM_CALLERS_MATERIA()); \
} \
static void __cdecl pm_name_hook_##k(int x, int y, int text, int colour, DWORD depth) \
{ \
    pm_name(k, PM_CALLERS_MATERIA(), x, y, text, colour, depth); \
} \
static int __cdecl pm_palette_hook_##k(DWORD id) \
{ \
    return pm_panel_begins(k, id, PM_CALLERS_MATERIA()); \
}
PM_HOOKS(0)
PM_HOOKS(1)
PM_HOOKS(2)
PM_HOOKS(3)
static void *const pm_list_hooks[4] = { pm_list_hook_0, pm_list_hook_1, pm_list_hook_2, pm_list_hook_3 };
static void *const pm_name_hooks[4] = { pm_name_hook_0, pm_name_hook_1, pm_name_hook_2, pm_name_hook_3 };
static void *const pm_palette_hooks[4] = { pm_palette_hook_0, pm_palette_hook_1, pm_palette_hook_2, pm_palette_hook_3 };

/* In 005cd078, for the menus and for the rebuild alike: only the menus' block gets the values. */
static void __cdecl pm_effects_hook(DWORD id)
{
    DWORD materia = PM_CALLERS_MATERIA();
    short *effects;
    int which;

    ((void (__cdecl *)(DWORD))pm_effects_next)(id);
    if (!*(const BYTE *)ADDR_DESCRIBE_MODE || !hpp_live || (BYTE)materia != (BYTE)id || ap_own_plus((BYTE)id))      /* (its own lines: ap_lines) */
        return;
    effects = (short *)(*(BYTE *const *)ADDR_MATERIA_INFO + PM_INFO_EFFECTS + 2 * PM_INFO_HP);
    for (which = 0; which < 2; which++) {
        int n = effects[which] + hpp_materia_now(which, materia);

        if (pm_lists_live || (n < 100 && n > -100))
            effects[which] = (short)n;
    }
}

static BOOL pm_call(DWORD site)
{
    return *(const BYTE *)site == 0xe8;
}

/* A new materia of the HP Plus or MP Plus kind with a value? */
static BOOL pm_plus_there(void)
{
    int id, i;

    for (id = NEW_MATERIA_FIRST; materia_base == materia_table && id < 255; id++) {
        const BYTE *record = materia_table + id * MATERIA_RECORD_SIZE;

        if ((record[MATERIA_TYPE] == 0x20 || record[MATERIA_TYPE] == 0x40) && (record[MATERIA_ATTRIBUTES] == 8 || record[MATERIA_ATTRIBUTES] == 9))
            for (i = 1; i < MATERIA_ATTRIBUTE_COUNT; i++)
                if (record[MATERIA_ATTRIBUTES + i] && record[MATERIA_ATTRIBUTES + i] != 0xff)
                    return TRUE;
    }
    return FALSE;
}

/* hpp_report's: after each reading of the files; written once, with the first materia that needs it. */
static void pm_install(void)
{
    static const BYTE effects_after[] = { 0x83, 0xc4, 0x04 };
    static LONG tried;
    int id, k, n, place[PM_PLACES + 1], lists = 0, names = 0, starts = 0, values = 0;
    BOOL known = TRUE;

    for (id = 0; hpp_live && id < 255; id++)
        values += hpp_materia[0][id].count || hpp_materia[1][id].count;
    values += ap_menu_there();          /* (attack percent) */
    ap_words();
    if ((hpp_live && (hpp_materia[0][PM_ENEMY_SKILL].count || hpp_materia[1][PM_ENEMY_SKILL].count)) || (ap_live && (hpp_materia[2][PM_ENEMY_SKILL].count || hpp_materia[3][PM_ENEMY_SKILL].count)))
        log_line("percent menu: materia %d (Enemy Skill): its percentage counts, but its panel in the menu has no room to show it", PM_ENEMY_SKILL);
    if ((!values && !pm_plus_there()) || InterlockedExchange(&tried, 1))
        return;
    for (k = 0; k < 4 && known; k++) {
        const struct pm_size *size = &pm_sizes[pm_panels[k].small];

        known = pm_call(pm_panels[k].list_site) && pm_places(pm_panels[k].list, size->list, place, PM_PLACES) && pm_operand(pm_panels[k].list + (DWORD)size->pitch, &n) &&
                pm_operand(pm_panels[k].list + (DWORD)size->words, &n) && pm_operand(pm_panels[k].list + (DWORD)size->info, &n) &&
                pm_operand(size->digit[0], &n) && pm_operand(size->digit[1], &n);
        if (!known) {
            log_line("percent menu: the code of the list at %08lx (called at %08lx) is not the expected one: the list is left as it is, a value of 100 or more is not shown in the menus", pm_panels[k].list, pm_panels[k].list_site);
            omc_say_owner(pm_panels[k].list_site, "percent menu");
        }
    }
    for (k = 0; k < 4 && known; k++)
        lists += patch_call_chained(pm_panels[k].list_site, pm_panels[k].list, pm_list_hooks[k], &pm_list_next[k]);
    pm_lists_live = lists == 4;
    for (k = 0; k < 4; k++) {
        const struct pm_size *size = &pm_sizes[pm_panels[k].small];

        if (pm_call(pm_panels[k].name_site) && pm_places(pm_panels[k].plus[0], size->plus[0], place, PM_PLACES + 1) && pm_places(pm_panels[k].plus[1], size->plus[1], place, PM_PLACES + 1))
            names += patch_call_chained(pm_panels[k].name_site, size->text, pm_name_hooks[k], &pm_name_next[k]);
        else
            log_line("percent menu: the code at %08lx is not the expected one: left as it is, a new materia of the HP Plus or MP Plus kind shows only its name there", pm_panels[k].name_site);
        if (pm_call(pm_panels[k].palette_site))
            starts += patch_call_chained(pm_panels[k].palette_site, PM_FN_PALETTE, pm_palette_hooks[k], &pm_palette_next[k]);
        else
            log_line("percent menu: the code at %08lx is not the expected one: left as it is, a Master materia's value is not shown there", pm_panels[k].palette_site);
    }
    pm_names_live = names == 4;
    n = 0;
    if (pm_call(PM_SITE_EFFECTS) && bytes_are(PM_SITE_EFFECTS + 5, effects_after, sizeof effects_after))
        n = patch_call_chained(PM_SITE_EFFECTS, PM_FN_EFFECTS, pm_effects_hook, &pm_effects_next);
    else
        log_line("percent menu: the code at %08lx is not the expected one: left as it is, no menu shows an hp_percent or mp_percent (they count all the same)", PM_SITE_EFFECTS);
    log_line("percent menu: %d of 13 places: the Materia menu and the shop's Sell list show what hp_percent, mp_percent, attack_percent, magic_attack_percent, break_limit and new HP Plus and MP Plus materia give", n + lists + names + starts);
}
/* ==== PERCENT MENU: END ==== */
