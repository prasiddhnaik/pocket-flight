#!/bin/sh
# Regenerate the film delivery from its production sources. Run from an extracted copy to keep the original masters.
set -eu
cd "$(dirname "$0")/../.."
mkdir -p output/tern-debut public/media
had_mix=0
if [ -f output/tern-debut/Undertow.wav ]; then had_mix=1; fi
python3 scripts/tern-debut/score.py
bun scripts/tern-debut/render.ts keys
python3 scripts/tern-debut/check-shots.py
cp public/media/tern-27-debut.vtt output/tern-debut/Tern-27-Debut.en.vtt
bun scripts/tern-debut/render.ts stream | sh scripts/tern-debut/encode.sh stream
"${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b --factory-startup --python-exit-code 1 -P scripts/tern-debut/stage.py
# The stage builder verifies the packed stereo mix before saving.
if [ "$had_mix" = 0 ]; then
  unlink output/tern-debut/Undertow.wav
fi
