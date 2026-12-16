#!/bin/sh
# Encode both deliverables from a single pass. A partial render never replaces either movie.
set -eu
cd "$(dirname "$0")/../.."
d=output/tern-debut
if [ "${1:-}" = stream ]; then
 set -- -f image2pipe -framerate 24 -c:v mjpeg -i pipe:0
else
 test -f "$d/film/02399.jpg"
 set -- -framerate 24 -i "$d/film/%05d.jpg"
fi
filter="flags=lanczos:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p"
common="-colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset fast -threads 4 -g 72 -c:a aac -ar 48000 -af volume=-2.4dB -movflags +faststart"
credits="Original score — Undertow. Pilot adapted from Fighter Pilot Character by SoftNote, CC BY 4.0. https://sketchfab.com/3d-models/fighter-pilot-character-9c53b42d13994cefa8916729021b3104 . Skies from Poly Haven."
ffmpeg -nostdin -hide_banner -nostats -loglevel error -xerror -y -threads 2 "$@" -i "$d/Undertow.wav" \
 -map 0:v -map 1:a -vf "scale=2560:1080:$filter" $common -crf 20 -b:a 224k \
 -metadata title="Tern 27 — Airshow" -metadata artist="Pocket Flight" -metadata description="$credits" "$d/master-next.mp4" \
 -map 0:v -map 1:a -vf "scale=1920:810:$filter" $common -crf 23 -b:a 160k \
 -metadata title="Tern 27 — Airshow" -metadata artist="Pocket Flight" -metadata description="$credits" "$d/game-next.mp4"
for f in "$d/master-next.mp4" "$d/game-next.mp4"; do
 test "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of default=nk=1:nw=1 "$f")" = 2400
 test "$(ffprobe -v error -select_streams a:0 -show_entries stream=duration -of default=nk=1:nw=1 "$f")" = 100.000000
done
mv "$d/master-next.mp4" "$d/Tern-27-Debut.mp4"
mv "$d/game-next.mp4" public/media/tern-27-debut.mp4
cp "$d/Tern-27-Debut.en.vtt" public/media/tern-27-debut.vtt
