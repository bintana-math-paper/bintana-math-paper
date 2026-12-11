#!/usr/bin/env bash
# Exercises the Chapter 4 Math Styles: open Format > Equation on a name,
# make a user style, rename it, and check that the saved document keeps the
# style and the name that wears it.
#
#   ./tests/equation.sh
set -euo pipefail

if [[ ${BINTANA_EQUATION_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_EQUATION_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "equation.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "equation: skipped (xdotool not installed)"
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

cat > "$TMP/equation.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Equation test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "math", "source": "x + 2 = 5",
      "page": 1, "x": 120, "y": 120, "width": 380, "height": 42 },
    { "type": "math", "source": "a := x^2 + 1",
      "page": 1, "x": 120, "y": 180, "width": 380, "height": 42 }
  ]
}
JSON

"$GUI" "$ROOT" "$TMP/equation.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "equation: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Edit the first region and put the caret on the name x.
xdotool mousemove 533 328 click --repeat 2 --delay 120 1; sleep 0.9
xdotool key Home; sleep 0.3
xdotool key Right; sleep 0.3

# Format > Equation format...
xdotool mousemove 210 12 click 1; sleep 0.5
xdotool mousemove 288 151 click 1; sleep 1.2

# New style, then rename it to Vectors.
xdotool mousemove 362 28 click 1; sleep 0.7
xdotool key ctrl+a; sleep 0.2
xdotool type --delay 90 'Vectors'; sleep 0.5
xdotool key Return; sleep 0.5
xdotool mousemove 475 448 click 1; sleep 0.8

# The toolbar's Save button.
xdotool mousemove 87 47 click 1; sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/equation.mpaper"; then
        echo "equation: missing $2" >&2
        fail=1
    fi
}
check '"Vectors"' "the user style"
check '"x": "Vectors"' "the name wearing the style"
check '"mathStyles"' "the saved style table"

if [[ $fail -ne 0 ]]; then
    cat "$TMP/equation.mpaper" >&2
    exit 1
fi
echo "equation: ok"
