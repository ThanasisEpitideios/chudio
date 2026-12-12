// Controls from ChucK's globals (as in the WebChucK IDE):
//   global float -> slider   (forms: hslider, vslider, knob, number)
//   global int   -> toggle   (forms: toggle, button, hslider, vslider, knob, number)
//   global Event -> bang     (broadcast)
//
// Form and range are changed from each control's ⚙ and stored in localStorage.
// Optionally, a comment on the declaration line gives the range/form:
//   global float cutoff;   // knob 20..8000
// The .ck code stays plain ChucK.
(function () {
'use strict';

const FORMS = {
  float: ['hslider', 'vslider', 'knob', 'number'],
  int: ['toggle', 'button', 'hslider', 'vslider', 'knob', 'number'],
  Event: ['bang'],
};
const FORM_LABEL = (f) => t('form.' + f);
const STORE = 'ckstudio.controls';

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
        const w = /\b(knob|vslider|hslider|slider|toggle|button|number)\b/.exec(m[3]);
        if (w) h.form = w[1] === 'slider' ? 'hslider' : w[1];
        if (Object.keys(h).length) out.set(m[2], h);
      }
    }
    return out;
  }

  function config(g, hint) {
    const u = user[g.name] || {};
    const forms = FORMS[g.type];
    let form = u.form || (hint && hint.form) || forms[0];
    if (!forms.includes(form)) form = forms[0];
    if (!guessed.has(g.name)) {
      const v = g.value, a = Math.abs(v);
      let min = 0, max = 1;
      if (g.type === 'int') { max = v > 1 ? niceCeil(v * 2) : 10; min = v < 0 ? -niceCeil(a * 2) : 0; }
      else if (v > 1) max = niceCeil(v * 2);
      else if (v < 0) { max = niceCeil(a * 2); min = -max; }
      guessed.set(g.name, { min, max });
    }
    const gs = guessed.get(g.name);
    const min = u.min ?? (hint && hint.min) ?? gs.min;
    const max = u.max ?? (hint && hint.max) ?? gs.max;
    return { form, min, max: max === min ? min + 1 : max, hidden: !!u.hidden };
  }

  function setUser(name, patch) {
    user[name] = Object.assign({}, user[name] || {}, patch);
    for (const k of Object.keys(user[name])) if (user[name][k] === undefined) delete user[name][k];
    save(user);
    render(true);
  }

  // ---------------------------------------------------------------- updates from C++
  function setList(newList) {
    list = newList;
    const s = JSON.stringify([list.map((g) => [g.name, g.type]), filter ? [...filter] : null, emptyHtml]);
    if (s !== sig) { sig = s; render(true); return; }
    const now = performance.now();
    for (const g of list) {
      const c = live.get(g.name);
      if (c && !c.dragging && now > c.busyUntil && c.value !== g.value) c.update(g.value, false);
    }
  }

  function send(c, name, v) {
    c.busyUntil = performance.now() + 400;   // do not "jump" back before the new value comes back
    c.pending = v;
    if (c.timer) return;
    c.timer = setTimeout(() => { c.timer = 0; emit('setValue', { name, value: c.pending }); }, 16);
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
    const grid = document.createElement('div');
    grid.className = 'ctl-grid';
    for (const g of visible) grid.appendChild(make(g, config(g, hs.get(g.name))));
    box.appendChild(grid);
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
    const head = `<div class="ctl-head"><span class="ctl-name" title="global ${g.type} ${esc(g.name)}">${esc(g.name)}</span>` +
      (g.type === 'Event' ? '' : `<button class="gear" title="${t('ctl.gear.title')}">⚙</button>`) + `</div>`;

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
          val.textContent = fmt(v, cfg.min, cfg.max, isInt);
          if (s) send(c, g.name, v);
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
          val.textContent = fmt(v, cfg.min, cfg.max, isInt);
          if (s) send(c, g.name, v);
        };
        drag(svg, c, (ev, st) => clampQ(st.v + (st.y - ev.clientY) * (cfg.max - cfg.min) / (ev.shiftKey ? 800 : 160)), false, cfg, clampQ);
        break;
      }
      case 'number': {
        el.innerHTML = head + `<input type="number" step="${isInt ? 1 : 'any'}">`;
        const inp = el.querySelector('input');
        c.update = (v, s) => { c.value = v; if (document.activeElement !== inp) inp.value = isInt ? Math.round(v) : +v.toFixed(4); if (s) send(c, g.name, v); };
        inp.onchange = () => { const v = isInt ? Math.round(+inp.value) : +inp.value; if (!isNaN(v)) c.update(v, true); };
        inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
        break;
      }
      case 'toggle': {
        el.innerHTML = head + `<button class="tog"></button>`;
        const b = el.querySelector('.tog');
        c.update = (v, s) => { c.value = v; b.classList.toggle('on', v !== 0); b.textContent = v !== 0 ? 'ON' : 'OFF'; if (s) send(c, g.name, v); };
        b.onclick = () => c.update(c.value !== 0 ? 0 : 1, true);
        break;
      }
      case 'button': {
        el.innerHTML = head + `<button class="tog">●</button>`;
        const b = el.querySelector('.tog');
        c.update = (v, s) => { c.value = v; b.classList.toggle('on', v !== 0); if (s) send(c, g.name, v); };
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
    }
    c.update(g.value, false);
    const gear = el.querySelector('.gear');
    if (gear) gear.onclick = (e) => { e.stopPropagation(); toggleGear(el, g, cfg); };
    return el;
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
    const hasRange = !['toggle', 'button', 'number'].includes(cfg.form);
    pop.innerHTML =
      `<div class="seg">${forms.map((f) => `<button data-f="${f}" class="${f === cfg.form ? 'on' : ''}">${FORM_LABEL(f)}</button>`).join('')}</div>` +
      (hasRange ? `<div class="range"><label>min <input type="number" step="any" class="mn" value="${cfg.min}"></label>` +
        `<label>max <input type="number" step="any" class="mx" value="${cfg.max}"></label></div>` : '') +
      `<div class="row"><button class="link rs">${t('ctl.reset')}</button><button class="link hd">${t('ctl.hide')}</button></div>`;
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());
    pop.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { openGear = null; setUser(g.name, { form: b.dataset.f }); }; });
    const apply = () => {
      const mn = +pop.querySelector('.mn').value, mx = +pop.querySelector('.mx').value;
      if (!isNaN(mn) && !isNaN(mx) && mx > mn) { openGear = null; setUser(g.name, { min: mn, max: mx }); }
    };
    pop.querySelectorAll('.range input').forEach((i) => { i.onchange = apply; i.onkeydown = (e) => { if (e.key === 'Enter') apply(); }; });
    pop.querySelector('.rs').onclick = () => { openGear = null; guessed.delete(g.name); delete user[g.name]; save(user); render(true); };
    pop.querySelector('.hd').onclick = () => { openGear = null; setUser(g.name, { hidden: true }); };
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
