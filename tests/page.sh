#!/usr/bin/env bash
# Captures the printed-page view with Widget.Capture(), on a private Xvfb
# display.  The app closes itself when the capture is done.
#
#   ./tests/page.sh <document.mpaper> <out-dir> [--inline=N]
set -euo pipefail

if [[ ${BINTANA_PAGE_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_PAGE_CHILD=1 "$0" "$@"
fi

if [[ $# -lt 2 ]]; then
    echo "usage: $0 <document.mpaper> <out-dir> [--inline=N]" >&2
    exit 2
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}
DOCUMENT=$1
OUT=$2

if [[ ! -x $GUI ]]; then
    echo "page.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if [[ ! -f $DOCUMENT ]]; then
    echo "page.sh: no document at $DOCUMENT" >&2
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

mkdir -p "$OUT"
EXTRA=${3:-}
"$GUI" "$ROOT" "$DOCUMENT" "--capture=$OUT" --page $EXTRA
ls -1 "$OUT"
