#!/usr/bin/env bash
# Opens the app. With --dev it loads the web/ files from the project folder
# (HTML/CSS/JS changes without a rebuild; just reopen the app).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="$ROOT/build/Chudio_artefacts/Release/Chudio.app"
[ -d "$APP" ] || "$ROOT/scripts/build.sh"
if [ "${1:-}" = "--dev" ]; then
  CHUDIO_WEB="$ROOT/web" CHUDIO_DEBUG=1 exec "$APP/Contents/MacOS/Chudio"
fi
open "$APP"
