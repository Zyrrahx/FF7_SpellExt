/* battle_list_page.inc - (the game's battles) the battle page's lists of the game's own battles (battle_list.inc has them). Included in
   BATTLE PAGE. [MENU] changes the list: the SpellExt battles (battle_view_*, as they were), the game's by number, the game's by enemy.
   Each list has its own cursor and its own last battle (Again, Next, Previous). A row is one battle; by enemy, one enemy of a battle.
   Up and down a row, the page buttons eleven (100 after [SWITCH]), left and right the last / next row whose first enemy is another. */
#define BL_BUTTON_LIST          0x10u        /* [MENU] */
static int bl_view;                         /* 0 the SpellExt battles, 1 the game's by number, 2 by enemy */
static int bl_rows[3], bl_tops[3];
static LONG bl_last[3] = { -1, -1, -1 };

static int bl_count(void)
{
    return !bl_read ? 0 : bl_view == 2 ? bl->by_enemies : bl->by_numbers;
}

/* menu_battles: which list the page opens with. */
static void battle_list_page_opens(void)
{
    int i;

    if (!battle_list_on()) {
        bl_view = 0;
        return;
    }
    if (!test_battle_hook) {            /* (neither enemies = on nor a test_battle line put it in) the hand-over: the same call, checked the same way */
        test_battle_hook = patch_call(SITE_BATTLE_NUMBER_SET, FN_SOUND_OPERATION, battle_number_hook) ? 1 : -1;
        log_line("battle menu: the hand-over at %08lx is %s", (DWORD)SITE_BATTLE_NUMBER_SET, test_battle_hook > 0 ? "hooked now, for the page" : "NOT hooked: no battle can be started from the page");
    }
    battle_list_opened();
    for (i = 0; enemies_live && i <= EN_SCENE_LAST - EN_SCENE_FIRST; i++)
        if (enemies_scene_of[i][0])
            return;
    if (!bl_view)
        bl_view = 1;                    /* no SpellExt battle to show */
}

/* [MENU]. */
static BOOL battle_list_turned(void)
{
    if (!battle_list_on() || !((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(BL_BUTTON_LIST))
        return FALSE;
    bl_view = (bl_view + 1) % 3;
    battle_view_note[0] = 0;
    ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
    return TRUE;
}

static const char *battle_list_title(void)
{
    return bl_view == 2 ? "SpellExt  -  the game's battles, by enemy" : bl_view ? "SpellExt  -  the game's battles" : "SpellExt  -  SpellExt battles";
}

/* The battle a row stands for, or -1; *first: the name its enemies begin with. */
static LONG bl_row_battle(int row, int *first)
{
    int k = row - BM_SPECIAL_ROWS;

    *first = -1;
    if (row == 0)
        return bl_last[bl_view];
    if (row < BM_SPECIAL_ROWS)
        return bl_neighbour(bl, (int)bl_last[bl_view], row == 1 ? 1 : -1);
    if (k >= bl_count())
        return -1;
    if (bl_view == 2) {
        *first = bl->by_enemy[k].name;
        return bl->by_enemy[k].battle;
    }
    return bl->by_number[k];
}

static void draw_battle_list(void)
{
    static const char *const labels[BM_SPECIAL_ROWS] = { "Again", "Next", "Previous" };
    static const int column[5] = { 0x30, 0x6c, 0x1cc, 0x20c, 0x238 };
    static const char *const heading[5] = { "Battle", "Enemies", "Kind", "Stage", "Note" };
    char enemies[3 * (BL_NAME_MAX + 6) + 2], cut[42], words[160];
    int row, k, y, first, at, top = 0x33 + 0x0c + BM_SPECIAL_ROWS * VIEW_ROW_PITCH + 4;
    BOOL ready = battle_list_ready();
    LONG battle;

    bm_cursor_move(&bl_rows[bl_view], &bl_tops[bl_view], bl_count(), 0);
    at = bl_rows[bl_view];
    for (row = 0; row < BM_SPECIAL_ROWS; row++) {
        y = 0x33 + 0x0c + row * VIEW_ROW_PITCH;
        screen_line(0x30, y, 5, "%s", labels[row]);
        battle = ready ? bl_row_battle(row, &first) : -1;
        if (battle < 0) {
            screen_line(0x90, y, 0, "%s", row ? "no battle" : "none yet");
            continue;
        }
        bl_enemies(bl, (int)battle, -1, enemies);
        lstrcpynA(cut, enemies, 35);
        screen_line(0x90, y, bl->battle[battle].state == BL_GOOD ? 7 : 0, "battle %d   %s", (int)battle, cut);
    }
    for (k = 0; k < 5; k++)
        menu_text_ascii(column[k], top, heading[k], 5);
    if (battle_view_note[0]) {
        battle_view_note_draw(top + 0x1a);
        lstrcpyA(spell_view_line, "Refused (the reason is above, and in the log)   Cancel: back");
    } else if (!ready) {
        screen_line(0x30, top + 0x1a, 0, "The game's scene.bin could not be read (see FF7_SpellExt.log)");
        lstrcpyA(spell_view_line, "[MENU]: another list   Cancel: back");
    } else {
        for (row = 0; row < BM_LIST_ROWS && bl_tops[bl_view] + row < bl_count(); row++) {
            const struct bl_battle *b;
            int colour;

            y = top + 0x1a + row * VIEW_ROW_PITCH;
            battle = bl_row_battle(BM_SPECIAL_ROWS + bl_tops[bl_view] + row, &first);
            b = &bl->battle[battle];
            colour = b->state == BL_GOOD ? 7 : 0;
            bl_enemies(bl, (int)battle, first, enemies);
            lstrcpynA(cut, enemies, 35);
            screen_line(column[0], y, colour, "%d", (int)battle);
            screen_line(column[1], y, colour, "%s", cut);
            screen_line(column[2], y, colour, "%s", b->why == BL_WHY_SCENE ? "-" : bl_kind_word(b->kind));
            if (b->stage <= BL_STAGE_LAST)
                screen_line(column[3], y, colour, "%d", b->stage);
            else
                screen_line(column[3], y, 0, "-");
            if (*bl_mark_word(b))
                screen_line(column[4], y, colour, "%s", bl_mark_word(b));
        }
        words[0] = 0;
        battle = bl_row_battle(at, &first);
        if (battle >= 0 && bl->battle[battle].state == BL_BROKEN) {
            lstrcpyA(words, "Broken: ");
            bl_why_text(&bl->battle[battle], words + 8);
        } else if (battle >= 0) {
            bl_marks_text(&bl->battle[battle], words);
        }
        if (words[0])
            lstrcpynA(spell_view_line, words, sizeof spell_view_line);
        else
            wsprintfA(spell_view_line, "OK: fight   Left/Right: other enemy   [SWITCH]: page %d   (%d rows)", battle_view_jump ? BM_JUMP : BM_LIST_ROWS, bl_count());
    }
    y = at < BM_SPECIAL_ROWS ? 0x33 + 0x0c + at * VIEW_ROW_PITCH : top + 0x1a + (at - BM_SPECIAL_ROWS - bl_tops[bl_view]) * VIEW_ROW_PITCH;
    menu_text_quarters = 4;
    ((void (__cdecl *)(int, int, DWORD))FN_DRAW_CURSOR)(0x04, y + 2, DEPTH_CURSOR);
}

/* The cursor onto the row of `battle` (and enemy `first`) after the lists were made again; its place in the window as it was. */
static void bl_cursor_to(LONG battle, int first)
{
    int k;

    if (bl_rows[bl_view] >= BM_SPECIAL_ROWS)
        for (k = 0; k < bl_count(); k++)
            if (bl_view == 2 ? bl->by_enemy[k].battle == battle && (bl->by_enemy[k].name == first || first < 0) : bl->by_number[k] == battle) {
                bl_rows[bl_view] = BM_SPECIAL_ROWS + k;
                break;
            }
    bm_cursor_move(&bl_rows[bl_view], &bl_tops[bl_view], bl_count(), 0);
}

/* OK: the refusals of the page, the scene looked at once more, then the start; the menu closes. */
static void battle_list_fight(void)
{
    struct bm_where where;
    int refusal, first;
    LONG battle = battle_list_ready() ? bl_row_battle(bl_rows[bl_view], &first) : -1;

    if (battle < 0) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(3);
        lstrcpyA(battle_view_note, !bl_read ? "The game's scene.bin could not be read (see FF7_SpellExt.log)" : bl_rows[bl_view] ? "No battle to fight" : "Nothing has been fought from this list yet");
        return;
    }
    battle_menu_where(&where);
    where.enemies = 1;                  /* (a battle of the game's asks for no DLL scene) */
    refusal = bm_refusal(&where);
    if (refusal != BM_GO) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(3);
        wsprintfA(battle_view_note, "Battle %ld: refused: %s", battle, bm_refusal_text[refusal]);
        log_line("battle menu: battle %ld (the game's) REFUSED: %s (mode %d, menu after a battle %d, request %d with %d, SPECIAL %d, random battles %s here, hand-over %s)",
                 battle, bm_refusal_text[refusal], where.mode, where.after_battle, where.request, where.argument, where.special,
                 where.locked ? "off" : "on", where.hand_over ? "hooked" : "not hooked");
        return;
    }
    if (bl_again((int)battle))
        bl_cursor_to(battle, first);
    if (bl->battle[battle].state != BL_GOOD) {
        char why[80];

        lstrcpyA(why, "no enemy stands in it");
        if (bl->battle[battle].state == BL_BROKEN)
            bl_why_text(&bl->battle[battle], why);
        ((void (__cdecl *)(int))FN_MENU_SOUND)(3);
        wsprintfA(battle_view_note, "Battle %ld: refused: %s", battle, why);
        log_line("battle menu: battle %ld (the game's scene %ld, formation %ld) REFUSED: %s", battle, battle >> 2, battle & 3, why);
        return;
    }
    ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
    battle_view_note[0] = 0;
    bl_last[bl_view] = battle;
    battle_menu_start(battle, where.locked);
    *(DWORD *)ADDR_MENU_FINISHED = 1;       /* (as battle_view_fight) */
}

static void battle_list_input(void)
{
    int *row = &bl_rows[bl_view], *top = &bl_tops[bl_view], before, count, step = battle_view_jump ? BM_JUMP : BM_LIST_ROWS, k, turn;

    battle_list_ready();
    before = *row;
    count = bl_count();
    k = *row - BM_SPECIAL_ROWS;
    if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x1000, 1))
        bm_cursor_move(row, top, count, -1);
    else if (((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x4000, 2))
        bm_cursor_move(row, top, count, 1);
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(4))
        bm_cursor_move(row, top, count, -step);
    else if (((int (__cdecl *)(int))FN_BUTTON_ONCE)(8))
        bm_cursor_move(row, top, count, step);
    else if (k >= 0 && k < count && (turn = ((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x8000, 8) ? -1
                                          : ((int (__cdecl *)(int, int))FN_BUTTON_REPEAT)(0x2000, 4) ? 1 : 0) != 0)
        bm_cursor_move(row, top, count, bl_other_enemy(bl, bl_view == 2, k, turn) - k);
    if (*row != before) {
        battle_view_note[0] = 0;
        ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
        return;
    }
    if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x80)) {
        battle_view_jump = !battle_view_jump;
        ((void (__cdecl *)(int))FN_MENU_SOUND)(1);
    } else if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x20)) {
        battle_list_fight();
    } else if (((unsigned (__cdecl *)(unsigned))FN_BUTTON_PRESSED)(0x40)) {
        ((void (__cdecl *)(int))FN_MENU_SOUND)(4);
        battle_view_note[0] = 0;
        menu_view = 0;
    }
}
