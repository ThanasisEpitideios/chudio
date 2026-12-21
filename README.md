<p align="center"><img src="assets/logo-readme.png" alt="Chudio" width="240"></p>

# Chudio

> **Beta.** Chudio is early, in-progress software. It works for everyday use on macOS,
> but expect bugs and changes. On Windows it builds, passes the engine tests and opens
> (Windows 11 x64); audio devices, ChuGL and pop-out windows there are still being checked.
> Bug reports and ideas are welcome in [Issues](https://github.com/ThanasisEpitideios/chudio/issues).
> Current version: 0.4.0, see the [changelog](CHANGELOG.md).

A modern environment for [ChucK](https://chuck.stanford.edu), as a desktop app for macOS and Windows.
An independent project, not affiliated with the ChucK team.
*Chudio* = ChucK + studio + audio.
Free and open source, under the [AGPLv3](#license).

**[Watch the demo](https://youtu.be/iqfWStRDOgM)** (7 minutes):

<a href="https://youtu.be/iqfWStRDOgM"><img src="https://img.youtube.com/vi/iqfWStRDOgM/maxresdefault.jpg" alt="Chudio demo video" width="640"></a>

- **Monaco** editor (the one in VS Code), with ChucK syntax colors, autocomplete and inline error markers.
- **Class-aware autocomplete and hover**: type `Math.`, `Std.` or `s.` (for `SinOsc s`) to list what is there;
  hover a class or a variable for its description and all its methods, hover `s.freq` for that method.
  The list comes from the running VM, so it includes your chugins and the public classes of your scripts.
- **ChuGin folders** (Shreds ▸ ChuGin Folders...): extra folders whose chugins load automatically, as in miniAudicle.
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

## Download (macOS)

1. Get `Chudio-<version>-mac.zip` from [Releases](https://github.com/ThanasisEpitideios/chudio/releases/latest),
   open it and move Chudio to Applications. One app for Apple Silicon and Intel, for macOS 11 or later
   (tested on macOS 27).
2. The first time, macOS blocks it, because the beta is not notarized by Apple. Try to open it once, then go to
   **System Settings ▸ Privacy & Security**, press **Open Anyway** and confirm.

ChucK itself is inside the app. ChuGL and other chugins come with the [ChucK installer](https://chuck.stanford.edu/release/).
On Windows, build it from the source ([below](#windows)).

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
| `global int name[8]` | a row of number boxes (on/off pads if all values are 0/1) | steps (vertical bars, like a step sequencer), on/off pads, text (`62 65 69 72` + Enter) |
| `global float name[8]` | steps | number boxes, text |

Float controls glide to a new value (20 ms, like Pd's `line~`), so dragging a slider does not click.
Change it in ⚙ or in the comment: `// knob 0..1 smooth 50` (`smooth 0`: at once).
Read the control often in the code (e.g. `1::ms => now`) to hear the glide smoothly.

- **Scaling in the code (WebChucK style)**: in WebChucK a slider is always 0..1 and the code
  scales it, e.g. `(v * 900) + 100 => s.freq;` or `s.freq((v * 900) + 100);`. Chudio reads such expressions and shows the
  result and its target (`v → freq  550`), while the control still sends 0..1 to `v`, so the code
  behaves the same everywhere. Numbers, `+ - * / %` and `Std.mtof`, `Std.dbtorms`, `Math.pow`
  and similar functions are understood, and so are variables with one constant value
  (`1000 => float r; v + r => s.phase;`). Other globals are read live: for `v * r * p => s.phase;`
  the result follows the current value of `p`. Durations work too: `(1 + p * 100)::samp => now;`
  shows `p → now  51 samp` (one unit per expression). A variable that changes (assigned again, `+=>`,
  `++`) is not constant, and such an expression is left alone. In the
  `number` form you type the result (550) and Chudio finds `v`. ⚙ shows the expressions and can
  turn this off.
- **Form and range** (min/max) are changed from each control's ⚙, which can also hide or restore it. Settings are stored per global name.
- **Optional comment** on the declaration line: a form (`knob`, `vslider`, `hslider`, `toggle`, `button`, `number`; for arrays `boxes`, `steps`, `pads`, `text` and `group <name>`; `playhead <group>` on an int) and a range `min..max`, e.g. `// vslider 0..1`. It is only a comment, so the code stays portable. Changes made from ⚙ take precedence.
- **Arrays** change while the code plays: no Replace, and the pattern does not start over
  (see `examples/step-sequencer.ck`). On steps, drag across the bars to draw values.
  **+ / −** next to the name add an element (a copy of the last) or remove the last one; in the text form,
  typing more or fewer numbers gives the array that size (1 to 256 elements). The code should read
  `arr.size()` every time (e.g. `arr[step % arr.size()]`), not keep it in a variable: an index past
  the new end stops the shred with an out-of-bounds error.
- **Groups of arrays** share one size, like groups in a DAW: `// group a` on the declaration line, or
  group a / b / c / d (or none) in the array's ⚙, which takes precedence. A group is shown in one box;
  its − / + resize every array in it, and so does typing a new length in any of them. Arrays without
  a group are independent, even when they have the same size.
- **Playhead:** `global int pos;  // playhead a` (a group, or an array's name). The code writes the step it plays
  (`step % notes.size() => pos;`) and the panel highlights that element in every array of the group;
  `pos` itself is not shown as a control.
  Comment hints work here too: `boxes`, `steps`, `pads`, `text`, plus a range for steps.
- Without a hint, the range comes from the first value (e.g. 0.3 → 0..1, 1200 → 0..5000).
- If the code changes a global, the control follows (read 15 times a second).
- The **VM is off** when the app starts: press VM in the top bar (Add while it is off says so).
- The **audio device** chosen in Audio Settings is remembered. If it is missing at launch (e.g. unplugged), the app
  does not fall back to the computer's speakers: Audio Settings opens so you can choose one.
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
  - **fullscreen from the script** (`GWindow.fullscreen()`): **Esc** or a click on Chudio turns it into a normal window (the script keeps running); Esc in a normal window hides it; Stop all, or Remove of the last ChuGL script, returns it to normal size;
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
git clone https://github.com/ThanasisEpitideios/chudio.git
cd chudio
```

ChucK and JUCE are git submodules in `deps/`, pinned to exact versions. `setup` (below) fetches them, so
`--recurse-submodules` is not necessary. GitHub's "Download ZIP" does not contain them: use `git clone`.

| submodule | version | used for |
|---|---|---|
| [chuck](https://github.com/ccrma/chuck) | chuck-1.5.5.9 | the ChucK VM inside the app |
| [JUCE](https://github.com/juce-framework/JUCE) | 9.0.6 | audio, windows, WebView |

### macOS

```bash
scripts/setup.sh      # cmake/ninja in .venv, ChucK 1.5.5.9, JUCE 9.0.6, Monaco 0.52.2
scripts/build.sh      # → build/Chudio_artefacts/Release/Chudio.app
scripts/test.sh       # engine tests without an audio device: ends with "failures: 0"
scripts/run.sh        # opens the app (--dev: loads the project's web/ folder)
```

`scripts/package-mac.sh` makes the zip for Releases (Apple Silicon and Intel) in `build/dist`.

### Windows
Tested on Windows 11 x64 with Visual Studio 2022: setup, build and `test.ps1` (`failures: 0`) work, and the app opens.
Not checked yet: audio devices (WASAPI/ASIO), ChuGL, pop-out windows.


Requirements: Git, Python 3 and Visual Studio 2022 (or the Build Tools) with "Desktop development with C++".
In PowerShell, from the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1   # cmake in .venv, ChucK, JUCE, Monaco, WebView2 (NuGet)
powershell -ExecutionPolicy Bypass -File scripts\test.ps1    # engine tests, no audio device
powershell -ExecutionPolicy Bypass -File scripts\build.ps1   # -> build-win-x64\Chudio_artefacts\Release\Chudio.exe
powershell -ExecutionPolicy Bypass -File scripts\run.ps1     # opens the app (-Dev: loads the project's web\ folder)
```

- The WebView2 SDK is downloaded into `deps\webview2` and linked statically; the WebView2 runtime ships with Windows 10/11.
- x64 by default (`build.ps1 -Arch ARM64` for a native ARM64 build). Chugins such as ChuGL must match the app's architecture.
- `Chudio.exe` needs the `web\` and `examples\` folders next to it, and the Visual C++ runtime (`MSVCP140.dll`), present wherever Visual Studio or most other apps are installed.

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
- Replace keeps the shred id, as in miniAudicle. It replaces the tab's shred (and stops what it
  sporked) only if it still belongs to the same script: ChucK reuses ids from 1 when no shred is left,
  so an old id may now belong to another script. In that case Replace becomes Add.
- A `while (true)` that never advances time (no `=> now`, or `0::samp => now`) freezes the VM, as in
  miniAudicle and WebChucK; stopping the VM then freezes Chudio too.
- Not there yet: spectrum (FFT), MIDI/HID settings, VST plugins, controls for `global string` and associative arrays.

## License

Copyright (C) 2026 Thanasis Epitideios

Chudio is free software under the [GNU Affero General Public License, version 3](LICENSE) (AGPLv3), without
any warranty. You may use, change and share it; if you share it, changed or not, share its source code under
the same license. Your own ChucK scripts and the music you make with Chudio are yours.

It is built on other open source projects, which keep their own licenses:

| Project | Used for | License |
|---|---|---|
| [ChucK](https://github.com/ccrma/chuck) 1.5.5.9 | the language and its VM | MIT or GPL-2.0-or-later |
| [JUCE](https://github.com/juce-framework/JUCE) 9.0.6 | audio, windows | AGPLv3 (or commercial) |
| [Monaco](https://github.com/microsoft/monaco-editor) 0.52.2 | the editor | MIT |
| [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2) | the UI on Windows | BSD-3-Clause |

The libraries inside them are listed in [THIRD-PARTY.md](THIRD-PARTY.md).

## Credits

- [ChucK](https://chuck.stanford.edu) by the ChucK team (Stanford CCRMA / Princeton). Chudio embeds ChucK 1.5.5.9.
- Chudio is an independent project, not an official ChucK app.
- [JUCE](https://juce.com) for audio and windows, [Monaco](https://microsoft.github.io/monaco-editor/) for the editor.
- Built by Thanasis Epitideios with Claude (Anthropic) in Claude Code: the code was written by Claude,
  while the design, decisions and testing were done together.
- Logo made with Google Gemini as a variation on the original ChucK logo.
