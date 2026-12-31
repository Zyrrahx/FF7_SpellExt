/* magic_rows.inc - (magic rows) the order of the spell file's spells in the Magic list. It belongs to order_slots_hook.

   The game gives Fire, Fire2, Fire3 a row of their own, each always in its column. The same for new spells: a FAMILY is two
   or more spells of one Magic-order group that one materia teaches (by the spells' `materia` lines and the materia file's
   `spells` lines alike), in the order of the levels, or that have the same `family = NAME`, in file order. It has rows of
   its own, three to a row; a spell the character has not leaves its place blank, a row without any is not shown. The
   others (`family = none`, and all without company) follow the families of their group, three to a row, in file order.

   Which spells are a family is worked out from the files alone, once after each reading, never from a character: the same
   for everybody, whoever teaches the spell to him. A spell that several materia teach belongs to the first in its line
   that teaches another spell of its group too (the materia file's come after the line's own); left without company there,
   it goes on to the next. The masters teach everything and make no family. */

static WORD *magic_plan;            /* the Magic spells as they are listed: indexes into spells, families first, then the others */
static int magic_plan_count;
static BOOL magic_plan_due;         /* a file was read: magic_plan_make at the next rebuild */

/* load_spells: room for `count` spells, 0: none. FALSE: no memory. */
static BOOL magic_plan_room(int count)
{
    if (magic_plan)
        VirtualFree(magic_plan, 0, MEM_RELEASE);
    magic_plan = NULL;
    magic_plan_count = 0;
    magic_plan_due = TRUE;
    if (count)
        magic_plan = VirtualAlloc(NULL, (SIZE_T)count * sizeof *magic_plan, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    return !count || magic_plan;
}

/* The lowest level at which a materia teaches the spell. */
static int family_level(const struct spell *spell, BYTE materia)
{
    int g, level = 255;

    for (g = 0; g < spell->grant_count; g++)
        if (spell->grant_materia[g] == materia && spell->grant_level[g] < level)
            level = spell->grant_level[g];
    return level;
}

/* Can the spell's materia number `g` make a family: no master, not named before in the line, and it reaches that level? */
static BOOL family_materia(const struct spell *spell, int g)
{
    BYTE materia = spell->grant_materia[g];
    int digit = materia_digit(materia), k;

    for (k = 0; k < g; k++)
        if (spell->grant_materia[k] == materia)
            return FALSE;
    return digit >= 0 && digit != MASTER_COMMAND && digit != MASTER_MAGIC && digit != MASTER_SUMMON &&
           materia_level(materia, 0xffffffu) >= family_level(spell, materia);
}

/* The first of the spell's materia from number `g` on that teaches another spell of its group too; grant_count: none. */
static int family_pick(const struct spell *spell, int g, const WORD *teaches)
{
    for (; g < spell->grant_count; g++)
        if (family_materia(spell, g) && teaches[spell->grant_materia[g]] > 1)
            break;
    return g;
}

/* Does the materia line decide about this spell? */
static BOOL family_by_materia(const struct spell *spell)
{
    return !spell->is_summon && !spell->family_none && !spell->family_name[0];
}

static BOOL same_family(const struct spell *a, const struct spell *b)
{
    int k;

    if (a->is_summon || b->is_summon || a->family_none || b->family_none || spell_order_group(a) != spell_order_group(b))
        return FALSE;
    if (!a->family_name[0] && !b->family_name[0])
        return a->family_pick < a->grant_count && b->family_pick < b->grant_count &&
               a->grant_materia[a->family_pick] == b->grant_materia[b->family_pick];
    for (k = 0; k < FAMILY_NAME_ROOM - 1 && a->family_name[k] == b->family_name[k] && a->family_name[k]; k++)
        ;
    return a->family_name[k] == b->family_name[k];
}

__attribute__((optimize("no-tree-loop-distribute-patterns")))       /* (no memset from its loops: this DLL has no C library) */
static void magic_plan_make(void)
{
    static WORD teaches[3][256], members[3][256];      /* spells of a group: those a materia teaches, those that belong to it */
    char said[900];
    int i, k, g, n = 0, first, families = 0, length = 0;
    BOOL moved;

    magic_plan_due = FALSE;
    magic_plan_count = 0;
    if (!magic_plan)
        return;
    for (g = 0; g < 3; g++)
        for (i = 0; i < 256; i++)
            teaches[g][i] = members[g][i] = 0;
    for (i = 0; i < spell_count; i++) {
        spells[i].family = 0;
        for (g = 0; g < spells[i].grant_count && family_by_materia(&spells[i]); g++)
            if (family_materia(&spells[i], g))
                teaches[spell_order_group(&spells[i])][spells[i].grant_materia[g]]++;
    }
    for (i = 0; i < spell_count; i++) {
        struct spell *spell = &spells[i];

        g = spell_order_group(spell);
        spell->family_pick = (BYTE)(family_by_materia(spell) ? family_pick(spell, 0, teaches[g]) : spell->grant_count);
        if (spell->family_pick < spell->grant_count)
            members[g][spell->grant_materia[spell->family_pick]]++;
    }
    do {                                /* each step takes a spell further along its line, so it ends */
        moved = FALSE;
        for (i = 0; i < spell_count; i++) {
            struct spell *spell = &spells[i];

            g = spell_order_group(spell);
            if (spell->family_pick >= spell->grant_count || members[g][spell->grant_materia[spell->family_pick]] > 1 ||
                (k = family_pick(spell, spell->family_pick + 1, teaches[g])) >= spell->grant_count)
                continue;
            members[g][spell->grant_materia[spell->family_pick]]--;
            members[g][spell->grant_materia[k]]++;
            spell->family_pick = (BYTE)k;
            moved = TRUE;
        }
    } while (moved);
    for (i = 0; i < spell_count; i++) {
        const struct spell *head = &spells[i];

        if (head->is_summon || head->family)
            continue;
        for (first = n, k = i; k < spell_count; k++) {
            int at = n;

            if (!same_family(head, &spells[k]))
                continue;
            if (!head->family_name[0]) {        /* by level; the same level: file order */
                BYTE materia = head->grant_materia[head->family_pick];

                for (; at > first && family_level(&spells[magic_plan[at - 1]], materia) > family_level(&spells[k], materia); at--)
                    magic_plan[at] = magic_plan[at - 1];
            }
            magic_plan[at] = (WORD)k;
            n++;
        }
        if (n - first < 2) {
            n = first;
            continue;
        }
        families++;
        for (k = first; k < n; k++)
            spells[magic_plan[k]].family = (WORD)families;
        for (k = first; k < n && length < (int)sizeof said - 80; k++)
            length += wsprintfA(said + length, "%s%u", k > first ? " " : families > 1 ? "; " : "", spells[magic_plan[k]].id);
        if (length < (int)sizeof said - 80)
            length += head->family_name[0] ? wsprintfA(said + length, " (family %s)", head->family_name)
                                           : wsprintfA(said + length, " (materia %u)", head->grant_materia[head->family_pick]);
    }
    for (i = 0; i < spell_count; i++)
        if (!spells[i].is_summon && !spells[i].family)
            magic_plan[n++] = (WORD)i;
    magic_plan_count = n;
    if (families)
        log_line("magic list: %d families, each with rows of its own: %s%s", families, said, length < (int)sizeof said - 80 ? "" : " ...");
}

/* A place of the list: spell `i`, or blank (-1). */
static void magic_place(struct list_entry *entry, int i)
{
    int k;

    entry->id = i < 0 ? NO_SPELL : spells[i].id;
    for (k = 0; k < 8; k++)
        entry->image[k] = i < 0 && !k ? 0xff : 0;
    if (i < 0)
        return;
    entry->image[1] = slot_mp_byte(spells[i].record);
    entry->image[2] = (BYTE)(spell_support[i].all_uses + mega_all_uses);
    entry->image[3] = spell_support[i].quadra_count;
    entry->image[4] = spell_support[i].quadra_uses;
    entry->image[5] = spells[i].record[REC_TARGET_FLAGS];
    entry->image[7] = spell_support[i].flags;
}

/* The new spells of the group that comes at `position`, from place n of the list on (the start of a row): the character
   being rebuilt has them. Returns the place after them, again the start of a row. A shown row holds a spell he has, so
   list_capacity has room for every row. */
static int magic_rows_add(struct list_entry *list, int n, const BYTE *positions, int position, int *added)
{
    int i, k, row, end;

    for (i = 0; spell_support && i < magic_plan_count; i = end) {
        int family = spells[magic_plan[i]].family;

        for (end = i + 1; family && end < magic_plan_count && spells[magic_plan[end]].family == family; end++)
            ;
        if (positions[spell_order_group(&spells[magic_plan[i]])] != position)
            continue;
        if (!family) {
            if (n < list_capacity && spell_granted(magic_plan[i])) {
                magic_place(&list[n++], magic_plan[i]);
                ++*added;
            }
            continue;
        }
        for (row = i; row < end; row += MAGIC_COLUMNS) {
            for (k = row; k < row + MAGIC_COLUMNS && k < end && !spell_granted(magic_plan[k]); k++)
                ;
            if (k == row + MAGIC_COLUMNS || k == end || n > list_capacity - MAGIC_COLUMNS)
                continue;
            for (k = row; k < row + MAGIC_COLUMNS; k++) {
                BOOL has = k < end && spell_granted(magic_plan[k]);

                magic_place(&list[n++], has ? magic_plan[k] : -1);
                *added += has;
            }
        }
    }
    while (n % MAGIC_COLUMNS)
        magic_place(&list[n++], -1);
    return n;
}
