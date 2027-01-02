// keys.js - every line kind and key with its form and the reader's ranges (S1_PLAN section 3, READ FROM CODE: the cut of
// spellext.c b11fa857, nfx_item_key 1582-1981, nfx_timeline_line 1983-2243, nfx_loop_key 2347-2457, nfx_file_line 1145).
// The forms hold these limits as field bounds and draw their help from them; the verdict shown is always the wasm
// reader's. T-AGREE (tests/unit/s1_agree.test.mjs) feeds every bound, bound +- 1, wrong counts, hex, signs, aliases,
// FROM>TO and words to the wasm and checks each row's accept/refuse and its refusal prefix (`why`, which must occur
// in the cut) against the reader.
//
// A key row: { key, alias: [], form, n (numbers a side), comp (per-component, nfx_components), min, max, ramp (FROM>TO
// allowed), words: [], wordsAlso (words besides numbers), def (the default as text), why (the reader's refusal's first
// words), ctx (extra tokens that make a test line valid), note }

export const FRAME_MAX = 599, LENGTH_MAX = 600, FILES_MAX = 32, LINES_MAX = 2048, PHYS_MAX = 12000, TEXT_MAX = 0x80000;

const R = (key, o) => Object.assign({ key, alias: [], form: 'number', n: 1, comp: false, ramp: true, words: [] }, o);
const AT_WORDS = ['target', 'caster', 'centre', 'screen', 'arena', 'path'];
const SPR_OFF = 'x and y are offsets on the screen\'s plane';
const MOD_OFF = 'x, y and z move a model in the battle\'s world units';

export const KEYS = {
  sprite: [
    R('at', { form: 'word', ramp: false, words: AT_WORDS, alsoWords: ['targets', 'center'], def: 'target', why: 'at is target (each target: one sprite each)', ctxWord: { screen: 'z=100' }, note: 'at=screen needs z= (1..32767); at=path: a point of the line from the caster to the target (along=, leave=, to=)' }),
    R('bone', { ramp: false, min: 0, max: 49, wordsAlso: ['ground', 'random'], def: '1', why: 'bone is a bone place' }),
    R('page', { min: 0, max: 255, wordsAlso: ['loop'], def: 'loop', why: 'page is a page of the sheet' }),
    R('palette', { min: 0, max: 255, def: '(the sheet\'s rows)', why: 'palette is a palette row of the texture' }),
    R('scale', { n: 2, nmin: 1, min: 0, max: 700, def: '100', why: 'scale is in percent, 0 to 700: one number, or WIDTH,HEIGHT' }),
    R('rot', { alias: ['rotation'], min: -3600, max: 3600, def: '0', why: 'rot is a turn in the screen\'s plane' }),
    R('x', { min: -8192, max: 8192, screen: [-32767, 32767], def: '0', why: SPR_OFF }),
    R('y', { min: -8192, max: 8192, screen: [-32767, 32767], def: '0', why: SPR_OFF }),
    R('z', { min: 1, max: 32767, only: 'screen', ctx: 'at=screen', arena: [-32767, 32767], def: '(at=screen: required)', why: 'with at=screen, z is required' }),
    R('depth', { min: -8192, max: 8192, wordsAlso: ['model'], def: 'model', why: 'depth moves the sprite along the line of sight' }),
    R('colour', { alias: ['color'], n: 3, min: 0, max: 255, def: '255,255,255', why: 'colour is R,G,B, 0 to 255 each (255,255,255' }),
    R('zoom', { form: 'word', ramp: false, words: ['camera', 'fixed'], def: 'camera', why: 'zoom is camera', ctx: 'at=screen z=100', note: 'fixed only with at=screen' }),
    R('each', { ramp: false, min: 0, max: 60, def: '0', why: 'each is the frames between one target' }),
    R('alpha', { form: 'note', alias: ['fade'], note: 'reserved on a sprite: a note, ignored (the DLL\'s own rule)' }),
    R('along', { form: 'text', ex: '0>100', ctx: 'at=path', why: 'along is percent of the way from the caster', note: 'at=path: percent of the way from the caster (0) to the target (100), -100..200, or FROM>TO over the line (the default 0>100)' }),
    R('leave', { form: 'text', ex: '10', ctx: 'at=path', why: 'leave is a frame', note: 'at=path: the path\'s start follows the caster until this frame (0..599) and stays there after' }),
    R('to', { form: 'text', ex: 'centre', ctx: 'at=path', why: 'to is target', note: 'at=path: target (a path to each target, the default) or centre (one path to the targets\' middle)' }),
    R('land', { form: 'text', ex: '1,0,0', ctx: 'at=arena', why: 'land is N,X,Z', note: 'at=arena: N,X,Z: the arena point X,Z comes down on the target of the cast\'s result N (the Nth hit next line\'s)' }),
    R('result', { form: 'text', ex: '1', why: 'result is N, 1 to 255', note: 'at=target: drawn only at the target of the cast\'s result N (the Nth hit next line\'s)' }),
  ],
  model: [
    R('at', { form: 'word', ramp: false, words: AT_WORDS, alsoWords: ['targets', 'center'], def: 'target', why: 'at is target (each target: one model each)', ctxWord: { screen: 'z=100' }, note: 'at=screen needs z= (1..32767); at=path: a point of the line from the caster to the target (along=, leave=, to=)' }),
    R('bone', { ramp: false, min: 0, max: 49, wordsAlso: ['ground', 'random'], def: '1', why: 'bone is a bone place' }),
    R('x', { min: -8192, max: 8192, screen: [-32767, 32767], def: '0', why: MOD_OFF }),
    R('y', { min: -8192, max: 8192, screen: [-32767, 32767], def: '0', why: MOD_OFF }),
    R('z', { min: -8192, max: 8192, screen: [1, 32767], arena: [-32767, 32767], def: '0', why: MOD_OFF, note: 'at=screen: 1..32767, required' }),
    R('turn', { n: 3, comp: true, min: -36000, max: 36000, def: '0,0,0', why: 'turn is X,Y,Z: degrees about the world' }),
    R('scale', { n: 3, nmin: 1, comp: true, min: 0, max: 700, def: '100', why: 'scale is in percent, 0 to 700: one number for all three axes' }),
    R('fade', { min: 0, max: 255, def: '255', why: 'fade is 0 to 255: 255 the model' }),
    R('colour', { alias: ['color'], n: 3, comp: true, min: 0, max: 255, def: '(fades toward black)', why: 'colour is R,G,B, 0 to 255 each: the colour a model fades toward' }),
    R('uv', { n: 2, comp: true, min: 0, max: 255, def: '0,0', why: 'uv is U,V' }),
    R('palette', { min: 0, max: 255, def: '-', why: 'palette is a palette row of the model' }),
    R('face', { form: 'word', ramp: false, words: ['world', 'camera', 'yaw', 'path', 'bone'], ctxWord: { path: 'at=path' }, def: 'world', why: 'face is camera', note: 'path: the model\'s up along the at=path line (needs at=path); bone: in the bone\'s own axes (needs a bone)' }),
    R('shape', { min: 0, max: 599, def: '0', why: 'shape is a vertex set', ctx: '', file: 1 }),
    R('tween', { form: 'word', ramp: false, words: ['step', 'smooth'], def: 'step', why: 'tween is step', ctx: 'shape=0', file: 1 }),
    R('zoom', { form: 'word', ramp: false, words: ['camera', 'fixed'], def: 'camera', why: 'zoom is camera', ctx: 'at=screen z=100', note: 'fixed only with at=screen' }),
    R('each', { ramp: false, min: 0, max: 60, def: '0', why: 'each is the frames between one target' }),
    R('along', { form: 'text', ex: '0>100', ctx: 'at=path', why: 'along is percent of the way from the caster', note: 'at=path: percent of the way from the caster (0) to the target (100), -100..200, or FROM>TO over the line (the default 0>100)' }),
    R('leave', { form: 'text', ex: '10', ctx: 'at=path', why: 'leave is a frame', note: 'at=path: the path\'s start follows the caster until this frame (0..599) and stays there after' }),
    R('to', { form: 'text', ex: 'centre', ctx: 'at=path', why: 'to is target', note: 'at=path: target (a path to each target, the default) or centre (one path to the targets\' middle)' }),
    R('land', { form: 'text', ex: '1,0,0', ctx: 'at=arena', why: 'land is N,X,Z', note: 'at=arena: N,X,Z: the arena point X,Z comes down on the target of the cast\'s result N (the Nth hit next line\'s)' }),
    R('result', { form: 'text', ex: '1', why: 'result is N, 1 to 255', note: 'at=target: drawn only at the target of the cast\'s result N (the Nth hit next line\'s)' }),
    R('clip', { form: 'text', ex: 'idle', why: 'clip names a clip of the model', note: 'a clip of the model file\'s skeleton (file N = NAME.RSD skin=NAME.SKN)' }),
    R('keys', { form: 'text', ex: '0>10', why: 'keys is a key of the clip', note: 'keys of the clip: one held, or FIRST>LAST (backwards too)' }),
    R('speed', { form: 'text', ex: '100', why: 'speed is a percentage', note: 'percent of the clip\'s own speed, 10..1000' }),
    R('play', { form: 'text', ex: 'loop', why: 'play is loop', note: 'loop (after the last key the first again) or once (the default)' }),
    R('mix', { form: 'text', ex: '4', why: 'mix is the frames', note: 'frames in which the line blends over from the line it goes on from, 1..60, or 0 for a cut' }),
  ],
  hit: [R('each', { ramp: false, min: 0, max: 60, def: '0', why: 'each is the frames between one target' }),
    R('next', { form: 'flag', def: 'off', note: 'hit next: shows the cast\'s next result, wherever it is (takes sound= only)' }),
    R('round', { form: 'flag', def: 'off', note: 'hit round: shows the next result of every target at once (takes sound= only)' }),
    R('sound', { form: 'text', ex: '9', why: 'sound= on a hit next line', note: 'hit next / hit round only: a game sound number or a [sound N] handle\'s name', base: 'hit next' })],
  parts: [R('look', { form: 'text', ex: '1', why: 'parts takes look=', note: 'look=N (0..15): a [look N] of the parts.ini in the enemy\'s model folder' }), R('who', { form: 'text', ex: 'caster', why: 'parts takes look=', note: 'caster (the default), targets or all' })],
  map: [R('name', { form: 'text', ex: 'start', why: 'map name=NAME', note: 'the map the battle changes to after the action' }), R('out', { form: 'text', ex: '0.5', why: 'map out= and in=', note: 'seconds 0.1..5' }), R('in', { form: 'text', ex: '0.5', why: 'map out= and in=', note: 'seconds 0.1..5' }),
        R('effects', { form: 'text', ex: 'stay', why: 'map takes name=', note: 'stay or fade' }), R('start', { form: 'text', ex: '0x5c1', why: 'map start=', note: 'looping effects that come in with the map (numbers of [effect N])' })],
  move: [R('hold', { form: 'flag', def: 'off', note: 'move hold: the cast waits at this frame while the move it carries walks' }), R('name', { form: 'text', ex: 'NAME', why: 'move name=NAME', note: 'move name=NAME: asks for a [move NAME]' })],
  sound: [
    R('pan', { form: 'word', ramp: false, words: ['targets', 'caster'], alsoWords: ['target'], def: 'targets', why: 'pan is targets' }),
    R('kind', { ramp: false, set: [0x20, 0x28, 0x29, 0x2a, 0x2b], def: '0x20', why: 'kind is 0x20' }),
    R('each', { ramp: false, min: 0, max: 60, def: '0', why: 'each is the frames between one target' }),
  ],
  stage: [
    R('hide', { form: 'word', ramp: false, words: ['all', 'far', 'none'], def: '-', why: 'hide is all' }),
    R('dark', { min: 0, max: 4096, def: '-', why: 'dark is 0 to 4096' }),
    R('colour', { alias: ['color'], n: 3, min: 0, max: 255, def: '0,0,0', why: 'colour is R,G,B, 0 to 255 each: the tint', ctx: 'dark=0' }),
  ],
  fill: [
    R('colour', { alias: ['color'], n: 3, min: 0, max: 255, def: '0,0,0', why: 'colour is R,G,B, 0 to 255 each, or R,G,B>R,G,B over' }),
    R('alpha', { min: 0, max: 255, def: '128', why: 'alpha is 0 to 255', ctx: 'blend=alpha' }),
    R('blend', { form: 'word', ramp: false, words: ['add', 'alpha', 'subtract'], alsoWords: ['average'], def: 'add', why: 'blend is add', ctx: 'colour=1,1,1' }),
    R('layer', { form: 'word', ramp: false, words: ['front', 'back'], def: 'front', why: 'layer is front', ctx: 'colour=1,1,1' }),
  ],
  flash: [
    R('colour', { alias: ['color'], n: 3, min: 0, max: 255, def: '(required)', why: 'colour is R,G,B, 0 to 255 each, or R,G,B>R,G,B over' }),
    R('in', { ramp: false, min: 0, max: 599, def: '0', why: 'in and out are the frames', ctx: 'colour=1,1,1', wide: true }),
    R('out', { ramp: false, min: 0, max: 599, def: '0', why: 'in and out are the frames', ctx: 'colour=1,1,1', wide: true }),
  ],
  shake: [
    R('x', { min: 0, max: 1024, def: '0', why: 'x, y and z are how far the picture jolts' }),
    R('y', { min: 0, max: 1024, def: '0', why: 'x, y and z are how far the picture jolts' }),
    R('z', { min: 0, max: 1024, def: '0', why: 'x, y and z are how far the picture jolts' }),
    R('period', { ramp: false, min: 2, max: 60, even: true, def: '2', why: 'period is the frames of one jolt', ctx: 'x=1' }),
  ],
  actors: [
    R('hide', { form: 'flag', def: 'off', note: 'needs who= given' }),
    R('move', { form: 'flag', def: 'off', note: 'with x=, y=, z=' }),
    R('turn', { form: 'flag+comp', n: 3, comp: true, min: -36000, max: 36000, def: '0,0,0', why: 'turn is X,Y,Z: degrees added', ctx: 'turn' }),
    R('fade', { min: 0, max: 4096, def: '-', why: 'fade is 0 to 4096' }),
    R('tint', { n: 3, min: 0, max: 255, def: '-', why: 'tint is R,G,B' }),
    R('amount', { min: 0, max: 4096, def: '4096', why: 'amount is how far the body goes', ctx: 'tint=0,0,0' }),
    R('x', { min: -8192, max: 8192, def: '0', why: 'x, y and z are how far an actors move', ctx: 'move' }),
    R('y', { min: -8192, max: 8192, def: '0', why: 'x, y and z are how far an actors move', ctx: 'move' }),
    R('z', { min: -8192, max: 8192, def: '0', why: 'x, y and z are how far an actors move', ctx: 'move' }),
    R('who', { form: 'word', ramp: false, words: ['targets', 'caster', 'allies', 'opponents', 'others', 'all', 'bystanders'], alsoWords: ['target', 'enemies'],
               def: 'targets', why: 'who is targets', base: 'actors fade=0' }),
  ],
};
// the base context a command's T-AGREE line needs to be read at all
export const CMD_CTX = { parts: 'parts look=0', map: 'map name=start', move: 'move hold', sprite: 'sprite 0', model: 'model 2', hit: 'hit', sound: 'sound 9', stage: 'stage hide=none', fill: 'fill colour=1,1,1',
                         flash: 'flash colour=1,1,1', shake: 'shake x=1', actors: 'actors hide who=caster' };

// the effect's section keys (effect_file_parse 13009-13225; nfx_loop_key 2347-2457)
export const SECTION_KEYS = [
  { key: 'play', form: 'name', def: '(the script)', note: 'the script\'s name, 1-31 letters, digits, _ -' },
  { key: 'base', form: 'number', set: [0, 1, 2, 3, 4, 0x19], def: '0x00', note: 'the effect played while the record waits: 0x00-0x04 or 0x19' },
  { key: 'loop', form: 'range', min: 0, max: 599, def: '-', note: 'FIRST-LAST, 0 <= A < B <= 599' },
  { key: 'loop_intro', form: 'range', min: 0, max: 599, def: '-', note: 'I-J, J = loop A - 1, I >= the length' },
  { key: 'loop_ends', form: 'words', words: ['battle', 'ko', 'frog'], def: 'battle' },
  { key: 'loop_for', form: 'number', min: 0, max: 32767, def: '0 (no limit)' },
  { key: 'loop_hide', form: 'words', words: ['summon', 'limit', 'none'], def: 'summon' },
  { key: 'loop_sound', form: 'word', words: ['no', 'yes'], def: 'no' },
  { key: 'loop_at', form: 'word', words: ['held', 'arena', 'actors'], def: 'held' },
  { key: 'loop_x', form: 'number', min: -32767, max: 32767, def: '0' },
  { key: 'loop_z', form: 'number', min: -32767, max: 32767, def: '0' },
  { key: 'loop_glide', form: 'number', min: 0, max: 600, def: '0' },
  { key: 'loop_wall', form: 'range', min: 1, max: 32767, def: '-' },
  { key: 'loop_wall_fade', form: 'number', min: 0, max: 32767, def: '0' },
  { key: 'loop_outside', form: 'word', words: ['show', 'hide'], def: 'show' },
];

// the row of `cmd`'s key `k` (any alias, any case), or null
export function row(cmd, k) {
  const list = KEYS[String(cmd).toLowerCase()];
  if (!list) return null;
  const l = String(k).toLowerCase();
  return list.find(r => r.key === l || r.alias.includes(l)) || null;
}
// every spelling of a key (for finding its occurrences in a line)
export function spellings(cmd, k) { const r = row(cmd, k); return r ? [r.key].concat(r.alias) : [String(k).toLowerCase()]; }
export const drawing = cmd => ['sprite', 'model', 'stage', 'fill', 'flash', 'shake', 'actors'].includes(String(cmd).toLowerCase());
export const one_frame = cmd => ['hit', 'sound'].includes(String(cmd).toLowerCase());
