#!/usr/bin/env bash
# Builds Chudio for sharing: Apple Silicon and Intel in one app, with the licenses inside, signed
# without an Apple account (ad hoc), as build/dist/Chudio-<version>-mac.zip.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$ROOT/.venv/bin:$PATH"
[ -f "$ROOT/deps/JUCE/CMakeLists.txt" ] && [ -f "$ROOT/web/vendor/monaco/vs/loader.js" ] || "$ROOT/scripts/setup.sh"
BUILD="$ROOT/build/mac-release"
DIST="$ROOT/build/dist"
VERSION="$(sed -n 's/^project(chudio VERSION \([0-9.]*\).*/\1/p' "$ROOT/CMakeLists.txt")"

cmake -S "$ROOT" -B "$BUILD" -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64" >/dev/null
cmake --build "$BUILD" --target Chudio chudio_web

# A copy, so the build folder stays as cmake made it
APP="$DIST/Chudio.app"
mkdir -p "$DIST"
rm -rf "$APP"
ditto "$BUILD/Chudio_artefacts/Release/Chudio.app" "$APP"
mkdir -p "$APP/Contents/Resources/licenses"
cp "$ROOT/LICENSE" "$ROOT/THIRD-PARTY.md" "$APP/Contents/Resources/licenses/"
cp "$ROOT/deps/chuck/LICENSE.MIT" "$APP/Contents/Resources/licenses/ChucK-LICENSE.MIT"
cp "$ROOT/deps/chuck/LICENSE.GPL" "$APP/Contents/Resources/licenses/ChucK-LICENSE.GPL"
xattr -cr "$APP"

# Last, after every file is in place: any later change breaks the signature
codesign --force --sign - "$APP"
codesign --verify --strict "$APP"

ZIP="$DIST/Chudio-$VERSION-mac.zip"
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
echo "$ZIP"
