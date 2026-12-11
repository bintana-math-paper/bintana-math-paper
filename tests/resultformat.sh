#!/usr/bin/env bash
# Format > Result format opens the detailed format dialog and writes the
# places into the selected math region.  A private HOME and config keep the
# person's settings out of the test window.
#
#   ./tests/resultformat.sh
set -euo pipefail

if [[ ${BINTANA_RESULTFORMAT_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_RESULTFORMAT_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "resultformat.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "resultformat: skipped (xdotool not installed)"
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

export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

PAPER=$TMP/result.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Result format test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "math", "source": "2 + 2 =", "page": 1, "x": 48, "y": 120,
      "width": 300, "height": 30 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "resultformat: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Select the formula, then Format > Result format… (the first item).
xdotool mousemove 526 318 click 1; sleep 0.8
xdotool key alt+o; sleep 0.5
xdotool key Return; sleep 1.2

if ! xdotool search --name "Result format" >/dev/null 2>&1; then
    echo "resultformat: the dialog did not open" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Two steps up on Places, then Close; Ctrl+S writes the paper.
xdotool mousemove 257 78 click 1; sleep 0.4
xdotool mousemove 257 78 click 1; sleep 0.4
xdotool mousemove 386 258 click 1; sleep 1
xdotool key ctrl+s; sleep 1.5

places=$(python3 -I - "$PAPER" <<'PY'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "math":
        print(region.get("format", {}).get("places", ""))
        break
PY
)
if [[ $places != 5 ]]; then
    echo "resultformat: the places were not written (got '$places')" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if grep -q "Bintana error" "$TMP/app.log"; then
    echo "resultformat: the app reported an error" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

echo "resultformat: ok"
