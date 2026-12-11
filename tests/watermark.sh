#!/usr/bin/env bash
# A PDF with somebody's name on it, written without the window: --pdf=<file>
# with --watermark=<text> (and its repeat, gap, angle, opacity and size)
# lays a mark over the paper's own, for a copy per student.  pdftotext reads
# the name back; the paper is not changed; a flag that is not a number is
# status 2 with a line on the console.
#
#   ./tests/watermark.sh
set -euo pipefail

if [[ ${BINTANA_WATERMARK_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_WATERMARK_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "watermark.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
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

TMP=$(mktemp -d)
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

PAPER=$TMP/exam.mpaper
cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Exam", "precision": 10,
  "regions": [
    { "type": "text", "source": "Exam", "style": "title" },
    { "type": "math", "source": "2 + 2 =" }
  ] }
JSON
BEFORE=$(cksum < "$PAPER")

run() { timeout 60 "$GUI" "$ROOT" "$PAPER" --no-sidebar "$@" > "$TMP/app.log" 2>&1; }

# One copy for each student; the name is in the file, tiled and not tiled.
for name in "Ana Garcia" "Luis Perez"; do
    out="$TMP/${name// /_}.pdf"
    if ! run --pdf="$out" --watermark="$name" --watermark-repeat \
             --watermark-gap=30 --watermark-size=24 --watermark-opacity=20 \
             --watermark-angle=0; then
        echo "watermark: the run for $name failed" >&2
        cat "$TMP/app.log" >&2 || true
        exit 1
    fi
    if [[ ! -s $out ]]; then
        echo "watermark: no file for $name" >&2
        cat "$TMP/app.log" >&2 || true
        exit 1
    fi
done
if command -v pdftotext >/dev/null 2>&1; then
    for name in "Ana Garcia" "Luis Perez"; do
        out="$TMP/${name// /_}.pdf"
        n=$(pdftotext "$out" - 2>/dev/null | grep -c "$name" || true)
        if [[ $n -lt 3 ]]; then
            echo "watermark: '$name' is in the PDF $n times, expected a tiled mark" >&2
            exit 1
        fi
    done
    if pdftotext "$TMP/Ana_Garcia.pdf" - 2>/dev/null | grep -q "Luis Perez"; then
        echo "watermark: another student's name is in the PDF" >&2
        exit 1
    fi
fi

# The paper itself is not touched, and a plain export has no name.
if [[ $(cksum < "$PAPER") != "$BEFORE" ]]; then
    echo "watermark: the paper was changed" >&2
    exit 1
fi
run --pdf="$TMP/plain.pdf"
if command -v pdftotext >/dev/null 2>&1 &&
   pdftotext "$TMP/plain.pdf" - 2>/dev/null | grep -q "Ana"; then
    echo "watermark: a plain export carries a name" >&2
    exit 1
fi

# A flag that is not a number: status 2 and a line saying which.
set +e
run --pdf="$TMP/bad.pdf" --watermark-gap=wide
status=$?
set -e
if [[ $status -ne 2 ]] || ! grep -q "watermark-gap needs a number" "$TMP/app.log"; then
    echo "watermark: a bad flag gave status $status" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
if [[ -e $TMP/bad.pdf ]]; then
    echo "watermark: a bad flag still wrote a file" >&2
    exit 1
fi

# A file that cannot be written: status 1.
set +e
run --pdf="$TMP/no/such/dir/out.pdf" --watermark="Ana"
status=$?
set -e
if [[ $status -ne 1 ]]; then
    echo "watermark: an unwritable file gave status $status" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

echo "watermark: ok"
