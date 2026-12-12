#!/usr/bin/env bash
# Tests of the engine (ChucK VM, globals, ChuGL keeper) without an audio device, and of the examples.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$ROOT/scripts/build.sh" engine_test >/dev/null
"$ROOT/build/engine_test" "$ROOT/examples"
