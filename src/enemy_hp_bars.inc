/* ==== ENEMY HP BARS: BEGIN ==== each living enemy's HP as a small bar over its model (enemy_hp_bars in FF7_SpellExt_UI.ini, off without
   a line; tools/work/enemy_hp_bars: PLAN.md, READY.md; through_summons/DESIGN.md). READ FROM CODE, not from a run of the game, where nothing else is said.

   Four calls of the game are chained, and only once the key has been on:
     0041bd93  in the battle's main loop 0041bab3, 0042908c(running, 2): the black fades, the last things drawn before FFNx clears
               the depth buffer and the windows come. The bars are drawn just before it: over models, effects and numbers.
     005da575  in 005da562, 00436da7(result): the damage ring's next record. The HP the hit leaves is noted here in 32 bits (the
               record keeps 16).
     00425f0d  in 00425e5f, 004371fc(result, record): the party's figures on the screen follow a hit, 3 ticks after its number.
               The bar follows at the same moment.
     0041bd76  in the main loop, 006656d1(game): after the solid models, before the blended things (0041bd82) and the black fades
               (0041bd93). While an effect owns the picture (the game's time stop 00bfb2ec: summons, long limits; or a native effect
               that hides the stage) the bars are drawn just after it, at the enemy's own depth: they are a part of the scene, so
               what stands before the enemy covers its bar too, and flashes and fades lie over both. They write their depth there,
               as a solid thing does: a see-through sky far behind (Neo Bahamut's) is drawn later and would lie over them, not over
               the enemy. If these bytes are not the
               game's the bars stay away in a time stop, as they did before.
   While no display record is outstanding (009aea9c == 0) the bars follow the game's own HP: whatever changed it otherwise (a
   battle script, a revival, a wave, a number never shown) is right again as soon as an action has been shown.

   The place is worked out from what 0042f3e8 left of the very picture being drawn: the actor's bone places, bone matrices and
   camera matrix, by the game's own projection. Nothing of the game is written but the flat quad object it empties itself. */
#define SITE_EHB_DRAW           0x0041bd93u
#define FN_EHB_DRAW             0x0042908cu
#define SITE_EHB_SCENE          0x0041bd76u
#define FN_EHB_SCENE            0x006656d1u
#define SITE_EHB_NOTE           0x005da575u
#define FN_EHB_NOTE             0x00436da7u
#define SITE_EHB_SHOW           0x00425f0du
#define FN_EHB_SHOW             0x004371fcu
#define FN_EHB_PROJECT          0x0067ce9du  /* (matrix, float point[3], float view[4], float out[4]): 0 = behind the eye.
                                                0067b9f7 writes all four of out: x, y, the depth 0 .. 1, 1 */
#define FN_EHB_ADD_QUADS        0x0066e272u  /* (count, object): room at object +0x70 */
#define FN_EHB_EMPTY            0x0066e62cu  /* (object): what it holds is no longer of this picture */
#define FN_EHB_RENDER           0x0066e641u  /* (object, game) */
#define FN_EHB_STATE            0x00660c3au  /* (state, value, game): 0x0e, 1 = as 0066c0f3 does around these objects; 0x10 = the depth is
                                                written (FFNx: V_DEPTHMASK). It is off in the pass of the blended things: 00660e95(1) at 0041bd4a
                                                puts that pass's state in (006a22cf: all bits, 0x8000 on, 0x10000 off), and the flat quads' own
                                                state does not name the bit (006702c8: 0x20002, 00694c80: 0x400) */
#define FN_EHB_GAME             0x00676578u
#define FN_EHB_DRAWING          0x0066c3bfu  /* 0 on an update that is not drawn */
#define ADDR_EHB_POLYGON_SETS   0x00d8f638u  /* the battle's shared quad objects; [0] = blend mode 0 */
#define EHB_CHAIN               0x4c         /* in the object: +0x4c .. +0x8f, what it holds of this picture (0066e272, 0066e62c) */
#define EHB_CHAIN_DWORDS        17
#define ADDR_EHB_STAGE_MASK     0x00bfcb64u  /* byte: bits 0-2 all set: no part of the stage is drawn (0042e52e) */
#define EHB_FLAT_QUADS          0x1c         /* in it: the object of type 8, one colour a corner, no picture (0066bdc5) */
#define ADDR_EHB_TIME_STOP      0x00bfb2ecu  /* byte: 1 while a summon or the like has the picture */
#define ADDR_EHB_HIDDEN         0x00bf2150u  /* byte: script opcode 8e sets it, 8f clears it: the game's own marker goes too (005bb37a) */
#define ADDR_EHB_SCREEN         0x009acb5cu  /* int: 2 = 640 x 480 */
#define ADDR_EHB_LEFT           0x009aad4cu  /* ints: the picture's limits; FFNx widens the left and the right one */
#define ADDR_EHB_TOP            0x009aad50u
#define ADDR_EHB_RIGHT          0x009ac108u
#define ADDR_EHB_BOTTOM         0x009ad198u
#define ADDR_EHB_ROW_SHOWN      0x00bf205cu  /* dword, 0xc per enemy row: bit 0 the formation draws it */
#define ADDR_EHB_HP             0x009ab108u  /* dwords, 0x68 per actor */
#define ADDR_EHB_MAX_HP         0x009ab10cu
#define ADDR_EHB_STATUS         0x009ab0dcu  /* bit 0: dead */
#define ADDR_EHB_FLAGS          BAT(A1, 0x00be119du)  /* byte: 0x80 drawn, 0x02 hidden, 0x10 without its shadow, 0x04 without its body */
#define ADDR_EHB_AIM_BONE       BAT(A1, 0x00be11a3u)  /* char: the entry of the bone places the finger and the numbers use */
#define ADDR_EHB_FADE           BAT(A1, 0x00be118cu)  /* short: how far the body goes toward its colour 00be11a0-a2, 0 .. 0x1000: a status makes
                                                         it pulse on a solid body. Only with the next one's bit is it a transparency */
#define ADDR_EHB_FADE_COLOUR    BAT(A1, 0x00be11a0u)  /* 3 bytes: the colour it goes toward (0068d2b8 on a solid body) */
#define ADDR_EHB_SECOND_PASS    BAT(A1, 0x00be11b7u)  /* byte: 0x08 the body is blended: a death, a fade (0042c2d7 sets it, 0042c823 clears it) */
#define ADDR_EHB_REACH          BAT(A1, 0x00be118au)  /* short: the model's reach (its ab file +4) */
#define ADDR_EHB_CAMERA         BAT(A1, 0x00be1f7cu)  /* 16 floats: the camera matrix this picture drew the actor with */
#define EHB_STRIDE              0x1aecu
#define EHB_BONES               49           /* bones 0-48 have an entry (n + 1; entry 0 is the root) */
#define EHB_MODELS              16
#define EHB_NOTES               255
#define EHB_LOG_MOST            400
#define EHB_WIDTH               56.0         /* the bar, in the screen's 640 x 480 */
#define EHB_HEIGHT              7.0
#define EHB_GAP                 5.0          /* between the bar and the model */
#define EHB_TOP_LEAST           68.0         /* under the action's name (window 25: y 16, 48 high) */
#define EHB_TOP_MOST            315.0        /* over the command window (y 332) */
#define EHB_STACK               9.0          /* a bar in another's place goes this much lower */
#define EHB_DEPTH               0.1f         /* the numbers' and the white flashes' depth; the black fades' is 0 */
#define EHB_PULSE               0x880        /* the farthest a status's pulse goes (005b9ec2) */
#define EHB_DARK                0x20         /* no part of a colour over this: dark */
#define EHB_BEHIND              40.0         /* farther than this from its place on the model: it catches up quickly */

static int ehb_live;                         /* 0 not hooked, 1 the bars are in, -1 refused for this run */
static int ehb_moment;                       /* 1: the two calls that say when a hit is shown are in */
static int ehb_scenes;                       /* 1: the call that draws them inside a scene is in */
static int ehb_drew;                         /* this picture's bars were drawn inside the scene */
static int ehb_was_scene;                    /* the last picture was a scene's */
static WORD ehb_own_serial;                  /* the native effect that hid the stage; 0 none yet */
static DWORD ehb_scene_next = FN_EHB_SCENE;
static DWORD ehb_draw_next = FN_EHB_DRAW, ehb_note_next = FN_EHB_NOTE, ehb_show_next = FN_EHB_SHOW;

/* a model's farthest vertices, bone by bone: the most in each of 26 directions */
struct ehb_model { const BYTE *skeleton; int bones, parts; BYTE has[EHB_BONES]; float point[EHB_BONES][26][3]; };
static struct ehb_model ehb_models[EHB_MODELS];
static int ehb_model_count;

static struct ehb_enemy {
    BYTE known;                 /* its HP was taken once in this battle */
    BYTE wanted;                /* at rest: in the battle and can be aimed at */
    BYTE placed;                /* height, away and lower hold something */
    BYTE up;                    /* its bar has been there in full: only then */
    BYTE back;                  /* an effect took the enemy out of the picture: its bar comes back with it, at once */
    DWORD max;
    double shown, goal, speed;  /* shares of the max HP; speed per second */
    double alpha;               /* the bar's own fade */
    const BYTE *model;
    int parts;                  /* the parts near the aim bone, chosen once */
    BYTE head[EHB_BONES];
    double height, away[2];     /* from the root, smoothed */
    double lower;               /* the stack's shift, smoothed */
    double last[2];             /* its place in the last picture */
} ehb_enemies[BATTLE_ACTORS];

static struct { DWORD hp; signed char who; } ehb_notes[EHB_NOTES];
static int ehb_noted;                        /* a note was made since the last rest */
static int ehb_said, ehb_said_objects, ehb_said_bare, ehb_said_full, ehb_logged;
static struct { LARGE_INTEGER last, freq; int have; } ehb_clock;

/* 0: not this key; 1: read; -1: a mistake (*fault says what; off is used). */
static int ehb_key_line(char *start, char *key_end, char *value, char *stop, const char **fault)
{
    if (!word_is(start, key_end, "enemy_hp_bars"))
        return 0;
    ehb_on = word_is(value, stop, "on") || word_is(value, stop, "yes");
    if (!ehb_on && !word_is(value, stop, "off") && !word_is(value, stop, "no")) {
        *fault = "enemy_hp_bars must be on or off: off is used";
        return -1;
    }
    return 1;
}

static void ehb_forget_notes(void)
{
    int i;

    for (i = 0; i < EHB_NOTES; i++)
        ehb_notes[i].who = -1;
    ehb_noted = 0;
}

/* load_scene_hook: a load begins (a battle's, a `next`'s): every enemy is another, every model may be */
static void ehb_new_battle(void)
{
    int a;

    if (ehb_live != 1)
        return;
    for (a = 0; a < BATTLE_ACTORS; a++)
        ehb_enemies[a].known = ehb_enemies[a].wanted = ehb_enemies[a].placed = ehb_enemies[a].up = ehb_enemies[a].back = 0, ehb_enemies[a].model = NULL, ehb_enemies[a].alpha = 0.0;
    ehb_own_serial = 0;
    ehb_model_count = 0;
    ehb_said = 0;
    ehb_forget_notes();
}

/* ---- The HP ---- */

static double ehb_share(DWORD hp, DWORD max)
{
    return !max ? 0.0 : hp >= max ? 1.0 : (double)hp / (double)max;
}

static void ehb_goal(struct ehb_enemy *e, double share)
{
    if (share == e->goal)
        return;
    e->goal = share;
    e->speed = (share > e->shown ? share - e->shown : e->shown - share) / 0.35;
}

/* 005da575: a hit's record in the ring is made (its HP is the kernel's already) */
static DWORD __cdecl ehb_note_hook(signed char *result)
{
    DWORD record = ((DWORD (__cdecl *)(signed char *))ehb_note_next)(result);

    if (ehb_on && record) {
        int i = (BYTE)result[3], a = result[0];

        if (i < EHB_NOTES) {
            BOOL enemy = a >= 4 && a < battle_limits_actor_end();

            ehb_notes[i].who = (signed char)(enemy ? a : -1);
            if (enemy) {
                ehb_notes[i].hp = *(const DWORD *)(ADDR_EHB_HP + a * 0x68);
                ehb_noted = 1;
            }
        }
    }
    return record;
}

/* 00425f0d: a hit has been shown. Both numbers come as words, the rest of their dwords is anything. */
static void __cdecl ehb_show_hook(int result, int record)
{
    ((void (__cdecl *)(int, int))ehb_show_next)(result, record);
    record = (short)record;
    result = (short)result;
    if (ehb_on && record >= 0 && record < EHB_NOTES && ehb_notes[record].who >= 4) {
        int a = ehb_notes[record].who;
        struct ehb_enemy *e = &ehb_enemies[a];
        double share = ehb_share(ehb_notes[record].hp, *(const DWORD *)(ADDR_EHB_MAX_HP + a * 0x68));

        if (result >= 0 && result < battle_limits_results_entries()) {
            const BYTE *r = (const BYTE *)ADDR_ACTION_RESULTS + result * 0x0c;

            if ((signed char)r[0] == a && (*(const DWORD *)(r + 8) & 1))
                share = 0.0;
        }
        ehb_notes[record].who = -1;
        if (e->known)
            ehb_goal(e, share);
    }
}

/* rest: nothing is left to show: the kernel's HP, and who has a bar at all. Else only an enemy whose maximum changed. */
static void ehb_rest(BOOL rest)
{
    unsigned in = *(const WORD *)ADDR_BATTLE_ACTORS & *(const WORD *)ADDR_BATTLE_TARGETABLE & battle_limits_enemy_mask();
    int a, end = battle_limits_actor_end();

    for (a = 4; a < end; a++) {
        struct ehb_enemy *e = &ehb_enemies[a];
        DWORD max = *(const DWORD *)(ADDR_EHB_MAX_HP + a * 0x68);
        double share;

        if (e->known && !rest && e->max == max)
            continue;
        share = *(const DWORD *)(ADDR_EHB_STATUS + a * 0x68) & 1 ? 0.0 : ehb_share(*(const DWORD *)(ADDR_EHB_HP + a * 0x68), max);
        if (rest) {
            BYTE wanted = (BYTE)(in >> a & 1);

            if (wanted && !e->wanted && e->alpha <= 0.0)
                e->known = 0;               /* back in the battle, or another in its place (a wave) */
            e->wanted = wanted;
        }
        if (!max || (!e->known && !e->wanted))
            continue;
        if (!e->known || e->max != max) {   /* first sight, or another maximum: at once */
            e->known = 1;
            e->max = max;
            e->shown = e->goal = share;
        } else {
            ehb_goal(e, share);
        }
    }
    if (rest && ehb_noted)
        ehb_forget_notes();
}

/* ---- The place ---- */

/* The model's record, made at its first picture. NULL: not now (its tables are not there), or more models than there is room for. */
static struct ehb_model *ehb_model_of(const BYTE *skeleton)
{
    struct ehb_model *m;
    const BYTE *nodes;
    double most[26];
    int i, bones, bone, rsd;

    for (i = 0; i < ehb_model_count; i++)
        if (ehb_models[i].skeleton == skeleton)
            return &ehb_models[i];
    if (ehb_model_count == EHB_MODELS) {
        if (!ehb_said_full) {
            ehb_said_full = 1;
            log_line("enemy HP bars: battle %ld has more than %d different models: those after them get no bar", last_battle, EHB_MODELS);
        }
        return NULL;
    }
    if (IsBadReadPtr(skeleton, 0x20))
        return NULL;
    bones = *(const int *)(skeleton + 0x10);
    nodes = *(BYTE *const *)(skeleton + 0x14);
    if (bones < 1 || bones >= BL_WIDE_ENTRIES || IsBadReadPtr(nodes, (UINT)bones * 0x1c))
        return NULL;
    m = &ehb_models[ehb_model_count++];
    m->skeleton = skeleton;
    m->bones = bones > EHB_BONES ? EHB_BONES : bones;
    m->parts = 0;
    for (bone = 0; bone < EHB_BONES; bone++)
        m->has[bone] = 0;
    for (bone = 0; bone < m->bones; bone++) {
        int count = *(const int *)(nodes + bone * 0x1c + 0x10);
        const BYTE *list = *(BYTE *const *)(nodes + bone * 0x1c + 0x18);

        if (count < 1 || count > BS_PARTS_MOST || !list || IsBadReadPtr(list, (UINT)count * 8))
            continue;
        for (rsd = 0; rsd < count; rsd++) {
            const BYTE *resource = *(BYTE *const *)(list + rsd * 8 + 4), *set, *data;
            const float *v;
            int n;

            if (!resource || IsBadReadPtr(resource, 8) || !(set = bs_polygon_set(skeleton, bone, rsd)) || IsBadReadPtr(set, 0x34) ||
                !(data = *(BYTE *const *)(set + 0x30)) || IsBadReadPtr(data, 0x64))
                continue;
            n = *(const int *)(data + 0x0c);
            v = *(float *const *)(data + 0x40);
            if (n < 1 || n > 0xffff || !v || IsBadReadPtr(v, (UINT)n * 12))
                continue;
            for (; n; n--, v += 3) {
                int d = 0, x, y, z;

                for (x = -1; x <= 1; x++)
                    for (y = -1; y <= 1; y++)
                        for (z = -1; z <= 1; z++) {
                            double far_as;

                            if (!x && !y && !z)
                                continue;
                            far_as = x * (double)v[0] + y * (double)v[1] + z * (double)v[2];
                            if (!m->has[bone] || far_as > most[d]) {
                                most[d] = far_as;
                                m->point[bone][d][0] = v[0];
                                m->point[bone][d][1] = v[1];
                                m->point[bone][d][2] = v[2];
                            }
                            d++;
                        }
                m->has[bone] = 1;
            }
        }
        m->parts += m->has[bone];
    }
    if (!m->parts && !ehb_said_bare) {
        ehb_said_bare = 1;
        log_line("enemy HP bars: a model of %d bones has no vertices to look at: its bar goes over its highest bone", bones);
    }
    return m;
}

/* The parts whose middle, seen from above, is near the aim point; fewer than 3: all. */
static void ehb_choose_head(struct ehb_enemy *e, const struct ehb_model *m, const float *matrices, const double *inverse, const float *aim, int reach)
{
    double near_most = reach > 400 ? reach / 2.0 : 200.0;
    int bone, d;

    e->parts = 0;
    for (bone = 0; bone < EHB_BONES; bone++) {
        double t[12], low[2] = { 0, 0 }, high[2] = { 0, 0 }, x, z;

        e->head[bone] = 0;
        if (!m->has[bone])
            continue;
        bs_relative(matrices + (bone + 1) * 16, inverse, t);
        for (d = 0; d < 26; d++) {
            const float *v = m->point[bone][d];

            x = v[0] * t[0] + v[1] * t[3] + v[2] * t[6] + t[9];
            z = v[0] * t[2] + v[1] * t[5] + v[2] * t[8] + t[11];
            if (!d || x < low[0]) low[0] = x;
            if (!d || x > high[0]) high[0] = x;
            if (!d || z < low[1]) low[1] = z;
            if (!d || z > high[1]) high[1] = z;
        }
        x = (low[0] + high[0]) / 2.0 - aim[0];
        z = (low[1] + high[1]) / 2.0 - aim[2];
        if (x * x + z * z <= near_most * near_most)
            e->head[bone] = 1, e->parts++;
    }
    if (e->parts < 3)
        for (bone = 0, e->parts = 0; bone < EHB_BONES; bone++)
            e->parts += e->head[bone] = m->has[bone];
}

/* Is any of the body in the picture? The box around its farthest vertices there; without vertices, around its bones. */
static BOOL ehb_in_picture(const struct ehb_model *m, const float *places, const float *matrices, const float *camera)
{
    double low[2] = { 1e9, 1e9 }, high[2] = { -1e9, -1e9 };
    float view[4], out[4];
    int bone, d, i;

    for (bone = 0; bone < (m->parts ? EHB_BONES : m->bones + 1); bone++) {
        if (m->parts && !m->has[bone])
            continue;
        for (d = 0; d < (m->parts ? 26 : 1); d++) {
            if (!((int (__cdecl *)(const float *, const float *, float *, float *))FN_EHB_PROJECT)(m->parts ? matrices + (bone + 1) * 16 : camera,
                                                                                                m->parts ? m->point[bone][d] : places + bone * 3, view, out))
                return TRUE;            /* it reaches behind the eye: the eye is in it or beside it */
            for (i = 0; i < 2; i++) {
                if (out[i] < low[i]) low[i] = out[i];
                if (out[i] > high[i]) high[i] = out[i];
            }
        }
    }
    return high[0] >= *(const int *)ADDR_EHB_LEFT && low[0] <= *(const int *)ADDR_EHB_RIGHT + 1 &&
           high[1] >= *(const int *)ADDR_EHB_TOP && low[1] <= *(const int *)ADDR_EHB_BOTTOM + 1;
}

/* The depth of the body's nearest vertex: with its bar there no part of the enemy covers the bar, and what covers the enemy covers it.
   Never before the flashes'. 1 or more: farther than anything is drawn. */
static float ehb_depth(int a)
{
    const float *places = (const float *)(ADDR_ACTOR_BONE_PLACES + a * EHB_STRIDE);
    const float *matrices = (const float *)(ADDR_ACTOR_BONE_MATRICES + a * EHB_STRIDE);
    const float *camera = (const float *)(ADDR_EHB_CAMERA + a * EHB_STRIDE), *matrix;
    static const float plain[16] = { 1.0f, 0, 0, 0, 0, 1.0f, 0, 0, 0, 0, 1.0f, 0, 0, 0, 0, 1.0f };
    const struct ehb_model *m = ehb_model_of(ehb_enemies[a].model);
    double nearest = 1e9;
    float point[3] = { 0, 0, 0 }, view[4], out[4];
    int bone, d;

    if (!m)
        return 1.0f;
    for (bone = 0; bone < (m->parts ? EHB_BONES : m->bones + 1); bone++) {
        if (m->parts && !m->has[bone])
            continue;
        matrix = m->parts ? matrices + (bone + 1) * 16 : camera;
        for (d = 0; d < (m->parts ? 26 : 1); d++) {
            const float *v = m->parts ? m->point[bone][d] : places + bone * 3;
            double ahead = v[0] * matrix[2] + v[1] * matrix[6] + v[2] * matrix[10] + matrix[14];

            if (ahead < nearest)
                nearest = ahead;
        }
    }
    point[2] = (float)nearest;          /* (by itself: the bone matrices' last number, which the depth would need, is not relied on) */
    if (!((int (__cdecl *)(const float *, const float *, float *, float *))FN_EHB_PROJECT)(plain, point, view, out) || !(out[2] > EHB_DEPTH))
        return EHB_DEPTH;
    return out[2];
}

/* The bar's middle and lower edge on the picture. FALSE: none now. */
static BOOL ehb_place(int a, struct ehb_enemy *e, double dt, double *px, double *py)
{
    const BYTE *model = *(const BYTE *const *)(ADDR_NATIVE_MODEL + a * EHB_STRIDE), *skeleton;
    const float *places = (const float *)(ADDR_ACTOR_BONE_PLACES + a * EHB_STRIDE);
    const float *matrices = (const float *)(ADDR_ACTOR_BONE_MATRICES + a * EHB_STRIDE);
    const float *camera = (const float *)(ADDR_EHB_CAMERA + a * EHB_STRIDE), *aim;
    int bone = *(const signed char *)(ADDR_EHB_AIM_BONE + a * EHB_STRIDE), d;
    double inverse[12], top, high, away[2], k;
    float point[3], view[4], out[4], now[4];
    struct ehb_model *m;

    if (!model || !(skeleton = *(const BYTE *const *)(model + 4)) || !(m = ehb_model_of(skeleton)) || !bs_inverse(camera, inverse))
        return FALSE;
    aim = places + 3 * (bone >= 0 && bone <= m->bones ? bone : 0);
    if (e->model != skeleton) {         /* the first picture, or shown by another model (the frog) */
        e->model = skeleton;
        e->placed = 0;
        ehb_choose_head(e, m, matrices, inverse, aim, *(const short *)(ADDR_EHB_REACH + a * EHB_STRIDE));
    }
    top = aim[1];
    if (m->parts) {
        for (bone = 0; bone < EHB_BONES; bone++) {
            double t[12];

            if (!e->head[bone])
                continue;
            bs_relative(matrices + (bone + 1) * 16, inverse, t);
            for (d = 0; d < 26; d++) {
                const float *v = m->point[bone][d];
                double y = v[0] * t[1] + v[1] * t[4] + v[2] * t[7] + t[10];

                if (y < top)
                    top = y;
            }
        }
    } else {
        for (bone = 0; bone <= m->bones; bone++)
            if (places[bone * 3 + 1] < top)
                top = places[bone * 3 + 1];
    }
    high = top - places[1];
    away[0] = aim[0] - places[0];
    away[1] = aim[2] - places[2];
    if (!(high > -1e6 && high < 1e6 && away[0] > -1e6 && away[0] < 1e6 && away[1] > -1e6 && away[1] < 1e6))
        return FALSE;                   /* not a number */
    if (!e->placed) {
        e->height = high;
        e->away[0] = away[0];
        e->away[1] = away[1];
    } else {
        BOOL behind = FALSE;            /* the body went off without its root (a lunge, an arm): far from its place on the picture */

        for (d = 0; d < 2; d++) {
            point[0] = (float)(places[0] + (d ? away[0] : e->away[0]));
            point[1] = (float)(places[1] + (d ? high : e->height));
            point[2] = (float)(places[2] + (d ? away[1] : e->away[1]));
            if (!((int (__cdecl *)(const float *, const float *, float *, float *))FN_EHB_PROJECT)(camera, point, view, d ? now : out))
                break;
        }
        if (d == 2) {
            double x = now[0] - out[0], y = now[1] - out[1];

            behind = x * x + y * y > EHB_BEHIND * EHB_BEHIND;
        }
        k = dt / (dt + (high < e->height || behind ? 0.15 : 0.8));      /* y points down: up is quick, down is slow */
        e->height += (high - e->height) * k;
        k = dt / (dt + (behind ? 0.15 : 0.25));
        e->away[0] += (away[0] - e->away[0]) * k;
        e->away[1] += (away[1] - e->away[1]) * k;
    }
    point[0] = (float)(places[0] + e->away[0]);
    point[1] = (float)(places[1] + e->height);
    point[2] = (float)(places[2] + e->away[1]);
    if (!((int (__cdecl *)(const float *, const float *, float *, float *))FN_EHB_PROJECT)(camera, point, view, out) ||
        !(out[0] > -1e5f && out[0] < 1e5f && out[1] > -1e5f && out[1] < 1e5f))
        return FALSE;
    *px = out[0];
    *py = out[1];
    /* Off the picture: at once, not in a fade: after a cut of the camera it would hang at the edge, away from any enemy. Up to half a bar
       beside it, or over or under it, the bar is held at the edge while any of the body shows (a tall one, one that hangs from its root). */
    if (*px < *(const int *)ADDR_EHB_LEFT - EHB_WIDTH / 2 || *px > *(const int *)ADDR_EHB_RIGHT + 1 + EHB_WIDTH / 2)
        return FALSE;
    return (*px >= *(const int *)ADDR_EHB_LEFT && *px <= *(const int *)ADDR_EHB_RIGHT + 1 &&
            *py >= *(const int *)ADDR_EHB_TOP && *py <= *(const int *)ADDR_EHB_BOTTOM + 1) || ehb_in_picture(m, places, matrices, camera);
}

/* ---- The picture ---- */

/* green at 1, yellow at 1/2, red at 1/5 and below; straight mixes between */
static DWORD ehb_colour(double share)
{
    static const BYTE green[3] = { 0x30, 0xd0, 0x38 }, yellow[3] = { 0xf4, 0xd8, 0x20 }, red[3] = { 0xe4, 0x28, 0x20 };
    const BYTE *from = red, *to = red;
    double t = 0.0;
    DWORD colour = 0;
    int i;

    if (share >= 0.5)
        from = yellow, to = green, t = share >= 1.0 ? 1.0 : (share - 0.5) / 0.5;
    else if (share > 0.2)
        to = yellow, t = (share - 0.2) / 0.3;
    for (i = 0; i < 3; i++)
        colour = colour << 8 | (DWORD)(int)(from[i] + (to[i] - from[i]) * t + 0.5);
    return colour;
}

static void ehb_quad(BYTE *object, double x0, double y0, double x1, double y1, float depth, DWORD colour)
{
    float *v;
    int i;

    if (!((int (__cdecl *)(int, void *))FN_EHB_ADD_QUADS)(1, object) || !(v = *(float **)(object + 0x70)))
        return;
    for (i = 0; i < 4; i++, v += 8) {   /* top left, bottom left, top right, bottom right */
        v[0] = (float)(i & 2 ? x1 : x0);
        v[1] = (float)(i & 1 ? y1 : y0);
        v[2] = depth;
        v[3] = 1.0f;
        ((DWORD *)v)[4] = colour;
        ((DWORD *)v)[5] = 0xff000000u;
        v[6] = v[7] = 0.0f;
    }
}

static DWORD ehb_alpha(double alpha, int most)
{
    return (DWORD)(int)(alpha * most + 0.5) << 24;
}

static void ehb_bar(BYTE *object, double x, double y, double share, double alpha, float depth)
{
    double fill = (EHB_WIDTH - 2) * share;

    ehb_quad(object, x, y, x + EHB_WIDTH, y + EHB_HEIGHT, depth, ehb_alpha(alpha, 0xe0));
    ehb_quad(object, x + 1, y + 1, x + EHB_WIDTH - 1, y + EHB_HEIGHT - 1, depth, ehb_alpha(alpha, 0xe0) | 0x282830);
    if (share > 0.0)
        ehb_quad(object, x + 1, y + 1, x + 1 + (fill < 1.0 ? 1.0 : fill), y + EHB_HEIGHT - 1, depth, ehb_alpha(alpha, 0xff) | ehb_colour(share));
}

/* Seconds since the last picture, at most a tenth. */
static double ehb_seconds(void)
{
    LARGE_INTEGER now;
    double dt;

    if (!ehb_clock.freq.QuadPart && !QueryPerformanceFrequency(&ehb_clock.freq))
        ehb_clock.freq.QuadPart = -1;
    if (ehb_clock.freq.QuadPart <= 0 || !QueryPerformanceCounter(&now))
        return 1.0 / 60.0;
    dt = ehb_clock.have ? (double)(now.QuadPart - ehb_clock.last.QuadPart) / (double)ehb_clock.freq.QuadPart : 0.0;
    ehb_clock.last = now;
    ehb_clock.have = 1;
    return dt < 0.0 ? 0.0 : dt > 0.1 ? 0.1 : dt;
}

static void ehb_say(int end)
{
    char text[700];
    int a, n = 0, bars = 0;

    ehb_said = 1;
    if (ehb_logged >= EHB_LOG_MOST)
        return;
    ehb_logged++;
    text[0] = 0;
    for (a = 4; a < end; a++) {
        const struct ehb_enemy *e = &ehb_enemies[a];

        if (!e->placed)
            continue;
        bars++;
        n += wsprintfA(text + n, "; %d: aim bone %d, %d parts, %d high", a, *(const signed char *)(ADDR_EHB_AIM_BONE + a * EHB_STRIDE),
                       e->parts, -(int)e->height);
    }
    log_line("enemy HP bars: battle %ld: %d shown%s", last_battle, bars, text);
}

static void ehb_glide(struct ehb_enemy *e, double dt)
{
    if (e->shown < e->goal)
        e->shown = e->shown + e->speed * dt < e->goal ? e->shown + e->speed * dt : e->goal;
    else if (e->shown > e->goal)
        e->shown = e->shown - e->speed * dt > e->goal ? e->shown - e->speed * dt : e->goal;
}

/* Does an effect own the picture? The game's time stop; or a native effect of this DLL that has hidden the whole stage, from there to
   its end (its flashes and fades may outlast that). */
static BOOL ehb_scene(void)
{
    if (native_play.running && native_play.serial == stage_fx.serial && (stage_fx.hide_set & 7) == 7)
        ehb_own_serial = native_play.serial;
    if (!native_play.running)
        ehb_own_serial = 0;
    return *(const BYTE *)ADDR_EHB_TIME_STOP != 0 || (ehb_own_serial && ehb_own_serial == native_play.serial);
}

/* scene: called at 0041bd76, a part of the scene an effect draws; else at 0041bd93, over the whole picture */
static void ehb_picture(BOOL scene)
{
    double x[BATTLE_ACTORS], y[BATTLE_ACTORS], home[BATTLE_ACTORS], alpha[BATTLE_ACTORS], dt;
    float depth[BATTLE_ACTORS];
    DWORD chain[EHB_CHAIN_DWORDS];
    BOOL bare = (*(const BYTE *)ADDR_EHB_STAGE_MASK & 7) == 7, cut = scene || ehb_was_scene;
    int bar[BATTLE_ACTORS], a, b, end = battle_limits_actor_end(), count = 0, k;
    BYTE *object = NULL;
    BOOL paused = *(const BYTE *)ADDR_MOVE_PAUSED != 0;

    if (!((int (__cdecl *)(void))FN_EHB_DRAWING)())
        return;
    dt = ehb_seconds();
    if (paused)
        dt = 0.0;
    if (*(const BYTE *)ADDR_BATTLE_MODE != 4 || (*(const BYTE *)ADDR_EHB_TIME_STOP && !scene) || *(const BYTE *)ADDR_EHB_HIDDEN ||
        *(const int *)ADDR_EHB_SCREEN != 2) {
        for (a = 4; a < BATTLE_ACTORS; a++)
            ehb_enemies[a].alpha = 0.0, ehb_enemies[a].placed = ehb_enemies[a].back = 0;   /* back with a short fade; what a hit took meanwhile is seen going then */
        if (*(const BYTE *)ADDR_BATTLE_MODE != 4) {     /* between the battles of a chain: one left over with HP (petrified) was looked at once more
                                                           after ehb_new_battle, and the next one's model comes to the same address */
            ehb_model_count = 0;
            for (a = 4; a < BATTLE_ACTORS; a++)
                ehb_enemies[a].known = ehb_enemies[a].wanted = ehb_enemies[a].up = 0, ehb_enemies[a].model = NULL;
        }
        ehb_was_scene = 0;
        return;
    }
    ehb_was_scene = scene;
    ehb_rest(*(const int *)ADDR_DISPLAY_COUNT == 0);
    for (a = 4; a < end; a++) {
        struct ehb_enemy *e = &ehb_enemies[a];
        BYTE flags = *(const BYTE *)(ADDR_EHB_FLAGS + a * EHB_STRIDE);
        int fade = *(const BYTE *)(ADDR_EHB_SECOND_PASS + a * EHB_STRIDE) & 8 ? *(const short *)(ADDR_EHB_FADE + a * EHB_STRIDE) : 0;
        BOOL gone = !(flags & 0x80) || (flags & 0x02) ||
                    ((flags & 4) && ((*(const DWORD *)(ADDR_EHB_ROW_SHOWN + (a - 4) * 0x0c) & 1) ||     /* (one the formation never draws has */
                                     (scene && bare)));                                                 /* no body to lose: it goes with the stage) */

        bar[a] = 0;
        if (!e->known || (!e->wanted && e->alpha <= 0.0)) {
            e->alpha = 0.0;
            e->placed = e->up = e->back = 0;
            continue;
        }
        if (gone || !ehb_place(a, e, dt, &x[a], &y[a]) || (scene && !((depth[a] = ehb_depth(a)) < 1.0f))) {
            e->alpha = 0.0;             /* its body went, or the view: so does the bar, at once */
            e->placed = 0;
            e->back = (scene || gone) && e->up;     /* (a cut of the battle's own camera: back with the short fade) */
            if (scene || gone)
                ehb_glide(e, dt);       /* and with the HP then current */
            continue;
        }
        if (e->back && e->shown > 0.0)
            e->alpha = 1.0;
        e->back = 0;
        if (!(e->wanted || e->goal <= 0.0) || (e->goal <= 0.0 && e->shown <= 0.0))
            e->alpha -= dt / 0.3;
        else
            e->alpha += dt / 0.2;
        if (e->alpha >= 1.0)
            e->alpha = 1.0, e->up = 1;
        if (e->alpha <= 0.0) {
            e->alpha = 0.0;
            e->placed = e->up = 0;
            continue;
        }
        ehb_glide(e, dt);
        if (scene && !(*(const BYTE *)(ADDR_EHB_SECOND_PASS + a * EHB_STRIDE) & 8)) {   /* a solid body the scene turns black: with it */
            const BYTE *to = (const BYTE *)(ADDR_EHB_FADE_COLOUR + a * EHB_STRIDE);

            if (to[0] <= EHB_DARK && to[1] <= EHB_DARK && to[2] <= EHB_DARK)
                fade = (*(const short *)(ADDR_EHB_FADE + a * EHB_STRIDE) - EHB_PULSE) * 0x1000 / (0x1000 - EHB_PULSE);
        }
        fade = fade < 0 ? 0 : fade > 0x1000 ? 0x1000 : fade;
        alpha[a] = e->alpha * (0x1000 - fade) / 0x1000;
        x[a] -= EHB_WIDTH / 2;
        y[a] -= EHB_GAP + EHB_HEIGHT;
        if (x[a] > *(const int *)ADDR_EHB_RIGHT + 1 - 2 - EHB_WIDTH)
            x[a] = *(const int *)ADDR_EHB_RIGHT + 1 - 2 - EHB_WIDTH;
        if (x[a] < *(const int *)ADDR_EHB_LEFT + 2)
            x[a] = *(const int *)ADDR_EHB_LEFT + 2;
        home[a] = y[a] < EHB_TOP_LEAST ? EHB_TOP_LEAST : y[a] > EHB_TOP_MOST ? EHB_TOP_MOST : y[a];
        {
            double lower = 0.0, step = EHB_STACK;       /* clear of the bars before it: lower, or higher where the command window is */

            for (k = 0; k < 24; k++) {
                y[a] = home[a] + lower;
                for (b = 4; b < a; b++)
                    if (bar[b] && x[a] - x[b] < EHB_WIDTH && x[b] - x[a] < EHB_WIDTH && y[a] - y[b] < EHB_HEIGHT + 1 && y[b] - y[a] < EHB_HEIGHT + 1)
                        break;
                if (b == a)
                    break;
                lower += step;
                if (home[a] + lower > EHB_TOP_MOST)
                    lower = step = -EHB_STACK;
            }
            if (e->placed && !(cut && (x[a] - e->last[0] > EHB_BEHIND || e->last[0] - x[a] > EHB_BEHIND ||      /* another view: no way */
                                       home[a] - e->last[1] > EHB_BEHIND || e->last[1] - home[a] > EHB_BEHIND)))    /* from the old one */
                e->lower += (lower - e->lower) * (dt / (dt + 0.15));
            else
                e->lower = lower;
            e->last[0] = x[a];
            e->last[1] = home[a];
            e->placed = 1;
            bar[a] = 1;
            count++;                    /* y: where it is going, which those after it keep clear of; it is drawn at home + e->lower */
        }
    }
    if (!count)
        return;
    {
        BYTE *const *sets = *(BYTE *const *const *)ADDR_EHB_POLYGON_SETS;

        if (sets && sets[0])
            object = *(BYTE **)(sets[0] + EHB_FLAT_QUADS);
        if (!object || *(const int *)object != 8 || !*(BYTE *const *)(object + 0x14) || !*(BYTE *const *)(object + 0x30)) {
            if (!ehb_said_objects) {
                ehb_said_objects = 1;
                log_line("enemy HP bars: the battle has no flat quads of the kind they are drawn with (%08lx): none are drawn", (DWORD)object);
            }
            return;
        }
    }
    if (!ehb_said)
        ehb_say(end);
    for (k = 0; scene && k < EHB_CHAIN_DWORDS; k++)     /* its own quads of this picture are not drawn yet (0041bd82): they stay in it */
        chain[k] = ((const DWORD *)(object + EHB_CHAIN))[k];
    for (a = 4; a < end; ) {
        /* 10 bars at a time: an object's quads lie in blocks of 32, and the newest block is drawn first */
        void *game = ((void *(__cdecl *)(void))FN_EHB_GAME)();

        ((void (__cdecl *)(void *))FN_EHB_EMPTY)(object);       /* over the picture: its own are drawn (0041bd82) */
        for (count = 0; a < end && count < 10; a++)
            if (bar[a]) {
                ehb_bar(object, x[a], home[a] + ehb_enemies[a].lower, ehb_enemies[a].shown, alpha[a], scene ? depth[a] : EHB_DEPTH);
                count++;
            }
        if (count) {
            ((void (__cdecl *)(int, int, void *))FN_EHB_STATE)(0x0e, 1, game);
            if (scene)
                ((void (__cdecl *)(int, int, void *))FN_EHB_STATE)(0x10, 1, game);
            ((void (__cdecl *)(void *, void *))FN_EHB_RENDER)(object, game);
            if (scene)
                ((void (__cdecl *)(int, int, void *))FN_EHB_STATE)(0x10, 0, game);
            ((void (__cdecl *)(int, int, void *))FN_EHB_STATE)(0x0e, 0, game);
        }
        ((void (__cdecl *)(void *))FN_EHB_EMPTY)(object);
    }
    for (k = 0; scene && k < EHB_CHAIN_DWORDS; k++)
        ((DWORD *)(object + EHB_CHAIN))[k] = chain[k];
}

/* 0041bd76 */
static void __cdecl ehb_scene_hook(void *game)
{
    ((void (__cdecl *)(void *))ehb_scene_next)(game);
    ehb_drew = 0;
    if (ehb_on && ehb_scene()) {
        ehb_picture(TRUE);
        ehb_drew = 1;
    }
}

/* 0041bd93 */
static void __cdecl ehb_draw_hook(int running, int pass)
{
    if (ehb_on && !ehb_drew)
        ehb_picture(FALSE);
    else if (!ehb_on && ehb_noted)
        ehb_forget_notes();             /* switched off: no note is kept up to date meanwhile */
    ehb_drew = 0;
    ((void (__cdecl *)(int, int))ehb_draw_next)(running, pass);
}

/* install_hooks and "Re-init .ini files": with the key on, once. Every byte first; nothing at all with the key off. */
static void ehb_install(void)
{
    static const struct { DWORD at; int count; int jump; BYTE bytes[9]; } checks[] = {
        { SITE_EHB_DRAW - 9, 9, 0, { 0x6a, 0x02, 0x8b, 0x0d, 0xac, 0xd1, 0x9a, 0x00, 0x51 } },
        { SITE_EHB_DRAW + 5, 3, 0, { 0x83, 0xc4, 0x08 } },
        { FN_EHB_PROJECT, 6, 1, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x44 } },     /* jump: the driver's version is called */
        { FN_EHB_ADD_QUADS, 6, 1, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x24 } },
        { FN_EHB_EMPTY, 7, 1, { 0x55, 0x8b, 0xec, 0x83, 0x7d, 0x08, 0x00 } },
        { FN_EHB_RENDER, 6, 1, { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x10 } },
        { FN_EHB_STATE, 4, 1, { 0x55, 0x8b, 0xec, 0x51 } },
        { FN_EHB_GAME, 9, 1, { 0x55, 0x8b, 0xec, 0xa1, 0xb8, 0x2b, 0xdb, 0x00, 0x5d } },
        { FN_EHB_DRAWING, 9, 1, { 0x55, 0x8b, 0xec, 0xa1, 0xf0, 0xc9, 0x90, 0x00, 0x5d } },
    };
    static const BYTE scene_before[] = { 0x83, 0xc4, 0x04, 0x8b, 0x45, 0x08, 0x50 }, scene_after[] = { 0x83, 0xc4, 0x04, 0x6a, 0x01, 0x6a, 0x00, 0xe8 };
    static const BYTE note_before[] = { 0x8b, 0x55, 0x08, 0x52 }, note_after[] = { 0x83, 0xc4, 0x04, 0x89, 0x45, 0xfc };
    static const BYTE show_before[] = { 0x66, 0x8b, 0x82, 0xaa, 0xc3, 0xbf, 0x00, 0x50 }, show_after[] = { 0x83, 0xc4, 0x08 };
    unsigned i;

    if (!ehb_on || ehb_live)
        return;
    for (i = 0; i < sizeof checks / sizeof checks[0]; i++) {
        const BYTE *at = (const BYTE *)checks[i].at;

        if (!(checks[i].jump && (at[0] == 0xe9 || at[0] == 0xe8)) && !bytes_are(checks[i].at, checks[i].bytes, checks[i].count)) {
            ehb_live = -1;
            log_line("enemy HP bars: NOT on, refused: the bytes at %08lx are not the game's; nothing was changed", checks[i].at);
            return;
        }
    }
    if (*(const BYTE *)SITE_EHB_DRAW != 0xe8 || !patch_call_chained(SITE_EHB_DRAW, FN_EHB_DRAW, ehb_draw_hook, &ehb_draw_next)) {
        ehb_live = -1;
        log_line("enemy HP bars: NOT on, refused: the call at %08lx could not be taken; nothing was changed", (DWORD)SITE_EHB_DRAW);
        return;
    }
    ehb_live = 1;
    ehb_new_battle();
    if (bytes_are(SITE_EHB_SCENE - sizeof scene_before, scene_before, sizeof scene_before) && *(const BYTE *)SITE_EHB_SCENE == 0xe8 &&
        bytes_are(SITE_EHB_SCENE + 5, scene_after, sizeof scene_after))
        ehb_scenes = patch_call_chained(SITE_EHB_SCENE, FN_EHB_SCENE, ehb_scene_hook, &ehb_scene_next);
    if (!ehb_scenes)
        log_line("enemy HP bars: the code at %08lx is not the game's: the bars are away during summons and other effects that stop the battle",
                 (DWORD)SITE_EHB_SCENE);
    if (bytes_are(SITE_EHB_NOTE - sizeof note_before, note_before, sizeof note_before) && *(const BYTE *)SITE_EHB_NOTE == 0xe8 &&
        bytes_are(SITE_EHB_NOTE + 5, note_after, sizeof note_after) &&
        bytes_are(SITE_EHB_SHOW - sizeof show_before, show_before, sizeof show_before) && *(const BYTE *)SITE_EHB_SHOW == 0xe8 &&
        bytes_are(SITE_EHB_SHOW + 5, show_after, sizeof show_after))
        ehb_moment = patch_call_chained(SITE_EHB_NOTE, FN_EHB_NOTE, ehb_note_hook, &ehb_note_next) &&
                     patch_call_chained(SITE_EHB_SHOW, FN_EHB_SHOW, ehb_show_hook, &ehb_show_next);
    if (ehb_moment)
        log_line("enemy HP bars: on (drawn at %08lx; a hit's HP noted at %08lx, shown at %08lx)%s", (DWORD)SITE_EHB_DRAW,
                 (DWORD)SITE_EHB_NOTE, (DWORD)SITE_EHB_SHOW, ehb_scenes ? "; in summons and the like at 0041bd76" : "");
    else
        log_line("enemy HP bars: on (drawn at %08lx), but the code at %08lx or %08lx is not the game's: a bar moves when the whole action has been shown",
                 (DWORD)SITE_EHB_DRAW, (DWORD)SITE_EHB_NOTE, (DWORD)SITE_EHB_SHOW);
}
/* ==== ENEMY HP BARS: END ==== */
