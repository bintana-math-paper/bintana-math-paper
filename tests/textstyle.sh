#!/usr/bin/env bash
# Opens Format > Text styles, makes a style derived from Body, renames it,
# applies the dialog, saves, and checks the document.
#
#   ./tests/textstyle.sh
set -euo pipefail

if [[ ${BINTANA_TEXTSTYLE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_TEXTSTYLE_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "textstyle.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "textstyle: skipped (xdotool not installed)"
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

cat > "$TMP/textstyle.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Text style test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$TMP/textstyle.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "textstyle: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Format > Text styles...
xdotool mousemove 210 12 click 1; sleep 0.5
xdotool mousemove 238 181 click 1; sleep 1.0

# New style, then rename it to Code.
xdotool mousemove 354 29 click 1; sleep 0.6
xdotool key ctrl+a; sleep 0.2
xdotool type --delay 80 'Code'; sleep 0.4
xdotool key Return; sleep 0.4
# OK.
xdotool mousemove 493 426 click 1; sleep 1.2

# The toolbar's Save button.
xdotool mousemove 87 47 click 1; sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/textstyle.mpaper"; then
        echo "textstyle: missing $2" >&2
        fail=1
    fi
}
check '"Code"' "the made style"
check '"base": "body"' "its derivation"

if [[ $fail -ne 0 ]]; then
    cat "$TMP/textstyle.mpaper" >&2
    exit 1
fi
echo "textstyle: ok"
