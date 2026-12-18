// Controls from ChucK's globals (as in the WebChucK IDE):
//   global float -> slider   (forms: hslider, vslider, knob, number)
//   global int   -> toggle   (forms: toggle, button, hslider, vslider, knob, number)
//   global Event -> bang     (broadcast)
//   global int[] / float[]   -> a row of controls, one per element (forms: boxes, steps,
//                               pads for 0/1, text). + / − (or text with more or fewer
//                               numbers) change the size; the code should read size() every step.
//   Groups: arrays with the same group (a comment "// group a" on the declaration line, or the
//   group chosen in ⚙, which takes precedence) share one size: changing it resizes them all.
//   Playhead: "global int pos;  // playhead a" (a group, or an array's name). The code writes the
//   current step into pos, the panel highlights that element; pos itself is not shown as a control.
//
// Form and range are changed from each control's ⚙ and stored in localStorage.
// Optionally, a comment on the declaration line gives the range/form:
//   global float cutoff;   // knob 20..8000
// Floats glide to a new value (default 20 ms, "smooth 50" in the comment or ⚙; "smooth 0": at once),
// sample by sample in the VM, like Pd's line~: a dragged slider does not click.
// WebChucK style: when the code scales a global, as in "(v * 900) + 100 => s.freq;", the control
// still sends v (0..1 by default) but shows the result (100..1000) and the target (mapping.js).
// The .ck code stays plain ChucK.
(function () {
'use strict';

const FORMS = {
  float: ['hslider', 'vslider', 'knob', 'number'],
  int: ['toggle', 'button', 'hslider', 'vslider', 'knob', 'number'],
  Event: ['bang'],
  'int[]': ['boxes', 'steps', 'pads', 'text'],
  'float[]': ['steps', 'boxes', 'text'],
};
const isArr = (type) => type.endsWith('[]');
const sameVal = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]) : a === b);
const FORM_LABEL = (f) => t('form.' + f);
const STORE = 'chudio.controls';
const MAX_ARRAY = 256;   // as ChuckEngine::kMaxArray
const DEFAULT_SMOOTH = 20;   // ms

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function niceCeil(x) {
  if (x <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  for (const m of [1, 2, 5, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}
function fmt(v, min, max, isInt) {
  if (isInt) return String(Math.round(v));
  const r = Math.abs(max - min);
  return r >= 100 ? Math.round(v).toString() : r >= 10 ? v.toFixed(1) : r >= 1 ? v.toFixed(2) : v.toFixed(3);
}

window.Controls = function ({ box, emit, codeTexts }) {
  let list = [];                 // [{ name, type, value }] all of the VM's globals
  let sig = '';
  let filter = null;             // Set of names shown (null: all)
  let emptyHtml = '';            // message when the filter leaves nothing
  const live = new Map();        // name -> { update(v), busyUntil, dragging, value }
  const guessed = new Map();     // name -> { min, max } from the first value (fixed for the session)
  let openGear = null;
  const resized = new Map();     // name -> { values, until }: a new size we sent, until the VM shows it
  let groupOf = new Map();       // array name -> { id, names: [...] } (arrays that share a size)
  let groupIds = [];             // groups in use (offered in ⚙ next to a..d)
  let playheads = new Map();     // int global -> target (group id or array name)

  const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { return {}; } };
  const save = (all) => { try { localStorage.setItem(STORE, JSON.stringify(all)); } catch (e) { /* */ } };
  let user = load();
  window.addEventListener('storage', (e) => { if (e.key === STORE) { user = load(); render(true); } });

  // comment hints from the code of the open files
  function hints() {
    const out = new Map();
    const re = /global\s+(float|int)\s+(\w+)[^\n]*?\/\/([^\n]*)/g;
    for (const text of codeTexts()) {
      let m;
      while ((m = re.exec(text))) {
        const h = {};
        const r = /(-?\d*\.?\d+)\s*\.\.\s*(-?\d*\.?\d+)/.exec(m[3]);
        if (r) { h.min = +r[1]; h.max = +r[2]; }
        const w = /\b(knob|vslider|hslider|slider|toggle|button|number|boxes|steps|pads|text)\b/.exec(m[3]);
        if (w) h.form = w[1] === 'slider' ? 'hslider' : w[1];
        const gr = /\bgroup\s+(\w+)/.exec(m[3]);
        if (gr) h.group = gr[1];
        const ph = /\bplayhead\s+(\w+)/.exec(m[3]);
        if (ph) h.playhead = ph[1];
        const sm = /\bsmooth\s+(\d*\.?\d+)/.exec(m[3]);
        if (sm) h.smooth = +sm[1];
        if (Object.keys(h).length) out.set(m[2], h);
      }
    }
    return out;
  }

  // expressions of a float/int global in the code: "1000 * v => s.freq" (mapping.js)
  // other globals in the expression ("v * base") are read live: the value on screen, else the VM's
  const valueOf = (n) => { const c = live.get(n); if (c) return c.value; const x = list.find((g) => g.name === n); return x ? x.value : 0; };
  const mapsOf = (g, texts) => ((g.type === 'float' || g.type === 'int') && window.ChuckMapping
    ? window.ChuckMapping.find(texts, g.name, g.type, valueOf) : []);

  function config(g, hint, maps) {
    const u = user[g.name] || {};
    const forms = FORMS[g.type];
    const binary = g.type === 'int[]' && g.value.every((x) => x === 0 || x === 1);
    let form = u.form || (hint && hint.form) || (binary ? 'pads' : forms[0]);
    if (!forms.includes(form)) form = forms[0];
    if (!guessed.has(g.name)) {
      // arrays: the range comes from the largest element
      const vals = isArr(g.type) ? g.value : [g.value];
      const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
      const v = hi > -lo ? hi : lo, a = Math.abs(v);
      let min = 0, max = 1;
      if (g.type === 'int[]') { if (!binary) { max = lo >= 0 && hi <= 127 ? 127 : niceCeil(Math.max(hi, -lo) * 2); min = lo < 0 ? -max : 0; } }
      else if (g.type === 'int') { max = v > 1 ? niceCeil(v * 2) : 10; min = v < 0 ? -niceCeil(a * 2) : 0; }
      else if (v > 1) max = niceCeil(v * 2);
      else if (v < 0) { max = niceCeil(a * 2); min = -max; }
      guessed.set(g.name, { min, max });
    }
    const gs = guessed.get(g.name);
    const min = u.min ?? (hint && hint.min) ?? gs.min;
    const max = u.max ?? (hint && hint.max) ?? gs.max;
    // floats glide to a new value in `smooth` ms (as Pd's line~), so a dragged slider does not click
    const smooth = g.type === 'float' ? Math.max(0, u.smooth ?? (hint && hint.smooth) ?? DEFAULT_SMOOTH) : 0;
    maps = maps || [];
    const map = maps.length && !u.raw && ['hslider', 'vslider', 'knob', 'number'].includes(form) ? maps[0] : null;
    return { form, min, max: max === min ? min + 1 : max, hidden: !!u.hidden, smooth, map, maps };
  }

  function setUser(name, patch) {
    user[name] = Object.assign({}, user[name] || {}, patch);
    for (const k of Object.keys(user[name])) if (user[name][k] === undefined) delete user[name][k];
    save(user);
    render(true);
  }

  // ---------------------------------------------------------------- updates from C++
  function setList(newList) {
    // right after a resize the VM may still answer with the old size: show ours for a moment
    const t0 = performance.now();
    list = newList.map((g) => {
      const r = resized.get(g.name);
      if (!r) return g;
      if (t0 > r.until || (Array.isArray(g.value) && g.value.length === r.values.length)) { resized.delete(g.name); return g; }
      return Object.assign({}, g, { value: r.values, size: r.values.length });
    });
    const s = JSON.stringify([list.map((g) => [g.name, g.type, isArr(g.type) ? g.value.length : 0]), filter ? [...filter] : null, emptyHtml]);
    if (s !== sig) { sig = s; render(true); return; }
    const now = performance.now();
    for (const g of list) {
      const c = live.get(g.name);
      if (c && !c.dragging && now > c.busyUntil && !sameVal(c.value, g.value)) c.update(g.value, false);
    }
    // a control whose result uses other globals: show it again when they change
    for (const c of live.values()) {
      if (!c.deps || !c.deps.length || c.dragging) continue;
      const d = JSON.stringify(c.deps.map(valueOf));
      if (d !== c.depSig) { c.depSig = d; c.update(c.value, false); }
    }
    showPlayheads();
  }

  // the arrays a playhead points to: a group's arrays, or one array
  const playTargets = (target) => {
    const names = [];
    for (const [n, grp] of groupOf) if (grp.id === target) names.push(n);
    return names.length ? names : live.has(target) ? [target] : [];
  };
  function showPlayheads() {
    for (const [name, target] of playheads) {
      const g = list.find((x) => x.name === name);
      if (!g) continue;
      for (const n of playTargets(target)) { const c = live.get(n); if (c && c.setPlay) c.setPlay(g.value); }
    }
  }

  // ramp: ms for the VM to glide to the value (0: at once)
  function send(c, name, v, ramp) {
    c.busyUntil = performance.now() + 400 + (ramp || 0);   // do not "jump" back before the new value comes back
    c.pending = v;
    if (c.timer) return;
    c.timer = setTimeout(() => { c.timer = 0; emit('setValue', { name, value: c.pending, ramp: ramp || 0 }); }, 16);
  }

  // one element of an array (several elements may change within one drag)
  function sendEl(c, name, index, v) {
    c.busyUntil = performance.now() + 400;
    c.pendingEl = c.pendingEl || new Map();
    c.pendingEl.set(index, v);
    if (c.timer) return;
    c.timer = setTimeout(() => {
      c.timer = 0;
      for (const [i, x] of c.pendingEl) emit('setElement', { name, index: i, value: x });
      c.pendingEl.clear();
    }, 16);
  }

  // a whole array with a new size
  function sendArray(name, values, redraw = true) {
    values = values.slice(0, MAX_ARRAY);
    if (!values.length) return;
    resized.set(name, { values, until: performance.now() + 600 });
    emit('setArray', { name, values });
    if (redraw) setList(list);   // redraw with the new size now
  }

  // grow (copies of the last element) or shrink to len
  const fitTo = (vals, len) => (len <= vals.length ? vals.slice(0, len)
    : vals.concat(new Array(len - vals.length).fill(vals.length ? vals[vals.length - 1] : 0)));

  // new size for an array and the rest of its group; own: new values for `name` itself (from text)
  function resize(name, len, own) {
    len = Math.max(1, Math.min(MAX_ARRAY, len));
    const names = groupOf.has(name) ? groupOf.get(name).names : [name];
    for (const nm of names) {
      const c = live.get(nm), g = list.find((x) => x.name === nm);
      const cur = c ? c.value : g ? g.value : null;
      if (!cur) continue;
      const vals = nm === name && own ? own : fitTo(cur, len);
      if (vals.length !== cur.length || nm === name) sendArray(nm, vals, false);
    }
    setList(list);
  }

  // groups: from ⚙ (user[name].group; '' = none) or else from the comment "// group a"
  const groupName = (name, hint) => {
    const u = user[name];
    if (u && u.group !== undefined) return u.group;
    return (hint && hint.group) || '';
  };
  function findGroups(visible, hs) {
    groupOf = new Map();
    const byId = new Map();
    for (const g of visible) {
      if (!isArr(g.type)) continue;
      const id = groupName(g.name, hs.get(g.name));
      if (!id) continue;
      if (!byId.has(id)) byId.set(id, { id, names: [] });
      byId.get(id).names.push(g.name);
      groupOf.set(g.name, byId.get(id));
    }
    groupIds = [...byId.keys()];
  }

  function makeGroup(grp, members) {
    const el = document.createElement('div');
    el.className = 'arr-group';
    const n = Math.max(...members.map((g) => g.value.length));
    el.innerHTML = `<div class="arr-group-head" title="${t('ctl.arr.groupTitle', { names: grp.names.join(', ') })}">` +
      `<span class="lbl">${t('ctl.arr.group')} ${esc(grp.id)}</span><span class="arr-size">` +
      `<button class="sz minus" title="${t('ctl.arr.minus')}">−</button><span class="n">${n}</span>` +
      `<button class="sz plus" title="${t('ctl.arr.plus')}">+</button></span></div>`;
    const first = grp.names.find((nm) => members.some((g) => g.name === nm)) || members[0].name;
    el.querySelector('.sz.plus').onclick = () => resize(first, n + 1);
    el.querySelector('.sz.minus').onclick = () => resize(first, n - 1);
    el.querySelector('.sz.minus').disabled = n <= 1;
    el.querySelector('.sz.plus').disabled = n >= MAX_ARRAY;
    return el;
  }

  // ---------------------------------------------------------------- drawing
  function render(force) {
    if (!force) return;
    box.innerHTML = '';
    live.clear();
    const shown = filter ? list.filter((g) => filter.has(g.name)) : list;
    const visible = shown.filter((g) => !(user[g.name] && user[g.name].hidden));
    const hidden = shown.length - visible.length;
    if (!shown.length && emptyHtml) { box.innerHTML = emptyHtml; return; }
    if (!shown.length) {
      box.innerHTML = `<div class="empty">${t('panel.help')}</div>`;
      return;
    }
    const hs = hints();
    const texts = codeTexts();
    const cfgOf = (g) => config(g, hs.get(g.name), mapsOf(g, texts));
    // order: as declared in the code of the open files, then alphabetical
    const pos = new Map();
    let base = 0;
    for (const text of codeTexts()) {
      const re = /global\s+(?:float|int|Event)\s+(\w+)/g;
      let m;
      while ((m = re.exec(text))) if (!pos.has(m[1])) pos.set(m[1], base + m.index);
      base += text.length + 1;
    }
    const order = (g) => (pos.has(g.name) ? pos.get(g.name) : Infinity);
    visible.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
    findGroups(visible, hs);
    // playheads: int globals that point to a group or an array on screen; they are not drawn as controls
    playheads = new Map();
    for (const g of visible) {
      const h = hs.get(g.name);
      if (g.type !== 'int' || !h || !h.playhead) continue;
      const target = h.playhead;
      if ([...groupOf.values()].some((grp) => grp.id === target) || visible.some((x) => x.name === target && isArr(x.type)))
        playheads.set(g.name, target);
    }
    const grid = document.createElement('div');
    grid.className = 'ctl-grid';
    const placed = new Set();
    for (const g of visible) {
      if (placed.has(g.name) || playheads.has(g.name)) continue;
      const grp = groupOf.get(g.name);
      if (!grp) { grid.appendChild(make(g, cfgOf(g))); continue; }
      // a group: one box with the shared size, at the place of its first array
      const members = visible.filter((x) => grp.names.includes(x.name));
      const gel = makeGroup(grp, members);
      for (const x of members) { placed.add(x.name); gel.appendChild(make(x, cfgOf(x))); }
      grid.appendChild(gel);
    }
    box.appendChild(grid);
    showPlayheads();
    if (hidden) {
      const b = document.createElement('button');
      b.className = 'link';
      b.textContent = t('ctl.showHidden', { n: hidden });
      b.onclick = () => { for (const g of shown) if (user[g.name]) delete user[g.name].hidden; save(user); render(true); };
      box.appendChild(b);
    }
  }

  function make(g, cfg) {
    const el = document.createElement('div');
    el.className = 'ctl ctl-' + cfg.form;
    const isInt = g.type === 'int';
    const c = { value: g.value, busyUntil: 0, dragging: false };
    live.set(g.name, c);
    const decl = isArr(g.type) ? `global ${g.type.slice(0, -2)} ${esc(g.name)}[${g.size ?? g.value.length}]` : `global ${g.type} ${esc(g.name)}`;
    // a mapping from the code: the control shows m.f(v) and the target, and still sends v
    const m = cfg.map;
    const shown = (v) => (m ? fmt(m.f(v), m.f(cfg.min), m.f(cfg.max), false) + (m.unit ? ' ' + m.unit : '') : fmt(v, cfg.min, cfg.max, isInt));
    if (m) { c.deps = m.globals; c.depSig = JSON.stringify(m.globals.map(valueOf)); }
    const mapTitle = m ? cfg.maps.map((x) => `${x.expr} => ${x.target}`).join('\n') : '';
    const short = m ? m.target.split('.').pop() : '';
    const head = `<div class="ctl-head"><span class="ctl-name" title="${decl}${m ? '\n' + esc(mapTitle) : ''}">${esc(g.name)}` +
      (m ? `<span class="ctl-map"> → ${esc(short)}</span>` : '') + `</span>` +
      (isArr(g.type) ? `<span class="ctl-val arr-val"></span><span class="arr-size">` +
        `<button class="sz minus" title="${t('ctl.arr.minus')}">−</button><span class="n">${g.value.length}</span>` +
        `<button class="sz plus" title="${t('ctl.arr.plus')}">+</button></span>` : '') +
      (g.type === 'Event' ? '' : `<button class="gear" title="${t('ctl.gear.title')}">⚙</button>`) + `</div>`;
    if (isArr(g.type)) makeArray(el, g, cfg, c, head);

    const clampQ = (v) => { v = Math.min(cfg.max, Math.max(cfg.min, v)); return isInt ? Math.round(v) : v; };
    const norm = (v) => (v - cfg.min) / (cfg.max - cfg.min);

    switch (cfg.form) {
      case 'hslider':
      case 'vslider': {
        const vert = cfg.form === 'vslider';
        el.innerHTML = head + `<div class="bar"><div class="fill"></div><div class="thumb"></div></div><div class="ctl-val"></div>`;
        const bar = el.querySelector('.bar'), fill = el.querySelector('.fill'), thumb = el.querySelector('.thumb'), val = el.querySelector('.ctl-val');
        c.update = (v, s) => {
          c.value = v;
          const n = Math.min(1, Math.max(0, norm(v))) * 100;
          if (vert) { fill.style.height = n + '%'; thumb.style.bottom = n + '%'; }
          else { fill.style.width = n + '%'; thumb.style.left = n + '%'; }
          val.textContent = shown(v);
          if (m) val.title = `${g.name} = ${fmt(v, cfg.min, cfg.max, isInt)}`;
          if (s) send(c, g.name, v, cfg.smooth);
        };
        drag(bar, c, (ev) => {
          const r = bar.getBoundingClientRect();
          const n = vert ? (r.bottom - ev.clientY) / r.height : (ev.clientX - r.left) / r.width;
          return clampQ(cfg.min + Math.min(1, Math.max(0, n)) * (cfg.max - cfg.min));
        }, true, cfg, clampQ);
        break;
      }
      case 'knob': {
        el.innerHTML = head + `<svg viewBox="0 0 56 56"><path class="track" d="${arc(135, 405, 23)}"/><path class="arc"/>` +
          `<circle class="cap" cx="28" cy="28" r="16"/><line class="ptr" x1="28" y1="28" x2="28" y2="16"/></svg><div class="ctl-val"></div>`;
        const a = el.querySelector('.arc'), ptr = el.querySelector('.ptr'), val = el.querySelector('.ctl-val'), svg = el.querySelector('svg');
        c.update = (v, s) => {
          c.value = v;
          const n = Math.min(1, Math.max(0, norm(v)));
          const ang = 135 + n * 270, rad = ang * Math.PI / 180;
          a.setAttribute('d', n > 0.001 ? arc(135, ang, 23) : '');
          ptr.setAttribute('x1', 28 + 6 * Math.cos(rad)); ptr.setAttribute('y1', 28 + 6 * Math.sin(rad));
          ptr.setAttribute('x2', 28 + 14 * Math.cos(rad)); ptr.setAttribute('y2', 28 + 14 * Math.sin(rad));
          val.textContent = shown(v);
          if (m) val.title = `${g.name} = ${fmt(v, cfg.min, cfg.max, isInt)}`;
          if (s) send(c, g.name, v, cfg.smooth);
        };
        drag(svg, c, (ev, st) => clampQ(st.v + (st.y - ev.clientY) * (cfg.max - cfg.min) / (ev.shiftKey ? 800 : 160)), false, cfg, clampQ);
        break;
      }
      case 'number': {
        el.innerHTML = head + `<input type="number" step="${isInt ? 1 : 'any'}">`;
        const inp = el.querySelector('input');
        c.update = (v, s) => {
          c.value = v;
          if (document.activeElement !== inp) inp.value = m ? +m.f(v).toFixed(4) : isInt ? Math.round(v) : +v.toFixed(4);
          if (m) inp.title = `${m.unit ? m.unit + ", " : ""}${g.name} = ${+(+v).toFixed(4)}`;
          if (s) send(c, g.name, v, cfg.smooth);
        };
        inp.onchange = () => {
          let v = isInt ? Math.round(+inp.value) : +inp.value;
          // with a mapping you type the result: v is found from it (a linear one has no range limits)
          if (m && !isNaN(+inp.value)) v = m.linear ? window.ChuckMapping.invert(m, +inp.value, -Infinity, Infinity, isInt)
            : window.ChuckMapping.invert(m, +inp.value, cfg.min, cfg.max, isInt);
          if (v !== null && !isNaN(v) && isFinite(v)) c.update(v, true); else c.update(c.value, false);
        };
        inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
        break;
      }
      case 'toggle': {
        el.innerHTML = head + `<button class="tog"></button>`;
        const b = el.querySelector('.tog');
        c.update = (v, s) => { c.value = v; b.classList.toggle('on', v !== 0); b.textContent = v !== 0 ? 'ON' : 'OFF'; if (s) send(c, g.name, v, cfg.smooth); };
        b.onclick = () => c.update(c.value !== 0 ? 0 : 1, true);
        break;
      }
      case 'button': {
        el.innerHTML = head + `<button class="tog">●</button>`;
        const b = el.querySelector('.tog');
        c.update = (v, s) => { c.value = v; b.classList.toggle('on', v !== 0); if (s) send(c, g.name, v, cfg.smooth); };
        b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); c.dragging = true; c.update(1, true); };
        b.onpointerup = b.onpointercancel = () => { c.dragging = false; c.update(0, true); };
        break;
      }
      case 'bang': {
        el.innerHTML = head + `<button class="tog bang">●</button>`;
        const b = el.querySelector('.tog');
        c.update = () => {};
        b.onclick = () => { emit('trigger', { name: g.name }); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120); };
        break;
      }
      default: break;   // arrays: makeArray()
    }
    c.update(g.value, false);
    const gear = el.querySelector('.gear');
    if (gear) gear.onclick = (e) => { e.stopPropagation(); toggleGear(el, g, cfg); };
    return el;
  }

  // ---------------------------------------------------------------- arrays (int[], float[])
  function makeArray(el, g, cfg, c, head) {
    el.classList.add('ctl-arr');
    const isInt = g.type === 'int[]';
    const n = g.value.length;
    const q = (v) => { v = Math.min(cfg.max, Math.max(cfg.min, v)); return isInt ? Math.round(v) : v; };
    const show = (v) => (isInt ? String(Math.round(v)) : fmt(v, cfg.min, cfg.max, false));
    let info = null;   // "[3] 67" while you change an element
    const setEl = (i, v) => {
      if (i < 0 || i >= n || c.value[i] === v) return;
      c.value = c.value.slice();
      c.value[i] = v;
      draw(i);
      info.textContent = `[${i}] ${show(v)}`;
      sendEl(c, g.name, i, v);
    };
    let draw = () => {};
    const cells = [];

    switch (cfg.form) {
      case 'steps': {
        el.innerHTML = head + `<div class="steps">${'<div class="step"><div class="sfill"></div></div>'.repeat(n)}</div>`;
        const box = el.querySelector('.steps');
        box.querySelectorAll('.sfill').forEach((f) => cells.push(f));
        draw = (i) => { cells[i].style.height = Math.min(1, Math.max(0, (c.value[i] - cfg.min) / (cfg.max - cfg.min))) * 100 + '%'; };
        // drag across the bars to "paint" values
        let last = -1;
        const at = (ev) => {
          const r = box.getBoundingClientRect();
          const i = Math.min(n - 1, Math.max(0, Math.floor((ev.clientX - r.left) / r.width * n)));
          const v = q(cfg.min + (r.bottom - ev.clientY) / r.height * (cfg.max - cfg.min));
          // a fast drag skips bars: fill in the ones between
          if (last >= 0 && Math.abs(i - last) > 1) for (let k = Math.min(i, last) + 1; k < Math.max(i, last); k++) setEl(k, v);
          setEl(i, v);
          last = i;
        };
        box.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          box.setPointerCapture(e.pointerId);
          c.dragging = true; last = -1;
          at(e);
          box.onpointermove = at;
          box.onpointerup = box.onpointercancel = () => { c.dragging = false; box.onpointermove = null; };
        });
        box.addEventListener('wheel', (e) => {
          e.preventDefault();
          const r = box.getBoundingClientRect();
          const i = Math.min(n - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * n)));
          const step = isInt ? 1 : (cfg.max - cfg.min) * (e.shiftKey ? 0.002 : 0.02);
          setEl(i, q(c.value[i] - Math.sign(e.deltaY) * step));
        }, { passive: false });
        break;
      }
      case 'boxes': {
        el.innerHTML = head + `<div class="boxes">${`<input type="number" step="${isInt ? 1 : 'any'}">`.repeat(n)}</div>`;
        el.querySelectorAll('.boxes input').forEach((inp, i) => {
          cells.push(inp);
          inp.title = `[${i}]`;
          inp.onchange = () => { const v = isInt ? Math.round(+inp.value) : +inp.value; if (inp.value !== '' && !isNaN(v)) setEl(i, v); else draw(i); };
          inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
          inp.onfocus = () => { c.dragging = true; };
          inp.onblur = () => { c.dragging = false; };
        });
        draw = (i) => { if (document.activeElement !== cells[i]) cells[i].value = isInt ? Math.round(c.value[i]) : +c.value[i].toFixed(4); };
        break;
      }
      case 'pads': {
        el.innerHTML = head + `<div class="pads">${'<button class="pad"></button>'.repeat(n)}</div>`;
        el.querySelectorAll('.pad').forEach((b, i) => {
          cells.push(b);
          b.title = `[${i}]`;
          b.onclick = () => setEl(i, c.value[i] !== 0 ? 0 : 1);
        });
        draw = (i) => cells[i].classList.toggle('on', c.value[i] !== 0);
        break;
      }
      case 'text': {
        el.innerHTML = head + `<input type="text" class="arr-text" spellcheck="false">`;
        const inp = el.querySelector('.arr-text');
        draw = () => { if (document.activeElement !== inp) inp.value = c.value.map(show).join(' '); };
        // "62 65 69 72" + Enter: the array becomes these numbers (and takes their count as its size)
        const apply = () => {
          const nums = inp.value.split(/[\s,]+/).filter((x) => x !== '').map(Number);
          const bad = !nums.length || nums.some(isNaN);
          inp.classList.toggle('bad', bad);
          if (bad) return;
          const vals = nums.map((v) => (isInt ? Math.round(v) : v));
          if (vals.length !== n) resize(g.name, vals.length, vals);   // the group follows
          else vals.forEach((v, i) => setEl(i, v));
        };
        inp.onkeydown = (e) => { if (e.key === 'Enter') { apply(); inp.blur(); } if (e.key === 'Escape') inp.blur(); };
        inp.onchange = apply;
        inp.onfocus = () => { c.dragging = true; };
        inp.onblur = () => { c.dragging = false; draw(0); };
        break;
      }
    }
    info = el.querySelector('.arr-val');
    // playhead: the element being played (pos % size)
    let playing = -1;
    c.setPlay = (pos) => {
      const i = cells.length ? ((Math.round(pos) % cells.length) + cells.length) % cells.length : -1;
      if (i === playing) return;
      const cell = (k) => (cfg.form === 'steps' ? cells[k].parentElement : cells[k]);
      if (playing >= 0 && cells[playing]) cell(playing).classList.remove('play');
      playing = i;
      if (i >= 0 && cells.length > 1) cell(i).classList.add('play');
    };
    // + repeats the last element, − drops it
    el.querySelector('.sz.plus').onclick = () => resize(g.name, n + 1);
    el.querySelector('.sz.minus').onclick = () => resize(g.name, n - 1);
    el.querySelector('.sz.minus').disabled = n <= 1;
    el.querySelector('.sz.plus').disabled = n >= MAX_ARRAY;
    c.update = (vals) => {
      c.value = vals.slice();
      for (let i = 0; i < n; i++) draw(i);
      info.textContent = (g.size ?? n) > n ? `${n} / ${g.size}` : '';   // only the first MAX_ARRAY are shown
    };
  }

  function drag(el, c, valueFrom, jump, cfg, clampQ) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      c.dragging = true;
      const st = { x: e.clientX, y: e.clientY, v: c.value };
      const move = (ev) => c.update(valueFrom(ev, st), true);
      if (jump) move(e);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', () => { c.dragging = false; el.removeEventListener('pointermove', move); }, { once: true });
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      c.update(clampQ(c.value - Math.sign(e.deltaY) * (cfg.max - cfg.min) * (e.shiftKey ? 0.002 : 0.02)), true);
    }, { passive: false });
  }

  function arc(a0, a1, r) {
    const p = (a) => [28 + r * Math.cos(a * Math.PI / 180), 28 + r * Math.sin(a * Math.PI / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  }

  // ---------------------------------------------------------------- settings (⚙)
  function toggleGear(el, g, cfg) {
    if (openGear) { openGear.remove(); const same = openGear.parentElement === el || openGear._for === g.name; openGear = null; if (same) return; }
    const pop = document.createElement('div');
    pop.className = 'gear-pop';
    pop._for = g.name;
    const forms = FORMS[g.type];
    const hasRange = !['toggle', 'button', 'number', 'boxes', 'pads', 'text'].includes(cfg.form);
    pop.innerHTML =
      `<div class="seg">${forms.map((f) => `<button data-f="${f}" class="${f === cfg.form ? 'on' : ''}">${FORM_LABEL(f)}</button>`).join('')}</div>` +
      (hasRange ? `<div class="range"><label>min <input type="number" step="any" class="mn" value="${cfg.min}"></label>` +
        `<label>max <input type="number" step="any" class="mx" value="${cfg.max}"></label></div>` : '') +
      (cfg.maps.length && ['hslider', 'vslider', 'knob', 'number'].includes(cfg.form)
        ? `<label class="chk"><input type="checkbox" class="mp"${cfg.map ? ' checked' : ''}> ${t('ctl.map')}</label>` +
          `<div class="map-info">${cfg.maps.map((x) => `${esc(x.expr)} => ${esc(x.target)}`).join('<br>')}` +
          (cfg.map && hasRange ? `<br>${t('ctl.map.range')} ${fmt(cfg.map.f(cfg.min), cfg.map.f(cfg.min), cfg.map.f(cfg.max))} .. ${fmt(cfg.map.f(cfg.max), cfg.map.f(cfg.min), cfg.map.f(cfg.max))}${cfg.map.unit ? ' ' + cfg.map.unit : ''}` : '') + `</div>`
        : '') +
      (g.type === 'float' ? `<div class="range"><label>${t('ctl.smooth')} <input type="number" min="0" step="1" class="sm" value="${cfg.smooth}"> ms</label></div>` : '') +
      (isArr(g.type) ? (() => {
        const cur = groupOf.has(g.name) ? groupOf.get(g.name).id : '';
        const ids = [...new Set(['', 'a', 'b', 'c', 'd', ...groupIds])];
        return `<div class="grp"><span>${t('ctl.arr.group')}</span>` +
          ids.map((id) => `<button data-g="${esc(id)}" class="${id === cur ? 'on' : ''}">${id ? esc(id) : '—'}</button>`).join('') + `</div>`;
      })() : '') +
      `<div class="row"><button class="link rs">${t('ctl.reset')}</button><button class="link hd">${t('ctl.hide')}</button></div>`;
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());
    pop.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { openGear = null; setUser(g.name, { form: b.dataset.f }); }; });
    const apply = () => {
      const mn = +pop.querySelector('.mn').value, mx = +pop.querySelector('.mx').value;
      if (!isNaN(mn) && !isNaN(mx) && mx > mn) { openGear = null; setUser(g.name, { min: mn, max: mx }); }
    };
    pop.querySelectorAll('.range input.mn, .range input.mx').forEach((i) => { i.onchange = apply; i.onkeydown = (e) => { if (e.key === 'Enter') apply(); }; });
    const mp = pop.querySelector('.mp');
    if (mp) mp.onchange = () => { openGear = null; setUser(g.name, { raw: mp.checked ? undefined : true }); };
    const sm = pop.querySelector('.sm');
    if (sm) {
      const applySm = () => { const v = +sm.value; if (!isNaN(v) && v >= 0) { openGear = null; setUser(g.name, { smooth: v }); } };
      sm.onchange = applySm; sm.onkeydown = (e) => { if (e.key === 'Enter') applySm(); };
    }
    pop.querySelector('.rs').onclick = () => { openGear = null; guessed.delete(g.name); delete user[g.name]; save(user); render(true); };
    pop.querySelector('.hd').onclick = () => { openGear = null; setUser(g.name, { hidden: true }); };
    pop.querySelectorAll('.grp button').forEach((b) => { b.onclick = () => { openGear = null; setUser(g.name, { group: b.dataset.g }); }; });
    el.appendChild(pop);
    openGear = pop;
    // keep it inside the panel
    const r = pop.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.right > b.right) pop.style.left = (b.right - r.right) + 'px';
    if (r.left + (parseFloat(pop.style.left) || 0) < b.left) pop.style.left = (b.left - el.getBoundingClientRect().left) + 'px';
  }
  document.addEventListener('pointerdown', () => { if (openGear) { openGear.remove(); openGear = null; } });

  render(true);
  // names: list of names for one script (or null for all); empty: HTML when there are none
  function setFilter(names, empty) {
    const key = JSON.stringify([names, empty || '']);
    if (key === filterKey) return;     // no change: do not rebuild the controls while you drag them
    filterKey = key;
    filter = names ? new Set(names) : null;
    emptyHtml = empty || '';
    sig = '';
    setList(list);
  }
  let filterKey = JSON.stringify([null, '']);

  return { setList, setFilter, refresh: () => render(true) };
};
})();
