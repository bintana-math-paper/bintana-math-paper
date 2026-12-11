#!/usr/bin/env bash
# A paper that was never saved has a copy in the cache beside no file.
#
# A copy seeded before start is offered once: Discard removes it and leaves
# the example, and Recover opens it with its unsaved changes.  A private
# HOME and cache keep the person's own settings and recovery out of it.
#
#   ./tests/untitled.sh
set -euo pipefail

if [[ ${BINTANA_UNTITLED_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_UNTITLED_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "untitled.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "untitled: skipped (xdotool not installed)"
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
export XDG_CACHE_HOME="$TMP/cache"
mkdir -p "$XDG_CACHE_HOME/io.github.getbintana.MathPapper" "$HOME"
COPY="$XDG_CACHE_HOME/io.github.getbintana.MathPapper/untitled-test.mpaper.autosave"

seed() {
    cat > "$COPY" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Recovered",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "text", "source": "recuperado", "style": "body",
      "page": 1, "x": 48, "y": 120, "width": 499, "height": 24 }
  ]
}
JSON
}

launch() {
    "$GUI" "$ROOT" --no-sidebar > "$TMP/app.log" 2>&1 &
    PID=$!
    sleep 5
    if ! xdotool search --name "Recover an unsaved paper" >/dev/null 2>&1; then
        echo "untitled: the recovery question did not appear" >&2
        tail -20 "$TMP/app.log" >&2 || true
        exit 1
    fi
}

stop() {
    kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
    PID=""
}

seed
launch
xdotool key Escape; sleep 0.8
if xdotool search --name "Recover an unsaved paper" >/dev/null 2>&1; then
    echo "untitled: the question did not close" >&2
    exit 1
fi
if [[ -e $COPY ]]; then
    echo "untitled: Discard left the copy in the cache" >&2
    exit 1
fi
if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "untitled: Discard closed the application" >&2
    exit 1
fi
stop

seed
launch
# Confirm focuses Cancel; Tab reaches Recover.
xdotool key Tab; sleep 0.2
xdotool key Return; sleep 1.5
WID=$(xdotool search --name "Math Papper" | head -1)
if [[ -z $WID ]]; then
    echo "untitled: the window is gone after Recover" >&2
    exit 1
fi
name=$(xdotool getwindowname "$WID")
case "$name" in
    Recovered*) ;;
    *)
        echo "untitled: Recover did not open the copy (title '$name')" >&2
        exit 1
        ;;
esac

echo "untitled: ok"
