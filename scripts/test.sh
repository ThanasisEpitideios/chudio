#!/usr/bin/env bash
# Tests of the engine (ChucK VM, globals, ChuGL keeper) without an audio device, and of the examples;
# then the tests of web/mapping.js (with node, or macOS's own JavaScriptCore).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$ROOT/scripts/build.sh" engine_test >/dev/null
"$ROOT/build/engine_test" "$ROOT/examples"
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
if command -v node >/dev/null; then OUT="$(node "$ROOT/tests/mapping_test.js" "$ROOT/web/mapping.js")"
elif [ -x "$JSC" ]; then OUT="$("$JSC" "$ROOT/tests/mapping_test.js" -- "$ROOT/web/mapping.js")"
else echo "mapping_test: skipped (no node)"; exit 0; fi
echo "$OUT"
echo "$OUT" | grep -q '^failures: 0$'
