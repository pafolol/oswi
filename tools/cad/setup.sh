#!/bin/sh
set -eu
dir="$HOME/Library/Application Support/dev.oswi.desktop/cad"
mkdir -p "$dir"
[ -x "$dir/venv/bin/python" ] || uv venv --python 3.12 "$dir/venv"
VIRTUAL_ENV="$dir/venv" uv pip install "cadquery==2.8.0" "reportlab==4.4.4"
"$dir/venv/bin/python" -I -c "import cadquery, reportlab; print('CAD engine ready: CadQuery', cadquery.__version__)"
