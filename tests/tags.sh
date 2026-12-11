#!/usr/bin/env bash
# A region is tagged, and prose links to it and to a web page.
#
# Ctrl+Shift+T tags the selected region; Ctrl+K on a selection opens the link
# dialog, which offers the paper's tags and accepts an address.  Ctrl+click
# on the link selects the tagged region, so the saved document shows both the
# tag and the link, and Delete takes that region away.
#
#   ./tests/tags.sh
set -euo pipefail

if [[ ${BINTANA_TAGS_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_TAGS_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "tags.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "tags: skipped (xdotool not installed)"
    exit 0
fi

if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
    if [[ -d $(dirname "$ROOT")/bintana-qcalculate/build/lib ]]; then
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

PAPER=$TMP/tags.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Tags test",
  "regions": [
    { "type": "text", "style": "title", "source": "Tags test", "page": 1, "x": 48, "y": 48, "width": 499, "height": 30 },
    { "type": "text", "rich": true, "source": "detalle", "page": 1, "x": 48, "y": 79, "width": 499, "height": 30 },
    { "type": "text", "rich": true, "source": "sitio", "page": 1, "x": 48, "y": 129, "width": 499, "height": 30 },
    { "type": "math", "source": "detalle := 1", "page": 1, "x": 48, "y": 179, "width": 499, "height": 28 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 4

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "tags: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 87 47 click 1; sleep 1.5; }

field() {
    python3 -I - "$PAPER" "$1" "$2" <<'PY2'
import json, sys
doc = json.load(open(sys.argv[1]))
region = doc["regions"][int(sys.argv[2])]
print(json.dumps(region.get(sys.argv[3]), ensure_ascii=False))
PY2
}

fail=0
# Tag the math region: Ctrl+Shift+T opens its tag dialog.
xdotool mousemove 391 398 click 1; sleep 0.4
xdotool key ctrl+shift+t; sleep 0.7
xdotool type --delay 80 'detalle'; sleep 0.2
xdotool key Return; sleep 0.6

# Link "detalle" to the tag and "sitio" to a web page, each with Ctrl+K.
xdotool mousemove 419 268 click --repeat 2 --delay 120 1; sleep 0.8
xdotool key ctrl+a; sleep 0.2
xdotool key ctrl+k; sleep 0.7
xdotool type --delay 80 '#detalle'; sleep 0.2
xdotool key Return; sleep 0.6
xdotool key Escape; sleep 0.5

xdotool mousemove 419 333 click --repeat 2 --delay 120 1; sleep 0.8
xdotool key ctrl+a; sleep 0.2
xdotool key ctrl+k; sleep 0.7
xdotool type --delay 80 'https://example.com'; sleep 0.2
xdotool key Return; sleep 0.6
xdotool key Escape; sleep 0.5
save

expect() {
    local got
    got=$(field "$1" "$2")
    if [[ $got != "$3" ]]; then
        echo "tags: $4 (region $1 $2 is $got, want $3)" >&2
        fail=1
    fi
}
expect 1 source '"[detalle](#detalle)"' \
    "the selection was not linked to the tag"
expect 2 source '"[sitio](https://example.com)"' \
    "the selection was not linked to the web page"
expect 3 tag '"detalle"' \
    "the region was not tagged"

# Ctrl+click on the tag link selects the tagged region; Delete takes it away
# and the second save shows the navigation did happen.
xdotool mousemove 410 268 keydown ctrl click 1 keyup ctrl; sleep 0.8
xdotool key Delete; sleep 0.5
save

count=$(grep -c '"source": "detalle := 1"' "$PAPER" || true)
if [[ $count -ne 0 ]]; then
    echo "tags: Ctrl+click did not select the tagged region" >&2
    fail=1
fi

if [[ $fail -ne 0 ]]; then
    cat "$PAPER" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "tags: ok"
