#!/usr/bin/env bash
# Builds the pilot from the unpacked Sketchfab download: bun run pilot:build <folder holding scene.gltf>
set -euo pipefail
python3 -I scripts/build-pilot-atlas.py "$1"
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/build-pilot.py -- "$1"
# The refinement starts from the file just built and replaces it with the one the game loads.
base="$(mktemp -d)/base.glb"
cp public/assets/pilot/fighter-pilot.glb "$base"
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/refine-pilot.py -- "$base"
# The woman's figure is stored beside the man's, in the same file.
bun scripts/shape-pilot-woman.ts
