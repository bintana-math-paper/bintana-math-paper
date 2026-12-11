#!/usr/bin/env bash
# Ctrl+G groups the selected regions; a click on one of them then selects
# and moves them together, and Ctrl+Shift+G ungroups.  The saved document is
# the assertion.  The page is at 100%, 4/3 pixels to the point, centred.
#
#   ./tests/group.sh
set -euo pipefail

if [[ ${BINTANA_GROUP_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_GROUP_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "group.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "group: skipped (xdotool not installed)"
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

PAPER=$TMP/group.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Group test",
  "precision": 10,
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "regions": [
    { "type": "text", "style": "body", "source": "Alpha", "page": 1,
      "x": 70, "y": 200, "width": 200, "height": 20 },
    { "type": "text", "style": "body", "source": "Beta", "page": 1,
      "x": 70, "y": 260, "width": 200, "height": 20 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "group: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

fields() {
    python3 -I - "$PAPER" "$1" <<'PY2'
import json, sys
regions = [r for r in json.load(open(sys.argv[1]))["regions"]
           if r.get("type") == "text" and r.get("style") == "body"]
print(" ".join(str(r.get(sys.argv[2], "")) for r in regions))
PY2
}
near() { python3 -c "import sys; sys.exit(0 if abs(float('$1') - float('$2')) < 0.6 else 1)"; }

fail=0
# Alpha at (430, 418), Beta 60 points below at (430, 498).
xdotool mousemove 430 418 click 1; sleep 0.4
xdotool keydown shift
xdotool mousemove 430 498 click 1; sleep 0.4
xdotool keyup shift; sleep 0.4
xdotool key ctrl+g; sleep 1.2
save
IDS=$(fields group)
A=$(echo "$IDS" | cut -d' ' -f1)
B=$(echo "$IDS" | cut -d' ' -f2)
if [[ -z $A || $A != "$B" ]]; then
    echo "group: the regions are not in one group ('$A' / '$B')" >&2
    fail=1
fi

# A click on Alpha now selects the group; two Right presses move both.
xdotool mousemove 430 418 click 1; sleep 0.5
xdotool key Right; sleep 0.2
xdotool key Right; sleep 1.2
save
XS=$(fields x)
X1=$(echo "$XS" | cut -d' ' -f1)
X2=$(echo "$XS" | cut -d' ' -f2)
if ! near "$X1" 72 || ! near "$X2" 72; then
    echo "group: the group did not move together (x $X1 / $X2, want 72)" >&2
    fail=1
fi

# Ctrl+Shift+U takes the group away; the click gives the sheet the focus
# again after the toolbar save.
xdotool mousemove 432 418 click 1; sleep 0.4
xdotool key ctrl+shift+u; sleep 1.2
save
IDS=$(fields group)
for group in $IDS; do
    if [[ -n $group ]]; then
        echo "group: '$group' survived the ungroup" >&2
        fail=1
    fi
done

if [[ $fail -ne 0 ]]; then
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "group: ok"
