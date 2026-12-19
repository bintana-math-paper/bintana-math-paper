#!/usr/bin/env bash
# A paper written without the window: --pdf=<file> evaluates, writes and
# closes.  pdftotext, when installed, reads the title back.
#
#   ./tests/pdf.sh
set -euo pipefail

if [[ ${BINTANA_PDF_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 LANGUAGE=C BINTANA_PDF_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "pdf.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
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
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

PAPER=$TMP/headless.mpaper
OUT=$TMP/headless.pdf
cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Headless PDF",
  "precision": 10, "margin": 48,
  "regions": [
    { "type": "text", "source": "Headless PDF", "style": "title" },
    { "type": "math", "source": "mass := 2 kg" },
    { "type": "math", "source": "mass * 3 = " }
  ] }
JSON

if ! timeout 40 "$GUI" "$ROOT" "$PAPER" --no-sidebar --pdf="$OUT" \
        > "$TMP/app.log" 2>&1; then
    echo "pdf: the headless run failed" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if [[ ! -s $OUT ]]; then
    echo "pdf: no file was written" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if command -v pdftotext >/dev/null 2>&1; then
    if ! pdftotext "$OUT" - 2>/dev/null | grep -q "Headless PDF"; then
        echo "pdf: the title is not in the PDF" >&2
        exit 1
    fi
fi

# A function GiAC worked out, plotted: the pass is a worker's (EvalTask),
# which has GiAC only by importing giacflow, and the window plots the
# solution it answers.  Without giacflow there is no dsolve to plot.
giac=""
IFS=: read -ra dirs <<< "$BINTANA_LIB_PATH"
for dir in "${dirs[@]}"; do
    [[ -d $dir/giacflow ]] && giac=1
done
if [[ -n $giac ]]; then
    PAPER=$TMP/worked.mpaper
    OUT=$TMP/worked.pdf
    cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Worked plot",
  "precision": 10, "margin": 48,
  "regions": [
    { "type": "math", "source": "Y(x) := dsolve(diff(y, x) = y, 1, 0)" },
    { "type": "math", "source": "Y(1) = " },
    { "type": "plot", "curves": [{ "kind": "function", "f": "Y(x)" }], "xmin": 0, "xmax": 1 }
  ] }
JSON
    if ! timeout 60 "$GUI" "$ROOT" "$PAPER" --no-sidebar --pdf="$OUT" \
            > "$TMP/worked.log" 2>&1 || [[ ! -s $OUT ]]; then
        echo "pdf: the worked-plot run failed" >&2
        cat "$TMP/worked.log" >&2 || true
        exit 1
    fi
    if command -v pdftotext >/dev/null 2>&1; then
        text=$(pdftotext "$OUT" - 2>/dev/null)
        if ! grep -q "2.71828" <<< "$text"; then
            echo "pdf: Y(1) is not e: $(tr '\n' ' ' <<< "$text" | cut -c1-300)" >&2
            exit 1
        fi
        if grep -q "No numeric values" <<< "$text"; then
            echo "pdf: the plot of a dsolve function has no values (the worker had no GiAC)" >&2
            exit 1
        fi
    fi
fi

echo "pdf: ok"
