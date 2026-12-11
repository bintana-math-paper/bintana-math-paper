#!/usr/bin/env bash
# A paper checked without the window: --check evaluates it, names every
# region error (and every region dropped on open) and exits 1 when there is
# one.  A clean paper prints "ok: <paper>" and exits 0.
#
#   ./tests/check.sh
set -euo pipefail

if [[ ${BINTANA_CHECK_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_CHECK_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "check.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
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

GOOD=$TMP/good.mpaper
BAD=$TMP/bad.mpaper
cat > "$GOOD" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "A good paper",
  "precision": 10, "margin": 48,
  "regions": [
    { "type": "math", "source": "mass := 2 kg" },
    { "type": "math", "source": "mass * 3 = " }
  ] }
JSON
cat > "$BAD" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "A bad paper",
  "precision": 10, "margin": 48,
  "regions": [
    { "type": "text", "source": "A bad paper", "style": "title" },
    { "type": "matrix", "source": "1, 2\n3" },
    { "type": "not-a-region" }
  ] }
JSON

OUT=$TMP/good.log
if ! timeout 40 "$GUI" "$ROOT" "$GOOD" --no-sidebar --check \
        > "$OUT" 2>&1; then
    echo "check: a clean paper failed" >&2
    cat "$OUT" >&2 || true
    exit 1
fi
if ! grep -q "^ok:" "$OUT"; then
    echo "check: no ok line for a clean paper" >&2
    cat "$OUT" >&2 || true
    exit 1
fi

OUT=$TMP/bad.log
STATUS=0
timeout 40 "$GUI" "$ROOT" "$BAD" --no-sidebar --check > "$OUT" 2>&1 || STATUS=$?
if [[ $STATUS -ne 1 ]]; then
    echo "check: a bad paper exited $STATUS, not 1" >&2
    cat "$OUT" >&2 || true
    exit 1
fi
if ! grep -q "Region 2 (Matrix):" "$OUT"; then
    echo "check: the matrix error was not named" >&2
    cat "$OUT" >&2 || true
    exit 1
fi
if ! grep -q "dropped on open" "$OUT"; then
    echo "check: the dropped region was not named" >&2
    cat "$OUT" >&2 || true
    exit 1
fi

echo "check: ok"
