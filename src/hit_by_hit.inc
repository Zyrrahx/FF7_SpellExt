/* hit_by_hit.inc - (hit by hit) a spell or summon of the spells file whose several hits differ:
       hit_elements  = none, holy      the 1st hit's element, the 2nd's, ... (as a limit's key of that name)
       hit_strengths = 70, 230         their strengths
       status_hits   = 1               the hits that carry the spell's statuses; without the line every hit does
       status_from   = 0x17            the statuses are those of this attack of the kernel (0x17 DeSpell), as the running game has it
   Included just before apply_key, which reads the lines through hbh_key. Without a spell that has one of them nothing here runs. No place of
   the game's code is changed: hit_target_hook, in front of FUN_005da5da (the one call, 005d9e12), sets the action's words before a hit and
   puts back what they held after it, so the hit loop, the next hit, counters and AI scripts find what the record's set-up left.
   Read from the code: FUN_005da5da and all under it read these afresh at each hit: action[0x11] element, [0x12] strength, [0x1b] special
   flags (bit clear = on; 0x80 "ignores status defence"), [0x20] [0x21] [0x22] statuses put on, taken off, toggled, [0x23] their chance.
   Which hit it is: action[0x3f] has the hits of a group, action[0x2c] counts them down, for the cast itself, for what a Reflect sent on and
   for each further cast of a Quadra Magic alike; so every group begins with hit 1, and with or without hits_on_every_target.
   status_from: the attack's own list, mode and chance go in through the game's FUN_005ca766, as its set-up FUN_005c94d3 does it, and its
   flag 0x80 goes with them: New Threat 2.0's DeSpell has it on (no immunity counts), the original's off. With it on the game leaves the
   target's element out of that hit too (00433887). Read at each hit from the kernel's table, so a mod's kernel is followed.
   One bad line, or lists that do not fit the spell's hits: one line in the log, and the spell has none of the four keys. */
#define HBH_ELEMENT             0x11
#define HBH_POWER               0x12
#define HBH_SPECIAL             0x1b
#define HBH_STATUS              0x20         /* and 0x21, 0x22; 0x23 the chance */
#define HBH_HITS_LEFT           0x2c
#define HBH_OWN_DEFENCE         0x80         /* of the special flags */
#define HBH_CERTAIN             0xfc
#define ADDR_ROUNDS_USED        0x009aeaa0u  /* (hit_rounds.inc's) int: the action's results so far */
#define HBH_FN_STATUS           0x005ca766u  /* (record byte 0x11, status dword), cdecl */
#define HBH_LINES               60           /* log lines of one reading of the file: one a hit, whatever the number of targets */
#define HBH_NOT_USED            ": hit_elements, hit_strengths, status_hits and status_from of this spell are not used"

static int hbh_spells;                  /* spells with one of the keys, all in order */
static int hbh_lines, hbh_said;         /* hbh_said: 1 + the hit whose line was the last one of this action */
static struct {
    int live;                           /* a hit of such a spell is being worked out */
    int bare;                           /* ... that carries no statuses */
    int kept[7];                        /* the action's words before it: 11 12 1b 20 21 22 23 */
} hbh;
static const BYTE hbh_words[7] = { HBH_ELEMENT, HBH_POWER, HBH_SPECIAL, HBH_STATUS, HBH_STATUS + 1, HBH_STATUS + 2, HBH_STATUS + 3 };

/* The four keys. FALSE: another key. *problem: NULL, or what is wrong. */
static BOOL hbh_key(struct spell *spell, char *key, char *key_end, char *value, char *end, const char **problem)
{
    int which = word_is(key, key_end, "hit_elements") ? 1 : word_is(key, key_end, "hit_strengths") ? 2 :
                word_is(key, key_end, "status_hits") ? 3 : word_is(key, key_end, "status_from") ? 4 : 0;
    static const char *const wrong[5] = { NULL,
        "hit_elements is one element for each hit, separated by commas, at most 32 (none, holy)" HBH_NOT_USED,
        "hit_strengths is one number from 0 to 255 for each hit, separated by commas, at most 32 (70, 230)" HBH_NOT_USED,
        "status_hits is the numbers of the hits that carry the statuses, from 1 to 32 (1 3)" HBH_NOT_USED,
        "status_from must be one attack of the kernel, 0 to 0x7f (0x17 DeSpell)" HBH_NOT_USED };
    char *piece = value, *p, *stop, *word_end;
    DWORD number;
    int n = 0;

    if (!which)
        return FALSE;
    *problem = NULL;
    if (!spell_file_reading) {
        *problem = "hit_strengths, status_hits and status_from are keys of the spells file: a limit has none";
        return TRUE;
    }
    *problem = wrong[which];
    if (which == 4) {
        p = value;
        if (!parse_number(&p, end, &number) || p != end || number > 0x7f)
            goto bad;
        spell->by_status_from = (BYTE)(number + 1);
        *problem = NULL;
        return TRUE;
    }
    if (which == 3)
        spell->by_status_hits = 0;
    for (;; piece = stop + 1) {
        for (stop = piece; stop < end && *stop != ','; stop++)
            ;
        p = piece;
        if ((word_end = next_word(&p, stop)) == NULL)
            goto bad;                           /* nothing between two commas, or no value */
        if (which == 1) {
            if (n == HIT_BY_HIT_MOST || !parse_flags(piece, stop, element_flags, 0xffff, &number))
                goto bad;
            spell->by_element[n++] = (WORD)number;
        } else if (which == 2) {
            if (n == HIT_BY_HIT_MOST || !parse_number(&p, word_end, &number) || p != word_end || number > 0xff || next_word(&p, stop))
                goto bad;
            spell->by_strength[n++] = (BYTE)number;
        } else {
            for (; word_end; word_end = next_word(&p, stop)) {
                if (!parse_number(&p, word_end, &number) || p != word_end || number < 1 || number > HIT_BY_HIT_MOST)
                    goto bad;
                spell->by_status_hits |= 1u << (number - 1);
            }
        }
        if (stop == end)
            break;
    }
    if (which == 1)
        spell->by_elements = (BYTE)n;
    else if (which == 2)
        spell->by_strengths = (BYTE)n;
    *problem = NULL;
    return TRUE;
bad:
    spell->by_bad = 1;
    return TRUE;
}

/* The status change of kernel attack `id`, if it has a plain one: a list, and a mode. Bit 31 is the game's other use of the field. */
static const BYTE *hbh_status_record(int id)
{
    const BYTE *record = kernel_record(id);
    DWORD mask = *(const DWORD *)(record + REC_STATUS);

    return mask && !(mask & 0x80000000u) && record[REC_STATUS_CHANGE] >> 6 < 3 ? record : NULL;
}

/* The spells file has been read: what the keys say is held against each spell's own number of hits. */
static void hbh_loaded(void)
{
    static const BYTE head[] = { 0x55, 0x8b, 0xec, 0x83, 0xec, 0x08, 0x8b, 0x45, 0x08, 0xc1, 0xe8, 0x06, 0x89, 0x45, 0xfc, 0x8b, 0x0d, 0x0c, 0xce, 0x99, 0x00 };
    static const BYTE tail[] = { 0x8b, 0x15, 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x45, 0xf8, 0x89, 0x82, 0x8c, 0x00, 0x00, 0x00, 0x8b, 0x4d, 0xfc, 0x8b, 0x15,
                                 0x0c, 0xce, 0x99, 0x00, 0x8b, 0x45, 0x0c, 0x89, 0x84, 0x8a, 0x80, 0x00, 0x00, 0x00, 0x8b, 0xe5, 0x5d, 0xc3 };
    char list[24 * 8 + 8];
    int i, n = 0;

    hbh_spells = hbh_lines = hbh.live = 0;
    list[0] = 0;
    for (i = 0; i < spell_count; i++) {
        struct spell *s = &spells[i];
        int hits = s->record[REC_ADDITIONAL_EFFECT] == 0 && s->record[REC_ADDITIONAL_MODIFIER] != 0xff ? s->record[REC_ADDITIONAL_MODIFIER] : 1;
        BOOL ok = TRUE;

        if (!s->by_bad && !s->by_elements && !s->by_strengths && !s->by_status_hits && !s->by_status_from)
            continue;
        if (s->by_bad) {
            ok = FALSE;                         /* its line has been said */
        } else if (hits < 2 && (s->by_elements || s->by_strengths || s->by_status_hits)) {
            log_line("spell %d has not several hits (additional_effect = 0, additional_modifier = 2 or more)" HBH_NOT_USED, s->id);
            ok = FALSE;
        } else if (s->by_elements > hits || s->by_strengths > hits || (hits < HIT_BY_HIT_MOST && s->by_status_hits >> hits)) {
            log_line("spell %d has %d hits: %s names more" HBH_NOT_USED, s->id, hits,
                     s->by_elements > hits ? "hit_elements" : s->by_strengths > hits ? "hit_strengths" : "status_hits");
            ok = FALSE;
        } else if (s->by_status_from && (!bytes_are(HBH_FN_STATUS, head, sizeof head) || !bytes_are(0x005ca7e1u, tail, sizeof tail))) {
            log_line("spell %d: status_from: the code at %08lx is not the game's" HBH_NOT_USED, s->id, (DWORD)HBH_FN_STATUS);
            ok = FALSE;
        }
        if (!ok) {
            s->by_elements = s->by_strengths = s->by_status_from = s->by_bad = 0;
            s->by_status_hits = 0;
            continue;
        }
        if (hbh_spells++ < 24)
            n += wsprintfA(list + n, " %u", s->id);
    }
    if (hbh_spells)
        log_line("hit by hit: %d spell(s) with hit_elements, hit_strengths, status_hits or status_from:%s%s", hbh_spells, list,
                 hbh_spells > 24 ? " ..." : "");
}

/* hit_target_hook, before the game's FUN_005da5da. Magic and Summon, whoever casts it and however (type 2, 3): not an enemy's own attack or
   an item, whose number can be a spell's. */
static void hbh_before_hit(int target)
{
    int *a, i, k, type;
    const struct spell *s;
    const BYTE *from = NULL;

    hbh.live = hbh.bare = 0;
    if (!hbh_spells || !(a = current_action()) || ((type = a[ACT_COMMAND_TYPE]) != 2 && type != 3) || (i = ext_index(a[ACT_ATTACK_ID])) < 0)
        return;
    s = &spells[i];
    if (!s->by_elements && !s->by_strengths && !s->by_status_hits && !s->by_status_from)
        return;
    k = a[ACT_TURN_HITS] >= 2 ? a[ACT_TURN_HITS] - a[HBH_HITS_LEFT] : 0;
    if (k < 0)
        return;
    for (i = 0; i < 7; i++)
        hbh.kept[i] = a[hbh_words[i]];
    hbh.live = 1;
    if (s->by_elements)                         /* the last one goes on for further hits */
        a[HBH_ELEMENT] = s->by_element[k < s->by_elements ? k : s->by_elements - 1];
    if (s->by_strengths)
        a[HBH_POWER] = s->by_strength[k < s->by_strengths ? k : s->by_strengths - 1];
    if (s->by_status_hits && (k >= HIT_BY_HIT_MOST || !(s->by_status_hits >> k & 1))) {
        hbh.bare = 1;
        a[HBH_STATUS] = a[HBH_STATUS + 1] = a[HBH_STATUS + 2] = 0;
        a[HBH_STATUS + 3] = HBH_CERTAIN;        /* no roll: with a strength of 0 a failed one is a miss */
    } else if (s->by_status_from && (from = hbh_status_record(s->by_status_from - 1)) != NULL) {
        ((void (__cdecl *)(int, DWORD))HBH_FN_STATUS)(from[REC_STATUS_CHANGE], *(const DWORD *)(from + REC_STATUS));
        a[HBH_SPECIAL] = (a[HBH_SPECIAL] & ~HBH_OWN_DEFENCE) | (*(const WORD *)(from + REC_SPECIAL) & HBH_OWN_DEFENCE);
    }
    if (*(const int *)ADDR_ROUNDS_USED == 0)
        hbh_said = 0;                           /* the action's first result */
    if (hbh_said != k + 1 && hbh_lines < HBH_LINES) {
        hbh_lines++;
        hbh_said = k + 1;
        log_line("hit by hit: spell %d, hit %d of %d (first on actor %d): element %04x, strength %d, statuses %08x on, %08x off, %08x toggled, chance %d%s%s",
                 a[ACT_ATTACK_ID], k + 1, a[ACT_TURN_HITS] >= 2 ? a[ACT_TURN_HITS] : 1, target, a[HBH_ELEMENT], a[HBH_POWER], a[HBH_STATUS],
                 a[HBH_STATUS + 1], a[HBH_STATUS + 2], a[HBH_STATUS + 3], from ? (a[HBH_SPECIAL] & HBH_OWN_DEFENCE) ? "; as the kernel's attack" : "; as the kernel's attack, no immunity counts" : "",
                 s->by_status_from && !hbh.bare && !from ? "; status_from: that attack changes no status: the spell's own list" : "");
    }
}

/* ... and after it (and the custom statuses' own step): the words as they were. */
static void hbh_after_hit(void)
{
    int *a, i;

    if (!hbh.live)
        return;
    hbh.live = hbh.bare = 0;
    a = current_action();
    for (i = 0; i < 7; i++)
        a[hbh_words[i]] = hbh.kept[i];
}

/* (custom status) The hit being worked out carries none of its spell's statuses. */
static BOOL hbh_bare_hit(void)
{
    return hbh.live && hbh.bare;
}
