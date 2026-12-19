#!/usr/bin/env bash
# cmake build. Without arguments, builds the app and engine_test.
#   scripts/build.sh engine_test     the test only
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$ROOT/.venv/bin:$PATH"
[ -f "$ROOT/deps/JUCE/CMakeLists.txt" ] && [ -d "$ROOT/deps/chuck/src/core" ] || "$ROOT/scripts/setup.sh"
cmake -S "$ROOT" -B "$ROOT/build" -G Ninja -DCMAKE_BUILD_TYPE=Release ${CMAKE_ARGS:--DBUILD_APP=ON} >/dev/null
if [ $# -eq 0 ]; then set -- Chudio chudio_web engine_test; fi
cmake --build "$ROOT/build" --target "$@"
