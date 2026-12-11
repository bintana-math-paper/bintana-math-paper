#!/usr/bin/env bash
# Paste a table and a picture on the sheet.
#
# The clipboard is filled with xclip: first a semicolon table, then a PNG.
# Ctrl+V on the sheet makes the first a data region and the second an image.
#
#   ./tests/paste.sh
set -euo pipefail

if [[ ${BINTANA_PASTE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_PASTE_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "paste.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1 ||
   ! command -v xclip >/dev/null 2>&1; then
    echo "paste: skipped (xdotool or xclip not installed)"
    exit 0
fi
if command -v magick >/dev/null 2>&1; then
    IMAGE=magick
elif command -v convert >/dev/null 2>&1; then
    IMAGE=convert
else
    echo "paste: skipped (ImageMagick not installed)"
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

PAPER=$TMP/paste.mpaper
cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Paste test", "precision": 10,
  "margin": 48, "regions": [] }
JSON

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5
if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "paste: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# A semicolon table, with local decimals.
printf 'x; y\n1,5; 2\n2,5; 5\n' | xclip -selection clipboard
xdotool mousemove 700 308 click 1; sleep 0.5
xdotool key --clearmodifiers ctrl+v; sleep 1.5
save
if ! grep -q '"type": "data"' "$PAPER"; then
    echo "paste: the table did not become a data region" >&2
    cat "$PAPER" >&2
    exit 1
fi

# A red 20x10 PNG.
"$IMAGE" -size 20x10 xc:red "$TMP/red.png"
xclip -selection clipboard -t image/png -i "$TMP/red.png"
xdotool mousemove 700 500 click 1; sleep 0.5
xdotool key --clearmodifiers ctrl+v; sleep 1.5
save
if ! grep -q '"type": "image"' "$PAPER"; then
    echo "paste: the picture did not become an image region" >&2
    cat "$PAPER" >&2
    exit 1
fi
if ! grep -q '"alt": "Pasted image"' "$PAPER"; then
    echo "paste: the image lost its alt" >&2
    cat "$PAPER" >&2
    exit 1
fi

echo "paste: ok"
