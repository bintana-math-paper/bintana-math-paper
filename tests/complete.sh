#!/usr/bin/env bash
# The 2D editor completes a function name: typing sqr offers sqrt, Return
# takes it, and the saved source is the word.  The page is at 100%, 4/3
# pixels to the point, centred.
#
#   ./tests/complete.sh
set -euo pipefail

if [[ ${BINTANA_COMPLETE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_COMPLETE_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "complete.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "complete: skipped (xdotool not installed)"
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

PAPER=$TMP/complete.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Completion test",
  "precision": 10,
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "regions": [
    { "type": "math", "source": "sq", "page": 1,
      "x": 70, "y": 200, "width": 200, "height": 40 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "complete: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Double-click the formula, then put the caret at the end of "sq".
xdotool mousemove 430 418 click --repeat 2 --delay 120 1; sleep 1.2
xdotool mousemove 444 418 click 1; sleep 0.6
xdotool type "r"; sleep 1.0
# Return takes the offered sqrt; Escape leaves the editor.
xdotool key Return; sleep 0.8
xdotool key Escape; sleep 0.8
# Save through the toolbar.
xdotool mousemove 96 47 click 1; sleep 1.5

SOURCE=$(python3 -I - "$PAPER" <<'PY2'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "math":
        print(region.get("source", ""))
        break
PY2
)

if [[ $SOURCE != "sqrt" ]]; then
    echo "complete: the source is '$SOURCE', not sqrt" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "complete: ok"
