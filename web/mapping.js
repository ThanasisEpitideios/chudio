// Mappings of a global, read from the code (WebChucK style).
// In the WebChucK IDE a slider is always 0..1, and the code scales it:
//   global float v;
//   while (true) { (v * 900) + 100 => s.freq; 1::ms => now; }
// find() looks for such expressions ("expr with v => target", or the same as a call,
// "s.freq(expr with v)") and returns a function of v,
// so the panel can show the result (100..1000) while it still sends 0..1 to the global.
// Numbers, the global itself, + - * / % and a few Std/Math functions are understood, and also
// variables with one constant value ("1000 => float r;"): a variable assigned in more than one place,
// changed with +=> or ++ is not constant, and an expression with it is skipped.
// Another global in the expression ("v * base") is read live: find() is given its current value.
// A duration is read too: "(1 + v * 100)::samp => now" gives 1..101 with the unit samp
// (one unit per expression: "v::ms + 10::samp" would need the sample rate, and is skipped).
(function (root) {
'use strict';

const dbtorms = (db) => (db <= 0 ? 0 : Math.pow(10, (db - 100) / 20));
const rmstodb = (r) => (r <= 0 ? 0 : Math.max(0, 20 * Math.log10(r) + 100));
const dbtopow = (db) => (db <= 0 ? 0 : Math.pow(10, (db - 100) / 10));
const powtodb = (p) => (p <= 0 ? 0 : Math.max(0, 10 * Math.log10(p) + 100));
const scale = (v, a, b, c, d) => c + (v - a) * (d - c) / (b - a);
const UNITS = ['samp', 'ms', 'second', 'minute', 'hour', 'day', 'week'];
const FUNCS = {
  'Std.mtof': (m) => 440 * Math.pow(2, (m - 69) / 12),
  'Std.ftom': (f) => 69 + 12 * Math.log2(f / 440),
  'Std.dbtorms': dbtorms, 'Std.rmstodb': rmstodb, 'Std.dbtopow': dbtopow, 'Std.powtodb': powtodb,
  'Std.dbtolin': (db) => Math.pow(10, db / 20), 'Std.lintodb': (x) => 20 * Math.log10(x),
  'Std.fabs': Math.abs, 'Std.abs': Math.abs, 'Std.scalef': scale,
  'Math.map': scale, 'Math.clampf': (v, a, b) => Math.min(b, Math.max(a, v)),
  'Math.pow': Math.pow, 'Math.exp': Math.exp, 'Math.log': Math.log, 'Math.log2': Math.log2,
  'Math.log10': Math.log10, 'Math.sqrt': Math.sqrt, 'Math.sin': Math.sin, 'Math.cos': Math.cos,
  'Math.tan': Math.tan, 'Math.fabs': Math.abs, 'Math.abs': Math.abs, 'Math.floor': Math.floor,
  'Math.ceil': Math.ceil, 'Math.round': Math.round, 'Math.trunc': Math.trunc,
  'Math.min': Math.min, 'Math.max': Math.max,
};

// comments and strings become spaces (positions stay the same)
function strip(text) {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, (m) => m.replace(/[^\n]/g, ' '));
}

function tokenize(text) {
  const re = /(\d+\.\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|\d+(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(::|[@+\-*/%]?=>|=<|[-+*/%().,;{}\[\]<>!=&|^$:?~@#])|(\s+)/gi;
  const out = [];
  let m;
  while ((m = re.exec(text))) {
    if (m[4]) continue;
    if (m[1]) out.push({ k: 'num', v: +m[1], int: !/[.e]/i.test(m[1]), s: m.index, e: re.lastIndex });
    else if (m[2]) out.push({ k: 'id', v: m[2], s: m.index, e: re.lastIndex });
    else out.push({ k: 'op', v: m[3], s: m.index, e: re.lastIndex });
  }
  return out;
}

// parses toks[i..j) as one expression; returns { node, usesVar, used } or null
// env: constant variables (name -> { v, int }); used: the ones the expression reads
function parse(toks, i, j, name, env) {
  let p = i, uses = false;
  const used = [], globals = [];
  let unit = null;
  const peek = () => (p < j ? toks[p] : null);
  const isOp = (v) => { const t = peek(); return t && t.k === 'op' && t.v === v; };
  function primary() {
    const t = peek();
    if (!t) throw 0;
    if (t.k === 'num') { p++; return { n: t.v, int: t.int }; }
    if (isOp('(')) { p++; const e = expr(); if (!isOp(')')) throw 0; p++; return e; }
    if (t.k === 'id' && t.v === name) { p++; uses = true; return { x: true }; }
    if (t.k === 'id' && env && env.has(t.v) && !(toks[p + 1] && toks[p + 1].v === '.')) {
      p++;
      const c = env.get(t.v);
      if (c.live) { if (!globals.includes(t.v)) globals.push(t.v); return { g: t.v, int: c.int }; }
      if (!used.includes(t.v)) used.push(t.v);
      return { n: c.v, int: c.int };
    }
    if (t.k === 'id' && toks[p + 1] && toks[p + 1].v === '.' && toks[p + 2] && toks[p + 2].k === 'id') {
      const fn = t.v + '.' + toks[p + 2].v;
      if (!FUNCS[fn]) throw 0;
      p += 3;
      if (!isOp('(')) throw 0;
      p++;
      const args = [];
      if (!isOp(')')) for (;;) { args.push(expr()); if (isOp(',')) { p++; continue; } break; }
      if (!isOp(')')) throw 0;
      p++;
      if (args.length !== FUNCS[fn].length) throw 0;
      return { f: fn, args };
    }
    throw 0;
  }
  // x::ms (binds tighter than * and unary -, as in ChucK)
  function dur() {
    let a = primary();
    while (isOp('::')) {
      p++;
      const u = peek();
      if (!u || u.k !== 'id' || !UNITS.includes(u.v) || (unit && unit !== u.v)) throw 0;
      p++;
      unit = u.v;
    }
    return a;
  }
  function unary() {
    if (isOp('-')) { p++; return { op: 'neg', a: unary() }; }
    if (isOp('+')) { p++; return unary(); }
    return dur();
  }
  function term() {
    let a = unary();
    while (isOp('*') || isOp('/') || isOp('%')) { const op = peek().v; p++; a = { op, a, b: unary() }; }
    return a;
  }
  function expr() {
    let a = term();
    while (isOp('+') || isOp('-')) { const op = peek().v; p++; a = { op, a, b: term() }; }
    return a;
  }
  try {
    const node = expr();
    return p === j ? { node, usesVar: uses, used, globals, unit } : null;
  } catch (e) { return null; }
}

// evaluates with ChucK's int arithmetic where both sides are int; get(name): another global's value
function evaluate(node, x, xInt, get) {
  const ev = (n) => {
    if ('n' in n) return { v: n.n, int: n.int };
    if (n.g) return { v: get ? +get(n.g) || 0 : 0, int: n.int };
    if (n.x) return { v: x, int: xInt };
    if (n.f) return { v: FUNCS[n.f](...n.args.map((a) => ev(a).v)), int: false };
    if (n.op === 'neg') { const a = ev(n.a); return { v: -a.v, int: a.int }; }
    const a = ev(n.a), b = ev(n.b), int = a.int && b.int;
    let v;
    switch (n.op) {
      case '+': v = a.v + b.v; break;
      case '-': v = a.v - b.v; break;
      case '*': v = a.v * b.v; break;
      case '/': v = int ? Math.trunc(a.v / b.v) : a.v / b.v; break;
      default: v = int ? Math.trunc(a.v % b.v) : a.v % b.v; break;
    }
    return { v, int };
  };
  return ev(node).v;
}

const isChuck = (t) => t && t.k === 'op' && /^[@+\-*/%]?=>$/.test(t.v);
const isEnd = (t) => !t || (t.k === 'op' && (t.v === ';' || t.v === '{' || t.v === '}'));

// the text after "=>" up to the next chuck operator or the end of the statement
function targetAt(toks, src, k) {
  let e = k + 1;
  while (e < toks.length && !isEnd(toks[e]) && !isChuck(toks[e])) e++;
  if (e === k + 1) return null;
  const words = toks.slice(k + 1, e);
  const text = src.slice(words[0].s, words[words.length - 1].e).replace(/\s+/g, ' ').trim();
  // "float f" / "int f": a new variable; the panel names the variable
  const decl = words.length === 2 && words[0].k === 'id' && /^(float|int|dur)$/.test(words[0].v) && words[1].k === 'id';
  return { text: decl ? words[1].v : text, decl: decl ? words[1].v : null };
}

// a method call with its "(" at k, e.g. "s.freq(" or "osc[i].freq(": { text: 's.freq', end } with end the
// index of its ")"; null for anything else (Std / Math functions are part of an expression, not a target)
function callAt(toks, src, k) {
  if (toks[k].v !== '(' || !toks[k - 1] || toks[k - 1].k !== 'id' || !toks[k - 2] || toks[k - 2].v !== '.') return null;
  let s = k - 1;
  while (toks[s - 1] && toks[s - 1].v === '.') {
    s -= 2;
    while (toks[s] && toks[s].v === ']') {            // an array element: back to its "["
      let depth = 0;
      for (; s >= 0; s--) if (toks[s].v === ']') depth++; else if (toks[s].v === '[' && --depth === 0) break;
      s--;
    }
    if (!toks[s] || toks[s].k !== 'id') return null;
  }
  if (/^(Std|Math|Machine)$/.test(toks[s].v)) return null;
  let depth = 0, end = k;
  for (; end < toks.length && !isEnd(toks[end]); end++)
    if (toks[end].v === '(') depth++; else if (toks[end].v === ')' && --depth === 0) break;
  if (!toks[end] || toks[end].v !== ')') return null;
  return { text: src.slice(toks[s].s, toks[k - 1].e).replace(/\s+/g, ''), end };
}

// one step further: "f => s.freq" or "s.freq(f)" for a variable f made by "expr => float f"
function followVar(toks, src, v) {
  for (let i = 0; i + 1 < toks.length; i++) {
    if (toks[i].k !== 'id' || toks[i].v !== v) continue;
    const call = i > 0 && toks[i + 1].v === ')' && callAt(toks, src, i - 1);
    if (call) return call.text;
    if (toks[i + 1].v !== '=>') continue;
    const prev = toks[i - 1];
    if (prev && !isEnd(prev) && !(prev.k === 'op' && prev.v === ')')) continue;   // v must start the statement
    const t = targetAt(toks, src, i + 1);
    if (t && !t.decl) return t.text;
  }
  return null;
}

// first token of the expression before the chuck operator at k (null: the middle of a chain a => b => c)
function lhsStart(toks, k) {
  let s = k - 1;
  while (s >= 0 && !isEnd(toks[s]) && !isChuck(toks[s])) s--;
  return s >= 0 && isChuck(toks[s]) ? null : s + 1;
}

// the longest tail of toks[s..k) that starts a statement and is an expression
// ("if (x) 2 * v => y" gives "2 * v"; "base + 100 * v" is not taken as "100 * v")
function tailExpr(toks, s, k, name, env) {
  for (let i = s; i < k; i++) {
    const prev = toks[i - 1], first = toks[i];
    const ok = i === s || (prev.v === ')' && first.k !== 'op') || (prev.v === ')' && first.v === '(') ||
      (prev.k === 'id' && /^(else|do)$/.test(prev.v));
    if (!ok) continue;
    const hit = parse(toks, i, k, name, env);
    if (hit) return Object.assign(hit, { at: i });
  }
  return null;
}

// variables with one constant value: "1000 => float r;", "float r; 2 * 500 => r;", "float r = 1000;"
function constants(toks, src, name) {
  const TYPES = /^(float|int)$/;
  const assigns = new Map();    // variable -> [{ s, k, int }] (s..k: the expression; s < 0: not constant)
  const bad = new Set(['now', 'true', 'false', 'pi', 'e', name]);
  const add = (v, a) => { if (!assigns.has(v)) assigns.set(v, []); assigns.get(v).push(a); };
  const types = new Map();
  for (let i = 0; i + 1 < toks.length; i++) {
    const t = toks[i], n = toks[i + 1];
    if (t.k === 'id' && TYPES.test(t.v) && n.k === 'id') types.set(n.v, t.v === 'int');
    if (t.k === 'id' && t.v === 'global' && n.k === 'id' && toks[i + 2] && toks[i + 2].k === 'id') bad.add(toks[i + 2].v);
    // ++ / -- change a variable
    if (t.k === 'op' && n.k === 'op' && ((t.v === '+' && n.v === '+') || (t.v === '-' && n.v === '-'))) {
      if (toks[i - 1] && toks[i - 1].k === 'id') bad.add(toks[i - 1].v);
      if (toks[i + 2] && toks[i + 2].k === 'id') bad.add(toks[i + 2].v);
    }
    // float r = expr;
    if (t.k === 'id' && TYPES.test(t.v) && n.k === 'id' && toks[i + 2] && toks[i + 2].v === '=') {
      let e = i + 3;
      while (e < toks.length && !isEnd(toks[e])) e++;
      add(n.v, { s: i + 3, k: e });
    }
  }
  for (let k = 0; k < toks.length; k++) {
    if (!isChuck(toks[k])) continue;
    // the target: "r" or "float r", alone before the end of the statement or the next chuck operator
    let e = k + 1;
    while (e < toks.length && !isEnd(toks[e]) && !isChuck(toks[e])) e++;
    const w = toks.slice(k + 1, e);
    let v = null;
    if (w.length === 1 && w[0].k === 'id') v = w[0].v;
    else if (w.length === 2 && w[0].k === 'id' && TYPES.test(w[0].v) && w[1].k === 'id') v = w[1].v;
    if (!v) continue;
    const s = lhsStart(toks, k);
    if (toks[k].v !== '=>' && toks[k].v !== '@=>') { bad.add(v); continue; }   // +=> -=> ...
    add(v, { s: s === null ? -1 : s, k });
  }
  const env = new Map();
  for (let changed = true; changed;) {
    changed = false;
    for (const [v, list] of assigns) {
      if (env.has(v) || bad.has(v) || list.length !== 1 || list[0].s < 0) continue;
      const hit = parse(toks, list[0].s, list[0].k, name, env);
      if (!hit || hit.usesVar || hit.unit) continue;
      const isInt = !!types.get(v);
      let x = evaluate(hit.node, 0, false);
      if (!isFinite(x)) continue;
      if (isInt) x = Math.trunc(x);
      env.set(v, { v: x, int: isInt });
      changed = true;
    }
  }
  return env;
}

function numericallyLinear(f) {
  const f0 = f(0), f1 = f(1), a = f1 - f0;
  for (const x of [-3, 0.25, 0.5, 0.75, 2, 10]) {
    const y = f(x);
    if (!isFinite(y) || Math.abs(y - (a * x + f0)) > 1e-9 * Math.max(1, Math.abs(y))) return null;
  }
  return { a, b: f0 };
}

// texts: code of the open files; name/type: the global (type 'float' or 'int');
// get(name): the current value of another global (read each time f is called).
// Returns [{ f(raw) -> result, expr, target, linear: {a, b} | null, globals: [names] }], in code order.
function find(texts, name, type, get) {
  const out = [];
  const seen = new Set();
  const declRe = new RegExp('global\\s+(?:float|int)\\s+' + name + '\\b');
  for (const raw of texts) {
    if (!raw || !declRe.test(raw)) continue;
    const src = strip(raw);
    const toks = tokenize(src);
    const env = constants(toks, src, name);
    // the other float/int globals of this file: read live
    const gre = /global\s+(float|int)\s+(\w+)\s*[;=,]/g;
    let gm;
    while ((gm = gre.exec(src))) if (gm[2] !== name) env.set(gm[2], { live: true, int: gm[1] === 'int' });
    for (let k = 0; k < toks.length; k++) {
      const call = callAt(toks, src, k);
      if (!call && toks[k].v !== '=>') continue;
      const s = call ? k + 1 : lhsStart(toks, k);
      if (s === null) continue;                         // the middle of a chain: a => b => c
      const stop = call ? call.end : k;                 // the expression is toks[..stop)
      const hit = call ? parse(toks, s, stop, name, env) : tailExpr(toks, s, stop, name, env);
      if (!hit || !hit.usesVar) continue;
      const at = call ? s : hit.at;
      const node = hit.node;
      if (node.x) continue;                             // just "v => ...": nothing to show
      const target = call || targetAt(toks, src, k);
      if (!target) continue;
      const label = target.decl ? (followVar(toks, src, target.decl) || target.text) : target.text;
      let expr = src.slice(toks[at].s, toks[stop - 1].e).replace(/\s+/g, ' ').trim();
      if (hit.used.length) expr += '  (' + hit.used.map((u) => `${u} = ${+env.get(u).v.toFixed(6)}`).join(', ') + ')';
      const key = expr + '=>' + label;
      if (seen.has(key)) continue;
      seen.add(key);
      const isInt = type === 'int';
      const f = (x) => evaluate(node, x, isInt, get);
      // with other globals the line can change: linear is computed again each time
      out.push({ f, expr, target: label, globals: hit.globals, unit: hit.unit,
        get linear() { return numericallyLinear(f); } });
    }
  }
  return out;
}

// the raw value in lo..hi whose result is y (null: no such value, e.g. not monotonic)
function invert(m, y, lo, hi, isInt) {
  let x;
  const lin = m.linear;
  if (lin) {
    if (lin.a === 0) return null;
    x = (y - lin.b) / lin.a;
  } else {
    const N = 64;
    let prev = m.f(lo), dir = 0;
    for (let i = 1; i <= N; i++) {
      const cur = m.f(lo + (hi - lo) * i / N);
      if (!isFinite(cur)) return null;
      const d = Math.sign(cur - prev);
      if (d && dir && d !== dir) return null;
      if (d) dir = d;
      prev = cur;
    }
    if (!dir) return null;
    let a = lo, b = hi;
    for (let i = 0; i < 60; i++) {
      const mid = (a + b) / 2;
      if ((m.f(mid) < y) === (dir > 0)) a = mid; else b = mid;
    }
    x = (a + b) / 2;
  }
  x = Math.min(hi, Math.max(lo, x));
  return isInt ? Math.round(x) : x;
}

root.ChuckMapping = { find, invert, evaluate, FUNCS };
})(typeof window !== 'undefined' ? window : globalThis);
