#!/usr/bin/env bash
# An .xlsx dropped on the sheet becomes a data region: its first sheet is
# read and its first row is the header.  The saved document is the assertion.
#
#   ./tests/xlsx.sh
set -euo pipefail

if [[ ${BINTANA_XLSX_CHILD:-} != 1 ]]; then
    exec xvfb-run -a -s "-screen 0 1440x900x24" \
        env -u WAYLAND_DISPLAY GDK_BACKEND=x11 BINTANA_XLSX_CHILD=1 "$0" "$@"
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}
GUI=${BINTANA_GUI:-$(dirname "$BINTANA")/bintana-gui}

if [[ ! -x $GUI ]]; then
    echo "xlsx.sh: no bintana-gui at $GUI -- set BINTANA_GUI=<path>" >&2
    exit 2
fi
if ! command -v xdotool >/dev/null 2>&1 || ! command -v zip >/dev/null 2>&1; then
    echo "xlsx: skipped (xdotool or zip not installed)"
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

TMP=$(mktemp -d)
PID=""
cleanup() {
    if [[ -n $PID ]]; then
        kill "$PID" 2>/dev/null || true
        wait "$PID" 2>/dev/null || true
    fi
    rm -rf "$TMP"
}
trap cleanup EXIT

# A minimal workbook: inline strings, two numeric rows, one sheet.
mkdir -p "$TMP/book/_rels" "$TMP/book/xl/_rels" "$TMP/book/xl/worksheets"
cat > "$TMP/book/[Content_Types].xml" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>
XML
cat > "$TMP/book/_rels/.rels" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>
XML
cat > "$TMP/book/xl/workbook.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets>
</workbook>
XML
cat > "$TMP/book/xl/_rels/workbook.xml.rels" <<'XML'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>
XML
cat > "$TMP/book/xl/worksheets/sheet1.xml" <<'XML'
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

XLSX=$TMP/table.xlsx
( cd "$TMP/book" && zip -qr "$XLSX" . )

PAPER=$TMP/paper.mpaper
cat > "$PAPER" <<'JSON'
{ "format": "bintana-mathpaper/1", "title": "Spreadsheet test",
  "precision": 10,
  "margins": { "top": 48, "right": 48, "bottom": 48, "left": 48 },
  "regions": [
    { "type": "text", "style": "title", "source": "Spreadsheet test" }
  ] }
JSON

"$GUI" "$ROOT" "$PAPER" --no-sidebar --drop="$XLSX" > "$TMP/app.log" 2>&1 &
PID=$!
sleep 7

if ! xdotool search --name "Math Papper" >/dev/null 2>&1; then
    echo "xlsx: the app window did not appear" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi

# Save through the toolbar.
xdotool mousemove 96 47 click 1; sleep 1.5

if ! python3 -I - "$PAPER" <<'PY2'
import json, sys
regions = json.load(open(sys.argv[1]))["regions"]
data = [r for r in regions if r.get("type") == "data"]
if len(data) != 1:
    raise SystemExit("expected one data region, got %d" % len(data))
source = data[0].get("source", "")
if "x,y" not in source or "1,2" not in source or "3,4" not in source:
    raise SystemExit("the sheet was not imported: %r" % source)
PY2
then
    echo "xlsx: the sheet did not reach the data region" >&2
    cat "$TMP/app.log" >&2 || true
    exit 1
fi
echo "xlsx: ok"
