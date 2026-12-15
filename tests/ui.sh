#!/usr/bin/env bash
# The window's in-process integration tests: the real PaperForm is started by
# the test project in tests/ui and Driver.js drives its real widgets, menus and
# dialogs without screen coordinates.
#
#   ./tests/ui.sh
set -euo pipefail

if [[ ${BINTANA_UI_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_UI_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "ui.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
    if [[ -d $(dirname "$ROOT")/bintana-giac-flow/build/lib/giacflow ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-giac-flow/build/lib"
    elif [[ -d $(dirname "$ROOT")/bintana-giac-flow/lib/giacflow ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-giac-flow/lib"
    fi
fi

TMP=$(mktemp -d)
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
export XDG_CACHE_HOME="$TMP/cache"
export MATH_UI_SCRATCH="$TMP/scratch"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$MATH_UI_SCRATCH"

LOG=$TMP/ui.log
if ! timeout 120 "$GUI" "$ROOT/tests/ui" > "$LOG" 2>&1; then
    cat "$LOG" >&2
    exit 1
fi
grep -v '^MESA-EGL:\|^MESA: info:\|^Note: \|^[0-9]\+ passed, ' "$LOG" || true
if grep -q '^FAIL ' "$LOG"; then
    exit 1
fi
summary=$(grep -E '^[0-9]+ passed, [0-9]+ failed' "$LOG" | tail -n 1)
echo "ui: ${summary:-no summary}"
