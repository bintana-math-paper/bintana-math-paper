#!/usr/bin/env bash
# Opens File > Document properties in a real window, turns on the margins
# and squared paper on the Page tab, fills the PDF metadata on the Metadata
# tab, applies, saves, and checks the document.
#
#   ./tests/document.sh
set -euo pipefail

if [[ ${BINTANA_DOCUMENT_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_DOCUMENT_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "document.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "document: skipped (xdotool not installed)"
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

cat > "$TMP/document.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Document test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$TMP/document.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "document: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# File > Document properties...
xdotool mousemove 24 12 click 1; sleep 0.5
xdotool mousemove 118 168 click 1; sleep 1.2

# The margins on the sheet, and squared paper.
xdotool mousemove 29 320 click 1; sleep 0.4
xdotool mousemove 41 596 click 1; sleep 0.4
# The Metadata tab: author, subject and keywords.
xdotool mousemove 140 31 click 1; sleep 0.5
xdotool mousemove 250 130 click 1; sleep 0.2
xdotool type --delay 25 "Ada Lovelace"; sleep 0.2
xdotool mousemove 250 172 click 1; sleep 0.2
xdotool type --delay 25 "Analytical engine"; sleep 0.2
xdotool mousemove 250 214 click 1; sleep 0.2
xdotool type --delay 25 "notes, engine"; sleep 0.2
# The Watermark tab: on, with the DRAFT it comes with.
xdotool mousemove 210 31 click 1; sleep 0.5
xdotool mousemove 45 127 click 1; sleep 0.4
# OK, under the three tabs.
xdotool mousemove 525 657 click 1; sleep 1.2

# The toolbar's Save button.
xdotool mousemove 87 47 click 1; sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/document.mpaper"; then
        echo "document: missing $2" >&2
        fail=1
    fi
}
check '"show": true' "the squared paper"
check '"marginGuides": true' "the margins shown on the sheet"
check '"author": "Ada Lovelace"' "the PDF author"
check '"subject": "Analytical engine"' "the PDF subject"
check '"keywords": "notes, engine"' "the PDF keywords"
check '"text": "DRAFT"' "the watermark text"
if ! grep -A2 '"watermark"' "$TMP/document.mpaper" | grep -q '"enabled": true'; then
    echo "document: the watermark was not turned on" >&2
    fail=1
fi

if [[ $fail -ne 0 ]]; then
    cat "$TMP/document.mpaper" >&2
    exit 1
fi
echo "document: ok"
