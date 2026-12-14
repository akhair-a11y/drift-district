#!/usr/bin/env bash
# Rebuilds the Blender-made car model(s) and the files the game loads.
#   tools/blender/build.sh            -> assets/models/ayan-gt.glb + src/game/models/ayan-gt.glb.js
#   tools/blender/build.sh preview    -> also renders assets/models/ayan-gt-preview-*.png (Cycles, CPU, ~1 min)
# Needs Blender 4.0 on the PATH (Ubuntu: apt install blender python3-numpy).
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp="$(mktemp -d)"
if [ "${1:-}" = "preview" ]; then
  blender -b --factory-startup -P tools/blender/ayan_gt.py -- "$tmp/ayan-gt.glb" "$PWD/assets/models/ayan-gt-preview.png" 1280 front,rear,side | grep '^MODEL'
else
  blender -b --factory-startup -P tools/blender/ayan_gt.py -- "$tmp/ayan-gt.glb" | grep '^MODEL'
fi
node tools/blender/pack-glb.mjs "$tmp/ayan-gt.glb" ayan-gt
rm -rf "$tmp"
