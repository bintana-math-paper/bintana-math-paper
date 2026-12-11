#!/usr/bin/env bash
# Text is typed where it prints, through the desktop's input method.
#
# A text region started with `"` takes a dead-key accent as one character,
# Ctrl+Left and Ctrl+Shift+Right select a word, Ctrl+B makes it bold,
# Ctrl+Shift+D underlines it and Ctrl+Shift+Down/Up makes it sub/superscript,
# Return starts a paragraph, "- " and "1. " make list items that Return
# continue and a second Return ends, and a literal `*` survives in a rich
# region.  The saved document is the assertion.
#
#   ./tests/textedit.sh
set -euo pipefail

if [[ ${BINTANA_TEXTEDIT_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_TEXTEDIT_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "textedit.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "textedit: skipped (xdotool not installed)"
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

PAPER=$TMP/textedit.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Text edit test",
  "precision": 10,
  "margin": 48,
  "regions": []
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 5

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "textedit: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 96 47 click 1; sleep 1.5; }

paragraph() {
    python3 -I - "$PAPER" "$1" <<'PY2'
import json, sys
doc = json.load(open(sys.argv[1]))
for region in doc["regions"]:
    if region.get("type") == "text" and region.get("style") == "body":
        print(json.dumps(region.get(sys.argv[2]), ensure_ascii=False))
        break
else:
    print("none")
PY2
}

fail=0
expect() {
    local got
    got=$(paragraph "$1")
    if [[ $got != "$2" ]]; then
        echo "textedit: $3 ($1 is $got, want $2)" >&2
        fail=1
    fi
}

xdotool mousemove 700 308 click 1; sleep 0.4
xdotool mousemove 700 308 click 1; sleep 0.5
xdotool type --delay 80 '"Hola mundo'; sleep 0.4
xdotool key ctrl+Left; sleep 0.2
xdotool key ctrl+shift+Right; sleep 0.2
xdotool key ctrl+b; sleep 0.3
xdotool key End Return; sleep 0.3
xdotool type --delay 80 -- '- uno'; sleep 0.2
xdotool key Return; sleep 0.2
xdotool type --delay 80 'dos'; sleep 0.2
xdotool key Return Return; sleep 0.2
xdotool type --delay 80 'acci'
xdotool key dead_acute; sleep 0.1
xdotool type --delay 80 'on 2*3'; sleep 0.4
xdotool key Home; sleep 0.2
xdotool key ctrl+shift+Right; sleep 0.2
xdotool key ctrl+shift+d; sleep 0.3
xdotool key End Return; sleep 0.3
xdotool type --delay 80 '1. uno'; sleep 0.2
xdotool key Return; sleep 0.2
xdotool type --delay 80 'dos'; sleep 0.2
xdotool key Return Return; sleep 0.2
xdotool type --delay 80 'tres'; sleep 0.2
xdotool key Return; sleep 0.2
xdotool type --delay 80 'sub'; sleep 0.2
xdotool key ctrl+shift+Left; sleep 0.2
xdotool key ctrl+shift+Down; sleep 0.2
xdotool key Right Return; sleep 0.2
xdotool type --delay 80 'sup'; sleep 0.2
xdotool key ctrl+shift+Left; sleep 0.2
xdotool key ctrl+shift+Up; sleep 0.2
xdotool key Right; sleep 0.4
xdotool key Escape; sleep 0.8
save

expect rich true "Ctrl+B did not make the region rich"
expect source '"Hola **mundo**\n- uno\n- dos\n__acción__ 2\\*3\n1. uno\n2. dos\ntres\n~sub~\n^sup^"' \
    "the typed paragraph is not what was typed"

# Ctrl+Z inside the open editor takes back the last burst of typing and
# leaves the editor open: what is typed next still lands in the paragraph.
xdotool mousemove 700 318 click --repeat 2 --delay 80 1; sleep 0.8
xdotool key ctrl+End; sleep 0.2
xdotool type --delay 60 ' extra'; sleep 1.8
xdotool key ctrl+z; sleep 0.6
xdotool type --delay 60 '!'; sleep 0.4
xdotool key Escape; sleep 0.8
save
expect source '"Hola **mundo**\n- uno\n- dos\n__acción__ 2\\*3\n1. uno\n2. dos\ntres\n~sub~\n^sup!^"' \
    "Ctrl+Z in the editor did not take back only the last burst"

if [[ $fail -ne 0 ]]; then
    python3 -c "import json,sys; [print(r) for r in json.load(open(sys.argv[1]))[\"regions\"]]" "$PAPER" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "textedit: ok"
