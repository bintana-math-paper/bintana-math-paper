#!/usr/bin/env bash
# Renders the formula corpus with MathLayout and MathML, then a Firefox sheet.
#
#   ./tests/audit.sh [out-dir]
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
OUT=${1:-/tmp/math-audit}

if [[ ! -x $BINTANA ]]; then
    echo "audit.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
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

rm -rf "$OUT"
mkdir -p "$OUT"
"$BINTANA" "$ROOT/tests/audit" "$OUT"
echo "HTML: $OUT/audit.html"

if command -v firefox >/dev/null 2>&1; then
    PROFILE=$(mktemp -d)
    firefox --headless --no-remote --profile "$PROFILE" \
        --window-size=1400,6200 --screenshot="$OUT/audit.png" \
        "file://$OUT/audit.html" >/dev/null 2>&1 || true
    rm -rf "$PROFILE"
    if [[ -f $OUT/audit.png ]]; then
        echo "PNG: $OUT/audit.png"
    fi
fi
