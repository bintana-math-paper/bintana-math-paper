#!/usr/bin/env bash
# The calculation paper's costs, measured with no display.
#
#   ./tests/perf.sh
#   BINTANA=/usr/bin/bintana ./tests/perf.sh
#
# It runs tests/perf as a `main` project: compiled closures, a paper's pass
# and its 3D scenes, Plot3D's JavaScript over a painter that draws nothing,
# the PDF, and each solve and ODE path with the Qalculate.Eval calls it makes.
# The numbers are for comparing a change on the same machine and build; they
# are not a promise.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [[ ! -x $BINTANA ]]; then
    echo "perf.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi

if [[ -z ${QALCULATE_LIB:-} && -d $(dirname "$ROOT")/bintana-qalculate/build/lib ]]; then
    QALCULATE_LIB=$(dirname "$ROOT")/bintana-qalculate/build/lib
fi

# GiAC answers the calculus and dsolve when its server is built
GIAC_LIB=${GIAC_LIB:-$(dirname "$ROOT")/bintana-giac-flow/build/lib}
[[ -d $GIAC_LIB/giacflow ]] || GIAC_LIB=
export BINTANA_LIB_PATH="$ROOT/lib${GIAC_LIB:+:$GIAC_LIB}${QALCULATE_LIB:+:$QALCULATE_LIB}${BINTANA_LIB_PATH:+:$BINTANA_LIB_PATH}"

exec "$BINTANA" "$ROOT/tests/perf"
