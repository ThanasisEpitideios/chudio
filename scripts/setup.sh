#!/usr/bin/env bash
# Downloads the dependencies: cmake/ninja in a venv, the git submodules deps/chuck and deps/JUCE,
# and the Monaco editor.
# Idempotent: anything already there is skipped.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MONACO_VERSION="${MONACO_VERSION:-0.52.2}"

if [ ! -x "$ROOT/.venv/bin/cmake" ]; then
  python3 -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/pip" install -q cmake ninja
fi

if ! git -C "$ROOT" rev-parse --git-dir >/dev/null 2>&1; then
  echo "setup: not a git clone (the GitHub ZIP does not contain the submodules): use git clone" >&2
  exit 1
fi
# The pinned commits are recorded in the repo
git -C "$ROOT" submodule update --init --depth 1 --jobs 2 deps/chuck deps/JUCE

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
