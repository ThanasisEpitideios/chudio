// The ChucK language for Monaco: syntax colors, themes, autocomplete.
window.registerChuck = function (monaco) {
  const keywords = [
    'if', 'else', 'while', 'until', 'for', 'repeat', 'do', 'loop', 'break', 'continue', 'return',
    'switch', 'case', 'default', 'class', 'extends', 'implements', 'interface', 'public', 'private',
    'protected', 'static', 'pure', 'const', 'global', 'fun', 'function', 'spork', 'new', 'this',
    'super', 'operator', 'typeof', 'instanceof', '@import', '@construct', '@destruct', '@operator'
  ];
  const builtins = ['now', 'me', 'dac', 'adc', 'blackhole', 'true', 'false', 'maybe', 'null', 'NULL',
    'samp', 'ms', 'second', 'minute', 'hour', 'day', 'week', 'pi', 'chout', 'cherr', 'eon'];
  const types = ['int', 'float', 'time', 'dur', 'void', 'string', 'complex', 'polar', 'vec2', 'vec3',
    'vec4', 'auto', 'Object', 'Event', 'UGen', 'Array'];
  const ugens = ['SinOsc', 'SawOsc', 'TriOsc', 'SqrOsc', 'PulseOsc', 'Phasor', 'Noise', 'Impulse', 'Step',
    'Gain', 'ADSR', 'Envelope', 'LPF', 'HPF', 'BPF', 'BRF', 'ResonZ', 'BiQuad', 'OnePole', 'OneZero',
    'TwoPole', 'TwoZero', 'PoleZero', 'Pan2', 'Mix2', 'NRev', 'JCRev', 'PRCRev', 'Echo', 'Delay',
    'DelayL', 'DelayA', 'Chorus', 'PitShift', 'SndBuf', 'SndBuf2', 'LiSa', 'WvOut', 'WvIn', 'Dyno',
    'Mandolin', 'Rhodey', 'Wurley', 'BeeThree', 'FMVoices', 'HevyMetl', 'PercFlut', 'TubeBell',
    'Moog', 'Sitar', 'StifKarp', 'Shakers', 'ModalBar', 'Flute', 'Clarinet', 'Bowed', 'Brass',
    'Saxofony', 'BlowHole', 'BlowBotl', 'VoicForm', 'FFT', 'IFFT', 'RMS', 'Centroid', 'Flux',
    'RollOff', 'ZeroX', 'Std', 'Math', 'Machine', 'Hid', 'HidMsg', 'MidiIn', 'MidiOut', 'MidiMsg',
    'OscIn', 'OscOut', 'OscMsg', 'FileIO', 'IO', 'SerialIO'];

  monaco.languages.register({ id: 'chuck', extensions: ['.ck'] });
  monaco.languages.setLanguageConfiguration('chuck', {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
      { open: '"', close: '"', notIn: ['string'] }],
    surroundingPairs: [{ open: '{', close: '}' }, { open: '(', close: ')' }, { open: '"', close: '"' }],
    indentationRules: { increaseIndentPattern: /^.*\{[^}"']*$/, decreaseIndentPattern: /^\s*\}/ }
  });

  monaco.languages.setMonarchTokensProvider('chuck', {
    keywords, builtins, types, ugens,
    tokenizer: {
      root: [
        [/\x40(import|construct|destruct|operator)\b/, 'keyword'],   // \x40 = @ (Monarch reserves @)
        [/[a-zA-Z_]\w*/, { cases: {
          '@keywords': 'keyword', '@builtins': 'builtin', '@types': 'type',
          '@ugens': 'type.class', '[A-Z]\\w*': 'type.class', '@default': 'identifier' } }],
        { include: '@whitespace' },
        [/<<<|>>>/, 'delimiter.print'],
        [/[@]?=>|=<|=\^|=v|@=>|::/, 'operator.chuck'],
        [/[{}()\[\]]/, '@brackets'],
        [/\d+\.\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?/, 'number.float'],
        [/0[xX][0-9a-fA-F]+/, 'number.hex'],
        [/\d+/, 'number'],
        [/"([^"\\]|\\.)*$/, 'string.invalid'],
        [/"/, 'string', '@string'],
        [/'[^'\\]'/, 'string'],
      ],
      string: [[/[^\\"]+/, 'string'], [/\\./, 'string.escape'], [/"/, 'string', '@pop']],
      whitespace: [[/[ \t\r\n]+/, ''], [/\/\*/, 'comment', '@comment'], [/\/\/.*$/, 'comment']],
      comment: [[/[^\/*]+/, 'comment'], [/\*\//, 'comment', '@pop'], [/[\/*]/, 'comment']],
    }
  });

  monaco.editor.defineTheme('ck-light', { base: 'vs', inherit: true, rules: [
    { token: 'keyword', foreground: '1f6fbf' }, { token: 'builtin', foreground: '9a3fb0' },
    { token: 'type', foreground: '2e7d32' }, { token: 'type.class', foreground: '2e7d32' },
    { token: 'number', foreground: 'a35a00' }, { token: 'number.float', foreground: 'a35a00' },
    { token: 'string', foreground: 'b3401f' }, { token: 'comment', foreground: '8a8984', fontStyle: 'italic' },
    { token: 'operator.chuck', foreground: '1f6fbf', fontStyle: 'bold' }, { token: 'delimiter.print', foreground: '9a3fb0' },
  ], colors: { 'editor.background': '#ffffff', 'editorLineNumber.foreground': '#b4b2a9',
      'editor.lineHighlightBackground': '#f6f6f3', 'editorGutter.background': '#ffffff' } });
  monaco.editor.defineTheme('ck-dark', { base: 'vs-dark', inherit: true, rules: [
    { token: 'keyword', foreground: '6aa9ee' }, { token: 'builtin', foreground: 'c792ea' },
    { token: 'type', foreground: '8fcf5a' }, { token: 'type.class', foreground: '8fcf5a' },
    { token: 'number', foreground: 'e3a33b' }, { token: 'number.float', foreground: 'e3a33b' },
    { token: 'string', foreground: 'f0997b' }, { token: 'comment', foreground: '75746f', fontStyle: 'italic' },
    { token: 'operator.chuck', foreground: '6aa9ee', fontStyle: 'bold' }, { token: 'delimiter.print', foreground: 'c792ea' },
  ], colors: { 'editor.background': '#1e1e1e', 'editorLineNumber.foreground': '#5f5e5a',
      'editor.lineHighlightBackground': '#252525', 'editorGutter.background': '#1e1e1e' } });

  // autocomplete: keywords, UGens and ready-made snippets
  const K = monaco.languages.CompletionItemKind;
  const Rule = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
  const snippets = [
    ['global float', 'global float ${1:name};  ${2:0.5} => $1;   // ${3:0}..${4:1}', 'snip.gfloat'],
    ['global int', 'global int ${1:name};  ${2:0} => $1;', 'snip.gint'],
    ['global Event', 'global Event ${1:name};', 'snip.gevent'],
    ['while', 'while (${1:true})\n{\n\t$0\n\t${2:10::ms} => now;\n}', 'snip.while'],
    ['for', 'for (0 => int ${1:i}; $1 < ${2:1}; $1++)\n{\n\t$0\n}', 'for'],
    ['fun', 'fun ${1:void} ${2:name}(${3})\n{\n\t$0\n}', 'snip.fun'],
    ['spork', 'spork ~ ${1:fn}();', 'snip.spork'],
    ['print', '<<< ${1:"text"}, ${2:""} >>>;', 'snip.print'],
    ['class', 'class ${1:Name} extends ${2:Chugraph}\n{\n\tinlet => outlet;\n\t$0\n}', 'snip.class'],
  ];
  // ---- classes and methods from the ChucK VM (chugins included), for "x." and hover ----
  // The app sends them when the VM starts ("types"); the last ones are kept for the next launch,
  // when the VM is still off.
  const TYPES_KEY = 'chudio.types';
  let classes = new Map();   // name -> { name, parent, doc, ugen, funcs, vars }
  let full = false;   // from a running VM (with chugins), not just ChucK's own classes
  function setTypes(json, partial) {
    if (partial && full) return;
    try {
      const list = JSON.parse(json);
      if (!Array.isArray(list) || !list.length) return;
      classes = new Map(list.map((c) => [c.name, c]));
      full = !partial;
      if (full) try { localStorage.setItem(TYPES_KEY, json); } catch (e) { /* full: only this session */ }
    } catch (e) { /* bad JSON: keep the old ones */ }
  }
  try { const saved = localStorage.getItem(TYPES_KEY); if (saved) setTypes(saved, false); } catch (e) { /* */ }
  window.setChuckTypes = setTypes;
  window.hasChuckTypes = () => full;

  // the class and its parents: [{ cls, from }] (from: the class that defines it)
  function lineage(name) {
    const out = [], seen = new Set();
    for (let c = classes.get(name); c && !seen.has(c.name); c = classes.get(c.parent)) { seen.add(c.name); out.push(c); }
    return out;
  }
  // members by name: { name, funcs: [...overloads], vars: [...], from }
  function members(typeName, staticOnly) {
    const byName = new Map();
    for (const c of lineage(typeName)) {
      for (const f of c.funcs) {
        if (f.ctor || (staticOnly && !f.static)) continue;
        const m = byName.get(f.name) || byName.set(f.name, { name: f.name, funcs: [], vars: [], from: c.name }).get(f.name);
        const sig = f.args.join(', ');
        if (!m.funcs.some((g) => g.args.join(', ') === sig)) m.funcs.push({ ...f, from: c.name });
      }
      for (const v of c.vars) {
        if (staticOnly && !v.static) continue;
        const m = byName.get(v.name) || byName.set(v.name, { name: v.name, funcs: [], vars: [], from: c.name }).get(v.name);
        if (!m.vars.length) m.vars.push({ ...v, from: c.name });
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  const fsig = (f) => `${f.ret} ${f.name}(${f.args.join(', ')})`;
  const vsig = (v) => `${v.type} ${v.name}`;
  const prefix = (x) => (x.static ? 'static ' : '');

  // names with a known class without a declaration in the code
  const BUILTIN_VARS = { me: ['Shred'], dac: ['DAC', 'UGen_Multi', 'UGen'], adc: ['ADC', 'UGen_Multi', 'UGen'],
    blackhole: ['UGen'], chout: ['IO'], cherr: ['IO'] };
  // the class of a variable: its declaration in the code ("SinOsc s", "SinOsc @ s", "SinOsc s[4]")
  function typeOfVar(model, name) {
    if (BUILTIN_VARS[name]) return BUILTIN_VARS[name].find((t) => classes.has(t)) || null;
    const re = new RegExp(`(?:^|[^\\w.])([A-Za-z_]\\w*)\\s*(?:\\[\\s*\\])*\\s*@?\\s+${name}\\b`, 'gm');
    const text = model.getValue();
    let m, found = null;
    while ((m = re.exec(text))) if (classes.has(m[1])) found = m[1];
    return found;
  }
  // what is left of a "." at (line, column): a class (static) or a variable (instance)
  // "s.", "s[2].", "Math.", "me.", "mtof" ... returns { type, isStatic } or null
  function resolveBefore(model, lineNumber, dotColumn) {
    let left = model.getLineContent(lineNumber).slice(0, dotColumn - 1).replace(/\s+$/, '');
    let arrayElem = false;
    while (/\]$/.test(left)) {   // s[i][j] -> s
      let depth = 0, i = left.length - 1;
      for (; i >= 0; i--) { if (left[i] === ']') depth++; else if (left[i] === '[' && --depth === 0) break; }
      left = left.slice(0, Math.max(0, i)).replace(/\s+$/, '');
      arrayElem = true;
    }
    const m = /([A-Za-z_]\w*)$/.exec(left);
    if (!m) return null;
    const word = m[1];
    const before = left.slice(0, left.length - word.length);
    if (/\.\s*$/.test(before)) {   // a chain a.b.c: the type of the member b
      const owner = resolveBefore(model, lineNumber, before.replace(/\s*\.\s*$/, '').length + 1);
      if (!owner) return null;
      const mem = members(owner.type, false).find((x) => x.name === word);
      const t = mem && (mem.vars[0] ? mem.vars[0].type : mem.funcs[0] && mem.funcs[0].ret);
      return t && classes.has(t) ? { type: t, isStatic: false } : null;
    }
    if (classes.has(word) && !arrayElem) return { type: word, isStatic: true };
    const t = typeOfVar(model, word);
    return t ? { type: t, isStatic: false } : null;
  }

  const md = (s) => String(s || '').replace(/([\\`*_{}\[\]<>])/g, '\\$1');
  function memberDoc(m) {
    const lines = [];
    for (const f of m.funcs) lines.push('```chuck\n' + prefix(f) + fsig(f) + '\n```' + (f.doc ? '\n' + md(f.doc) : ''));
    for (const v of m.vars) lines.push('```chuck\n' + prefix(v) + vsig(v) + '\n```' + (v.doc ? '\n' + md(v.doc) : ''));
    return lines.join('\n\n');
  }
  // hover over a class or a variable: what it is and everything it has
  function classDoc(typeName, varName) {
    const chain = lineage(typeName);
    if (!chain.length) return null;
    const c = chain[0];
    const head = (varName ? `\`${varName}\` : ` : '') + `**${c.name}**` +
      (chain.length > 1 ? ' — ' + chain.slice(1).map((x) => x.name).join(' → ') : '');
    const out = [head];
    if (c.doc) out.push(md(c.doc));
    const ctors = c.funcs.filter((f) => f.ctor && f.args.length);
    if (ctors.length) out.push(`**${t('hover.ctors')}**\n\n` + ctors.map((f) => '`' + c.name + '(' + f.args.join(', ') + ')`').join('  \n'));
    // the class's own members first, then each parent's (as in the ChucK reference)
    const order = new Map(chain.map((x, i) => [x.name, i]));
    const all = members(typeName, false).sort((a, b) => (order.get(a.from) - order.get(b.from)) || a.name.localeCompare(b.name));
    const own = (x) => (x.from === c.name ? '' : `  · ${x.from}`);
    const fns = all.filter((x) => x.funcs.length), vars = all.filter((x) => x.vars.length && !x.funcs.length);
    if (fns.length) out.push(`**${t('hover.functions')}**\n\n` + fns.map((x) =>
      x.funcs.map((f) => '`' + prefix(f) + fsig(f) + '`' + own(x)).join('  \n')).join('  \n'));
    if (vars.length) out.push(`**${t('hover.vars')}**\n\n` + vars.map((x) => '`' + prefix(x.vars[0]) + vsig(x.vars[0]) + '`' + own(x)).join('  \n'));
    return out.join('\n\n');
  }

  // comments and strings do not declare anything
  const codeOnly = (text) => text.replace(/\/\/.*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*"/g, ' ');
  // the names this file declares: variables ("float tb", "SinOsc a, b[4]", "SinOsc @ s", arguments),
  // functions and classes: name -> { type, kind: 'var' | 'fun' | 'class' }
  function declaredNames(text) {
    const code = codeOnly(text), out = new Map();
    const own = [...code.matchAll(/\bclass\s+([A-Za-z_]\w*)/g)].map((m) => m[1]);
    for (const n of own) out.set(n, { type: 'class', kind: 'class' });
    const isType = (n) => types.includes(n) || classes.has(n) || ugens.includes(n) || own.includes(n);
    const re = /(?<![\w.])([A-Za-z_]\w*)((?:\s*\[\s*\])*)(?:\s+|\s*@\s*|(?<=\])\s*)([A-Za-z_]\w*)/g;
    let m;
    while ((m = re.exec(code))) {
      const [all, type, dims, name] = m;
      // the second word may be the type of the next pair ("global float x"): look at it again
      re.lastIndex = m.index + all.length - name.length;
      if (!isType(type) || isType(name) || keywords.includes(name)) continue;
      let rest = code.slice(m.index + all.length);
      const isFn = /^\s*\(/.test(rest) && /\b(?:fun|function)\b[^;{}()]*$/.test(code.slice(0, m.index));
      const add = (n, d) => { if (!out.has(n)) out.set(n, { type: type + d.replace(/\s+/g, ''), kind: isFn ? 'fun' : 'var' }); };
      const arr = /^(?:\s*\[[^\]]*\])*/;
      const size = (r) => '[]'.repeat((arr.exec(r)[0].match(/\[/g) || []).length);
      add(name, dims + size(rest));
      // "SinOsc a, b;" (but not the next argument in "int a, float b")
      for (let n; !isFn && (n = /^((?:\s*\[[^\]]*\])*)\s*,\s*@?\s*([A-Za-z_]\w*)(?=\s*[,;=)\[])/.exec(rest)) && !isType(n[2]);) {
        rest = rest.slice(n[0].length);
        add(n[2], size(rest));
      }
    }
    return out;
  }

  // the counter for a new "for": the first of i, j, k... that no loop around the cursor uses
  function loopVar(before) {
    const code = codeOnly(before);
    const re = /\bfor\s*\(|[(){};]/g, blocks = [];
    let m, pending = [], header = -1, depth = 0;   // pending: loops whose body has not started yet
    while ((m = re.exec(code))) {
      const c = m[0];
      if (c.startsWith('for')) { header = re.lastIndex; depth = 1; }
      else if (header >= 0) {
        if (c === '(') depth++;
        else if (c === ')' && --depth === 0) {
          const v = /\b(?:int|float|auto)\s+(\w+)/.exec(code.slice(header, m.index));
          if (v) pending.push(v[1]);
          header = -1;
        }
      }
      else if (c === '{') { blocks.push(pending); pending = []; }
      else if (c === '}') { blocks.pop(); pending = []; }
      else if (c === ';') pending = [];
    }
    const used = new Set([...blocks.flat(), ...pending]);
    return [...'ijklmn'].find((v) => !used.has(v)) || 'i';
  }

  monaco.languages.registerCompletionItemProvider('chuck', {
    triggerCharacters: ['.'],
    provideCompletionItems(model, position) {
      const w = model.getWordUntilPosition(position);
      const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
        startColumn: w.startColumn, endColumn: w.endColumn };
      // after a ".": the members of what is on the left
      const charBefore = model.getLineContent(position.lineNumber)[w.startColumn - 2];
      if (charBefore === '.') {
        const r = resolveBefore(model, position.lineNumber, w.startColumn - 1);
        if (!r) return { suggestions: [] };
        return { suggestions: members(r.type, r.isStatic).map((m) => {
          const isFn = m.funcs.length > 0, first = isFn ? m.funcs[0] : m.vars[0];
          return {
            label: { label: m.name, description: isFn ? first.ret : first.type,
                     detail: isFn ? '(' + first.args.join(', ') + ')' + (m.funcs.length > 1 ? ` +${m.funcs.length - 1}` : '') : '' },
            kind: isFn ? K.Method : K.Field, insertText: m.name, range,
            documentation: { value: memberDoc(m) },
            sortText: (m.from === r.type ? '0' : '1') + m.name,
          };
        }) };
      }
      // right after a type ("int ", "SinOsc ") a new name is being written: a list here would
      // replace it on Tab or Enter (e.g. the counter of the "for" snippet)
      const decl = /(\w+)?\s*\b(\w+)\s+@?\s*$/.exec(model.getLineContent(position.lineNumber).slice(0, w.startColumn - 1));
      if (decl && decl[1] !== 'class' && (decl[2] === 'void' || types.includes(decl[2]) || classes.has(decl[2]))) return { suggestions: [] };
      const out = [];
      // the file's own names first
      const mine = declaredNames(model.getValue());
      for (const [name, d] of mine)
        out.push({ label: { label: name, description: d.type }, insertText: name, range, sortText: '!' + name,
          kind: d.kind === 'fun' ? K.Function : d.kind === 'class' ? K.Class : K.Variable });
      const counter = loopVar(model.getValueInRange({ startLineNumber: 1, startColumn: 1,
        endLineNumber: position.lineNumber, endColumn: w.startColumn }));
      for (const [label, text, doc] of snippets)
        out.push({ label, kind: K.Snippet, insertText: label === 'for' ? text.replace('${1:i}', '${1:' + counter + '}') : text, insertTextRules: Rule, documentation: t(doc), range, sortText: '0' + label });
      for (const k of keywords) out.push({ label: k, kind: K.Keyword, insertText: k, range });
      for (const k of builtins) out.push({ label: k, kind: K.Constant, insertText: k, range });
      for (const k of types) out.push({ label: k, kind: K.TypeParameter, insertText: k, range });
      const names = classes.size ? [...classes.keys()].filter((n) => !types.includes(n) && !mine.has(n)) : ugens;
      for (const k of names) {
        const c = classes.get(k);
        out.push({ label: k, kind: K.Class, insertText: k, range, detail: c && c.parent ? `extends ${c.parent}` : undefined,
          documentation: c && c.doc ? { value: md(c.doc) } : undefined });
      }
      return { suggestions: out };
    }
  });

  monaco.languages.registerHoverProvider('chuck', {
    provideHover(model, position) {
      if (!classes.size) return null;
      const w = model.getWordAtPosition(position);
      if (!w) return null;
      const range = new monaco.Range(position.lineNumber, w.startColumn, position.lineNumber, w.endColumn);
      const line = model.getLineContent(position.lineNumber);
      if (/\.\s*$/.test(line.slice(0, w.startColumn - 1))) {   // a member: s.freq
        const dot = line.slice(0, w.startColumn - 1).replace(/\s+$/, '').length;
        const r = resolveBefore(model, position.lineNumber, dot);
        const m = r && members(r.type, false).find((x) => x.name === w.word);
        return m ? { range, contents: [{ value: `**${m.from}.${m.name}**\n\n` + memberDoc(m) }] } : null;
      }
      if (classes.has(w.word)) return { range, contents: [{ value: classDoc(w.word) }] };
      const tv = typeOfVar(model, w.word);
      return tv ? { range, contents: [{ value: classDoc(tv, w.word) }] } : null;
    }
  });
};
