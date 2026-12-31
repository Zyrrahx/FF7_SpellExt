/* shop_panel.inc - the Slot and Growth panel of a shop's buy window for the DLL's own weapons and armour (included by
   spellext.c after "New characters in a shop").

   When OK is pressed on a line of the buy list, the shop's frame routine FUN_0071aaa3 draws the quantity window and
   beside it, for a weapon or an armour, a panel: the words Slot and Growth, the eight slots (FUN_0071fa7d) and the
   growth's name. Whether there is a panel is decided from the item ID alone (0071b3ae to 0071b3ea: 80-ff a weapon,
   100-11f an armour, anything else none), and the record is found from the same ID: (ID - 80) * 2c into the weapon
   table, (ID - 100) * 24 into the armour table, both the DLL's tables by now. The half-size display mode has a copy of
   it all from 0071caa9.

   Here the first instruction of that decision (cmp dword [ebp-40], 80: seven bytes in each copy) becomes a jump to a
   routine that answers for the DLL's pieces alone: the kind goes where the game keeps it ([ebp-14]) and the game's own
   code goes on at the end of its decision (0071b3eb, 0071cae6). So the words, the pictures, the places (Enhanced Stock
   UI moves some) and the growth's name are the game's for every piece. For any other thing the instruction jumped over
   is done and the game decides as ever. A new weapon 320-383 or armour 384-415 lies in the table where the game's sum
   looks. A piece of wide gear has its record in its definition: it is copied to one record kept behind each table's
   last, and the frame's copy of the ID (not used again before the game sets it afresh) becomes that record's.

   Nothing is written unless every byte of the decision and of the four sums is the game's and the four table operands
   are the DLL's tables. */
#define SHOP_PANEL_BYTES        71           /* the decision, with its last test and jump */
#define SHOP_PANEL_CMP          7            /* the instruction the jump takes the place of */
static LONG shop_panel_live[2];              /* full size, half size */

/* Is the thing whose number is `*item` a weapon or an armour of the DLL's own? 1 weapon, 2 armour, 0 neither: then
   nothing is changed. `*item` is the frame routine's local. */
__attribute__((used)) static int __cdecl shop_panel_kind(int *item, int *kind)
{
    int id = *item, own;
    const struct wide_gear *g;

    if (id < NEW_GEAR_FIRST_ITEM)
        return 0;                                               /* the game's own things */
    if ((g = wide_gear(id)) != NULL) {
        if (g->kind > 1)
            return 0;                                           /* an accessory has no slots */
        if (g->kind == 0) {
            copy_bytes(weapon_table + WEAPON_COUNT_EXTENDED * WEAPON_RECORD_SIZE, g->record, WEAPON_RECORD_SIZE);
            *item = ITEM_ID_WEAPON_BASE + WEAPON_COUNT_EXTENDED;
        } else {
            copy_bytes(armour_table + ARMOUR_COUNT_EXTENDED * ARMOUR_RECORD_SIZE, g->record, ARMOUR_RECORD_SIZE);
            *item = ITEM_ID_ARMOUR_BASE + ARMOUR_COUNT_EXTENDED;
        }
        return *kind = g->kind + 1;
    }
    own = defined_new_kind(id);
    if (own != 1 && own != 2)
        return 0;
    return *kind = own;
}

/* [ebp-40] the item ID, [ebp-14] the kind. No register is in use at the site. */
#define SHOP_PANEL_THUNK(name, decided, next) \
    __attribute__((naked)) void name(void) \
    { \
        __asm__( \
            "pushal\n\t" \
            "leal -0x14(%ebp), %eax\n\t" \
            "pushl %eax\n\t" \
            "leal -0x40(%ebp), %eax\n\t" \
            "pushl %eax\n\t" \
            "call _shop_panel_kind\n\t" \
            "addl $8, %esp\n\t" \
            "testl %eax, %eax\n\t" \
            "popal\n\t"                          /* (no flag changes) */ \
            "jz 1f\n\t" \
            "pushl $" #decided "\n\t" \
            "ret\n" \
            "1:\tcmpl $0x80, -0x40(%ebp)\n\t"    /* the instruction jumped over */ \
            "pushl $" #next "\n\t" \
            "ret"); \
    }
SHOP_PANEL_THUNK(shop_panel_thunk_b, 0x0071b3eb, 0x0071b3b5)
SHOP_PANEL_THUNK(shop_panel_thunk_a, 0x0071cae6, 0x0071cab0)

static void install_shop_panel(void)
{
    static const BYTE decision[SHOP_PANEL_BYTES - 6] = {
        0x81, 0x7d, 0xc0, 0x80, 0, 0, 0, 0x7c, 0x12, 0x81, 0x7d, 0xc0, 0, 1, 0, 0, 0x7d, 0x09, 0xc7, 0x45, 0xec, 1, 0, 0, 0, 0xeb, 0x22,
        0x81, 0x7d, 0xc0, 0, 1, 0, 0, 0x7c, 0x12, 0x81, 0x7d, 0xc0, 0x20, 1, 0, 0, 0x7d, 0x09, 0xc7, 0x45, 0xec, 2, 0, 0, 0, 0xeb, 0x07,
        0xc7, 0x45, 0xec, 0, 0, 0, 0, 0x83, 0x7d, 0xec, 0
    };
    static const BYTE slots_w[] = { 0x8b, 0x45, 0xc0, 0x2d, 0x80, 0, 0, 0, 0x6b, 0xc0, WEAPON_RECORD_SIZE, 0x05 };
    static const BYTE growth_w[] = { 0x8b, 0x45, 0xc0, 0x2d, 0x80, 0, 0, 0, 0x6b, 0xc0, WEAPON_RECORD_SIZE, 0x33, 0xc9, 0x8a, 0x88 };
    static const BYTE slots_a[] = { 0x8b, 0x55, 0xc0, 0x81, 0xea, 0, 1, 0, 0, 0x6b, 0xd2, ARMOUR_RECORD_SIZE, 0x81, 0xc2 };
    static const BYTE growth_a[] = { 0x8b, 0x55, 0xc0, 0x81, 0xea, 0, 1, 0, 0, 0x6b, 0xd2, ARMOUR_RECORD_SIZE, 0x33, 0xc0, 0x8a, 0x82 };
    static const struct { const char *mode; DWORD at; BYTE jump[6]; void (*thunk)(void); DWORD sum[4]; } m[2] = {
        { "full size", 0x0071b3aeu, { 0x0f, 0x84, 0x72, 0x01, 0, 0 }, shop_panel_thunk_b, { 0x0071b462u, 0x0071b48eu, 0x0071b4a6u, 0x0071b4d4u } },
        { "half size", 0x0071caa9u, { 0x0f, 0x84, 0x69, 0x01, 0, 0 }, shop_panel_thunk_a, { 0x0071cb5du, 0x0071cb86u, 0x0071cb9eu, 0x0071cbc9u } },
    };
    const struct { const BYTE *code; int size; DWORD table; } sum[4] = {
        { slots_w, sizeof slots_w, (DWORD)weapon_table + WEAPON_SLOTS }, { growth_w, sizeof growth_w, (DWORD)weapon_table + WEAPON_GROWTH },
        { slots_a, sizeof slots_a, (DWORD)armour_table + ARMOUR_SLOTS }, { growth_a, sizeof growth_a, (DWORD)armour_table + ARMOUR_GROWTH },
    };
    static LONG tried;
    int i, k;

    if (InterlockedExchange(&tried, 1))
        return;
    if (!weapon_table_live || !armour_table_live) {
        log_line("shops: the Slot and Growth panel of new weapons and armour: OFF (the DLL's %s table is not in use)", weapon_table_live ? "armour" : "weapon");
        return;
    }
    if (!shop_seats_installed)
        install_shop_seats();           /* no new character: a new piece's A and D, and who wears it, all the same */
    for (i = 0; i < 2; i++) {
        BYTE *p = (BYTE *)m[i].at;
        DWORD wrong = 0, old_protect;

        if (!bytes_are(m[i].at, decision, sizeof decision) || !bytes_are(m[i].at + sizeof decision, m[i].jump, sizeof m[i].jump))
            wrong = m[i].at;
        for (k = 0; k < 4 && !wrong; k++)
            if (!bytes_are(m[i].sum[k], sum[k].code, sum[k].size) || *(const DWORD *)(m[i].sum[k] + (DWORD)sum[k].size) != sum[k].table)
                wrong = m[i].sum[k];
        if (wrong) {
            log_line("shops: the Slot and Growth panel of new weapons and armour, %s: OFF: the code at %08lx is not the game's (another mod's?): they are bought without the panel", m[i].mode, wrong);
            continue;
        }
        if (!VirtualProtect(p, SHOP_PANEL_CMP, PAGE_EXECUTE_READWRITE, &old_protect)) {
            log_line("shops: the Slot and Growth panel of new weapons and armour, %s: OFF: VirtualProtect failed at %08lx (error %lu)", m[i].mode, m[i].at, GetLastError());
            continue;
        }
        p[0] = 0xe9;
        *(DWORD *)(p + 1) = (DWORD)m[i].thunk - (m[i].at + 5);
        p[5] = p[6] = 0x90;
        VirtualProtect(p, SHOP_PANEL_CMP, old_protect, &old_protect);
        FlushInstructionCache(GetCurrentProcess(), p, SHOP_PANEL_CMP);
        shop_panel_live[i] = 1;
    }
    if (shop_panel_live[0] || shop_panel_live[1])
        log_line("shops: the Slot and Growth panel shows for new weapons and armour too: full size %s, half size %s", shop_panel_live[0] ? "on" : "OFF", shop_panel_live[1] ? "on" : "OFF");
}
