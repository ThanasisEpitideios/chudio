<p align="center"><img src="assets/logo-readme.png" alt="ChucK Studio" width="240"></p>

# ChucK Studio

> **Beta.** ChucK Studio is early, in-progress software. It works for everyday use on macOS,
> but expect bugs and changes. The Windows build has not been tested yet.
> Bug reports and ideas are welcome in [Issues](https://github.com/ThanasisEpitideios/chuck-studio/issues).

A modern environment for [ChucK](https://chuck.stanford.edu) (a successor to miniAudicle), as a desktop app for macOS and Windows.

- **Monaco** editor (the one in VS Code), with ChucK syntax colors, autocomplete and inline error markers.
- **Add / Replace / Remove / Stop all** as in miniAudicle, a shred list and a console.
- **Automatic controls panel**: knobs and sliders made from the `global` variables in your code.
- Oscilloscope and output meters.
- **Panel tabs**: one tab per running script, with its own controls.
- **Pop-out per script** (⧉): each script's controls in a window of their own, with meters and oscilloscope.
- **VM start / stop** ("VM" button), as in miniAudicle.
- **Dark theme** (default), light, or follow the system: ◐ button in the toolbar.
- **Menus** (File, Edit, Shreds, View, Help): in the system menu bar on macOS, inside the window on Windows.
- **Language**: English (default) or Greek, from View ▸ Language. Switches at once, no restart.
- **ChuGL** graphics in their own window.

## Controls from globals (as in the WebChucK IDE)

Every `global` variable becomes a control in the panel. The code stays **plain ChucK**:
it runs unchanged in `chuck`, miniAudicle and WebChucK.

```chuck
global float cutoff;  1200 => cutoff;   // knob 100..8000
global float volume;  0.3 => volume;
global int   play;    1 => play;
global Event hit;

SawOsc s => LPF f => dac;
while (true) { cutoff => f.freq; (play ? volume : 0.0) => s.gain; 10::ms => now; }
```

| Declaration | Control | Other forms (from ⚙) |
|---|---|---|
| `global float` | horizontal slider | vertical slider, knob, number |
| `global int` | on/off button (0/1) | momentary button (1 while pressed), slider, knob, number (whole values) |
| `global Event` | bang button | calls `broadcast()`, e.g. `hit => now;` in the code |

- **Form and range** (min/max) are changed from each control's ⚙, which can also hide or restore it. Settings are stored per global name.
- **Optional comment** on the declaration line: a form (`knob`, `vslider`, `hslider`, `toggle`, `button`, `number`) and a range `min..max`, e.g. `// vslider 0..1`. It is only a comment, so the code stays portable. Changes made from ⚙ take precedence.
- Without a hint, the range comes from the first value (e.g. 0.3 → 0..1, 1200 → 0..5000).
- If the code changes a global, the control follows (read 15 times a second).
- Globals live in the VM, as in `chuck`: they stay after Stop all, until the VM stops.
- Controls appear in the order they are declared in the code.

## Panel, pop-out and VM

- Every script you Add becomes a **tab** in the panel, with the globals it declares. When all of its
  shreds stop, the tab goes away. Selecting an editor tab shows that script's controls.
- Globals not declared in any script run from here (e.g. from `Machine.add`) go to the "Other" tab.
- A global with the same name in two scripts is **the same variable** in the VM (as in `chuck`), so it shows in both tabs.
- ⧉ on a tab (or Pop-out in the toolbar, for the selected one) opens that script's controls in a window of their own.
  With 3 scripts you can have 3 windows. ⧉ again, or closing the window, brings them back.
- Next to "Shreds" is the **VM time** (`now`). The **VM** button stops the VM (all shreds
  and globals are cleared) and starts it again, at the sample rate of the current audio device.
- The ♪ button opens the audio settings. If you change the sample rate, stop/start the VM to pick it up.

## Graphics with ChuGL

Scripts using ChuGL (`GG.nextFrame() => now;`) run as they do in `chuck`. ChuGL comes with the ChucK installer
(`/usr/local/lib/chuck/ChuGL.chug`). Example: `examples/chugl-cube.ck`, whose globals change the graphics from the panel.

- Graphics open in **their own window** (GLFW), as in `chuck`. ChuGL's render loop runs on the app's main
  thread (ChucK's main thread hook) and also serves the UI's events.
- ChuGL opens its window **once per run of the app**. Once its loop ends, it cannot start again.
  Therefore:
  - the close button (and Esc) **hides** the window and stops the ChuGL scripts; the next ChuGL script shows it again;
  - **fullscreen from the script** (`GWindow.fullscreen()`): **Esc** or a click on ChucK Studio turns it into a normal window (the script keeps running); Esc in a normal window hides it; Stop all, or Remove of the last ChuGL script, returns it to normal size;
  - **macOS fullscreen** (green button): **Esc** leaves it; the close button, Stop all and Remove of the last ChuGL script leave fullscreen first;
  - while ChuGL runs, the UI (meters, oscilloscope) keeps updating normally;
  - a hidden shred (`[chugl]`) always calls `GG.nextFrame()`. Without it, when no graphics script is running,
    ChuGL closes the window or blocks the main thread. It is not shown in the shred list and Stop all does not stop it;
  - while ChuGL runs, the VM button stops all shreds but does not restart the VM (that needs a restart of the app).
- ChuGL objects **stay in the scene** when the shred that made them stops. When the only running graphics script
  stops (Remove, Replace, Stop all), the scene is cleared (the light and camera stay). On Replace this happens
  between the old and the new shred. With two graphics scripts at once, one script's objects stay when you stop only that one.
  Settings such as the camera or bloom are not reset.
- A script counts as a "graphics script" if its code contains `GG.`.
- The ChuGL window opens at 1280×960 and can cover the whole main window. macOS then stops painting
  the WebView until it is visible again (sound and shreds keep running). Move or shrink the window.
- Quit with ChuGL open: the app first closes the render loop and then quits (AppleScript `quit` reports "cancelled", but the app does quit).

## Language

- UI texts are in `web/i18n.js` (dictionaries `en` and `el`); the C++ texts
  (menus, dialogs) are in `texts()` in `src/MainComponent.cpp`. A new language: one more dictionary in both.
- The choice is stored in the app settings (together with the theme).
- Not translated: the code in the tabs, the examples (`examples/`, commented in English), ChucK's messages in the console
  and Monaco's own menus (e.g. the find box).

## Keys

| | |
|---|---|
| ⌘↩ | Add shred |
| ⌘\ or ⇧⌘↩ | Replace (the tab's shred) |
| ⌘⌫ | Remove |
| ⌘. | Stop all |
| ⌘S / ⇧⌘S, ⌘O, ⌘N, ⌘W | save / save as, open, new, close tab |
| ⌘K | clear console |
| ⌘, | audio settings |

On Windows, Ctrl instead of ⌘.

## Build

```bash
scripts/setup.sh      # cmake/ninja in .venv, ChucK 1.5.5.9, JUCE 9.0.6, Monaco 0.52.2
scripts/build.sh      # → build/ChucKStudio_artefacts/Release/ChucK Studio.app
scripts/test.sh       # engine tests without an audio device: ends with "failures: 0"
scripts/run.sh        # opens the app (--dev: loads the project's web/ folder)
```

For a quick setup from local copies: `LOCAL_DEPS=/path/to/deps scripts/setup.sh`.

### Windows (not tested yet)
The CMake setup is written for Windows (MSVC). WebView2 needs the NuGet package
`Microsoft.Web.WebView2` (see the JUCE documentation on `JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING`).

## Architecture

```
src/ChuckEngine.*   the ChucK VM inside the app (no JUCE): compile, shreds, globals, console, scope
src/MainComponent.* JUCE: audio (AudioDeviceManager), WebView, events, menus, pop-out windows per script, VM start/stop, theme, language
src/MacMenu.mm      menu Cut/Copy/Paste to the WebView; dark/light appearance; ChuGL window (hide instead of close)
src/WinHelpers.cpp  Windows: ChuGL window (hide instead of close); not tested
web/                the UI (HTML/CSS/JS + Monaco); controls.js: controls from globals; i18n.js: languages
tests/engine_test   tests without audio
examples/           examples with controls
assets/             the app icon (logo.png) and the README logo
```

- The VM runs on the audio thread (`ChucK::run` inside the JUCE callback).
- Compiling happens on the UI thread with a deferred spork (thread-safe according to ChucK).
- Globals are read and written through ChucK's official API (`getAllGlobalVariables`,
  `get/setGlobalFloat`, `get/setGlobalInt`, `broadcastGlobalEvent`): a request queue run on the VM thread.
- C++ → JS: `emitEventIfBrowserIsVisible`, JS → C++: `window.__JUCE__.backend.emitEvent`.
- Chugins load from the same folders as the command-line `chuck`.

## Known limitations

- The VM's sample rate is set when it starts. If the device changes, stop/start the VM.
- `confirm()`/`alert()` do not work in JUCE's WebView (mac): the UI has its own dialog.
- Replace is "remove + add" (new shred id), not miniAudicle's CK_MSG_REPLACE. It stops the tab's shred
  (and what it sporked) only if it still belongs to the same file: ChucK reuses ids from 1
  when no shred is left, so an old id may now belong to another script. In that case Replace becomes Add.
- Not there yet: spectrum (FFT), MIDI/HID settings, VST plugins, controls for `global string` and arrays.

## Credits

- [ChucK](https://chuck.stanford.edu) by the ChucK team (Stanford CCRMA / Princeton). ChucK Studio embeds ChucK 1.5.5.9.
- ChucK Studio is an independent project, not an official ChucK app.
- [JUCE](https://juce.com) for audio and windows, [Monaco](https://microsoft.github.io/monaco-editor/) for the editor.
- Built by Thanasis Epitideios with Claude (Anthropic) in Claude Code: the code was written by Claude,
  while the design, decisions and testing were done together.
- Logo by Thanasis Epitideios.
