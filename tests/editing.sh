#!/usr/bin/env bash
# Exercises the Chapter 4 editing rules: Space selects a term (so + applies
# to the power, not to the exponent), a minus at the left of a value is
# negation, Space on a lone variable turns the region into text, and Ctrl+.
# ends a formula in `→` (or turns its `=` into one).
#
#   ./tests/editing.sh
set -euo pipefail

if [[ ${BINTANA_EDITING_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_EDITING_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "editing.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "editing: skipped (xdotool not installed)"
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

cat > "$TMP/editing.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Editing test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$TMP/editing.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "editing: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

place() {
    xdotool mousemove "$1" "$2" click 1
    sleep 0.4
    xdotool mousemove "$1" "$2" click 1
    sleep 0.5
}

# a^x [Space] + y =  -> the plus takes the whole power
place 700 288
xdotool key a; sleep 0.6
xdotool type --delay 70 '^x'; sleep 0.5
xdotool key space; sleep 0.3
xdotool type --delay 70 '+y='; sleep 0.6
xdotool key Return; sleep 0.7

# t:-5  -> the minus at the left is negation
place 700 418
xdotool key t; sleep 0.6
xdotool type --delay 70 ':-5'; sleep 0.6
xdotool key Return; sleep 0.7

# x [Space] turns the math region into text; then type yz
place 700 548
xdotool key x; sleep 0.6
xdotool key space; sleep 0.8
xdotool type --delay 70 'yz'; sleep 0.6
xdotool key Escape; sleep 0.7

# 1+2, move left, Backspace selects the operator, * replaces it
place 900 488
xdotool type --delay 70 '1+2'; sleep 0.6
xdotool key Left; sleep 0.2
xdotool key BackSpace; sleep 0.3
xdotool key asterisk; sleep 0.5
xdotool key Escape; sleep 0.5

# a+b [Space] ' -> parentheses around the whole sum
place 900 608
xdotool type --delay 70 'a+b'; sleep 0.5
xdotool key space; sleep 0.3
xdotool key apostrophe; sleep 0.5
xdotool key Escape; sleep 0.5

# x [Backslash] -> sqrt(x)
place 900 688
xdotool key x; sleep 0.5
xdotool key backslash; sleep 0.5
xdotool key Escape; sleep 0.5

# In prose: f [Ctrl+G] -> phi
place 600 548
xdotool key quotedbl; sleep 0.7
xdotool key f; sleep 0.4
xdotool key ctrl+g; sleep 0.5
xdotool key Escape; sleep 0.5

# f [Ctrl+G] + [Ctrl+Shift+P] -> phi + pi
place 600 688
xdotool key f; sleep 0.5
xdotool key ctrl+g; sleep 0.5
xdotool key plus; sleep 0.4
xdotool key ctrl+shift+p; sleep 0.5
xdotool key Escape; sleep 0.5

# v*2 [Space] s = -> the name multiplies what Space selected
place 1100 288
xdotool type --delay 70 'v*2'; sleep 0.5
xdotool key space; sleep 0.3
xdotool type --delay 70 's='; sleep 0.6
xdotool key Escape; sleep 0.5

# x^2 [Ctrl+.] -> worked out symbolically; y= [Ctrl+.] -> the sign changes
place 1100 448
xdotool type --delay 70 'x^2'; sleep 0.5
xdotool key ctrl+period; sleep 0.6
xdotool key Escape; sleep 0.5
place 1100 528
xdotool type --delay 70 'y='; sleep 0.5
xdotool key ctrl+period; sleep 0.6
xdotool key Escape; sleep 0.5

xdotool key --window "$WID" --clearmodifiers ctrl+s
sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/editing.mpaper"; then
        echo "editing: missing $2" >&2
        fail=1
    fi
}
check '"source": "a \^ x + y ="' "the power selected before +"
check '"source": "t := -5"' "the unary minus"
check '"type": "text"' "the math-to-text conversion"
check '"source": "x yz"' "the text typed after the conversion"
check '"source": "1 \* 2"' "the operator replaced from the caret"
check '"source": "(a + b)"' "the single quote around the sum"
check '"source": "sqrt(x)"' "the backslash square root"
check '"source": "φ + π"' "the Greek shortcut and pi"
check '"source": "φ"' "the Greek shortcut in prose"
check '"source": "v \* 2 s ="' "the name after a Space selection"
check '"source": "x \^ 2 →"' "Ctrl+. working a formula out"
check '"source": "y →"' "Ctrl+. turning = into →"

if [[ $fail -ne 0 ]]; then
    cat "$TMP/editing.mpaper" >&2
    exit 1
fi
echo "editing: ok"
