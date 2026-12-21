# Third-party software

Chudio itself is under the [GNU Affero General Public License, version 3](LICENSE). It uses the projects below,
each under its own license. Their source is not copied into this repository: ChucK and JUCE are git submodules in
`deps/`, and `scripts/setup` downloads Monaco and the WebView2 SDK. The full license texts are in the linked files.

## ChucK 1.5.5.9

Copyright (c) 2003 Ge Wang and Perry R. Cook. Built into Chudio.
Under the [MIT License](https://github.com/ccrma/chuck/blob/chuck-1.5.5.9/LICENSE.MIT) or the
[GNU GPL](https://github.com/ccrma/chuck/blob/chuck-1.5.5.9/LICENSE.GPL), version 2 or later. The headers of a few
of its source files name only the GPL, version 2 or later. Parts of it come from other projects:

| Part | Author | License |
|---|---|---|
| liblo (OSC), `src/core/lo` | Steve Harris et al. | LGPL-2.1-or-later |
| RtMidi | Gary P. Scavone | MIT-style, see `src/core/rtmidi.cpp` |
| Synthesis ToolKit (STK) | Perry R. Cook and Gary P. Scavone | see `src/core/ugen_stk.cpp` |
| libsndfile, with GSM 06.10 | Erik de Castro Lopo; Jutta Degener and Carsten Bormann | LGPL-2.1-or-later, see `src/core/util_sndfile.c` |
| FFT from the CARL music distribution | CARL | see `src/core/util_xforms.c` |

## JUCE 9.0.6

Copyright (c) Raw Material Software Limited. Built into Chudio.
JUCE is under the AGPLv3 or a commercial license ([details](https://github.com/juce-framework/JUCE/blob/9.0.6/LICENSE.md));
Chudio uses it under the **AGPLv3**. The modules Chudio uses contain:

| Library | License |
|---|---|
| zlib | Zlib |
| HarfBuzz | MIT (old style) |
| SheenBidi | Apache-2.0 |
| LunaSVG, PlutoVG | MIT |
| libpng | libpng-2.0 |
| jpeglib (Independent JPEG Group) | IJG |
| libwebp | BSD-3-Clause |
| FLAC, Ogg, Vorbis, Opus, opusfile, libopusenc | BSD-3-Clause |

This software is based in part on the work of the Independent JPEG Group.
JUCE's full list, with versions: [JUCE.spdx.json](https://github.com/juce-framework/JUCE/blob/9.0.6/JUCE.spdx.json).

## Monaco Editor 0.52.2

Copyright (c) 2016 - present Microsoft Corporation. Shipped with Chudio, under the
[MIT License](https://github.com/microsoft/monaco-editor/blob/v0.52.2/LICENSE.txt). Its own third-party parts:
[ThirdPartyNotices.txt](https://github.com/microsoft/monaco-editor/blob/v0.52.2/ThirdPartyNotices.txt).

## Microsoft WebView2 SDK 1.0.3485.44 (Windows only)

Copyright (C) Microsoft Corporation. Its loader is built into Chudio on Windows, under the BSD-3-Clause license in the
[NuGet package](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3485.44/License).

## Not included

ChuGL and other chugins are installed separately and have their own licenses.
