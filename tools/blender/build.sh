#!/usr/bin/env bash
# Rebuilds the Blender-made car models and the files the game loads.
#   tools/blender/build.sh                  -> every model: assets/models/<name>.glb + src/game/models/<name>.glb.js
#   tools/blender/build.sh sedan            -> just that one (names: ayan-gt, bike, or any spec in tools/blender/cars/ or tools/blender/heavy/)
#   tools/blender/build.sh preview [names]  -> also renders assets/models/<name>-preview-*.png (Cycles, CPU, ~30 s each)
# Needs Blender 4.0 on the PATH (Ubuntu: apt install blender python3-numpy).
set -euo pipefail
cd "$(dirname "$0")/../.."
preview=""
if [ "${1:-}" = "preview" ]; then preview=1; shift; fi
names=("$@")
if [ ${#names[@]} -eq 0 ]; then
  names=(ayan-gt bike)
  for f in tools/blender/cars/*.py tools/blender/heavy/*.py; do names+=("$(basename "$f" .py)"); done
fi
LODS="sedan suv super van"   # the cars that park (src/game/24-parked.js) also get a far-away version: <name>-lod
tmp="$(mktemp -d)"
for n in "${names[@]}"; do
  if [ "$n" = "ayan-gt" ]; then args=(-P tools/blender/ayan_gt.py -- "$tmp/$n.glb")
  elif [ "$n" = "bike" ]; then args=(-P tools/blender/bike.py -- "$tmp/$n.glb")
  elif [ -f "tools/blender/heavy/$n.py" ]; then args=(-P tools/blender/heavy_kit.py -- "$n" "$tmp/$n.glb")
  else args=(-P tools/blender/car_kit.py -- "$n" "$tmp/$n.glb"); fi
  if [ -n "$preview" ]; then args+=("$PWD/assets/models/$n-preview.png" 1280 front,rear,side); fi
  blender -b --factory-startup "${args[@]}" | grep '^MODEL'
  node tools/blender/pack-glb.mjs "$tmp/$n.glb" "$n"
  if [[ " $LODS " == *" $n "* ]]; then   # the far-away version for parked cars (lod.py)
    blender -b --factory-startup -P tools/blender/lod.py -- "$tmp/$n.glb" "$tmp/$n-lod.glb" 900 | grep '^LOD'
    node tools/blender/pack-glb.mjs "$tmp/$n-lod.glb" "$n-lod"
  fi
done
rm -rf "$tmp"
