#!/usr/bin/env bash
# The sidebar divider moves, and the sheet's own width is only the minimum
# the Scroller is handed: a minimum as wide as the view froze the split.
# `--check-split` opens a paper and asserts what each half is given.
#
#   ./tests/split.sh
set -euo pipefail

if [[ ${BINTANA_SPLIT_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_SPLIT_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}
PAPER=$ROOT/examples/plane.mpaper

if [[ ! -x $GUI ]]; then
    echo "split.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if [[ ! -f $PAPER ]]; then
    echo "split.sh: no $PAPER" >&2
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

# A private HOME keeps the person's sidebar width and recent list out.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

LOG=$TMP/split.log
STATUS=0
timeout 60 "$GUI" "$ROOT" "$PAPER" --check-split > "$LOG" 2>&1 || STATUS=$?

if [[ $STATUS -ne 0 ]] || grep -q "FAILED" "$LOG"; then
    echo "split: FAILED (app exit $STATUS)" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

if ! grep -q "split and it can go narrower: 220 ok" "$LOG"; then
    echo "split: the narrow sidebar was not checked" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

echo "split: $(grep -c ' ok$' "$LOG") assertions ok"
