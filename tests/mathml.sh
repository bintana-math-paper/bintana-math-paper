#!/usr/bin/env bash
# Exports a paper as MathML HTML and, when Firefox is installed, renders it.
#
#   ./tests/mathml.sh [document.mpaper] [out.html]
set -euo pipefail

if [[ ${BINTANA_MATHML_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_MATHML_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}
DOCUMENT=${1:-$ROOT/tests/mathml.mpaper}
OUT=${2:-/tmp/mathml-formulas.html}

if [[ ! -x $GUI ]]; then
    echo "mathml.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if [[ ! -f $DOCUMENT ]]; then
    echo "mathml.sh: no document at $DOCUMENT" >&2
    exit 2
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

mkdir -p "$(dirname "$OUT")"
"$GUI" "$ROOT" "$DOCUMENT" "--mathml=$OUT"
echo "HTML: $OUT"

if command -v firefox >/dev/null 2>&1; then
    PNG=${OUT%.html}.png
    PROFILE=$(mktemp -d)
    firefox --headless --no-remote --profile "$PROFILE" \
        --window-size=1200,2000 --screenshot="$PNG" "file://$OUT" \
        >/dev/null 2>&1 || true
    rm -rf "$PROFILE"
    if [[ -f $PNG ]]; then
        echo "PNG: $PNG"
    fi
fi
