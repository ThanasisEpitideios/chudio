// UI language: English (default) and Greek.
//   t('key')                 -> text in the current language
//   t('key', { name: 'x' })  -> with {name} replaced
//   data-i18n="key"          -> textContent of an HTML element
//   data-i18n-title="key"    -> title (tooltip)
// New text: add it to both dictionaries (en is also the fallback).
(function () {
'use strict';

const en = {
  // toolbar
  'tb.add.title': 'Add shred (⌘↩)',
  'tb.replace.title': 'Replace shred (⌘\\)',
  'tb.remove.title': 'Remove shred (⌘⌫)',
  'tb.stop.title': 'Remove all shreds (⌘.)',
  'tb.new': 'New', 'tb.new.title': 'New file (⌘N)',
  'tb.open': 'Open', 'tb.open.title': 'Open (⌘O)',
  'tb.save': 'Save', 'tb.save.title': 'Save (⌘S)',
  'tb.audio': 'audio', 'tb.audio.title': 'Audio settings',
  'tb.theme.title': 'Theme: dark / light / system',
  'tb.popout.title': 'Controls of the selected script in a separate window',
  'theme.dark': 'Dark', 'theme.light': 'Light', 'theme.auto': 'System',
  'vm.off': 'VM off',
  'vm.running.title': 'The VM is running. Click: stop (stops all shreds, clears the globals)',
  'vm.stopped.title': 'The VM is stopped. Click: start',
  'vm.time.title': 'VM time (now) since it started',
  'vm.stopped.log': '[chudio] The VM is stopped: press the VM button to start it.',
  'vm.stop.ask': 'Stop the VM? All shreds will stop and the globals will be cleared.',
  'vm.stop.ok': 'Stop VM',
  // sidebar
  'side.files': 'Open files',
  'side.examples': 'Examples',
  'side.noShreds': 'No shreds',
  // tabs
  'tab.close': 'Close',
  'tab.new': 'New file',
  'tab.dirty.ask': '“{name}” has unsaved changes. Close without saving?',
  'tab.dirty.ok': 'Close',
  // panel
  'panel.output': 'Output',
  'panel.scope': 'Oscilloscope',
  'panel.other': 'Other',
  'panel.other.title': 'globals not declared in any script started here',
  'panel.popout': 'Separate window',
  'panel.popin': 'Back to the panel',
  'panel.popped': 'The controls of “{name}” are in a separate window.',
  'panel.noGlobals': 'This script declares no <code>global</code> variables.',
  'panel.notRunning': 'This script is not running. Add it in the main window.',
  'panel.noneRunning': '[chudio] No script is running: Add one first.',
  'panel.help': 'Every <code>global</code> becomes a control:<br><code>global float</code> → slider<br>' +
    '<code>global int</code> → button<br><code>global Event</code> → bang',
  // controls
  'ctl.gear.title': 'Form and range',
  'ctl.showHidden': 'show hidden ({n})',
  'ctl.reset': 'reset', 'ctl.hide': 'hide',
  'ctl.map': 'show the result from the code', 'ctl.map.range': 'result:',
  'form.hslider': 'horizontal', 'form.vslider': 'vertical', 'form.knob': 'knob', 'form.number': 'number',
  'form.toggle': 'on/off', 'form.button': 'momentary', 'form.bang': 'bang',
  'ctl.arr.group': 'group', 'ctl.arr.groupTitle': 'shared size: {names}',
  'ctl.arr.plus': 'add an element (copy of the last)', 'ctl.arr.minus': 'remove the last element',
  'form.boxes': 'numbers', 'form.steps': 'steps', 'form.pads': 'on/off pads', 'form.text': 'text',
  // console
  'console': 'Console', 'console.clear': 'clear',
  'drop.onlyCk': '[chudio] only .ck files can be opened',
  'save.failed': '[chudio] saving failed',
  'save.done': '[chudio] saved: {path}',
  // dialog
  'dlg.cancel': 'Cancel',
  // autocomplete
  'snip.gfloat': 'Slider in the panel', 'snip.gint': 'On/off button in the panel',
  'snip.gevent': 'Bang button in the panel (broadcast)', 'snip.while': 'Loop with time',
  'snip.fun': 'Function', 'snip.spork': 'New shred', 'snip.print': 'Print to the console',
  'snip.class': 'UGen class',
  // hover over a class or variable
  'ctl.smooth': 'smooth', 'hover.ctors': 'Constructors', 'hover.functions': 'Functions', 'hover.vars': 'Variables',
  // welcome code (first launch only)
  'welcome': `// Welcome to Chudio
// ⌘↩ Add · ⌘\\ Replace · ⌘⌫ Remove · ⌘. Stop all
//
// Every global becomes a control in the panel on the right:
//   global float → slider   (from ⚙: horizontal, vertical, knob)
//   global int   → on/off button
//   global Event → button that broadcasts
// Optionally, a comment sets the form and range, e.g. // knob 100..8000
// The code stays plain ChucK: it also runs in chuck / miniAudicle / WebChucK.
`,
};

const el = {
  'tb.add.title': 'Add shred (⌘↩)',
  'tb.replace.title': 'Replace shred (⌘\\)',
  'tb.remove.title': 'Remove shred (⌘⌫)',
  'tb.stop.title': 'Remove όλων των shreds (⌘.)',
  'tb.new': 'Νέο', 'tb.new.title': 'Νέο αρχείο (⌘N)',
  'tb.open': 'Άνοιγμα', 'tb.open.title': 'Άνοιγμα (⌘O)',
  'tb.save': 'Αποθήκευση', 'tb.save.title': 'Αποθήκευση (⌘S)',
  'tb.audio': 'ήχος', 'tb.audio.title': 'Ρυθμίσεις ήχου',
  'tb.theme.title': 'Θέμα: σκούρο / ανοιχτό / όπως το σύστημα',
  'tb.popout.title': 'Τα controls του επιλεγμένου script σε ξεχωριστό παράθυρο',
  'theme.dark': 'Σκούρο', 'theme.light': 'Ανοιχτό', 'theme.auto': 'Αυτόματο',
  'vm.off': 'VM off',
  'vm.running.title': 'Η VM τρέχει. Κλικ: stop (σταματά όλα τα shreds, σβήνει τα globals)',
  'vm.stopped.title': 'Η VM είναι σταματημένη. Κλικ: start',
  'vm.time.title': 'Χρόνος της VM (now) από την εκκίνησή της',
  'vm.stopped.log': '[chudio] Η VM είναι σταματημένη: πάτα το κουμπί VM για να ξεκινήσει.',
  'vm.stop.ask': 'Stop της VM; Θα σταματήσουν όλα τα shreds και θα σβηστούν τα globals.',
  'vm.stop.ok': 'Stop VM',
  'side.files': 'Ανοιχτά αρχεία',
  'side.examples': 'Παραδείγματα',
  'side.noShreds': 'Κανένα shred',
  'tab.close': 'Κλείσιμο',
  'tab.new': 'Νέο αρχείο',
  'tab.dirty.ask': 'Το «{name}» έχει αλλαγές που δεν αποθηκεύτηκαν. Κλείσιμο χωρίς αποθήκευση;',
  'tab.dirty.ok': 'Κλείσιμο',
  'panel.output': 'Έξοδος',
  'panel.scope': 'Παλμογράφος',
  'panel.other': 'Άλλα',
  'panel.other.title': 'globals που δεν δηλώνονται σε κανένα script που ξεκίνησε από εδώ',
  'panel.popout': 'Σε ξεχωριστό παράθυρο',
  'panel.popin': 'Επιστροφή στο πάνελ',
  'panel.popped': 'Τα controls του «{name}» είναι σε ξεχωριστό παράθυρο.',
  'panel.noGlobals': 'Το script δεν δηλώνει <code>global</code> μεταβλητές.',
  'panel.notRunning': 'Το script δεν τρέχει. Κάνε Add στο κύριο παράθυρο.',
  'panel.noneRunning': '[chudio] Κανένα script δεν τρέχει: κάνε πρώτα Add.',
  'panel.help': 'Κάθε <code>global</code> γίνεται control:<br><code>global float</code> → slider<br>' +
    '<code>global int</code> → κουμπί<br><code>global Event</code> → bang',
  'ctl.gear.title': 'Μορφή και εύρος',
  'ctl.showHidden': 'εμφάνιση κρυφών ({n})',
  'ctl.reset': 'επαναφορά', 'ctl.hide': 'απόκρυψη',
  'ctl.map': 'εμφάνιση του αποτελέσματος από τον κώδικα', 'ctl.map.range': 'αποτέλεσμα:',
  'form.hslider': 'οριζόντιο', 'form.vslider': 'κάθετο', 'form.knob': 'ποτενσιόμετρο', 'form.number': 'αριθμός',
  'form.toggle': 'on/off', 'form.button': 'στιγμιαίο', 'form.bang': 'bang',
  'ctl.arr.group': 'ομάδα', 'ctl.arr.groupTitle': 'κοινό μέγεθος: {names}',
  'ctl.arr.plus': 'προσθήκη στοιχείου (αντίγραφο του τελευταίου)', 'ctl.arr.minus': 'αφαίρεση του τελευταίου στοιχείου',
  'form.boxes': 'αριθμοί', 'form.steps': 'βήματα', 'form.pads': 'κουμπιά on/off', 'form.text': 'κείμενο',
  'console': 'Κονσόλα', 'console.clear': 'καθαρισμός',
  'drop.onlyCk': '[chudio] ανοίγουν μόνο αρχεία .ck',
  'save.failed': '[chudio] η αποθήκευση απέτυχε',
  'save.done': '[chudio] αποθηκεύτηκε: {path}',
  'dlg.cancel': 'Άκυρο',
  'snip.gfloat': 'Slider στο πάνελ', 'snip.gint': 'Κουμπί on/off στο πάνελ',
  'snip.gevent': 'Κουμπί bang στο πάνελ (broadcast)', 'snip.while': 'Βρόχος με χρόνο',
  'snip.fun': 'Συνάρτηση', 'snip.spork': 'Νέο shred', 'snip.print': 'Εκτύπωση στην κονσόλα',
  'snip.class': 'Κλάση UGen',
  'ctl.smooth': 'ομαλά', 'hover.ctors': 'Κατασκευαστές', 'hover.functions': 'Συναρτήσεις', 'hover.vars': 'Μεταβλητές',
  'welcome': `// Καλώς ήρθες στο Chudio
// ⌘↩ Add · ⌘\\ Replace · ⌘⌫ Remove · ⌘. Stop all
//
// Κάθε global γίνεται control στο πάνελ δεξιά:
//   global float → slider   (από το ⚙: οριζόντιο, κάθετο, ποτενσιόμετρο)
//   global int   → κουμπί on/off
//   global Event → κουμπί που κάνει broadcast
// Προαιρετικά, ένα σχόλιο δίνει μορφή και εύρος, π.χ. // knob 100..8000
// Ο κώδικας μένει κανονικό ChucK: τρέχει και στο chuck / miniAudicle / WebChucK.
`,
};

const DICTS = { en, el };
const STORE = 'chudio.lang';
let lang = 'en';
try { lang = localStorage.getItem(STORE) || 'en'; } catch (e) { /* */ }
if (!DICTS[lang]) lang = 'en';
document.documentElement.lang = lang;

// The texts write shortcuts the macOS way (⌘↩); elsewhere the command key is Ctrl.
const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
const keyNames = (s) => (isMac ? s : s.replace(/⌘(↩|⌫|.)/g, (m, k) => 'Ctrl+' + ({ '↩': 'Enter', '⌫': 'Backspace' }[k] || k)));

function t(key, vars) {
  let s = (DICTS[lang] && DICTS[lang][key]) ?? en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return keyNames(s);
}

// HTML texts with data-i18n / data-i18n-title
function apply(root) {
  (root || document).querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = t(e.dataset.i18n); });
  (root || document).querySelectorAll('[data-i18n-title]').forEach((e) => { e.title = t(e.dataset.i18nTitle); });
}

const listeners = [];
function setLang(l) {
  if (!DICTS[l] || l === lang) return false;
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem(STORE, l); } catch (e) { /* */ }
  apply();
  listeners.forEach((fn) => fn(l));
  return true;
}

window.I18N = { t, apply, setLang, get lang() { return lang; }, onChange: (fn) => listeners.push(fn), languages: Object.keys(DICTS) };
window.t = t;
})();
