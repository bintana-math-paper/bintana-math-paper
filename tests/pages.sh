#!/usr/bin/env bash
# The Pages tab: a thumbnail per page, and the page a thumbnail opens is the
# one marked.  `--check-pages` opens a multi-page paper, builds the tab,
# visits a page and asserts the mark -- including a scroll that lands exactly
# on a fractional page top, where the rounding of ScrollY used to answer the
# page before.
#
#   ./tests/pages.sh
set -euo pipefail

if [[ ${BINTANA_PAGES_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_PAGES_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}
PAPER=$ROOT/examples/plane.mpaper

if [[ ! -x $GUI ]]; then
    echo "pages.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if [[ ! -f $PAPER ]]; then
    echo "pages.sh: no $PAPER" >&2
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

# A private HOME keeps the person's sidebar preference and recent list out.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

LOG=$TMP/pages.log
STATUS=0
timeout 60 "$GUI" "$ROOT" "$PAPER" --no-sidebar --check-pages \
    > "$LOG" 2>&1 || STATUS=$?

if [[ $STATUS -ne 0 ]] || grep -q "FAILED" "$LOG"; then
    echo "pages: FAILED (app exit $STATUS)" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

if ! grep -q "a scroll exactly at a page top is that page: 3 ok" "$LOG"; then
    echo "pages: the page boundary was not checked" >&2
    cat "$LOG" >&2 || true
    exit 1
fi

echo "pages: $(grep -c ' ok$' "$LOG") assertions ok"
