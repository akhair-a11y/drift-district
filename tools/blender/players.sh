#!/usr/bin/env bash
# Rebuilds the Blender-made player parts (Settings > Graphics > Character model: NEW) and the files the game loads.
#   tools/blender/players.sh   -> assets/models/players.glb + src/game/models/players.glb.js  (about 15 s)
# Needs Blender 4.0 and numpy on the PATH (Ubuntu: apt install blender python3-numpy).
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp="$(mktemp -d)"
blender -b --factory-startup -P tools/blender/players.py -- "$tmp" | grep '^PLAYERS\|^  '
node tools/blender/pack-players.mjs "$tmp/players-raw.glb"
rm -rf "$tmp"
