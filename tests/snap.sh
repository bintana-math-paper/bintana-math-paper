#!/usr/bin/env bash
# Regions are drawn to the margins and to each other.
#
# A paragraph dragged to within a few points of the left margin settles on
# it; dragged with Shift held it stays where the pointer put it; the arrows
# move the selected region a point at a time.  The saved document is the
# assertion.  The page is at 100%, 4/3 pixels to the point, centred.
#
#   ./tests/snap.sh
set -euo pipefail

if [[ ${BINTANA_SNAP_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_SNAP_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "snap.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "snap: skipped (xdotool not installed)"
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

PAPER=$TMP/snap.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Snap test",
  "precision": 10,
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "regions": [
    { "type": "text", "style": "body", "source": "Snap me", "page": 1,
      "x": 70, "y": 200, "width": 200, "height": 20 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "snap: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

field() {
    python3 -I - "$PAPER" "$1" <<'PY2'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "text" and region.get("style") == "body":
        print(region.get(sys.argv[2]))
PY2
}
near() { python3 -c "import sys; sys.exit(0 if abs(float('$1') - float('$2')) < 0.6 else 1)"; }

fail=0
# The paragraph's words are at about (430, 418).  26 pixels left is 19.5
# points: x 50.5, within reach of the 48-point margin.
xdotool mousemove 430 418 mousedown 1; sleep 0.3
xdotool mousemove 420 418; sleep 0.2
xdotool mousemove 404 418; sleep 0.3
xdotool mouseup 1; sleep 0.6
save
x=$(field x)
if ! near "$x" 48; then
    echo "snap: the paragraph did not settle on the margin (x $x)" >&2
    fail=1
fi

# Ten pixels right with Shift held: 7.5 points, free of the margin.
xdotool mousemove 400 418 mousedown 1; sleep 0.3
xdotool keydown shift; sleep 0.2
xdotool mousemove 405 418; sleep 0.2
xdotool mousemove 410 418; sleep 0.3
xdotool mouseup 1; sleep 0.2
xdotool keyup shift; sleep 0.5
save
x=$(field x)
if ! near "$x" 55.5; then
    echo "snap: Shift did not move it freely (x $x, want 55.5)" >&2
    fail=1
fi

# Selected, two presses of Right move it two points.
xdotool key Right; sleep 0.2
xdotool key Right; sleep 1.2
save
x=$(field x)
if ! near "$x" 57.5; then
    echo "snap: the arrows did not nudge it (x $x, want 57.5)" >&2
    fail=1
fi

if [[ $fail -ne 0 ]]; then
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "snap: ok"
