/* ==== CHECK EXTERNAL STATUSES: BEGIN ==== the SpellExt menu's page of the custom statuses (menu_view STATUS_VIEW): a table of them, and with OK
   on one everything the DLL has loaded about it. Reads only. Nothing is kept between two frames but the cursor, the page shown and its first line:
   every line is made from the tables as they are at that moment, so a "Re-init .ini files" leaves nothing behind. */
#define STATUS_VIEW             14
#define SV_LABEL                0x10
#define SV_VALUE                0x98
#define SV_WORD                 0xc0        /* the head of the details: the word in [ ] */
#define SV_NUMBER               0xf0
#define SV_NAME                 0x132
#define SV_CHANCE               0x200
#define SV_RIGHT                0x270       /* no text goes past it */

static int sv_cursor, sv_details;       /* the status the cursor is on; its details are shown */
static int sv_lines;                    /* the details' lines, as counted so far */
static BOOL sv_drawing;                 /* FALSE: they are only counted */

static const char *menu_statuses(void)
{
    sv_cursor = sv_details = spell_view_top = 0;
    menu_view = STATUS_VIEW;
    return NULL;
}

/* Game text at three quarters, cut where `room` ends. An ordinary font width where the game has not loaded its own. */
static void sv_text(int x, int y, int room, int colour, const BYTE *text)
{
    const BYTE *widths = *(const BYTE *const *)ADDR_FONT_WIDTHS;
    BYTE out[64];
    int n, used = 0;

    for (n = 0; text && n < 63 && text[n] < 0xf8; n++) {
        used += widths ? (widths[text[n]] >> 5) + (widths[text[n]] & 0x1f) : 12;
        if (used * 3 / 2 > room)
            break;
        out[n] = text[n];
    }
    out[n] = 0xff;
    menu_text(x, y, out, colour);
}

static int sv_width(const char *ascii)
{
    const BYTE *widths = *(const BYTE *const *)ADDR_FONT_WIDTHS;
    int used = 0;

    for (; *ascii; ascii++)
        used += widths ? (widths[(BYTE)(*ascii - 0x20)] >> 5) + (widths[(BYTE)(*ascii - 0x20)] & 0x1f) : 12;
    return used * 3 / 2;
}

/* The tint in a word. */
static const char *sv_colour(const struct custom_status *s)
{
    int r = s->rgb[0], g = s->rgb[1], b = s->rgb[2], most = r > g ? r : g, least = r < g ? r : g, span, hue;

    if (!s->tint)
        return "none";
    most = b > most ? b : most;
    least = b < least ? b : least;
    span = most - least;
    if (span < 0x20)
        return most < 0x40 ? "black" : most >= 0xc0 ? "white" : "grey";
    hue = most == r ? 60 * (g - b) / span : most == g ? 120 + 60 * (b - r) / span : 240 + 60 * (r - g) / span;
    if (hue < 0)
        hue += 360;
    return hue < 15 || hue >= 345 ? "red" : hue < 45 ? "orange" : hue < 70 ? "yellow" : hue < 165 ? "green" : hue < 200 ? "cyan" : hue < 255 ? "blue"
         : hue < 290 ? "purple" : "pink";
}

static int sv_bit(const struct custom_status *s)
{
    int bit = 16;

    while (bit < 31 && !(s->bit >> bit & 1))
        bit++;
    return bit;
}

static BOOL sv_weapon(int id)
{
    return (id >= 128 && id <= 255) || (id >= 320 && id <= 383) || (id >= 10000 && id <= 15999);
}

static BOOL sv_armour(int id)
{
    return (id >= 256 && id <= 287) || (id >= 384 && id <= 415) || (id >= 16000 && id <= 21999);
}

/* The next line of the details: its height on the screen, or -1: it is not in the window (or only counted). `first`: the first of its group. */
static int sv_next(const char *label, BOOL first)
{
    int row = sv_lines++ - spell_view_top, y = 0x33 + 0x26 + row * VIEW_ROW_PITCH;

    if (!sv_drawing || row < 0 || row >= SPELL_VIEW_ROWS)
        return -1;
    if (first || !row)
        menu_text_ascii(SV_LABEL, y, label, first ? 5 : 0);     /* grey: a page that starts part-way through a group */
    return y;
}

static void sv_say(const char *label, const char *text, int colour)
{
    int y = sv_next(label, TRUE);

    if (y >= 0)
        menu_text_ascii(SV_VALUE, y, text, colour);
}

/* The game's statuses in a mask by name, as many to a line as there is room for. */
static void sv_statuses(const char *label, DWORD mask)
{
    char line[64];
    int i, n = 0, y;
    BOOL first = TRUE;

    line[0] = 0;
    for (i = 0; i <= 32; i++) {
        const char *name = i < 32 ? menu_status_names[i] : "";

        if (i < 32 && !(mask >> i & 1))
            continue;
        if (n && (i == 32 || n + 2 + lstrlenA(name) > 62 || SV_VALUE + sv_width(line) + sv_width(", ") + sv_width(name) > SV_RIGHT)) {
            if ((y = sv_next(label, first)) >= 0)
                menu_text_ascii(SV_VALUE, y, line, 7);
            first = FALSE;
            n = 0;
        }
        if (i < 32)
            n += wsprintfA(line + n, n ? ", %s" : "%s", name);
    }
    if (first)
        sv_say(label, "none", 0);
}

static void sv_thing(const char *label, int *count, const char *kind, const char *number, const BYTE *name, const char *chance)
{
    int y = sv_next(label, !(*count)++);

    if (y < 0)
        return;
    menu_text_ascii(SV_VALUE, y, kind, 7);
    menu_text_ascii(SV_NUMBER, y, number, 7);
    if (name && !IsBadReadPtr(name, 1) && name[0] != 0xff)
        sv_text(SV_NAME, y, SV_CHANCE - 8 - SV_NAME, 7, name);
    else
        menu_text_ascii(SV_NAME, y, lstrcmpA(kind, "attack") ? "(no name)" : "an enemy's own", 0);
    menu_text_ascii(SV_CHANCE, y, chance, 7);
}

static const BYTE *sv_spell_name(int id)
{
    int k;

    for (k = 0; spells && k < spell_count; k++)
        if (spells[k].id == id)
            return spells[k].name;
    return id < 0x80 ? ((const BYTE *(__cdecl *)(unsigned, int, int))FN_GET_TEXT)(0, id, 8) : NULL;
}

/* A spell's own line without a chance, beside statuses of the game's: the chance of both is the record's. */
static int sv_chance(const struct cs_source *q)
{
    int k, part;

    for (k = 0; (q->cures & CS_OWN) && q->chance >= 100 && k < spell_count; k++)
        if (spells[k].id == q->id) {
            DWORD mask = *(const DWORD *)(spells[k].record + REC_STATUS);

            part = spells[k].record[REC_STATUS_CHANGE];
            return mask && mask != 0xffffffffu && part >> 6 < 3 && (part & 63) < 63 ? (part & 63) * 4 : 100;
        }
    return q->chance;
}

/* The spells, attacks and items that put it on, or (cures) that take it off. One that toggles does both. */
static void sv_sources(const char *label, int *count, int status, BOOL cures)
{
    static const char *const kinds[3] = { "spell", "attack", "item" };
    char number[16], chance[24];
    int way, i, part;

    for (way = 0; way < 3; way++)
        for (i = 0; i < cs_source_count; i++) {
            const struct cs_source *q = &cs_sources[i];
            int does = q->cures & CS_WAY;

            if (q->status != status || q->way != way || (does != 2 && does != cures))
                continue;
            wsprintfA(number, way == CS_BY_ATTACK ? "%04x" : "%d", q->id);
            part = sv_drawing ? sv_chance(q) : 100;
            if (part >= 100)
                lstrcpyA(chance, does == 2 ? "toggles" : "always");
            else
                wsprintfA(chance, does == 2 ? "toggles %d%%" : "%d%%", part);
            sv_thing(label, count, kinds[way], number, !sv_drawing ? NULL : way == CS_BY_ITEM ? shop_entry_name(0, q->id)
                                                     : way == CS_BY_SPELL || q->id < 0x80 ? sv_spell_name(q->id) : NULL, chance);
        }
}

/* The width of game text as sv_text draws it into `room`. */
static int sv_cut_width(const BYTE *text, int room)
{
    const BYTE *widths = *(const BYTE *const *)ADDR_FONT_WIDTHS;
    int n, used = 0, next;

    for (n = 0; n < 63 && text[n] < 0xf8; n++) {
        next = used + (widths ? (widths[text[n]] >> 5) + (widths[text[n]] & 0x1f) : 12);
        if (next * 3 / 2 > room)
            break;
        used = next;
    }
    return used * 3 / 2;
}

/* The limits of the limits file: "12 1-1", the limit and behind it its owner; a limit's name too long for both loses its end. */
static void sv_limits(const char *label, int *count, DWORD bit, BOOL cures)
{
    char number[16], chance[24];
    BYTE owner[40];
    int who, i, k, n, y, room, width;

    for (who = 0; who < ROSTER_MAX; who++)
        for (i = 0; i < 12; i++) {
            const struct new_character *c = &new_characters[who];
            const struct cs_limit *l = &cs_limits[who][i];

            k = l->bits[0] & bit ? 0 : 1;
            if (!c->defined || c->limit_command[i] == 0xff || !(l->bits[k] & bit) || (l->mode[k] != 2 && l->mode[k] != cures))
                continue;
            if ((y = sv_next(label, !(*count)++)) < 0)
                continue;
            wsprintfA(number, "%d %d-%d", NEW_CHARACTER_FIRST_ID + who, i / 3 + 1, i % 3 + 1);
            if (l->chance >= 100)
                lstrcpyA(chance, l->mode[k] == 2 ? "toggles" : "always");
            else
                wsprintfA(chance, l->mode[k] == 2 ? "toggles %d%%" : "%d%%", l->chance);
            menu_text_ascii(SV_VALUE, y, "limit", 7);
            menu_text_ascii(SV_NUMBER, y, number, 7);
            menu_text_ascii(SV_CHANCE, y, chance, 7);
            owner[0] = 0;                           /* a space and ( */
            owner[1] = '(' - 0x20;
            for (n = 0; n < 30 && c->name[n] < 0xf8; n++)
                owner[n + 2] = c->name[n];
            owner[n + 2] = ')' - 0x20;
            owner[n + 3] = 0xff;
            room = SV_CHANCE - 8 - SV_NAME - sv_cut_width(owner, 0x1000);
            room = room < 0 ? 0 : room;
            sv_text(SV_NAME, y, room, 7, c->limit_name[i]);
            width = sv_cut_width(c->limit_name[i], room);
            sv_text(SV_NAME + width, y, SV_CHANCE - 8 - SV_NAME - width, 5, owner);
        }
}

/* The materia that carry it, and the gear: weapons (they bring it), or armour and accessories (they keep it away). */
static void sv_gear(const char *label, int *count, DWORD bit, BOOL weapons)
{
    WORD has = (WORD)(bit >> 16);
    char number[16];
    int n;

    for (n = 0; n < 255; n++)
        if (csg_materia[n] & has) {
            wsprintfA(number, "%d", n);
            sv_thing(label, count, "materia", number, sv_drawing ? materia_view_name(n) : NULL, "Added Effect");
        }
    for (n = 0; n < LB_ITEMS; n++)
        if ((csg_item[n] & has) && sv_weapon(n) == weapons) {
            wsprintfA(number, "%d", n);
            sv_thing(label, count, weapons ? "weapon" : sv_armour(n) ? "armour" : "accessory", number, sv_drawing ? shop_entry_name(0, n) : NULL, weapons ? "about 20%" : "always");
        }
}

static void sv_all_lines(int status)
{
    const struct custom_status *s = &custom_statuses[status];
    char text[64];
    int n;

    sv_lines = 0;
    sv_say("Healing", s->healing_hurts ? "hurts: what gives HP or MP takes it" : "normal", s->healing_hurts ? 7 : 0);
    sv_say("Revive", s->revive_kills ? "kills, and so does a full recovery" : "normal", s->revive_kills ? 7 : 0);
    sv_say("Drain", s->drain_reverse ? "reversed: whoever drains pays" : "normal", s->drain_reverse ? 7 : 0);
    if (s->healing_hurts) {
        wsprintfA(text, "takes HP, at %d%% of its speed", s->regen_rate);
        sv_say("Regen", s->regen_rate ? text : "gives and takes nothing", 7);
    } else {
        sv_say("Regen", "normal", 0);
    }
    if (s->tint) {
        wsprintfA(text, "%s (%02x %02x %02x), %s", sv_colour(s), s->rgb[0], s->rgb[1], s->rgb[2], s->pulse ? "comes and goes" : "steady");
        sv_say("Colour", text, 7);
    } else {
        sv_say("Colour", "none", 0);
    }
    sv_say("Enemies", s->enemy_rule ? "not those immune to Death" : "all can get it", 7);
    sv_statuses("Immune to", s->immune);
    sv_statuses("Blocked by", s->blocked);
    n = 0;
    sv_sources("Inflicted by", &n, status, FALSE);
    sv_limits("Inflicted by", &n, s->bit, FALSE);
    sv_gear("Inflicted by", &n, s->bit, TRUE);
    if (!n)
        sv_say("Inflicted by", "nothing", 0);
    n = 0;
    sv_sources("Cured by", &n, status, TRUE);
    sv_limits("Cured by", &n, s->bit, TRUE);
    if (!n)
        sv_say("Cured by", "nothing but KO and the battle's end", 0);
    n = 0;
    sv_gear("Kept off by", &n, s->bit, FALSE);
    if (!n)
        sv_say("Kept off by", "no gear or materia", 0);
}

static void sv_hold(void)
{
    if (sv_cursor >= cs_count) {
        sv_cursor = cs_count ? cs_count - 1 : 0;
        sv_details = 0;                 /* its status is gone */
    }
}

static void sv_draw_details(void)
{
    const struct custom_status *s = &custom_statuses[sv_cursor];
    char head[64], word[64];
    int last, shown, n;

    sv_drawing = FALSE;
    sv_all_lines(sv_cursor);
    last = sv_lines > SPELL_VIEW_ROWS ? sv_lines - SPELL_VIEW_ROWS : 0;
    if (spell_view_top > last)
        spell_view_top = last;
    if (s->label[0] != 0xff)
        sv_text(SV_LABEL, 0x33 + 0x0c, SV_WORD - 8 - SV_LABEL, 6, s->label);
    else
        menu_text_ascii(SV_LABEL, 0x33 + 0x0c, "(no name)", 0);
    lstrcpynA(word, s->name, 40);
    for (n = lstrlenA(word); ; word[--n] = 0) {         /* a word too long for the line loses its end, the bit stays */
        wsprintfA(head, "[%s]   bit %d", word, sv_bit(s));
        if (!n || SV_WORD + sv_width(head) <= SV_RIGHT)
            break;
    }
    menu_text_ascii(SV_WORD, 0x33 + 0x0c, head, 5);
    sv_drawing = TRUE;
    sv_all_lines(sv_cursor);
    sv_drawing = FALSE;
    shown = sv_lines - spell_view_top < SPELL_VIEW_ROWS ? sv_lines - spell_view_top : SPELL_VIEW_ROWS;
    wsprintfA(spell_view_line, "%d - %d of %d  Up/Down  Page  Cancel: back", spell_view_top + 1, spell_view_top + shown, sv_lines);
}

static void draw_status_view(void)
{
    static const int column[7] = { 0x28, 0xd6, 0x108, 0x158, 0x1b0, 0x200, 0x248 };
    static const char *const heading[7] = { "Name", "Bit", "Colour", "Healing", "Revive", "Inflict", "Cure" };
    int i, k, n, gives, cures, y = 0x33 + 0x0c;

    sv_hold();
    if (sv_details) {
        sv_draw_details();
        return;
    }
    if (!cs_count) {
        lstrcpyA(spell_view_line, "No statuses in the statuses file");
        return;
    }
    for (k = 0; k < 7; k++)
        menu_text_ascii(column[k], y, heading[k], 5);
    for (i = 0; i < cs_count; i++) {
        const struct custom_status *s = &custom_statuses[i];

        y = 0x33 + 0x26 + i * VIEW_ROW_PITCH;
        if (s->label[0] != 0xff)
            sv_text(column[0], y, column[1] - 8 - column[0], 7, s->label);
        else {
            BYTE word[CS_NAME_MOST + 1];

            encode_text_range(word, sizeof word, s->name, s->name + lstrlenA(s->name));
            sv_text(column[0], y, column[1] - 8 - column[0], 0, word);      /* the section's word, grey: the player sees no name */
        }
        screen_line(column[1], y, 7, "%d", sv_bit(s));
        menu_text_ascii(column[2], y, sv_colour(s), s->tint ? 7 : 0);
        menu_text_ascii(column[3], y, s->healing_hurts ? "hurts" : "normal", s->healing_hurts ? 7 : 0);
        menu_text_ascii(column[4], y, s->revive_kills ? "kills" : "normal", s->revive_kills ? 7 : 0);
        sv_drawing = FALSE;
        gives = cures = n = 0;
        sv_sources("", &gives, i, FALSE);
        sv_limits("", &gives, s->bit, FALSE);
        sv_gear("", &gives, s->bit, TRUE);
        sv_sources("", &cures, i, TRUE);
        sv_limits("", &cures, s->bit, TRUE);
        screen_line(column[5], y, gives ? 7 : 0, "%d", gives);
        screen_line(column[6], y, cures ? 7 : 0, "%d", cures);
    }
    if (!cs_live)
        menu_text_ascii(column[0], 0x33 + 0x26 + (CS_MOST + 1) * VIEW_ROW_PITCH, "They are not at work: FF7_SpellExt.log says why", 2);
    wsprintfA(spell_view_line, "%d of %d     OK: details    Up/Down    Cancel: back", sv_cursor + 1, cs_count);
    ((void (__cdecl *)(int, int, DWORD))FN_DRAW_CURSOR)(0x04, 0x33 + 0x26 + sv_cursor * VIEW_ROW_PITCH + 2, DEPTH_CURSOR);
}

static void status_view_input(void)
{
    int *at = sv_details ? &spell_view_top : &sv_cursor, before = *at, most;

    sv_hold();
    most = !sv_details ? cs_count - 1 : sv_lines - SPELL_VIEW_ROWS;
    if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x1000, 1))
        --*at;
    else if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x4000, 2))
        ++*at;
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(4))
        *at -= SPELL_VIEW_ROWS;
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(8))
        *at += SPELL_VIEW_ROWS;
    if (*at > most)
        *at = most;
    if (*at < 0)
        *at = 0;
    if (*at != before)
        ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
    if (!sv_details && cs_count && ((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x20)) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
        sv_details = 1;
        spell_view_top = 0;
    } else if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x40)) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(4);
        if (sv_details)
            sv_details = spell_view_top = 0;
        else
            menu_view = 0;
    }
}
/* ==== CHECK EXTERNAL STATUSES: END ==== */
