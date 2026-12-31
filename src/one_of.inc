/* one_of.inc - (one of) `one_of = ID[:WEIGHT] ...` for a spell or summon of the spells file: one of up to eight other spells of that
   file is drawn at each cast and carried out in its place. Included after summon_list.inc.

   The draw is in action_setup_hook, which every cast passes once, before its record, effect, cameras and words are chosen: an action
   is built once and then wholly shown, so picture, name and damage are always of the same spell. The drawn spell replaces the attack
   ID (action[0xb], and action[0x26] for the name bar). action[4] is not touched: the slot with its uses, MP Turbo and support
   materia, the Mime and the counters go by it, so they stay with the spell that was cast, and a Mime draws anew. Quadra Magic
   repeats inside one action: one draw.
   No byte of the game is changed and nothing is hooked for it. A spell without the key takes no random number.
   Whether the named spells can be cast by themselves is for their own `materia` line. */

#define ONE_OF_FN_RANDOM        0x005c8bdcu  /* FUN_005c8bdc(n): 0 to n - 1, one byte of the game's random numbers (n: 256 at most) */
#define ONE_OF_WEIGHT_MAX       100
#define ONE_OF_TOTAL_MAX        256

static BOOL parse_number(char **p, const char *end, DWORD *out);
static char *next_word(char **p, char *end);

/* The key's value. NULL, or what is wrong with it (the spell is then kept without the key). */
static const char *one_of_value(struct spell *spell, char *value, char *end)
{
    WORD ids[ONE_OF_MOST];
    BYTE weights[ONE_OF_MOST];
    char *p = value, *word_end;
    int count = 0, total = 0, k;

    spell->form_given = spell->form_count = 0;      /* (given twice: the last line counts) */
    while ((word_end = next_word(&p, end)) != NULL) {
        DWORD id, weight = 1;

        if (count == ONE_OF_MOST)
            return "one_of takes 8 spells at most";
        if (!parse_number(&p, word_end, &id) || id < EXT_FIRST_ID || id > EXT_LAST_ID)
            return "one_of takes spells of this file, 3000 to 65534, each as ID or ID:WEIGHT";
        if (p < word_end && *p == ':') {
            p++;
            if (!parse_number(&p, word_end, &weight) || weight < 1 || weight > ONE_OF_WEIGHT_MAX)
                return "a weight in one_of is a number from 1 to 100";
        }
        if (p != word_end)
            return "one_of takes spells of this file, 3000 to 65534, each as ID or ID:WEIGHT";
        ids[count] = (WORD)id;
        weights[count++] = (BYTE)weight;
        total += (int)weight;
        p = word_end;
    }
    if (!count)
        return "one_of needs the numbers of one or more spells of this file";
    if (total > ONE_OF_TOTAL_MAX)
        return "the weights in one_of are more than 256 together";
    for (k = 0; k < count; k++) {
        spell->form_id[k] = ids[k];
        spell->form_weight[k] = weights[k];
    }
    spell->form_given = spell->form_count = (BYTE)count;
    return NULL;
}

/* The whole file is read: a named spell that is not there, is the spell itself or has the key too is left out, one line a spell. */
static void one_of_settle(void)
{
    int i, k, kept, form;

    for (i = 0; i < spell_count; i++) {
        struct spell *spell = &spells[i];
        char left[ONE_OF_MOST * 40];
        int n = 0;

        if (!spell->form_given)
            continue;
        left[0] = 0;
        for (k = kept = 0; k < spell->form_given; k++) {
            const char *why;

            form = ext_index(spell->form_id[k]);
            why = form < 0 ? "not in the file" : form == i ? "the spell itself" : spells[form].form_given ? "has one_of itself" : NULL;
            if (why) {
                n += wsprintfA(left + n, "%s %u (%s)", n ? "," : "", spell->form_id[k], why);
                continue;
            }
            spell->form_id[kept] = spell->form_id[k];
            spell->form_weight[kept++] = spell->form_weight[k];
        }
        spell->form_count = (BYTE)kept;
        if (n)
            log_line("one_of: spell %u: left out:%s%s", spell->id, left,
                     kept ? "; one of the others is drawn" : "; none is left, it is cast as its own lines say");
    }
}

/* A cast of attack `id`: which of its spells is carried out, an index into `spells`, or -1 (no key: itself). */
static int one_of_draw(int actor, int id)
{
    int index = ext_index(id), total = 0, k, r;
    const struct spell *spell;

    if (index < 0 || !spells[index].form_count)
        return -1;
    spell = &spells[index];
    for (k = 0; k < spell->form_count; k++)
        total += spell->form_weight[k];
    r = ((int (__cdecl *)(int))ONE_OF_FN_RANDOM)(total);
    for (k = 0; k < spell->form_count - 1 && r >= spell->form_weight[k]; k++)
        r -= spell->form_weight[k];
    log_line("one_of: actor %d's spell %d: drew %u (%d of %d)", actor, id, spell->form_id[k], k + 1, spell->form_count);
    return ext_index(spell->form_id[k]);
}

/* The record the game is given: the drawn spell's, with the MP cost and the target byte of the spell that was cast. */
static const BYTE *one_of_record(int id, int form)
{
    static BYTE record[ATTACK_RECORD_SIZE] __attribute__((aligned(4)));     /* (index_reaching) */
    const BYTE *asked = ext_record(id);

    copy_bytes(record, spells[form].record, ATTACK_RECORD_SIZE);
    copy_bytes(record + REC_MP_COST, asked + REC_MP_COST, 2);
    record[REC_TARGET_FLAGS] = asked[REC_TARGET_FLAGS];
    return record;
}
