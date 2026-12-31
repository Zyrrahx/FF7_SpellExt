/* hit_rounds_show.inc - (hit rounds) `FRAME hit round [sound=]` in an effect script: one whole round of the cast's hits, the next result
   of EVERY target at once. Included before native_next_begin; all else (the ring and the lists, results left at the end, a newer
   effect, another record's lists) is `hit next`'s own, which it runs on: only the order differs. The cast's results are put by
   rounds as the effect starts: every target's first, then every target's second, ..., within a round as the battle made them. So a
   round is the results from native_next.shown on with the same number, whatever the hits missed, bounced off or left alone.
   Without hits_on_every_target the hits are at random and a round is one more for each target that has one left. */
static BOOL native_next_live(void);
static BOOL native_next_room(int number, int spare);
static void native_next_show(int k);

/* native_next's lists by rounds: each result after all with a lower round number, else where it stood. */
static void native_round_order(void)
{
    int k, j;

    for (k = 0; k < native_next.count; k++) {
        BYTE entry = native_next.entry[k], target = native_next.target[k], round = 0;
        WORD number = native_next.number[k];

        for (j = 0; j < k; j++)         /* (those before it in the list are the ones before it in the battle) */
            round += native_next.target[j] == target;
        for (j = k; j > 0 && native_next.round[j - 1] > round; j--) {
            native_next.entry[j] = native_next.entry[j - 1];
            native_next.target[j] = native_next.target[j - 1];
            native_next.number[j] = native_next.number[j - 1];
            native_next.round[j] = native_next.round[j - 1];
        }
        native_next.entry[j] = entry;
        native_next.target[j] = target;
        native_next.number[j] = number;
        native_next.round[j] = round;
    }
}

/* A due `hit round` line at frame f: TRUE when its round is out (or there is none left). FALSE: the lists had room for a part only;
   the line goes on with the rest at the next frame, and those after it wait. */
static BOOL native_round_line(const struct nfx_item *it, int f)
{
    int k = native_next.shown, first = k, j, on = 0, pan;

    if (k >= native_next.count || (native_next.part && native_next.round[k] != native_next.part - 1) || !native_next_live()) {
        native_next.part = 0;
        return TRUE;
    }
    for (j = k; j < native_next.count && native_next.round[j] == native_next.round[k]; j++)
        on |= 1 << native_next.target[j];
    for (; k < native_next.count && native_next.round[k] == native_next.round[first] && native_next_room(0, NATIVE_NEXT_SPARE); k++) {
        native_next_show(k);
        native_next.frame[k] = (short)f;
        native_next.shown++;
    }
    if (k > first && !native_next.part && it->sound) {      /* once a line, from the middle of the round's targets */
        pan = ((int (__cdecl *)(int))FN_NATIVE_PAN)(on);
        if (nfx_sound_route(it) == NFX_PLAY_HANDLE)
            sound_handle_play(it->sound, pan);
        else if (nfx_sound_route(it) == NFX_PLAY_GAME)
            ((void (__cdecl *)(int, int, int))FN_NATIVE_SOUND)(it->sound_kind, pan, it->sound);
    }
    if (k > first)
        native_next.part = native_next.round[first] + 1;
    if (k < native_next.count && native_next.round[k] == native_next.round[first])
        return FALSE;
    native_next.part = 0;
    return TRUE;
}
