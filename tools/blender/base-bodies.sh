#!/usr/bin/env bash
# Rebuilds the cartoon base bodies and their hair (R6, Settings > Graphics > Character model > BASE).
#   tools/blender/base-bodies.sh            -> src/game/models/base-bodies.js and src/game/models/base-hair.js
#   tools/blender/base-bodies.sh preview    -> also renders /tmp/base-bodies/*.png and /tmp/hair previews
# Bodies first (about 2 minutes), then hair (about 3 minutes): the hair is fitted to every build's head.
# Needs Blender 4.0 on the PATH with numpy (Ubuntu: apt install blender python3-numpy).
set -euo pipefail
cd "$(dirname "$0")/../.."
args=(); if [ "${1:-}" = "preview" ]; then args=(preview); fi
blender -b --factory-startup -P tools/blender/base_bodies.py -- "${args[@]}"
blender -b --factory-startup -P tools/blender/base_hair.py -- "${args[@]}"
npm run check:basebody
