// Writes the page's templates (cammy_ff8_ui.js) as sample files into tests/templates/, numbers 1fd and up. Run: node tests/make_templates.js
'use strict';
const fs = require('fs'), path = require('path');
globalThis.self = globalThis; globalThis.CAMMY_FF8 = require('../cammy_ff8.js'); require('../cammy_ff8_ui.js');
const T = globalThis.FF8UI._test, dir = path.join(__dirname, 'templates');
fs.mkdirSync(dir, { recursive: true });
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28);
let n = 0x1fd;
const write = (name, lines) => { fs.writeFileSync(path.join(dir, name + '_' + n.toString(16) + '.txt'), Buffer.from(T.toCRLF(lines), 'latin1')); n++; };
T.TEMPLATES.forEach((t, i) => write('ff8_template_' + (i + 1) + '_' + slug(t.name), t.text(n.toString(16))));
write('ff8_new_blank', T.BLANKS.ff8(n.toString(16))); write('ff8_new_blank_sequence', T.BLANKS.seq(n.toString(16)));
console.log(fs.readdirSync(dir).join('\n'));
