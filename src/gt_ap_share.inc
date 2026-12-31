/* gt_ap_share.inc - (other mods' code) Gameplay Tweaks 1.78's "EXP Share" of AP (values 2 and 3) and materia with more than
   five levels. GT's code at 009a7200 gives whoever waits the fight's AP and calls a materia mastered at the last of the
   FOUR AP totals in its record that is not ffff; it reads them through the one operand at 009a7279. Levels 6-20 are in
   materia_more_ap, so such a materia was mastered at its fifth level's total. The operand (pointed at materia_table by
   omc_apply_extras) goes to a copy of the table in which a materia with more levels has its LAST total in all four words;
   every other materia's 20 bytes are the same. Only with that folder recognised whole and gameplay_tweaks_compat = yes. */
#define AP_SHARE_OPERAND        0x009a7279u     /* `add eax, materia table`: 05 and this dword */
static BYTE ap_share_table[MATERIA_COUNT_EXTENDED * MATERIA_RECORD_SIZE];
static int ap_share_live;

/* After every reading of the materia file (a kernel load, "Re-init .ini files"); no battle runs at either. */
static void ap_share_refresh(void)
{
    int id, k;

    copy_bytes(ap_share_table, materia_table, sizeof ap_share_table);
    for (id = 0; materia_more_ready && id < MATERIA_COUNT_EXTENDED; id++) {
        WORD *totals = (WORD *)(ap_share_table + id * MATERIA_RECORD_SIZE), last = 0xffff;

        for (k = 0; k < MATERIA_MORE_LEVELS; k++)
            if (materia_more_ap[id][k] != 0xffff)
                last = materia_more_ap[id][k];
        for (k = 0; k < MATERIA_GAME_LEVELS - 1 && last != 0xffff && totals[0] != 0xffff; k++)
            totals[k] = last;
    }
}

/* Once, right after the materia table has moved and GT's read of it with it. */
static void ap_share_install(void)
{
    const BYTE *p = omc_read_memory(AP_SHARE_OPERAND - 1, 5);

    if (!omc_known_folder(OMC_F_EXPSHARE_AP) && !omc_known_folder(OMC_F_EXPSHARE_EXPANDAP))
        return;
    ap_share_refresh();
    if (!p || p[0] != 0x05 || omc_dword(p + 1) != (DWORD)materia_table || !omc_put_dword(AP_SHARE_OPERAND, (DWORD)ap_share_table)) {
        log_line("materia table: \"EXP Share\": the read at %08lx is not as expected (holds %08lx): a materia with more than five levels is mastered at its fifth by whoever waits",
                 (DWORD)AP_SHARE_OPERAND, p ? omc_dword(p + 1) : 0);
        return;
    }
    ap_share_live = 1;
    log_line("materia table: \"EXP Share\": materia with more than five levels are mastered at their last level's AP by whoever waits (the read at %08lx)", (DWORD)AP_SHARE_OPERAND);
}
