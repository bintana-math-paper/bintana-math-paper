#!/usr/bin/env bash
# An example opens read-only; its Edit button makes an untitled copy, and
# the shipped file is never written.  The window title is the assertion.
#
#   ./tests/example.sh
set -euo pipefail

if [[ ${BINTANA_EXAMPLE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_EXAMPLE_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "example.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "example: skipped (xdotool not installed)"
    exit 0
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

PAPER=$ROOT/examples/plane.mpaper
if [[ ! -f $PAPER ]]; then
    echo "example: no $PAPER" >&2
    exit 2
fi
BEFORE=$(md5sum "$PAPER" | cut -d' ' -f1)

TMP=$(mktemp -d)
PID=""
cleanup() {
    if [[ -n $PID ]]; then
        kill "$PID" 2>/dev/null || true
        wait "$PID" 2>/dev/null || true
    fi
    rm -rf "$TMP"
}
trap cleanup EXIT

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 6

WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "example: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
title() { xdotool getwindowname "$WID"; }

TITLE=$(title)
if [[ $TITLE != *"(read-only)"* ]]; then
    echo "example: the title does not say read-only: $TITLE" >&2
    exit 1
fi

# A double click and typing must not mark the example as modified.
xdotool mousemove 600 300 click --repeat 2 --delay 120 1; sleep 1.0
xdotool type "zzz"; sleep 0.5
xdotool key Escape; sleep 0.8
TITLE=$(title)
if [[ $TITLE != *"(read-only)"* || $TITLE == *"•"* ]]; then
    echo "example: typing changed the read-only paper: $TITLE" >&2
    exit 1
fi

# The Edit button (after Save) makes an untitled, editable copy.
xdotool mousemove 166 48 click 1; sleep 1.5
TITLE=$(title)
if [[ $TITLE == *"(read-only)"* ]]; then
    echo "example: Edit did not leave the read-only mode: $TITLE" >&2
    exit 1
fi
if [[ $TITLE != *"•"* ]]; then
    echo "example: the copy is not marked as modified: $TITLE" >&2
    exit 1
fi

AFTER=$(md5sum "$PAPER" | cut -d' ' -f1)
if [[ $BEFORE != "$AFTER" ]]; then
    echo "example: the shipped example was written" >&2
    exit 1
fi
echo "example: ok"
