#!/usr/bin/env bash
# Selects "1 + 2" in the first math region, copies it, pastes it over the "0"
# in the second region and saves.  Runs on a private Xvfb display.
set -euo pipefail

if [[ ${BINTANA_CLIPBOARD_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 LANGUAGE=C BINTANA_CLIPBOARD_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "clipboard.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "clipboard: skipped (xdotool not installed)"
    exit 0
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
PID=""
cleanup() {
    if [[ -n $PID ]]; then
        kill "$PID" 2>/dev/null || true
        wait "$PID" 2>/dev/null || true
    fi
    rm -rf "$TMP"
}
trap cleanup EXIT

cp "$ROOT/tests/clipboard.mpaper" "$TMP/clip.mpaper"
"$GUI" "$ROOT" "$TMP/clip.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 4

WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "clipboard: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# First region: open it on the sheet, put the caret on the "1" in
# "a := 1 + 2", extend to the "2", copy. **The caret is placed with keys,
# not with a click**: Home is the formula's first place, the "1", and Right
# the end of it. A click at x=429 put it there on this machine and elsewhere
# on Ubuntu 24.04's runner, whose fonts make the window and so the page's
# centre another width -- the runner copied "1" alone. The double-clicks that
# open a region land in a row the page's width wide, and held on both.
xdotool mousemove 419 268 click --repeat 2 --delay 120 1
sleep 0.9
xdotool key --clearmodifiers Home Right
sleep 0.4
xdotool key --clearmodifiers shift+Right
sleep 0.3
xdotool key --clearmodifiers ctrl+c
sleep 0.3

# Second region: open the "0" on the sheet, paste, then save.
xdotool mousemove 391 333 click --repeat 2 --delay 120 1
sleep 0.9
xdotool key --clearmodifiers ctrl+v
sleep 0.8
xdotool mousemove 87 47 click 1
sleep 1.5

if ! grep -q '"source": "a := 1 + 2"' "$TMP/clip.mpaper"; then
    echo "clipboard: the first region changed" >&2
    cat "$TMP/clip.mpaper" >&2
    exit 1
fi
count=$(grep -c '"source": "1 + 2"' "$TMP/clip.mpaper" || true)
if [[ $count -ne 1 ]]; then
    echo "clipboard: expected the pasted region, got $count" >&2
    cat "$TMP/clip.mpaper" >&2
    exit 1
fi
echo "clipboard: ok"
