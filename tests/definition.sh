#!/usr/bin/env bash
# Ctrl+click a name in a formula goes to its definition: the test edits
# `force := x * 3`, Ctrl+clicks the x, deletes what it selected and checks
# that the definition of x is gone and the formula is still there.
#
#   ./tests/definition.sh
set -euo pipefail

if [[ ${BINTANA_DEFINITION_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_DEFINITION_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "definition.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "definition: skipped (xdotool not installed)"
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

PAPER=$TMP/definition.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Definition test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "math", "source": "x := 2 kg", "page": 1, "x": 48, "y": 120,
      "width": 300, "height": 30 },
    { "type": "math", "source": "force := x * 3", "page": 1, "x": 48,
      "y": 170, "width": 300, "height": 30 },
    { "type": "math", "source": "force =", "page": 1, "x": 48, "y": 220,
      "width": 300, "height": 30 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "definition: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Edit `force := x * 3`, then Ctrl+click the x; Delete removes the selection,
# which is the definition of x when the definition was found.
xdotool mousemove 580 388 click --repeat 2 --delay 120 1; sleep 1
xdotool mousemove 580 388 keydown ctrl click 1 keyup ctrl; sleep 1
xdotool key Delete; sleep 1
xdotool key ctrl+s; sleep 1.5

sources=$(python3 -I - "$PAPER" <<'PY'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "math":
        print(region.get("source"))
PY
)
if grep -qF 'x := 2 kg' <<<"$sources"; then
    echo "definition: Ctrl+click did not select the definition of x" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if ! grep -qF 'force := x * 3' <<<"$sources"; then
    echo "definition: Delete removed the formula, not the definition" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if grep -q "Bintana error" "$TMP/app.log"; then
    echo "definition: the app reported an error" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

echo "definition: ok"
