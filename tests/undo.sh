#!/usr/bin/env bash
# The sheet's undo history keeps every edit.
#
# 1. Text typed in place is a step: Undo then Redo brings it back instead of
#    restoring the region empty.
# 2. A move is undone on the document as it is, even after another step was
#    undone by restoring a snapshot (which replaces every region object); the
#    move takes the paragraph well to the right, which its margin-wide box
#    used to forbid.
#
#   ./tests/undo.sh
set -euo pipefail

if [[ ${BINTANA_UNDO_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_UNDO_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "undo.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "undo: skipped (xdotool not installed)"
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

PAPER=$TMP/undo.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Undo test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "undo: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

place() {
    xdotool mousemove "$1" "$2" click 1
    sleep 0.4
    xdotool mousemove "$1" "$2" click 1
    sleep 0.5
}
undo() { xdotool key --clearmodifiers ctrl+z; sleep 1.0; }
redo() { xdotool key --clearmodifiers ctrl+shift+z; sleep 1.0; }
save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

# A field of the paper's one body paragraph (the title is the other text
# region), or "none".
paragraph() {
    python3 -I - "$PAPER" "$1" <<'PY'
import json, sys
doc = json.load(open(sys.argv[1]))
for region in doc["regions"]:
    if region.get("type") == "text" and region.get("style") == "body":
        print(region.get(sys.argv[2]))
        break
else:
    print("none")
PY
}

fail=0

# 1. A paragraph typed in place, then Undo and Redo.
place 700 308
xdotool type --delay 80 '"hello'; sleep 0.6
xdotool key Escape; sleep 0.8
undo
redo
save
source=$(paragraph source)
if [[ $source != hello ]]; then
    echo "undo: the typed paragraph did not survive Undo/Redo (source '$source')" >&2
    fail=1
fi
y0=$(paragraph y)
x0=$(paragraph x)

# 2. Move the paragraph, delete the title, undo the delete (a snapshot
#    restore), then undo the move.
if [[ $y0 != none ]]; then
    xdotool mousemove 730 318 mousedown 1; sleep 0.3
    xdotool mousemove 740 388; sleep 0.2
    xdotool mousemove 1060 468; sleep 0.3
    xdotool mouseup 1; sleep 0.6
    save
    moved=$(paragraph y)
    if [[ $moved == "$y0" ]]; then
        echo "undo: the drag did not move the paragraph (y $y0)" >&2
        fail=1
    fi
    # A paragraph laid out to the right margin still goes right: it gives up
    # the width it does not draw in (it used to stop where it was made).
    xmoved=$(paragraph x)
    if ! python3 -c "import sys; sys.exit(0 if float('$xmoved') > float('$x0') + 150 else 1)"; then
        echo "undo: the drag did not take the paragraph right (x $x0 -> $xmoved)" >&2
        fail=1
    fi

    xdotool mousemove 420 224 click 1; sleep 0.5
    xdotool key Delete; sleep 0.8
    save
    if grep -q '"style": "title"' "$PAPER"; then
        echo "undo: the click did not select and delete the title" >&2
        fail=1
    fi
    undo
    undo
    save
    if [[ $(paragraph source) != hello ]]; then
        echo "undo: two undos went past the move (source '$(paragraph source)')" >&2
        fail=1
    fi
    back=$(paragraph y)
    if [[ $back != "$y0" ]]; then
        echo "undo: the move was not undone after a restore (y $back, want $y0, moved $moved)" >&2
        fail=1
    fi
    if ! grep -q '"Undo test"' "$PAPER"; then
        echo "undo: the title was not restored" >&2
        fail=1
    fi
fi

if [[ $fail -ne 0 ]]; then
    python3 -c "import json,sys; [print(r) for r in json.load(open(sys.argv[1]))[\"regions\"]]" "$PAPER" >&2
    exit 1
fi
echo "undo: ok"
