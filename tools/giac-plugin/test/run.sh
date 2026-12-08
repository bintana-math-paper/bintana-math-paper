#!/bin/sh
# Runs the plugin's own tests against a runtime.
#
#   BINTANA=/path/to/bintana ./test/run.sh
#
# The test project's `uses` resolves `lib/giac` first, so the built library
# directory is linked there and nothing is installed.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
BINTANA=${BINTANA:-bintana}

if [ ! -f "$HERE/../build/lib/giac/giac.so" ]; then
    echo "build the plugin first: ./build.sh" >&2
    exit 2
fi
mkdir -p "$HERE/lib"
ln -sfn ../../build/lib/giac "$HERE/lib/giac"

"$BINTANA" check "$HERE"
"$BINTANA" test "$HERE"
