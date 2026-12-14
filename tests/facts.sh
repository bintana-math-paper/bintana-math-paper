#!/usr/bin/env bash
# A facts card's next moves go under the formula they describe: the
# Derivative, the Integral and the Plot land at its x, under it, and the
# derivative is one undo step.  Each move is tried on a fresh sheet, since
# revealing the new region scrolls the page; the saved document is the
# assertion.
#
#   ./tests/facts.sh
set -euo pipefail

if [[ ${BINTANA_FACTS_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_FACTS_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "facts.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "facts: skipped (xdotool not installed)"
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
    stop
    rm -rf "$TMP"
}
stop() {
    if [[ -n $PID ]]; then
        kill "$PID" 2>/dev/null || true
        wait "$PID" 2>/dev/null || true
        PID=""
    fi
}
trap cleanup EXIT

paper() {
    cat > "$TMP/facts.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Facts test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "text", "source": "Facts", "style": "title", "align": "left",
      "page": 1, "x": 48, "y": 48, "width": 499, "height": 25 },
    { "type": "math", "source": "x^3 =", "page": 1, "x": 48, "y": 90,
      "width": 200, "height": 22 }
  ]
}
JSON
}

launch() {
    paper
    "$GUI" "$ROOT" "$TMP/facts.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
    PID=$!
    sleep 5
    if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
        echo "facts: the app window did not appear" >&2
        cat "$TMP/app.log" >&2 || true
        exit 1
    fi
}

# The formula is at page (48, 90); at this window's zoom that is the sheet's
# (400, 272).  What is this? is the tenth item of a formula's menu; the
# facts card centres its buttons at y = 571.
card() {
    xdotool mousemove 400 272 click 1; sleep 0.5
    xdotool mousemove 400 272 click 3; sleep 0.8
    xdotool mousemove 454 563 click 1; sleep 1.2
}
save() { xdotool key ctrl+s; sleep 2; }

# A region's y, or "none": the math ones by their source, the plot by type.
place() {
    python3 - "$TMP/facts.mpaper" "$1" <<'PY'
import json, sys
document = json.load(open(sys.argv[1]))
for region in document["regions"]:
    if sys.argv[2] == "plot":
        if region.get("type") == "plot":
            print(region.get("y"))
            break
    elif region.get("source") == sys.argv[2]:
        print(region.get("y"))
        break
else:
    print("none")
PY
}

fail=0
expect() {
    local what=$1 source=$2 y=$3 got
    got=$(place "$source")
    if [[ $got != "$y" ]]; then
        echo "facts: $what is at y $got, not $y" >&2
        fail=1
    fi
}

# The derivative, under the formula, one undo step, Redo brings it back.
launch
card
xdotool mousemove 306 571 click 1; sleep 2
save
expect "the derivative" "diff(x^3, x) =" 120
xdotool key --clearmodifiers ctrl+z; sleep 1
save
if [[ $(place "diff(x^3, x) =") != none ]]; then
    echo "facts: Undo kept the derivative" >&2
    fail=1
fi
xdotool key --clearmodifiers ctrl+shift+z; sleep 1
save
expect "the derivative after Redo" "diff(x^3, x) =" 120
stop

# The integral, under the formula.
launch
card
xdotool mousemove 405 571 click 1; sleep 2
save
expect "the integral" "integrate(x^3, x) =" 120
stop

# A plot, under the formula; its expression is the formula's.
launch
card
xdotool mousemove 510 571 click 1; sleep 2
save
expect "the plot" plot 120
expression=$(python3 - "$TMP/facts.mpaper" <<'PY'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "plot":
        print(region.get("expression", ""))
        break
PY
)
if [[ $expression != "x^3" ]]; then
    echo "facts: the plot's expression is '$expression', not x^3" >&2
    fail=1
fi
stop

if [[ $fail -ne 0 ]]; then
    cat "$TMP/facts.mpaper" >&2
    grep -v 'MESA\|DRI3\|Xorg' "$TMP/app.log" >&2 || true
    exit 1
fi
echo "facts: ok"
