#!/usr/bin/env bash
# A file dropped on the sheet: a table is placed, a paper is opened.
#
# The app's `--drop=<path>` hands the same paths as the desktop drop does
# (FileDrop), so the test does not need a file manager.
#
#   ./tests/drop.sh
set -euo pipefail

if [[ ${BINTANA_DROP_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_DROP_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "drop.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "drop: skipped (xdotool not installed)"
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

PAPER=$TMP/drop.mpaper
cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Drop test", "precision": 10,
  "margin": 48, "regions": [] }
JSON
CSV=$TMP/data.csv
printf 'x; y\n1,5; 2\n2,5; 5\n' > "$CSV"

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }
stop() {
    kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
    PID=""
}

"$GUI" "$ROOT" "$PAPER" --no-sidebar --drop="$CSV" > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5
if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "drop: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
save
if ! grep -q '"type": "data"' "$PAPER"; then
    echo "drop: the CSV did not become a data region" >&2
    cat "$PAPER" >&2
    exit 1
fi
if ! grep -q '1,5; 2' "$PAPER"; then
    echo "drop: the table lost the dropped text" >&2
    cat "$PAPER" >&2
    exit 1
fi
stop

# A paper replaces the sheet, and its title is the window's.
OTHER=$TMP/dropped.mpaper
cat > "$OTHER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Dropped paper", "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "text", "source": "Dropped paper", "style": "title" }
  ] }
JSON
"$GUI" "$ROOT" "$PAPER" --no-sidebar --drop="$OTHER" > "$TMP/app2.log" 2>&1 &
PID=$!
sleep 5
WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "drop: the app window did not appear (paper)" >&2
    cat "$TMP/app2.log" >&2 || true
    exit 1
fi
name=$(xdotool getwindowname "$WID")
case "$name" in
    dropped.mpaper*) ;;
    *)
        echo "drop: the paper was not opened (title '$name')" >&2
        exit 1
        ;;
esac

echo "drop: ok"
