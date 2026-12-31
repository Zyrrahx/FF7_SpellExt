/* gt_scene_power.inc - (other mods' code) Gameplay Tweaks 1.78's "Enemy Stat Multiplier" and "Enemy Randomizer" beside a DLL
   scene. A DLL scene's enemies keep the numbers of their files: they are written over the records GT has scaled. But GT also
   scales the power of every magic attack as it is set up (its jump at 005c99b8), and with the Randomizer divides there by a
   number that is only safe when the enemy's level was scaled first. While a DLL scene plays, that jump goes the game's way.
   Written only with one of the two folders recognised whole and gameplay_tweaks_compat = yes, and enemies = on. */
#define SCENE_POWER_AT          0x005c99b8u     /* the game's: 33 c9 / 8a 48 0f; GT's: a jump to 009a77a0 */

/* eax: the attack's record. ecx is what both ways work out; edx is loaded at 005c99bd; the flags are not read there. */
__attribute__((naked)) void scene_power_thunk(void)
{
    __asm__(
        "cmpl $0, _enemies_battle_assigned\n"
        "jne 1f\n"
        "pushl $0x009a77a0\n"       /* GT's code, as before */
        "ret\n"
        "1:\n"
        "xorl %ecx, %ecx\n"         /* the game's own two instructions */
        "movb 0xf(%eax), %cl\n"
        "pushl $0x005c99bd\n"
        "ret\n"
    );
}

static void scene_power_install(void)
{
    static const BYTE jump[5] = { 0xe9, 0xe3, 0xdd, 0x3d, 0x00 };
    const BYTE *p = omc_read_memory(SCENE_POWER_AT, 5);

    if (!omc_scaler_known())
        return;                     /* (omc_say_levelling has said it when the scaler is there) */
    if (!p || !omc_same_bytes(p, jump, 5) || !omc_put_dword(SCENE_POWER_AT + 1, (DWORD)scene_power_thunk - (SCENE_POWER_AT + 5))) {
        log_line("enemies: %08lx is not Gameplay Tweaks' jump as known (%02x %02x %02x %02x %02x): left alone: it still scales a DLL scene's magic attacks",
                 (DWORD)SCENE_POWER_AT, p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0, p ? p[3] : 0, p ? p[4] : 0);
        return;
    }
    log_line("enemies: Gameplay Tweaks' scaling of magic attacks is passed over in a DLL scene (%08lx)", (DWORD)SCENE_POWER_AT);
}
