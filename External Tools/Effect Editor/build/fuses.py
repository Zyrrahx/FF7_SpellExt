"""Turns three of Electron's fuses off in a copy of the Electron binary, without npm (design 5.1): what
@electron/fuses does, and nothing more.

The fuses are a byte string in the executable after the sentinel below (wire format v1): a version byte (1), a count
byte, then one byte per fuse, 0x31 on, 0x30 off (0x72: removed). Their order (FuseV1Options):
    0 RunAsNode                              -> turned OFF (ELECTRON_RUN_AS_NODE=1 would make the app a plain Node)
    1 EnableCookieEncryption                    left
    2 EnableNodeOptionsEnvironmentVariable   -> turned OFF (NODE_OPTIONS)
    3 EnableNodeCliInspectArguments          -> turned OFF (--inspect)
    4 EnableEmbeddedAsarIntegrityValidation     left
    5 OnlyLoadAppFromAsar                       left off: the app is a folder, not an asar
    6.. the rest                                 left
(The design note said "RunAsNode first, the Node env and inspect fuses the next two"; the binary of v44.7.0 has
EnableCookieEncryption between them, so the indices are 0, 2 and 3.)

Refuses (exit 2, the file unchanged) unless: the sentinel is found exactly once; the version byte is 1; the count is
the one expected for the pinned release; every fuse byte is 0x30, 0x31 or 0x72; and each byte to flip is 0x31.
Then writes the file (through a .tmp, renamed over it) and reads the bytes back.

    python3 -I build/fuses.py BINARY            patch it
    python3 -I build/fuses.py --check BINARY    exit 0 when the three fuses are off, 1 when not (nothing written)
"""
import os
import sys

SENTINEL = b'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
VERSION = 1
COUNT = 9                       # Electron v44.7.0: '101100011'
OFF = {0: 'RunAsNode', 2: 'EnableNodeOptionsEnvironmentVariable', 3: 'EnableNodeCliInspectArguments'}


class Refused(Exception):
    pass


def locate(data, count=COUNT):
    """The offset of the first fuse byte, after every check of the wire format."""
    n = data.count(SENTINEL)
    if n != 1:
        raise Refused('the fuse sentinel is in the file %d times (one expected)' % n)
    at = data.find(SENTINEL) + len(SENTINEL)
    if at + 2 > len(data):
        raise Refused('the file ends after the sentinel')
    if data[at] != VERSION:
        raise Refused('fuse wire version %d (expected %d)' % (data[at], VERSION))
    if data[at + 1] != count:
        raise Refused('%d fuses (expected %d for the pinned Electron)' % (data[at + 1], count))
    fuses = data[at + 2:at + 2 + count]
    if len(fuses) != count or any(b not in (0x30, 0x31, 0x72) for b in fuses):
        raise Refused('the fuse bytes are not 0/1/r: %r' % fuses)
    return at + 2


def patch(data, count=COUNT):
    first = locate(data, count)
    out = bytearray(data)
    for i, name in OFF.items():
        if data[first + i] != 0x31:
            raise Refused('fuse %d (%s) is %r, not on (0x31): refused' % (i, name, bytes([data[first + i]])))
        out[first + i] = 0x30
    return bytes(out)


def state(data, count=COUNT):
    first = locate(data, count)
    return data[first:first + count].decode('ascii')


def main(argv):
    check = '--check' in argv
    files = [a for a in argv if a != '--check']
    if len(files) != 1:
        print(__doc__.strip().splitlines()[-2].strip(), file=sys.stderr)
        return 2
    path = files[0]
    with open(path, 'rb') as f:
        data = f.read()
    try:
        if check:
            s = state(data)
            off = all(s[i] == '0' for i in OFF)
            print('%s: fuses %s (%s)' % (os.path.basename(path), s, 'RunAsNode and the Node env fuses off' if off
                                         else 'NOT all off'))
            return 0 if off else 1
        new = patch(data)
    except Refused as e:
        print('fuses.py: %s: %s' % (path, e), file=sys.stderr)
        return 2
    tmp = path + '.tmp'
    try:
        os.unlink(tmp)
    except FileNotFoundError:
        pass
    mode = os.stat(path).st_mode
    with open(tmp, 'xb') as f:
        f.write(new)
        f.flush()
        os.fsync(f.fileno())
    os.chmod(tmp, mode)
    os.replace(tmp, path)
    with open(path, 'rb') as f:
        back = f.read()
    if back != new:
        print('fuses.py: %s did not read back as written' % path, file=sys.stderr)
        return 2
    print('%s: fuses %s -> %s' % (os.path.basename(path), state(data), state(back)))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
