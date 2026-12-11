#!/usr/bin/env bash
# With no paper named, the window opens on the welcome page: nothing is
# loaded, the commands that need a paper are greyed, and New, Open, the
# recents and the example are the ways in.  `--check-welcome` asserts that in
# the window and exits 0 or 1.
#
#   ./tests/welcome.sh
set -euo pipefail

if [[ ${BINTANA_WELCOME_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_WELCOME_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "welcome.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi

if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
    if [[ -d $(dirname "$ROOT")/bintana-qalculate/build/lib ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-qalculate/build/lib"
    fi
    if [[ -d $(dirname "$ROOT")/bintana-giac-flow/build/lib/giacflow ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-giac-flow/build/lib"
    elif [[ -d $(dirname "$ROOT")/bintana-giac-flow/lib/giacflow ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-giac-flow/lib"
    fi
fi

# A private HOME keeps the person's recent list and recovery copies out of
# the check: `--check-welcome` replaces the list itself.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

LOG=$TMP/welcome.log
STATUS=0
timeout 60 "$GUI" "$ROOT" --check-welcome > "$LOG" 2>&1 || STATUS=$?

if [[ $STATUS -ne 0 ]] || grep -q "FAILED" "$LOG"; then
    echo "welcome: FAILED (app exit $STATUS)" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

if ! grep -q "no paper is loaded: null ok" "$LOG"; then
    echo "welcome: the empty start was not checked" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

echo "welcome: $(grep -c ' ok$' "$LOG") assertions ok"
