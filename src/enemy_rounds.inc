/* enemy_rounds.inc - (enemy rounds) `hits_on_every_target = yes` in an [attack NAME] of an enemy.ini, beside `hits = N`: each of the N hits
   at EVERY target, where the game picks one of them at random for each hit. The pick, the room and the lines are hit_rounds.inc's (the
   same key for spells); here is only which enemy's attack has it, and the pick's call (005d9dc8) hooked at the first battle that needs it.
   A scene attack of an enemy goes through the game's hit loop 005d9940 as command type 0x20; action[2] is the enemy's place among the
   battle's types (enemies_attack_note). Kernel attacks (below 0x100) keep the kernel's record: they have neither key.
   An effect script shows a round with its line `hit round`. */
#define ENEMY_ROUNDS_TYPE       0x20         /* action[10] of a scene attack */
#define ENEMY_ROUNDS_LINES      40

static BOOL enemy_rounds_refused;       /* the call is not the game's: said once, off for this run */
static LONG enemy_rounds_said;

/* Whether attack `id` of the battle's type `slot` has the key: by the first of its [attack] sections with that ID, as en_extras_find. */
static BOOL en_hits_every(const struct en_result *r, int slot, int id)
{
    int i;

    if (slot < 0 || slot >= EN_TYPES_MOST || slot >= r->enemies || !r->hits_every[slot])
        return FALSE;
    for (i = 0; i < r->fx_count[slot] && i < 16; i++)
        if (r->fx[slot][i].id == id)
            return r->hits_every[slot] >> i & 1;
    for (i = 0; i < r->more_count[slot] && i < EN_ACTIONS_BESIDE; i++)
        if (r->more[slot][i].id == id)
            return r->hits_every[slot] >> (16 + i) & 1;
    return FALSE;
}

static BOOL enemy_rounds_has(const int *action)
{
    return action[ACT_COMMAND_TYPE] == ENEMY_ROUNDS_TYPE && action[ACT_ACTOR] >= 4 && enemies_live && enemies_battle_assigned &&
           enemies_staged_ok && en_hits_every(&enemies_staged, action[2], action[ACT_ATTACK_ID]);
}

/* enemies_overwrite: a DLL scene's battle begins. Nothing unless an attack of its enemies has the key. */
static void enemy_rounds_battle(void)
{
    const BYTE *site = (const BYTE *)SITE_EVERY_TARGET_PICK;
    static const BYTE after[3] = { 0x83, 0xc4, 0x04 };
    int i, count = 0;

    for (i = 0; i < enemies_staged.enemies && i < EN_TYPES_MOST; i++)
        count += enemies_staged.hits_every[i] != 0;
    if (!count || enemy_rounds_refused)
        return;
    if (!every_target_live) {
        /* push eax / call 005c80b5 / add esp, 4: looked at here, so that other bytes there give one line */
        if (site[-1] != 0x50 || site[0] != 0xe8 || SITE_EVERY_TARGET_PICK + 5 + *(const DWORD *)(site + 1) != FN_RANDOM_TARGET ||
            !bytes_are(SITE_EVERY_TARGET_PICK + 5, after, 3)) {
            enemy_rounds_refused = TRUE;
            log_line("enemies: hits_on_every_target is OFF: the code at %08lx is not the game's: each hit is at one target, as the game picks",
                     SITE_EVERY_TARGET_PICK);
            return;
        }
        every_target_install();
        if (!every_target_live) {
            enemy_rounds_refused = TRUE;
            return;
        }
    }
    if (InterlockedIncrement(&enemy_rounds_said) <= ENEMY_ROUNDS_LINES)
        log_line("enemies: hits_on_every_target: %d of this battle's %d enemy type(s) have attacks with it", count, enemies_staged.enemies);
}
