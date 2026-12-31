/* model_parts.inc - parts of an enemy's battle model shown or hidden while the battle runs (a helmet that comes off, a face under it).
   The model's folder names the looks:  SpellExtConfig\enemies\<folder>\model\parts.ini
       [parts]                       ; optional
       ai_byte = 03f0                ; the byte of the enemy's own AI memory (a bit address, 0000-03f8) that holds the look
       [look 0]                      ; 0-15; how a battle begins (without it: everything shown)
       hide = bd be                  ; the parts left out, by the last two letters of their files, or none
   A look is asked by an effect script's `FRAME parts look=N [who=caster|targets|all]` (mp_effect_look: at once), or by the AI's
   byte when it CHANGES (mp_ai_look: never while an action is shown, since the game runs the scripts before it shows the action they
   belong to). The later one stands, until the next battle's load.
   How: every part is loaded, moved and skinned as before. The game draws a battle model's parts in one routine, 00684cc6 (skeleton,
   game object), which takes a bone's parts only while the bone's part count (+0x10 of its 0x1c bytes) is above 0. The model draw
   0042f3e8 calls it at three places. Those three calls come here: the hidden bones' counts are 0 around the game's routine and put
   back right after it. So everybody else (the skins, the HP bars, the freeing of the model) always sees the full counts.
   Which enemy: the caller's own argument, the actor, at its frame's +8; checked against the skeleton it hands over. Enemies of one
   type share one model, so the model alone would not do. The model must be the loaded one of a type (a frog's is not).
   Nothing is patched before the first parts.ini of a battle is taken. FFNx (1.24.3's source; the installed 1.26's code) reads the
   first call's address once at its start and never uses it, and changes none of the three calls. */
#define MP_FILE                 "parts.ini"
#define MP_LOOKS                16
#define MP_BONES                100          /* a part's file is named by the bone's two digits (005e11cc) */
#define MP_BONE_NONE            66           /* its file would be `da`, the animations' */
#define MP_FILE_MOST            0x10000u
#define MP_LOG_MOST             300

struct mp_set {
    int on, ai_byte;                    /* ai_byte: the byte in the actor's 0x80, -1 none */
    DWORD given;                        /* the looks the file has, a bit each; look 0 always */
    DWORD hide[MP_LOOKS][(MP_BONES + 31) / 32];
};

/* MODEL PARTS PURE BEGIN  (no Win32 call, no address: tested natively) */
/* The bone of a part's two letters (am = 0), or -1. */
static int mp_bone(const char *p, const char *end)
{
    int a, b, bone;

    if (end - p != 2 || (a = enemies_letter(p[0])) < 0 || (b = enemies_letter(p[1])) < 0)
        return -1;
    bone = a * 26 + b - 12;
    return bone < 0 || bone >= MP_BONES || bone == MP_BONE_NONE ? -1 : bone;
}

/* parts.ini's `size` characters taken into *set. What is wrong (*at_line its line; the set is then off), or NULL. */
static const char *mp_parse(char *text, DWORD size, struct mp_set *set, int *at_line)
{
    char *line, *end, *file_end = text + size;
    DWORD hidden = 0, n;
    int look = -1, section = 0, k, i;

    set->on = 0;
    set->ai_byte = -1;
    set->given = 0;
    for (k = 0; k < MP_LOOKS; k++)
        for (i = 0; i < (MP_BONES + 31) / 32; i++)
            set->hide[k][i] = 0;
    *at_line = 0;
    if (size >= 3 && (BYTE)text[0] == 0xef && (BYTE)text[1] == 0xbb && (BYTE)text[2] == 0xbf)
        text += 3;
    for (line = text; line < file_end; line = end + 1) {
        char *start = line, *stop, *equals, *key_end, *value, *p, *word_end;

        for (end = line; end < file_end && *end != '\n'; end++)
            ;
        ++*at_line;
        for (stop = start; stop < end && *stop != ';' && *stop != '#'; stop++)
            ;
        trim(&start, &stop);
        if (start == stop)
            continue;
        if (*start == '[') {
            p = start + 1;
            section = 0;
            look = -1;
            if (stop[-1] == ']' && word_is(p, stop - 1, "parts")) {
                section = 1;
                continue;
            }
            if (stop[-1] != ']' || stop - p < 6 || !word_is(p, p + 4, "look") || !is_space(p[4]))
                return "a section is [parts] or [look N]";
            for (p += 4; is_space(*p); p++)
                ;
            for (word_end = p; word_end < stop - 1 && *word_end >= '0' && *word_end <= '9'; word_end++)
                ;
            if (word_end != stop - 1 || word_end - p < 1 || word_end - p > 2 || !parse_number(&p, stop - 1, &n) || n >= MP_LOOKS)
                return "a look is a number, 0 to 15";
            if (set->given >> n & 1)
                return "this look is given twice";
            section = 2;
            look = (int)n;
            set->given |= 1u << n;
            continue;
        }
        for (equals = start; equals < stop && *equals != '='; equals++)
            ;
        if (equals == stop)
            return "this line is no section and no key = value";
        key_end = equals;
        value = equals + 1;
        trim(&start, &key_end);
        trim(&value, &stop);
        if (section == 1 && word_is(start, key_end, "ai_byte")) {
            if (set->ai_byte >= 0)
                return "ai_byte is given twice";
            p = value;
            if (stop - p > 2 && p[0] == '0' && (p[1] | 0x20) == 'x')
                p += 2;
            for (n = 0, k = 0; p < stop && k < 5 && hex_digit(*p) >= 0; p++, k++)
                n = n * 16 + (DWORD)hex_digit(*p);
            if (!k || p != stop || n > 0x3f8 || (n & 7))
                return "ai_byte is an address of the enemy's own AI memory: 0000 to 03f8, in steps of 8";
            set->ai_byte = (int)(n >> 3);
        } else if (section == 2 && word_is(start, key_end, "hide")) {
            if (hidden >> look & 1)
                return "hide is given twice for this look";
            hidden |= 1u << look;
            if (word_is(value, stop, "none"))
                continue;
            for (i = 0, p = value; (word_end = next_word(&p, stop)) != NULL; p = word_end, i++) {
                int bone = mp_bone(p, word_end);

                if (bone < 0)
                    return "hide takes the parts' two letters as their files are named, am (bone 0) to eh (bone 99), not da; or none";
                set->hide[look][bone / 32] |= 1u << (bone % 32);
            }
            if (!i)
                return "hide is empty: the parts' two letters, or none";
        } else
            return section == 1 ? "[parts] takes ai_byte only" : section == 2 ? "a look takes hide only" : "a key before the first section";
    }
    *at_line = 0;
    if (!set->given)
        return "no [look N] in it";
    set->given |= 1;
    set->on = 1;
    return NULL;
}
/* MODEL PARTS PURE END */

#define MP_FN_PARTS             0x00684cc6u  /* (skeleton, game object): draws every bone's parts; nobody uses a result */
#define MP_FN_MODEL             0x0042f3e8u  /* (actor): the caller of the three */
#define MP_ADDR_MODE            0x009aad64u  /* dword: the battle loop's mode: below 4 a battle is set up, 8 an action is shown (0041c0bb) */
#define MP_AI_OWN               BAT(A4, 0x009ab4ecu)   /* the AI's own memory, 0x80 per actor (005d7df2); cleared as a formation is set up (005d0706) */
#define MP_MODEL_IDS            MT(T8, 0x00bf2038u)    /* by model slot: the enemy's model number + 0x14 (0042a16b) */
#define MP_BONE_SIZE            0x1cu
static const DWORD mp_sites[3] = { 0x00430212u, 0x00430237u, 0x00430258u };

static struct mp_set mp_sets[ENEMIES_POOL_COUNT];
static char mp_folder[ENEMIES_POOL_COUNT][ENEMIES_NAME_MAX + 1];    /* whose parts.ini mp_sets holds */
static BYTE mp_checked[ENEMIES_POOL_COUNT];
static BYTE mp_look[BATTLE_ACTORS], mp_ai_seen[BATTLE_ACTORS];
static DWORD mp_said[BATTLE_ACTORS];     /* a look the file does not have, said once a battle */
static int mp_state;                    /* 0 not tried, 1 the three calls are ours, -1 they are not the game's */
static int mp_fresh;                    /* a load has begun: every folder is read again */
static LONG mp_logged;

static BOOL mp_say(void)
{
    return InterlockedIncrement(&mp_logged) <= MP_LOG_MOST;
}

/* The pool number of actor's model (0-10), when it is the loaded model of an enemy type that has a parts.ini in use; else -1. */
static int mp_actor_set(int actor)
{
    DWORD model, slot, last = mt_model_slots > MT_MODEL_SLOTS_GAME ? 3 + EN_TYPES_MOST : 3 + EN_TYPES_GAME;
    int index;

    if (mp_state != 1 || actor < 0 || actor >= battle_limits_actor_cap() || actor >= BATTLE_ACTORS)
        return -1;
    model = *(const DWORD *)(BS_ADDR_ACTOR_MODEL + (DWORD)actor * BS_ACTOR_STRIDE);
    if (!model)
        return -1;
    for (slot = 3; slot < last; slot++)
        if (*(const DWORD *)(BS_ADDR_MODEL_SLOTS + slot * 4) == model) {
            index = *(const int *)(MP_MODEL_IDS + slot * 4) - 0x14 - ENEMIES_POOL_FIRST;
            return index >= 0 && index < ENEMIES_POOL_COUNT && mp_sets[index].on ? index : -1;
        }
    return -1;
}

/* `effect` 0: the AI's byte asks. */
static void mp_ask(int actor, int index, int look, DWORD effect)
{
    char by[24];

    if (effect)
        wsprintfA(by, "effect %04lx", effect);
    else
        lstrcpyA(by, "its AI");
    if (look < 0 || look >= MP_LOOKS || !(mp_sets[index].given >> look & 1)) {
        DWORD bit = 1u << (look < 0 || look >= MP_LOOKS ? 31 : look);

        if (!(mp_said[actor] & bit) && mp_say())
            log_line("model_parts: actor %d (%s): %s asks for look %d, which %s does not have: look %d stays", actor, mp_folder[index], by, look, MP_FILE, mp_look[actor]);
        mp_said[actor] |= bit;
        return;
    }
    if (mp_look[actor] == look)
        return;
    mp_look[actor] = (BYTE)look;
    if (mp_say())
        log_line("model_parts: actor %d (%s): look %d (%s)", actor, mp_folder[index], look, by);
}

/* The AI's byte of an actor whose set is `index`: only a change counts. */
static void mp_ai_look(int actor, int index)
{
    BYTE now;

    if (mp_sets[index].ai_byte < 0)
        return;
    now = *(const BYTE *)(MP_AI_OWN + (DWORD)actor * 0x80 + (DWORD)mp_sets[index].ai_byte);
    if (now == mp_ai_seen[actor])
        return;
    mp_ai_seen[actor] = now;
    mp_ask(actor, index, now, 0);
}

/* An action has been shown (waves_masks_hook, 0041c647): what its scripts wrote counts now, before the next one is shown. */
static void mp_after_action(void)
{
    int actor, index;

    if (mp_state != 1)
        return;
    for (actor = 4; actor < battle_limits_actor_end() && actor < BATTLE_ACTORS; actor++)
        if ((index = mp_actor_set(actor)) >= 0)
            mp_ai_look(actor, index);
}

/* An effect script's `parts` line (native_events). who: 0 the caster, 1 the targets, 2 all. */
static void mp_effect_look(int look, int who, int caster, unsigned targets, DWORD effect)
{
    int actor, index;

    if (mp_state != 1)
        return;
    for (actor = 0; actor < battle_limits_actor_end() && actor < BATTLE_ACTORS; actor++)
        if ((who == 2 || (who == 1 ? targets >> actor & 1 : actor == caster)) && (index = mp_actor_set(actor)) >= 0)
            mp_ask(actor, index, look, effect);
}

/* The parts the file names that the model does not have: one line a battle. */
static void mp_check(int index, const BYTE *skeleton)
{
    const struct mp_set *set = &mp_sets[index];
    const BYTE *nodes = *(BYTE *const *)(skeleton + 0x14);
    int bones = *(const int *)(skeleton + 0x10), bone, look, n = 0;
    char list[64];

    mp_checked[index] = 1;
    list[0] = 0;
    for (bone = 0; bone < MP_BONES; bone++) {
        DWORD named = 0;

        for (look = 0; look < MP_LOOKS; look++)
            named |= set->hide[look][bone / 32] >> (bone % 32) & 1;
        if (named && (bone >= bones || *(const int *)(nodes + (DWORD)bone * MP_BONE_SIZE + 0x10) < 1) && n++ < 12) {
            char two[4] = { ' ', (char)('a' + (bone + 12) / 26), (char)('a' + (bone + 12) % 26), 0 };

            lstrcatA(list, two);
        }
    }
    if (n && mp_say())
        log_line("model_parts: enemies\\%s\\model\\%s names %d part(s) the model does not have:%s%s", mp_folder[index], MP_FILE, n, list, n > 12 ? " ..." : "");
}

/* In place of the game's three calls of 00684cc6. */
static void __cdecl mp_draw_hook(BYTE *skeleton, DWORD object)
{
    const DWORD *own = __builtin_frame_address(0);
    DWORD caller = own[0], mode;
    struct { int *count, was; } held[MP_BONES];
    int actor = -1, index = -1, n = 0, bone, bones;
    BYTE *nodes;
    const DWORD *hide;

    if (skeleton && caller > (DWORD)own && caller - (DWORD)own < 0x1000 && !(caller & 3))
        actor = *(const int *)(caller + 8);     /* 0042f3e8's own argument: its frame is the one saved here */
    if (actor >= 0 && (index = mp_actor_set(actor)) >= 0 &&
        *(BYTE *const *)(*(const DWORD *)(BS_ADDR_ACTOR_MODEL + (DWORD)actor * BS_ACTOR_STRIDE) + 4) != skeleton)
        index = -1;
    if (index >= 0 && (nodes = *(BYTE *const *)(skeleton + 0x14)) != NULL) {
        mode = *(const DWORD *)MP_ADDR_MODE;
        if (mode >= 4 && mode != 8)
            mp_ai_look(actor, index);
        if (!mp_checked[index])
            mp_check(index, skeleton);
        hide = mp_sets[index].hide[mp_look[actor]];
        bones = *(const int *)(skeleton + 0x10);
        for (bone = 0; bone < bones && bone < MP_BONES; bone++)
            if (hide[bone / 32] >> (bone % 32) & 1) {
                held[n].count = (int *)(nodes + (DWORD)bone * MP_BONE_SIZE + 0x10);
                held[n].was = *held[n].count;
                *held[n++].count = 0;
            }
    }
    ((void (__cdecl *)(BYTE *, DWORD))MP_FN_PARTS)(skeleton, object);
    while (n > 0) {
        n--;
        *held[n].count = held[n].was;
    }
}

/* The three calls, once, with the first parts.ini taken: all of them or none. */
static void mp_install(void)
{
    static const BYTE model[] = { 0x55, 0x8b, 0xec, 0x81, 0xec, 0x7c, 0x02, 0x00, 0x00 };
    static const BYTE before[] = { 0x8b, 0x45, 0xd4, 0x50, 0x8b, 0x8d, 0x6c, 0xff, 0xff, 0xff, 0x51, 0xe8 };
    static const BYTE after[] = { 0x83, 0xc4, 0x08 };
    static const BYTE parts[] = { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x14, 0x83, 0x7d, 0x08, 0x00 };
    static const BYTE count[] = { 0x83, 0x7a, 0x10, 0x00, 0x7e, 0x5c };
    static const BYTE ids[] = { 0x83, 0xe8, 0x14, 0x5d, 0xc3 };
    DWORD bad = 0;
    int i;

    if (mp_state)
        return;
    mp_state = -1;
    if (!bytes_are(MP_FN_MODEL, model, sizeof model))
        bad = MP_FN_MODEL;
    else if (!bytes_are(MP_FN_PARTS, parts, sizeof parts))
        bad = MP_FN_PARTS;
    else if (!bytes_are(0x00684cffu, count, sizeof count))
        bad = 0x00684cffu;
    else if (!bytes_are(0x0042a178u, ids, sizeof ids))
        bad = 0x0042a178u;
    for (i = 0; i < 3 && !bad; i++)
        if (!bytes_are(mp_sites[i] - 11, before, sizeof before) || !bytes_are(mp_sites[i] + 5, after, sizeof after) ||
            mp_sites[i] + 5 + *(const DWORD *)(mp_sites[i] + 1) != MP_FN_PARTS)
            bad = mp_sites[i];
    if (bad) {
        log_line("model_parts: NOT on: the code at %08lx is not the game's: every part of every model is drawn", bad);
        return;
    }
    for (i = 0; i < 3; i++)
        if (!patch_call(mp_sites[i], MP_FN_PARTS, mp_draw_hook)) {
            while (i-- > 0)
                patch_call(mp_sites[i], (DWORD)mp_draw_hook, (void *)MP_FN_PARTS);
            log_line("model_parts: NOT on (see the line above): every part of every model is drawn");
            return;
        }
    mp_state = 1;
    log_line("model_parts: on: parts are left out around the game's three draw calls (%08lx %08lx %08lx)", mp_sites[0], mp_sites[1], mp_sites[2]);
}

/* load_scene_hook, as a load begins (a `next` formation's too: every enemy is another). */
static void mp_new_battle(void)
{
    int i;

    for (i = 0; i < BATTLE_ACTORS; i++) {
        mp_look[i] = mp_ai_seen[i] = 0;
        mp_said[i] = 0;
    }
    mp_fresh = 1;
}

/* load_scene_hook, after each call of the loader: the folders the pool's numbers have now, each one's parts.ini read once a load. */
static void mp_sync(void)
{
    char name[96], *text;
    const char *problem, *from;
    DWORD size;
    int i, k, looks, at_line, fresh = mp_fresh;

    if (!enemies_live)
        return;
    mp_fresh = 0;
    for (i = 0; i < ENEMIES_POOL_COUNT; i++) {
        struct mp_set *set = &mp_sets[i];

        if (!fresh && !lstrcmpA(mp_folder[i], enemies_models[i]))
            continue;
        lstrcpynA(mp_folder[i], enemies_models[i], sizeof mp_folder[i]);
        set->on = 0;
        mp_checked[i] = 0;
        if (!mp_folder[i][0])
            continue;
        wsprintfA(name, "%s\\%s\\model\\%s", ENEMIES_FOLDER_NAME, mp_folder[i], MP_FILE);
        text = om_model_text(i, name, &size, &from);        /* (option models) */
        if (!text)
            continue;
        at_line = 0;
        problem = size > MP_FILE_MOST ? "a file above 64 KB" : mp_parse(text, size, set, &at_line);
        VirtualFree(text, 0, MEM_RELEASE);
        if (problem) {
            if (mp_say())
                log_line("model_parts: %s line %d: %s: the file is not used, every part is drawn", name, at_line, problem);
            continue;
        }
        for (k = looks = 0; k < MP_LOOKS; k++)
            looks += set->given >> k & 1;
        if (mp_say()) {
            if (set->ai_byte >= 0)
                log_line("model_parts: %s: %d look(s); AI byte %04x", name, looks, set->ai_byte * 8);
            else
                log_line("model_parts: %s: %d look(s); no AI byte (effect lines only)", name, looks);
        }
        mp_install();
    }
}

/* (option models) Pool number `index`'s figure comes from the other place from now on: its parts.ini read again. */
static void mp_again(int index)
{
    mp_folder[index][0] = 0;
    mp_sync();
}
