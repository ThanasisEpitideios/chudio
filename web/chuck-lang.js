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
    ['for', 'for (0 => int ${1:i}; $1 < ${2:n}; $1++)\n{\n\t$0\n}', 'for'],
    ['fun', 'fun ${1:void} ${2:name}(${3})\n{\n\t$0\n}', 'snip.fun'],
    ['spork', 'spork ~ ${1:fn}();', 'snip.spork'],
    ['print', '<<< ${1:"text"}, ${2:""} >>>;', 'snip.print'],
    ['class', 'class ${1:Name} extends ${2:Chugraph}\n{\n\tinlet => outlet;\n\t$0\n}', 'snip.class'],
  ];
  monaco.languages.registerCompletionItemProvider('chuck', {
    provideCompletionItems(model, position) {
      const w = model.getWordUntilPosition(position);
      const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
        startColumn: w.startColumn, endColumn: w.endColumn };
      const out = [];
      for (const [label, text, doc] of snippets)
        out.push({ label, kind: K.Snippet, insertText: text, insertTextRules: Rule, documentation: t(doc), range, sortText: '0' + label });
      for (const k of keywords) out.push({ label: k, kind: K.Keyword, insertText: k, range });
      for (const k of builtins) out.push({ label: k, kind: K.Constant, insertText: k, range });
      for (const k of types) out.push({ label: k, kind: K.TypeParameter, insertText: k, range });
      for (const k of ugens) out.push({ label: k, kind: K.Class, insertText: k, range });
      return { suggestions: out };
    }
  });
};
