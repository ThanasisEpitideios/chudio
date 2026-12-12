#!/usr/bin/env bash
# Opens the app. With --dev it loads the web/ files from the project folder
# (HTML/CSS/JS changes without a rebuild; just reopen the app).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="$ROOT/build/ChucKStudio_artefacts/Release/ChucK Studio.app"
[ -d "$APP" ] || "$ROOT/scripts/build.sh"
if [ "${1:-}" = "--dev" ]; then
  CHUCK_STUDIO_WEB="$ROOT/web" CHUCK_STUDIO_DEBUG=1 exec "$APP/Contents/MacOS/ChucK Studio"
fi
open "$APP"
