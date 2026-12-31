/* battle_music.inc - (battle music) the music of a battle from the SpellExt menu, and a DLL scene's own `music = N`. Included after the
   battle menu's block. No byte of the game's code is changed.

   READ FROM CODE. A field's battle starts in main_loop, case 0x17: with 00cc0d84 = 1 and SPECIAL's battle lock 00cbfb6c 0 it plays the
   field's battle music, the dword 00cc0dcc (set by the field's BMUSC, 00613d7e; 0 at a fresh field, 0060bdca), through the call at
   004093e6 when it is not 0, and calls FUN_00408243, whose last call (004082b5) is battle_number_hook. Nothing else reads the dword.
   A field that never sets it (it has no random battles) starts a battle with no music asked for: the field's goes on, and FFNx, which
   looks for bat_N.ogg inside that call (N the word 00cc0d8a), never looks.
   So:
     - a battle of the menu's page: the number is written to 00cc0dcc with the request and put back in battle_number_hook, right after
       the game's call, before the battle begins. Won, lost or fled, the field finds its own value; a request the field never took puts
       it back where the rest of the request is dropped;
     - a DLL scene that a field's script, [battle_map] or test_battle starts is known in battle_number_hook only, after that call: its
       music is played there, in the same frame, through the same call's target (tr_music_check, as a wave's music). 00cc0d8a holds the
       DLL battle's number during it, so that FFNx looks for that battle's bat_N.ogg first. On the world map FFNx does not look then.
   With the lock 00cbfb6c the game starts no battle at all (004093c4 jumps over FUN_00408243 too), and the page refuses. */
#define ADDR_FIELD_BATTLE_MUSIC 0x00cc0dccu  /* dword: the field's battle music (record +0x44); 0 none */
#define BATTLE_MUSIC_NORMAL     7            /* BAT: what the world map plays, and most fields' BMUSC */

static int bm_key_music = -1;               /* battle_menu_music: -1 auto (or not given), 0 field, else the number */
static DWORD bm_music_kept, bm_music_set;   /* 00cc0dcc as the field had it, and what was written */
static WORD bm_music_field;                 /* in which field */
static LONG bm_music_due;                   /* it is still to be put back */
static BOOL tr_music_check(void);           /* (triggers) the call at 004093e6 is as the exe has it, its target in tr_music_fn */
static DWORD tr_music_fn;

/* 0: not this key; 1: read; -1: a mistake. */
static int battle_music_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    DWORD n;

    if (!word_is(start, key_end, "battle_menu_music"))
        return 0;
    bm_key_music = -1;
    if (word_is(value, stop, "auto"))
        return 1;
    if (word_is(value, stop, "field")) {
        bm_key_music = 0;
        return 1;
    }
    if (!parse_number(&value, stop, &n) || value != stop || n < 1 || n > EN_MUSIC_MOST) {
        *fault = "battle_menu_music must be auto, field or a music number 1 to 98: auto is used";
        return -1;
    }
    bm_key_music = (int)n;
    return 1;
}

/* The page's request: the battle's music, `scene` the scene's own (0 none), `key` the key's, `had` the field's; 0: the field's stays. */
static DWORD battle_music_wanted(int scene, int key, DWORD had)
{
    if (scene)
        return (DWORD)scene;
    if (key >= 0)
        return (DWORD)key;
    return had ? 0 : BATTLE_MUSIC_NORMAL;
}

/* From battle_menu_start; enemies_staged is the page's battle, but for a battle of the game's own (below 1024), which has no `music` line. */
static void battle_music_request(LONG battle)
{
    int scene = battle < 1024 ? 0 : enemies_staged.music[battle & 3];
    DWORD had = *(const DWORD *)ADDR_FIELD_BATTLE_MUSIC, want = battle_music_wanted(scene, bm_key_music, had);

    if (!want || want == had)
        return;
    bm_music_kept = had;
    bm_music_set = want;
    bm_music_field = *(const WORD *)ADDR_FIELD_MODULE_ID;
    *(DWORD *)ADDR_FIELD_BATTLE_MUSIC = want;
    InterlockedExchange(&bm_music_due, 1);
    log_line("battle menu: the battle's music (00cc0dcc) %lu -> %lu in field %u until the battle starts: %s", had, want, bm_music_field,
             scene ? "the scene's own" : bm_key_music > 0 ? "battle_menu_music" : "the field has none, the game's normal battle music");
}

/* 00cc0dcc back to the field's own, while it is still what was written, in the same field (a fresh field sets 0 itself, and a script's
   BMUSC may have written it since). TRUE: it held the page's music. */
static BOOL battle_music_back(const char *why)
{
    DWORD now = *(const DWORD *)ADDR_FIELD_BATTLE_MUSIC;

    if (!InterlockedExchange(&bm_music_due, 0))
        return FALSE;
    if (*(const WORD *)ADDR_FIELD_MODULE_ID != bm_music_field || now != bm_music_set) {
        log_line("battle menu: the battle's music (00cc0dcc) left at %lu (%s): the game has written it since", now, why);
        return FALSE;
    }
    *(DWORD *)ADDR_FIELD_BATTLE_MUSIC = bm_music_kept;
    log_line("battle menu: the battle's music (00cc0dcc) back to the field's %lu (%s)", bm_music_kept, why);
    return TRUE;
}

/* From battle_number_hook, for a DLL battle built just now that the page did not start: the scene's own music. */
static void battle_music_scene(LONG battle)
{
    DWORD n = enemies_staged.music[battle & 3];
    WORD *asked = (WORD *)ADDR_FIELD_REQUEST_ARG, was = *asked;

    if (!n)
        return;
    if (*(const WORD *)ADDR_FIELD_MODE == 1 && *(const DWORD *)ADDR_FIELD_BATTLE_MUSIC == n && was == (WORD)battle)
        return;                     /* (the game's call has just asked for the same) */
    if (!tr_music_check())
        return;
    *asked = (WORD)battle;
    ((DWORD (__cdecl *)(DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD))tr_music_fn)(0x14, n, 0, 0, 0, 0, 0, 0, 0);
    *asked = was;
    battle_music_given = TRUE;
    log_line("enemies: battle %ld: the scene's music %lu (the battle-music call, sound_operation 0x14)", battle, n);
}
