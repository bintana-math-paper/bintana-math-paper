#!/usr/bin/env bash
# Builds mathglyph.so beside mathglyph.js, against a Bintana checkout or install.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")" && pwd)
APP=$(cd "$ROOT/../.." && pwd)
RUNTIME=${BINTANA:-$(dirname "$APP")/bintana}

if [[ -d $RUNTIME/build/pkgconfig ]]; then
    export PKG_CONFIG_PATH="$RUNTIME/build/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
fi

cc -shared -fPIC -O2 -Wall -Wextra \
    -o "$ROOT/mathglyph.so" "$ROOT/mathglyph.c" \
    $(pkg-config --cflags bintana) \
    $(pkg-config --cflags --libs harfbuzz fontconfig)
echo "$ROOT/mathglyph.so"
