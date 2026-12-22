#!/usr/bin/env bash
# Checks the app and runs the calculation paper's tests.
#
#   ./tests/run.sh
#
# Every window script unsets WAYLAND_DISPLAY and sets GDK_BACKEND=x11 in its
# xvfb-run child: on a Wayland session GTK would otherwise open the window on
# the person's desktop even with DISPLAY pointed at Xvfb.
set -euo pipefail

# The suite asserts English UI text; the app ships a Spanish catalogue.
export LANGUAGE=C

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [[ ! -x $BINTANA ]]; then
    echo "run.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi

GIAC_LIB=${GIAC_LIB:-$(dirname "$ROOT")/bintana-giac-flow/build/lib}
if [[ ! -d $GIAC_LIB/giacflow ]]; then
    # The sibling's source tree is the JavaScript interface alone: the app
    # starts, with the step actions absent, without building anything.
    GIAC_LIB=$(dirname "$ROOT")/bintana-giac-flow/lib
fi
if [[ ! -d $GIAC_LIB/giacflow ]]; then
    GIAC_LIB=
fi

# `giacflow?` in project.btp is optional; the step actions are simply absent when
# the sibling is not there.
export BINTANA_LIB_PATH="$ROOT/lib${GIAC_LIB:+:$GIAC_LIB}${BINTANA_LIB_PATH:+:$BINTANA_LIB_PATH}"

"$BINTANA" check "$ROOT"
"$BINTANA" check "$ROOT/tests"
"$BINTANA" check "$ROOT/tests/ui"
"$BINTANA" test "$ROOT/tests"
"$ROOT/tests/menus.sh"

"$ROOT/tests/golden.sh"
"$ROOT/tests/parity.sh"

if command -v xvfb-run >/dev/null 2>&1; then
    "$ROOT/tests/ui.sh"
else
    echo "ui: skipped (xvfb-run not installed)"
fi

# **The scripts that click at fixed window coordinates**, measured on one
# developer's machine. Another machine's fonts give the window, and so the
# page's centre, another width, and a click lands somewhere else: Ubuntu
# 24.04's runner copied "1" where "1 + 2" was meant (clipboard.sh, which now
# places its caret with keys). Until each places its pointer from the window
# itself, `MATH_PIXEL_SCRIPTS=skip` leaves them out -- CI sets it -- and they
# run everywhere else, as they always did.
pixel() {
    if [[ ${MATH_PIXEL_SCRIPTS:-run} == skip ]]; then
        echo "$(basename "$1" .sh): skipped (clicks at fixed coordinates; MATH_PIXEL_SCRIPTS=skip)"
    else
        "$1"
    fi
}

if command -v xvfb-run >/dev/null 2>&1 && command -v xdotool >/dev/null 2>&1; then
    "$ROOT/tests/clipboard.sh"
    pixel "$ROOT/tests/typing.sh"
    "$ROOT/tests/editing.sh"
    pixel "$ROOT/tests/conversion.sh"
    "$ROOT/tests/welcome.sh"
    "$ROOT/tests/pages.sh"
    "$ROOT/tests/split.sh"
    pixel "$ROOT/tests/drop.sh"
    pixel "$ROOT/tests/paste.sh"
    "$ROOT/tests/pdf.sh"
    "$ROOT/tests/watermark.sh"
    "$ROOT/tests/check.sh"
    pixel "$ROOT/tests/textedit.sh"
    pixel "$ROOT/tests/definition.sh"
    pixel "$ROOT/tests/multiselect.sh"
    pixel "$ROOT/tests/complete.sh"
else
    echo "clipboard: skipped (xvfb-run or xdotool not installed)"
    echo "typing: skipped (xvfb-run or xdotool not installed)"
    echo "editing: skipped (xvfb-run or xdotool not installed)"
    echo "textedit: skipped (xvfb-run or xdotool not installed)"
    echo "definition: skipped (xvfb-run or xdotool not installed)"
    echo "snap: skipped (xvfb-run or xdotool not installed)"
    echo "welcome: skipped (xvfb-run or xdotool not installed)"
    echo "pages: skipped (xvfb-run or xdotool not installed)"
    echo "split: skipped (xvfb-run or xdotool not installed)"
    echo "drop: skipped (xvfb-run or xdotool not installed)"
    echo "paste: skipped (xvfb-run, xdotool, xclip or ImageMagick not installed)"
    echo "pdf: skipped (xvfb-run not installed)"
    echo "watermark: skipped (xvfb-run not installed)"
fi
