// Tests of web/mapping.js (expressions of a global read from the code).
// Runs with macOS JavaScriptCore or with node (scripts/test.sh, scripts/test.ps1):
//   jsc tests/mapping_test.js -- web/mapping.js
//   node tests/mapping_test.js web/mapping.js
const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
const out = isNode ? console.log : print;
if (isNode) (0, eval)(require('fs').readFileSync(process.argv[2] || 'web/mapping.js', 'utf8'));
else load(typeof arguments !== 'undefined' && arguments[0] ? arguments[0] : 'web/mapping.js');
const M = globalThis.ChuckMapping;

let failures = 0;
function check(label, ok, info) {
  if (!ok) failures++;
  out((ok ? 'OK   ' : 'FAIL ') + label + (info !== undefined ? ' ' + info : ''));
}
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
const decl = 'global float v;\n';
const one = (code, type) => M.find([decl.replace('float', type || 'float') + code], 'v', type || 'float');

let m = one('while (true) { 1000*v => s.freq; 1::ms => now; }');
check('scale: one mapping', m.length === 1, m.length);
check('scale: target', m[0] && m[0].target === 's.freq', m[0] && m[0].target);
check('scale: f(0.5) = 500', m[0] && near(m[0].f(0.5), 500));
check('scale: linear', m[0] && m[0].linear && near(m[0].linear.a, 1000));

m = one('while (true) { (v*900) + 100 => s.freq; 1::ms => now; }');
check('offset: 100..1000', m[0] && near(m[0].f(0), 100) && near(m[0].f(1), 1000));
check('offset: invert 550 -> 0.5', m[0] && near(M.invert(m[0], 550, 0, 1, false), 0.5));
check('offset: expression text', m[0] && m[0].expr === '(v*900) + 100', m[0] && m[0].expr);

m = one('100 + v * 900 => s.freq;');
check('constant first', m[0] && near(m[0].f(1), 1000));

m = one('v => s.gain;');
check('plain v: no mapping', m.length === 0, m.length);

m = one('base * v => s.freq;');
check('other variable: no mapping', m.length === 0, m.length);

m = one('base + 100 * v => s.freq;');
check('other variable before: no mapping', m.length === 0, m.length);

m = one('Std.mtof(v * 127) => s.freq;');
check('mtof: f(69/127) = 440', m[0] && near(m[0].f(69 / 127), 440));
check('mtof: not linear', m[0] && m[0].linear === null);
check('mtof: invert 440', m[0] && near(M.invert(m[0], 440, 0, 1, false), 69 / 127));

m = one('if (on) 2 * v => g.gain;');
check('after if (...)', m[0] && m[0].target === 'g.gain' && near(m[0].f(1), 2));

m = one('v * 1000 => float f;\nf => s.freq;');
check('one step through a variable', m[0] && m[0].target === 's.freq', m[0] && m[0].target);

m = one('// 1000 * v => s.freq;\n/* 5 * v => x; */ "3 * v => y";');
check('comments and strings ignored', m.length === 0, m.length);

m = one('1000 * v => s.freq;\n0.5 * v => g.gain;');
check('two uses, in order', m.length === 2 && m[0].target === 's.freq' && m[1].target === 'g.gain');

m = one('v / 2 => int h;', 'int');
check('int division', m[0] && m[0].f(5) === 2, m[0] && m[0].f(5));

m = M.find(['float v;\n1000 * v => s.freq;'], 'v', 'float');
check('only files that declare the global', m.length === 0);

m = one('v * 2 => Gain g => dac;');
check('chain: first target', m.length === 1 && m[0].target === 'Gain g', m[0] && m[0].target);

m = one('Math.pow(v, 2) * 1000 => s.freq;');
check('pow: invert', m[0] && near(M.invert(m[0], 250, 0, 1, false), 0.5));

m = one('Math.sin(v * 6.28) => x.y;');
check('not monotonic: no inverse', m[0] && M.invert(m[0], 0.5, 0, 1, false) === null);

// variables with one constant value
m = one('1000 => float r;\nplain + r => s.phase;'.replace(/plain/g, 'v'));
check('const variable: v + r', m[0] && near(m[0].f(0.5), 1000.5), m[0] && m[0].expr);
check('const variable: shown in expr', m[0] && m[0].expr === 'v + r  (r = 1000)', m[0] && m[0].expr);

m = one('float lo; 100 => lo;\n900 => float span;\nspan * v + lo => s.freq;');
check('const variables: declared, then assigned', m[0] && near(m[0].f(0), 100) && near(m[0].f(1), 1000));

m = one('2 * 500 => float r;\nr / 2 => float h;\nv * h => s.freq;');
check('const from consts', m[0] && near(m[0].f(1), 500));

m = one('float r = 1000;\nv * r => s.freq;');
check('const with =', m[0] && near(m[0].f(1), 1000));

m = one('1000 => float r;\nwhile (true) { 500 => r; v * r => s.freq; }');
check('assigned twice: not constant', m.length === 0, m.length);

m = one('1000 => float r;\n10 +=> r;\nv * r => s.freq;');
check('changed with +=>: not constant', m.length === 0, m.length);

m = one('0 => int r;\nr++;\nv * r => s.freq;');
check('changed with ++: not constant', m.length === 0, m.length);

// other globals are read live, through get()
const vals = { p: 2, r: 1000 };
const live = (code, type) => M.find([decl + code], 'v', type || 'float', (n) => vals[n]);
m = live('global float r;\n1000 => r;\nv * r => s.freq;');
check('another global: read live', m[0] && near(m[0].f(1), 1000) && m[0].globals.join() === 'r');

m = live('global float p;\n1000 => float r;\nwhile (true) { v*r*p => s.phase; 1::ms => now; }');
check('global and const: v*r*p', m[0] && near(m[0].f(0.5), 1000), m[0] && m[0].f(0.5));
vals.p = 3;
check('global changes: f follows', m[0] && near(m[0].f(0.5), 1500), m[0] && m[0].f(0.5));
check('global changes: invert follows', m[0] && near(M.invert(m[0], 1500, 0, 1, false), 0.5));
vals.p = 0;
check('global is 0: no inverse', m[0] && M.invert(m[0], 100, 0, 1, false) === null);

m = M.find([decl + 'global float p;\nv * p => s.freq;'], 'v', 'float');
check('no get(): global reads 0', m[0] && m[0].f(1) === 0);

m = one('Math.random2f(1, 2) => float r;\nv * r => s.freq;');
check('random value: not constant', m.length === 0, m.length);

m = one('7 => int d;\nv / d => int h;', 'int');
check('int const: int division', m[0] && m[0].f(20) === 2, m[0] && m[0].f(20));

// durations
vals.p = 0.5;
m = live('global float p;\nwhile (true) { (1+(v*100))::samp => now; }');
check('dur: (1+(v*100))::samp => now', m[0] && near(m[0].f(0.5), 51) && m[0].unit === 'samp' && m[0].target === 'now',
  m[0] && m[0].f(0.5) + ' ' + m[0].unit);
check('dur: invert 51 samp', m[0] && near(M.invert(m[0], 51, 0, 1, false), 0.5));

m = one('2 * v::ms => now;');
check('dur: :: binds tighter than *', m[0] && near(m[0].f(3), 6) && m[0].unit === 'ms');

m = one('v::ms + 10::samp => now;');
check('dur: two units: skipped', m.length === 0, m.length);

m = one('v::beat => now;');
check('dur: unknown unit: skipped', m.length === 0, m.length);

m = one('1000 * v => s.freq;\n1::ms => now;');
check('dur: plain number has no unit', m[0] && m[0].unit === null);

// the same as a method call: s.freq(expr)
m = one('s.freq((v*1000)+100);');
check('call: s.freq((v*1000)+100)', m.length === 1 && m[0].target === 's.freq' && near(m[0].f(0), 100) && near(m[0].f(1), 1100),
  m[0] && m[0].target + ' ' + m[0].f(1));
check('call: expression text', m[0] && m[0].expr === '(v*1000)+100', m[0] && m[0].expr);
check('call: invert 600 -> 0.5', m[0] && near(M.invert(m[0], 600, 0, 1, false), 0.5));

m = one('s.freq(Std.mtof(v * 127));');
check('call: with mtof inside, once', m.length === 1 && m[0].target === 's.freq' && near(m[0].f(69 / 127), 440), m.length);

m = one('Std.mtof(v * 127) => s.freq;');
check('call: Std.mtof is not a target', m.length === 1 && m[0].target === 's.freq', m.length);

m = one('if (on) s.freq(v * 500);\n0.5 * v => g.gain;\nosc[i+1].freq(v * 20);');
check('call: after if, mixed with =>, array element', m.map((x) => x.target).join() === 's.freq,g.gain,osc[i+1].freq',
  m.map((x) => x.target).join());

m = one('s.freq(v); e.set(v * 2, 5); play(v * 3); s.freq(base + v);');
check('call: plain v, several arguments, own function, unknown variable: skipped', m.length === 0, m.length);

m = one('v * 1000 => float f;\ns.freq(f);');
check('call: one step through a variable', m.length === 1 && m[0].target === 's.freq', m[0] && m[0].target);

m = one('e.duration((v * 100)::ms);');
check('call: duration', m[0] && m[0].unit === 'ms' && near(m[0].f(0.5), 50));

m = one('s.freq(v * 2');
check('call: unfinished code is harmless', m.length === 0, m.length);

out('failures: ' + failures);
