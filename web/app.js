// Chudio: the UI. Talks to C++ through window.__JUCE__.backend.
(function () {
'use strict';

const query = new URLSearchParams(location.search);
const panelView = query.get('view') === 'panel';
// the script a pop-out window shows (the app sends it as hex UTF-8)
const panelScript = (() => {
  const h = query.get('script') || '';
  if (!/^([0-9a-f]{2})*$/i.test(h)) return h;
  try { return new TextDecoder().decode(new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)))); } catch (e) { return h; }
})();
if (panelView) document.body.classList.add('panel-view');

// ---------------------------------------------------------------- bridge
// inside the app JUCE defines window.__JUCE__; in a plain browser a mock runs
const juce = window.__JUCE__ && window.__JUCE__.backend ? window.__JUCE__.backend : null;
const bridge = juce || makeMockBackend();
const emit = (id, payload) => bridge.emitEvent(id, payload || {});
// JavaScript errors show in the app's console (the WebView has none of its own)
window.addEventListener('error', (e) => {
  // a harmless browser notice (WebView2 reports it while the layout settles), not an error
  if (/ResizeObserver loop/.test(e.message || '')) return;
  emit('jsError', { text: `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})` });
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  if (r && r.name === 'Canceled') return;   // Monaco does this all the time, it is not an error
  emit('jsError', { text: String(r && r.stack ? r.stack.split('\n')[0] : r) });
});
// keep each event's last payload, so a language change can redraw what is shown
const lastPayload = new Map(), handlers = new Map();
const on = (id, fn) => {
  if (!handlers.has(id)) {
    handlers.set(id, []);
    bridge.addEventListener(id, (p) => { lastPayload.set(id, p); for (const h of handlers.get(id)) h(p); });
  }
  handlers.get(id).push(fn);
};
const replay = (id) => { if (lastPayload.has(id)) for (const h of handlers.get(id)) h(lastPayload.get(id)); };

const $ = (id) => document.getElementById(id);
const tr = window.I18N.t;   // (in this file "t" is usually a tab)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (v, min, max) => {
  const r = Math.abs(max - min);
  return r >= 100 ? Math.round(v).toString() : r >= 10 ? v.toFixed(1) : v.toFixed(2);
};

// ---------------------------------------------------------------- state
let monaco = null, editor = null;
const tabs = [];            // { id, name, path, model, shred, dirty }
let activeTab = null, nextTabId = 1;
let shredNames = new Map();
let vmRunning = true;

// compiled scripts: key (path or tab name) -> { key, name, code, shreds:Set, globals:[], t }
const scripts = new Map();
let vmGlobalNames = [];     // all of the VM's globals (from 'globals')
let panelSel = '';          // selected panel tab
let poppedKeys = [];        // scripts in a window of their own
let panelGroup = null;      // (pop-out window) its script's group
const OTHER = '*other*';
const tabPath = (t) => t.path || t.name;
// a running script keeps its key (panel tab, pop-out window) when its file is saved under a new name
const scriptKey = (t) => t.key || tabPath(t);
const declaredGlobals = (code) => {
  const out = [], re = /global\s+(?:float|int|Event)\s+(\w+)/g;
  let m;
  while ((m = re.exec(code))) if (!out.includes(m[1])) out.push(m[1]);
  return out;
};

// ---------------------------------------------------------------- confirmation dialog
// (confirm() does not work in the app's WebView: it returns false without a dialog)
function ask(message, okLabel) {
  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><div class="msg"></div><div class="row">` +
      `<button class="cancel">${tr('dlg.cancel')}</button><button class="ok primary"></button></div></div>`;
    bg.querySelector('.msg').textContent = message;
    bg.querySelector('.ok').textContent = okLabel || 'OK';
    const done = (v) => { bg.remove(); window.removeEventListener('keydown', key, true); resolve(v); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
    };
    bg.querySelector('.cancel').onclick = () => done(false);
    bg.querySelector('.ok').onclick = () => done(true);
    bg.onpointerdown = (e) => { if (e.target === bg) done(false); };
    window.addEventListener('keydown', key, true);
    document.body.appendChild(bg);
    bg.querySelector('.ok').focus();
  });
}

// ---------------------------------------------------------------- console
const MAX_CONSOLE = 2000;
function log(text, cls) {
  const pre = $('console');
  const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 4;
  text = text.replace(/\x1b\[[0-9;]*m/g, '');
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const div = document.createElement('div');
    div.textContent = line;
    let c = cls;
    if (!c) {
      if (/error|syntax|undefined|cannot|failed/i.test(line)) c = 'err';
      else if (/warning/i.test(line)) c = 'warn';
      else if (/^\[chuck\]|^\[chudio\]/.test(line)) c = 'sys';
    }
    if (c) div.className = c;
    pre.appendChild(div);
  }
  while (pre.childNodes.length > MAX_CONSOLE) pre.removeChild(pre.firstChild);
  if (atBottom) pre.scrollTop = pre.scrollHeight;
}

// ---------------------------------------------------------------- tabs
const DEFAULT_CODE = () => tr('welcome') + `
global float cutoff;  1200 => cutoff;   // knob 100..8000
global float reso;    3 => reso;        // knob 0.5..12
global float pitch;   45 => pitch;      // 24..72
global float volume;  0.3 => volume;
global int   play;    1 => play;

SawOsc s => LPF f => Gain g => dac;

while (true)
{
    cutoff => f.freq;
    reso => f.Q;
    Std.mtof(pitch) => s.freq;
    (play ? volume : 0.0) => g.gain;
    1::ms => now;   // read the controls often: Chudio glides them smoothly
}
`;

function newTab(name, code, path) {
  const t = { id: nextTabId++, name, path: path || '', shred: 0, dirty: false };
  t.model = monaco.editor.createModel(code, 'chuck');
  t.model.onDidChangeContent(() => { if (!t.dirty) { t.dirty = true; renderTabs(); } saveSession(); });
  tabs.push(t);
  selectTab(t);
  return t;
}

function selectTab(t) {
  activeTab = t;
  editor.setModel(t.model);
  editor.focus();
  renderTabs();
  // the panel follows the tab, if its script is running
  if (liveGroups().some((g) => g.key === scriptKey(t))) { panelSel = scriptKey(t); renderPanel(); }
}

async function closeTab(t) {
  if (tabs.indexOf(t) < 0) return;
  if (t.dirty && !(await ask(tr('tab.dirty.ask', { name: t.name }), tr('tab.dirty.ok')))) return;
  const i = tabs.indexOf(t);
  if (i < 0) return;
  tabs.splice(i, 1);
  t.model.dispose();
  if (!tabs.length) newTab('untitled.ck', '');
  else selectTab(tabs[Math.min(i, tabs.length - 1)]);
  saveSession();
}

function renderTabs() {
  const bar = $('tabs'), list = $('file-list');
  bar.innerHTML = ''; list.innerHTML = '';
  for (const t of tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (t === activeTab ? ' active' : '');
    el.innerHTML = `<span>${esc(t.name)}</span>${t.dirty ? '<span class="dirty"></span>' : ''}<button class="x" title="${tr('tab.close')}">×</button>`;
    el.onclick = () => selectTab(t);
    el.querySelector('.x').onclick = (e) => { e.stopPropagation(); closeTab(t); };
    bar.appendChild(el);

    const it = document.createElement('div');
    it.className = 'item' + (t === activeTab ? ' active' : '');
    const live = t.shred && shredNames.has(t.shred);
    it.innerHTML = `<span class="live">${live ? '●' : ''}</span><span class="name">${esc(t.name)}</span>`;
    it.onclick = () => selectTab(t);
    list.appendChild(it);
  }
  const plus = document.createElement('button');
  plus.className = 'tab-new'; plus.textContent = '+'; plus.title = tr('tab.new');
  plus.onclick = () => newTab(`untitled-${nextTabId}.ck`, '');
  bar.appendChild(plus);
}

// keep the open tabs between launches
let saveTimer = 0;
function saveSession() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem('chudio.session.v2', JSON.stringify({
        active: tabs.indexOf(activeTab),
        tabs: tabs.map((t) => ({ name: t.name, path: t.path, code: t.model.getValue(), dirty: t.dirty })),
      }));
    } catch (e) { /* no localStorage */ }
  }, 500);
}

function restoreSession() {
  try {
    const s = JSON.parse(localStorage.getItem('chudio.session.v2') || 'null');
    if (!s || !s.tabs || !s.tabs.length) return false;
    for (const t of s.tabs) { const tab = newTab(t.name, t.code, t.path); tab.dirty = !!t.dirty; }
    selectTab(tabs[Math.max(0, Math.min(s.active, tabs.length - 1))]);
    return true;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------- shreds
function vmStopped() {
  if (vmRunning) return false;
  log(tr('vm.stopped.log'), 'warn');
  return true;
}
function add() {
  if (!activeTab || vmStopped()) return;
  const t = activeTab;
  t.compiling = t.model.getValue();
  t.sentPath = tabPath(t);
  emit('add', { tab: t.id, code: t.compiling, name: t.name, path: t.path });
}
function replace() {
  if (!activeTab || vmStopped()) return;
  const t = activeTab;
  // the app checks whether the shred still belongs to this file (otherwise it does a plain add):
  // we do not wait for the shred list, which arrives late
  if (!t.shred) return add();
  t.compiling = t.model.getValue();
  t.sentPath = tabPath(t);
  emit('replace', { tab: t.id, code: t.compiling, name: t.name, path: t.path, shred: t.shred, owner: t.owner });
}
function removeShred() {
  if (!activeTab || !activeTab.shred) return;
  const t = activeTab;
  log(`[chudio] remove shred ${t.shred} (${t.name})`, 'sys');
  emit('remove', { shred: t.shred, path: t.owner || tabPath(t) });
  t.shred = 0;
}

function setMarkers(t, errors) {
  const markers = [];
  const re = /^(.*?):(\d+):(\d+): (.*)$/gm;
  let m;
  while ((m = re.exec(errors || ''))) {
    const line = +m[2], col = +m[3];
    markers.push({ severity: /warning/i.test(m[4]) ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
      message: m[4], startLineNumber: line, startColumn: col, endLineNumber: line,
      endColumn: t.model.getLineMaxColumn(Math.min(line, t.model.getLineCount())) });
  }
  monaco.editor.setModelMarkers(t.model, 'chuck', markers);
}

on('compiled', (p) => {
  const t = tabs.find((x) => x.id === p.tab);
  if (!t) return;
  if (monaco) setMarkers(t, p.ok ? '' : p.errors);
  if (p.ok && p.shreds && p.shreds.length) {
    // the script and the globals it declares: becomes a panel tab
    t.owner = t.sentPath || tabPath(t);   // the app knows the shred by this path
    if (!p.replace) t.key = t.owner;
    const key = scriptKey(t);
    const sc = scripts.get(key) || { key, shreds: new Set() };
    if (p.replace && t.shred) sc.shreds.delete(t.shred);   // (the new shred took its place)
    for (const id of p.shreds) sc.shreds.add(id);
    sc.name = t.name;
    sc.code = t.compiling || t.model.getValue();
    sc.globals = declaredGlobals(sc.code);
    sc.t = Date.now();
    scripts.set(key, sc);
    panelSel = key;
    t.shred = p.shreds[p.shreds.length - 1];
    if (!panelView) log(`[chudio] ${p.replace ? 'replace' : 'add'} → shred ${t.shred} (${t.name})`, 'sys');
    ctl.refresh();   // the comment hints may have changed
    renderPanel();
  }
  renderTabs();
});

on('shreds', (p) => {
  shredNames = new Map(p.list.map((s) => [s.id, s.name]));
  const box = $('shred-list');
  box.innerHTML = '';
  if (!p.list.length) box.innerHTML = `<div class="empty">${tr('side.noShreds')}</div>`;
  for (const s of p.list) {
    const el = document.createElement('div');
    el.className = 'item';
    const sec = Math.floor(s.seconds);
    el.innerHTML = `<span class="live">●</span><span class="name">[${s.id}] ${esc(s.name)}</span>` +
      `<span class="meta">${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</span><button class="x" title="Remove">×</button>`;
    el.querySelector('.x').onclick = () => emit('remove', { shred: s.id });
    box.appendChild(el);
  }
  const t = Math.floor(p.now || 0);
  $('vm-time').textContent = vmRunning ? `VM ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : 'VM off';
  if (!panelView && tabs.length) renderTabs();
  if (!panelView) renderPanel();
});

// ---------------------------------------------------------------- controls (from globals)
const ctl = window.Controls({
  box: $('controls'),
  emit,
  // comment hints are read from the code of the open files
  codeTexts: () => {
    // the selected script's code first: the controls follow its declaration order
    if (!panelView) {
      const sel = scripts.get(panelSel);
      return [...(sel ? [sel.code] : []), ...tabs.map((t) => t.model.getValue()), ...[...scripts.values()].map((s) => s.code)];
    }
    const g = panelGroup && panelGroup.code;
    return g ? [g] : [];
  },
});
if (panelView) ctl.setFilter([], '<div class="empty">…</div>');
on('globals', (p) => {
  ctl.setList(p.list);
  if (panelView) return;
  const names = p.list.map((g) => g.name).join(',');
  if (names !== vmGlobalNames.join(',')) { vmGlobalNames = p.list.map((g) => g.name); renderPanel(); }
});

// ---------------------------------------------------------------- panel tabs (one per script)
// A script is "running" if any of its shreds is alive (or it was just compiled).
function liveGroups() {
  const now = Date.now(), out = [];
  for (const sc of scripts.values())
    if ([...sc.shreds].some((id) => shredNames.has(id)) || now - sc.t < 1500) out.push(sc);
  return out;
}
// VM globals not declared by any known script (e.g. from Machine.add)
function otherGlobals() {
  const known = new Set();
  for (const sc of scripts.values()) for (const n of sc.globals) known.add(n);
  return vmGlobalNames.filter((n) => !known.has(n));
}

let groupsSig = '';
function renderPanel() {
  if (panelView) return;
  const groups = liveGroups().map((sc) => ({ key: sc.key, name: sc.name, globals: sc.globals, code: sc.code }));
  const other = otherGlobals();
  if (other.length) groups.push({ key: OTHER, name: tr('panel.other'), globals: other, code: '' });

  // pop-out windows learn the groups through the app
  const sig = JSON.stringify(groups);
  if (sig !== groupsSig) { groupsSig = sig; emit('scriptGroups', { groups }); }

  if (!groups.some((g) => g.key === panelSel)) panelSel = groups.length ? groups[0].key : '';
  const bar = $('ptabs');
  bar.innerHTML = '';
  if (groups.length > 1 || (groups.length === 1 && groups[0].key !== OTHER)) {
    for (const g of groups) {
      const el = document.createElement('div');
      const popped = poppedKeys.includes(g.key);
      el.className = 'ptab' + (g.key === panelSel ? ' active' : '') + (g.key === OTHER ? ' other' : '');
      el.title = g.key === OTHER ? tr('panel.other.title') : g.key;
      el.innerHTML = `<span class="name">${esc(g.name)}</span>` +
        `<button class="po${popped ? ' on' : ''}" title="${popped ? tr('panel.popin') : tr('panel.popout')}">⧉</button>`;
      el.onclick = () => { panelSel = g.key; renderPanel(); };
      el.querySelector('.po').onclick = (e) => { e.stopPropagation(); popout(g); };
      bar.appendChild(el);
    }
  }

  const sel = groups.find((g) => g.key === panelSel);
  const note = $('popped-note');
  note.innerHTML = '';
  if (sel && poppedKeys.includes(sel.key)) {
    note.innerHTML = `${tr('panel.popped', { name: esc(sel.name) })}<br><button>${tr('panel.popin')}</button>`;
    note.querySelector('button').onclick = () => popout(sel);
    ctl.setFilter([], ' ');
  } else if (sel) {
    ctl.setFilter(sel.globals, noGlobalsHtml(sel));
  } else {
    ctl.setFilter(null);
  }
  $('btn-popout').classList.toggle('on', !!sel && poppedKeys.includes(sel.key));
}

// message when no control is shown; if the script declares globals, they have just not arrived from the VM yet
function noGlobalsHtml(g) {
  return g.globals.length ? ' ' : `<div class="empty">${tr('panel.noGlobals')}</div>`;
}

function popout(g) {
  if (!g) { log(tr('panel.noneRunning'), 'warn'); return; }
  emit('popout', { key: g.key, name: g.name });
}

// pop-out window: shows only its own script's globals
on('scriptGroups', (p) => {
  if (!panelView) return;
  panelGroup = (p.groups || []).find((g) => g.key === panelScript) || null;
  $('panel-title').textContent = panelGroup ? panelGroup.name : (panelScript.split('/').pop() || 'Controls');
  if (panelGroup) ctl.setFilter(panelGroup.globals, noGlobalsHtml(panelGroup));
  else ctl.setFilter([], `<div class="empty">${tr('panel.notRunning')}</div>`);
});

// ---------------------------------------------------------------- scope & meters
function drawScope(canvas, samples) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.body);
  g.strokeStyle = css.getPropertyValue('--border');
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  // stable picture: start at a rising zero crossing
  let start = 0;
  for (let i = 1; i < samples.length / 2; i++) if (samples[i - 1] < 0 && samples[i] >= 0) { start = i; break; }
  const n = Math.min(samples.length - start, 256);
  g.strokeStyle = css.getPropertyValue('--accent');
  g.lineWidth = 1.4;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * w, y = h / 2 - samples[start + i] * (h / 2 - 3);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
}

const meterHold = { l: 0, r: 0 };
on('scope', (p) => {
  drawScope(panelView ? $('scope-panel') : $('scope'), p.samples);
  for (const ch of ['l', 'r']) {
    meterHold[ch] = Math.max(p[ch], meterHold[ch] * 0.85);
    const el = $('meter-' + ch);
    el.style.width = Math.min(100, meterHold[ch] * 100) + '%';
    el.classList.toggle('hot', meterHold[ch] >= 0.99);
  }
});

// ---------------------------------------------------------------- other events
on('console', (p) => { if (!panelView) log(p.text); });
on('audio', (p) => {
  vmRunning = !!p.running;
  const khz = (r) => `${Math.round(r / 100) / 10} kHz`;
  $('btn-vm').classList.toggle('running', vmRunning);
  $('vm-label').textContent = vmRunning ? `VM ${khz(p.vmRate || p.sampleRate)}` : tr('vm.off');
  $('btn-vm').title = vmRunning ? tr('vm.running.title') : tr('vm.stopped.title');
  $('audio-text').textContent = p.sampleRate ? `${p.device} · ${khz(p.sampleRate)}` : p.device;
  if (!vmRunning) $('vm-time').textContent = 'VM off';
});
on('examples', (p) => {
  const box = $('example-list');
  box.innerHTML = '';
  for (const e of p.list) {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<span class="name">${esc(e.name)}</span>`;
    el.onclick = () => emit('openPath', { path: e.path });
    box.appendChild(el);
  }
});
on('opened', (p) => {
  if (panelView || !monaco) return;
  const existing = p.path && tabs.find((t) => t.path === p.path);
  if (existing) return selectTab(existing);
  // an empty untitled tab gets replaced
  if (tabs.length === 1 && !tabs[0].path && !tabs[0].model.getValue().trim()) {
    const t = tabs[0];
    t.name = p.name; t.path = p.path; t.model.setValue(p.code); t.dirty = false;
    selectTab(t);
  } else {
    const t = newTab(p.name, p.code, p.path);
    t.dirty = false;
  }
  renderTabs(); saveSession();
});
// .ck files dropped anywhere on a window open as tabs, as with Open (without this, Monaco
// inserts the text into the current file). Capture phase: before Monaco sees the event.
const hasFiles = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
for (const type of ['dragenter', 'dragover', 'drop']) window.addEventListener(type, (e) => {
  if (!hasFiles(e)) return;   // e.g. selected text dragged inside the editor
  e.preventDefault(); e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  if (type === 'drop') dropFiles([...e.dataTransfer.files]);
}, true);
async function dropFiles(all) {
  const files = all.filter((f) => /\.ck$/i.test(f.name));
  if (files.length < all.length) log(tr('drop.onlyCk'), 'warn');
  if (!files.length) return;
  // a web page does not learn the files' paths: the app finds them (the text is the fallback)
  emit('dropFiles', { files: await Promise.all(files.map(async (f) => ({ name: f.name, code: await f.text() }))) });
}
on('saved', (p) => {
  const t = tabs.find((x) => x.id === p.tab);
  if (!t || !p.ok) { if (!p.ok) log(tr('save.failed'), 'err'); return; }
  t.name = p.name; t.path = p.path; t.dirty = false;
  renderTabs(); saveSession();
  log(tr('save.done', { path: p.path }), 'sys');
});
on('panelState', (p) => {
  if (panelView) return;
  poppedKeys = Array.isArray(p.open) ? p.open : [];
  renderPanel();
});

// ---------------------------------------------------------------- theme (dark / light / system)
const THEMES = ['dark', 'light', 'auto'];

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
let theme = document.documentElement.dataset.theme || 'dark';
const resolvedDark = () => theme === 'dark' || (theme === 'auto' && systemDark.matches);
function applyTheme(t) {
  theme = THEMES.includes(t) ? t : 'dark';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('chudio.theme', theme); } catch (e) { /* */ }
  $('theme-text').textContent = tr('theme.' + theme);
  if (monaco) monaco.editor.setTheme(resolvedDark() ? 'ck-dark' : 'ck-light');
}
systemDark.addEventListener('change', () => applyTheme(theme));
on('theme', (p) => applyTheme(p.theme));
applyTheme(theme);

function save(saveAs) {
  if (!activeTab) return;
  const t = activeTab;
  emit('save', { tab: t.id, name: t.name, path: t.path, code: t.model.getValue(), saveAs: !!saveAs });
}

// ---------------------------------------------------------------- buttons & keys
$('btn-add').onclick = add;
$('btn-replace').onclick = replace;
$('btn-remove').onclick = removeShred;
$('btn-stop').onclick = () => emit('removeAll');
$('btn-new').onclick = () => newTab(`untitled-${nextTabId}.ck`, '');
$('btn-open').onclick = () => emit('open');
$('btn-save').onclick = () => save(false);
$('btn-audio').onclick = () => emit('audioSettings');
$('btn-vm').onclick = async () => {
  if (vmRunning && shredNames.size &&
      !(await ask(tr('vm.stop.ask'), tr('vm.stop.ok')))) return;
  emit('vm', { on: !vmRunning });
};
$('btn-theme').onclick = () => emit('setTheme', { theme: THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] });
$('btn-popout').onclick = () => {
  const groups = liveGroups();
  popout(groups.find((g) => g.key === panelSel) || groups.find((g) => activeTab && g.key === scriptKey(activeTab)) || groups[0]);
};
$('btn-clear').onclick = () => { $('console').innerHTML = ''; };

// ---------------------------------------------------------------- commands (buttons, keys and menus)
// From the app menu, each command is sent here as 'menu' { cmd }.
const editorAction = (id) => () => { if (editor) { editor.focus(); editor.trigger('menu', id, null); } };
const COMMANDS = {
  new: () => newTab(`untitled-${nextTabId}.ck`, ''),
  open: () => emit('open'),
  save: () => save(false),
  saveAs: () => save(true),
  closeTab: () => { if (activeTab) closeTab(activeTab); },
  add, replace, remove: removeShred,
  removeAll: () => emit('removeAll'),
  vmToggle: () => $('btn-vm').onclick(),
  popout: () => $('btn-popout').onclick(),
  clearConsole: () => $('btn-clear').onclick(),
  undo: () => (textField() ? document.execCommand('undo') : editorAction('undo')()),
  redo: () => (textField() ? document.execCommand('redo') : editorAction('redo')()),
  find: () => { if (editor) { editor.focus(); editor.getAction('actions.find').run(); } },
  findReplace: () => { if (editor) { editor.focus(); editor.getAction('editor.action.startFindReplaceAction').run(); } },
  comment: editorAction('editor.action.commentLine'),
  // from the menu (and shortcuts the menu catches): done here, the clipboard goes through C++
  cut: () => copyText(true),
  copy: () => copyText(false),
  paste: () => { pasteTarget = textField() || 'editor'; emit('clipboardGet'); },
  selectAll: () => {
    const f = textField();
    if (f) f.select();
    else if (editor) { editor.focus(); editor.setSelection(editor.getModel().getFullModelRange()); }
  },
};

// a focused text field outside the editor (panel number boxes, ⚙ fields)
function textField() {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !a.closest('.monaco-editor') ? a : null;
}
function copyText(cut) {
  const f = textField();
  if (f) {
    const a = f.selectionStart ?? 0, b = f.selectionEnd ?? 0;
    if (a === b) return;
    emit('clipboardSet', { text: f.value.slice(a, b) });
    if (cut) { f.setRangeText('', a, b, 'end'); f.dispatchEvent(new Event('input', { bubbles: true })); }
    return;
  }
  if (!editor) return;
  const model = editor.getModel();
  let sels = editor.getSelections().filter((r) => !r.isEmpty());
  let text;
  if (sels.length) text = sels.map((r) => model.getValueInRange(r)).join('\n');
  else {
    // no selection: the whole line (as in Monaco and VS Code)
    const ln = editor.getPosition().lineNumber;
    text = model.getLineContent(ln) + '\n';
    sels = [new monaco.Range(ln, 1, ln + 1, 1)];
  }
  emit('clipboardSet', { text });
  if (cut) {
    editor.focus();
    editor.pushUndoStop();
    editor.executeEdits('cut', sels.map((range) => ({ range, text: '' })));
    editor.pushUndoStop();
  }
}
let pasteTarget = null;
on('clipboardText', (p) => {
  const tgt = pasteTarget;
  pasteTarget = null;
  if (!tgt || typeof p.text !== 'string') return;
  if (tgt === 'editor') { if (editor && !panelView) { editor.focus(); editor.trigger('keyboard', 'paste', { text: p.text }); } }
  else { tgt.focus(); tgt.setRangeText(p.text, tgt.selectionStart ?? 0, tgt.selectionEnd ?? 0, 'end'); tgt.dispatchEvent(new Event('input', { bubbles: true })); }
});
// A key may arrive both as a keydown and as a menu command: it runs once.
let lastKeyCmd = { cmd: '', at: 0 };
const EDIT_CMDS = ['cut', 'copy', 'paste', 'selectAll', 'undo', 'redo'];
on('menu', (p) => {
  if (!COMMANDS[p.cmd] || (panelView && !EDIT_CMDS.includes(p.cmd))) return;   // pop-out: edit commands only
  if (p.cmd === lastKeyCmd.cmd && performance.now() - lastKeyCmd.at < 400) return;
  COMMANDS[p.cmd]();
});

window.addEventListener('keydown', (e) => {
  if (panelView || !(e.metaKey || e.ctrlKey)) return;
  // letters by physical key: with a Greek layout Ctrl+S arrives as 'σ'
  const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const cmd = { Enter: e.shiftKey ? 'replace' : 'add', '\\': 'replace', Backspace: 'remove', '.': 'removeAll',
    s: e.shiftKey ? 'saveAs' : 'save', o: 'open', n: 'new', w: 'closeTab', k: 'clearConsole' }[k];
  if (cmd) { e.preventDefault(); e.stopPropagation(); lastKeyCmd = { cmd, at: performance.now() }; COMMANDS[cmd](); }
}, true);

// ---------------------------------------------------------------- language
on('lang', (p) => window.I18N.setLang(p.lang));
// the VM's classes and methods (autocomplete after ".", hover): the event only says they changed,
// the catalog itself (~800 KB) comes as a file from the app
on('types', (p) => {
  // partial (VM off: no chugins): only if there is no full catalog from an earlier run
  if (p.partial && (window.hasChuckTypes ? window.hasChuckTypes() : localStorage.getItem('chudio.types'))) return;
  fetch('__types.json?v=' + p.version).then((r) => r.text()).then((json) => {
    if (window.setChuckTypes) window.setChuckTypes(json, p.partial);
    else if (!p.partial) try { localStorage.setItem('chudio.types', json); } catch (e) { /* */ }
  }).catch((e) => emit('jsError', { text: 'types: ' + e }));
});
window.I18N.onChange(() => relabel());
function relabel() {
  applyTheme(theme);
  for (const id of ['audio', 'shreds', 'scriptGroups']) replay(id);
  if (!panelView && editor) { renderTabs(); groupsSig = ''; renderPanel(); }
  ctl.refresh();
}
window.I18N.apply();

// ---------------------------------------------------------------- startup
function startEditor() {
  window.require.config({ paths: { vs: 'vendor/monaco/vs' } });
  window.require(['vs/editor/editor.main'], (m) => {
    monaco = m;
    window.registerChuck(monaco);
    editor = monaco.editor.create($('editor'), {
      theme: resolvedDark() ? 'ck-dark' : 'ck-light',
      automaticLayout: true, fontSize: 13, fontFamily: 'SF Mono, Menlo, Consolas, monospace',
      minimap: { enabled: false }, scrollBeyondLastLine: false, tabSize: 4, insertSpaces: true,
      renderLineHighlight: 'line', padding: { top: 8 }, wordBasedSuggestions: 'off',
      fixedOverflowWidgets: true, bracketPairColorization: { enabled: true },
    });
    // once at startup the editor was measured before the window had its final size
    // and stayed small: measure again a little later and whenever the window gets focus
    for (const ms of [200, 1000]) setTimeout(() => editor.layout(), ms);
    window.addEventListener('focus', () => editor.layout());
    if (!restoreSession()) newTab('untitled.ck', DEFAULT_CODE());
    emit('ready');
  });
}

if (panelView) emit('ready');
else startEditor();

// ---------------------------------------------------------------- mock (browser only, for design work)
function makeMockBackend() {
  const listeners = new Map();
  const fire = (id, p) => (listeners.get(id) || []).forEach((fn) => fn(p));
  let shredId = 0, t0 = Date.now();
  const shreds = [], globals = new Map();
  let mockTheme = 'dark', mockVm = true, mockGroups = null;
  const reG = /global\s+(float|int|Event)\s+(\w+)(?:\s*\[(\d+)\])?\s*;(?:\s*(-?[\d.]+)\s*=>\s*\2\s*;)?/g;
  const status = () => fire('shreds', { list: shreds.map((s) => ({ ...s, seconds: (Date.now() - s.t) / 1000 })), now: (Date.now() - t0) / 1000 });
  setInterval(status, 250);
  setInterval(() => fire('globals', { list: [...globals.values()] }), 66);
  // a running step sequencer moves its playhead (a global int named pos)
  setInterval(() => { const g = globals.get('pos'); if (g && shreds.length) g.value = (g.value + 1) % 64; }, 250);
  setInterval(() => {
    const val = (n, d) => (globals.has(n) ? globals.get(n).value : d);
    const per = 8 + (72 - val('pitch', 45)) * 0.6, b = Math.min(1, val('cutoff', 3000) / 3000);
    const on = shreds.length && val('play', 1);
    const ph = Date.now() / 10, s = [];
    for (let i = 0; i < 512; i++) { const t = ((i + ph) % per) / per; s.push(on ? 0.6 * ((2 * t - 1) * b + Math.sin(2 * Math.PI * t) * (1 - b)) : 0); }
    fire('scope', { samples: s, l: on ? 0.55 + Math.random() * 0.1 : 0, r: on ? 0.5 + Math.random() * 0.1 : 0 });
  }, 33);
  return {
    addEventListener(id, fn) { if (!listeners.has(id)) listeners.set(id, []); listeners.get(id).push(fn); },
    emitEvent(id, p) {
      setTimeout(() => {
        if (id === 'ready') {
          fire('audio', { device: 'Browser preview (no audio)', sampleRate: 48000, running: mockVm, vmRate: 48000 });
          fire('theme', { theme: mockTheme });
          fire('panelState', { open: [] });
          if (mockGroups) fire('scriptGroups', mockGroups);
          fire('examples', { list: [{ name: 'filter-sweep.ck', path: '' }, { name: 'fm-bells.ck', path: '' }] });
        } else if (id === 'add' || id === 'replace') {
          const old = id === 'replace' ? shreds.findIndex((s) => s.id === p.shred) : -1;
          if (old >= 0) shreds.splice(old, 1);
          const sid = old >= 0 ? p.shred : ++shredId;
          shreds.push({ id: sid, name: p.name, t: Date.now() });
          let m; reG.lastIndex = 0;
          while ((m = reG.exec(p.code)))
            globals.set(m[2], m[3] ? { name: m[2], type: m[1] + '[]', value: new Array(+m[3]).fill(0), size: +m[3] }
                                   : { name: m[2], type: m[1], value: +(m[4] || 0) });
          fire('compiled', { tab: p.tab, ok: true, replace: old >= 0, shreds: [sid], errors: '' });
          status();
        } else if (id === 'remove' || id === 'removeAll') {
          for (let i = shreds.length - 1; i >= 0; i--) if (id === 'removeAll' || shreds[i].id === p.shred) shreds.splice(i, 1);
          status();
        } else if (id === 'dropFiles') {
          for (const f of p.files) fire('opened', { name: f.name, path: '', code: f.code });
        } else if (id === 'setValue') {
          const g = globals.get(p.name); if (g) g.value = p.value;
        } else if (id === 'setArray') {
          const g = globals.get(p.name); if (g && p.values.length) { g.value = p.values.slice(); g.size = p.values.length; }
        } else if (id === 'setElement') {
          const g = globals.get(p.name); if (g && p.index < g.value.length) { g.value = g.value.slice(); g.value[p.index] = p.value; }
        } else if (id === 'trigger') {
          fire('console', { text: `(mock) broadcast ${p.name}\n` });
        } else if (id === 'popout') {
          window.open(location.pathname + '?view=panel&script=' + encodeURIComponent(p.key), 'panel-' + p.key, 'width=380,height=640');
        } else if (id === 'setLang') {
          fire('lang', { lang: p.lang });
        } else if (id === 'setTheme') {
          mockTheme = p.theme; fire('theme', { theme: p.theme });
        } else if (id === 'vm') {
          mockVm = !!p.on;
          if (!mockVm) { shreds.length = 0; globals.clear(); }
          t0 = Date.now();
          fire('audio', { device: 'Browser preview (no audio)', sampleRate: 48000, running: mockVm, vmRate: 48000 });
          status();
        } else if (id === 'scriptGroups') {
          mockGroups = p;
        }
      }, 0);
    },
  };
}
})();
