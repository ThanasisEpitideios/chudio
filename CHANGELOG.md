# Changelog

What changed in each version of Chudio. The version number is in `CMakeLists.txt`
(`project(chudio VERSION ...)`); each version has a git tag (`v0.2.0`).

## 0.4.0 (2026-12-22)

### Download for Mac
- A ready-made app for macOS, for Apple Silicon and Intel (`scripts/package-mac.sh`).
- The app opens on macOS 11 or later: builds used to open only on the macOS version they were made on.
- License: AGPLv3, with the [third-party software](THIRD-PARTY.md) listed.

### Files
- **Drag and drop**: `.ck` files dropped on the window open as tabs, as with Open (their text used to
  be inserted into the current file). On Windows Save then asks where, as the path is not known.

### Editor
- The `for` snippet has a number as its limit (it was an undeclared `n`), and a loop inside another
  takes the next free counter: `i`, then `j`, `k`...
- Autocomplete suggests the variables, functions and classes the file declares, with their type.
- No suggestions while you name a new variable (`int s`): Tab or Enter used to replace the name.

### Shreds
- **Replace keeps the shred id**, as in miniAudicle (it used to start a new shred with the next id).
- Replace and Remove work after a running, unsaved tab is saved under a name (Replace used to add a
  second shred); its controls stay in the same panel tab or pop-out window.

### Controls panel
- On/off pads in a group with steps take the same columns, so each pad lines up with its step.
- The playhead has a color of its own, and every 4th step is no longer lighter (it was easy to take for
  the playhead, and wrong in 3/4 or with 5 or 7 steps).
- **WebChucK-style scaling**: for `(v * 900) + 100 => s.freq;` a control shows `v → freq` and the
  result (100..1000) but still sends 0..1 to `v`. In the `number` form you type the result.
  Linear expressions, a few `Std`/`Math` functions (`mtof`, `dbtorms`, `pow`, ...) and variables
  with one constant value (`1000 => float r; v + r => ...`) are read, and the same written as a
  call, `s.freq((v * 900) + 100)`; other globals in the
  expression (`v * r * p`) are read live, so the result follows them; durations too
  (`(1 + p * 100)::samp => now` shows `51 samp`);
  ⚙ lists them and can switch the display back to the raw value (`web/mapping.js`,
  tests in `tests/mapping_test.js`).

## 0.3.0 (2026-12-14)

### Controls panel
- **Smooth controls**: a float control glides to its new value in a straight line, sample by
  sample in the VM (like Pd's `line~`), so dragging a slider no longer clicks. Default 20 ms;
  set it in ⚙ or in the comment (`// knob 0..1 smooth 50`; `smooth 0` = at once).
- The welcome code and `filter-sweep.ck` read their controls every 1 ms, to follow the glide.

## 0.2.0 (2026-12-14)

### Editor
- **Autocomplete after a dot**: `Math.`, `Std.`, `me.`, `s.` (for `SinOsc s`), `arr[0].` list what
  is there, with arguments and return types.
- **Hover**: over a class or a variable, its description, parents, constructors and all methods
  (its own first, then each parent's); over `s.freq`, that method's forms and description.
- The list comes from the running VM, so it includes chugins and the public classes of your
  scripts. With the VM off, ChucK's own classes are used, or the full list from the last run.

### ChucK
- **ChuGin folders** (Shreds ▸ ChuGin Folders..., also in the Chudio menu on macOS): extra
  folders whose chugins load automatically, as in miniAudicle; `.ck` libraries in them can be
  used with `@import`. Applying restarts the VM.

### Controls panel
- `global int[]` / `global float[]` become a row of controls: number boxes, steps (drag to draw
  values), on/off pads and text. Elements change while the code plays, without Replace.
- Arrays can be resized from the panel (+ / −, or more or fewer numbers in the text form).
- Groups of arrays share one size (`// group a` on the declaration line, or from the control's
  settings).
- Playhead: `global int pos;  // playhead a` highlights the step being played.
- New example: `step-sequencer.ck`.

### App
- New name: **Chudio** (ChucK + studio + audio). Settings saved under the old name are taken over.
- The VM is off when the app starts; Add while it is off says so.
- The audio device chosen in Audio Settings is remembered; if it is missing at launch, Audio
  Settings opens instead of falling back to the speakers.

### Windows
- First Windows build (Windows 11 x64, Visual Studio 2022): PowerShell scripts
  (`setup.ps1`, `build.ps1`, `test.ps1`, `run.ps1`), WebView2, menus inside the window.
- Shortcuts are shown as Ctrl+... outside macOS, and work by physical key (also with a Greek
  keyboard layout).

### Fixes
- macOS: ⌘ shortcuts work with any keyboard layout.
- ChuGL: only ChuGL's own main thread hook is used (other chugins, e.g. PluginHost, register one too).
- Plugins built with JUCE no longer crash the app (hidden symbol visibility).
- WebView2's harmless "ResizeObserver loop" notice is no longer shown as an error.

## 0.1.0 (2026-12-12)

First version (beta), as *ChucK Studio*, for macOS.

- Monaco editor with ChucK syntax colors, autocomplete and inline error markers.
- Add / Replace / Remove / Stop all, a shred list and a console.
- Controls panel made from `global` variables: sliders, knobs, buttons, bangs.
- Oscilloscope and output meters; pop-out windows with each script's controls.
- ChuGL graphics in their own window.
- Dark / light / system theme; English and Greek UI.
