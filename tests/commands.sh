#!/usr/bin/env bash
# Commands by name, without clicking their pixels: `--invoke=select:1,...`
# selects a region and calls its menu or button handler, `--save=<file>`
# writes the paper after the commands and closes.
#
#   ./tests/commands.sh
set -euo pipefail

if [[ ${BINTANA_COMMANDS_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_COMMANDS_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "commands.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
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

PAPER=$TMP/commands.mpaper
OUT=$TMP/out.mpaper
cat > "$PAPER" <<'JSON'
{
  "format": "bintana-mathpaper/1",
  "title": "Commands test",
  "precision": 10,
  "margin": 48,
  "regions": [
    { "type": "text", "source": "Commands test", "style": "title" },
    { "type": "math", "source": "(x + 1)^2 =" },
    { "type": "math", "source": "x^2 - 1 =" },
    { "type": "plot", "expression": "x^2 + y^2 <= 4, y >= x",
      "xmin": -3, "xmax": 3, "ymin": -3, "ymax": 3, "equal": true }
  ]
}
JSON

LOG=$TMP/run.log
if ! timeout 60 "$GUI" "$ROOT" "$PAPER" --no-sidebar \
        --invoke=select:1,MnuMathExpand_Click,select:2,MnuMathFactor_Click,select:3,MnuCtxIntegralY_Click \
        --save="$OUT" > "$LOG" 2>&1; then
    echo "commands: the invocation failed" >&2
    cat "$LOG" >&2 || true
    exit 1
fi
python3 - "$OUT" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
sources = [r.get("source", "") for r in d.get("regions", [])]
assert "expand((x + 1)^2) =" in sources, sources
assert "factor(x^2 - 1) =" in sources, sources
assert any(s.startswith("integrate(integrate(1, ") and s.endswith(", x) =")
           for s in sources), sources
PY

BAD=$TMP/bad.log
if timeout 60 "$GUI" "$ROOT" "$PAPER" --no-sidebar \
        --invoke=NoSuchCommand_ > "$BAD" 2>&1; then
    echo "commands: an unknown command should fail" >&2
    exit 1
fi
if ! grep -q "no command NoSuchCommand_" "$BAD"; then
    echo "commands: the unknown command was not named" >&2
    cat "$BAD" >&2 || true
    exit 1
fi

echo "commands: ok"
