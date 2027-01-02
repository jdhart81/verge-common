#!/bin/sh
# One region from download to finished landscapes (docs/READY_LANDSCAPES.md). Safe to run again.
#   region.sh <region, 4 digits> <work folder> [jobs]
set -eu
R=$1; W=$2; J=${3:-2}; here=$(cd "$(dirname "$0")" && pwd)
[ -f "$W/out/$R.index.json" ] && { echo "$R: already drawn"; exit 0; }
mkdir -p "$W/dl/$R" "$W/in" "$W/out" "$W/tiles/$R"
file=$(awk -v r="_${R}_HU4_" 'index($1, r) { print $1 }' "$W/vpu.txt" | tail -1)
[ -n "$file" ] || { echo "$R: no file" >&2; exit 1; }
curl -fsS --retry 5 -o "$W/dl/$R.zip" "https://prd-tnm.s3.amazonaws.com/$file"
unzip -q -o "$W/dl/$R.zip" -d "$W/dl/$R"; rm "$W/dl/$R.zip"
python3 "$here/read-region.py" "$W/dl/WBD_National_GDB.gdb" "$W/dl/$R"/*.gdb "$R" "$W/in/$R.ndjson.gz"
rm -r "$W/dl/$R"
node "$here/draw-region.mjs" "$W/in/$R.ndjson.gz" "$W/out" "$W/tiles/$R" "$W/in/ecoregions.json" "$J"
mv "$W/in/$R.water.json" "$W/out/"
rm -r "$W/in/$R.ndjson.gz" "$W/tiles/$R"
