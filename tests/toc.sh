#!/usr/bin/env bash
# A live table of contents: inserted from the menu, titled by its dialog and
# generated from the title and headings only.
#
# The entries are the title and every heading, each a link with its page at
# the right; a tagged region that is not a heading stays out.  The source is
# regenerated on open and on save, so the saved paper carries current links.
#
#   ./tests/toc.sh
set -euo pipefail

if [[ ${BINTANA_TOC_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_TOC_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "toc.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1; then
    echo "toc: skipped (xdotool not installed)"
    exit 0
fi

if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
    if [[ -d $(dirname "$ROOT")/bintana-qcalculate/build/lib ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-qcalculate/build/lib"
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

PAPER=$TMP/toc.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Informe",
  "regions": [
    { "type": "text", "style": "title", "source": "Informe", "page": 1, "x": 48, "y": 48, "width": 499, "height": 30 },
    { "type": "text", "style": "heading", "source": "Método", "page": 1, "x": 48, "y": 100, "width": 499, "height": 30 },
    { "type": "math", "source": "detalle := 1", "tag": "detalle", "page": 1, "x": 48, "y": 150, "width": 499, "height": 28 }
  ]
}
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar > "$TMP/app.log" 2>&1 &
PID=$!
sleep 4

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "toc: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

save() { xdotool mousemove 87 47 click 1; sleep 1.5; }

entry() {
    python3 -I - "$PAPER" "$1" <<'PY2'
import json, sys
doc = json.load(open(sys.argv[1]))
for region in doc["regions"]:
    if region.get("toc") is True:
        print(json.dumps(region.get(sys.argv[2]), ensure_ascii=False))
        break
else:
    print("none")
PY2
}

fail=0
# Insert > Table of contents.  The menu opens on its first item; Up wraps to
# the last one, which is the contents.
xdotool key alt+i; sleep 0.6
xdotool key Up Return; sleep 1
save

expect() {
    local got
    got=$(entry "$1")
    if [[ $got != "$2" ]]; then
        echo "toc: $3 ($1 is $got, want $2)" >&2
        fail=1
    fi
}
expect source '"**Contents**\n[Informe](#informe)\n[Método](#metodo)"' \
    "the table of contents was not generated"
expect tocTitle '"Contents"' "the heading was not saved"

# Double-click the contents and give it another heading.
xdotool mousemove 420 225 click --repeat 2 --delay 120 1; sleep 0.8
xdotool key ctrl+a; sleep 0.2
xdotool type --delay 60 'Contenido'; sleep 0.2
xdotool key Return; sleep 0.8
save
expect source '"**Contenido**\n[Informe](#informe)\n[Método](#metodo)"' \
    "the custom heading did not reach the source"
expect tocTitle '"Contenido"' "the custom heading was not saved"

if [[ $(entry source) == *detalle* ]]; then
    echo "toc: a tagged region that is not a heading entered the index" >&2
    fail=1
fi

if [[ $fail -ne 0 ]]; then
    cat "$PAPER" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "toc: ok"
