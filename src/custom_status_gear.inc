/* ==== CUSTOM STATUS ON GEAR: BEGIN ==== the names of FF7_SpellExt_Statuses.ini in the materia file (`status`), the weapon file (`status`) and the armour
   and accessory files (`status_defense`), and on the Effect page of the Status screen. Needs custom_status.inc on (cs_live).
   The game's own status fields (materia +9, weapon +5, armour +6, accessory +8, the party record's +44 and +48) hold the game's 32 only and never see a
   custom one: the names stand in tables here, by materia and by item ID, and are gathered for a party slot whenever the game rebuilds it.
     005cb31a  rebuild_start_hook, there already: the slot's two words begin with what is worn
     005cba19  and 005cba33: every linked pair (support_link_install): Added Effect gives its partner's to attack (weapon) or defend (armour)
     008fee80  weapon_setup_hook (weapon_setup_install): the action is a weapon's, so its hits carry the actor's `attack`
   A hit of it (cs_after_hit): with statuses of the game's on it, theirs is the one roll for all ([91]); else the game's own roll 005dc129 is asked with
   one of its bits lent to [20], for an empty [20] counts as certain. So the chance is Added Effect's, and All, MP Turbo, repeats and Flash count in it.
   `defend` keeps a status away from a member whatever brings it, also an attack that ignores immunity.
     007041bd  and, in the small form of the menu, 007045c8: the call that draws a status name of the Effect page. After the last of the game's ours follow, by
               the game's own rule for the next place. The places are read from the code (Enhanced Stock UI writes others there). Rows that do
               not fit the group's height are drawn closer together: the rows of the game's names too, by the y handed on; else nothing moves. */
#define CSG_SITE_NAME           0x007041bdu /* e8 41 19 ff ff, in 00703df1: (x, y, name, colour, depth) */
#define CSG_SITE_NAME_SMALL     0x007045c8u /* e8 62 65 ff ff, in 00704207 */
#define CSG_FN_WIDTH            0x006f54a2u
#define CSG_FN_WIDTH_SMALL      0x006fa55du
#define CSG_PAGE_SLOT           (*(const DWORD *)0x00dca478u)
#define CSG_FN_ROLL             0x005dc129u /* does the action's status land? Reads [20] to [23], [3a], [2e], [2b], [8a], [82]; writes nothing */
#define CSG_LENT                4           /* sleep: no target and no side has a rule of its own for it in that routine */
#define CSG_ADDED_EFFECT        0x5f        /* the support materia's first attribute */
#define CSG_GAME_NAMES          27          /* the page's; number 13 (Dual) is left out */
#define CSG_GAME_NAME_ROOM      20

enum { CSG_WEAPON, CSG_ARMOUR, CSG_ACCESSORY, CSG_MATERIA };    /* as lb_clear's kinds */

static WORD csg_item[LB_ITEMS];         /* by item ID: the statuses' bits, 16 to 31 of their word */
static WORD csg_materia[256];
static BYTE csg_materia_own[256];       /* the section has a `status` line that was read */
static BYTE csg_materia_from[256];      /* else those of the materia it was made from; ff none */
static struct csg_pair { DWORD attack, defend; } csg_gear[3];   /* by party slot, as the last rebuild found it: a battle rebuilds all three before it reads them */
static struct csg_pair csg_member[256];                         /* the same by character ID, for the menu: "Order" swaps two slots without a rebuild */
static LONG csg_on, csg_links, csg_weapons, csg_page;           /* the parts at work */
static struct { DWORD bits; int actor, command; } csg_weapon;   /* the last weapon action set up */
static int csg_roll = -1, csg_no_status, csg_absorbed;          /* the running hit: its roll (-1 not asked yet), its element */
int csg_game_ebp;                       /* the frame of the page's routine */

/* ---- The files ---- */

/* As lb_clear: a file is read (again). */
static void csg_clear(int kind)
{
    static const struct { int first, last; } spans[3][3] = {
        { { 128, 255 }, { 320, 383 }, { 10000, 15999 } }, { { 256, 287 }, { 384, 415 }, { 16000, 21999 } }, { { 288, 319 }, { 416, 447 }, { 22000, 27999 } },
    };
    int s, n;

    for (n = 0; kind == CSG_MATERIA && n < 256; n++)
        csg_materia[n] = 0, csg_materia_own[n] = 0, csg_materia_from[n] = 0xff;
    for (s = 0; kind != CSG_MATERIA && s < 3; s++)
        for (n = spans[kind][s].first; n <= spans[kind][s].last; n++)
            csg_item[n] = 0;
}

static void csg_store(int kind, int id, DWORD custom)
{
    if (kind == CSG_MATERIA && id >= 0 && id < 255)
        csg_materia[id] = (WORD)(custom >> 16), csg_materia_own[id] = 1;
    else if (kind != CSG_MATERIA && id >= 0 && id < LB_ITEMS)
        csg_item[id] = (WORD)(custom >> 16);
}

static void csg_base(int id, int base)
{
    if (id >= 0 && id < 255)
        csg_materia_from[id] = (BYTE)(base >= 0 ? base : 0xff);
}

static int csg_number(DWORD mask)       /* the lowest status of a mask, ff: none */
{
    int i;

    for (i = 0; i < 32 && !(mask >> i & 1); i++)
        ;
    return i < 32 ? i : 0xff;
}

/* A `status` or `status_defense` line. 0: nothing custom in it, the reader goes on as ever; 1: *out is what goes into the record; 2: nothing
   does. *why: what to say, or NULL; with 1 it is a name nobody knows, and the rest of the line counts. */
static int csg_key(int kind, int id, char *value, char *end, DWORD *out, const char **why)
{
    static char text[320];
    DWORD custom = 0, game = 0, number = 0, n;
    int names = 0, numbers = 0, none = 0;
    char *p, *word_end;

    *why = NULL;
    for (p = value; (word_end = next_word(&p, end)) != NULL; p = word_end) {
        char *q = p;

        if (cs_word(p, (int)(word_end - p), &custom))
            continue;
        if (word_is(p, word_end, "none"))
            none++;
        else if (parse_number(&q, word_end, &n) && q == word_end)
            numbers++, number |= n;
        else if (parse_flags(p, word_end, status_flags, 0xffffffffu, &n))
            names++, game |= n;
        else if (!*why) {
            wsprintfA(text, "%s. The rest of the line counts", cs_unknown(p, (int)(word_end - p)));
            *why = text;
        }
    }
    if (kind == CSG_MATERIA && id < NEW_MATERIA_FIRST) {
        csg_store(kind, id, custom);
        if (names || numbers)
            *why = "[0] to [95], the game's own materia, keep the game's statuses they have: a custom one (FF7_SpellExt_Statuses.ini) can be given besides, no other. Of this line only custom ones count";
        return 2;
    }
    if (!custom && !*why && (kind != CSG_WEAPON || (!names && !none))) {
        csg_store(kind, id, 0);
        return 0;
    }
    if (kind == CSG_WEAPON) {           /* here a number is the status's own: 3 is poison, 255 none */
        if (numbers + names > 1 || (game & (game - 1)) || number > 0xff) {
            *why = "a weapon has one status of the game's at most: its name, its number from 0 to 255, or none; custom ones can stand beside it. The line is not read";
            return 2;
        }
        *out = numbers ? number : (DWORD)csg_number(game);
    } else {
        game |= number;                 /* here a number is a mask, as ever */
        if (kind == CSG_ARMOUR && (game & (game - 1))) {
            *why = "armour protects against one status of the game's: its name, or none; custom ones can stand beside it. The line is not read";
            return 2;
        }
        if (kind == CSG_MATERIA && game > 0xffffff) {
            *why = "status must be status names from the first 24 (death to berserk), custom ones, or none. The line is not read";
            return 2;
        }
        *out = kind == CSG_ARMOUR ? (DWORD)csg_number(game) : game;
    }
    csg_store(kind, id, custom);
    return 1;
}

/* ---- Who has what ---- */

/* rebuild_start_hook: the slot begins with what its member wears, by the save's record: the same places as hpp_worn. */
static void csg_rebuild(int slot)
{
    static const int at[3] = { 0x1c, SAVE_RECORD_ARMOUR, SAVE_RECORD_ACCESSORY };
    const BYTE *save;
    BYTE id;

    if (!csg_on || slot < 0 || slot > 2)
        return;
    csg_gear[slot].attack = csg_gear[slot].defend = 0;
    if ((id = ((const BYTE *)ADDR_PARTY)[slot]) == 0xff)
        return;
    save = (const BYTE *)ADDR_SAVE_RECORDS + ((const int *)ADDR_SAVE_RECORD_INDEX)[id] * SAVE_RECORD_SIZE;
    csg_gear[slot].attack = (DWORD)csg_item[lb_worn_number(0, save[at[0]])] << 16;
    csg_gear[slot].defend = (DWORD)(csg_item[lb_worn_number(1, save[at[1]])] | csg_item[lb_worn_number(2, save[at[2]])]) << 16;
    if (*(const BYTE *)ST_AT_TWO_ACCESSORIES == 0x6b)       /* Gameplay Tweaks' second accessory is counted */
        csg_gear[slot].defend |= (DWORD)csg_item[lb_worn_number(2, save[ST_SECOND_ACCESSORY])] << 16;
    csg_member[id] = csg_gear[slot];
}

/* support_link_hook, after the game's 005cba3f: what 005cbd75 does with the partner's three bytes. */
static void csg_link(DWORD support, DWORD partner, DWORD armour)
{
    BYTE sid = (BYTE)support, pid = (BYTE)partner;
    int slot = command_rebuild_slot();

    if (!csg_on || *(const BYTE *)ADDR_DESCRIBE_MODE || slot < 0 || sid == 0xff || pid == 0xff || materia_base[sid * MATERIA_RECORD_SIZE + MATERIA_ATTRIBUTES] != CSG_ADDED_EFFECT)
        return;
    *((BYTE)armour ? &csg_gear[slot].defend : &csg_gear[slot].attack) |= (DWORD)csg_materia[pid] << 16;
    csg_member[((const BYTE *)ADDR_PARTY)[slot]] = csg_gear[slot];
}

/* ---- In battle ---- */

/* weapon_setup_hook's last step for the action: does it carry the actor's statuses? Not where the game has taken his own off (7777 HP), nor
   where a `physical` command has a status line, which stands in place of the weapon's. */
static void csg_weapon_note(void)
{
    const int *a = current_action();
    const struct new_command *c = command_of(new_commands, a[ACT_COMMAND]);
    int actor = a[ACT_ACTOR];

    csg_weapon.bits = 0;
    if (!csg_on || !csg_weapons || actor < 0 || actor > 2 || (c && c->key_line[COMMAND_KEY_STATUS]) ||
        (*(const short *)(ADDR_SEVENS_RULE + (DWORD)actor * 0x44) == 0x1e61 && !hpb_not_sevens(actor)))
        return;
    csg_weapon.bits = csg_gear[actor].attack;
    csg_weapon.actor = actor;
    csg_weapon.command = a[ACT_COMMAND];
}

static void csg_before_hit(void)
{
    csg_roll = -1;
    csg_no_status = csg_absorbed = 0;
}

/* Before 005db593 wipes them. 005db3e4 has turned an absorbed death into 80 and changed the places of [8e] and [8f]. */
static void csg_element_note(const int *a)
{
    csg_no_status = (a[0x8c] & 0x20) || (a[0x8a] & CS_PETRIFY);
    csg_absorbed = (a[0x8c] & 0x40) || ((a[0x8c] & 0x80) && (a[0x20] & CS_DEATH) && !(a[0x8e] & CS_DEATH));
}

/* cs_after_hit: does the weapon put `bit` on (1), take it off (-1: its element is absorbed), or neither? One roll a hit for all of them. */
static int csg_does(int *a, DWORD bit)
{
    if (!(csg_weapon.bits & bit) || a[ACT_ACTOR] != csg_weapon.actor || a[ACT_COMMAND] != csg_weapon.command || csg_no_status)
        return 0;
    if (csg_roll < 0) {
        if (a[0x20] | a[0x21] | a[0x22]) {
            csg_roll = a[0x91] != 0;
        } else {
            a[0x20] = CSG_LENT;
            csg_roll = ((int (__cdecl *)(void))CSG_FN_ROLL)() != 0;
            a[0x20] = 0;
        }
    }
    return !csg_roll ? 0 : csg_absorbed ? -1 : 1;
}

static BOOL csg_keeps(int target, DWORD bit)
{
    return csg_on && target >= 0 && target < 3 && (csg_gear[target].defend & bit) != 0;
}

static void csg_words(char *out, DWORD bits)        /* CS_MOST names of CS_NAME_MOST letters */
{
    int i;

    out[0] = 0;
    for (i = 0; i < cs_count; i++)
        if (custom_statuses[i].bit & bits) {
            if (out[0])
                lstrcatA(out, " ");
            lstrcatA(out, custom_statuses[i].name);
        }
    if (!out[0])
        lstrcpyA(out, "none");
}

/* cs_new_battle: one line for each member who has any. */
static void csg_battle_line(void)
{
    char attack[CS_MOST * (CS_NAME_MOST + 1) + 8], defend[CS_MOST * (CS_NAME_MOST + 1) + 8];
    int slot;

    csg_weapon.bits = 0;
    for (slot = 0; csg_on && slot < 3; slot++)
        if (((csg_gear[slot].attack | csg_gear[slot].defend) & cs_all) && ((const BYTE *)ADDR_PARTY)[slot] != 0xff) {
            csg_words(attack, csg_gear[slot].attack);
            csg_words(defend, csg_gear[slot].defend);
            log_line("custom status: slot %d (character %d): his weapon's hits carry: %s; he is kept from: %s", slot, ((const BYTE *)ADDR_PARTY)[slot], attack, defend);
        }
}

/* ---- The Effect page ---- */
static const BYTE csg_code_large[293] = {       /* 7040c9 to 7041ee */
    0x8b, 0x4d, 0x08, 0x83, 0xc1, 0x3a, 0x89, 0x4d, 0xfc, 0xc7, 0x45, 0xf4, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x55, 0xf4, 0x89, 0x55, 0xf8, 0xeb, 0x09, 0x8b, 0x45, 0xf4, 0x83,
    0xc0, 0x01, 0x89, 0x45, 0xf4, 0x83, 0x7d, 0xf4, 0x1b, 0x0f, 0x8d, 0xfa, 0x00, 0x00, 0x00, 0x83, 0x7d, 0xf4, 0x13, 0x75, 0x02, 0xeb, 0xe5, 0xba, 0x01, 0x00, 0x00, 0x00,
    0x8b, 0x4d, 0xf4, 0xd3, 0xe2, 0x89, 0x55, 0xe4, 0x8b, 0x45, 0xe8, 0x89, 0x45, 0xd8, 0x83, 0x7d, 0xd8, 0x00, 0x74, 0x08, 0x83, 0x7d, 0xd8, 0x01, 0x74, 0x1c, 0xeb, 0x31,
    0x8b, 0x0d, 0x78, 0xa4, 0xdc, 0x00, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x91, 0xdc, 0xa4, 0xdb, 0x00, 0x23, 0x55, 0xe4, 0x89, 0x55, 0xec, 0xeb, 0x17, 0xa1, 0x78,
    0xa4, 0xdc, 0x00, 0x69, 0xc0, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x88, 0xe0, 0xa4, 0xdb, 0x00, 0x23, 0x4d, 0xe4, 0x89, 0x4d, 0xec, 0x8b, 0x55, 0xf4, 0x6b, 0xd2, 0x14, 0x81,
    0xc2, 0xa0, 0x05, 0x92, 0x00, 0x52, 0xe8, 0x42, 0x13, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf0, 0x8b, 0x45, 0xf0, 0x03, 0x45, 0xfc, 0x3d, 0x47, 0x02, 0x00, 0x00,
    0x7e, 0x12, 0x8b, 0x4d, 0xf8, 0x83, 0xc1, 0x01, 0x89, 0x4d, 0xf8, 0x8b, 0x55, 0x08, 0x83, 0xc2, 0x3a, 0x89, 0x55, 0xfc, 0x68, 0xcd, 0xcc, 0xcc, 0x3d, 0x8b, 0x45, 0xec,
    0xf7, 0xd8, 0x1b, 0xc0, 0x83, 0xe0, 0x07, 0x50, 0x8b, 0x4d, 0xf4, 0x6b, 0xc9, 0x14, 0x81, 0xc1, 0xa0, 0x05, 0x92, 0x00, 0x51, 0x8b, 0x55, 0xe8, 0x69, 0xd2, 0x9a, 0x00,
    0x00, 0x00, 0x8b, 0x45, 0x0c, 0x03, 0xc2, 0x8b, 0x4d, 0xf8, 0x6b, 0xc9, 0x1e, 0x03, 0xc1, 0x50, 0x8b, 0x55, 0xfc, 0x52, 0xe8, 0x41, 0x19, 0xff, 0xff, 0x83, 0xc4, 0x14,
    0x8b, 0x45, 0xf4, 0x6b, 0xc0, 0x14, 0x05, 0xa0, 0x05, 0x92, 0x00, 0x50, 0xe8, 0xcc, 0x12, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf0, 0x8b, 0x4d, 0xf0, 0x8b, 0x55,
    0xfc, 0x8d, 0x44, 0x0a, 0x0a, 0x89, 0x45, 0xfc, 0xe9, 0xf3, 0xfe, 0xff, 0xff,
};
static const BYTE csg_code_small[290] = {       /* 7044d7 to 7045f9 */
    0x8b, 0x4d, 0x08, 0x83, 0xc1, 0x1d, 0x89, 0x4d, 0xfc, 0xc7, 0x45, 0xf4, 0x00, 0x00, 0x00, 0x00, 0x8b, 0x55, 0xf4, 0x89, 0x55, 0xf8, 0xeb, 0x09, 0x8b, 0x45, 0xf4, 0x83,
    0xc0, 0x01, 0x89, 0x45, 0xf4, 0x83, 0x7d, 0xf4, 0x1b, 0x0f, 0x8d, 0xf7, 0x00, 0x00, 0x00, 0x83, 0x7d, 0xf4, 0x13, 0x75, 0x02, 0xeb, 0xe5, 0xba, 0x01, 0x00, 0x00, 0x00,
    0x8b, 0x4d, 0xf4, 0xd3, 0xe2, 0x89, 0x55, 0xe4, 0x8b, 0x45, 0xe8, 0x89, 0x45, 0xd8, 0x83, 0x7d, 0xd8, 0x00, 0x74, 0x08, 0x83, 0x7d, 0xd8, 0x01, 0x74, 0x1c, 0xeb, 0x31,
    0x8b, 0x0d, 0x78, 0xa4, 0xdc, 0x00, 0x69, 0xc9, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x91, 0xdc, 0xa4, 0xdb, 0x00, 0x23, 0x55, 0xe4, 0x89, 0x55, 0xec, 0xeb, 0x17, 0xa1, 0x78,
    0xa4, 0xdc, 0x00, 0x69, 0xc0, 0x40, 0x04, 0x00, 0x00, 0x8b, 0x88, 0xe0, 0xa4, 0xdb, 0x00, 0x23, 0x4d, 0xe4, 0x89, 0x4d, 0xec, 0x8b, 0x55, 0xf4, 0x6b, 0xd2, 0x14, 0x81,
    0xc2, 0xa0, 0x05, 0x92, 0x00, 0x52, 0xe8, 0xef, 0x5f, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf0, 0x8b, 0x45, 0xf0, 0x03, 0x45, 0xfc, 0x3d, 0x24, 0x01, 0x00, 0x00,
    0x7e, 0x12, 0x8b, 0x4d, 0xf8, 0x83, 0xc1, 0x01, 0x89, 0x4d, 0xf8, 0x8b, 0x55, 0x08, 0x83, 0xc2, 0x1d, 0x89, 0x55, 0xfc, 0x68, 0xcd, 0xcc, 0xcc, 0x3d, 0x8b, 0x45, 0xec,
    0xf7, 0xd8, 0x1b, 0xc0, 0x83, 0xe0, 0x07, 0x50, 0x8b, 0x4d, 0xf4, 0x6b, 0xc9, 0x14, 0x81, 0xc1, 0xa0, 0x05, 0x92, 0x00, 0x51, 0x8b, 0x55, 0xe8, 0x6b, 0xd2, 0x4d, 0x8b,
    0x45, 0x0c, 0x03, 0xc2, 0x8b, 0x4d, 0xf8, 0x6b, 0xc9, 0x0f, 0x03, 0xc1, 0x50, 0x8b, 0x55, 0xfc, 0x52, 0xe8, 0x62, 0x65, 0xff, 0xff, 0x83, 0xc4, 0x14, 0x8b, 0x45, 0xf4,
    0x6b, 0xc0, 0x14, 0x05, 0xa0, 0x05, 0x92, 0x00, 0x50, 0xe8, 0x7c, 0x5f, 0xff, 0xff, 0x83, 0xc4, 0x04, 0x89, 0x45, 0xf0, 0x8b, 0x4d, 0xf0, 0x8b, 0x55, 0xfc, 0x8d, 0x44,
    0x0a, 0x05, 0x89, 0x45, 0xfc, 0xe9, 0xf6, 0xfe, 0xff, 0xff,
};

struct csg_form {
    DWORD site, width;                  /* the draw call; the routine that measures a name */
    DWORD code; const BYTE *want; int size;     /* the loop, and what it looks like but for the values and the draw call */
    DWORD left_first, left, wrap, gap, row, group;      /* where the values are */
    int group_wide, least;              /* the group's is a dword; the least height of a row */
};
static const struct csg_form csg_forms[2] = {
    { CSG_SITE_NAME, CSG_FN_WIDTH, 0x007040c9u, csg_code_large, sizeof csg_code_large, 0x007040ceu, 0x00704181u, 0x0070416du, 0x007041e5u, 0x007041b5u, 0x007041a7u, 1, 22 },
    { CSG_SITE_NAME_SMALL, CSG_FN_WIDTH_SMALL, 0x007044d7u, csg_code_small, sizeof csg_code_small, 0x007044dcu, 0x0070458fu, 0x0070457bu, 0x007045f0u, 0x007045c0u, 0x007045b5u, 0, 11 },
};
static DWORD csg_name_next[2];          /* where the two draws went before */
static struct { int row, height; } csg_rows;            /* the group being drawn: the height of a row in the code, and the one it is drawn with */

static int csg_width(const struct csg_form *f, const BYTE *text)
{
    return ((int (__cdecl *)(const BYTE *))f->width)(text);
}

/* The place of the next name, as the page finds it. Its x, and *row. */
static int csg_place(int width, int left, int wrap, int gap, int *x, int *row)
{
    int at;

    if (width + *x > wrap)
        ++*row, *x = left;
    at = *x;
    *x += width + gap;
    return at;
}

/* Ours, from x in `row` on. y < 0: only the last row is wanted. most: rows from this one on are not drawn; the active ones first then. */
static int csg_names(const struct csg_form *f, int form, int left, int x, int row, DWORD on, int most, int y, DWORD depth)
{
    int wrap = *(const int *)f->wrap, gap = *(const BYTE *)f->gap, i, pass, width, at, last = row, lost = 0;
    static LONG said;

    for (pass = 0; pass < (most ? 2 : 1); pass++)
        for (i = 0; i < cs_count; i++) {
            const struct custom_status *s = &custom_statuses[i];
            int x_then = x, row_then = row;

            if (s->label[0] == 0xff || (most && pass != !(s->bit & on)))
                continue;
            width = csg_width(f, s->label);
            at = csg_place(width, left, wrap, gap, &x, &row);
            if (at + width > wrap || (most && row >= most)) {
                x = x_then, row = row_then;
                lost++;
                continue;
            }
            last = row;
            if (y >= 0)
                ((void (__cdecl *)(int, int, const BYTE *, int, DWORD))csg_name_next[form])(at, y + row * csg_rows.height, s->label, (s->bit & on) ? 7 : 0, depth);
        }
    if (lost && y >= 0 && !InterlockedExchange(&said, 1))
        log_line("custom status: the Effect page of the Status screen has no room for %d of the names: those that are not active are left out first (said once)", lost);
    return last + 1;
}

static DWORD csg_page_bits(int group)
{
    BYTE id = CSG_PAGE_SLOT > 2 ? 0xff : ((const BYTE *)ADDR_PARTY)[CSG_PAGE_SLOT];

    return id == 0xff ? 0 : group ? csg_member[id].defend : csg_member[id].attack;
}

/* Before the group's first name: how high its rows are. As in the code while everything fits. */
static int csg_group_rows(const struct csg_form *f, int form, int left, DWORD on)
{
    int wrap = *(const int *)f->wrap, gap = *(const BYTE *)f->gap, room = f->group_wide ? *(const int *)f->group : *(const BYTE *)f->group;
    int x = left, row = 0, i, rows;

    csg_rows.row = csg_rows.height = *(const BYTE *)f->row;
    for (i = 0; i < CSG_GAME_NAMES; i++)
        if (i != 0x13)
            csg_place(csg_width(f, (const BYTE *)(0x009205a0u + (DWORD)i * CSG_GAME_NAME_ROOM)), left, wrap, gap, &x, &row);
    rows = csg_names(f, form, left, x, row, on, 0, -1, 0);
    if (rows == row + 1 || rows * csg_rows.row <= room)
        return 0;                       /* no row more than the game's, or room for it */
    csg_rows.height = room / rows;
    if (csg_rows.height >= f->least)
        return 0;
    csg_rows.height = f->least < csg_rows.row ? f->least : csg_rows.row;
    return room / csg_rows.height > row + 1 ? room / csg_rows.height : row + 1;
}

/* The frame: [8] x of the page, [0c] y of its first row, [-8] the row, [-0c] which name, [-18] the group. */
static void csg_name(int form, int x, int y, const BYTE *name, int colour, DWORD depth)
{
    static int most;
    const struct csg_form *f = &csg_forms[form];
    const int *frame = (const int *)csg_game_ebp;
    int row = frame[-2], which = frame[-3], group = frame[-6], left, wrap, gap;
    BOOL ours = cs_live && csg_on && csg_page && cs_named(cs_all, 0) >= 0 && (group == 0 || group == 1);

    if (ours) {
        left = frame[2] + *(const BYTE *)f->left;
        if (which == 0)
            most = csg_group_rows(f, form, left, csg_page_bits(group));
        y -= row * (csg_rows.row - csg_rows.height);
    }
    ((void (__cdecl *)(int, int, const BYTE *, int, DWORD))csg_name_next[form])(x, y, name, colour, depth);
    if (!ours || which != CSG_GAME_NAMES - 1)
        return;
    wrap = *(const int *)f->wrap, gap = *(const BYTE *)f->gap;
    (void)wrap;
    csg_names(f, form, left, x + csg_width(f, name) + gap, row, csg_page_bits(group), most, y - row * csg_rows.height, depth);
}

void __cdecl csg_name_draw(int x, int y, const BYTE *name, int colour, DWORD depth)
{
    csg_name(0, x, y, name, colour, depth);
}

void __cdecl csg_name_draw_small(int x, int y, const BYTE *name, int colour, DWORD depth)
{
    csg_name(1, x, y, name, colour, depth);
}

__attribute__((naked)) void csg_name_hook(void)
{
    __asm__("movl %ebp, _csg_game_ebp\n"
            "jmp _csg_name_draw\n");
}

__attribute__((naked)) void csg_name_hook_small(void)
{
    __asm__("movl %ebp, _csg_game_ebp\n"
            "jmp _csg_name_draw_small\n");
}

/* What stands in the loop is the game's, but for the values another mod may change and the draw call, which is chained. 0: as it should be. */
static DWORD csg_unlike(const struct csg_form *f)
{
    int i, left = *(const BYTE *)f->left, wrap = *(const int *)f->wrap, row = *(const BYTE *)f->row, group = f->group_wide ? *(const int *)f->group : *(const BYTE *)f->group;

    for (i = 0; i < f->size; i++) {
        DWORD at = f->code + (DWORD)i;

        if (at == f->left_first || at == f->left || (at >= f->wrap && at < f->wrap + 4) || at == f->gap || at == f->row ||
            (at >= f->group && at < f->group + (f->group_wide ? 4u : 1u)) || (at > f->site && at < f->site + 5))
            continue;
        if (*(const BYTE *)at != f->want[i])
            return at;
    }
    if (*(const BYTE *)f->left_first != left || left > 0x7f)
        return f->left;
    if (wrap < 100 || wrap > 640)
        return f->wrap;
    if (*(const BYTE *)f->gap > 40)
        return f->gap;
    if (row < 6 || row > 40)
        return f->row;
    return group < 40 || group > 240 ? f->group : 0;
}

static void csg_page_install(void)
{
    static LONG done;
    DWORD unlike;

    if (cs_named(cs_all, 0) < 0 || InterlockedExchange(&done, 1))
        return;
    if ((unlike = csg_unlike(&csg_forms[0])) != 0 || (unlike = csg_unlike(&csg_forms[1])) != 0) {
        log_line("custom status: no names on the Effect page of the Status screen (the code at %08lx is not the expected one); the rest works", unlike);
        omc_say_owner(unlike, "custom status");
        return;
    }
    if (patch_call_chained(CSG_SITE_NAME, 0x006f5b03u, csg_name_hook, &csg_name_next[0]) && patch_call_chained(CSG_SITE_NAME_SMALL, 0x006fab2fu, csg_name_hook_small, &csg_name_next[1]))
        csg_page = 1;                   /* one alone only passes on */
    log_line("custom status: names on the Effect page of the Status screen: %s", csg_page ? "on" : "NOT on (see the line above); the rest works");
}

/* ---- The places ---- */

/* cs_install, with custom_status.inc on: at start-up behind everything, and at "Re-init .ini files". */
static void csg_install(void)
{
    static LONG refused[3];
    int n, i, first_piece = 0, first_materia = 0, pieces = 0, materia = 0, weapon = 0;
    char words[CS_MOST * (CS_NAME_MOST + 1) + 8];

    for (n = NEW_MATERIA_FIRST; n < 255; n++)
        if (!csg_materia_own[n] && csg_materia_from[n] < NEW_MATERIA_FIRST)
            csg_materia[n] = csg_materia[csg_materia_from[n]];
    if (!csg_on && !command_call_goes_to(SITE_REBUILD_START, rebuild_start_hook)) {
        if (!InterlockedExchange(&refused[0], 1))
            log_line("custom status: the call at %08x is not this DLL's: gear and materia give none, and the Status screen does not name them; the rest works", SITE_REBUILD_START);
        return;
    }
    csg_on = 1;
    csg_page_install();
    for (n = 0; n < LB_ITEMS; n++)
        if (csg_item[n]) {
            first_piece = pieces++ ? first_piece : n;
            weapon |= (n >= 128 && n <= 255) || (n >= 320 && n <= 383) || (n >= 10000 && n <= 15999);
        }
    for (n = 0; n < 255; n++)
        if (csg_materia[n])
            first_materia = materia++ ? first_materia : n;
    if (!pieces && !materia)
        return;
    if (materia && !csg_links) {
        csg_links = support_link_install();
        if (!csg_links && !InterlockedExchange(&refused[1], 1)) {
            log_line("custom status: the calls at %08x and %08x are not the game's: a custom status on a materia does nothing; on gear it works", SITE_SUPPORT_PAIR_A, SITE_SUPPORT_PAIR_B);
            omc_say_owner(SITE_SUPPORT_PAIR_A, "custom status");
        }
    }
    if ((weapon || materia) && !csg_weapons) {
        csg_weapons = weapon_setup_install();
        if (!csg_weapons && !InterlockedExchange(&refused[2], 1))
            log_line("custom status: the table entry %08x is not the game's: no weapon hit brings a custom status; protection works", ADDR_WEAPON_SETUP_ENTRY);
    }
    for (i = 0; i < 2; i++)
        if (i ? materia : pieces) {
            csg_words(words, (DWORD)(i ? csg_materia[first_materia] : csg_item[first_piece]) << 16);
            log_line(i ? "custom status: %d materia have one for Added Effect; the first is materia %d (%s)" : "custom status: %d piece(s) of gear have one; the first is item %d (%s)",
                     i ? materia : pieces, i ? first_materia : first_piece, words);
        }
}
/* ==== CUSTOM STATUS ON GEAR: END ==== */
