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
    if [[ -d $(dirname "$ROOT")/bintana-qalculate/build/lib ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-qalculate/build/lib"
    fi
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

actual=$(sha256sum "$OUT/golden.png" | cut -d' ' -f1)
expected=$(cat "$ROOT/tests/golden/expected.png.sha256")
if [[ $actual != "$expected" ]]; then
    echo "golden: the PNG hash changed (expected $expected, got $actual)" >&2
    exit 1
fi
echo "golden: ok"
