#!/usr/bin/env bash
# Downloads the dependencies (deps): cmake/ninja in a venv, ChucK source, JUCE, Monaco editor.
# Idempotent: anything already there is skipped.
#
# For a quick setup from local copies (e.g. another project's deps):
#   LOCAL_DEPS=/path/to/chuck_vst_loader/deps scripts/setup.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHUCK_TAG="${CHUCK_TAG:-chuck-1.5.5.9}"
JUCE_TAG="${JUCE_TAG:-9.0.6}"
MONACO_VERSION="${MONACO_VERSION:-0.52.2}"
mkdir -p "$ROOT/deps"

if [ ! -x "$ROOT/.venv/bin/cmake" ]; then
  python3 -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/pip" install -q cmake ninja
fi

clone() { # url tag dir name
  if [ -d "$3/.git" ]; then return; fi
  local src="$1"
  if [ -n "${LOCAL_DEPS:-}" ] && [ -d "$LOCAL_DEPS/$4/.git" ]; then src="file://$LOCAL_DEPS/$4"; fi
  echo "clone $4 ($2) from $src"
  git -c advice.detachedHead=false clone -q --depth 1 --branch "$2" "$src" "$3"
}
clone https://github.com/ccrma/chuck.git "$CHUCK_TAG" "$ROOT/deps/chuck" chuck
clone https://github.com/juce-framework/JUCE.git "$JUCE_TAG" "$ROOT/deps/JUCE" JUCE

# Monaco editor (VS Code's editor): only the min/vs folder, no npm
MONACO_DIR="$ROOT/web/vendor/monaco"
if [ ! -f "$MONACO_DIR/vs/loader.js" ]; then
  echo "downloading monaco-editor $MONACO_VERSION"
  tmp="$(mktemp -d)"
  curl -sSfL "https://registry.npmjs.org/monaco-editor/-/monaco-editor-$MONACO_VERSION.tgz" -o "$tmp/monaco.tgz"
  tar -xzf "$tmp/monaco.tgz" -C "$tmp" package/min/vs package/LICENSE
  mkdir -p "$MONACO_DIR"
  rm -rf "$MONACO_DIR/vs"
  mv "$tmp/package/min/vs" "$MONACO_DIR/vs"
  mv "$tmp/package/LICENSE" "$MONACO_DIR/LICENSE"
  rm -rf "$tmp"
fi
echo "setup ok"
