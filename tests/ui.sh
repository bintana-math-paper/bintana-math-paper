#!/usr/bin/env bash
# The window's in-process integration tests: the real PaperForm is started by
# the test project in tests/ui and Driver.js drives its real widgets, menus and
# dialogs without screen coordinates.
#
#   ./tests/ui.sh
set -euo pipefail

if [[ ${BINTANA_UI_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 LANGUAGE=C BINTANA_UI_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "ui.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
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
export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
export XDG_CACHE_HOME="$TMP/cache"
export MATH_UI_SCRATCH="$TMP/scratch"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$MATH_UI_SCRATCH"

# A minimal workbook for the xlsx phase: inline strings, two numeric rows,
# one sheet, zipped into the scratch directory when zip is installed.
if command -v zip >/dev/null 2>&1; then
    BOOK=$TMP/book
    mkdir -p "$BOOK/_rels" "$BOOK/xl/_rels" "$BOOK/xl/worksheets"
    cat > "$BOOK/[Content_Types].xml" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>
XML
    cat > "$BOOK/_rels/.rels" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>
XML
    cat > "$BOOK/xl/workbook.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets>
</workbook>
XML
    cat > "$BOOK/xl/_rels/workbook.xml.rels" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>
XML
    cat > "$BOOK/xl/worksheets/sheet1.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>x</t></is></c>
      <c r="B1" t="inlineStr"><is><t>y</t></is></c>
    </row>
    <row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>2</v></c></row>
    <row r="3"><c r="A3"><v>3</v></c><c r="B3"><v>4</v></c></row>
  </sheetData>
</worksheet>
XML
    (cd "$BOOK" && zip -qr "$MATH_UI_SCRATCH/table.xlsx" .)
    export MATH_UI_XLSX="$MATH_UI_SCRATCH/table.xlsx"
fi

LOG=$TMP/ui.log
if ! timeout 120 "$GUI" "$ROOT/tests/ui" > "$LOG" 2>&1; then
    cat "$LOG" >&2
    exit 1
fi
grep -v '^MESA-EGL:\|^MESA: info:\|^Note: \|^[0-9]\+ passed, ' "$LOG" || true
if grep -q '^FAIL ' "$LOG"; then
    exit 1
fi
summary=$(grep -E '^[0-9]+ passed, [0-9]+ failed' "$LOG" | tail -n 1)
echo "ui: ${summary:-no summary}"
