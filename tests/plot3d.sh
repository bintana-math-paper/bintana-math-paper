#!/usr/bin/env bash
# Insert > 3D plot, see S2 through, turn the preview by dragging it, OK,
# save: the saved paper has the region, S2 translucent and the view the
# drag left.  Runs on a private Xvfb.
#
#   ./tests/plot3d.sh
set -euo pipefail

if [[ ${BINTANA_PLOT3D_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_PLOT3D_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "plot3d: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "plot3d: skipped (xdotool not installed)"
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

cat > "$TMP/plot3d.mpaper" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "3D plot test",
  "regions": []
}
JSON

"$GUI" "$ROOT" "$TMP/plot3d.mpaper" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "plot3d: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Insert > 3D plot (surfaces), the fourth item; its settings open by
# themselves.  With no window manager the dialog sits at 0,0 at its size.
xdotool mousemove 150 13 click 1; sleep 0.8
xdotool key Down Down Down Return; sleep 5
if ! xdotool search --name "^3D plot settings$" >/dev/null 2>&1; then
    echo "plot3d: the settings dialog did not open" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# S2 (the paraboloid) seen through (Surfaces tab); then the Marks tab, for
# its normals and the points box.
xdotool mousemove 487 223 click 1; sleep 0.5
xdotool mousemove 214 78 click 1; sleep 0.6
xdotool mousemove 236 271 click 1; sleep 0.6
xdotool key Down Return; sleep 0.6

# A helix in the points box, a curve X = g(t).
xdotool mousemove 300 450 click 1; sleep 0.3
xdotool type --delay 20 'H: (2cos(t), 2sin(t), t/2), 0 <= t <= 2pi'; sleep 0.8

# Drag the preview (596..1010, 48..470) to turn the view, then OK.
xdotool mousemove 800 250 mousedown 1; sleep 0.2
xdotool mousemove 780 235; sleep 0.2
xdotool mousemove 750 220; sleep 0.2
xdotool mousemove 730 210 mouseup 1; sleep 1.0
xdotool mousemove 955 612 click 1; sleep 3

# Save.
xdotool mousemove 87 47 click 1; sleep 1.5

fail=0
check() {
    if ! grep -q "$1" "$TMP/plot3d.mpaper"; then
        echo "plot3d: missing $2" >&2
        fail=1
    fi
}
check '"type": "plot3d"' "the 3D plot region"
check '"equation": "z = sqrt(x^2 + y^2)"' "the first surface"
check '"panel": "cut-y0"' "the side panel"
check '"rotation"' "the view the drag left"
check '"translucent": true' "S2 seen through"
check '"normal": "n"' "S2's normals"
check '"paths"' "the helix"

# The region is selected: Ctrl+Right three times turns it 15° about z, as
# dragging right would; Ctrl+Home goes back to the automatic view.
rotation() {
    tr -d ' \n' < "$TMP/plot3d.mpaper" | grep -o '"rotation":\[[0-9.-]*,[0-9.-]*\]' | head -1
}
before=$(rotation)
xdotool key ctrl+Right; sleep 0.3
xdotool key ctrl+Right; sleep 0.3
xdotool key ctrl+Right; sleep 1.5
xdotool mousemove 87 47 click 1; sleep 1.5
after=$(rotation)
rz0=$(echo "$before" | sed 's/.*,\([0-9.-]*\)\]/\1/')
rz1=$(echo "$after" | sed 's/.*,\([0-9.-]*\)\]/\1/')
rx0=$(echo "$before" | sed 's/.*\[\([0-9.-]*\),.*/\1/')
rx1=$(echo "$after" | sed 's/.*\[\([0-9.-]*\),.*/\1/')
if [[ -z $rz0 || -z $rz1 ]] || (( (rz0 - 15 - rz1 + 720) % 360 != 0 )) || [[ $rx0 != "$rx1" ]]; then
    echo "plot3d: Ctrl+Right did not turn the view 15° ($before, then $after)" >&2
    fail=1
fi
xdotool key ctrl+Home; sleep 1.0
xdotool mousemove 87 47 click 1; sleep 1.5
if grep -q '"rotation"' "$TMP/plot3d.mpaper"; then
    echo "plot3d: Ctrl+Home kept a view" >&2
    fail=1
fi

# Ctrl+click opens the settings of the selected region; the caballera
# draws the front face true, in the first octant, the depth at 50 %.
xdotool mousemove 718 400 keydown ctrl click 1 keyup ctrl; sleep 3
if ! xdotool search --name "^3D plot settings$" >/dev/null 2>&1; then
    echo "plot3d: Ctrl+click did not open the settings" >&2
    fail=1
else
    xdotool mousemove 800 403 click 1; sleep 0.8
    xdotool key Down Return; sleep 1
    # the face combo is under the projection's tooltip until the pointer moves
    xdotool mousemove 700 300; sleep 0.4
    xdotool mousemove 700 300; sleep 0.4
    xdotool mousemove 955 611 click 1; sleep 3
    xdotool mousemove 87 47 click 1; sleep 1.5
    signs=$(tr -d ' \n' < "$TMP/plot3d.mpaper" | grep -o '"signs":\[[-0-9,]*\]' | head -1)
    if ! grep -q '"projection": "cavalier"' "$TMP/plot3d.mpaper" ||
       ! grep -q '"face": "front"' "$TMP/plot3d.mpaper" ||
       [[ $signs != '"signs":[1,1,1]' ]] ||
       ! grep -q '"reduction": 0.5' "$TMP/plot3d.mpaper"; then
        echo "plot3d: the caballera view was not saved" >&2
        fail=1
    fi
    # a turn on the sheet leaves the caballera for the free view
    xdotool key ctrl+Right; sleep 1.5
    xdotool mousemove 87 47 click 1; sleep 1.5
    if grep -q '"projection": "cavalier"' "$TMP/plot3d.mpaper" ||
       ! grep -q '"rotation"' "$TMP/plot3d.mpaper"; then
        echo "plot3d: a turn did not leave the caballera view" >&2
        fail=1
    fi
fi

if grep -q "math-papper scene worker" "$TMP/app.log"; then
    echo "plot3d: a scene fell back to the window" >&2
    grep "math-papper scene worker" "$TMP/app.log" >&2
    fail=1
fi
if [[ $fail -ne 0 ]]; then
    cat "$TMP/plot3d.mpaper" >&2
    grep -v 'MESA\|DRI3\|Xorg' "$TMP/app.log" >&2 || true
    exit 1
fi
echo "plot3d: ok"
