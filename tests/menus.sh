#!/usr/bin/env bash
# Every menu item in a form names a handler in its script.
#
#   ./tests/menus.sh
#
# A menu item is a child with a name and a text; a submenu has children and
# is dispatched by them.  The window died silently more than once because an
# item's `Name_Click` had gone away with a refactor, so this is part of
# `run.sh`.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)

python3 - "$ROOT" <<'PY'
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1])
forms = sorted(root.glob("*.form"))
missing = []
for form in forms:
    try:
        data = json.loads(form.read_text())
    except Exception as error:
        missing.append(f"{form.name}: not JSON ({error})")
        continue
    script = form.with_suffix(".js")
    if not script.exists():
        continue
    text = script.read_text()

    def walk(node):
        if isinstance(node, dict):
            if "name" in node and "text" in node and "children" not in node:
                name = node["name"]
                if not re.search(r"\b" + re.escape(name) + r"_Click\s*\(", text):
                    missing.append(f"{form.name}: {name} has no {name}_Click")
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)

for line in missing:
    print("menus: " + line, file=sys.stderr)
if missing:
    sys.exit(1)
print(f"menus: ok ({len(forms)} forms)")
PY
