#!/usr/bin/env bash
# Compares a fixed paper's PDF text and a fixed drawing's PNG hash.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [[ ! -x $BINTANA ]]; then
    echo "golden.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi
if ! command -v pdftotext >/dev/null 2>&1; then
    echo "golden: skipped (pdftotext not installed)"
    exit 0
fi
if ! command -v sha256sum >/dev/null 2>&1; then
    echo "golden: skipped (sha256sum not installed)"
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

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
"$BINTANA" "$ROOT/tests/golden" "$OUT"
pdftotext "$OUT/golden.pdf" "$OUT/golden.txt"
tr -s '[:space:]' ' ' < "$OUT/golden.txt" | sed 's/ $//' > "$OUT/golden.norm"
if ! diff -u "$ROOT/tests/golden/expected.txt" "$OUT/golden.norm"; then
    echo "golden: the PDF text changed" >&2
    exit 1
fi

# The drawing is held to what it draws, not to its bytes. A hash of the file
# held only on the machine that wrote it: the edge pixels are cairo's and
# pixman's antialiasing and the bytes are libpng's and zlib's, so Ubuntu
# 24.04's runner got another hash for the same picture. What does not move
# is the size and the colour inside each shape, away from its edges -- and
# the line's colour where it runs, at least half covered.
if ! command -v identify >/dev/null 2>&1; then
    echo "golden: the PNG skipped (ImageMagick not installed)"
    exit 0
fi
size=$(identify -format '%w %h' "$OUT/golden.png")
if [[ $size != "200 100" ]]; then
    echo "golden: the PNG is $size, not 200 100" >&2
    exit 1
fi
# probe X Y R,G,B MINALPHA WHAT
probe() {
    local got rgb alpha
    got=$(identify -format "%[fx:round(255*p{$1,$2}.r)],%[fx:round(255*p{$1,$2}.g)],%[fx:round(255*p{$1,$2}.b)] %[fx:round(255*p{$1,$2}.a)]" "$OUT/golden.png")
    rgb=${got% *}; alpha=${got#* }
    if [[ $rgb != "$3" || $alpha -lt $4 ]]; then
        echo "golden: the PNG's $5 at $1,$2 is $rgb alpha $alpha, not $3 alpha >= $4" >&2
        exit 1
    fi
}
probe  50 30 53,132,228 255 "rectangle"
probe 150 50 46,194,126 255 "circle"
probe 100 49 229,165,10 128 "line"
if [[ $(identify -format '%[fx:round(255*p{5,95}.a)]' "$OUT/golden.png") != 0 ]]; then
    echo "golden: the PNG's background at 5,95 is not transparent" >&2
    exit 1
fi
echo "golden: ok"
