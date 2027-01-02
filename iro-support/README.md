# IRO support (BetaTest)

The source of the separate download "1.2 - IRO support BetaTest": SpellExt inside a mod's single `.iro`.
At the start of the game the DLL copies the `SpellExtConfig` that 7th Heaven serves from the `.iro` to
`SpellExtConfig_served` in the game's folder and reads it there. This build has passed offline tests only.

To build it, from the repository's top folder, in a copy of the source:

    cp iro-support/served_config.inc src/
    patch -p1 --binary < iro-support/iro_support.patch
    ./build.sh

`iro_build.py` packs a mod folder into an `.iro` (Python 3): `python3 iro_build.py pack "MOD FOLDER" "MOD.iro"`.
