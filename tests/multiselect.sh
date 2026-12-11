#!/usr/bin/env bash
# Shift+click selects several regions; the arrows nudge the set and a drag
# moves it together.  The saved document is the assertion.  The page is at
# 100%, 4/3 pixels to the point, centred.
#
#   ./tests/multiselect.sh
set -euo pipefail

if [[ ${BINTANA_MULTISELECT_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_MULTISELECT_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "multiselect.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "multiselect: skipped (xdotool not installed)"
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

PAPER=$TMP/multiselect.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Multi-select test",
  "precision": 10,
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "regions": [
    { "type": "text", "style": "body", "source": "Alpha", "page": 1,
      "x": 70, "y": 200, "width": 200, "height": 20 },
    { "type": "text", "style": "body", "source": "Beta", "page": 1,
      "x": 70, "y": 260, "width": 200, "height": 20 },
    { "type": "text", "style": "body", "source": "Gamma", "page": 1,
      "x": 70, "y": 320, "width": 200, "height": 20 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "multiselect: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

# The three paragraphs, in the order of the file.
field() {
    python3 -I - "$PAPER" "$1" "$2" <<'PY2'
import json, sys
regions = [r for r in json.load(open(sys.argv[1]))["regions"]
           if r.get("type") == "text" and r.get("style") == "body"]
print(regions[int(sys.argv[2])].get(sys.argv[3]))
PY2
}
near() { python3 -c "import sys; sys.exit(0 if abs(float('$1') - float('$2')) < 0.6 else 1)"; }

fail=0
# Alpha is at (430, 418), Beta 60 points below (80 pixels), Gamma 160 points
# below (213 pixels).
xdotool mousemove 430 418 click 1; sleep 0.5
xdotool keydown shift
xdotool mousemove 430 498 click 1; sleep 0.4
xdotool mousemove 430 578 click 1; sleep 0.4
xdotool keyup shift; sleep 0.5

# Two presses of Right move the whole set two points.
xdotool key Right; sleep 0.2
xdotool key Right; sleep 1.2
save
for i in 0 1 2; do
    x=$(field "$i" x)
    if ! near "$x" 72; then
        echo "multiselect: region $i x $x after the nudge, want 72" >&2
        fail=1
    fi
done

# The set is still selected: a drag from Alpha moves all three 30 points.
xdotool mousemove 432 418 mousedown 1; sleep 0.3
xdotool mousemove 442 428; sleep 0.2
xdotool mousemove 472 458; sleep 0.3
xdotool mouseup 1; sleep 0.6
save
for i in 0 1 2; do
    x=$(field "$i" x)
    y=$(field "$i" y)
    want_y=$((230 + i * 60))
    if ! near "$x" 102; then
        echo "multiselect: region $i x $x after the drag, want 102" >&2
        fail=1
    fi
    if ! near "$y" "$want_y"; then
        echo "multiselect: region $i y $y after the drag, want $want_y" >&2
        fail=1
    fi
done

if [[ $fail -ne 0 ]]; then
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "multiselect: ok"
