#!/usr/bin/env bash
# A conversion with no unit.  `circ(100 mm) to  =` (circ the paper's own
# circumference, 2πr) is a state a paper can
# hold: the 2D editor wrote it once, and it could not open it again (the
# source did not parse, so the region was drawn as text and nothing typed
# into it).  Now:
#
#   1. the paper checks as an error -- a conversion needs a unit -- instead
#      of answering `628.3185307 "to" mm`;
#   2. the sheet opens the formula in 2D, and Backspace on the empty target
#      takes the `to` away, leaving `circ(100 mm) =`.
#
#   ./tests/conversion.sh
set -euo pipefail

if [[ ${BINTANA_CONVERSION_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 LANGUAGE=C BINTANA_CONVERSION_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "conversion.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "conversion: skipped (xdotool not installed)"
    exit 0
fi

if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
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

PAPER=$TMP/conversion.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Conversion test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "math", "source": "circ(100 mm) to  =",
      "page": 1, "x": 53, "y": 187, "width": 494, "height": 42 },
    { "type": "math", "source": "circ(r) := 2*π*r",
      "page": 1, "x": 53, "y": 320, "width": 494, "height": 42 }
  ]
}
JSON

# 1. The paper is an error that names the unit, not a result that says "to".
if "$GUI" "$ROOT" "$PAPER" --check > "$TMP/check.log" 2>&1; then
    echo "conversion: the paper with no unit checked clean" >&2
    cat "$TMP/check.log" >&2
    exit 1
fi
if ! grep -q "needs a unit" "$TMP/check.log"; then
    echo "conversion: the missing unit was not reported" >&2
    cat "$TMP/check.log" >&2
    exit 1
fi

# 2. The editor opens it and Backspace on the empty target takes the `to`.
"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "conversion: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Open the formula on the sheet, then put the caret on the empty unit.
xdotool mousemove 560 412 click --repeat 2 --delay 120 1; sleep 1.2
xdotool mousemove 502 412 click 1; sleep 0.8
xdotool key BackSpace; sleep 0.8
xdotool key Escape; sleep 0.8
xdotool key --clearmodifiers ctrl+s; sleep 1.5

if ! grep -q '"source": "circ(100 mm) ="' "$PAPER"; then
    echo "conversion: Backspace on the empty target did not take the to away" >&2
    cat "$PAPER" >&2
    exit 1
fi

if ! "$GUI" "$ROOT" "$PAPER" --check > "$TMP/clean.log" 2>&1; then
    echo "conversion: the edited paper still has an error" >&2
    cat "$TMP/clean.log" >&2
    exit 1
fi

echo "conversion: ok"
