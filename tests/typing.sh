#!/usr/bin/env bash
# Types the Chapter 2 flow on a blank sheet, with no menu: a crosshair, a
# formula, Enter to the next line, a definition with :, Space before *, a
# function call and an evaluation.  The saved document is the assertion.
#
#   ./tests/typing.sh
set -euo pipefail

if [[ ${BINTANA_TYPING_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 LANGUAGE=C BINTANA_TYPING_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "typing.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "typing: skipped (xdotool not installed)"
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

cat > "$TMP/typing.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Typing test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$TMP/typing.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "typing: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# The first click focuses the window on this X server; the second puts the
# crosshair on the blank sheet.
xdotool mousemove 700 288 click 1
sleep 0.4
xdotool mousemove 700 288 click 1
sleep 0.5

type() { xdotool type --delay 70 "$1"; sleep 0.5; }
enter() { xdotool key Return; sleep 0.7; }

# 15-8/104.5=
xdotool key 1; sleep 0.7
type '5-8/104.5='; enter

# t:10
xdotool key t; sleep 0.7
type ':10'; enter

# acc:-9.8
xdotool key a; sleep 0.7
type 'cc:-9.8'; enter

# acc/2 [Space] * t^2 =
xdotool key a; sleep 0.7
type 'cc/2'; xdotool key space; sleep 0.2
type '*t^2='; enter

# d(t):1600+acc/2 [Space] *t^2
xdotool key d; sleep 0.7
type '(t):1600+acc/2'; xdotool key space; sleep 0.2
type '*t^2'; enter

# d(3.5)=
xdotool key d; sleep 0.7
type '(3.5)='; enter

# w:3 m/s and q:2kg -- a letter after a number is its unit, not its
# replacement, with or without the space
xdotool key w; sleep 0.7
type ':3 m/s'; enter
xdotool key q; sleep 0.7
type ':2kg'; enter

# k:2e5 and n:3e-2 m -- scientific notation, as the linear source reads it
xdotool key k; sleep 0.7
type ':2e5'; enter
xdotool key n; sleep 0.7
type ':3e-2 m'; enter

# v.0:3 -- a period in a name is a literal subscript (v_0)
xdotool key v; sleep 0.7
type '.0:3'; enter

# 2 kg= in a new region: a lone number and a space waits for its unit
xdotool key 2; sleep 0.7
type ' kg='; enter

# a dead-key accent reaches the 2D formula as one character: start a
# formula with a digit so the 2D editor has the focus, erase it, then type
xdotool key 1; sleep 0.7
xdotool key BackSpace; sleep 0.3
xdotool key dead_acute; sleep 0.1
xdotool type --delay 80 'e'; sleep 0.5
enter

xdotool key --window "$WID" --clearmodifiers ctrl+s
sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/typing.mpaper"; then
        echo "typing: missing $2" >&2
        fail=1
    fi
}
check '"source": "15 - 8 / 104.5 ="' "the evaluation"
check '"source": "t := 10"' "the first definition"
check '"source": "acc :=' "the second definition"
check '9.8' "the value of acc"
check '"source": "acc / 2 \* t \^ 2 ="' "the product after Space"
check '"source": "d(t) := 1600 + acc / 2 \* t \^ 2"' "the function definition"
check '"source": "d(3.5) ="' "the function evaluation"
check '"source": "w := 3 m / s"' "the number before its unit"
check '"source": "q := 2 kg"' "the unit typed with no space"
check '"source": "2 kg ="' "a lone number, a space and its unit"
check '"source": "k := 2e5"' "scientific notation"
check '"source": "v_0 := 3"' "a literal subscript typed with a period"
check '"source": "n := 3e-2 m"' "a negative exponent before a unit"
check '"source": "é"' "a dead-key accent in a 2D formula"

if [[ $fail -ne 0 ]]; then
    cat "$TMP/typing.mpaper" >&2
    exit 1
fi
echo "typing: ok"
