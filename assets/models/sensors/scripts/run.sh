#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
exec /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/build.py -- "$1"
