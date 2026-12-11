#!/usr/bin/env bash
# Checks the app and runs the calculation paper's tests.
#
#   ./tests/run.sh
#
# The app needs the qalculate library.  `QALCULATE_LIB` names its build or
# install directory; by default the sibling bintana-qalculate checkout's build
# library is used when it exists, and an installed one otherwise.
#
# Every window script unsets WAYLAND_DISPLAY and sets GDK_BACKEND=x11 in its
# xvfb-run child: on a Wayland session GTK would otherwise open the window on
# the person's desktop even with DISPLAY pointed at Xvfb.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [[ ! -x $BINTANA ]]; then
    echo "run.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi

if [[ -z ${QALCULATE_LIB:-} && -d $(dirname "$ROOT")/bintana-qalculate/build/lib ]]; then
    QALCULATE_LIB=$(dirname "$ROOT")/bintana-qalculate/build/lib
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
export BINTANA_LIB_PATH="$ROOT/lib${GIAC_LIB:+:$GIAC_LIB}${QALCULATE_LIB:+:$QALCULATE_LIB}${BINTANA_LIB_PATH:+:$BINTANA_LIB_PATH}"

"$BINTANA" check "$ROOT"
"$BINTANA" check "$ROOT/tests"
"$BINTANA" test "$ROOT/tests"
"$ROOT/tests/menus.sh"

"$ROOT/tests/golden.sh"
"$ROOT/tests/parity.sh"

if command -v xvfb-run >/dev/null 2>&1 && command -v xdotool >/dev/null 2>&1; then
    "$ROOT/tests/clipboard.sh"
    "$ROOT/tests/typing.sh"
    "$ROOT/tests/editing.sh"
    "$ROOT/tests/conversion.sh"
    "$ROOT/tests/equation.sh"
    "$ROOT/tests/document.sh"
    "$ROOT/tests/resultformat.sh"
    "$ROOT/tests/textstyle.sh"
    "$ROOT/tests/undo.sh"
    "$ROOT/tests/unsaved.sh"
    "$ROOT/tests/untitled.sh"
    "$ROOT/tests/welcome.sh"
    "$ROOT/tests/pages.sh"
    "$ROOT/tests/split.sh"
    "$ROOT/tests/drop.sh"
    "$ROOT/tests/paste.sh"
    "$ROOT/tests/pdf.sh"
    "$ROOT/tests/watermark.sh"
    "$ROOT/tests/check.sh"
    "$ROOT/tests/textedit.sh"
    "$ROOT/tests/tags.sh"
    "$ROOT/tests/toc.sh"
    "$ROOT/tests/palette.sh"
    "$ROOT/tests/definition.sh"
    "$ROOT/tests/snap.sh"
    "$ROOT/tests/plot3d.sh"
    "$ROOT/tests/multiselect.sh"
    "$ROOT/tests/complete.sh"
    "$ROOT/tests/group.sh"
    "$ROOT/tests/example.sh"
    "$ROOT/tests/xlsx.sh"
else
    echo "clipboard: skipped (xvfb-run or xdotool not installed)"
    echo "typing: skipped (xvfb-run or xdotool not installed)"
    echo "editing: skipped (xvfb-run or xdotool not installed)"
    echo "conversion: skipped (xvfb-run or xdotool not installed)"
    echo "equation: skipped (xvfb-run or xdotool not installed)"
    echo "document: skipped (xvfb-run or xdotool not installed)"
    echo "resultformat: skipped (xvfb-run or xdotool not installed)"
    echo "textstyle: skipped (xvfb-run or xdotool not installed)"
    echo "textedit: skipped (xvfb-run or xdotool not installed)"
    echo "tags: skipped (xvfb-run or xdotool not installed)"
    echo "toc: skipped (xvfb-run or xdotool not installed)"
    echo "palette: skipped (xvfb-run or xdotool not installed)"
    echo "definition: skipped (xvfb-run or xdotool not installed)"
    echo "snap: skipped (xvfb-run or xdotool not installed)"
    echo "undo: skipped (xvfb-run or xdotool not installed)"
    echo "unsaved: skipped (xvfb-run or xdotool not installed)"
    echo "untitled: skipped (xvfb-run or xdotool not installed)"
    echo "welcome: skipped (xvfb-run or xdotool not installed)"
    echo "pages: skipped (xvfb-run or xdotool not installed)"
    echo "split: skipped (xvfb-run or xdotool not installed)"
    echo "drop: skipped (xvfb-run or xdotool not installed)"
    echo "paste: skipped (xvfb-run, xdotool, xclip or ImageMagick not installed)"
    echo "pdf: skipped (xvfb-run not installed)"
    echo "watermark: skipped (xvfb-run not installed)"
    echo "plot3d: skipped (xvfb-run or xdotool not installed)"
fi
