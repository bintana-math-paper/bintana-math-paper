#!/usr/bin/env bash
# The parity corpus: the engine reproduces the answers frozen in
# tests/parity/engine.json, case by case.  tests/parity/qalculate.json is
# Qalculate 5.9.0's, frozen before Numeric answered `=` (phase 3), for
# judge.py --against.
#
#   ./tests/parity.sh                 # check against the frozen answers
#   ./tests/parity.sh run out.json    # write this engine's answers
#   ./tests/parity.sh update          # review the differences, then freeze
#
# The papers it evaluates are tests/parity/papers.txt, not every file in
# examples/: a paper still being written does not break the suite, and an
# example enters the corpus when it is listed and its answers are frozen.
#
# A difference is printed with the case.  Whether an answer is right is
# another question, asked of the independent references by
# tests/parity/judge.py (python3 with mpmath and sympy):
#
#   python3 tests/parity/judge.py tests/parity/engine.json --show wrong
#   python3 tests/parity/judge.py out.json --against tests/parity/qalculate.json
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [[ ! -x $BINTANA ]]; then
    echo "parity.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi

if [[ -z ${BINTANA_LIB_PATH:-} ]]; then
    export BINTANA_LIB_PATH="$ROOT/lib"
    # GiAC answers the calculus when its server is built (the giacflow library)
    if [[ -d $(dirname "$ROOT")/bintana-giac-flow/build/lib/giacflow ]]; then
        BINTANA_LIB_PATH="$BINTANA_LIB_PATH:$(dirname "$ROOT")/bintana-giac-flow/build/lib"
    fi
fi

if [[ ${1:-} == run ]]; then
    exec "$BINTANA" "$ROOT/tests/parity" run "$ROOT" "${2:?parity.sh run <out.json>}"
fi
if [[ ${1:-} == update ]]; then
    exec "$BINTANA" "$ROOT/tests/parity" run "$ROOT" "$ROOT/tests/parity/engine.json"
fi
exec "$BINTANA" "$ROOT/tests/parity" check "$ROOT" "$ROOT/tests/parity/engine.json"
