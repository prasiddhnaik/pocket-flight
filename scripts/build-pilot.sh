#!/usr/bin/env bash
# Builds the pilot from the unpacked Sketchfab download: bun run pilot:build <folder holding scene.gltf>
set -euo pipefail
python3 -I scripts/build-pilot-atlas.py "$1"
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python scripts/build-pilot.py -- "$1"
# Refine the base into a reusable marked file before adding the wardrobe.
base="$(mktemp -d)/base.glb"
cp public/assets/pilot/fighter-pilot.glb "$base"
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python scripts/refine-pilot.py -- "$base"
# The woman's figure is stored beside the man's, in the same file.
bun scripts/shape-pilot-woman.ts
