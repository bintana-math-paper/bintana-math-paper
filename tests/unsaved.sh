#!/usr/bin/env bash
# The unsaved-changes question can Save, Discard or Cancel.
#
# A paragraph typed in place, then Close paper: the question appears; Escape
# keeps the paper and its file as they were, and Save writes the change and
# returns to the welcome page, with nothing open.
#
#   ./tests/unsaved.sh
set -euo pipefail

if [[ ${BINTANA_UNSAVED_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_UNSAVED_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "unsaved.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "unsaved: skipped (xdotool not installed)"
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

PAPER=$TMP/unsaved.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Unsaved test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "unsaved: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# A paragraph typed where it prints, so the paper has unsaved changes.
xdotool mousemove 700 308 click 1; sleep 0.4
xdotool mousemove 700 308 click 1; sleep 0.5
xdotool type --delay 80 '"cambio'; sleep 0.5
xdotool key Escape; sleep 1.0

xdotool key ctrl+w; sleep 1.2
if ! xdotool search --name "Unsaved changes" >/dev/null 2>&1; then
    echo "unsaved: closing a changed paper did not ask" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Cancel: the dialog goes, the paper stays, the file is untouched.
xdotool key Escape; sleep 0.8
if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "unsaved: Cancel closed the paper" >&2
    exit 1
fi
if grep -q 'cambio' "$PAPER"; then
    echo "unsaved: Cancel wrote the paper" >&2
    exit 1
fi

# Save: the focus starts on Save, so Return presses it.  The paper is written
# and File > Close paper returns to the welcome page.
xdotool mousemove 700 308 click 1; sleep 0.3
xdotool key ctrl+w; sleep 1.2
xdotool key Return; sleep 2.5
if ! grep -q 'cambio' "$PAPER"; then
    echo "unsaved: Save did not write the change" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "unsaved: the window is gone after Save" >&2
    exit 1
fi
name=$(xdotool getwindowname "$WID")
case "$name" in
    "Math Papper") ;;
    *)
        echo "unsaved: Save did not return to the welcome page (title '$name')" >&2
        exit 1
        ;;
esac

echo "unsaved: ok"
