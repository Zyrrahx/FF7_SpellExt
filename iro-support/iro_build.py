#!/usr/bin/env python3
"""iro_build.py - packs a modder's 7th Heaven project that uses FF7 SpellExt into ONE .iro, and builds the loose
SpellExt base kit that modders add to their project. Python 3 standard library only. Installs nothing.

  iro_build.py pack PROJECT OUT.iro [--compress auto|lzma|none] [--config-folder NAME] [--modxml FILE]
                    [--dll FILE] [--exclude REL]... [--no-7h-check]
  iro_build.py kit OUT_DIR --dll FILE [--config DIR] [--readme DIR] [--deny WORD]... [--zip]
  iro_build.py manifest CONFIG_DIR            print the manifest the pack would write for that SpellExtConfig
  iro_build.py verify FILE.iro                re-read an archive with this tool's reader (and 7th Heaven's, if found)
  iro_build.py patch OLD.iro NEW.iro OUT.irop make a 7th Heaven update patch (same mod ID, higher Version)

PROJECT is the modder's mod folder: mod.xml, the DLL its LoadLibrary names (FF7_SpellExt.dll from the kit),
SpellExtConfig (from the kit, plus the modder's own files) and the modder's ModFolders. In the archive:
  - mod.xml, the DLL and the other top-level files stay at the top;
  - every ModFolder of mod.xml is packed whole (a mod with ModFolders has its top folder NOT served by 7th Heaven);
  - SpellExtConfig is moved INTO an always-active ModFolder (--config-folder NAME, which must be always active, or by
    default a new folder 'spellext_config' that this tool adds to the packed mod.xml first, with no ActiveWhen);
  - SpellExtConfig\\SpellExt_manifest.txt is written: every file's path, size and hash and a hash of the whole set,
    so the DLL's served mode copies only what changed and recognises an unchanged copy with one read;
  - SpellExtConfig\\cache\\ is never packed (the DLL writes it), nor anything given by --exclude (a path relative to
    the project, e.g. SpellExtConfig/Backups or ff8_pilot_scene).
Checks that refuse the build: mod.xml has an ID, a Name, a Version and a LoadLibrary whose file exists; the DLL
has served mode (its log text) whenever SpellExtConfig is packed; no ModFolder name is the start of another one;
every ModFolder exists; no two names differ only in case; the config folder is always active. After writing,
every file is read back with this tool's reader and, when dotnet and irocheck are present, with 7th Heaven 4.6.1's
own reader (AppWrapper.dll) and mod.xml parser."""
import hashlib, lzma, os, re, shutil, struct, subprocess, sys, tempfile, xml.etree.ElementTree as ET, zipfile

SIG, VERSION = 0x534f5249, 0x10002
NO_COMPRESS = {'.jpg', '.png', '.mp3', '.ogg', '.dll', '.dds', '.zip', '.iro'}
MANIFEST = 'SpellExt_manifest.txt'
SERVED_MARKER = b'served mode: '          # a text of the served-mode DLL's log
HERE = os.path.dirname(os.path.abspath(__file__))
IROCHECK = os.path.join(os.path.dirname(HERE), 'proto', 'irocheck', 'bin', 'irocheck.dll')


def die(msg):
    sys.stderr.write('REFUSED: ' + msg + '\n')
    raise SystemExit(1)


# ---------------------------------------------------------------- the .iro format (proven: proto/iro_write.py)
def lzma_record(data):
    filt = {'id': lzma.FILTER_LZMA1, 'preset': 6}
    props = lzma._encode_filter_properties(filt)
    stream = lzma.compress(data, format=lzma.FORMAT_RAW, filters=[filt])
    return struct.pack('<2I', len(data), len(props)) + props + stream


def stored(name, data, compress):
    if compress == 'none' or (compress == 'auto' and os.path.splitext(name)[1].lower() in NO_COMPRESS):
        return 0, data
    rec = lzma_record(data)
    if compress == 'auto' and len(rec) >= len(data):
        return 0, data
    return 2, rec


def check_names(names):
    seen = {}
    for n in names:
        if n.startswith('%IrosPatch:'):
            continue
        low = n.lower()
        if low in seen:
            die('two names differ only in case (7th Heaven looks names up case-insensitively): %s / %s' % (seen[low], n))
        if '/' in n or n.startswith('\\') or '..' in n.split('\\') or ':' in n or not n:
            die('bad archive name: ' + n)
        seen[low] = n


def write_iro(out_path, items, flags=0, compress='auto', say=None):
    """items: list of (archive name, source) where source is bytes or a file path. Streams: the directory is
    written last, at the place reserved for it."""
    check_names([n for n, _ in items])
    if not items:
        die("7th Heaven refuses an archive with no files")
    names = [n.encode('utf-16-le') for n, _ in items]
    dsize = sum(len(b) + 20 for b in names)
    entries = []
    tmp = out_path + '.part'
    with open(tmp, 'wb') as f:
        f.write(b'\0' * (16 + 4 + dsize))
        for i, ((name, src), nb) in enumerate(zip(items, names)):
            data = src if isinstance(src, bytes) else open(src, 'rb').read()
            fl, blob = stored(name, data, compress)
            entries.append((nb, fl, f.tell(), len(blob)))
            f.write(blob)
            if say and (i + 1) % 2000 == 0:
                say('  %d of %d files written' % (i + 1, len(items)))
        f.seek(0)
        f.write(struct.pack('<4I', SIG, VERSION, flags, 16))
        f.write(struct.pack('<I', len(entries)))
        for nb, fl, off, ln in entries:
            f.write(struct.pack('<2H', len(nb) + 20, len(nb)) + nb + struct.pack('<IqI', fl, off, ln))
    os.replace(tmp, out_path)


def read_iro(path):
    """name -> bytes, the way IrosArc reads (incl. the -1 directory forwarder)."""
    f = open(path, 'rb')
    sig, version, flags, directory = struct.unpack('<4i', f.read(16))
    if sig != SIG or not 0x10000 <= version <= 0x10002:
        die('not an .iro 1.0-1.2 file: ' + path)
    f.seek(directory)
    n = struct.unpack('<i', f.read(4))[0]
    while n < 0:
        f.seek(struct.unpack('<q', f.read(8))[0])
        n = struct.unpack('<i', f.read(4))[0]
    out = {}
    for _ in range(n):
        p = f.tell()
        ln, fl_ = struct.unpack('<2H', f.read(4))
        name = f.read(fl_).decode('utf-16-le')
        flg = struct.unpack('<I', f.read(4))[0]
        off = struct.unpack('<q' if version >= 0x10001 else '<i', f.read(8 if version >= 0x10001 else 4))[0]
        size = struct.unpack('<i', f.read(4))[0]
        f.seek(p + ln)
        here = f.tell()
        f.seek(off)
        raw = f.read(size)
        f.seek(here)
        if flg & 0xf == 2:
            dec, ps = struct.unpack_from('<2I', raw)
            filt = lzma._decode_filter_properties(lzma.FILTER_LZMA1, raw[8:8 + ps])
            raw = lzma.LZMADecompressor(lzma.FORMAT_RAW, filters=[filt]).decompress(raw[8 + ps:], dec)[:dec]
        elif flg & 0xf:
            die('LZS entries are not read by this tool: ' + name)
        out[name] = raw
    return flags, out


# ---------------------------------------------------------------- the manifest (read by the DLL: served_config.inc)
def file_hash(data):
    return hashlib.sha256(data).hexdigest()[:16]


def manifest_text(entries):
    """entries: list of (path under SpellExtConfig with backslashes, bytes or file path). The set hash covers every
    file line (sorted case-insensitively), so any change of a path, a size or a byte changes it."""
    lines = []
    for rel, src in entries:
        data = src if isinstance(src, bytes) else open(src, 'rb').read()
        if '\n' in rel or '\r' in rel:
            die('a name with a line break: ' + rel)
        lines.append('f %d %s %s' % (len(data), file_hash(data), rel))
    lines.sort(key=lambda s: s.split(' ', 3)[3].lower())
    body = '\r\n'.join(lines) + '\r\n'
    total = hashlib.sha256(body.encode('utf-8')).hexdigest()
    return ('SpellExt-manifest 1\r\nset %s\r\n' % total + body).encode('utf-8'), total, len(lines)


def config_entries(cfg, excluded, project):
    """(rel under SpellExtConfig, path on disk) for every file of the config folder that is packed."""
    out, skipped = [], []
    for root, dirs, files in os.walk(cfg):
        dirs.sort()
        for d in list(dirs):
            full = os.path.join(root, d)
            rel = os.path.relpath(full, cfg).replace(os.sep, '\\')
            if rel.lower() == 'cache' or os.path.relpath(full, project).replace(os.sep, '/').lower() in excluded:
                skipped.append('SpellExtConfig\\' + rel + '\\')
                dirs.remove(d)
        for fn in sorted(files):
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, cfg).replace(os.sep, '\\')
            if rel.lower() == MANIFEST.lower():
                continue            # written afresh
            if os.path.relpath(full, project).replace(os.sep, '/').lower() in excluded:
                skipped.append('SpellExtConfig\\' + rel)
                continue
            out.append((rel, full))
    return out, skipped


# ---------------------------------------------------------------- mod.xml
def parse_modxml(data):
    try:
        root = ET.fromstring(data)
    except ET.ParseError as e:
        die('mod.xml does not parse: %s' % e)
    get = lambda tag: (root.findtext(tag) or '').strip()
    info = {'id': get('ID'), 'name': get('Name'), 'version': get('Version'), 'loadlibs': [], 'folders': [], 'options': {}}
    for el in root.findall('LoadLibrary'):
        info['loadlibs'].append((el.text or '').strip())
    for el in root.findall('ConfigOption'):
        oid = (el.findtext('ID') or '').strip()
        info['options'][oid.lower()] = [o.get('Value') for o in el.findall('Option')]
    for el in root.findall('ModFolder'):
        info['folders'].append((el.get('Folder'), el))
    for k in ('id', 'name', 'version'):
        if not info[k]:
            die('mod.xml has no %s' % k.capitalize() if k != 'id' else 'mod.xml has no ID')
    if not info['loadlibs']:
        die('mod.xml has no LoadLibrary (FF7_SpellExt.dll from the kit is loaded by it)')
    return root, info


def always_active(el, options):
    """True when the ModFolder element is active whatever the options are: no ActiveWhen, or the proven form
    ActiveWhen/Or of 'opt = v' for every value of one option."""
    if el.get('ActiveWhen'):
        return False
    aw = el.find('ActiveWhen')
    if aw is None:
        return True
    kids = list(aw)
    if len(kids) != 1 or kids[0].tag != 'Or':
        return False
    conds = [c for c in kids[0]]
    if not conds or any(c.tag != 'Option' for c in conds):
        return False
    pairs = []
    for c in conds:
        m = re.match(r'^\s*(\S+)\s*=\s*(\S+)\s*$', c.text or '')
        if not m:
            return False
        pairs.append((m.group(1).lower(), m.group(2)))
    opt = {p[0] for p in pairs}
    if len(opt) != 1:
        return False
    values = options.get(opt.pop())
    return bool(values) and set(values) <= {p[1] for p in pairs}


def insert_config_folder(data):
    """The raw mod.xml with <ModFolder Folder="spellext_config" /> before its first ModFolder element (comments and
    layout kept; a ModFolder inside a comment does not count)."""
    for m in re.finditer(rb'<ModFolder[\s>]', data):
        before = data[:m.start()]
        if before.rfind(b'<!--') > before.rfind(b'-->'):
            continue
        line = before.rfind(b'\n') + 1
        indent = before[line:]
        indent = indent if indent.strip() == b'' else b''
        piece = (b'<!-- SpellExtConfig (packed here by iro_build.py; always active) -->\n' + indent +
                 b'<ModFolder Folder="spellext_config" />\n' + indent)
        out = data[:m.start()] + piece + data[m.start():]
        ET.fromstring(out)
        return out
    die('mod.xml: no ModFolder element found to place spellext_config before')


def irocheck(*args):
    if not os.path.isfile(IROCHECK) or not shutil.which('dotnet'):
        return None
    r = subprocess.run(['dotnet', IROCHECK] + list(args), capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


# ---------------------------------------------------------------- pack
def cmd_pack(a):
    project, out = os.path.abspath(a.pop(0)), os.path.abspath(a.pop(0))
    compress, config_folder, modxml_path, dll_path, excluded, check7h = 'auto', None, None, None, set(), True
    while a:
        k = a.pop(0)
        if k == '--compress': compress = a.pop(0)
        elif k == '--config-folder': config_folder = a.pop(0)
        elif k == '--modxml': modxml_path = os.path.abspath(a.pop(0))
        elif k == '--dll': dll_path = os.path.abspath(a.pop(0))
        elif k == '--exclude': excluded.add(a.pop(0).replace('\\', '/').strip('/').lower())
        elif k == '--no-7h-check': check7h = False
        else: die('unknown option ' + k)
    if compress not in ('auto', 'lzma', 'none'):
        die('--compress auto|lzma|none')
    if not os.path.isdir(project):
        die('no project folder ' + project)
    modxml_path = modxml_path or os.path.join(project, 'mod.xml')
    if not os.path.isfile(modxml_path):
        die('no mod.xml (%s)' % modxml_path)
    root, info = parse_modxml(open(modxml_path, 'rb').read())
    say = lambda s: print(s, flush=True)
    say('mod.xml: %s, ID %s, version %s, %d ModFolder(s), LoadLibrary %s' % (info['name'], info['id'], info['version'],
        len(info['folders']), ', '.join(info['loadlibs'])))

    items, report = [], []          # (archive name, source)
    # the DLL(s)
    for lib in info['loadlibs']:
        name = lib.replace('/', '\\')
        src = dll_path if (dll_path and os.path.basename(name).lower() == os.path.basename(dll_path).lower()) else os.path.join(project, *name.split('\\'))
        if not os.path.isfile(src):
            die('LoadLibrary %s: no such file (%s)' % (lib, src))
        items.append((name, src))
        report.append('LoadLibrary %s <- %s (md5 %s)' % (name, src, hashlib.md5(open(src, 'rb').read()).hexdigest()))
    spellext_dll = [s for n, s in items if os.path.basename(n).lower() == 'ff7_spellext.dll']

    # ModFolders: names, prefixes, presence
    names = [f for f, _ in info['folders']]
    for f in names:
        if not f or '\\' in f or '/' in f:
            die('ModFolder name %r: one folder name, no separators' % f)
    for x in names:
        for y in names:
            if x != y and y.lower().startswith(x.lower()):
                die('ModFolder %s is the start of %s: inside an .iro, 7th Heaven would map %s\'s files under a stray name when %s is active (PLAN 2.3)' % (x, y, y, x))
    cfg = os.path.join(project, 'SpellExtConfig')
    has_cfg = os.path.isdir(cfg)
    folders_on_disk = [f for f in names if os.path.isdir(os.path.join(project, f))]
    for f in names:
        if f not in folders_on_disk and not (config_folder is None and f.lower() == 'spellext_config' and has_cfg):
            die('ModFolder %s is not in the project' % f)

    # where SpellExtConfig goes
    cfg_prefix = ''
    modxml_bytes = open(modxml_path, 'rb').read()
    if has_cfg:
        if not spellext_dll:
            die('the project has SpellExtConfig but no LoadLibrary names FF7_SpellExt.dll')
        if SERVED_MARKER not in open(spellext_dll[0], 'rb').read():
            die('%s has no served mode (no "%s" in it): inside an .iro its SpellExtConfig would never be read. Use a DLL with served mode (packaging stage 3).' % (spellext_dll[0], SERVED_MARKER.decode()))
        if not names:
            cfg_prefix = ''             # a mod without ModFolders: 7th Heaven serves its top folder
        elif config_folder:
            match = [el for f, el in info['folders'] if f.lower() == config_folder.lower()]
            if not match:
                die('--config-folder %s is not a ModFolder of mod.xml' % config_folder)
            if not always_active(match[0], info['options']):
                die('--config-folder %s is not always active (no ActiveWhen, or an Or of every value of one option)' % config_folder)
            if os.path.isdir(os.path.join(project, config_folder, 'SpellExtConfig')):
                die('%s\\SpellExtConfig exists already in the project: keep SpellExtConfig in one place' % config_folder)
            cfg_prefix = [f for f in names if f.lower() == config_folder.lower()][0] + '\\'
        else:
            cfg_prefix = 'spellext_config\\'
            if any(f.lower() == 'spellext_config' for f in names):
                if not always_active([el for f, el in info['folders'] if f.lower() == 'spellext_config'][0], info['options']):
                    die('ModFolder spellext_config exists and is not always active')
            else:
                for f in names:
                    if f.lower().startswith('spellext_config') or 'spellext_config'.startswith(f.lower()):
                        die('ModFolder %s clashes with the name spellext_config (prefix rule): use --config-folder' % f)
                modxml_bytes = insert_config_folder(modxml_bytes)
                report.append('mod.xml: <ModFolder Folder="spellext_config" /> added first (always active): it holds SpellExtConfig')
        # precedence: an earlier active folder holding SpellExtConfig files wins their names
        for f in names:
            if cfg_prefix and f.lower() == cfg_prefix[:-1].lower():
                break
            if os.path.isdir(os.path.join(project, f, 'SpellExtConfig')):
                report.append('WARNING: ModFolder %s, listed before %s, holds SpellExtConfig files: where it is active its files win those names' % (f, cfg_prefix[:-1] or 'the top'))

    # top-level files (mod.xml first), and folders that are not served
    items.insert(0, ('mod.xml', modxml_bytes))
    lib_names = {n.lower() for n, _ in items}
    for e in sorted(os.listdir(project)):
        full = os.path.join(project, e)
        if e.lower() in excluded:
            report.append('excluded: ' + e)
            continue
        if os.path.isfile(full):
            if e.lower() == 'mod.xml' or e.lower() in lib_names:
                continue
            items.append((e, full))
        elif e == 'SpellExtConfig' or e in names:
            continue
        elif names:
            report.append('NOT packed: %s\\ (not a ModFolder: 7th Heaven would not serve it)' % e)
        else:
            pass        # no ModFolders: everything at the top is served, packed below
    # ModFolders (and, without ModFolders, every top folder)
    for f in (folders_on_disk if names else [e for e in sorted(os.listdir(project)) if os.path.isdir(os.path.join(project, e)) and e != 'SpellExtConfig' and e.lower() not in excluded]):
        base = os.path.join(project, f)
        for r, dirs, files in os.walk(base):
            dirs.sort()
            for d in list(dirs):
                if os.path.relpath(os.path.join(r, d), project).replace(os.sep, '/').lower() in excluded:
                    report.append('excluded: ' + os.path.relpath(os.path.join(r, d), project))
                    dirs.remove(d)
            for fn in sorted(files):
                full = os.path.join(r, fn)
                rel = os.path.relpath(full, project)
                if rel.replace(os.sep, '/').lower() in excluded:
                    report.append('excluded: ' + rel)
                    continue
                if fn.lower() == MANIFEST.lower() and 'spellextconfig' in rel.lower():
                    die('%s: a SpellExt manifest inside a ModFolder; only the pack writes one' % rel)
                items.append((rel.replace(os.sep, '\\'), full))
    # SpellExtConfig + its manifest
    if has_cfg:
        entries, skipped = config_entries(cfg, excluded, project)
        for s in skipped:
            report.append('not packed: ' + s + (' (the DLL writes it)' if s.lower().startswith('spellextconfig\\cache') else ' (--exclude)'))
        text, total, count = manifest_text(entries)
        for rel, src in entries:
            items.append((cfg_prefix + 'SpellExtConfig\\' + rel, src))
        items.append((cfg_prefix + 'SpellExtConfig\\' + MANIFEST, text))
        report.append('SpellExtConfig: %d files packed as %sSpellExtConfig\\, manifest set %s' % (count, cfg_prefix, total))
    check_names([n for n, _ in items])

    # mod.xml with 7th Heaven's parser
    if check7h:
        with tempfile.TemporaryDirectory(dir=os.path.dirname(out)) as td:
            p = os.path.join(td, 'mod.xml')
            open(p, 'wb').write(modxml_bytes)
            r = irocheck('modxml', p)
        if r is None:
            report.append('7th Heaven mod.xml check: skipped (dotnet or irocheck not found)')
        elif r[0] != 0:
            die("7th Heaven's parser refuses mod.xml:\n" + r[1])
        else:
            report.append("7th Heaven's parser: " + ' | '.join(l for l in r[1].splitlines() if l.startswith(('ID', 'folder', 'LoadLibrary'))))

    for line in report:
        say(line)
    say('writing %s: %d files, compress %s' % (out, len(items), compress))
    write_iro(out, items, 0, compress, say)
    say('written: %d bytes' % os.path.getsize(out))
    verify(out, {n: s for n, s in items}, check7h)


def verify(path, expected=None, check7h=True):
    """Re-read the archive: every expected file byte-identical (this reader), and every entry's size and hash as
    7th Heaven 4.6.1's own reader returns them (irocheck hashes)."""
    _, got = read_iro(path)
    bad = 0
    if expected is not None:
        for n, src in expected.items():
            want = src if isinstance(src, bytes) else open(src, 'rb').read()
            if got.get(n) != want:
                print('DIFFERS or missing:', n); bad += 1
        for n in got:
            if n not in expected:
                print('extra in archive:', n); bad += 1
    print("this tool's reader: %d entries, %d problems" % (len(got), bad))
    if check7h:
        r = irocheck('hashes', path)
        if r is None:
            print("7th Heaven's reader: skipped (dotnet or irocheck not found)")
        else:
            seven = {}
            for line in r[1].splitlines():
                parts = line.split('\t')
                if len(parts) == 3 and parts[1].isdigit():
                    seven[parts[0]] = (int(parts[1]), parts[2])
            diff = 0
            for n, data in got.items():
                if seven.get(n) != (len(data), hashlib.sha256(data).hexdigest()):
                    print("7th Heaven's reader DIFFERS:", n, seven.get(n)); diff += 1
            if len(seven) != len(got):
                print("7th Heaven's reader: %d entries, ours %d" % (len(seven), len(got))); diff += 1
            ok = [l for l in r[1].splitlines() if l.startswith('CheckValid')]
            print("7th Heaven's reader (AppWrapper 4.6.1): %d entries, %d differences; %s" % (len(seven), diff, ok[0] if ok else ''))
            bad += diff
            if r[0] != 0:
                print(r[1][-2000:]); bad += 1
    if bad:
        die('the archive does not read back as written')
    print('VERIFIED: ' + path)


# ---------------------------------------------------------------- kit
KIT_PIECES = r'''<!-- FF7 SpellExt: mod.xml pieces for YOUR mod's mod.xml (copy what you use). Your mod keeps its own ID, Name,
     Author and Version. -->

<!-- 1. Required: the DLL. -->
  <LoadLibrary>FF7_SpellExt.dll</LoadLibrary>

<!-- 2. Optional: SpellExt's custom sound effects ([sound N] entries; files in your mod's sfx folder) through FFNx. -->
  <ConfigOption>
    <Type>Bool</Type>
    <Default>1</Default>
    <ID>spellextsfx</ID>
    <Name>Custom sound effects (FFNx external SFX)</Name>
    <Description>Sound effects added through SpellExt play through FFNx's external sound effects. On: this mod switches FFNx's use_external_sfx on at launch. 7th Heaven applies mods' FFNx settings in load order and the last one wins. After a change, restart the game.</Description>
    <Option Value="0" Name="Off" />
    <Option Value="1" Name="On" />
  </ConfigOption>
  <FFNxConfig>
    <use_external_sfx spellextsfx="1">true</use_external_sfx>
  </FFNxConfig>

<!-- 3. Optional: 60 fps battle animations. A ModFolder of yours (here fps_x4) that holds the file
     spellext\battle_frame_factor.txt containing 4 tells the DLL that the battle animations are 4x. -->
  <ConfigOption>
    <Type>List</Type>
    <Default>0</Default>
    <ID>animfps</ID>
    <Name>Battle animation frame rate</Name>
    <Description>Original, or 60 fps (4x) to match the 60/30 FPS Gameplay mod's Full 60 / Full 30.</Description>
    <Option Value="0" Name="Original" />
    <Option Value="1" Name="60 fps (4x)" />
  </ConfigOption>
  <ModFolder Folder="fps_x4" ActiveWhen="animfps = 1" />
'''

KIT_README = r'''FF7 SpellExt - base kit (loose files; this is NOT a mod of its own)
===================================================================

What this is
  The files a modder ADDS to their own 7th Heaven mod project to use FF7 SpellExt. You build your content on top,
  then pack your whole project into ONE .iro with the build tool (iro_build.py pack). There is no separate SpellExt
  mod to install or require: your mod carries the DLL and its config.

What to add to your project folder
  FF7_SpellExt.dll       at the top of your project; your mod.xml names it: <LoadLibrary>FF7_SpellExt.dll</LoadLibrary>
  SpellExtConfig\        at the top of your project, beside the DLL. Edit the .ini files (Readme\ explains each).
  mod.xml.pieces.txt     option blocks you may copy into your mod.xml (sounds, 60 fps animations).

Testing while you work (no packing)
  Keep your project as a folder mod in 7th Heaven's mods folder: the DLL finds SpellExtConfig beside it and reads
  it directly ("folder mode"); your edits work after the SpellExt menu's "Re-init .ini files" or a restart.

Packing for players
  python3 iro_build.py pack "<your project folder>" "<your mod>.iro"
  - The tool moves SpellExtConfig into an always-active ModFolder inside the .iro (a mod with ModFolders has its
    top folder not served by 7th Heaven), writes SpellExtConfig\SpellExt_manifest.txt (a list of every file with
    its size and hash) and checks the archive with 7th Heaven's own reader when it can.
  - SpellExtConfig\cache\ is never packed (the DLL writes it).
  - Inside an .iro the DLL runs in "served mode": at the game's start it copies the SpellExtConfig that 7th Heaven
    serves to a real folder, <game folder>\SpellExtConfig_served\, and reads it from there. The first start after
    an install or an update takes a few seconds longer (about 3 s for 8,000 files); later starts check the manifest
    and copy nothing. FF7_SpellExt.log says "served mode: copied N file(s) ..." or "served mode: unchanged ...".

The folder <game folder>\SpellExtConfig_served\
  A cache made by the DLL. Players never edit it (edits are lost or ignored; edit the mod instead). It stays after
  the game closes so the next start is quick. It is safe to delete at any time (it is made again at the next
  start), and it can be deleted when the mod is removed.

Known limitation
  Two mods that each carry their own copy of FF7_SpellExt.dll cannot be active together.
'''


def cmd_kit(a):
    out = os.path.abspath(a.pop(0))
    # the default deny-list: the test character's name, spelled backwards so this file does not trip its own scan
    dll, config, readme, deny, zipit = None, None, None, ['airuy'[::-1]], False
    root = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))       # FF7_SpellExt
    config = os.path.join(root, 'tools', 'work', 'release_beta11', 'package', 'FF7 SpellExt', 'SpellExtConfig')
    readme = os.path.join(root, 'docs', 'Readme')
    while a:
        k = a.pop(0)
        if k == '--dll': dll = os.path.abspath(a.pop(0))
        elif k == '--config': config = os.path.abspath(a.pop(0))
        elif k == '--readme': readme = os.path.abspath(a.pop(0)) if a[0] != 'none' else (a.pop(0) and None)
        elif k == '--deny': deny.append(a.pop(0).lower())
        elif k == '--zip': zipit = True
        else: die('unknown option ' + k)
    if not dll or not os.path.isfile(dll):
        die('--dll FILE: the served-mode FF7_SpellExt.dll')
    if SERVED_MARKER not in open(dll, 'rb').read():
        die('%s has no served mode' % dll)
    if not os.path.isdir(config):
        die('no config folder ' + config)
    if os.path.exists(out):
        die(out + ' exists: give a new folder')
    kit = os.path.join(out, 'FF7 SpellExt base kit')
    shutil.copytree(config, os.path.join(kit, 'SpellExtConfig'), ignore=shutil.ignore_patterns('cache', MANIFEST))
    if readme and os.path.isdir(readme):
        for fn in os.listdir(readme):
            if fn.lower().endswith('.txt'):
                shutil.copyfile(os.path.join(readme, fn), os.path.join(kit, 'SpellExtConfig', 'Readme', fn))
    shutil.copyfile(dll, os.path.join(kit, 'FF7_SpellExt.dll'))
    shutil.copyfile(os.path.abspath(__file__), os.path.join(kit, 'iro_build.py'))
    open(os.path.join(kit, 'mod.xml.pieces.txt'), 'w', newline='\r\n').write(KIT_PIECES)
    open(os.path.join(kit, 'README_KIT.txt'), 'w', newline='\r\n').write(KIT_README)
    hits = []
    for r, _, files in os.walk(kit):
        for fn in files:
            p = os.path.join(r, fn)
            low = open(p, 'rb').read().lower()
            hits += ['%s: %s' % (os.path.relpath(p, kit), w) for w in deny if w.encode() in low or w.encode('utf-16-le') in low]
    if hits:
        shutil.rmtree(out)
        die('test-content names in the kit (removed again):\n  ' + '\n  '.join(hits))
    n = sum(len(f) for _, _, f in os.walk(kit))
    print('kit: %s (%d files; deny-list %s: clean)' % (kit, n, ', '.join(deny)))
    if zipit:
        z = out + '.zip'
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
            for r, _, files in os.walk(kit):
                for fn in sorted(files):
                    p = os.path.join(r, fn)
                    zf.write(p, os.path.relpath(p, out))
        print('zip: %s' % z)


# ---------------------------------------------------------------- the rest
def cmd_manifest(a):
    cfg = os.path.abspath(a[0])
    entries, skipped = config_entries(cfg, set(), os.path.dirname(cfg))
    text, total, count = manifest_text(entries)
    sys.stdout.buffer.write(text)
    sys.stderr.write('%d files, set %s; not listed: %s\n' % (count, total, ', '.join(skipped) or 'nothing'))


def cmd_patch(a):
    _, old = read_iro(a[0]); _, new = read_iro(a[1])
    lo = {k.lower(): k for k in old}; ln = {k.lower(): k for k in new}
    items = []
    deleted = [lo[k] for k in lo if k not in ln]
    if deleted:
        items.append(('%IrosPatch:Deleted', '\n'.join(deleted).encode('utf-16-le')))
    for k in ln:
        if k not in lo or old[lo[k]] != new[ln[k]]:
            items.append((ln[k], new[ln[k]]))
    if not any(n.lower() == 'mod.xml' for n, _ in items):
        die('the patch must carry mod.xml (7th Heaven reads the ID and a higher Version from it)')
    items_ok = [(n, d) for n, d in items if not n.startswith('%')]
    check_names([n for n, _ in items_ok])
    write_iro(a[2], items, 1, 'auto')
    print('%d entries (%d deleted) -> %s' % (len(items), len(deleted), a[2]))


def main():
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help'):
        print(__doc__); return
    c = a.pop(0)
    if c == 'pack' and len(a) >= 2: cmd_pack(a)
    elif c == 'kit' and a: cmd_kit(a)
    elif c == 'manifest' and len(a) == 1: cmd_manifest(a)
    elif c == 'verify' and len(a) == 1: verify(a[0])
    elif c == 'patch' and len(a) == 3: cmd_patch(a)
    else: print(__doc__); raise SystemExit(2)


if __name__ == '__main__':
    main()
