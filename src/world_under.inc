/* world_under.inc - ship_under: the land's own airship may fly UNDER a bridge that is a part of the ground.
   The game's walk map has one surface at such a bridge, the deck; the ship's ground look-up (0074cc07, model 3) finds it from any height and the end of 0074db8c lifts
   the ship to it + 200. `ship_under = floor roof enter x1 z1 x2 z2 x3 z3 x4 z4` (world heights and places; four corners in order round the passage, where the ship's
   middle may be) says: under the bridge the ground is `floor`; a ship at or under height `enter`, or already in the passage, goes under, held to `roof` at most; a ship
   near the deck's top or higher goes over, as before; in between the bridge turns it aside, as a wall. Two chained hooks: the call at 00752fc3 (the look-up of the
   five points of a move) and the call of the player's routine (0074df6c; once a frame, it leads a ship down to `roof`, 50 a frame times the frame step). The map files
   are not touched. Included after world_ship.inc; the hooks are in only when the map has the line and its own ship. Nothing in it names a place or a character. */
#define WU_SITE_LOOK            0x00752fc3u
#define WU_FN_LOOK              0x0074cc07u
#define WU_SITE_PLAYER          0x0074df6cu
#define WU_FN_PLAYER            0x0074ea48u
#define WU_ADDR_PLAYER          0x00e3a7d0u
#define WU_ADDR_VIEW            0x00dfc4b4u
#define WU_ADDR_PLAYER_LOW      0x00de6a08u
#define WU_ADDR_FRAME_STEP      0x00dfc480u  /* DWORD: the height keys move the ship by 50 times it */
#define WU_NEAR                 400          /* the deck's top counts from this far under it */
#define WU_WALL_TYPE            12           /* the type of the closed walls the map leaves undrawn */
#ifndef WU_MIDDLE
#define WU_MIDDLE               0
#endif
static DWORD wu_look_next, wu_player_next;
static int wu_look_live, wu_player_live, wu_pull;

static BOOL wu_in(const struct world_own_pass *a, int x, int z)
{
    int i;

    for (i = 0; i < 4; i++) {
        int j = (i + 1) & 3;

        if ((long long)(a->x[j] - a->x[i]) * (z - a->z[i]) - (long long)(a->z[j] - a->z[i]) * (x - a->x[i]) < 0)
            return FALSE;
    }
    return TRUE;
}

/* Beside the passage: the piers a low ship would climb onto the bridge by (REVIEW_2: the walk map's floor in the cleft is wider than the passage). */
static BOOL wu_beside(const struct world_own_pass *a, int x, int z)
{
    int i, lx = a->x[0], hx = lx, lz = a->z[0], hz = lz;

    for (i = 1; i < 4; i++) {
        if (a->x[i] < lx) lx = a->x[i];
        if (a->x[i] > hx) hx = a->x[i];
        if (a->z[i] < lz) lz = a->z[i];
        if (a->z[i] > hz) hz = a->z[i];
    }
    return x > lx - 900 && x < hx + 900 && z > lz - 600 && z < hz + 600;
}

/* "FLOOR ROOF ENTER x1 z1 x2 z2 x3 z3 x4 z4": eleven whole numbers, each may have a minus. */
static const char *world_under_key(struct world_own_config *c, char *value, char *end)
{
    static const char wrong[] = "ship_under is: floor, highest flight under it, highest way in, then four corners (x z) round the passage: eleven whole numbers; the line is not used";
    int n[11], i;
    char *p = value;
    struct world_own_pass *a;

    if (c->under_n >= WO_UNDER_MAX)
        return "ship_under: at most 4 lines; this one is not used";
    for (i = 0; i < 11; i++) {
        DWORD v = 0;
        int minus = 0;

        while (p < end && (*p == ' ' || *p == '\t'))
            p++;
        if (p < end && *p == '-')
            minus = 1, p++;
        if (!parse_number(&p, end, &v) || v > 400000)
            return wrong;
        n[i] = minus ? -(int)v : (int)v;
    }
    while (p < end && (*p == ' ' || *p == '\t'))
        p++;
    if (p != end || n[0] >= n[1] || n[1] > n[2] || n[0] < -20000 || n[2] > 30000)
        return wrong;
    a = &c->under[c->under_n];
    a->floor = n[0], a->roof = n[1], a->enter = n[2];
    for (i = 0; i < 4; i++)
        a->x[i] = n[3 + 2 * i], a->z[i] = n[4 + 2 * i];
    if ((long long)(a->x[1] - a->x[0]) * (a->z[2] - a->z[1]) - (long long)(a->z[1] - a->z[0]) * (a->x[2] - a->x[1]) <= 0)
        return "ship_under: the four corners must go round clockwise (x east, z south); the line is not used";
    c->under_n++;
    return NULL;
}

static BOOL wu_figure(BYTE **p)
{
    *p = *(BYTE **)WU_ADDR_PLAYER;
    return wo_on && wo_ship_on && wo.under_n && *p && (*p)[0x50] == WS_MODEL && *(const DWORD *)WU_ADDR_VIEW == 3 && !*(const DWORD *)WU_ADDR_PLAYER_LOW;
}

/* The game's look-up calls 0075f090, which writes over EBX and ESI (fistp qword [ebp-0xc]): call it so that the compiler knows they are lost. */
static int wu_shield(int chunk, short *pos, DWORD *cache, short *height, DWORD *tri, WORD *terrain, int model)
{
    DWORD a[7], *pa = a, fn = wu_look_next;
    int r;

    a[0] = chunk, a[1] = (DWORD)pos, a[2] = (DWORD)cache, a[3] = (DWORD)height, a[4] = (DWORD)tri, a[5] = (DWORD)terrain, a[6] = model;
    __asm__ __volatile__("pushl 24(%1)\n\tpushl 20(%1)\n\tpushl 16(%1)\n\tpushl 12(%1)\n\tpushl 8(%1)\n\tpushl 4(%1)\n\tpushl (%1)\n\tcall *%2\n\taddl $28, %%esp"
                         : "=a"(r), "+d"(pa), "+c"(fn) : : "ebx", "esi", "edi", "memory", "cc");
    return r;
}

/* The look-up of one point of a move: (chunk, position in the chunk, the six last triangles, height in/out, triangle out, type out, model). */
static int __cdecl world_under_look_hook(int chunk, short *pos, DWORD *cache, short *height, DWORD *tri, WORD *terrain, int model)
{
    BYTE *figure, *frame = *(BYTE **)__builtin_frame_address(0), *groups, *slot = (BYTE *)pos - 0x10;
    int y = *height, got, x, z, h, type, k, idx, px, pz;

    got = wu_shield(chunk, pos, cache, height, tri, terrain, model);
    if ((BYTE)model != WS_MODEL || !frame || !wu_figure(&figure))
        return got;
    groups = *(BYTE **)(frame + 0xc);
    if (slot < groups || slot >= groups + 8 * 0xf0 || (slot - groups) % 0x30)
        return got;                                                         /* (not called from the game's own routine: nothing is done) */
    k = (int)(slot - groups) % 0xf0 / 0x30;
    x = *(short *)(chunk + 0x10) * 8192 + pos[0];
    z = *(short *)(chunk + 0x12) * 8192 + pos[2];
    h = *height;
    type = *terrain & 31;
    px = *(int *)(figure + 0x1c), pz = *(int *)(figure + 0x24);   /* where the ship IS (+12/+20 already hold the wanted place) */
    if (k != WU_MIDDLE)
        return got;
    for (idx = 0; idx < wo.under_n; idx++) {
        const struct world_own_pass *a = &wo.under[idx];

        if (!wu_in(a, x, z)) {
            if (got && h + 200 - y > WU_NEAR && (wu_in(a, px, pz) || wu_beside(a, x, z)))   /* out of the passage sideways, or beside it, into rock that would lift the ship */
                return 0;
            continue;
        }
        if (type != WU_WALL_TYPE && y >= h - WU_NEAR)                       /* over the deck: as the game has it */
            continue;
        if (type == WU_WALL_TYPE) {                                         /* the walls nobody sees: open air down to the floor, no pull */
            *height = (short)a->floor;
            *terrain = (WORD)((*terrain & ~31) | WU_WALL_TYPE);
            return 1;
        }
        if (y <= a->enter || (y <= a->enter + 200 && wu_in(a, px, pz))) {   /* under the deck: open air down to the floor */
            *height = (short)a->floor;
            *terrain = (WORD)((*terrain & ~31) | WU_WALL_TYPE);
            if (y > a->roof)
                wu_pull = 1;
            return 1;
        }
        return 0;                                                           /* against the bridge's side, at half height */
    }
    return got;
}

/* Once a frame, before the player's routine: a ship found under a deck above `roof` is led down by 50 (times the frame step). */
static void __cdecl world_under_player_hook(void)
{
    BYTE *figure;

    if (wu_pull && wu_figure(&figure)) {
        int i, y = *(int *)(figure + 0x10), step = 50 * (int)*(const DWORD *)WU_ADDR_FRAME_STEP;

        for (i = 0; i < wo.under_n; i++)
            if (wu_in(&wo.under[i], *(int *)(figure + 12), *(int *)(figure + 20)) && y > wo.under[i].roof) {
                y -= step;
                *(int *)(figure + 0x10) = y < wo.under[i].roof ? wo.under[i].roof : y;
                break;
            }
    }
    wu_pull = 0;
    ((void (__cdecl *)(void))wu_player_next)();
}


/* Once, after the ship's hooks are in. */
static void world_under_install(void)
{
    static const BYTE look_before[4] = { 0x8b, 0x55, 0x08, 0x52 }, look_after[5] = { 0x83, 0xc4, 0x1c, 0x85, 0xc0 };      /* mov edx,[ebp+8]; push edx  |  add esp,1c; test eax,eax */
    static const BYTE pl_before[6] = { 0x89, 0x0d, 0x04, 0x6a, 0xde, 0x00 }, pl_after[5] = { 0xe8, 0xd7, 0xfa, 0xff, 0xff };

    if (!wo.under_n)
        return;
    if (!world_ship_wanted()) {
        log_line("world map: ship_under is not used: this map has no ship of its own");
        return;
    }
    if (*(const BYTE *)WU_SITE_LOOK != 0xe8 || !bytes_are(WU_SITE_LOOK - 4, look_before, 4) || !bytes_are(WU_SITE_LOOK + 5, look_after, 5) ||
        *(DWORD *)(WU_SITE_LOOK + 1) + WU_SITE_LOOK + 5 != WU_FN_LOOK) {
        log_line("world map: ship_under: REFUSED: the call at %08lx is not the game's look-up (0074cc07) with the game's bytes around it: the ship climbs onto the bridge as before", (unsigned long)WU_SITE_LOOK);
        return;
    }
    if (*(const BYTE *)WU_SITE_PLAYER != 0xe8 || !bytes_are(WU_SITE_PLAYER - 6, pl_before, 6) || !bytes_are(WU_SITE_PLAYER + 5, pl_after, 5)) {
        log_line("world map: ship_under: REFUSED: the call at %08lx is not the game's call of the player's routine with the game's bytes around it: the ship climbs onto the bridge as before", (unsigned long)WU_SITE_PLAYER);
        return;
    }
    wu_look_live = patch_call_chained(WU_SITE_LOOK, WU_FN_LOOK, world_under_look_hook, &wu_look_next);
    wu_player_live = wu_look_live && patch_call_chained(WU_SITE_PLAYER, WU_FN_PLAYER, world_under_player_hook, &wu_player_next);
    log_line("world map: ship_under: %d passage(s): %s", wo.under_n, wu_player_live ? "the ship may fly under (hooks on the look-up and on the player's call, chained)" : "NOT hooked: the ship climbs onto the bridge as before");
}
