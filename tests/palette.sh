#!/usr/bin/env bash
# The math palette and Insert > Unit, the Mathcad way.
#
# A click on blank paper puts the crosshair there; the palette's square root
# then starts a formula there with an empty slot, and typing fills it.  A
# number typed at another crosshair and Ctrl+U (Insert unit) with "kg" chosen
# in the dialog is "3 kg".  The saved document is the assertion.  This one
# runs with the sidebar, where the palette is.
#
#   ./tests/palette.sh
set -euo pipefail

if [[ ${BINTANA_PALETTE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_PALETTE_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "palette.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "palette: skipped (xdotool not installed)"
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

# A private HOME and config keep the person's recent list and sidebar width
# out of a test window that is killed, which still closes and remembers.
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

PAPER=$TMP/palette.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Palette test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$PAPER" > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "palette: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

sources() {
    python3 -I - "$PAPER" <<'PY2'
import json, sys
for region in json.load(open(sys.argv[1]))["regions"]:
    if region.get("type") == "math":
        print(region.get("source"))
PY2
}

# The square root from the palette's Calculator group, at a crosshair.
xdotool mousemove 900 468 click 1; sleep 0.5
xdotool mousemove 152 252 click 1; sleep 0.8
xdotool type --delay 80 '16'; sleep 0.3
xdotool key Escape; sleep 0.6

# The filter narrows the palette to the square root; type the argument there.
xdotool mousemove 900 468 click 1; sleep 0.5
xdotool mousemove 130 192 click 1; sleep 0.4
xdotool type --delay 80 'sqrt'; sleep 0.7
xdotool mousemove 55 254 click 1; sleep 0.8
xdotool type --delay 80 '25'; sleep 0.3
xdotool key Escape; sleep 0.6

# A number at another crosshair, then Insert unit and "kg".
xdotool mousemove 900 608 click 1; sleep 0.5
xdotool type --delay 80 '3'; sleep 0.6
xdotool key ctrl+u; sleep 1.2
xdotool type --delay 80 'kg'; sleep 0.4
xdotool key Return; sleep 0.8
xdotool key Escape; sleep 0.6
save

fail=0
got=$(sources)
for want in "sqrt(16)" "sqrt(25)" "3 kg"; do
    if ! grep -qxF "$want" <<<"$got"; then
        echo "palette: no formula \"$want\" (formulas: $(tr '\n' '|' <<<"$got"))" >&2
        fail=1
    fi
done
if [[ $fail -ne 0 ]]; then
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "palette: ok"
